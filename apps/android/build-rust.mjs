import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const windows = process.platform === 'win32'
const host = { win32: 'windows-x86_64', linux: 'linux-x86_64', darwin: 'darwin-x86_64' }[process.platform]
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
const ndkDirectory = sdk && join(sdk, 'ndk')
const installed = ndkDirectory && existsSync(ndkDirectory)
  ? readdirSync(ndkDirectory, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  : []
const ndk = process.env.ANDROID_NDK_HOME
  || (installed.length ? join(ndkDirectory, installed.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]) : null)
const clang = ndk && host && join(ndk, 'toolchains', 'llvm', 'prebuilt', host, 'bin', windows ? 'clang.exe' : 'clang')
const main = join(here, 'android', 'app', 'src', 'main')
const build = join(here, '..', '..', 'native', 'target', 'android-quant')
const rust = join(here, 'rust')
const library = 'libmonify_quant.so'
const targets = [
  { triple: 'aarch64-linux-android', abi: 'arm64-v8a' },
  { triple: 'x86_64-linux-android', abi: 'x86_64' },
]

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}`)
  return `${result.stdout}\n${result.stderr}`
}

if (!existsSync(join(main, 'AndroidManifest.xml'))) throw new Error('Run npm run prepare-android first.')
if (!clang || !existsSync(clang)) throw new Error('Install the Android NDK or set ANDROID_NDK_HOME to its directory.')

for (const { triple, abi } of targets) {
  const output = run('cargo', [
    'rustc', '--manifest-path', join(rust, 'Cargo.toml'), '--target-dir', build, '--target', triple,
    '--offline', '--locked', '--release', '--', '--print=native-static-libs',
  ])
  const systemLibraries = output.match(/native-static-libs: ([^\r\n]+)/)?.[1].trim().split(/\s+/)
  if (!systemLibraries) throw new Error(`Cargo did not report the system libraries for ${triple}.`)
  const built = join(build, triple, 'release')
  run(clang, [
    `--target=${triple}24`, '-O2', '-fPIC', '-shared',
    '-Wl,--no-undefined', '-Wl,--exclude-libs,ALL', '-Wl,-z,max-page-size=16384',
    '-o', join(built, library), join(rust, 'quant_jni.c'), join(built, 'libmonify_android_quant.a'),
    ...systemLibraries,
  ])
  console.log(`Built ${library} for ${abi}`)
}

for (const { triple, abi } of targets) {
  const destination = join(main, 'jniLibs', abi)
  mkdirSync(destination, { recursive: true })
  copyFileSync(join(build, triple, 'release', library), join(destination, library))
}
