type PaymentOrder = {
  bookingId: string;
  orderId: string;
  amount: number;
  heldAt: number;
};

type ApprovalRequest = {
  bookingId: string;
  orderId: string;
  paymentKey: string;
  amount: number;
};

type ProviderPayment = {
  orderId: string;
  paymentKey: string;
  totalAmount: number;
  method: string;
  status: string;
};

type PaymentWebhook = {
  eventType: string;
  data: Pick<ProviderPayment, 'orderId' | 'paymentKey'>;
};

type RefundRequest = { paymentKey: string; amount: number };
type RefundAttempt = 'reserved' | 'exhausted' | 'refunded' | 'refund_review_required';

type PaymentDependencies = {
  now: () => number;
  findOrder: (orderId: string) => Promise<PaymentOrder | undefined>;
  confirmPayment: (request: Omit<ApprovalRequest, 'bookingId'>) => Promise<ProviderPayment>;
  getPayment: (paymentKey: string) => Promise<ProviderPayment>;
  // The adapter must make retries for the same payment key safe after an ambiguous failure.
  refundPayment: (request: RefundRequest) => Promise<void>;
  // Commit the booking and its payment together, enforcing booking constraints atomically.
  // Reject only when the booking was not committed.
  confirmBooking: (request: ApprovalRequest) => Promise<void>;
  confirmBookingAt?: (request: ApprovalRequest, receivedAt: number) => Promise<void>;
  reserveRefundAttempt?: (request: ApprovalRequest, limit: number) => Promise<RefundAttempt>;
  recordRefunded?: (request: ApprovalRequest) => Promise<void>;
  flagRefundForReview: (request: ApprovalRequest) => Promise<void>;
};

type PaymentResult = {
  status: 'completed' | 'rejected' | 'refunded' | 'refund_review_required';
};

type PendingWebhook = {
  orderId: string;
  receivedAt: number;
  result: Promise<PaymentResult>;
};

const DEPOSIT = 3000;
const HOLD_DURATION_MS = 10 * 60 * 1000;
const MAX_REFUND_ATTEMPTS = 4;

export function createPaymentService(dependencies: PaymentDependencies) {
  const processedPayments = new Map<string, {
    orderId: string;
    result: Promise<PaymentResult>;
  }>();
  const pendingWebhooks = new Map<string, Set<PendingWebhook>>();

  async function refund(request: ApprovalRequest): Promise<PaymentResult> {
    const { paymentKey, amount } = request;
    for (let attempt = 0; attempt < MAX_REFUND_ATTEMPTS; attempt++) {
      const reservation = await dependencies.reserveRefundAttempt?.(request, MAX_REFUND_ATTEMPTS);
      if (reservation === 'refunded' || reservation === 'refund_review_required') return { status: reservation };
      if (reservation === 'exhausted') break;
      try {
        await dependencies.refundPayment({ paymentKey, amount });
      } catch {
        // Retry the same refund up to the policy limit.
        continue;
      }
      await dependencies.recordRefunded?.(request);
      return { status: 'refunded' };
    }

    await dependencies.flagRefundForReview(request);
    return { status: 'refund_review_required' };
  }

  async function settlePayment(
    request: ApprovalRequest,
    expiresAt: number,
    receivedAt: number,
  ): Promise<PaymentResult> {
    if (receivedAt >= expiresAt) {
      return refund(request);
    }

    try {
      if (dependencies.confirmBookingAt) await dependencies.confirmBookingAt(request, receivedAt);
      else await dependencies.confirmBooking(request);
      return { status: 'completed' };
    } catch {
      return refund(request);
    }
  }

  async function processPayment(
    order: PaymentOrder,
    paymentKey: string,
    payment: ProviderPayment,
    receivedAt: number,
  ): Promise<PaymentResult> {
    if (payment.orderId !== order.orderId || payment.paymentKey !== paymentKey ||
      payment.totalAmount !== order.amount || payment.method !== '카드' ||
      payment.status !== 'DONE') {
      return { status: 'rejected' };
    }

    const { bookingId, orderId, amount, heldAt } = order;
    const expiresAt = heldAt + HOLD_DURATION_MS;
    if (receivedAt >= expiresAt && !processedPayments.has(paymentKey)) {
      // Resolve earlier webhook lookups before a late result can commit a refund.
      const earlierWebhooks = [...(pendingWebhooks.get(paymentKey) ?? [])].filter(
        (webhook) => webhook.orderId === orderId && webhook.receivedAt < expiresAt,
      );
      if (earlierWebhooks.length > 0) {
        await Promise.allSettled(earlierWebhooks.map((webhook) => webhook.result));
      }
    }

    const existing = processedPayments.get(paymentKey);
    if (existing) {
      return existing.orderId === order.orderId ? existing.result : { status: 'rejected' };
    }

    // Publish the shared result before starting any reservation or refund side effects.
    const result = Promise.resolve().then(() =>
      settlePayment({ bookingId, orderId, amount, paymentKey }, expiresAt, receivedAt)
    );
    processedPayments.set(paymentKey, { orderId, result });
    void result.catch(() => {
      if (processedPayments.get(paymentKey)?.result === result) processedPayments.delete(paymentKey);
    });
    return result;
  }

  async function processWebhook(orderId: string, paymentKey: string, receivedAt: number) {
    const order = await dependencies.findOrder(orderId);
    if (!order || order.orderId !== orderId || order.amount !== DEPOSIT) {
      return { status: 'rejected' } as const;
    }

    const payment = await dependencies.getPayment(paymentKey);
    return processPayment(order, paymentKey, payment, receivedAt);
  }

  return {
    async handleApproval(request: ApprovalRequest): Promise<PaymentResult> {
      const { bookingId, orderId, paymentKey, amount } = request;
      const order = await dependencies.findOrder(orderId);
      if (!order || order.orderId !== orderId || order.bookingId !== bookingId ||
        order.amount !== DEPOSIT || amount !== order.amount || !paymentKey) {
        return { status: 'rejected' };
      }

      const existing = processedPayments.get(paymentKey);
      if (existing) {
        return existing.orderId === orderId ? existing.result : { status: 'rejected' };
      }

      const payment = await dependencies.confirmPayment({ orderId, paymentKey, amount });
      return processPayment(order, paymentKey, payment, dependencies.now());
    },

    async handleWebhook({ eventType, data }: PaymentWebhook): Promise<PaymentResult> {
      if (eventType !== 'PAYMENT_STATUS_CHANGED' || !data.paymentKey) {
        return { status: 'rejected' };
      }

      const receivedAt = dependencies.now();
      const { orderId, paymentKey } = data;
      const pending = pendingWebhooks.get(paymentKey) ?? new Set<PendingWebhook>();
      const webhook = { orderId, receivedAt, result: processWebhook(orderId, paymentKey, receivedAt) };
      pending.add(webhook);
      pendingWebhooks.set(paymentKey, pending);

      try {
        return await webhook.result;
      } finally {
        pending.delete(webhook);
        if (pending.size === 0) {
          pendingWebhooks.delete(paymentKey);
        }
      }
    },
  };
}
