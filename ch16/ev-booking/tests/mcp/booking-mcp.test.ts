import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const entrypoint = fileURLToPath(new URL('../../src/mcp/booking-mcp.ts', import.meta.url));
const heldAt = Date.parse('2026-12-08T10:00:00+09:00');
const expiresAt = Date.parse('2026-12-08T10:10:00+09:00');
const futureSlot = {
  startsAt: '2026-12-08T11:00:00+09:00',
  endsAt: '2026-12-08T11:30:00+09:00',
};
const paymentUrl = 'https://checkout.example.test/hold-1';

type ChargerKey = { operatorId: string; stationId: string; chargerId: string };
type Charger = {
  charger: ChargerKey;
  distanceMetersFromGangnamStation: number;
  connectors: readonly string[];
};
type Rejected = { ok: false; code: string };
type HoldResult = { ok: true; holdId: string; expiresAt: number } | Rejected;
type PaymentLinkResult = { ok: true; paymentUrl: string } | Rejected;
type BookingMcp = {
  listTools(): Promise<readonly { name: string }[]> | readonly { name: string }[];
  callTool(name: 'search_chargers', input: Record<string, never>): Promise<{
    chargers: readonly { charger: ChargerKey }[];
  }>;
  callTool(name: 'hold_charger', input: {
    charger: ChargerKey;
    startsAt: string;
    endsAt: string;
  }): Promise<HoldResult>;
  callTool(name: 'request_payment_link', input: {
    holdId: string;
    approved?: boolean;
  }): Promise<PaymentLinkResult>;
};
type CreateBookingMcp = (options: {
  chargers: readonly Charger[];
  now: () => number;
  approvalsDir: string;
  createPaymentLink: (holdId: string) => Promise<string>;
}) => BookingMcp;

const chargers: readonly Charger[] = [
  { charger: { operatorId: 'op', stationId: 'inside', chargerId: '01' },
    distanceMetersFromGangnamStation: 400, connectors: ['CCS1'] },
  { charger: { operatorId: 'op', stationId: 'boundary', chargerId: '01' },
    distanceMetersFromGangnamStation: 1000, connectors: ['CHAdeMO', 'CCS1'] },
  { charger: { operatorId: 'op', stationId: 'outside', chargerId: '01' },
    distanceMetersFromGangnamStation: 1001, connectors: ['CCS1'] },
  { charger: { operatorId: 'op', stationId: 'incompatible', chargerId: '01' },
    distanceMetersFromGangnamStation: 400, connectors: ['CHAdeMO'] },
];
const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

async function setup() {
  expect(existsSync(entrypoint), '세 예약 도구를 제공하는 src/mcp/booking-mcp.ts가 필요하다').toBe(true);
  const { createBookingMcp } = await import(entrypoint) as { createBookingMcp: CreateBookingMcp };

  const directory = mkdtempSync(join(tmpdir(), 'ev-booking-mcp-'));
  temporaryDirectories.push(directory);
  const approvalsDir = join(directory, '.codex', 'approvals');
  mkdirSync(approvalsDir, { recursive: true });
  let clock = heldAt;
  const createPaymentLink = vi.fn<(holdId: string) => Promise<string>>().mockResolvedValue(paymentUrl);
  const mcp = createBookingMcp({ chargers, now: () => clock, approvalsDir, createPaymentLink });

  async function hold() {
    const result = await mcp.callTool('hold_charger', { charger: chargers[0].charger, ...futureSlot });
    if (!result.ok) throw new Error(`미래 예약 시간 임시 확보 실패: ${result.code}`);
    return result;
  }

  return {
    mcp,
    hold,
    createPaymentLink,
    setTime(time: number) { clock = time; },
    recordApproval(holdId: string) {
      // 터미널 명령으로 남기는 승인 파일을 임시 폴더에서 재현한다.
      writeFileSync(join(approvalsDir, `${holdId}.json`), JSON.stringify({ holdId }));
    },
  };
}

