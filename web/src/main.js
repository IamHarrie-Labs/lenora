import { contractUrl, ledgerTime, txUrl, walletFrom } from './chain.js'
import {
  ONE, STATUS, balances, borrow, deliver, getLoan, ids, loseApproval, postBid, postOffer, quote,
  regainApproval, repay, setUpPeople, settle, show, tryToMoveLocked, withdraw,
} from './lenora.js'

import { EXPECTED, compareLoans } from './compare.js'
import recorded from './recorded.json'

const $ = (id) => document.getElementById(id)
const TERMS = { interestBps: 100, feeBps: 50, price: (98n * ONE) / 100n }
const TERM = 120
const TOTAL = 1_000n * ONE

// stage: start -> choose -> open -> closed, or open -> waiting -> closed
const state = {
  stage: 'start', people: null, offers: null, loan: null, loanId: null, skew: 0, ending: null, moved: false,
  shares: 600, dollars: 550, wallets: {}, log: [], busy: '',
}

const usd = (amount) => `$${show(amount)}`
const whole = (amount) => show(amount, 0)
const id = (who) => state.people[who].publicKey()
const now = () => Date.now() / 1000 + state.skew

/** Build an element. Text is always set as text, never as markup. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

// ---- Drawing ----

for (let i = 0; i < 100; i++) {
  const tile = el('span', { className: 'tile' })
  tile.style.setProperty('--i', i)
  $('tiles').append(tile)
}
for (const [name, key] of [
  ['Lenora, the loan contract', 'lenora'],
  ['Test fund, with the narrow lien permission', 'fund'],
  ['Issuer’s list of approved holders', 'rules'],
  ['Test dollar', 'dollar'],
  ['Demo faucet', 'faucet'],
  ['Ordinary loan, for comparison only', 'ordinary'],
]) {
  $('contract-list').append(el('li', {}, name, el('a', {
    href: contractUrl(ids[key]), target: '_blank', rel: 'noopener',
    textContent: `${ids[key].slice(0, 6)}…${ids[key].slice(-6)}`,
  })))
}

function drawWallet() {
  const mine = state.wallets.borrower ?? { shares: TOTAL, locked: 0n, free: TOTAL, cash: null }
  const count = (amount) => Math.round(Number(amount) / Number(ONE) / 10)
  const [held, locked] = [count(mine.shares), count(mine.locked)]
  ;[...$('tiles').children].forEach((tile, i) => {
    tile.className = `tile ${i >= held ? 'gone' : i < locked ? 'locked' : ''}`
  })
  $('tiles').ariaLabel = `${whole(mine.shares)} fund shares in your wallet, ${whole(mine.locked)} locked`
  $('cash').textContent = mine.cash === null ? '' : usd(mine.cash)
  $('tally').replaceChildren(
    el('strong', { textContent: `${whole(mine.shares)} fund shares` }),
    state.stage === 'waiting' ? ` in your wallet. The ${whole(mine.locked)} locked ones now belong to the buyer.`
      : mine.locked > 0n ? `, all still yours. ${whole(mine.locked)} are locked, ${whole(mine.free)} are free.`
      : `${mine.shares < TOTAL ? ' left' : ''}, all free to move.`,
  )
}

const sum = (label, value, main) =>
  el('div', { className: main ? 'main' : '' }, el('dt', { textContent: label }), el('dd', { textContent: value }))

const button = (text, onclick, second) =>
  el('button', { type: 'button', textContent: text, onclick, className: second ? 'second' : '', disabled: !!state.busy })

const note = (text) => el('p', { className: 'note', textContent: text })

const maxDollars = (shares) =>
  Math.floor(Number((BigInt(shares) * TERMS.price * 100n) / 101n) / Number(ONE))

const chosen = () => ({ shares: BigInt(state.shares) * ONE, principal: BigInt(state.dollars) * ONE })

function chooser() {
  const sums = el('dl', { className: 'sums' })
  const sharesOut = el('output', { htmlFor: 'shares' })
  const dollarsOut = el('output', { htmlFor: 'dollars' })
  const dollars = el('input', { type: 'range', id: 'dollars', min: 20, step: 1, disabled: !!state.busy })
  const shares = el('input', { type: 'range', id: 'shares', min: 100, max: 900, step: 50, value: state.shares, disabled: !!state.busy })
  const go = button('', openLoan)
  const update = () => {
    dollars.max = maxDollars(state.shares)
    state.dollars = Math.min(state.dollars, Number(dollars.max))
    dollars.value = state.dollars
    sharesOut.textContent = state.shares
    dollarsOut.textContent = `$${state.dollars}`
    go.textContent = `Lock ${state.shares} shares and borrow $${state.dollars}`
    const q = quote({ ...chosen(), ...TERMS })
    sums.replaceChildren(
      sum('You receive now', usd(q.received), true),
      sum('Buyer’s fee, taken from it', usd(q.fee)),
      sum('You repay within 2 minutes', usd(q.due)),
      sum('If you don’t, you still get', usd(q.surplus)),
    )
  }
  shares.oninput = () => { state.shares = Number(shares.value); update() }
  dollars.oninput = () => { state.dollars = Number(dollars.value); update() }
  update()
  return [
    el('h2', { textContent: 'Choose your loan' }),
    el('div', { className: 'field' }, el('label', { htmlFor: 'shares' }, 'Shares to lock', sharesOut), shares),
    el('div', { className: 'field' }, el('label', { htmlFor: 'dollars' }, 'Dollars to borrow', dollarsOut), dollars),
    sums, go,
  ]
}

function openPanel() {
  const { loan } = state
  if (now() > Number(loan.deadline)) {
    return [
      el('h2', { textContent: 'The deadline has passed' }),
      el('p', { textContent: `The buyer can now take the ${whole(loan.shares)} locked shares at the price they fixed. Their cash repays the lender. Anyone may close the loan.` }),
      button('Close the overdue loan', closeOverdue),
    ]
  }
  return [
    el('h2', { textContent: `Repay ${usd(loan.due)} before the clock runs out` }),
    el('p', { id: 'clock', className: 'clock', role: 'timer' }),
    el('div', { className: 'actions' },
      // Without approval, a move to the buyer would be refused for a different reason.
      ...(state.wallets.buyer.approved ? [
        button('Try to move a locked share', tryMove, true),
        button('Make the buyer lose approval', dropBuyer, true),
      ] : []),
      button(`Repay ${usd(loan.due)}`, repayLoan)),
    note(!state.wallets.buyer.approved
      ? 'The buyer can’t receive shares now. Let the clock run out to see who gets hurt.'
      : state.moved
      ? 'Stellar refused the move. The failed transaction is in your list below.'
      : 'Or don’t repay, and see what happens at zero.'),
  ]
}

function waitingPanel() {
  const q = quote({ shares: state.loan.shares, principal: state.loan.principal, ...TERMS })
  return [
    el('h2', { textContent: 'The lender is repaid. The shares are waiting.' }),
    el('dl', { className: 'sums' }, sum('Lender received', usd(q.due)), sum('Left over, paid to you', usd(q.surplus))),
    el('p', { textContent: `The buyer already paid, but can’t receive shares without the issuer’s approval. The ${whole(state.loan.shares)} shares stay locked for them.` }),
    button('Approve the buyer and deliver', deliverShares),
  ]
}

function closedPanel() {
  const repaid = state.ending === 'repaid'
  const q = quote({ shares: state.loan.shares, principal: state.loan.principal, ...TERMS })
  return [
    el('h2', { textContent: repaid ? 'Repaid. Your shares are unlocked.' : 'The buyer has the shares. The lender is repaid.' }),
    el('dl', { className: 'sums' }, ...(repaid
      ? [sum('Lender received', usd(q.due)), sum('Buyer got back, plus their fee', usd(q.cover + q.fee))]
      : [sum('Lender received', usd(q.due)), sum('Left over, paid to you', usd(q.surplus)), sum('Buyer received', `${whole(state.loan.shares)} shares`)])),
    repaid ? note('The shares never left your wallet, from start to finish.')
      : note('Only the shares you pledged moved. The rest were never touched.'),
    button('Start again with new wallets', start),
  ]
}

const PANELS = {
  start: () => [
    el('h2', { textContent: 'Try it on Stellar’s test network' }),
    el('p', { textContent: 'You’ll borrow against 1,000 test fund shares, try to move them while they’re locked, then repay or let the deadline pass.' }),
    button('Start the demo', start),
    note('Takes about 30 seconds to set up. No wallet, no sign-up, no real money.'),
  ],
  choose: chooser,
  open: openPanel,
  waiting: waitingPanel,
  closed: closedPanel,
}

function drawPeople() {
  if (!state.wallets.borrower) return
  const rows = [['borrower', 'You'], ['lender', 'Lender'], ['buyer', 'Buyer']]
  $('people').replaceChildren(
    el('thead', {}, el('tr', {}, ...['', 'Approved', 'Shares', 'Dollars'].map((textContent) => el('th', { textContent, scope: 'col' })))),
    el('tbody', {}, ...rows.map(([who, label]) => {
      const w = state.wallets[who]
      return el('tr', {}, el('th', { textContent: label, scope: 'row' }),
        ...[w.approved ? 'Yes' : 'No', whole(w.shares), usd(w.cash)].map((textContent) => el('td', { textContent })))
    })),
  )
}

function draw() {
  drawWallet()
  // Redrawing removes the button that was pressed. Move focus to the new heading,
  // so keyboard and screen reader users stay where they were.
  const focused = $('panel').contains(document.activeElement)
  $('panel').replaceChildren(...PANELS[state.stage]())
  const heading = $('panel').querySelector('h2')
  heading.tabIndex = -1
  if (focused) heading.focus({ preventScroll: true })
  $('busy').hidden = !state.busy
  $('busy').textContent = state.busy
  $('live').hidden = !state.wallets.borrower
  drawPeople()
  $('log').replaceChildren(...state.log.map(({ text, hash }) => el('li', {}, text,
    el('a', { href: txUrl(hash), target: '_blank', rel: 'noopener', textContent: 'View', ariaLabel: `View transaction: ${text}` }))))
  tick()
}

function tick() {
  if (state.stage !== 'open') return
  const clock = $('clock')
  const left = Math.ceil(Number(state.loan.deadline) - now())
  if (clock && left >= 0) clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  if (clock && left < 0 && !state.busy) draw()
}
setInterval(tick, 500)

// ---- Surviving a refresh ----

// Only throwaway testnet keys are stored, and only until the tab closes.
const SAVED = `lenora-${ids.lenora}`

function save() {
  const { people, offers, log, moved, shares, dollars } = state
  if (!offers) return
  const secrets = Object.fromEntries(Object.entries(people).map(([who, key]) => [who, key.secret()]))
  try {
    sessionStorage.setItem(SAVED, JSON.stringify({ secrets, offers, log, moved, shares, dollars }))
  } catch { /* Storage is blocked. The demo still works, but a refresh starts over. */ }
}

