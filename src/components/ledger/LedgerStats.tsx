'use client'

import type { ReactNode } from 'react'
import { Coins, ScrollText } from 'lucide-react'

interface LedgerStatsProps {
  messageCount: string
  userPostCount: number | null
}

function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: ReactNode
  label: string
  value: string
  accent: string
}) {
  return (
    <div
      className="analytics-card rounded-2xl border p-5"
      style={{
        background: 'linear-gradient(180deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.02) 100%)',
        borderColor: 'rgba(255,255,255,0.08)',
      }}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
          style={{ background: `rgba(${accent},0.12)`, color: `rgb(${accent})` }}
        >
          {icon}
        </div>
        <span className="text-right text-[11px] uppercase tracking-[0.14em] text-white/70">
          {label}
        </span>
      </div>
      <div className="text-2xl font-semibold tracking-tight sm:text-[28px]" style={{ fontFamily: 'var(--font-heading)' }}>
        {value}
      </div>
    </div>
  )
}

export function LedgerStats({ messageCount, userPostCount }: LedgerStatsProps) {
  return (
    <section className="grid gap-4 sm:grid-cols-2">
      <StatCard
        icon={<ScrollText size={20} />}
        label="Total messages"
        value={messageCount}
        accent="94,106,210"
      />
      <StatCard
        icon={<Coins size={20} />}
        label="Your posts in loaded messages"
        value={userPostCount === null ? '—' : userPostCount.toLocaleString()}
        accent="244,114,182"
      />
    </section>
  )
}
