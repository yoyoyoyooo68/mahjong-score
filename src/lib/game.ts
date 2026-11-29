// 対局の進行：記録（イベント）を先頭から再生して、持ち点や局を毎回計算し直す。
// こうしておくと、途中の記録を直しても後ろの点数が自動でそろう。
import { calculate, ceil100, paymentOf, playerCount, scoreFromHanFu, WIND_NAMES } from './mahjong.ts'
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

// 和了った1人分
export interface WinEntry {
  winner: number
  mode: 'tiles' | 'manual'
  hand: HandInput
  manual: ManualInput
  pao: number | null // 責任払い（パオ）の人
}

export interface WinEvent {
  type: 'win'
  loser: number | null // null はツモ
  wins: WinEntry[] // ロンなら2人まで（ダブロン）
  otherRiichi: number[] // 和了者以外でリーチした人
}

export interface DrawEvent {
  type: 'draw'
  abortive: boolean // 途中流局
  tenpai: number[]
  riichi: number[]
  nagashi: number[] // 流し満貫を達成した人
}

export type GameEvent = WinEvent | DrawEvent

export interface RoundState {
  round: number // 0 東, 1 南, 2 西...
  kyoku: number // 0-3（親の席番号と同じ。三人麻雀は 0-2）
  honba: number
  pot: number // 供託リーチ棒（点）
}

export interface Replayed {
  event: GameEvent
  before: RoundState
  scoresBefore: number[]
  deltas: number[]
  scoresAfter: number[]
  results: (ScoreResult | ScoreError)[] // wins と同じ順
}

export interface GameView {
  scores: number[]
  current: RoundState
  history: Replayed[]
  ended: boolean
  endReason: string | null
}

// 責任払いの対象になる役満
export const PAO_YAKU = ['大三元', '大四喜', '四槓子']

export const roundLabel = (r: RoundState) => `${WIND_NAMES[r.round % 4]}${r.kyoku + 1}局`

export const seatWindOf = (player: number, dealer: number, n = 4) => (player - dealer + n) % n

