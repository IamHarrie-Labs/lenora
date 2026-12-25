import { useState } from 'react'
import { Contracts } from './Docs.jsx'
import { isTest } from './network.js'
import recorded from './recorded.json'
import { explain } from './terms.js'
import { day, TxLink, units, usd } from './ui.jsx'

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
      <h2>What reached each lender</h2>
      <p>{result.mine ? 'These are the loans you just ran, and every link is a transaction you made.' : `We recorded these on Stellar testnet on ${day(result.at)}.`}</p>
      <div className="duel">
        {col('An ordinary loan', ordinary.paid, [[`${units(ordinary.left)} shares left the borrower’s wallet and went into the loan contract`, ordinary.openHash], ['The borrower didn’t repay, and the fund refused to give the lender the shares', ordinary.closeHash], ['The shares are still in the contract, where the lender can’t use them']])}
        {col('Lenora', lenora.paid, [[`${units(lenora.kept)} shares locked inside the borrower’s own wallet`, lenora.openHash], [`The borrower didn’t repay, and all ${units(lenora.delivered)} went to the approved buyer`, lenora.closeHash], ['The lender was paid from the cash the buyer had set aside', lenora.paidHash]])}
      </div>
      {isTest && <p className="run"><button type="button" className="button" onClick={go} disabled={Boolean(step)}>{step ? 'Running' : 'Run both loans yourself'}</button><span role="status">{step ?? 'It takes about three minutes, and you don’t need a wallet.'}</span></p>}
      {error && <p className="note bad" role="alert">{error}</p>}
      <p className="small">We wrote both the ordinary loan contract and the fund for this comparison. The result shows how the approval rule behaves. A lender the issuer had already approved could have taken the shares.</p>
    </section>
  )
}

export function Proof() {
  return (
    <main className="page" id="main">
      <h1>We let two loans go unpaid.</h1>
      <p className="lead">A lender’s real worry is the borrower who never comes back. We opened the same loan in two ways, repaid neither, and recorded what each lender received. Every step is on Stellar’s public ledger, so you can check it yourself.</p>
      <Compare />
      <h2>The contracts behind it</h2>
      <Contracts />
    </main>
  )
}

const PROTECTS = [
  ['Your shares stay in your wallet during the loan', 'When you borrow, the shares lock where they are. The fund’s own token records the exact number you signed for, so the rest of your shares can’t be touched.'],
  ['The repayment is set aside first', 'A loan opens only after a buyer has locked enough cash to repay it in full. If that cash isn’t there, the loan can’t start.'],
  ['A falling market can’t force a sale', 'Many lending apps sell your collateral when its price drops. Lenora never looks at prices. The deadline you agreed to is the only thing that matters.'],
  ['A payment made on time is always accepted', 'The lender and the buyer collect their money afterwards. This means neither of them can hold up your repayment, and Lenora can’t either.'],
  ['The terms can’t change', 'The loan contract has no owner. Nobody can pause it or rewrite it, and that includes us.'],
]
const RULES = [
  ['The deadline is exact', 'A late payment is refused, even if it is late by a second. After that, anyone can close the loan and the buyer receives the shares.'],
  ['A buyer’s price is a promise', 'If a borrower doesn’t repay, the buyer pays the agreed price, whatever the fund is worth that day. Buyers should choose a price they can live with.'],
  ['A buyer must be approved', 'If a buyer loses the issuer’s approval during a loan, the lender is still paid on time. The shares wait until they can be delivered.'],
  ['The issuer keeps its legal powers', 'It can freeze a wallet or remove shares from it. If shares behind a loan are removed and the borrower doesn’t repay, the lender carries that part of the loss.'],
]
const List = ({ items }) => <dl className="risks">{items.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>

export function Safety() {
  return (
    <main className="page" id="main">
      <h1>How you’re protected.</h1>
      <p className="lead">Lending goes wrong when someone can change the rules halfway through. Lenora’s rules are written into a contract that nobody owns, so the terms you sign are the terms you keep.</p>
      <List items={PROTECTS} />
      <h2>What to know before you sign</h2>
      <p className="lead">These rules are strict because everyone in a loan depends on them.</p>
      <List items={RULES} />
      <p className="more"><a href="/docs#issuers">If you run a fund, read what Lenora asks of you</a></p>
    </main>
  )
}

export function Missing() {
  return <main className="page narrow" id="main"><h1>We can’t find that page.</h1><p className="lead">It may have moved, or the link may be wrong.</p><a className="button" href="/">Go to the home page</a></main>
}
