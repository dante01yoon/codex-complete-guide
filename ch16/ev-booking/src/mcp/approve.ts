import { mkdir, writeFile } from 'node:fs/promises';
import { approvalFilePath, approvalsDir, hasApproval, holdIdSchema } from './approval-file.ts';

const [, , holdId, ...extra] = process.argv;

if (extra.length > 0 || !holdIdSchema.safeParse(holdId).success) {
  console.error('사용법: npm run approve -- <holdId>');
  process.exitCode = 1;
} else {
  try {
    await mkdir(approvalsDir, { recursive: true, mode: 0o700 });
    await writeFile(approvalFilePath(approvalsDir, holdId), JSON.stringify({ holdId }) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
    console.log(`점유 ${holdId}의 승인 파일을 기록했습니다.`);
  } catch (error) {
    const alreadyApproved = (error as NodeJS.ErrnoException).code === 'EEXIST' &&
      await hasApproval(approvalsDir, holdId);
    if (alreadyApproved) {
      console.log(`점유 ${holdId}의 승인 파일이 이미 있습니다.`);
    } else {
      console.error(`점유 ${holdId}의 승인 파일을 기록하지 못했습니다.`);
      process.exitCode = 1;
    }
  }
}
