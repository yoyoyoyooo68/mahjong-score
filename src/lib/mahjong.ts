// 麻雀の点数計算エンジン（UIに依存しない純粋な関数だけを置く）
// 牌番号: 0-8 萬子, 9-17 筒子, 18-26 索子, 27-30 東南西北, 31-33 白發中

export type Tile = number

export interface HandTile {
  t: Tile
  red?: boolean
}

export type MeldType = 'chi' | 'pon' | 'minkan' | 'ankan'

export interface Meld {
  type: MeldType
  t: Tile // チーは一番小さい牌、それ以外はその牌
  red: number // 含まれる赤ドラの枚数
}

export interface Rules {
  aka: boolean // 赤ドラ
  kuitan: boolean // 喰いタン
  kiriage: boolean // 切り上げ満貫
  kazoe: boolean // 数え役満
  doubleYakuman: boolean // ダブル役満
  renpuFu: 2 | 4 // 連風牌の雀頭
  sanma: boolean // 三人麻雀（2〜8萬なし・チーなし・北抜き・ツモ損）
}

export const DEFAULT_RULES: Rules = {
  aka: true,
  kuitan: true,
  kiriage: false,
  kazoe: true,
  doubleYakuman: true,
  renpuFu: 4,
  sanma: false,
}

export const playerCount = (rules: Rules) => (rules.sanma ? 3 : 4)
// 三人麻雀で使わない牌（2〜8萬）
export const isSanmaCut = (t: Tile) => t >= 1 && t <= 7

export interface Situation {
  tsumo: boolean
  riichi: 0 | 1 | 2 // 0: なし 1: 立直 2: ダブル立直
  ippatsu: boolean
  lastTile: boolean // 海底摸月 / 河底撈魚
  rinshan: boolean
  chankan: boolean
  blessing: boolean // 天和 / 地和
}

export interface HandInput {
  hand: HandTile[] // 和了牌を除く門前の牌
  melds: Meld[]
  win: HandTile | null
  dora: Tile[] // ドラ表示牌
  ura: Tile[] // 裏ドラ表示牌
  kita?: number // 三人麻雀で抜いた北の枚数
  situation: Situation
}

export interface Context {
  seatWind: number // 0-3
  roundWind: number // 0-3
  dealer: boolean
}

export interface Yaku {
  name: string
  han: number
  yakuman?: number // 役満の倍数
}

export interface FuPart {
  label: string
  fu: number
}

export interface Payment {
  ron?: number // ロン: 放銃者が払う
  dealerPays?: number // 子のツモ: 親が払う
  childPays?: number // ツモ: 子が払う（親のツモならこれを全員が払う）
  total: number
}

export interface ScoreResult {
  ok: true
  yaku: Yaku[]
  han: number
  fu: number
  fuParts: FuPart[]
  yakumanMult: number
  limit: string | null // 満貫など
  base: number
  payment: Payment
  waitName: string
  form: 'standard' | 'chiitoi' | 'kokushi'
}

export interface ScoreError {
  ok: false
  reason: string
}

// ---------- 牌の基本 ----------

export const SUIT_NAMES = ['萬', '筒', '索']
export const HONOR_NAMES = ['東', '南', '西', '北', '白', '發', '中']
export const WIND_NAMES = ['東', '南', '西', '北']

export const isHonor = (t: Tile) => t >= 27
export const isTerminal = (t: Tile) => t < 27 && (t % 9 === 0 || t % 9 === 8)
export const isYaochu = (t: Tile) => isHonor(t) || isTerminal(t)
export const suitOf = (t: Tile) => (t < 27 ? Math.floor(t / 9) : 3)
export const isDragon = (t: Tile) => t >= 31
export const isWind = (t: Tile) => t >= 27 && t <= 30

export function tileName(t: Tile, red = false): string {
  if (t >= 27) return HONOR_NAMES[t - 27]
  return `${red ? '赤' : ''}${(t % 9) + 1}${SUIT_NAMES[suitOf(t)]}`
}

