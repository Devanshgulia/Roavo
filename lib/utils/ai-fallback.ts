import { Groq } from 'groq-sdk';

// The only place model names are set. Groq retires models regularly:
// https://console.groq.com/docs/deprecations
// Each model has its own tokens-per-minute limit, so the small helper calls
// use a different model and leave the main model free for the itinerary.
export const AI_MODELS = {
  main: 'openai/gpt-oss-120b',
  fast: 'openai/gpt-oss-20b',
} as const;

type AIModel = (typeof AI_MODELS)[keyof typeof AI_MODELS];

// Throws if the request fails, so callers never mistake an error for AI output.
export async function createChatCompletion(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  model: AIModel = AI_MODELS.fast,
  temperature: number = 0.7,
  max_tokens: number = 1000,
  jsonObject: boolean = false
): Promise<string | null> {
  // On a rate limit (429) the SDK waits for the time Groq asks, then retries.
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 4 });

  const response = await groq.chat.completions.create({
    messages,
    model,
    temperature,
    max_tokens,
    reasoning_effort: 'low',
    ...(jsonObject ? { response_format: { type: 'json_object' as const } } : {}),
  });

  return response.choices[0]?.message?.content || null;
}
