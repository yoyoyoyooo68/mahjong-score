import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculate, DEFAULT_RULES } from '../src/lib/mahjong.ts'
import type { HandInput, Meld } from '../src/lib/mahjong.ts'
import { replay } from '../src/lib/game.ts'
import type { DrawEvent, WinEvent } from '../src/lib/game.ts'

// "123m456p789s11z" 形式 → 牌
function parse(s: string) {
  const out: { t: number; red?: boolean }[] = []
  let buf: string[] = []
  for (const ch of s) {
    if ('mpsz'.includes(ch)) {
      const base = { m: 0, p: 9, s: 18, z: 27 }[ch]!
      buf.forEach((d) => out.push(d === '0' ? { t: base + 4, red: true } : { t: base + Number(d) - 1 }))
      buf = []
    } else buf.push(ch)
  }
  return out
}
const sit = { tsumo: false, riichi: 0 as 0 | 1 | 2, ippatsu: false, lastTile: false, rinshan: false, chankan: false, blessing: false }
function hand(h: string, win: string, o: Partial<HandInput> & { s?: Partial<typeof sit> } = {}): HandInput {
  return { hand: parse(h), win: parse(win)[0], melds: o.melds ?? [], dora: o.dora ?? [], ura: o.ura ?? [], situation: { ...sit, ...o.s } }
}
const child = { seatWind: 1, roundWind: 0, dealer: false }
const dealer = { seatWind: 0, roundWind: 0, dealer: true }
const R = DEFAULT_RULES

test('平和タンヤオ ロン 30符2翻 2000', () => {
  const r = calculate(hand('234m567p23488s67s', '5s', { s: { riichi: 0 } }), child, R) as any
  assert.ok(r.ok, r.reason)
  assert.equal(r.fu, 30)
  assert.deepEqual(r.yaku.map((y: any) => y.name).sort(), ['平和', '断幺九'].sort())
  assert.equal(r.payment.ron, 2000)
})
test('立直平和ツモ 20符', () => {
  const r = calculate(hand('234m567p23488s67s', '8s', { s: { tsumo: true, riichi: 1 } }), child, R) as any
  assert.equal(r.fu, 20)
  assert.equal(r.han, 4) // 立直 ツモ 平和 タンヤオ
  assert.equal(r.payment.dealerPays, 2600)
  assert.equal(r.payment.childPays, 1300)
})
test('役なし', () => {
  const r = calculate(hand('123m456p789s1123z', '3z'), child, R)
  assert.equal(r.ok, false)
})
test('七対子', () => {
  const r = calculate(hand('1133m5577p2299s4z', '4z', { s: { riichi: 1 } }), child, R) as any
  assert.equal(r.fu, 25); assert.equal(r.han, 3); assert.equal(r.payment.ron, 3200)
})
test('国士無双十三面', () => {
  const r = calculate(hand('19m19p19s1234567z', '1m'), dealer, R) as any
  assert.equal(r.yakumanMult, 2); assert.equal(r.payment.ron, 96000)
})
test('四暗刻ロンは三暗刻対々', () => {
  const r = calculate(hand('111m222p333s55z77z', '7z'), child, R) as any
  assert.ok(r.ok)
  assert.equal(r.yakumanMult, 0)
  assert.ok(r.yaku.some((y: any) => y.name === '三暗刻'))
  assert.ok(r.yaku.some((y: any) => y.name === '対々和'))
})
test('四暗刻単騎', () => {
  const r = calculate(hand('111m222p333s555z7z', '7z'), child, R) as any
  assert.equal(r.yakumanMult, 2)
})
test('喰いタン ロン 1000', () => {
  const melds: Meld[] = [{ type: 'chi', t: 1, red: 0 }] // 234m
  const r = calculate(hand('567p234s678s5s', '5s', { melds }), child, R) as any
  assert.ok(r.ok, r.reason)
  assert.equal(r.fu, 30); assert.equal(r.han, 1); assert.equal(r.payment.ron, 1000)
})
test('赤ドラ・ドラ表示牌', () => {
  const r = calculate(hand('234m067p23488s67s', '5s', { dora: [21] /*4s→5s*/ }), child, R) as any
  // 平和 タンヤオ 赤1 ドラ1(5s)
  assert.equal(r.han, 4); assert.equal(r.payment.ron, 7700)
})
test('切り上げなし 4翻30符 7700 / ありで8000', () => {
  const r = calculate(hand('234m067p23488s67s', '5s', { dora: [21] }), child, { ...R, kiriage: true }) as any
  assert.equal(r.payment.ron, 8000)
})
test('混一色 役牌 嵌張', () => {
  const r = calculate(hand('123m456m79m555z11z', '8m'), child, R) as any
  assert.ok(r.ok, r.reason)
  assert.ok(r.yaku.some((y: any) => y.name === '混一色'))
  // 20+10+2(嵌張)+8(暗刻白)+2(場風の雀頭)=42→50
  assert.equal(r.fu, 50)
})
test('純正九蓮', () => {
  const r = calculate(hand('1112345678999m', '5m'), child, R) as any
  assert.equal(r.yakumanMult, 2)
})
const settings = { length: 'hanchan' as const, startPoints: 25000, tobi: true, rules: R }
const manual = (winner: number, han: number, fu = 30, yakumanMult = 0, pao: number | null = null) => ({
  winner, mode: 'manual' as const, hand: hand('', '1m'), manual: { han, fu, yakumanMult, riichi: false }, pao,
})
const draw = (o: Partial<DrawEvent> = {}): DrawEvent => ({ type: 'draw', abortive: false, tenpai: [], riichi: [], nagashi: [], ...o })

