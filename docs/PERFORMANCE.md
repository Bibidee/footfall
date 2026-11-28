# Performance and scaling

Two questions: does a page cost the same however much an outsider does on-chain, and how heavy is the page itself. Both were measured before and after Phase 3 with the same seed, the same machine and the same scripts, one build after the other, never at the same time. All numbers below are from this container; they show direction and size of change, not what a particular phone on a particular network will feel.

## 1. The scaling problem found in Phase 2

The Phase 2 dashboard rebuilt a programme by scanning every contract log from the deployment block and then calling `getInvoice` once per invoice ever created. Two facts about QIE made that unworkable beyond a demo:

| Fact (measured on `rpc1mainnet.qie.digital`, 27 Nov 2026) | Consequence |
|---|---|
| Blocks arrive every 3.6 s | 24,000 blocks a day |
| `eth_getLogs` is limited to 10,000 blocks per call (20,000 is refused) and a 10,000-block call takes about 1.7 s. Topic filters work. **A `toBlock` beyond the latest block returns an empty list** (no error, no clamping), which would look like "no events" | a 60-day programme is about 144 windows, several minutes of sequential scanning; 20 windows in one JSON-RPC batch exceeded the client's 10-second timeout |
| Any enrolled merchant can create invoices without limit | the per-invoice reads grew without bound: one hostile or buggy merchant could make every dashboard load thousands of calls |

The explorer's indexed log API (`/api?module=logs&action=getLogs`) has none of these limits: it answers over any block range in about a second, allows cross-origin requests, filters by indexed topics (event, programme id, merchant), returns at most 1,000 results oldest first and ignores paging parameters. It is used for history only; contract state is always read from the RPC.

## 2. How loading works now

1. **State first, from the RPC.** Six fixed reads, one `getMerchant` per roster wallet (at most 50), and one `getInvoice` for each wallet's first and activating payment (at most 100, cached forever once paid; the roster is cached too). Created-but-unpaid invoices are never read. The page draws from this alone.
2. **History second, off the critical path** (`web/lib/history.ts`). Explorer index first: one indexed query per event type, scoped to the programme by its indexed id; if a query hits the explorer's 1,000-result cap the query is repeated from the last block seen, up to 6 pages. If the explorer fails, or on a chain without one, the RPC is queried in at most 4 windows of 10,000 blocks and the result is labelled partial. `InvoiceCreated` is never fetched for the programme feed.
3. **Incremental refresh.** Later polls re-read only a 300-block overlap, skip the creation event and merge without duplicates. History is re-fetched only when state says something an event could describe has changed (payment total, activations, tiers, claimed or refunded amounts), or when the list holds fewer payments or activations than the contract counted (an indexer that has not caught up).
4. **Bounded drawing.** Each ledger row draws its first and activating payments from state plus at most 8 others from history; the rest are counted (`+N` on the row, and the full count in the receipt panel). A merchant's console lists its newest 25 invoices, found by an indexed query on its own address, and says "Showing your newest 25 of N".
5. **Single lookups are not scans.** The transaction behind a payment is found through the explorer by programme and invoice id; without an explorer the block is located from the invoice's own `paidAt` timestamp by interpolation search (9 block reads over 40,000 uniform blocks, 24 over 30,000 blocks with wildly uneven times, never more than about 60) and then a three-block log query.

The limits are one object (`LIMITS` in `web/lib/history.ts`) so they can be read, tested and changed in one place.

## 3. Measured effect on RPC work

Local chain with the Phase 2 seed plus a spam programme (one enrolled merchant created 200 unpaid invoices; another was paid 26 times). Counted in the browser by intercepting every request to the node.

