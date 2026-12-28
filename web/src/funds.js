// The funds this copy of Lenora lends against. Each has a Lenora contract of its own.
//
// The first one locks shares inside the holder's wallet, because its token has
// the `lien` role. The others are ordinary Stellar assets, which can't do that,
// so the shares a holder pledges move into a safe of their own.
import { isTest, network } from './network.js'

const { contracts, funds: opened = [] } = network.deployment

/** What people should know about an asset, and a fair starting price for a new buyer. */
const ABOUT = {
  USTRY: { icon: 'bonds', about: 'US Treasury bonds', by: 'Etherfuse', price: '1.05' },
  USDY: { icon: 'growth', about: 'US dollar yield', by: 'Ondo', price: '1.12' },
}

const own = contracts.lenora &&
  contracts.fund && {
    id: 'fund',
    title: 'Lenora Fund',
    icon: 'shell',
    about: 'Locks inside your wallet',
    unit: 'shares',
    price: '0.97',
    lenora: contracts.lenora,
    token: contracts.fund,
  }

export const funds = [
  ...(own ? [own] : []),
  ...opened.map((f) => ({
    id: f.code,
    title: f.code,
    unit: f.code,
    price: '1',
    icon: 'growth',
    ...ABOUT[f.code],
    ...f,
    ...(isTest && { about: `Test copy of ${ABOUT[f.code]?.about ?? f.code}` }),
  })),
]
export const mainFund = funds[0]
export const fundById = (id) => funds.find((f) => f.id === id) ?? mainFund
/** The fund that an offer, bid or loan belongs to. */
export const fundOf = ({ at }) => funds.find((f) => f.lenora === at) ?? mainFund
