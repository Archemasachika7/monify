import { spawn } from 'node:child_process'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const root = dirname(fileURLToPath(import.meta.url))
const port = 8793
const url = 'http://127.0.0.1:' + port
const profile = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Monify', 'RustApp')

async function health() {
  try {
    const res = await fetch(url + '/api/health', { redirect: 'error', signal: AbortSignal.timeout(1500) })
    if (res.status === 503) return 'starting'
    const reply = await res.json().catch(() => null)
    return reply?.ok === true && reply?.vaultVersion === 1 && reply.orderRequestIds === true ? 'ready' : 'occupied'
  } catch (e) {
    return e.cause?.code === 'ECONNREFUSED' ? 'offline' : 'unreachable'
  }
}

async function launch() {
  let state = await health()
  if (state === 'offline') {
    mkdirSync(profile, { recursive: true })
    const log = openSync(join(profile, 'server.log'), 'a')
    try {
      const envFile = process.env.MONIFY_BROKER_ENV || join(root, '.env')
      const child = spawn(process.execPath, ['--env-file-if-exists=' + envFile, 'runtime/server.mjs'], {
        cwd: root, detached: true, windowsHide: true, stdio: ['ignore', log, log],
        env: { ...process.env, PORT: String(port), MONIFY_HOST: '127.0.0.1', PGLITE_DIR: join(profile, 'db'),
          DATABASE_URL: '', NSE_MCP: 'off' },
      })
      child.unref()
    } finally { closeSync(log) }
  }
  for (let attempt = 0; attempt < 80 && (state === 'starting' || state === 'offline'); attempt++) {
    await delay(500)
    state = await health()
  }
  if (state !== 'ready') throw new Error('Could not start this version of Monify on port 8793. Check the existing server and ' + join(profile, 'server.log'))
  if (process.argv.includes('--server-only')) {
    console.log('Monify is running at ' + url)
    return
  }
  const app = spawn(join(root, 'Monify.exe'), [], { cwd: root, detached: true, stdio: 'ignore', env: { ...process.env, MONIFY_SERVER: url } })
  app.unref()
}
launch().catch(error => { console.error(error.message); process.exitCode = 1 })
