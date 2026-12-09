import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));

export function resolveWorkspaceRoot(workspaceRoot?: string): string {
  return resolve(workspaceRoot ?? (process.env.EV_BOOKING_WORKSPACE_ROOT || projectRoot));
}

export function approvalPath(workspaceRoot: string, holdId: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(holdId)) {
    throw new Error('Invalid hold ID');
  }

  return join(workspaceRoot, '.codex', 'approvals', `${holdId}.json`);
}

export async function hasApproval(workspaceRoot: string, holdId: string): Promise<boolean> {
  try {
    const approval: unknown = JSON.parse(await readFile(approvalPath(workspaceRoot, holdId), 'utf8'));
    return typeof approval === 'object' && approval !== null &&
      'holdId' in approval && approval.holdId === holdId;
  } catch {
    return false;
  }
}
