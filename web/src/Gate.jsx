import { useEffect, useRef, useState } from 'react'
import { isLive, isTest, network } from './network.js'
import { Stage } from './Stage.jsx'
import { explain } from './terms.js'
import { Mark } from './ui.jsx'
import { connect, connectPractice, listWallets } from './wallets.js'

/** The door to the app. The shell stays shut until a wallet is connected. */
export function Gate({ onEnter }) {
  const [wallets, setWallets] = useState(null), [busy, setBusy] = useState(null), [error, setError] = useState(null)
  const opening = useRef(0), amount = useRef(0)
  useEffect(() => { let on = true; listWallets().then((w) => on && setWallets(w)); return () => { on = false } }, [])

  const enter = async (id, get) => {
    setBusy(id); setError(null)
    try {
      const signer = await get()
      opening.current = 1
      setTimeout(() => onEnter(signer), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 750)
    } catch (e) { setError(explain(e)); setBusy(null) }
  }
  const poseAt = ({ POSES, between }) => {
    amount.current += (opening.current - amount.current) * 0.075
    return { ...between(POSES.shut, POSES.open, amount.current), dist: 0.86, sy: 0.05 }
  }
  return (
    <main className="gate" id="main">
      <div className="door"><a href="/" aria-label="Lenora home"><Mark dark height={34} /></a><Stage poseAt={poseAt} shadow={0.5} /></div>
      <section>
        <div>
          <h1>{isLive ? 'Connect your wallet' : 'Not open yet'}</h1>
          {isLive ? <p>Your wallet is your login. Lenora can’t see your keys or move anything without your signature.</p>
            : <p>Lenora will open on {network.label} when the first fund issuer gives it permission.</p>}
          {isLive && isTest && (
            <button type="button" className="practice" disabled={Boolean(busy)} onClick={() => enter('practice', async () => connectPractice())}>
              <b>Try a practice wallet</b><small>No install, free test money</small>
            </button>
          )}
          {isLive && <ul>{(wallets ?? []).map((w) => (
            <li key={w.id}>{w.found
              ? <button type="button" disabled={Boolean(busy)} onClick={() => enter(w.id, () => connect(w.id))}><b>{w.name}</b><small>{busy === w.id ? 'Check your wallet' : w.note}</small></button>
              : <a href={w.site} target="_blank" rel="noreferrer"><b>{w.name}</b><small>Not installed. Get it</small></a>}
            </li>))}
            {!wallets && <li className="wait">Looking for wallets</li>}
          </ul>}
          {error && <p className="note bad" role="alert">{error}</p>}
          <p className="note">{isTest ? 'Testnet: nothing here is real money.' : 'Lenora has not been audited.'} <a href="/risks">Read the risks</a></p>
        </div>
      </section>
    </main>
  )
}
