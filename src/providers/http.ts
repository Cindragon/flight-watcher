import { TransientError } from '../retry';

// Google Flights searches are run live by the API and can be slow.
const TIMEOUT_MS = 60_000;

/** 429 is left out: it can mean the quota is used up, which a retry won't fix. */
export function isTransientStatus(status: number): boolean {
  return status === 408 || status >= 500;
}

/**
 * GETs JSON. Connection errors, timeouts and unreadable success responses
 * become TransientError. Messages never include the URL: it may carry a key.
 */
export async function getJson<T extends object>(
  fetchImpl: typeof fetch,
  label: string,
  url: string,
  headers?: Record<string, string>,
): Promise<{ res: Response; body: Partial<T> }> {
  let res: Response;
  let text: string;
  try {
    res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    text = await res.text();
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'TimeoutError' ? `no response in ${TIMEOUT_MS / 1000}s` : 'connection failed';
    throw new TransientError(`${label}: ${reason}`);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    // An error page is reported by its status code; a "success" must be readable.
    if (res.ok) throw new TransientError(`${label} ${res.status}: unreadable response`);
    body = {};
  }
  return { res, body: body as Partial<T> };
}
