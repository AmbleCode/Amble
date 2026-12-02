export const STORE_CREDENTIAL_FILE_NAMES = {
  android: "play-service-account.json",
  ios: "asc-api-key.json",
} as const;

export interface StoreCredentialEnvironment {
  writeStoreCredential(cwd: string, fileName: string, content: string): void;
}

export type StoreCredentialSaveResult =
  | { status: "saved"; message: string; fileName: string }
  | { status: "invalid"; message: string };

/** Fields the store API needs; a file without them is the wrong download. */
const REQUIRED_FIELDS = {
  android: ["client_email", "private_key"],
  ios: ["key_id", "issuer_id", "key"],
} as const;

/**
 * Validate a pasted store credential and write it under the project's `.amble/store/`.
 * The file stays on the user's computer; Amble never sends it anywhere else. Only the
 * chosen file name is returned, never the key content.
 */
export function saveStoreCredential(
  env: StoreCredentialEnvironment,
  input: { cwd: string; platform: keyof typeof STORE_CREDENTIAL_FILE_NAMES; credential: string },
): StoreCredentialSaveResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.credential);
  } catch {
    return {
      status: "invalid",
      message: "That is not valid JSON. Paste the whole key file, including the braces.",
    };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {
      status: "invalid",
      message: "That JSON is not a key file. Paste the object you downloaded.",
    };
  }
  const record = parsed as Record<string, unknown>;
  const missing = REQUIRED_FIELDS[input.platform].filter(
    (key) => typeof record[key] !== "string" || record[key] === "",
  );
  if (missing.length > 0) {
    return {
      status: "invalid",
      message: `This key is missing ${missing.join(", ")}. Check that you downloaded the right file.`,
    };
  }

  const fileName = STORE_CREDENTIAL_FILE_NAMES[input.platform];
  env.writeStoreCredential(input.cwd, fileName, `${JSON.stringify(parsed, null, 2)}\n`);
  return {
    status: "saved",
    fileName,
    message: `Saved to .amble/store/${fileName} on this computer. It is never uploaded to Amble.`,
  };
}

export const STORE_SIGNING_CREDENTIAL_FILES = {
  "signing-repo": "signing-repo.json",
  "match-password": "match-password",
} as const;

export type StoreSigningCredentialKind = keyof typeof STORE_SIGNING_CREDENTIAL_FILES;

export type StoreSigningCredentialSaveResult =
  | { status: "saved"; message: string; fileName: string }
  | { status: "invalid"; message: string };

/**
 * Save a code-signing credential. `match-password` is secret; `signing-repo` is the
 * non-secret repository URL and branch. Both stay under the project's `.amble/store/`.
 */
export function saveSigningCredential(
  env: StoreCredentialEnvironment,
  input: { cwd: string; kind: StoreSigningCredentialKind; credential: string },
): StoreSigningCredentialSaveResult {
  const fileName = STORE_SIGNING_CREDENTIAL_FILES[input.kind];

  if (input.kind === "match-password") {
    const password = input.credential.trim();
    if (password.length === 0) {
      return { status: "invalid", message: "The match password is empty." };
    }
    env.writeStoreCredential(input.cwd, fileName, `${password}\n`);
    return {
      status: "saved",
      fileName,
      message: `Saved to .amble/store/${fileName} on this computer. It is never uploaded to Amble.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input.credential);
  } catch {
    return {
      status: "invalid",
      message: 'That is not valid JSON. Paste the signing repository as {"url":...,"branch":...}.',
    };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { status: "invalid", message: "The signing repository must be a JSON object." };
  }
  const record = parsed as Record<string, unknown>;
  const url = typeof record.url === "string" ? record.url.trim() : "";
  const branch = typeof record.branch === "string" ? record.branch.trim() : "";
  if (url.length === 0 || branch.length === 0) {
    return {
      status: "invalid",
      message: "The signing repository needs both a non-empty url and branch.",
    };
  }
  env.writeStoreCredential(input.cwd, fileName, `${JSON.stringify({ url, branch }, null, 2)}\n`);
  return {
    status: "saved",
    fileName,
    message: `Saved to .amble/store/${fileName} on this computer. The password is stored separately.`,
  };
}
