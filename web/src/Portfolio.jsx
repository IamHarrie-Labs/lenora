import { useState } from 'react'
import { deadlineLink } from './calendar.js'
import { contractUrl } from './chain.js'
import { fundOf } from './funds.js'
import { borrow, deliver, ONE, repay, settleWhenDue, unlock } from './lenora.js'
import { idKey } from './market.js'
import { buyers, lengths, mostFor, priceUp } from './terms.js'
import { Started, startedAll } from './Profile.jsx'
import {
  Choices,
  day,
  dayTime,
  Empty,
  Fan,
  Field,
  Icon,
  parse,
  part,
  percent,
  plain,
  Rows,
  term,
  units,
  until,
  usd,
  useNow,
} from './ui.jsx'

const OPEN = 0,
  REPAID = 1,
  DEFAULTED = 2,
  DELIVERY = 3,
  UNLOCK = 4

export function LoanRow({ loan, account, as = 'borrower' }) {
  const now = useNow()
  const { run, signer, busy, wallet } = account
  const { unit, safes } = fundOf(loan.id)
  const ends = Number(loan.deadline) * 1000,
    late = loan.status === OPEN && now >= ends,
    left = ends - now
  const act = (label, doing, done, work, plainButton) => (
    <button
      type="button"
      className={plainButton ? 'button plain' : 'button'}
      disabled={Boolean(busy)}
      onClick={() => run(doing, done, work)}
    >
      {label}
    </button>
  )
  const short = as === 'borrower' && loan.status === OPEN && wallet.cash < loan.due
  const owing =
    loan.status === REPAID || loan.status === UNLOCK
      ? 'repaid'
      : loan.status !== OPEN
        ? { borrower: 'covered by the buyer', lender: 'paid to you', buyer: 'paid from your cash' }[as]
        : late
          ? 'wasn’t repaid'
          : { borrower: 'to repay', lender: 'owed to you', buyer: 'covered by your cash' }[as]
  const status =
    loan.status === OPEN
      ? late
        ? 'Overdue'
        : 'Open'
      : ['', 'Repaid', 'Defaulted', 'Shares on the way', 'Repaid, unlocking'][loan.status]
  return (
    <li
      className={`loan ${loan.status === OPEN && !late && left < 86_400_000 ? 'soon' : ''} ${late ? 'late' : ''}`}
    >
      <div className="loan-main">
        <p className="amount">{usd(loan.due)}</p>
        <p>{owing}</p>
      </div>
      <dl>
        <div>
          <dt>{loan.status === OPEN ? 'Locked' : 'Shares'}</dt>
          <dd>
            {units(loan.shares)} {unit}
          </dd>
        </div>
        <div>
          <dt>{loan.status === OPEN ? (late ? 'Deadline passed' : 'Time left') : 'Deadline'}</dt>
          <dd title={dayTime(ends)}>{loan.status === OPEN && !late ? until(ends, now) : dayTime(ends)}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd className={`status s${late ? 'late' : loan.status}`}>{status}</dd>
        </div>
      </dl>
      <div className="loan-act">
        {as === 'borrower' &&
          loan.status === OPEN &&
          !late &&
          !short &&
          act(
            `Repay ${usd(loan.due)}`,
            'Repaying your loan',
            safes ? `Repaid. Your ${unit} is back in your wallet.` : 'Repaid. Your shares are unlocked.',
            () => repay(signer, loan.id),
          )}
        {as === 'borrower' && loan.status === OPEN && left > 3_600_000 && (
          <a
            className="remind"
            download="lenora-deadline.ics"
            href={deadlineLink({
              id: idKey(loan.id),
              ends,
              amount: usd(loan.due),
              link: `${location.origin}/app`,
            })}
          >
            <Icon name="calendar" /> Add deadline to calendar
          </a>
        )}
        {short && !late && <p className="note bad">You need {usd(loan.due - wallet.cash)} more</p>}
        {late &&
          act(
            'Close the loan',
            'Closing the loan',
            'Closed. Everyone has been paid what they were owed.',
            () => settleWhenDue(signer, loan.id),
          )}
        {loan.status === DELIVERY &&
          act(
            'Deliver the shares',
            'Delivering the shares',
            'The shares are with the buyer.',
            () => deliver(signer, loan.id),
            true,
          )}
        {loan.status === UNLOCK &&
          act(
            'Unlock the shares',
            'Unlocking the shares',
            safes ? `Your ${unit} is back in your wallet.` : 'The shares are unlocked.',
            () => unlock(signer, loan.id),
            true,
          )}
      </div>
    </li>
  )
}

