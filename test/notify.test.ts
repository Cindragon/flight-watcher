import { expect, it } from 'vitest';
import { buildTestEmail, mailSettings } from '../src/notify';

const smtp = { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'me@example.com', SMTP_PASS: 'pw' };

it('is off until host, user and password are set', () => {
  expect(mailSettings({})).toBeNull();
  expect(mailSettings({ SMTP_HOST: 'h', SMTP_USER: 'u' })).toBeNull();
});

it('sends to yourself unless ALERT_TO is set', () => {
  expect(mailSettings(smtp)).toMatchObject({ to: 'me@example.com', from: 'me@example.com', port: 465 });
  expect(mailSettings({ ...smtp, ALERT_TO: 'you@example.com', SMTP_PORT: '587' })).toMatchObject({
    to: 'you@example.com',
    port: 587,
  });
});

it('builds a test email', () => {
  expect(buildTestEmail(new Date('2026-12-06T00:00:00Z')).subject).toMatch(/測試信/);
});
