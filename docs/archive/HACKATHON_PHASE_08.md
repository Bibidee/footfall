# Phase 08: submission, positioning and final review

> **Historical record (phase 08).** This document records what was true when the phase was completed and is kept as written, so statements about the repository, the deployment or test counts may be out of date. The current state, including the deployed revision, rollback target and test results, is in [`RELEASE.md`](../RELEASE.md); the six final-release corrections are in [`HACKATHON_FINAL_REMEDIATION.md`](HACKATHON_FINAL_REMEDIATION.md).

Recorded on 29 Nov 2026. **Status: passed with documented limitations.** Everything the owner needs to review before submitting is prepared. **Nothing has been submitted to the hackathon and no competition representation has been made on the owner's behalf**: the submission, the demo video, the team presentation and the team and contribution text are the owner's (section 4).

## 1. What was produced

| Directive | Deliverable | Notes |
| --- | --- | --- |
| 08.1 Narrative | `README.md`, `JUDGE.md`, `docs/PITCH.md` | Why raw counts are weak evidence, why a predefined repeat-payment condition is more informative, and what each of funders, merchants, builders and reviewers gets. **No claim that QIE uses Footfall, and no implication of the organisers' endorsement**: the pitch says it is infrastructure an ecosystem could use |
| 08.2 Differentiation | `docs/DIFFERENTIATION.md` | Gitcoin (milestone funding, retroactive funding, Allo, Grants Stack), Questbook, Karma GAP, Arbitrum's incentive programme, Request Network and QIE's own adoption payouts, each described only from its own pages, read on 29 Nov 2026. **It says milestone-based funding is not new** (Gitcoin's own page calls it the most widely adopted model), lists where the alternatives are better, and marks every statement the pages did not make as "not described in the pages read". A search for a QIE-native product that funds merchant activation found none; that is the result of two searches, not a claim that none exists |
| 08.3 README | `README.md` | Rewritten to the directive's 22 points, concise, with screenshots taken from the final build (`docs/screens/`, `scripts/shots-final.js`), a Mermaid architecture diagram, the mainnet transaction table, the verified test results and every link checked |
| 08.4 Judge guide | `JUDGE.md` | A three-minute, read-only path with no wallet or token; the one-sentence pitch, track, problem, innovation, why QIE, the walkthrough, programme #3's funding, payment, activation, claim and refund transactions, the integrity reading, test evidence, limitations and three ways to verify independently |
| 08.5 Demonstration | `docs/archive/DEMO_SCRIPT.md` | About three minutes, on mainnet programme #3, every screen real and read-only, with the memorable moment (qualifying payments to earned funding to a claim on the explorer to an evidence report whose hash says *match*), what to say, and what **not** to say |
| 08.6 Reliability | same document | A labelled rehearsal programme, its complete transaction history, an immediately accessible evidence report, fallback explorer links and a fallback table. No recording is presented as live and nothing is simulated as live |
| 08.7 Submission text | `docs/archive/HACKATHON_SUBMISSION.md` | Every field, written against the **official rules read from `hackathon.qie.digital` on 29 Nov 2026** (quoted), a requirement-by-requirement status, a recommended track and the reasoning, and what only the owner can do |
| 08.8 Pitch | `docs/PITCH.md` | For an ecosystem growth manager: no market size, projection, investor interest or customer, because none exists |
| 08.9 Roadmap | `docs/ROADMAP.md` | 30 days, 90 days, six months, one year; every item planned, none claimed |
| 08.10 Assessment | section 3 | Against the **current** official weights and the directive's separate lenses, with unresolved weaknesses |
| 08.11 Hygiene | section 5 | |
| 08.12 Final delivery | this document and `docs/archive/HACKATHON_FINAL_REPORT.md` | |
| Licence | `LICENSE` | MIT, matching `package.json` and the contract's SPDX line; GitHub detected no licence file before. The copyright line uses the GitHub account name and is the owner's to change |

## 2. The submission rules, and two corrections to the directive

Read from the official site (home page and its FAQ data), quoted in `docs/archive/HACKATHON_SUBMISSION.md`:

* **Deadline: 23:59 CET on 30 November 2026** (22:59 UTC). Testnet-only projects are not eligible; judges verify contracts, transactions, deployment and frontend connectivity on QIE Mainnet.
* **Mandatory submission requirements:** mainnet deployment, open-source smart contracts, live public app, public repository, demo video, documentation, team presentation. The form takes the repository, the live demo URL, the contract address and the track.
* **The judging weights the site states are Innovation 30%, Technical Quality 25%, User Experience 15%, Mainnet Integration 15% and Business Potential 15%.** The directive's four categories at 25% each are the 2025 edition's; this phase assesses against what the 2026 site says.
* **Half of any prize is paid after "3 traction milestones in 90 days".** That makes adoption evidence after the deadline matter to the money, and the honest route is genuine pilots (`docs/PILOT_PROPOSAL.md`), never artificial volume.
* **AI-assisted development is permitted** ("encouraged") provided the team understands and can explain the architecture; projects with "minimal developer contribution or effort" are disqualified. The team and contribution text is therefore the owner's to write, accurately.

**One track must be chosen.** Recommended: **Commerce & Real World**; the alternative is Developer Infrastructure & Tooling. The owner decides.

## 3. Assessment against the official criteria

**These are my own scores, offered to calibrate expectations. They are not a prediction of the judges' scores**, and the judges' reading of "innovation" in particular is out of anyone's hands here.

**The official criteria (the site's own weights, 29 Nov 2026):**

| Criterion (weight) | Score /10 (range) | Why | What holds it back |
| --- | --- | --- | --- |
| **Innovation (30%)** | **6** (5 to 7) | A specific, coherent mechanism: a fixed merchant cohort and a rule bound to the chain by a recomputable hash, the settlement contract itself as the verifier of the milestone, money committed first, public evidence a reviewer can recompute, and the price of cheating shown before commitment. The combination is not described by the products compared in `docs/DIFFERENTIATION.md` | **Milestone-based funding is established**, and the mechanism handles one narrow outcome. There is no new protocol or cryptography; "innovation" will be read as an application of an existing idea to a narrow case |
| **Technical Quality (25%)** | **8** (7.5 to 8.5) | A non-upgradeable contract with 100% line and branch coverage, a differential fuzz against a model written from the specification, a mutation check that every behaviour-changing mutant fails, a clean static-analysis run, the deployed bytecode verified equal to the source, exact arithmetic, a browser suite of several hundred checks on a real chain, bounded reads, a guarded RPC layer, evidence that can be checked independently | **Not independently audited**; QIE Wallet not tested natively; the browser suite runs on a local chain; one author |
| **User Experience (15%)** | **7** (6.5 to 8) | A complete path for each of funder, builder, merchant, customer and reviewer; a guided wizard validated against the contract; a read-only judge path; honest states; automated accessibility scans clean of serious findings; responsive at six widths | An unconventional visual language that some will find hard to read at first; **no one outside the project has used it**; not tested on real phones, with a screen reader, or in QIE Wallet |
| **Mainnet Integration (15%)** | **6.5** (6 to 7.5) | Deployed and verified on mainnet; QUSDC settlement; three real rehearsal programmes; QIE ID, the explorer and wallet discovery used for what they offer; a live check of the build against the chain | **QIEDEX, QIE Safe and oracles are not integrated**; the wallet is untested natively; the last mainnet execution through the interface predates the redesign |
| **Business Potential (15%)** | **5** (4 to 6) | A clear first customer, a concrete pilot proposal and an honest strategy | **No customer, no validation, no tested price**; the wedge is narrow; the rule cannot tell a real sale from a staged one, so the value depends on the funder pricing that risk |
| **Weighted** | **6.6 of 10** (5.9 to 7.5) | | |

**The directive's four categories at 25% each (the 2025 edition's weighting, not the official one now), as a second lens:** innovation and creativity 6; technical implementation and quality 8; potential impact and real-world applicability 5.5; **presentation and demonstration quality cannot be scored yet**: the demo video and the team presentation, both mandatory, do not exist (the materials to make them do). Without them that category is a risk, not a score.

**Separate evaluations the directive asks for:**

| Lens | Score /10 | Reading |
| --- | --- | --- |
| Meaningful QIE ecosystem integration | 6.5 | Used where it fits and verified where it could be; the gaps are listed, not hidden |
| Product completeness | 8 | Every role has a working path; what is still manual is in section F of the final report |
| Adoption potential | 4.5 | Needs a funder who will enrol a cohort and merchants who will take payments through the contract: unproven |
| Financial integrity | 8 | Exact arithmetic, balance-delta checks, escrow from the first block, a solvency monitor, no administrator; held back by the token's administration and the missing audit |
| Technical reliability | 8 | Bounded reads, guarded nodes, uncertain-transaction handling, tested failure modes |
| Demonstration clarity | 7 | A tight script on real evidence; the video is not recorded |
| Commercial sustainability | 4.5 | Hypotheses only; the contract takes no fee by design, so revenue would come from services around it |

**Unresolved weaknesses, most serious first:** (1) no external user or traction, and half of any prize depends on traction after the deadline; (2) no independent audit; (3) the demo video and team presentation are missing; (4) the live site serves an earlier build until the owner approves the production deployment; (5) the settlement token's administrator; (6) QIE Wallet was not tested natively; (7) the mainnet write path of the final interface was not re-run; (8) QIEDEX and QIE Safe are not integrated; (9) the team and contribution statement is still to be written.

## 4. What only the owner can do

| Item | Why only the owner can do it |
| --- | --- |
| **Authorise the production deployment** (push `main`) naming the exact commit | Pushing `main` deploys production at once (the Vercel Git integration). Until then the live site serves the first Sequencer build. This is the one confirmation requested (`docs/archive/HACKATHON_PHASE_07.md` section 12) |
| **Record the demo video** (`docs/archive/DEMO_SCRIPT.md`) and **prepare the team presentation** | Mandatory items; the narration and the decision to show the owner's face or screen are the owner's. Nothing in the script needs a wallet, a token or a transaction |
| **Choose the track** | One track only; the recommendation and reasoning are in `docs/archive/HACKATHON_SUBMISSION.md` |
| **Write the team and contribution information** | The rules permit AI-assisted development but require that the team understands and can explain the architecture; who designed, wrote, tested and decided what is for the owner to state accurately |
| **Submit the form** | The repository, the live demo URL, the contract address and the track. Nothing was submitted and the portal's form was not opened |
| **Confirm the licence holder's name** | `LICENSE` uses the GitHub account name |
| **Authorise any further mainnet transaction** | Wallets, a maximum QUSDC amount and a maximum gas must be named first (`docs/archive/HACKATHON_PHASE_07.md` section 13 proposes the smallest useful rehearsal) |
| **Decide on an independent contract review** | The single largest reduction of risk; not purchasable by this process |

## 5. Final repository hygiene

| Check (29 Nov 2026) | Result |
| --- | --- |
| `main` contains the complete final implementation | Yes, **locally**. `origin/main` still holds `b436f11` until the owner authorises the push |
| `main` is the default GitHub branch | Yes (the remote `HEAD` is `refs/heads/main`) |
| Remote `main` matches the reviewed release commit | **No, pending the owner** (the development branch on GitHub does match local `main`) |
| Production corresponds to the reviewed revision | **No, pending the owner**: production serves `b436f11`. The reviewed build is verified on its preview deployment |
| README and judge documentation complete | Yes; every relative link resolves; external links reachable except four routes that exist only in the new build |
| All important files tracked; secrets ignored | Yes; no secret in the tree or in any commit; `.env` and `.keys.local.json` are git-ignored and were not read |
| No unnecessary generated artifacts committed | Build output, coverage, typings and caches are ignored. Tracked evidence (`docs/audit/`, screenshots) is deliberate; the 33 final screenshots total about 8 MB; older screenshots are kept and labelled historical (`docs/archive/design/screens/README.md`) |
| No obsolete or broken product routes | All 16 routes are linked and exercised by the browser suite and the responsive check; nothing is listed that does not exist |
| No inactive or misleading controls | Controls that cannot act say why (a connect prompt instead of a dead claim button; a disabled send while an outcome is uncertain); no emergency or pause control exists and none is implied |
| No fictional financial metrics in live views | Every figure is read from the chain or computed from what the visitor typed (the simulator, labelled as a scenario, and its reimbursement assumption, labelled a hypothesis). The documents contain no market size, projection, customer or investor claim |
| Attribution | No co-author, tool or generated-by line in any commit or file; one older commit carries the owner's personal e-mail instead of the GitHub no-reply address, and history was not rewritten. `docs/archive/design/RESOURCES.md` credits third-party design resources and names tools, not an author of the work |