describe('실습 16 · 강남역 충전 예약 MCP 계약', () => {
  it('조회·임시 확보·결제 링크 도구 세 개를 노출한다', async () => {
    const { mcp } = await setup();

    const names = (await mcp.listTools()).map(({ name }) => name).sort();

    expect(names).toEqual(['hold_charger', 'request_payment_link', 'search_chargers']);
  });

  it('강남역에서 1km 이내의 CCS1 지원 충전기만 반환한다', async () => {
    const { mcp } = await setup();

    const result = await mcp.callTool('search_chargers', {});
    const found = result.chargers.map(({ charger }) => charger);

    expect(found).toHaveLength(2);
    expect(found).toEqual(expect.arrayContaining([chargers[0].charger, chargers[1].charger]));
  });

  it('미래 시간의 임시 확보는 생성 후 정확히 10분에 만료된다', async () => {
    const { hold } = await setup();

    const result = await hold();

    expect(result.holdId).toEqual(expect.any(String));
    expect(result.holdId).not.toBe('');
    expect(result.expiresAt).toBe(expiresAt);
  });

  it.each([
    ['과거', '2026-12-08T09:30:00+09:00', '2026-12-08T10:00:00+09:00'],
    ['현재', '2026-12-08T10:00:00+09:00', '2026-12-08T10:30:00+09:00'],
  ])('%s에 시작하는 예약은 INVALID_TIME으로 거절한다', async (_label, startsAt, endsAt) => {
    const { mcp } = await setup();

    const result = await mcp.callTool('hold_charger', { charger: chargers[0].charger, startsAt, endsAt });

    expect(result).toMatchObject({ ok: false, code: 'INVALID_TIME' });
  });

  it('모델이 approved: true를 보내도 승인 파일이 없으면 결제 링크를 발급하지 않는다', async () => {
    const { mcp, hold, createPaymentLink } = await setup();
    const { holdId } = await hold();

    const result = await mcp.callTool('request_payment_link', { holdId, approved: true });

    expect(result).toMatchObject({ ok: false });
    expect(result).not.toHaveProperty('paymentUrl');
    expect(createPaymentLink).not.toHaveBeenCalled();
  });

  it('다른 점유의 승인 파일로 결제 링크를 발급하지 않는다', async () => {
    const { mcp, hold, recordApproval, createPaymentLink } = await setup();
    const { holdId } = await hold();
    recordApproval(`${holdId}-another`);

    const result = await mcp.callTool('request_payment_link', { holdId });

    expect(result).toMatchObject({ ok: false });
    expect(result).not.toHaveProperty('paymentUrl');
    expect(createPaymentLink).not.toHaveBeenCalled();
  });

  it('해당 점유의 승인 파일이 있으면 만료 1ms 전에 결제 링크를 발급한다', async () => {
    const { mcp, hold, recordApproval, setTime, createPaymentLink } = await setup();
    const { holdId } = await hold();
    recordApproval(holdId);
    setTime(expiresAt - 1);

    const result = await mcp.callTool('request_payment_link', { holdId });

    expect(result).toMatchObject({ ok: true, paymentUrl });
    expect(createPaymentLink).toHaveBeenCalledExactlyOnceWith(holdId);
  });

  it.each([
    ['만료 정각', expiresAt],
    ['만료 1ms 후', expiresAt + 1],
  ] as const)('승인 파일이 있어도 %s에는 HOLD_EXPIRED로 거절한다', async (_label, time) => {
    const { mcp, hold, recordApproval, setTime, createPaymentLink } = await setup();
    const { holdId } = await hold();
    recordApproval(holdId);
    setTime(time);

    const result = await mcp.callTool('request_payment_link', { holdId });

    expect(result).toMatchObject({ ok: false, code: 'HOLD_EXPIRED' });
    expect(result).not.toHaveProperty('paymentUrl');
    expect(createPaymentLink).not.toHaveBeenCalled();
  });
});
