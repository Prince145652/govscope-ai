export interface OpenUIGatewayErrorInfo {
  message: string;
  errorType?: string;
  code?: string | number;
  status?: number;
  retryable: boolean;
  remediationUrl?: string;
  remediationLabel?: string;
}

const BYOK_NO_RETRY_TYPES = new Set(["byok_no_credit", "byok_access_denied"]);
const BYOK_RETRY_TYPES = new Set(["byok_rate_limited", "byok_provider_unavailable"]);
const AUTH_ERROR_TYPES = new Set([
  "missing_api_key",
  "invalid_api_key",
  "authentication_error",
  "permission_error",
]);
const GENERIC_WRAPPER_TYPES = new Set(["error", "http_error", "api_call_error"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function tryParseJsonRecord(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function pickString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function pickSpecificType(value: unknown): string | undefined {
  const s = pickString(value);
  if (!s || GENERIC_WRAPPER_TYPES.has(s.toLowerCase())) return undefined;
  return s;
}

function pickRecordType(record: Record<string, unknown> | null): string | undefined {
  if (!record) return undefined;
  return (
    pickSpecificType(record.error_type) ??
    pickSpecificType(record.errorType) ??
    pickSpecificType(record.type)
  );
}

function pickCode(value: unknown): string | number | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return undefined;
}

function pickStatus(record: Record<string, unknown> | null): number | undefined {
  if (!record) return undefined;
  if (typeof record.statusCode === "number" && Number.isFinite(record.statusCode)) {
    return record.statusCode;
  }
  if (typeof record.status === "number" && Number.isFinite(record.status)) {
    return record.status;
  }
  return undefined;
}

function inferFromMessage(message: string, status?: number): string | undefined {
  if (message.includes("ERR_QUOTA_EXCEEDED")) return "ERR_QUOTA_EXCEEDED";
  if (message.includes("ERR_BILLING_THRESHOLD_EXCEEDED")) return "ERR_BILLING_THRESHOLD_EXCEEDED";
  if (message.includes("ERR_FREE_MODEL_LIMIT")) return "ERR_FREE_MODEL_LIMIT";
  if (
    message.includes("Missing required env var: THESYS_API_KEY") ||
    message.includes("Set THESYS_API_KEY")
  ) {
    return "missing_api_key";
  }
  if (status === 401 || status === 403) return "authentication_error";
  return undefined;
}

function looksNonRetryableConfigOrBillingMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("missing required env var:") ||
    lower.includes("set thesys_api_key") ||
    lower.includes("missing api key") ||
    lower.includes("invalid api key") ||
    lower.includes("incorrect api key") ||
    lower.includes("invalid configuration") ||
    lower.includes("insufficient_balance") ||
    lower.includes("promotion_blocked") ||
    lower.includes("limit_exceeded") ||
    lower.includes("org_blocked") ||
    lower.includes("org_inactive") ||
    lower.includes("enrollment_incomplete") ||
    lower.includes("invalid_api_key") ||
    lower.includes("authentication_error") ||
    lower.includes("permission_error") ||
    lower.includes("byok_key_rejected") ||
    lower.includes("byok_no_credit") ||
    lower.includes("byok_access_denied")
  );
}

function mapRemediation(
  errorType: string | undefined,
  code: string | number | undefined,
  status: number | undefined,
  message: string,
): Pick<OpenUIGatewayErrorInfo, "retryable" | "remediationUrl" | "remediationLabel"> {
  const normalized = (errorType || (typeof code === "string" ? code : "")).toLowerCase();
  const lowerMessage = message.toLowerCase();

  if (normalized === "limit_exceeded") {
    const isPlanLimit = lowerMessage.includes("plan") && !lowerMessage.includes("spend");
    const isSpendLimit = lowerMessage.includes("spend");
    return {
      retryable: false,
      remediationUrl: isPlanLimit
        ? "https://console.thesys.dev/plans"
        : isSpendLimit
          ? "https://console.thesys.dev/credits"
          : "https://console.thesys.dev/limits",
      remediationLabel: isPlanLimit
        ? "Review OpenUI Plan"
        : isSpendLimit
          ? "Raise Spend Limit in Credits"
          : "Check Gateway Limits",
    };
  }

  if (normalized === "err_quota_exceeded") {
    return {
      retryable: false,
      remediationUrl: "https://console.thesys.dev/plans",
      remediationLabel: "Review OpenUI Plan",
    };
  }

  if (normalized === "err_billing_threshold_exceeded") {
    return {
      retryable: false,
      remediationUrl: "https://console.thesys.dev/credits",
      remediationLabel: "Check Gateway Credits",
    };
  }

  if (normalized === "err_free_model_limit") {
    return { retryable: false };
  }

  if (normalized === "promotion_blocked") {
    return {
      retryable: false,
      remediationUrl: "https://console.thesys.dev/byok/add?from=agent",
      remediationLabel: "Add Provider Key (BYOK)",
    };
  }

  if (normalized === "insufficient_balance" || normalized === "org_blocked") {
    return {
      retryable: false,
      remediationUrl: "https://console.thesys.dev/credits/add?from=agent",
      remediationLabel: "Add Gateway Credits",
    };
  }

  if (normalized === "org_inactive" || normalized === "enrollment_incomplete") {
    return {
      retryable: false,
      remediationUrl: "https://console.thesys.dev/credits",
      remediationLabel: "Check OpenUI Billing",
    };
  }

  if (AUTH_ERROR_TYPES.has(normalized)) {
    return {
      retryable: false,
      remediationUrl: "https://console.thesys.dev/keys/create?from=agent",
      remediationLabel: "Create OpenUI Gateway Key",
    };
  }

  if (normalized === "byok_key_rejected") {
    return {
      retryable: false,
      remediationUrl: "https://console.thesys.dev/byok/add?from=agent",
      remediationLabel: "Update Provider Key (BYOK)",
    };
  }

  if (BYOK_NO_RETRY_TYPES.has(normalized)) {
    return { retryable: false };
  }

  if (BYOK_RETRY_TYPES.has(normalized)) {
    return { retryable: true };
  }

  if (
    normalized === "internal_server_error" ||
    normalized === "api_error" ||
    (status !== undefined && status >= 500)
  ) {
    return { retryable: true };
  }

  if (status !== undefined) {
    return { retryable: status === 408 || status >= 500 };
  }

  if (normalized === "invalid_input" || looksNonRetryableConfigOrBillingMessage(message)) {
    return { retryable: false };
  }

  return { retryable: true };
}

