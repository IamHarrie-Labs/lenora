import './app.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { addDollar, exists } from './chain.js'
import { FundPicker, GetFund, mainHolding, useFund } from './Funds.jsx'
import { funds } from './funds.js'
import { creditOf, dollars, getTestFunds, holding, withdraw } from './lenora.js'
import { forFund, readMarket } from './market.js'
import { isLive, isTest } from './network.js'
import { Menu } from './Menu.jsx'
import { Gate } from './Gate.jsx'
import { Portfolio } from './Portfolio.jsx'
import { Pill, Profile, useName } from './Profile.jsx'
import { Settings } from './Settings.jsx'
import { Activity, Back, Lend } from './Desk.jsx'
import { explain } from './terms.js'
import { useDark } from './theme.js'
import { Icon, Mark, TxLink, usd } from './ui.jsx'
import { disconnect, resume } from './wallets.js'

const TABS = [
  ['/app', 'Portfolio', 'shell'],
  ['/app/lend', 'Lend', 'lend'],
  ['/app/buy', 'Buy', 'buy'],
  ['/app/activity', 'Activity', 'activity'],
]
const REFRESH = 12_000
const NOTHING = { shares: 0n, locked: 0n, free: 0n, approved: false, needsAsset: false }
const PENNILESS = { cash: 0n, needsDollar: false, credits: [] }

/** Money the contracts are holding for this wallet, fund by fund. */
const creditsOf = async (me) =>
  (await Promise.all(funds.map(async (fund) => ({ fund, amount: await creditOf(me, fund) })))).filter(
    (c) => c.amount > 0n,
  )

/** Everything about the connected wallet, kept fresh from the ledger. */
function useAccount(signer, fund) {
  const [state, setState] = useState({ status: 'loading' })
  const [busy, setBusy] = useState(null)
  const [notice, setNotice] = useState(null)
  const me = signer?.publicKey(),
    turn = useRef(0),
    shown = useRef(0),
    held = useRef({})

  /** Read the chosen fund every time, and the others when something may have changed them. */
  const refresh = useCallback(
    async ({ all } = {}) => {
      if (!me) return
      const mine = ++turn.current
      const due = funds.filter((f) => all || f === fund || !held.current[f.id])
      // Answers can arrive out of order. Show each one unless a newer one is already up.
      const newest = () => mine > shown.current && Boolean((shown.current = mine))
      try {
        const opened = await exists(me)
        const [cash, credits, fresh, market] = await Promise.all([
          opened ? dollars(me) : null,
          opened ? creditsOf(me) : [],
          opened ? Promise.all(due.map(async (f) => [f.id, await holding(me, f)])) : [],
          readMarket(me),
        ])
        if (!newest()) return
        held.current = { ...held.current, ...Object.fromEntries(fresh) }
        setState({
          status: opened ? 'ready' : 'new',
          money: opened && { ...cash, credits },
          holdings: opened && held.current,
          market,
        })
      } catch (e) {
        if (newest())
          setState((s) => (s.money ? { ...s, stale: true } : { status: 'failed', error: explain(e) }))
      }
    },
    [me, fund],
  )

  useEffect(() => {
    refresh()
    const t = setInterval(() => {
      if (!document.hidden) refresh()
    }, REFRESH)
    return () => clearInterval(t)
  }, [refresh])

  /** Send something, say what happened, then show the new state. */
  const run = useCallback(
    async (doing, done, work) => {
      if (busy) return
      setBusy(doing)
      setNotice(null)
      try {
        const result = await work((step) => setBusy(step))
        await refresh({ all: true })
        setNotice({ good: true, text: done, hash: result?.hash })
        return result ?? true
      } catch (e) {
        await refresh({ all: true })
        setNotice({ good: false, text: explain(e), hash: e?.hash })
      } finally {
        setBusy(null)
      }
    },
    [busy, refresh],
  )

  return { ...state, me, signer, busy, notice, clear: () => setNotice(null), run, refresh }
}

/** On testnet a new wallet is opened, approved and funded, while the person looks around. */
function Setup({ account }) {
  const { status, me, signer, run, busy, notice } = account
  const start = () =>
    run('Setting up your account', 'Your account is ready.', () =>
      getTestFunds(me, { open: status === 'new' ? signer.open : null }),
    )
  const began = useRef(false)
  useEffect(() => {
    if (!began.current) {
      began.current = true
      start()
    }
  }, [])
  return (
    <section className="collect" role="status">
      <p>
        {busy || !notice ? (
          <>
            <b>Welcome to Lenora.</b> We’re setting up your account with 1,000 shares and $1,000. It takes
            about ten seconds.
          </>
        ) : (
          'Your account isn’t ready yet.'
        )}
      </p>
      {!busy && notice && !notice.good && (
        <button type="button" className="button" onClick={start}>
          Try again
        </button>
      )}
    </section>
  )
}

function Bar({ path, account, onLeave }) {
  return (
    <header className="bar">
      <a href="/" aria-label="Lenora home">
        <Mark dark={useDark()} height={30} />
      </a>
      <Menu label="App" path={path} items={TABS} />
      <Pill account={account} onLeave={onLeave} />
    </header>
  )
}

