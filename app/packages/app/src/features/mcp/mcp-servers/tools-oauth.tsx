import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";

export interface McpOauthRowControls {
  states: Readonly<Record<string, { state: string; errorCode?: string }>>;
  computerName: string;
  onSignIn(server: McpServerSummary): void;
  onSignOut(server: McpServerSummary): void;
}

const NOTE_KEYS: Readonly<Record<string, string>> = {
  connected: "settings.aiAgents.tools.row.oauthConnected",
  pending: "settings.aiAgents.tools.row.oauthPending",
  "needs-sign-in": "settings.aiAgents.tools.row.oauthNeedsSignIn",
  failed: "settings.aiAgents.tools.row.oauthFailed",
};

/** Status line under a remote server's name; null when there is nothing to say. */
export function oauthNote(
  t: TFunction,
  server: McpServerSummary,
  oauth: McpOauthRowControls | undefined,
): string | null {
  if (!oauth || server.transport === "stdio") return null;
  const row = oauth.states[server.name];
  const key = row ? NOTE_KEYS[row.state] : undefined;
  return key ? t(key, { computer: oauth.computerName, code: row?.errorCode ?? "" }) : null;
}

/** Sign in / Sign out entries for a remote server's row menu. */
export function oauthMenuItems(input: {
  t: TFunction;
  server: McpServerSummary;
  oauth: McpOauthRowControls | undefined;
  signIn(): void;
  signOut(): void;
}): ReactNode[] {
  const { t, server, oauth } = input;
  if (!oauth || server.transport === "stdio") return [];
  const state = oauth.states[server.name]?.state;
  const items: ReactNode[] = [];
  if (state !== "pending") {
    const again = state === "connected" || state === "needs-sign-in";
    items.push(
      <DropdownMenuItem
        key="signin"
        testID={`mcp-tools-row-signin-${server.name}`}
        onSelect={input.signIn}
      >
        {t(
          again
            ? "settings.aiAgents.tools.row.oauthSignInAgain"
            : "settings.aiAgents.tools.row.oauthSignIn",
        )}
      </DropdownMenuItem>,
    );
  }
  if (state && state !== "disconnected") {
    items.push(
      <DropdownMenuItem
        key="signout"
        testID={`mcp-tools-row-signout-${server.name}`}
        onSelect={input.signOut}
      >
        {t("settings.aiAgents.tools.row.oauthDisconnect")}
      </DropdownMenuItem>,
    );
  }
  return items;
}
