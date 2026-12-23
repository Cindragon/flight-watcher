import { expect, it } from 'vitest';
import { pickProvider } from '../src/providers';
import { googleFlightsUrl, parseSearchApiResponse, searchApiProvider } from '../src/providers/searchapi';

const watch = { id: 'w', label: 'w', from: 'TPE', to: 'NRT,HND', outbound: '2027-03-19', return: '2027-03-24' };
const oneWay = { ...watch, return: undefined };

it('parses the cheapest flight and the object-shaped typical range', () => {
  const q = parseSearchApiResponse(
    {
      best_flights: [{ price: 12000, flights: [{ airline: 'EVA Air' }], total_duration: 200 }],
      other_flights: [{ price: 9800, flights: [{ airline: 'Tigerair Taiwan' }], layovers: [] }],
      price_insights: { price_level: 'low', typical_price_range: { low_price: 10000, high_price: 15000 } },
    },
    watch,
    'TWD',
  );
  expect(q).toMatchObject({
    price: 9800,
    priceLevel: 'low',
    typicalRange: [10000, 15000],
    summary: 'Tigerair Taiwan，直飛',
  });
  expect(q!.url).toMatch(/^https:\/\/www\.google\.com\/travel\/flights\?/);
});

it('returns null when no flight has a price', () => {
  expect(parseSearchApiResponse({ best_flights: [], other_flights: [] }, watch, 'TWD')).toBeNull();
});

it('builds a Google Flights link for round trips and one-way trips', () => {
  const round = new URL(googleFlightsUrl(watch, 'TWD')).searchParams.get('q');
  expect(round).toBe('Flights from TPE to NRT on 2027-03-19 through 2027-03-24');
  const single = new URL(googleFlightsUrl(oneWay, 'TWD')).searchParams.get('q');
  expect(single).toBe('Flights from TPE to NRT on 2027-03-19 one way');
});

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

it('sends the key in a header, not in the URL', async () => {
  const { impl, calls } = fakeFetch(200, { best_flights: [{ price: 100 }] });
  await searchApiProvider('secret', impl).quote(watch, 'TWD');
  const url = new URL(calls[0].url);
  expect(url.origin + url.pathname).toBe('https://www.searchapi.io/api/v1/search');
  expect(url.searchParams.get('flight_type')).toBe('round_trip');
  expect(url.searchParams.get('arrival_id')).toBe('NRT,HND');
  expect(calls[0].url).not.toMatch(/secret/);
  expect((calls[0].init!.headers as Record<string, string>).Authorization).toBe('Bearer secret');
});

it('asks for a one-way search without a return date', async () => {
  const { impl, calls } = fakeFetch(200, { best_flights: [{ price: 100 }] });
  await searchApiProvider('secret', impl).quote(oneWay, 'TWD');
  const params = new URL(calls[0].url).searchParams;
  expect(params.get('flight_type')).toBe('one_way');
  expect(params.has('return_date')).toBe(false);
});

it('reports API errors', async () => {
  const { impl } = fakeFetch(401, { error: 'Invalid API key.' });
  await expect(searchApiProvider('secret', impl).quote(watch, 'TWD')).rejects.toThrow(
    'SearchApi 401: Invalid API key.',
  );
});

it('picks the provider from the flag, the env, or whichever key is set', () => {
  expect(pickProvider([], { SEARCHAPI_KEY: 'a', SERPAPI_KEY: 'b' }).name).toBe('serpapi');
  expect(pickProvider([], { SEARCHAPI_KEY: 'a', SERPAPI_KEY: '' }).name).toBe('searchapi');
  expect(pickProvider(['--provider=searchapi'], { SEARCHAPI_KEY: 'a', SERPAPI_KEY: 'b' }).name).toBe('searchapi');
  expect(pickProvider([], { FLIGHT_PROVIDER: 'mock' }).name).toBe('mock');
  expect(() => pickProvider([], {})).toThrow(/No API key/);
  expect(() => pickProvider(['--provider=searchapi'], {})).toThrow(/SEARCHAPI_KEY/);
  expect(() => pickProvider(['--provider=nope'], {})).toThrow(/Unknown provider/);
});
