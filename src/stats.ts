import type { AlertRule } from './config';
import type { PriceLevel } from './providers/types';

export interface Stats {
  count: number;
  mean: number;
  stddev: number;
  min: number;
}

export function describe(values: number[]): Stats | null {
  if (values.length === 0) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  // Sample standard deviation (n - 1): the history is a sample of all fares.
  const variance =
    values.length > 1
      ? values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1)
      : 0;
  return { count: values.length, mean, stddev: Math.sqrt(variance), min: Math.min(...values) };
}

/** Linear-interpolated percentile (same method as Excel PERCENTILE.INC). */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) throw new Error('percentile of an empty list');
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

export function threshold(values: number[], rule: AlertRule): number {
  if (rule.type === 'percentile') return percentile(values, rule.percentile);
  const stats = describe(values)!;
  return stats.mean - rule.k * stats.stddev;
}

export interface LastAlert {
  price: number;
  at: string;
}

export interface DecideInput {
  price: number;
  /** Earlier prices inside the lookback window, not including `price`. */
  history: number[];
  priceLevel?: PriceLevel;
  lastAlert?: LastAlert;
  rule: AlertRule;
  minSamples: number;
  realertAfterDays: number;
  now: Date;
}

export type Decision =
  | { alert: false; reason: string; threshold?: number }
  | { alert: true; reason: string; threshold?: number };

const DAY_MS = 24 * 60 * 60 * 1000;

export function ruleName(rule: AlertRule): string {
  return rule.type === 'percentile'
    ? `近期第 ${rule.percentile} 百分位`
    : `平均 − ${rule.k} 個標準差`;
}

export function decide(input: DecideInput): Decision {
  const { price, history, rule } = input;
  let cheap: Decision;

  if (history.length >= input.minSamples) {
    const limit = threshold(history, rule);
    cheap =
      price <= limit
        ? { alert: true, reason: `低於${ruleName(rule)}`, threshold: limit }
        : { alert: false, reason: `高於${ruleName(rule)}`, threshold: limit };
  } else if (input.priceLevel === 'low') {
    // Not enough of our own history yet: trust Google's verdict for this route.
    cheap = { alert: true, reason: `Google 判定為低價（自有資料僅 ${history.length} 筆）` };
  } else {
    cheap = { alert: false, reason: `累積資料中（${history.length}/${input.minSamples} 筆）` };
  }

  if (!cheap.alert || !input.lastAlert) return cheap;

  // Don't repeat the same alert twice a day: only when it got cheaper still,
  // or the last alert is old enough to be worth a reminder.
  const sinceLast = input.now.getTime() - new Date(input.lastAlert.at).getTime();
  if (price < input.lastAlert.price || sinceLast >= input.realertAfterDays * DAY_MS) {
    return cheap;
  }
  return {
    alert: false,
    reason: `已於 ${input.lastAlert.at.slice(0, 10)} 通知過（當時 ${input.lastAlert.price}）`,
    threshold: cheap.threshold,
  };
}
