import type { Watch } from '../config';

export type PriceLevel = 'low' | 'typical' | 'high';

export interface Quote {
  /** Cheapest total fare found, in the configured currency. */
  price: number;
  /** Google Flights' own verdict for this route and date, when it gives one. */
  priceLevel?: PriceLevel;
  typicalRange?: [number, number];
  /** Short human description of the cheapest itinerary. */
  summary?: string;
  url?: string;
}

export interface FlightProvider {
  name: string;
  /** Resolves to null when the search found no flights. */
  quote(watch: Watch, currency: string): Promise<Quote | null>;
}
