import { HONOR_NAMES, SUIT_NAMES, suitOf } from '@/lib/mahjong'
import { cn } from '@/lib/utils'

// 実物の牌に近い絵柄を SVG で描く（面は 30×40 の座標）
const INK = '#23221f'
const RED = '#b8322a'
const BLUE = '#24508f'
const GREEN = '#22704a'
const FACE = '#fffdf6'

const KANJI_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

const SIZES = {
  xs: 'w-[21px] h-[28px] px-[1px] py-[1.5px]',
  sm: 'w-[30px] h-[40px] px-[1.5px] py-[2.5px]',
  md: 'w-[38px] h-[51px] px-[2px] py-[3px]',
  lg: 'w-[45px] h-[60px] px-[2.5px] py-[3.5px]',
}

export type TileSize = keyof typeof SIZES

interface Props {
  t: number
  red?: boolean
  size?: TileSize
  className?: string
  dim?: boolean
}

export function Tile({ t, red, size = 'md', className, dim }: Props) {
  return (
    <span
      className={cn('tile', size === 'xs' ? 'tile-thin' : '', SIZES[size], dim && 'opacity-35', className)}
      role="img"
      aria-label={tileLabel(t, red)}
    >
      <svg viewBox="0 0 30 40" className="pointer-events-none h-full w-full select-none" aria-hidden="true">
        <Face t={t} red={!!red} />
      </svg>
    </span>
  )
}

// 裏向きの牌（暗槓の両端など）
export function TileBack({ size = 'sm' }: { size?: TileSize }) {
  return <span className={cn('tile tile-back', SIZES[size])} aria-label="裏向きの牌" role="img" />
}

function Face({ t, red }: { t: number; red: boolean }) {
  if (t >= 27) return <Honor t={t} />
  const n = (t % 9) + 1
  const s = suitOf(t)
  if (s === 0) return <Man n={n} red={red} />
  if (s === 1) return <Pin n={n} red={red} />
  return <Sou n={n} red={red} />
}

const TEXT = { fontFamily: '"Shippori Mincho B1", "Hiragino Mincho ProN", serif', fontWeight: 800 }

function Man({ n, red }: { n: number; red: boolean }) {
  return (
    <>
      <text x="15" y="17.5" textAnchor="middle" fontSize="14.5" fill={red ? RED : INK} style={TEXT}>
        {KANJI_NUM[n - 1]}
      </text>
      <text x="15" y="34.5" textAnchor="middle" fontSize="14" fill={RED} style={TEXT}>
        萬
      </text>
    </>
  )
}

function Honor({ t }: { t: number }) {
  if (t === 31) {
    // 白：青い枠だけ
    return <rect x="7.5" y="7" width="15" height="26" rx="1.5" fill="none" stroke={BLUE} strokeWidth="1.4" />
  }
  const color = t === 32 ? GREEN : t === 33 ? RED : INK
  return (
    <text x="15" y="27.5" textAnchor="middle" fontSize="21" fill={color} style={TEXT}>
      {HONOR_NAMES[t - 27]}
    </text>
  )
}

// ---------- 筒子 ----------

function Dot({ x, y, r, c }: { x: number; y: number; r: number; c: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={c} />
      <circle cx={x} cy={y} r={r * 0.74} fill={FACE} />
      <circle cx={x} cy={y} r={r * 0.52} fill={c} />
      <circle cx={x} cy={y} r={r * 0.16} fill={FACE} />
    </g>
  )
}

type P = [number, number, string]

function pinLayout(n: number): { pts: P[]; r: number } {
  const B = BLUE, G = GREEN, R = RED
  switch (n) {
    case 2:
      return { pts: [[15, 11, G], [15, 29, B]], r: 6.2 }
    case 3:
      return { pts: [[8, 9, B], [15, 20, R], [22, 31, G]], r: 5 }
    case 4:
      return { pts: [[9, 11, B], [21, 11, G], [9, 29, G], [21, 29, B]], r: 5.2 }
    case 5:
      return { pts: [[8.5, 9.5, B], [21.5, 9.5, G], [15, 20, R], [8.5, 30.5, G], [21.5, 30.5, B]], r: 4.6 }
    case 6:
      return { pts: [[9, 8, G], [21, 8, G], [9, 21, R], [21, 21, R], [9, 32, R], [21, 32, R]], r: 4.3 }
    case 7:
      return {
        pts: [[7.5, 7, G], [15, 10.5, G], [22.5, 14, G], [9.5, 24, R], [20.5, 24, R], [9.5, 33, R], [20.5, 33, R]],
        r: 3.9,
      }
    case 8:
      return {
        pts: [7, 15.7, 24.3, 33].flatMap((y) => [[9.5, y, B], [20.5, y, B]] as P[]),
        r: 3.9,
      }
    default:
      return {
        pts: [
          [9, B],
          [20, R],
          [31, G],
        ].flatMap(([y, c]) => [7.5, 15, 22.5].map((x) => [x, y as number, c as string] as P)),
        r: 3.6,
      }
  }
}

function Pin({ n, red }: { n: number; red: boolean }) {
  if (n === 1) {
    return (
      <g>
        <circle cx="15" cy="20" r="11.5" fill={GREEN} />
        <circle cx="15" cy="20" r="10.2" fill={FACE} />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i * Math.PI) / 6
          return <circle key={i} cx={15 + Math.cos(a) * 8.4} cy={20 + Math.sin(a) * 8.4} r="1.25" fill={BLUE} />
        })}
        <circle cx="15" cy="20" r="6.4" fill={RED} />
        <circle cx="15" cy="20" r="4.4" fill={FACE} />
        <circle cx="15" cy="20" r="2.9" fill={RED} />
        <circle cx="15" cy="20" r="0.9" fill={FACE} />
      </g>
    )
  }
  const { pts, r } = pinLayout(n)
  return (
    <>
      {pts.map(([x, y, c], i) => (
        <Dot key={i} x={x} y={y} r={r} c={red ? RED : c} />
      ))}
    </>
  )
}

