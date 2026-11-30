# Phase 05: QIE ecosystem integration, with what was and was not verified

> **Historical record (phase 05).** This document records what was true when the phase was completed and is kept as written, so statements about the repository, the deployment or test counts may be out of date. The current state, including the deployed revision, rollback target and test results, is in [`RELEASE.md`](../RELEASE.md); the six final-release corrections are in [`HACKATHON_FINAL_REMEDIATION.md`](HACKATHON_FINAL_REMEDIATION.md).

Recorded on 28 Nov 2026. The rule for this phase: use QIE technology where it improves the product, claim only what was verified, and say plainly what was not.

## 1. Sources consulted

| Source | Used for |
| --- | --- |
| `docs.qie.digital/qie-wallet-integration-guide-for-websites` (official) | wallet detection, connection, network switching, events, supported provider methods, the mainnet RPC list |
| `docs.stable.qie.digital` (official QUSDC documentation: `llms.txt`, how QUSDC works, decentralization model, FAQ, ecosystem) | how QUSDC is obtained and what it is |
| `mcp.qie.digital/mcp` (QIE's read-only wallet MCP server), called live | QIE ID in both directions |
| `mainnet.qie.digital/api` (the explorer's Blockscout API), called live | token-transfer index, used by Phase 04 |
| QIE RPC `rpc1mainnet.qie.digital`, called live (`eth_chainId`, `eth_getCode`) | chain id; whether Safe contracts exist on chain 1990 |
| `dex.qie.digital`, `safe.qie.digital`, `stable.qie.digital`, fetched | what those sites are |

## 2. QIE Mainnet

* The build is configured for chain **1990**, the contract `0x5f76…a471`, QUSDC `0x3F43…5DA5` with **6 decimals**, RPC `rpc1mainnet.qie.digital`, explorer `mainnet.qie.digital`. These were verified against the chain itself in Phase 01 and again by the live check below.
* **A live configuration check** (`web/lib/netcheck.ts`) compares what the build says with what the chain reports, in the visitor's browser: the RPC's chain id (read as a number, whatever the letter case of the hex), that there is contract code at the contract address, that a mainnet build's contract settles in the QUSDC address, and that the token has the six decimals every amount assumes. A check that cannot be made is "unknown", never "passed". It is shown on the Security page with when it ran and how long it took, and on a mainnet build **any failure becomes a banner on every page** ("Do not send anything from it"). 8 unit tests drive it with a scripted RPC.
* **A test chain can never pass for mainnet:** every build that is not chain 1990 shows a banner on every page, in every shell ("Test network: … This is not QIE Mainnet, and nothing on this site is QIE Mainnet activity"). The browser suite checks it on the landing page, the dashboard, the workspace and checkout.
* Read failures are named as connection problems, with "read the chain again", and say they say nothing about the chain.

## 3. QIE Wallet

What QIE's integration guide says, and what the interface now does about each point:

| Official guidance | In Footfall |
| --- | --- |
| Detect with EIP-6963 (`rdns: me.qiewallet`); fall back to `window.qie` (QIE Wallet's own global), then `window.ethereum`; never use `isMetaMask` to tell wallets apart | `web/lib/wallet.tsx` discovers announced providers, `window.qie` and `window.ethereum`, once each, QIE Wallet first, and never reads `isMetaMask` (the test shim reports it true for every wallet and the suite checks it is ignored) |
| Request accounts only on a user action; read `eth_accounts` silently on load | the wallet card has an **explicit option per wallet** ("Connect QIE Wallet", "Connect browser wallet") when both are present, one "Connect wallet" otherwise; a wallet that is already authorised reconnects without a prompt |
| `4001` is the normal rejection | "You declined the connection in QIE Wallet, so nothing was shared. Press Connect to try again."; a connection request already open (`-32002`) is named |
| Compare chain ids numerically (QIE Wallet answers lower-case hex) | `Number(BigInt(hex))` everywhere; a decimal string is read too |
| `wallet_switchEthereumChain`, then `wallet_addEthereumChain` on `4902` | as before; a declined switch does not open a second prompt |
| Subscribe to `accountsChanged` and `chainChanged`; a site disconnected in the wallet arrives as `accountsChanged([])`, there is **no** `disconnect` event | handled once per provider; an empty list drops the account; events from a wallet the page is not using are ignored |
| `wallet_revokePermissions`, `wallet_requestPermissions` are supported | **Disconnect** revokes the site's grant (and the page then does not reconnect by itself for the rest of the visit); **Switch account** opens the wallet's chooser and follows the answer; both degrade to a plain message where a wallet cannot |
| A non-empty `eth_accounts` is "connected", not "unlocked" | the wallet is asked for every transaction; an unlock prompt or a `4001` becomes "Nothing was sent" |
| Handle accounts and networks changing mid-session | **stale-state protection**: right before every transaction (`useTx`), the page asks the wallet which account and network it is on now; if either differs from what the page is showing it refuses in words ("QIE Wallet is now on 0x…, not 0x…, which this page was using. The page has followed it."), follows the wallet, and sends nothing |

The browser suite exercises all of it with a wallet shim: both globals present, QIE Wallet announced through EIP-6963 alone, `window.qie` alone, disconnect, the account chooser, a refused connection, an account changed silently and a network changed silently (nothing is sent in either case: the allowance on the chain is checked to be zero).

**Not done: verification inside a real QIE Wallet.** The guide's pre-ship checklist (connect and disconnect, reject each popup, switch account and network mid-session, confirm a transaction end to end) was run against the shim, which implements the documented behaviour, not against the QIE Wallet extension or a device. Detecting `window.qie` does not prove native-wallet compatibility. No transaction was broadcast for this phase; programme creation, funding, invoice creation, payment, claim and refund have been verified through the interface on the local chain (browser suite) and, in an earlier phase, on mainnet with a key-backed wallet (`docs/MAINNET_E2E.md`), not through QIE Wallet.

## 4. QIE ID

QIE ID resolves in **both directions**, verified live against QIE's read-only MCP server: `qie_resolve_name` (name to address; `qie.qie` returns `0x1720…b174`; an unregistered name returns `status ok` with `address: null` and a reason) and `qie_reverse_lookup` (address to name). The server states it checks each answer against the QIE ID record stores and that upgradeable proxies still point at the reviewed implementation; it offers no trust or reputation data, so none is shown.

* **Where it is used**: roster configuration (a `.qie` entry resolves to an address, then the address is asked for its name, and the result says **same**, **different** (the address's default name is another one), or **none** (a one-way claim), with the time and how long it took); the builder field; the merchant workspace and checkout (the merchant's name beside its address); the programme cohort and the integrity view (on request, three lookups at a time); the review (evidence on request).
* **Availability is explicit**: *resolved*, *unregistered* (the server answered: no record) and *unavailable* (it did not, or answered something unacceptable) are different states and different words; an unreachable service never reads as "no such name".
* **The address is always kept and shown**; a name never replaces it and never decides anything. Only plain ASCII names are displayed, so a lookalike name cannot imitate another. The interface does not say a resolved name establishes legal identity.
* 47 unit tests (`test/QieId.test.ts`) cover both directions, every malformed or hostile answer, the three-at-a-time limit, the switch that turns lookups off, and that a service outage never breaks a page.

### Merchant consent evidence (off-chain)

Submitting an address does not establish that the merchant agreed. `web/lib/consent.ts` adds an **optional**, wallet-signed statement:

* an **EIP-712** message `RosterConsent(merchant, funder, beneficiary, terms, nonce, expiry)` in the domain `{ name: "Footfall roster consent", version: "1", chainId, verifyingContract }`, where `terms` is a hash of the exact proposed programme: the policy-hash encoding without a programme number (none exists yet). Change any term, the roster or its order, the chain or the contract and a signature no longer verifies (tested for every field);
* the funder gets one link per merchant (the request travels in the link's **fragment**, which a browser never sends to a server); the merchant opens it, sees every term the signature binds, signs with the wallet matching the link, and gets a response string to send back; the funder pastes responses into the review, where each is checked by signature recovery, against the nonce and expiry issued, and against the chain's clock;
* **it is off-chain evidence.** The contract does not check it, Footfall stores nothing, it does not prove who the signer is, a wallet that changed hands signs for its new holder, and signatures from smart-contract wallets (ERC-1271) cannot be checked by recovery and are not claimed to be. The funder's explicit acknowledgement of merchant consent stays as a required step either way.
* 15 unit tests plus a browser test in which a second wallet signs and the funder's page verifies, rejects a tampered expiry, and names a line that is not a response.

## 5. QIE Explorer

Every transaction the interface shows links to `mainnet.qie.digital/tx/<hash>`: programme creation, approval, activation payments, `MerchantActivated`, tier earned, claim and refund (from events), the customer's payment, the merchant's invoice-creation confirmation, and the transactions behind each integrity observation. Hashes come from events or from the receipt the wallet returned; none is ever constructed. When the explorer's log index is unavailable the contract-state information stays and the missing link is shown as missing ("Transaction link not loaded"), not as a dead link. Per-invoice creation transactions of a merchant's older invoices are not linked: the explorer's index is asked for the invoice ids, not for the creating transaction of each (documented limit).

## 6. QIEDEX: not integrated; an external route is provided

* **Investigated.** `dex.qie.digital` ("QIE Dex") is a live single-page app. QIE's official documentation (`docs.qie.digital`, `docs.stable.qie.digital`) says QUSDC is "designed to serve as a base trading pair" on QIE DEX and describes QUSDC as an on-chain receipt token minted 1:1 against USDC that is bridged to QIE as WUSDC (mint at `stable.qie.digital`). Press material names QUSDC/QIE and QUSDC/QIEDEX pairs. **No official document gives a router address, a quote API or any public interface an application can call, and no liquidity figure.**
* **Therefore a native swap is not built.** Showing a quote, a minimum received or slippage would mean inventing them, and treating an estimate as an outcome is what the directive forbids.
* **What is provided**: where a wallet's QUSDC is short (the review, the funding stage, checkout), a clearly labelled **external** route on a mainnet build: QIE's QUSDC app, QIEDEX and the QUSDC documentation, with the QUSDC contract address to check, and the statement that Footfall does not integrate a swap, quote a price or check liquidity there. It is hidden on test builds.

## 7. QIE Safe and contract wallets

* **Investigated.** `safe.qie.digital` serves a Safe{Wallet} web application (its page title is "Wallet fork"). **The canonical Safe contracts are not deployed at their standard addresses on QIE Mainnet**: `eth_getCode` on the v1.3.0 and v1.4.1 singletons (L1 and L2), proxy factories, MultiSend, MultiSendCallOnly, the compatibility fallback handler and CreateCall returned no code (checked on 28 Nov 2026 at block 12,243,141). QIE's documentation lists no Safe deployment. **Safe-funded programmes on QIE Mainnet are therefore not verified, and no compatibility with that product is claimed.**
* **What is verified**: Footfall treats a contract account like any other address. The contract has no `tx.origin`, no code-size check and no signature check (grep of `contracts/Footfall.sol`). `test/SmartWallets.test.ts` runs a whole programme in which the funder, the builder, every merchant and the customer are contract wallets that can act only by being told to `execute` a call: the deposit is pulled from the funder wallet, invoices are created and paid through the wallets, merchants receive the exact amount, the contract's payer exclusions still apply to contract accounts, the claim reaches a contract-wallet builder to the unit and the refund returns to the funder wallet, leaving the escrow empty and solvent. That is compatibility with any smart-contract account at the contract level, including a multisig.
* **Setup guidance for an organisation**: use the multisig as the funder (it executes `approve(Footfall, deposit)` and then `createProgram(...)`; both are ordinary calls); name an organisational wallet as the builder if it should receive the reward; remember that **consent signatures from a contract wallet cannot be verified by the off-chain check** and need an external agreement. Do not rely on Safe being usable on QIE until QIE publishes its deployment addresses.

## 8. Resilience

| If this is down or missing | What happens |
| --- | --- |
| The QIE ID service | names are not shown; a `.qie` entry says it could not be looked up and asks for the address; addresses are unaffected; the programme can still be created, paid and settled (browser test with the service unreachable) |
| The explorer's index | the activity list and transaction links say they are incomplete or missing; every balance, tier and activation comes from contract state |
| The RPC | named as a connection problem; nothing is sent; "read the chain again" |
| A wallet | a clear message, and everything can still be read |
| The wrong network | the interface says so, offers the switch and disables the actions; a network changed behind the page's back is caught before sending |
| A swap route | none is integrated; the external route is labelled external |

## 9. Remaining prerequisites

* A run of the wallet checklist inside QIE Wallet itself, on a device or in the extension, with owner-approved amounts. Nothing here substitutes for it.
* QIE's published Safe deployment addresses, if any, to test the multisig route on mainnet.
* Official QIEDEX router and quote documentation, to replace the external link with an integrated, quoted swap.

## 10. Verification (28 Nov 2026)

| Check | Result |
| --- | --- |
| Unit tests: `test/NetCheck.test.ts` (8), `test/Consent.test.ts` (15), `test/SmartWallets.test.ts` (4) | **27 passing** |
| Browser suite (`scripts/e2e-ui.js`, Chromium, seeded local chain): the Phase 02 to 04 blocks plus Q1 to Q5 (wallet options and disconnect, stale account and network, test-network labelling and the live configuration check, consent signing, optional services down) | **281 of 281** |
| Responsive check (`scripts/responsive-check.js`): 25 routes and states plus the wizard stages, at 360, 390, 768, 1024, 1440 and 1920 px, with the test-network banner on every page | **258 of 258** |
| Solidity lint, web and root typecheck, production build | clean. First-load JavaScript: landing 205 kB, create 223 kB, dashboard 253 kB, consent 185 kB, security 188 kB |

**What verification found and fixed in this phase.**

1. The consent page's Sign button appeared as soon as the account was known, a moment before the wallet half of the page had loaded, and pressing it in that gap did nothing and said nothing. It now reads "Preparing your wallet…" and is disabled until it can sign.
2. Four Connect buttons handed the click event to `connect`; the call sites are now explicit and `connect` ignores anything that is not one of the two wallet kinds. The announced-provider guard uses `typeof … === "function"`, which is what the check was always meant to be.
3. The solhint run flagged the test-only smart-wallet mock (inline assembly, immutable name); both are fixed and the lint is clean.
4. Test fixes, not product changes: the account-switch checks now switch to an account the name stand-in does not know (an account with a QIE ID is shown by name, not by its short address); the block that blocks the name service on purpose no longer counts the browser's own "Failed to load resource" lines for those requests as a finding; and the accessibility scan now waits for finite animations to finish so a figure that is still rolling in is not measured mid-fade. **One colour-contrast finding on the simulator page appeared in the first full run and did not reproduce** in seven isolated runs of that block or in the second full run; its cause was not identified, and the scan now measures the page at rest.

**Not covered**: a real QIE Wallet (section 3), real phones and screen readers, and any transaction on mainnet for this phase.

