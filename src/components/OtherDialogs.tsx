import { useState } from 'react'
import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { Chip, Field, Segmented, signed } from './bits'
import { applyEvent, roundLabel } from '@/lib/game'
import type { DrawEvent, GameSettings, RoundState } from '@/lib/game'
import { DEFAULT_RULES } from '@/lib/mahjong'
import type { Rules } from '@/lib/mahjong'
import { cn } from '@/lib/utils'

function Footer({
  isEdit,
  onDelete,
  onClose,
  onSave,
  saveLabel,
  disabled,
}: {
  isEdit?: boolean
  onDelete?: () => void
  onClose?: () => void
  onSave: () => void
  saveLabel: string
  disabled?: boolean
}) {
  return (
    <div className="flex items-center gap-2 border-t border-line px-7 py-4">
      {isEdit && (
        <button type="button" onClick={onDelete} className="mr-auto text-sm text-shu hover:underline">
          この記録を削除
        </button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} className={cn('h-10 rounded-md px-4 text-sm text-sub hover:bg-wash', !isEdit && 'ml-auto')}>
          やめる
        </button>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={onSave}
        className={cn(
          'h-10 rounded-md bg-felt px-5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-felt focus-visible:ring-offset-2',
          !onClose && !isEdit && 'ml-auto',
        )}
      >
        {saveLabel}
      </button>
    </div>
  )
}

// ---------- 流局 ----------

export function DrawDialog({
  open,
  initial,
  round,
  players,
  settings,
  isEdit,
  onSave,
  onDelete,
  onClose,
}: {
  open: boolean
  initial: DrawEvent
  round: RoundState
  players: string[]
  settings: GameSettings
  isEdit: boolean
  onSave: (e: DrawEvent) => void
  onDelete: () => void
  onClose: () => void
}) {
  const [ev, setEv] = useState(initial)
  const [key, setKey] = useState(initial)
  if (key !== initial) {
    setKey(initial)
    setEv(initial)
  }
  const toggle = (list: number[], i: number) => (list.includes(i) ? list.filter((p) => p !== i) : [...list, i])
  const { deltas } = applyEvent(ev, round, settings.rules)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl gap-0 p-0">
        <div className="border-b border-line px-7 py-4">
          <DialogTitle className="font-tile text-xl font-extrabold">
            {roundLabel(round)} {round.honba}本場 の流局
          </DialogTitle>
          <DialogDescription className="sr-only">テンパイしていた人を選ぶと、ノーテン罰符が計算されます。</DialogDescription>
        </div>
        <div className="space-y-6 px-7 py-6">
          <Segmented
            value={ev.abortive ? 'abortive' : 'normal'}
            onChange={(v) => setEv({ ...ev, abortive: v === 'abortive' })}
            options={[
              { value: 'normal', label: '山がなくなった' },
              { value: 'abortive', label: '途中流局' },
            ]}
          />
          {ev.abortive ? (
            <p className="text-sm leading-relaxed text-sub">
              {players.length === 3
                ? '九種九牌・四開槓などで局が流れたときに選びます。'
                : '九種九牌・四風連打・四家立直・四開槓・三家和（3人が同時にロン）などで局が流れたときに選びます。'}点数は動かず、親はそのままで本場が1つ増えます。
            </p>
          ) : (
            <Field
              label="テンパイしていた人"
              hint={`ノーテンの人がテンパイの人へ合計${players.length === 3 ? '2,000' : '3,000'}点を払います`}
            >
              <div className="flex flex-wrap gap-2">
                {players.map((name, i) => (
                  <Chip key={i} active={ev.tenpai.includes(i)} onClick={() => setEv({ ...ev, tenpai: toggle(ev.tenpai, i) })}>
                    {name}
                    {i === round.kyoku && <span className="text-xs text-sub">親</span>}
                  </Chip>
                ))}
              </div>
            </Field>
          )}
          {!ev.abortive && (
            <Field label="流し満貫" hint="捨て牌が全部么九牌で、1枚も鳴かれずに流局した人">
              <div className="flex flex-wrap gap-2">
                {players.map((name, i) => (
                  <Chip
                    key={`n${i}`}
                    active={(ev.nagashi ?? []).includes(i)}
                    onClick={() => setEv({ ...ev, nagashi: toggle(ev.nagashi ?? [], i) })}
                  >
                    {name}
                  </Chip>
                ))}
              </div>
              {(ev.nagashi ?? []).length > 0 && (
                <p className="text-xs leading-relaxed text-sub">
                  満貫のツモと同じ点数をもらいます。このときノーテン罰符の支払いはありません。親が続けるかはテンパイで決まります。
                </p>
              )}
            </Field>
          )}
          <Field label="この局でリーチした人" hint="リーチ棒は場に残り、次に和了った人がもらいます">
            <div className="flex flex-wrap gap-2">
              {players.map((name, i) => (
                <Chip key={i} active={ev.riichi.includes(i)} onClick={() => setEv({ ...ev, riichi: toggle(ev.riichi, i) })}>
                  {name}
                </Chip>
              ))}
            </div>
          </Field>
          <div>
            <h4 className="mb-2 text-xs font-bold text-sub">点数の動き</h4>
            <ul
              className={cn(
                'grid gap-x-6 gap-y-1.5 rounded-md bg-wash px-4 py-3',
                players.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4',
              )}
            >
              {players.map((name, i) => (
                <li key={i} className="text-sm">
                  <span className="block truncate text-xs text-sub">{name}</span>
                  <span className={cn('num font-bold', deltas[i] > 0 ? 'text-felt' : deltas[i] < 0 ? 'text-shu' : 'text-sub')}>
                    {signed(deltas[i])}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-sub">
              {ev.abortive || ev.tenpai.includes(round.kyoku) ? '親が続けます（連荘）。' : '親が次の人に移ります。'}
            </p>
          </div>
        </div>
        <Footer isEdit={isEdit} onDelete={onDelete} onClose={onClose} onSave={() => onSave(ev)} saveLabel={isEdit ? '修正を保存' : '記録する'} />
      </DialogContent>
    </Dialog>
  )
}

// ---------- ルール設定 ----------

const RULE_ITEMS: { key: keyof Omit<Rules, 'renpuFu'>; label: string; hint: string }[] = [
  { key: 'aka', label: '赤ドラ', hint: '赤い5（萬・筒・索に1枚ずつ）を1翻として数えます' },
  { key: 'kuitan', label: '喰いタン', hint: '鳴いていても断幺九（タンヤオ）を認めます' },
  { key: 'kiriage', label: '切り上げ満貫', hint: '4翻30符・3翻60符を満貫にします' },
  { key: 'kazoe', label: '数え役満', hint: '13翻以上を役満にします。なしなら三倍満' },
  { key: 'doubleYakuman', label: 'ダブル役満', hint: '国士十三面・四暗刻単騎・純正九蓮・大四喜を2倍にします' },
]

export function SettingsDialog({
  open,
  settings,
  onChange,
  onClose,
}: {
  open: boolean
  settings: GameSettings
  onChange: (s: GameSettings) => void
  onClose: () => void
}) {
  const r = settings.rules
  const setRule = (patch: Partial<Rules>) => onChange({ ...settings, rules: { ...r, ...patch } })
  const isDefault = JSON.stringify(r) === JSON.stringify(DEFAULT_RULES)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl gap-0 p-0">
        <div className="border-b border-line px-7 py-4">
          <DialogTitle className="text-lg font-bold">ルール</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-sub">
            はじめは雀魂などのネット麻雀と同じルールです。変えると、これまでの記録もすべて計算し直します。
          </DialogDescription>
        </div>
        <div className="max-h-[65vh] space-y-1 overflow-y-auto px-7 py-4">
          <Row label="対局の長さ" hint="半荘は南4局まで、東風戦は東4局まで">
            <Segmented
              value={settings.length}
              onChange={(length) => onChange({ ...settings, length })}
              options={[
                { value: 'hanchan', label: '半荘' },
                { value: 'tonpu', label: '東風戦' },
              ]}
            />
          </Row>
          <Row label="トビ終了" hint="誰かの持ち点がマイナスになったら終わります">
            <Switch checked={settings.tobi} onCheckedChange={(tobi) => onChange({ ...settings, tobi })} />
          </Row>
          {RULE_ITEMS.map((it) => (
            <Row key={it.key} label={it.label} hint={it.hint}>
              <Switch checked={r[it.key]} onCheckedChange={(v) => setRule({ [it.key]: v })} />
            </Row>
          ))}
          <Row label="連風牌の雀頭" hint="場風と自風が同じ風牌を雀頭にしたときの符">
            <Segmented
              value={String(r.renpuFu) as '2' | '4'}
              onChange={(v) => setRule({ renpuFu: Number(v) as 2 | 4 })}
              options={[
                { value: '2', label: '2符' },
                { value: '4', label: '4符' },
              ]}
            />
          </Row>
        </div>
        <div className="flex items-center gap-2 border-t border-line px-7 py-4">
          <button
            type="button"
            disabled={isDefault}
            onClick={() => setRule(DEFAULT_RULES)}
            className="mr-auto text-sm text-sub hover:text-ink hover:underline disabled:opacity-40 disabled:no-underline"
          >
            はじめのルールに戻す
          </button>
          <button type="button" onClick={onClose} className="h-10 rounded-md bg-felt px-5 text-sm font-bold text-white hover:opacity-90">
            閉じる
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Row({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line py-3 last:border-b-0">
      <div>
        <p className="text-sm font-bold">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-sub">{hint}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

// ---------- 対局をはじめる ----------

const DEFAULT_NAMES = ['Aさん', 'Bさん', 'Cさん', 'Dさん']
const SEAT_PLACEHOLDER = ['Aさん（最初の親）', 'Bさん', 'Cさん', 'Dさん']

export function SetupDialog({
  open,
  canClose,
  initialNames,
  initialSettings,
  onStart,
  onClose,
}: {
  open: boolean
  canClose: boolean
  initialNames: string[]
  initialSettings: GameSettings
  onStart: (names: string[], settings: GameSettings) => void
  onClose: () => void
}) {
  const [names, setNames] = useState([...initialNames, '', '', '', ''].slice(0, 4))
  const [count, setCount] = useState<3 | 4>(initialSettings.rules.sanma ? 3 : 4)
  const [length, setLength] = useState(initialSettings.length)
  const [points, setPoints] = useState(String(initialSettings.startPoints))
  const pts = Number(points)
  const valid = Number.isFinite(pts) && pts > 0 && pts % 100 === 0
  return (
    <Dialog open={open} onOpenChange={(o) => !o && canClose && onClose()}>
      <DialogContent
        className={cn('max-w-lg gap-0 p-0', !canClose && '[&>button:last-child]:hidden')}
        onInteractOutside={(e) => !canClose && e.preventDefault()}
        onEscapeKeyDown={(e) => !canClose && e.preventDefault()}
      >
        <div className="px-7 pb-2 pt-7">
          <DialogTitle className="font-tile text-2xl font-extrabold">対局をはじめる</DialogTitle>
          <DialogDescription className="mt-2 text-sm leading-relaxed text-sub">
            座っている順に名前を入れてください。最初の親（起家）から反時計回りです。空欄なら{count === 3 ? 'Aさん〜Cさん' : 'Aさん〜Dさん'}になります。
          </DialogDescription>
        </div>
        <div className="space-y-6 px-7 py-5">
          <Field label="人数" hint={count === 3 ? '2〜8萬を抜いて遊びます。チーはなし、北は抜きドラです' : undefined}>
            <Segmented
              value={String(count)}
              onChange={(v) => {
                const c = Number(v) as 3 | 4
                setCount(c)
                // 持ち点を変えていなければ、人数に合った点に入れ替える
                if (c === 3 && points === '25000') setPoints('35000')
                if (c === 4 && points === '35000') setPoints('25000')
              }}
              options={[
                { value: '4', label: '4人' },
                { value: '3', label: '3人（三麻）' },
              ]}
            />
          </Field>
          <div className="space-y-2">
            {names.slice(0, count).map((n, i) => (
              <label key={i} className="flex items-center gap-3">
                <span className="w-6 font-tile text-lg font-extrabold text-sub">{'東南西北'[i]}</span>
                <input
                  value={n}
                  maxLength={10}
                  placeholder={SEAT_PLACEHOLDER[i]}
                  onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
                  className="h-10 flex-1 rounded-md border border-line bg-white px-3 text-sm placeholder:text-[#b5b1a7] focus:border-felt focus:outline-none focus:ring-2 focus:ring-felt/20"
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-6">
            <Field label="長さ">
              <Segmented
                value={length}
                onChange={setLength}
                options={[
                  { value: 'hanchan', label: '半荘' },
                  { value: 'tonpu', label: '東風戦' },
                ]}
              />
            </Field>
            <Field label="持ち点">
              <input
                inputMode="numeric"
                value={points}
                onChange={(e) => setPoints(e.target.value.replace(/[^0-9]/g, ''))}
                className={cn(
                  'num h-10 w-32 rounded-md border bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-felt/20',
                  valid ? 'border-line focus:border-felt' : 'border-shu',
                )}
              />
            </Field>
          </div>
        </div>
        <Footer
          onClose={canClose ? onClose : undefined}
          disabled={!valid}
          saveLabel="はじめる"
          onSave={() =>
            onStart(
              names.slice(0, count).map((n, i) => n.trim() || DEFAULT_NAMES[i]),
              { ...initialSettings, length, startPoints: pts, rules: { ...initialSettings.rules, sanma: count === 3 } },
            )
          }
        />
      </DialogContent>
    </Dialog>
  )
}
