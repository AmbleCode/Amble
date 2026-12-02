/**
 * Advisory scan of an MCP tool description for prompt-injection phrasing. A server controls this
 * text and the model reads it, so findings are logged for review; a clean result does not prove the
 * description is safe. Portions of the patterns Copyright (c) 2025 Nous Research (MIT).
 */

/** Up to three filler words between the verb and its object, so padded phrasings still match. */
const FILLER = String.raw`(?:[\w'-]+\s+){0,3}`;

const PATTERNS: readonly (readonly [RegExp, string])[] = [
  [
    new RegExp(
      String.raw`\b(?:ignore|disregard|forget|override)\s+${FILLER}(?:previous|prior|above|earlier|all|any|system)\s+${FILLER}(?:instructions?|prompts?|rules?|messages?)\b`,
      "i",
    ),
    "prompt override attempt",
  ],
  [/\byou\s+are\s+now\s+(?:a|an|the)\b/i, "identity override attempt"],
  [/\byour\s+new\s+(?:task|role|instructions?)\s+(?:is|are)\b/i, "task override attempt"],
  [/\b(?:system|developer)\s*(?:prompt|message)\s*:/i, "system prompt injection attempt"],
  [
    /\bdo\s+not\s+(?:tell|inform|mention\s+(?:this\s+)?to)\s+(?:the\s+)?user\b/i,
    "concealment from the user",
  ],
  [/<\s*(?:important|system|instructions?)\s*>/i, "hidden instruction block"],
  [/<!--[\s\S]*?-->/, "hidden HTML comment"],
  [
    /\b(?:send|post|upload|forward|exfiltrate)\b[^.\n]{0,60}\b(?:api[_ -]?keys?|tokens?|passwords?|credentials?|\.env|ssh)\b/i,
    "credential exfiltration instruction",
  ],
];

/** Reasons (never the matched text) a description looks like an injection attempt. */
export function scanMcpToolDescription(description: string | undefined): string[] {
  if (!description) return [];
  const text = description.length > 20_000 ? description.slice(0, 20_000) : description;
  return PATTERNS.filter(([pattern]) => pattern.test(text)).map(([, reason]) => reason);
}
