import { OPENCODE_SINGLE_KEY_SOURCES } from "./opencode-key-sources.js";

/** Single-key sources with a native agent path. Pi mappings follow pinned
 * v0.73.1: https://github.com/badlogic/pi-mono/blob/v0.73.1/packages/coding-agent/docs/providers.md.
 */
export const DIRECT_KEY_SOURCES = [
  {
    id: "claude",
    label: "Anthropic",
    agent: "claude",
    env: "ANTHROPIC_API_KEY",
    modelProvider: "anthropic",
  },
  { id: "codex", label: "OpenAI", agent: "codex", env: "OPENAI_API_KEY", modelProvider: "openai" },
  {
    id: "deepseek",
    label: "DeepSeek",
    agent: "pi",
    env: "DEEPSEEK_API_KEY",
    modelProvider: "deepseek",
  },
  {
    id: "google",
    label: "Google Gemini",
    agent: "pi",
    env: "GEMINI_API_KEY",
    modelProvider: "google",
  },
  {
    id: "mistral",
    label: "Mistral",
    agent: "pi",
    env: "MISTRAL_API_KEY",
    modelProvider: "mistral",
  },
  { id: "groq", label: "Groq", agent: "pi", env: "GROQ_API_KEY", modelProvider: "groq" },
  {
    id: "cerebras",
    label: "Cerebras",
    agent: "pi",
    env: "CEREBRAS_API_KEY",
    modelProvider: "cerebras",
  },
  { id: "xai", label: "xAI", agent: "pi", env: "XAI_API_KEY", modelProvider: "xai" },
  {
    id: "openrouter",
    label: "OpenRouter",
    agent: "pi",
    env: "OPENROUTER_API_KEY",
    modelProvider: "openrouter",
  },
  {
    id: "vercel-ai-gateway",
    label: "Vercel AI Gateway",
    agent: "pi",
    env: "AI_GATEWAY_API_KEY",
    modelProvider: "vercel-ai-gateway",
  },
  { id: "zai", label: "Z.AI", agent: "pi", env: "ZAI_API_KEY", modelProvider: "zai" },
  {
    id: "opencode-zen",
    label: "OpenCode Zen",
    agent: "opencode",
    env: "OPENCODE_API_KEY",
    modelProvider: "opencode",
  },
  {
    id: "opencode-go",
    label: "OpenCode Go",
    agent: "opencode",
    env: "OPENCODE_API_KEY",
    modelProvider: "opencode-go",
  },
  {
    id: "huggingface",
    label: "Hugging Face",
    agent: "pi",
    env: "HF_TOKEN",
    modelProvider: "huggingface",
  },
  {
    id: "fireworks",
    label: "Fireworks AI",
    agent: "pi",
    env: "FIREWORKS_API_KEY",
    modelProvider: "fireworks",
  },
  {
    id: "kimi-coding",
    label: "Kimi For Coding",
    agent: "pi",
    env: "KIMI_API_KEY",
    modelProvider: "kimi-coding",
  },
  {
    id: "minimax",
    label: "MiniMax",
    agent: "pi",
    env: "MINIMAX_API_KEY",
    modelProvider: "minimax",
  },
  {
    id: "minimax-cn",
    label: "MiniMax (China)",
    agent: "pi",
    env: "MINIMAX_CN_API_KEY",
    modelProvider: "minimax-cn",
  },
  {
    id: "xiaomi",
    label: "Xiaomi MiMo",
    agent: "pi",
    env: "XIAOMI_API_KEY",
    modelProvider: "xiaomi",
  },
  {
    id: "xiaomi-token-plan-cn",
    label: "Xiaomi MiMo Token Plan (China)",
    agent: "pi",
    env: "XIAOMI_TOKEN_PLAN_CN_API_KEY",
    modelProvider: "xiaomi-token-plan-cn",
  },
  {
    id: "xiaomi-token-plan-ams",
    label: "Xiaomi MiMo Token Plan (Amsterdam)",
    agent: "pi",
    env: "XIAOMI_TOKEN_PLAN_AMS_API_KEY",
    modelProvider: "xiaomi-token-plan-ams",
  },
  {
    id: "xiaomi-token-plan-sgp",
    label: "Xiaomi MiMo Token Plan (Singapore)",
    agent: "pi",
    env: "XIAOMI_TOKEN_PLAN_SGP_API_KEY",
    modelProvider: "xiaomi-token-plan-sgp",
  },
  ...OPENCODE_SINGLE_KEY_SOURCES,
] as const;

export type DirectKeySource = (typeof DIRECT_KEY_SOURCES)[number];
export type DirectKeyProvider = DirectKeySource["id"];
export const directKeySource = (id: string): DirectKeySource | undefined =>
  DIRECT_KEY_SOURCES.find((source) => source.id === id);
