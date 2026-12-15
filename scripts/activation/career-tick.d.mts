export function tick(
  state: Record<string, unknown>,
  token: () => string,
  send: typeof fetch,
  now?: number,
): Promise<void>;