// ---------- 索子 ----------

function Stick({ x, y, h, c, rot = 0 }: { x: number; y: number; h: number; c: string; rot?: number }) {
  const w = 3.7
  return (
    <g transform={`rotate(${rot} ${x} ${y})`}>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={w / 2} fill={c} />
      <line x1={x - w / 2} x2={x + w / 2} y1={y} y2={y} stroke={FACE} strokeWidth="0.7" />
      <line x1={x} x2={x} y1={y - h / 2 + 1.2} y2={y + h / 2 - 1.2} stroke={FACE} strokeWidth="0.45" opacity="0.7" />
    </g>
  )
}

type S = [number, number, string, number?]

function souLayout(n: number): { pts: S[]; h: number } {
  const G = GREEN, R = RED
  switch (n) {
    case 2:
      return { pts: [[15, 11, G], [15, 29, G]], h: 12 }
    case 3:
      return { pts: [[15, 11, G], [9, 29, G], [21, 29, G]], h: 12 }
    case 4:
      return { pts: [[10, 11, G], [20, 11, G], [10, 29, G], [20, 29, G]], h: 12 }
    case 5:
      return { pts: [[8, 11, G], [22, 11, G], [15, 20, R], [8, 29, G], [22, 29, G]], h: 11 }
    case 6:
      return { pts: [7, 15, 23].flatMap((x) => [[x, 12, G], [x, 28, G]] as S[]), h: 12 }
    case 7:
      return {
        pts: [[15, 7, R], ...[7, 15, 23].flatMap((x) => [[x, 19.5, G], [x, 32, G]] as S[])],
        h: 9,
      }
    case 8:
      return {
        pts: [
          [5.5, 11, G, 0], [11.5, 11, G, 22], [18.5, 11, G, -22], [24.5, 11, G, 0],
          [5.5, 29, G, 0], [11.5, 29, G, -22], [18.5, 29, G, 22], [24.5, 29, G, 0],
        ],
        h: 12,
      }
    default:
      return {
        pts: [8, 20, 32].flatMap((y) => [[7, y, G], [15, y, R], [23, y, G]] as S[]),
        h: 9.5,
      }
  }
}

function Sou({ n, red }: { n: number; red: boolean }) {
  if (n === 1) return <Bird />
  const { pts, h } = souLayout(n)
  return (
    <>
      {pts.map(([x, y, c, rot], i) => (
        <Stick key={i} x={x} y={y} h={h} c={red ? RED : c} rot={rot} />
      ))}
    </>
  )
}

// 一索の鳥（簡略化した孔雀）
function Bird() {
  return (
    <g>
      {/* 尾羽 */}
      {[-34, -17, 0, 17, 34].map((a, i) => (
        <g key={i} transform={`rotate(${a} 15 25)`}>
          <path d="M15 25 Q13.2 31 15 36.5 Q16.8 31 15 25Z" fill={i % 2 ? BLUE : GREEN} />
          <circle cx="15" cy="34.2" r="1.1" fill={RED} />
        </g>
      ))}
      {/* 胴体 */}
      <path d="M15 12.5 C20.5 14 21 22 15 27 C9 22 9.5 14 15 12.5Z" fill={GREEN} />
      <path d="M15 16 C18 17.5 18 22 15 24.5 C12 22 12 17.5 15 16Z" fill={BLUE} />
      {/* 頭 */}
      <circle cx="15" cy="9.5" r="3.3" fill={RED} />
      <path d="M17.8 9 L21 10 L17.8 11Z" fill="#c9962b" />
      <circle cx="16.1" cy="8.9" r="0.75" fill={FACE} />
      <path d="M13.5 6.6 Q14.5 3.5 16.5 4.8" stroke={GREEN} strokeWidth="1" fill="none" />
    </g>
  )
}

export function tileLabel(t: number, red?: boolean) {
  if (t >= 27) return HONOR_NAMES[t - 27]
  return `${red ? '赤' : ''}${(t % 9) + 1}${SUIT_NAMES[suitOf(t)]}`
}

// 例示用: "123m55z" 形式の文字列を並べる（0 は赤5）
export function TileRow({ code, size = 'xs', className }: { code: string; size?: TileSize; className?: string }) {
  const tiles: { t: number; red: boolean; gap: boolean }[] = []
  let buf: string[] = []
  for (const ch of code) {
    if (ch === ' ') {
      if (tiles.length) tiles[tiles.length - 1].gap = true
      continue
    }
    if ('mpsz'.includes(ch)) {
      const base = { m: 0, p: 9, s: 18, z: 27 }[ch as 'm']
      buf.forEach((d) => tiles.push({ t: d === '0' ? base + 4 : base + Number(d) - 1, red: d === '0', gap: false }))
      buf = []
    } else buf.push(ch)
  }
  return (
    <span className={cn('inline-flex flex-wrap items-end gap-[2px]', className)}>
      {tiles.map((x, i) => (
        <Tile key={i} t={x.t} red={x.red} size={size} className={x.gap ? 'mr-[6px]' : undefined} />
      ))}
    </span>
  )
}
