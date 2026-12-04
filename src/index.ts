import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config';
import { mockProvider } from './providers/mock';
import { serpApiProvider } from './providers/serpapi';
import type { FlightProvider } from './providers/types';
import { buildEmail, buildSummary, mailSettings, money, sendEmail, type RunResult } from './notify';
import { decide } from './stats';
import { Store } from './store';

const DAY_MS = 24 * 60 * 60 * 1000;

function pickProvider(argv: string[], env: NodeJS.ProcessEnv): FlightProvider {
  const name = argv.find((a) => a.startsWith('--provider='))?.split('=')[1] ?? env.FLIGHT_PROVIDER;
  if (name === 'mock') return mockProvider();
  if (!env.SERPAPI_KEY) {
    throw new Error('SERPAPI_KEY is not set. Use --provider=mock to try it without a key.');
  }
  return serpApiProvider(env.SERPAPI_KEY);
}

async function main() {
  const env = process.env;
  const config = loadConfig(env);
  const provider = pickProvider(process.argv, env);
  const store = new Store(env.DATA_DIR ?? path.join(__dirname, '..', 'data'));
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const since = new Date(now.getTime() - config.lookbackDays * DAY_MS);

  const active = config.watches.filter((w) => w.outbound > today);
  const skippedPast = config.watches.length - active.length;
  if (skippedPast) console.log(`Skipping ${skippedPast} watch(es) whose departure date has passed.`);
  const batch = active.slice(0, config.maxSearchesPerRun);
  if (active.length > batch.length) {
    console.warn(
      `Only checking ${batch.length} of ${active.length} watches (maxSearchesPerRun). ` +
        'Raise the limit or remove watches.',
    );
  }

  const results: RunResult[] = [];
  for (const watch of batch) {
    const history = store.history(watch.id, config.currency, since);
    try {
      const quote = await provider.quote(watch, config.currency);
      if (!quote) {
        results.push({ watch, samples: history.length });
        console.log(`${watch.id}: no flights found`);
        continue;
      }
      const decision = decide({
        price: quote.price,
        history,
        priceLevel: quote.priceLevel,
        lastAlert: store.lastAlert(watch.id),
        rule: config.rule,
        minSamples: config.minSamples,
        realertAfterDays: config.realertAfterDays,
        now,
      });
      store.add({
        at: now.toISOString(),
        watchId: watch.id,
        price: quote.price,
        currency: config.currency,
        priceLevel: quote.priceLevel,
      });
      results.push({ watch, quote, decision, samples: history.length });
      console.log(
        `${watch.id}: ${money(quote.price, config.currency)} — ${decision.alert ? 'ALERT ' : ''}${decision.reason}`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({ watch, samples: history.length, error: message });
      console.error(`${watch.id}: ${message}`);
    }
  }

  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, buildSummary(results, config.currency));
  }

  const alerts = results.filter((r) => r.decision?.alert);
  if (alerts.length) {
    const mail = buildEmail(alerts, config.currency);
    const settings = mailSettings(env);
    if (settings) {
      await sendEmail(settings, mail);
      // Remember the alert only once it was really delivered.
      for (const r of alerts) {
        store.setLastAlert(r.watch.id, { price: r.quote!.price, at: now.toISOString() });
      }
      console.log(`Emailed ${alerts.length} alert(s).`);
    } else {
      console.log('SMTP is not configured, so this alert was only printed:\n');
      console.log(`${mail.subject}\n\n${mail.text}`);
    }
  }

  const failed = results.filter((r) => r.error).length;
  if (batch.length > 0 && failed === batch.length) {
    throw new Error('Every search failed; check the API key and quota.');
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