export function doraFromIndicator(t: Tile, sanma = false): Tile {
  // 三人麻雀では 1萬 の次は 9萬、9萬 の次は 1萬
  if (sanma && t === 0) return 8
  if (sanma && t === 8) return 0
  if (t < 27) return suitOf(t) * 9 + (((t % 9) + 1) % 9)
  if (t <= 30) return 27 + ((t - 27 + 1) % 4)
  return 31 + ((t - 31 + 1) % 3)
}

export const meldTiles = (m: Meld): Tile[] => {
  if (m.type === 'chi') return [m.t, m.t + 1, m.t + 2]
  if (m.type === 'pon') return [m.t, m.t, m.t]
  return [m.t, m.t, m.t, m.t]
}

export const canChi = (t: Tile) => t < 27 && t % 9 <= 6

export function countAll(input: HandInput): number[] {
  const c = new Array(34).fill(0)
  input.hand.forEach((h) => c[h.t]++)
  if (input.win) c[input.win.t]++
  input.melds.forEach((m) => meldTiles(m).forEach((t) => c[t]++))
  return c
}

export const ceil100 = (n: number) => Math.ceil(n / 100) * 100

// ---------- 面子分解 ----------

type SetKind = 'shuntsu' | 'koutsu' | 'kantsu'

interface Group {
  kind: SetKind
  t: Tile
  open: boolean // 副露、またはロンで完成した刻子
  fromMeld: boolean
}

interface Decomp {
  pair: Tile
  sets: { kind: 'shuntsu' | 'koutsu'; t: Tile }[]
}

function decompose(counts: number[], need: number): Decomp[] {
  const res: Decomp[] = []
  const c = counts.slice()
  const sets: Decomp['sets'] = []
  const extract = (i: number, pair: Tile) => {
    while (i < 34 && c[i] === 0) i++
    if (i === 34) {
      if (sets.length === need) res.push({ pair, sets: sets.slice() })
      return
    }
    if (sets.length >= need) return
    if (c[i] >= 3) {
      c[i] -= 3
      sets.push({ kind: 'koutsu', t: i })
      extract(i, pair)
      sets.pop()
      c[i] += 3
    }
    if (canChi(i) && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--, c[i + 1]--, c[i + 2]--
      sets.push({ kind: 'shuntsu', t: i })
      extract(i, pair)
      sets.pop()
      c[i]++, c[i + 1]++, c[i + 2]++
    }
  }
  for (let p = 0; p < 34; p++) {
    if (c[p] >= 2) {
      c[p] -= 2
      extract(0, p)
      c[p] += 2
    }
  }
  return res
}

// ---------- 点数 ----------

function limitOf(han: number, fu: number, yakumanMult: number, rules: Rules) {
  if (yakumanMult > 0) {
    const name = yakumanMult === 1 ? '役満' : yakumanMult === 2 ? 'ダブル役満' : `${yakumanMult}倍役満`
    return { base: 8000 * yakumanMult, limit: name }
  }
  if (han >= 13) return rules.kazoe ? { base: 8000, limit: '数え役満' } : { base: 6000, limit: '三倍満' }
  if (han >= 11) return { base: 6000, limit: '三倍満' }
  if (han >= 8) return { base: 4000, limit: '倍満' }
  if (han >= 6) return { base: 3000, limit: '跳満' }
  if (han >= 5) return { base: 2000, limit: '満貫' }
  const base = fu * 2 ** (han + 2)
  if (base >= 2000) return { base: 2000, limit: '満貫' }
  if (rules.kiriage && ((han === 4 && fu === 30) || (han === 3 && fu === 60))) return { base: 2000, limit: '満貫' }
  return { base, limit: null }
}

