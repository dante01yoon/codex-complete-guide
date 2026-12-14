import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { DEFAULT_APPROVALS_DIR, isHoldId, recordApproval } from './approvals.ts';

async function main() {
  const [holdId, ...extra] = process.argv.slice(2);
  if (!isHoldId(holdId) || extra.length > 0) {
    throw new Error('사용법 npm run approve -- <holdId>');
  }

  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error('대화형 터미널에서 실행하세요.');
  }

  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    stdout.write(`임시 확보 ${holdId}의 3,000원 테스트 결제 링크 요청을 승인합니다.\n`);
    const answer = await terminal.question('승인하려면 화면에 표시된 임시 확보 ID를 입력하세요.\n> ');
    if (answer.trim() !== holdId) {
      throw new Error('임시 확보 ID가 일치하지 않아 승인 요청을 종료합니다.');
    }
    await recordApproval(DEFAULT_APPROVALS_DIR, holdId);
    stdout.write('승인을 기록했습니다. 임시 확보 기한 안에 결제 링크를 요청하세요.\n');
  } finally {
    terminal.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
