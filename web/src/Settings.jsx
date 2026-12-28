import { useEffect, useRef, useState } from 'react'
import { Contracts } from './Docs.jsx'
import { mainFund } from './funds.js'
import { mainHolding } from './Funds.jsx'
import { regainApproval } from './lenora.js'
import { isTest, network } from './network.js'
import { Address, Approval, Avatar, Name } from './Profile.jsx'
import { Icon, Mark } from './ui.jsx'

const Row = ({ title, note, children }) => (
  <div className="set-row">
    <div>
      <b>{title}</b>
      {note && <small>{note}</small>}
    </div>
    <div>{children}</div>
  </div>
)
const Go = ({ href, title, note }) => (
  <a className="set-row" href={href} target="_blank">
    <div>
      <b>{title}</b>
      <small>{note}</small>
    </div>
    <Icon name="out" />
  </a>
)

const SECTIONS = [
  [
    'Account',
    'person',
    ({ account, act, onLeave }) => (
      <>
        <div className="set-id">
          <Avatar address={account.me} size={56} />
          <div>
            <Name account={account} />
            <Address account={account} />
          </div>
        </div>
        <div className="set-group">
          <Row title="Signed in with">
            <span>{account.signer.name}</span>
          </Row>
          <Row
            title="Fund approval"
            note={`The issuer of ${mainFund.title} decides who may hold its shares.`}
          >
            {isTest && account.wallet && !mainHolding(account).approved && !account.settingUp ? (
              <button
                type="button"
                className="button plain"
                onClick={() =>
                  act('Requesting approval', 'This wallet is approved.', () => regainApproval(account.signer))
                }
              >
                Request
              </button>
            ) : (
              <Approval ok={mainHolding(account)?.approved} />
            )}
          </Row>
        </div>
        <button type="button" className="set-leave" onClick={onLeave}>
          <Icon name="leave" />
          Disconnect
        </button>
      </>
    ),
  ],
  [
    'Network',
    'network',
    () => (
      <>
        <div className="set-group">
          <Row title="Network" note="Lenora reads and writes Stellar’s public ledger directly.">
            <span>{network.label}</span>
          </Row>
        </div>
        <h3>Contracts</h3>
        <Contracts />
      </>
    ),
  ],
  [
    'Help',
    'help',
    () => (
      <div className="set-group">
        <Go href="/docs" title="Docs" note="How borrowing, lending and buying work" />
        <Go href="/security" title="Security" note="How your shares and money are protected" />
        <Go href="/proof" title="Proof" note="Two unpaid loans, side by side" />
      </div>
    ),
  ],
]

export function Settings({ account, open, onClose, onLeave }) {
  const box = useRef(null),
    [at, setAt] = useState('Account')
  useEffect(() => {
    const d = box.current
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  const act = (...job) => {
    onClose()
    account.run(...job)
  } // the dialog would cover the progress message
  const Body = SECTIONS.find(([name]) => name === at)[2]
  return (
    <dialog
      className="settings"
      ref={box}
      aria-label="Settings"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === box.current) onClose()
      }}
    >
      {open && (
        <div>
          <nav aria-label="Settings">
            {SECTIONS.map(([name, icon]) => (
              <button
                key={name}
                type="button"
                aria-current={at === name ? 'true' : undefined}
                onClick={() => setAt(name)}
              >
                <Icon name={icon} />
                {name}
              </button>
            ))}
            <Mark height={24} />
          </nav>
          <section>
            <header>
              <h2>{at}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close"
                title="Close"
                onClick={onClose}
              >
                <Icon name="close" />
              </button>
            </header>
            <Body account={account} act={act} onLeave={onLeave} />
          </section>
        </div>
      )}
    </dialog>
  )
}
