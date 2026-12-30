import { decodeEventLog, formatEther, hexToBytes, keccak256, stringToHex, type Address, type Hex } from 'viem'
import { LEDGER_ABI } from '@/config/abis'

export { LEDGER_ABI } from '@/config/abis'
export { LEDGER_ADDRESS } from '@/config/contracts'

export const LEDGER_MAX_MESSAGE_BYTES = 1024
export const LEDGER_PAGE_SIZE = 50
export const LEDGER_POLL_INTERVAL_MS = 30_000
export const LEDGER_DEFAULT_FEE = 10_000_000_000_000_000n
export const LEDGER_POST_GAS_LIMIT = 150_000n
export const LEDGER_MESSAGE_POSTED_SIGNATURE = 'MessagePosted(address,uint256,uint256,bytes)'
export const LEDGER_MESSAGE_POSTED_TOPIC = keccak256(stringToHex(LEDGER_MESSAGE_POSTED_SIGNATURE))
export const LEDGER_EXPLORER_BASE_URL = '/explorer'

const utf8Decoder = new TextDecoder()

export type LedgerRpcLog = {
  address?: Address
  blockHash?: Hex | null
  blockNumber?: Hex | null
  data: Hex
  logIndex?: Hex | null
  removed?: boolean
  topics: Hex[]
  transactionHash?: Hex | null
}

export type LedgerMessage = {
  id: string
  sender: Address
  index: bigint
  timestamp: number
  text: string
  txHash?: Hex
  blockHash?: Hex
  blockNumber?: bigint
  logIndex?: bigint
  isHighlighted?: boolean
}

export function formatLedgerFee(fee?: bigint | null): string {
  return formatEther(fee ?? LEDGER_DEFAULT_FEE)
}

export function decodeLedgerMessage(data: Hex): string {
  try {
    return utf8Decoder.decode(hexToBytes(data)).replace(/\0+$/, '')
  } catch {
    return ''
  }
}

export function decodeLedgerLog(log: LedgerRpcLog): LedgerMessage | null {
  if (!log || log.removed || !Array.isArray(log.topics) || log.topics.length !== 3) return null
  if (!log.topics.every((topic) => typeof topic === 'string' && /^0x[0-9a-f]{64}$/i.test(topic))) return null
  if (log.topics[0].toLowerCase() !== LEDGER_MESSAGE_POSTED_TOPIC.toLowerCase()) return null
  // ABI encoding adds three words for timestamp, dynamic offset and length.
  if (typeof log.data !== 'string' || log.data.length > 2 + (LEDGER_MAX_MESSAGE_BYTES + 96) * 2) return null

  try {
    const decoded = decodeEventLog({
      abi: LEDGER_ABI,
      data: log.data,
      topics: log.topics as [Hex, ...Hex[]],
      strict: true,
    })

    if (decoded.eventName !== 'MessagePosted') {
      return null
    }

    const sender = decoded.args.sender as Address
    const index = decoded.args.index as bigint
    const timestamp = Number(decoded.args.timestamp as bigint)
    const messageData = decoded.args.data as Hex
    if (!Number.isSafeInteger(timestamp) || !Number.isFinite(new Date(timestamp * 1000).getTime())) return null
    if (!messageData || messageData.length <= 2 || messageData.length > 2 + 2 * LEDGER_MAX_MESSAGE_BYTES) return null

    return {
      id: index.toString(),
      sender,
      index,
      timestamp,
      text: decodeLedgerMessage(messageData),
      txHash: log.transactionHash ?? undefined,
      blockHash: log.blockHash ?? undefined,
      blockNumber: log.blockNumber ? BigInt(log.blockNumber) : undefined,
      logIndex: log.logIndex ? BigInt(log.logIndex) : undefined,
      isHighlighted: false,
    }
  } catch {
    return null
  }
}

export function compareLedgerMessages(a: LedgerMessage, b: LedgerMessage): number {
  if (a.index !== b.index) {
    return a.index > b.index ? -1 : 1
  }

  if ((a.blockNumber ?? 0n) !== (b.blockNumber ?? 0n)) {
    return (a.blockNumber ?? 0n) > (b.blockNumber ?? 0n) ? -1 : 1
  }

  if ((a.logIndex ?? 0n) !== (b.logIndex ?? 0n)) {
    return (a.logIndex ?? 0n) > (b.logIndex ?? 0n) ? -1 : 1
  }

  return 0
}
