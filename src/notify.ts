import nodemailer from 'nodemailer';
import type { Watch } from './config';
import type { Quote } from './providers/types';
import type { Decision } from './stats';

export interface RunResult {
  watch: Watch;
  quote?: Quote;
  decision?: Decision;
  samples: number;
  error?: string;
}

export function money(amount: number, currency: string): string {
  return `${currency} ${Math.round(amount).toLocaleString('en-US')}`;
}

function dates(w: Watch): string {
  return w.return ? `${w.outbound} → ${w.return}` : `${w.outbound}（單程）`;
}

export function buildEmail(alerts: RunResult[], currency: string): { subject: string; text: string } {
  const first = alerts[0];
  const subject =
    alerts.length === 1
      ? `✈️ 好價：${first.watch.label} ${money(first.quote!.price, currency)}`
      : `✈️ ${alerts.length} 條航線出現好價`;
  const blocks = alerts.map(({ watch, quote, decision }) => {
    const lines = [
      `【${watch.label}】`,
      `日期：${dates(watch)}`,
      `目前最低：${money(quote!.price, currency)}`,
      `原因：${decision!.reason}`,
    ];
    if (decision!.threshold !== undefined) lines.push(`門檻：${money(decision!.threshold, currency)}`);
    if (quote!.typicalRange) {
      const [lo, hi] = quote!.typicalRange;
      lines.push(`Google 一般價位：${money(lo, currency)} – ${money(hi, currency)}`);
    }
    if (quote!.summary) lines.push(`航班：${quote!.summary}`);
    if (quote!.url) lines.push(`查看：${quote!.url}`);
    return lines.join('\n');
  });
  const text = [...blocks, '— flight-watcher（票價隨時會變，請以訂票網站為準）'].join('\n\n');
  return { subject, text };
}

/** Markdown table for the GitHub Actions run page. */
export function buildSummary(results: RunResult[], currency: string): string {
  const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const rows = results.map((r) => {
    const price = r.quote ? money(r.quote.price, currency) : '—';
    const status = r.error
      ? `⚠️ ${r.error}`
      : !r.quote
        ? '查無航班'
        : `${r.decision!.alert ? '🔔 ' : ''}${r.decision!.reason}`;
    const limit = r.decision?.threshold !== undefined ? money(r.decision.threshold, currency) : '—';
    return `| ${cell(r.watch.label)} | ${dates(r.watch)} | ${price} | ${limit} | ${r.samples} | ${cell(status)} |`;
  });
  return [
    '## 機票價格監控',
    '',
    '| 航線 | 日期 | 目前最低 | 門檻 | 歷史筆數 | 判斷 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

export interface MailSettings {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  to: string;
}

/**
 * Returns null when SMTP isn't configured, so a run can still log alerts.
 * ALERT_TO defaults to SMTP_USER (send the alerts to yourself).
 */
export function mailSettings(env: NodeJS.ProcessEnv): MailSettings | null {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, ALERT_TO, ALERT_FROM } = env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  return {
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 465,
    user: SMTP_USER,
    pass: SMTP_PASS,
    from: ALERT_FROM || SMTP_USER,
    to: ALERT_TO || SMTP_USER,
  };
}

export async function sendEmail(settings: MailSettings, mail: { subject: string; text: string }) {
  const transport = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.port === 465,
    auth: { user: settings.user, pass: settings.pass },
  });
  await transport.sendMail({ from: settings.from, to: settings.to, ...mail });
}

export function buildTestEmail(now: Date): { subject: string; text: string } {
  const at = now.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
  return {
    subject: '✈️ flight-watcher 測試信',
    text: [
      `這是一封測試信（${at}，台灣時間）。`,
      '收到這封信，代表 SMTP 設定正確；之後出現好價時，通知會寄到這個信箱。',
      '— flight-watcher',
    ].join('\n\n'),
  };
}
