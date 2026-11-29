import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { env: { RATE_LIMIT_OFF: '1', JWT_SECRET: 'test-secret', PAYMENT_WEBHOOK_SECRET: 'test-webhook-secret' }, include: ['test/**/*.spec.ts'], fileParallelism: false, testTimeout: 20000 },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
