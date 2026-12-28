// The lender's and buyer's screens, and everyone's history.
import { useState } from 'react'
import { addAsset, txUrl } from './chain.js'
import { fundOf } from './funds.js'
import { cancelBid, cancelOffer, ONE, postBid, postOffer, regainApproval } from './lenora.js'
import { idKey } from './market.js'
import { isTest } from './network.js'
import { Loans } from './Portfolio.jsx'
import { Avatar } from './Profile.jsx'
import {
  Choices,
  clockTime,
  dayName,
  Empty,
  Field,
  Icon,
  Money,
  parse,
  part,
  percent,
  plain,
  Rows,
  short,
  Stats,
  term,
  units,
  usd,
} from './ui.jsx'

const DAY = 86_400n
const SMALL = 20n * ONE // other people’s leftovers below this stay out of the lists
const yearly = (bps, secs) => percent(Math.round((bps * 365) / (Number(secs) / 86_400)))
const bpsOf = (text) => {
  const n = parse(text)
  return n === null ? null : Number(n / 100_000n)
}

const total = (list, of) => list.reduce((n, x) => n + of(x), 0n)
/** Your own terms first, then everyone else’s in market order. */
const yoursFirst = (mine) => (a, b) => Number(mine(b)) - Number(mine(a))

const Who = ({ address, me }) => (
  <span className="person">
    <Avatar address={address} size={20} />
    {address === me ? <b>You</b> : <code>{short(address)}</code>}
  </span>
)

