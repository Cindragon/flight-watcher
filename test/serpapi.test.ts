import { expect, it } from 'vitest';
import { TransientError } from '../src/retry';
import { parseSerpResponse, serpApiProvider } from '../src/providers/serpapi';

const watch = { id: 'w', label: 'w', from: 'TPE', to: 'WAW', outbound: '2027-03-12', return: '2027-03-20' };

it('picks the cheapest itinerary across best and other flights', () => {
  const q = parseSerpResponse({
    best_flights: [{ price: 30000, flights: [{ airline: 'EVA Air' }], layovers: [] }],
    other_flights: [
      {
        price: 24000,
        flights: [{ airline: 'Turkish Airlines' }, { airline: 'LOT' }],
        layovers: [{}],
        total_duration: 1210,
      },
    ],
    price_insights: { price_level: 'low', typical_price_range: [26000, 34000] },
    search_metadata: { google_flights_url: 'https://www.google.com/travel/flights?x' },
  });
  expect(q).toEqual({
    price: 24000,
    priceLevel: 'low',
    typicalRange: [26000, 34000],
    summary: 'Turkish Airlines / LOT，轉機 1 次，20 小時 10 分',
    url: 'https://www.google.com/travel/flights?x',
  });
});

it('returns null when there are no priced flights', () => {
  expect(parseSerpResponse({ best_flights: [{ flights: [] }] })).toBeNull();
});

function fakeFetch(status: number, body: unknown) {
  const calls: string[] = [];
  const impl = (async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

it('sends a round-trip query in the configured currency', async () => {
  const { impl, calls } = fakeFetch(200, { best_flights: [{ price: 100 }] });
  await serpApiProvider('secret', impl).quote(watch, 'TWD');
  const params = new URL(calls[0]).searchParams;
  expect(params.get('type')).toBe('1');
  expect(params.get('return_date')).toBe('2027-03-20');
  expect(params.get('currency')).toBe('TWD');
});

it('treats "no results" as no flights and other errors as failures without leaking the key', async () => {
  const empty = fakeFetch(200, { error: "Google Flights hasn't returned any results for this query." });
  await expect(serpApiProvider('secret', empty.impl).quote(watch, 'TWD')).resolves.toBeNull();

  const bad = fakeFetch(401, { error: 'Invalid API key.' });
  const err = await serpApiProvider('secret', bad.impl).quote(watch, 'TWD').catch((e: Error) => e);
  expect(String(err)).toMatch(/Invalid API key/);
  expect(String(err)).not.toMatch(/secret/);
});

it('marks a search SerpApi could not finish as worth retrying, but not a bad key', async () => {
  const quote = (status: number, error: string) =>
    serpApiProvider('secret', (async () => new Response(JSON.stringify({ error }), { status })) as typeof fetch)
      .quote(watch, 'TWD')
      .catch((e: unknown) => e);
  expect(await quote(200, "We couldn't get valid results for this search. Please try again later.")).toBeInstanceOf(TransientError);
  expect(await quote(401, 'Invalid API key.')).not.toBeInstanceOf(TransientError);
  expect(await quote(429, 'Your account has run out of searches.')).not.toBeInstanceOf(TransientError);
});