// players が 3 のときはツモ損（北家の分はだれも払わない）
export function paymentOf(base: number, dealer: boolean, tsumo: boolean, players = 4): Payment {
  if (!tsumo) {
    const ron = ceil100(base * (dealer ? 6 : 4))
    return { ron, total: ron }
  }
  if (dealer) {
    const each = ceil100(base * 2)
    return { childPays: each, total: each * (players - 1) }
  }
  const d = ceil100(base * 2)
  const c = ceil100(base)
  return { dealerPays: d, childPays: c, total: d + c * (players - 2) }
}

export function scoreFromHanFu(han: number, fu: number, yakumanMult: number, dealer: boolean, tsumo: boolean, rules: Rules) {
  const { base, limit } = limitOf(han, fu, yakumanMult, rules)
  return { base, limit, payment: paymentOf(base, dealer, tsumo, playerCount(rules)) }
}

// ---------- ドラ ----------

function doraYaku(input: HandInput, counts: number[], rules: Rules): Yaku[] {
  const out: Yaku[] = []
  const kita = rules.sanma ? input.kita ?? 0 : 0
  // 抜いた北も、北がドラならドラとして数える
  const hits = (ind: Tile) => {
    const t = doraFromIndicator(ind, rules.sanma)
    return counts[t] + (t === 30 ? kita : 0)
  }
  const d = input.dora.reduce((s, ind) => s + hits(ind), 0)
  if (d > 0) out.push({ name: 'ドラ', han: d })
  if (rules.aka) {
    const aka =
      input.hand.filter((h) => h.red).length + (input.win?.red ? 1 : 0) + input.melds.reduce((s, m) => s + m.red, 0)
    if (aka > 0) out.push({ name: '赤ドラ', han: aka })
  }
  if (kita > 0) out.push({ name: '抜きドラ', han: kita })
  if (input.situation.riichi > 0) {
    const u = input.ura.reduce((s, ind) => s + hits(ind), 0)
    if (u > 0) out.push({ name: '裏ドラ', han: u })
  }
  return out
}

// 状況役（形に関係ないもの）
function situationYaku(input: HandInput, menzen: boolean): Yaku[] {
  const s = input.situation
  const out: Yaku[] = []
  if (s.riichi === 2) out.push({ name: 'ダブル立直', han: 2 })
  else if (s.riichi === 1) out.push({ name: '立直', han: 1 })
  if (s.riichi > 0 && s.ippatsu) out.push({ name: '一発', han: 1 })
  if (menzen && s.tsumo) out.push({ name: '門前清自摸和', han: 1 })
  if (s.lastTile) out.push({ name: s.tsumo ? '海底摸月' : '河底撈魚', han: 1 })
  if (s.rinshan && s.tsumo) out.push({ name: '嶺上開花', han: 1 })
  if (s.chankan && !s.tsumo) out.push({ name: '槍槓', han: 1 })
  return out
}

function blessingYakuman(input: HandInput, ctx: Context): Yaku[] {
  const s = input.situation
  if (s.blessing && s.tsumo && input.melds.length === 0) {
    return [{ name: ctx.dealer ? '天和' : '地和', han: 13, yakuman: 1 }]
  }
  return []
}

const RED_TILES_OK = (t: Tile) => t < 27 && t % 9 === 4

function finalize(
  yaku: Yaku[],
  fu: number,
  fuParts: FuPart[],
  input: HandInput,
  ctx: Context,
  rules: Rules,
  counts: number[],
  waitName: string,
  form: ScoreResult['form'],
): ScoreResult | ScoreError {
  const yakuman = yaku.filter((y) => y.yakuman)
  if (yakuman.length > 0) {
    const mult = yakuman.reduce((s, y) => s + (rules.doubleYakuman ? y.yakuman! : 1), 0)
    const shown = yakuman.map((y) => ({ ...y, yakuman: rules.doubleYakuman ? y.yakuman : 1 }))
    const { base, limit, payment } = scoreFromHanFu(13, fu, mult, ctx.dealer, input.situation.tsumo, rules)
    return { ok: true, yaku: shown, han: 13 * mult, fu, fuParts, yakumanMult: mult, limit, base, payment, waitName, form }
  }
  if (yaku.length === 0) return { ok: false, reason: '役がありません。ドラだけでは和了れません。' }
  const all = [...yaku, ...doraYaku(input, counts, rules)]
  const han = all.reduce((s, y) => s + y.han, 0)
  const { base, limit, payment } = scoreFromHanFu(han, fu, 0, ctx.dealer, input.situation.tsumo, rules)
  return { ok: true, yaku: all, han, fu, fuParts, yakumanMult: 0, limit, base, payment, waitName, form }
}

