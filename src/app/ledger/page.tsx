'use client'

import { useAccount, useReadContract } from 'wagmi'
import { LedgerStats } from '@/components/ledger/LedgerStats'
import { MessageComposer } from '@/components/ledger/MessageComposer'
import { MessageFeed } from '@/components/ledger/MessageFeed'
import { LaunchFlowRail } from '@/components/shared/LaunchFlowRail'
import { LiveActivityRail } from '@/components/shared/LiveActivityRail'
import { LEDGER_ABI } from '@/config/abis'
import { LEDGER_ADDRESS, LITVM_TESTNET_CONTRACTS, isCanonicalLitvmContract } from '@/config/contracts'
import { litvm } from '@/config/chains'
import { useLedgerFeed } from '@/hooks/useLedgerFeed'
import { formatLedgerFee } from '@/lib/contracts/ledger'
import { type Hex } from 'viem'
import { PUBLIC_RELEASE_STATUS } from '@/lib/publicReleaseStatus'

export default function LedgerPage() {
  const { address: connectedAddress } = useAccount()
  const ledgerConfigured = isCanonicalLitvmContract(LEDGER_ADDRESS, LITVM_TESTNET_CONTRACTS.ledger)

  const {
    data: messageCount,
    isError: isMessageCountError,
    refetch: refetchMessageCount,
  } = useReadContract({
    address: LEDGER_ADDRESS,
    abi: LEDGER_ABI,
    functionName: 'messageCount',
    chainId: litvm.id,
    query: {
      enabled: ledgerConfigured,
    },
  })

  const { data: minFee, isLoading: isFeeLoading } = useReadContract({
    address: LEDGER_ADDRESS,
    abi: LEDGER_ABI,
    functionName: 'MIN_FEE',
    chainId: litvm.id,
    query: {
      enabled: ledgerConfigured,
    },
  })

  const messageCountValue = messageCount as bigint | undefined
  const minFeeValue = minFee as bigint | undefined

  const {
    messages,
    isLoadingInitial,
    isLoadingMore,
    hasMore,
    connectionMode,
    error,
    userPostCount,
    loadMore,
    ingestConfirmedTransaction,
  } = useLedgerFeed({
    address: LEDGER_ADDRESS,
    initializationReady: ledgerConfigured,
    totalMessageCount: isMessageCountError ? undefined : messageCountValue,
    viewerAddress: connectedAddress,
  })

  const highestKnownIndex = messages[0]?.index !== undefined ? messages[0].index + 1n : 0n
  const totalMessages = !ledgerConfigured || isMessageCountError
    ? 'Unavailable'
    : messageCountValue === undefined
      ? 'Loading…'
      : (messageCountValue > highestKnownIndex ? messageCountValue : highestKnownIndex).toLocaleString()

  async function handleComposerConfirmed(txHash: Hex) {
    await ingestConfirmedTransaction(txHash)
    await refetchMessageCount()
  }

  return (
    <main aria-label="Ledger" className="min-h-screen bg-[var(--background)] text-white">
      <div className="pt-[120px] max-w-7xl mx-auto px-4 pb-20">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Ledger</h1>
            <p className="text-white/50 text-sm mt-1">
              Read the bounded event-backed message history and verify the source-pinned contract.<br />
              {PUBLIC_RELEASE_STATUS.ordinaryWritesEnabled
                ? 'New testnet posts target the source-pinned immutable replacement Ledger.'
                : 'New paid posts remain disabled during post-compromise containment.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:min-w-[560px]">
            <div className="analytics-card rounded-lg border border-white/10 bg-[var(--surface-1)] px-4 py-3">
              <p className="text-xs text-white/40 uppercase tracking-wider">Posting Fee</p>
              <p role="status" className="mt-1 wrap-anywhere font-mono text-sm font-semibold text-white">{minFeeValue === undefined ? (isFeeLoading ? 'Loading…' : 'Unavailable') : `${formatLedgerFee(minFeeValue)} zkLTC`}</p>
            </div>
            <div className="analytics-card rounded-lg border border-white/10 bg-[var(--surface-1)] px-4 py-3">
              <p className="text-xs text-white/40 uppercase tracking-wider">Messages</p>
              <p role="status" className="mt-1 wrap-anywhere font-mono text-sm font-semibold text-white">{totalMessages}</p>
            </div>
            <div className="analytics-card rounded-lg border border-white/10 bg-[var(--surface-1)] px-4 py-3">
              <p className="text-xs text-white/40 uppercase tracking-wider">Storage</p>
              <p className="text-sm font-semibold font-mono text-white mt-1">Events only</p>
            </div>
            <div className="analytics-card rounded-lg border border-white/10 bg-[var(--surface-1)] px-4 py-3">
              <p className="text-xs text-white/40 uppercase tracking-wider">Limit</p>
              <p className="text-sm font-semibold font-mono text-white mt-1">1024 bytes</p>
            </div>
          </div>
        </div>

        <LaunchFlowRail active="ledger" compact />
        <div className="mt-8">
          <LiveActivityRail surface="ledger" />
        </div>

        {!ledgerConfigured ? (
            <div
              className="analytics-card rounded-[28px] border p-8"
              style={{
                background: 'linear-gradient(180deg, rgba(17,13,32,0.96) 0%, rgba(10,8,24,0.96) 100%)',
                borderColor: 'rgba(248,113,113,0.2)',
              }}
            >
              <h2 className="text-2xl font-semibold tracking-tight">Ledger address missing</h2>
              <p className="mt-3 max-w-2xl text-sm leading-7" style={{ color: 'rgba(240,238,245,0.52)' }}>
                The source-pinned Ledger deployment is unavailable or failed canonical-address validation. Update the reviewed deployment registry before using this page.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <LedgerStats
                messageCount={totalMessages}
                userPostCount={userPostCount}
              />

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
                <MessageComposer
                  address={LEDGER_ADDRESS}
                  onConfirmed={handleComposerConfirmed}
                />

                <MessageFeed
                  connectionMode={connectionMode}
                  error={error}
                  hasMore={hasMore}
                  isLoadingInitial={isLoadingInitial}
                  isLoadingMore={isLoadingMore}
                  loadMore={loadMore}
                  messages={messages}
                />
              </div>
            </div>
          )}
      </div>
    </main>
  )
}
