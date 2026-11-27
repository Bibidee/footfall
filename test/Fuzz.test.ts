/**
 * Differential and invariant fuzzing of Footfall.
 *
 * A reference model written from the specification (sections 4.2 and 4.3), not from the contract code, predicts
 * for every action whether it must succeed and what state must result. After every action the contract's views are
 * compared with the model and the spec invariants are asserted. Seeds are fixed so failures reproduce: a failing
 * seed and step are in the assertion message.
 *
 * Time is controlled: each action is mined in a block with an explicit timestamp. Besides random actions, "drills"
 * aim at the boundaries that matter: first payment + interval (minus one second, exactly, plus one), window start,
 * window end (last valid second, first invalid second) and refund at the exact end.
 *
 * Coverage of outcomes is counted and asserted at the end so the walk cannot silently become vacuous. A mutation
 * check (see docs/audit/AUDIT.md) confirms that deliberate bugs in the contract make this suite fail.
 */
import { expect } from "chai";
import { ethers } from "hardhat";
import { mine, time } from "@nomicfoundation/hardhat-network-helpers";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import type { Footfall, MockERC20 } from "../typechain-types";

// ----------------------------------------------------------------- seeded PRNG
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rng = ReturnType<typeof mulberry32>;
const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const lc = (a: string) => a.toLowerCase();

/** Which paths the random walk actually exercised (printed, and asserted at the end). */
const stats: Record<string, number> = {};
const bump = (k: string) => { stats[k] = (stats[k] ?? 0) + 1; };

// ----------------------------------------------------------------- reference model
type MState = { first: number; activated: boolean; activationInvoice: number; firstInvoice: number; paidCount: number };
type Inv = { merchant: string; amount: bigint; paid: boolean };
type Prog = {
  id: number; funder: string; builder: string; start: number; end: number; gap: number; min: bigint;
  th: [number, number]; amt: [bigint, bigint]; roster: string[]; merchants: Map<string, MState>;
  invoices: Inv[]; // index 0 = invoice id 1
  activated: number; tier: [number, number]; // 0 UNMET 1 EARNED 2 CLAIMED 3 REFUNDED
  claimed: bigint; refunded: bigint;
};

