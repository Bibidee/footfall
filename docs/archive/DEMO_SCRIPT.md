# Demonstration script (about three minutes)

> Status 29 Nov 2026: current. The live site serves the build described in `docs/RELEASE.md`. The hackathon site states no video length; three minutes is this project's own target, so shorten rather than speed up. The video itself is the owner's to record.

**The memorable moment** is the step from qualifying activity to earned funding with the evidence on screen and checkable: two payments, a gap longer than the rule requires, a lit ringed LED, a tier that turns earned, a claim transaction on the explorer, and an evidence report whose policy hash says *match*.

**Everything shown is real and read-only.** The demonstration uses mainnet programme **#3**, a *rehearsal* that was created, run and settled through this interface on QIE Mainnet on 27 Nov 2026 with wallets the builder controls, a 2-minute interval and amounts of 0.01 to 0.03 QUSDC (`docs/MAINNET_E2E.md`). Say so out loud: **it is a rehearsal, not traction.** Nothing is signed during the demonstration, nobody needs a wallet or tokens, and no recording is presented as live.

| Where | Address |
|---|---|
| Application | https://the-footfall.vercel.app |
| Contract | [`0x5f76accd3f22a8d94e5b34f00858646717c6a471`](https://mainnet.qie.digital/address/0x5f76accd3f22a8d94e5b34f00858646717c6a471) on QIE Mainnet (chain 1990) |
| Programme used | `/program/3` and `/program/3/report` |

## The three minutes

| Time | Say | Show |
|---|---|---|
| **0:00 to 0:25** The problem | "Adoption funding is often paid on counts that are easy to misread or inflate: wallets created, users signed up. Footfall pays for something narrower that anyone can check: **merchants being paid twice, a set time apart**, under a rule fixed before anything happens." | Landing page, `/`. The instrument replays programme #1 from the chain's own records. Point at the label **REHEARSAL**. "Every figure on this page can be checked on the chain" |
| **0:25 to 0:55** Programme creation | "A funder fixes the cohort, the minimum payment, the repeat interval, the thresholds and the rewards. Here are the pilot's numbers: six merchants, five QUSDC, a day apart, three wallets for ten, six for twenty." | `/create`, the *Commercial pilot* preset; stages 2 to 4, then the review's plain-language rules and the consent links. **Stop at the review: nothing is signed.** "On mainnet this is one approval and one transaction, and the app reads the programme back and checks its hash before it says it worked" |
| **0:55 to 1:20** Economic exposure | "Before committing, the funder can see what it would cost someone to cheat. The cheapest way to force a tier is two payments of the minimum from every wallet it needs; that money goes to the merchants. The ratio of the reward to that cost is the temptation." | `/simulator`. Raise the minimum from 0.5 to 5: every ratio divides by ten. Raise tier 2's reward: the cumulative and the marginal ratios move. Tick the reimbursement assumption: it is labelled *a hypothesis*, "not something Footfall has detected" |
| **1:20 to 1:50** Merchant commerce | "An enrolled merchant creates a payment request and gets a link and a QR code. The customer opens it, sees who they are paying, how much and on which network, and pays in QUSDC through the contract. The merchant receives exactly that amount." | `/program/3/merchant` (the console and its QR code, read-only without a wallet), then `/pay/3/1`: the **paid receipt with its real transaction link**. "This payment was made on 27 Nov through this interface; here is the transaction" |
| **1:50 to 2:15** Activation | "A wallet counts when a second paid invoice arrives at least the interval after the first. This one paid at 11:37:10 and again at 11:40:07: 177 seconds against a requirement of 120. The contract recorded it. Nobody attested." | `/program/3`, the activation ledger. Expand the first wallet: two receipts, each with its transaction. The ringed jade LED |
| **2:15 to 2:40** The funding outcome | "Two wallets counted, which earned tier 1: 0.02 QUSDC became claimable by anyone and could only go to the builder. After the end, tier 2, which was not earned, went back to the funder." | The *Milestones* tab. Open the claim ([`0x9481df25…580e1e`](https://mainnet.qie.digital/tx/0x9481df25c514ce03debb0e3515bdac2ba335c96c027878fe7ee5880d79580e1e)) and the refund ([`0xabccaf49…200e0f`](https://mainnet.qie.digital/tx/0xabccaf4907f63dfca86ba336d94a4fc3f79b9e4717ef6327e1c383f02f200e0f)) on the explorer. Then `/program/3/report`: **policy hash: match**, the six money figures, each wallet's record |
| **2:40 to 2:52** Integrity | "Here is what the numbers do not prove. All five payments came from one customer wallet, and the page says so. That is why a rehearsal is not traction, and why these indicators improve transparency without showing genuine demand." | `/program/3/integrity`: the payer concentration, the timing observations and the supporting transactions. Read the box *What this shows, and what it does not* |
| **2:52 to 3:00** The commercial point | "A growth team can run a narrow merchant-activation programme like this: money committed first, a rule a contract can check, evidence a board can recompute. We propose a thirty-QUSDC pilot. It is not audited: keep deposits small." | `docs/PILOT_PROPOSAL.md`; end on the evidence report |

## If something goes wrong

Nothing in the demonstration needs a transaction, a wallet or a token, so the failure modes are the network and the site.

| Failure | Fallback |
|---|---|
| The site is slow or down | Every page above has a screenshot of real mainnet data in `docs/screens/mainnet/` and most are in the README; the same evidence is in the explorer links in the table above; `node scripts/verify-mainnet-evidence.js` and `npx ts-node examples/read-evidence.ts --programme 3 --from-block 12209000` produce it from the chain alone |
| The RPC is slow | The app reads from two further official QIE nodes if the first does not answer; the Security page shows which nodes answered |
| The explorer's log index is down | The report says its history is incomplete and shows contract state in full; the activation ledger still draws every wallet's two qualifying payments |
| Time runs out | Cut *Programme creation* to ten seconds and go straight from the simulator to the activation. Keep the claim transaction and the report: they are the memorable moment |

## What not to say

* Not "traction", "users" or "customers". There is one rehearsal run with the builder's own wallets and no external user.
* Not "audited". It is self-reviewed with tools; an independent review is the next step.
* Not "QIE uses this" or anything that implies QIE's endorsement. It is infrastructure that QIE-like ecosystems could use.
* Not that a recording is live. If a recording is shown, say "this is a recording of a genuine execution".

## Optional fifteen seconds: checking a file without trusting the app

If there is time after the evidence report: download the JSON, open `/app/reports`, choose the file and press *Check this file*, then *Compare with the chain*. Say what the lines mean, no more: "the first group says the file agrees with itself; the next says its terms and cohort equal what the contract stores; the money is compared with the contract **at the report's own block**; each transaction in it is looked up. Where a node cannot answer, the page says *Unavailable* instead of passing." Do not say the check proves the sales were genuine: it checks the record, not the commerce.

## Recording checklist

1. Record at 1920 x 1080 on a desktop browser, light theme, 100% zoom; close other tabs and notifications. Leave the language and region as they are.
2. Open every page in the table once beforehand so nothing shows a loading state; confirm the header of each shows *QIE Mainnet* and not the local-chain banner.
3. Do not connect a wallet. Do not open a wallet extension on screen.
4. Say "rehearsal" at 0:00 and again at 2:40. Show the label on screen when you say it.
5. Keep the pointer slow and deliberate; pause two seconds on the policy hash *match*, the claim transaction on the explorer and the *what this does not show* box.
6. End on the evidence report with the contract address visible.
7. After export, play it through once with the sound off: every claim made aloud should be visible as text on screen.
8. Put the repository, the live URL and the contract address in the video description. Provide the video's own URL to the submission form yourself; none exists yet.
