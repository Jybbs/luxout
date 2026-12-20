import { join } from 'node:path'

import { defaultExclude, defineConfig } from 'vitest/config'

import { thresholds }                        from './common/coverage.js'
import { root }                              from './common/paths.js'
import { TAGS }                              from './common/tags.js'
import { changedFiles, lockfiles, triggers } from './common/triggers.js'

const INCLUDE = ['tests/plugin/**/*.test.ts']
const PATHS   = ['.mise/config.toml', '.mise/mise.lock', 'site/.vitepress/vitest.config.ts']
// Node only applies changes to TZ on the main thread of a process.
const ZONED   = ['tests/plugin/sensor/reading.test.ts', 'tests/plugin/weather/schedule.test.ts']
const read    = [...PATHS, ...lockfiles(root)].map((file) => join(root, file))

export default defineConfig({
  cacheDir : '.cache/vite',
  root     : root,
  test     : {
    environmentOptions  : { happyDOM: { settings: { handleDisabledFileLoadingAsSuccess: true } } },
    expect              : { requireAssertions: true },
    experimental        : { vcsProvider: changedFiles(INCLUDE) },
    forceRerunTriggers  : [import.meta.filename, ...triggers(root, INCLUDE), ...read],
    fsModuleCachePath   : '.cache/vitest',
    isolate             : false,
    resolveSnapshotPath : (testPath, extension) => testPath + extension,
    restoreMocks        : true,
    sequence            : { shuffle: true },
    setupFiles          : ['tests/plugin/common/modules.ts'],
    unstubEnvs          : true,
    unstubGlobals       : true,

    coverage: {
      include          : ['.mise/**/*.ts', 'src/**/*.ts'],
      provider         : 'v8',
      reportOnFailure  : true,
      reportsDirectory : '.cache/coverage',
      thresholds       : thresholds()
    },

    projects: [
      {
        test: { exclude: [...defaultExclude, ...ZONED], include: INCLUDE, name: 'threads', pool: 'threads' }
      },
      {
        test: { include: ZONED, name: 'forks', pool: 'forks' }
      }
    ],

    reporters: process.env.GITHUB_ACTIONS
             ? ['default', ['github-actions', { jobSummary: { enabled: false } }]]
             : ['default'],

    tags: Object.entries(TAGS).map(([name, tag]) => ({ name, ...tag }))
  }
})
