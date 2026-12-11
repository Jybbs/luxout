import { afterEach } from 'vitest'

import '../../plugin/common/modules.ts'

afterEach(() => {
  globalThis.window?.localStorage.clear()
})
