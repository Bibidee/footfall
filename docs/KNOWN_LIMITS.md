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
* Not independently audited. A tool-assisted self-review is in `docs/AUDIT.md` (Slither, 30-seed differential fuzz against a reference model, 29 of 29 mutants killed by each of two suites, 100% coverage); it is not a substitute. Independent review is required before any deposit larger than a small pilot.
* Non-upgradeable and ownerless by design: a bug cannot be patched; deploy a new instance.
* **The window may start in the past (a deviation from the specification).** The specification asks for `start >= now`. The contract checks only that `end` is in the future and after `start`, so a programme can be created with a `start` that has already passed; it is then active from the block it is created in. This is deliberate and harmless: a start typed a moment ago is already in the past when the transaction is mined, so the stricter rule would reject ordinary use, and no activity can predate the programme because every invoice needs an existing programme. The create form defaults `start` to chain time.
* Payouts (`claim`/`refund`) use `safeTransfer` without a balance-delta check; payment and deposit
  paths do check exact balance deltas.
* Any enrolled wallet is excluded as payer, so enrolled merchants cannot pay each other's invoices.

## Web application limits (Phase 3)
* **History depends on an index.** Contract state (balances, tiers, activations, each wallet's first and activating payment) is read from the RPC and is always complete. The activity list, transaction links and extra-payment marks come from the explorer's log index. If it is down the page falls back to the newest 40,000 blocks of RPC logs (about 40 hours) and says so; if that fails too, the list says it is unavailable.
* **QIE's RPC quirk, handled but worth knowing:** `eth_getLogs` with a `toBlock` beyond the latest block returns an empty list instead of an error or a clamp. Every log query in this repository (`web/lib/history.ts`, `helper/index.ts`) clamps to the head, and the data-layer tests emulate the quirk so an overshoot fails a test. Integrators writing their own queries must do the same.
* **Bounded display.** A wallet's row draws its first and activating payments and at most 8 others; the rest are counted (`+N`). A merchant's console lists its newest 25 invoices. The activity list holds at most 6,000 events per event type. These bounds exist so that nothing an outsider does on-chain can make a page cost more; they are in `LIMITS` (`web/lib/history.ts`).
* **QIE ID names are a convenience.** They are fetched from QIE's public, read-only lookup service (one public address per request, only for an opened wallet or the connected wallet), shown only if plain ASCII, always beside the address, and never used for any decision. They are not proof of who controls a wallet. Set `NEXT_PUBLIC_QIE_ID_URL=""` at build time to switch the requests off.
* **React sometimes builds a page twice (rare, harmless).** On about 1 to 3% of page loads, when the browser receives the page's script files unevenly, React reports a hydration error (#418), discards the HTML the server sent and renders the page again in the browser. Nothing breaks for a visitor: the opening animation can restart, and text typed in the first moments is lost. It shows as one error in the console. It was measured on a local production build and on the deployed site, on every route (landing, create, integrate, programme, checkout). It does not happen on a local build when the files arrive at once, nor in a bare-minimum Next 15.5.29 app, and delaying only stylesheets or only fonts never triggers it. It is not caused by the site address, by the experimental view-transition feature (a build without it showed it more often), or by any one component (removing the head links, the tooltip provider, the wallet control or the fonts did not remove it). Wrapping the whole client tree in a Suspense boundary in `web/app/layout.tsx` removed it in tests (0 of 250 loads against 9 of 250 without), because React then has somewhere to wait for late scripts. The cost is that the page is larger than React's inline limit, so it is sent in a hidden block and revealed by a small inline script: no page content without JavaScript. That change was not applied to the deployed site shortly before the submission. To measure the rate on any address: `scripts/hydration-stress.js`.
* **Content-Security-Policy keeps `script-src 'unsafe-inline'`** (Next.js inline bootstrap scripts; the alternative makes every page render on demand). Scripts can only come from the app's own origin and `eval` is refused. Details and the trade-off: `docs/SECURITY.md`.
* **Not tested:** QIE Wallet inside its own browser or app (`window.qie` signing), real phones, screen readers.
* **Dev-tooling advisories:** `npm audit` is clean for what ships and lists 46 advisories inside the Hardhat toolchain (not shipped; run on trusted input).
* **The deployed site is one Vercel deployment on a `vercel.app` domain**, checked from a single location (`docs/DEPLOYMENT.md`). No custom domain exists, no transaction has been signed through the deployed origin (the write paths were run on mainnet through the same production build served locally), and Deployment Protection is off, so every preview deployment is public.
