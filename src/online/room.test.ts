import { describe, expect, it, vi } from 'vitest'
import { createRoom, joinRoom } from './room'

const { peers, Connection, Peer: MockPeer } = vi.hoisted(() => {
  class Emitter {
    listeners = new Map<string, (...args: unknown[]) => void>()
    on(event: string, callback: (...args: unknown[]) => void) { this.listeners.set(event, callback) }
    emit(event: string, ...args: unknown[]) { this.listeners.get(event)?.(...args) }
  }
  class Connection extends Emitter {
    open = true
    send = vi.fn()
    close = vi.fn(() => this.emit('close'))
  }
  class Peer extends Emitter {
    open = true
    destroy = vi.fn()
    connect = vi.fn()
    constructor(readonly id?: string) {
      super()
      peers.push(this)
    }
  }
  const peers: Peer[] = []
  return { peers, Connection, Peer }
})

vi.mock('peerjs', () => ({ default: MockPeer }))

describe('online room lifecycle', () => {
  it('isolates a late join and its connection errors from seated players', () => {
    const update = vi.fn()
    const closed = vi.fn()
    const room = createRoom('123456789abc', 'Host', { update, closed })
    try {
      const host = peers.at(-1)!
      host.emit('open')
      const guest = new Connection()
      host.emit('connection', guest)
      guest.emit('data', { type: 'join', name: 'Guest' })
      room.start!()
      expect(guest.send.mock.lastCall?.[0]).toMatchObject({ type: 'state', view: { kind: 'battle' } })

      const late = new Connection()
      host.emit('connection', late)
      late.emit('data', { type: 'join', name: 'Late' })
      expect(late.send.mock.calls).toEqual([[{ type: 'closed', reason: 'この部屋は対戦中です。', retryable: true }]])
      const updates = update.mock.calls.length
      host.emit('error', { type: 'webrtc' })
      late.emit('error', { type: 'negotiation-failed' })
      expect(late.close).toHaveBeenCalledOnce()
      expect(closed).not.toHaveBeenCalled()
      expect(host.destroy).not.toHaveBeenCalled()
      expect(update).toHaveBeenCalledTimes(updates)

      guest.emit('close')
      expect(update.mock.lastCall?.[1]).toContain('CPUに交代')
    } finally {
      room.close()
    }
  })

  it.each(['この部屋は満員です。', 'この部屋は対戦中です。'])('reports a retryable rejection: %s', reason => {
    const closed = vi.fn()
    const room = joinRoom('123456789abc', 'Guest', { update: vi.fn(), closed })
    try {
      const guest = peers.at(-1)!
      const conn = new Connection()
      guest.connect.mockReturnValue(conn)
      guest.emit('open')
      conn.emit('data', { type: 'closed', reason, retryable: true })
      expect(closed).toHaveBeenCalledExactlyOnceWith(reason, true)
    } finally {
      room.close()
    }
  })

  it('reports an unreachable room as terminal', () => {
    const closed = vi.fn()
    const room = joinRoom('123456789abc', 'Guest', { update: vi.fn(), closed })
    try {
      peers.at(-1)!.emit('error', { type: 'peer-unavailable' })
      expect(closed).toHaveBeenCalledExactlyOnceWith('部屋に接続できません。リンクや通信環境を確認してください。', false)
    } finally {
      room.close()
    }
  })

  it('assigns the guest an ID before signalling and ignores open after cancellation', () => {
    const update = vi.fn()
    const closed = vi.fn()
    const room = joinRoom('123456789abc', 'Guest', { update, closed })
    const guest = peers.at(-1)!
    try {
      expect(guest.id).toMatch(/^tcg-daifugo-guest-[\da-f-]{36}$/)
      room.close()
      guest.emit('open')
      expect(guest.destroy).toHaveBeenCalledOnce()
      expect(guest.connect).not.toHaveBeenCalled()
      expect(update).not.toHaveBeenCalled()
      expect(closed).not.toHaveBeenCalled()
    } finally {
      room.close()
    }
  })
})
