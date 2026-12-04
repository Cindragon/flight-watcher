import { readFileSync } from 'node:fs';
import path from 'node:path';

export interface Watch {
  /** Stable key for the price history. Changing it starts a new history. */
  id: string;
  label: string;
  /** IATA airport code(s); several are comma-separated, e.g. "NRT,HND". */
  from: string;
  to: string;
  /** YYYY-MM-DD */
  outbound: string;
  /** YYYY-MM-DD; leave out for a one-way trip. */
  return?: string;
}

export type AlertRule =
  | { type: 'percentile'; percentile: number }
  | { type: 'stddev'; k: number };

export interface Config {
  currency: string;
  /** Only prices from the last N days count towards the statistics. */
  lookbackDays: number;
  /** Below this many samples, fall back to Google's own "low price" verdict. */
  minSamples: number;
  rule: AlertRule;
  /** After an alert, stay quiet unless the price drops further or this many days pass. */
  realertAfterDays: number;
  /** Hard cap on paid API calls per run, to protect the monthly quota. */
  maxSearchesPerRun: number;
  watches: Watch[];
}

const AIRPORTS = /^[A-Z]{3}(,[A-Z]{3})*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

function fail(message: string): never {
  throw new Error(`Invalid flight-watcher config: ${message}`);
}

function positive(value: unknown, name: string, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    fail(`${name} must be a positive number`);
  }
  return value;
}

function parseRule(raw: unknown): AlertRule {
  if (raw === undefined) return { type: 'percentile', percentile: 10 };
  const rule = raw as Record<string, unknown>;
  if (rule?.type === 'percentile') {
    const p = positive(rule.percentile, 'rule.percentile', 10);
    if (p >= 50) fail('rule.percentile must be below 50');
    return { type: 'percentile', percentile: p };
  }
  if (rule?.type === 'stddev') {
    return { type: 'stddev', k: positive(rule.k, 'rule.k', 2) };
  }
  fail('rule.type must be "percentile" or "stddev"');
}

function parseWatch(raw: unknown, index: number): Watch {
  const w = raw as Record<string, unknown>;
  const where = `watches[${index}]`;
  if (typeof w?.id !== 'string' || !ID.test(w.id)) {
    fail(`${where}.id must be lowercase letters, digits and dashes`);
  }
  for (const key of ['from', 'to'] as const) {
    if (typeof w[key] !== 'string' || !AIRPORTS.test(w[key] as string)) {
      fail(`${where}.${key} must be IATA codes such as "TPE" or "NRT,HND"`);
    }
  }
  if (typeof w.outbound !== 'string' || !DATE.test(w.outbound)) {
    fail(`${where}.outbound must be YYYY-MM-DD`);
  }
  if (w.return !== undefined) {
    if (typeof w.return !== 'string' || !DATE.test(w.return)) {
      fail(`${where}.return must be YYYY-MM-DD`);
    }
    if (w.return < w.outbound) fail(`${where}.return is before outbound`);
  }
  return {
    id: w.id,
    label: typeof w.label === 'string' && w.label ? w.label : `${w.from} → ${w.to}`,
    from: w.from as string,
    to: w.to as string,
    outbound: w.outbound,
    return: w.return as string | undefined,
  };
}

export function parseConfig(raw: unknown): Config {
  const c = raw as Record<string, unknown>;
  if (!c || typeof c !== 'object') fail('expected a JSON object');
  if (!Array.isArray(c.watches)) fail('watches must be an array');
  const watches = c.watches.map(parseWatch);
  const ids = new Set<string>();
  for (const w of watches) {
    if (ids.has(w.id)) fail(`duplicate watch id "${w.id}"`);
    ids.add(w.id);
  }
  const currency = c.currency ?? 'TWD';
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
    fail('currency must be a 3-letter code such as "TWD"');
  }
  return {
    currency,
    lookbackDays: positive(c.lookbackDays, 'lookbackDays', 90),
    minSamples: positive(c.minSamples, 'minSamples', 14),
    rule: parseRule(c.rule),
    realertAfterDays: positive(c.realertAfterDays, 'realertAfterDays', 7),
    maxSearchesPerRun: positive(c.maxSearchesPerRun, 'maxSearchesPerRun', 6),
    watches,
  };
}

/**
 * The FLIGHT_WATCHES_JSON environment variable wins over watches.json, so the
 * real trip list can live in a private repository variable instead of the
 * public repo.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const fromEnv = env.FLIGHT_WATCHES_JSON?.trim();
  const text = fromEnv || readFileSync(path.join(__dirname, '..', 'watches.json'), 'utf8');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    fail(fromEnv ? 'FLIGHT_WATCHES_JSON is not valid JSON' : 'watches.json is not valid JSON');
  }
  return parseConfig(raw);
}
