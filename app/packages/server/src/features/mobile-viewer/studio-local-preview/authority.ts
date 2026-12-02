import { randomBytes, randomUUID } from "node:crypto";
import type { PreviewTarget } from "@getpaseo/protocol/preview-target";

interface Scope {
  principalId: string;
  target: Readonly<PreviewTarget>;
  authorized(): boolean;
}
const sameTarget = (a: PreviewTarget, b: PreviewTarget) =>
  a.workspaceId === b.workspaceId && a.scriptName === b.scriptName;
/** Ephemeral local-only authority; never persisted, paired, or interpreted by remote admission. */
export class StudioLocalPreviewAuthorities {
  private readonly scopes = new Map<string, Scope>();
  private closed = false;
  register(target: PreviewTarget, authorized: () => boolean) {
    if (this.closed || this.scopes.size >= 8 || !authorized())
      throw new Error("PREVIEW_ACCESS_DENIED");
    const credential = randomBytes(32).toString("base64url");
    const principalId = `studio-local:${randomUUID()}`;
    this.scopes.set(credential, { principalId, target: Object.freeze({ ...target }), authorized });
    return {
      credential,
      principalId,
      release: () => {
        this.scopes.delete(credential);
      },
    };
  }
  authenticate(credential: string, target: PreviewTarget) {
    const scope = this.scopes.get(credential);
    if (this.closed || !scope || !sameTarget(scope.target, target) || !scope.authorized())
      return null;
    return { principalId: scope.principalId, target: scope.target };
  }
  allows(principalId: string, target: PreviewTarget): boolean {
    for (const scope of this.scopes.values())
      if (scope.principalId === principalId && sameTarget(scope.target, target))
        return !this.closed && scope.authorized();
    return false;
  }
  close(): void {
    this.closed = true;
    this.scopes.clear();
  }
}
