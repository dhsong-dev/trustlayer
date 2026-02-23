import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { TrustLayerEscrow, MockUSDC } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("TrustLayerEscrow", function () {
  // ============================================
  // Fixture
  // ============================================

  const USDC_DECIMALS = 6;
  const toUSDC = (amount: number) => ethers.parseUnits(amount.toString(), USDC_DECIMALS);

  async function deployFixture() {
    const [owner, buyer, seller, other] = await ethers.getSigners();

    const MockUSDCFactory = await ethers.getContractFactory("MockUSDC");
    const usdc = await MockUSDCFactory.deploy();

    const EscrowFactory = await ethers.getContractFactory("TrustLayerEscrow");
    const escrow = await EscrowFactory.deploy(
      await usdc.getAddress(),
      owner.address
    );

    // buyer에게 USDC 10,000 민팅 및 approve
    await usdc.mint(buyer.address, toUSDC(10000));
    await usdc.connect(buyer).approve(await escrow.getAddress(), ethers.MaxUint256);

    const deadline = (await time.latest()) + 3600; // 1시간 후
    const taskHash = ethers.keccak256(ethers.toUtf8Bytes("Build an AI chatbot"));

    return { escrow, usdc, owner, buyer, seller, other, deadline, taskHash };
  }

  /** 에스크로 1개 생성된 상태의 fixture */
  async function fundedFixture() {
    const base = await loadFixture(deployFixture);
    const { escrow, buyer, seller, deadline, taskHash } = base;
    await escrow.connect(buyer).createEscrow(seller.address, toUSDC(100), taskHash, deadline);
    return base;
  }

  /** 결과 제출된 상태의 fixture */
  async function submittedFixture() {
    const base = await loadFixture(fundedFixture);
    const { escrow, seller } = base;
    const resultHash = ethers.keccak256(ethers.toUtf8Bytes("result-data-v1"));
    await escrow.connect(seller).submitResult(0, resultHash);
    return { ...base, resultHash };
  }

  // ============================================
  // createEscrow
  // ============================================

  describe("createEscrow", function () {
    it("should create an escrow with Funded status", async function () {
      const { escrow, buyer, seller, deadline, taskHash } = await loadFixture(deployFixture);

      await expect(
        escrow.connect(buyer).createEscrow(seller.address, toUSDC(100), taskHash, deadline)
      )
        .to.emit(escrow, "EscrowCreated")
        .withArgs(0, buyer.address, seller.address, toUSDC(100), taskHash, deadline);

      const data = await escrow.getEscrow(0);
      expect(data.buyer).to.equal(buyer.address);
      expect(data.seller).to.equal(seller.address);
      expect(data.amount).to.equal(toUSDC(100));
      expect(data.status).to.equal(1); // Funded
      expect(data.taskHash).to.equal(taskHash);
    });

    it("should transfer USDC from buyer to contract", async function () {
      const { escrow, usdc, buyer, seller, deadline, taskHash } = await loadFixture(deployFixture);

      const balanceBefore = await usdc.balanceOf(buyer.address);
      await escrow.connect(buyer).createEscrow(seller.address, toUSDC(100), taskHash, deadline);
      const balanceAfter = await usdc.balanceOf(buyer.address);

      expect(balanceBefore - balanceAfter).to.equal(toUSDC(100));
      expect(await usdc.balanceOf(await escrow.getAddress())).to.equal(toUSDC(100));
    });

    it("should increment escrow count", async function () {
      const { escrow, buyer, seller, deadline, taskHash } = await loadFixture(deployFixture);

      expect(await escrow.getEscrowCount()).to.equal(0);
      await escrow.connect(buyer).createEscrow(seller.address, toUSDC(100), taskHash, deadline);
      expect(await escrow.getEscrowCount()).to.equal(1);
      await escrow.connect(buyer).createEscrow(seller.address, toUSDC(200), taskHash, deadline);
      expect(await escrow.getEscrowCount()).to.equal(2);
    });

    it("should revert if amount is 0", async function () {
      const { escrow, buyer, seller, deadline, taskHash } = await loadFixture(deployFixture);

      await expect(
        escrow.connect(buyer).createEscrow(seller.address, 0, taskHash, deadline)
      ).to.be.revertedWith("Amount must be greater than 0");
    });

    it("should revert if seller is zero address", async function () {
      const { escrow, buyer, deadline, taskHash } = await loadFixture(deployFixture);

      await expect(
        escrow.connect(buyer).createEscrow(ethers.ZeroAddress, toUSDC(100), taskHash, deadline)
      ).to.be.revertedWith("Seller cannot be zero address");
    });

    it("should revert if seller equals buyer", async function () {
      const { escrow, buyer, deadline, taskHash } = await loadFixture(deployFixture);

      await expect(
        escrow.connect(buyer).createEscrow(buyer.address, toUSDC(100), taskHash, deadline)
      ).to.be.revertedWith("Seller cannot be buyer");
    });

    it("should revert if deadline is in the past", async function () {
      const { escrow, buyer, seller, taskHash } = await loadFixture(deployFixture);
      const pastDeadline = (await time.latest()) - 1;

      await expect(
        escrow.connect(buyer).createEscrow(seller.address, toUSDC(100), taskHash, pastDeadline)
      ).to.be.revertedWith("Deadline must be in the future");
    });
  });

  // ============================================
  // submitResult
  // ============================================

  describe("submitResult", function () {
    it("should allow seller to submit result", async function () {
      const { escrow, seller } = await loadFixture(fundedFixture);
      const resultHash = ethers.keccak256(ethers.toUtf8Bytes("result"));

      await expect(escrow.connect(seller).submitResult(0, resultHash))
        .to.emit(escrow, "ResultSubmitted")
        .withArgs(0, resultHash);

      const data = await escrow.getEscrow(0);
      expect(data.status).to.equal(2); // ResultSubmitted
      expect(data.resultHash).to.equal(resultHash);
    });

    it("should revert if caller is not seller", async function () {
      const { escrow, buyer } = await loadFixture(fundedFixture);
      const resultHash = ethers.keccak256(ethers.toUtf8Bytes("result"));

      await expect(
        escrow.connect(buyer).submitResult(0, resultHash)
      ).to.be.revertedWith("Only seller can submit");
    });

    it("should revert if escrow is not Funded", async function () {
      const { escrow, seller } = await loadFixture(submittedFixture);
      const resultHash = ethers.keccak256(ethers.toUtf8Bytes("result2"));

      await expect(
        escrow.connect(seller).submitResult(0, resultHash)
      ).to.be.revertedWith("Escrow not in Funded status");
    });

    it("should revert if resultHash is empty", async function () {
      const { escrow, seller } = await loadFixture(fundedFixture);

      await expect(
        escrow.connect(seller).submitResult(0, ethers.ZeroHash)
      ).to.be.revertedWith("Result hash cannot be empty");
    });

    it("should revert for non-existent escrowId", async function () {
      const { escrow, seller } = await loadFixture(fundedFixture);
      const resultHash = ethers.keccak256(ethers.toUtf8Bytes("result"));

      await expect(
        escrow.connect(seller).submitResult(999, resultHash)
      ).to.be.revertedWith("Escrow does not exist");
    });
  });

  // ============================================
  // approveAndRelease
  // ============================================

  describe("approveAndRelease", function () {
    it("should release funds to seller with 0.5% fee deducted", async function () {
      const { escrow, usdc, buyer, seller, owner } = await loadFixture(submittedFixture);

      const sellerBefore = await usdc.balanceOf(seller.address);
      const ownerBefore = await usdc.balanceOf(owner.address);

      // 100 USDC, fee = 0.5% = 0.5 USDC
      const expectedFee = toUSDC(100) * 50n / 10000n; // 500000 = 0.5 USDC
      const expectedSeller = toUSDC(100) - expectedFee;

      await expect(escrow.connect(buyer).approveAndRelease(0))
        .to.emit(escrow, "EscrowReleased")
        .withArgs(0, expectedSeller, expectedFee);

      expect(await usdc.balanceOf(seller.address)).to.equal(sellerBefore + expectedSeller);
      expect(await usdc.balanceOf(owner.address)).to.equal(ownerBefore + expectedFee);

      const data = await escrow.getEscrow(0);
      expect(data.status).to.equal(5); // Released
    });

    it("should have correct fee calculation: (amount * 50) / 10000", async function () {
      // 1 USDC = 1000000. fee = 1000000 * 50 / 10000 = 5000 = 0.005 USDC
      const { escrow, usdc, buyer, seller, owner, deadline, taskHash } = await loadFixture(deployFixture);

      await escrow.connect(buyer).createEscrow(seller.address, toUSDC(1), taskHash, deadline);
      const resultHash = ethers.keccak256(ethers.toUtf8Bytes("r"));
      await escrow.connect(seller).submitResult(0, resultHash);

      const ownerBefore = await usdc.balanceOf(owner.address);
      await escrow.connect(buyer).approveAndRelease(0);
      const ownerAfter = await usdc.balanceOf(owner.address);

      expect(ownerAfter - ownerBefore).to.equal(5000n); // 0.005 USDC
    });

    it("should revert if caller is not buyer", async function () {
      const { escrow, seller } = await loadFixture(submittedFixture);

      await expect(
        escrow.connect(seller).approveAndRelease(0)
      ).to.be.revertedWith("Only buyer can approve");
    });

    it("should revert if status is not ResultSubmitted", async function () {
      const { escrow, buyer } = await loadFixture(fundedFixture);

      await expect(
        escrow.connect(buyer).approveAndRelease(0)
      ).to.be.revertedWith("Escrow not in ResultSubmitted status");
    });

    it("should prevent double release", async function () {
      const { escrow, buyer } = await loadFixture(submittedFixture);

      await escrow.connect(buyer).approveAndRelease(0);

      await expect(
        escrow.connect(buyer).approveAndRelease(0)
      ).to.be.revertedWith("Escrow not in ResultSubmitted status");
    });
  });

  // ============================================
  // dispute
  // ============================================

  describe("dispute", function () {
    it("should allow buyer to dispute a Funded escrow", async function () {
      const { escrow, buyer } = await loadFixture(fundedFixture);

      await expect(escrow.connect(buyer).dispute(0, "No delivery"))
        .to.emit(escrow, "DisputeRaised")
        .withArgs(0, buyer.address, "No delivery");

      const data = await escrow.getEscrow(0);
      expect(data.status).to.equal(4); // Disputed
      expect(data.disputeReason).to.equal("No delivery");
    });

    it("should allow seller to dispute a ResultSubmitted escrow", async function () {
      const { escrow, seller } = await loadFixture(submittedFixture);

      await expect(escrow.connect(seller).dispute(0, "Buyer not responding"))
        .to.emit(escrow, "DisputeRaised")
        .withArgs(0, seller.address, "Buyer not responding");

      const data = await escrow.getEscrow(0);
      expect(data.status).to.equal(4); // Disputed
    });

    it("should allow buyer to dispute a ResultSubmitted escrow", async function () {
      const { escrow, buyer } = await loadFixture(submittedFixture);

      await escrow.connect(buyer).dispute(0, "Quality issue");
      const data = await escrow.getEscrow(0);
      expect(data.status).to.equal(4);
    });

    it("should revert if caller is neither buyer nor seller", async function () {
      const { escrow, other } = await loadFixture(fundedFixture);

      await expect(
        escrow.connect(other).dispute(0, "reason")
      ).to.be.revertedWith("Only buyer or seller can dispute");
    });

    it("should revert if status is Released", async function () {
      const { escrow, buyer } = await loadFixture(submittedFixture);
      await escrow.connect(buyer).approveAndRelease(0);

      await expect(
        escrow.connect(buyer).dispute(0, "too late")
      ).to.be.revertedWith("Cannot dispute in current status");
    });
  });

  // ============================================
  // refund
  // ============================================

  describe("refund", function () {
    it("should refund buyer after deadline passes", async function () {
      const { escrow, usdc, buyer, other } = await loadFixture(fundedFixture);

      const buyerBefore = await usdc.balanceOf(buyer.address);

      // 시간을 deadline 이후로 이동
      await time.increase(3601);

      // 누구나 호출 가능
      await expect(escrow.connect(other).refund(0))
        .to.emit(escrow, "EscrowRefunded")
        .withArgs(0, toUSDC(100));

      expect(await usdc.balanceOf(buyer.address)).to.equal(buyerBefore + toUSDC(100));

      const data = await escrow.getEscrow(0);
      expect(data.status).to.equal(6); // Refunded
    });

    it("should revert if deadline has not passed", async function () {
      const { escrow, buyer } = await loadFixture(fundedFixture);

      await expect(
        escrow.connect(buyer).refund(0)
      ).to.be.revertedWith("Deadline not yet passed");
    });

    it("should revert if status is not Funded", async function () {
      const { escrow, buyer } = await loadFixture(submittedFixture);

      await time.increase(3601);

      await expect(
        escrow.connect(buyer).refund(0)
      ).to.be.revertedWith("Escrow not in Funded status");
    });
  });

  // ============================================
  // resolveDispute
  // ============================================

  describe("resolveDispute", function () {
    async function disputedFixture() {
      const base = await loadFixture(submittedFixture);
      const { escrow, buyer } = base;
      await escrow.connect(buyer).dispute(0, "Quality issue");
      return base;
    }

    it("should split funds 100% to buyer", async function () {
      const { escrow, usdc, buyer, seller, owner } = await loadFixture(disputedFixture);

      const buyerBefore = await usdc.balanceOf(buyer.address);
      const fee = toUSDC(100) * 50n / 10000n;
      const distributable = toUSDC(100) - fee;

      await escrow.connect(owner).resolveDispute(0, 100);

      expect(await usdc.balanceOf(buyer.address)).to.equal(buyerBefore + distributable);

      const data = await escrow.getEscrow(0);
      expect(data.status).to.equal(7); // Resolved
    });

    it("should split funds 100% to seller", async function () {
      const { escrow, usdc, seller, owner } = await loadFixture(disputedFixture);

      const sellerBefore = await usdc.balanceOf(seller.address);
      const fee = toUSDC(100) * 50n / 10000n;
      const distributable = toUSDC(100) - fee;

      await escrow.connect(owner).resolveDispute(0, 0);

      expect(await usdc.balanceOf(seller.address)).to.equal(sellerBefore + distributable);
    });

    it("should split funds 60/40 (buyer/seller)", async function () {
      const { escrow, usdc, buyer, seller, owner } = await loadFixture(disputedFixture);

      const buyerBefore = await usdc.balanceOf(buyer.address);
      const sellerBefore = await usdc.balanceOf(seller.address);
      const ownerBefore = await usdc.balanceOf(owner.address);

      const fee = toUSDC(100) * 50n / 10000n;
      const distributable = toUSDC(100) - fee;
      const expectedBuyer = (distributable * 60n) / 100n;
      const expectedSeller = distributable - expectedBuyer;

      await expect(escrow.connect(owner).resolveDispute(0, 60))
        .to.emit(escrow, "DisputeResolved")
        .withArgs(0, expectedBuyer, expectedSeller);

      expect(await usdc.balanceOf(buyer.address)).to.equal(buyerBefore + expectedBuyer);
      expect(await usdc.balanceOf(seller.address)).to.equal(sellerBefore + expectedSeller);
      expect(await usdc.balanceOf(owner.address)).to.equal(ownerBefore + fee);
    });

    it("should revert if caller is not owner", async function () {
      const { escrow, buyer } = await loadFixture(disputedFixture);

      await expect(
        escrow.connect(buyer).resolveDispute(0, 50)
      ).to.be.revertedWithCustomError(escrow, "OwnableUnauthorizedAccount");
    });

    it("should revert if status is not Disputed", async function () {
      const { escrow, owner } = await loadFixture(fundedFixture);

      await expect(
        escrow.connect(owner).resolveDispute(0, 50)
      ).to.be.revertedWith("Escrow not in Disputed status");
    });

    it("should revert if buyerPercent > 100", async function () {
      const { escrow, owner } = await loadFixture(disputedFixture);

      await expect(
        escrow.connect(owner).resolveDispute(0, 101)
      ).to.be.revertedWith("Buyer percent must be 0-100");
    });
  });

  // ============================================
  // Happy Path (Full Flow)
  // ============================================

  describe("Happy Path: create → submit → approve → release", function () {
    it("should complete full escrow lifecycle", async function () {
      const { escrow, usdc, buyer, seller, owner, deadline, taskHash } = await loadFixture(deployFixture);

      // 1. Create
      await escrow.connect(buyer).createEscrow(seller.address, toUSDC(100), taskHash, deadline);
      expect((await escrow.getEscrow(0)).status).to.equal(1);

      // 2. Submit
      const resultHash = ethers.keccak256(ethers.toUtf8Bytes("result"));
      await escrow.connect(seller).submitResult(0, resultHash);
      expect((await escrow.getEscrow(0)).status).to.equal(2);

      // 3. Approve & Release
      const sellerBefore = await usdc.balanceOf(seller.address);
      await escrow.connect(buyer).approveAndRelease(0);
      expect((await escrow.getEscrow(0)).status).to.equal(5);

      // 4. Verify amounts
      const fee = toUSDC(100) * 50n / 10000n;
      expect(await usdc.balanceOf(seller.address)).to.equal(sellerBefore + toUSDC(100) - fee);
      expect(await usdc.balanceOf(owner.address)).to.equal(fee);
      expect(await usdc.balanceOf(await escrow.getAddress())).to.equal(0n);
    });
  });

  // ============================================
  // Timeout Path
  // ============================================

  describe("Timeout Path: create → deadline passes → refund", function () {
    it("should refund buyer after timeout", async function () {
      const { escrow, usdc, buyer, seller, other, deadline, taskHash } = await loadFixture(deployFixture);

      await escrow.connect(buyer).createEscrow(seller.address, toUSDC(50), taskHash, deadline);
      const buyerBefore = await usdc.balanceOf(buyer.address);

      await time.increase(3601);

      await escrow.connect(other).refund(0);

      expect(await usdc.balanceOf(buyer.address)).to.equal(buyerBefore + toUSDC(50));
      expect((await escrow.getEscrow(0)).status).to.equal(6);
    });
  });

  // ============================================
  // Dispute Path
  // ============================================

  describe("Dispute Path: create → submit → dispute → resolve", function () {
    it("should resolve dispute with proportional split", async function () {
      const { escrow, usdc, buyer, seller, owner, deadline, taskHash } = await loadFixture(deployFixture);

      await escrow.connect(buyer).createEscrow(seller.address, toUSDC(200), taskHash, deadline);

      const resultHash = ethers.keccak256(ethers.toUtf8Bytes("partial result"));
      await escrow.connect(seller).submitResult(0, resultHash);

      await escrow.connect(buyer).dispute(0, "Incomplete work");

      const buyerBefore = await usdc.balanceOf(buyer.address);
      const sellerBefore = await usdc.balanceOf(seller.address);

      // 70% buyer, 30% seller
      await escrow.connect(owner).resolveDispute(0, 70);

      const fee = toUSDC(200) * 50n / 10000n; // 1 USDC
      const distributable = toUSDC(200) - fee;
      const buyerAmount = (distributable * 70n) / 100n;
      const sellerAmount = distributable - buyerAmount;

      expect(await usdc.balanceOf(buyer.address)).to.equal(buyerBefore + buyerAmount);
      expect(await usdc.balanceOf(seller.address)).to.equal(sellerBefore + sellerAmount);
      expect((await escrow.getEscrow(0)).status).to.equal(7);
    });
  });

  // ============================================
  // View Functions
  // ============================================

  describe("View functions", function () {
    it("getEscrow should revert for non-existent ID", async function () {
      const { escrow } = await loadFixture(deployFixture);

      await expect(escrow.getEscrow(0)).to.be.revertedWith("Escrow does not exist");
      await expect(escrow.getEscrow(999)).to.be.revertedWith("Escrow does not exist");
    });

    it("getEscrowCount should return 0 initially", async function () {
      const { escrow } = await loadFixture(deployFixture);
      expect(await escrow.getEscrowCount()).to.equal(0);
    });

    it("getFeeCollector should return owner initially", async function () {
      const { escrow, owner } = await loadFixture(deployFixture);
      expect(await escrow.getFeeCollector()).to.equal(owner.address);
    });
  });

  // ============================================
  // Admin
  // ============================================

  describe("setFeeCollector", function () {
    it("should allow owner to change feeCollector", async function () {
      const { escrow, owner, other } = await loadFixture(deployFixture);

      await escrow.connect(owner).setFeeCollector(other.address);
      expect(await escrow.getFeeCollector()).to.equal(other.address);
    });

    it("should revert if non-owner calls", async function () {
      const { escrow, buyer, other } = await loadFixture(deployFixture);

      await expect(
        escrow.connect(buyer).setFeeCollector(other.address)
      ).to.be.revertedWithCustomError(escrow, "OwnableUnauthorizedAccount");
    });

    it("should revert if zero address", async function () {
      const { escrow, owner } = await loadFixture(deployFixture);

      await expect(
        escrow.connect(owner).setFeeCollector(ethers.ZeroAddress)
      ).to.be.revertedWith("Invalid fee collector");
    });
  });
});
