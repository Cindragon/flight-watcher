import { describe as group, expect, it } from 'vitest';
import { decide, describe, percentile, threshold, type DecideInput } from '../src/stats';

group('describe', () => {
  it('computes mean and sample standard deviation', () => {
    const s = describe([2, 4, 4, 4, 5, 5, 7, 9])!;
    expect(s.mean).toBe(5);
    expect(s.stddev).toBeCloseTo(2.138, 3);
    expect(s.min).toBe(2);
  });

  it('returns null for no data and 0 spread for one value', () => {
    expect(describe([])).toBeNull();
    expect(describe([10])!.stddev).toBe(0);
  });
});

group('percentile', () => {
  it('interpolates like PERCENTILE.INC', () => {
    expect(percentile([10, 20, 30, 40, 50], 10)).toBe(14);
    expect(percentile([50, 10, 30], 50)).toBe(30);
  });
});

group('threshold', () => {
  it('supports the mean minus k standard deviations rule', () => {
    expect(threshold([2, 4, 4, 4, 5, 5, 7, 9], { type: 'stddev', k: 2 })).toBeCloseTo(0.724, 3);
  });
});

const history = Array.from({ length: 20 }, (_, i) => 20000 + i * 100); // 20000..21900
const base: DecideInput = {
  price: 20000,
  history,
  rule: { type: 'percentile', percentile: 10 },
  minSamples: 14,
  realertAfterDays: 7,
  now: new Date('2026-12-05T00:00:00Z'),
};

group('decide', () => {
  it('alerts when the price is at or below the threshold', () => {
    const d = decide({ ...base, price: 20100 });
    expect(d.alert).toBe(true);
    expect(d.threshold).toBeCloseTo(20190, 5);
  });

  it('stays quiet above the threshold', () => {
    expect(decide({ ...base, price: 20500 }).alert).toBe(false);
  });

  it('falls back to Google price level while history is short', () => {
    const short = { ...base, history: history.slice(0, 5) };
    expect(decide({ ...short, priceLevel: 'low' }).alert).toBe(true);
    expect(decide({ ...short, priceLevel: 'typical' }).alert).toBe(false);
    expect(decide({ ...short, price: 1 }).alert).toBe(false);
  });

  it('does not repeat an alert unless the price drops further', () => {
    const lastAlert = { price: 20000, at: '2026-12-04T12:00:00Z' };
    expect(decide({ ...base, price: 20000, lastAlert }).alert).toBe(false);
    expect(decide({ ...base, price: 19900, lastAlert }).alert).toBe(true);
  });

  it('reminds again once the re-alert window has passed', () => {
    const lastAlert = { price: 19000, at: '2026-11-27T00:00:00Z' };
    expect(decide({ ...base, price: 20000, lastAlert }).alert).toBe(true);
  });
});
