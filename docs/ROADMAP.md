# Roadmap after the hackathon

**Everything below is planned. None of it is built, and none of it is claimed as a feature.** What exists today is in `README.md` and `docs/archive/HACKATHON_FINAL_REPORT.md`. The order follows what has to be true before the next step is worth taking: someone outside the project must use it, and an independent party must review the contract, before the product grows.

## First 30 days

| Work | Why it comes first | Done when |
|---|---|---|
| **Independent merchant and funder validation** | Nobody outside the project has used Footfall. The first question is whether a funder can read a programme and a merchant can issue a payment request without help | At least three people who did not build it complete the funder, merchant or customer path from `docs/ONBOARDING.md`, with their consent to be recorded accurately, and what confused them is written down |
| **Pilot recruitment** | The pilot proposal (`docs/PILOT_PROPOSAL.md`) is a proposal that nobody has agreed to | A named ecosystem team has read it and said yes or no, in writing |
| **Native wallet testing** | The wallet flows were verified against a test shim that implements QIE Wallet's documented behaviour, not against QIE Wallet | The connect, switch-account, switch-network, reject and confirm checks in `docs/archive/HACKATHON_PHASE_05.md` have been run in the QIE Wallet extension and on a device |
| **Security review** | The contract is self-reviewed, not independently audited, and the deposit recommendation depends on that | An independent reviewer is engaged and has the scope in `docs/AUDIT.md` and `docs/archive/HACKATHON_PHASE_07.md` |
| **Reporting improvements** | The evidence report is the artefact a funder takes to a board | Feedback from the validation sessions is applied to the report's wording and exports |
| **Onboarding improvements** | Same | The first-time path has no step that needs an explanation from the authors |

## First 90 days

* **Genuine external programmes**, however small, with funders who are not the authors, each with its evidence report published with consent.
* **Repeatable merchant onboarding**: a checklist and a payment-link kit a growth team can hand to a merchant.
* **Improved identity evidence**: a better answer than "has a QIE ID", for example a funder-run attestation that is signed and checkable, kept off-chain, with the limits stated.
* **Stronger integrity analysis**, calibrated on real programmes: the thresholds today are readable defaults, not calibrated against data.
* **Independent contract review** completed and its findings published, whatever they are.
* **Initial commercial validation**: whether a growth team will move a real grant onto the rule, and what they would pay for (`docs/COMMERCIAL_STRATEGY.md` lists the questions; no prices have been tested).

## Six months

* **Configurable evidence mechanisms**: further conditions a contract can observe (distinct payers, volume, recurring payments), each as a new contract version with its own review. The deployed contract is not upgradeable and will not be changed.
* **Additional programme structures** that follow from real use.
* **Organisational funding workflows**: multisig-funded programmes verified on the chain they run on (Safe's contracts are not deployed on QIE Mainnet at their standard addresses today), approvals, and exports shaped for finance and audit.
* **Improved indexing** so history does not depend on one explorer index.
* **Institutional reporting**: signed evidence packs.
* **Operational support** for the first customers.

## One year

* **Broader outcome-based funding infrastructure**, where demand is validated: the same discipline (money committed first, a rule a contract can check, evidence anyone can recompute) for outcomes other than merchant activation.
* **Additional supported payment activity** and **partnerships with payment providers**, if providers want to integrate the checkout.
* **Commercial expansion** to other chains only where a customer asks for it, each as a new deployment with its own token review.

## What would change this order

A customer who wants a different outcome first, a finding from the independent review, or evidence that merchants will not use the checkout. The roadmap is a hypothesis about what to learn next, not a commitment.
