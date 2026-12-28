// An account that opens with a fingerprint, face or device PIN.
//
// The account is OpenZeppelin's smart account contract, set up through Stellar's
// Smart Account Kit. Its only key is a passkey, which the person's device keeps
// and Lenora never sees.
import { IndexedDBStorage, SmartAccountKit } from 'smart-account-kit'
import { Operation, hash, xdr } from '@stellar/stellar-sdk'
import { exists, newWallet, submit, walletFrom } from './chain.js'
import { network, networkName } from './network.js'

const PAYER = `lenora-fee-payer-${networkName}`
/** The rule every new account starts with. Its one signer is the passkey. */
const OWNER_RULE = 0

/**
 * Remembers accounts in this browser. For one it hasn't seen, find how the
 * account began. What we find is only a hint. Before signing in, the kit reads
 * that transaction from the ledger, works out the address from the passkey
 * again, and checks the passkey is the account's current key.
 */
class Storage extends IndexedDBStorage {
  async get(credentialId) {
    return (await super.get(credentialId)) ?? lookUp(credentialId).catch(() => null)
  }
}

const hexOf = (bytes) => xdr.encodeBytes(bytes, 'hex')
const fromBase64Url = (text) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

/** A public service maps the passkey to its account and ledger. Stellar's history has the transaction. */
async function lookUp(credentialId) {
  const account = (await kit.discoverContractsByCredential(credentialId))?.find((c) => c.derived_address)
  if (!account) return null
  const ledger = account.first_seen_ledger,
    salt = hexOf(hash(fromBase64Url(credentialId)))
  let next = `${network.horizon}/ledgers/${ledger}/transactions?limit=200`
  while (next) {
    const {
      _embedded: { records },
      _links,
    } = await (await fetch(next)).json()
    const created = records.find((r) =>
      xdr.TransactionEnvelope.fromXDR(r.envelope_xdr, 'base64').toXDR('hex').includes(salt),
    )
    if (created) {
      return {
        credentialId,
        contractId: account.contract_id,
        createdAt: Date.parse(created.created_at),
        birthWasmHash: network.passkeys.accountWasmHash,
        creationTransactionHash: created.hash,
        creationLedger: ledger,
      }
    }
    next = records.length ? _links.next.href : null
  }
  return null
}

const storage = new Storage()
const kit = new SmartAccountKit({
  rpcUrl: network.rpc,
  networkPassphrase: network.passphrase,
  rpName: 'Lenora',
  storage,
  ...network.passkeys,
})

/**
 * A contract account can't send a transaction itself. On testnet this browser
 * keeps a separate account that pays the network fees. It holds nothing else and
 * has no say over the person's account. Mainnet needs a fee sponsor instead.
 */
let payer
export function feePayer() {
  payer ??= (async () => {
    const saved = localStorage.getItem(PAYER)
    if (saved) {
      const key = walletFrom(saved)
      if (await exists(key.publicKey())) return key
    }
    const key = await newWallet()
    localStorage.setItem(PAYER, key.secret())
    return key
  })().catch((e) => {
    payer = null
    throw e
  })
  return payer
}

/** Make the passkey. The account's address follows from it, so we know it before the account exists. */
export async function createAccount() {
  feePayer().catch(() => {}) // a head start; openAccount asks again and reports any trouble
  const { contractId, credentialId, relayerPayload } = await kit.createWallet('Lenora', 'Lenora', {
    autoSubmit: false,
    authenticatorSelection: { residentKey: 'required' },
  })
  return { address: contractId, credentialId, creation: relayerPayload }
}

/** Put a new account on the ledger. */
export async function openAccount({ credentialId, creation }) {
  const func = xdr.HostFunction.fromXDR(creation.func, 'base64')
  const auth = creation.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, 'base64'))
  const { hash: created, ledger } = await submit(
    await feePayer(),
    Operation.invokeHostFunction({ func, auth }),
  )
  // The kit checks how an account began before it signs for it. Keep that record here.
  const { constructorArgs } = func.createContractV2
  await storage.update(credentialId, {
    deploymentStatus: 'deployed',
    birthWasmHash: network.passkeys.accountWasmHash,
    creationTransactionHash: created,
    deploymentTransactionHash: created,
    creationLedger: ledger,
    birthConstructorArgsHash: hexOf(hash(xdr.ScVal.scvVec(constructorArgs).toXDR())),
  })
}

export async function signIn() {
  try {
    const { contractId, credentialId } = await kit.connectWallet({ fresh: true })
    return { address: contractId, credentialId }
  } catch (e) {
    if (/not found on-chain/i.test(e.message))
      throw new Error('There’s no Lenora account for that passkey yet. Create one first.', { cause: e })
    if (/provenance/i.test(e.name + e.message))
      throw new Error('We couldn’t load that account just now. Try again in a moment.', { cause: e })
    throw e
  }
}

let opening
/** Load the account's rules, so it is ready to sign. Asks the person nothing on a device they've used. */
export function open({ address, credentialId }) {
  if (kit.contractId === address) return Promise.resolve()
  opening ??= kit.connectWallet({ contractId: address, credentialId }).finally(() => {
    opening = null
  })
  return opening
}

/** A call and everything it calls in turn. The account names a rule for each one. */
const callsIn = (call) => [call, ...call.subInvocations.flatMap(callsIn)]

/** Ask the person to approve one contract call. */
export async function authorize(entry, account) {
  await open(account)
  return kit.signAuthEntry(entry, { contextRuleIds: callsIn(entry.rootInvocation).map(() => OWNER_RULE) })
}
