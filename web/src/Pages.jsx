import { useState } from 'react'
import { contractUrl } from './chain.js'
import { ids } from './lenora.js'
import { isTest } from './network.js'
import recorded from './recorded.json'
import { explain } from './terms.js'
import { day, TxLink, units, usd } from './ui.jsx'

const CONTRACTS = [
  ['lenora', 'Lenora', 'Offers, bids and loans'],
  ['fund', 'Fund', 'A regulated fund token with share locking'],
  ['rules', 'Issuer rules', 'Who may hold the fund'],
  ['dollar', isTest ? 'Dollar' : 'USDC', 'What loans are paid in'],
  ['ordinary', 'Ordinary loan', 'Only for the comparison'],
]

function Compare() {
  const [result, setResult] = useState(recorded), [step, setStep] = useState(null), [error, setError] = useState(null)
  const go = async () => {
    setError(null); setStep('Starting')
    try { setResult({ ...(await (await import('./compare.js')).compareLoans(setStep)), mine: true }) } catch (e) { setError(explain(e)) }
    setStep(null)
  }
  const { ordinary, lenora } = result
  const col = (title, paid, steps) => (
    <article><h3>{title}</h3><p className="huge">{usd(paid)}</p><p>reached the lender</p>
      <ol>{steps.map(([t, hash]) => <li key={t}>{t}{hash && <TxLink test hash={hash}>View</TxLink>}</li>)}</ol></article>
  )
  return (
    <section className="versus light">
      <h2>The same missed loan, twice</h2>
      <p>{result.mine ? 'This is your own run. Every link is a transaction you just made.' : `Recorded on Stellar testnet, ${day(result.at)}.`}</p>
      <div className="duel">
        {col('An ordinary loan', ordinary.paid, [[`${units(ordinary.left)} shares left the borrower’s wallet`, ordinary.openHash], ['The lender tried to collect them. The fund refused', ordinary.closeHash], ['The shares are stuck in the contract']])}
        {col('Lenora', lenora.paid, [[`${units(lenora.kept)} shares locked in the borrower’s wallet`, lenora.openHash], [`The approved buyer got all ${units(lenora.delivered)}`, lenora.closeHash], ['The lender was paid from the buyer’s cash', lenora.paidHash]])}
      </div>
      {isTest && <p className="run"><button type="button" className="button" onClick={go} disabled={Boolean(step)}>{step ? 'Running' : 'Run both loans yourself'}</button><span role="status">{step ?? 'Takes about three minutes. No wallet needed.'}</span></p>}
      {error && <p className="note bad" role="alert">{error}</p>}
      <p className="small">The ordinary loan is a standard collateral contract we wrote for this comparison.</p>
    </section>
  )
}

export function Proof() {
  return (
    <main className="page" id="main">
      <h1>See for yourself.</h1>
      <p className="lead">Two real loans, both missed. Follow every step on Stellar’s public ledger, or run them again.</p>
      <Compare />
      <section className="contracts"><h2>Contracts</h2>
        <ul>{CONTRACTS.filter(([k]) => ids[k]).map(([k, name, what]) => <li key={k}><div><b>{name}</b><span>{what}</span></div><a href={contractUrl(ids[k])} target="_blank" rel="noreferrer"><code>{ids[k].slice(0, 8)}…{ids[k].slice(-8)}</code></a></li>)}</ul>
      </section>
    </main>
  )
}

const PROTECTS = [
  ['Your shares stay with you', 'They lock in your own wallet. The fund’s token records exactly what you signed for, so nothing else can be touched.'],
  ['The cash is there first', 'A loan opens only when a buyer has already locked enough to repay it in full.'],
  ['No surprise liquidations', 'Only the deadline decides. There is no price feed, so a bad hour in the market can’t sell your fund.'],
  ['Nobody can block you', 'Repaying always works. Not the lender, the buyer or Lenora can refuse it.'],
  ['No admin keys', 'The loan contract has no owner. Nobody can pause it, change your terms or reach your money.'],
]
const RULES = [
  ['The deadline is final', 'After it passes, the loan can’t be repaid and anyone can close it.'],
  ['A buyer’s price is a promise', 'If the borrower doesn’t repay, the buyer pays it, whatever the fund is worth that day.'],
  ['Buyers are approved', 'Only holders the fund’s issuer accepts can receive shares. If a buyer loses approval, the lender is still paid and the shares wait.'],
  ['The issuer keeps its legal powers', 'It can freeze a wallet or remove shares. If pledged shares are removed, the lender carries that loss.'],
]
const ISSUER = ['Lock only the shares a holder signed over', 'Deliver them only to a buyer you approved', 'Never create shares, or touch any that weren’t pledged', 'Be withdrawn whenever you like, and open loans can still be repaid']
const List = ({ items }) => <dl className="risks">{items.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>

export function Safety() {
  return (
    <main className="page" id="main">
      <h1>Protected by design.</h1>
      <p className="lead">The rules are in the contract, and they’re the same for everyone.</p>
      <List items={PROTECTS} />
      <h2>The rules of a loan</h2>
      <List items={RULES} />
      <h2>For fund issuers</h2>
      <p className="lead">Lenora needs one narrow role on your fund’s token, called <code>lien</code>. It can:</p>
      <ul className="plain">{ISSUER.map((t) => <li key={t}>{t}</li>)}</ul>
    </main>
  )
}

export function Missing() {
  return <main className="page narrow" id="main"><h1>There’s nothing here.</h1><p className="lead">The page may have moved.</p><a className="button" href="/">Go to the home page</a></main>
}
