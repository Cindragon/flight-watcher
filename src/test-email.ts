import { buildTestEmail, mailSettings, sendEmail } from './notify';

async function main() {
  const settings = mailSettings(process.env);
  if (!settings) throw new Error('SMTP is not configured: set SMTP_HOST, SMTP_USER and SMTP_PASS.');
  await sendEmail(settings, buildTestEmail(new Date()));
  // Show where it went without printing the full address.
  const masked = settings.to.replace(/^(.).*(@.*)$/, '$1***$2');
  console.log(`Test email sent to ${masked} via ${settings.host}:${settings.port}.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
