import { ethers } from "hardhat";

/** Base Sepolia USDC */
const USDC_SEPOLIA = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  console.log("Balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH");

  const Factory = await ethers.getContractFactory("TrustLayerEscrow");
  const escrow = await Factory.deploy(USDC_SEPOLIA, deployer.address);
  await escrow.waitForDeployment();

  const address = await escrow.getAddress();
  console.log("TrustLayerEscrow deployed to:", address);
  console.log("USDC address:", USDC_SEPOLIA);
  console.log("Fee collector:", deployer.address);

  console.log("\nVerify with:");
  console.log(`npx hardhat verify --network baseSepolia ${address} ${USDC_SEPOLIA} ${deployer.address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
