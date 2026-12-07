// Runs after "cap add android". It limits unencrypted connections to 127.0.0.1, which "adb reverse" links to
// the PC over USB. It also turns off Android backups and adds the KellyOS icon.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const main = join(here, 'android/app/src/main')
const res = join(main, 'res')

mkdirSync(join(res, 'xml'), { recursive: true })
writeFileSync(join(res, 'xml/network_security_config.xml'), `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">127.0.0.1</domain>
    </domain-config>
</network-security-config>
`)

const manifestPath = join(main, 'AndroidManifest.xml')
let manifest = readFileSync(manifestPath, 'utf8')
function replaceOnce(from, to) {
  if (manifest.split(from).length !== 2) throw new Error(`AndroidManifest.xml should contain this once: ${from}`)
  manifest = manifest.replace(from, () => to)
}
if (!manifest.includes('android:allowBackup="false"')) {
  replaceOnce('android:allowBackup="true"', 'android:allowBackup="false"')
}
if (!manifest.includes('android:networkSecurityConfig="@xml/network_security_config"')) {
  replaceOnce('<application', '<application\n        android:networkSecurityConfig="@xml/network_security_config"')
}
writeFileSync(manifestPath, manifest)

// Replace Capacitor's placeholder icons. Without adaptive icon files, Android uses these PNG files.
const resources = realpathSync(res)
for (const folder of readdirSync(res).filter((name) => name.startsWith('mipmap-'))) {
  const path = join(res, folder)
  if (dirname(realpathSync(path)) !== resources) throw new Error(`Icon folder is outside Android resources: ${path}`)
  rmSync(path, { recursive: true })
}
const icons = join(res, 'mipmap-xxxhdpi')
mkdirSync(icons)
for (const name of ['ic_launcher.png', 'ic_launcher_round.png']) copyFileSync(join(here, '../../public/icons/monify-192.png'), join(icons, name))

const java = join(main, 'java', 'app', 'monify', 'test')
for (const name of ['MainActivity.java', 'QuantPlugin.java', 'FileExportPlugin.java']) copyFileSync(join(here, 'java', name), join(java, name))
console.log('Android project ready: unencrypted connections are limited to 127.0.0.1, and backups are off.')
