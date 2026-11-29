/**
 * Startup configuration check. The server refuses to start when a required secret is missing or still a
 * public placeholder, instead of silently falling back to a value anyone can read in the repository.
 */
const PLACEHOLDERS = new Set(['change-me', 'changeme', 'dev-secret', 'secret', 'sandbox-secret', 'test-secret', 'password', '']);

export function configProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  const prod = env.NODE_ENV === 'production';
  const out: string[] = [];
  const secret = (name: string, required: boolean) => {
    const v = (env[name] ?? '').trim();
    if (!v) { if (required) out.push(`${name} is required`); return; }
    if (PLACEHOLDERS.has(v.toLowerCase())) out.push(`${name} is still a placeholder value`);
    else if (prod && v.length < 32) out.push(`${name} must be at least 32 characters in production`);
  };
  if (!env.DATABASE_URL) out.push('DATABASE_URL is required');
  secret('JWT_SECRET', true);
  // The webhook secret has no default anywhere. Without it the payment webhook rejects every call.
  secret('PAYMENT_WEBHOOK_SECRET', prod);
  if (prod) {
    if (!env.CORS_ORIGINS?.trim()) out.push('CORS_ORIGINS is required in production (comma separated list of allowed web origins)');
    if (!env.ALLOW_CONSOLE_SMS) out.push('No SMS provider is connected. Implement SmsSender for your provider before running in production.');
  }
  for (const [name, lo, hi] of [['PLATFORM_FEE_PCT', 0, 100], ['REFERRAL_CREDIT_PIASTERS', 0, 1e9]] as const) {
    const v = env[name];
    if (v !== undefined && v !== '' && !(Number(v) >= lo && Number(v) <= hi)) out.push(`${name} must be a number from ${lo} to ${hi}`);
  }
  return out;
}

export function assertConfig(env: NodeJS.ProcessEnv = process.env) {
  const p = configProblems(env);
  if (p.length) throw new Error(`Invalid configuration:\n - ${p.join('\n - ')}`);
}
