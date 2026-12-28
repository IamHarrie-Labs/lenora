// Choosing which fund to borrow, lend or buy against.
import { useState } from 'react'
import { addAsset } from './chain.js'
import { fundById, funds, mainFund } from './funds.js'
import { getTestShares } from './lenora.js'
import { isTest } from './network.js'
import { Icon, units } from './ui.jsx'

const CHOSEN = 'lenora-fund'
/** The fund on screen, remembered in this browser. */
export function useFund() {
  const [id, set] = useState(() => {
    try {
      return localStorage.getItem(CHOSEN)
    } catch {
      return null
    }
  })
  return [
    fundById(id),
    (next) => {
      set(next)
      try {
        localStorage.setItem(CHOSEN, next)
      } catch {
        /* private browsing */
      }
    },
  ]
}

const Badge = ({ fund }) => (
  <i className={`coin ${fund.id.toLowerCase()}`} aria-hidden="true">
    <Icon name={fund.icon} size={20} />
  </i>
)

export function FundPicker({ account }) {
  if (funds.length < 2) return null
  const { fund, setFund, holdings } = account
  return (
    <>
      <fieldset className="funds">
        <legend className="sr">Fund</legend>
        {funds.map((f) => (
          <label key={f.id} className={f.id === fund.id ? 'picked' : ''}>
            <input type="radio" name="fund" checked={f.id === fund.id} onChange={() => setFund(f.id)} />
            <Badge fund={f} />
            <span>
              <b>{f.title}</b>
              <small>{f.about}</small>
            </span>
            <em>{holdings?.[f.id] ? units(holdings[f.id].shares) : ''}</em>
          </label>
        ))}
      </fieldset>
      <p className="funds-note">{fund.about}</p>
    </>
  )
}

/** A wallet that has none of the chosen fund yet, or can't receive it. */
export function GetFund({ account }) {
  const { fund, wallet, run, signer, busy } = account
  if (!fund.safes || wallet.shares > 0n || (!isTest && !wallet.needsAsset)) return null
  const add = wallet.needsAsset
  return (
    <section className="collect">
      <p>
        {isTest ? (
          <>
            <b>Try {fund.title}.</b> We’ll send 1,000 test shares to this wallet
            {add ? ', after you sign once to say it may hold them.' : '.'}
          </>
        ) : (
          <>This wallet can’t hold {fund.title} yet. Adding it sets aside 0.5 XLM.</>
        )}
      </p>
      <button
        type="button"
        className="button"
        disabled={Boolean(busy)}
        onClick={() =>
          isTest
            ? run(`Getting ${fund.title}`, `1,000 ${fund.unit} are in your wallet.`, () =>
                getTestShares(signer, fund, { add }),
              )
            : run(`Adding ${fund.title}`, `Your wallet can hold ${fund.title} now.`, () =>
                addAsset(signer, fund),
              )
        }
      >
        {isTest ? `Get ${fund.title}` : `Add ${fund.title}`}
      </button>
    </section>
  )
}

/** What the fund says about this wallet as a whole, whichever one is on screen. */
export const mainHolding = ({ holdings }) => holdings?.[mainFund.id]
