// Opens Lenora for an ordinary Stellar asset: a loan contract, and the safes
// that hold its pledged shares. Each names the other for good, so neither needs
// an owner. `deploy.js` style scripts and the mainnet launch both use this.
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Address, Operation, nativeToScVal } from '@stellar/stellar-sdk'
import { addr, addressOf, submit } from '../web/src/chain.js'

const WASM = process.env.WASM_DIR ?? 'target/wasm32v1-none/release'

/** A built contract and its fingerprint. */
export function built(name) {
  const wasm = readFileSync(`${WASM}/${name}.wasm`)
  const hash = createHash('sha256').update(wasm).digest()
  return { name, wasm, hash, id: hash.toString('hex') }
}

export const upload = (key, { wasm }) => submit(key, Operation.uploadContractWasm({ wasm }))

export const create = (key, { hash }, salt, ...constructorArgs) =>
  submit(
    key,
    Operation.createCustomContract({
      address: new Address(key.publicKey()),
      wasmHash: hash,
      salt,
      constructorArgs,
    }),
  ).then(({ value }) => value)

/**
 * Create the pair. The code must be uploaded already. Pass the same `salts` again
 * to carry on after a failure: the addresses follow from them.
 */
export async function openFund(key, { asset, dollar, salts, once = (_, work) => work() }) {
  const [lenora, safes] = salts.map((s) => addressOf(key.publicKey(), s))
  await once(`created Lenora for ${asset}`, () =>
    create(key, built('lenora'), salts[0], addr(safes), addr(dollar)),
  )
  await once(`created safes for ${asset}`, () =>
    create(
      key,
      built('safes'),
      salts[1],
      addr(asset),
      addr(lenora),
      nativeToScVal(new Uint8Array(built('safe').hash)),
    ),
  )
  return { lenora, safes }
}

export const newSalts = () => [randomBytes(32), randomBytes(32)]
