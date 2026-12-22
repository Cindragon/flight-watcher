import type { Watch } from '../config';
import { TransientError } from '../retry';
import { getJson, isTransientStatus } from './http';
import { parseSerpResponse } from './serpapi';
import type { FlightProvider, Quote } from './types';

/**
 * Google Flights results through SearchApi.io
 * (https://www.searchapi.io/docs/google-flights-api).
 * The response has the same shape as SerpApi's, except that
 * typical_price_range is an object instead of a [low, high] pair
 * and there is no ready-made Google Flights link.
 */

interface SearchApiResponse {
  error?: string;
  best_flights?: unknown[];
  other_flights?: unknown[];
  price_insights?: {
    lowest_price?: number;
    price_level?: string;
    typical_price_range?: { low_price?: number; high_price?: number };
  };
}

/** A Google Flights search page for the same trip, for the email's link. */
export function googleFlightsUrl(watch: Watch, currency: string): string {
  const to = watch.to.split(',')[0];
  const from = watch.from.split(',')[0];
  const when = watch.return
    ? `on ${watch.outbound} through ${watch.return}`
    : `on ${watch.outbound} one way`;
  const params = new URLSearchParams({ q: `Flights from ${from} to ${to} ${when}`, curr: currency, hl: 'zh-TW' });
  return `https://www.google.com/travel/flights?${params}`;
}

export function parseSearchApiResponse(body: SearchApiResponse, watch: Watch, currency: string): Quote | null {
  const range = body.price_insights?.typical_price_range;
  const quote = parseSerpResponse({
    best_flights: body.best_flights as never,
    other_flights: body.other_flights as never,
    price_insights: {
      price_level: body.price_insights?.price_level,
      typical_price_range:
        typeof range?.low_price === 'number' && typeof range?.high_price === 'number'
          ? [range.low_price, range.high_price]
          : undefined,
    },
  });
  return quote && { ...quote, url: googleFlightsUrl(watch, currency) };
}

export function searchApiProvider(apiKey: string, fetchImpl: typeof fetch = fetch): FlightProvider {
  return {
    name: 'searchapi',
    async quote(watch: Watch, currency: string) {
      const params = new URLSearchParams({
        engine: 'google_flights',
        departure_id: watch.from,
        arrival_id: watch.to,
        outbound_date: watch.outbound,
        flight_type: watch.return ? 'round_trip' : 'one_way',
        currency,
        hl: 'zh-TW',
        gl: 'tw',
      });
      if (watch.return) params.set('return_date', watch.return);

      // The key goes in a header, so it never appears in a URL or log line.
      const { res, body } = await getJson<SearchApiResponse>(
        fetchImpl,
        'SearchApi',
        `https://www.searchapi.io/api/v1/search?${params}`,
        { Authorization: `Bearer ${apiKey}` },
      );
      if (!res.ok || body.error) {
        const message = `SearchApi ${res.status}: ${body.error ?? res.statusText}`;
        // Now and then it rejects airport codes that work on the next try.
        const flaky = res.status === 400 && /doesn't recognize/i.test(String(body.error));
        throw flaky || isTransientStatus(res.status) ? new TransientError(message) : new Error(message);
      }
      return parseSearchApiResponse(body, watch, currency);
    },
  };
}
