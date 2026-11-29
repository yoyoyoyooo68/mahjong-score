import { WIND_NAMES } from '@/lib/mahjong'
import { entryRiichi, paoMultOf, roundLabel, seatWindOf } from '@/lib/game'
import type { GameView, Replayed } from '@/lib/game'
import { fmt, signed } from './bits'
import { cn } from '@/lib/utils'

// 卓を上から見た配置。下が最初の親、反時計回りに 右・上・左
const SEAT_AREA = ['[grid-area:b]', '[grid-area:r]', '[grid-area:t]', '[grid-area:l]']

export function ScoreTable({ view, players }: { view: GameView; players: string[] }) {
  const r = view.current
  const dealer = r.kyoku
  const last = view.history[view.history.length - 1]
  const rank = (i: number) => 1 + view.scores.filter((x) => x > view.scores[i]).length
  return (
    <div
      className="mx-auto grid w-full max-w-[880px] gap-3"
      style={{ gridTemplateAreas: "'. t .' 'l c r' '. b .'", gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}
    >
      {players.map((name, i) => {
        const wind = seatWindOf(i, dealer, players.length)
        const delta = last?.deltas[i] ?? 0
        return (
          <section
            key={i}
            aria-label={`${name}の持ち点`}
            className={cn(
              'flex min-w-0 flex-col justify-center rounded-lg border px-5 py-4 lg:px-6 lg:py-5',
              SEAT_AREA[i],
              wind === 0 ? 'border-felt/50 bg-felt-soft/50' : 'border-line bg-white',
            )}
          >
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded font-tile text-[13px] font-extrabold',
                  wind === 0 ? 'bg-felt text-white' : 'bg-wash text-ink',
                )}
              >
                {WIND_NAMES[wind]}
              </span>
              <span className="truncate text-sm font-bold">{name}</span>
              <span className="ml-auto text-xs text-sub">{rank(i)}位</span>
            </div>
            <p className="num mt-3 text-[clamp(28px,3.6vw,52px)] font-bold leading-none tracking-tight">{fmt(view.scores[i])}</p>
            <p className={cn('num mt-1.5 h-4 text-xs', delta > 0 ? 'text-felt' : delta < 0 ? 'text-shu' : 'text-transparent')}>
              {delta !== 0 && `前の局 ${signed(delta)}`}
            </p>
          </section>
        )
      })}

      <div className="flex flex-col items-center justify-center rounded-lg bg-wash [grid-area:c]">
        {view.ended ? (
          <>
            <p className="font-tile text-3xl font-extrabold">終局</p>
            <p className="mt-2 px-4 text-center text-xs leading-relaxed text-sub">{view.endReason}</p>
          </>
        ) : (
          <>
            <p className="font-tile text-[40px] font-extrabold leading-none">{roundLabel(r)}</p>
            <p className="mt-3 text-sm text-sub">
              <span className="num">{r.honba}</span>本場
            </p>
            <p className="mt-1 text-sm text-sub">
              供託 <span className="num">{r.pot / 1000}</span>本
            </p>
          </>
        )}
      </div>
    </div>
  )
}

export function describe(h: Replayed, players: string[]) {
  const e = h.event
  if (e.type === 'draw') {
    if (e.abortive) return { title: '途中流局', detail: '' }
    const t = e.tenpai.map((p) => players[p])
    const tenpai = t.length === 0 ? '全員ノーテン' : t.length === players.length ? '全員テンパイ' : `テンパイ ${t.join('、')}`
    const nagashi = e.nagashi ?? []
    if (nagashi.length) return { title: `流し満貫 ${nagashi.map((p) => players[p]).join('、')}`, detail: tenpai }
    return { title: '流局', detail: tenpai }
  }
  const how = e.loser === null ? 'ツモ' : `${players[e.loser]}からロン`
  const details = e.wins.map((w, i) => {
    const res = h.results[i]
    if (!res?.ok) return ''
    const p = res.payment
    const pts =
      p.ron !== undefined
        ? `${fmt(p.ron)}点`
        : p.dealerPays === undefined
          ? `${fmt(p.childPays!)}点オール`
          : `${fmt(p.childPays!)} / ${fmt(p.dealerPays)}点`
    const hf = res.yakumanMult > 0 ? res.limit : res.limit && res.han >= 5 ? `${res.han}翻 ${res.limit}` : `${res.fu}符${res.han}翻`
    const pao = w.pao !== null && paoMultOf(w, res) > 0 ? `（${players[w.pao]}の責任払い）` : ''
    return `${e.wins.length > 1 ? `${players[w.winner]} ` : ''}${hf}　${pts}${pao}`
  })
  const names = e.wins.map((w) => `${players[w.winner]}${entryRiichi(w) ? '（リーチ）' : ''}`).join('と')
  return { title: `${names} ${how}${e.wins.length > 1 ? '（ダブロン）' : ''}`, detail: details.filter(Boolean).join(' / ') }
}

export function HistoryList({
  view,
  players,
  onOpen,
}: {
  view: GameView
  players: string[]
  onOpen: (index: number) => void
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-baseline justify-between px-5 pb-3 pt-5">
        <h2 className="text-sm font-bold">記録</h2>
        <span className="text-xs text-sub">クリックで修正できます</span>
      </div>
      {view.history.length === 0 ? (
        <p className="px-5 text-sm leading-relaxed text-sub">
          まだ記録はありません。局が終わったら、右下の＋から結果を記録します。
        </p>
      ) : (
        <ol className="min-h-0 flex-1 overflow-y-auto px-2 pb-28">
          {view.history
            .map((h, i) => ({ h, i }))
            .reverse()
            .map(({ h, i }) => {
              const d = describe(h, players)
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => onOpen(i)}
                    className="group w-full rounded-md px-3 py-2.5 text-left transition-colors hover:bg-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-felt"
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="shrink-0 font-tile text-sm font-extrabold">{roundLabel(h.before)}</span>
                      <span className="shrink-0 text-xs text-sub">{h.before.honba}本場</span>
                      <span className="ml-auto text-xs text-sub opacity-0 group-hover:opacity-100">修正</span>
                    </div>
                    <p className="mt-1 truncate text-sm">{d.title}</p>
                    {d.detail && <p className="num mt-0.5 text-xs text-sub">{d.detail}</p>}
                    <div className="num mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                      {h.deltas.every((x) => x === 0) && <span className="text-sub">点数の移動なし</span>}
                      {h.deltas.map((x, p) =>
                        x === 0 ? null : (
                          <span key={p} className={x > 0 ? 'text-felt' : 'text-shu'}>
                            {players[p]} {signed(x)}
                          </span>
                        ),
                      )}
                    </div>
                  </button>
                </li>
              )
            })}
        </ol>
      )}
    </div>
  )
}
