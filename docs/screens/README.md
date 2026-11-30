# Screenshots of the final build

Taken from the final build with real Chromium by [`scripts/shots-final.js`](../../scripts/shots-final.js). Nothing here is a mock-up.

* [`mainnet/`](mainnet/) is **real QIE Mainnet data**: a production build configured with `web/.env.example`, read-only, no wallet and no key. Programme #3 is a labelled rehearsal that was created, run and settled through this interface on 27 Nov 2026 (`docs/MAINNET_E2E.md`); it is not traction.
* [`local/`](local/) is **test data**: the same code served against a seeded local chain, with a stand-in wallet that forwards to the node's unlocked test accounts. It is used only for screens that need a connected wallet (the workspace, the merchant console, checkout before payment, the creation wizard) and for the deficit state, which would need a real shortfall to show on mainnet. Every file name starts with `local-test`, and the test-network banner is visible on the page.

Screenshots of earlier builds are in [`../design/screens/`](../archive/design/screens/) and do not show the current interface.
