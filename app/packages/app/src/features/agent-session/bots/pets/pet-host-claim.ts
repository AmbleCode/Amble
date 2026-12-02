import { useEffect, useId, useSyncExternalStore } from "react";

/**
 * The floating pet is one pet on one screen. Every mounted Bots view would otherwise draw its own,
 * and since each wanders on its own, a second view (a pane beside the first, or a hidden one kept
 * mounted) showed the same character twice. The most recently shown view owns the pet.
 */
export function createPetHostClaims() {
  const claims: string[] = [];
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    claim(id: string): () => void {
      claims.push(id);
      emit();
      return () => {
        const index = claims.indexOf(id);
        if (index >= 0) claims.splice(index, 1);
        emit();
      };
    },
    owner(): string | null {
      return claims[claims.length - 1] ?? null;
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const shared = createPetHostClaims();

/** Whether this view owns the pet right now. A view that is not `wanted` never claims it. */
export function usePetHostClaim(wanted: boolean): boolean {
  const id = useId();
  useEffect(() => (wanted ? shared.claim(id) : undefined), [id, wanted]);
  return useSyncExternalStore(
    shared.subscribe,
    () => shared.owner() === id,
    () => false,
  );
}