export function Loans({ loans, account, as, empty }) {
  const [all, setAll] = useState(false)
  const active = loans.filter((l) => l.status !== REPAID && l.status !== DEFAULTED),
    past = loans.filter((l) => !active.includes(l))
  const list = (some) => (
    <ul className="loans">
      {some.map((l) => (
        <LoanRow key={idKey(l.id)} loan={l} account={account} as={as} />
      ))}
    </ul>
  )
  return (
    <>
      {active.length ? list(active) : empty}
      {past.length > 0 && (
        <button type="button" className="more" aria-expanded={all} onClick={() => setAll(!all)}>
          {past.length} finished {past.length === 1 ? 'loan' : 'loans'} <Icon name="down" />
        </button>
      )}
      {all && list(past)}
    </>
  )
}

function Ticket({ account, onPreview }) {
  const { wallet, market, me, run, busy, signer, fund } = account
  const offers = lengths(market.offers, me),
    bids = buyers(market.bids, me)
  const { free } = wallet
  const [length, setLength] = useState(null),
    [price, setPrice] = useState(null)
  // Until someone types, suggest a quarter of their shares and most of what those can borrow.
  const [typedShares, setShares] = useState(null),
    [typedCash, setCash] = useState(null)
  const sharesText = typedShares ?? (free > 0n ? plain(part(free, 4n)) : '')
  const [opened] = useState(Date.now)
  const offer =
    offers.find((o) => o.term_secs === length) ?? offers.find((o) => o.term_secs >= 86_400n) ?? offers[0]
  const bid = bids.find((b) => b.price === price) ?? bids[0]
  const shares = parse(sharesText),
    most = mostFor(shares, offer, bid)
  const wholeCents = (raw) => plain((raw / 100_000n) * 100_000n),
    suggested = part((most * 8n) / 5n, 2n)
  const cashText = typedCash ?? (most > 0n ? wholeCents(suggested) : '')
  const cash = parse(cashText)
  const change = (text) => {
    setShares(text)
    onPreview(parse(text) ?? 0n)
  }

  if (!offer || !bid)
    return (
      <section className="ticket">
        <Empty title="Nothing to borrow right now">
          {offer ? 'No approved buyer has cash free.' : 'No lender has cash free.'} New terms appear here as
          soon as someone posts them.
        </Empty>
      </section>
    )

  const sharesError =
    sharesText &&
    (shares === null ? 'Enter a number.' : shares > free ? `You have ${units(free)} free to lock.` : '')
  const cashError =
    cashText &&
    (cash === null
      ? 'Enter an amount.'
      : shares > 0n && cash > most
        ? `${usd(most)} is the most these shares cover.`
        : '')
  const good = shares > 0n && cash > 0n && !sharesError && !cashError
  const q = good ? priceUp(shares, cash, offer, bid) : null
  const tiny = q && q.received <= 0n
  const enoughCover = !q || q.cover <= bid.cash
  const submit = async (e) => {
    e.preventDefault()
    const done = await run(
      'Opening your loan',
      fund.safes
        ? `${usd(q.received)} is in your wallet. Your ${fund.unit} is in your own safe.`
        : `${usd(q.received)} is in your wallet. Your shares didn’t move.`,
      () => borrow(signer, { offer: offer.id, bid: bid.id, shares, principal: cash }),
    )
    if (done) {
      change('')
      setCash(null)
    }
  }
  return (
    <form className="ticket" onSubmit={submit}>
      <h2>Borrow</h2>
      <Field
        id="shares"
        label={fund.safes ? `${fund.unit} to lock` : 'Shares to lock'}
        unit={fund.unit}
        value={sharesText}
        onChange={change}
        error={sharesError}
        hint={`${units(free)} free in your wallet`}
        whole={free}
      />
      <Field
        id="cash"
        label="Dollars to borrow"
        unit="USD"
        value={cashText}
        onChange={setCash}
        error={cashError}
        hint={shares > 0n && !sharesError ? `Up to ${usd(most)}` : 'Choose your shares first'}
        onMax={most > 0n && !sharesError ? () => setCash(wholeCents(most)) : null}
      />
      <Choices
        legend="Repay within, and the interest"
        value={offer.term_secs}
        onChange={setLength}
        options={offers.map((o) => ({
          value: o.term_secs,
          title: term(o.term_secs),
          note: percent(o.interest_bps),
        }))}
      />
      <Choices
        legend="If you don’t repay, the buyer pays per share"
        value={bid.price}
        onChange={setPrice}
        options={bids.map((b) => ({
          value: b.price,
          title: usd(b.price),
          note: `${percent(b.fee_bps)} fee now`,
        }))}
      />
      {q && !tiny && enoughCover && (
        <div className="terms">
          <Rows
            items={[
              ['You receive now', usd(q.received), true],
              ['Buyer’s fee, taken from it', usd(q.fee)],
              [
                `You repay by ${offer.term_secs < 86_400n ? dayTime(opened + Number(offer.term_secs) * 1000) : day(opened + Number(offer.term_secs) * 1000)}`,
                usd(q.due),
              ],
              ['If you don’t, you still get', usd(q.surplus)],
            ]}
          />
        </div>
      )}
      {tiny && (
        <p className="note bad">The buyer’s fee is more than this loan. Borrow more, or lock fewer shares.</p>
      )}
      {!enoughCover && <p className="note bad">This buyer can cover {usd(bid.cash)}. Lock fewer shares.</p>}
      <button className="button wide" disabled={!good || tiny || !enoughCover || Boolean(busy)}>
        {busy ??
          (q && !tiny ? `Lock ${units(shares)} ${fund.unit} and borrow ${usd(cash)}` : 'Enter an amount')}
      </button>
      <p className="note">
        {fund.safes
          ? `Your ${fund.unit} waits in a safe of your own until you repay.`
          : 'Your shares stay in your wallet, locked, until you repay.'}
      </p>
    </form>
  )
}

