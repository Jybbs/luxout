import { join } from 'node:path'

import { defineConfig } from 'vitest/config'

const root = join(import.meta.dirname, '..', '..')

export default defineConfig({
  cacheDir: '.cache/scripts/vite',
  root: root,
  test: {
    expect: { requireAssertions: true },
    fsModuleCachePath: '.cache/scripts/vitest',
    include: ['tests/scripts/**/*.test.ts'],
    restoreMocks: true,
    sequence: { shuffle: true },
    testTimeout: 30_000,
    unstubEnvs: true
  }
})
