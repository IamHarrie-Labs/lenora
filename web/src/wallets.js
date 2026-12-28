// Connects a Stellar wallet. Lenora never sees its secret key.
import { TransactionBuilder } from '@stellar/stellar-sdk'
import { fund } from './chain.js'
import { isTest, network, networkName } from './network.js'

const SESSION = `lenora-session-${networkName}`
const albedoNetwork = isTest ? 'testnet' : 'public'

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const orThrow = (r) => {
  if (r?.error) throw new Error(r.error.message ?? String(r.error))
  return r
}

const OPTIONS = {
  freighter: {
    name: 'Varial',
    note: 'Formerly Freighter',
    site: 'https://varialwallet.com',
    load: () => import('@stellar/freighter-api').then((m) => m.default ?? m),
    async found() {
      return (await (await this.load()).isConnected()).isConnected
    },
    async connect() {
      const api = await this.load()
      const { address } = orThrow(await api.requestAccess())
      const { networkPassphrase } = orThrow(await api.getNetwork())
      if (networkPassphrase !== network.passphrase)
        throw new Error(`Switch Varial to ${network.label} and try again.`)
      return address
    },
    async sign(xdr, address) {
      return orThrow(
        await (await this.load()).signTransaction(xdr, { networkPassphrase: network.passphrase, address }),
      ).signedTxXdr
    },
  },
  lobstr: {
    name: 'LOBSTR',
    note: 'Browser extension',
    site: 'https://lobstr.co/signer-extension/',
    hidden: isTest,
    load: () => import('@lobstrco/signer-extension-api'),
    async found() {
      return (await this.load()).isConnected()
    },
    async connect() {
      return (await this.load()).getPublicKey()
    },
    async sign(xdr) {
      return (await this.load()).signTransaction(xdr)
    },
  },
  xbull: {
    name: 'xBull',
    note: 'Extension or web wallet',
    site: 'https://xbull.app',
    found: async () => true,
    load: () => import('@creit.tech/xbull-wallet-connect').then((m) => m.xBullWalletConnect),
    async using(work) {
      const bridge = new (await this.load())()
      try {
        return await work(bridge)
      } finally {
        bridge.closeConnections()
      }
    },
    connect() {
      return this.using((b) => b.connect())
    },
    sign(xdr, publicKey) {
      return this.using((b) => b.sign({ xdr, publicKey, network: network.passphrase }))
    },
  },
  albedo: {
    name: 'Albedo',
    note: 'Web wallet, nothing to install',
    site: 'https://albedo.link',
    found: async () => true,
    load: () => import('@albedo-link/intent').then((m) => m.default ?? m),
    async connect() {
      return (await (await this.load()).publicKey({})).pubkey
    },
    async sign(xdr, pubkey) {
      return (await (await this.load()).tx({ xdr, pubkey, network: albedoNetwork })).signed_envelope_xdr
    },
  },
}

export async function listWallets() {
  return Promise.all(
    Object.entries(OPTIONS)
      .filter(([, w]) => !w.hidden)
      .map(async ([id, w]) => ({
        id,
        name: w.name,
        note: w.note,
        site: w.site,
        found: await Promise.race([
          w.found().catch(() => false),
          new Promise((r) => setTimeout(r, 1500, false)),
        ]),
      })),
  )
}

const remember = (session) => localStorage.setItem(SESSION, JSON.stringify(session))

function walletSigner(id, address) {
  return {
    kind: id,
    name: OPTIONS[id].name,
    ask: `Approve it in ${OPTIONS[id].name}`,
    publicKey: () => address,
    open: () => fund(address),
    async signTx(tx) {
      const signed = await OPTIONS[id].sign(tx.toXDR(), address)
      const out = TransactionBuilder.fromXDR(signed, network.passphrase)
      // A wallet may only add its signature. Anything else is not what we built.
      if (hex(out.hash()) !== hex(tx.hash()))
        throw new Error('The wallet returned a different transaction. Nothing was sent.')
      return out
    },
  }
}

// ---- Passkey accounts, for people without a wallet ----

const passkey = () => import('./passkey.js')
export const hasPasskeys = () => Boolean(network.passkeys && globalThis.PublicKeyCredential)

function passkeySigner(account) {
  return {
    kind: 'passkey',
    name: 'Passkey',
    ask: 'Confirm with your passkey',
    publicKey: () => account.address,
    open: () => passkey().then((m) => m.openAccount(account)),
    feePayer: () => passkey().then((m) => m.feePayer()),
    authorize: (entry) => passkey().then((m) => m.authorize(entry, account)),
  }
}

async function openPasskey(how) {
  const account = await (await passkey())[how]()
  remember({ id: 'passkey', ...account })
  return passkeySigner(account)
}
export const createAccount = () => openPasskey('createAccount')
export const signIn = () => openPasskey('signIn')

export async function connect(id) {
  const address = await OPTIONS[id].connect()
  if (!address) throw new Error('The wallet did not share an address.')
  remember({ id, address })
  return walletSigner(id, address)
}

export function resume() {
  try {
    const { id, address, ...rest } = JSON.parse(localStorage.getItem(SESSION))
    if (id === 'passkey') return network.passkeys && address ? passkeySigner({ address, ...rest }) : null
    return OPTIONS[id] && address ? walletSigner(id, address) : null
  } catch {
    return null
  }
}

export const disconnect = () => localStorage.removeItem(SESSION)
