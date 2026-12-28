// Reads offers, buyers and loans straight from the ledger. There is no server.
//
// The contract keeps a running count per person, so everything someone ever
// opened can be fetched by key. Recent events tell us who those people are.
import { Address, scValToNative, xdr } from '@stellar/stellar-sdk'
import { addr, idOf, read, server, sym } from './chain.js'
import { ids } from './lenora.js'
import { network } from './network.js'

const PER_PERSON = 60 // only look at someone's latest 60 records
const PER_REQUEST = 200
const SEEN = `lenora-seen-${ids.lenora}`

export const idKey = ({ owner, n }) => `${owner}:${n}`
const entryKey = (name, arg) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(ids.lenora).toScAddress(),
      key: xdr.ScVal.scvVec([sym(name), arg]),
      durability: xdr.ContractDataDurability.persistent,
    }),
  )

async function entries(wanted) {
  const found = new Map()
  const chunks = []
  for (let i = 0; i < wanted.length; i += PER_REQUEST) chunks.push(wanted.slice(i, i + PER_REQUEST))
  await Promise.all(
    chunks.map(async (chunk) => {
      const byKey = new Map(chunk.map((w) => [w.key.toXDR('base64'), w]))
      const { entries: got } = await server.getLedgerEntries(...chunk.map((w) => w.key))
      for (const e of got) found.set(byKey.get(e.key.toXDR('base64')), scValToNative(e.val.contractData.val))
    }),
  )
  return found
}

const KINDS = { Offer: 'offers', Bid: 'bids', Loan: 'loans' }

/** Every offer, bid and loan these people opened. */
export async function openedBy(owners) {
  const out = { offers: [], bids: [], loans: [] }
  const counts = await entries(
    [...new Set(owners)].map((owner) => ({ owner, key: entryKey('Opened', addr(owner)) })),
  )
  const wanted = []
  for (const [{ owner }, count] of counts) {
    for (let n = Number(count); n > Math.max(0, Number(count) - PER_PERSON); n--) {
      const id = { owner, n }
      for (const kind in KINDS) wanted.push({ id, kind, key: entryKey(kind, idOf(id)) })
    }
  }
  for (const [{ id, kind }, value] of await entries(wanted)) {
    out[KINDS[kind]].push({
      id,
      ...value,
      ...(value.status !== undefined && { status: Number(value.status) }),
    })
  }
  for (const list of Object.values(out)) list.sort((a, b) => b.id.n - a.id.n)
  return out
}

// ---- Events: who has used Lenora lately, and what happened ----

const log = new Map()
let scanned = 0

/** Collect Lenora's events. The first call goes back as far as the server allows. */
export async function scanEvents() {
  const { oldestLedger, latestLedger } = await server.getHealth()
  const from = scanned ? scanned + 1 : Math.max(oldestLedger + 20, network.deployment.firstLedger ?? 0)
  const starts = []
  for (let at = from; at <= latestLedger; at += 9_000) starts.push(at)
  await Promise.all(
    starts.map(async (startLedger) => {
      const page = await server.getEvents({
        startLedger,
        endLedger: Math.min(startLedger + 9_000, latestLedger + 1),
        limit: 1_000,
        filters: [{ type: 'contract', contractIds: [ids.lenora] }],
      })
      for (const e of page.events) {
        const [name, id] = e.topic.map(scValToNative)
        log.set(e.id, {
          name,
          id,
          data: scValToNative(e.value),
          at: Date.parse(e.ledgerClosedAt),
          hash: e.txHash,
        })
      }
    }),
  )
  scanned = latestLedger
  return [...log.values()].sort((a, b) => b.at - a.at)
}

const remembered = () => {
  try {
    return JSON.parse(localStorage.getItem(SEEN)) ?? []
  } catch {
    return []
  }
}

const approvals = new Map()
async function approved(who) {
  if (!ids.rules) return true // the contract still checks when a loan opens
  const known = approvals.get(who)
  if (known && Date.now() - known.at < 60_000) return known.ok
  const ok = await read(ids.rules, 'is_approved', addr(who)).catch(() => false)
  approvals.set(who, { ok, at: Date.now() })
  return ok
}

/** The whole market, plus the history behind it. */
export async function readMarket(me) {
  const events = await scanEvents().catch(() => [...log.values()])
  const makers = network.deployment.makers ?? []
  const owners = [
    ...new Set([...makers, ...(me ? [me] : []), ...events.map((e) => e.id.owner), ...remembered()]),
  ]
  try {
    localStorage.setItem(SEEN, JSON.stringify(owners.slice(0, 400)))
  } catch {
    /* private browsing */
  }
  const all = await openedBy(owners)
  const buyers = new Map(
    await Promise.all([...new Set(all.bids.map((b) => b.buyer))].map(async (b) => [b, await approved(b)])),
  )
  return {
    ...all,
    events,
    offers: all.offers.filter((o) => o.cash > 0n || o.lender === me),
    bids: all.bids.filter((b) => (b.cash > 0n && buyers.get(b.buyer)) || b.buyer === me),
  }
}
