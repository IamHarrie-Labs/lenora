// The person's own page, the panel behind their wallet pill, and first steps.
import { useEffect, useRef, useState } from 'react'
import { funds } from './funds.js'
import { mainHolding } from './Funds.jsx'
import { network } from './network.js'
import { Loans } from './Portfolio.jsx'
import { Copy, Empty, Icon, short, units, usd } from './ui.jsx'

const COATS = [
  ['#e2543f', '#1a0c27'],
  ['#f2a48f', '#4b2b4f'],
  ['#f6d9d1', '#b5321f'],
  ['#d6c7de', '#3a2550'],
  ['#f0634c', '#f6d9d1'],
  ['#8d6f9c', '#f7eeec'],
]

/** A small shell whose ribs and colours come from the address, so each wallet looks different. */
export function Avatar({ address, size = 36 }) {
  const n = [...address].map((c) => c.charCodeAt(0)),
    [ribs, ground] = COATS[(n[5] + n[20] + n[40]) % COATS.length]
  const count = 5 + (n[10] % 4)
  return (
    <svg className="avatar" viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <rect width="40" height="40" fill={ground} />
      {Array.from({ length: count }, (_, i) => {
        const turn = ((i - (count - 1) / 2) / ((count - 1) / 2)) * 68
        return (
          <ellipse
            key={i}
            cx="20"
            cy="17"
            rx={34 / count / 1.7}
            ry="10.500"
            fill={ribs}
            transform={`rotate(${turn} 20 30)`}
          />
        )
      })}
      <circle cx="20" cy="29.500" r="4.200" fill="#fbf4f1" />
    </svg>
  )
}

const nameKey = (address) => `lenora-name-${address}`
/** A nickname kept in this browser. It never goes to the ledger. */
export function useName(address) {
  const [name, set] = useState(() => {
    try {
      return localStorage.getItem(nameKey(address)) || 'My wallet'
    } catch {
      return 'My wallet'
    }
  })
  return [
    name,
    (next) => {
      const clean = next.trim().slice(0, 28) || 'My wallet'
      set(clean)
      try {
        localStorage.setItem(nameKey(address), clean)
      } catch {
        /* private browsing */
      }
    },
  ]
}

export function Name({ account }) {
  const [editing, setEditing] = useState(false),
    box = useRef(null)
  useEffect(() => {
    if (editing) box.current.select()
  }, [editing])
  const save = () => {
    account.setName(box.current.value)
    setEditing(false)
  }
  if (editing)
    return (
      <input
        ref={box}
        className="name-box"
        aria-label="Wallet name"
        maxLength={28}
        defaultValue={account.name}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          if (e.key === 'Escape') {
            e.preventDefault()
            setEditing(false)
          }
        }}
      />
    )
  return (
    <span className="name">
      {account.name}
      <button
        type="button"
        className="icon-button"
        aria-label="Rename this wallet"
        title="Rename"
        onClick={() => setEditing(true)}
      >
        <Icon name="edit" />
      </button>
    </span>
  )
}

export function Address({ account }) {
  return (
    <span className="address">
      <code>{short(account.me)}</code>
      <Copy text={account.me} label="Copy address" />
      <a
        className="icon-button"
        href={`${network.explorer}/${account.signer.kind === 'passkey' ? 'contract' : 'account'}/${account.me}`}
        target="_blank"
        rel="noreferrer"
        aria-label="View on Stellar Expert"
        title="View on Stellar Expert"
      >
        <Icon name="out" />
      </a>
    </span>
  )
}

export const Approval = ({ ok }) => (ok ? <span>Approved</span> : <span className="badge">Not approved</span>)

const mine = ({ market, me }) => ({
  borrowed: market.loans.filter((l) => l.borrower === me),
  lent: market.loans.filter((l) => l.lender === me),
  backed: market.loans.filter((l) => l.buyer === me),
})

