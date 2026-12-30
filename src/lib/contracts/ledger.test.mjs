import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { countViewerPosts, getDescendingLedgerIndexPage, getLedgerPollWindow, padUint256Topic } from '../ledgerPagination.ts'

describe('bounded Ledger polling', () => {
  it('starts at the tip and overlaps recent polls without reading earlier than block one', () => {
    assert.deepEqual(getLedgerPollWindow(null, 4_000_000), { fromBlock: 3_999_997, toBlock: 4_000_000, skippedBlocks: 0 })
    assert.deepEqual(getLedgerPollWindow(4_000_000, 4_000_020), { fromBlock: 3_999_997, toBlock: 4_000_020, skippedBlocks: 0 })
    assert.deepEqual(getLedgerPollWindow(1, 2), { fromBlock: 1, toBlock: 2, skippedBlocks: 0 })
  })

  it('caps recovery at 256 blocks and reports only uncovered blocks after a long pause', () => {
    assert.deepEqual(getLedgerPollWindow(100, 356), { fromBlock: 101, toBlock: 356, skippedBlocks: 0 })
    assert.deepEqual(getLedgerPollWindow(100, 357), { fromBlock: 102, toBlock: 357, skippedBlocks: 1 })
    assert.deepEqual(getLedgerPollWindow(100, 1_000_000), { fromBlock: 999_745, toBlock: 1_000_000, skippedBlocks: 999_644 })
  })

  it('rejects missing, unsafe and regressing heads', () => {
    for (const head of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => getLedgerPollWindow(null, head))
      assert.throws(() => getLedgerPollWindow(head, 101))
    }
    assert.throws(() => getLedgerPollWindow(102, 101))
  })
})

describe('viewer count in the loaded Ledger sample', () => {
  it('uses only displayed posts, handles mixed case and follows wallet changes', () => {
    const posts = [{ sender: '0xAb' }, { sender: '0xcd' }, { sender: '0xab' }]
    assert.equal(countViewerPosts(posts), null)
    assert.equal(countViewerPosts(posts, '0xAB'), 2)
    assert.equal(countViewerPosts(posts, '0xCd'), 1)
    assert.equal(countViewerPosts(posts, '0xEf'), 0)
    assert.equal(countViewerPosts([], '0xAB'), 0)
  })
})

describe('padUint256Topic', () => {
  it('encodes bigint event indexes as 32-byte topic hex', () => {
    assert.equal(
      padUint256Topic(7330n),
      '0x0000000000000000000000000000000000000000000000000000000000001ca2',
    )
  })
})

describe('getDescendingLedgerIndexPage', () => {
  it('returns the newest message indexes first from a total count cursor', () => {
    assert.deepEqual(getDescendingLedgerIndexPage(7331n, 5), [7330n, 7329n, 7328n, 7327n, 7326n])
  })

  it('caps the page at zero without underflowing', () => {
    assert.deepEqual(getDescendingLedgerIndexPage(3n, 10), [2n, 1n, 0n])
  })
})
