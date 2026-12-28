// The lender's and buyer's screens, and everyone's history.
import { useState } from 'react'
import { addAsset } from './chain.js'
import { fundOf } from './funds.js'
import { cancelBid, cancelOffer, ONE, postBid, postOffer, regainApproval } from './lenora.js'
import { idKey } from './market.js'
import { isTest } from './network.js'
import { Loans } from './Portfolio.jsx'
import {
  Choices,
  dayTime,
  Empty,
  Field,
  parse,
  part,
  percent,
  plain,
  term,
  TxLink,
  units,
  usd,
} from './ui.jsx'

const DAY = 86_400n
const SMALL = 20n * ONE // other people’s leftovers below this stay out of the lists
const bpsOf = (text) => {
  const n = parse(text)
  return n === null ? null : Number(n / 100_000n)
}

const Cash = ({ account }) => (
  <p className="cash-line">
    You have <b>{usd(account.wallet.cash)}</b>
  </p>
)

function Standing({ title, rows, empty, head }) {
  return (
    <section className="book">
      <h2>{title}</h2>
      {rows.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {head.map((h) => (
                  <th key={h} scope="col">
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
  const { market, me, wallet, run, signer, busy, fund } = account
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
  const funded = market.loans.filter((l) => l.lender === me)
  const yours = (
    <section className="book">
      <h2>Loans you funded</h2>
      <Loans
        loans={funded}
        account={account}
        as="lender"
        empty={<Empty title="None yet">When someone borrows from your offer, the loan appears here.</Empty>}
      />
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
        <h1>Lend at a fixed rate</h1>
        <p>
          You don’t need the fund issuer’s approval, because you never hold the fund. A buyer’s cash is locked
          to repay you before yours goes out.
        </p>
      </div>
      <form className="ticket" onSubmit={submit}>
        <h2>New offer</h2>
        <Cash account={account} />
        <Field
          id="offer-cash"
          label="Dollars to lend"
          unit="USD"
          value={cashText}
          onChange={setCash}
          error={cashError}
          hint="Take back what isn’t borrowed at any time"
          whole={wallet.cash}
        />
        <Field
          id="offer-rate"
          label="Interest for the whole loan"
          unit="%"
          value={rateText}
          onChange={setRate}
          error={rateError}
          hint={good ? `${usd(earn)} if all of it is borrowed` : 'Fixed when the loan opens'}
        />
        <Choices
          legend="Loan length"
          value={length}
          onChange={setLength}
          options={[...(isTest ? [300n] : []), 7n * DAY, 14n * DAY, 30n * DAY].map((t) => ({
            value: t,
            title: term(t),
            note:
              good && t >= DAY
                ? `${percent(Math.round((bps * 365) / (Number(t) / 86_400)))} a year`
                : t < DAY
                  ? 'Quick'
                  : 'Fixed',
          }))}
        />
        <button className="button wide" disabled={!good || Boolean(busy)}>
          {busy ?? (good ? `Offer ${usd(cash)}` : 'Enter an amount')}
        </button>
      </form>
      {funded.length > 0 && yours}
      <Standing
        title={fund.safes ? `Offers against ${fund.title}` : 'Offers in the market'}
        head={['Available', 'Interest', 'Length', 'Lender', '']}
        empty={<Empty title="No offers yet">Be the first to lend.</Empty>}
        rows={offers.map((o) => (
          <tr key={idKey(o.id)}>
            <td>{usd(o.cash)}</td>
            <td>{percent(o.interest_bps)}</td>
            <td>{term(o.term_secs)}</td>
            <td>
              {o.lender === me ? (
                <b>You</b>
              ) : (
                <code>
                  {o.lender.slice(0, 4)}…{o.lender.slice(-4)}
                </code>
              )}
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
      {!funded.length && yours}
    </div>
  )
}

export function Back({ account }) {
  const { market, me, wallet, run, signer, busy, fund } = account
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
  const backed = market.loans.filter((l) => l.buyer === me)
  const yours = (
    <section className="book">
      <h2>Loans you back</h2>
      <Loans
        loans={backed}
        account={account}
        as="buyer"
        empty={<Empty title="None yet">When a loan uses your cash as cover, it appears here.</Empty>}
      />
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
        <h1>Get paid to stand by</h1>
        <p>
          Lock cash behind other people’s loans and collect a fee on each. If a loan ends unpaid, you buy its
          shares at your price.
        </p>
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
        <Cash account={account} />
        <Field
          id="bid-cash"
          label="Dollars to lock"
          unit="USD"
          value={cashText}
          onChange={setCash}
          error={cashError}
          hint="Take back what isn’t backing a loan at any time"
          whole={wallet.cash}
        />
        <Field
          id="bid-price"
          label={fund.safes ? `Price you’ll pay per ${fund.unit}` : 'Price you’ll pay per share'}
          unit="USD"
          value={priceText}
          onChange={setPrice}
          error={priceError}
          hint={
            cash > 0n && price > 0n
              ? `Buys up to ${units((cash * ONE) / price)} ${fund.unit}`
              : 'Fixed for every loan you back'
          }
        />
        <Field
          id="bid-fee"
          label="Your fee"
          unit="%"
          value={feeText}
          onChange={setFee}
          error={feeError}
          hint={
            good
              ? `${usd((cash * BigInt(fee)) / 10_000n)} each time all of it backs a loan`
              : 'Of the cash you lock for a loan'
          }
        />
        <button className="button wide" disabled={!good || Boolean(busy)}>
          {busy ?? (good ? `Lock ${usd(cash)}` : 'Enter an amount')}
        </button>
        <p className="note">If a loan ends unpaid, you buy its shares at this price.</p>
      </form>
      {backed.length > 0 && yours}
      <Standing
        title={fund.safes ? `Buyers of ${fund.title}` : 'Buyers in the market'}
        head={['Cash ready', 'Price', 'Fee', 'Buyer', '']}
        empty={<Empty title="No buyers yet">Borrowing needs at least one.</Empty>}
        rows={bids.map((b) => (
          <tr key={idKey(b.id)}>
            <td>{usd(b.cash)}</td>
            <td>{usd(b.price)}</td>
            <td>{percent(b.fee_bps)}</td>
            <td>
              {b.buyer === me ? (
                <b>You</b>
              ) : (
                <code>
                  {b.buyer.slice(0, 4)}…{b.buyer.slice(-4)}
                </code>
              )}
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
      {!backed.length && yours}
    </div>
  )
}

const SAY = {
  offer_posted: (d) => ['Offer posted', usd(d.cash)],
  bid_posted: (d) => ['Bid posted', `${usd(d.cash)} at ${usd(d.price)} a share`],
  loan_opened: (d, unit) => ['Loan opened', `${usd(d.principal)} against ${units(d.shares)} ${unit}`],
  loan_repaid: (d) => ['Loan repaid', d.unlocked ? 'Shares unlocked' : 'Waiting to unlock'],
  shares_unlocked: () => ['Shares unlocked', ''],
  loan_defaulted: (d) => [
    'Loan closed after the deadline',
    `${usd(d.paid_to_lender)} to the lender, ${usd(d.surplus_to_borrower)} to the borrower`,
  ],
  shares_delivered: (d, unit) => ['Shares delivered', `${units(d.shares)} ${unit} to the buyer`],
}

export function Activity({ account }) {
  const { market, me } = account
  const mine = new Set(
    market.loans.filter((l) => [l.borrower, l.lender, l.buyer].includes(me)).map((l) => idKey(l.id)),
  )
  const events = market.events.filter(
    (e) =>
      e.id.owner === me ||
      (mine.has(idKey(e.id)) && e.name.startsWith('loan')) ||
      (mine.has(idKey(e.id)) && e.name.startsWith('shares')),
  )
  return (
    <div className="desk one">
      <div className="desk-head">
        <h1>Activity</h1>
        <p>This wallet’s loans, offers and bids from the last week, from Stellar’s own record.</p>
      </div>
      <section className="book">
        {events.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {['What happened', 'Details', 'When', ''].map((h) => (
                    <th key={h} scope="col">
                      {h || <span className="sr">Link</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.map((e, i) => {
                  const [what, detail] = SAY[e.name]?.(e.data, fundOf(e.id).unit) ?? [e.name, '']
                  return (
                    <tr key={i}>
                      <td>
                        <b>{what}</b>
                      </td>
                      <td>{detail}</td>
                      <td>{dayTime(e.at)}</td>
                      <td>
                        <TxLink hash={e.hash} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Nothing yet">Your loans, offers and bids will be listed here.</Empty>
        )}
      </section>
    </div>
  )
}
