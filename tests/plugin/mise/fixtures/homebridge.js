import { spawn }                                                from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer }                                         from 'node:http'
import { join }                                                 from 'node:path'
import { pathToFileURL }                                        from 'node:url'
import { parseArgs }                                            from 'node:util'

const { values } = parseArgs({
  options: {
    'insecure'                 : { short: 'I', type: 'boolean' },
    'no-qrcode'                : { short: 'Q', type: 'boolean' },
    'plugin-path'              : { short: 'P', type: 'string' },
    'strict-plugin-resolution' : { type: 'boolean' },
    'user-storage-path'        : { short: 'U', type: 'string' }
  }
})
const storage  = values['user-storage-path'] ?? ''
const file     = (name) => join(storage, name)
const acts     = existsSync(file('acts.json')) ? JSON.parse(readFileSync(file('acts.json'), 'utf8')) : {}
const config   = JSON.parse(readFileSync(file('config.json'), 'utf8'))
const marker   = file('started')
const again    = existsSync(marker)
const block    = config.platforms[0]
const conflict = `Error: listen EADDRINUSE: address already in use :::${config.bridge.port}`
const plugins  = values['plugin-path'] ?? ''
let loaded     = true

for (const name of existsSync(plugins) ? readdirSync(plugins) : []) {
  if (!name.startsWith('homebridge-')) continue

  const { main } = JSON.parse(readFileSync(join(plugins, name, 'package.json'), 'utf8'))

  await import(pathToFileURL(join(plugins, name, main)).href).catch((error) => {
    console.error(`ERROR LOADING PLUGIN ${name}:`)
    console.error(error)
    loaded = false
  })
}

setInterval(() => {}, 60_000)
process.on('SIGTERM', () => {
  const trail = `process.stdin.on('end', () => console.log(${JSON.stringify(acts.trails)})).resume()`

  if (acts.trails) spawn(process.execPath, ['-e', trail], { stdio: ['pipe', 'inherit', 'inherit'] })
  if (!acts.lingers) process.exit(0)
})
console.log(`Started with ${process.argv.slice(2).join(' ')}`)
console.log(`Preloaded with ${process.execArgv.join(' ')}`)

if (loaded && ((block && !acts.silent) || acts.initializes)) console.log('Initializing Luxout platform...')

await new Promise((resolve) => process.stdout.write('', resolve))
writeFileSync(marker, '')

if (acts.logs) console.error(acts.logs)
if (acts.writes) writeFileSync(acts.writes, '')
if (acts.fetches) await fetch(acts.fetches).catch(({ cause }) => console.error('Fetch failed:', cause?.code))

if (acts.conflicts && again) {
  console.error(conflict)
  process.exit(143)
}

if (!acts.mute) {
  createServer((request, response) => {
    const answered = values.insecure && request.url === '/accessories'

    response.writeHead(answered ? 200 : 470).end(JSON.stringify({ accessories: acts.accessories ?? [] }))
  }).listen(config.bridge.port, () => {
    const listening = `Homebridge v9.9.9 (${config.bridge.name}) is running on port ${config.bridge.port}.\n`

    process.stdout.write(listening, () => {
      if (acts.exits) process.exit(1)
      if (acts.conflictsLate && again) console.error(conflict)
    })
  })
}
