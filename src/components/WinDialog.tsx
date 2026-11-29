import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Chip, Field, Segmented, fmt, signed } from './bits'
import { Tile, TileBack, tileLabel } from './Tile'
import {
  canChi,
  countAll,
  doraFromIndicator,
  isSanmaCut,
  meldTiles,
  playerCount,
  WIND_NAMES,
} from '@/lib/mahjong'
import type { HandInput, HandTile, Meld, MeldType, ScoreResult, Situation } from '@/lib/mahjong'
import { applyEvent, byTurnFrom, paoMultOf, PAO_YAKU, roundLabel, seatWindOf } from '@/lib/game'
import type { GameSettings, ManualInput, RoundState, WinEntry, WinEvent } from '@/lib/game'
import { cn } from '@/lib/utils'

export const emptySituation: Situation = {
  tsumo: false,
  riichi: 0,
  ippatsu: false,
  lastTile: false,
  rinshan: false,
  chankan: false,
  blessing: false,
}

const EMPTY_HAND: HandInput = { hand: [], melds: [], win: null, dora: [], ura: [], situation: emptySituation }

// ドラ表示牌は同じ卓なので、2人目にも引き継ぐ
export function newEntry(winner: number, from?: WinEntry): WinEntry {
  return {
    winner,
    mode: 'tiles',
    hand: { ...EMPTY_HAND, dora: from?.hand.dora ?? [], ura: from?.hand.ura ?? [], kita: 0, situation: { ...emptySituation } },
    manual: { han: 1, fu: 30, yakumanMult: 0, riichi: false },
    pao: null,
  }
}

export function newWinEvent(): WinEvent {
  return { type: 'win', loser: -1, wins: [], otherRiichi: [] }
}

type Target = 'hand' | 'win' | 'dora' | 'ura'

const MELD_LABEL: Record<MeldType, string> = { chi: 'チー', pon: 'ポン', minkan: '明槓', ankan: '暗槓' }
const MELD_HINT: Record<MeldType, string> = {
  chi: '並びの一番小さい牌を選んでください（例：三四五なら三）',
  pon: '鳴いた牌を1枚選んでください',
  minkan: '槓した牌を1枚選んでください',
  ankan: '槓した牌を1枚選んでください',
}

const sortTiles = (a: HandTile, b: HandTile) => a.t - b.t || Number(!!a.red) - Number(!!b.red)

interface Props {
  open: boolean
  initial: WinEvent
  round: RoundState
  players: string[]
  settings: GameSettings
  isEdit: boolean
  onSave: (ev: WinEvent) => void
  onDelete: () => void
  onClose: () => void
}

export function WinDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="flex h-[min(92vh,900px)] w-[min(96vw,1180px)] max-w-none flex-col gap-0 overflow-hidden p-0 md:flex-row">
        {props.open && <WinEditor {...props} />}
      </DialogContent>
    </Dialog>
  )
}

// 入力内容を、現在の状況で成り立たないものを外した形に整える
function sanitizeEntry(w: WinEntry, tsumo: boolean): WinEntry {
  const s = w.hand.situation
  const hasKan = w.hand.melds.some((m) => m.type === 'minkan' || m.type === 'ankan')
  const situation: Situation = {
    ...s,
    tsumo,
    ippatsu: s.riichi > 0 && s.ippatsu,
    rinshan: tsumo && hasKan && s.rinshan,
    chankan: !tsumo && s.chankan,
    blessing: tsumo && w.hand.melds.length === 0 && s.blessing,
  }
  return {
    ...w,
    pao: w.pao === w.winner ? null : w.pao,
    hand: { ...w.hand, ura: s.riichi > 0 ? w.hand.ura : [], situation },
  }
}

function sanitize(ev: WinEvent, n: number): WinEvent {
  const tsumo = ev.loser === null
  const winners = ev.wins.map((w) => w.winner)
  const wins = ev.wins.map((w) => sanitizeEntry(w, tsumo))
  return {
    ...ev,
    wins: tsumo || ev.loser === -1 ? wins : [...wins].sort(byTurnFrom(ev.loser!, n)),
    otherRiichi: ev.otherRiichi.filter((p) => !winners.includes(p)),
  }
}

