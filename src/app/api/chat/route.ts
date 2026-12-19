import librarySpec from "@/generated/spec.json";
import { createOpenAI } from "@ai-sdk/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";

import { requiredEnv } from "@/lib/env";
import { storeTurn } from "@/lib/history";
import { resolveRequestedModel } from "@/lib/models";
import { classifyOpenUIGatewayError, formatOpenUIGatewayError } from "@/lib/openui-errors";
import { ownsThread } from "@/lib/openui";
import { GOVSCOPE_INSTRUCTIONS } from "@/lib/prompts";
import { appTools } from "@/lib/tools";

// The generated spec carries the library and its prompt options; generateSystemPrompt takes them separately.
const { promptOptions, ...library } = librarySpec;

export const runtime = "nodejs";
export const maxDuration = 60;

function getOpenAIClient() {
  const apiKey = requiredEnv("THESYS_API_KEY");
  return createOpenAI({ baseURL: "https://api.thesys.dev/v1", apiKey });
}

export async function POST(req: Request) {
  let body: {
    messages?: UIMessage[];
    threadId?: string;
    model?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return badRequest("Invalid JSON request body");
  }

  const { messages, threadId, model: requestedModel } = body;

  if (!Array.isArray(messages) || messages.length === 0) {
    return badRequest("messages must be a non-empty UIMessage[]");
  }

  if (typeof threadId !== "string" || !threadId.trim()) {
    return badRequest("threadId is required");
  }

  const model = resolveRequestedModel(requestedModel);
  if (!model) {
    return badRequest("model is not available in this agent");
  }

  let openai: ReturnType<typeof createOpenAI>;
  try {
    openai = getOpenAIClient();
  } catch (error) {
    const info = classifyOpenUIGatewayError(error);
    return Response.json({ error: info }, { status: 500 });
  }

  try {
    if (!(await ownsThread(threadId, req.signal))) {
      return Response.json({ error: { message: "Thread not found" } }, { status: 404 });
    }
  } catch (error) {
    const info = classifyOpenUIGatewayError(error);
    const status = info.status ?? 500;
    return Response.json({ error: info }, { status });
  }

  const modelMessages = await convertToModelMessages(messages);
  const question = modelMessages.at(-1);
  if (question?.role !== "user") {
    return badRequest("messages must end with a user message");
  }

  const result = streamText({
    model: openai.chat(model),
    system: generateSystemPrompt({
      cloud: true,
      library,
      promptOptions,
      instructions: GOVSCOPE_INSTRUCTIONS,
    }),
    messages: modelMessages,
    tools: appTools,
    stopWhen: stepCountIs(8),
    // Gateway already retries and falls back between providers; a refusal such as
    // "needs credits" should show at once, not after three slow retries.
    maxRetries: 0,
    reasoning: "low",
    abortSignal: req.signal,
    // Save the completed turn so OpenUI Cloud storage can reload the thread.
    // Only the new user message and this turn's replies; never the replayed history.
    onEnd: async ({ responseMessages }) => {
      try {
        await storeTurn(threadId, [question, ...responseMessages]);
      } catch (error) {
        console.error("Failed to save the turn to OpenUI Cloud:", error);
      }
    },
  });

  return createUIMessageStreamResponse({
    // Show Gateway refusals in the chat, such as a paid model with no credits.
    stream: toUIMessageStream({
      stream: result.stream,
      onError: (error) => formatOpenUIGatewayError(error),
    }),
  });
}

function badRequest(message: string): Response {
  return Response.json({ error: { message } }, { status: 400 });
}