export function Portfolio({ account }) {
  const { wallet, market, me, fund } = account
  const [preview, setPreview] = useState(0n)
  const loans = market.loans.filter((l) => l.borrower === me)
  const due = loans.filter((l) => l.status === OPEN && Number(l.deadline) * 1000 > Date.now())
  const owed = due.reduce((n, l) => n + l.due, 0n)
  const next = due.sort((a, b) => Number(a.deadline - b.deadline))[0]
  const bid = buyers(market.bids, me)[0]
  const { free } = wallet
  const looking = preview > 0n && preview <= free ? preview : 0n
  const held = Number(wallet.shares)
  return (
    <div className="portfolio">
      <section className="holding">
        <div>
          <h1>{fund.safes ? `Your ${fund.title}` : 'Your fund'}</h1>
          <p className="big">
            {units(wallet.shares)} <small>shares</small>
          </p>
          {bid && (
            <p className="worth">{usd((wallet.shares * bid.price) / ONE)} at today’s best locked price</p>
          )}
          {fund.safes && wallet.locked > 0n && (
            <a className="safe-link" href={contractUrl(wallet.safe)} target="_blank" rel="noreferrer">
              See your safe <Icon name="out" size={16} />
            </a>
          )}
        </div>
        <Fan
          locked={Number(wallet.locked)}
          total={held}
          preview={Number(looking)}
          label={`${units(wallet.locked)} of ${units(wallet.shares)} shares locked`}
        >
          <b>{units(wallet.locked + looking)}</b>
          <span>{looking ? 'would be locked' : fund.safes ? 'in your safe' : 'locked'}</span>
        </Fan>
        <dl className="figures">
          <div>
            <dt>Dollars</dt>
            <dd>{usd(wallet.cash)}</dd>
          </div>
          <div>
            <dt>{fund.safes ? `Free ${fund.unit}` : 'Free shares'}</dt>
            <dd>{units(free)}</dd>
          </div>
          <div>
            <dt>You owe</dt>
            <dd>{usd(owed)}</dd>
          </div>
          <div>
            <dt>Next deadline</dt>
            <dd>{next ? dayTime(Number(next.deadline) * 1000) : 'None'}</dd>
          </div>
        </dl>
      </section>
      <Ticket account={account} onPreview={setPreview} />
      {!startedAll(account) && <Started account={account} />}
      <section className="book">
        <h2>Your loans</h2>
        <Loans
          loans={loans}
          account={account}
          as="borrower"
          empty={
            <Empty title="No open loans">
              {fund.safes
                ? `Lock some ${fund.unit} to borrow against it. It waits in a safe of your own.`
                : 'Lock some shares to borrow against them. They’ll stay in this wallet.'}
            </Empty>
          }
        />
      </section>
    </div>
  )
}
