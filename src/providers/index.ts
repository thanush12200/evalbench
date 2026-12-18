import type { Provider } from "@/core/types";
import { anthropic } from "./anthropic";
import { demo } from "./demo";
import { openAICompat } from "./openai-compat";

export const PROVIDERS: Provider[] = [
  demo,
  anthropic,
  openAICompat({ id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", maxTokensField: "max_completion_tokens" }),
  openAICompat({ id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1" }),
  openAICompat({ id: "groq", label: "Groq", baseUrl: "https://api.groq.com/openai/v1" }),
  openAICompat({ id: "gemini", label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" }),
];

export function providerById(id: string): Provider | undefined {
  return PROVIDERS.find((p) => p.id === id);
}