describe("Footfall: differential and invariant fuzzing", function () {
  this.timeout(900_000);

  // FUZZ_SEEDS=n runs the first n seeds (quick local runs, coverage instrumentation); the default is the full 30.
  const SEED_COUNT = Number(process.env.FUZZ_SEEDS ?? 30);
  const SEEDS = Array.from({ length: SEED_COUNT }, (_, i) => 1000 + i);
  const STEPS = 140;

  after(() => {
    console.log("\n    fuzz coverage of outcomes:", JSON.stringify(stats).replace(/,/g, ", "));
    const need: Record<string, number> = {
      invoiceCreated: 400, invoiceRejected: 100, paid: 400, payRejected: 100, activations: 100, activationAtExactBoundary: 15,
      repeatOneSecondEarlyNotCounted: 15, tier1Earned: 30, tier2Earned: 10, claims: 20, claimRejected: 20, refunds: 20, refundRejected: 20,
      paidInLastSecond: 10, paymentAtWindowEndRejected: 10, invoiceAtWindowEndRejected: 10, refundAtExactEnd: 10, refundOneSecondEarlyRejected: 10,
      donations: 5, earnedThenRefundRejected: 5,
    };
    if (SEED_COUNT < 30) return; // the outcome floors below are calibrated for the full run
    for (const [k, n] of Object.entries(need)) expect(stats[k] ?? 0, `fuzz coverage: ${k}`).to.be.gte(n);
  });

  for (const seed of SEEDS) {
    it(`seed ${seed}: contract matches the reference model for ${STEPS} actions`, async () => {
      const r = mulberry32(seed);
      const signers = await ethers.getSigners();
      const [funder, builder, ...rest] = signers;
      const merchantsPool = rest.slice(0, 8);
      const customers = rest.slice(8, 12);
      const outsiders = rest.slice(12, 14);
      const everyone: HardhatEthersSigner[] = [funder, builder, ...merchantsPool, ...customers, ...outsiders];
      const byAddr = new Map(everyone.map((s) => [lc(s.address), s]));

      const token = (await (await ethers.getContractFactory("MockERC20")).deploy()) as MockERC20;
      const ff = (await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress())) as Footfall;
      const ffAddr = await ff.getAddress();
      const BIG = ethers.parseUnits("1000000000", 6);
      for (const s of everyone) {
        await token.mint(s.address, BIG);
        await token.connect(s).approve(ffAddr, ethers.MaxUint256);
      }

      const progs: Prog[] = [];
      const gapScale = int(r, 300, 86400); // programmes of one run share a time scale so a long jump does not end all of them at once
      let now = await time.latest();
      let deposits = 0n;
      let donations = 0n;
      const expectedBal = new Map<string, bigint>();
      for (const s of everyone) expectedBal.set(lc(s.address), await token.balanceOf(s.address));
      const addBal = (a: string, d: bigint) => expectedBal.set(lc(a), (expectedBal.get(lc(a)) ?? 0n) + d);
      let firstPayGas = 0n, maxPayGas = 0n;

      /** Mine the next action in a block whose timestamp is exactly `t`. Returns whether the call succeeded. */
      async function mineAt(t: number, send: () => Promise<unknown>): Promise<boolean> {
        if (t <= now) throw new Error(`test bug: timestamp ${t} is not after ${now}`);
        await time.setNextBlockTimestamp(t);
        now = t;
        try {
          await send();
          return true;
        } catch (e: any) {
          if (!/revert|reverted|VM Exception|custom error|execution/i.test(String(e?.message ?? e))) throw e;
          return false; // a reverted transaction still mined a block at timestamp t
        }
      }

      // ------------------------------------------------------------------ actions (each predicts, executes, updates the model, compares)
      const isRoster = (p: Prog, a: string) => p.roster.some((x) => lc(x) === lc(a));

      async function createProgram(): Promise<Prog> {
        const n = int(r, 3, 8);
        const roster = [...merchantsPool].sort(() => r() - 0.5).slice(0, n).map((s) => s.address);
        const gap = Math.max(120, Math.floor(gapScale * (0.5 + r())));
        const start = now + 2 + pick(r, [0, 0, int(r, 1, 600)]);
        const end = start + gap * int(r, 6, 16) + int(r, 0, 3600);
        const min = BigInt(int(r, 1, 1_000_000));
        const th1 = int(r, 1, n - 1), th2 = int(r, th1 + 1, n);
        const a1 = BigInt(int(r, 1, 1_000_000_000)), a2 = BigInt(int(r, 1, 1_000_000_000));
        const ok = await mineAt(now + 1, () =>
          ff.connect(funder).createProgram(
            { beneficiary: builder.address, start, end, minGap: gap, minAmount: min } as any,
            roster, [{ threshold: th1, amount: a1 }, { threshold: th2, amount: a2 }] as any, { gasLimit: 3_000_000 }));
        expect(ok, `seed ${seed}: createProgram with valid parameters must succeed`).to.equal(true);
        deposits += a1 + a2;
        addBal(funder.address, -(a1 + a2));
        const p: Prog = {
          id: progs.length + 1, funder: funder.address, builder: builder.address, start, end, gap, min,
          th: [th1, th2], amt: [a1, a2], roster,
          merchants: new Map(roster.map((a) => [lc(a), { first: 0, activated: false, activationInvoice: 0, firstInvoice: 0, paidCount: 0 }])),
          invoices: [], activated: 0, tier: [0, 0], claimed: 0n, refunded: 0n,
        };
        progs.push(p);
        return p;
      }

      async function doCreateInvoice(p: Prog, who: string, amount: bigint, t: number, tag: string) {
        const expectOk = isRoster(p, who) && t >= p.start && t < p.end && amount >= p.min;
        const label = `${tag}: createInvoice(${p.id}, ${amount}) by ${who.slice(0, 8)} at ${t}`;
        const ok = await mineAt(t, () => ff.connect(byAddr.get(lc(who))!).createInvoice(p.id, amount, ethers.ZeroHash, { gasLimit: 1_000_000 }));
        expect(ok, `seed ${seed} ${label}: expected ${expectOk ? "success" : "revert"}`).to.equal(expectOk);
        bump(ok ? "invoiceCreated" : "invoiceRejected");
        if (!ok && t === p.end && isRoster(p, who) && amount >= p.min) bump("invoiceAtWindowEndRejected");
        if (ok) p.invoices.push({ merchant: who, amount, paid: false });
        await compare(label);
        return ok;
      }

      async function doPay(p: Prog, iid: number, payer: string, t: number, tag: string) {
        const inv = p.invoices[iid - 1];
        const inWindow = t >= p.start && t < p.end;
        const expectOk = inWindow && !!inv && !inv.paid && lc(payer) !== lc(inv.merchant) && lc(payer) !== lc(p.funder) && lc(payer) !== lc(p.builder) && !isRoster(p, payer);
        const label = `${tag}: payInvoice(${p.id}, ${iid}) by ${payer.slice(0, 8)} at ${t}`;
        let gasUsed = 0n;
        const ok = await mineAt(t, async () => {
          const tx = await ff.connect(byAddr.get(lc(payer))!).payInvoice(p.id, iid, { gasLimit: 1_000_000 });
          gasUsed = (await tx.wait())!.gasUsed;
        });
        expect(ok, `seed ${seed} ${label}: expected ${expectOk ? "success" : "revert"}`).to.equal(expectOk);
        bump(ok ? "paid" : "payRejected");
        if (!ok && t === p.end && !!inv && !inv.paid && !isRoster(p, payer) && lc(payer) !== lc(inv.merchant)) bump("paymentAtWindowEndRejected");
        if (ok) {
          if (t === p.end - 1) bump("paidInLastSecond");
          if (firstPayGas === 0n) firstPayGas = gasUsed;
          if (gasUsed > maxPayGas) maxPayGas = gasUsed;
          inv!.paid = true;
          addBal(inv!.merchant, inv!.amount); addBal(payer, -inv!.amount);
          const m = p.merchants.get(lc(inv!.merchant))!;
          m.paidCount++;
          if (m.first === 0) { m.first = t; m.firstInvoice = iid; }
          else if (!m.activated && t >= m.first + p.gap) {
            m.activated = true; m.activationInvoice = iid; p.activated++;
            bump("activations"); if (t === m.first + p.gap) bump("activationAtExactBoundary");
            for (const k of [0, 1] as const) if (p.tier[k] === 0 && p.activated >= p.th[k]) { p.tier[k] = 1; bump(k === 0 ? "tier1Earned" : "tier2Earned"); }
          } else if (!m.activated && t === m.first + p.gap - 1) bump("repeatOneSecondEarlyNotCounted");
        }
        await compare(label);
        return ok;
      }

      async function doClaim(p: Prog, tier: number, caller: HardhatEthersSigner, t: number, tag: string) {
        const expectOk = (tier === 1 || tier === 2) && p.tier[tier - 1] === 1;
        const label = `${tag}: claim(${p.id}, ${tier}) at ${t}`;
        const ok = await mineAt(t, () => ff.connect(caller).claim(p.id, tier, { gasLimit: 500_000 }));
        expect(ok, `seed ${seed} ${label}: expected ${expectOk ? "success" : "revert"}`).to.equal(expectOk);
        bump(ok ? "claims" : "claimRejected");
        if (ok) { const amt = p.amt[tier - 1]; p.tier[tier - 1] = 2; p.claimed += amt; addBal(p.builder, amt); }
        await compare(label);
      }

      async function doRefund(p: Prog, tier: number, caller: HardhatEthersSigner, t: number, tag: string) {
        const expectOk = (tier === 1 || tier === 2) && t >= p.end && p.tier[tier - 1] === 0;
        const label = `${tag}: refund(${p.id}, ${tier}) at ${t}`;
        const ok = await mineAt(t, () => ff.connect(caller).refund(p.id, tier, { gasLimit: 500_000 }));
        expect(ok, `seed ${seed} ${label}: expected ${expectOk ? "success" : "revert"}`).to.equal(expectOk);
        bump(ok ? "refunds" : "refundRejected");
        if (ok && t === p.end) bump("refundAtExactEnd");
        if (!ok && t === p.end - 1 && (tier === 1 || tier === 2) && p.tier[tier - 1] === 0) bump("refundOneSecondEarlyRejected");
        if (!ok && t >= p.end && (tier === 1 || tier === 2) && p.tier[tier - 1] === 1) bump("earnedThenRefundRejected");
        if (ok) { const amt = p.amt[tier - 1]; p.tier[tier - 1] = 3; p.refunded += amt; addBal(p.funder, amt); }
        await compare(label);
      }

      async function doDonate(t: number) {
        const amount = BigInt(int(r, 1, 5_000_000));
        const ok = await mineAt(t, () => token.connect(customers[3]).transfer(ffAddr, amount));
        expect(ok).to.equal(true);
        donations += amount; addBal(customers[3].address, -amount); bump("donations");
        await compare("direct transfer");
      }

      // ------------------------------------------------------------------ comparison and invariants
      async function compare(label: string) {
        for (const p of progs) {
          const c = await ff.getProgram(p.id);
          const ctx = `seed ${seed} programme ${p.id} after ${label}`;
          expect(Number(c.activatedCount), `${ctx}: activatedCount`).to.equal(p.activated);
          expect(Number(c.invoiceCount), `${ctx}: invoiceCount`).to.equal(p.invoices.length);
          expect(Number(await ff.tierState(p.id, 1)), `${ctx}: tier 1`).to.equal(p.tier[0]);
          expect(Number(await ff.tierState(p.id, 2)), `${ctx}: tier 2`).to.equal(p.tier[1]);
          expect(Number(c.activatedCount), `${ctx}: activatedCount <= rosterSize`).to.be.lte(Number(c.rosterSize));
          for (const a of p.roster) {
            const m = p.merchants.get(lc(a))!;
            const cm = await ff.getMerchant(p.id, a);
            expect(Number(cm.firstPaidAt), `${ctx}: ${a} firstPaidAt`).to.equal(m.first);
            expect(cm.activated, `${ctx}: ${a} activated`).to.equal(m.activated);
            expect(Number(cm.activationInvoiceId), `${ctx}: ${a} activationInvoiceId`).to.equal(m.activationInvoice);
            expect(Number(cm.firstInvoiceId), `${ctx}: ${a} firstInvoiceId`).to.equal(m.firstInvoice);
            expect(Number(cm.paidCount), `${ctx}: ${a} paidCount`).to.equal(m.paidCount);
          }
          const e = await ff.escrow(p.id);
          expect(e.claimed, `${ctx}: claimed`).to.equal(p.claimed);
          expect(e.refunded, `${ctx}: refunded`).to.equal(p.refunded);
          expect(e.claimed + e.refunded, `${ctx}: payouts never exceed the deposit`).to.be.lte(e.deposited);
        }
        const open = progs.reduce((s, p) => s + (p.tier[0] <= 1 ? p.amt[0] : 0n) + (p.tier[1] <= 1 ? p.amt[1] : 0n), 0n);
        expect(await ff.totalOpenLiabilities(), `seed ${seed} after ${label}: open liabilities`).to.equal(open);
        const bal = await token.balanceOf(ffAddr);
        expect(bal, `seed ${seed} after ${label}: balance covers liabilities`).to.be.gte(open);
        expect(bal, `seed ${seed} after ${label}: balance = deposits - payouts + donations`).to.equal(
          deposits - progs.reduce((s, p) => s + p.claimed + p.refunded, 0n) + donations);
        for (const s of [funder, builder]) {
          expect(await token.balanceOf(s.address), `seed ${seed} after ${label}: ${s.address} balance`).to.equal(expectedBal.get(lc(s.address)));
        }
      }

      // ------------------------------------------------------------------ drills aimed at boundaries
      const validAmount = (p: Prog) => p.min + BigInt(int(r, 0, 2_000_000));
      const customer = () => pick(r, customers).address;

      /** Invoices of `merchant` that are still unpaid, as invoice ids. */
      const unpaidIds = (p: Prog, merchant: string) =>
        p.invoices.map((inv, i) => (!inv.paid && lc(inv.merchant) === lc(merchant) ? i + 1 : 0)).filter(Boolean);

      /** Make sure `merchant` has at least `n` unpaid invoices, creating them one second apart. */
      async function ensureUnpaid(p: Prog, merchant: string, n: number, tag: string) {
        let guard = 0;
        while (unpaidIds(p, merchant).length < n && guard++ < n + 2) {
          await doCreateInvoice(p, merchant, validAmount(p), now + 1, `${tag} prepare`);
        }
        return unpaidIds(p, merchant);
      }

      /**
       * Repeat interval boundary. A merchant with one payment and no activation gets a payment one second before
       * first + gap (must not activate) and then one at first + gap or one second later (must activate).
       */
      async function drillRepeat(p: Prog, tag: string) {
        const cands = p.roster.filter((a) => {
          const m = p.merchants.get(lc(a))!;
          return m.first > 0 && !m.activated && m.first + p.gap > now + 5 && m.first + p.gap + 2 < p.end;
        });
        if (!cands.length) return;
        const who = pick(r, cands);
        const m = p.merchants.get(lc(who))!;
        const ids = await ensureUnpaid(p, who, 2, tag);
        if (ids.length < 2) return;
        await doPay(p, ids[0], customer(), m.first + p.gap - 1, `${tag} one second early`);
        await doPay(p, ids[1], customer(), m.first + p.gap + pick(r, [0, 0, 1]), `${tag} at the interval`);
      }

      /**
       * Window end. The last valid second accepts a payment; at exactly `end` payment and invoice creation are
       * refused and a refund of an unmet tier is allowed. Only one transaction can sit at the exact second, so the
       * drill picks which of the three to run there.
       */
      async function drillEnd(p: Prog, tag: string) {
        if (p.end - 8 <= now) return;
        const who = pick(r, p.roster);
        const ids = await ensureUnpaid(p, who, 2, tag);
        if (ids.length < 2 || p.end - 1 <= now) return;
        await doPay(p, ids[0], customer(), p.end - 1, `${tag} last second`);
        const mode = pick(r, ["pay", "create", "refund"] as const);
        if (mode === "pay") await doPay(p, ids[1], customer(), p.end, `${tag} at end`);
        else if (mode === "create") await doCreateInvoice(p, who, validAmount(p), p.end, `${tag} at end`);
        else await doRefund(p, pick(r, [1, 2]), pick(r, outsiders), p.end, `${tag} at end`);
      }

      /**
       * Push one merchant toward activation: record a first payment, or complete the repeat at (or just after)
       * first + gap. Aimed at reaching the tier thresholds so that claims and refunds of earned tiers are exercised.
       */
      async function drillActivate(p: Prog, tag: string) {
        const pending = p.roster.filter((a) => { const m = p.merchants.get(lc(a))!; return m.first > 0 && !m.activated; });
        const fresh = p.roster.filter((a) => p.merchants.get(lc(a))!.first === 0);
        const useRepeat = pending.length > 0 && (fresh.length === 0 || r() < 0.7);
        const who = pick(r, useRepeat ? pending : fresh.length ? fresh : p.roster);
        const m = p.merchants.get(lc(who))!;
        if (now + 3 >= p.end) return;
        const ids = await ensureUnpaid(p, who, 1, tag);
        if (!ids.length) return;
        const when = m.first > 0 ? Math.max(now + 1, m.first + p.gap + pick(r, [0, 0, 1, 2, 7])) : now + 1;
        await doPay(p, ids[0], customer(), when, `${tag} ${m.first > 0 ? "repeat" : "first"}`);
      }

      /**
       * Payer exclusion. For an unpaid invoice inside the window, every excluded wallet must be refused: another
       * enrolled merchant, the funder, the builder and the invoice's own merchant. Then a customer pays it.
       */
      async function drillPayerExclusion(p: Prog, tag: string) {
        if (now + 8 >= p.end || now + 2 < p.start) return;
        const merchant = pick(r, p.roster);
        const ids = await ensureUnpaid(p, merchant, 1, tag);
        if (!ids.length) return;
        const others = p.roster.filter((a) => lc(a) !== lc(merchant));
        const excluded = [pick(r, others), funder.address, builder.address, merchant];
        for (const who of excluded.sort(() => r() - 0.5)) await doPay(p, ids[0], who, now + 1, `${tag} excluded payer`);
        if (r() < 0.6) await doPay(p, ids[0], customer(), now + 1, `${tag} valid payer`);
      }

      /** Refund boundary: one second before the end is refused for every tier; at the end an unmet tier is refunded. */
      async function drillRefundBoundary(p: Prog, tag: string) {
        if (p.end - 1 <= now) return;
        await doRefund(p, pick(r, [1, 2]), pick(r, outsiders), p.end - 1, `${tag} one second early`);
        await doRefund(p, pick(r, [1, 2]), pick(r, outsiders), p.end, `${tag} at end`);
        for (const k of [1, 2]) await doRefund(p, k, pick(r, outsiders), now + 1, `${tag} after`);
      }

      await createProgram();
      await compare("setup");

      // ------------------------------------------------------------------ the walk
      for (let step = 1; step <= STEPS; step++) {
        if (step === Math.floor(STEPS / 3) || step === Math.floor((2 * STEPS) / 3)) { await createProgram(); }
        const active = progs.filter((p) => now + 5 < p.end);
        const p = active.length && r() < 0.9 ? pick(r, active) : pick(r, progs);
        const tag = `step ${step}`;
        const roll = r();
        const small = int(r, 1, Math.max(2, Math.floor(p.gap / 40)));
        const t = now + small;

        if (roll < 0.14) {
          const merchant = pick(r, p.roster);
          const who = r() < 0.9 ? merchant : pick(r, [funder.address, builder.address, customers[0].address, outsiders[0].address]);
          const amount = pick(r, [validAmount(p), validAmount(p), validAmount(p), validAmount(p), p.min, p.min - 1n, 0n]);
          await doCreateInvoice(p, who, amount, t, tag);
        } else if (roll < 0.34) {
          const unpaid = p.invoices.map((inv, i) => (inv.paid ? 0 : i + 1)).filter(Boolean);
          const iid = unpaid.length && r() < 0.88 ? pick(r, unpaid) : pick(r, [0, p.invoices.length + 1, int(r, 1, Math.max(1, p.invoices.length))]);
          const iv = p.invoices[iid - 1];
          const payer = r() < 0.86 ? customer() : pick(r, [funder.address, builder.address, ...(iv ? [iv.merchant] : []), pick(r, p.roster)]);
          await doPay(p, iid, payer, t, tag);
        } else if (roll < 0.40) {
          await doClaim(p, pick(r, [1, 2, 1, 2, 3, 0]), pick(r, [outsiders[1], customers[1], funder, builder]), t, tag);
        } else if (roll < 0.43) {
          await doRefund(p, pick(r, [1, 2, 0]), pick(r, [outsiders[1], customers[2], funder]), t, tag);
        } else if (roll < 0.46) {
          await doDonate(t);
        } else if (roll < 0.58) {
          await drillRepeat(p, `${tag} repeat-drill`);
        } else if (roll < 0.61) {
          await drillEnd(p, `${tag} end-drill`);
        } else if (roll < 0.64) {
          await drillRefundBoundary(p, `${tag} refund-drill`);
        } else if (roll < 0.72) {
          await drillPayerExclusion(p, `${tag} payer-drill`);
        } else {
          await drillActivate(p, `${tag} activate-drill`);
        }
      }

      // epilogue: past every window, claim what was earned, try to refund everything, and try every combination again
      const lastEnd = Math.max(...progs.map((q) => q.end));
      await time.setNextBlockTimestamp(Math.max(now + 1, lastEnd + 5));
      await mine();
      now = await time.latest();
      for (const q of progs) {
        for (const k of [1, 2]) {
          await doRefund(q, k, pick(r, outsiders), now + 1, `epilogue ${k}`);
          await doClaim(q, k, pick(r, outsiders), now + 1, `epilogue ${k}`);
          await doRefund(q, k, pick(r, outsiders), now + 1, `epilogue again ${k}`);
          await doClaim(q, k, pick(r, outsiders), now + 1, `epilogue again ${k}`);
        }
      }

      // no state-changing function iterates over unbounded invoices: payment gas does not grow with the invoice count
      if (firstPayGas > 0n) expect(maxPayGas, `seed ${seed}: payInvoice gas must stay bounded`).to.be.lt(firstPayGas + 120_000n);
    });
  }
});
