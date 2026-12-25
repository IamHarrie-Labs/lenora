import { useCallback, useEffect, useRef, useState } from 'react'
import { addDollar, fund, server } from './chain.js'
import { balances, getTestFunds, withdraw } from './lenora.js'
import { readMarket } from './market.js'
import { isLive, isTest, network } from './network.js'
import { Menu } from './Menu.jsx'
import { Gate } from './Gate.jsx'
import { Portfolio } from './Portfolio.jsx'
import { Activity, Back, Lend } from './Desk.jsx'
import { explain } from './terms.js'
import { Mark, short, TxLink, usd } from './ui.jsx'
import { disconnect, resume } from './wallets.js'

const TABS = [['/app', 'Portfolio', 'shell'], ['/app/lend', 'Lend', 'lend'], ['/app/back', 'Buy', 'buy'], ['/app/activity', 'Activity', 'activity']]
const REFRESH = 12_000

/** Everything about the connected wallet, kept fresh from the ledger. */
function useAccount(signer) {
  const [state, setState] = useState({ status: 'loading' })
  const [busy, setBusy] = useState(null)
  const [notice, setNotice] = useState(null)
  const me = signer?.publicKey(), turn = useRef(0)

  const refresh = useCallback(async () => {
    if (!me) return
    const mine = ++turn.current
    try {
      const exists = await server.getAccount(me).then(() => true, (e) => { if (/not found/i.test(e.message)) return false; throw e })
      const [mineNow, market] = await Promise.all([exists ? balances(me) : null, readMarket(me)])
      if (mine === turn.current) setState({ status: exists ? 'ready' : 'new', wallet: mineNow, market })
    } catch (e) {
      if (mine === turn.current) setState((s) => (s.wallet ? { ...s, stale: true } : { status: 'failed', error: explain(e) }))
    }
  }, [me])

  useEffect(() => {
    setState({ status: 'loading' })
    refresh()
    const t = setInterval(() => { if (!document.hidden) refresh() }, REFRESH)
    return () => clearInterval(t)
  }, [refresh])

  /** Send something, say what happened, then show the new state. */
  const run = useCallback(async (doing, done, work) => {
    if (busy) return
    setBusy(doing); setNotice(null)
    try {
      const result = await work((step) => setBusy(step))
      setNotice({ good: true, text: done, hash: result?.hash })
      await refresh()
      return result ?? true
    } catch (e) {
      setNotice({ good: false, text: explain(e), hash: e?.hash })
      await refresh()
    } finally { setBusy(null) }
  }, [busy, refresh])

  return { ...state, me, signer, busy, notice, clear: () => setNotice(null), run, refresh }
}

function Setup({ account }) {
  const { run, status, signer, me } = account
  const start = () => run('Preparing your wallet', 'You’re in. 1,000 shares and $100 to explore with.', async (step) => {
    if (status === 'new') await fund(me)
    return getTestFunds(signer, step)
  })
  return (
    <section className="setup">
      <h1>Welcome to Lenora.</h1>
      <p>Your demo portfolio comes with 1,000 fund shares and $100, so you can borrow, lend and buy right away.</p>
      <button type="button" className="button" onClick={start} disabled={Boolean(account.busy)}>{account.busy ?? 'Start exploring'}</button>
    </section>
  )
}

function Bar({ path, account, onLeave }) {
  const [open, setOpen] = useState(false), menu = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !menu.current.contains(e.target))) setOpen(false) }
    addEventListener('pointerdown', close); addEventListener('keydown', close)
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', close) }
  }, [open])
  return (
    <header className="bar">
      <a href="/" aria-label="Lenora home"><Mark height={30} /></a>
      <Menu label="App" path={path} items={TABS} />
      <div className="who" ref={menu}>
        <span className="net">{network.label}</span><a className="help" href="/docs" target="_blank">Help</a>
        <button type="button" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}>{short(account.me)}</button>
        {open && (
          <div className="menu">
            <p>{account.signer.name}</p><code>{account.me}</code>
            <button type="button" onClick={() => navigator.clipboard.writeText(account.me).then(() => setOpen(false))}>Copy address</button>
            <a href={`${network.explorer}/account/${account.me}`} target="_blank" rel="noreferrer">View on Stellar Expert</a>
            <button type="button" onClick={onLeave}>Disconnect</button>
          </div>
        )}
      </div>
    </header>
  )
}

function Notice({ account }) {
  const { notice, busy, clear } = account
  useEffect(() => { if (notice?.good) { const t = setTimeout(clear, 9000); return () => clearTimeout(t) } }, [notice])
  return (
    <div className="notices" aria-live="polite">
      {busy && <p className="toast"><i className="spin" />{busy}{account.signer.kind !== 'practice' && <small>Approve it in {account.signer.name}</small>}</p>}
      {!busy && notice && <p className={notice.good ? 'toast' : 'toast bad'} role={notice.good ? undefined : 'alert'}>{notice.text}{notice.hash && <TxLink hash={notice.hash}>View</TxLink>}<button type="button" aria-label="Dismiss" onClick={clear}>×</button></p>}
    </div>
  )
}

/** On mainnet a wallet must add USDC before it can receive any. */
function AddDollar({ account }) {
  if (!account.wallet.needsDollar) return null
  return (
    <section className="collect">
      <p>This wallet can’t hold USDC yet. Adding it sets aside 0.5 XLM.</p>
      <button type="button" className="button" disabled={Boolean(account.busy)}
        onClick={() => account.run('Adding USDC', 'Your wallet can hold USDC now.', () => addDollar(account.signer))}>Add USDC</button>
    </section>
  )
}

/** Cash the contract is holding for this wallet, from any role. */
function Collect({ account }) {
  const { credit } = account.wallet
  if (!credit) return null
  return (
    <section className="collect">
      <p><b>{usd(credit)}</b> is waiting for you in Lenora.</p>
      <button type="button" className="button" disabled={Boolean(account.busy)}
        onClick={() => account.run('Collecting your dollars', `${usd(credit)} is in your wallet.`, () => withdraw(account.signer))}>Collect</button>
    </section>
  )
}

function Desk({ path, signer, onLeave }) {
  const account = useAccount(signer)
  const Screen = { '/app/lend': Lend, '/app/back': Back, '/app/activity': Activity }[path] ?? Portfolio
  const { status, wallet } = account
  const empty = isTest && (status === 'new' || (status === 'ready' && !wallet.approved && wallet.shares === 0n))
  return (
    <div className="app">
      <Bar path={path} account={account} onLeave={onLeave} />
      <main id="main">
        {status === 'loading' && <div className="loading" role="status"><span className="sr">Reading your wallet from the ledger</span><i /><i /><i /></div>}
        {status === 'failed' && <section className="setup"><h1>Stellar didn’t answer.</h1><p>{account.error}</p><button type="button" className="button" onClick={account.refresh}>Try again</button></section>}
        {empty && <Setup account={account} />}
        {!empty && wallet && <><AddDollar account={account} /><Collect account={account} /><Screen account={account} /></>}
        {!empty && status === 'new' && <section className="setup"><h1>This wallet has no XLM.</h1><p>Send it a little XLM to open the account, then come back.</p></section>}
      </main>
      <Notice account={account} />
    </div>
  )
}

export default function App({ path }) {
  const [signer, setSigner] = useState(isLive ? resume : null)
  const leave = () => { disconnect(); setSigner(null) }
  // Nothing behind this door loads until a wallet is connected.
  return signer ? <Desk key={signer.publicKey()} path={path} signer={signer} onLeave={leave} /> : <Gate onEnter={setSigner} />
}