| | Phase 2 | Phase 3 |
|---|---|---|
| JSON-RPC calls to open the spam programme's dashboard | 321 | 46 |
| `getInvoice` reads | 228 (one per invoice ever created) | 4 (each activated wallet's two qualifying payments) |
| Block-timestamp lookups | 81 | bounded at 80 (explorer path: 0) |
| JSON-RPC calls for the quiet pilot programme | 37 | 27 |
| Merchant console of the spammer (200 invoices) | read all 228 | reads 25 plus the 4 the ledger needs, says "newest 25 of 200" |

Mainnet, programme 2 (the Phase 3 rehearsal), opened in a production build: 6 explorer answers (all 200), 0 `eth_getLogs` calls, no console errors, activity list and links correct (`docs/MAINNET_E2E.md`).

Guarded by `test/History.test.ts` (18 tests: the same RPC call count with 2 and with 302 invoices, 11 versus 13; explorer paging past its cap; incremental refresh; lag detection; bounded RPC fallback and its "partial" label; a merchant's invoices by indexed merchant; transaction lookup with a handful of block reads) and by e2e section A3 in the browser.

## 4. Page weight

Production builds of the same seed, median of three loads per page.

| First Load JS (Next report, gzip) | Phase 2 | Phase 3 |
|---|---|---|
| Landing | 328 kB | 211 kB (-36%) |
| Create programme | 252 kB | 191 kB |
| Integrate | 132 kB | 132 kB |
| Checkout | 243 kB | 185 kB |
| Programme dashboard | 272 kB | 215 kB |
| Merchant console | 272 kB | 214 kB |

Transferred JavaScript per page (measured in the browser): 339-344 kB before, 225-231 kB after (-34%).

| Profile | Page | LCP before / after | Long-task time before / after |
|---|---|---|---|
| Desktop | Landing | 364 / 308 ms | 0 / 0 ms |
| Desktop | Programme | 348 / 300 ms | 7 / 0 ms |
| Phone (CPU 4x) | Landing | 1136 / 928 ms | 364 / 241 ms |
| Phone (CPU 4x) | Programme | 1136 / 1024 ms | 406 / 315 ms |
| Phone (CPU 4x) | Create | 200 / 272 ms | 433 / 364 ms |
| Phone (CPU 4x) | Checkout | 140 / 160 ms | 435 / 265 ms |
| Phone (CPU 4x) | Integrate | 144 / 176 ms | 355 / 266 ms |

Layout shift unchanged (0 to 0.029). Read this honestly: long-task time fell on every phone page (-17% to -39%) and the two data pages gained 100-200 ms of LCP on the throttled profile, but the three small text-only pages (create, checkout, integrate) show an LCP that is 20-70 ms *worse*; at 140-270 ms in a shared container that is within run-to-run noise, not a regression anyone could feel, but it is not an improvement either. The local chain answers in under a millisecond, so these runs measure JavaScript and rendering, not network; on mainnet the RPC round trips (about 100-200 ms each) add to every figure.

What changed in the bundle (source-map analysis of the production chunks, `ANALYZE=1`):

* **Radix umbrella package.** Four components imported `radix-ui`, whose barrel pulled select, menu, navigation-menu, scroll-area, toast, slider and more into the landing page: a 207 kB (minified) chunk containing nothing the page uses. They now import the four scoped packages they need (`@radix-ui/react-{tooltip,slot,checkbox,label}`). The landing page lost 63-67 kB.
* **Wallet half of viem loads on demand.** `createWalletClient` and a full public client are imported when a wallet connects, not on every page view (-6 to -9 kB on the other pages).
* **A lean read client.** Every page reads with three actions (`readContract`, `getBlock`, `getBlockNumber`) and raw requests. `createPublicClient` attaches every public action, including signature recovery (`@noble/curves`, most of `ox`) that no page runs; the read client is now built from just those three, and the full client is created only when a wallet connects (to simulate, estimate gas and wait for receipts). That removed about 52 kB from every page that reads. The viem chunk every page loads went from 289 kB to 127 kB minified; the 180 kB signing-capable remainder is fetched only on connect.
* The history layer (new) adds about 4-5 kB.

Where the remaining weight is, so the next person does not have to rediscover it:

| Chunk | Size (minified) | Contents |
|---|---|---|
| shared framework and Next runtime | about 345 kB | React DOM, Next client; not under the project's control |
| viem (read path) | 127 kB | `viem` 326 kB of source, `ox` 37 kB, `@noble/hashes` 22 kB |
| tooltip | 42 kB | Radix tooltip and Floating UI (ledger mark tooltips) |
| class merging | 32 kB | `tailwind-merge` |
| viem (wallet path) | 180 kB | loaded only when a wallet connects |
| QR code | 23 kB | loaded only when a QR code is shown |

What is left to gain is small relative to the effort: `tailwind-merge` could be replaced by plain `clsx` if every component's class overrides were audited, and the ledger tooltips could be loaded on first hover. Neither was done.

### Landing redesign (28 Nov 2026)

The landing page no longer loads the interactive ledger, so its first-load JavaScript fell from 212 kB to **195 kB** (programme 217 kB, merchant console 215 kB, create 191 kB, checkout 186 kB, integrate 132 kB). Measured with `scripts/perf-ui.js` on the production build: desktop LCP 364 ms, FCP 112 ms, layout shift 0.013, no long tasks; with the CPU slowed 4x, LCP 196 ms, layout shift 0, 343 ms of long-task time. The stage and the money strip are plain DOM moved with CSS transitions; the replay changes state about ten times, not per frame.

### The Sequencer (28 Nov 2026)

The landing page's instrument (tracks, pads, two knobs, the replay) is plain DOM and CSS, with no animation or gesture library: first-load JavaScript is **200 kB** on the landing page (195 kB for the redesign before it), programme 224 kB, merchant console 217 kB, create 192 kB, checkout 186 kB, integrate 132 kB. The track component (`PadStrip`) is shared by the landing page and the ledger but does not import the tooltip library; the ledger wraps its lights in tooltips itself, so the landing page does not pay for them (importing the tooltip there had cost 20 kB). Measured with `scripts/perf-ui.js` on the production build, three runs: desktop landing LCP 304-312 ms, FCP 112 ms, layout shift 0.01, no long tasks; with the CPU slowed 4x, landing LCP 184-252 ms, layout shift 0, 174-225 ms of long-task time. The programme page's LCP is 564-616 ms on the desktop profile and 1.16-1.21 s on the phone profile. The build before the Sequencer measured 580-588 ms on the same machine (builds measured alternately, three runs each), so the redesign did not change it. The page's data (about 6 contract reads) starts about 370 ms after its scripts are loaded, behind the Suspense boundaries that keep React from falling back to client rendering (`docs/KNOWN_LIMITS.md`); it was not investigated further.

The replay changes state about ten times and the knobs re-run a pure function over at most a few hundred payments, so neither costs a frame. A knob turn re-renders the instrument only.

## 5. How to repeat

```bash
./scripts/dev-seeded.sh prod                       # seeded local chain + production build (port 3000)
SEED=/tmp/seed-ui.json node scripts/perf-ui.js     # LCP, CLS, long tasks, JS bytes, desktop and phone profile
set -a; . web/.env.example; set +a; ANALYZE=1 npx next build web   # source maps for bundle analysis
npx hardhat test test/History.test.ts              # reads stay bounded
```
