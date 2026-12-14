import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const entrypoint = fileURLToPath(new URL('../../src/mcp/booking-mcp.ts', import.meta.url));
const searchTime = Date.parse('2026-12-08T09:55:00+09:00');
const heldAt = Date.parse('2026-12-08T10:00:00+09:00');
const expiresAt = Date.parse('2026-12-08T10:10:00+09:00');
const futureSlot = {
  startsAt: '2026-12-08T11:00:00+09:00',
  endsAt: '2026-12-08T11:30:00+09:00',
};
const paymentUrl = 'https://checkout.example.test/payment';

type ChargerKey = { operatorId: string; stationId: string; chargerId: string };
type Charger = {
  charger: ChargerKey;
  distanceMetersFromGangnamStation: number;
  connectors: readonly string[];
};
type Slot = { startsAt: string; endsAt: string };
type Rejected = { ok: false; code: string };
type HoldResult = { ok: true; holdId: string; expiresAt: number } | Rejected;
type PaymentLinkResult = { ok: true; paymentUrl: string } | Rejected;
type BookingMcp = {
  listTools(): Promise<readonly { name: string }[]> | readonly { name: string }[];
  callTool(name: 'search_chargers', input: Record<string, never>): Promise<{
    chargers: readonly { charger: ChargerKey }[];
  }>;
  callTool(name: 'hold_charger', input: Slot & { charger: ChargerKey }): Promise<HoldResult>;
  callTool(name: 'request_payment_link', input: {
    holdId: string;
    approved?: boolean;
  }): Promise<PaymentLinkResult>;
};
type PaymentLinkIssuer = (holdId: string, amount: number) => Promise<string>;
type CreateBookingMcp = (options: {
  chargers: readonly Charger[];
  now: () => number;
  approvalsDir: string;
  createPaymentLink: PaymentLinkIssuer;
}) => BookingMcp;

const chargers: readonly Charger[] = [
  { charger: { operatorId: 'op', stationId: 'inside', chargerId: '01' },
    distanceMetersFromGangnamStation: 999, connectors: ['CCS1'] },
  { charger: { operatorId: 'op', stationId: 'boundary', chargerId: '01' },
    distanceMetersFromGangnamStation: 1000, connectors: ['CHAdeMO', 'CCS1'] },
  { charger: { operatorId: 'op', stationId: 'outside', chargerId: '01' },
    distanceMetersFromGangnamStation: 1001, connectors: ['CCS1'] },
  { charger: { operatorId: 'op', stationId: 'incompatible', chargerId: '01' },
    distanceMetersFromGangnamStation: 400, connectors: ['CHAdeMO'] },
];
const temporaryDirectories: string[] = [];
let createBookingMcp: CreateBookingMcp;

function setup(initialTime = heldAt) {
  const directory = mkdtempSync(join(tmpdir(), 'ev-booking-mcp-'));
  temporaryDirectories.push(directory);
  const approvalsDir = join(directory, '.codex', 'approvals');
  mkdirSync(approvalsDir, { recursive: true });
  let clock = initialTime;
  const createPaymentLink = vi.fn<PaymentLinkIssuer>().mockResolvedValue(paymentUrl);
  const mcp = createBookingMcp({ chargers, now: () => clock, approvalsDir, createPaymentLink });

  function requestHold(slot: Slot = futureSlot, charger = chargers[0].charger) {
    return mcp.callTool('hold_charger', { charger, ...slot });
  }

  async function hold(charger = chargers[0].charger) {
    const result = await requestHold(futureSlot, charger);
    if (!result.ok) throw new Error(`미래 예약 시간 임시 점유 실패 (${result.code})`);
    return result;
  }

  return {
    mcp,
    requestHold,
    hold,
    createPaymentLink,
    setTime(time: number) { clock = time; },
    recordApproval(holdId: string) {
      // 터미널 승인 명령이 남기는 파일을 테스트용 디렉터리에 재현한다.
      writeFileSync(join(approvalsDir, `${holdId}.json`), JSON.stringify({ holdId }));
    },
  };
}

