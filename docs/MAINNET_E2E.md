# Mainnet end-to-end through the production interface

A labelled **rehearsal** programme (#3) was created, run and settled on QIE mainnet **entirely through the web interface**, driven in Chromium against the production build, with the contract at [`0x5f76ac…c6a471`](https://mainnet.qie.digital/address/0x5f76accd3f22a8d94e5b34f00858646717c6a471). It is a test of the product with wallets the builder controls, a 2-minute repeat interval and amounts of 0.01 to 0.03 QUSDC. It is not traction and must never be presented as such.

Result: **41 of 41 checks passed.** Run started 2026-11-27T11:35:45.370Z, finished 2026-11-27T11:44:49.815Z (9 minutes, a good part of it waiting for the programme window to end).

## How it was driven

* The app was the production build (`next build` then `next start`) with the mainnet environment, so the real Content-Security-Policy applied (it names only the app, the QIE RPC, the explorer index and QIE's name lookup).
* Each role used a real browser context with a standard EIP-1193 provider whose signing happens in the test process. A private key never entered a page, and no key is in this repository.
* After each stage the dashboard was compared with direct contract reads, and every money movement was checked against token balances read from the chain.
* Test setup that is not part of the product flow is labelled as such in the transaction list (a QUSDC top-up of the customer wallet).
* Build note: this run was made on the final build apart from two cosmetic class changes made afterwards (the explorer-link arrow stays attached when its label wraps, and a three-digit invoice label no longer wraps). Those changes alter no behaviour and were re-checked by the 86-check production browser suite, not by a new mainnet run.

## Wallets

| Role | Address | QIE before | QUSDC before | QIE after | QUSDC after |
|---|---|---|---|---|---|
| Funder (sponsor) | [`0x1d7d7E…1D280B`](https://mainnet.qie.digital/address/0x1d7d7Ee39f730d49E37E718a12E23671A31D280B) | 1.87345 | 0.63 | 1.87281 | 0.56 |
| Builder (beneficiary) | [`0x158619…C6Ebc0`](https://mainnet.qie.digital/address/0x15861923dCa289966a5aeb7df32C05CE6DC6Ebc0) | 0.00000 | 0.22 | 0.00000 | 0.24 |
| Merchant 1 | [`0xe800dB…2882C1`](https://mainnet.qie.digital/address/0xe800dBE0C17164ec88592a1B36B3BDba022882C1) | 0.02907 | 0.05 | 0.02873 | 0.07 |
| Merchant 2 | [`0x6E8E58…68f1c9`](https://mainnet.qie.digital/address/0x6E8E582C8232bB2f9863101e73e0584fb768f1c9) | 0.02933 | 0.06 | 0.02899 | 0.08 |
| Merchant 3 | [`0x4DbFAe…c84946`](https://mainnet.qie.digital/address/0x4DbFAe1097e373caB4942e3e7E9fD8F272c84946) | 0.02983 | 0.01 | 0.02966 | 0.02 |
| Customer | [`0x3a9b7e…aF69e1`](https://mainnet.qie.digital/address/0x3a9b7e21202b9BD4aFb8eaECCf7038B1C3aF69e1) | 0.02536 | 0.03 | 0.02291 | 0.03 |

## What happened

| Stage | Through the interface | Evidence |
|---|---|---|
| Funding | Funder fills the rehearsal preset (builder, three merchants, tiers 2 wallets for 0.02 and 3 wallets for 0.03 QUSDC, window shortened to 9 minutes), ticks the consent box, approves 0.05 QUSDC, creates the programme | [`0x09ede304…fd5c3b`](https://mainnet.qie.digital/tx/0x09ede304dbcdada8ce9313e4d18d9121bd12aa470fb11612e5fb457d7efd5c3b), [`0xfbcd0a7e…6455bd`](https://mainnet.qie.digital/tx/0xfbcd0a7efd5e1ea4dfcffb0b8cb7725b30f5eda859971ca127459486e76455bd) |
| First invoices | Each merchant opens its console, creates a 0.01 QUSDC invoice and gets a payment link | [`0xe8c8ac95…53bc87`](https://mainnet.qie.digital/tx/0xe8c8ac954c48a93cfb79b022dbd9ad41f824aaec479e70c7e7339f451353bc87), [`0xe9bc2511…d96d14`](https://mainnet.qie.digital/tx/0xe9bc2511f7679ee03905d9199442a9ec1e48ded982647e0fbd8167ae9dd96d14), [`0xf0443077…d8d7b2`](https://mainnet.qie.digital/tx/0xf04430779219c16f7ed80a06dd5c9cf3313313f9459faacf2d235a87fbd8d7b2) |
| First payments | The customer opens each link, approves exactly 0.01 QUSDC, pays; each merchant receives exactly 0.01 | [`0xfd5cbf5f…058aea`](https://mainnet.qie.digital/tx/0xfd5cbf5f4a08ad54a12e29f13284292303c7d441fe55a88cd810aad955058aea), [`0x3a1b7700…13d975`](https://mainnet.qie.digital/tx/0x3a1b77002195deeb6f5a78a987bd01953d15f2ccadde1c9ebd9473e2f413d975), [`0x0bd6ea24…cf5d24`](https://mainnet.qie.digital/tx/0x0bd6ea24a3e45e5452eb7f0ad3644aadddd927dbcef9d92ab7070fbad4cf5d24), [`0x97c47dbe…5ec043`](https://mainnet.qie.digital/tx/0x97c47dbec367547e41bd82134e6ebd6c767da77bb55b862033d0fa88255ec043), [`0xfa570b2d…836dca`](https://mainnet.qie.digital/tx/0xfa570b2d3244e79ec62f6cab6e83bcb4e7205ba2dfb3405a2d774440a5836dca), [`0xe839fe86…7286bf`](https://mainnet.qie.digital/tx/0xe839fe86ef5e7c5805226793227ea1ad7431729f718cb746dc4c18ea0e7286bf) |
| Repeat after the interval | m1 and m2 create a second invoice after the 2-minute interval and the customer pays both: two wallets activate, tier 1 is earned | [`0xb3a98c6d…6d7f2e`](https://mainnet.qie.digital/tx/0xb3a98c6d704a8a3424f00fa28832a8871a3219cdaac17ebdf1da85e4ad6d7f2e), [`0xcea83976…f74f5b`](https://mainnet.qie.digital/tx/0xcea83976cc24ac4e0603e72f64fda2ce828d7cfca10f2626bba808c438f74f5b), [`0x3ad78775…6ae9b8`](https://mainnet.qie.digital/tx/0x3ad787754c1903254f11d30022d3101a79656095939ec9fbe3f2f490326ae9b8), [`0x37a6d71f…c212aa`](https://mainnet.qie.digital/tx/0x37a6d71fa4ae0c2f68a7c21fc11e6675079d8feb7b828604f46eed14b0c212aa), [`0x830703d8…5068e5`](https://mainnet.qie.digital/tx/0x830703d8b3226d82284aa7fdacb048a130620c14827dcface612c71b825068e5), [`0xf3a8844a…df122c`](https://mainnet.qie.digital/tx/0xf3a8844a786d961a8d0208b95b27147e93bf3fdfd8055b83407f96413bdf122c) |
| Claim | Anyone (here the customer wallet) claims tier 1; the builder receives exactly 0.02 QUSDC | [`0x9481df25…580e1e`](https://mainnet.qie.digital/tx/0x9481df25c514ce03debb0e3515bdac2ba335c96c027878fe7ee5880d79580e1e) |
| Refund | After the window ends the unmet tier 2 is refunded; the funder receives exactly 0.03 QUSDC | [`0xabccaf49…200e0f`](https://mainnet.qie.digital/tx/0xabccaf4907f63dfca86ba336d94a4fc3f79b9e4717ef6327e1c383f02f200e0f) |

### Every transaction

| Step | Transaction |
|---|---|
| setup: top up the customer with QUSDC | [`0xf8a13b7a…a24b85`](https://mainnet.qie.digital/tx/0xf8a13b7a38429a882f8112afe94b96d6fb1890e1e565bff49c296e4c5ea24b85) |
| funder: approve QUSDC (create form) | [`0x09ede304…fd5c3b`](https://mainnet.qie.digital/tx/0x09ede304dbcdada8ce9313e4d18d9121bd12aa470fb11612e5fb457d7efd5c3b) |
| funder: create and fund the programme | [`0xfbcd0a7e…6455bd`](https://mainnet.qie.digital/tx/0xfbcd0a7efd5e1ea4dfcffb0b8cb7725b30f5eda859971ca127459486e76455bd) |
| m1: create invoice (first) | [`0xe8c8ac95…53bc87`](https://mainnet.qie.digital/tx/0xe8c8ac954c48a93cfb79b022dbd9ad41f824aaec479e70c7e7339f451353bc87) |
| m2: create invoice (first) | [`0xe9bc2511…d96d14`](https://mainnet.qie.digital/tx/0xe9bc2511f7679ee03905d9199442a9ec1e48ded982647e0fbd8167ae9dd96d14) |
| m3: create invoice (first) | [`0xf0443077…d8d7b2`](https://mainnet.qie.digital/tx/0xf04430779219c16f7ed80a06dd5c9cf3313313f9459faacf2d235a87fbd8d7b2) |
| customer: approve 0.01 QUSDC (m1 first) | [`0xfd5cbf5f…058aea`](https://mainnet.qie.digital/tx/0xfd5cbf5f4a08ad54a12e29f13284292303c7d441fe55a88cd810aad955058aea) |
| customer: pay invoice 1 (m1 first) | [`0x3a1b7700…13d975`](https://mainnet.qie.digital/tx/0x3a1b77002195deeb6f5a78a987bd01953d15f2ccadde1c9ebd9473e2f413d975) |
| customer: approve 0.01 QUSDC (m2 first) | [`0x0bd6ea24…cf5d24`](https://mainnet.qie.digital/tx/0x0bd6ea24a3e45e5452eb7f0ad3644aadddd927dbcef9d92ab7070fbad4cf5d24) |
| customer: pay invoice 2 (m2 first) | [`0x97c47dbe…5ec043`](https://mainnet.qie.digital/tx/0x97c47dbec367547e41bd82134e6ebd6c767da77bb55b862033d0fa88255ec043) |
| customer: approve 0.01 QUSDC (m3 first) | [`0xfa570b2d…836dca`](https://mainnet.qie.digital/tx/0xfa570b2d3244e79ec62f6cab6e83bcb4e7205ba2dfb3405a2d774440a5836dca) |
| customer: pay invoice 3 (m3 first) | [`0xe839fe86…7286bf`](https://mainnet.qie.digital/tx/0xe839fe86ef5e7c5805226793227ea1ad7431729f718cb746dc4c18ea0e7286bf) |
| m1: create invoice (repeat) | [`0xb3a98c6d…6d7f2e`](https://mainnet.qie.digital/tx/0xb3a98c6d704a8a3424f00fa28832a8871a3219cdaac17ebdf1da85e4ad6d7f2e) |
| m2: create invoice (repeat) | [`0xcea83976…f74f5b`](https://mainnet.qie.digital/tx/0xcea83976cc24ac4e0603e72f64fda2ce828d7cfca10f2626bba808c438f74f5b) |
| customer: approve 0.01 QUSDC (m1 repeat) | [`0x3ad78775…6ae9b8`](https://mainnet.qie.digital/tx/0x3ad787754c1903254f11d30022d3101a79656095939ec9fbe3f2f490326ae9b8) |
| customer: pay invoice 4 (m1 repeat) | [`0x37a6d71f…c212aa`](https://mainnet.qie.digital/tx/0x37a6d71fa4ae0c2f68a7c21fc11e6675079d8feb7b828604f46eed14b0c212aa) |
| customer: approve 0.01 QUSDC (m2 repeat) | [`0x830703d8…5068e5`](https://mainnet.qie.digital/tx/0x830703d8b3226d82284aa7fdacb048a130620c14827dcface612c71b825068e5) |
| customer: pay invoice 5 (m2 repeat) | [`0xf3a8844a…df122c`](https://mainnet.qie.digital/tx/0xf3a8844a786d961a8d0208b95b27147e93bf3fdfd8055b83407f96413bdf122c) |
| customer: claim tier 1 for the builder | [`0x9481df25…580e1e`](https://mainnet.qie.digital/tx/0x9481df25c514ce03debb0e3515bdac2ba335c96c027878fe7ee5880d79580e1e) |
| customer: refund tier 2 to the funder | [`0xabccaf49…200e0f`](https://mainnet.qie.digital/tx/0xabccaf4907f63dfca86ba336d94a4fc3f79b9e4717ef6327e1c383f02f200e0f) |

## Checks

| Result | Check | Detail |
|---|---|---|
| PASS | preflight: the funder holds enough QUSDC for the 0.05 deposit plus the customer top-up | 0.63 |
| PASS | preflight: the customer holds at least 0.08 QUSDC |  |
| PASS | create: the rehearsal preset is labelled as a rehearsal |  |
| PASS | create: the programme exists on mainnet with 0.05 QUSDC escrowed | {"activated":0,"invoices":0,"tiers":[0,0],"escrow":["50000","0","50000","0","0","50000"]} |
| PASS | merchant m1: shareable payment link for programme 3 | /pay/3/1 |
| PASS | merchant m2: shareable payment link for programme 3 | /pay/3/2 |
| PASS | merchant m3: shareable payment link for programme 3 | /pay/3/3 |
| PASS | checkout m1 first: paid, receipt shows the transaction link |  |
| PASS | checkout m1: the merchant received exactly 0.01 QUSDC |  |
| PASS | checkout m2 first: paid, receipt shows the transaction link |  |
| PASS | checkout m2: the merchant received exactly 0.01 QUSDC |  |
| PASS | checkout m3 first: paid, receipt shows the transaction link |  |
| PASS | checkout m3: the merchant received exactly 0.01 QUSDC |  |
| PASS | after first payments: dashboard headline matches the contract (0 of 3 activated) | Programme 3: Activated 0 of 3 enrolled wallets |
| PASS | after first payments: history came from the explorer index, not RPC log scans | explorer answers=6 rpc getLogs=0 failed=0 |
| PASS | after first payments: every activity row links to an explorer transaction | rows=4 |
| PASS | after first payments: three wallets have a first payment and none is activated |  |
| PASS | after first payments: the repeat time is shown |  |
| PASS | merchant m1: shareable payment link for programme 3 | /pay/3/4 |
| PASS | merchant m2: shareable payment link for programme 3 | /pay/3/5 |
| PASS | checkout m1 repeat: paid, receipt shows the transaction link |  |
| PASS | checkout m2 repeat: paid, receipt shows the transaction link |  |
| PASS | activation: two wallets are activated on-chain and tier 1 is earned | {"activated":2,"invoices":5,"tiers":[1,0],"escrow":["50000","20000","30000","0","0","50000"]} |
| PASS | after activations: dashboard headline matches the contract (2 of 3 activated) | Programme 3: Activated 2 of 3 enrolled wallets |
| PASS | after activations: history came from the explorer index, not RPC log scans | explorer answers=6 rpc getLogs=0 failed=0 |
| PASS | after activations: every activity row links to an explorer transaction | rows=9 |
| PASS | after activations: tier 1 Earned, tier 2 Locked and the claim button is offered |  |
| PASS | after activations: the activity list shows two activations and the tier earned | events=9 |
| PASS | claim: the builder received exactly 0.02 QUSDC |  |
| PASS | claim: tier 1 shows Claimed |  |
| PASS | refund: the funder received exactly 0.03 QUSDC |  |
| PASS | final: dashboard headline matches the contract (2 of 3 activated) | Programme 3: Activated 2 of 3 enrolled wallets |
| PASS | final: history came from the explorer index, not RPC log scans | explorer answers=6 rpc getLogs=0 failed=0 |
| PASS | final: every activity row links to an explorer transaction | rows=11 |
| PASS | final: escrow is fully settled (0.02 paid to the builder, 0.03 returned, nothing left) | ["50000","0","0","20000","30000","0"] |
| PASS | final: tier 1 Claimed and tier 2 Refunded on the dashboard |  |
| PASS | final: activity lists the full history | events=11 |
| PASS | final: no horizontal overflow at 375px on mainnet data |  |
| PASS | network: only the app, the QIE RPC, the explorer index and (if enabled) QIE's name lookup were contacted | localhost:3002, rpc1mainnet.qie.digital, mcp.qie.digital, mainnet.qie.digital |
| PASS | QIE ID: the real lookup service answered every request, and only the test wallets' own addresses were sent to it | answered=13 failed=0 addresses=5 |
| PASS | console: no errors or page exceptions across every flow (including CSP violations) |  |

## What this shows, and what it does not

* Every state change the product claims (fund, invoice, pay, activate, earn, claim, refund) works on the real chain through the shipped interface, with the exact money movements checked against token balances.
* The dashboard read the programme from contract state and its history from the explorer index with **no RPC log scans** and no console errors, including under the production Content-Security-Policy.
* The network audit shows the browser contacted only the app, the QIE RPC and the explorer index.
* It does not show behaviour inside QIE Wallet itself (a standard injected provider was used), behaviour on real phones, or anything about independent users: all wallets are the builder's own.

## Repeat it

```bash
set -a; . web/.env.example; set +a; npx next build web; npx next start web -p 3002 &
NODE_USE_ENV_PROXY=1 NODE_PATH="$(npm root -g)" BASE=http://localhost:3002 node scripts/mainnet-ui-e2e.js
node scripts/render-mainnet-e2e.js
```

It needs the throwaway keys (`DEPLOYER_PRIVATE_KEY` in `.env`, the other four in `.keys.local.json`, both gitignored), about 0.06 QUSDC of the funder's balance for the deposit and the customer's top-up, and a little QIE for gas. It spends real tokens on mainnet.

## Earlier run on an earlier build

Programme #2 was run the same way before the final interface changes (40 of 40 checks passed, started 2026-11-27T10:52:11.181Z). Its transactions:

| Step | Transaction |
|---|---|
| setup: top up the customer with QUSDC | [`0x5314a7da…67569f`](https://mainnet.qie.digital/tx/0x5314a7da2790fcbf4cee158e369ca636ccacb7e24f62827e5d2791e7c967569f) |
| funder: approve QUSDC (create form) | [`0xb6fb23d8…a9b85e`](https://mainnet.qie.digital/tx/0xb6fb23d8a91e447732bbb9e24678bcfff158c15c2926ea01ba8a474e44a9b85e) |
| funder: create and fund the programme | [`0xa53acbf2…73b960`](https://mainnet.qie.digital/tx/0xa53acbf2c6f5b58cc77dafbd7bfa2f51b25113dd972e2138e21ea28a8573b960) |
| m1: create invoice (first) | [`0xb2e81474…a49aaf`](https://mainnet.qie.digital/tx/0xb2e81474cdd9631f97300ff45e0e8f4acbf11deafb1daaa1fe1a68b2bda49aaf) |
| m2: create invoice (first) | [`0x4ff85654…abb2ed`](https://mainnet.qie.digital/tx/0x4ff856547c8b3697740e80d05a2d4c2e107e03faeef17b73d165071549abb2ed) |
| m3: create invoice (first) | [`0x1d45b174…1549a1`](https://mainnet.qie.digital/tx/0x1d45b174d4510a55c619f8a9c0587bd21d2098173404a0f353740c974b1549a1) |
| customer: approve 0.01 QUSDC (m1 first) | [`0xb14677ee…ba4c40`](https://mainnet.qie.digital/tx/0xb14677eeb63ef9f43fdcd30fc60e2ab79f3af72b72dfae08f3ee7da7d6ba4c40) |
| customer: pay invoice 1 (m1 first) | [`0x54607149…8640cc`](https://mainnet.qie.digital/tx/0x5460714933f61275edef7eb6ee011dd6790f624339ef9c35bfc4f152b98640cc) |
| customer: approve 0.01 QUSDC (m2 first) | [`0x17839d66…b18b46`](https://mainnet.qie.digital/tx/0x17839d66d1d6fe66338765066697749dc8bfbd2dd89a1090cf403a407cb18b46) |
| customer: pay invoice 2 (m2 first) | [`0xaae1c240…539208`](https://mainnet.qie.digital/tx/0xaae1c2405893a00b069f22e4bf39ab064b929a30b955145202fe091bbd539208) |
| customer: approve 0.01 QUSDC (m3 first) | [`0xab68b3f4…d77b86`](https://mainnet.qie.digital/tx/0xab68b3f40fe20a92bc289f1809289eda0771cbb24e48b2d3a73ae54ad1d77b86) |
| customer: pay invoice 3 (m3 first) | [`0x2ad0f071…536c2b`](https://mainnet.qie.digital/tx/0x2ad0f071f5437cd3d4e38629074905c560e9eadc4a06728c58efed3adc536c2b) |
| m1: create invoice (repeat) | [`0x32dc687a…4d75ad`](https://mainnet.qie.digital/tx/0x32dc687ab8c062d288f12638e537cc272174773c865ea2811caa2fdab04d75ad) |
| m2: create invoice (repeat) | [`0xc90b2cfc…c982dc`](https://mainnet.qie.digital/tx/0xc90b2cfcdca11a6c876fe6046b7b4beaf8115d5448cead63f85738754ec982dc) |
| customer: approve 0.01 QUSDC (m1 repeat) | [`0xc209ecd5…12e003`](https://mainnet.qie.digital/tx/0xc209ecd523e29fed8c6c495c8be9e5514d340d9d43572fcb75a7dcf63512e003) |
| customer: pay invoice 4 (m1 repeat) | [`0x6ed798b8…2f8eec`](https://mainnet.qie.digital/tx/0x6ed798b8b289ba47ea8bd57901042a548f381f766e7c94de2340a70ed42f8eec) |
| customer: approve 0.01 QUSDC (m2 repeat) | [`0x2f4eb872…45cdee`](https://mainnet.qie.digital/tx/0x2f4eb872484853a6d19eff76637e75dd1740075ef429e20adb1285f84d45cdee) |
| customer: pay invoice 5 (m2 repeat) | [`0x475657b3…1d8284`](https://mainnet.qie.digital/tx/0x475657b3c27b2f7294ce60923eb1de025bc6cea4245ee27b28ce93c7131d8284) |
| customer: claim tier 1 for the builder | [`0xe5d589d2…9a8a1a`](https://mainnet.qie.digital/tx/0xe5d589d27889af32798d8879a888c5066e15b3d8ce107c38db5ecaa9909a8a1a) |
| customer: refund tier 2 to the funder | [`0x2b716374…53270f`](https://mainnet.qie.digital/tx/0x2b716374e6a95328ab682c4e0ba0036c866e63a8089764e782ed43d4cf53270f) |
