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

type PaymentState = {
  processedPayments: Map<string, { orderId: string; result: Promise<PaymentResult> }>;
  pendingWebhooks: Map<string, Set<PendingWebhook>>;
};

const DEPOSIT = 3000;
const HOLD_DURATION_MS = 10 * 60 * 1000;
const MAX_REFUND_ATTEMPTS = 4;
const paymentStates = new WeakMap<PaymentDependencies, PaymentState>();

export function createPaymentService(dependencies: PaymentDependencies) {
  const state: PaymentState = paymentStates.get(dependencies) ?? {
    processedPayments: new Map(),
    pendingWebhooks: new Map(),
  };
  paymentStates.set(dependencies, state);
  const { processedPayments, pendingWebhooks } = state;

  async function refund(request: ApprovalRequest): Promise<PaymentResult> {
    const { paymentKey, amount } = request;
    for (let attempt = 0; attempt < MAX_REFUND_ATTEMPTS; attempt++) {
      try {
        await dependencies.refundPayment({ paymentKey, amount });
        return { status: 'refunded' };
      } catch {
        // Retry the same refund up to the policy limit.
      }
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
      await dependencies.confirmBooking(request);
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
      const pending = pendingWebhooks.get(paymentKey);
      if (pending) {
        // Let timely webhooks verify the payment before a late result can refund it.
        const timelyResults = [...pending]
          .filter((webhook) => webhook.orderId === orderId && webhook.receivedAt < expiresAt)
          .map((webhook) => webhook.result);
        await Promise.allSettled(timelyResults);
      }
    }

    const existing = processedPayments.get(paymentKey);
    if (existing) {
      return existing.orderId === orderId ? existing.result : { status: 'rejected' };
    }

    // Publish the shared result before starting any reservation or refund side effects.
    const result = Promise.resolve().then(() =>
      settlePayment({ bookingId, orderId, amount, paymentKey }, expiresAt, receivedAt)
    );
    processedPayments.set(paymentKey, { orderId, result });
    return result;
  }

  async function processWebhook(
    orderId: string,
    paymentKey: string,
    receivedAt: number,
  ): Promise<PaymentResult> {
    const order = await dependencies.findOrder(orderId);
    if (!order || order.orderId !== orderId || order.amount !== DEPOSIT) {
      return { status: 'rejected' };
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
      const result = processWebhook(orderId, paymentKey, receivedAt);
      const webhook = { orderId, receivedAt, result };
      pending.add(webhook);
      pendingWebhooks.set(paymentKey, pending);

      try {
        return await result;
      } finally {
        pending.delete(webhook);
        if (pending.size === 0) {
          pendingWebhooks.delete(paymentKey);
        }
      }
    },
  };
}
