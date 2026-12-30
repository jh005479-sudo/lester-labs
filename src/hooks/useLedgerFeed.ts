'use client'

import { useEffect, useRef, useState } from 'react'
import { type Address, type Hex } from 'viem'
import { isValidContractAddress } from '@/config/contracts'
import { getLatestBlockNumber, getTransactionReceipt, rpc } from '@/lib/rpcClient'
import {
  compareLedgerMessages,
  decodeLedgerLog,
  LEDGER_MESSAGE_POSTED_TOPIC,
  LEDGER_POLL_INTERVAL_MS,
  type LedgerMessage,
  type LedgerRpcLog,
} from '@/lib/contracts/ledger'
import {
  fetchLedgerHistoryPage,
  type LedgerHistoryCursor,
} from '@/lib/contracts/ledgerHistory'
import { countViewerPosts, getLedgerPollWindow } from '@/lib/ledgerPagination'

type ConnectionMode = 'connecting' | 'polling'

interface UseLedgerFeedOptions {
  address: Address
  initializationReady?: boolean
  totalMessageCount?: bigint
  viewerAddress?: Address
}

const MAX_POLL_LOGS = 256

function toBlockHex(blockNumber: number): Hex {
  return `0x${blockNumber.toString(16)}` as Hex
}

export function useLedgerFeed({
  address,
  initializationReady = true,
  totalMessageCount,
  viewerAddress,
}: UseLedgerFeedOptions) {
  const [messages, setMessages] = useState<LedgerMessage[]>([])
  const [isLoadingInitial, setIsLoadingInitial] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('connecting')
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [pollError, setPollError] = useState<string | null>(null)
  const [gapNotice, setGapNotice] = useState<string | null>(null)

  const sessionRef = useRef(0)
  const messageMapRef = useRef(new Map<string, LedgerMessage>())
  // undefined starts the first page, null marks a completed archive.
  const historyIndexCursorRef = useRef<LedgerHistoryCursor | null | undefined>(undefined)
  const lastPolledBlockRef = useRef<number | null>(null)
  const loadInFlightRef = useRef(false)
  const pollInFlightRef = useRef(false)
  const highlightTimeoutsRef = useRef(new Set<number>())

  function clearHighlights() {
    for (const timeout of highlightTimeoutsRef.current) {
      window.clearTimeout(timeout)
    }
    highlightTimeoutsRef.current.clear()
  }

  function scheduleHighlightClear(messageId: string, session: number) {
    const timeout = window.setTimeout(() => {
      highlightTimeoutsRef.current.delete(timeout)

      if (session !== sessionRef.current) return

      const current = messageMapRef.current.get(messageId)
      if (!current?.isHighlighted) return

      messageMapRef.current.set(messageId, { ...current, isHighlighted: false })
      setMessages(Array.from(messageMapRef.current.values()).sort(compareLedgerMessages))
    }, 2400)

    highlightTimeoutsRef.current.add(timeout)
  }

  function upsertMessages(incoming: LedgerMessage[], highlight: boolean, session: number) {
    if (!incoming.length || session !== sessionRef.current) return

    let changed = false
    for (const message of incoming) {
      const existing = messageMapRef.current.get(message.id)
      const nextMessage: LedgerMessage = {
        ...(existing ?? {}),
        ...message,
        isHighlighted: existing?.isHighlighted || (!existing && highlight) || false,
      }

      const didChange =
        !existing ||
        existing.sender !== nextMessage.sender ||
        existing.text !== nextMessage.text ||
        existing.timestamp !== nextMessage.timestamp ||
        existing.txHash !== nextMessage.txHash ||
        existing.blockHash !== nextMessage.blockHash ||
        existing.blockNumber !== nextMessage.blockNumber ||
        existing.logIndex !== nextMessage.logIndex ||
        existing.isHighlighted !== nextMessage.isHighlighted

      if (!didChange) continue
      messageMapRef.current.set(message.id, nextMessage)
      changed = true
      if (highlight && !existing) scheduleHighlightClear(message.id, session)
    }

    if (changed) setMessages(Array.from(messageMapRef.current.values()).sort(compareLedgerMessages))
  }

  // A counter or RPC outage must never turn an archive read into a scan to genesis.
  // Only advance after decoding the entire requested page, so failed reads can be retried.
  async function loadMore() {
    const cursor = historyIndexCursorRef.current
    if (!initializationReady || !isValidContractAddress(address) || loadInFlightRef.current || cursor === null) return
    const session = sessionRef.current
    loadInFlightRef.current = true
    setHistoryError(null)
    if (cursor === undefined) setIsLoadingInitial(true)
    else setIsLoadingMore(true)

    try {
      const page = await fetchLedgerHistoryPage(address, cursor)
      if (session !== sessionRef.current) return
      const decoded = page.logs.map((log) => {
        const message = decodeLedgerLog(log)
        if (!message) throw new Error('Invalid Ledger event.')
        return message
      })
      upsertMessages(decoded, false, session)
      historyIndexCursorRef.current = page.nextCursor
      setHasMore(page.nextCursor !== null)
    } catch {
      if (session === sessionRef.current) {
        setHistoryError('We couldn’t refresh the Ledger. Try loading the messages again.')
        setHasMore(true)
      }
    } finally {
      if (session === sessionRef.current) {
        loadInFlightRef.current = false
        setIsLoadingInitial(false)
        setIsLoadingMore(false)
      }
    }
  }

  async function pollForNewMessages(session: number) {
    if (pollInFlightRef.current || session !== sessionRef.current) return
    pollInFlightRef.current = true

    try {
      const latestBlock = await getLatestBlockNumber()
      if (session !== sessionRef.current) return
      const { fromBlock, toBlock, skippedBlocks } = getLedgerPollWindow(lastPolledBlockRef.current, latestBlock)
      const logs = await rpc<LedgerRpcLog[]>('eth_getLogs', [
        {
          address,
          topics: [LEDGER_MESSAGE_POSTED_TOPIC],
          fromBlock: toBlockHex(fromBlock),
          toBlock: toBlockHex(toBlock),
        },
      ])

      if (session !== sessionRef.current) return
      if (!Array.isArray(logs) || logs.length > MAX_POLL_LOGS) throw new Error('Invalid Ledger poll size.')
      const decoded = logs.map((log) => {
        const message = decodeLedgerLog(log)
        if (log.address?.toLowerCase() !== address.toLowerCase() || !message || message.blockNumber === undefined ||
            message.blockNumber < BigInt(fromBlock) || message.blockNumber > BigInt(toBlock)) {
          throw new Error('Invalid Ledger poll event.')
        }
        return message
      })

      upsertMessages(decoded, true, session)
      // Only a successful poll moves the watermark. Receipts and archive pages may arrive out of order.
      lastPolledBlockRef.current = toBlock
      setPollError(null)
      if (skippedBlocks > 0) {
        setGapNotice(`Live updates skipped ${skippedBlocks.toLocaleString()} blocks before block ${fromBlock.toLocaleString()}. Some posts may be missing. Reload to check the latest index.`)
      }
    } catch {
      if (session === sessionRef.current) setPollError('Live updates are temporarily unavailable.')
    } finally {
      if (session === sessionRef.current) pollInFlightRef.current = false
    }
  }

  async function ingestConfirmedTransaction(txHash: Hex) {
    if (!isValidContractAddress(address)) return
    const session = sessionRef.current
    try {
      const receipt = await getTransactionReceipt(txHash)
      const logs = Array.isArray(receipt?.logs) ? (receipt.logs as LedgerRpcLog[]) : []
      const ledgerLogs = logs
        .filter((log) => log.address?.toLowerCase() === address.toLowerCase())
        .map((log) => decodeLedgerLog(log))
        .filter((message): message is LedgerMessage => Boolean(message))

      upsertMessages(ledgerLogs, true, session)
    } catch {
      // Receipt-driven feed insertion is best-effort and does not advance the polling window.
    }
  }

  useEffect(() => {
    const session = ++sessionRef.current
    messageMapRef.current = new Map()
    historyIndexCursorRef.current = undefined
    lastPolledBlockRef.current = null
    loadInFlightRef.current = false
    pollInFlightRef.current = false

    setMessages([])
    setHistoryError(null)
    setPollError(null)
    setGapNotice(null)
    setIsLoadingMore(false)
    setHasMore(false)
    setConnectionMode('connecting')
    if (!isValidContractAddress(address)) {
      setIsLoadingInitial(false)
      setHistoryError('The Ledger contract address is not configured.')
      return
    }
    setIsLoadingInitial(true)
    if (!initializationReady) return

    // History and the live feed use different providers. Neither waits on the other.
    void loadMore()
    setConnectionMode('polling')
    void pollForNewMessages(session)
    const pollingInterval = window.setInterval(() => {
      void pollForNewMessages(session)
    }, LEDGER_POLL_INTERVAL_MS)

    return () => {
      sessionRef.current += 1
      window.clearInterval(pollingInterval)
      clearHighlights()
    }
  // The transport lifecycle is keyed to the contract address and readiness gate.
  // Deliberately excluding the helper functions prevents reconnect loops on every render.
  // eslint-disable-next-line react-hooks-js/exhaustive-deps
  }, [address, initializationReady])

  const returnedCount = BigInt(messages.length)
  let archiveNotice: string | null = null
  if (!isLoadingInitial && !hasMore && !historyError && totalMessageCount !== undefined && returnedCount < totalMessageCount) {
    const unavailable = totalMessageCount - returnedCount
    archiveNotice = `The public chain index returned ${returnedCount.toLocaleString()} of ${totalMessageCount.toLocaleString()} counter-recorded messages. ` +
      `${unavailable.toLocaleString()} older event${unavailable === 1n ? ' is' : 's are'} currently unavailable from the provider archive.`
  }
  const userPostCount = messages.length === 0 && (isLoadingInitial || historyError || archiveNotice)
    ? null
    : countViewerPosts(messages, viewerAddress)
  const error = [historyError, archiveNotice, pollError, gapNotice].filter(Boolean).join(' ') || null

  return {
    messages,
    isLoadingInitial,
    isLoadingMore,
    hasMore,
    connectionMode,
    error,
    userPostCount,
    loadMore,
    ingestConfirmedTransaction,
  }
}
