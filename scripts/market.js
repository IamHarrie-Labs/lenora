// Stocks the testnet market: a lender and an approved buyer with standing terms,
// so anyone who opens the app can borrow at once. Uses test money only.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { addr, call, newWallet, server, walletFrom } from '../web/src/chain.js'
import { getTestDollars, ids, ONE, postBid, postOffer } from '../web/src/lenora.js'
import { isTest } from '../web/src/network.js'

if (!isTest) throw new Error('This only runs on testnet.')
const KEYS = '.env.market.json' // git ignores it
const FILE = 'deployments/testnet.json'
const saved = existsSync(KEYS) ? JSON.parse(readFileSync(KEYS)) : {}
const wallet = async (name) => (saved[name] ? walletFrom(saved[name]) : newWallet())
const [lender, buyer] = await Promise.all([wallet('lender'), wallet('buyer')])
writeFileSync(KEYS, JSON.stringify({ lender: lender.secret(), buyer: buyer.secret() }))

const POT = 100_000n * ONE
const DAY = 86_400n
const firstLedger = JSON.parse(readFileSync(FILE)).firstLedger ?? (await server.getLatestLedger()).sequence

async function lend() {
  for (const [interestBps, term] of [
    [100, 300n],
    [15, 7n * DAY],
    [55, 30n * DAY],
  ]) {
    await getTestDollars(lender, POT)
    const { value } = await postOffer(lender, { cash: POT, interestBps, term })
    console.log('offer', value.n, `${interestBps / 100}% for ${term}s`)
  }
}

async function back() {
  await call(buyer, ids.faucet, 'approve', addr(buyer.publicKey()))
  for (const [price, feeBps] of [
    [9_800_000n, 50],
    [9_500_000n, 20],
  ]) {
    await getTestDollars(buyer, POT)
    const { value } = await postBid(buyer, { cash: POT, price, feeBps })
    console.log('bid', value.n, `$${Number(price) / 1e7} a share, ${feeBps / 100}% fee`)
  }
}

await Promise.all([lend(), back()])
const deployment = JSON.parse(readFileSync(FILE))
const makers = [...new Set([...(deployment.makers ?? []), lender.publicKey(), buyer.publicKey()])]
writeFileSync(FILE, JSON.stringify({ ...deployment, firstLedger, makers }, null, 2) + '\n')
