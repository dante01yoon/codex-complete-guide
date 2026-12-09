import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { approvalPath, resolveWorkspaceRoot } from '#mcp/approval-path';

try {
  const [holdId, ...extraArgs] = process.argv.slice(2);
  if (!holdId || extraArgs.length) {
    throw new Error('Usage: npm run approve -- <holdId>');
  }

  const path = approvalPath(resolveWorkspaceRoot(), holdId);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, `${JSON.stringify({ holdId })}\n`, { flag: 'wx', mode: 0o600 });
    await rename(temporaryPath, path);
  } finally {
    await rm(temporaryPath, { force: true });
  }
  console.log(`Approved ${holdId}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
