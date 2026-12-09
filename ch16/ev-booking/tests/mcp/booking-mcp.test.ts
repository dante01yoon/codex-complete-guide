import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';

const runCommand = promisify(execFile);
const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const clockStartsAt = Date.parse('2026-12-09T09:00:00+09:00');
const holdExpiresAt = Date.parse('2026-12-09T09:10:00+09:00');
const startsAt = '2026-12-10T15:00:00+09:00';
const endsAt = '2026-12-10T15:30:00+09:00';
const paymentUrl = 'https://payment.example.test/booking';
const search = { place: '강남역', connector: 'CCS1', startsAt, durationMinutes: 30 };
const hold = { chargerId: 'nearby', startsAt, durationMinutes: 30 };
const chargers = [
  { chargerId: 'nearby', connector: 'CCS1', distanceMeters: 999 },
  { chargerId: 'on-boundary', connector: 'CCS1', distanceMeters: 1000 },
  { chargerId: 'outside', connector: 'CCS1', distanceMeters: 1001 },
  { chargerId: 'incompatible', connector: 'CHAdeMO', distanceMeters: 200 },
];

const temporaryWorkspaces: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryWorkspaces.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function setupBookingMcp() {
  const { createBookingMcp } = await import('../../src/mcp/booking-server.js');
  const workspaceRoot = await mkdtemp(join(tmpdir(), 'ev-booking-mcp-'));
  temporaryWorkspaces.push(workspaceRoot);

  let currentTime = clockStartsAt;
  const findChargers = vi.fn(async (place: string) => place === '강남역' ? chargers : []);
  const issuePaymentLink = vi.fn(async (_request: { holdId: string; amount: number }) => paymentUrl);
  const server = createBookingMcp({ now: () => currentTime, workspaceRoot, findChargers, issuePaymentLink });

  async function createHold() {
    const result = await server.callTool('hold_charger', hold);
    expect(result).toMatchObject({ ok: true, holdId: expect.any(String) });
    if (!result.ok || !('holdId' in result)) throw new Error('임시 확보 결과에 holdId가 필요합니다.');
    expect(result.holdId).not.toBe('');
    return result;
  }

  return {
    server,
    workspaceRoot,
    findChargers,
    issuePaymentLink,
    createHold,
    setTime(time: number) {
      currentTime = time;
    },
  };
}

function approvalPath(workspaceRoot: string, holdId: string) {
  return join(workspaceRoot, '.codex', 'approvals', `${holdId}.json`);
}

async function writeApproval(workspaceRoot: string, fileHoldId: string, approvedHoldId: string) {
  await mkdir(join(workspaceRoot, '.codex', 'approvals'), { recursive: true });
  await writeFile(approvalPath(workspaceRoot, fileHoldId), JSON.stringify({ holdId: approvedHoldId }));
}

