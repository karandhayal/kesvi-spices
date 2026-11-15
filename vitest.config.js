import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    environment: 'node',
    pool: 'forks',
    fileParallelism: false,
    testTimeout: 20000,
    env: {
      NODE_ENV: 'test',
      DB_DIALECT: 'sqlite',
      DB_STORAGE: ':memory:',
      APP_SECRET: 'test-secret-test-secret-test-secret-1234',
      APP_URL: 'http://localhost:3000',
      RAZORPAY_KEY_ID: 'rzp_test_key',
      RAZORPAY_KEY_SECRET: 'rzp_test_secret',
      RAZORPAY_WEBHOOK_SECRET: 'whsec_test',
      SHIPROCKET_WEBHOOK_TOKEN: 'sr-token',
      STORAGE_DIR: '/tmp/parosa-test-storage',
    },
  },
});
