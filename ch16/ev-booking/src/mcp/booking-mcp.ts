import { z } from 'zod';
import { hasApproval, holdIdSchema } from './approval-file.ts';
import { createHoldStore } from './booking-holds.ts';

const chargerKeySchema = z.object({
  operatorId: z.string().min(1),
  stationId: z.string().min(1),
  chargerId: z.string().min(1),
});
const bookingDateTime = z.iso.datetime({ offset: true });

export const bookingTools = {
  search_chargers: {
    description: '강남역에서 1km 이내의 CCS1 지원 시연용 충전기를 찾습니다.',
    inputSchema: z.object({}),
  },
  hold_charger: {
    description: '선택한 충전기와 시간을 10분간 임시 확보합니다. 시작과 종료는 시간대를 포함한 ISO 8601로, 초의 소수부는 최대 3자리로 전달하세요.',
    inputSchema: z.object({ charger: chargerKeySchema, startsAt: bookingDateTime, endsAt: bookingDateTime }),
  },
  request_payment_link: {
    description: '해당 임시 확보를 사용자가 터미널에서 승인한 뒤, 만료 전 시연용 결제 링크를 반환합니다.',
    inputSchema: z.object({ holdId: holdIdSchema }),
  },
};

type ChargerKey = z.infer<typeof chargerKeySchema>;
type Charger = {
  charger: ChargerKey;
  name?: string;
  distanceMetersFromGangnamStation: number;
  connectors: readonly string[];
};

function sameCharger(a: ChargerKey, b: ChargerKey): boolean {
  return a.operatorId === b.operatorId && a.stationId === b.stationId && a.chargerId === b.chargerId;
}

function reject<Code extends string>(code: Code) {
  return { ok: false, code } as const;
}

export function createBookingMcp({ chargers, now, approvalsDir, createPaymentLink, databasePath = ':memory:' }: {
  chargers: readonly Charger[];
  now: () => number;
  approvalsDir: string;
  createPaymentLink: (holdId: string) => Promise<string>;
  databasePath?: string | URL;
}) {
  const eligibleChargers = chargers.filter(({ distanceMetersFromGangnamStation, connectors }) =>
    distanceMetersFromGangnamStation >= 0 && distanceMetersFromGangnamStation <= 1000 &&
    connectors.includes('CCS1')
  );
  const holds = createHoldStore(databasePath, now);
  const issuingLinks = new Map<string, Promise<string>>();

  const handlers = {
    search_chargers(_input: unknown) {
      return { chargers: eligibleChargers };
    },
    hold_charger(input: unknown) {
      const parsed = bookingTools.hold_charger.inputSchema.safeParse(input);
      if (!parsed.success) return reject('INVALID_INPUT');

      const { charger, startsAt: start, endsAt: end } = parsed.data;
      if (/\.\d{4}/.test(start) || /\.\d{4}/.test(end)) return reject('INVALID_TIME');

      if (!eligibleChargers.some((candidate) => sameCharger(candidate.charger, charger))) {
        return reject('CHARGER_NOT_AVAILABLE');
      }

      return holds.reserve({ charger, startsAt: Date.parse(start), endsAt: Date.parse(end), driverId: 'mcp-demo' });
    },
    async request_payment_link(input: unknown) {
      const parsed = bookingTools.request_payment_link.inputSchema.safeParse(input);
      if (!parsed.success) return reject('INVALID_INPUT');

      const { holdId } = parsed.data;
      const hold = holds.find(holdId);
      if (!hold) return reject('HOLD_NOT_FOUND');
      const { expiresAt } = hold;
      if (expiresAt === null || now() >= expiresAt) return reject('HOLD_EXPIRED');

      const approved = await hasApproval(approvalsDir, holdId);
      if (now() >= expiresAt) return reject('HOLD_EXPIRED');
      if (!approved) return reject('APPROVAL_REQUIRED');

      const savedLink = holds.find(holdId)?.paymentUrl;
      if (now() >= expiresAt) return reject('HOLD_EXPIRED');
      if (savedLink !== null && savedLink !== undefined) return { ok: true, paymentUrl: savedLink } as const;

      // Share in-flight issuance for concurrent calls to the same hold.
      let pendingLink = issuingLinks.get(holdId);
      if (!pendingLink) {
        pendingLink = createPaymentLink(holdId).then((url) =>
          now() < expiresAt ? holds.savePaymentLink(holdId, url) ?? url : url
        ).finally(() => issuingLinks.delete(holdId));
        issuingLinks.set(holdId, pendingLink);
      }
      const paymentUrl = await pendingLink;
      if (now() >= expiresAt) return reject('HOLD_EXPIRED');
      return { ok: true, paymentUrl } as const;
    },
  };

  return {
    listTools: () => Object.keys(handlers).map((name) => ({ name })),
    async callTool(name: keyof typeof handlers, input: unknown) {
      return handlers[name](input);
    },
  };
}
