// One small, real loan on mainnet, opened and repaid with your own money.
//
//   npm run first-loan -- USTRY             show what it needs; sends nothing
//   npm run first-loan -- USTRY --send      really do it
//   npm run first-loan -- USTRY --rehearse  the same loan on testnet with free money
//
// Run it after `npm run launch -- USTRY --send`. The account in DEPLOYER_SECRET
// borrows. A second account, opened for this and closed at the end, lends and
// stands by as the buyer. Everything comes back except the network's fees. If it
// stops halfway, run it again and it carries on from there.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const rehearse = process.argv.includes('--rehearse')
const send = rehearse || process.argv.includes('--send')
process.env.NETWORK = rehearse ? 'testnet' : 'mainnet'
if (!rehearse && existsSync('.env.mainnet')) process.loadEnvFile('.env.mainnet')

const { Asset, Keypair, Operation } = await import('@stellar/stellar-sdk')
const { addAsset, addDollar, addr, call, contractUrl, i128, newWallet, sendClassic, server, txUrl } =
  await import('../web/src/chain.js')
const { funds } = await import('../web/src/funds.js')
const { parse } = await import('../web/src/format.js')
const { network } = await import('../web/src/network.js')
const L = await import('../web/src/lenora.js')
const { ONE, show } = L

const stop = (why) => {
  console.error(`\nStopped: ${why}`)
  process.exit(1)
}
const code = process.argv.slice(2).find((a) => !a.startsWith('--'))
const fund = funds.find((f) => f.id === code && f.safes)
if (!fund) stop(`Lenora isn't open for ${code ?? 'that'} on this network yet.`)

// Small enough that nothing here is worth more than a few dollars.
const SHARES = 2n * ONE
const price = parse(fund.price)
const TERMS = { interestBps: 50, feeBps: 40, price }
const principal = ((((SHARES * price) / ONE) * 95n) / 100n / 100_000n) * 100_000n
const q = L.quote({ shares: SHARES, principal, ...TERMS })
const PARTNER_XLM = 5n * ONE
const partnerCash = principal + q.cover
const extra = q.due - q.received
assert.ok(q.covered && q.received > 0n)

console.log(`\nA first loan against ${show(SHARES)} ${code}, on ${process.env.NETWORK}\n`)
console.log(`  borrow        ${show(principal)} dollars, and repay ${show(q.due)} a moment later`)
console.log(`  you need      ${show(SHARES)} ${code}`)
console.log(`                ${show(partnerCash + extra)} dollars, to play the lender and the buyer too`)
console.log(`                ${show(PARTNER_XLM + 2n * ONE, 0)} XLM, of which most comes back`)
console.log(`  contract      ${contractUrl(fund.lenora)}`)

const { DEPLOYER_SECRET } = process.env
if (send && !rehearse && !DEPLOYER_SECRET) stop('put DEPLOYER_SECRET in .env.mainnet first.')
const me = rehearse ? await newWallet() : DEPLOYER_SECRET && Keypair.fromSecret(DEPLOYER_SECRET)
if (rehearse) {
  await L.getTestDollars(me, 100n * ONE)
  await L.getTestShares(me, fund, { add: true })
}
const xlm = async () => BigInt((await server.getAccountEntry(me.publicKey())).balance.toString())
const SAVED = rehearse ? 'target/first-loan.json' : '.env.first-loan.json' // git ignores both
if (rehearse) rmSync(SAVED, { force: true })
const state = existsSync(SAVED) ? JSON.parse(readFileSync(SAVED, 'utf8')) : { steps: {} }
const start = me && { ...(await L.balances(me.publicKey(), fund)), xlm: await xlm() }
if (me && !Object.keys(state.steps).length) {
  console.log(`\n  ${me.publicKey()}`)
  console.log(`  holds ${show(start.free)} ${code}, ${show(start.cash)} dollars and ${show(start.xlm)} XLM`)
  if (start.free < SHARES || start.cash < partnerCash + extra || start.xlm < PARTNER_XLM + 2n * ONE)
    stop('that is not enough yet.')
}
if (!send) {
  console.log('\nNothing was sent. Add --send to do it for real.')
  process.exit()
}

