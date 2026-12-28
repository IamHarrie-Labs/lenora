// Which Stellar network this copy of Lenora talks to.
// Website: VITE_NETWORK=mainnet npm run build. Scripts: NETWORK=mainnet node ...
import { Networks } from '@stellar/stellar-sdk'
import mainnet from '../../deployments/mainnet.json' with { type: 'json' }
import testnet from '../../deployments/testnet.json' with { type: 'json' }

const NETWORKS = {
  testnet: {
    label: 'Testnet',
    passphrase: Networks.TESTNET,
    rpc: 'https://soroban-testnet.stellar.org',
    explorer: 'https://stellar.expert/explorer/testnet',
    friendbot: 'https://friendbot.stellar.org',
    horizon: 'https://horizon-testnet.stellar.org',
    deployment: testnet,
    // Contracts the Stellar Development Foundation published for passkey accounts.
    passkeys: {
      accountWasmHash: 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1',
      webauthnVerifierAddress: 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F',
    },
  },
  mainnet: {
    label: 'Mainnet',
    passphrase: Networks.PUBLIC,
    rpc: 'https://mainnet.sorobanrpc.com',
    explorer: 'https://stellar.expert/explorer/public',
    friendbot: null,
    horizon: 'https://horizon.stellar.org',
    deployment: mainnet,
    usdcIssuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
  },
}

export const networkName = import.meta.env?.VITE_NETWORK ?? globalThis.process?.env?.NETWORK ?? 'testnet'
export const network = NETWORKS[networkName]
if (!network) throw new Error(`Unknown network: ${networkName}`)
export const isTest = networkName === 'testnet'
const { contracts, funds = [] } = network.deployment
/** False until Lenora and a fund it can lend against are both on this network. */
export const isLive = Boolean((contracts.lenora && contracts.fund) || funds.length)
