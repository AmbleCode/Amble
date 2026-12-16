import { NativeInputRefused } from "./interaction.js";

/** The viewer sends one editing key as its own text input. */
const KEY_EVENTS: Readonly<Record<string, string>> = {
  "\n": "66",
  "\t": "61",
  "\b": "67",
  "\uF700": "19",
  "\uF701": "20",
  "\uF702": "21",
  "\uF703": "22",
};
/** `adb shell input text` types with a US virtual keyboard: printable ASCII only. */
const TYPEABLE = /^[\x20-\x7E\n\t]+$/u;
/** Keeps each argument well inside the command runner's limit after quoting. */
const CHUNK = 500;
const MAX_COMMANDS = 32;

/**
 * The device shell reads the argument, so it is single-quoted and every quote in it is closed,
 * escaped and reopened. `input text` turns `%s` into a space and has no escape for a literal
 * `%s`, so those two characters are sent in separate commands.
 */
function typed(text: string): string[] {
  const quoted = text.replace(/'/gu, "'\\''").replace(/ /gu, "%s");
  return ["shell", "input", "text", `'${quoted}'`];
}

/** The `adb` arguments that type this text, or a refusal before anything is sent. */
export function androidTextCommands(value: string): string[][] {
  if (Object.hasOwn(KEY_EVENTS, value)) return [["shell", "input", "keyevent", KEY_EVENTS[value]!]];
  const text = value.replace(/\r\n?/gu, "\n");
  if (!TYPEABLE.test(text)) throw new NativeInputRefused("text-unsupported");
  const commands: string[][] = [];
  for (const part of text.split(/([\n\t])/u)) {
    if (part === "") continue;
    if (part === "\n" || part === "\t") {
      commands.push(["shell", "input", "keyevent", KEY_EVENTS[part]!]);
      continue;
    }
    for (const piece of part.split(/(?<=%)(?=s)/u))
      for (let at = 0; at < piece.length; at += CHUNK)
        commands.push(typed(piece.slice(at, at + CHUNK)));
  }
  if (commands.length > MAX_COMMANDS) throw new NativeInputRefused("text-too-long");
  return commands;
}
