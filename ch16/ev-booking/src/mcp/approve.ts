import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { approvalsDir, holdDatabasePath } from '#src/mcp/demo-state';
import { createHoldStore } from '#src/mcp/hold-store';

function approve() {
  const [holdId, ...extra] = process.argv.slice(2);
  if (!holdId || extra.length || !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/.test(holdId)) {
    throw new Error('사용법: npm run approve -- <holdId>');
  }

  const holds = createHoldStore(holdDatabasePath, true);
  const hold = holds.find(holdId);
  holds.close();
  if (!hold || Date.now() >= hold.expiresAtMs) throw new Error('승인할 수 있는 임시 점유가 없습니다.');

  mkdirSync(approvalsDir, { recursive: true, mode: 0o700 });
  const pending = join(approvalsDir, `.${randomUUID()}.tmp`);
  try {
    writeFileSync(pending, JSON.stringify({ holdId }), { mode: 0o600, flag: 'wx' });
    if (Date.now() >= hold.expiresAtMs) throw new Error('임시 점유가 만료되었습니다.');
    renameSync(pending, join(approvalsDir, `${holdId}.json`));
  } finally {
    rmSync(pending, { force: true });
  }
  console.log(`결제 링크 요청을 승인했습니다. ${holdId}`);
}

try {
  approve();
} catch (error) {
  console.error(error instanceof Error ? error.message : '결제 링크 요청을 승인하지 못했습니다.');
  process.exitCode = 1;
}
