import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const approvalsDir = fileURLToPath(new URL('../../.codex/approvals/', import.meta.url));
export const holdIdSchema = z.uuidv4();

export function approvalFilePath(directory: string, holdId: string): string {
  return join(directory, `${holdIdSchema.parse(holdId)}.json`);
}

export async function hasApproval(directory: string, holdId: string): Promise<boolean> {
  try {
    const file = await open(
      approvalFilePath(directory, holdId),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      if (!(await file.stat()).isFile()) return false;
      const approval: unknown = JSON.parse(await file.readFile('utf8'));
      return z.object({ holdId: holdIdSchema }).safeParse(approval).data?.holdId === holdId;
    } finally {
      await file.close();
    }
  } catch {
    return false;
  }
}
