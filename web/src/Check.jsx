import { useRef, useState } from 'react'
import { isTest } from './network.js'
import { addressTrouble, anyTrader, lookUp, TERMS } from './realfunds.js'
import { explain } from './terms.js'
import { Icon, percent, short, units, usd } from './ui.jsx'

function Found({ address, funds }) {
  if (!funds.length)
    return (
      <p className="lead">
        {short(address)} doesn’t hold USTRY, USDY or BENJI yet.{' '}
        {isTest && (
          <>
            You can still <a href="/app">try a loan</a> with test shares.
          </>
        )}
      </p>
    )
  const total = funds.reduce((sum, f) => sum + f.most, 0n)
  return (
    <>
      <h3>{short(address)} could borrow up to</h3>
      <p className="huge">{usd(total)}</p>
      <ul>
        {funds.map((f) => (
          <li key={f.code}>
            <Icon name={f.icon} size={24} />
            <span>
              <b>
                {units(f.shares)} {f.code}
              </b>
              <small>{f.asks ? `${f.by} would approve the safe first` : f.by}</small>
            </span>
            <span>
              <b>{usd(f.most)}</b>
              <small>at {usd(f.price)} a share</small>
            </span>
          </li>
        ))}
      </ul>
      <p className="small">
        This is for 30 days at {percent(TERMS.interest_bps)} interest, using the best buyer prices in the app
        today. The buyer’s fee is {percent(TERMS.fee_bps)}, and your lender and buyer need enough cash.
      </p>
    </>
  )
}

export function WalletCheck({ as: Title = 'h2' }) {
  const [text, setText] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [found, setFound] = useState(null)
  const latest = useRef(0)

  const look = async (find) => {
    const mine = ++latest.current
    setError(null)
    setFound(null)
    setBusy(true)
    try {
      const address = await find()
      if (mine !== latest.current) return
      setText(address)
      const funds = await lookUp(address)
      if (mine === latest.current) setFound({ address, funds })
    } catch (e) {
      if (mine === latest.current) setError(explain(e))
    }
    if (mine === latest.current) setBusy(false)
  }
  const submit = (e) => {
    e.preventDefault()
    const trouble = addressTrouble(text)
    if (!trouble) return look(async () => text.trim())
    if (/secret/.test(trouble)) setText('')
    setFound(null)
    setError(trouble)
  }

  return (
    <section className="check">
      <Title>See what your wallet could borrow.</Title>
      <p className="lead">
        Paste any Stellar address and we’ll read the USTRY, USDY and BENJI it really holds on the main
        network. There’s nothing to sign.
      </p>
      <form onSubmit={submit} noValidate>
        <label className="sr" htmlFor="address">
          Stellar address
        </label>
        <input
          id="address"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setError(null)
          }}
          placeholder="G… or C…"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck="false"
          aria-invalid={Boolean(error)}
          aria-describedby="address-note"
        />
        <button className="button" disabled={busy}>
          {busy ? 'Looking' : 'Check'}
        </button>
      </form>
      <button type="button" className="link" disabled={busy} onClick={() => look(anyTrader)}>
        Show me a wallet that’s selling USTRY now
      </button>
      {error && (
        <p className="note bad" id="address-note" role="alert">
          {error}
        </p>
      )}
      <div className="found" aria-live="polite">
        {found && <Found {...found} />}
      </div>
    </section>
  )
}

export const Check = () => (
  <main className="page" id="main">
    <WalletCheck as="h1" />
  </main>
)
