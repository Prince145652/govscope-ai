import assert from "node:assert/strict";
import test from "node:test";
import { OpenUIApiError } from "@openuidev/server";
import {
  classifyOpenUIGatewayError,
  formatOpenUIGatewayError,
  isSafeThesysConsoleUrl,
} from "@/lib/openui-errors";

test("classifyOpenUIGatewayError handles missing THESYS_API_KEY errors from env and OpenUIClient", () => {
  const fromEnv = classifyOpenUIGatewayError(new Error("Missing required env var: THESYS_API_KEY"));
  assert.equal(fromEnv.message, "Missing required env var: THESYS_API_KEY");
  assert.equal(fromEnv.errorType, "missing_api_key");
  assert.equal(fromEnv.retryable, false);
  assert.equal(fromEnv.remediationUrl, "https://console.thesys.dev/keys/create?from=agent");

  const fromClient = classifyOpenUIGatewayError(
    new OpenUIApiError("Set THESYS_API_KEY, or pass apiKey to new OpenUIClient()", "missing_api_key"),
  );
  assert.equal(fromClient.message, "Set THESYS_API_KEY, or pass apiKey to new OpenUIClient()");
  assert.equal(fromClient.errorType, "missing_api_key");
  assert.equal(fromClient.retryable, false);
  assert.equal(fromClient.remediationUrl, "https://console.thesys.dev/keys/create?from=agent");
});

test("classifyOpenUIGatewayError prioritizes nested data.error and responseBody refusal types over generic outer types", () => {
  const nestedOverOuter = classifyOpenUIGatewayError({
    statusCode: 429,
    type: "api_call_error",
    errorType: "error",
    message: "Generic outer APICallError wrapper",
    data: {
      error: {
        type: "error",
        error_type: "promotion_blocked",
        message: "Free model quota exhausted; resets at 12:00 UTC.",
        code: 429,
      },
    },
  });
  assert.equal(nestedOverOuter.message, "Free model quota exhausted; resets at 12:00 UTC.");
  assert.equal(nestedOverOuter.errorType, "promotion_blocked");
  assert.equal(nestedOverOuter.retryable, false);
  assert.equal(nestedOverOuter.remediationUrl, "https://console.thesys.dev/byok/add?from=agent");

  const responseBodyOverOuter = classifyOpenUIGatewayError({
    statusCode: 429,
    type: "error",
    responseBody: JSON.stringify({
      error: {
        type: "limit_exceeded",
        message: "Organization spend limit reached.",
        code: 429,
      },
    }),
  });
  assert.equal(responseBodyOverOuter.message, "Organization spend limit reached.");
  assert.equal(responseBodyOverOuter.errorType, "limit_exceeded");
  assert.equal(responseBodyOverOuter.retryable, false);
  assert.equal(responseBodyOverOuter.remediationUrl, "https://console.thesys.dev/credits");
});

test("classifyOpenUIGatewayError maps documented Gateway refusal types to exact skill remediation URLs", () => {
  const planLimit = classifyOpenUIGatewayError({
    statusCode: 429,
    data: { error: { type: "limit_exceeded", message: "Plan API call limit exceeded until 00:00 UTC.", code: 429 } },
  });
  assert.equal(planLimit.retryable, false);
  assert.equal(planLimit.remediationUrl, "https://console.thesys.dev/plans");

  const spendLimit = classifyOpenUIGatewayError({
    statusCode: 429,
    data: { error: { type: "limit_exceeded", message: "Organization spend limit exceeded.", code: 429 } },
  });
  assert.equal(spendLimit.retryable, false);
  assert.equal(spendLimit.remediationUrl, "https://console.thesys.dev/credits");

  const genericLimit = classifyOpenUIGatewayError({
    statusCode: 429,
    data: { error: { type: "limit_exceeded", message: "Rate window reached until 01:00 UTC.", code: 429 } },
  });
  assert.equal(genericLimit.retryable, false);
  assert.equal(genericLimit.remediationUrl, "https://console.thesys.dev/limits");

  const promotionBlocked = classifyOpenUIGatewayError({
    statusCode: 429,
    type: "error",
    error_type: "promotion_blocked",
    message: "Free model quota exhausted; resets at 12:00 UTC.",
  });
  assert.equal(promotionBlocked.retryable, false);
  assert.equal(promotionBlocked.remediationUrl, "https://console.thesys.dev/byok/add?from=agent");

  for (const type of ["insufficient_balance", "org_blocked"]) {
    const info = classifyOpenUIGatewayError({ statusCode: 429, type, message: `Refusal: ${type}` });
    assert.equal(info.retryable, false);
    assert.equal(info.remediationUrl, "https://console.thesys.dev/credits/add?from=agent");
  }

  for (const type of ["org_inactive", "enrollment_incomplete"]) {
    const info = classifyOpenUIGatewayError({ statusCode: 429, type, message: `Billing paused: ${type}` });
    assert.equal(info.retryable, false);
    assert.equal(info.remediationUrl, "https://console.thesys.dev/credits");
  }

  for (const type of ["invalid_api_key", "authentication_error", "permission_error"]) {
    const info = classifyOpenUIGatewayError({ statusCode: 401, type, message: `Auth failed: ${type}` });
    assert.equal(info.retryable, false);
    assert.equal(info.remediationUrl, "https://console.thesys.dev/keys/create?from=agent");
  }
});

