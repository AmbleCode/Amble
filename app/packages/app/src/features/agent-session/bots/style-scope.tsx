// The styling context every Bots surface draws with, whether it sits under the Bots route or
// somewhere else that imports a Bots screen (Settings > Bots, Connections, a transcript card, a
// floating window, the Bot face in autocomplete). Mounting one place gives the surface the same
// add-on environment, scoped theme overrides and shared palette as the Bots route, so a styled
// import never falls back to an unscoped theme.
import { useMemo, type ReactNode } from "react";
import type { ChordsSelection } from "@amble/plugin/client/chords";
import type { DotsAccess } from "./access-policy";
import { ChordsExtensionEnvironment } from "./extensions/host";
import { ChordsTheme } from "./extensions/theme";
import { SharedScreenTheme } from "./kit/compat/uniwind";

const NO_SELECTION: ChordsSelection = {};

export function BotsStyleScope({
  children,
  serverId = null,
  access = "allowed",
  visible = true,
  selection = NO_SELECTION,
}: {
  children: ReactNode;
  /** The computer whose add-on theme applies. Null shows no computer-scoped overrides. */
  serverId?: string | null;
  access?: DotsAccess;
  visible?: boolean;
  selection?: ChordsSelection;
}) {
  const themeScope = useMemo(
    () => ({ access, visible, serverId, selection }),
    [access, visible, serverId, selection],
  );
  return (
    <ChordsExtensionEnvironment access={access} visible={visible}>
      <ChordsTheme scope={themeScope}>
        <SharedScreenTheme>{children}</SharedScreenTheme>
      </ChordsTheme>
    </ChordsExtensionEnvironment>
  );
}
