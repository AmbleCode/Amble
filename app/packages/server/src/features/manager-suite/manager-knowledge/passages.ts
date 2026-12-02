import type { ManagerSourceEvidence } from "@getpaseo/protocol/manager";
import { MANAGER_KNOWLEDGE_LIMITS as limits } from "./formats.js";
import type { ManagerExtractedPassages } from "./contracts.js";

/** No source content becomes instructions: callers receive locator/text data only. */
export function managerTextPassages(text: string): ManagerExtractedPassages {
  const output: ManagerSourceEvidence["passages"] = [];
  const lines = text.split(/\r?\n/);
  let characters = 0;
  let limited = false;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    if (!line.trim()) continue;
    const value = line.slice(
      0,
      Math.min(limits.passageCharacters, limits.totalCharacters - characters),
    );
    if (output.length >= limits.passages || !value.length) {
      limited = true;
      break;
    }
    output.push({ locator: `line ${index + 1}`, text: value });
    characters += value.length;
    limited ||= value.length < line.length;
  }
  return { passages: output, limited };
}

export function boundManagerPassages(input: ManagerExtractedPassages): ManagerExtractedPassages {
  let characters = 0;
  let limited = input.limited;
  const passages: ManagerSourceEvidence["passages"] = [];
  for (const passage of input.passages) {
    if (passages.length >= limits.passages || characters >= limits.totalCharacters) {
      limited = true;
      break;
    }
    const text = passage.text.slice(
      0,
      Math.min(limits.passageCharacters, limits.totalCharacters - characters),
    );
    const locator = passage.locator.slice(0, 512);
    limited ||= text.length < passage.text.length || locator.length < passage.locator.length;
    passages.push({ locator, text });
    characters += text.length;
  }
  return { passages, limited };
}
