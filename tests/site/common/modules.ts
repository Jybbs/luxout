import { afterEach } from 'vitest'

import '../../plugin/common/modules.ts'

afterEach(() => {
  globalThis.localStorage?.clear()
})
