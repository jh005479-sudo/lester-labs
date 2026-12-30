import type { Hex } from 'viem'

const MAX_POLL_BLOCKS = 256
const POLL_OVERLAP = 3

/** Keep a small overlap for delayed logs, but never catch up with a large historical scan. */
export function getLedgerPollWindow(previous: number | null, latest: number) {
  if (!Number.isSafeInteger(latest) || latest < 1 ||
      (previous !== null && (!Number.isSafeInteger(previous) || previous < 1 || latest < previous))) {
    throw new Error('Invalid Ledger block range.')
  }
  const fromBlock = Math.max(1, (previous ?? latest) - POLL_OVERLAP, latest - MAX_POLL_BLOCKS + 1)
  return {
    fromBlock,
    toBlock: latest,
    skippedBlocks: previous === null ? 0 : Math.max(0, fromBlock - previous - 1),
  }
}

/** The feed deduplicates by message index before publishing this sample. */
export function countViewerPosts(messages: readonly { sender: string }[], viewerAddress?: string) {
  if (!viewerAddress) return null
  const viewer = viewerAddress.toLowerCase()
  return messages.reduce((count, message) => count + Number(message.sender.toLowerCase() === viewer), 0)
}

export function padUint256Topic(value: bigint): Hex {
  return `0x${value.toString(16).padStart(64, '0')}` as Hex
}

export function getDescendingLedgerIndexPage(startAfter: bigint, pageSize: number): bigint[] {
  if (startAfter <= 0n || pageSize <= 0) return []

  const safePageSize = Math.floor(pageSize)
  const available = startAfter > BigInt(safePageSize) ? safePageSize : Number(startAfter)

  return Array.from({ length: available }, (_, offset) => startAfter - 1n - BigInt(offset))
}
