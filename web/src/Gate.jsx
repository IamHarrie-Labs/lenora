import { useEffect, useRef, useState } from 'react'
import { isLive, isTest, network } from './network.js'
import { Stage } from './Stage.jsx'
import { explain } from './terms.js'
import { Icon, Mark } from './ui.jsx'
import { connect, createAccount, hasPasskeys, listWallets, signIn } from './wallets.js'

/** The door to the app. The shell stays shut until a wallet is connected. */
export function Gate({ onEnter }) {
  const [wallets, setWallets] = useState(null),
    [busy, setBusy] = useState(null),
    [error, setError] = useState(null)
  const opening = useRef(0),
    amount = useRef(0)
  useEffect(() => {
    let on = true
    // A slow computer can start an extension after the page, so look a few times.
    const look = async (again) => {
      const found = await listWallets()
      if (!on) return
      setWallets(found)
      if (again && found.some((w) => !w.found)) setTimeout(look, 2_000, again - 1)
    }
    look(3)
    return () => {
      on = false
    }
  }, [])

  const enter = async (id, get) => {
    setBusy(id)
    setError(null)
    try {
      const signer = await get()
      opening.current = 1
      setTimeout(() => onEnter(signer), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 750)
    } catch (e) {
      setError(explain(e))
      setBusy(null)
    }
  }
  const passkeys = hasPasskeys()
  const poseAt = ({ POSES, between }) => {
    amount.current += (opening.current - amount.current) * 0.075
    return { ...between(POSES.shut, POSES.open, amount.current), dist: 0.86, sy: 0.05 }
  }
  return (
    <main className="gate" id="main">
      <div className="door">
        <a href="/" aria-label="Lenora home">
          <Mark dark height={34} />
        </a>
        <Stage poseAt={poseAt} shadow={0.5} />
      </div>
      <section>
        <div>
          <h1>{!isLive ? 'Opening soon' : passkeys ? 'Open your account' : 'Connect your wallet'}</h1>
          {isLive ? (
            <p>
              {passkeys
                ? 'All you need is your fingerprint, your face or your device PIN. Nothing moves until you confirm it.'
                : 'Your wallet is your login. Nothing moves without your signature.'}
              {!isTest &&
                ' We are working towards an independent audit, so please start with a small amount.'}
            </p>
          ) : (
            <p>Lenora is getting ready to open on Stellar {network.label.toLowerCase()}.</p>
          )}
          {isLive && passkeys && (
            <div className="passkey">
              <button
                type="button"
                className="button"
                disabled={Boolean(busy)}
                onClick={() => enter('create', createAccount)}
              >
                {busy === 'create' ? 'Creating your account' : 'Create an account'}
              </button>
              <button
                type="button"
                className="button plain"
                disabled={Boolean(busy)}
                onClick={() => enter('signin', signIn)}
              >
                {busy === 'signin' ? 'Signing you in' : 'Sign in'}
              </button>
              <p>Or connect a wallet</p>
            </div>
          )}
          {isLive && (
            <ul>
              {(wallets ?? []).map((w) => (
                <li key={w.id}>
                  {w.found ? (
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => enter(w.id, () => connect(w.id))}
                    >
                      <b>{w.name}</b>
                      <small>{busy === w.id ? 'Check your wallet' : w.note}</small>
                    </button>
                  ) : (
                    <a href={w.site} target="_blank" rel="noreferrer">
                      <b>{w.name}</b>
                      <small>
                        Not installed <Icon name="out" size={16} />
                      </small>
                    </a>
                  )}
                </li>
              ))}
              {!wallets && <li className="wait">Looking for wallets</li>}
            </ul>
          )}
          {error && (
            <p className="note bad" role="alert">
              {error}
            </p>
          )}
        </div>
      </section>
    </main>
  )
}
