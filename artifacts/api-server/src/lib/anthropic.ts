import Anthropic from "@anthropic-ai/sdk";
import { logger } from "./logger";

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (client) return client;
  const baseURL = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL;
  const apiKey = process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
  if (!baseURL || !apiKey) {
    throw new Error("Anthropic AI integration not configured");
  }
  client = new Anthropic({ apiKey, baseURL });
  return client;
}

export function isConfigured(): boolean {
  return Boolean(
    process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL &&
    process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
  );
}

export async function analyzeWithClaude(
  prompt: string,
  data: string,
): Promise<string> {
  const anthropic = getClient();
  logger.info({ promptLen: prompt.length, dataLen: data.length }, "Calling Claude for analysis");

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 8192,
    messages: [
      {
        role: "user",
        content: `${prompt}\n\n---\n\nDonnées extraites :\n${data}`,
      },
    ],
  });

  if (!message.content.length) {
    throw new Error("Claude returned empty response");
  }
  const textBlocks = message.content.filter((b) => b.type === "text");
  if (!textBlocks.length) {
    throw new Error("Claude returned no text content");
  }
  const result = textBlocks.map((b) => b.text).join("\n");
  logger.info({ resultLen: result.length }, "Claude analysis complete");
  return result;
}