test("classifyOpenUIGatewayError differentiates BYOK, transient 5xx, and omits undocumented Console URLs", () => {
  const rejected = classifyOpenUIGatewayError({
    type: "byok_key_rejected",
    message: "Upstream provider rejected your BYOK key.",
  });
  assert.equal(rejected.retryable, false);
  assert.equal(rejected.remediationUrl, "https://console.thesys.dev/byok/add?from=agent");

  for (const type of ["byok_no_credit", "byok_access_denied"]) {
    const info = classifyOpenUIGatewayError({ type, message: `BYOK provider error: ${type}` });
    assert.equal(info.retryable, false);
    assert.equal(info.remediationUrl, undefined);
  }

  for (const type of ["byok_rate_limited", "byok_provider_unavailable", "internal_server_error", "api_error"]) {
    const info = classifyOpenUIGatewayError({ type, message: `Transient: ${type}` });
    assert.equal(info.retryable, true);
    assert.equal(info.remediationUrl, undefined);
  }

  const server503 = classifyOpenUIGatewayError({ statusCode: 503, message: "Gateway temporarily unavailable" });
  assert.equal(server503.retryable, true);
  assert.equal(server503.remediationUrl, undefined);
});

test("classifyOpenUIGatewayError handles legacy ERR_* codes, malformed JSON, and unknown errors", () => {
  const freeLegacy = classifyOpenUIGatewayError({
    statusCode: 429,
    responseBody: JSON.stringify({
      error: { message: "ERR_FREE_MODEL_LIMIT reached", code: "ERR_FREE_MODEL_LIMIT" },
    }),
  });
  assert.equal(freeLegacy.message, "ERR_FREE_MODEL_LIMIT reached");
  assert.equal(freeLegacy.errorType, "ERR_FREE_MODEL_LIMIT");
  assert.equal(freeLegacy.retryable, false);
  assert.equal(freeLegacy.remediationUrl, undefined);

  const quotaLegacy = classifyOpenUIGatewayError(new Error("ERR_QUOTA_EXCEEDED: monthly quota hit"));
  assert.equal(quotaLegacy.retryable, false);
  assert.equal(quotaLegacy.remediationUrl, "https://console.thesys.dev/plans");

  const billingLegacy = classifyOpenUIGatewayError(new Error("ERR_BILLING_THRESHOLD_EXCEEDED"));
  assert.equal(billingLegacy.retryable, false);
  assert.equal(billingLegacy.remediationUrl, "https://console.thesys.dev/credits");

  const malformed429 = classifyOpenUIGatewayError({
    statusCode: 429,
    responseBody: "{not-valid-json",
    message: "Too many requests",
  });
  assert.equal(malformed429.message, "Too many requests");
  assert.equal(malformed429.retryable, false);
  assert.equal(malformed429.remediationUrl, undefined);

  const generic400 = classifyOpenUIGatewayError({ statusCode: 400, message: "Invalid model setting" });
  assert.equal(generic400.retryable, false);

  const unknownTransient = classifyOpenUIGatewayError(new Error("Socket hang up"));
  assert.equal(unknownTransient.message, "Socket hang up");
  assert.equal(unknownTransient.retryable, true);
  assert.equal(unknownTransient.remediationUrl, undefined);

  const nullErr = classifyOpenUIGatewayError(null);
  assert.equal(nullErr.message, "Unknown OpenUI Gateway error.");
  assert.equal(nullErr.retryable, true);
});

test("classifyOpenUIGatewayError keeps transient errors mentioning credits, billing, or quota retryable without a refusal type or non-retryable status", () => {
  const transientCreditMsg = classifyOpenUIGatewayError(
    new Error("Temporary upstream timeout while checking credit ledger"),
  );
  assert.equal(transientCreditMsg.message, "Temporary upstream timeout while checking credit ledger");
  assert.equal(transientCreditMsg.retryable, true);
  assert.equal(transientCreditMsg.remediationUrl, undefined);

  const transientBillingMsg = classifyOpenUIGatewayError({
    statusCode: 503,
    message: "Billing gateway temporarily unavailable, please try again",
  });
  assert.equal(transientBillingMsg.retryable, true);
  assert.equal(transientBillingMsg.remediationUrl, undefined);

  const transientQuotaMsg = classifyOpenUIGatewayError(
    new Error("Transient network reset reading quota metadata"),
  );
  assert.equal(transientQuotaMsg.retryable, true);
  assert.equal(transientQuotaMsg.remediationUrl, undefined);

  const invalidKeyMsg = classifyOpenUIGatewayError(
    new Error("Incorrect API key provided for OpenUI Gateway"),
  );
  assert.equal(invalidKeyMsg.retryable, false);
});

test("formatOpenUIGatewayError preserves message verbatim and appends remediation link when present", () => {
  const formatted = formatOpenUIGatewayError({
    statusCode: 429,
    type: "insufficient_balance",
    message: "Insufficient balance to run paid model.",
  });
  assert.equal(
    formatted,
    "Insufficient balance to run paid model. (Add Gateway Credits: https://console.thesys.dev/credits/add?from=agent)",
  );

  assert.equal(formatOpenUIGatewayError(new Error("Temporary stream drop")), "Temporary stream drop");
});

test("isSafeThesysConsoleUrl allows only default-port HTTPS console.thesys.dev URLs without credentials", () => {
  assert.equal(isSafeThesysConsoleUrl("https://console.thesys.dev/credits/add?from=agent"), true);
  assert.equal(isSafeThesysConsoleUrl("http://console.thesys.dev/credits"), false);
  assert.equal(isSafeThesysConsoleUrl("https://console.thesys.dev:8443/credits"), false);
  assert.equal(isSafeThesysConsoleUrl("https://user:pass@console.thesys.dev/credits"), false);
  assert.equal(isSafeThesysConsoleUrl("https://evil.example.com/credits"), false);
  assert.equal(isSafeThesysConsoleUrl("javascript:alert(1)"), false);
  assert.equal(isSafeThesysConsoleUrl(undefined), false);
});
