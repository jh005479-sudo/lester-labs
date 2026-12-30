'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAccount } from 'wagmi'
import { LockForm } from '@/components/locker/LockForm'
import { MyLocks } from '@/components/locker/MyLocks'
import { LOCKER_CREATION_AVAILABLE } from '@/lib/publicReleaseStatus'

export default function LockerPage() {
  const { isConnected } = useAccount()
  const [tab, setTab] = useState<'create' | 'my-locks'>(LOCKER_CREATION_AVAILABLE ? 'create' : 'my-locks')
  useEffect(() => { if (new URLSearchParams(window.location.search).get('tab') === 'my-locks') queueMicrotask(() => setTab('my-locks')) }, [])
  return <main aria-label="Liquidity locker" className="workspace-page narrow">
    <header className="workspace-heading"><div><p className="workspace-eyebrow">Liquidity locks · LitVM testnet</p><h1>{LOCKER_CREATION_AVAILABLE ? 'Lock your liquidity' : 'Manage liquidity locks'}</h1><p>Check an existing lock and see when you can withdraw.</p></div></header>
    {!LOCKER_CREATION_AVAILABLE && <p className="workspace-notice">New deposits are paused. Do not approve tokens for this locker. You can still check existing records and withdraw eligible locks.</p>}
    <div className="mb-6 flex flex-wrap gap-3" role="group" aria-label="Locker view">
      <button disabled={!LOCKER_CREATION_AVAILABLE} className={`workspace-button ${tab === 'create' ? '' : 'secondary'}`} aria-pressed={tab === 'create'} onClick={() => setTab('create')}>New lock</button>
      <button className={`workspace-button ${tab === 'my-locks' ? '' : 'secondary'}`} aria-pressed={tab === 'my-locks'} onClick={() => setTab('my-locks')}>Find a lock</button>
      <Link className="workspace-button secondary" href="/locker/verify">Verify a certificate</Link>
    </div>
    {!isConnected && <p className="workspace-note mb-6">Look up a certificate without connecting. Connect the withdrawal wallet to manage an existing lock. <Link href="/setup?next=/locker" className="text-violet-300 underline">Get set up</Link></p>}
    {LOCKER_CREATION_AVAILABLE && tab === 'create' ? <LockForm /> : <MyLocks />}
  </main>
}
