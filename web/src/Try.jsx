import { useEffect, useRef, useState } from 'react'
import { Stage } from './Stage.jsx'
import { explain } from './terms.js'
import { TxLink, units, usd, useNow } from './ui.jsx'

const load = () => import('./takeback.js')

const NEXT = {
  start: 'Open a loan',
  open: 'Take back every share',
  gone: 'Close the loan',
  done: 'Try it again',
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** An amount that runs from its old value to its new one, so money is seen to move. */
function Roll({ value, as }) {
  const [shown, setShown] = useState(value),
    last = useRef(value)
  useEffect(() => {
    const from = last.current
    last.current = value
    if (from === value) return
    if (calm()) {
      setShown(value)
      return
    }
    let frame
    const began = performance.now()
    const tick = (now) => {
      const t = Math.min(1, (now - began) / 1500)
      const left = BigInt(Math.round((1 - t) ** 4 * 1e6))
      setShown(t < 1 ? value + ((from - value) * left) / 1_000_000n : value)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return (
    <>
      <span aria-hidden="true">{as(shown)}</span>
      <span className="sr">{as(value)}</span>
    </>
  )
}
const whole = (raw) => units((raw / 10_000_000n) * 10_000_000n)

function Person({ who, value, as, children, tone }) {
  return (
    <article className={tone}>
      <h3>{who}</h3>
      <p className="huge">
        <Roll value={value} as={as} />
      </p>
      <p>{children}</p>
    </article>
  )
}

function Countdown({ ends }) {
  const left = Math.max(0, Math.ceil((ends - useNow(250)) / 1000))
  return (
    <p className="clockface" role="timer" aria-live="off">
      <b>
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
      </b>
      {left ? 'until the deadline' : 'The deadline has passed'}
    </p>
  )
}

/** The pearl is the shares: shut away while they are locked, and gone once the issuer has them. */
function Shell({ stage }) {
  const at = useRef({ shut: 0, gone: 0 })
  const poseAt = ({ POSES, between }, canvas) => {
    const goal = { shut: stage === 'start' ? 0 : 1, gone: stage === 'gone' || stage === 'done' ? 1 : 0 }
    const speed = calm() ? 1 : 0.05
    for (const k in goal) at.current[k] += (goal[k] - at.current[k]) * speed
    const { shut, gone } = at.current
    const pose = between(between(POSES.open, POSES.shut, shut), POSES.gone, gone)
    // The shell opens before the pearl leaves it.
    const out = Math.min(1, Math.max(0, (gone - 0.35) / 0.5))
    const away = Math.max(0, (gone - 0.8) / 0.2) * 5
    const tall = canvas.clientHeight > canvas.clientWidth * 0.8
    return { ...pose, out, away, dist: tall ? 0.95 : 0.8, sy: tall ? 0.06 : 0.09, sx: 0 }
  }
  return <Stage poseAt={poseAt} />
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
    gone: 'The shares are gone. The loan still has to be closed.',
    done: 'Every share is gone, and the loan was still repaid in full.',
  }[stage]
  const links = [
    ['The loan opened and 300 shares were locked', run?.openHash],
    ['The issuer took back every share', run?.takeHash],
    ['The lender was paid from the buyer’s cash', run?.paidHash],
  ].filter(([, hash]) => hash)

  return (
    <main className="page trial" id="main">
      <section className="trial-top">
        <div>
          <h1>Take the shares back.</h1>
          <p className="lead">
            A fund’s issuer can remove shares from a wallet at any time. Here you play the issuer. Open a
            loan, remove every share behind it, and see what the lender receives.
          </p>
          {(stage === 'open' || stage === 'gone') && <Countdown ends={run.ends} />}
          {stage === 'done' && (
            <p className="clockface won">
              <b>{usd(run.paid)}</b>
              reached the lender
            </p>
          )}
          <p className="run">
            <button type="button" className="button" onClick={go} disabled={Boolean(step)}>
              {step ? 'Working' : NEXT[stage]}
            </button>
            <span role="status">{step ?? said}</span>
          </p>
          {error && (
            <p className="note bad" role="alert">
              {error}
            </p>
          )}
        </div>
        <Shell stage={stage} />
      </section>
      <section className="versus light cast" aria-label="What each person has">
        {run && (
          <div className="duel">
            <Person who="Borrower" value={run.shares} as={whole} tone={gone ? 'lost' : undefined}>
              {gone
                ? 'shares left, after the issuer took them all'
                : `shares, with ${units(run.locked)} of them locked for the loan`}
            </Person>
            <Person
              who="Buyer"
              value={stage === 'done' ? run.terms.cover - run.terms.due : run.terms.cover}
              as={usd}
            >
              {stage === 'done'
                ? `came back to the buyer after ${usd(run.terms.due)} repaid the lender`
                : 'set aside before the loan opened'}
            </Person>
            <Person who="Lender" value={run.paid ?? 0n} as={usd} tone={stage === 'done' ? 'won' : undefined}>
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
