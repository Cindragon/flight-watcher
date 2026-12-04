import type { Watch } from '../config';
import type { FlightProvider } from './types';

/** Small deterministic hash so the same watch gets the same base fare. */
function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * Fake fares for trying the pipeline without an API key or quota.
 * Mostly noise around a base fare, with an occasional deep discount.
 */
export function mockProvider(random: () => number = Math.random): FlightProvider {
  return {
    name: 'mock',
    async quote(watch: Watch) {
      const base = 15000 + (hash(watch.id) % 25000);
      const noise = (random() - 0.5) * 0.3 * base;
      const sale = random() < 0.08 ? -0.35 * base : 0;
      const price = Math.round((base + noise + sale) / 10) * 10;
      return {
        price,
        priceLevel: price < base * 0.8 ? 'low' : price > base * 1.1 ? 'high' : 'typical',
        typicalRange: [Math.round(base * 0.85), Math.round(base * 1.1)],
        summary: '模擬資料（非真實票價）',
      };
    },
  };
}
