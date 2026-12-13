// Sign-in for shared screens. Amble has no accounts of its own here: the person is the Owner of the
// connected computer, a "session" is that connection, and there is never a bearer token: shared
// screens reach the host only through the seams.
import { useSyncExternalStore } from "react";
import { currentSeamHost } from "./host";

export interface SignedInPerson {
  id: string;
  email?: string;
  name?: string;
}
export interface Session {
  user: SignedInPerson;
}

/** Shared screens never address a server of their own. */
export const serverUrl = "";

const listeners = new Set<() => void>();
/** The frame calls this when the bound host changes, so session readers update. */
export function reportSessionChanged(): void {
  for (const listener of listeners) listener();
}

function sessionSnapshot(): Session | null {
  return currentSeamHost() ? OWNER_SESSION : null;
}
const OWNER_SESSION: Session = { user: { id: "me" } };

export const authClient = {
  /** Signed in means a computer is connected. */
  useSession() {
    const data = useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      sessionSnapshot,
      sessionSnapshot,
    );
    return { data, isPending: false, error: null };
  },
  /** There is no bearer token, ever. */
  async getAccessToken(): Promise<string | null> {
    return null;
  },
  async refreshAfterRefusal(_token: string): Promise<boolean> {
    return false;
  },
  async signOut(): Promise<void> {
    /* Disconnecting a computer happens in Amble's own settings. */
  },
};

/** Nothing signs in from a shared screen. */
export async function signIn(): Promise<void> {
  /* Sign-in is declined: the person is the Owner of the connected computer. */
}

/** Opens a page in the system browser and reports nothing back: no sign-in flows run here. */
export async function openInSystemBrowser(_url: string): Promise<{ type: "dismiss" }> {
  return { type: "dismiss" };
}

export async function renewHostedSignIn(_signIn: string): Promise<void> {
  /* No hosted sign-in to renew. */
}
