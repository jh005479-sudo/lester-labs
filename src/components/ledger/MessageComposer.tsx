'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useAccount, useReadContract, useWaitForTransactionReceipt } from 'wagmi'
import { ExternalLink, Loader2, PenLine, Wallet } from 'lucide-react'
import { toHex, type Hex } from 'viem'
import {
  LEDGER_ABI,
  LEDGER_EXPLORER_BASE_URL,
  LEDGER_MAX_MESSAGE_BYTES,
  LEDGER_POST_GAS_LIMIT,
  formatLedgerFee,
} from '@/lib/contracts/ledger'
import { useSafeWriteContract } from '@/hooks/useSafeWriteContract'
import { getWalletErrorMessage } from '@/lib/walletErrors'
import {
  hasApprovedLesterControl,
  isCanonicalLitvmContract,
  LESTER_TREASURY_STATUS,
  LITVM_TESTNET_CONTRACTS,
} from '@/config/contracts'
import { litvm } from '@/config/chains'
import { InjectedWalletButton } from '@/components/shared/InjectedWalletButton'

interface MessageComposerProps {
  address: `0x${string}`
  minFee?: bigint
  onConfirmed?: (txHash: Hex) => Promise<void> | void
}

type ComposerPhase = 'idle' | 'signing' | 'pending' | 'confirmed' | 'error'

const textEncoder = new TextEncoder()

function normalizeError(error: unknown): string {
  if (error instanceof Error && error.message.includes('Transfer failed')) {
    return 'Posting is temporarily unavailable because the ledger treasury destination is rejecting payouts.'
  }

  return getWalletErrorMessage(error, 'Something went wrong while posting to The Ledger.')
}

