import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Charger = {
  chargerId: string;
  stationName: string;
  connector: string;
  distanceMeters: number;
};

type HoldRequest = {
  chargerId: string;
  startsAt: string;
  durationMinutes: number;
};

type CheckoutRequest = HoldRequest & { holdId: string; amount: number };

type HoldResult =
  | { status: 'held'; holdId: string; expiresAt: string }
  | { status: 'rejected' };

type PaymentLinkResult =
  | {
    status: 'approval_required';
    summary: CheckoutRequest & { expiresAt: string };
    approvalCommand: string;
  }
  | { status: 'link_created'; checkoutUrl: string }
  | { status: 'expired' };

type BookingToolsModule = {
  createBookingTools(dependencies: {
    listChargers: () => Promise<Charger[]>;
    now: () => number;
    approvalsDir: string;
    createCheckoutLink: (request: CheckoutRequest) => Promise<string>;
  }): {
    searchChargers: () => Promise<Charger[]>;
    holdCharger: (request: HoldRequest) => Promise<HoldResult>;
    requestPaymentLink: (request: { holdId: string }) => Promise<PaymentLinkResult>;
  };
};

const clockStart = Date.parse('2026-12-08T09:00:00+09:00');
const holdDuration = 10 * 60 * 1000;
const slot = {
  chargerId: 'near-dc-combo',
  startsAt: '2026-12-08T11:00:00+09:00',
  durationMinutes: 60,
};
const chargers: Charger[] = [
  { chargerId: slot.chargerId, stationName: '강남역 시연 A', connector: 'DC콤보', distanceMeters: 999 },
  { chargerId: 'edge-dc-combo', stationName: '강남역 시연 B', connector: 'DC콤보', distanceMeters: 1000 },
  { chargerId: 'outside-dc-combo', stationName: '강남역 시연 C', connector: 'DC콤보', distanceMeters: 1001 },
  { chargerId: 'near-ac', stationName: '강남역 시연 D', connector: 'AC완속', distanceMeters: 200 },
];
const checkoutUrl = 'https://checkout.example.test/order';
const implementationPath = fileURLToPath(new URL('../../src/mcp/booking-tools.ts', import.meta.url));

let approvalsDir: string;

beforeEach(async () => {
  approvalsDir = await mkdtemp(join(tmpdir(), 'ev-booking-approvals-'));
});

afterEach(async () => {
  await rm(approvalsDir, { recursive: true, force: true });
});

async function createScenario() {
  // Fail at a test assertion while the planned entry point is still absent.
  // Runtime import failures from a future implementation should surface directly.
  expect(existsSync(implementationPath), 'MCP 예약 도구 진입점 src/mcp/booking-tools.ts가 있어야 합니다.').toBe(true);
  const { createBookingTools } = await import(implementationPath) as BookingToolsModule;
  const clock = { now: clockStart };
  const createCheckoutLink = vi.fn(async (_request: CheckoutRequest) => checkoutUrl);
  const tools = createBookingTools({
    listChargers: async () => chargers.map((charger) => ({ ...charger })),
    now: () => clock.now,
    approvalsDir,
    createCheckoutLink,
  });
  return { tools, clock, createCheckoutLink };
}

async function writeApprovalFile(holdId: string) {
  // A fixture for the file produced by the human-run approval command.
  await writeFile(join(approvalsDir, `${holdId}.json`), JSON.stringify({ holdId }));
}

describe('T15 충전기 검색', () => {
  it('강남역에서 정확히 1km까지 DC콤보만 반환한다', async () => {
    const { tools } = await createScenario();

    const matches = await tools.searchChargers();

    expect(matches.map(({ chargerId }) => chargerId).sort()).toEqual(['edge-dc-combo', slot.chargerId]);
  });
});

