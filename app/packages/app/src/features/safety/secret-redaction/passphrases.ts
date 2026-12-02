/**
 * Passphrases in text the app shows or exports. Follows the host's shared redactor
 * (server `safety/secret-redaction`, ADR-0376). Matching is by shape and best effort.
 */

// A value is a quoted run (escapes allowed), a quoted run inside JSON text (\"x\"), or one word.
const VALUE = String.raw`\\"(?:(?!\\")[^"\r\n]){0,512}\\"|"(?:\\[\s\S]|[^"\\\r\n]){0,512}"|'[^'\r\n]{0,512}'|[^\s"';|&<>,}]+`;

/** `BORG_PASSPHRASE=x`, `"passphrase": "x"`. */
const ASSIGNMENT = new RegExp(
  String.raw`(pass[_-]?phrase(?!-(?:fd|file)(?![\w-]))[\w.-]{0,64}["']?\s*[:=]\s*)(${VALUE})`,
  "gi",
);
/** `--passphrase x`. `--passphrase-fd` and `-file` take no secret. */
const FLAG = new RegExp(String.raw`((?<![\w-])--passphrase(?:\s*=\s*|[ \t]+))(${VALUE})`, "g");
/** `openssl ... -passin pass:x`, also with the whole argument quoted. */
const OPENSSL = new RegExp(
  String.raw`((?<![\w-])-pass(?:in|out)?[ \t]+)(\\"pass:(?:(?!\\")[^"\r\n]){1,512}\\"|"pass:[^"\r\n]{1,512}"|'pass:[^'\r\n]{1,512}'|pass:(?:${VALUE}))`,
  "g",
);
/** `ssh-keygen` with its arguments, up to an unquoted separator. */
const SSH_KEYGEN = /\bssh-keygen\b(?:"[^"\r\n]*"|'[^'\r\n]*'|[^"';|&\r\n])*/g;
const SSH_KEYGEN_PASS = new RegExp(String.raw`((?<![\w-])-[NP][ \t]*)(${VALUE})`, "g");

/** Drops the quotes around a value, also the `\"` of a value inside JSON text. */
const unquote = (value: string): string => value.replace(/^\\?["']|\\?["']$/g, "");

/** Empty values, variable references and already masked values carry no secret. */
function carriesSecret(value: string): boolean {
  const bare = unquote(value).trim();
  return bare !== "" && !/^(?:\$|%\w+%$|<[^>]*>$|\*{3,}$)|\[redacted/i.test(bare);
}

export function maskPassphrases(text: string, mask: () => string = () => "[redacted]"): string {
  const argument = (all: string, head: string, value: string): string =>
    carriesSecret(value) ? `${head}${mask()}` : all;
  let out = text.replace(FLAG, argument);
  out = out.replace(OPENSSL, (all: string, head: string, value: string) =>
    carriesSecret(unquote(value).replace(/^pass:/, "")) ? `${head}pass:${mask()}` : all,
  );
  out = out.replace(SSH_KEYGEN, (command) => command.replace(SSH_KEYGEN_PASS, argument));
  return out.replace(ASSIGNMENT, argument);
}

export function hasPassphrase(text: string): boolean {
  return maskPassphrases(text) !== text;
}
