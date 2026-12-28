// Counts who holds regulated funds on Stellar's main network, from the public
// ledger. Anyone can run it and compare the answer with docs/market.md.
const HORIZON = 'https://horizon.stellar.org'
// Names can be copied by anyone, so each fund is pinned to its issuer's account.
const FUNDS = [
  ['BENJI', 'GBHNGLLIE3KWGKCHIKMHJ5HVZHYIK7WTBE4QF5PLAKL4CJGSEU7HZIW5', 'Franklin Templeton'],
  ['USDY', 'GAJMPX5NBOG6TQFPQGRABJEEB2YE7RFRLUKJDZAZGAD5GFX4J7TADAZ6', 'Ondo'],
  ['CETES', 'GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC', 'Etherfuse'],
  ['USTRY', 'GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC', 'Etherfuse'],
]
const count = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 })

console.log(`Read from Stellar's main network on ${new Date().toISOString().slice(0, 10)}\n`)
const rows = await Promise.all(
  FUNDS.map(async ([code, issuer, name]) => {
    const res = await fetch(`${HORIZON}/assets?asset_code=${code}&asset_issuer=${issuer}`)
    const [asset] = (await res.json())._embedded.records
    if (!asset) throw new Error(`${code} was not found.`)
    const { accounts, balances, flags, contracts_amount: inContracts } = asset
    return {
      fund: `${code} (${name})`,
      'accounts allowed to hold it': count(accounts.authorized),
      shares: count(Number(balances.authorized) + Number(inContracts)),
      'issuer approves holders': flags.auth_required ? 'yes' : 'no',
      'issuer can take shares back': flags.auth_clawback_enabled ? 'yes' : 'no',
    }
  }),
)
console.table(Object.fromEntries(rows.map(({ fund, ...rest }) => [fund, rest])))
