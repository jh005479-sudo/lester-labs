import assert from 'node:assert/strict'
import { test } from 'node:test'
import { explorerAddressPath, explorerTransactionPath, publicCertificateUrl } from './recoveryLinks.ts'

const address = '0x' + 'aB'.repeat(20)
const hash = '0x' + 'cd'.repeat(32)

test('recovery links preserve complete identifiers and stay in their own explorer routes', () => {
  assert.equal(explorerAddressPath(address), '/address/' + address)
  assert.equal(explorerTransactionPath(hash), '/tx/' + hash)
  assert.equal(explorerAddressPath(hash), null)
  assert.equal(explorerTransactionPath(address), null)
  assert.equal(explorerAddressPath('0x' + '0'.repeat(40)), null)
  for (const value of [null, 0, undefined, '', 'https://example.org/', [], {}]) {
    assert.equal(explorerAddressPath(value), null)
    assert.equal(explorerTransactionPath(value), null)
  }
  for (const suffix of ['/', '?a=1', '#details', ' ', '\n', '%20']) {
    assert.equal(explorerAddressPath(address + suffix), null)
    assert.equal(explorerTransactionPath(hash + suffix), null)
  }
})

test('certificate clipboard and navigation share one canonical chain, locker and ID', () => {
  for (const id of ['0', '42', (2n ** 256n - 1n).toString()]) {
    assert.equal(publicCertificateUrl(address, id), `https://www.lester-labs.com/locker/verify?chain=4441&contract=${address.toLowerCase()}&id=${id}`)
  }
  for (const id of ['', '01', '1.5', '-1', '1&chain=1', (2n ** 256n).toString()]) {
    assert.equal(publicCertificateUrl(address, id), null)
  }
  assert.equal(publicCertificateUrl('bad', '42'), null)
})
