// The wallet check reads real balances, so its sums and its warnings are tested here.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Keypair } from '@stellar/stellar-sdk'
import { ONE, quote } from '../src/money.js'
import { addressTrouble, couldBorrow, REAL, TERMS } from '../src/realfunds.js'

test('the amount shown is the most a loan contract would allow', () => {
  for (const { price } of REAL) {
    for (const shares of [1n, 7n, 123n * ONE + 1n, 522_431n * ONE + 3_494_606n]) {
      const most = couldBorrow(shares, price)
      const covered = (principal) =>
        quote({ shares, principal, interestBps: TERMS.interest_bps, price, feeBps: TERMS.fee_bps }).covered
      assert.ok(most === 0n || covered(most))
      assert.ok(!covered(most + 2n))
    }
  }
  assert.equal(couldBorrow(0n, REAL[0].price), 0n)
})

test('only a real address is looked up, and a secret key is called out', () => {
  assert.equal(addressTrouble(` ${REAL[0].issuer} `), undefined)
  assert.equal(addressTrouble('CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75'), undefined)
  for (const bad of ['', 'hello', REAL[0].issuer.slice(0, -1), REAL[0].issuer.replace('GCRY', 'GCRZ')])
    assert.match(addressTrouble(bad), /56 characters/)
  assert.match(addressTrouble(Keypair.random().secret()), /secret key/)
})