function savedDemo() {
  try { return JSON.parse(sessionStorage.getItem(SAVED)) } catch { return null }
}

/** Pick up where the tab left off. The network, not the saved copy, says how the loan stands. */
const resume = ({ secrets, ...saved }) => during('Finding your loan…', async () => {
  const people = Object.fromEntries(Object.entries(secrets).map(([who, secret]) => [who, walletFrom(secret)]))
  Object.assign(state, saved, { people })
  await refresh()
  const loanId = { owner: id('borrower'), n: 1 }
  const loan = await getLoan(id('borrower'), loanId).catch((error) => {
    if (error.code === 4) return null
    throw error
  })
  if (!loan) {
    state.stage = 'choose'
    return
  }
  Object.assign(state, { loan, loanId })
  const status = STATUS[loan.status]
  if (status === 'Open') {
    await syncClock()
    state.stage = 'open'
  } else {
    await finish(status === 'Repaid' ? 'repaid' : 'default', status === 'Awaiting delivery' ? 'waiting' : 'closed')
  }
})

// ---- Doing ----

const syncClock = async () => { state.skew = (await ledgerTime()) - Date.now() / 1000 }

const record = (text, { hash }) => { state.log.push({ text, hash }) }

async function refresh() {
  const names = ['borrower', 'lender', 'buyer']
  const found = await Promise.all(names.map((n) => balances(id(n))))
  names.forEach((n, i) => { state.wallets[n] = found[i] })
}

