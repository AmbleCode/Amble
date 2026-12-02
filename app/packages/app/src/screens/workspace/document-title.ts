import { useEffect } from "react";

const owners = new WeakMap<Document, symbol>();

/** Retire only this writer's title, without reviving a previous workspace label. */
export function useWorkspaceDocumentTitle(title: string | null): void {
  useEffect(() => {
    if (title === null || typeof document === "undefined") return;
    const target = document;
    const owner = Symbol();
    target.title = title;
    const appliedTitle = target.title;
    owners.set(target, owner);
    return () => {
      if (owners.get(target) !== owner) return;
      owners.delete(target);
      if (target.title === appliedTitle) target.title = "Amble";
    };
  }, [title]);
}
