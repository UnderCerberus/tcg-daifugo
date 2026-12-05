import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watchForUpdates } from './appUpdate'

let page: EventTarget & { visibilityState: string }
let browser: EventTarget
const request = vi.fn<typeof fetch>()
const ready = () => vi.advanceTimersByTimeAsync(0)
const response = (version: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify({ version }), { status }))

beforeEach(() => {
  vi.useFakeTimers()
  request.mockReset()
  request.mockImplementation(() => response('1796464000000'))
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  browser = Object.assign(new EventTarget(), { setInterval, clearInterval })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', browser)
  vi.stubGlobal('location', { origin: 'https://example.com' })
  vi.stubGlobal('fetch', request)
})

afterEach(() => {
  vi.clearAllTimers()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('app update detection', () => {
  it('bypasses the cached version and leaves the current build alone', async () => {
    const available = vi.fn()
    watchForUpdates('1796464000000', available)
    await ready()
    const [url, options] = request.mock.calls[0]
    expect((url as URL).pathname).toBe('/tcg-daifugo/version.json')
    expect((url as URL).searchParams.has('_')).toBe(true)
    expect(options?.cache).toBe('no-store')
    expect(available).not.toHaveBeenCalled()
  })

  it('reports a newer build once, including after a Safari page restore', async () => {
    const available = vi.fn()
    watchForUpdates('1796464000000', available)
    await ready()
    request.mockImplementation(() => response('1796465000000'))
    browser.dispatchEvent(new Event('pageshow'))
    await ready()
    expect(available).toHaveBeenCalledExactlyOnceWith('1796465000000')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(available).toHaveBeenCalledTimes(1)
  })

  it('waits while hidden and rechecks on return to the foreground', async () => {
    page.visibilityState = 'hidden'
    const available = vi.fn()
    request.mockImplementation(() => response('1796465000000'))
    watchForUpdates('1796464000000', available)
    await ready()
    expect(request).not.toHaveBeenCalled()
    page.visibilityState = 'visible'
    page.dispatchEvent(new Event('visibilitychange'))
    await ready()
    expect(available).toHaveBeenCalledExactlyOnceWith('1796465000000')
  })

  it('ignores unavailable or malformed metadata without disrupting a match', async () => {
    const available = vi.fn()
    request.mockRejectedValueOnce(new Error('offline'))
      .mockImplementationOnce(() => response('1796465000000', 503))
      .mockImplementationOnce(() => response(null))
      .mockImplementationOnce(() => response('invalid/version'))
    watchForUpdates('1796464000000', available)
    await ready()
    for (let i = 0; i < 3; i++) {
      browser.dispatchEvent(new Event('pageshow'))
      await ready()
    }
    expect(available).not.toHaveBeenCalled()
  })

  it('ignores an older edge response instead of repeatedly reloading', async () => {
    const available = vi.fn()
    request.mockImplementation(() => response('1796463000000'))
    watchForUpdates('1796464000000', available)
    await ready()
    expect(available).not.toHaveBeenCalled()
  })

  it('does not overlap requests or report a late response after disposal', async () => {
    let complete!: (response: Response) => void
    request.mockImplementation(() => new Promise(resolve => { complete = resolve }))
    const available = vi.fn()
    const stop = watchForUpdates('1796464000000', available)
    browser.dispatchEvent(new Event('pageshow'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(request).toHaveBeenCalledTimes(1)
    stop()
    complete(new Response(JSON.stringify({ version: '1796465000000' })))
    await ready()
    browser.dispatchEvent(new Event('pageshow'))
    page.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(request).toHaveBeenCalledTimes(1)
    expect(available).not.toHaveBeenCalled()
  })
})
