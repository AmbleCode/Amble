#!/usr/bin/env npx zx
// Modified by Amble Contributors. See app/MODIFICATIONS.md.

/**
 * Phase 1: Foundation Tests
 *
 * Tests basic CLI functionality that doesn't require a daemon:
 * - amble --version outputs version
 * - amble --help shows commands
 */

import { $ } from "zx";

$.verbose = false;

console.log("📋 Phase 1: Foundation Tests\n");

// Test 1.1: --version outputs version
console.log("  Testing amble --version...");
const versionResult = await $`amble --version`.nothrow();
if (versionResult.exitCode !== 0) {
  console.error("  ❌ amble --version failed with exit code", versionResult.exitCode);
  console.error("     stderr:", versionResult.stderr);
  process.exit(1);
}
const versionOutput = versionResult.stdout.trim();
if (!versionOutput.match(/\d+\.\d+\.\d+/)) {
  console.error("  ❌ amble --version output does not contain version number");
  console.error("     output:", versionOutput);
  process.exit(1);
}
console.log("  ✅ amble --version outputs:", versionOutput);

// Test 1.2: --help shows commands
console.log("  Testing amble --help...");
const helpResult = await $`amble --help`.nothrow();
if (helpResult.exitCode !== 0) {
  console.error("  ❌ amble --help failed with exit code", helpResult.exitCode);
  console.error("     stderr:", helpResult.stderr);
  process.exit(1);
}
const helpOutput = helpResult.stdout;

// Check for expected sections in help output
const expectedTerms = ["agent", "daemon", "Usage", "Options", "Commands"];
const missingTerms = expectedTerms.filter((term) => !helpOutput.includes(term));
if (missingTerms.length > 0) {
  console.error("  ❌ amble --help missing expected terms:", missingTerms.join(", "));
  console.error("     output:", helpOutput);
  process.exit(1);
}
console.log("  ✅ amble --help shows commands");

console.log("\n✅ Phase 1: Foundation Tests PASSED");
