const configuredPort = Number(process.env.EV_BOOKING_PORT ?? 5180);
if (!Number.isInteger(configuredPort) || configuredPort < 1 || configuredPort > 65535) {
  throw new Error('EV_BOOKING_PORT는 1부터 65535 사이의 정수여야 합니다.');
}

export const checkoutPort = configuredPort;
