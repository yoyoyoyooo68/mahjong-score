// 対局の進行：記録（イベント）を先頭から再生して、持ち点や局を毎回計算し直す。
// こうしておくと、途中の記録を直しても後ろの点数が自動でそろう。
import { calculate, scoreFromHanFu, WIND_NAMES } from './mahjong.ts'
import type { HandInput, Rules, ScoreError, ScoreResult } from './mahjong.ts'

export interface GameSettings {
  length: 'hanchan' | 'tonpu'
  startPoints: number
  tobi: boolean
  rules: Rules
}

export interface ManualInput {
  han: number // 役満は 13 × 倍数
  fu: number
  yakumanMult: number
  riichi: boolean // 和了者がこの局でリーチしていたか
}

export interface WinEvent {
  type: 'win'
  winner: number
  loser: number | null // null はツモ
  mode: 'tiles' | 'manual'
  hand: HandInput
  manual: ManualInput
  otherRiichi: number[] // 和了者以外でリーチした人
}

export interface DrawEvent {
  type: 'draw'
  abortive: boolean // 途中流局
  tenpai: number[]
  riichi: number[]
}

export type GameEvent = WinEvent | DrawEvent

export interface RoundState {
  round: number // 0 東, 1 南, 2 西...
  kyoku: number // 0-3（親の席番号と同じ）
  honba: number
  pot: number // 供託リーチ棒（点）
}

export interface Replayed {
  event: GameEvent
  before: RoundState
  scoresBefore: number[]
  deltas: number[]
  scoresAfter: number[]
  result: ScoreResult | ScoreError | null
}

export interface GameView {
  scores: number[]
  current: RoundState
  history: Replayed[]
  ended: boolean
  endReason: string | null
}

export const roundLabel = (r: RoundState) => `${WIND_NAMES[r.round % 4]}${r.kyoku + 1}局`

export const seatWindOf = (player: number, dealer: number) => (player - dealer + 4) % 4

export function winResult(ev: WinEvent, r: RoundState, rules: Rules): ScoreResult | ScoreError {
  const dealer = ev.winner === r.kyoku
  const tsumo = ev.loser === null
  if (ev.mode === 'manual') {
    const m = ev.manual
    const { base, limit, payment } = scoreFromHanFu(m.han, m.fu, m.yakumanMult, dealer, tsumo, rules)
    return {
      ok: true,
      yaku: [],
      han: m.han,
      fu: m.fu,
      fuParts: [],
      yakumanMult: m.yakumanMult,
      limit,
      base,
      payment,
      waitName: '',
      form: 'standard',
    }
  }
  const hand: HandInput = { ...ev.hand, situation: { ...ev.hand.situation, tsumo } }
  return calculate(hand, { seatWind: seatWindOf(ev.winner, r.kyoku), roundWind: r.round % 4, dealer }, rules)
}

export const winnerRiichi = (ev: WinEvent) => (ev.mode === 'manual' ? ev.manual.riichi : ev.hand.situation.riichi > 0)

// 1つの記録を適用したときの点数の動き
export function applyEvent(ev: GameEvent, r: RoundState, rules: Rules) {
  const deltas = [0, 0, 0, 0]
  let pot = r.pot
  let result: ScoreResult | ScoreError | null = null
  const riichiPlayers =
    ev.type === 'win' ? [...new Set([...(winnerRiichi(ev) ? [ev.winner] : []), ...ev.otherRiichi])] : ev.riichi
  riichiPlayers.forEach((p) => {
    deltas[p] -= 1000
    pot += 1000
  })

  let next: RoundState
  if (ev.type === 'win') {
    result = winResult(ev, r, rules)
    if (result.ok) {
      const p = result.payment
      if (ev.loser !== null) {
        const amount = p.ron! + r.honba * 300
        deltas[ev.loser] -= amount
        deltas[ev.winner] += amount
      } else {
        for (let i = 0; i < 4; i++) {
          if (i === ev.winner) continue
          const pay = (i === r.kyoku ? p.dealerPays ?? p.childPays! : p.childPays!) + r.honba * 100
          deltas[i] -= pay
          deltas[ev.winner] += pay
        }
      }
      deltas[ev.winner] += pot
      pot = 0
    }
    const renchan = ev.winner === r.kyoku
    next = renchan ? { ...r, honba: r.honba + 1, pot } : advance({ ...r, pot }, 0)
  } else if (ev.abortive) {
    next = { ...r, honba: r.honba + 1, pot }
  } else {
    const n = ev.tenpai.length
    if (n > 0 && n < 4) {
      for (let i = 0; i < 4; i++) deltas[i] += ev.tenpai.includes(i) ? 3000 / n : -3000 / (4 - n)
    }
    next = ev.tenpai.includes(r.kyoku) ? { ...r, honba: r.honba + 1, pot } : advance({ ...r, pot }, r.honba + 1)
  }
  return { deltas, result, next }
}

function advance(r: RoundState, honba: number): RoundState {
  const kyoku = r.kyoku + 1
  return kyoku > 3 ? { ...r, round: r.round + 1, kyoku: 0, honba } : { ...r, kyoku, honba }
}

export function replay(events: GameEvent[], settings: GameSettings): GameView {
  let scores = [0, 1, 2, 3].map(() => settings.startPoints)
  let r: RoundState = { round: 0, kyoku: 0, honba: 0, pot: 0 }
  const history: Replayed[] = []
  let ended = false
  let endReason: string | null = null
  const lastRound = settings.length === 'tonpu' ? 1 : 2

  for (const ev of events) {
    const { deltas, result, next } = applyEvent(ev, r, settings.rules)
    const after = scores.map((s, i) => s + deltas[i])
    history.push({ event: ev, before: r, scoresBefore: scores, deltas, scoresAfter: after, result })
    scores = after
    r = next
    if (settings.tobi && scores.some((s) => s < 0)) {
      ended = true
      endReason = '持ち点がマイナスになった人がいるので終了です（トビ）。'
    } else if (r.round >= lastRound) {
      ended = true
      endReason = `${settings.length === 'tonpu' ? '東' : '南'}4局が終わりました。`
    } else {
      ended = false
      endReason = null
    }
  }
  return { scores, current: r, history, ended, endReason }
}
