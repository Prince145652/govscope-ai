import {
  fetchSnapshotProposalDetail,
  fetchSnapshotProposals,
  isAllowedSnapshotSpaceId,
  SnapshotServiceError,
} from "@/lib/snapshot-service";
import { NextResponse } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";

const proposalsParamsSchema = z.object({
  action: z.literal("proposals"),
  space: z.string().trim().min(1).max(100).default("aavedao.eth"),
  state: z.enum(["all", "pending", "active", "closed"]).default("all"),
  first: z.coerce.number().int().min(1).max(25).default(12),
  skip: z.coerce.number().int().min(0).max(200).default(0),
});

const proposalDetailParamsSchema = z.object({
  action: z.literal("proposal"),
  id: z.string().trim().min(1).max(140),
  votesFirst: z.coerce.number().int().min(1).max(30).default(15),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const rawAction = url.searchParams.get("action") ?? "proposals";

  if (rawAction === "proposals") {
    const parsed = proposalsParamsSchema.safeParse({
      action: rawAction,
      space: url.searchParams.get("space") ?? "aavedao.eth",
      state: url.searchParams.get("state") ?? "all",
      first: url.searchParams.get("first") ?? 12,
      skip: url.searchParams.get("skip") ?? 0,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: { message: "Invalid Snapshot proposals query parameters." } },
        { status: 400 },
      );
    }
    if (!isAllowedSnapshotSpaceId(parsed.data.space)) {
      return NextResponse.json(
        {
          error: {
            message:
              'Unsupported Snapshot space. Only "aavedao.eth" and "arbitrumfoundation.eth" are allowed.',
          },
        },
        { status: 400 },
      );
    }

    try {
      const page = await fetchSnapshotProposals({
        space: parsed.data.space.trim().toLowerCase(),
        state: parsed.data.state,
        first: parsed.data.first,
        skip: parsed.data.skip,
        signal: req.signal,
      });
      return NextResponse.json(page);
    } catch (err) {
      if (err instanceof SnapshotServiceError) {
        return NextResponse.json({ error: { message: err.message } }, { status: err.status });
      }
      return NextResponse.json(
        { error: { message: "Unexpected Snapshot query failure." } },
        { status: 502 },
      );
    }
  }

  if (rawAction === "proposal") {
    const parsed = proposalDetailParamsSchema.safeParse({
      action: rawAction,
      id: url.searchParams.get("id") ?? "",
      votesFirst: url.searchParams.get("votesFirst") ?? 15,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: { message: "Invalid Snapshot proposal detail query parameters." } },
        { status: 400 },
      );
    }

    try {
      const detail = await fetchSnapshotProposalDetail({
        proposalId: parsed.data.id,
        votesFirst: parsed.data.votesFirst,
        signal: req.signal,
      });
      if (!detail) {
        return NextResponse.json(
          { error: { message: "Snapshot proposal not found." } },
          { status: 404 },
        );
      }
      if (!isAllowedSnapshotSpaceId(detail.proposal.spaceId)) {
        return NextResponse.json(
          {
            error: {
              message:
                'Unsupported Snapshot space. Only "aavedao.eth" and "arbitrumfoundation.eth" are allowed.',
            },
          },
          { status: 400 },
        );
      }
      return NextResponse.json(detail);
    } catch (err) {
      if (err instanceof SnapshotServiceError) {
        return NextResponse.json({ error: { message: err.message } }, { status: err.status });
      }
      return NextResponse.json(
        { error: { message: "Unexpected Snapshot query failure." } },
        { status: 502 },
      );
    }
  }

  return NextResponse.json(
    { error: { message: "Unsupported Snapshot action parameter." } },
    { status: 400 },
  );
}
