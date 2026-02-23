import { ethers } from "hardhat";

/**
 * Local deployment script — deploys MockUSDC + TrustLayerEscrow to Hardhat node.
 * Usage: npx hardhat run scripts/deploy-local.ts --network localhost
 */
async function main() {
  const [deployer, buyer, seller] = await ethers.getSigners();
  console.log("=== TrustLayer Local Deployment ===\n");
  console.log("Deployer:", deployer.address);

  // 1. Deploy MockUSDC
  const MockUSDC = await ethers.getContractFactory("MockUSDC");
  const usdc = await MockUSDC.deploy();
  await usdc.waitForDeployment();
  const usdcAddress = await usdc.getAddress();
  console.log("MockUSDC deployed to:", usdcAddress);

  // 2. Deploy TrustLayerEscrow
  const Escrow = await ethers.getContractFactory("TrustLayerEscrow");
  const escrow = await Escrow.deploy(usdcAddress, deployer.address);
  await escrow.waitForDeployment();
  const escrowAddress = await escrow.getAddress();
  console.log("TrustLayerEscrow deployed to:", escrowAddress);

  // 3. Mint test USDC to deployer (10,000 USDC)
  const mintAmount = ethers.parseUnits("10000", 6);
  await usdc.mint(deployer.address, mintAmount);
  console.log(`\nMinted 10,000 USDC to deployer (${deployer.address})`);

  // 4. Approve escrow contract to spend USDC
  await usdc.approve(escrowAddress, ethers.MaxUint256);
  console.log("Approved escrow contract for USDC spending");

  // Print .env config
  console.log("\n=== Copy to packages/api/.env ===\n");
  console.log(`PORT=3000`);
  console.log(`PRIVATE_KEY=${process.env.DEPLOYER_PRIVATE_KEY || "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"}`);
  console.log(`CONTRACT_ADDRESS=${escrowAddress}`);
  console.log(`RPC_URL=http://127.0.0.1:8545`);
  console.log(`WALLET_ADDRESS=${deployer.address}`);
  console.log(`SKIP_X402=true`);

  // Print test accounts
  console.log("\n=== Test Accounts ===\n");
  console.log(`Deployer/Buyer : ${deployer.address}`);
  if (buyer) console.log(`Buyer  (alt)   : ${buyer.address}`);
  if (seller) console.log(`Seller         : ${seller.address}`);
  console.log(`\nMockUSDC       : ${usdcAddress}`);
  console.log(`Escrow Contract: ${escrowAddress}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