test('対局の進行：子ロン→親流れ、本場、供託', () => {
  const e1 = draw({ tenpai: [1], riichi: [1] })
  const e2: WinEvent = { type: 'win', loser: 3, wins: [manual(2, 1)], otherRiichi: [] }
  const v = replay([e1, e2], settings)
  assert.deepEqual(v.history[0].deltas, [-1000, 2000, -1000, -1000])
  assert.deepEqual(v.history[1].deltas, [0, 0, 2300, -1300])
  assert.equal(v.current.kyoku, 2); assert.equal(v.current.honba, 0); assert.equal(v.current.pot, 0)
})
test('ダブロン：本場と供託は頭ハネの人だけ', () => {
  const e1 = draw({ tenpai: [0], riichi: [2] }) // 親テンパイ連荘 → 東1局1本場、供託1本
  const e2: WinEvent = { type: 'win', loser: 3, wins: [manual(2, 2), manual(1, 1)], otherRiichi: [] }
  const v = replay([e1, e2], settings)
  // Dの次はA→B→C なので B が頭ハネ
  assert.deepEqual(v.history[1].deltas, [0, 2300, 2000, -3300])
  assert.equal(v.current.kyoku, 1); assert.equal(v.current.honba, 0); assert.equal(v.current.pot, 0)
})
test('ダブロンに親がいれば連荘', () => {
  const e: WinEvent = { type: 'win', loser: 3, wins: [manual(0, 1), manual(1, 1)], otherRiichi: [] }
  const v = replay([e], settings)
  assert.equal(v.current.kyoku, 0); assert.equal(v.current.honba, 1)
})
test('パオ：ツモは責任者が全額', () => {
  const e: WinEvent = { type: 'win', loser: null, wins: [manual(1, 13, 30, 1, 2)], otherRiichi: [] }
  assert.deepEqual(replay([e], settings).history[0].deltas, [0, 32000, -32000, 0])
})
test('パオ：ロンは放銃者と折半', () => {
  const e: WinEvent = { type: 'win', loser: 3, wins: [manual(1, 13, 30, 1, 2)], otherRiichi: [] }
  assert.deepEqual(replay([e], settings).history[0].deltas, [0, 32000, -16000, -16000])
})
test('パオ：複合役満は責任払いの役満分だけ', () => {
  const melds: Meld[] = [{ type: 'pon', t: 31, red: 0 }, { type: 'pon', t: 32, red: 0 }]
  const w = { winner: 1, mode: 'tiles' as const, hand: hand('777z111z2z', '2z', { melds }), manual: { han: 1, fu: 30, yakumanMult: 0, riichi: false }, pao: 2 }
  const e: WinEvent = { type: 'win', loser: 3, wins: [w], otherRiichi: [] }
  // 大三元(パオ) + 字一色 = 64,000。パオ分32,000を折半
  assert.deepEqual(replay([e], settings).history[0].deltas, [0, 64000, -16000, -48000])
})
test('流し満貫：満貫ツモの支払い、親テンパイなら連荘', () => {
  const v = replay([draw({ tenpai: [0], nagashi: [1] })], settings)
  assert.deepEqual(v.history[0].deltas, [-4000, 8000, -2000, -2000])
  assert.equal(v.current.kyoku, 0); assert.equal(v.current.honba, 1)
})

