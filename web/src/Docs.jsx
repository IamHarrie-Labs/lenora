import { useEffect, useRef, useState } from 'react'
import { contractUrl } from './chain.js'
import { funds } from './funds.js'
import { ids } from './lenora.js'
import { Copy } from './ui.jsx'
import { isTest, networkName } from './network.js'

const Steps = ({ items }) => (
  <ol className="steps">
    {items.map(([t, d]) => (
      <li key={t}>
        <b>{t}</b>
        <p>{d}</p>
      </li>
    ))}
  </ol>
)
const Table = ({ head, rows }) => (
  <div className="table">
    <table>
      {head && (
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map(([a, ...rest]) => (
          <tr key={a}>
            <th scope="row">{a}</th>
            {rest.map((c, i) => (
              <td key={i}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)
const Fn = ({ children }) => <code>{children}</code>

export const CONTRACTS = [
  ['Lenora', 'Holds the offers, bids and loans', ids.lenora],
  ['Fund', 'A regulated fund token that can lock shares', ids.fund],
  ['Issuer rules', 'Records who may hold the fund', ids.rules],
  ...funds
    .filter((f) => f.safes)
    .flatMap((f) => [
      [`Lenora for ${f.title}`, `The same loan contract, for ${f.title}`, f.lenora],
      [`${f.title} safes`, 'Opens a safe for each borrower', f.safes],
    ]),
  [isTest ? 'Dollar' : 'USDC', 'The money loans are paid in', ids.dollar],
  ['Ordinary loan', 'Used only for the comparison', ids.ordinary],
].filter(([, , id]) => id)
export const Contracts = () => (
  <ul className="contracts">
    {CONTRACTS.map(([name, what, id]) => (
      <li key={id}>
        <div>
          <b>{name}</b>
          <span>{what}</span>
        </div>
        <a href={contractUrl(id)} target="_blank" rel="noreferrer">
          <code>
            {id.slice(0, 8)}…{id.slice(-8)}
          </code>
        </a>
        <Copy text={id} label={`Copy the ${name} address`} />
      </li>
    ))}
  </ul>
)

const SECTIONS = [
  [
    'what',
    'What Lenora is',
    () => (
      <>
        <p>
          Suppose you own shares in a fund and you need cash for a month. You could sell the shares, but then
          you lose the fund and have to buy back in later. Lenora lets you borrow dollars against the shares
          and keep them.
        </p>
        <p>
          It works with <b>tokenized funds</b>. A tokenized fund is an ordinary fund whose shares are recorded
          on a public ledger, so you hold them in a digital wallet. The company behind the fund is called the
          issuer. It often approves every person who may hold a share, and it can take shares back.
        </p>
        <p>
          This is what makes lending difficult. If a borrower disappears, the lender usually can’t take the
          shares, because the issuer never approved the lender, and the shares may be gone. Lenora adds a
          third person to solve this. An approved buyer agrees on a price before the loan starts and sets the
          cash aside, so the lender can be repaid in dollars.
        </p>
      </>
    ),
  ],
  [
    'funds',
    'Where your shares wait',
    () => (
      <>
        <p>
          When you borrow, the shares you pledge are locked until you repay. Where they wait depends on the
          fund, and you choose the fund at the top of the app.
        </p>
        <Table
          rows={[
            [
              'In your own wallet',
              'Some funds have a token that can lock part of a balance. The shares stay exactly where they are.' +
                (ids.fund ? ' The Lenora Fund works this way.' : ''),
            ],
            [
              'In a safe of your own',
              'Ordinary Stellar assets, such as USTRY and USDY, can’t be locked in part. The shares you pledge move into a safe opened for you alone, in the same step as your loan.',
            ],
          ]}
        />
        <p>
          A safe has no key. It gives your shares back when you repay, and it gives them to your buyer if the
          deadline passes. Each borrower has a separate safe, so nothing that happens to another person’s
          shares can reach yours. You can open yours on the public ledger from Portfolio while a loan is open.
        </p>
        <p>Please don’t send anything to a safe yourself. Only a loan can move shares in and out of it.</p>
        {isTest && (
          <p>
            USTRY and USDY in this app are copies that we made for testing. They have the same rules as the
            real ones and no value, and we have no connection with the companies that issue the originals.
          </p>
        )}
      </>
    ),
  ],
  [
    'borrow',
    'How to borrow',
    () => (
      <>
        <p>
          {isTest ? 'You need a Lenora account or a Stellar wallet that' : 'You need a Stellar wallet that'}{' '}
          holds shares in the fund.
        </p>
        <Steps
          items={[
            [
              'Choose how many shares to lock',
              'Locking means you can’t sell or send them until the loan is over. Your other shares are free to use.',
            ],
            [
              'Choose how much to borrow',
              'The app shows the most you can take, which depends on the price the buyer has promised for your shares.',
            ],
            [
              'Pick a length and a buyer',
              'Each length has its own fixed interest. Each buyer has a price and a small fee.',
            ],
            [
              'Read the slip, then sign once',
              'It shows what you receive, what you repay and what you would still get if you didn’t repay. The shares lock and the dollars arrive in the same transaction.',
            ],
            [
              'Repay before the deadline',
              'Open Portfolio and choose Repay. Your shares unlock when the payment goes through. You can also add the deadline to your calendar from there, with a reminder ahead of time.',
            ],
          ]}
        />
      </>
    ),
  ],
  [
    'lend',
    'How to lend',
    () => (
      <>
        <p>
          You can lend without the issuer’s approval, because you never receive the fund’s shares. You are
          always paid in dollars.
        </p>
        <Steps
          items={[
            [
              'Post an offer',
              'Choose the amount, the interest for the whole loan and the length. Your dollars move into the contract, where borrowers can use them.',
            ],
            [
              'Wait for a borrower',
              'Several people can borrow from one offer. You can take back whatever hasn’t been borrowed at any time.',
            ],
            [
              'Collect your money',
              'After a loan ends, the dollars you lent and your interest wait for you in Portfolio until you collect them.',
            ],
          ]}
        />
        <p>
          You are repaid in full in every case. As with every regulated fund, the issuer keeps the legal power
          to take shares back from a wallet. If that happens during a loan, the buyer carries the loss, and
          the cash they set aside still repays you with your interest.
        </p>
      </>
    ),
  ],
  [
    'buy',
    'How to be a buyer',
    () => (
      <>
        <p>
          A buyer earns a fee for making a promise. You say what you would pay for the shares, you set that
          cash aside, and you are paid when a borrower uses your promise. Your wallet has to be able to hold
          the fund, since you may end up owning the shares. For some funds this needs the issuer’s approval.
        </p>
        <Steps
          items={[
            ['Post a bid', 'Choose how much cash to set aside, your price for each share and your fee.'],
            ['Earn the fee when a loan opens', 'It is yours however the loan ends.'],
            [
              'Get your cash back or receive the shares',
              'If the borrower repays, your cash is released. If they don’t, you receive the shares at the price you named.',
            ],
          ]}
        />
        <p>
          Your price stays fixed for the whole loan, whatever the fund is worth on the day. A lower price
          gives you more room, and a higher one attracts more borrowers.
        </p>
        <p>
          You also stand behind the issuer’s decisions. If the issuer takes back shares that were pledged to
          you, your cash still repays the lender, and you receive the shares that remain. The most this can
          cost you is what the borrower owed, so choose funds whose issuer you know and set your fee with that
          in mind.
        </p>
      </>
    ),
  ],
  [
    'deadline',
    'What happens at the deadline',
    () => (
      <>
        <p>
          Imagine that Ada locks 600 shares and borrows $550 for 30 days at 1% interest. A buyer has promised
          $0.98 for each share, so $588.00 is set aside before the loan opens.
        </p>
        <Table
          head={['', 'If Ada repays', 'If Ada doesn’t']}
          rows={[
            ['Ada', 'Pays $555.50 and her 600 shares unlock', 'Gives up the shares and receives $32.50'],
            ['The lender', 'Receives $555.50', 'Receives $555.50'],
            ['The buyer', 'Gets the $588.00 back', 'Pays $588.00 and receives 600 shares'],
          ]}
        />
        <p>
          Ada received $547.06 at the start, which is $550 less the buyer’s fee of $2.94. The lender’s result
          is the same in both columns, and that is the purpose of the design.
        </p>
        <p>
          The deadline is exact to the second. A payment made before it is always accepted, and once it has
          passed the loan can only be closed. Anyone can do that.
        </p>
      </>
    ),
  ],
  [
    'fees',
    'Fees and interest',
    () => (
      <>
        <p>Lenora doesn’t take a cut. These are the only costs.</p>
        <Table
          rows={[
            [
              'Interest',
              'Set by the lender and paid by the borrower. It covers the whole loan, so repaying early costs the same.',
            ],
            ['Buyer’s fee', 'Set by the buyer and taken once from the money the borrower receives.'],
            [
              'Network fee',
              'Paid to Stellar for each transaction. It is usually a small fraction of a cent.',
            ],
          ]}
        />
        <p>The interest and the buyer’s fee are fixed when the loan opens. Neither can change afterwards.</p>
      </>
    ),
  ],
  [
    'issuers',
    'For fund issuers',
    () => (
      <>
        <p>
          If your fund is an ordinary Stellar asset, people can already borrow against it with a safe, and you
          have nothing to change. You keep every power you have today.
        </p>
        <p>
          If you would like the shares to stay in your holders’ own wallets, your token can give Lenora a
          permission. We kept it small. It is one role on your token, called <Fn>lien</Fn>, and it can do
          three things.
        </p>
        <Steps
          items={[
            ['Lock shares', 'Only the exact number that the holder signed for.'],
            ['Unlock them', 'Only shares that were locked through this role.'],
            ['Deliver them', 'Only to a buyer you have approved, and only when a loan ends unpaid.'],
          ]}
        />
        <p>
          Your token keeps its own record of what each holder signed. A fault in the loan contract would still
          leave every other share out of reach. The role can’t create shares or freeze a wallet, and you keep
          all of your own powers.
        </p>
        <p>The change to your token is fewer than a hundred lines of code.</p>
        <p>
          You can withdraw the role whenever you like. Open loans can still be repaid, and any locked shares
          wait until you unlock them or restore the role.
        </p>
      </>
    ),
  ],
  [
    'developers',
    'For developers',
    () => (
      <>
        <p>
          Lenora is a set of smart contracts on Stellar. The website talks to them directly and has no server
          of its own, so anything the app does, your code can do too.
        </p>
        <Contracts />
        <h3>Read the loan contract</h3>
        <p>
          This prints the fund and the dollar that the contract works with. It needs the{' '}
          <a href="https://developers.stellar.org/docs/tools/cli" target="_blank" rel="noreferrer">
            Stellar CLI
          </a>{' '}
          and any funded key.
        </p>
        <pre tabIndex="0">
          <code>{`stellar contract invoke \\
  --id ${ids.lenora ?? funds[0]?.lenora} \\
  --network ${networkName} --source YOUR_KEY --send=no \\
  -- config`}</code>
        </pre>
        <h3>Functions</h3>
        <Table
          head={['Function', 'Who signs', 'What it does']}
          rows={[
            ['post_offer', 'Lender', 'Sets dollars aside to lend'],
            ['cancel_offer', 'Lender', 'Takes back what hasn’t been borrowed'],
            ['post_bid', 'Buyer', 'Sets cash aside at a fixed price for each share'],
            ['cancel_bid', 'Buyer', 'Takes back what isn’t backing a loan'],
            ['borrow', 'Borrower', 'Locks shares and pays out the loan'],
            ['repay', 'Borrower', 'Pays the loan and unlocks the shares'],
            ['repay_part', 'Borrower', 'Pays some of the loan and unlocks the same part of the shares'],
            ['settle', 'Anyone', 'Closes a loan after its deadline'],
            ['withdraw', 'The person owed', 'Collects money that is waiting'],
            ['unlock, deliver', 'Anyone', 'Finish a step the issuer’s rules had delayed'],
          ]}
        />
        <p>
          If the issuer has removed shares in the meantime, <Fn>deliver</Fn> also needs the buyer’s signature.
          You can look up a record with <Fn>offer</Fn>, <Fn>bid</Fn> or <Fn>loan</Fn>, and <Fn>credit</Fn>{' '}
          shows what a wallet is owed.
        </p>
      </>
    ),
  ],
  [
    'questions',
    'Common questions',
    () => (
      <div className="faq">
        {[
          [
            'Can I repay early?',
            'Yes, at any time before the deadline. The interest is for the whole loan, so the amount stays the same.',
          ],
          [
            'Can I repay a little at a time?',
            'Yes. Pay any amount before the deadline, and the same part of your shares unlocks straight away. If you pay half, half of them unlock. The deadline for the rest stays the same.',
          ],
          [
            'What if the fund’s price falls while I’m borrowing?',
            'Your loan doesn’t change. Lenora never looks at market prices, so a fall can’t trigger a sale. Only the deadline matters.',
          ],
          [
            'What if the price rises?',
            'Your shares are still yours, so repay and you keep the whole gain. If you miss the deadline, the buyer receives them at the price you agreed on.',
          ],
          [
            'Can Lenora move my shares or change my loan?',
            'No. The loan contract has no owner and no way to change it. It can only do what you signed for.',
          ],
          [
            'Which funds can I borrow against?',
            'The app lists them at the top of Portfolio. Lenora can work with any Stellar asset once somebody opens it for that asset and a lender and a buyer take part.',
          ],
          [
            'Can the issuer still freeze my wallet?',
            'Yes. An issuer keeps the powers the law gives it, and Lenora can’t override them.',
          ],
          [
            'What if the issuer takes shares back during a loan?',
            'The lender is still repaid in full from the buyer’s cash. The buyer agreed to carry that risk in return for the fee.',
          ],
          [
            'Where is my interest after a loan is repaid?',
            'It waits in Portfolio until you collect it. We built it this way so that nobody can block a repayment by refusing to receive money.',
          ],
          ...(isTest
            ? [
                [
                  'Do I need a wallet?',
                  'No. You can open an account with your fingerprint, your face or your device PIN. This is called a passkey, and your phone or computer keeps it for you. If you already use a Stellar wallet, you can connect that instead.',
                ],
                [
                  'How do I sign in on another device?',
                  'Choose Sign in and pick the same passkey. Passkeys saved with Google, Apple or a password manager follow you to your other devices. One saved to a single device works only there.',
                ],
              ]
            : []),
          [
            'Which wallets work?',
            isTest
              ? 'Varial (formerly Freighter), xBull and Albedo. Albedo opens in your browser, so there is nothing to install.'
              : 'Varial (formerly Freighter), xBull, Albedo and LOBSTR.',
          ],
        ].map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    ),
  ],
]

export function Docs() {
  const [at, setAt] = useState('what'),
    side = useRef(null)
  useEffect(() => {
    if (location.hash)
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
    const heads = SECTIONS.map(([id]) => document.getElementById(id))
    const read = () => {
      const end = innerHeight + scrollY >= document.body.scrollHeight - 4
      setAt(
        (end ? heads.at(-1) : (heads.findLast((h) => h.getBoundingClientRect().top < 190) ?? heads[0])).id,
      )
    }
    read()
    addEventListener('scroll', read, { passive: true })
    return () => removeEventListener('scroll', read)
  }, [])
  useEffect(() => {
    // Keep the current link in view when the list is a sideways strip.
    const on = side.current.querySelector('[aria-current]')
    side.current.scrollTo({ left: on.offsetLeft - side.current.clientWidth / 2 + on.offsetWidth / 2 })
  }, [at])
  return (
    <main className="docs" id="main">
      <nav aria-label="On this page" ref={side}>
        {SECTIONS.map(([id, name]) => (
          <a key={id} href={`#${id}`} aria-current={at === id ? 'true' : undefined}>
            {name}
          </a>
        ))}
      </nav>
      <div>
        <header>
          <h1>How Lenora works.</h1>
          <p className="lead">
            Start at the top if you’re new. Each part is short, and you can go straight to the one you need.
          </p>
        </header>
        {SECTIONS.map(([id, name, Body]) => (
          <section key={id} id={id}>
            <h2>{name}</h2>
            <Body />
          </section>
        ))}
      </div>
    </main>
  )
}
