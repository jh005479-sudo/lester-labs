'use client'

import { HealthPanel } from '@/components/analytics/HealthPanel'

export default function HealthPage() {
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <main aria-label="Network health" className="mx-auto max-w-7xl px-4 pt-[120px] pb-20 sm:px-6 lg:px-8">
        <h1 className="mb-6 text-2xl font-bold tracking-tight">Network health</h1>
        <HealthPanel />
      </main>
    </div>
  )
}
