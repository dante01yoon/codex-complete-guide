import type { BookingMcpOptions } from './booking-mcp.ts';

const demoStart = Date.parse('2026-12-09T10:00:00+09:00');
const processStart = performance.now();

export default {
  chargers: [{
    operatorId: 'demo-operator',
    stationId: 'demo-station',
    chargerId: 'demo-ccs1',
    chgerType: '04',
    distanceMeters: 999,
    reservable: true,
  }],
  now: () => demoStart + Math.floor(performance.now() - processStart),
  issuePaymentLink: async (holdId) => `https://payment.example.test/booking/${holdId}`,
} satisfies Omit<BookingMcpOptions, 'approvalsDir'>;
