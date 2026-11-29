import { TileRow } from './Tile'
import { fmt } from './bits'
import { paymentOf, scoreFromHanFu } from '@/lib/mahjong'
import type { Rules } from '@/lib/mahjong'
import { cn } from '@/lib/utils'

interface YakuInfo {
  name: string
  kana: string
  han: string // 門前 / 鳴き
  desc: string
  ex?: string
}

const YAKU: { group: string; note?: string; items: YakuInfo[] }[] = [
  {
    group: '1翻',
    items: [
      { name: '立直', kana: 'リーチ', han: '1 / 鳴くと不可', desc: '鳴かずにテンパイしたとき、1,000点を出して宣言する。' },
      { name: '一発', kana: 'イッパツ', han: '1 / 鳴くと不可', desc: 'リーチしてから1巡以内に、誰も鳴かずに和了る。' },
      { name: '門前清自摸和', kana: 'メンゼンツモ', han: '1 / 鳴くと不可', desc: '鳴かずに、自分で引いた牌で和了る。' },
      { name: '断幺九', kana: 'タンヤオ', han: '1 / 1', desc: '2〜8の数牌だけで作る。字牌と1・9を使わない。', ex: '234m 567p 345s 678s 22p' },
      { name: '平和', kana: 'ピンフ', han: '1 / 鳴くと不可', desc: '面子が全部順子、雀頭が役牌でない、両面待ち。符がつかない手。', ex: '123m 456p 789s 34s 55m' },
      { name: '一盃口', kana: 'イーペーコー', han: '1 / 鳴くと不可', desc: '同じ順子を2つ作る。', ex: '223344m' },
      { name: '役牌', kana: 'ヤクハイ', han: '1 / 1', desc: '白・發・中、場風、自風のどれかを3枚そろえる。重なれば2翻。', ex: '555z' },
      { name: '嶺上開花', kana: 'リンシャンカイホウ', han: '1 / 1', desc: '槓をして補充した牌で和了る。' },
      { name: '槍槓', kana: 'チャンカン', han: '1 / 1', desc: '他の人がポンに1枚足して槓した牌でロンする。' },
      { name: '海底摸月・河底撈魚', kana: 'ハイテイ・ホウテイ', han: '1 / 1', desc: '山の最後の牌でツモ、または最後の捨て牌でロンする。' },
    ],
  },
  {
    group: '2翻',
    note: '（ ）は鳴いたときの翻数',
    items: [
      { name: 'ダブル立直', kana: 'ダブルリーチ', han: '2 / 鳴くと不可', desc: '最初の捨て牌でリーチする。' },
      { name: '七対子', kana: 'チートイツ', han: '2 / 鳴くと不可', desc: '違う対子を7つそろえる。いつも25符。', ex: '11m 33m 55p 77p 22s 99s 44z' },
      { name: '三色同順', kana: 'サンショクドウジュン', han: '2（1）', desc: '萬・筒・索で同じ数の順子を作る。', ex: '345m 345p 345s' },
      { name: '一気通貫', kana: 'イッツー', han: '2（1）', desc: '同じ種類で123・456・789をそろえる。', ex: '123456789p' },
      { name: '混全帯幺九', kana: 'チャンタ', han: '2（1）', desc: 'すべての面子と雀頭に、1・9か字牌が入る。', ex: '123m 789p 111z 99s' },
      { name: '対々和', kana: 'トイトイ', han: '2 / 2', desc: '面子を全部刻子（同じ牌3枚）にする。', ex: '222m 555p 888s 666z' },
      { name: '三暗刻', kana: 'サンアンコウ', han: '2 / 2', desc: '自分で引いてそろえた刻子を3つ作る。' },
      { name: '三色同刻', kana: 'サンショクドウコー', han: '2 / 2', desc: '萬・筒・索で同じ数の刻子を作る。', ex: '333m 333p 333s' },
      { name: '三槓子', kana: 'サンカンツ', han: '2 / 2', desc: '槓を3回する。' },
      { name: '小三元', kana: 'ショウサンゲン', han: '2 / 2', desc: '白・發・中のうち2つを刻子、1つを雀頭にする。役牌2翻も付く。', ex: '555z 666z 77z' },
      { name: '混老頭', kana: 'ホンロウトウ', han: '2 / 2', desc: '1・9と字牌だけで作る。', ex: '111m 999p 222z 11s' },
    ],
  },
  {
    group: '3翻以上',
    items: [
      { name: '二盃口', kana: 'リャンペーコー', han: '3 / 鳴くと不可', desc: '一盃口を2つ作る。', ex: '223344m 667788p' },
      { name: '純全帯幺九', kana: 'ジュンチャン', han: '3（2）', desc: 'チャンタの字牌なし版。全部に1か9が入る。', ex: '123m 789m 111p 99s' },
      { name: '混一色', kana: 'ホンイツ', han: '3（2）', desc: '1種類の数牌と字牌だけで作る。', ex: '123345789s 55z 11z' },
      { name: '清一色', kana: 'チンイツ', han: '6（5）', desc: '1種類の数牌だけで作る。', ex: '1123456778999m' },
    ],
  },
  {
    group: '役満',
    note: '8,000点の6倍（親）・4倍（子）。ダブル役満はその2倍',
    items: [
      { name: '国士無双', kana: 'コクシムソウ', han: '役満', desc: '1・9と字牌を全部1枚ずつと、どれか1枚。13面待ちはダブル役満。', ex: '19m 19p 19s 12345677z' },
      { name: '四暗刻', kana: 'スーアンコウ', han: '役満', desc: '鳴かずに刻子を4つ。ロンで完成すると三暗刻。単騎待ちはダブル役満。' },
      { name: '大三元', kana: 'ダイサンゲン', han: '役満', desc: '白・發・中を全部刻子にする。', ex: '555z 666z 777z' },
      { name: '字一色', kana: 'ツーイーソー', han: '役満', desc: '字牌だけで作る。' },
      { name: '緑一色', kana: 'リューイーソー', han: '役満', desc: '2・3・4・6・8索と發だけで作る。', ex: '234s 666s 888s 666z 22s' },
      { name: '清老頭', kana: 'チンロウトウ', han: '役満', desc: '1と9の数牌だけで作る。' },
      { name: '小四喜・大四喜', kana: 'ショウスーシー・ダイスーシー', han: '役満', desc: '東南西北のうち3つを刻子＋1つを雀頭（小）、4つとも刻子（大・ダブル役満）。' },
      { name: '四槓子', kana: 'スーカンツ', han: '役満', desc: '槓を4回する。' },
      { name: '九蓮宝燈', kana: 'チューレンポウトウ', han: '役満', desc: '1種類で1112345678999＋どれか1枚。9面待ちは純正でダブル役満。', ex: '1112345678999p' },
      { name: '天和・地和', kana: 'テンホー・チーホー', han: '役満', desc: '親は配牌で、子は最初のツモで和了る。' },
    ],
  },
]

