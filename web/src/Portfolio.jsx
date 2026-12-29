import { useState } from 'react'
import { deadlineLink } from './calendar.js'
import { contractUrl } from './chain.js'
import { fundOf } from './funds.js'
import { borrow, deliver, repay, repayPart, settleWhenDue, unlock } from './lenora.js'
import { idKey } from './market.js'
import { afterPart } from './money.js'
import { isTest } from './network.js'
import { buyers, lengths, mostFor, priceUp, reach, usual } from './terms.js'
import { Started, startedAll } from './Profile.jsx'
import {
  Choices,
  Clock,
  day,
  dayTime,
  Empty,
  Fan,
  Field,
  Icon,
  Money,
  parse,
  part,
  partInCents,
  percent,
  plain,
  Rows,
  Stats,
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

/** Pay any amount of a loan. The most it takes is the whole loan, which closes it. */
function PayPart({ loan, account, onDone }) {
  const { unit, safes } = fundOf(loan.id)
  const { run, signer, busy, wallet } = account
  const most = wallet.cash < loan.due ? wallet.cash : loan.due
  const [text, setText] = useState(() => plain(partInCents(most, 2n)))
  const amount = parse(text)
  const error =
    text &&
    (amount === null
      ? 'Enter an amount.'
      : amount > loan.due
        ? `You owe ${usd(loan.due)}.`
        : amount > wallet.cash
          ? `You have ${usd(wallet.cash)}.`
          : '')
  const good = amount > 0n && !error
  const next = good ? afterPart(loan, amount) : { due: loan.due, freed: 0n }
  const submit = async (e) => {
    e.preventDefault()
    const done = await run(
      'Paying your loan',
      `${next.due ? 'Paid' : 'Repaid'}. ${units(next.freed)} ${unit} ${safes ? 'came back to your wallet' : 'unlocked'}.`,
      () => (next.due ? repayPart(signer, loan.id, amount) : repay(signer, loan.id)),
    )
    if (done) onDone()
  }
  return (
    <form className="pay" onSubmit={submit}>
      <Field
        id={`pay-${idKey(loan.id)}`}
        label="Pay now"
        unit="USD"
        value={text}
        onChange={setText}
        error={error}
        whole={most}
        split={partInCents}
      />
      <Rows
        items={[
          ['Unlocks now', `${units(next.freed)} ${unit}`],
          ['Still to repay', usd(next.due), true],
        ]}
      />
      <div className="pay-act">
        <button className="button" disabled={!good || Boolean(busy)}>
          {good ? `Pay ${usd(amount)}` : 'Pay'}
        </button>
        <button type="button" className="button plain" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}

export function LoanRow({ loan, account, as = 'borrower' }) {
  const now = useNow()
  const [paying, setPaying] = useState(false)
  const { run, signer, busy, wallet, market } = account
  const { unit, safes } = fundOf(loan.id)
  const ends = Number(loan.deadline) * 1000,
    late = loan.status === OPEN && now >= ends,
    left = ends - now
  const opened = market.events.find((e) => e.name === 'loan_opened' && idKey(e.id) === idKey(loan.id))?.at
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
  const mine = as === 'borrower' && loan.status === OPEN && !late
  const short = mine && wallet.cash < loan.due
  // A finished loan shows everything that was paid for it, including earlier parts.
  const closed = loan.status === REPAID || loan.status === UNLOCK || (as === 'lender' && loan.status !== OPEN)
  const shares = `${units(loan.shares)} ${unit}`
  const owing =
    loan.status === REPAID || loan.status === UNLOCK
      ? 'repaid'
      : loan.status !== OPEN
        ? { borrower: 'covered by the buyer', lender: 'paid to you', buyer: 'paid from your cash' }[as]
        : late
          ? 'wasn’t repaid'
          : {
              borrower: `to unlock ${shares}`,
              lender: `owed to you, against ${shares}`,
              buyer: `covered by your cash, for ${shares}`,
            }[as]
  // Most loans are fine, so only the ones that need something get a badge.
  const badge = late
    ? 'Overdue'
    : { [DELIVERY]: 'Shares not delivered', [UNLOCK]: 'Shares still locked' }[loan.status]
  return (
    <li className={loan.status === OPEN && !late && left < 86_400_000 ? 'loan soon' : 'loan'}>
      <div className="loan-main">
        <p className="amount">{usd(closed ? loan.due + loan.paid : loan.due)}</p>
        <p>{owing}</p>
        {loan.status === OPEN && loan.paid > 0n && <p>{usd(loan.paid)} already paid</p>}
        {badge && <span className="badge">{badge}</span>}
      </div>
      <div className="loan-time">
        <p>
          {loan.status === OPEN && !late && <b>{until(ends, now)} left</b>}
          <span>
            {loan.status === OPEN && !late ? 'due' : 'was due'} {dayTime(ends)}
          </span>
        </p>
        {loan.status === OPEN && !late && opened && <Clock from={opened} to={ends} now={now} />}
      </div>
      <div className="loan-act">
        {mine &&
          !short &&
          !paying &&
          act(
            `Repay ${usd(loan.due)}`,
            'Repaying your loan',
            safes ? `Repaid. Your ${unit} is back in your wallet.` : 'Repaid. Your shares are unlocked.',
            () => repay(signer, loan.id),
          )}
        {mine && !paying && wallet.cash > 0n && (
          <button
            type="button"
            className="button plain"
            disabled={Boolean(busy)}
            onClick={() => setPaying(true)}
          >
            Pay part
          </button>
        )}
        {mine && !paying && left > 3_600_000 && (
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
            <Icon name="calendar" /> Add to calendar
          </a>
        )}
        {short && !paying && <p className="note bad">You need {usd(loan.due - wallet.cash)} more</p>}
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
      {mine && paying && <PayPart loan={loan} account={account} onDone={() => setPaying(false)} />}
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
  const offer = offers.find((o) => o.term_secs === length) ?? usual(offers)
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
        <h2>Borrow</h2>
        <Empty>
          {offer ? 'No approved buyer has cash free right now.' : 'No lender has cash free right now.'}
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
  // The same four lines are always there, so nothing moves while someone types.
  const terms = q && !tiny && enoughCover ? q : { fee: 0n, due: 0n, surplus: 0n, received: 0n }
  const deadline = opened + Number(offer.term_secs) * 1000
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
    <form className="ticket" id="borrow" onSubmit={submit}>
      <h2>Borrow</h2>
      <Field
        id="shares"
        label={fund.safes ? `${fund.unit} to lock` : 'Shares to lock'}
        unit={fund.unit}
        value={sharesText}
        onChange={change}
        error={sharesError}
        whole={free}
      />
      <Field
        id="cash"
        label="Dollars to borrow"
        unit="USD"
        value={cashText}
        onChange={setCash}
        error={cashError}
        onMax={most > 0n && !sharesError ? () => setCash(wholeCents(most)) : null}
      />
      <Choices
        legend="Loan length and interest"
        value={offer.term_secs}
        onChange={setLength}
        options={offers.map((o) => ({
          value: o.term_secs,
          title: term(o.term_secs),
          note: percent(o.interest_bps),
        }))}
      />
      <Choices
        legend="If you don’t repay, the buyer pays"
        list
        value={bid.price}
        onChange={setPrice}
        options={bids.map((b) => ({
          value: b.price,
          title: `${usd(b.price)} a share`,
          note: `${percent(b.fee_bps)} fee now`,
        }))}
      />
      <Rows
        items={[
          [`Repay by ${offer.term_secs < 86_400n ? dayTime(deadline) : day(deadline)}`, usd(terms.due)],
          ['If you don’t, you still get', usd(terms.surplus)],
          ['Buyer’s fee', usd(terms.fee)],
          ['You receive now', usd(terms.received), true],
        ]}
      />
      {tiny && (
        <p className="note bad">The buyer’s fee is more than this loan. Borrow more, or lock fewer shares.</p>
      )}
      {!enoughCover && <p className="note bad">This buyer can cover {usd(bid.cash)}. Lock fewer shares.</p>}
      <button className="button wide" disabled={!good || tiny || !enoughCover || Boolean(busy)}>
        {busy ?? (q && !tiny ? `Lock ${units(shares)} ${fund.unit} and borrow ${usd(cash)}` : 'Borrow')}
      </button>
      {fund.safes && <p className="note">Your {fund.unit} waits in a safe of your own until you repay.</p>}
    </form>
  )
}

/** What someone can borrow now, and how much of the fund is already locked. */
function Holding({ account, preview, owed, next }) {
  const { wallet, market, me, fund } = account
  const { free, locked, shares } = wallet
  const bid = buyers(market.bids, me)[0]
  const most = reach(free, usual(lengths(market.offers, me)), bid)
  const [title, amount, note] =
    shares <= 0n
      ? [
          'You can borrow up to',
          0n,
          isTest
            ? `This wallet holds no ${fund.title} yet.`
            : `Swap some XLM or USDC for ${fund.title} in your wallet to begin.`,
        ]
      : free <= 0n
        ? ['You owe', owed, `All ${units(shares)} ${fund.unit} are locked until you repay.`]
        : ['You can borrow up to', most, !bid && 'No buyer has cash ready.']
  return (
    <section className="holding">
      <div>
        <h1>{title}</h1>
        <p className="big">
          <Money raw={amount} />
        </p>
        {note && <p className="worth">{note}</p>}
        {fund.safes && locked > 0n && (
          <a className="safe-link" href={contractUrl(wallet.safe)} target="_blank" rel="noreferrer">
            See your safe <Icon name="out" size={16} />
          </a>
        )}
      </div>
      <Fan
        locked={Number(locked)}
        total={Number(shares)}
        preview={Number(preview)}
        label={`${units(locked)} of ${units(shares)} ${fund.unit} locked`}
      >
        <b>{units(locked + preview)}</b>
        <span>{preview ? 'would be locked' : fund.safes ? 'in your safe' : 'locked'}</span>
      </Fan>
      <Stats
        items={[
          ['Dollars', <Money key="d" raw={wallet.cash} />],
          ['You owe', <Money key="o" raw={owed} />],
          ['Next deadline', next ? dayTime(Number(next.deadline) * 1000) : 'None'],
        ]}
      />
    </section>
  )
}

export function Portfolio({ account }) {
  const { wallet, market, me } = account
  const [preview, setPreview] = useState(0n)
  const loans = market.loans.filter((l) => l.borrower === me)
  const due = loans.filter((l) => l.status === OPEN && Number(l.deadline) * 1000 > Date.now())
  const owed = due.reduce((n, l) => n + l.due, 0n)
  const next = due.sort((a, b) => Number(a.deadline - b.deadline))[0]
  return (
    <div className="portfolio">
      <Holding
        account={account}
        preview={preview > 0n && preview <= wallet.free ? preview : 0n}
        owed={owed}
        next={next}
      />
      <Ticket account={account} onPreview={setPreview} />
      {loans.length > 0 && (
        <section className="book" id="loans">
          <h2>Your loans</h2>
          <Loans
            loans={loans}
            account={account}
            as="borrower"
            empty={<Empty>You have no open loans.</Empty>}
          />
        </section>
      )}
      {!startedAll(account) && <Started account={account} />}
    </div>
  )
}