export function winResult(w: WinEntry, tsumo: boolean, r: RoundState, rules: Rules): ScoreResult | ScoreError {
  const dealer = w.winner === r.kyoku
  if (w.mode === 'manual') {
    const m = w.manual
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
  const hand: HandInput = { ...w.hand, situation: { ...w.hand.situation, tsumo } }
  return calculate(hand, { seatWind: seatWindOf(w.winner, r.kyoku, playerCount(rules)), roundWind: r.round % 4, dealer }, rules)
}

export const entryRiichi = (w: WinEntry) => (w.mode === 'manual' ? w.manual.riichi : w.hand.situation.riichi > 0)

// 責任払いになる役満の倍数（0 なら責任払いなし）
export function paoMultOf(w: WinEntry, res: ScoreResult): number {
  if (w.pao === null || w.pao === w.winner || res.yakumanMult === 0) return 0
  if (w.mode === 'manual') return res.yakumanMult
  return res.yaku.filter((y) => PAO_YAKU.includes(y.name)).reduce((s, y) => s + (y.yakuman ?? 0), 0)
}

// 放銃者から見て、次に打つ人から順に並べる（頭ハネの順）
export const byTurnFrom = (loser: number, n = 4) => (a: WinEntry, b: WinEntry) =>
  ((a.winner - loser + n) % n) - ((b.winner - loser + n) % n)

// 1つの記録を適用したときの点数の動き
export function applyEvent(ev: GameEvent, r: RoundState, rules: Rules) {
  const n = playerCount(rules)
  const deltas = new Array(n).fill(0)
  let pot = r.pot
  const pay = (from: number, to: number, amount: number) => {
    deltas[from] -= amount
    deltas[to] += amount
  }
  const riichiPlayers =
    ev.type === 'win'
      ? [...new Set([...ev.wins.filter(entryRiichi).map((w) => w.winner), ...ev.otherRiichi])]
      : ev.riichi
  riichiPlayers.forEach((p) => {
    deltas[p] -= 1000
    pot += 1000
  })

  let next: RoundState
  let results: (ScoreResult | ScoreError)[] = []

  if (ev.type === 'win') {
    const tsumo = ev.loser === null
    results = ev.wins.map((w) => winResult(w, tsumo, r, rules))
    // 本場と供託は、頭ハネで一番目の人だけがもらう
    const order = tsumo ? ev.wins : [...ev.wins].sort(byTurnFrom(ev.loser!, n))
    order.forEach((w, rank) => {
      const res = results[ev.wins.indexOf(w)]
      if (!res.ok) return
      const honba = rank === 0 ? r.honba : 0
      const dealerWin = w.winner === r.kyoku
      const paoMult = paoMultOf(w, res)
      const restMult = res.yakumanMult - paoMult
      // 責任払いの分（ロン相当の満額）
      const paoFull = paoMult > 0 ? paymentOf(8000 * paoMult, dealerWin, false, n).ron! : 0
      // 責任払い以外の分
      const rest = paoMult > 0 ? (restMult > 0 ? paymentOf(8000 * restMult, dealerWin, tsumo, n) : null) : res.payment

      if (tsumo) {
        // 本場はツモなら1人100点ずつ（三人麻雀は2人なので200点）
        if (paoMult > 0) pay(w.pao!, w.winner, paoFull + honba * 100 * (n - 1))
        for (let i = 0; i < n; i++) {
          if (i === w.winner || !rest) continue
          const part = i === r.kyoku ? rest.dealerPays ?? rest.childPays! : rest.childPays!
          pay(i, w.winner, part + (paoMult > 0 ? 0 : honba * 100))
        }
      } else {
        const loser = ev.loser!
        if (paoMult > 0 && w.pao !== loser) {
          const half = ceil100(paoFull / 2)
          pay(w.pao!, w.winner, half)
          pay(loser, w.winner, paoFull - half + (rest?.ron ?? 0) + honba * 300)
        } else {
          pay(loser, w.winner, paoFull + (rest?.ron ?? 0) + honba * 300)
        }
      }
      if (rank === 0) {
        deltas[w.winner] += pot
        pot = 0
      }
    })
    const renchan = ev.wins.some((w) => w.winner === r.kyoku)
    next = renchan ? { ...r, honba: r.honba + 1, pot } : advance({ ...r, pot }, 0, n)
  } else if (ev.abortive) {
    next = { ...r, honba: r.honba + 1, pot }
  } else {
    const nagashi = ev.nagashi ?? []
    if (nagashi.length > 0) {
      // 流し満貫：満貫のツモと同じ支払い（本場・供託はなし）。ノーテン罰符は払わない
      nagashi.forEach((p) => {
        const m = paymentOf(2000, p === r.kyoku, true, n)
        for (let i = 0; i < n; i++) {
          if (i === p) continue
          pay(i, p, i === r.kyoku ? m.dealerPays ?? m.childPays! : m.childPays!)
        }
      })
    } else {
      // ノーテン罰符：4人は場に3000点、3人は場に2000点
      const k = ev.tenpai.length
      const pool = n === 3 ? 2000 : 3000
      if (k > 0 && k < n) {
        for (let i = 0; i < n; i++) deltas[i] += ev.tenpai.includes(i) ? pool / k : -pool / (n - k)
      }
    }
    next = ev.tenpai.includes(r.kyoku) ? { ...r, honba: r.honba + 1, pot } : advance({ ...r, pot }, r.honba + 1, n)
  }
  return { deltas, results, next }
}

function advance(r: RoundState, honba: number, n: number): RoundState {
  const kyoku = r.kyoku + 1
  return kyoku > n - 1 ? { ...r, round: r.round + 1, kyoku: 0, honba } : { ...r, kyoku, honba }
}

export function replay(events: GameEvent[], settings: GameSettings): GameView {
  const n = playerCount(settings.rules)
  let scores = new Array(n).fill(settings.startPoints)
  let r: RoundState = { round: 0, kyoku: 0, honba: 0, pot: 0 }
  const history: Replayed[] = []
  let ended = false
  let endReason: string | null = null
  const lastRound = settings.length === 'tonpu' ? 1 : 2

  for (const ev of events) {
    const { deltas, results, next } = applyEvent(ev, r, settings.rules)
    const after = scores.map((s, i) => s + deltas[i])
    history.push({ event: ev, before: r, scoresBefore: scores, deltas, scoresAfter: after, results })
    scores = after
    r = next
    if (settings.tobi && scores.some((s) => s < 0)) {
      ended = true
      endReason = '持ち点がマイナスになった人がいるので終了です（トビ）。'
    } else if (r.round >= lastRound) {
      ended = true
      endReason = `${settings.length === 'tonpu' ? '東' : '南'}${n}局が終わりました。`
    } else {
      ended = false
      endReason = null
    }
  }
  return { scores, current: r, history, ended, endReason }
}