const SECTIONS = [
  { id: 'yaku', label: '役一覧' },
  { id: 'how', label: '点数の出し方' },
  { id: 'fu', label: '符の数え方' },
  { id: 'table', label: '点数早見表' },
  { id: 'special', label: '特別なケース' },
]

export function Hints({ rules }: { rules: Rules }) {
  return (
    <div className="mx-auto flex w-full max-w-[1100px] gap-12 px-8 py-10">
      <nav className="sticky top-24 hidden h-fit w-40 shrink-0 lg:block" aria-label="ヒントの目次">
        <ul className="space-y-0.5">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="block rounded px-2 py-1.5 text-sm text-sub hover:bg-wash hover:text-ink">
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <article className="flex min-w-0 flex-1 flex-col gap-16">
        <section id="yaku" className="scroll-mt-24">
          <h2 className="font-tile text-[28px] font-extrabold">役一覧</h2>
          <p className="mt-3 max-w-[64ch] text-[15px] leading-[1.9] text-sub">
            和了るには、ドラ以外の役が1つ以上必要です。「鳴くと不可」の役は、チー・ポン・明槓をすると付きません。
          </p>
          <div className="mt-8 space-y-10">
            {YAKU.map((g) => (
              <div key={g.group}>
                <div className="flex items-baseline gap-3 border-b border-line pb-2">
                  <h3 className="text-base font-bold">{g.group}</h3>
                  {g.note && <span className="text-xs text-sub">{g.note}</span>}
                </div>
                <dl className="divide-y divide-line">
                  {g.items.map((y) => (
                    <div key={y.name} className="grid gap-x-6 gap-y-1.5 py-3.5 md:grid-cols-[200px_1fr_auto]">
                      <dt>
                        <span className="text-[15px] font-bold">{y.name}</span>
                        <span className="ml-2 text-xs text-sub">{y.kana}</span>
                      </dt>
                      <dd className="space-y-2 text-sm leading-relaxed">
                        <p>{y.desc}</p>
                        {y.ex && <TileRow code={y.ex} size="sm" />}
                      </dd>
                      <dd className="num text-sm text-sub md:text-right">{y.han}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>

        <section id="how" className="scroll-mt-24">
          <h2 className="font-tile text-[28px] font-extrabold">点数の出し方</h2>
          <ol className="mt-6 max-w-[64ch] space-y-5 text-[15px] leading-[1.9]">
            {[
              ['翻を数える', '成り立っている役の翻を足し、ドラ・赤ドラ・裏ドラの枚数を足します。'],
              ['符を数える', '手の形と和了り方で決まる点です。基本の20符に加えて、待ちや刻子で増えます。下の「符の数え方」を見てください。'],
              ['表で点数を引く', '翻と符の組み合わせを早見表で引きます。5翻以上は符に関係なく満貫・跳満…と決まります。'],
              ['支払いを決める', 'ロンは振り込んだ人が全額。ツモは親が和了れば子3人が等分、子が和了れば親が多め（約2倍）に払います。'],
              ['本場と供託を足す', '1本場ごとにロンは300点、ツモは1人100点ずつ増えます。場にあるリーチ棒は和了った人がもらいます。'],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="num mt-[3px] flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-wash text-xs font-bold">{i + 1}</span>
                <div>
                  <p className="font-bold">{t}</p>
                  <p className="text-sub">{d}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-8 max-w-[640px] overflow-hidden rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="bg-wash text-left text-xs text-sub">
                <tr>
                  <th className="px-4 py-2 font-normal">名前</th>
                  <th className="px-4 py-2 font-normal">翻</th>
                  <th className="px-4 py-2 text-right font-normal">子</th>
                  <th className="px-4 py-2 text-right font-normal">親</th>
                </tr>
              </thead>
              <tbody className="num divide-y divide-line">
                {[
                  ['満貫', '5翻（4翻40符・3翻70符以上も）', 8000],
                  ['跳満', '6〜7翻', 12000],
                  ['倍満', '8〜10翻', 16000],
                  ['三倍満', '11〜12翻', 24000],
                  [rules.kazoe ? '数え役満' : '三倍満', '13翻以上', rules.kazoe ? 32000 : 24000],
                  ['役満', '役満の役', 32000],
                ].map(([n, h, p]) => (
                  <tr key={n as string + h}>
                    <td className="px-4 py-2 font-bold">{n}</td>
                    <td className="px-4 py-2 text-sub">{h}</td>
                    <td className="px-4 py-2 text-right">{fmt(p as number)}</td>
                    <td className="px-4 py-2 text-right">{fmt(((p as number) * 3) / 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="fu" className="scroll-mt-24">
          <h2 className="font-tile text-[28px] font-extrabold">符の数え方</h2>
          <p className="mt-3 max-w-[64ch] text-[15px] leading-[1.9] text-sub">
            全部足して、1の位を切り上げます（例：32符→40符）。平和のツモは20符、七対子は25符で固定です。鳴いた手で20符になったときは30符にします。
          </p>
          <div className="mt-6 grid max-w-[760px] gap-6 md:grid-cols-2">
            <FuTable
              title="基本"
              rows={[
                ['副底（必ず付く）', '20符'],
                ['鳴かずにロン', '10符'],
                ['ツモ（平和以外）', '2符'],
                ['嵌張・辺張・単騎待ち', '2符'],
                ['役牌の雀頭', '2符'],
                ['場風と自風が同じ風の雀頭', `${rules.renpuFu}符`],
              ]}
            />
            <FuTable
              title="面子"
              head={['', '2〜8', '1・9・字牌']}
              rows={[
                ['明刻（ポン）', '2符', '4符'],
                ['暗刻', '4符', '8符'],
                ['明槓', '8符', '16符'],
                ['暗槓', '16符', '32符'],
                ['順子', '0符', '0符'],
              ]}
            />
          </div>
          <p className="mt-4 max-w-[64ch] text-sm leading-relaxed text-sub">
            シャンポン待ちをロンで完成させた刻子は、明刻として数えます。
          </p>
        </section>

        <section id="special" className="scroll-mt-24 order-last">
          <h2 className="font-tile text-[28px] font-extrabold">特別なケース</h2>
          <dl className="mt-6 max-w-[64ch] space-y-5 text-[15px] leading-[1.9]">
            {[
              [
                'ダブロン',
                '1枚の捨て牌で2人が同時にロンすること。振り込んだ人が2人それぞれに払います。本場と供託のリーチ棒は、振り込んだ人の次の番に近い人（頭ハネ）がもらいます。3人同時なら流局（三家和）です。',
              ],
              [
                '責任払い（パオ）',
                '大三元・大四喜・四槓子が確定する牌を鳴かせた人が、責任を負うルールです。ツモなら責任者が全額、ほかの人からロンなら振り込んだ人と半分ずつ払います。',
              ],
              [
                '流し満貫',
                '捨て牌がすべて1・9・字牌で、1枚も鳴かれずに流局したときの特別な役。満貫をツモしたのと同じ点数をもらいます。',
              ],
              [
                '三人麻雀（三麻）',
                '2〜8萬を抜いた108枚で、3人で遊びます。チーはできません。北は手から抜いて「抜きドラ」にでき、1枚で1翻です（役にはなりません）。ドラ表示牌が1萬ならドラは9萬です。ツモの点数は4人のときと同じ表を使い、いない北家の分はだれも払いません（ツモ損）。ノーテン罰符は場に2,000点です。',
              ],
            ].map(([t, d]) => (
              <div key={t}>
                <dt className="font-bold">{t}</dt>
                <dd className="text-sub">{d}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="table" className="scroll-mt-24">
          <h2 className="font-tile text-[28px] font-extrabold">点数早見表</h2>
          <p className="mt-3 text-[15px] leading-[1.9] text-sub">
            ロンの点数です。（ ）はツモのとき、子は「子の支払い / 親の支払い」、親は「1人あたり」。
          </p>
          <div className="mt-6 grid gap-8 xl:grid-cols-2">
            <QuickTable dealer={false} rules={rules} />
            <QuickTable dealer rules={rules} />
          </div>
        </section>
      </article>
    </div>
  )
}

function FuTable({ title, head, rows }: { title: string; head?: string[]; rows: string[][] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <p className="bg-wash px-4 py-2 text-xs font-bold text-sub">{title}</p>
      <table className="w-full text-sm">
        {head && (
          <thead className="text-xs text-sub">
            <tr>
              {head.map((h, i) => (
                <th key={i} className={cn('px-4 pb-1 pt-2 font-normal', i > 0 ? 'text-right' : 'text-left')}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((c, i) => (
                <td key={i} className={cn('num px-4 py-2', i > 0 && 'text-right')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const FUS = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110]

function QuickTable({ dealer, rules }: { dealer: boolean; rules: Rules }) {
  return (
    <div>
      <h3 className="mb-2 text-base font-bold">{dealer ? '親' : '子'}</h3>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="num w-full text-[13px]">
          <thead className="bg-wash text-xs text-sub">
            <tr>
              <th className="px-3 py-2 text-left font-normal">符</th>
              {[1, 2, 3, 4].map((h) => (
                <th key={h} className="px-3 py-2 text-right font-normal">
                  {h}翻
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {FUS.map((fu) => (
              <tr key={fu}>
                <td className="px-3 py-1.5 text-sub">{fu}</td>
                {[1, 2, 3, 4].map((han) => (
                  <td key={han} className="px-3 py-1.5 text-right">
                    <Cell fu={fu} han={han} dealer={dealer} rules={rules} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Cell({ fu, han, dealer, rules }: { fu: number; han: number; dealer: boolean; rules: Rules }) {
  // 存在しない組み合わせ: 20符のロン、20符1翻、25符1翻
  const ronOK = fu !== 20 && !(fu === 25 && han === 1)
  const tsumoOK = !(han === 1 && (fu === 20 || fu === 25)) && !(fu === 25 && han === 2)
  if (!ronOK && !tsumoOK) return <span className="text-[#cfcbc2]">—</span>
  const { base, limit } = scoreFromHanFu(han, fu, 0, dealer, false, rules)
  const ron = paymentOf(base, dealer, false).ron!
  const t = paymentOf(base, dealer, true)
  const tsumo = dealer ? fmt(t.childPays!) : `${fmt(t.childPays!)}/${fmt(t.dealerPays!)}`
  return (
    <span className={cn(limit && 'text-felt')}>
      {ronOK ? fmt(ron) : '—'}
      {tsumoOK && <span className="block text-[11px] text-sub">（{tsumo}）</span>}
    </span>
  )
}
