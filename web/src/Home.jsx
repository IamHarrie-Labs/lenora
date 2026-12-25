import { useEffect, useRef, useState } from 'react'
import { isLive, isTest } from './network.js'
import recorded from './recorded.json'
import { Stage } from './Stage.jsx'
import { TxLink, usd } from './ui.jsx'

const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** True once `ref` has been on screen; `now` follows it in and out. */
function useSeen(ref, margin = '-25%') {
  const [seen, set] = useState({ now: false, ever: false })
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => set((s) => ({ now: e.isIntersecting, ever: s.ever || e.isIntersecting })), { rootMargin: `${margin} 0px` })
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  return seen
}

// ---- The film: one shell tells the whole story ----

const SCENES = [
  ['Borrow, and it closes.', 'Your shares lock in your own wallet and the dollars arrive. One signature does both.'],
  ['Repay, and it opens.', 'Everything unlocks the moment you repay. Nobody can stand in the way.'],
  ['Don’t, and it moves on.', 'A buyer takes the shares at the price you agreed on day one. The lender is paid, and what’s left is yours.'],
]
const WIDE = [{ sx: 0.2, sy: 0.02, dist: 1.02 }, { sx: 0.2, sy: 0.07, dist: 1.08 }, { sx: 0.12, sy: 0.05, dist: 1.22 }]
const TALL = [{ sx: 0, sy: 0.12, dist: 0.86 }, { sx: 0, sy: 0.17, dist: 0.9 }, { sx: -0.12, sy: 0.15, dist: 1.12 }]

// The open shell fills this much of the canvas height at distance 1, and its middle sits this far below centre.
const FILLS = 0.625, DROP = -0.068

/** Size the opening shell to the room between the buttons and the strip. */
function fit(film, canvas) {
  const box = canvas.getBoundingClientRect()
  const from = film.querySelector('.actions').getBoundingClientRect().bottom - film.getBoundingClientRect().top
  const to = film.querySelector('.strip').offsetTop
  const room = (to - from) / box.height, wide = Math.max(1, 1.25 / (box.width / box.height))
  const dist = Math.max(FILLS / (room * 0.84) / wide, 0.86)
  return { sx: 0, sy: (from + to) / 2 / box.height - 0.5 - DROP / (dist * wide), dist }
}

function Film() {
  const film = useRef(null), place = useRef(0), intro = useRef(null)
  const poseAt = ({ POSES, between }, canvas) => {
    const box = film.current.getBoundingClientRect()
    const goal = clamp(-box.top / (box.height / 4), 0, 3)
    place.current += (goal - place.current) * (calm() ? 1 : 0.14)
    const p = place.current, i = Math.min(2, Math.floor(p)), t = clamp((p - i - 0.2) / 0.6, 0, 1)
    const spots = [fit(film.current, canvas), ...(canvas.clientWidth > 860 ? WIDE : TALL)]
    const poses = [POSES.open, POSES.shut, POSES.free, POSES.gone].map((pose, n) => ({ ...pose, ...spots[n] }))
    const now = between(poses[i], poses[i + 1], t)
    // The shell opens as the page does.
    intro.current ??= performance.now()
    const opening = calm() ? 1 : clamp((performance.now() - intro.current - 250) / 1700, 0, 1)
    if (opening < 1) now.open *= 1 - (1 - opening) ** 3
    return now
  }
  return (
    <section className="film" ref={film}>
      <div className="reel"><Stage poseAt={poseAt} /></div>
      <div className="scene hero">
        <h1>Borrow without letting go.</h1>
        <p>Get dollars against your fund while the shares stay in your wallet.</p>
        <p className="actions"><a className="button" href="/app">Open the app</a><a className="button plain" href="/proof">See the proof</a></p>
        <Strip />
      </div>
      {SCENES.map(([title, text]) => <div className="scene" key={title}><div><h2>{title}</h2><p>{text}</p></div></div>)}
    </section>
  )
}

const FACTS = [
  ['Interest', 'Fixed'], ['Signatures to borrow', 'One'], ['Margin calls', 'None'], ['Price feeds', 'None'],
  ['Your shares', 'In your wallet'], ['Buyer’s cash', 'Locked first'], ['Admin keys', 'None'], ['Built on', 'Stellar'],
]

