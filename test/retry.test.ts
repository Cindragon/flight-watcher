import { expect, it, vi } from 'vitest';
import { searchApiProvider } from '../src/providers/searchapi';
import { serpApiProvider } from '../src/providers/serpapi';
import { TransientError, withRetry } from '../src/retry';

const watch = { id: 'w', label: 'w', from: 'TPE', to: 'KIX', outbound: '2027-03-19', return: '2027-03-24' };
const good = { best_flights: [{ price: 100 }] };
const unrecognized = { error: "Google Flights doesn't recognize `TPE` in departure_id and `KIX` in arrival_id." };

/** Answers each call with the next step; the last one repeats. */
function scripted(...steps: (Error | [number, unknown])[]) {
  let i = 0;
  return vi.fn(async () => {
    const step = steps[Math.min(i++, steps.length - 1)];
    if (step instanceof Error) throw step;
    const [status, body] = step;
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  });
}

const run = (provider: ReturnType<typeof searchApiProvider>, delays: number[] = []) =>
  withRetry(() => provider.quote(watch, 'TWD'), {
    random: () => 1,
    sleep: async (ms) => delays.push(ms),
  });

it.each([
  ['a false "unknown airport" error', [400, unrecognized]],
  ['a server error', [503, 'Bad gateway page']],
  ['a dropped connection', new TypeError('fetch failed')],
  ['a timeout', new DOMException('timed out', 'TimeoutError')],
  ['an unreadable success response', [200, '<html>']],
] as [string, Error | [number, unknown]][])('SearchApi: recovers from %s', async (_name, failure) => {
  const fetchImpl = scripted(failure, [200, good]);
  const quote = await run(searchApiProvider('secret', fetchImpl as unknown as typeof fetch));
  expect(quote?.price).toBe(100);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it('gives up after 3 tries, waiting longer each time', async () => {
  const fetchImpl = scripted([400, unrecognized]);
  const delays: number[] = [];
  await expect(run(searchApiProvider('secret', fetchImpl as unknown as typeof fetch), delays)).rejects.toThrow(
    /doesn't recognize/,
  );
  expect(fetchImpl).toHaveBeenCalledTimes(3);
  expect(delays).toEqual([5000, 10000]);
});

it.each([
  [401, 'Invalid API key.'],
  [429, 'You have used all of the searches for the month.'],
  [400, 'Invalid outbound_date.'],
])('does not retry %i: %s', async (status, error) => {
  const fetchImpl = scripted([status, { error }]);
  await expect(run(searchApiProvider('secret', fetchImpl as unknown as typeof fetch))).rejects.toThrow(error);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it('SerpApi: retries connection errors without leaking the key', async () => {
  const fetchImpl = scripted(new TypeError('failed: https://serpapi.com/?api_key=secret'));
  const err = await run(serpApiProvider('secret', fetchImpl as unknown as typeof fetch)).catch((e) => e);
  expect(err).toBeInstanceOf(TransientError);
  expect(err.message).not.toMatch(/secret/);
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

it('spreads the waits with jitter', async () => {
  const delays: number[] = [];
  const task = async () => Promise.reject(new TransientError('x'));
  await expect(
    withRetry(task, { random: () => 0, sleep: async (ms) => delays.push(ms) }),
  ).rejects.toThrow('x');
  expect(delays).toEqual([2500, 5000]);
});
