# Release record (authoritative)

This is the single current statement of what is deployed. Other documents point here; the phase documents are historical records. Written 29 Nov 2026 from what was observed, with no identifier guessed.

| Item | Value |
|---|---|
| Production URL | https://the-footfall.vercel.app (alias of the Vercel project `footfall`, `prj_DlqoJGlFw8c38teM4X4AMqdEtYng`, team `team_pKfdrya4cjr2BRoIv6tDUQOz`) |
| How it is built | The Vercel Git integration builds production from `main` at each push |
| Repository | https://github.com/Bibidee/footfall, default branch `main`, MIT |
| Implementation commits | `b3ec338` snapshot-consistent reads and refresh gating; `f898507` scoped evidence checker; `802e614` transaction recovery; `daac71d` funding coverage; `5803d69` refunded-tier fix; `925c959` raw receipt reads |
| **Verified deployment** | **`dpl_FS1ZdbLsX1HLps8Dc7eC5Zcc4GFY`**, production, state READY, built from `main` at **`925c959`** (created 29 Nov 2026) |
| Later commits | Documentation only (this file and the numbers in other documents). Each redeploys production with the same code; the verification below was run on the deployment above, against the code that every later deployment also contains |
| Contract | `0x5f76accd3f22a8d94e5b34f00858646717c6a471`, QIE Mainnet (chain 1990), deployed at block 12,204,931, unchanged; bytecode equals `contracts/Footfall.sol` (5 of 5) |
| Settlement token | QUSDC `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5`, 6 decimals |
| **Rollback target** | `dpl_9UbxxnwSNEXYzuAwJdYa4euRp9yK` (production, `main` at `14830fd`, the docs-only follow-up to `7ee0d50`, `dpl_8ePJxbxbBtpTizRbMW9sL49dmWUd`). Both carry the code before this remediation. In git, do not rewrite history: revert on `main`. Rolling back loses the snapshot reads, the scoped checker, transaction recovery and the funding coverage |
| Earlier rollback target | `dpl_H5DhAsrFDKWhFDTto5dAgLDmKgMd` (`b436f11`, the first Sequencer build) |

## Results

| Check | Result | Where it ran |
|---|---|---|
| Unit, integration, contract, fuzz and library tests (`npm test`) | **508 passing, 1 pending** (live QIE ID check, needs `LIVE=1`) | the final code |
| Typecheck, root and `web` | clean | the final code |
| Production build | succeeds | local |
| Browser suite (Chromium, seeded local chain, two RPC nodes, 31 accessibility scans) | **416 of 416** on the code of `daac71d`; the evidence blocks R1 to R4 were re-run after `5803d69` and `925c959` (all pass, with the three on-chain checks required to be Verified) | local chain |
| Responsive (29 routes and states, six widths) | **318 of 318** | local production build |
| `npm audit --omit=dev` | 0 vulnerabilities | |
| Secret scan | nothing found in tracked files | |
| `scripts/verify-live.js` | **26 of 26** | the deployment above |
| `scripts/verify-mainnet-ui.js` (pages against an independent read of programme #1) | **16 of 16** | the deployment above |
| `scripts/verify-mainnet-evidence.js` (report, exports and checker against an independent read of programme #3) | **18 of 18**, including financial state at the snapshot block *Verified*, activation records *Verified*, 7 of 7 receipts *Verified* | the deployment above |
| `scripts/verify-mainnet-a11y.js` | **16 of 16** pages with no serious or critical finding | the deployment above |
| `scripts/verify-judge-path.js` | **17 of 17** | the deployment above |
| `scripts/verify-bytecode.js` | **5 of 5** | QIE Mainnet |
| Route statuses | `/`, `/app`, `/app/programmes`, `/app/merchant`, `/app/reports`, `/programmes`, `/create`, `/program/1`, `/program/2`, `/program/3`, `/program/3/integrity`, `/program/3/report`, `/simulator`, `/integrate`, `/security`, `/pay/3/1`: 200. Unknown paths: 404. `/merchant` and `/report` are **not routes** (the merchant console is `/app/merchant` and `/program/<id>/merchant`; the report is `/program/<id>/report`) | the deployment above |

Not run: the mainnet write path of the final interface (no new mainnet spending was authorised), QIE Wallet itself, a physical phone, a screen reader. The historical-state comparison depends on the RPC keeping state for the report's block; on 29 Nov 2026 `rpc1mainnet.qie.digital` answered for blocks at least 50 behind the head.

## Known limitations

See `docs/KNOWN_LIMITS.md` and section 8 of `docs/archive/HACKATHON_FINAL_REMEDIATION.md`.

## What the owner still has to do

1. Record the demonstration video (`docs/archive/DEMO_SCRIPT.md`) and prepare the team presentation (`docs/PITCH.md`).
2. Write the team and contribution information accurately (`docs/archive/HACKATHON_SUBMISSION.md` section 8).
3. Choose the track (recommended: Commerce & Real World), then submit the form before 23:59 CET on 30 Nov 2026, and confirm the submission was received.
4. Confirm the licence holder's name in `LICENSE`.