// ---------- 三人麻雀 ----------
const S3 = { ...DEFAULT_RULES, sanma: true }
const settings3 = { length: 'hanchan' as const, startPoints: 35000, tobi: true, rules: S3 }
const manualWin3 = (winner: number, loser: number | null, han: number, fu: number): WinEvent => ({
  type: 'win',
  loser,
  otherRiichi: [],
  wins: [{ winner, mode: 'manual', hand: hand('', '1m'), manual: { han, fu, yakumanMult: 0, riichi: false }, pao: null }],
})

test('三麻：子の満貫ツモはツモ損で 2000/4000 の計6000', () => {
  const v = replay([manualWin3(1, null, 5, 30)], settings3)
  assert.deepEqual(v.history[0].deltas, [-4000, 6000, -2000])
})
test('三麻：親の満貫ツモは 4000オールで計8000', () => {
  const v = replay([manualWin3(0, null, 5, 30)], settings3)
  assert.deepEqual(v.history[0].deltas, [8000, -4000, -4000])
  assert.equal(v.current.honba, 1)
})
test('三麻：親は3人で回り、南3局で終わる', () => {
  const evs = [1, 2, 0, 1, 2, 0].map((w) => manualWin3(w, (w + 1) % 3, 1, 30))
  const v = replay(evs.slice(0, 3), settings3)
  assert.equal(v.current.round, 1)
  assert.equal(v.current.kyoku, 0)
  const end = replay(evs, settings3)
  assert.ok(end.ended)
})
test('三麻：ノーテン罰符は場に2000点', () => {
  const d = (tenpai: number[]): DrawEvent => ({ type: 'draw', abortive: false, tenpai, riichi: [], nagashi: [] })
  assert.deepEqual(replay([d([1])], settings3).history[0].deltas, [-1000, 2000, -1000])
  assert.deepEqual(replay([d([0, 1])], settings3).history[0].deltas, [1000, 1000, -2000])
})
test('三麻：抜きドラと 1萬→9萬 のドラ', () => {
  const ctx = { seatWind: 1, roundWind: 0, dealer: false }
  const h = { ...hand('99m234p567p11z789s', '9m', { s: { riichi: 1 }, dora: [0] }), kita: 2 }
  // 手: 99m(3枚目で刻子) 234p 567p 789s 東東 → 立直 + ドラ3(9萬×3) + 抜きドラ2
  const r = calculate(h, ctx, S3) as any
  assert.ok(r.ok, r.reason)
  const names = Object.fromEntries(r.yaku.map((y: any) => [y.name, y.han]))
  assert.equal(names['ドラ'], 3)
  assert.equal(names['抜きドラ'], 2)
})
test('三麻：2〜8萬とチーは使えない', () => {
  const ctx = { seatWind: 1, roundWind: 0, dealer: false }
  const r = calculate(hand('234m567p23488s67s', '5s', { s: { riichi: 1 } }), ctx, S3) as any
  assert.equal(r.ok, false)
})
