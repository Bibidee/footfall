# Onboarding: fund, join or integrate in a few minutes

> **Status of this draft (28 Nov 2026):** written alongside Phase 06. The public evidence report (`/program/<id>/report`), the evidence-file checker (`/app/reports`) and the rewritten developer page that it refers to are added by the Phase 06 commits that follow; until then those paths do not exist in the application. Remove this note when they land.

Footfall pays a builder only when the contract itself records enough enrolled merchants being paid twice, a set time apart. This page is the short path for each of the four people who touch a programme. Address, token and network are on the home page and on `/integrate`; the network is **QIE mainnet (chain 1990)** and the token is **QUSDC (6 decimals)**.

**You need**: a wallet (QIE Wallet or any wallet that speaks EIP-1193), a little QIE for gas (a transaction costs a few thousandths of a QIE) and, if you pay or fund, QUSDC. Footfall links to QIE's own tools for getting QUSDC and integrates none of them.

Nobody can use Footfall to move your funds without a signature from you, and Footfall never holds your keys. Every transaction is shown by your wallet before you sign it.

## Funder (the organisation paying for activation)

1. Open `/simulator` and try your numbers. It shows, in plain arithmetic, the cheapest way anyone could force each tier and how that compares with what the tier pays. Nothing is written anywhere.
2. Open `/create`, choose **Commercial pilot** (or **Rehearsal** to see the whole mechanism in half an hour), and give the builder and the merchant wallets (paste or upload a CSV; a `.qie` name resolves through QIE ID).
3. Read the review step. It states each rule in a sentence, the total you commit and what happens to money that is not earned.
4. Optionally ask each merchant to sign a consent message: the review step produces a link for each wallet and a place to paste the signed replies.
5. Approve, then create. The app reads the programme back from the chain and compares the policy hash with your terms before it tells you it worked. If a step stalls, it says whether anything was sent and offers to check rather than send again.
6. Watch `/program/<id>`, and share `/program/<id>/report` with whoever has to review it. No wallet is needed to read either.
7. After the end, refund any tier that was not earned. Anyone can press the button; the money goes only to you.

## Builder (the party that brings the merchants)

You cannot be changed after the programme is created and you are the only wallet an earned tier can be sent to. Help your merchants (below), watch the cohort tab, and claim an earned tier from the dashboard (anyone may trigger the claim; it always pays you).

## Merchant (an enrolled wallet)

1. Open `/program/<id>/merchant` with the wallet the funder enrolled. If it is not on the roster the page says so and offers nothing it cannot do.
2. Create a payment request for the amount you are charging (it must be at least the programme's minimum). You get a link, `/pay/<programme>/<invoice>`, to send to your customer.
3. When your customer has paid, create a second one **after** the repeat interval and have it paid too. The second payment is the activating one. The page shows the time left.

Your customers pay you directly in QUSDC; the programme only observes the payment.

## Customer (the payer)

Open the link, connect a wallet, approve exactly the amount, pay. The receipt carries the transaction. If the page shows that the payment may have been sent, it does not ask you to pay again; it checks first.

## Developer (adding the checkout to your own dApp)

* `/integrate` has the contract, the functions, a copy-and-paste quick start, the errors worth handling and a link to a runnable read-only example.
* There is **no npm package**. The helper is the `helper/` folder of the repository (MIT licence); copy it. A published package is a proposal, not something that exists.
* `examples/read-evidence.ts` reads a programme and every merchant's activation record from a node, with no wallet and no key: `npx ts-node examples/read-evidence.ts --programme 3`.

## Reviewing a programme (no wallet)

1. Open `/program/<id>/report`. It separates what the contract states now from what is derived from history, says how complete the history is, recomputes the policy hash and shows the outcome (match, mismatch, or not performed; never a green tick that was not earned).
2. Export **JSON** (exact decimal strings), **activation CSV** and **payments CSV**, or print the page and save it as a PDF from the browser's print dialog. There is no server-side PDF.
3. To check a file someone sent you, open `/app/reports` and use **Check an evidence file**. It recomputes the hash from the terms in the file, adds up the money, and can compare the file with the chain.

## When something looks wrong

* *The page says the history is incomplete.* The explorer index was unavailable; state is exact, the activity list is not. The report says so.
* *Your wallet is on the wrong network.* A banner says so and every action stays disabled until you switch.
* *You switched account in your wallet.* The app notices and refuses to send a transaction from an account it did not show you.
* *A transaction was sent but the app lost track of it.* Use **Check again**; the explorer link is on screen. Do not send it twice.
