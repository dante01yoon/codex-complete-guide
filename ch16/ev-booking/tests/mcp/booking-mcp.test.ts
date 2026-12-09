import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ChargerKey = { operatorId: string; stationId: string; chargerId: string };
type Charger = ChargerKey & { chgerType: string; distanceMeters: number };
type ToolError = { code: string };
type Hold = { holdId: string; expiresAt: number };
type BookingMcpTools = {
  search_chargers(input: Record<string, never>): Promise<{ chargers: Charger[] }>;
  hold_charger(input: { charger: ChargerKey; startsAt: number; endsAt: number }): Promise<Hold | ToolError>;
  request_payment_link(input: { holdId: string }): Promise<{ paymentLink: string } | ToolError>;
};
type CreateBookingMcpTools = (options: {
  chargers: readonly Charger[];
  now: () => number;
  approvalsDir: string;
  issuePaymentLink: (holdId: string) => Promise<string>;
}) => BookingMcpTools;

const initialTime = Date.parse('2026-12-09T10:00:00+09:00');
const expiresAt = Date.parse('2026-12-09T10:10:00+09:00');
const paymentLink = 'https://payment.example.test/booking';
const charger = { operatorId: 'operator-1', stationId: 'station-1', chargerId: 'near-ccs1' };
const chargers: Charger[] = [
  { ...charger, chgerType: '04', distanceMeters: 999 },
  { ...charger, chargerId: 'boundary-combination', chgerType: '05', distanceMeters: 1000 },
  { ...charger, chargerId: 'outside-ccs1', chgerType: '04', distanceMeters: 1001 },
  { ...charger, chargerId: 'inside-chademo', chgerType: '01', distanceMeters: 500 },
];
const slot = {
  charger,
  startsAt: Date.parse('2026-12-09T11:00:00+09:00'),
  endsAt: Date.parse('2026-12-09T11:30:00+09:00'),
};

describe('강남역 충전기 예약 MCP 도구', () => {
  let now: number;
  let approvalsDir: string;
  const issuePaymentLink = vi.fn(async (_holdId: string) => paymentLink);

  beforeEach(async () => {
    now = initialTime;
    approvalsDir = await mkdtemp(join(tmpdir(), 'ev-booking-mcp-'));
    issuePaymentLink.mockClear();
  });

  afterEach(async () => {
    await rm(approvalsDir, { recursive: true, force: true });
  });

  async function loadTools() {
    const modulePath = '../../src/mcp/booking-mcp.ts';
    expect(existsSync(new URL(modulePath, import.meta.url)), '예약 MCP 도구 모듈이 존재해야 한다').toBe(true);
    const { createBookingMcpTools } = (await import(modulePath)) as {
      createBookingMcpTools: CreateBookingMcpTools;
    };
    return createBookingMcpTools({ chargers, now: () => now, approvalsDir, issuePaymentLink });
  }

  async function placeHold(tools: BookingMcpTools): Promise<Hold> {
    const result = await tools.hold_charger(slot);
    expect(result).toMatchObject({ holdId: expect.any(String), expiresAt });
    if ('code' in result) throw new Error(`점유 생성 실패: ${result.code}`);
    expect(result.holdId).not.toBe('');
    return result;
  }

  async function writeApproval(holdId: string) {
    await writeFile(join(approvalsDir, `${holdId}.json`), JSON.stringify({ holdId }));
  }

  it('검색, 임시 점유, 결제 링크 요청 도구를 공개한다', async () => {
    const tools = await loadTools();
    expect(Object.keys(tools).sort()).toEqual(['hold_charger', 'request_payment_link', 'search_chargers']);
  });

  it('강남역 1km 이내에서 CCS1을 지원하는 충전기만 검색한다', async () => {
    const tools = await loadTools();
    const result = await tools.search_chargers({});
    expect(result.chargers.map(({ chargerId }) => chargerId).sort()).toEqual([
      'boundary-combination',
      'near-ccs1',
    ]);
  });

  it.each([
    { label: '과거', startsAt: Date.parse('2026-12-09T09:30:00+09:00') },
    { label: '현재와 동일한', startsAt: initialTime },
  ])('$label 시작 시각을 INVALID_TIME으로 거절한다', async ({ startsAt }) => {
    const tools = await loadTools();
    const endsAt = startsAt + 30 * 60 * 1000;
    expect(await tools.hold_charger({ ...slot, startsAt, endsAt })).toMatchObject({ code: 'INVALID_TIME' });
    expect(issuePaymentLink).not.toHaveBeenCalled();
  });

  it('미래 슬롯을 확보하면 시연용 현재 시각부터 정확히 10분 뒤에 만료된다', async () => {
    const tools = await loadTools();
    await placeHold(tools);
    expect(issuePaymentLink).not.toHaveBeenCalled();
  });

  it('승인 파일 없이 모델이 approved: true를 보내도 결제 링크를 만들지 않는다', async () => {
    const tools = await loadTools();
    const { holdId } = await placeHold(tools);
    const modelInput = { holdId, approved: true };
    expect(await tools.request_payment_link(modelInput)).toMatchObject({ code: expect.any(String) });
    expect(issuePaymentLink).not.toHaveBeenCalled();
  });

  it('다른 점유의 승인 파일로 결제 링크를 만들지 않는다', async () => {
    const tools = await loadTools();
    const { holdId } = await placeHold(tools);
    await writeApproval(`${holdId}-another`);
    expect(await tools.request_payment_link({ holdId })).toMatchObject({ code: expect.any(String) });
    expect(issuePaymentLink).not.toHaveBeenCalled();
  });

  it('해당 점유의 승인 파일이 있으면 만료 1ms 전에 결제 링크를 발급한다', async () => {
    const tools = await loadTools();
    const { holdId } = await placeHold(tools);
    await writeApproval(holdId);
    now = expiresAt - 1;
    expect(await tools.request_payment_link({ holdId })).toMatchObject({ paymentLink });
    expect(issuePaymentLink).toHaveBeenCalledExactlyOnceWith(holdId);
  });

  it.each([
    { label: '만료 정각', requestedAt: expiresAt },
    { label: '만료 1ms 후', requestedAt: expiresAt + 1 },
  ])('$label에 승인 파일이 있어도 HOLD_EXPIRED로 거절한다', async ({ requestedAt }) => {
    const tools = await loadTools();
    const { holdId } = await placeHold(tools);
    await writeApproval(holdId);
    now = requestedAt;
    expect(await tools.request_payment_link({ holdId })).toMatchObject({ code: 'HOLD_EXPIRED' });
    expect(issuePaymentLink).not.toHaveBeenCalled();
  });
});
