import { useEffect, useMemo, useRef, useState } from 'react'
import { ONE } from './lenora.js'
import { isLive, network } from './network.js'
import recorded from './recorded.json'
import { Stage } from './Stage.jsx'
import { buyers, lengths, mostFor, priceUp } from './terms.js'
import { day, percent, Rows, term, TxLink, usd } from './ui.jsx'

const clamp = (n, a, b) => Math.min(b, Math.max(a, n))

const SCENES = [
  {
    title: 'Borrow, and it closes.',
    text: 'Your shares lock where they are, in your own wallet. The dollars arrive in the same transaction. One signature does both.',
    facts: [['Locked in your wallet', '600 shares'], ['You receive', '$547.06']],
  },
  {
    title: 'Repay, and it opens.',
    text: 'Pay what you owe before the deadline and every share unlocks at once. The lender can’t block it. Neither can the buyer.',
    facts: [['You repay', '$555.50'], ['Unlocked', '600 shares']],
  },
  {
    title: 'Or don’t, and it moves on.',
    text: 'An approved buyer takes the shares at the price fixed on day one. Their cash was locked before you borrowed, so the lender is paid from it and you keep the rest.',
    facts: [['Lender receives', '$555.50'], ['You keep', '$32.50, plus what you borrowed']],
  },
]

