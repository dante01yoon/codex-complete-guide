import { constants } from 'node:fs';
import { mkdir, mkdtemp, open, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const DEFAULT_APPROVALS_DIR = resolve(import.meta.dirname, '../../.codex/approvals');

export function isHoldId(holdId: string | undefined): holdId is string {
  return typeof holdId === 'string' &&
    /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(holdId);
}

export async function hasApproval(directory: string, holdId: string): Promise<boolean> {
  if (!isHoldId(holdId)) {
    return false;
  }

  try {
    const file = await open(
      join(directory, `${holdId}.json`),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > 1024) {
        return false;
      }
      const approval: unknown = JSON.parse(await file.readFile('utf8'));
      return typeof approval === 'object' && approval !== null &&
        'holdId' in approval && approval.holdId === holdId;
    } finally {
      await file.close();
    }
  } catch {
    return false;
  }
}

export async function recordApproval(directory: string, holdId: string): Promise<void> {
  if (!isHoldId(holdId)) {
    throw new Error('유효한 임시 확보 ID를 입력하세요.');
  }

  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporaryDirectory = await mkdtemp(join(directory, '.approval-'));
  try {
    const approvalPath = join(temporaryDirectory, `${holdId}.json`);
    await writeFile(approvalPath, JSON.stringify({ holdId }) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
    await rename(approvalPath, join(directory, `${holdId}.json`));
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}