function WinEditor({ initial, round, players, settings, isEdit, onSave, onDelete, onClose }: Props) {
  const [ev, setEv] = useState<WinEvent>(initial)
  const [multi, setMulti] = useState(initial.wins.length > 1)
  const [active, setActive] = useState(0)
  const [target, setTarget] = useState<Target>(initial.wins[0]?.hand.win ? 'dora' : 'hand')
  const [meldMode, setMeldMode] = useState<MeldType | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [winnerNotice, setWinnerNotice] = useState<string | null>(null)
  const rules = settings.rules
  const sanma = rules.sanma
  const n = playerCount(rules)
  const dealer = round.kyoku
  const activeIdx = Math.min(active, Math.max(0, ev.wins.length - 1))
  const entry: WinEntry | undefined = ev.wins[activeIdx]
  const h = entry?.hand ?? EMPTY_HAND
  const need = 13 - h.melds.length * 3
  const tsumo = ev.loser === null

  const setEntry = (fn: (w: WinEntry) => WinEntry) =>
    setEv((e) => ({ ...e, wins: e.wins.map((w, i) => (i === activeIdx ? fn(w) : w)) }))
  const setHand = (fn: (h: HandInput) => HandInput) => setEntry((w) => ({ ...w, hand: fn(w.hand) }))
  // ドラ・裏ドラ表示牌は和了った全員で共通
  const setIndicators = (key: 'dora' | 'ura', fn: (list: number[]) => number[]) =>
    setEv((e) => ({ ...e, wins: e.wins.map((w) => ({ ...w, hand: { ...w.hand, [key]: fn(w.hand[key]) } })) }))
  const setSit = (patch: Partial<Situation>) => setHand((h) => ({ ...h, situation: { ...h.situation, ...patch } }))
  const setManual = (patch: Partial<ManualInput>) => setEntry((w) => ({ ...w, manual: { ...w.manual, ...patch } }))

  const switchTo = (i: number) => {
    setActive(i)
    setMeldMode(null)
    setNotice(null)
    setTarget(ev.wins[i]?.hand.win ? 'dora' : 'hand')
  }

  const chooseWinner = (i: number) => {
    setWinnerNotice(null)
    const exists = ev.wins.findIndex((w) => w.winner === i)
    if (!multi || tsumo) {
      // 1人だけ：選び直したら手牌はそのまま引き継ぐ
      const base = ev.wins[0]
      setEv((e) => ({ ...e, wins: [base ? { ...base, winner: i, pao: null } : newEntry(i)] }))
      switchTo(0)
      return
    }
    if (exists >= 0) {
      setEv((e) => ({ ...e, wins: e.wins.filter((w) => w.winner !== i) }))
      switchTo(0)
      return
    }
    if (ev.wins.length >= 2) {
      setWinnerNotice('3人が同時にロンしたときは流局（三家和）です。「流局を記録」から途中流局を選んでください。')
      return
    }
    setEv((e) => ({ ...e, wins: [...e.wins, newEntry(i, e.wins[0])] }))
    switchTo(ev.wins.length)
  }

  // 使った枚数（牌は各4枚、赤は各1枚）
  const used = useMemo(() => {
    const c = countAll(h)
    ;[...h.dora, ...h.ura].forEach((t) => c[t]++)
    c[30] += sanma ? h.kita ?? 0 : 0
    return c
  }, [h, sanma])
  const redUsed = (suit: number) =>
    h.hand.some((x) => x.red && Math.floor(x.t / 9) === suit) ||
    (h.win?.red && Math.floor(h.win.t / 9) === suit) ||
    h.melds.some((m) => m.red > 0 && meldTiles(m).some((t) => t === suit * 9 + 4))

  const pick = (t: number, red: boolean) => {
    setNotice(null)
    if (meldMode) {
      if (sanma && isSanmaCut(t)) return
      if (meldMode === 'chi' && !canChi(t)) {
        setNotice('チーは数牌で、七までの牌を選んでください。')
        return
      }
      const meld: Meld = { type: meldMode, t, red: red ? 1 : 0 }
      const tiles = meldTiles(meld)
      if (tiles.some((x) => used[x] + tiles.filter((y) => y === x).length > 4)) {
        setNotice(`${tileLabel(t)}は4枚までです。`)
        return
      }
      if (h.melds.length >= 4) {
        setNotice('鳴きは4つまでです。')
        return
      }
      setHand((h) => {
        const melds = [...h.melds, meld]
        const max = 13 - melds.length * 3
        return { ...h, melds, hand: h.hand.slice(0, Math.max(0, max)) }
      })
      setMeldMode(null)
      setTarget('hand')
      return
    }
    if (used[t] >= 4 || (sanma && isSanmaCut(t))) return
    if (target === 'hand') {
      if (h.hand.length >= need) {
        setNotice(`手牌は${need}枚です。和了牌は「和了牌」の欄に入れてください。`)
        return
      }
      const hand = [...h.hand, { t, red }].sort(sortTiles)
      setHand((x) => ({ ...x, hand }))
      if (hand.length === need && !h.win) setTarget('win')
    } else if (target === 'win') {
      setHand((x) => ({ ...x, win: { t, red } }))
      setTarget('dora')
    } else if (target === 'dora') {
      if (h.dora.length >= 5) return
      setIndicators('dora', (d) => [...d, t])
    } else {
      if (h.ura.length >= 5) return
      setIndicators('ura', (d) => [...d, t])
    }
  }

  const clean = sanitize(ev, n)
  const ready = ev.wins.length > 0 && ev.loser !== -1
  const preview = ready ? applyEvent(clean, round, rules) : null
  // clean は頭ハネ順に並び替えているので、winner で対応づける
  const resultOf = (winner: number) => {
    const i = clean.wins.findIndex((w) => w.winner === winner)
    return preview && i >= 0 ? preview.results[i] : null
  }
  const result = entry ? resultOf(entry.winner) : null
  const allOk = !!preview && preview.results.length > 0 && preview.results.every((r) => r.ok)
  const winnerIsDealer = entry?.winner === dealer
  const hasKan = h.melds.some((m) => m.type !== 'chi' && m.type !== 'pon')
  const paoEligible =
    !!entry &&
    !!result?.ok &&
    result.yakumanMult > 0 &&
    (entry.mode === 'manual' || result.yaku.some((y) => PAO_YAKU.includes(y.name)))
  const winnerIds = ev.wins.map((w) => w.winner)
  const head = clean.wins[0]?.winner

  const cleanSit = entry ? sanitizeEntry(entry, tsumo).hand.situation : emptySituation

  const save = () => onSave(clean)

  return (
    <>
      {/* 左：入力 */}
      <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-center gap-4 border-b border-line bg-white/95 px-7 py-4 backdrop-blur">
          <DialogTitle className="font-tile text-xl font-extrabold">
            {roundLabel(round)} {round.honba}本場 の和了
          </DialogTitle>
          <DialogDescription className="sr-only">和了った人、和了り方、手牌を入力すると点数が計算されます。</DialogDescription>
        </div>

        <div className="space-y-7 px-7 py-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Field label="和了り方">
              <Segmented
                value={ev.loser === null ? 'tsumo' : 'ron'}
                onChange={(v) => {
                  setWinnerNotice(null)
                  if (v === 'tsumo') {
                    setMulti(false)
                    setEv((e) => ({ ...e, loser: null, wins: e.wins.slice(0, 1) }))
                    switchTo(0)
                  } else setEv((e) => ({ ...e, loser: -1 }))
                }}
                options={[
                  { value: 'ron', label: 'ロン（人の捨て牌で）' },
                  { value: 'tsumo', label: 'ツモ（自分で引いた）' },
                ]}
              />
            </Field>
            {!tsumo && (
              <Field label="振り込んだ人">
                <div className="flex flex-wrap gap-2">
                  {players.map((name, i) => (
                    <Chip
                      key={i}
                      active={ev.loser === i}
                      disabled={winnerIds.includes(i)}
                      onClick={() => setEv((e) => ({ ...e, loser: i }))}
                    >
                      {name}
                    </Chip>
                  ))}
                </div>
              </Field>
            )}
          </div>

          <Field
            label="和了った人"
            hint={!tsumo && (multi ? '2人まで選べます' : '同じ牌で2人がロンしたら「ダブロン」をオンに')}
          >
            <div className="flex flex-wrap items-center gap-2">
              {players.map((name, i) => (
                <Chip
                  key={i}
                  active={winnerIds.includes(i)}
                  disabled={ev.loser === i}
                  onClick={() => chooseWinner(i)}
                >
                  <span className="font-tile text-xs text-sub">{WIND_NAMES[seatWindOf(i, dealer, n)]}</span>
                  {name}
                </Chip>
              ))}
              {!tsumo && (
                <label className="ml-2 flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--felt)]"
                    checked={multi}
                    onChange={(e) => {
                      setMulti(e.target.checked)
                      setWinnerNotice(null)
                      if (!e.target.checked) {
                        setEv((x) => ({ ...x, wins: x.wins.slice(0, 1) }))
                        switchTo(0)
                      }
                    }}
                  />
                  ダブロン
                </label>
              )}
            </div>
            {winnerNotice && <p className="text-sm font-bold text-shu">{winnerNotice}</p>}
          </Field>

          {ev.wins.length > 1 && (
            <div className="flex gap-1 border-b border-line" role="tablist" aria-label="手牌を入力する人">
              {ev.wins.map((w, i) => {
                const r = resultOf(w.winner)
                return (
                  <button
                    key={w.winner}
                    type="button"
                    role="tab"
                    aria-selected={i === activeIdx}
                    onClick={() => switchTo(i)}
                    className={cn(
                      'relative -mb-px flex items-center gap-2 border-b-2 px-4 pb-2.5 pt-1 text-sm',
                      i === activeIdx ? 'border-ink font-bold text-ink' : 'border-transparent text-sub hover:text-ink',
                    )}
                  >
                    {players[w.winner]}の手
                    <span className={cn('text-xs font-normal', r?.ok ? 'text-felt' : 'text-sub')}>
                      {r?.ok ? '計算済み' : '入力中'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {!entry ? (
            <p className="rounded-lg bg-wash px-5 py-4 text-sm text-sub">和了った人を選ぶと、手牌を入力できます。</p>
          ) : (
          <>
          <div className="flex items-center justify-between border-t border-line pt-6">
            <Segmented
              value={entry.mode}
              onChange={(mode) => setEntry((w) => ({ ...w, mode }))}
              options={[
                { value: 'tiles', label: '牌で入力' },
                { value: 'manual', label: '翻と符で入力' },
              ]}
            />
            {entry.mode === 'tiles' && (
              <button
                type="button"
                className="text-sm text-sub underline-offset-4 hover:text-ink hover:underline"
                onClick={() => {
                  setHand((x) => ({ ...x, hand: [], melds: [], win: null }))
                  setIndicators('dora', () => [])
                  setIndicators('ura', () => [])
                  setTarget('hand')
                }}
              >
                牌をすべて消す
              </button>
            )}
          </div>

          {entry.mode === 'tiles' ? (
            <>
              <div className="space-y-1 rounded-lg border border-line">
                <Slot
                  label="手牌"
                  hint={`${h.hand.length} / ${need}枚`}
                  active={target === 'hand' && !meldMode}
                  onFocus={() => {
                    setTarget('hand')
                    setMeldMode(null)
                  }}
                  empty={need - h.hand.length}
                >
                  {h.hand.map((x, i) => (
                    <TileButton
                      key={i}
                      t={x.t}
                      red={x.red}
                      title="クリックで外す"
                      onClick={() => setHand((y) => ({ ...y, hand: y.hand.filter((_, j) => j !== i) }))}
                    />
                  ))}
                </Slot>

                <Slot
                  label="鳴き"
                  hint={h.melds.length ? `${h.melds.length}組` : 'なし'}
                  active={!!meldMode}
                  onFocus={() => {}}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    {h.melds.map((m, i) => (
                      <MeldView
                        key={i}
                        meld={m}
                        aka={rules.aka}
                        onRemove={() => setHand((y) => ({ ...y, melds: y.melds.filter((_, j) => j !== i) }))}
                        onToggleRed={() =>
                          setHand((y) => ({
                            ...y,
                            melds: y.melds.map((mm, j) => (j === i ? { ...mm, red: mm.red ? 0 : 1 } : mm)),
                          }))
                        }
                      />
                    ))}
                    {h.melds.length < 4 && (
                      <div className="flex gap-1.5">
                        {(Object.keys(MELD_LABEL) as MeldType[]).filter((k) => !(sanma && k === 'chi')).map((k) => (
                          <Chip
                            key={k}
                            active={meldMode === k}
                            className="h-8 px-2.5"
                            onClick={() => setMeldMode(meldMode === k ? null : k)}
                          >
                            ＋{MELD_LABEL[k]}
                          </Chip>
                        ))}
                      </div>
                    )}
                  </div>
                </Slot>

                <Slot
                  label="和了牌"
                  hint={tsumo ? '最後に引いた牌' : 'ロンした牌'}
                  active={target === 'win' && !meldMode}
                  onFocus={() => {
                    setTarget('win')
                    setMeldMode(null)
                  }}
                  empty={h.win ? 0 : 1}
                >
                  {h.win && (
                    <TileButton
                      t={h.win.t}
                      red={h.win.red}
                      title="クリックで外す"
                      onClick={() => setHand((y) => ({ ...y, win: null }))}
                    />
                  )}
                </Slot>

                <Slot
                  label="ドラ表示牌"
                  hint={<DoraHint list={h.dora} sanma={sanma} />}
                  active={target === 'dora' && !meldMode}
                  onFocus={() => {
                    setTarget('dora')
                    setMeldMode(null)
                  }}
                  empty={h.dora.length ? 0 : 1}
                >
                  {h.dora.map((t, i) => (
                    <TileButton
                      key={i}
                      t={t}
                      title="クリックで外す"
                      onClick={() => setIndicators('dora', (d) => d.filter((_, j) => j !== i))}
                    />
                  ))}
                </Slot>

                {h.situation.riichi > 0 && (
                  <Slot
                    label="裏ドラ表示牌"
                    hint={<DoraHint list={h.ura} sanma={sanma} />}
                    active={target === 'ura' && !meldMode}
                    onFocus={() => {
                      setTarget('ura')
                      setMeldMode(null)
                    }}
                    empty={h.ura.length ? 0 : 1}
                  >
                    {h.ura.map((t, i) => (
                      <TileButton
                        key={i}
                        t={t}
                        title="クリックで外す"
                        onClick={() => setIndicators('ura', (d) => d.filter((_, j) => j !== i))}
                      />
                    ))}
                  </Slot>
                )}
              </div>


              {sanma && (
                <Field label="抜きドラ（北）" hint="抜いた北の枚数。1枚につき1翻のドラになります">
                  <Segmented
                    value={String(h.kita ?? 0)}
                    onChange={(v) => setHand((x) => ({ ...x, kita: Number(v) }))}
                    options={[0, 1, 2, 3, 4].map((k) => ({
                      value: String(k),
                      label: k === 0 ? 'なし' : `${k}枚`,
                      disabled: k > 0 && used[30] - (h.kita ?? 0) + k > 4,
                    }))}
                  />
                </Field>
              )}

              <Field label="和了ったときの状況" hint="当てはまるものを選んでください">
                <div className="flex flex-wrap gap-2">
                  <Chip
                    active={h.situation.riichi === 1}
                    onClick={() => setSit({ riichi: h.situation.riichi === 1 ? 0 : 1 })}
                  >
                    リーチ
                  </Chip>
                  <Chip
                    active={h.situation.riichi === 2}
                    title="最初の捨て牌でリーチ"
                    onClick={() => setSit({ riichi: h.situation.riichi === 2 ? 0 : 2 })}
                  >
                    ダブルリーチ
                  </Chip>
                  <Chip
                    active={h.situation.ippatsu && h.situation.riichi > 0}
                    disabled={h.situation.riichi === 0}
                    title="リーチ後、1巡以内に和了"
                    onClick={() => setSit({ ippatsu: !h.situation.ippatsu })}
                  >
                    一発
                  </Chip>
                  <Chip
                    active={h.situation.lastTile}
                    title="山の最後の牌で和了"
                    onClick={() => setSit({ lastTile: !h.situation.lastTile })}
                  >
                    {tsumo ? '海底（最後の牌でツモ）' : '河底（最後の捨て牌でロン）'}
                  </Chip>
                  <Chip
                    active={cleanSit.rinshan}
                    disabled={!tsumo || !hasKan}
                    title="槓したあとの補充の牌で和了（ツモ・槓が必要）"
                    onClick={() => setSit({ rinshan: !h.situation.rinshan })}
                  >
                    嶺上開花
                  </Chip>
                  <Chip
                    active={cleanSit.chankan}
                    disabled={tsumo}
                    title="他の人が加槓した牌でロン"
                    onClick={() => setSit({ chankan: !h.situation.chankan })}
                  >
                    槍槓
                  </Chip>
                  <Chip
                    active={cleanSit.blessing}
                    disabled={!tsumo || h.melds.length > 0}
                    title="配牌（または最初のツモ）で和了"
                    onClick={() => setSit({ blessing: !h.situation.blessing })}
                  >
                    {winnerIsDealer ? '天和' : '地和'}
                  </Chip>
                </div>
              </Field>
            </>
          ) : (
            <ManualEditor manual={entry.manual} onChange={setManual} />
          )}

          {(paoEligible || entry.pao !== null) && (
            <Field label="責任払い（パオ）" hint="大三元・大四喜・四槓子が確定する牌を鳴かせた人がいれば選びます">
              <div className="flex flex-wrap gap-2">
                <Chip active={entry.pao === null} onClick={() => setEntry((w) => ({ ...w, pao: null }))}>
                  なし
                </Chip>
                {players.map((name, i) =>
                  i === entry.winner ? null : (
                    <Chip key={i} active={entry.pao === i} onClick={() => setEntry((w) => ({ ...w, pao: i }))}>
                      {name}
                    </Chip>
                  ),
                )}
              </div>
              <p className="text-xs leading-relaxed text-sub">
                ツモなら責任者が全額、ロンなら振り込んだ人と半分ずつ払います。ほかの役満と重なったときは、その役満分だけが対象です。
              </p>
            </Field>
          )}
          </>
          )}

          <Field label="和了った人以外でリーチした人" hint="リーチ棒1,000点は和了った人がもらいます">
            <div className="flex flex-wrap gap-2">
              {players.map((name, i) =>
                winnerIds.includes(i) ? null : (
                  <Chip
                    key={i}
                    active={ev.otherRiichi.includes(i)}
                    onClick={() =>
                      setEv((e) => ({
                        ...e,
                        otherRiichi: e.otherRiichi.includes(i)
                          ? e.otherRiichi.filter((p) => p !== i)
                          : [...e.otherRiichi, i],
                      }))
                    }
                  >
                    {name}
                  </Chip>
                ),
              )}
            </div>
          </Field>
        </div>
      </div>

        {entry?.mode === 'tiles' && (
          <Palette
            used={used}
            aka={rules.aka}
            sanma={sanma}
            redUsed={redUsed}
            onPick={pick}
            caption={
              meldMode
                ? `${MELD_LABEL[meldMode]}：${MELD_HINT[meldMode]}`
                : `選んだ牌は「${{ hand: '手牌', win: '和了牌', dora: 'ドラ表示牌', ura: '裏ドラ表示牌' }[target]}」に入ります`
            }
            notice={notice}
          />
        )}
      </div>

      {/* 右：結果 */}
      <aside className="flex w-full shrink-0 flex-col border-t border-line bg-wash md:w-[360px] md:border-l md:border-t-0">
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
          {!ready ? (
            <p className="text-sm leading-relaxed text-sub">和了り方と和了った人を選ぶと、ここに点数が出ます。</p>
          ) : (
            <div className="space-y-7">
              {ev.wins.length > 1 && (
                <p className="text-xs leading-relaxed text-sub">
                  ダブロンです。本場と供託は、振り込んだ人の次に近い{head !== undefined ? players[head] : ''}がもらいます。
                </p>
              )}
              {!result?.ok ? (
                <div className="space-y-2">
                  <p className="text-sm font-bold text-ink">
                    {ev.wins.length > 1 && entry ? `${players[entry.winner]}の手は` : ''}まだ計算できません
                  </p>
                  <p className="text-sm leading-relaxed text-sub">{result && !result.ok ? result.reason : ''}</p>
                </div>
              ) : (
                <ResultView result={result} round={round} winner={entry!.winner} name={ev.wins.length > 1 ? players[entry!.winner] : null}>
                  {allOk && (
                    <DeltaList
                      deltas={preview!.deltas}
                      players={players}
                      round={round}
                      notes={clean.wins.flatMap((w) => {
                        const r = resultOf(w.winner)
                        return r?.ok && paoMultOf(w, r) > 0 ? [`${players[w.pao!]}の責任払いを含みます。`] : []
                      })}
                    />
                  )}
                </ResultView>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-line px-6 py-4">
          {isEdit && (
            <button type="button" onClick={onDelete} className="mr-auto text-sm text-shu hover:underline">
              この記録を削除
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={cn('h-10 rounded-md px-4 text-sm text-sub hover:bg-white', !isEdit && 'ml-auto')}
          >
            やめる
          </button>
          <button
            type="button"
            disabled={!allOk}
            onClick={save}
            className="h-10 rounded-md bg-felt px-5 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-felt focus-visible:ring-offset-2"
          >
            {isEdit ? '修正を保存' : '記録する'}
          </button>
        </div>
      </aside>
    </>
  )
}

function Slot({
  label,
  hint,
  active,
  onFocus,
  empty = 0,
  children,
}: {
  label: string
  hint?: ReactNode
  active: boolean
  onFocus: () => void
  empty?: number
  children: ReactNode
}) {
  return (
    <div
      onClick={onFocus}
      className={cn(
        'relative flex cursor-pointer items-center gap-4 px-4 py-3 transition-colors first:rounded-t-lg last:rounded-b-lg',
        active ? 'bg-felt-soft/60' : 'hover:bg-wash/60',
      )}
    >
      {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-felt" />}
      <div className="w-28 shrink-0">
        <p className={cn('text-sm font-bold', active ? 'text-felt' : 'text-ink')}>{label}</p>
        {hint && <div className="mt-0.5 text-xs text-sub">{hint}</div>}
      </div>
      <div className="flex min-h-[58px] flex-1 flex-wrap items-end gap-[3px]">
        {children}
        {Array.from({ length: Math.max(0, empty) }).map((_, i) => (
          <span key={i} className="mb-[5px] h-[51px] w-[38px] rounded-[4px] border border-dashed border-[#d6d2c8]" />
        ))}
      </div>
    </div>
  )
}

function TileButton({ t, red, onClick, title }: { t: number; red?: boolean; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className="group relative rounded-[5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-felt"
    >
      <Tile t={t} red={red} />
      <span className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-ink text-white group-hover:flex">
        <X className="h-3 w-3" />
      </span>
    </button>
  )
}

function MeldView({
  meld,
  aka,
  onRemove,
  onToggleRed,
}: {
  meld: Meld
  aka: boolean
  onRemove: () => void
  onToggleRed: () => void
}) {
  const tiles = meldTiles(meld)
  const has5 = tiles.some((t) => t < 27 && t % 9 === 4)
  let redLeft = meld.red
  return (
    <div className="flex items-end gap-2 rounded-md border border-line bg-white px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-col items-start gap-1">
        <span className="text-[11px] text-sub">{MELD_LABEL[meld.type]}</span>
        <div className="flex gap-[2px]">
          {tiles.map((t, i) => {
            const red = t % 9 === 4 && t < 27 && redLeft > 0
            if (red) redLeft--
            const back = meld.type === 'ankan' && (i === 0 || i === 3)
            return back ? (
              <TileBack key={i} size="sm" />
            ) : (
              <Tile key={i} t={t} red={red} size="sm" />
            )
          })}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        {aka && has5 && (
          <button type="button" onClick={onToggleRed} className={cn('rounded px-1.5 text-[11px]', meld.red ? 'bg-shu-soft text-shu' : 'text-sub hover:bg-wash')}>
            赤5{meld.red ? 'あり' : 'なし'}
          </button>
        )}
        <button type="button" onClick={onRemove} className="rounded px-1.5 text-[11px] text-sub hover:bg-wash hover:text-ink">
          外す
        </button>
      </div>
    </div>
  )
}

function DoraHint({ list, sanma }: { list: number[]; sanma: boolean }) {
  if (!list.length) return <>次の牌がドラ</>
  return <>ドラは {list.map((t) => tileLabel(doraFromIndicator(t, sanma))).join('、')}</>
}

function Palette({
  used,
  aka,
  sanma,
  redUsed,
  onPick,
  caption,
  notice,
}: {
  used: number[]
  aka: boolean
  sanma: boolean
  redUsed: (suit: number) => boolean | undefined
  onPick: (t: number, red: boolean) => void
  caption: string
  notice: string | null
}) {
  const rows = [
    { label: '萬子', tiles: sanma ? [0, 8] : [0, 1, 2, 3, 4, 5, 6, 7, 8], suit: 0 },
    { label: '筒子', tiles: [9, 10, 11, 12, 13, 14, 15, 16, 17], suit: 1 },
    { label: '索子', tiles: [18, 19, 20, 21, 22, 23, 24, 25, 26], suit: 2 },
    { label: '字牌', tiles: [27, 28, 29, 30, 31, 32, 33], suit: 3 },
  ]
  return (
    <div className="shrink-0 space-y-2.5 border-t border-line bg-wash px-7 py-3.5">
      <p className={cn('text-sm', notice ? 'font-bold text-shu' : 'text-ink')} aria-live="polite">
        {notice ?? caption}
      </p>
      <div className="grid gap-y-1.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-3">
            <span className="w-8 shrink-0 text-xs text-sub">{r.label}</span>
            <div className="flex flex-wrap gap-[5px]">
              {r.tiles.map((t) => (
                <PaletteTile key={t} t={t} disabled={used[t] >= 4} onClick={() => onPick(t, false)} />
              ))}
              {aka && r.suit < 3 && !(sanma && r.suit === 0) && (
                <PaletteTile
                  t={r.suit * 9 + 4}
                  red
                  disabled={used[r.suit * 9 + 4] >= 4 || !!redUsed(r.suit)}
                  onClick={() => onPick(r.suit * 9 + 4, true)}
                  className="ml-2"
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function PaletteTile({
  t,
  red,
  disabled,
  onClick,
  className,
}: {
  t: number
  red?: boolean
  disabled?: boolean
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={tileLabel(t, red)}
      className={cn(
        // ボタン自体は動かさず、中の牌だけ浮かせる（ボタンが動くとマウスが外れてホバーが点滅するため）
        'group rounded-[5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-felt disabled:cursor-not-allowed',
        className,
      )}
    >
      <Tile
        t={t}
        red={red}
        dim={disabled}
        size="sm"
        className={cn('transition-transform group-active:translate-y-[1px]', !disabled && 'group-hover:-translate-y-[2px]')}
      />
    </button>
  )
}

const FU_OPTIONS = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110]

function ManualEditor({ manual, onChange }: { manual: ManualInput; onChange: (p: Partial<ManualInput>) => void }) {
  const limitHan = manual.yakumanMult === 0 && manual.han >= 5
  return (
    <div className="space-y-6">
      <p className="text-sm leading-relaxed text-sub">
        役と符がわかっているときの入力です。翻はドラも含めた合計を選んでください。
      </p>
      <Field label="翻">
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 13 }, (_, i) => i + 1).map((n) => (
            <Chip
              key={n}
              className="w-12 justify-center"
              active={manual.yakumanMult === 0 && manual.han === n}
              onClick={() => onChange({ han: n, yakumanMult: 0 })}
            >
              {n}
            </Chip>
          ))}
          <Chip active={manual.yakumanMult === 1} onClick={() => onChange({ han: 13, yakumanMult: 1 })}>
            役満
          </Chip>
          <Chip active={manual.yakumanMult === 2} onClick={() => onChange({ han: 26, yakumanMult: 2 })}>
            ダブル役満
          </Chip>
        </div>
      </Field>
      <Field label="符" hint={limitHan || manual.yakumanMult ? '5翻以上は符に関係なく点数が決まります' : '七対子は25符'}>
        <div className="flex flex-wrap gap-2">
          {FU_OPTIONS.map((f) => (
            <Chip
              key={f}
              className="w-14 justify-center"
              disabled={limitHan || manual.yakumanMult > 0}
              active={manual.fu === f}
              onClick={() => onChange({ fu: f })}
            >
              {f}
            </Chip>
          ))}
        </div>
      </Field>
      <Field label="和了った人がリーチしていた">
        <div className="flex gap-2">
          <Chip active={manual.riichi} onClick={() => onChange({ riichi: true })}>
            はい
          </Chip>
          <Chip active={!manual.riichi} onClick={() => onChange({ riichi: false })}>
            いいえ
          </Chip>
        </div>
      </Field>
    </div>
  )
}


function DeltaList({
  deltas,
  players,
  round,
  notes,
}: {
  deltas: number[]
  players: string[]
  round: RoundState
  notes: string[]
}) {
  return (
    <div>
      <h4 className="mb-2 text-xs font-bold text-sub">点数の動き</h4>
      <ul className="divide-y divide-line rounded-md border border-line bg-white">
        {players.map((name, i) => (
          <li key={i} className="flex items-center justify-between px-3 py-2 text-sm">
            <span>
              {name}
              {i === round.kyoku && <span className="ml-1.5 text-xs text-sub">親</span>}
            </span>
            <span className={cn('num font-bold', deltas[i] > 0 ? 'text-felt' : deltas[i] < 0 ? 'text-shu' : 'text-sub')}>
              {signed(deltas[i])}
            </span>
          </li>
        ))}
      </ul>
      {(round.honba > 0 || round.pot > 0 || notes.length > 0) && (
        <p className="mt-2 text-xs leading-relaxed text-sub">
          {(round.honba > 0 || round.pot > 0) && (
            <>
              {round.honba > 0 && `${round.honba}本場の${fmt(round.honba * 300)}点`}
              {round.honba > 0 && round.pot > 0 && 'と、'}
              {round.pot > 0 && `供託のリーチ棒${fmt(round.pot)}点`}
              を含みます。
            </>
          )}
          {notes.join('')}
        </p>
      )}
    </div>
  )
}

export function ResultView({
  result,
  round,
  winner,
  name,
  children,
}: {
  result: ScoreResult
  round: RoundState
  winner: number
  name: string | null
  children?: ReactNode
}) {
  const p = result.payment
  const tsumo = p.ron === undefined
  const dealerWin = winner === round.kyoku
  const headline = tsumo
    ? dealerWin
      ? `${fmt(p.childPays!)}点オール`
      : `${fmt(p.childPays!)} / ${fmt(p.dealerPays!)}点`
    : `${fmt(p.ron!)}点`
  const sub =
    result.yakumanMult > 0
      ? result.limit
      : `${result.form === 'chiitoi' ? 25 : result.fu}符 ${result.han}翻${result.limit ? `　${result.limit}` : ''}`
  const yakuSum = result.yaku.reduce((s, y) => s + y.han, 0)
  const fuRaw = result.fuParts.reduce((s, f) => s + f.fu, 0)

  return (
    <div className="space-y-7">
      <div>
        {name && <p className="mb-2 text-sm font-bold">{name}</p>}
        <p className="num whitespace-nowrap font-sans text-[34px] font-bold leading-none tracking-tight text-ink">{headline}</p>
        <p className="mt-2 text-sm text-sub">
          {sub}
          {tsumo && !dealerWin && <span className="ml-2">（子 / 親の支払い）</span>}
        </p>
      </div>

      {children}

      {result.yaku.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-bold text-sub">役</h4>
          <ul className="space-y-1.5">
            {result.yaku.map((y, i) => (
              <li key={i} className="flex justify-between text-sm">
                <span>{y.name}</span>
                <span className="num text-sub">{y.yakuman ? (y.yakuman > 1 ? 'ダブル役満' : '役満') : `${y.han}翻`}</span>
              </li>
            ))}
            {result.yakumanMult === 0 && (
              <li className="flex justify-between border-t border-line pt-1.5 text-sm font-bold">
                <span>合計</span>
                <span className="num">{yakuSum}翻</span>
              </li>
            )}
          </ul>
        </div>
      )}

      {result.fuParts.length > 0 && result.yakumanMult === 0 && (
        <div>
          <h4 className="mb-2 text-xs font-bold text-sub">
            符{result.waitName && <span className="ml-2 font-normal">{result.waitName}</span>}
          </h4>
          <ul className="space-y-1.5">
            {result.fuParts.map((f, i) => (
              <li key={i} className="flex justify-between text-sm">
                <span>{f.label}</span>
                <span className="num text-sub">{f.fu}符</span>
              </li>
            ))}
            <li className="flex justify-between border-t border-line pt-1.5 text-sm font-bold">
              <span>{fuRaw !== result.fu ? `${fuRaw}符 → 切り上げ` : '合計'}</span>
              <span className="num">{result.fu}符</span>
            </li>
          </ul>
          {result.han >= 5 && <p className="mt-2 text-xs text-sub">5翻以上なので、符は点数に影響しません。</p>}
        </div>
      )}
    </div>
  )
}
