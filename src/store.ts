import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { LastAlert } from './stats';
import type { PriceLevel } from './providers/types';

export interface PriceRecord {
  at: string;
  watchId: string;
  price: number;
  currency: string;
  priceLevel?: PriceLevel;
}

/**
 * Plain files, so the history can live on its own git branch:
 *   prices.jsonl  one PriceRecord per line, append-only
 *   alerts.json   { [watchId]: LastAlert }
 */
export class Store {
  private readonly pricesFile: string;
  private readonly alertsFile: string;
  private records: PriceRecord[];
  private alerts: Record<string, LastAlert>;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.pricesFile = path.join(dir, 'prices.jsonl');
    this.alertsFile = path.join(dir, 'alerts.json');
    this.records = existsSync(this.pricesFile)
      ? readFileSync(this.pricesFile, 'utf8')
          .split('\n')
          .filter((line) => line.trim())
          .map((line) => JSON.parse(line) as PriceRecord)
      : [];
    this.alerts = existsSync(this.alertsFile)
      ? (JSON.parse(readFileSync(this.alertsFile, 'utf8')) as Record<string, LastAlert>)
      : {};
  }

  /** Prices for one watch since `since`, in the given currency only. */
  history(watchId: string, currency: string, since: Date): number[] {
    const cutoff = since.toISOString();
    return this.records
      .filter((r) => r.watchId === watchId && r.currency === currency && r.at >= cutoff)
      .map((r) => r.price);
  }

  add(record: PriceRecord): void {
    this.records.push(record);
    appendFileSync(this.pricesFile, JSON.stringify(record) + '\n');
  }

  lastAlert(watchId: string): LastAlert | undefined {
    return this.alerts[watchId];
  }

  setLastAlert(watchId: string, alert: LastAlert): void {
    this.alerts[watchId] = alert;
    writeFileSync(this.alertsFile, JSON.stringify(this.alerts, null, 2) + '\n');
  }
}
