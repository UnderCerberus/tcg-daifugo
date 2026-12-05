/** Recheck when Safari restores an open page, without discarding a match. */
export function watchForUpdates(currentVersion: string, onAvailable: (version: string) => void): () => void {
  let checking = false
  let reportedVersion = currentVersion
  let stopped = false
  const check = async () => {
    if (stopped || checking || document.visibilityState === 'hidden') return
    checking = true
    try {
      const url = new URL('version.json', new URL(import.meta.env.BASE_URL, location.origin))
      url.searchParams.set('_', Date.now().toString())
      const response = await fetch(url, { cache: 'no-store' })
      if (!response.ok) return
      const { version } = await response.json() as { version?: unknown }
      if (!stopped && typeof version === 'string' && /^\d{13}$/.test(version)
        && Number(version) > Number(reportedVersion)) {
        reportedVersion = version
        onAvailable(version)
      }
    } catch {
      // Offline or deployment in progress: leave the current game untouched.
    } finally {
      checking = false
    }
  }
  const recheck = () => { void check() }
  window.addEventListener('pageshow', recheck)
  document.addEventListener('visibilitychange', recheck)
  const timer = window.setInterval(recheck, 60_000)
  recheck()
  return () => {
    stopped = true
    window.clearInterval(timer)
    window.removeEventListener('pageshow', recheck)
    document.removeEventListener('visibilitychange', recheck)
  }
}