function better(a: ScoreResult | ScoreError | null, b: ScoreResult | ScoreError): ScoreResult | ScoreError {
  if (!a) return b
  if (!a.ok) return b.ok ? b : a
  if (!b.ok) return a
  if (b.payment.total !== a.payment.total) return b.payment.total > a.payment.total ? b : a
  if (b.han !== a.han) return b.han > a.han ? b : a
  return b.fu > a.fu ? b : a
}

// ---------- 入力チェック ----------

export function validate(input: HandInput, rules?: Rules): string | null {
  const need = 13 - input.melds.length * 3
  if (input.hand.length < need) return `手牌があと${need - input.hand.length}枚必要です。`
  if (input.hand.length > need) return `手牌が${input.hand.length - need}枚多すぎます。鳴いた牌は手牌に入れません。`
  if (!input.win) return '和了牌を選んでください。'
  const c = countAll(input)
  if (rules?.sanma) {
    if (input.melds.some((m) => m.type === 'chi')) return '三人麻雀ではチーはできません。'
    const cut = c.findIndex((n, t) => n > 0 && isSanmaCut(t))
    if (cut >= 0) return `三人麻雀では${tileName(cut)}を使いません。`
    if (c[30] + (input.kita ?? 0) > 4) return '北が5枚以上あります。抜いた北の枚数も確認してください。'
  }
  const over = c.findIndex((n) => n > 4)
  if (over >= 0) return `${tileName(over)}が5枚以上あります。`
  return null
}

// ---------- メイン ----------