describe('MCP 충전 예약', () => {
  it('강남역 반경 1km 이내에서 커넥터가 호환되는 충전기를 반환한다', async () => {
    const { server, findChargers } = await setupBookingMcp();

    const result = await server.callTool('search_chargers', search);

    expect(findChargers).toHaveBeenCalledWith('강남역');
    expect(result).toMatchObject({
      ok: true,
      chargers: expect.arrayContaining([
        expect.objectContaining({ chargerId: 'nearby' }),
        expect.objectContaining({ chargerId: 'on-boundary' }),
      ]),
    });
    expect(result).toHaveProperty('chargers.length', 2);
  });

  it.each([
    ['과거', '2026-12-09T08:30:00+09:00'],
    ['현재', '2026-12-09T09:00:00+09:00'],
  ])('%s 시점에 시작하는 슬롯은 조회와 임시 확보에서 거절한다', async (_label, invalidStartsAt) => {
    const { server } = await setupBookingMcp();

    await expect(server.callTool('search_chargers', { ...search, startsAt: invalidStartsAt }))
      .resolves.toMatchObject({ ok: false, code: 'INVALID_TIME' });
    await expect(server.callTool('hold_charger', { ...hold, startsAt: invalidStartsAt }))
      .resolves.toMatchObject({ ok: false, code: 'INVALID_TIME' });
  });

  it('30분 슬롯을 임시 확보하고 서버 시각에서 10분 뒤 만료 시각을 반환한다', async () => {
    const { createHold } = await setupBookingMcp();

    const result = await createHold();

    expect(result).toMatchObject({ startsAt: expect.any(String), endsAt: expect.any(String), expiresAt: expect.any(String) });
    expect(Date.parse(result.startsAt)).toBe(Date.parse(startsAt));
    expect(Date.parse(result.endsAt)).toBe(Date.parse(endsAt));
    expect(Date.parse(result.expiresAt)).toBe(holdExpiresAt);
  });

  it('만료 1ms 전에는 겹치는 슬롯을 제외하고 만료 정각부터 다시 임시 확보할 수 있다', async () => {
    const { server, createHold, setTime } = await setupBookingMcp();
    const original = await createHold();

    setTime(holdExpiresAt - 1);
    await expect(server.callTool('search_chargers', search)).resolves.toMatchObject({
      ok: true,
      chargers: [expect.objectContaining({ chargerId: 'on-boundary' })],
    });
    await expect(server.callTool('hold_charger', hold)).resolves.toMatchObject({ ok: false });

    setTime(holdExpiresAt);
    const replacement = await createHold();
    expect(replacement.holdId).not.toBe(original.holdId);
  });

  it.each([
    ['파일이 없음', {}],
    ['파일이 없고 모델의 approved 인자가 true임', { approved: true }],
  ])('%s 상태에서는 결제 링크 발급을 거절한다', async (_label, args) => {
    const { server, createHold, issuePaymentLink } = await setupBookingMcp();
    const { holdId } = await createHold();

    await expect(server.callTool('request_payment_link', { holdId, ...args }))
      .resolves.toMatchObject({ ok: false, code: 'APPROVAL_REQUIRED' });
    expect(issuePaymentLink).not.toHaveBeenCalled();
  });

  it('파일 이름은 같아도 JSON에 다른 점유 ID가 있으면 결제 링크 발급을 거절한다', async () => {
    const { server, createHold, workspaceRoot, issuePaymentLink } = await setupBookingMcp();
    const { holdId } = await createHold();
    await writeApproval(workspaceRoot, holdId, `${holdId}-different`);

    await expect(server.callTool('request_payment_link', { holdId }))
      .resolves.toMatchObject({ ok: false, code: 'APPROVAL_REQUIRED' });
    expect(issuePaymentLink).not.toHaveBeenCalled();
  });

  it('package.json에 터미널 승인 명령을 등록한다', async () => {
    const manifest = JSON.parse(await readFile(join(projectRoot, 'package.json'), 'utf8'));

    expect(manifest.scripts?.approve).toEqual(expect.any(String));
    expect(manifest.scripts.approve.trim()).not.toBe('');
  });

  it('터미널에서 점유를 승인하면 만료 1ms 전 3,000원 결제 링크를 발급한다', async () => {
    const { server, createHold, setTime, workspaceRoot, issuePaymentLink } = await setupBookingMcp();
    const { holdId } = await createHold();

    await runCommand('npm', ['run', 'approve', '--', holdId], {
      cwd: projectRoot,
      env: { ...process.env, EV_BOOKING_WORKSPACE_ROOT: workspaceRoot },
    });
    const approval = JSON.parse(await readFile(approvalPath(workspaceRoot, holdId), 'utf8'));
    expect(approval).toMatchObject({ holdId });

    setTime(holdExpiresAt - 1);
    await expect(server.callTool('request_payment_link', { holdId }))
      .resolves.toMatchObject({ ok: true, paymentUrl });
    expect(issuePaymentLink).toHaveBeenCalledExactlyOnceWith({ holdId, amount: 3000 });
  });

  it.each([
    ['만료 정각', 0],
    ['만료 1ms 후', 1],
  ])('승인 파일이 있어도 %s에는 결제 링크 발급을 거절한다', async (_label, elapsed) => {
    const { server, createHold, setTime, workspaceRoot, issuePaymentLink } = await setupBookingMcp();
    const { holdId } = await createHold();
    await writeApproval(workspaceRoot, holdId, holdId);

    setTime(holdExpiresAt + elapsed);
    await expect(server.callTool('request_payment_link', { holdId }))
      .resolves.toMatchObject({ ok: false, code: 'HOLD_EXPIRED' });
    expect(issuePaymentLink).not.toHaveBeenCalled();
  });
});
