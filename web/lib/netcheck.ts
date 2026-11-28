import type { Address } from "viem";
import { erc20Abi } from "viem";
import type { Footfall } from "../../helper";

/**
 * Is this page really talking to what it says it is? Checks the configured RPC, contract and settlement token against what the chain
 * itself reports, so a wrong environment variable, a stale deployment or a hijacked RPC shows up as a named failure instead of as
 * quietly wrong numbers. Read-only; every check is independent, and a check that cannot be made is "unknown", never "fine".
 */
export type CheckId = "rpc-chain" | "contract-code" | "token" | "decimals" | "environment";
export type Check = { id: CheckId; label: string; ok: boolean | undefined; detail: string };
export type NetCheck = {
  /** Wall clock when the check finished (ms) and how long it took. */
  at: number; ms: number;
  checks: Check[];
  /** This build is configured for QIE Mainnet (chain 1990). Anything else is a test environment and is labelled as one. */
  mainnet: boolean;
  /** Every check passed (unknown counts as not passed). */
  ok: boolean;
  /** At least one check failed outright (as opposed to being unknown). */
  failed: boolean;
};

export const QIE_MAINNET_ID = 1990;

export type NetCheckInput = {
  read: Footfall;
  /** The chain id the build is configured for, and its name. */
  chainId: number; chainName: string;
  /** The settlement token a mainnet build must be using. */
  expectedToken: Address;
  /** The decimals every amount in the app assumes. */
  decimals: number;
  now?: () => number;
};

export async function verifyDeployment(i: NetCheckInput): Promise<NetCheck> {
  const t0 = (i.now ?? Date.now)();
  const pc = i.read.publicClient;
  const mainnet = i.chainId === QIE_MAINNET_ID;
  const checks: Check[] = [];
  const add = (id: CheckId, label: string, ok: boolean | undefined, detail: string) => checks.push({ id, label, ok, detail });

  let reported: number | undefined;
  try { reported = Number(BigInt((await pc.request({ method: "eth_chainId" } as never)) as string)); } catch { /* unknown */ }
  if (reported === undefined) add("rpc-chain", "RPC network", undefined, "The RPC did not report its chain id, so it could not be checked.");
  else add("rpc-chain", "RPC network", reported === i.chainId, reported === i.chainId ? `The RPC reports chain ${reported}, as configured (${i.chainName}).` : `The RPC reports chain ${reported} but this build is configured for chain ${i.chainId} (${i.chainName}). Do not trust anything on this page until that is explained.`);

  let code: string | undefined;
  try { code = (await pc.request({ method: "eth_getCode", params: [i.read.address, "latest"] } as never)) as string; } catch { /* unknown */ }
  if (code === undefined) add("contract-code", "Footfall contract", undefined, "The contract's code could not be read.");
  else add("contract-code", "Footfall contract", code !== "0x" && code.length > 2, code !== "0x" && code.length > 2 ? `Code is deployed at ${i.read.address} (${(code.length - 2) / 2} bytes).` : `There is no contract code at ${i.read.address} on this network.`);

  let token: Address | undefined;
  try { token = await i.read.token(); } catch { /* unknown */ }
  if (!token) add("token", "Settlement token", undefined, "The contract's token could not be read.");
  else if (mainnet) add("token", "Settlement token", token.toLowerCase() === i.expectedToken.toLowerCase(), token.toLowerCase() === i.expectedToken.toLowerCase() ? `The contract settles in ${token}, the QUSDC address.` : `The contract settles in ${token}, which is not the QUSDC address ${i.expectedToken}.`);
  else add("token", "Settlement token", true, `Test token ${token}.`);

  let decimals: number | undefined;
  if (token) { try { decimals = Number(await pc.readContract({ address: token, abi: erc20Abi, functionName: "decimals" })); } catch { /* unknown */ } }
  if (decimals === undefined) add("decimals", "Token decimals", undefined, "The token's decimals could not be read.");
  else add("decimals", "Token decimals", decimals === i.decimals, decimals === i.decimals ? `${decimals} decimals, as every amount in this app assumes.` : `The token has ${decimals} decimals but this app formats amounts for ${i.decimals}. Amounts shown would be wrong.`);

  add("environment", "Environment", true, mainnet ? "QIE Mainnet." : `A test environment (${i.chainName}, chain ${i.chainId}). Nothing here is QIE Mainnet activity.`);
  const failed = checks.some((c) => c.ok === false);
  return { at: (i.now ?? Date.now)(), ms: (i.now ?? Date.now)() - t0, checks, mainnet, ok: checks.every((c) => c.ok === true), failed };
}
