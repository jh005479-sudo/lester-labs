'use client'

import { useEffect, useState } from 'react'
import { Loader2, Radio, RefreshCcw } from 'lucide-react'
import { MessageCard } from '@/components/ledger/MessageCard'
import { type LedgerMessage } from '@/lib/contracts/ledger'

interface MessageFeedProps {
  connectionMode: 'connecting' | 'polling'
  error: string | null
  hasMore: boolean
  isLoadingInitial: boolean
  isLoadingMore: boolean
  loadMore: () => Promise<void>
  messages: LedgerMessage[]
}

function SkeletonCard() {
  return (
    <div
      className="animate-pulse rounded-2xl border p-5"
      style={{ background: 'var(--surface-1)', borderColor: 'rgba(255,255,255,0.08)' }}
    >
      <div className="mb-4 flex items-center justify-between">
        <div className="h-6 w-32 rounded-full bg-white/8" />
        <div className="h-4 w-20 rounded-full bg-white/8" />
      </div>
      <div className="space-y-2">
        <div className="h-4 rounded-full bg-white/8" />
        <div className="h-4 rounded-full bg-white/8" />
        <div className="h-4 w-3/4 rounded-full bg-white/8" />
      </div>
    </div>
  )
}

export function MessageFeed({
  connectionMode,
  error,
  hasMore,
  isLoadingInitial,
  isLoadingMore,
  loadMore,
  messages,
}: MessageFeedProps) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(interval)
  }, [])

  return (
    <section
      className="analytics-card ledger-static-card rounded-[28px] border p-6 sm:p-7"
      style={{
        background: 'linear-gradient(180deg, rgba(14,10,28,0.96) 0%, rgba(10,8,24,0.96) 100%)',
        borderColor: 'rgba(255,255,255,0.08)',

      }}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span
            className="mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] uppercase tracking-[0.14em]"
            style={{
              color: '#9ed7ff',
              borderColor: 'rgba(62,178,255,0.2)',
              background: 'rgba(62,178,255,0.08)',
            }}
          >
            <Radio size={12} />
            Bounded event feed
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">Newest returned marks</h2>
          <p className="mt-2 text-sm leading-6" style={{ color: 'rgba(240,238,245,0.5)' }}>
            New posts appear at the top. Load up to 50 older messages at a time from the public index. The index may omit events. Your post count covers only messages loaded on this page.
          </p>
        </div>

        <div
          className="inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs"
          style={{
            borderColor: 'rgba(255,255,255,0.08)',
            background: 'rgba(255,255,255,0.03)',
            color: error ? '#fecaca' : connectionMode === 'polling' ? '#bbf7d0' : '#dbe2ff',
          }}
        >
          {connectionMode === 'polling' && <RefreshCcw size={13} />}
          {connectionMode === 'connecting' && <Loader2 size={13} className="animate-spin" />}
          {connectionMode === 'polling' && (error ? 'Updates may be incomplete' : 'Refreshes every 30 seconds')}
          {connectionMode === 'connecting' && 'Connecting'}
        </div>
      </div>

      {error && (
        <div
          role="status"
          className="mb-5 rounded-2xl border px-4 py-3 text-sm wrap-anywhere"
          style={{
            borderColor: 'rgba(248,113,113,0.22)',
            background: 'rgba(248,113,113,0.08)',
            color: '#fecaca',
          }}
        >
          {error}
        </div>
      )}

      <div className="space-y-4">
        {isLoadingInitial && (
          <>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </>
        )}

        {!error && !isLoadingInitial && !hasMore && messages.length === 0 && (
          <div
            className="rounded-[24px] border px-6 py-16 text-center"
            style={{
              borderColor: 'rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.02)',
            }}
          >
            <h3 className="text-lg font-semibold">No messages found</h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6" style={{ color: 'rgba(240,238,245,0.48)' }}>
              No posts were returned in this sample.
            </p>
          </div>
        )}

        {!isLoadingInitial && messages.map((message) => (
          <MessageCard key={message.id} message={message} now={now} />
        ))}
      </div>

      {hasMore && !isLoadingInitial && (
        <div className="mt-8 flex justify-center">
          <button
            onClick={() => void loadMore()}
            disabled={isLoadingMore}
            className="cin-btn cin-btn-ghost min-w-[200px] text-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoadingMore ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Loading older messages...
              </>
            ) : (
              messages.length ? 'Load older messages' : 'Load messages'
            )}
          </button>
        </div>
      )}
    </section>
  )
}
