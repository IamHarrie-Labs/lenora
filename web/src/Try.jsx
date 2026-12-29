import { useState } from 'react'
import { explain } from './terms.js'
import { TxLink, units, usd } from './ui.jsx'

const load = () => import('./takeback.js')

const NEXT = {
  start: 'Open a loan',
  open: 'Take back every share',
  gone: 'Close the loan',
  done: 'Try it again',
}

function Person({ who, value, children, tone }) {
  return (
    <article className={tone}>
      <h3>{who}</h3>
      <p className="huge">{value}</p>
      <p>{children}</p>
    </article>
  )
}

export function Try() {
  const [stage, setStage] = useState('start'),
    [run, setRun] = useState(null),
    [step, setStep] = useState(null),
    [error, setError] = useState(null)

  const close = async (now) => {
    const { closeLoan } = await load()
    const end = await closeLoan(now, setStep)
    setRun({ ...now, ...end })
    setStage('done')
  }
  const go = async () => {
    setError(null)
    setStep('Starting…')
    try {
      const { openLoan, takeBack, EXPECTED } = await load()
      if (stage === 'open') {
        setStep('Taking the shares back…')
        const now = { ...run, ...(await takeBack(run)) }
        setRun(now)
        setStage('gone')
        await close(now)
      } else if (stage === 'gone') await close(run)
      else {
        setRun(null)
        setStage('start')
        setRun({ ...(await openLoan(setStep)), terms: EXPECTED })
        setStage('open')
      }
    } catch (e) {
      setError(explain(e))
    }
    setStep(null)
  }

  const gone = stage === 'gone' || stage === 'done'
  const said = {
    start: 'It takes about two minutes, and you don’t need a wallet.',
    open: 'The loan is open. Now play the issuer.',
    gone: 'The shares are gone.',
    done: `Every share is gone, and the lender still received ${run?.paid ? usd(run.paid) : ''}.`,
  }[stage]
  const links = [
    ['The loan opened and 300 shares were locked', run?.openHash],
    ['The issuer took back every share', run?.takeHash],
    ['The lender was paid from the buyer’s cash', run?.paidHash],
  ].filter(([, hash]) => hash)

  return (
    <main className="page" id="main">
      <h1>Take the shares back.</h1>
      <p className="lead">
        A fund’s issuer can remove shares from a wallet at any time, and an ordinary lender would lose their
        security that day. Here you play the issuer. Open a loan, remove every share behind it, and see what
        the lender receives.
      </p>
      <section className="versus light cast" aria-label="The loan">
        <div className="run">
          <button type="button" className="button" onClick={go} disabled={Boolean(step)}>
            {step ? 'Working' : NEXT[stage]}
          </button>
          <span role="status">{step ?? said}</span>
        </div>
        {error && (
          <p className="note bad" role="alert">
            {error}
          </p>
        )}
        {run && (
          <div className="duel">
            <Person who="Borrower" value={units(run.shares)} tone={gone ? 'lost' : undefined}>
              {gone
                ? 'shares left, after the issuer took them all'
                : `shares, with ${units(run.locked)} of them locked for the loan`}
            </Person>
            <Person
              who="Buyer"
              value={usd(stage === 'done' ? run.terms.cover - run.terms.due : run.terms.cover)}
            >
              {stage === 'done'
                ? `came back to the buyer after ${usd(run.terms.due)} repaid the lender`
                : 'set aside before the loan opened'}
            </Person>
            <Person who="Lender" value={usd(run.paid ?? 0n)} tone={stage === 'done' ? 'won' : undefined}>
              {stage === 'done'
                ? 'received, which is the full loan with interest'
                : `received so far. They lent ${usd(run.terms.principal)}`}
            </Person>
          </div>
        )}
        {links.length > 0 && (
          <ol>
            {links.map(([text, hash]) => (
              <li key={text}>
                {text}
                <TxLink test hash={hash} />
              </li>
            ))}
          </ol>
        )}
        <p className="small">
          Every step is a real transaction on Stellar testnet. You can only take shares from the loan you
          opened here, because its borrower signs the request too.
        </p>
      </section>
      <p className="more">
        <a href="/proof">See the same missed loan with an ordinary lender</a>
      </p>
    </main>
  )
}
