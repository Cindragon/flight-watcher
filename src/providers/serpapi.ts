import type { Watch } from '../config';
import { TransientError } from '../retry';
import { getJson, isTransientStatus } from './http';
import type { FlightProvider, PriceLevel, Quote } from './types';

/**
 * Google Flights results through SerpApi (https://serpapi.com/google-flights-api).
 * Google Flights has no official public API; SerpApi is a paid, documented
 * way to read it. Every call counts against the account's monthly quota.
 */

interface SerpFlightLeg {
  airline?: string;
  flight_number?: string;
}

interface SerpItinerary {
  price?: number;
  flights?: SerpFlightLeg[];
  layovers?: unknown[];
  total_duration?: number;
}

interface SerpResponse {
  error?: string;
  best_flights?: SerpItinerary[];
  other_flights?: SerpItinerary[];
  price_insights?: {
    lowest_price?: number;
    price_level?: string;
    typical_price_range?: [number, number];
  };
  search_metadata?: { google_flights_url?: string };
}

const LEVELS: readonly string[] = ['low', 'typical', 'high'];

export function describeItinerary(it: SerpItinerary): string {
  const airlines = [...new Set((it.flights ?? []).map((f) => f.airline).filter(Boolean))];
  const stops = it.layovers?.length ?? 0;
  const parts = [
    airlines.join(' / ') || '未知航空公司',
    stops === 0 ? '直飛' : `轉機 ${stops} 次`,
  ];
  if (it.total_duration) {
    parts.push(`${Math.floor(it.total_duration / 60)} 小時 ${it.total_duration % 60} 分`);
  }
  return parts.join('，');
}

export function parseSerpResponse(body: SerpResponse): Quote | null {
  const itineraries = [...(body.best_flights ?? []), ...(body.other_flights ?? [])].filter(
    (it): it is SerpItinerary & { price: number } => typeof it.price === 'number' && it.price > 0,
  );
  if (itineraries.length === 0) return null;
  const cheapest = itineraries.reduce((a, b) => (b.price < a.price ? b : a));
  const insights = body.price_insights;
  const level = insights?.price_level;
  return {
    price: cheapest.price,
    priceLevel: level && LEVELS.includes(level) ? (level as PriceLevel) : undefined,
    typicalRange: insights?.typical_price_range,
    summary: describeItinerary(cheapest),
    url: body.search_metadata?.google_flights_url,
  };
}

export function serpApiProvider(apiKey: string, fetchImpl: typeof fetch = fetch): FlightProvider {
  return {
    name: 'serpapi',
    async quote(watch: Watch, currency: string) {
      const params = new URLSearchParams({
        engine: 'google_flights',
        departure_id: watch.from,
        arrival_id: watch.to,
        outbound_date: watch.outbound,
        type: watch.return ? '1' : '2', // 1 = round trip, 2 = one way
        currency,
        hl: 'zh-TW',
        gl: 'tw',
        api_key: apiKey,
      });
      if (watch.return) params.set('return_date', watch.return);

      const { res, body } = await getJson<SerpResponse>(
        fetchImpl,
        'SerpApi',
        `https://serpapi.com/search.json?${params}`,
      );
      // SerpApi reports "no results" as an error string, not as an empty list.
      if (body.error && /hasn't returned any results/i.test(body.error)) return null;
      if (!res.ok || body.error) {
        // Never echo the URL: it carries the API key.
        const message = `SerpApi ${res.status}: ${body.error ?? res.statusText}`;
        const transient = isTransientStatus(res.status) || /try again later/i.test(body.error ?? '');
        throw transient ? new TransientError(message) : new Error(message);
      }
      return parseSerpResponse(body);
    },
  };
}