export function calculate(input: HandInput, ctx: Context, rules: Rules): ScoreResult | ScoreError {
  const err = validate(input, rules)
  if (err) return { ok: false, reason: err }
  const win = input.win!.t
  const counts = countAll(input)
  const concealed = new Array(34).fill(0)
  input.hand.forEach((h) => concealed[h.t]++)
  concealed[win]++
  const menzen = input.melds.every((m) => m.type === 'ankan')
  const noMelds = input.melds.length === 0
  const s = input.situation

  let best: ScoreResult | ScoreError | null = null

  // 国士無双
  const yaochuList = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]
  if (noMelds && yaochuList.every((t) => concealed[t] >= 1) && yaochuList.reduce((a, t) => a + concealed[t], 0) === 14) {
    const thirteen = concealed[win] === 2
    const yaku: Yaku[] = [
      ...blessingYakuman(input, ctx),
      thirteen ? { name: '国士無双十三面待ち', han: 13, yakuman: 2 } : { name: '国士無双', han: 13, yakuman: 1 },
    ]
    return finalize(yaku, 0, [], input, ctx, rules, counts, thirteen ? '十三面待ち' : '単騎待ち', 'kokushi')
  }

  // 七対子
  if (noMelds && concealed.filter((n) => n === 2).length === 7) {
    const tiles = concealed.flatMap((n, t) => (n ? [t] : []))
    const ym: Yaku[] = [...blessingYakuman(input, ctx)]
    if (tiles.every(isHonor)) ym.push({ name: '字一色', han: 13, yakuman: 1 })
    let r: ScoreResult | ScoreError
    if (ym.length) {
      r = finalize(ym, 25, [{ label: '七対子', fu: 25 }], input, ctx, rules, counts, '単騎待ち', 'chiitoi')
    } else {
      const yaku: Yaku[] = [...situationYaku(input, true), { name: '七対子', han: 2 }]
      if (tiles.every((t) => !isYaochu(t))) yaku.push({ name: '断幺九', han: 1 })
      if (tiles.every(isYaochu)) yaku.push({ name: '混老頭', han: 2 })
      yaku.push(...flushYaku(tiles, true))
      r = finalize(yaku, 25, [{ label: '七対子は25符で固定', fu: 25 }], input, ctx, rules, counts, '単騎待ち', 'chiitoi')
    }
    best = better(best, r)
  }

  // 一般形
  const need = 4 - input.melds.length
  const decomps = decompose(concealed, need)
  for (const d of decomps) {
    // 和了牌がどの面子に入るかで待ちを決める
    const waits: { idx: number; wait: 'tanki' | 'shanpon' | 'ryanmen' | 'kanchan' | 'penchan' }[] = []
    if (d.pair === win) waits.push({ idx: -1, wait: 'tanki' })
    d.sets.forEach((st, i) => {
      if (st.kind === 'koutsu' && st.t === win) waits.push({ idx: i, wait: 'shanpon' })
      if (st.kind === 'shuntsu') {
        if (win === st.t + 1) waits.push({ idx: i, wait: 'kanchan' })
        if (win === st.t) waits.push({ idx: i, wait: st.t % 9 === 6 ? 'penchan' : 'ryanmen' })
        if (win === st.t + 2) waits.push({ idx: i, wait: st.t % 9 === 0 ? 'penchan' : 'ryanmen' })
      }
    })
    for (const w of waits) {
      const groups: Group[] = d.sets.map((st, i) => ({
        kind: st.kind,
        t: st.t,
        open: st.kind === 'koutsu' && i === w.idx && !s.tsumo,
        fromMeld: false,
      }))
      input.melds.forEach((m) =>
        groups.push({
          kind: m.type === 'chi' ? 'shuntsu' : m.type === 'pon' ? 'koutsu' : 'kantsu',
          t: m.t,
          open: m.type !== 'ankan',
          fromMeld: true,
        }),
      )
      best = better(best, evalStandard(d.pair, groups, w.wait, input, ctx, rules, counts, menzen))
    }
  }

  // 九蓮宝燈（形が決まっているので別に判定）
  if (noMelds) {
    const st = suitOf(win)
    if (st < 3 && concealed.every((n, t) => n === 0 || suitOf(t) === st)) {
      const base = [3, 1, 1, 1, 1, 1, 1, 1, 3]
      const c9 = concealed.slice(st * 9, st * 9 + 9)
      if (c9.every((n, i) => n >= base[i])) {
        const pure = c9[win % 9] - base[win % 9] === 1
        const yaku: Yaku[] = [
          ...blessingYakuman(input, ctx),
          pure ? { name: '純正九蓮宝燈', han: 13, yakuman: 2 } : { name: '九蓮宝燈', han: 13, yakuman: 1 },
        ]
        best = better(best, finalize(yaku, 0, [], input, ctx, rules, counts, pure ? '九面待ち' : '', 'standard'))
      }
    }
  }

  if (!best) return { ok: false, reason: '和了の形になっていません。4つの面子と1つの雀頭がそろっているか確認してください。' }
  return best
}

function flushYaku(tiles: Tile[], menzen: boolean): Yaku[] {
  const suits = new Set(tiles.filter((t) => !isHonor(t)).map(suitOf))
  const hasHonor = tiles.some(isHonor)
  if (suits.size !== 1) return []
  if (hasHonor) return [{ name: '混一色', han: menzen ? 3 : 2 }]
  return [{ name: '清一色', han: menzen ? 6 : 5 }]
}

const WAIT_NAMES = {
  tanki: '単騎待ち',
  shanpon: 'シャンポン待ち',
  ryanmen: '両面待ち',
  kanchan: '嵌張待ち',
  penchan: '辺張待ち',
}