describe('T15 10분 임시 점유', () => {
  it.each([
    ['과거', '2026-12-08T08:30:00+09:00'],
    ['현재', '2026-12-08T09:00:00+09:00'],
  ])('%s에 시작하는 시간대를 거절한다', async (_label, startsAt) => {
    const { tools } = await createScenario();

    expect(await tools.holdCharger({ ...slot, startsAt })).toMatchObject({ status: 'rejected' });
  });

  it.each([30, 60, 90])('%i분 이용의 임시 점유는 요청 시각부터 10분간 유효하다', async (durationMinutes) => {
    const { tools } = await createScenario();

    const hold = await tools.holdCharger({ ...slot, durationMinutes });

    expect(hold.status).toBe('held');
    if (hold.status !== 'held') throw new Error('임시 점유 응답이 필요합니다.');
    expect(hold.holdId).toEqual(expect.any(String));
    expect(hold.holdId).not.toBe('');
    expect(Date.parse(hold.expiresAt)).toBe(clockStart + holdDuration);
  });

  it('같은 충전기의 겹치는 시간은 만료 직전까지 거절하고 만료 시각에 다시 확보한다', async () => {
    const { tools, clock } = await createScenario();
    const overlapping = { ...slot, startsAt: '2026-12-08T11:30:00+09:00' };
    expect(await tools.holdCharger(slot)).toMatchObject({ status: 'held' });

    clock.now = clockStart + holdDuration - 1000;
    expect(await tools.holdCharger(overlapping)).toMatchObject({ status: 'rejected' });

    clock.now = clockStart + holdDuration;
    expect(await tools.holdCharger(overlapping)).toMatchObject({ status: 'held' });
  });
});

describe('T15 결제 링크 요청', () => {
  it('승인 전에는 요약과 터미널 명령을 돌려주며 모델이 넘긴 승인값을 사용하지 않는다', async () => {
    const { tools, createCheckoutLink } = await createScenario();
    const hold = await tools.holdCharger(slot);
    expect(hold.status).toBe('held');
    if (hold.status !== 'held') throw new Error('임시 점유 응답이 필요합니다.');
    const modelRequest = { holdId: hold.holdId, approved: true };

    const result = await tools.requestPaymentLink(modelRequest);

    expect(result).toMatchObject({
      status: 'approval_required',
      summary: { ...slot, holdId: hold.holdId, amount: 3000, expiresAt: hold.expiresAt },
      approvalCommand: `npm run approve -- ${hold.holdId}`,
    });
    expect(result).not.toHaveProperty('checkoutUrl');
    expect(createCheckoutLink).not.toHaveBeenCalled();
  });

  it('다른 점유의 승인 파일로는 결제 링크를 만들지 않는다', async () => {
    const { tools, createCheckoutLink } = await createScenario();
    const hold = await tools.holdCharger(slot);
    const otherHold = await tools.holdCharger({ ...slot, chargerId: 'edge-dc-combo' });
    expect(hold.status).toBe('held');
    expect(otherHold.status).toBe('held');
    if (hold.status !== 'held' || otherHold.status !== 'held') throw new Error('임시 점유 응답이 필요합니다.');
    await writeApprovalFile(otherHold.holdId);

    const result = await tools.requestPaymentLink({ holdId: hold.holdId });

    expect(result).toMatchObject({ status: 'approval_required' });
    expect(result).not.toHaveProperty('checkoutUrl');
    expect(createCheckoutLink).not.toHaveBeenCalled();
  });

  it('09:09:59에 일치하는 승인 파일이 있으면 서버의 점유 정보로 3,000원 테스트 결제 링크를 만든다', async () => {
    const { tools, clock, createCheckoutLink } = await createScenario();
    const hold = await tools.holdCharger(slot);
    expect(hold.status).toBe('held');
    if (hold.status !== 'held') throw new Error('임시 점유 응답이 필요합니다.');
    await writeApprovalFile(hold.holdId);
    clock.now = clockStart + holdDuration - 1000;
    const modelRequest = { holdId: hold.holdId, amount: 1, chargerId: 'different-charger' };

    const result = await tools.requestPaymentLink(modelRequest);

    expect(result).toMatchObject({ status: 'link_created', checkoutUrl });
    expect(createCheckoutLink).toHaveBeenCalledExactlyOnceWith({ ...slot, holdId: hold.holdId, amount: 3000 });
  });

  it('정확히 09:10:00이면 일치하는 승인 파일이 있어도 결제 링크를 만들지 않는다', async () => {
    const { tools, clock, createCheckoutLink } = await createScenario();
    const hold = await tools.holdCharger(slot);
    expect(hold.status).toBe('held');
    if (hold.status !== 'held') throw new Error('임시 점유 응답이 필요합니다.');
    await writeApprovalFile(hold.holdId);
    clock.now = clockStart + holdDuration;

    const result = await tools.requestPaymentLink({ holdId: hold.holdId });

    expect(result).toMatchObject({ status: 'expired' });
    expect(result).not.toHaveProperty('checkoutUrl');
    expect(createCheckoutLink).not.toHaveBeenCalled();
  });
});
