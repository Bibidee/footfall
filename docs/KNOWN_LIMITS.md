# What Footfall proves, and what it does not

**Proves (contract-enforced):** an enrolled (funder-approved) merchant wallet created at least two
distinct invoices, each paid through the Footfall contract inside the programme window, each at or
above the minimum amount, the second paid at least the repeat interval after the first. Each
enrolled wallet counts at most once. Tiers are released to a fixed beneficiary only when the
recorded count crosses a threshold; unearned tiers can be refunded to the funder after the end.

**Does not prove:** that a wallet is a unique person or business, a real sale, product-market fit,
independent counterparties or organic demand. Collusion, reimbursement and off-chain arrangements
are not eliminated. Wallet ownership can change hands. Merchant activity is public.

**Economic check:** any outside wallet can pay invoices, so a colluding builder could pay enrolled
merchants itself. The minimum cost to force tier *k* is `2 x minAmount x threshold_k`, and that
money goes to the merchants. The funder sets `minAmount` knowingly. This is a deterrent, not a
security guarantee.

## Token risk (QUSDC), read from the verified source on the QIE explorer, 27 Nov 2026

`QUSDC` (`0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5`) is OpenZeppelin `ERC20` + `AccessControl`,
6 decimals, no `permit`, no fee-on-transfer, no pause or blacklist. **It does have a `VAULT_ROLE`
holder who can `burn(from, amount)` from any address without allowance, and `DEFAULT_ADMIN_ROLE`
can grant that role.** That role could burn tokens held in Footfall's escrow. Footfall cannot
prevent this. Keep deposits small and disclose this to funders.

## Other limits
* Not audited. Independent review is required before any deposit larger than a small pilot.
* Non-upgradeable and ownerless by design: a bug cannot be patched; deploy a new instance.
* Payouts (`claim`/`refund`) use `safeTransfer` without a balance-delta check; payment and deposit
  paths do check exact balance deltas.
* Any enrolled wallet is excluded as payer, so enrolled merchants cannot pay each other's invoices.
