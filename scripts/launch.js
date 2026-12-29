// Launches Lenora on Stellar mainnet.
//
//   npm run launch -- USTRY        check everything and show the cost; sends nothing
//   npm run launch -- USTRY --send       really deploy, with real XLM
//   npm run launch -- USTRY --rehearse   run the same launch on testnet with free XLM
//
// Name an ordinary Stellar asset, such as USTRY or USDY, to lend against it with a
// safe for each borrower. Without a name, Lenora opens for a fund that can lock
// shares inside a wallet.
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

const {
  Address,
  Asset,
  AuthClawbackEnabledFlag,
  AuthRevocableFlag,
  Keypair,
  Operation,
  StrKey,
  TransactionBuilder,
  rpc,
} = await import('@stellar/stellar-sdk')
const { addr, call, contractUrl, i128, newWallet, read, sendClassic, server, str, submit, sym } =
  await import('../web/src/chain.js')
const { newSalts, openFund } = await import('./open-fund.js')
const { network } = await import('../web/src/network.js')
const tested = JSON.parse(readFileSync('deployments/testnet.json', 'utf8')).wasmHashes

// Checked against each company's own website and the public ledger on 28 December 2026.
const ISSUERS = {
  USTRY: 'GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC',
  USDY: 'GAJMPX5NBOG6TQFPQGRABJEEB2YE7RFRLUKJDZAZGAD5GFX4J7TADAZ6',
}
const code = process.argv.slice(2).find((a) => !a.startsWith('--'))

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

if (code && !ISSUERS[code]) stop(`choose one of ${Object.keys(ISSUERS).join(', ')}.`)
if (state.funds?.some((f) => f.code === code)) stop(`Lenora is already open for ${code}.`)

const { FUND, PILOT_HOLDERS = '', DEPLOYER_SECRET } = process.env
if (FUND && !StrKey.isValidContract(FUND)) stop('FUND is not a contract address.')
const pilot = !FUND && !code
const extra = rehearse
  ? [Keypair.random().publicKey()]
  : PILOT_HOLDERS.split(',')
      .map((s) => s.trim())
      .filter(Boolean)
if (extra.some((h) => !StrKey.isValidEd25519PublicKey(h))) stop('PILOT_HOLDERS has a wrong address.')
if (send && !rehearse && !DEPLOYER_SECRET) stop('put DEPLOYER_SECRET in .env.mainnet first.')

const needed = code
  ? ['safe', 'safes', 'lenora']
  : pilot
    ? ['issuer_rules', 'fund_token', 'lenora']
    : ['lenora']
const files = needed.map((name) => {
  const wasm = readFileSync(`${WASM}/${name}.wasm`)
  const hash = createHash('sha256').update(wasm).digest()
  // Only ship the exact code that ran on testnet.
  if (hash.toString('hex') !== tested[name]) stop(`${name}.wasm differs from the copy tested on testnet.`)
  return { name, wasm, hash }
})
const target = code ?? (pilot ? 'our own pilot fund' : `fund ${FUND}`)
console.log(`${network.label}: ${target}, cash ${done.dollar}`)
console.log('Code matches the copy tested on testnet.')

const key = rehearse ? await newWallet() : DEPLOYER_SECRET && Keypair.fromSecret(DEPLOYER_SECRET)
// Without a key, price the upload from a well-known account (Circle's USDC issuer). Nothing is signed.
const payer = key?.publicKey() ?? 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'
/** The asset to lend against. A rehearsal makes a copy that its issuer can block and take back. */
async function findAsset() {
  if (!rehearse) return new Asset(code, ISSUERS[code])
  const issuer = await newWallet()
  const copy = new Asset(code, issuer.publicKey())
  await sendClassic(issuer, Operation.setOptions({ setFlags: AuthRevocableFlag | AuthClawbackEnabledFlag }))
  await submit(issuer, Operation.createStellarAssetContract({ asset: copy }))
  return copy
}
const asset = code && (await findAsset())
const token = asset?.contractId(network.passphrase)
if (asset) {
  if ((await read(token, 'name')) !== `${code}:${asset.getIssuer()}`) stop(`${token} isn't ${code}.`)
  console.log(`${code} is issued by ${asset.getIssuer()}`)
}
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

state.firstLedger ??= (await server.getLatestLedger()).sequence
console.log('\nLaunching')
if (code) {
  const xlm = async () => Number((await server.getAccountEntry(payer)).balance.toString()) / 1e7
  const before = await xlm()
  for (const { name, wasm, hash } of files) {
    await once(`uploaded ${name}`, () => submit(key, Operation.uploadContractWasm({ wasm })))
    state.wasmHashes = { ...state.wasmHashes, [name]: hash.toString('hex') }
  }
  // Saved first, so a launch that stops halfway finds the same two addresses again.
  state.salts ??= {}
  state.salts[code] ??= newSalts().map((s) => s.toString('hex'))
  save()
  const salts = state.salts[code].map((s) => Buffer.from(s, 'hex'))
  const { lenora, safes } = await openFund(key, { asset: token, dollar: done.dollar, salts, once })
  state.funds = [...(state.funds ?? []), { code, issuer: asset.getIssuer(), token, lenora, safes }]
  // The site looks here first, so our own offers show even when nothing happened lately.
  state.makers = [...new Set([...(state.makers ?? []), payer])]
  state.deployedAt ??= new Date().toISOString()
  save()
  console.log(`\nLenora for ${code}: ${contractUrl(lenora)}`)
  console.log(`Spent ${(before - (await xlm())).toFixed(2)} XLM. Saved to ${FILE}`)
  process.exit()
}
state.issuer = pilot ? payer : null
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
