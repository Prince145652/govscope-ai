import { openui, userId } from "@/lib/openui";
import { classifyOpenUIGatewayError } from "@/lib/openui-errors";
import { NextResponse } from "next/server";

/**
 * Mints the short-lived fct_ token the browser uses for the storage plane.
 * The token binds its scope: storage calls are locked to its user_id/app_id.
 * For multi-user apps, derive user_id from your server-side auth session
 * here — never from the request body.
 */
export async function POST() {
  try {
    const { token, expires_at } = await openui.createFrontendToken({ userId });
    return NextResponse.json(
      { token, expires_at },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    const info = classifyOpenUIGatewayError(error);
    const status = info.status ?? (info.errorType === "missing_api_key" ? 500 : 502);
    console.error("[frontend-token] mint failed:", status, info.errorType ?? "unknown_error");
    return NextResponse.json(
      { error: info },
      { status, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
