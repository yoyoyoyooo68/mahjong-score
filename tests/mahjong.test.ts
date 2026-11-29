import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculate, DEFAULT_RULES } from '../src/lib/mahjong.ts'
import type { HandInput, Meld } from '../src/lib/mahjong.ts'
import { replay } from '../src/lib/game.ts'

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
test('対局の進行：子ロン→親流れ、本場、供託', () => {
  const settings = { length: 'hanchan' as const, startPoints: 25000, tobi: true, rules: R }
  const e1 = { type: 'draw' as const, abortive: false, tenpai: [1], riichi: [1] }
  const e2 = { type: 'win' as const, winner: 2, loser: 3, mode: 'manual' as const, hand: hand('', '1m'), manual: { han: 1, fu: 30, yakumanMult: 0, riichi: false }, otherRiichi: [] }
  const v = replay([e1, e2], settings)
  // e1: 親(0)ノーテン → 東2局1本場, 1が+3000-1000
  assert.deepEqual(v.history[0].deltas, [-1000, 2000, -1000, -1000])
  // e2: 東2局1本場 子2が3からロン1000+300 +供託1000
  assert.deepEqual(v.history[1].deltas, [0, 0, 2300, -1300])
  assert.equal(v.current.kyoku, 2); assert.equal(v.current.honba, 0); assert.equal(v.current.pot, 0)
})