/** What a newcomer can try, ticked off from the ledger itself. */
export function Started({ account }) {
  const { everywhere: market, me } = account,
    { borrowed } = mine(account)
  const did = (name) => market.events.some((e) => e.name === name && e.id.owner === me)
  const steps = [
    ['Open your first loan', borrowed.length > 0, '/app#borrow'],
    ['Repay it', borrowed.some((l) => l.status === 1), '/app#loans'],
    ['Offer dollars to lend', did('offer_posted') || market.offers.some((o) => o.lender === me), '/app/lend'],
    ['Cover a loan as a buyer', did('bid_posted') || market.bids.some((b) => b.buyer === me), '/app/buy'],
  ]
  return (
    <section className="started">
      <header>
        <h2>Getting started</h2>
        <span>
          {steps.filter(([, ok]) => ok).length} of {steps.length} done
        </span>
      </header>
      <ol>
        {steps.map(([title, ok, href]) => (
          <li key={title}>
            {ok ? (
              <p>
                <i aria-hidden="true">
                  <Icon name="check" size={12} />
                </i>
                {title}
                <span className="sr"> (done)</span>
              </p>
            ) : (
              <a href={href}>
                <i aria-hidden="true" />
                {title}
                <Icon name="down" size={16} />
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
export const startedAll = (account) => {
  const { everywhere: market, me } = account,
    { borrowed } = mine(account)
  return (
    borrowed.some((l) => l.status === 1) &&
    market.events.some((e) => e.name === 'offer_posted' && e.id.owner === me) &&
    market.events.some((e) => e.name === 'bid_posted' && e.id.owner === me)
  )
}

const TABS = [
  ['borrowed', 'Borrowed', 'borrower', 'When you borrow, your loans are listed here.'],
  ['lent', 'Lent', 'lender', 'When someone borrows from your offer, the loan is listed here.'],
  ['backed', 'Backed', 'buyer', 'When a loan uses your cash as cover, it is listed here.'],
]

export function Profile({ account }) {
  const { wallet, me } = account,
    loans = mine(account)
  const [at, setAt] = useState('borrowed')
  const [, , as, hint] = TABS.find(([id]) => id === at)
  return (
    <div className="portfolio profile">
      <section className="card">
        <Avatar address={me} size={64} />
        <div>
          <h1>
            <Name account={account} />
          </h1>
          <Address account={account} />
          {!mainHolding(account).approved && <Approval />}
        </div>
        <dl className="figures">
          <div>
            <dt>Dollars</dt>
            <dd>{usd(wallet.cash)}</dd>
          </div>
          {funds.map((f) => (
            <div key={f.id}>
              <dt>{f.title}</dt>
              <dd>
                {units(account.holdings[f.id].shares)}
                {account.holdings[f.id].locked > 0n && (
                  <small>{units(account.holdings[f.id].locked)} locked</small>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="book">
        <div className="tabs" role="tablist" aria-label="Your loans">
          {TABS.map(([id, title]) => (
            <button key={id} type="button" role="tab" aria-selected={at === id} onClick={() => setAt(id)}>
              {title} <small>{loans[id].length}</small>
            </button>
          ))}
        </div>
        <div role="tabpanel">
          <Loans
            key={at}
            loans={loans[at]}
            account={account}
            as={as}
            empty={<Empty>{loans[at].length ? 'Nothing is open.' : hint}</Empty>}
          />
        </div>
      </section>
    </div>
  )
}

/** The dark pill in the corner, and the panel it opens. */
export function Pill({ account, onLeave }) {
  const [open, setOpen] = useState(false),
    box = useRef(null)
  const { wallet, me } = account
  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (e.key === 'Escape' || (e.type === 'pointerdown' && !box.current.contains(e.target))) setOpen(false)
    }
    addEventListener('pointerdown', close)
    addEventListener('keydown', close)
    return () => {
      removeEventListener('pointerdown', close)
      removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div className="who" ref={box}>
      <button
        type="button"
        className="pill"
        aria-expanded={open}
        aria-label="Your wallet"
        onClick={() => setOpen(!open)}
      >
        <span>
          <b>{wallet ? usd(wallet.cash) : 'Loading'}</b>
          <small>{network.label}</small>
        </span>
        <Avatar address={me} size={36} />
      </button>
      {open && (
        <div className="panel">
          <header>
            <Avatar address={me} size={48} />
            <div>
              <b>{account.name}</b>
              <Address account={account} />
            </div>
          </header>
          <footer>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                account.openSettings()
              }}
            >
              <Icon name="settings" />
              Settings
            </button>
            <a href="/app/profile" onClick={() => setOpen(false)}>
              <Icon name="person" />
              Profile
            </a>
            <a href="/proof" target="_blank">
              <Icon name="proof" />
              Proof
            </a>
            <a href="/docs" target="_blank">
              <Icon name="docs" />
              Docs
            </a>
            <button type="button" onClick={onLeave}>
              <Icon name="leave" />
              Disconnect
            </button>
          </footer>
        </div>
      )}
    </div>
  )
}