function Film() {
  const film = useRef(null), smooth = useRef(0)
  const poseAt = ({ POSES, between }, canvas) => {
    const box = film.current.getBoundingClientRect(), scene = box.height / 4
    const goal = clamp(-box.top / scene, 0, 3)
    smooth.current += (goal - smooth.current) * (matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0.14)
    const p = smooth.current, i = Math.min(2, Math.floor(p)), t = clamp((p - i - 0.22) / 0.56, 0, 1)
    const wide = canvas.clientWidth > 860
    const place = wide
      ? [{ sx: 0.17, sy: 0.17, dist: 0.8 }, { sx: 0.19, sy: 0.02, dist: 0.86 }, { sx: 0.19, sy: 0.06, dist: 0.88 }, { sx: 0.1, sy: 0.04, dist: 1.04 }]
      : [{ sx: 0, sy: 0.28, dist: 0.78 }, { sx: 0, sy: 0.22, dist: 0.74 }, { sx: 0, sy: 0.25, dist: 0.78 }, { sx: -0.1, sy: 0.22, dist: 1 }]
    const poses = [POSES.open, POSES.shut, POSES.free, POSES.gone].map((pose, n) => ({ ...pose, ...place[n] }))
    return between(poses[i], poses[i + 1], t)
  }
  return (
    <section className="film" ref={film}>
      <div className="reel"><Stage poseAt={poseAt} /></div>
      <div className="scene hero">
        <h1>Borrow without letting go.</h1>
        <div>
          <p>Lenora lends dollars against tokenized funds. Your shares never leave your wallet unless you miss the deadline.</p>
          <p className="actions"><a className="button" href="/app">Open the app</a><a className="button plain" href="/proof">See the proof</a></p>
        </div>
      </div>
      {SCENES.map((s) => (
        <div className="scene" key={s.title}>
          <div><h2>{s.title}</h2><p>{s.text}</p><dl className="pair">{s.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
        </div>
      ))}
    </section>
  )
}

function useMarket() {
  const [market, set] = useState(null)
  useEffect(() => {
    if (!isLive) return
    let on = true
    import('./market.js').then((m) => m.readMarket()).then((m) => on && set(m), () => on && set({ failed: true }))
    return () => { on = false }
  }, [])
  return market
}

function Live({ market }) {
  const sum = (list) => list.reduce((n, x) => n + x.cash, 0n)
  const ready = market && !market.failed
  const wait = market?.failed ? 'Unavailable' : <i className="wait">Reading</i>
  return (
    <section className="live" aria-label={`Lenora on Stellar ${network.label}`}>
      <dl>
        <div><dt>Ready to borrow</dt><dd>{ready ? usd(sum(market.offers)) : wait}</dd></div>
        <div><dt>Locked by buyers</dt><dd>{ready ? usd(sum(market.bids)) : wait}</dd></div>
        <div><dt>Loans opened</dt><dd>{ready ? market.loans.length : wait}</dd></div>
        <div><dt>Price feeds used</dt><dd>None</dd></div>
      </dl>
      <p>{network.label} figures, read from the ledger as you opened this page.{network.label === 'Testnet' && ' No real money.'}</p>
    </section>
  )
}

const SAMPLE = [
  { term_secs: 604_800n, interest_bps: 15, cash: 100_000n * ONE },
  { term_secs: 2_592_000n, interest_bps: 55, cash: 100_000n * ONE },
]

function TermSheet({ market }) {
  const live = market && !market.failed
  const options = useMemo(() => { const l = live ? lengths(market.offers).filter((o) => o.term_secs >= 86_400n) : []; return l.length ? l : SAMPLE }, [live, market])
  const bid = (live && buyers(market.bids)[0]) || { price: 9_800_000n, fee_bps: 50, cash: 100_000n * ONE }
  const [held, setHeld] = useState(25_000), [pick, setPick] = useState(0), [now] = useState(Date.now)
  const offer = options[Math.min(pick, options.length - 1)]
  const shares = BigInt(held) * ONE
  const principal = (mostFor(shares, offer, bid) * 9n) / 10n / ONE * ONE
  const q = priceUp(shares, principal, offer, bid)
  return (
    <section className="sheet-section" id="terms">
      <div>
        <h2>Every number, before you sign.</h2>
        <p>Rates, fees and the default price are fixed when the loan opens. Nothing floats, and no price feed can trigger a sale while you sleep.</p>
        <label className="slider">Fund shares you lock <output>{held.toLocaleString('en-US')}</output>
          <input type="range" min="1000" max="100000" step="1000" value={held} onChange={(e) => setHeld(Number(e.target.value))} style={{ '--at': `${(held - 1000) / 990}%` }} />
        </label>
        <div className="switch" role="group" aria-label="Loan length">{options.map((o, i) => <button key={i} type="button" aria-pressed={o === offer} onClick={() => setPick(i)}>{term(o.term_secs)}</button>)}</div>
      </div>
      <article className="sheet">
        <h3>Loan terms <small>{live ? `Live ${network.label.toLowerCase()} rates` : 'Example rates'}</small></h3>
        <p className="sum"><span>You receive</span>{usd(q.received)}</p>
        <Rows items={[
          ['You borrow', usd(principal)],
          [`Buyer’s fee, ${percent(bid.fee_bps)}`, usd(q.fee)],
          [`Interest for ${term(offer.term_secs)}, ${percent(offer.interest_bps)}`, usd(q.due - principal)],
          [`You repay by ${day(now + Number(offer.term_secs) * 1000)}`, usd(q.due), true],
        ]} />
        <h4>If you don’t repay</h4>
        <Rows items={[
          ['The buyer pays, per share', usd(bid.price)],
          ['The lender is repaid', usd(q.due)],
          ['You keep, on top of the loan', usd(q.surplus)],
        ]} />
      </article>
    </section>
  )
}

function Versus() {
  const { ordinary, lenora } = recorded
  return (
    <section className="versus" id="compare">
      <h2>Same loan. Same missed deadline.</h2>
      <p>Two loans of $250 against 300 shares of a restricted fund. The lender isn’t approved to hold it, and the borrower never repays.</p>
      <div className="duel">
        <article><h3>An ordinary loan</h3><p className="huge">$0</p>
          <p>The fund refuses to send the lender the shares. They’re stuck in the loan contract. <TxLink test hash={ordinary.closeHash}>See the refusal</TxLink></p></article>
        <article><h3>Lenora</h3><p className="huge">{usd(lenora.paid)}</p>
          <p>The approved buyer gets the shares, and the buyer’s cash pays the lender in full. <TxLink test hash={lenora.paidHash}>See the payment</TxLink></p></article>
      </div>
      <p className="small">Both loans ran on Stellar testnet on {day(recorded.at)}. The ordinary loan is our own small contract, built for this comparison. <a href="/proof">Run both yourself</a></p>
    </section>
  )
}

const SEATS = [
  ['Borrowers', 'Raise cash without selling', 'Shares stay in your wallet, still yours, with everything you didn’t pledge free to move.', 'Miss the deadline and the buyer takes the pledged shares.', '/app'],
  ['Lenders', 'Earn fixed interest', 'You never hold the fund, so you need no approval from its issuer. The buyer’s cash is locked before yours goes out.', 'If the issuer seizes pledged shares, the loss is yours.', '/app/lend'],
  ['Buyers', 'Get paid to stand by', 'Collect a fee on every loan you back. If the borrower defaults, you get the shares at the price you named.', 'You must buy at that price, even if the fund is worth less by then.', '/app/back'],
]

function Seats() {
  return (
    <section className="seats" id="who">
      <h2>Three people. One transaction holds them to it.</h2>
      <div role="table" aria-label="Who Lenora is for">
        <div role="row" className="head"><span role="columnheader">Who</span><span role="columnheader">What you get</span><span role="columnheader">What you risk</span></div>
        {SEATS.map(([who, title, gain, risk, href]) => (
          <div role="row" key={who}>
            <h3 role="cell"><a href={href}>{who}</a></h3>
            <div role="cell"><b>{title}</b><p>{gain}</p></div>
            <p role="cell">{risk}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function Issuers() {
  return (
    <section className="issuers">
      <h2>For fund issuers, a small permission.</h2>
      <div>
        <p>Lenora works with regulated funds whose token can lock shares in place. You add one narrow role, called <code>lien</code>. Our test fund shows how.</p>
        <ul>
          <li>It can lock only the shares a holder signed over for a loan</li>
          <li>It can deliver pledged shares, only to a buyer you approved</li>
          <li>It can’t create shares, or touch any that weren’t pledged</li>
          <li>You can withdraw it at any time, and open loans can still be repaid</li>
        </ul>
        <p><a href="/risks">Read the risks</a></p>
      </div>
    </section>
  )
}

export default function Home() {
  const market = useMarket()
  return (
    <>
      <Film />
      {isLive && <Live market={market} />}
      <Versus />
      <TermSheet market={market} />
      <Seats />
      <Issuers />
      <section className="finish">
        <h2>Keep the fund. Take the cash.</h2>
        <a className="button light" href="/app">Open the app</a>
      </section>
    </>
  )
}
