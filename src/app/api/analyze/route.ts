import librarySpec from "@/generated/spec.json";
import { createOpenAI } from "@ai-sdk/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { streamText } from "ai";

import { requiredEnv } from "@/lib/env";
import { buildProposalAnalysisDossier } from "@/lib/governance-service";
import { resolveRequestedModel } from "@/lib/models";
import { buildAnalyzerInstructions, type AnalyzerFocus } from "@/lib/prompts";

const { promptOptions, ...library } = librarySpec;

export const runtime = "nodejs";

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

  const dossier = buildProposalAnalysisDossier(proposalId);
  if (!dossier) {
    return Response.json({ error: { message: "Proposal not found" } }, { status: 404 });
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
    return Response.json(
      { error: { message: formatStreamError(error) } },
      { status: 500 },
    );
  }

  const openai = createOpenAI({ baseURL: "https://api.thesys.dev/v1", apiKey });

  const result = streamText({
    model: openai.chat(model),
    system: generateSystemPrompt({
      cloud: true,
      library,
      promptOptions,
      instructions: buildAnalyzerInstructions(focus),
    }),
    prompt: [
      `Analyze AetherDAO proposal ${dossier.proposal.code} ("${dossier.proposal.title}") using a ${focus} governance lens.`,
      "Use ONLY the authoritative DEMO DATA dossier JSON below—do not invent numbers or claims.",
      "",
      JSON.stringify(dossier, null, 2),
    ].join("\n"),
    maxRetries: 0,
    reasoning: "low",
    abortSignal: req.signal,
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const writeEvent = (event: { type: "delta"; text: string } | { type: "error"; message: string }) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      try {
        for await (const part of result.stream) {
          if (part.type === "text-delta") {
            writeEvent({ type: "delta", text: part.text });
          } else if (part.type === "error") {
            writeEvent({ type: "error", message: formatStreamError(part.error) });
          }
        }
      } catch (error) {
        writeEvent({ type: "error", message: formatStreamError(error) });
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
