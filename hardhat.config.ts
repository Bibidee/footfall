import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

// Never commit keys. The deployer key is read from the environment only (see .env.example).
const deployerKey = process.env.DEPLOYER_PRIVATE_KEY;

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      // "paris": avoids PUSH0 until QIE's EVM version support is confirmed by test T3.
      evmVersion: "paris",
    },
  },
  networks: {
    qie: {
      url: process.env.QIE_RPC_URL ?? "https://rpc1mainnet.qie.digital",
      chainId: 1990,
      gasMultiplier: 1.5, // public RPC under-estimated gas for a QUSDC transfer; add headroom
      accounts: deployerKey ? [deployerKey] : [],
    },
  },
  etherscan: {
    // QIE explorer is Blockscout-compatible; exact verifier URL is confirmed in test T3.
    apiKey: { qie: process.env.QIE_EXPLORER_API_KEY ?? "no-key-required" },
    customChains: [
      {
        network: "qie",
        chainId: 1990,
        urls: {
          apiURL: "https://mainnet.qie.digital/api",
          browserURL: "https://mainnet.qie.digital",
        },
      },
    ],
  },
};

export default config;
