// Retry with exponential backoff and jitter.
export type RetryOptions = {
  maxRetries?: number;
  baseMs?: number;
  maxMs?: number;
  sleep?: (ms: number) => Promise<void>; // injectable, so tests do not wait
  random?: () => number;                 // injectable, so delays are predictable
};

export function isRetryable(error: any): boolean {
  if (typeof error?.retryable === "boolean") return error.retryable;
  const status = error?.status;
  if (typeof status === "number") return [408, 409, 429].includes(status) || status >= 500;
  return ["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED"].includes(error?.code);
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const {
    maxRetries = 3,
    baseMs = 500,
    maxMs = 8000,
    sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)),
    random = Math.random,
  } = options;

  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error: any) {
      if (attempt >= maxRetries || !isRetryable(error)) throw error;
      const backoff = Math.min(maxMs, baseMs * 2 ** attempt);
      const jittered = backoff / 2 + random() * (backoff / 2);
      // A server-provided retry-after (seconds) takes priority.
      const retryAfter = Number(error?.retryAfter);
      await sleep(retryAfter > 0 ? retryAfter * 1000 : jittered);
    }
  }
}
