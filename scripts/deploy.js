// Deploys a fresh copy of Lenora to Stellar testnet and records the addresses.
// Needs the built contracts: see "Build and deploy your own copy" in README.md.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { Address, Operation } from '@stellar/stellar-sdk'
import { addr, call, contractUrl, newWallet, str, submit, sym } from '../web/src/chain.js'

const WASM = process.env.WASM_DIR ?? 'target/wasm32v1-none/release'
const issuer = await newWallet()
const me = addr(issuer.publicKey())
const wasmHashes = {}

async function deploy(name, ...constructorArgs) {
  const wasm = readFileSync(`${WASM}/${name}.wasm`)
  const wasmHash = createHash('sha256').update(wasm).digest()
  wasmHashes[name] = wasmHash.toString('hex')
  await submit(issuer, Operation.uploadContractWasm({ wasm }))
  const { value } = await submit(
    issuer,
    Operation.createCustomContract({
      address: new Address(issuer.publicKey()),
      wasmHash,
      constructorArgs,
    }),
  )
  console.log(name.padEnd(13), contractUrl(value))
  return value
}

const rules = await deploy('issuer_rules', me)
const fund = await deploy('fund_token', str('Lenora Test Fund'), str('tFUND'), me, addr(rules), addr(rules))
const dollar = await deploy('test_dollar')
const lenora = await deploy('lenora', addr(fund), addr(dollar))
const ordinary = await deploy('ordinary_loan', addr(fund), addr(dollar))
const faucet = await deploy('demo_faucet', addr(rules), addr(fund))

// Lenora gets the weak role. Only the demo faucet can mint test shares.
await call(issuer, fund, 'grant_role', addr(lenora), sym('lien'), me)
await call(issuer, fund, 'grant_role', addr(faucet), sym('manager'), me)
// For a fair comparison, the ordinary loan contract may hold shares too.
await call(issuer, rules, 'approve', addr(ordinary), me)
await call(issuer, rules, 'grant_role', addr(faucet), sym('approver'), me)

writeFileSync(
  'deployments/testnet.json',
  JSON.stringify(
    {
      network: 'testnet',
      deployedAt: new Date().toISOString(),
      issuer: issuer.publicKey(),
      contracts: { lenora, fund, dollar, rules, faucet, ordinary },
      wasmHashes,
    },
    null,
    2,
  ) + '\n',
)
console.log('\nSaved to deployments/testnet.json')
