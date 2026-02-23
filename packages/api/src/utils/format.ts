/**
 * Format utilities — BigInt serialization, USDC formatting
 */

import { USDC_DECIMALS } from "../../../../shared/constants/index.js";

const ZERO_BYTES32 = "0x" + "0".repeat(64);

/**
 * Convert raw USDC amount (6 decimals) to human-readable string
 * @example formatUsdc(10000000n) => "10.00"
 */
export function formatUsdc(raw: bigint): string {
  const divisor = 10n ** BigInt(USDC_DECIMALS);
  const whole = raw / divisor;
  const fraction = raw % divisor;
  const fractionStr = fraction.toString().padStart(USDC_DECIMALS, "0");
  // Trim trailing zeros but keep at least 2 decimal places
  const trimmed = fractionStr.replace(/0+$/, "").padEnd(2, "0");
  return `${whole}.${trimmed}`;
}

/**
 * Parse human-readable USDC amount to raw (6 decimals)
 * @example parseUsdc("10.00") => 10000000n
 */
export function parseUsdc(amount: string): bigint {
  // Strip leading $ if present
  const cleaned = amount.replace(/^\$/, "").trim();
  const [whole, fraction = ""] = cleaned.split(".");
  const paddedFraction = fraction.padEnd(USDC_DECIMALS, "0").slice(0, USDC_DECIMALS);
  return BigInt(whole) * 10n ** BigInt(USDC_DECIMALS) + BigInt(paddedFraction);
}

/**
 * Convert bytes32 to hex string, returning null for zero hash
 */
export function formatBytes32(value: string): string | null {
  if (value === ZERO_BYTES32) return null;
  return value;
}

/**
 * Safely serialize objects containing BigInt values to JSON.
 * Replaces BigInt with string representation.
 */
export function safeJsonStringify(obj: unknown): string {
  return JSON.stringify(obj, (_key, value) =>
    typeof value === "bigint" ? value.toString() : value
  );
}

/**
 * Calculate fee for a given escrow amount
 */
export function calculateFee(amountRaw: bigint): bigint {
  return (amountRaw * 50n) / 10000n; // 0.5% — matches contract _calculateFee
}