export function isSafeThesysConsoleUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "console.thesys.dev" &&
      parsed.port === "" &&
      parsed.username === "" &&
      parsed.password === ""
    );
  } catch {
    return false;
  }
}

export function classifyOpenUIGatewayError(error: unknown): OpenUIGatewayErrorInfo {
  const errRecord = isRecord(error) ? error : null;
  const directError = errRecord && isRecord(errRecord.error) ? errRecord.error : null;
  const causeRecord = errRecord && isRecord(errRecord.cause) ? errRecord.cause : null;

  const dataRecord =
    errRecord && isRecord(errRecord.data)
      ? errRecord.data
      : causeRecord && isRecord(causeRecord.data)
        ? causeRecord.data
        : null;
  const dataError = dataRecord && isRecord(dataRecord.error) ? dataRecord.error : dataRecord;

  const bodyRecord =
    (errRecord ? tryParseJsonRecord(errRecord.responseBody) : null) ??
    (causeRecord ? tryParseJsonRecord(causeRecord.responseBody) : null);
  const bodyError = bodyRecord && isRecord(bodyRecord.error) ? bodyRecord.error : bodyRecord;

  const status = pickStatus(errRecord) ?? pickStatus(causeRecord);

  const message =
    pickString(dataError?.message) ??
    pickString(bodyError?.message) ??
    pickString(directError?.message) ??
    (error instanceof Error && error.message.trim() ? error.message : undefined) ??
    pickString(errRecord?.message) ??
    pickString(causeRecord?.message) ??
    (typeof error === "string" && error.trim() ? error : undefined) ??
    (error == null ? "Unknown OpenUI Gateway error." : String(error));

  const code =
    pickCode(dataError?.code) ??
    pickCode(bodyError?.code) ??
    pickCode(directError?.code) ??
    pickCode(errRecord?.code) ??
    pickCode(causeRecord?.code) ??
    status;

  const errorType =
    pickRecordType(dataError) ??
    pickRecordType(bodyError) ??
    pickRecordType(directError) ??
    pickRecordType(errRecord) ??
    pickRecordType(causeRecord) ??
    inferFromMessage(message, status) ??
    (typeof code === "string" && !GENERIC_WRAPPER_TYPES.has(code.toLowerCase()) ? code : undefined);

  const remediation = mapRemediation(errorType, code, status, message);
  const safeRemediationUrl = isSafeThesysConsoleUrl(remediation.remediationUrl)
    ? remediation.remediationUrl
    : undefined;

  return {
    message,
    ...(errorType ? { errorType } : {}),
    ...(code !== undefined ? { code } : {}),
    ...(status !== undefined ? { status } : {}),
    retryable: remediation.retryable,
    ...(safeRemediationUrl ? { remediationUrl: safeRemediationUrl } : {}),
    ...(safeRemediationUrl && remediation.remediationLabel
      ? { remediationLabel: remediation.remediationLabel }
      : {}),
  };
}

export function formatOpenUIGatewayError(error: unknown): string {
  const info = classifyOpenUIGatewayError(error);
  if (!info.remediationUrl) return info.message;
  const label = info.remediationLabel ?? "Fix in Thesys Console";
  return `${info.message} (${label}: ${info.remediationUrl})`;
}
