import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { SEARCH_ENGINES, type SearchEngine } from "../address/resolve";
import { useBrowserAddressStore } from "../address/store";

const ENGINES = Object.keys(SEARCH_ENGINES) as SearchEngine[];

function EngineItem({ engine, selected }: { engine: SearchEngine; selected: boolean }) {
  const select = useCallback(
    () => useBrowserAddressStore.getState().setSearchEngine(engine),
    [engine],
  );
  return (
    <DropdownMenuItem selected={selected} onSelect={select}>
      {SEARCH_ENGINES[engine].label}
    </DropdownMenuItem>
  );
}

/** Which site the address field searches, on this device. */
export function SearchEngineRow() {
  const { t } = useTranslation();
  const current = useBrowserAddressStore((state) => state.searchEngine);
  const label = t("browserPage.searchEngine");
  return (
    <SettingsRow label={label} testID="settings-browser-search-engine" stackOnCompact>
      <DropdownMenu>
        <DropdownTrigger accessibilityRole="button" accessibilityLabel={label}>
          {SEARCH_ENGINES[current].label}
        </DropdownTrigger>
        <DropdownMenuContent side="bottom" align="end" width={200}>
          {ENGINES.map((engine) => (
            <EngineItem key={engine} engine={engine} selected={engine === current} />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </SettingsRow>
  );
}
