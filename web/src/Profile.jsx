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

export const Approval = ({ ok }) => (
  <span className={ok ? 'badge good' : 'badge'}>
    {ok && <Icon name="check" size={14} />}
    {ok ? 'Approved holder' : 'Not approved'}
  </span>
)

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
    ['Open your first loan', borrowed.length > 0, '/app', 'Borrow'],
    ['Repay and unlock it', borrowed.some((l) => l.status === 1), '/app', 'Repay'],
    [
      'Offer dollars to lend',
      did('offer_posted') || market.offers.some((o) => o.lender === me),
      '/app/lend',
      'Lend',
    ],
    ['Stand by as a buyer', did('bid_posted') || market.bids.some((b) => b.buyer === me), '/app/buy', 'Buy'],
  ]
  const done = steps.filter(([, ok]) => ok).length,
    next = steps.findIndex(([, ok]) => !ok)
  return (
    <section className="started">
      <header>
        <h2>Getting started</h2>
        <span>
          {done} of {steps.length} done
        </span>
      </header>
      <progress max={steps.length} value={done} aria-label="Steps done" />
      <ol>
        {steps.map(([title, ok, href, go], i) => (
          <li key={title} className={ok ? 'done' : ''}>
            <i aria-hidden="true">{ok && <Icon name="check" size={13} />}</i>
            <span>
              {title}
              {ok && <span className="sr"> (done)</span>}
            </span>
            {i === next && <a href={href}>{go}</a>}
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
        <div className="banner" />
        <Avatar address={me} size={104} />
        <div className="tools">
          <button
            type="button"
            className="icon-button"
            aria-label="Settings"
            title="Settings"
            onClick={account.openSettings}
          >
            <Icon name="settings" />
          </button>
        </div>
        <h1>
          <Name account={account} />
        </h1>
        <p className="who-line">
          <Address account={account} />
          <Approval ok={mainHolding(account).approved} />
        </p>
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
                <small>{units(account.holdings[f.id].locked)} locked</small>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <Started account={account} />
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
            empty={<Empty title={loans[at].length ? 'Nothing open' : 'Nothing here yet'}>{hint}</Empty>}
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
  const total = Number(wallet?.shares ?? 0n),
    locked = Number(wallet?.locked ?? 0n)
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
        <Avatar address={me} size={34} />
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
          <div className="meter">
            <p>
              <span>{account.fund.safes ? `${account.fund.title} locked` : 'Shares locked'}</span>
              <b>
                {units(wallet?.locked ?? 0n)} of {units(wallet?.shares ?? 0n)}
              </b>
            </p>
            <progress max={total || 1} value={locked} aria-label="Shares locked" />
          </div>
          <a className="button wide" href="/app/profile" onClick={() => setOpen(false)}>
            View profile
          </a>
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
            <a href="/docs" target="_blank">
              <Icon name="help" />
              Help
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

const LINKS = [
  ['/app', 'Dashboard', 'shell'],
  ['/app/profile', 'Profile', 'person'],
  ['/proof', 'Proof', 'proof'],
  ['/docs', 'Docs', 'docs'],
]

/** The floating strip of icons at the side. Phones use the wallet pill instead. */
export function Rail({ path, account }) {
  return (
    <nav className="rail" aria-label="Shortcuts">
      {LINKS.map(([href, name, icon]) => {
        const on = href === '/app/profile' ? path === href : href === '/app' && path !== '/app/profile'
        return (
          <a
            key={href}
            href={href}
            aria-label={name}
            aria-current={on ? 'page' : undefined}
            target={href.startsWith('/app') ? undefined : '_blank'}
          >
            <Icon name={icon} size={20} />
            <span>{name}</span>
          </a>
        )
      })}
      <button type="button" aria-label="Settings" onClick={account.openSettings}>
        <Icon name="settings" size={20} />
        <span>Settings</span>
      </button>
    </nav>
  )
}