/** A strip that moves by itself and waits while you point at it. */
function Strip() {
  const [figures, setFigures] = useState([])
  useEffect(() => {
    // Market totals join the strip when they are real money.
    if (!isLive || isTest) return
    const sum = (list) => usd(list.reduce((n, x) => n + x.cash, 0n))
    import('./market.js').then((m) => m.readMarket()).then((m) => setFigures([
      ['Ready to borrow', sum(m.offers)], ['Locked by buyers', sum(m.bids)], ['Loans opened', m.loans.length],
    ]), () => {})
  }, [])
  const row = (hidden) => <dl aria-hidden={hidden || undefined}>{[...figures, ...FACTS].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  return <div className="strip"><div>{row(false)}{row(true)}</div></div>
}

// ---- The same loan with and without Lenora ----

function Count({ to, run }) {
  const [n, set] = useState(0)
  useEffect(() => {
    if (!run) return
    if (calm()) { set(to); return }
    let frame
    const from = performance.now()
    const tick = (now) => { const t = clamp((now - from) / 1400, 0, 1); set(to * (1 - (1 - t) ** 4)); if (t < 1) frame = requestAnimationFrame(tick) }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [run, to])
  return <><span aria-hidden="true">${n.toFixed(2)}</span><span className="sr">${to.toFixed(2)}</span></>
}

function Versus() {
  const ref = useRef(null), { ever } = useSeen(ref)
  const { ordinary, lenora } = recorded
  return (
    <section className="versus" id="compare" ref={ref}>
      <h2>A borrower disappears.<br />What does the lender get?</h2>
      <div className="duel">
        <article><h3>Ordinary loan</h3><p className="huge">$0</p><p>The fund won’t release shares to a lender it hasn’t approved. <TxLink test hash={ordinary.closeHash}>See it refuse</TxLink></p></article>
        <article><h3>Lenora</h3><p className="huge"><Count to={Number(lenora.paid) / 1e7} run={ever} /></p><p>All of it, with interest, on a $250 loan. <TxLink test hash={lenora.paidHash}>See it pay</TxLink></p></article>
      </div>
    </section>
  )
}

// ---- The loan slip ----

const SLIPS = [
  { who: 'Borrow', href: '/app', line: 'Cash today, without selling.', cta: 'Borrow',
    rows: [['Shares you lock', '600'], ['You borrow', '$550.00'], ['Buyer’s fee', '$2.94']], key: ['You receive', '$547.06'], after: ['You repay', '$555.50'] },
  { who: 'Lend', href: '/app/lend', line: 'Fixed interest, backed by cash that’s already locked.', cta: 'Lend',
    rows: [['You lend', '$550.00'], ['Interest', '1%'], ['Cash behind you', '$588.00']], key: ['You get back', '$555.50'], after: ['You earn', '$5.50'] },
  { who: 'Buy', href: '/app/back', line: 'Name your price. Get paid for the promise.', cta: 'Buy',
    rows: [['Cash you lock', '$588.00'], ['Your price', '$0.98 a share'], ['Shares covered', '600']], key: ['Your fee', '$2.94'], after: ['If they repay', 'Your cash is freed'] },
]
const HOLD = 5200

function Slips() {
  const ref = useRef(null), { now, ever } = useSeen(ref)
  const [at, setAt] = useState(0), [held, setHeld] = useState(false)
  const moving = now && !held
  useEffect(() => {
    if (!moving || calm()) return
    const t = setTimeout(() => setAt((at + 1) % SLIPS.length), HOLD)
    return () => clearTimeout(t)
  }, [at, moving])
  const slip = SLIPS[at]
  return (
    <section className="slips" id="who" ref={ref} onPointerLeave={() => setHeld(false)}>
      <div>
        <h2>One loan.<br />Everyone knows their number.</h2>
        <ul onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHeld(true) }}>
          {SLIPS.map((s, i) => (
            <li key={s.who} className={i === at ? 'on' : ''} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setAt(i) }}>
              <button type="button" aria-pressed={i === at} onFocus={() => setAt(i)} onClick={() => { setAt(i); setHeld(true) }}><b>{s.who}</b><span>{s.line}</span></button>
              {i === at && moving && <i style={{ animationDuration: `${HOLD}ms` }} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      </div>
      <div className="printer">
        <div className="slot" />
        <div className="feed">{ever && (
          <article className="slip" key={at}>
            <img src="/icon.svg" alt="" width="34" height="34" />
            <h3>{slip.who}</h3>
            <dl>
              {slip.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              <div className="key"><dt>{slip.key[0]}</dt><dd>{slip.key[1]}
                <svg viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M168 13C120-2 42 2 15 26-8 50 40 76 104 75c62-1 96-24 86-46C180 9 118 3 66 11" /></svg></dd></div>
              <div><dt>{slip.after[0]}</dt><dd>{slip.after[1]}</dd></div>
            </dl>
            <p>Example: 30 days at 1%</p>
          </article>
        )}</div>
      </div>
    </section>
  )
}

export default function Home() {
  return (
    <>
      <Film />
      <Versus />
      <Slips />
      <section className="finish">
        <h2>Keep the fund.<br />Take the cash.</h2>
        <a className="button light" href="/app">Open the app</a>
      </section>
    </>
  )
}
