import assert from "node:assert/strict";
import {
  isStagingReadOnlyEnv,
  isStagingPreviewHostname,
  isStagingReadOnlyClient,
} from "../src/lib/staging-guard.ts";

console.log("==================================================");
console.log("AGENDA LAB STAGING READ-ONLY GUARD TEST HARNESS");
console.log("==================================================\n");

// Test 1: Env detection
assert.equal(isStagingReadOnlyEnv({ VERCEL_ENV: "preview" }), true);
assert.equal(isStagingReadOnlyEnv({ NEXT_PUBLIC_VERCEL_ENV: "preview" }), true);
assert.equal(isStagingReadOnlyEnv({ NEXT_PUBLIC_STAGING_READ_ONLY: "true" }), true);
assert.equal(isStagingReadOnlyEnv({ VERCEL_ENV: "production" }), false);
assert.equal(isStagingReadOnlyEnv({ NEXT_PUBLIC_STAGING_READ_ONLY: "false" }), false);
console.log("[PASS] Test 1: isStagingReadOnlyEnv detects preview & explicit flags only");

// Test 2: Hostname detection
assert.equal(isStagingPreviewHostname("agendador-labs.vercel.app"), false);
assert.equal(
  isStagingPreviewHostname("agendador-labs-git-staging-devmagary.vercel.app"),
  true
);
assert.equal(isStagingPreviewHostname("localhost"), false);
assert.equal(isStagingPreviewHostname(""), false);
console.log("[PASS] Test 2: isStagingPreviewHostname protects production domain and flags previews");

// Test 3: Client detection including local E2E ?stagingPreview=1 flag
assert.equal(
  isStagingReadOnlyClient({}, { hostname: "agendador-labs.vercel.app", search: "?stagingPreview=1" }),
  false
);
assert.equal(
  isStagingReadOnlyClient({}, { hostname: "localhost", search: "?stagingPreview=1" }),
  true
);
assert.equal(
  isStagingReadOnlyClient({}, { hostname: "127.0.0.1", search: "?stagingPreview=1" }),
  true
);
assert.equal(
  isStagingReadOnlyClient({}, { hostname: "localhost", search: "" }),
  false
);
console.log("[PASS] Test 3: isStagingReadOnlyClient scopes ?stagingPreview=1 strictly to local hosts");

console.log("\nALL 3/3 STAGING GUARD TESTS PASSED.");
