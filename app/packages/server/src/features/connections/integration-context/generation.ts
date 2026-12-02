import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { integrationCredentialPath } from "./credentials.js";

const providers = ["slack", "microsoft-teams", "discord", "linear", "github", "notion"] as const;

/** Opaque physical credential-file generation. No credential bytes enter Manager metadata. */
export function integrationConnectionGeneration(
  home: string,
  provider: string,
): string | undefined {
  const admitted = providers.find((value) => value === provider);
  if (!admitted) return undefined;
  try {
    const file = statSync(integrationCredentialPath(home, admitted), { bigint: true });
    if (!file.isFile()) return undefined;
    return createHash("sha256")
      .update([file.dev, file.ino, file.size, file.mtimeNs, file.ctimeNs].join(":"))
      .digest("hex");
  } catch {
    return undefined;
  }
}