function evalStandard(
  pair: Tile,
  groups: Group[],
  wait: keyof typeof WAIT_NAMES,
  input: HandInput,
  ctx: Context,
  rules: Rules,
  counts: number[],
  menzen: boolean,
): ScoreResult | ScoreError {
  const s = input.situation
  const seatT = 27 + ctx.seatWind
  const roundT = 27 + ctx.roundWind
  const tilesOf = (g: Group) => (g.kind === 'shuntsu' ? [g.t, g.t + 1, g.t + 2] : [g.t])
  const allTiles = [pair, ...groups.flatMap(tilesOf)]
  const triplets = groups.filter((g) => g.kind !== 'shuntsu')
  const sequences = groups.filter((g) => g.kind === 'shuntsu')
  const ankou = triplets.filter((g) => !g.open).length
  const kans = groups.filter((g) => g.kind === 'kantsu').length
  const tripletOf = (t: Tile) => triplets.some((g) => g.t === t)

  // ---- 役満 ----
  const ym: Yaku[] = [...blessingYakuman(input, ctx)]
  if (ankou === 4) ym.push(wait === 'tanki' ? { name: '四暗刻単騎', han: 13, yakuman: 2 } : { name: '四暗刻', han: 13, yakuman: 1 })
  if ([31, 32, 33].every(tripletOf)) ym.push({ name: '大三元', han: 13, yakuman: 1 })
  if (allTiles.every(isHonor)) ym.push({ name: '字一色', han: 13, yakuman: 1 })
  const green = new Set([19, 20, 21, 23, 25, 32])
  if (allTiles.every((t) => green.has(t))) ym.push({ name: '緑一色', han: 13, yakuman: 1 })
  if (allTiles.every(isTerminal)) ym.push({ name: '清老頭', han: 13, yakuman: 1 })
  const windSets = [27, 28, 29, 30].filter(tripletOf).length
  if (windSets === 4) ym.push({ name: '大四喜', han: 13, yakuman: 2 })
  else if (windSets === 3 && isWind(pair)) ym.push({ name: '小四喜', han: 13, yakuman: 1 })
  if (kans === 4) ym.push({ name: '四槓子', han: 13, yakuman: 1 })
  if (ym.length) return finalize(ym, 0, [], input, ctx, rules, counts, WAIT_NAMES[wait], 'standard')

  // ---- 通常役 ----
  const yakuhaiPair = isDragon(pair) || pair === seatT || pair === roundT
  const pinfu = menzen && sequences.length === 4 && !yakuhaiPair && wait === 'ryanmen'
  const yaku: Yaku[] = [...situationYaku(input, menzen)]

  if (allTiles.every((t) => !isYaochu(t)) && (menzen || rules.kuitan)) yaku.push({ name: '断幺九', han: 1 })
  if (pinfu) yaku.push({ name: '平和', han: 1 })

  if (menzen) {
    const seqCount: Record<number, number> = {}
    sequences.forEach((g) => (seqCount[g.t] = (seqCount[g.t] || 0) + 1))
    const peiko = Object.values(seqCount).reduce((a, n) => a + Math.floor(n / 2), 0)
    if (peiko >= 2) yaku.push({ name: '二盃口', han: 3 })
    else if (peiko === 1) yaku.push({ name: '一盃口', han: 1 })
  }

  ;[
    [31, '役牌 白'],
    [32, '役牌 發'],
    [33, '役牌 中'],
  ].forEach(([t, name]) => tripletOf(t as number) && yaku.push({ name: name as string, han: 1 }))
  if (tripletOf(roundT)) yaku.push({ name: `場風 ${WIND_NAMES[ctx.roundWind]}`, han: 1 })
  if (tripletOf(seatT)) yaku.push({ name: `自風 ${WIND_NAMES[ctx.seatWind]}`, han: 1 })

  const seqStarts = new Set(sequences.map((g) => g.t))
  for (let n = 0; n < 7; n++) {
    if (seqStarts.has(n) && seqStarts.has(n + 9) && seqStarts.has(n + 18)) {
      yaku.push({ name: '三色同順', han: menzen ? 2 : 1 })
      break
    }
  }
  for (let st = 0; st < 3; st++) {
    if (seqStarts.has(st * 9) && seqStarts.has(st * 9 + 3) && seqStarts.has(st * 9 + 6)) {
      yaku.push({ name: '一気通貫', han: menzen ? 2 : 1 })
      break
    }
  }

  const chantaOK =
    isYaochu(pair) &&
    groups.every((g) => (g.kind === 'shuntsu' ? g.t % 9 === 0 || g.t % 9 === 6 : isYaochu(g.t)))
  if (chantaOK && sequences.length > 0) {
    if (allTiles.some(isHonor)) yaku.push({ name: '混全帯幺九', han: menzen ? 2 : 1 })
    else yaku.push({ name: '純全帯幺九', han: menzen ? 3 : 2 })
  }

  if (triplets.length === 4) yaku.push({ name: '対々和', han: 2 })
  if (ankou === 3) yaku.push({ name: '三暗刻', han: 2 })
  for (let n = 0; n < 9; n++) {
    if (tripletOf(n) && tripletOf(n + 9) && tripletOf(n + 18)) yaku.push({ name: '三色同刻', han: 2 })
  }
  if (kans === 3) yaku.push({ name: '三槓子', han: 2 })
  if ([31, 32, 33].filter(tripletOf).length === 2 && isDragon(pair)) yaku.push({ name: '小三元', han: 2 })
  if (allTiles.every(isYaochu) && allTiles.some(isHonor)) yaku.push({ name: '混老頭', han: 2 })
  yaku.push(...flushYaku(allTiles, menzen))

  // ---- 符 ----
  const fuParts: FuPart[] = []
  let fu: number
  if (pinfu && s.tsumo) {
    fu = 20
    fuParts.push({ label: '平和ツモは20符で固定', fu: 20 })
  } else if (pinfu) {
    fu = 30
    fuParts.push({ label: '副底', fu: 20 }, { label: '門前ロン', fu: 10 })
  } else {
    let raw = 20
    fuParts.push({ label: '副底', fu: 20 })
    if (menzen && !s.tsumo) {
      raw += 10
      fuParts.push({ label: '門前ロン', fu: 10 })
    }
    if (s.tsumo) {
      raw += 2
      fuParts.push({ label: 'ツモ', fu: 2 })
    }
    if (wait === 'kanchan' || wait === 'penchan' || wait === 'tanki') {
      raw += 2
      fuParts.push({ label: WAIT_NAMES[wait], fu: 2 })
    }
    let pf = 0
    if (isDragon(pair)) pf = 2
    else if (pair === seatT && pair === roundT) pf = rules.renpuFu
    else if (pair === seatT || pair === roundT) pf = 2
    if (pf) {
      raw += pf
      fuParts.push({ label: `雀頭 ${tileName(pair)}（役牌）`, fu: pf })
    }
    for (const g of groups) {
      if (g.kind === 'shuntsu') continue
      const y = isYaochu(g.t)
      let f = g.kind === 'kantsu' ? 8 : 2
      if (!g.open) f *= 2
      if (y) f *= 2
      const kind = g.kind === 'kantsu' ? (g.open ? '明槓' : '暗槓') : g.open ? '明刻' : '暗刻'
      raw += f
      fuParts.push({ label: `${kind} ${tileName(g.t)}${y ? '（么九牌）' : ''}`, fu: f })
    }
    fu = Math.ceil(raw / 10) * 10
    if (!menzen && fu === 20) fu = 30
  }

  return finalize(yaku, fu, fuParts, input, ctx, rules, counts, WAIT_NAMES[wait], 'standard')
}

export { RED_TILES_OK }
