import { useState } from 'react'
import { Contracts } from './Docs.jsx'
import { isTest } from './network.js'
import recorded from './recorded.json'
import { explain } from './terms.js'
import { day, TxLink, units, usd } from './ui.jsx'

function Compare() {
  const [result, setResult] = useState(recorded),
    [step, setStep] = useState(null),
    [error, setError] = useState(null)
  const go = async () => {
    setError(null)
    setStep('Starting')
    try {
      setResult({ ...(await (await import('./compare.js')).compareLoans(setStep)), mine: true })
    } catch (e) {
      setError(explain(e))
    }
    setStep(null)
  }
  const { ordinary, lenora } = result
  const col = (title, paid, steps) => (
    <article>
      <h3>{title}</h3>
      <p className="huge">{usd(paid)}</p>
      <p>reached the lender</p>
      <ol>
        {steps.map(([t, hash]) => (
          <li key={t}>
            {t}
            {hash && <TxLink test hash={hash} />}
          </li>
        ))}
      </ol>
    </article>
  )
  return (
    <section className="versus light">
      <h2>What reached each lender</h2>
      <p>
        {result.mine
          ? 'These are the loans you just ran, and every link is a transaction you made.'
          : `We recorded these on Stellar testnet on ${day(result.at)}.`}
      </p>
      <div className="duel">
        {col('An ordinary loan', ordinary.paid, [
          [
            `${units(ordinary.left)} shares left the borrower’s wallet and went into the loan contract`,
            ordinary.openHash,
          ],
          [
            'The borrower didn’t repay, and the fund refused to give the lender the shares',
            ordinary.closeHash,
          ],
          ['The shares are still in the contract, where the lender can’t use them'],
        ])}
        {col('Lenora', lenora.paid, [
          [`${units(lenora.kept)} shares locked inside the borrower’s own wallet`, lenora.openHash],
          [
            `The borrower didn’t repay, and all ${units(lenora.delivered)} went to the approved buyer`,
            lenora.closeHash,
          ],
          ['The lender was paid from the cash the buyer had set aside', lenora.paidHash],
        ])}
      </div>
      {isTest && (
        <p className="run">
          <button type="button" className="button" onClick={go} disabled={Boolean(step)}>
            {step ? 'Running' : 'Run both loans yourself'}
          </button>
          <span role="status">{step ?? 'It takes about three minutes, and you don’t need a wallet.'}</span>
        </p>
      )}
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      <p className="small">
        Both loans used the same fund and the same amount. The ordinary one is a standard collateral loan that
        we wrote for this comparison, and its lender wasn’t approved by the issuer.
      </p>
    </section>
  )
}

export function Proof() {
  return (
    <main className="page" id="main">
      <h1>We let two loans go unpaid.</h1>
      <p className="lead">
        A lender’s real worry is the borrower who never comes back. We opened the same loan in two ways,
        repaid neither, and recorded what each lender received. Every step is on Stellar’s public ledger, so
        you can check it yourself.
      </p>
      <Compare />
      <h2>The contracts behind it</h2>
      <Contracts />
    </main>
  )
}

const PROTECTS = [
  [
    'Your shares are never mixed with anyone else’s',
    'Where a fund’s token allows it, the shares lock inside your own wallet. For other funds, such as USTRY and USDY, they wait in a safe opened for you alone. Either way, only the exact number you signed for is locked.',
  ],
  [
    'A safe opens in two directions only',
    'It returns your shares when you repay, or delivers them to your buyer after a missed deadline. Nobody has a key to it, and what happens to another borrower’s safe has no effect on yours.',
  ],
  [
    'The repayment is set aside first',
    'A loan opens only after a buyer has locked enough cash to repay it in full. If that cash isn’t there, the loan can’t start.',
  ],
  [
    'The lender is repaid even if the shares are gone',
    'A fund’s issuer can take shares back at any time. If that happens during a loan, the buyer’s cash still repays the lender in full, and we test this by letting the issuer use its powers at random.',
  ],
  [
    'A falling market can’t force a sale',
    'Many lending apps sell your collateral when its price drops. Lenora never looks at prices. The deadline you agreed to is the only thing that matters.',
  ],
  [
    'A payment made on time is always accepted',
    'The lender and the buyer collect their money afterwards. This means neither of them can hold up your repayment, and Lenora can’t either.',
  ],
  [
    'The terms can’t change',
    'The loan contract has no owner. Nobody can pause it or rewrite it, and that includes us.',
  ],
]
const List = ({ items }) => (
  <dl className="facts">
    {items.map(([t, d]) => (
      <div key={t}>
        <dt>{t}</dt>
        <dd>{d}</dd>
      </div>
    ))}
  </dl>
)

export function Security() {
  return (
    <main className="page" id="main">
      <h1>How you’re protected.</h1>
      <p className="lead">
        Lenora’s rules are written into a contract that nobody owns, so the terms you sign are the terms you
        keep.
      </p>
      <List items={PROTECTS} />
      <p className="more">
        <a href="/docs#issuers">If you run a fund, read what Lenora asks of you</a>
      </p>
    </main>
  )
}

export function Missing() {
  return (
    <main className="page narrow" id="main">
      <h1>We can’t find that page.</h1>
      <p className="lead">It may have moved, or the link may be wrong.</p>
      <a className="button" href="/">
        Go to the home page
      </a>
    </main>
  )
}
