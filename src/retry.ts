/** A failure that may well succeed if the same request is sent again. */
export class TransientError extends Error {
  override name = 'TransientError';
}

export interface RetryOptions {
  /** Total tries, including the first one. */
  attempts?: number;
  baseDelayMs?: number;
  onRetry?: (error: TransientError, nextAttempt: number, delayMs: number) => void;
  sleep?: (ms: number) => Promise<unknown>;
  random?: () => number;
}

/**
 * Retries `task` on TransientError only, with exponential backoff and jitter:
 * each wait is 50–100% of baseDelayMs * 2^n. Any other error is thrown at once.
 * Use it only for operations that are safe to repeat, such as searches.
 */
export async function withRetry<T>(task: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { attempts = 3, baseDelayMs = 5_000, onRetry, random = Math.random } = options;
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (err) {
      if (!(err instanceof TransientError) || attempt >= attempts) throw err;
      const delayMs = Math.round(baseDelayMs * 2 ** (attempt - 1) * (0.5 + random() / 2));
      onRetry?.(err, attempt + 1, delayMs);
      await sleep(delayMs);
    }
  }
}
