import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { defaultApprovalsDir } from './booking-mcp.ts';

const holdId = process.argv[2];
const holdIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

if (process.argv.length !== 3 || !holdIdPattern.test(holdId)) {
  console.error('사용법은 npm run approve -- <holdId>입니다. 임시 점유 도구가 반환한 ID를 입력하세요.');
  process.exitCode = 1;
} else {
  const approvalPath = join(defaultApprovalsDir, `${holdId}.json`);
  const temporaryPath = join(defaultApprovalsDir, `.${randomUUID()}.tmp`);
  try {
    await mkdir(defaultApprovalsDir, { recursive: true, mode: 0o700 });
    await writeFile(temporaryPath, `${JSON.stringify({ holdId })}\\n`, { flag: 'wx', mode: 0o600 });
    await rename(temporaryPath, approvalPath);
    console.log(`임시 점유 ${holdId}의 결제 링크 발급을 승인했습니다.`);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    console.error('승인 파일을 저장할 수 없습니다.', error);
    process.exitCode = 1;
  }
}
