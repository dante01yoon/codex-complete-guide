import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHoldStore } from '../../src/mcp/booking-holds.ts';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const station = {
  busiId: 'BT',
  statId: 'BT000138',
  chgerId: '01',
  statNm: '역삼문화공원 공영주차장',
  addr: '서울특별시 강남구 테헤란로7길 32',
  lat: '37.50224832',
  lng: '127.0299744',
  zcode: '11',
  chgerType: '04',
  useTime: '24시간 이용가능',
  limitYn: 'N',
  delYn: 'N',
  stat: '2',
  statUpdDt: '20261005205359',
};
const charger = { operatorId: station.busiId, stationId: station.statId, chargerId: station.chgerId };
const halfHourMs = 30 * 60_000;

describe('실습 16 · 11장 검색 및 15장 결제 화면 연결', () => {
  let directory: string;
  let checkoutProject: string;
  let mcp: Client;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'ev-booking-chapters-'));
    checkoutProject = join(directory, 'ev-booking');
    const data = join(directory, 'ev-map', 'data');
    await Promise.all([
      mkdir(join(checkoutProject, '.codex', 'approvals'), { recursive: true }),
      mkdir(data, { recursive: true }),
    ]);

    // Reproduce the Chapter 11 snapshot format with one real charger and two filter controls.
    const records = [
      station,
      { ...station, chgerId: '02', chgerType: '01' },
      { ...station, statId: 'FAR00001', statNm: '반경 밖 충전소', lat: '37.53' },
    ];
    const dashboard = {
      version: 1,
      meta: { stationCount: 2, chargerCount: 3, counts: [3, 0, 0, 0] },
      stations: [
        [station.statId, station.statNm, station.addr, 127.029974, 37.502248, [2, 0, 0, 0], station.statUpdDt],
        ['FAR00001', '반경 밖 충전소', station.addr, 127.029974, 37.53, [1, 0, 0, 0], station.statUpdDt],
      ],
    };
    // The production entrypoints run against a disposable copy with no checkout keys.
    await Promise.all([
      cp(join(projectRoot, 'src'), join(checkoutProject, 'src'), { recursive: true }),
      cp(join(projectRoot, 'package.json'), join(checkoutProject, 'package.json')),
      symlink(join(projectRoot, 'node_modules'), join(checkoutProject, 'node_modules'), 'dir'),
      writeFile(join(data, 'stations.json'), JSON.stringify(records)),
      writeFile(join(data, 'status.json'), '[]'),
      writeFile(join(data, 'dashboard.json'), JSON.stringify(dashboard)),
    ]);

    mcp = new Client({ name: 'chapter-connections-test', version: '1.0.0' });
    await mcp.connect(new StdioClientTransport({
      command: process.execPath,
      args: ['src/mcp/server.ts'],
      cwd: checkoutProject,
      stderr: 'pipe',
    }));
  });

  afterEach(async () => {
    try {
      await mcp?.close();
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
  });

  it('11장 원본에서 강남역 1km 이내의 CCS1 충전기를 찾는다', async () => {
    const result = await mcp.callTool({ name: 'search_chargers', arguments: {} });
    expect(result.structuredContent).toEqual({
      chargers: [
        expect.objectContaining({
          charger,
          name: station.statNm,
          connectors: expect.arrayContaining(['CCS1']),
          distanceMetersFromGangnamStation: expect.any(Number),
        }),
      ],
    });
    const { chargers } = result.structuredContent as {
      chargers: { distanceMetersFromGangnamStation: number }[];
    };
    expect(chargers[0].distanceMetersFromGangnamStation).toBeGreaterThan(0);
    expect(chargers[0].distanceMetersFromGangnamStation).toBeLessThanOrEqual(1000);
  });

  it('승인된 링크를 열면 15장 결제 화면에 같은 점유의 예약 정보가 표시된다', async () => {
    // Seed the real hold store so checkout Red is independent of search Red.
    const heldAt = Date.now();
    const startsAt = (Math.floor(heldAt / halfHourMs) + 1) * halfHourMs;
    const endsAt = startsAt + halfHourMs;
    const hold = createHoldStore(join(checkoutProject, '.codex', 'mcp-holds.sqlite'), () => heldAt)
      .reserve({ charger, startsAt, endsAt, driverId: 'mcp-demo' });
    expect(hold.ok).toBe(true);
    if (!hold.ok) throw new Error(hold.code);
    const approval = join(checkoutProject, '.codex', 'approvals', `${hold.holdId}.json`);
    await writeFile(approval, JSON.stringify({ holdId: hold.holdId }));

    const result = await mcp.callTool({ name: 'request_payment_link', arguments: { holdId: hold.holdId } });
    expect(result.structuredContent).toMatchObject({ ok: true, paymentUrl: expect.any(String) });
    const { paymentUrl } = result.structuredContent as { paymentUrl: string };
    const checkoutUrl = new URL(paymentUrl);
    expect(checkoutUrl.origin).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):5180$/);

    const checkout = spawn(process.execPath, ['src/demo/server.mjs'], {
      cwd: checkoutProject,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const exited = once(checkout, 'exit');
    try {
      await Promise.race([
        once(checkout.stdout, 'data', { signal: AbortSignal.timeout(2000) }),
        exited.then(([code]) => { throw new Error(`15장 결제 서버 시작 실패 (종료 코드 ${code})`); }),
      ]);
      const response = await fetch(checkoutUrl, { signal: AbortSignal.timeout(2000) });
      expect(response.status).toBe(200);
      const body = await response.text();
      const kstTime = new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul',
      });
      expect(body).toContain('충전 예약 결제');
      expect(body).toContain(station.statNm);
      expect(body).toContain(kstTime.format(startsAt));
      expect(body).toContain(kstTime.format(endsAt));
      expect(body).toContain('3,000원');
      expect(body).toContain('결제 설정 필요');

      await rm(approval);
      const denied = await fetch(checkoutUrl, { signal: AbortSignal.timeout(2000) });
      expect(denied.status).toBe(403);
    } finally {
      checkout.kill();
      await exited;
    }
  });
});
