import { useCallback, useEffect, useRef, useState } from 'react'
import { addDollar, exists } from './chain.js'
import { balances, getTestFunds, withdraw } from './lenora.js'
import { readMarket } from './market.js'
import { isLive, isTest } from './network.js'
import { Menu } from './Menu.jsx'
import { Gate } from './Gate.jsx'
import { Portfolio } from './Portfolio.jsx'
import { Pill, Profile, Rail, useName } from './Profile.jsx'
import { Settings } from './Settings.jsx'
import { Activity, Back, Lend } from './Desk.jsx'
import { explain } from './terms.js'
import { Icon, Mark, TxLink, usd } from './ui.jsx'
import { disconnect, resume } from './wallets.js'

const TABS = [
  ['/app', 'Portfolio', 'shell'],
  ['/app/lend', 'Lend', 'lend'],
  ['/app/buy', 'Buy', 'buy'],
  ['/app/activity', 'Activity', 'activity'],
]
const REFRESH = 12_000
const NOTHING = {
  shares: 0n,
  locked: 0n,
  free: 0n,
  cash: 0n,
  credit: 0n,
  needsDollar: false,
  approved: false,
}

/** Everything about the connected wallet, kept fresh from the ledger. */
function useAccount(signer) {
  const [state, setState] = useState({ status: 'loading' })
  const [busy, setBusy] = useState(null)
  const [notice, setNotice] = useState(null)
  const me = signer?.publicKey(),
    turn = useRef(0),
    shown = useRef(0)

  const refresh = useCallback(async () => {
    if (!me) return
    const mine = ++turn.current
    // Answers can arrive out of order. Show each one unless a newer one is already up.
    const newest = () => mine > shown.current && Boolean((shown.current = mine))
    try {
      const opened = await exists(me)
      const [mineNow, market] = await Promise.all([opened ? balances(me) : null, readMarket(me)])
      if (newest()) setState({ status: opened ? 'ready' : 'new', wallet: mineNow, market })
    } catch (e) {
      if (newest())
        setState((s) => (s.wallet ? { ...s, stale: true } : { status: 'failed', error: explain(e) }))
    }
  }, [me])

  useEffect(() => {
    setState({ status: 'loading' })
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
        await refresh()
        setNotice({ good: true, text: done, hash: result?.hash })
        return result ?? true
      } catch (e) {
        await refresh()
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
        <Mark height={30} />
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
  const { credit } = account.wallet
  if (!credit) return null
  return (
    <section className="collect">
      <p>
        <b>{usd(credit)}</b> is waiting for you in Lenora.
      </p>
      <button
        type="button"
        className="button"
        disabled={Boolean(account.busy)}
        onClick={() =>
          account.run('Collecting your dollars', `${usd(credit)} is in your wallet.`, () =>
            withdraw(account.signer),
          )
        }
      >
        Collect
      </button>
    </section>
  )
}

function Desk({ path, signer, onLeave }) {
  const [settings, setSettings] = useState(false),
    [name, setName] = useName(signer.publicKey())
  const live = { ...useAccount(signer), name, setName, openSettings: () => setSettings(true) }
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
    isTest && (status === 'new' || (status === 'ready' && !live.wallet.approved && live.wallet.shares === 0n))
  const account = empty ? { ...live, wallet: live.wallet ?? NOTHING, settingUp: true } : live
  const { wallet } = account
  return (
    <div className="app">
      <Bar path={path} account={account} onLeave={onLeave} />
      <Rail path={path} account={account} />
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
            <Screen account={account} />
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
