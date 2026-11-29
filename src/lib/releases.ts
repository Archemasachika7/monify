// Finds real installers on GitHub Releases. A download button appears only when its file exists.
export type Device = 'windows' | 'android' | 'mac' | 'ios' | 'other'
export type Installer = 'windows' | 'android' | 'mac'
export interface ReleaseFile { url: string; mb: number }
export interface Release { tag: string; files: Partial<Record<Installer, ReleaseFile>> }

const FILES: Record<Installer, string> = {
  windows: 'Monify-windows-setup.exe', android: 'Monify-android.apk', mac: 'Monify-mac.dmg',
}

/** Set VITE_RELEASE_REPO=owner/name when building, after publishing the first release. */
export function releaseRepo(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(value) ? value : null
}

export function parseRelease(json: unknown, repo: string): Release | null {
  const data = json as { tag_name?: unknown; assets?: unknown } | null
  if (typeof data?.tag_name !== 'string' || !Array.isArray(data.assets)) return null
  const files: Release['files'] = {}
  for (const [kind, name] of Object.entries(FILES) as [Installer, string][]) {
    const asset = data.assets.find((item: { name?: unknown } | null) => item?.name === name) as { size?: unknown; browser_download_url?: unknown } | undefined
    const url = asset?.browser_download_url
    // Link only to this repository's own release files.
    if (typeof url === 'string' && url.startsWith(`https://github.com/${repo}/releases/download/`)) {
      files[kind] = { url, mb: typeof asset?.size === 'number' ? Math.round(asset.size / 100_000) / 10 : 0 }
    }
  }
  return { tag: data.tag_name.slice(0, 40), files }
}

export async function latestRelease(repo: string): Promise<Release | null> {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
  return response.ok ? parseRelease(await response.json(), repo) : null
}

/** iPads can identify as Macs, so a Mac with a touchscreen is treated as an iPad. */
export function detectDevice(userAgent: string, touchPoints = 0): Device {
  if (/android/i.test(userAgent)) return 'android'
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1)) return 'ios'
  if (/windows/i.test(userAgent)) return 'windows'
  return /macintosh/i.test(userAgent) ? 'mac' : 'other'
}
