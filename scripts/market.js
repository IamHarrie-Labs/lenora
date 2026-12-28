// Stocks the testnet market: a lender and an approved buyer with standing terms
// for each fund, so anyone who opens the app can borrow at once. Uses test money
// only. To stock some funds and not others, name them: `npm run market -- USTRY`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { addAsset, call, addr, newWallet, server, walletFrom } from '../web/src/chain.js'
import { funds } from '../web/src/funds.js'
import { getTestDollars, holding, ids, ONE, postBid, postOffer } from '../web/src/lenora.js'
import { isTest } from '../web/src/network.js'

if (!isTest) throw new Error('This only runs on testnet.')
const KEYS = '.env.market.json' // git ignores it
const FILE = 'deployments/testnet.json'
const named = process.argv.slice(2)
const chosen = named.length ? funds.filter((f) => named.includes(f.id)) : funds
if (chosen.length < named.length) throw new Error(`The funds are ${funds.map((f) => f.id).join(', ')}.`)

const saved = existsSync(KEYS) ? JSON.parse(readFileSync(KEYS)) : {}
const wallet = async (name) => (saved[name] ? walletFrom(saved[name]) : newWallet())
const [lender, buyer] = await Promise.all([wallet('lender'), wallet('buyer')])
writeFileSync(KEYS, JSON.stringify({ lender: lender.secret(), buyer: buyer.secret() }))

const POT = 100_000n * ONE
const DAY = 86_400n
/** Interest and length. */
const OFFERS = [
  [100, 300n],
  [15, 7n * DAY],
  [55, 30n * DAY],
]
/** Price and fee. Each is a little under what a share was worth in December 2026. */
const BIDS = {
  fund: [
    [9_800_000n, 50],
    [9_500_000n, 20],
  ],
  USTRY: [
    [10_600_000n, 50],
    [10_300_000n, 20],
  ],
  USDY: [
    [11_300_000n, 50],
    [11_000_000n, 20],
  ],
}
const firstLedger = JSON.parse(readFileSync(FILE)).firstLedger ?? (await server.getLatestLedger()).sequence

async function lend() {
  for (const fund of chosen) {
    for (const [interestBps, term] of OFFERS) {
      await getTestDollars(lender, POT)
      const { value } = await postOffer(lender, { cash: POT, interestBps, term, fund })
      console.log(fund.id, 'offer', value.n, `${interestBps / 100}% for ${term}s`)
    }
  }
}

async function back() {
  for (const fund of chosen) {
    if (!fund.safes) await call(buyer, ids.faucet, 'approve', addr(buyer.publicKey()))
    else if ((await holding(buyer.publicKey(), fund)).needsAsset) await addAsset(buyer, fund)
    for (const [price, feeBps] of BIDS[fund.id]) {
      await getTestDollars(buyer, POT)
      const { value } = await postBid(buyer, { cash: POT, price, feeBps, fund })
      console.log(fund.id, 'bid', value.n, `$${Number(price) / 1e7} a share, ${feeBps / 100}% fee`)
    }
  }
}

await Promise.all([lend(), back()])
const deployment = JSON.parse(readFileSync(FILE))
const makers = [...new Set([...(deployment.makers ?? []), lender.publicKey(), buyer.publicKey()])]
writeFileSync(FILE, JSON.stringify({ ...deployment, firstLedger, makers }, null, 2) + '\n')
