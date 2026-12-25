// Which Stellar network this copy of Lenora talks to.
// Website: VITE_NETWORK=mainnet npm run build. Scripts: NETWORK=mainnet node ...
import { Networks } from '@stellar/stellar-sdk'
import mainnet from '../../deployments/mainnet.json' with { type: 'json' }
import testnet from '../../deployments/testnet.json' with { type: 'json' }

const NETWORKS = {
  testnet: {
    label: 'Testnet', passphrase: Networks.TESTNET, rpc: 'https://soroban-testnet.stellar.org',
    explorer: 'https://stellar.expert/explorer/testnet', friendbot: 'https://friendbot.stellar.org',
    deployment: testnet,
  },
  mainnet: {
    label: 'Mainnet', passphrase: Networks.PUBLIC, rpc: 'https://mainnet.sorobanrpc.com',
    explorer: 'https://stellar.expert/explorer/public', friendbot: null, deployment: mainnet,
    usdcIssuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
  },
}

export const networkName = import.meta.env?.VITE_NETWORK ?? globalThis.process?.env?.NETWORK ?? 'testnet'
export const network = NETWORKS[networkName]
if (!network) throw new Error(`Unknown network: ${networkName}`)
export const isTest = networkName === 'testnet'
/** False until Lenora and a fund that accepts it are both on this network. */
export const isLive = Boolean(network.deployment.contracts.lenora && network.deployment.contracts.fund)
