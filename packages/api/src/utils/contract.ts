/**
 * Contract utility — ethers.js provider, signer, contract instance
 */

import { createRequire } from "node:module";
import { ethers } from "ethers";

const require = createRequire(import.meta.url);
const abi = require("../../../../shared/abi/TrustLayerEscrow.json") as {
  abi: ethers.InterfaceAbi;
};

/**
 * JSON-RPC provider for Base Sepolia
 */
export function getProvider(): ethers.JsonRpcProvider {
  const rpcUrl = process.env.RPC_URL;
  if (!rpcUrl) {
    throw new Error("RPC_URL environment variable is not set");
  }
  return new ethers.JsonRpcProvider(rpcUrl);
}

/**
 * Server wallet signer for sending transactions
 */
export function getSigner(): ethers.Wallet {
  const privateKey = process.env.PRIVATE_KEY;
  if (!privateKey) {
    throw new Error("PRIVATE_KEY environment variable is not set");
  }
  return new ethers.Wallet(privateKey, getProvider());
}

/**
 * TrustLayerEscrow contract instance (read-only via provider)
 */
export function getContract(): ethers.Contract {
  const address = getContractAddress();
  return new ethers.Contract(address, abi.abi, getProvider());
}

/**
 * TrustLayerEscrow contract instance (read-write via signer)
 */
export function getSignedContract(): ethers.Contract {
  const address = getContractAddress();
  return new ethers.Contract(address, abi.abi, getSigner());
}

/**
 * Get deployed contract address from env
 */
export function getContractAddress(): string {
  const address = process.env.CONTRACT_ADDRESS;
  if (!address) {
    throw new Error("CONTRACT_ADDRESS environment variable is not set");
  }
  return address;
}
