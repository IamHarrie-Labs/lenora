// Reads what a wallet really holds on Stellar's main network. It only looks:
// nothing is signed, and the address goes to Stellar's public servers and nowhere else.
import { Asset, Networks, StrKey, rpc } from '@stellar/stellar-sdk'
import { mostFor } from './terms.js'

const SERVERS = ['https://mainnet.sorobanrpc.com', 'https://rpc.lightsail.network']
const HORIZON = 'https://horizon.stellar.org'
const ETHERFUSE = 'GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC'

/** Names can be copied by anyone, so each fund is pinned to its issuer. Prices are the bids in the app. */
export const REAL = [
  { code: 'USTRY', by: 'Etherfuse', icon: 'bonds', issuer: ETHERFUSE, price: 10_600_000n },
  {
    code: 'USDY',
    by: 'Ondo',
    icon: 'growth',
    issuer: 'GAJMPX5NBOG6TQFPQGRABJEEB2YE7RFRLUKJDZAZGAD5GFX4J7TADAZ6',
    price: 11_300_000n,
  },
  {
    code: 'BENJI',
    by: 'Franklin Templeton',
    icon: 'shell',
    issuer: 'GBHNGLLIE3KWGKCHIKMHJ5HVZHYIK7WTBE4QF5PLAKL4CJGSEU7HZIW5',
    price: 9_800_000n,
    asks: true,
  },
]

/** The 30-day terms in the app. The lender here has no limit, so only the shares count. */
export const TERMS = { interest_bps: 55, fee_bps: 50 }
const NO_LIMIT = 10n ** 30n
export const couldBorrow = (shares, price) =>
  mostFor(shares, { interest_bps: TERMS.interest_bps, cash: NO_LIMIT }, { price, fee_bps: TERMS.fee_bps })

/** What is wrong with a typed address, or nothing. */
export function addressTrouble(text) {
  const a = text.trim()
  if (StrKey.isValidEd25519SecretSeed(a))
    return 'That is a secret key, so we cleared it. Your address starts with G or C.'
  if (!StrKey.isValidEd25519PublicKey(a) && !StrKey.isValidContract(a))
    return 'Enter a Stellar address. It has 56 characters and starts with G or C.'
}

async function sharesOf(address, { code, issuer }) {
  let failure
  for (const url of SERVERS) {
    try {
      const { balanceEntry } = await new rpc.Server(url).getAssetBalance(
        address,
        new Asset(code, issuer),
        Networks.PUBLIC,
      )
      return BigInt(balanceEntry?.amount ?? 0)
    } catch (e) {
      if (/trustline .*not found/i.test(e?.message ?? e)) return 0n
      failure = e
    }
  }
  throw failure
}

/** The funds this wallet holds, and what each could borrow. */
export async function lookUp(address) {
  const all = await Promise.all(
    REAL.map(async (f) => {
      const shares = await sharesOf(address, f)
      return { ...f, shares, most: couldBorrow(shares, f.price) }
    }),
  )
  return all.filter((f) => f.shares > 0n)
}

/** Someone selling USTRY on Stellar's public exchange right now, as an example to look at. */
export async function anyTrader() {
  const res = await fetch(`${HORIZON}/offers?selling=USTRY:${ETHERFUSE}&limit=100&order=desc`)
  if (!res.ok) throw new Error('Network error')
  const offers = (await res.json())._embedded.records
  if (!offers.length) throw new Error('Nobody is selling USTRY this minute. Paste an address to look it up.')
  return offers.reduce((a, b) => (Number(b.amount) > Number(a.amount) ? b : a)).seller
}