async function during(message, work) {
  state.busy = message
  $('error').hidden = true
  draw()
  try {
    await work()
  } catch (error) {
    console.error(error)
    $('error').textContent = explain(error)
    $('error').hidden = false
  }
  state.busy = ''
  save()
  draw()
}

function explain(error) {
  if (error.code === 12) return 'The deadline passed before your repayment arrived.'
  if (error.code === 13) return 'The network’s clock hasn’t quite reached the deadline. Try again in a few seconds.'
  if (/fetch|network|timed? ?out/i.test(error.message)) return 'Couldn’t reach Stellar’s test network. Check your connection and try again.'
  return /faucet|testnet/.test(error.message) ? error.message : 'That didn’t go through. Please try again.'
}

function start() {
  try { sessionStorage.removeItem(SAVED) } catch { /* Nothing was saved. */ }
  Object.assign(state, { stage: 'start', people: null, offers: null, wallets: {}, loan: null, ending: null, moved: false, log: [] })
  return during('Making three wallets…', async () => {
    state.people = await setUpPeople((step) => {
      state.busy = step === 'wallets' ? 'Handing out test shares and dollars…' : 'Lender and buyer are locking their dollars…'
      $('busy').textContent = state.busy
    })
    const cash = 900n * ONE
    const [offer, bid] = await Promise.all([
      postOffer(state.people.lender, { cash, term: TERM, ...TERMS }),
      postBid(state.people.buyer, { cash, ...TERMS }),
    ])
    record('Lender locked $900 to lend', offer)
    record('Buyer locked $900 to back a loan', bid)
    state.offers = { offer: offer.value, bid: bid.value }
    await refresh()
    state.stage = 'choose'
  })
}

