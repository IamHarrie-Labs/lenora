// What people type, what they read, and what they are told when something fails.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { deadlineFile, remindBefore } from '../src/calendar.js'
import { parse, part, partInCents, percent, plain, term, until, usd } from '../src/format.js'
import { STATUS } from '../src/lenora.js'
import { ONE } from '../src/money.js'
import { explain, REASONS } from '../src/terms.js'

/** Reads `Name = 3,` lines out of one Rust enum. */
const rustEnum = (name, crate = 'lenora') => {
  const source = readFileSync(new URL(`../../contracts/${crate}/src/lib.rs`, import.meta.url), 'utf8')
  const body = new RegExp(`pub enum ${name} \\{([^}]*)\\}`).exec(source)[1]
  return new Map([...body.matchAll(/^\s*(\w+) = (\d+),/gm)].map(([, word, n]) => [Number(n), word]))
}

test('typed amounts become exact units, or nothing at all', () => {
  assert.equal(parse('1,234.5'), 12_345_000_000n)
  assert.equal(parse('0.0000001'), 1n)
  assert.equal(parse(' 7. '), 7n * ONE)
  for (const wrong of ['', '-1', '1.12345678', '1e5', 'ten', '.5', '1 000', 'NaN'])
    assert.equal(parse(wrong), null, wrong)
})

test('an amount survives being shown and typed back', () => {
  for (const raw of [0n, 1n, 10n, ONE, 123n * ONE + 4_500_000n, 999_999_999_999n * ONE + 9_999_999n]) {
    assert.equal(parse(plain(raw)), raw)
  }
})

test('quick amounts are tidy and never more than there is', () => {
  assert.equal(part(1_000n * ONE, 4n), 250n * ONE)
  assert.equal(part(5n * ONE, 2n), 2n * ONE)
  assert.equal(part(ONE, 4n), ONE / 4n)
  assert.equal(part(1_234_567n, 1n), 1_234_567n)
  assert.equal(partInCents(1_952_925_000n, 2n), 976_400_000n)
  assert.equal(partInCents(1_952_925_001n, 1n), 1_952_925_001n)
})

test('money, rates and times read plainly', () => {
  assert.equal(usd(5_555_000_000n), '$555.50')
  assert.equal(percent(55), '0.55%')
  assert.deepEqual([300n, 3_600n, 86_400n, 604_800n].map(term), ['5 minutes', '1 hour', '1 day', '7 days'])
  assert.deepEqual(
    [90_061_000, 3_660_000, 65_000, 5_000, -5].map((ms) => until(ms, 0)),
    ['1 d 1 h', '1 h 1 min', '1 min 05 s', '5 s', '0 s'],
  )
})

test('every error the website explains is one the contracts can give', () => {
  const lenora = rustEnum('LenoraError'),
    safes = rustEnum('SafesError', 'safes')
  const errors = new Map([...lenora, ...safes])
  assert.equal(errors.size, lenora.size + safes.size, 'a number means one thing only')
  const FROM_THE_FUND = 304
  assert.ok(errors.size >= 17)
  for (const code of Object.keys(REASONS).map(Number))
    assert.ok(errors.has(code) || code === FROM_THE_FUND, `code ${code}`)
})

test('loan states are in the contract’s order', () => {
  const inWords = [...rustEnum('Status')]
    .sort(([a], [b]) => a - b)
    .map(([, word]) => word.replace(/(?<=[a-z])(?=[A-Z])/g, ' ').toLowerCase())
  assert.deepEqual(
    STATUS.map((s) => s.toLowerCase()),
    inWords,
  )
})

test('failures are explained without jargon', () => {
  assert.match(explain({ code: 12 }), /deadline has passed/)
  assert.match(explain(new Error('User declined access')), /cancelled in your wallet/)
  assert.match(
    explain(Object.assign(new Error('x'), { name: 'NotAllowedError' })),
    /passkey wasn’t confirmed/,
  )
  assert.match(explain(new TypeError('Failed to fetch')), /Check your connection/)
  assert.match(explain(new Error('429 Too Many Requests')), /busy/)
  assert.equal(
    explain(new Error('HostError: '.repeat(40))),
    'The network refused this transaction. Nothing changed.',
  )
})

test('a calendar reminder carries the deadline and a warning before it', () => {
  const now = Date.UTC(2026, 11, 28, 12)
  const ends = now + 7 * 86_400_000
  const file = deadlineFile({ id: 'GABC:1', ends, amount: '$1,555.50', now, link: 'https://example.org/app' })
  assert.match(file, /DTSTART:20270104T120000Z\r\n/)
  assert.match(file, /TRIGGER:-PT1440M/)
  assert.match(file, /SUMMARY:Lenora loan of \$1\\,555\.50 is due/)
  assert.ok(file.split('\r\n').every((line) => !line.includes('\n')))
  assert.equal(remindBefore(4 * 3_600_000), 2 * 3_600_000)
})
