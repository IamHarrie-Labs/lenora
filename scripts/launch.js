// Launches Lenora on Stellar mainnet.
//
//   npm run launch                 check everything and show the cost; sends nothing
//   npm run launch -- --send       really deploy, with real XLM
//   npm run launch -- --rehearse   run the same launch on testnet with free XLM
//
// Settings come from .env.mainnet, which git ignores:
//   DEPLOYER_SECRET  a funded account that pays, and runs the pilot fund
//   FUND             an existing fund whose issuer will give Lenora the `lien` role
//   PILOT_HOLDERS    without FUND: wallets approved to hold our own pilot fund
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const rehearse = process.argv.includes('--rehearse')
const send = rehearse || process.argv.includes('--send')
process.env.NETWORK = rehearse ? 'testnet' : 'mainnet'
if (!rehearse && existsSync('.env.mainnet')) process.loadEnvFile('.env.mainnet')

const { Address, Keypair, Operation, StrKey, TransactionBuilder, rpc } = await import('@stellar/stellar-sdk')
const { addr, call, contractUrl, i128, newWallet, server, str, submit, sym } =
  await import('../web/src/chain.js')
const { network } = await import('../web/src/network.js')
const tested = JSON.parse(readFileSync('deployments/testnet.json', 'utf8')).wasmHashes

const FILE = rehearse ? 'target/rehearsal.json' : 'deployments/mainnet.json'
const WASM = process.env.WASM_DIR ?? 'target/wasm32v1-none/release'
const PILOT_SHARES = 1_000n * 10_000_000n
const stop = (why) => {
  console.error(`\nStopped: ${why}`)
  process.exit(1)
}

const state = rehearse
  ? { network: 'testnet', contracts: { dollar: network.deployment.contracts.dollar } }
  : JSON.parse(readFileSync(FILE, 'utf8'))
const done = state.contracts
const save = () => writeFileSync(FILE, JSON.stringify(state, null, 2) + '\n')

const { FUND, PILOT_HOLDERS = '', DEPLOYER_SECRET } = process.env
if (FUND && !StrKey.isValidContract(FUND)) stop('FUND is not a contract address.')
const pilot = !FUND
const extra = rehearse
  ? [Keypair.random().publicKey()]
  : PILOT_HOLDERS.split(',')
      .map((s) => s.trim())
      .filter(Boolean)
if (extra.some((h) => !StrKey.isValidEd25519PublicKey(h))) stop('PILOT_HOLDERS has a wrong address.')
if (send && !rehearse && !DEPLOYER_SECRET) stop('put DEPLOYER_SECRET in .env.mainnet first.')

const files = (pilot ? ['issuer_rules', 'fund_token', 'lenora'] : ['lenora']).map((name) => {
  const wasm = readFileSync(`${WASM}/${name}.wasm`)
  const hash = createHash('sha256').update(wasm).digest()
  // Only ship the exact code that ran on testnet.
  if (hash.toString('hex') !== tested[name]) stop(`${name}.wasm differs from the copy tested on testnet.`)
  return { name, wasm, hash }
})
console.log(`${network.label}: ${pilot ? 'our own pilot fund' : `fund ${FUND}`}, cash ${done.dollar}`)
console.log('Code matches the copy tested on testnet.')

const key = rehearse ? await newWallet() : DEPLOYER_SECRET && Keypair.fromSecret(DEPLOYER_SECRET)
// Without a key, price the upload from a well-known account (Circle's USDC issuer). Nothing is signed.
const payer = key?.publicKey() ?? 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'
let cost = 0
for (const { name, wasm } of files) {
  const tx = new TransactionBuilder(await server.getAccount(payer), {
    fee: '100',
    networkPassphrase: network.passphrase,
  })
    .addOperation(Operation.uploadContractWasm({ wasm }))
    .setTimeout(60)
    .build()
  const sim = await server.simulateTransaction(tx)
  if (rpc.Api.isSimulationError(sim)) stop(sim.error)
  const xlm = Number(sim.minResourceFee) / 1e7
  cost += xlm
  console.log(`  upload ${name.padEnd(13)} ${xlm.toFixed(2)} XLM`)
}
console.log(`  uploads in total    ${cost.toFixed(2)} XLM, plus a few XLM for setup`)

if (key) {
  const { balance } = await server.getAccountEntry(payer)
  const has = Number(balance.toString()) / 1e7
  console.log(`  ${payer} holds ${has.toFixed(2)} XLM`)
  if (has < cost + 10) stop(`it needs about ${Math.ceil(cost + 10)} XLM.`)
}
if (!send) {
  console.log('\nNothing was sent. Add --send to launch for real.')
  process.exit()
}

/** Run a step once. A launch that stops halfway carries on where it left off. */
async function once(step, work) {
  state.steps ??= []
  if (state.steps.includes(step)) return
  await work()
  state.steps.push(step)
  save()
  console.log(`  ${step}`)
}
async function deploy(as, name, ...constructorArgs) {
  const { wasm, hash } = files.find((f) => f.name === name)
  await once(`uploaded ${name}`, () => submit(key, Operation.uploadContractWasm({ wasm })))
  await once(`created ${name}`, async () => {
    const { value } = await submit(
      key,
      Operation.createCustomContract({ address: new Address(payer), wasmHash: hash, constructorArgs }),
    )
    done[as] = value
    state.wasmHashes = { ...state.wasmHashes, [name]: hash.toString('hex') }
  })
}

state.issuer = pilot ? payer : null
state.firstLedger ??= (await server.getLatestLedger()).sequence
console.log('\nLaunching')
const me = addr(payer)
if (pilot) {
  await deploy('rules', 'issuer_rules', me)
  await deploy(
    'fund',
    'fund_token',
    str('Lenora Pilot Fund'),
    str('PILOT'),
    me,
    addr(done.rules),
    addr(done.rules),
  )
} else done.fund = FUND
await deploy('lenora', 'lenora', addr(done.fund), addr(done.dollar))
if (pilot) {
  await once('gave Lenora the lien role', () =>
    call(key, done.fund, 'grant_role', addr(done.lenora), sym('lien'), me),
  )
  await once('let the deployer approve holders', () =>
    call(key, done.rules, 'grant_role', me, sym('approver'), me),
  )
  for (const holder of extra) {
    await once(`approved ${holder}`, () => call(key, done.rules, 'approve', addr(holder), me))
    await once(`gave shares to ${holder}`, () =>
      call(key, done.fund, 'mint', addr(holder), i128(PILOT_SHARES), me),
    )
  }
} else
  console.log(
    `\nThe fund's issuer must now run:\n  grant_role(${done.lenora}, "lien", <issuer admin>) on ${FUND}`,
  )
state.deployedAt ??= new Date().toISOString()
save()
console.log(`\nLenora: ${contractUrl(done.lenora)}\nSaved to ${FILE}`)
