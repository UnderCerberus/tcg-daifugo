import Peer, { type DataConnection } from 'peerjs'
import { chooseCpuMove, nextRound, startMatch, takeTurn, type Match, type Move } from '../game/match'
import { DEFAULT_RULES, isRuleKey, type RuleKey, type RuleSettings } from '../game/ruleSettings'
import {
  applyGuestMove, battleView, parseGuestMessage, peerId, ROOM_SIZE, type HostMessage, type RoomView, type Seat,
} from './protocol'

type RoomEvents = {
  update: (view: RoomView, notice: string) => void
  closed: (reason: string, retryable?: boolean) => void
}

export type Room = {
  move: (move: Move) => void
  close: () => void
  start?: () => void
  next?: () => void
  setRule?: (key: RuleKey, enabled: boolean) => void
}

const timeout = 20_000
const hostLeft = 'ホストとの接続が切れました。'
const unavailable = '部屋に接続できません。リンクや通信環境を確認してください。'
const disconnected = '通信が切れました。もう一度お試しください。'
const cpuSeat = (i: number): Seat => ({ name: `CPU ${i}`, cpu: true })

export function createRoom(code: string, name: string, events: RoomEvents): Room {
  const peer = new Peer(peerId(code))
  const seats: Seat[] = Array.from({ length: ROOM_SIZE }, (_, i) => i === 0 ? { name, cpu: false } : cpuSeat(i))
  const connections = new Map<DataConnection, { seat: number; timer: ReturnType<typeof setTimeout> }>()
  let match: Match | null = null
  let rules: RuleSettings = DEFAULT_RULES
  let revision = 0
  let notice = ''
  let closed = false
  let cpuTimer: ReturnType<typeof setTimeout> | undefined
  const openTimer = setTimeout(() => fail('部屋を作れませんでした。通信環境を確認してください。'), timeout)

  function view(you: number): RoomView {
    const players = [...seats]
    return match ? { kind: 'battle', battle: battleView(match, you, players) } : { kind: 'lobby', you, seats: players, rules }
  }

  function sendState(conn: DataConnection, seat: number, message = notice): void {
    const state: HostMessage = { type: 'state', revision, view: view(seat), notice: message }
    if (conn.open) conn.send(state)
  }

  function publish(): void {
    revision++
    for (const [conn, member] of connections) {
      if (member.seat > 0) sendState(conn, member.seat)
    }
    events.update(view(0), notice)
    clearTimeout(cpuTimer)
    if (match && match.turn > 0 && seats[match.turn].cpu) {
      cpuTimer = setTimeout(() => {
        if (!match || closed) return
        match = takeTurn(match, match.turn, chooseCpuMove(match))
        publish()
      }, 650)
    }
  }

  function close(): void {
    if (closed) return
    closed = true
    clearTimeout(openTimer)
    clearTimeout(cpuTimer)
    for (const member of connections.values()) clearTimeout(member.timer)
    connections.clear()
    peer.destroy()
  }

  function fail(reason: string): void {
    if (closed) return
    close()
    events.closed(reason)
  }

  peer.on('open', () => {
    clearTimeout(openTimer)
    publish()
  })
  peer.on('error', error => {
    if (error.type === 'peer-unavailable' || error.type === 'webrtc') return
    fail('部屋を維持できませんでした。もう一度お試しください。')
  })
  peer.on('disconnected', () => fail(disconnected))
  peer.on('connection', conn => {
    function remove(): void {
      const member = connections.get(conn)
      if (!member) return
      clearTimeout(member.timer)
      connections.delete(conn)
      if (member.seat > 0 && !closed) {
        const { seat } = member
        notice = match ? `${seats[seat].name}が退出したため、CPUに交代しました。` : `${seats[seat].name}が退出しました。`
        seats[seat] = cpuSeat(seat)
        publish()
      }
    }

    const member = { seat: -1, timer: setTimeout(() => { remove(); conn.close() }, timeout) }
    connections.set(conn, member)
    conn.on('close', remove)
    conn.on('error', () => { remove(); conn.close() })
    conn.on('data', value => {
      if (closed || !connections.has(conn)) return
      const message = parseGuestMessage(value)
      if (member.seat < 0) {
        if (message?.type !== 'join') return
        const seat = seats.findIndex(player => player.cpu)
        if (match || seat < 0) {
          const rejection: HostMessage = {
            type: 'closed', reason: match ? 'この部屋は対戦中です。' : 'この部屋は満員です。', retryable: true,
          }
          conn.send(rejection)
          return
        }
        clearTimeout(member.timer)
        member.seat = seat
        seats[seat] = { name: message.name, cpu: false }
        notice = `${message.name}が参加しました。`
        publish()
      } else if (match && message?.type === 'move') {
        const next = applyGuestMove(match, member.seat, revision, message)
        if (next === match) {
          sendState(conn, member.seat, 'その手は出せません。現在の場を確認してください。')
        } else {
          match = next
          publish()
        }
      }
    })
  })

  return {
    close,
    setRule: (key, enabled) => {
      if (closed || match || !peer.open || !isRuleKey(key) || typeof enabled !== 'boolean' || rules[key] === enabled) return
      rules = Object.freeze({ ...rules, [key]: enabled })
      publish()
    },
    start: () => {
      if (closed || match || !peer.open) return
      match = startMatch(Math.random, rules)
      publish()
    },
    next: () => {
      if (closed || !match || match.turn !== -1) return
      match = nextRound(match)
      publish()
    },
    move: move => {
      if (closed || !match) return
      const next = takeTurn(match, 0, move)
      if (next === match) return
      match = next
      publish()
    },
  }
}

export function joinRoom(code: string, name: string, events: RoomEvents): Room {
  const peer = new Peer(`tcg-daifugo-guest-${crypto.randomUUID()}`)
  let connection: DataConnection | undefined
  let revision = -1
  let closed = false
  const openTimer = setTimeout(() => fail(unavailable), timeout)

  function close(): void {
    if (closed) return
    closed = true
    clearTimeout(openTimer)
    peer.destroy()
  }

  function fail(reason: string, retryable = false): void {
    if (closed) return
    close()
    events.closed(reason, retryable)
  }

  peer.on('error', () => fail(revision < 0 ? unavailable : disconnected))
  peer.on('disconnected', () => fail(revision < 0 ? unavailable : disconnected))
  peer.on('open', () => {
    if (closed) return
    const conn = peer.connect(peerId(code), { reliable: true, serialization: 'json' })
    connection = conn
    conn.on('open', () => conn.send({ type: 'join', name }))
    conn.on('error', () => fail(revision < 0 ? unavailable : hostLeft))
    conn.on('close', () => fail(revision < 0 ? unavailable : hostLeft))
    conn.on('data', value => {
      const message = value as HostMessage | null
      if (closed || !message) return
      if (message.type === 'closed' && typeof message.reason === 'string') {
        fail(message.reason, message.retryable === true)
      } else if (message.type === 'state' && Number.isSafeInteger(message.revision) && message.revision >= revision &&
                 (message.view?.kind === 'lobby' || message.view?.kind === 'battle') && typeof message.notice === 'string') {
        clearTimeout(openTimer)
        revision = message.revision
        events.update(message.view, message.notice)
      }
    })
  })
  return {
    close,
    move: move => {
      if (!closed && connection?.open && revision >= 0) {
        connection.send({ type: 'move', revision, move })
      }
    },
  }
}
