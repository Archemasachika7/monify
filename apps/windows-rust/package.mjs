// Run from a Windows checkout after building the Rust release and the web frontend.
import { build } from 'esbuild'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('../../', import.meta.url))
const web = resolve(repo, process.argv[2] || 'dist')
if (process.platform !== 'win32' || !existsSync(join(web, 'index.html'))) throw Error('Build the frontend on Windows first.')
const builds = join(repo, '.data', 'builds')
mkdirSync(builds, { recursive: true })
const stage = mkdtempSync(join(builds, 'Monify-Windows-'))
const runtime = join(stage, 'runtime')
mkdirSync(runtime)
copyFileSync(join(repo, 'native/target/release/monify.exe'), join(stage, 'Monify.exe'))
copyFileSync(process.execPath, join(runtime, 'node.exe'))
const nodeLicense = join(runtime, 'Node-LICENSE.txt')
if (process.env.MONIFY_NODE_LICENSE) {
  copyFileSync(process.env.MONIFY_NODE_LICENSE, nodeLicense)
} else {
  const license = await fetch('https://raw.githubusercontent.com/nodejs/node/' + process.version + '/LICENSE')
  if (!license.ok) throw Error('Cannot retrieve the license for Node ' + process.version)
  writeFileSync(nodeLicense, await license.text())
}
cpSync(join(repo, 'node_modules/@electric-sql/pglite'), join(runtime, 'node_modules/@electric-sql/pglite'), { recursive: true })
cpSync(web, join(stage, 'dist'), { recursive: true })
for (const file of ['launch.mjs', 'Start-Monify.cmd']) copyFileSync(join(repo, 'apps/windows-rust', file), join(stage, file))
await build({ entryPoints: [join(repo, 'server/index.ts')], outfile: join(runtime, 'server.mjs'), bundle: true, platform: 'node', format: 'esm',
  target: 'node22', external: ['@electric-sql/pglite'], legalComments: 'linked',
  banner: { js: "import { createRequire as __monifyRequire } from 'node:module'; const require = __monifyRequire(import.meta.url);" } })
execFileSync('tar.exe', ['-a', '-cf', join(builds, 'Monify-Windows-Rust.zip'), '-C', stage, '.'])
// The checkout launcher lets the local server use its existing broker settings.
// Secrets and machine-specific paths stay out of the portable ZIP.
writeFileSync(join(builds, 'Start-Monify-Local.cmd'), [
  '@echo off', 'setlocal', 'set "MONIFY_BROKER_ENV=%~dp0..\\..\\.env"',
  'call "%~dp0' + basename(stage) + '\\Start-Monify.cmd"', '',
].join('\r\n'))
console.log(stage)
