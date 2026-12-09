import { once } from 'node:events';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { devServerUrl, startDevServer } from '../../src/dev-server.js';

// Each card represents an independent demo scenario with one confirmed booking.
const scenarios = [
  { name: /^2시간.+남음$/, refund: '3,000원' },
  { name: '1시간 남음', refund: '1,500원' },
  { name: '20분 남음', refund: '0원' },
];

it('내 예약에서 시연 예약 세 건의 예상 환불액을 보고 각각 모의 취소한다', async () => {
  const server = startDevServer();
  try {
    await once(server, 'listening');
    const browser = await chromium.launch({ channel: 'chrome', timeout: 10_000 });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(3_000);
      const response = await page.goto(devServerUrl(server));
      expect(response?.status()).toBe(200);
      expect(await page.getByRole('heading', { name: '내 예약', exact: true }).count(),
        '내 예약 제목이 보여야 한다').toBe(1);

      const cards = scenarios.map(({ name, refund }) => ({
        card: page.getByRole('region', { name, exact: true }),
        refund,
      }));
      for (const { card, refund } of cards) {
        await card.getByText('예약 확정', { exact: true }).waitFor();
        await card.getByText(`예상 환불액 ${refund}`, { exact: true }).waitFor();
      }

      for (const [index, { card, refund }] of cards.entries()) {
        const cancelButton = card.getByRole('button', { name: '모의 취소', exact: true });
        const dialog = page.getByRole('dialog', { name: '예약을 모의 취소할까요?' });
        await cancelButton.click();
        await dialog.getByText(`예상 환불액 ${refund}`, { exact: true }).waitFor();
        await card.getByText('예약 확정', { exact: true }).waitFor();

        await dialog.getByRole('button', { name: '돌아가기', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
        await card.getByText('예약 확정', { exact: true }).waitFor();

        await cancelButton.click();
        await dialog.getByRole('button', { name: '취소 확정', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
        await card.getByText('예약 취소됨', { exact: true }).waitFor();
        await card.getByText(`모의 환불액 ${refund}`, { exact: true }).waitFor();
        if (await cancelButton.count()) expect(await cancelButton.isEnabled()).toBe(false);

        for (const pending of cards.slice(index + 1)) {
          await pending.card.getByText('예약 확정', { exact: true }).waitFor();
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
