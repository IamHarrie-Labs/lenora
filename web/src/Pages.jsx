import { useState } from 'react'
import { contractUrl } from './chain.js'
import { ids } from './lenora.js'
import { isTest, network } from './network.js'
import recorded from './recorded.json'
import { explain } from './terms.js'
import { day, TxLink, units, usd } from './ui.jsx'

const CONTRACTS = [
  ['lenora', 'Lenora', 'Offers, bids and loans'],
  ['fund', 'Test fund', 'A restricted fund token with share locking'],
  ['rules', 'Issuer rules', 'Who may hold the fund'],
  ['dollar', isTest ? 'Test dollar' : 'USDC', isTest ? 'Stands in for USDC' : 'Circle’s dollar on Stellar'],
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
      <p>{result.mine ? 'This is your own run. Every link is a transaction you just made.' : `Our run from ${day(result.at)}. Run your own and check every step.`}</p>
      <div className="duel">
        {col('An ordinary loan', ordinary.paid, [[`${units(ordinary.left)} shares left the borrower’s wallet`, ordinary.openHash], ['The lender tried to collect them. The fund refused', ordinary.closeHash], ['The shares are stuck in the contract']])}
        {col('Lenora', lenora.paid, [[`${units(lenora.kept)} shares locked in the borrower’s wallet`, lenora.openHash], [`The approved buyer got all ${units(lenora.delivered)}`, lenora.closeHash], ['The lender was paid from the buyer’s cash', lenora.paidHash]])}
      </div>
      {isTest && <p className="run"><button type="button" className="button" onClick={go} disabled={Boolean(step)}>{step ? 'Running' : 'Run both loans yourself'}</button><span role="status">{step ?? 'Takes about three minutes. No wallet needed.'}</span></p>}
      {error && <p className="note bad" role="alert">{error}</p>}
      <p className="small">The ordinary loan is our own small contract, and the issuer approved it to hold shares. Its lender could still be paid if the borrower repays late or the issuer approves the lender.</p>
    </section>
  )
}

export function Proof() {
  return (
    <main className="page" id="main">
      <h1>Don’t take our word for it.</h1>
      <p className="lead">Open the transactions from our run, or make your own in about three minutes.</p>
      <Compare />
      <section className="contracts"><h2>Contracts on {network.label}</h2>
        <ul>{CONTRACTS.filter(([k]) => ids[k]).map(([k, name, what]) => <li key={k}><div><b>{name}</b><span>{what}</span></div><a href={contractUrl(ids[k])} target="_blank" rel="noreferrer"><code>{ids[k].slice(0, 8)}…{ids[k].slice(-8)}</code></a></li>)}</ul>
      </section>
    </main>
  )
}

const RISKS = [
  ['It hasn’t been audited', 'Lenora has 38 automated tests, including 200 random loan histories, but no independent security review. Don’t use it with money you can’t lose.'],
  ['The issuer still has the last word', 'A fund’s issuer can freeze a wallet, or remove shares, for legal reasons. If they remove pledged shares, the buyer doesn’t pay for them and the lender carries the loss.'],
  ['The deadline is final', 'There are no extensions. Once the deadline passes, the loan can’t be repaid and anyone can close it.'],
  ['A buyer can lose approval', 'If the buyer isn’t allowed to receive the shares when a loan closes, the lender is still paid. The shares stay locked in the borrower’s wallet until they can be delivered.'],
  ['Buyers can overpay', 'A buyer’s price is fixed. If the fund falls below it, they still buy at that price after a default.'],
  ['Funds have to opt in', 'The issuer must give Lenora one role, called lien. Our test fund shows how. No real issuer has done this yet.'],
]

export function Risks() {
  return (
    <main className="page narrow" id="main">
      <h1>What can go wrong</h1>
      <p className="lead">Read this before you lock anything.{isTest && ' This copy runs on testnet, where nothing is real money.'}</p>
      <dl className="risks">{RISKS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
    </main>
  )
}

export function Missing() {
  return <main className="page narrow" id="main"><h1>There’s nothing here.</h1><p className="lead">The page may have moved.</p><a className="button" href="/">Go to the home page</a></main>
}
