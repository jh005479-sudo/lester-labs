# Liquidity Locker

**New deposits are paused.** Do not approve tokens for the locker. You can
still verify existing records and withdraw eligible LP tokens on LitVM testnet.

## Check a lock

1. Open [Verify a certificate](/locker/verify). No wallet connection is needed.
2. Choose the locker from the original receipt and enter its numeric lock ID.
   Different lockers can issue the same ID.
3. Check the token, recorded amount, unlock time, withdrawal wallet, and status.

The August 2026 locker at `0xEfE43FB51a3219B35Ffc30e508e14003752fc18f`
records the requested amount. A token that charges a transfer fee may have
delivered less. A certificate alone cannot confirm the available balance.

## Withdraw after maturity

Open [Find a lock](/locker?tab=my-locks) and connect the wallet named on the
record. Confirm chain 4441, the original locker address, and the lock ID.
Withdrawal calls `withdraw(lockId)` with zero native value. It requires no
token approval. Network gas still applies.

## Contract reference

| Function | Description |
|---|---|
| `getLock(lockId)` | Returns the token, recorded amount, unlock time, withdrawal wallet and status |
| `locks(lockId)` | Reads the record from the public mapping |
| `lockCount()` | Returns the number of records |
| `withdraw(lockId)` | Releases a matured lock to its designated wallet |

The original receipt contains the `LockCreated` event. A successful withdrawal
emits `LockWithdrawn`.