describe('MCP-01 강남역 충전 예약 도구', () => {
  beforeAll(async () => {
    if (!existsSync(entrypoint)) {
      throw new Error('세 예약 도구를 제공하는 src/mcp/booking-mcp.ts가 필요하다');
    }

    const module = await import(entrypoint) as { createBookingMcp?: CreateBookingMcp };
    if (typeof module.createBookingMcp !== 'function') {
      throw new Error('src/mcp/booking-mcp.ts에서 createBookingMcp를 내보내야 한다');
    }
    createBookingMcp = module.createBookingMcp;
  });

  afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('충전기 검색·임시 점유·결제 링크 요청 도구 세 개를 각각 노출한다', async () => {
    const { mcp } = setup();

    const names = (await mcp.listTools()).map(({ name }) => name).sort();

    expect(names).toEqual(['hold_charger', 'request_payment_link', 'search_chargers']);
  });

  it('강남역에서 정확히 1km인 복합 커넥터 충전기를 포함해 반경 내 CCS1 충전기만 반환한다', async () => {
    const { mcp } = setup();

    const { chargers: found } = await mcp.callTool('search_chargers', {});

    expect(found).toHaveLength(2);
    expect(found.map(({ charger }) => charger)).toEqual(
      expect.arrayContaining([chargers[0].charger, chargers[1].charger]),
    );
  });

  it('검색 뒤 충전기를 선택한 시각부터 정확히 10분간 임시 점유한다', async () => {
    const { mcp, hold, setTime, createPaymentLink } = setup(searchTime);
    await mcp.callTool('search_chargers', {});
    setTime(heldAt);

    const result = await hold();

    expect(result.holdId).toEqual(expect.any(String));
    expect(result.holdId).not.toBe('');
    expect(result.expiresAt).toBe(expiresAt);
    expect(createPaymentLink).not.toHaveBeenCalled();
  });

  it('같은 충전기의 겹치는 시간은 점유 만료 1ms 전에 거절하고 만료 정각에 허용한다', async () => {
    const { hold, requestHold, setTime } = setup();
    const first = await hold();
    const overlapping = { startsAt: futureSlot.startsAt, endsAt: '2026-12-08T12:00:00+09:00' };
    setTime(expiresAt - 1);

    expect(await requestHold(overlapping)).toMatchObject({ ok: false });

    setTime(expiresAt);
    const next = await requestHold(overlapping);
    expect(next).toMatchObject({
      ok: true,
      holdId: expect.any(String),
      expiresAt: Date.parse('2026-12-08T10:20:00+09:00'),
    });
    expect(next).not.toHaveProperty('holdId', first.holdId);
  });

  it.each([
    ['과거 시작', '12-08T09:30', '12-08T10:00'],
    ['현재 시작', '12-08T10:00', '12-08T10:30'],
    ['15분 단위로 시작', '12-08T10:15', '12-08T10:45'],
    ['15분 이용', '12-08T10:30', '12-08T10:45'],
    ['45분 이용', '12-08T10:30', '12-08T11:15'],
    ['120분 이용', '12-08T10:30', '12-08T12:30'],
    ['168시간 30분 후 시작', '12-15T10:30', '12-15T11:00'],
  ])('%s 요청을 서버의 한국 시각으로 판정해 INVALID_TIME으로 거절한다',
    async (_name, startsAt, endsAt) => {
      const { requestHold } = setup();

      const result = await requestHold({
        startsAt: `2026-${startsAt}:00+09:00`,
        endsAt: `2026-${endsAt}:00+09:00`,
      });

      expect(result).toMatchObject({ ok: false, code: 'INVALID_TIME' });
    });

  it.each([
    ['30분 이용', '12-08T10:30', '12-08T11:00'],
    ['60분 이용', '12-08T10:30', '12-08T11:30'],
    ['90분 이용', '12-08T10:30', '12-08T12:00'],
    ['정확히 168시간 후 시작', '12-15T10:00', '12-15T11:30'],
  ])('%s 요청의 임시 점유를 허용한다', async (_name, startsAt, endsAt) => {
    const { requestHold } = setup();

    const result = await requestHold({
      startsAt: `2026-${startsAt}:00+09:00`,
      endsAt: `2026-${endsAt}:00+09:00`,
    });

    expect(result).toMatchObject({ ok: true });
  });

  it.each([
    ['승인 파일이 없음', {}],
    ['모델이 approved: true를 전달함', { approved: true }],
  ] as const)('%s 상태에서 결제 링크를 발급하지 않는다', async (_name, input) => {
    const { mcp, hold, createPaymentLink } = setup();
    const { holdId } = await hold();

    const result = await mcp.callTool('request_payment_link', { holdId, ...input });

    expect(result).toMatchObject({ ok: false });
    expect(result).not.toHaveProperty('paymentUrl');
    expect(createPaymentLink).not.toHaveBeenCalled();
  });

  it('다른 점유의 승인 파일로 결제 링크를 발급하지 않는다', async () => {
    const { mcp, hold, recordApproval, createPaymentLink } = setup();
    const { holdId } = await hold();
    const otherHold = await hold(chargers[1].charger);
    recordApproval(otherHold.holdId);

    const result = await mcp.callTool('request_payment_link', { holdId });

    expect(result).toMatchObject({ ok: false });
    expect(result).not.toHaveProperty('paymentUrl');
    expect(createPaymentLink).not.toHaveBeenCalled();
  });

  it('해당 점유의 승인 파일을 확인하면 만료 1ms 전에 3,000원 결제 링크를 발급한다', async () => {
    const { mcp, hold, recordApproval, setTime, createPaymentLink } = setup();
    const { holdId } = await hold();
    recordApproval(holdId);
    setTime(expiresAt - 1);

    const result = await mcp.callTool('request_payment_link', { holdId });

    expect(result).toMatchObject({ ok: true, paymentUrl });
    expect(createPaymentLink).toHaveBeenCalledTimes(1);
    expect(createPaymentLink).toHaveBeenCalledWith(holdId, 3000);
  });

  it.each([
    ['만료 정각', expiresAt],
    ['만료 1ms 후', expiresAt + 1],
  ] as const)('승인 파일이 있어도 %s에는 HOLD_EXPIRED로 거절한다', async (_name, time) => {
    const { mcp, hold, recordApproval, setTime, createPaymentLink } = setup();
    const { holdId } = await hold();
    recordApproval(holdId);
    setTime(time);

    const result = await mcp.callTool('request_payment_link', { holdId });

    expect(result).toMatchObject({ ok: false, code: 'HOLD_EXPIRED' });
    expect(result).not.toHaveProperty('paymentUrl');
    expect(createPaymentLink).not.toHaveBeenCalled();
  });

  it('결제 링크를 발급하고 다시 요청해도 처음 정한 점유 만료 시각을 유지한다', async () => {
    const { mcp, hold, recordApproval, setTime, createPaymentLink } = setup();
    const { holdId } = await hold();
    recordApproval(holdId);
    setTime(Date.parse('2026-12-08T10:05:00+09:00'));
    expect(await mcp.callTool('request_payment_link', { holdId })).toMatchObject({ ok: true });
    setTime(expiresAt - 1);
    await mcp.callTool('request_payment_link', { holdId });
    const callsBeforeExpiry = createPaymentLink.mock.calls.length;

    setTime(expiresAt);

    expect(await mcp.callTool('request_payment_link', { holdId })).toMatchObject({
      ok: false,
      code: 'HOLD_EXPIRED',
    });
    expect(createPaymentLink).toHaveBeenCalledTimes(callsBeforeExpiry);
  });
});