/** Do a step once, and remember what came of it. */
async function once(name, work) {
  if (!state.steps[name]) {
    const { hash, value } = await work()
    state.steps[name] = { hash, value: typeof value === 'object' ? value : undefined }
    writeFileSync(SAVED, JSON.stringify(state, null, 2) + '\n')
    console.log(`  ✓ ${name}\n    ${txUrl(hash)}`)
  }
  return state.steps[name].value
}
state.partner ??= Keypair.random().secret()
writeFileSync(SAVED, JSON.stringify(state, null, 2) + '\n')
const partner = Keypair.fromSecret(state.partner)
const [mine, theirs] = [me.publicKey(), partner.publicKey()]
const dollar = L.ids.dollar

console.log()
await once('Opened a second account', () =>
  sendClassic(
    me,
    Operation.createAccount({ destination: theirs, startingBalance: String(PARTNER_XLM / ONE) }),
  ),
)
if (!rehearse) await once('It can hold USDC', () => addDollar(partner))
await once(`It can hold ${code}`, () => addAsset(partner, fund))
await once('Gave it the dollars to lend', () =>
  call(me, dollar, 'transfer', addr(mine), addr(theirs), i128(partnerCash)),
)
const offer = await once('It offered to lend', () =>
  L.postOffer(partner, { cash: principal, term: 86_400n, ...TERMS, fund }),
)
const bid = await once('It stood by as the buyer', () =>
  L.postBid(partner, { cash: q.cover, ...TERMS, fund }),
)
const loan = await once(`You borrowed ${show(principal)} dollars`, () =>
  L.borrow(me, { offer, bid, shares: SHARES, principal }),
)
if (!state.steps['You repaid it']) {
  const held = await L.holding(mine, fund)
  assert.equal(held.locked, SHARES)
  console.log(`    ${show(held.locked)} ${code} in your safe: ${contractUrl(held.safe)}`)
}
await once('You repaid it', () => L.repay(me, loan))
assert.equal((await L.holding(mine, fund)).locked, 0n)
await once('It collected what it was owed', () => L.withdraw(partner, fund))
await once('It sent every dollar back', async () => {
  const { cash } = await L.dollars(theirs)
  if (rehearse) assert.equal(cash, partnerCash + extra)
  return call(partner, dollar, 'transfer', addr(theirs), addr(mine), i128(cash))
})
await once('The second account is closed', () => {
  const forget = (asset) => Operation.changeTrust({ asset, limit: '0' })
  return sendClassic(
    partner,
    forget(new Asset(code, fund.issuer)),
    ...(rehearse ? [] : [forget(new Asset('USDC', network.usdcIssuer))]),
    Operation.accountMerge({ destination: mine }),
  )
})

const end = { ...(await L.balances(mine, fund)), xlm: await xlm() }
if (rehearse) {
  assert.deepEqual([end.free, end.cash], [start.free, start.cash])
  console.log(`\n  every ${code} and every dollar came back`)
}
console.log(`  you hold ${show(end.free)} ${code}, ${show(end.cash)} dollars and ${show(end.xlm)} XLM`)
if (rehearse) console.log(`  the network's fees came to ${show(start.xlm - end.xlm)} XLM`)
else {
  const record = {
    at: new Date().toISOString(),
    fund: code,
    transactions: Object.entries(state.steps).map(([claim, { hash }]) => ({ claim, hash })),
  }
  writeFileSync('deployments/proof-mainnet.json', JSON.stringify(record, null, 2) + '\n')
  console.log('  Saved to deployments/proof-mainnet.json')
}
console.log('\nDone.\n')