function Notice({ account }) {
  const { notice, busy, clear } = account
  useEffect(() => {
    if (notice?.good) {
      const t = setTimeout(clear, 9000)
      return () => clearTimeout(t)
    }
  }, [notice])
  return (
    <div className="notices" aria-live="polite">
      {busy && (
        <p className="toast">
          <i className="spin" />
          {busy}
          {!account.settingUp && <small>{account.signer.ask}</small>}
        </p>
      )}
      {!busy && notice && (
        <p className={notice.good ? 'toast' : 'toast bad'} role={notice.good ? undefined : 'alert'}>
          {notice.text}
          {notice.hash && <TxLink hash={notice.hash} />}
          <button type="button" className="icon-button" aria-label="Dismiss" title="Dismiss" onClick={clear}>
            <Icon name="close" />
          </button>
        </p>
      )}
    </div>
  )
}

/** On mainnet a wallet must add USDC before it can receive any. */
function AddDollar({ account }) {
  if (!account.wallet.needsDollar) return null
  return (
    <section className="collect">
      <p>This wallet can’t hold USDC yet. Adding it sets aside 0.5 XLM.</p>
      <button
        type="button"
        className="button"
        disabled={Boolean(account.busy)}
        onClick={() =>
          account.run('Adding USDC', 'Your wallet can hold USDC now.', () => addDollar(account.signer))
        }
      >
        Add USDC
      </button>
    </section>
  )
}

/** Cash the contract is holding for this wallet, from any role. */
function Collect({ account }) {
  return account.wallet.credits.map(({ fund, amount: credit }) => (
    <section className="collect" key={fund.id}>
      <p>
        <b>{usd(credit)}</b> is waiting for you from your {fund.title} loans.
      </p>
      <button
        type="button"
        className="button"
        disabled={Boolean(account.busy)}
        onClick={() =>
          account.run('Collecting your dollars', `${usd(credit)} is in your wallet.`, () =>
            withdraw(account.signer, fund),
          )
        }
      >
        Collect
      </button>
    </section>
  ))
}

function Desk({ path, signer, onLeave }) {
  const [settings, setSettings] = useState(false),
    [name, setName] = useName(signer.publicKey()),
    [fund, setFund] = useFund()
  const read = useAccount(signer, fund)
  const live = { ...read, fund, setFund, name, setName, openSettings: () => setSettings(true) }
  const Screen =
    {
      '/app/lend': Lend,
      '/app/buy': Back,
      '/app/back': Back,
      '/app/activity': Activity,
      '/app/profile': Profile,
    }[path] ?? Portfolio
  const { status } = live
  const empty =
    isTest &&
    (status === 'new' || (status === 'ready' && !mainHolding(live).approved && !mainHolding(live).shares))
  const holdings = live.holdings || (empty && Object.fromEntries(funds.map((f) => [f.id, NOTHING])))
  const money = live.money || (empty && PENNILESS)
  // What is on screen is the chosen fund, next to dollars and loans from all of them.
  const account = {
    ...live,
    holdings,
    settingUp: empty,
    wallet: holdings && money && { ...holdings[fund.id], ...money },
    market: live.market && forFund(live.market, fund),
    everywhere: live.market,
  }
  const { wallet } = account
  const picks = path !== '/app/activity' && path !== '/app/profile'
  return (
    <div className="app">
      <Bar path={path} account={account} onLeave={onLeave} />
      <main id="main">
        {status === 'loading' && (
          <div className="loading" role="status">
            <span className="sr">Reading your wallet from the ledger</span>
            <i />
            <i />
            <i />
          </div>
        )}
        {status === 'failed' && (
          <section className="setup">
            <h1>Stellar didn’t answer.</h1>
            <p>{account.error}</p>
            <button type="button" className="button" onClick={account.refresh}>
              Try again
            </button>
          </section>
        )}
        {empty && <Setup account={account} />}
        {wallet && (
          <>
            <AddDollar account={account} />
            <Collect account={account} />
            {picks && <FundPicker account={account} />}
            {picks && !empty && <GetFund account={account} />}
            <Screen key={fund.id} account={account} />
          </>
        )}
        {!empty && status === 'new' && (
          <section className="setup">
            <h1>This wallet has no XLM.</h1>
            <p>Send it a little XLM to open the account, then come back.</p>
          </section>
        )}
      </main>
      <Settings account={account} open={settings} onClose={() => setSettings(false)} onLeave={onLeave} />
      <Notice account={account} />
    </div>
  )
}

export default function App({ path }) {
  const [signer, setSigner] = useState(isLive ? resume : null)
  const leave = () => {
    disconnect()
    setSigner(null)
  }
  // Nothing behind this door loads until a wallet is connected.
  return signer ? (
    <Desk key={signer.publicKey()} path={path} signer={signer} onLeave={leave} />
  ) : (
    <Gate onEnter={setSigner} />
  )
}
