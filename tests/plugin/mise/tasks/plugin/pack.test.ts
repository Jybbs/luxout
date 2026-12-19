/** @module-tag spawns-many */
import { mkdir, readFile, readdir, symlink } from 'node:fs/promises'
import { delimiter, join }                   from 'node:path'

import { describe } from 'vitest'

import { plant, test } from '../../../common/scratch.js'
import { spawned }     from '../../../common/sync.js'
import { root }        from '../../../common/paths.js'

const MANIFEST = {
  files   : ['config.schema.json', 'dist/'],
  license : 'MIT',
  main    : 'dist/index.js',
  name    : 'luxout-fixture',
  type    : 'module',
  version : '1.2.3'
}
const PACKAGE = {
  '.github/README.md'         : '# Fixture\n',
  'config.schema.json'        : JSON.stringify({ customUiPath: './dist/ui' }),
  'dist/index.js'             : 'export default () => {}\n',
  'dist/ui/public/index.css'  : '#query::placeholder { color: #666; }\n',
  'dist/ui/public/index.html' : '<script src="index.js" type="module"></script>\n',
  'dist/ui/public/index.js'   : "document.title = 'Fixture'\n",
  'dist/ui/server.js'         : "process.send({ action: 'ready' })\n",
  'package.json'              : JSON.stringify(MANIFEST)
}
const task = join(root, '.mise', 'tasks', 'plugin', 'pack')

async function pack(files: Record<string, string>, scratch: string, env: NodeJS.ProcessEnv = {}) {
  await plant(scratch, files)

  const path = [join(scratch, 'bin'), join(root, '.mise', 'bin'), process.env.PATH].join(delimiter)

  return spawned(task, [], {
    cwd : scratch,
    env : {
      ...process.env,
      PATH                       : path,
      TMPDIR                     : scratch,
      npm_config_cache           : join(scratch, '.npm'),
      npm_config_offline         : 'true',
      npm_config_update_notifier : 'false',
      ...env
    }
  })
}

