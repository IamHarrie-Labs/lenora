// Talks to Stellar. Used by the website, the demo and the deploy script.
import {
  Account,
  Address,
  Asset,
  Keypair,
  Operation,
  TransactionBuilder,
  StrKey,
  hash as sha256,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'
import { network } from './network.js'

export const server = new rpc.Server(network.rpc)
const FEE = '1000000'

/** Contract arguments. */
export const addr = (a) => new Address(a).toScVal()
export const i128 = (n) => nativeToScVal(n, { type: 'i128' })
export const u32 = (n) => nativeToScVal(n, { type: 'u32' })
export const u64 = (n) => nativeToScVal(n, { type: 'u64' })
/** Names an offer, bid or loan: who opened it, and their own running count. */
export const idOf = ({ owner, n }) =>
  nativeToScVal({ n, owner }, { type: { n: ['symbol', 'u32'], owner: ['symbol', 'address'] } })
export const str = (s) => nativeToScVal(s, { type: 'string' })
export const sym = (s) => nativeToScVal(s, { type: 'symbol' })

export const txUrl = (hash) => `${network.explorer}/tx/${hash}`
export const contractUrl = (id) => `${network.explorer}/contract/${id}`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Bring back a wallet made earlier in this browser tab. */
export const walletFrom = (secret) => Keypair.fromSecret(secret)

/** A throwaway testnet account, funded with test XLM for network fees. */
export async function newWallet() {
  const key = Keypair.random()
  await fund(key.publicKey())
  return key
}

export async function fund(publicKey) {
  if (!network.friendbot) throw new Error('Free XLM only exists on testnet.')
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${network.friendbot}?addr=${publicKey}`).catch(() => null)
    if (res?.ok) break
    if (attempt === 5) throw new Error('The testnet faucet is busy. Try again in a minute.')
    await sleep(1500 * attempt)
  }
  // The faucet can answer before this server has seen the new account.
  for (let attempt = 1; attempt <= 15; attempt++) {
    if (await server.getAccount(publicKey).catch(() => null)) return
    await sleep(1000)
  }
  throw new Error('The new account did not appear on testnet in time.')
}

/** Is this account, or contract account, on the ledger? */
export const exists = (address) =>
  (StrKey.isValidContract(address)
    ? server.getContractData(address, xdr.ScVal.scvLedgerKeyContractInstance())
    : server.getAccount(address)
  ).then(
    () => true,
    (e) => {
      if (/not found/i.test(e.message)) return false
      throw e
    },
  )

const builder = (account) =>
  new TransactionBuilder(account, { fee: FEE, networkPassphrase: network.passphrase }).setTimeout(180)

export const invokeOp = (contract, fn, args, auth) =>
  Operation.invokeContractFunction({ contract, function: fn, args, auth })

/** Error with the contract's error number, when there is one. */
export class CallError extends Error {
  constructor(message, hash) {
    super(message)
    this.hash = hash
    const code = /Error\(Contract, #(\d+)\)/.exec(message)
    this.code = code ? Number(code[1]) : undefined
  }
}

const BUSY = /queue full|retry later|too many requests|\b(429|502|503|504)\b/i

/** A dry run changes nothing, so when the public server is busy, wait and ask again. */
async function dryRun(tx) {
  for (let attempt = 1; ; attempt++) {
    const sim = await server.simulateTransaction(tx).catch((e) => ({ thrown: e }))
    const trouble = sim.thrown ? `${sim.thrown.message} ${sim.thrown.response?.status ?? ''}` : sim.error
    if (trouble && BUSY.test(trouble) && attempt < 7) {
      await sleep(500 * attempt + Math.random() * 500)
      continue
    }
    if (sim.thrown) throw sim.thrown
    return sim
  }
}

/** `key` is a Keypair, or a connected wallet with its own `signTx`. */
async function sendAndWait(tx, key) {
  if (key.signTx) tx = await key.signTx(tx)
  else tx.sign(key)
  let sent = await server.sendTransaction(tx)
  for (let i = 0; sent.status === 'TRY_AGAIN_LATER' && i < 5; i++) {
    await sleep(2000)
    sent = await server.sendTransaction(tx)
  }
  if (sent.status === 'ERROR' || sent.status === 'TRY_AGAIN_LATER') {
    throw new CallError(`The network rejected the transaction (${sent.status}).`, sent.hash)
  }
  const result = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 1000 })
  return { hash: sent.hash, result }
}

function allowMoreWrites(sim, bytes) {
  const { instructions, diskReadBytes, writeBytes } = sim.transactionData.build().resources
  sim.transactionData.setResources(instructions, diskReadBytes, writeBytes + bytes)
  // Enough for the extra bytes. The network refunds none of it, but it's 0.01 XLM.
  sim.minResourceFee = String(BigInt(sim.minResourceFee) + 100_000n)
}

/**
 * Simulate, sign and submit any single operation. Returns { hash, ledger, value }.
 *
 * The ledger can change between the dry run and the real thing. A transaction
 * that fails for that reason changes nothing, so it is safe to try again. A call
 * that breaks a rule fails its dry run instead, and isn't retried.
 *
 * `key` can also be a passkey account. Someone else then sends the transaction
 * and pays the fee, and the account approves only the contract call inside it.
 *
 * `spareWriteBytes` raises the write limit the dry run suggests; see `settle`.
 */
export async function submit(key, op, { spareWriteBytes = 0 } = {}) {
  const sender = key.feePayer ? await key.feePayer() : key
  let approved = !key.authorize
  for (let attempt = 1; ; attempt++) {
    const tx = builder(await server.getAccount(sender.publicKey()))
      .addOperation(op)
      .build()
    const sim = await dryRun(tx)
    if (rpc.Api.isSimulationError(sim)) throw new CallError(sim.error)
    const asks = approved ? [] : sim.result.auth
    approved = true
    if (asks.length) {
      const auth = []
      for (const entry of asks) auth.push(await key.authorize(entry))
      op = Operation.invokeHostFunction({ func: tx.operations[0].func, auth })
      attempt--
      continue // the dry run has to include the approval to cost it correctly
    }
    if (spareWriteBytes) allowMoreWrites(sim, spareWriteBytes)
    const { hash, result } = await sendAndWait(rpc.assembleTransaction(tx, sim).build(), sender)
    if (result.status === 'SUCCESS') {
      return {
        hash,
        ledger: result.ledger,
        value: result.returnValue ? scValToNative(result.returnValue) : undefined,
      }
    }
    if (result.status !== 'FAILED' || attempt === 4) {
      throw new CallError(`Transaction ${result.status}`, hash)
    }
  }
}

/** Send ordinary Stellar operations, which don't call a contract. */
export async function sendClassic(key, ...operations) {
  const tx = builder(await server.getAccount(key.publicKey()))
  for (const op of operations) tx.addOperation(op)
  const { hash, result } = await sendAndWait(tx.build(), key)
  if (result.status !== 'SUCCESS') throw new CallError(`Transaction ${result.status}`, hash)
  return { hash }
}

/** Let an ordinary wallet hold an asset. Passkey accounts hold any asset without this. */
export const addAsset = (key, { code, issuer }) =>
  sendClassic(key, Operation.changeTrust({ asset: new Asset(code, issuer) }))
/** Mainnet only: the same for USDC. */
export const addDollar = (key) => addAsset(key, { code: 'USDC', issuer: network.usdcIssuer })

/** The address a contract will have, so two contracts can name each other from the start. */
export function addressOf(deployer, salt) {
  const from = new xdr.ContractIdPreimageFromAddress({ address: new Address(deployer).toScAddress(), salt })
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: sha256(new TextEncoder().encode(network.passphrase)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(from),
    }),
  )
  return StrKey.encodeContract(sha256(preimage.toXDR()))
}

export const call = (key, contract, fn, ...args) => submit(key, invokeOp(contract, fn, args))

const NOBODY = StrKey.encodeEd25519PublicKey(new Uint8Array(32))

/** Read from a contract without a transaction, so it doesn't matter who asks. */
export async function read(contract, fn, ...args) {
  const tx = builder(new Account(NOBODY, '0'))
    .addOperation(invokeOp(contract, fn, args))
    .build()
  const sim = await dryRun(tx)
  if (rpc.Api.isSimulationError(sim)) throw new CallError(sim.error)
  return scValToNative(sim.result.retval)
}

/**
 * Really submit a share transfer that should be refused, so the refusal is a
 * transaction anyone can look up and not only a warning on a page.
 *
 * Wallets normally drop a transaction that fails its dry run. This does the dry
 * run with the smallest possible amount, which touches the same records, then
 * submits the full amount.
 */
export async function submitTransferAnyway(key, token, to, amount) {
  const from = key.publicKey()
  const args = (n) => [addr(from), addr(to), i128(n)]
  const account = await server.getAccount(from)
  const probe = builder(account)
    .addOperation(invokeOp(token, 'transfer', args(1n)))
    .build()
  const sim = await dryRun(probe)
  if (rpc.Api.isSimulationError(sim)) throw new CallError(sim.error)

  const auth = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(token).toScAddress(),
          functionName: 'transfer',
          args: args(amount),
        }),
      ),
      subInvocations: [],
    }),
  })
  const tx = builder(await server.getAccount(from))
    .addOperation(invokeOp(token, 'transfer', args(amount), [auth]))
    .setSorobanData(sim.transactionData.build())
    .build()
  return sendDoomed(tx, key)
}

/** Send a transaction we expect to fail, and report the contract error that stopped it. */
async function sendDoomed(tx, key) {
  const { hash, result } = await sendAndWait(tx, key)
  const code = /"contract":(\d+)/.exec(JSON.stringify(result.diagnosticEventsXdr ?? []))
  return { hash, refused: result.status === 'FAILED', code: code ? Number(code[1]) : undefined }
}

/**
 * Really submit a call that its dry run refuses, so the refusal is on record.
 *
 * A refused dry run doesn't say which records the call touches, so borrow the
 * list from `like`, a call that would work and touches the same records for
 * `like.who` instead of `who`.
 */
export async function submitRefused(key, op, { like, who }) {
  const probe = builder(await server.getAccount(like.who))
    .addOperation(like.op)
    .build()
  const sim = await dryRun(probe)
  if (rpc.Api.isSimulationError(sim)) throw new CallError(sim.error)
  const hex = (account) =>
    [...Keypair.fromPublicKey(account).rawPublicKey()]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
  const swap = (keys) => [...new Set(keys.map((k) => k.toXDR('hex').replaceAll(hex(like.who), hex(who))))]
  const write = swap(sim.transactionData.getReadWrite())
  const read = swap(sim.transactionData.getReadOnly()).filter((k) => !write.includes(k))
  const keys = (list) => list.map((k) => xdr.LedgerKey.fromXDR(k, 'hex'))
  sim.transactionData.setFootprint(keys(read), keys(write))
  const tx = builder(await server.getAccount(key.publicKey()))
    .addOperation(op)
    .setSorobanData(sim.transactionData.build())
    .build()
  return sendDoomed(tx, key)
}

export async function ledgerTime() {
  const { closeTime } = await server.getLatestLedger()
  if (closeTime) return Number(closeTime)
  return Math.floor(Date.now() / 1000)
}
