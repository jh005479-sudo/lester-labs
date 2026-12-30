import { notFound } from 'next/navigation'
import { validAddress } from '@/lib/projectJourney'
import { ProjectWorkspace } from './ProjectWorkspace'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Project workspace | Lester Labs' }

export default async function ProjectPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params
  if (!validAddress(address)) notFound()
  return <ProjectWorkspace address={address} />
}