describe.concurrent('plugin:pack', () => {
  test('copies the README to the root, prints the files, and imports the package', async ({
    expect,
    scratch
  }) => {
    const { status, stdout } = await pack(PACKAGE, scratch)

    expect({ readme: await readFile(join(scratch, 'README.md'), 'utf8'), status, stdout }).toEqual({
      readme : '# Fixture\n',
      status : 0,
      stdout : expect.stringMatching(
        /^README\.md\nconfig\.schema\.json\ndist\/index\.js\ndist\/ui\/public\/index\.css\ndist\/ui\/public\/index\.html\ndist\/ui\/public\/index\.js\ndist\/ui\/server\.js\npackage\.json\n/
      )
    })
  })

  test('makes the directory it installs the tarball into under TMPDIR', async ({ expect, scratch }) => {
    const tmpdir = join(scratch, 'file')

    const { status, stderr } = await pack({ ...PACKAGE, file: '' }, scratch, { TMPDIR: tmpdir })

    expect({ status, stderr }).toEqual({ status: 1, stderr: expect.stringContaining(tmpdir) })
  })

  test('removes the directory it installs the tarball into', async ({ expect, scratch }) => {
    await pack(PACKAGE, scratch)

    expect((await readdir(scratch)).filter((entry) => entry.startsWith('tmp.'))).toEqual([])
  })

  test('installs the tarball without running its install scripts', async ({ expect, scratch }) => {
    const manifest = JSON.stringify({ ...MANIFEST, scripts: { postinstall: 'exit 1' } })

    const { status } = await pack({ ...PACKAGE, 'package.json': manifest }, scratch)

    expect(status).toBe(0)
  })

  test('packs only what the build wrote, running no lifecycle script the manifest declares', async ({
    expect,
    scratch
  }) => {
    const scripts  = { prepack: 'touch dist/prepack.js', prepare: 'touch dist/prepare.js' }
    const manifest = JSON.stringify({ ...MANIFEST, scripts })
    const env      = { NPM_CONFIG_IGNORE_SCRIPTS: 'false' }

    const { status, stdout } = await pack({ ...PACKAGE, 'package.json': manifest }, scratch, env)

    expect({ status, stdout }).toEqual({ status: 0, stdout: expect.not.stringMatching(/prepa(?:ck|re)\.js/) })
  })

  test('fails a package whose main imports a file the tarball leaves out', async ({ expect, scratch }) => {
    const files = {
      ...PACKAGE,
      'dist/index.js' : "export { default } from '../lib/plugin.js'\n",
      'lib/plugin.js' : 'export default () => {}\n'
    }

    const { status, stderr } = await pack(files, scratch)

    expect({ status, stderr }).toEqual({ status: 1, stderr: expect.stringContaining('ERR_MODULE_NOT_FOUND') })
  })

  test.for([
    { key: 'repository', value: 'https://example.com/luxout' },
    { key: 'types', value: 'dist/index.d.ts' }
  ])('fails where publint reports pkg.$key', async ({ key, value }, { expect, scratch }) => {
    const manifest = JSON.stringify({ ...MANIFEST, [key]: value })

    const { status, stdout } = await pack({ ...PACKAGE, 'package.json': manifest }, scratch)

    expect({ status, stdout }).toEqual({ status: 1, stdout: expect.stringContaining(`pkg.${key}`) })
  })

  test('fails a tarball whose files leave out README.md', async ({ expect, scratch }) => {
    await mkdir(join(scratch, 'bin'), { recursive: true })
    await symlink(join(import.meta.dirname, '..', '..', 'fixtures', 'npm.sh'), join(scratch, 'bin', 'npm'))

    expect(await pack(PACKAGE, scratch)).toEqual({
      status : 1,
      stderr : 'The tarball holds no README.md, so npm shows no README for the package\n',
      stdout : 'package.json\n'
    })
  })

  test.for([
    { file: 'dist/ui/public/index.css', reason: 'the settings page has no stylesheet to load' },
    { file: 'dist/ui/public/index.html', reason: 'the Homebridge UI has no settings page to show' },
    {
      file   : 'dist/ui/public/index.js',
      reason : 'the settings page cannot search for a location or show the generated form below it'
    },
    { file: 'dist/ui/server.js', reason: 'the settings page has no server script to answer it' }
  ])('fails a tarball leaving out $file', async ({ file, reason }, { expect, scratch }) => {
    const files = Object.fromEntries(Object.entries(PACKAGE).filter(([path]) => path !== file))

    const { status, stderr } = await pack(files, scratch)

    expect({ status, stderr }).toEqual({ status: 1, stderr: `The tarball holds no ${file}, so ${reason}\n` })
  })

  test('looks for the settings page under the customUiPath config.schema.json names', async ({
    expect,
    scratch
  }) => {
    const schema = JSON.stringify({ customUiPath: './dist/page' })

    const { status, stderr } = await pack({ ...PACKAGE, 'config.schema.json': schema }, scratch)

    expect({ status, stderr }).toEqual({
      status : 1,
      stderr : 'The tarball holds no dist/page/public/index.html, '
             + 'so the Homebridge UI has no settings page to show\n'
    })
  })

  test('passes a settings page packed under another customUiPath', async ({ expect, scratch }) => {
    const moved  = Object.entries(PACKAGE).map(([file, text]) =>
      [file.replace('dist/ui/', 'dist/page/'), text]
    )
    const schema = JSON.stringify({ customUiPath: './dist/page' })

    const { status } = await pack({ ...Object.fromEntries(moved), 'config.schema.json': schema }, scratch)

    expect(status).toBe(0)
  })

  test.for([
    { env: {}, script: '', seconds: '10', what: 'stops before it sends its ready message' },
    {
      env     : { PACK_READY_SECONDS: '0.1' },
      script  : 'setInterval(() => {}, 1000)\n',
      seconds : '0.1',
      what    : 'never sends its ready message'
    }
  ])('fails a server script that $what', async ({ env, script, seconds }, { expect, scratch }) => {
    const files              = { ...PACKAGE, 'dist/ui/server.js': script }
    const { status, stderr } = await pack(files, scratch, env)

    expect({ status, stderr }).toEqual({
      status : 1,
      stderr : expect.stringContaining(`The server script sent no ready message within ${seconds} seconds\n`)
    })
  })
})
