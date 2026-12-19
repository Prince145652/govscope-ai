import librarySpec from "@/generated/spec.json";
import { createOpenAI } from "@ai-sdk/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { streamText } from "ai";

import { isValidSnapshotAnalyzerTarget } from "@/lib/analyzer-cache";
import { requiredEnv } from "@/lib/env";
import { buildProposalAnalysisDossier } from "@/lib/governance-service";
import { resolveRequestedModel } from "@/lib/models";
import { buildAnalyzerInstructions, type AnalyzerFocus } from "@/lib/prompts";
import { classifyOpenUIGatewayError } from "@/lib/openui-errors";
import {
  buildSnapshotAnalysisDossier,
  isAllowedSnapshotSpaceId,
  SnapshotServiceError,
} from "@/lib/snapshot-service";

const { promptOptions, ...library } = librarySpec;

export const runtime = "nodejs";
export const maxDuration = 60;

const VALID_FOCUSES = new Set<AnalyzerFocus>([
  "comprehensive",
  "risk",
  "treasury",
  "voting",
]);

function formatStreamError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

export async function POST(req: Request) {
  let payload: {
    proposalId?: string;
    focus?: string;
    model?: unknown;
  };
  try {
    payload = (await req.json()) as typeof payload;
  } catch {
    return Response.json({ error: { message: "Invalid JSON body" } }, { status: 400 });
  }

  const proposalId = payload.proposalId?.trim();
  if (!proposalId) {
    return Response.json({ error: { message: "proposalId is required" } }, { status: 400 });
  }

  const isSnapshotRequest = proposalId.startsWith("snapshot:");
  let snapshotDossier: Awaited<ReturnType<typeof buildSnapshotAnalysisDossier>> = null;
  let demoDossier: ReturnType<typeof buildProposalAnalysisDossier> = null;

  if (isSnapshotRequest) {
    if (!isValidSnapshotAnalyzerTarget(proposalId)) {
      return Response.json(
        {
          error: {
            message:
              "Invalid Snapshot proposalId format. Expected snapshot:<64-character-hex>.",
          },
        },
        { status: 400 },
      );
    }
    try {
      snapshotDossier = await buildSnapshotAnalysisDossier(proposalId, req.signal);
    } catch (error) {
      const status = error instanceof SnapshotServiceError ? error.status : 502;
      return Response.json({ error: { message: formatStreamError(error) } }, { status });
    }
    if (!snapshotDossier) {
      return Response.json({ error: { message: "Snapshot proposal not found" } }, { status: 404 });
    }
    if (!isAllowedSnapshotSpaceId(snapshotDossier.proposal.spaceId)) {
      return Response.json(
        {
          error: {
            message:
              'Unsupported Snapshot space. Only "aavedao.eth" and "arbitrumfoundation.eth" are allowed.',
          },
        },
        { status: 400 },
      );
    }
  } else {
    demoDossier = buildProposalAnalysisDossier(proposalId);
    if (!demoDossier) {
      return Response.json({ error: { message: "Proposal not found" } }, { status: 404 });
    }
  }

  const model = resolveRequestedModel(payload.model);
  if (!model) {
    return Response.json(
      { error: { message: "model is not available in this agent" } },
      { status: 400 },
    );
  }

  const focus: AnalyzerFocus =
    payload.focus && VALID_FOCUSES.has(payload.focus as AnalyzerFocus)
      ? (payload.focus as AnalyzerFocus)
      : "comprehensive";

  let apiKey: string;
  try {
    apiKey = requiredEnv("THESYS_API_KEY");
  } catch (error) {
    const info = classifyOpenUIGatewayError(error);
    return Response.json({ error: info }, { status: 500 });
  }

  const openai = createOpenAI({ baseURL: "https://api.thesys.dev/v1", apiKey });

  const promptLines = snapshotDossier
    ? [
        `Analyze LIVE SNAPSHOT proposal "${snapshotDossier.proposal.title}" in ${snapshotDossier.proposal.spaceName} (${snapshotDossier.proposal.spaceId}) using a ${focus} governance lens.`,
        "Use ONLY the authoritative LIVE SNAPSHOT dossier JSON below (including bodyExcerpt and bodyTruncated). Never infer Passed/Rejected from closed state, never flatten weighted or multi-choice votes, never label Snapshot voters as delegates, never interpret missing or truncated evidence as zero risk, and never invent treasury balances.",
        "",
        JSON.stringify(
          {
            isDemoData: snapshotDossier.isDemoData,
            source: snapshotDossier.source,
            proposal: { ...snapshotDossier.proposal, body: undefined },
            bodyExcerpt: snapshotDossier.bodyExcerpt,
            bodyTruncated: snapshotDossier.bodyTruncated,
            topVotes: snapshotDossier.topVotes,
          },
          null,
          2,
        ),
      ]
    : [
        `Analyze AetherDAO proposal ${demoDossier!.proposal.code} ("${demoDossier!.proposal.title}") using a ${focus} governance lens.`,
        "Use ONLY the authoritative DEMO DATA dossier JSON below—do not invent numbers or claims.",
        "",
        JSON.stringify(demoDossier, null, 2),
      ];

  const result = streamText({
    model: openai.chat(model),
    system: generateSystemPrompt({
      cloud: true,
      library,
      promptOptions,
      instructions: buildAnalyzerInstructions(focus, { isLiveSnapshot: Boolean(snapshotDossier) }),
    }),
    prompt: promptLines.join("\n"),
    maxRetries: 0,
    reasoning: "low",
    abortSignal: req.signal,
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const writeEvent = (
        event:
          | { type: "delta"; text: string }
          | {
              type: "error";
              message: string;
              errorType?: string;
              code?: string | number;
              status?: number;
              retryable?: boolean;
              remediationUrl?: string;
              remediationLabel?: string;
            },
      ) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      try {
        for await (const part of result.stream) {
          if (part.type === "text-delta") {
            writeEvent({ type: "delta", text: part.text });
          } else if (part.type === "error") {
            const info = classifyOpenUIGatewayError(part.error);
            writeEvent({ type: "error", ...info });
          }
        }
      } catch (error) {
        const info = classifyOpenUIGatewayError(error);
        writeEvent({ type: "error", ...info });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