export function MessageComposer({ address, onConfirmed }: MessageComposerProps) {
  const { isConnected } = useAccount()
  const { ensureLitvmWrite, isWrongNetwork, isSwitchingChain, switchToLitvm, writeContractAsync } = useSafeWriteContract()

  const [draft, setDraft] = useState('')
  const [phase, setPhase] = useState<ComposerPhase>('idle')
  const [currentTxHash, setCurrentTxHash] = useState<Hex | undefined>()
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const handledReceiptHashRef = useRef<Hex | undefined>(undefined)
  const isCanonicalLedger = isCanonicalLitvmContract(address, LITVM_TESTNET_CONTRACTS.ledger)

  const { data: liveMinFee, isLoading: isFeeLoading } = useReadContract({
    address,
    abi: LEDGER_ABI,
    functionName: 'MIN_FEE',
    chainId: litvm.id,
    query: {
      enabled: isCanonicalLedger,
    },
  })
  const {
    data: ledgerOwner,
    isLoading: isOwnerLoading,
    isSuccess: isOwnerSuccess,
    refetch: refetchLedgerOwner,
  } = useReadContract({
    address,
    abi: LEDGER_ABI,
    functionName: 'owner',
    chainId: litvm.id,
    query: {
      enabled: isCanonicalLedger,
    },
  })
  const {
    data: ledgerTreasury,
    isLoading: isTreasuryLoading,
    isSuccess: isTreasurySuccess,
    refetch: refetchLedgerTreasury,
  } = useReadContract({
    address,
    abi: LEDGER_ABI,
    functionName: 'treasury',
    chainId: litvm.id,
    query: {
      enabled: isCanonicalLedger,
    },
  })

  const {
    isSuccess: isConfirmed,
    isError: isReceiptError,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: currentTxHash,
    chainId: litvm.id,
    query: {
      enabled: Boolean(currentTxHash),
    },
  })

  const byteLength = textEncoder.encode(draft).length
  const isEmpty = draft.trim().length === 0
  const isTooLong = byteLength > LEDGER_MAX_MESSAGE_BYTES
  const feeToPay = liveMinFee as bigint | undefined
  const feeReady = isCanonicalLedger && feeToPay !== undefined && !isFeeLoading
  const ledgerControlApproved =
    isOwnerSuccess &&
    isTreasurySuccess &&
    hasApprovedLesterControl({
      owner: ledgerOwner as string | undefined,
      treasury: ledgerTreasury as string | undefined,
      treasuryRequired: true,
    })
  const paidActionReady = feeReady && ledgerControlApproved
  const feeDisplay = feeReady ? `${formatLedgerFee(feeToPay)} zkLTC` : isFeeLoading ? 'Loading…' : 'Unavailable'

  const applyReceiptError = useEffectEvent((message: string) => {
    setPhase('error')
    setStatusMessage(message)
  })

  const applyReceiptSuccess = useEffectEvent((txHash: Hex) => {
    handledReceiptHashRef.current = txHash
    setPhase('confirmed')
    setStatusMessage('Your message is now part of the chain.')
    setDraft('')

    void Promise.resolve(onConfirmed?.(txHash)).catch(() => {
      // Feed hydration is best-effort and retried by the live feed.
    })
  })

  useEffect(() => {
    if (!isReceiptError || !receiptError) return
    applyReceiptError(normalizeError(receiptError))
  }, [isReceiptError, receiptError])

  useEffect(() => {
    if (!isConfirmed || !currentTxHash || handledReceiptHashRef.current === currentTxHash) return
    applyReceiptSuccess(currentTxHash)
  }, [currentTxHash, isConfirmed])

  async function handlePost() {
    if (!isConnected || isEmpty || isTooLong) return
    if (!isCanonicalLedger) {
      setPhase('error')
      setStatusMessage('Ledger address does not match the canonical LitVM deployment. Posting was blocked.')
      return
    }
    if (!feeReady || feeToPay === undefined) {
      setPhase('error')
      setStatusMessage('The current LitVM Ledger fee could not be verified. Posting was blocked.')
      return
    }
    if (!ledgerControlApproved) {
      setPhase('error')
      setStatusMessage(`Posting is disabled because ${LESTER_TREASURY_STATUS}.`)
      return
    }
    try {
      const [freshOwner, freshTreasury] = await Promise.all([
        refetchLedgerOwner(),
        refetchLedgerTreasury(),
      ])
      if (!hasApprovedLesterControl({
        owner: freshOwner.data as string | undefined,
        treasury: freshTreasury.data as string | undefined,
        treasuryRequired: true,
      })) {
        setPhase('error')
        setStatusMessage('Posting was blocked because a fresh on-chain read did not confirm the approved Ledger owner and treasury.')
        return
      }
    } catch {
      setPhase('error')
      setStatusMessage('Posting was blocked because the Ledger owner and treasury could not be verified on-chain.')
      return
    }
    if (!(await ensureLitvmWrite({
      action: 'posting to The Ledger',
      onError: (message) => {
        setPhase('error')
        setStatusMessage(message)
      },
    }))) {
      return
    }

    try {
      setPhase('signing')
      setStatusMessage(null)

      const txHash = await writeContractAsync({
        address,
        abi: LEDGER_ABI,
        functionName: 'post',
        args: [toHex(textEncoder.encode(draft))],
        gas: LEDGER_POST_GAS_LIMIT,
        value: feeToPay,
      })

      handledReceiptHashRef.current = undefined
      setCurrentTxHash(txHash)
      setPhase('pending')
      setStatusMessage('Waiting for confirmation from LitVM...')
    } catch (postError) {
      setPhase('error')
      setStatusMessage(normalizeError(postError))
    }
  }

  async function handleSwitchNetwork() {
    const result = await switchToLitvm()
    if (!result.switched) {
      setPhase('error')
      setStatusMessage(result.error ?? 'Network switch was not completed.')
      return
    }

    setPhase('idle')
    setStatusMessage('Switched to LitVM Testnet. Posting still requires an activated, source-pinned replacement.')
  }

  const buttonDisabled = !paidActionReady
    ? true
    : isWrongNetwork
    ? phase === 'pending' || isSwitchingChain
    : !isConnected || !isCanonicalLedger || !paidActionReady || isEmpty || isTooLong || phase === 'signing' || phase === 'pending'

  return (
    <section
      className="analytics-card rounded-[28px] border p-6 sm:p-7"
      style={{
        background: 'linear-gradient(180deg, rgba(17,13,32,0.96) 0%, rgba(10,8,24,0.96) 100%)',
        borderColor: 'rgba(255,255,255,0.08)',

      }}
    >
      <div className="mb-6 flex flex-col items-start justify-between gap-4 sm:flex-row xl:flex-col">
        <div>
          <span
            className="mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] uppercase tracking-[0.14em]"
            style={{
              color: '#8ea0ff',
              borderColor: 'rgba(94,106,210,0.28)',
              background: 'rgba(94,106,210,0.08)',
            }}
          >
            <PenLine size={12} />
            Write Status
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">Message composer</h2>
          <p className="mt-2 max-w-xl text-sm leading-6" style={{ color: 'rgba(240,238,245,0.52)' }}>
            {paidActionReady
              ? 'Historical messages are decoded from bounded reads. New testnet posts use only the source-pinned immutable Ledger after chain, runtime, target, message, and value checks.'
              : 'Historical messages are decoded from bounded reads. New paid posts remain disabled until the replacement roles and runtime are verified.'}
          </p>
        </div>

        <div
          className="analytics-card rounded-2xl border px-4 py-3 text-right"
          style={{ borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }}
        >
          <div className="text-[11px] uppercase tracking-[0.14em]" style={{ color: 'rgba(240,238,245,0.38)' }}>
            Configured fee
          </div>
          <div className="mt-1 font-mono text-sm text-white">{feeDisplay}</div>
        </div>
      </div>

      {!paidActionReady ? (
        <div
          className="rounded-[24px] border p-8 text-center"
          style={{ borderColor: 'rgba(248,113,113,0.24)', background: 'rgba(248,113,113,0.06)' }}
          role="alert"
        >
          <h3 className="text-lg font-semibold">New Ledger posts are disabled</h3>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6" style={{ color: 'rgba(254,226,226,0.72)' }}>
            Do not connect or approve a fee-bearing post. Historical reading remains available while the distinct controller, treasury, and source-pinned runtime are verified.
          </p>
        </div>
      ) : !isConnected ? (
        <div
          className="rounded-[24px] border p-8 text-center"
          style={{
            borderColor: 'rgba(255,255,255,0.08)',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.03) 0%, rgba(255,255,255,0.02) 100%)',
          }}
        >
          <div
            className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ background: 'rgba(94,106,210,0.12)', color: '#aab5ff' }}
          >
            <Wallet size={24} />
          </div>
          <h3 className="text-lg font-semibold">Connect to the activated replacement</h3>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6" style={{ color: 'rgba(240,238,245,0.5)' }}>
            First verify the source-pinned address, runtime, controller, treasury, chain, function, and fee shown by your wallet.
          </p>
          <div className="mt-6 flex justify-center">
            <InjectedWalletButton />
          </div>
        </div>
      ) : (
        <>
          <label htmlFor="ledger-message" className="mb-3 block text-[11px] uppercase tracking-[0.14em] text-white/70">
            Message body
          </label>
          <textarea
            id="ledger-message"
            aria-describedby="ledger-message-limit"
            aria-invalid={isTooLong}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              if (phase === 'confirmed' || phase === 'error') {
                setPhase('idle')
                setStatusMessage(null)
              }
            }}
            placeholder="Draft a message for the activated replacement..."
            className="min-h-[260px] w-full rounded-[24px] border px-5 py-4 text-base leading-7 transition-colors sm:text-[15px]"
            style={{
              background: '#080613',
              borderColor: isTooLong ? 'rgba(248,113,113,0.5)' : 'rgba(255,255,255,0.08)',
              boxShadow: isTooLong ? '0 0 0 1px rgba(248,113,113,0.18)' : 'none',
              color: '#f3f4fb',
              resize: 'vertical',
              fontFamily: 'var(--font-geist-mono), monospace',
            }}
          />

          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between xl:flex-col">
            <div id="ledger-message-limit" className="space-y-1">
              <div
                className="font-mono text-sm"
                style={{ color: isTooLong ? 'var(--error)' : 'rgba(240,238,245,0.74)' }}
              >
                {byteLength} / {LEDGER_MAX_MESSAGE_BYTES} bytes
              </div>
              <p className="text-xs text-white/70">
                UTF-8 byte limit applies. Whitespace-only messages are rejected.
              </p>
            </div>

            {paidActionReady && isWrongNetwork && (
              <div
                className="rounded-2xl border px-4 py-3 text-sm"
                style={{
                  borderColor: 'rgba(251,191,36,0.24)',
                  background: 'rgba(251,191,36,0.08)',
                  color: '#fde68a',
                }}
              >
                Switch to LitVM Testnet before posting a fee-bearing ledger message.
              </div>
            )}

            <button
              onClick={isWrongNetwork ? handleSwitchNetwork : handlePost}
              disabled={buttonDisabled}
              className="cin-btn min-h-11 w-full self-start sm:w-auto disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
            >
              {!paidActionReady && <>New Ledger Posts Disabled</>}
              {paidActionReady && isWrongNetwork && (
                <>
                  {isSwitchingChain ? <Loader2 size={16} className="animate-spin" /> : null}
                  {isSwitchingChain ? 'Switching network…' : 'Switch to LitVM Testnet'}
                </>
              )}
              {paidActionReady && !isWrongNetwork && phase === 'signing' && (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Confirm in wallet
                </>
              )}
              {paidActionReady && !isWrongNetwork && phase === 'pending' && (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Posting to The Ledger...
                </>
              )}
              {paidActionReady && !isWrongNetwork && (phase === 'idle' || phase === 'confirmed' || phase === 'error') && (
                <>Post to The Ledger — {feeDisplay}</>
              )}
            </button>
          </div>

          {!isCanonicalLedger && (
            <div className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
              Posting is disabled because the configured Ledger is not the canonical LitVM deployment.
            </div>
          )}
          {isCanonicalLedger && !ledgerControlApproved && (
            <div className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
              {isOwnerLoading || isTreasuryLoading
                ? 'Verifying the live Ledger owner and treasury before enabling paid posts…'
                : `Paid Ledger posts are disabled because ${LESTER_TREASURY_STATUS}. Reading the Ledger remains available.`}
            </div>
          )}
        </>
      )}

      {(statusMessage || currentTxHash) && (
        <div
          role="status"
          className="mt-5 rounded-2xl border px-4 py-3 text-sm"
          style={{
            borderColor:
              phase === 'error'
                ? 'rgba(248,113,113,0.24)'
                : phase === 'confirmed'
                  ? 'rgba(52,211,153,0.24)'
                  : 'rgba(94,106,210,0.24)',
            background:
              phase === 'error'
                ? 'rgba(248,113,113,0.08)'
                : phase === 'confirmed'
                  ? 'rgba(52,211,153,0.08)'
                  : 'rgba(94,106,210,0.08)',
          }}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span
              style={{
                color:
                  phase === 'error'
                    ? '#fecaca'
                    : phase === 'confirmed'
                      ? '#bbf7d0'
                      : '#dbe2ff',
              }}
            >
              {statusMessage}
            </span>
            {currentTxHash && (
              <a
                href={`${LEDGER_EXPLORER_BASE_URL}/tx/${currentTxHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1 text-xs font-medium transition-colors hover:text-white"
                style={{ color: '#cfd4ff' }}
              >
                View transaction
                <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
