/** Generates a throwaway deployer key into .env (gitignored) if none exists. Prints the address only. */
import * as fs from "fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const envPath = ".env";
const cur = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : fs.readFileSync(".env.example", "utf8");
const m = cur.match(/^DEPLOYER_PRIVATE_KEY=(.*)$/m);
if (m && m[1].trim()) {
  console.log("existing deployer:", privateKeyToAccount(m[1].trim() as `0x${string}`).address);
} else {
  const pk = generatePrivateKey();
  fs.writeFileSync(envPath, cur.replace(/^DEPLOYER_PRIVATE_KEY=.*$/m, `DEPLOYER_PRIVATE_KEY=${pk}`), { mode: 0o600 });
  console.log("new deployer:", privateKeyToAccount(pk).address);
}