/** `head` is a list of [name, class]. */
function Standing({ title, rows, empty, head }) {
  return (
    <section className="book">
      <h2>{title}</h2>
      {rows.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {head.map(([h, kind]) => (
                  <th key={h} scope="col" className={kind}>
                    {h || <span className="sr">Action</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{rows}</tbody>
          </table>
        </div>
      ) : (
        empty
      )}
    </section>
  )
}

export function Lend({ account }) {
  const { market, everywhere, me, wallet, run, signer, busy, fund } = account
  const [typed, setCash] = useState(null),
    cashText = typed ?? (wallet.cash > 0n ? plain(part(wallet.cash, 2n)) : '')
  const [rateText, setRate] = useState('0.5'),
    [length, setLength] = useState(7n * DAY)
  const cash = parse(cashText),
    bps = bpsOf(rateText)
  const cashError =
    cashText && (cash === null ? 'Enter an amount.' : cash > wallet.cash ? 'You don’t have that much.' : '')
  const rateError = bps === null ? 'Enter a percentage.' : bps > 10_000 ? 'The most is 100%.' : ''
  const good = cash > 0n && !cashError && !rateError
  const earn = good ? (cash * BigInt(bps)) / 10_000n : 0n
  const offers = market.offers
    .filter((o) => o.cash >= (o.lender === me ? 1n : SMALL))
    .sort((a, b) => Number(a.term_secs - b.term_secs) || a.interest_bps - b.interest_bps)
    .sort(yoursFirst((o) => o.lender === me))
  const funded = market.loans.filter((l) => l.lender === me),
    open = funded.filter((l) => l.status === 0),
    waiting = total(
      everywhere.offers.filter((o) => o.lender === me),
      (o) => o.cash,
    )
  const yours = funded.length > 0 && (
    <section className="book">
      <h2>Loans you funded</h2>
      <Loans loans={funded} account={account} as="lender" />
    </section>
  )
  const submit = async (e) => {
    e.preventDefault()
    const done = await run('Posting your offer', `${usd(cash)} is ready for borrowers.`, () =>
      postOffer(signer, { cash, interestBps: bps, term: length, fund }),
    )
    if (done) setCash('')
  }
  return (
    <div className="desk">
      <div className="desk-head">
        <h1>Lend</h1>
        <p>
          You earn fixed interest, and a buyer’s cash is locked to repay you before yours goes out. You can
          take back whatever isn’t borrowed at any time.
        </p>
        {(waiting > 0n || open.length > 0) && (
          <Stats
            items={[
              ['In your offers', <Money key="w" raw={waiting} />],
              ['Lent out', <Money key="l" raw={total(open, (l) => l.principal)} />],
              ['Interest due to you', <Money key="i" raw={total(open, (l) => l.due - l.principal)} />],
            ]}
          />
        )}
      </div>
      <form className="ticket" onSubmit={submit}>
        <h2>New offer</h2>
        <Field
          id="offer-cash"
          label="Dollars to lend"
          unit="USD"
          value={cashText}
          onChange={setCash}
          error={cashError}
          hint={`${usd(wallet.cash)} available`}
          whole={wallet.cash}
        />
        <Field
          id="offer-rate"
          label="Interest for the whole loan"
          unit="%"
          value={rateText}
          onChange={setRate}
          error={rateError}
        />
        <Choices
          legend="Loan length"
          value={length}
          onChange={setLength}
          options={[...(isTest ? [300n] : []), 7n * DAY, 14n * DAY, 30n * DAY].map((t) => ({
            value: t,
            title: term(t),
          }))}
        />
        <Rows
          items={[
            ['As a yearly rate', length < DAY ? 'Too short to say' : rateError ? '0%' : yearly(bps, length)],
            ['You get back', usd(good ? cash + earn : 0n)],
            ['You earn if all of it is borrowed', usd(earn), true],
          ]}
        />
        <button className="button wide" disabled={!good || Boolean(busy)}>
          {busy ?? (good ? `Offer ${usd(cash)}` : 'Offer dollars')}
        </button>
      </form>
      {yours}
      <Standing
        title={fund.safes ? `Offers against ${fund.title}` : 'Offers in the market'}
        head={[
          ['Length'],
          ['Interest', 'num'],
          ['A year', 'num extra'],
          ['Available', 'num'],
          ['Lender', 'extra'],
          [''],
        ]}
        empty={<Empty>There are no offers yet.</Empty>}
        rows={offers.map((o) => (
          <tr key={idKey(o.id)}>
            <td>{term(o.term_secs)}</td>
            <td className="num">{percent(o.interest_bps)}</td>
            <td className="num extra">{o.term_secs >= DAY && yearly(o.interest_bps, o.term_secs)}</td>
            <td className="num">{usd(o.cash)}</td>
            <td className="extra">
              <Who address={o.lender} me={me} />
            </td>
            <td>
              {o.lender === me && o.cash > 0n && (
                <button
                  type="button"
                  className="link"
                  disabled={Boolean(busy)}
                  onClick={() =>
                    run('Taking your offer back', `${usd(o.cash)} is back in your wallet.`, () =>
                      cancelOffer(signer, o.id),
                    )
                  }
                >
                  Take back
                </button>
              )}
            </td>
          </tr>
        ))}
      />
    </div>
  )
}

export function Back({ account }) {
  const { market, everywhere, me, wallet, run, signer, busy, fund } = account
  const [typed, setCash] = useState(null),
    cashText = typed ?? (wallet.cash > 0n ? plain(part(wallet.cash, 2n)) : '')
  const [priceText, setPrice] = useState(fund.price),
    [feeText, setFee] = useState('0.4')
  const cash = parse(cashText),
    price = parse(priceText),
    fee = bpsOf(feeText)
  const cashError =
    cashText && (cash === null ? 'Enter an amount.' : cash > wallet.cash ? 'You don’t have that much.' : '')
  const priceError = !(price > 0n) ? 'Enter a price.' : ''
  const feeError = fee === null ? 'Enter a percentage.' : fee > 10_000 ? 'The most is 100%.' : ''
  const good = wallet.approved && cash > 0n && !cashError && !priceError && !feeError
  const bids = market.bids
    .filter((b) => b.cash >= (b.buyer === me ? 1n : SMALL))
    .sort((a, b) => Number(b.price - a.price))
    .sort(yoursFirst((b) => b.buyer === me))
  const backed = market.loans.filter((l) => l.buyer === me),
    open = backed.filter((l) => l.status === 0),
    waiting = total(
      everywhere.bids.filter((b) => b.buyer === me),
      (b) => b.cash,
    )
  const yours = backed.length > 0 && (
    <section className="book">
      <h2>Loans you back</h2>
      <Loans loans={backed} account={account} as="buyer" />
    </section>
  )
  const submit = async (e) => {
    e.preventDefault()
    const done = await run('Locking your cash', `${usd(cash)} is standing by.`, () =>
      postBid(signer, { cash, price, feeBps: fee, fund }),
    )
    if (done) setCash('')
  }
  return (
    <div className="desk">
      <div className="desk-head">
        <h1>Buy</h1>
        <p>
          Your cash covers other people’s loans, and you earn a fee on each one. If a loan isn’t repaid, you
          buy its shares at the price you set. You can take back cash that isn’t covering a loan at any time.
        </p>
        {(waiting > 0n || open.length > 0) && (
          <Stats
            items={[
              ['Cash ready', <Money key="w" raw={waiting} />],
              ['Covering loans', <Money key="c" raw={total(open, (l) => l.cover)} />],
              ['Open loans', open.length],
            ]}
          />
        )}
      </div>
      <form className="ticket" onSubmit={submit}>
        <h2>New bid</h2>
        {!wallet.approved && !account.settingUp && (
          <div className="callout">
            <p>
              {wallet.needsAsset
                ? `You may receive ${fund.title} if a loan ends unpaid, so this wallet has to be able to hold it.`
                : fund.safes
                  ? `The issuer of ${fund.title} doesn’t let this wallet receive it.`
                  : 'Only holders the fund’s issuer approved can buy its shares. This wallet isn’t approved.'}
            </p>
            {wallet.needsAsset && (
              <button
                type="button"
                className="button plain"
                disabled={Boolean(busy)}
                onClick={() =>
                  run(`Adding ${fund.title}`, `This wallet can hold ${fund.title} now.`, () =>
                    addAsset(signer, fund),
                  )
                }
              >
                Add {fund.title}
              </button>
            )}
            {isTest && !fund.safes && (
              <button
                type="button"
                className="button plain"
                disabled={Boolean(busy)}
                onClick={() =>
                  run('Requesting approval', 'This wallet is approved.', () => regainApproval(signer))
                }
              >
                Request approval
              </button>
            )}
          </div>
        )}
        <Field
          id="bid-cash"
          label="Dollars to lock"
          unit="USD"
          value={cashText}
          onChange={setCash}
          error={cashError}
          hint={`${usd(wallet.cash)} available`}
          whole={wallet.cash}
        />
        <Field
          id="bid-price"
          label={fund.safes ? `Price you’ll pay per ${fund.unit}` : 'Price you’ll pay per share'}
          unit="USD"
          value={priceText}
          onChange={setPrice}
          error={priceError}
        />
        <Field id="bid-fee" label="Your fee" unit="%" value={feeText} onChange={setFee} error={feeError} />
        <Rows
          items={[
            ['The most you could buy', `${units(good ? (cash * ONE) / price : 0n)} ${fund.unit}`],
            ['You earn each time all of it is used', usd(good ? (cash * BigInt(fee)) / 10_000n : 0n), true],
          ]}
        />
        <button className="button wide" disabled={!good || Boolean(busy)}>
          {busy ?? (good ? `Lock ${usd(cash)}` : 'Lock dollars')}
        </button>
      </form>
      {yours}
      <Standing
        title={fund.safes ? `Buyers of ${fund.title}` : 'Buyers in the market'}
        head={[
          ['Price'],
          ['Fee', 'num'],
          ['Could buy', 'num extra'],
          ['Cash ready', 'num'],
          ['Buyer', 'extra'],
          [''],
        ]}
        empty={<Empty>There are no buyers yet.</Empty>}
        rows={bids.map((b) => (
          <tr key={idKey(b.id)}>
            <td>{usd(b.price)}</td>
            <td className="num">{percent(b.fee_bps)}</td>
            <td className="num extra">{units((b.cash / b.price) * ONE)}</td>
            <td className="num">{usd(b.cash)}</td>
            <td className="extra">
              <Who address={b.buyer} me={me} />
            </td>
            <td>
              {b.buyer === me && b.cash > 0n && (
                <button
                  type="button"
                  className="link"
                  disabled={Boolean(busy)}
                  onClick={() =>
                    run('Taking your cash back', `${usd(b.cash)} is back in your wallet.`, () =>
                      cancelBid(signer, b.id),
                    )
                  }
                >
                  Take back
                </button>
              )}
            </td>
          </tr>
        ))}
      />
    </div>
  )
}

/** What happened, the detail, the amount, and an icon. */
const SAY = {
  offer_posted: (d) => ['Offer posted', 'Ready for borrowers', d.cash, 'lend'],
  bid_posted: (d) => ['Bid posted', `Buying at ${usd(d.price)} a share`, d.cash, 'buy'],
  loan_opened: (d, unit) => ['Loan opened', `Against ${units(d.shares)} ${unit}`, d.principal, 'shell'],
  loan_repaid: (d, unit, loan) => [
    'Loan repaid',
    d.unlocked ? 'Shares unlocked' : 'Waiting to unlock',
    loan?.due,
    'check',
  ],
  shares_unlocked: (d, unit, loan) => [
    'Shares unlocked',
    loan && `${units(loan.shares)} ${unit}`,
    null,
    'check',
  ],
  loan_defaulted: (d) => [
    'Loan closed after the deadline',
    `The borrower received ${usd(d.surplus_to_borrower)}`,
    d.paid_to_lender,
    'calendar',
  ],
  shares_delivered: (d, unit) => ['Shares delivered', `${units(d.shares)} ${unit} to the buyer`, null, 'out'],
}

export function Activity({ account }) {
  const { market, me } = account
  const mine = new Map(
    market.loans.filter((l) => [l.borrower, l.lender, l.buyer].includes(me)).map((l) => [idKey(l.id), l]),
  )
  const events = market.events.filter(
    (e) =>
      e.id.owner === me ||
      (mine.has(idKey(e.id)) && (e.name.startsWith('loan') || e.name.startsWith('shares'))),
  )
  const byDay = new Map()
  for (const e of events) byDay.set(dayName(e.at), [...(byDay.get(dayName(e.at)) ?? []), e])
  const days = [...byDay]
  return (
    <div className="desk one">
      <div className="desk-head">
        <h1>Activity</h1>
        <p>Your last week, from Stellar’s public record.</p>
      </div>
      {!days.length && (
        <section className="book">
          <h2>Nothing yet</h2>
          <Empty>Your loans, offers and bids will be listed here.</Empty>
        </section>
      )}
      {days.map(([title, list]) => (
        <section className="book" key={title}>
          <h2>{title}</h2>
          <ul className="events">
            {list.map((e) => {
              const [what, detail, amount, icon] = SAY[e.name]?.(
                e.data,
                fundOf(e.id).unit,
                mine.get(idKey(e.id)),
              ) ?? [e.name]
              return (
                <li key={`${e.hash}${e.name}`}>
                  <a href={txUrl(e.hash)} target="_blank" rel="noreferrer">
                    <Icon name={icon ?? 'activity'} />
                    <span>
                      <b>{what}</b>
                      <small>{detail}</small>
                    </span>
                    <b>{amount > 0n && usd(amount)}</b>
                    <time dateTime={new Date(e.at).toISOString()}>{clockTime(e.at)}</time>
                    <Icon name="out" size={16} />
                    <span className="sr">View transaction</span>
                  </a>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
