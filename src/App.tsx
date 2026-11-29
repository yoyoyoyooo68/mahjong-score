import { useEffect, useMemo, useState } from 'react'
import { Plus, Settings2 } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ScoreTable, HistoryList } from '@/components/Table'
import { WinDialog, newWinEvent } from '@/components/WinDialog'
import { DrawDialog, SettingsDialog, SetupDialog } from '@/components/OtherDialogs'
import { Hints } from '@/components/Hints'
import { DEFAULT_RULES } from '@/lib/mahjong'
import { replay } from '@/lib/game'
import type { DrawEvent, GameEvent, GameSettings, WinEvent } from '@/lib/game'
import { cn } from '@/lib/utils'

const DEFAULT_SETTINGS: GameSettings = { length: 'hanchan', startPoints: 25000, tobi: true, rules: DEFAULT_RULES }

type Editing =
  | { kind: 'win'; index: number | null; event: WinEvent }
  | { kind: 'draw'; index: number | null; event: DrawEvent }
  | null

export default function App() {
  const [tab, setTab] = useState<'score' | 'hint'>('score')
  const [players, setPlayers] = useState(['Aさん', 'Bさん', 'Cさん', 'Dさん'])
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS)
  const [events, setEvents] = useState<GameEvent[]>([])
  const [editing, setEditing] = useState<Editing>(null)
  const [setupOpen, setSetupOpen] = useState(true)
  const [setupKey, setSetupKey] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const view = useMemo(() => replay(events, settings), [events, settings])

  // 保存はしないので、記録があるときだけページを閉じる前に確認する
  useEffect(() => {
    if (!events.length) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [events.length])

  const roundFor = (index: number | null) => (index === null ? view.current : view.history[index].before)

  const save = (ev: GameEvent) => {
    if (!editing) return
    setEvents((list) => (editing.index === null ? [...list, ev] : list.map((x, i) => (i === editing.index ? ev : x))))
    setEditing(null)
  }
  const remove = () => {
    if (!editing || editing.index === null) return
    const idx = editing.index
    setEvents((list) => list.filter((_, i) => i !== idx))
    setEditing(null)
  }
  const openHistory = (i: number) => {
    const ev = events[i]
    setEditing(ev.type === 'win' ? { kind: 'win', index: i, event: ev } : { kind: 'draw', index: i, event: ev })
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div className="flex h-14 items-center gap-8 px-6">
          <h1 className="font-tile text-lg font-extrabold tracking-wide">麻雀 点数計算</h1>
          <nav className="flex h-full gap-1" role="tablist">
            {(
              [
                ['score', '点数'],
                ['hint', 'ヒント'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  'relative h-full px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-felt',
                  tab === k ? 'font-bold text-ink' : 'text-sub hover:text-ink',
                )}
              >
                {label}
                {tab === k && <span className="absolute inset-x-3 bottom-0 h-[2px] bg-ink" />}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={() => setSettingsOpen(true)}
              className="flex h-9 items-center gap-1.5 rounded-md px-3 text-sm text-sub hover:bg-wash hover:text-ink"
            >
              <Settings2 className="h-4 w-4" />
              ルール
            </button>
            <button
              onClick={() => {
                if (events.length && !window.confirm('今の記録を消して、新しい対局をはじめますか？')) return
                setSetupKey((k) => k + 1)
                setSetupOpen(true)
              }}
              className="h-9 rounded-md px-3 text-sm text-sub hover:bg-wash hover:text-ink"
            >
              新しい対局
            </button>
          </div>
        </div>
      </header>

      {tab === 'score' ? (
        <main className="grid min-h-0 flex-1 lg:grid-cols-[1fr_340px]">
          <div className="flex flex-col items-center justify-center px-6 py-10">
            <ScoreTable view={view} players={players} />
            {view.ended && (
              <p className="mt-6 text-sm text-sub">記録を修正すると、対局を続けられます。</p>
            )}
          </div>
          <aside className="border-t border-line bg-[#fbfaf8] lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:border-l lg:border-t-0">
            <HistoryList view={view} players={players} onOpen={openHistory} />
          </aside>
        </main>
      ) : (
        <main className="flex-1">
          <Hints rules={settings.rules} />
        </main>
      )}

      {tab === 'score' && !view.ended && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              aria-label="局の結果を記録"
              className="fixed bottom-7 right-7 z-30 flex h-16 w-16 items-center justify-center rounded-full bg-felt text-white shadow-[0_6px_16px_rgba(31,92,74,0.35)] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-felt/30 data-[state=open]:rotate-45"
            >
              <Plus className="h-7 w-7" strokeWidth={2.5} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" sideOffset={12} className="w-56 p-1.5">
            <DropdownMenuItem
              className="flex-col items-start gap-0.5 px-3 py-2.5"
              onSelect={() => setEditing({ kind: 'win', index: null, event: newWinEvent() })}
            >
              <span className="text-sm font-bold">和了を記録</span>
              <span className="text-xs text-sub">ロン・ツモの点数を計算します</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              className="flex-col items-start gap-0.5 px-3 py-2.5"
              onSelect={() =>
                setEditing({ kind: 'draw', index: null, event: { type: 'draw', abortive: false, tenpai: [], riichi: [], nagashi: [] } })
              }
            >
              <span className="text-sm font-bold">流局を記録</span>
              <span className="text-xs text-sub">テンパイした人を選びます</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {editing?.kind === 'win' && (
        <WinDialog
          open
          key={`w${editing.index}`}
          initial={editing.event}
          round={roundFor(editing.index)}
          players={players}
          settings={settings}
          isEdit={editing.index !== null}
          onSave={save}
          onDelete={remove}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'draw' && (
        <DrawDialog
          open
          key={`d${editing.index}`}
          initial={editing.event}
          round={roundFor(editing.index)}
          players={players}
          settings={settings}
          isEdit={editing.index !== null}
          onSave={save}
          onDelete={remove}
          onClose={() => setEditing(null)}
        />
      )}

      <SettingsDialog open={settingsOpen} settings={settings} onChange={setSettings} onClose={() => setSettingsOpen(false)} />
      <SetupDialog
        key={setupKey}
        open={setupOpen}
        canClose={setupKey > 0}
        initialNames={setupKey > 0 ? players : ['', '', '', '']}
        initialSettings={settings}
        onClose={() => setSetupOpen(false)}
        onStart={(names, s) => {
          setPlayers(names)
          setSettings(s)
          setEvents([])
          setSetupOpen(false)
        }}
      />
    </div>
  )
}
