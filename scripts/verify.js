// Checks Lenora's claims against Stellar's public ledger, in a few seconds.
// It only reads. It needs no wallet and no keys, and exits with an error if
// anything differs from what this repository says.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { Address, xdr } from '@stellar/stellar-sdk'
import { addr, read, server, sym } from '../web/src/chain.js'
import { funds } from '../web/src/funds.js'
import { ids } from '../web/src/lenora.js'
import { network } from '../web/src/network.js'

/** Recorded loans, and the public server that can confirm them. */
const saved = [
  ['proof', 'https://horizon-testnet.stellar.org'],
  ['proof-safe', 'https://horizon-testnet.stellar.org'],
  ['proof-mainnet', 'https://horizon.stellar.org'],
]
  .map(([name, horizon]) => ({ name, horizon, file: `deployments/${name}.json` }))
  .filter(({ file }) => existsSync(file))
  .map(({ file, ...rest }) => ({ ...rest, ...JSON.parse(readFileSync(file, 'utf8')) }))
const safeFunds = funds.filter((f) => f.safes)
const testedSafe = createHash('sha256')
  .update(readFileSync('contracts/safes/testdata/safe.wasm'))
  .digest('hex')
const FILES = {
  lenora: 'lenora',
  fund: 'fund_token',
  rules: 'issuer_rules',
  dollar: 'test_dollar',
  ordinary: 'ordinary_loan',
  faucet: 'demo_faucet',
}

let wrong = 0
async function check(claim, test) {
  let ok = false
  let why = ''
  try {
    ok = await test()
  } catch (e) {
    why = ` (${e.message.split('\n')[0]})`
  }
  if (!ok) wrong++
  console.log(`  ${ok ? '✓' : '✗'} ${claim}${why}`)
}

/** The fingerprint of the code a contract runs right now. */
async function codeOf(contract) {
  const entry = await server.getContractData(contract, xdr.ScVal.scvLedgerKeyContractInstance())
  return entry.val.contractData.val.instance.executable.wasmHash.toXDR('hex')
}
const hasRole = async (who, role) => (await read(ids.fund, 'has_role', addr(who), sym(role))) != null

console.log(`\nLenora on Stellar ${network.label.toLowerCase()}\n\nThe code that is running`)
for (const [name, file] of Object.entries(ids.fund ? FILES : {})) {
  await check(
    `${file} runs the build recorded in deployments`,
    async () => (await codeOf(ids[name])) === network.deployment.wasmHashes[file],
  )
}

const built = network.deployment.wasmHashes
for (const { title, lenora, safes } of safeFunds) {
  await check(`Lenora for ${title} runs the very same loan contract`, async () => {
    return (await codeOf(lenora)) === built.lenora && (await codeOf(safes)) === built.safes
  })
}

console.log('\nWhat Lenora is allowed to do')
if (ids.fund) {
  await check('Lenora holds the narrow lien role on the fund', () => hasRole(ids.lenora, 'lien'))
  await check("Lenora doesn't hold the issuer's role", async () => !(await hasRole(ids.lenora, 'manager')))
  await check('Lenora is tied to this fund and this dollar for good', async () => {
    const { fund, cash } = await read(ids.lenora, 'config')
    return new Address(fund).toString() === ids.fund && new Address(cash).toString() === ids.dollar
  })
}

for (const { title, token, lenora, safes } of safeFunds) {
  await check(`Lenora for ${title} and its safes name each other for good`, async () => {
    const [loans, keeper] = await Promise.all([read(lenora, 'config'), read(safes, 'config')])
    return (
      loans.fund === safes && loans.cash === ids.dollar && keeper.lenora === lenora && keeper.asset === token
    )
  })
  await check(`Every ${title} safe runs the code the tests use`, async () => {
    const code = Buffer.from((await read(safes, 'config')).safe_code).toString('hex')
    return code === testedSafe && code === built.safe
  })
}

const TITLES = {
  proof: 'Loans locked inside the wallet',
  'proof-safe': 'Loans with a safe',
  'proof-mainnet': 'The first loan on mainnet',
}
for (const { name, at, horizon, transactions } of saved) {
  console.log(`\n${TITLES[name]}, recorded on ${at.slice(0, 10)}`)
  for (const { claim, hash, refused = false } of transactions) {
    await check(claim, async () => {
      const res = await fetch(`${horizon}/transactions/${hash}`)
      if (!res.ok) throw new Error(`the ledger answered ${res.status}`)
      return (await res.json()).successful !== refused
    })
  }
}

console.log(wrong ? `\n${wrong} checks failed.\n` : '\nEverything matches.\n')
process.exitCode = wrong ? 1 : 0
