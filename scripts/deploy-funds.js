// Opens Lenora on testnet for copies of real funds. Each copy is an ordinary
// Stellar asset whose issuer can block wallets and take shares back, because the
// real one can. Run it after `npm run deploy`, then run `npm run market`.
import { readFileSync, writeFileSync } from 'node:fs'
import { Asset, AuthClawbackEnabledFlag, AuthRevocableFlag, Operation } from '@stellar/stellar-sdk'
import { addr, call, contractUrl, newWallet, sendClassic, submit } from '../web/src/chain.js'
import { network, isTest } from '../web/src/network.js'
import { built, create, newSalts, openFund, upload } from './open-fund.js'

if (!isTest) throw new Error('This only runs on testnet.')
const FILE = 'deployments/testnet.json'
const deployment = JSON.parse(readFileSync(FILE, 'utf8'))
const code = Object.fromEntries(['lenora', 'safes', 'safe', 'demo_issuer'].map((name) => [name, built(name)]))
if (code.lenora.id !== deployment.wasmHashes.lenora) {
  throw new Error('lenora.wasm differs from the deployed one. Run `npm run deploy` first.')
}
if (!code.safe.wasm.equals(readFileSync('contracts/safes/testdata/safe.wasm'))) {
  throw new Error('safe.wasm differs from the copy the tests use.')
}

const deployer = await newWallet()
for (const file of [code.safe, code.safes, code.demo_issuer]) await upload(deployer, file)

async function open(name) {
  const [key, issuer] = await Promise.all([newWallet(), newWallet()])
  const asset = new Asset(name, issuer.publicKey())
  const token = asset.contractId(network.passphrase)
  await sendClassic(issuer, Operation.setOptions({ setFlags: AuthRevocableFlag | AuthClawbackEnabledFlag }))
  await submit(issuer, Operation.createStellarAssetContract({ asset }))
  const { lenora, safes } = await openFund(key, {
    asset: token,
    dollar: deployment.contracts.dollar,
    salts: newSalts(),
  })
  const desk = await create(key, code.demo_issuer, undefined, addr(token), addr(safes))
  await call(issuer, token, 'set_admin', addr(desk))
  console.log(`${name.padEnd(6)} ${contractUrl(lenora)}`)
  return { code: name, issuer: issuer.publicKey(), token, lenora, safes, desk }
}

const funds = await Promise.all(['USTRY', 'USDY'].map(open))
const wasmHashes = { ...deployment.wasmHashes }
for (const [name, { id }] of Object.entries(code)) wasmHashes[name] = id
writeFileSync(FILE, JSON.stringify({ ...deployment, funds, wasmHashes }, null, 2) + '\n')
console.log(`\nSaved to ${FILE}`)