const openLoan = () => during('Locking shares and sending dollars…', async () => {
  const result = await borrow(state.people.borrower, { ...state.offers, ...chosen() })
  record(`You locked ${state.shares} shares and borrowed $${state.dollars}`, result)
  state.loanId = result.value
  state.loan = await getLoan(id('borrower'), result.value)
  await syncClock()
  state.stage = 'open'
  await refresh()
})

const tryMove = () => during('Sending the move to Stellar…', async () => {
  const { free } = state.wallets.borrower
  const { hash, refused } = await tryToMoveLocked(state.people.borrower, id('buyer'), free + ONE)
  record(refused ? 'You tried to move a locked share: refused' : 'You moved a share', { hash })
  state.moved = refused
  if (refused) {
    const wallet = document.querySelector('.wallet')
    wallet.classList.add('refused')
    setTimeout(() => wallet.classList.remove('refused'), 1500)
  }
  await refresh()
})

const repayLoan = () => during('Repaying and unlocking…', async () => {
  record('You repaid, and your shares unlocked', await repay(state.people.borrower, state.loanId))
  await finish('repaid')
})

const closeOverdue = () => during('Closing the overdue loan…', async () => {
  const result = await settle(state.people.lender, state.loanId)
  const { status } = await getLoan(id('borrower'), state.loanId)
  const waiting = STATUS[status] === 'Awaiting delivery'
  record(waiting ? 'The lender was repaid and the shares stayed locked' : 'Shares went to the buyer and the lender was repaid', result)
  await finish('default', waiting ? 'waiting' : 'closed')
})

const dropBuyer = () => during('Removing the buyer’s approval…', async () => {
  record('The buyer lost the issuer’s approval', await loseApproval(state.people.buyer))
  await refresh()
})

const deliverShares = () => during('Delivering the shares…', async () => {
  record('The buyer was approved again', await regainApproval(state.people.buyer))
  record('Shares went to the buyer', await deliver(state.people.lender, state.loanId))
  state.stage = 'closed'
  await refresh()
})

async function finish(ending, stage = 'closed') {
  state.ending = ending
  state.stage = stage
  await refresh()
  await Promise.all([
    ['lender', 'Lender collected their dollars'],
    ['buyer', 'Buyer collected their dollars'],
    ['borrower', 'You collected what was left over'],
  ].filter(([who]) => state.wallets[who].credit > 0n)
    .map(async ([who, text]) => record(text, await withdraw(state.people[who]))))
  await refresh()
}

// ---- Ordinary loan against Lenora ----

const fact = (text, hash) => el('li', {}, el('span', { textContent: text }), ...(hash ? [el('a', {
  href: txUrl(hash), target: '_blank', rel: 'noopener', textContent: 'View', ariaLabel: `View transaction: ${text}`,
})] : []))

function drawComparison({ ordinary, lenora }) {
  const card = (name, className, paid, ...facts) => el('article', { className },
    el('h3', { textContent: name }),
    el('p', { className: 'paid' }, el('strong', { textContent: usd(BigInt(paid)) }), ` of ${usd(EXPECTED.due)} reached the lender`),
    el('ul', {}, ...facts))
  $('results').replaceChildren(
    card('Ordinary loan', 'stuck', ordinary.paid,
      fact(`${whole(BigInt(ordinary.left))} shares left the borrower’s wallet`, ordinary.openHash),
      fact('The lender tried to collect them. The fund refused', ordinary.closeHash),
      fact('The shares are stuck in the loan contract')),
    card('Lenora', 'works', lenora.paid,
      fact(`${whole(BigInt(lenora.kept))} shares locked in the borrower’s wallet`, lenora.openHash),
      fact(`The approved buyer got all ${whole(BigInt(lenora.delivered))}`, lenora.closeHash),
      fact('The lender was paid from the buyer’s locked cash', lenora.paidHash)),
  )
}

const recordedOn = new Date(recorded.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
$('versus-status').textContent = `Showing our run on Stellar testnet from ${recordedOn}. Yours takes about two minutes.`
$('versus-button').onclick = async () => {
  const [go, status, error] = [$('versus-button'), $('versus-status'), $('versus-error')]
  go.disabled = true
  error.hidden = true
  status.className = 'busy'
  try {
    drawComparison(await compareLoans((step) => { status.textContent = step }))
    status.textContent = 'This is your own run. Every link is a transaction you just made.'
  } catch (problem) {
    console.error(problem)
    error.textContent = explain(problem)
    error.hidden = false
    status.textContent = 'Still showing the last finished run.'
  }
  status.className = ''
  go.disabled = false
}
drawComparison(recorded)

draw()
const saved = savedDemo()
if (saved) resume(saved)
