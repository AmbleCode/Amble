import { useCallback } from "react";
import { Text } from "react-native";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
export interface GitFileReadActions {
  history?: (path: string) => void;
  blame?: (path: string) => void;
  versions?: (path: string) => void;
  lfs?: (path: string) => void;
}
export function GitFileReadMenu({ path, actions }: { path: string; actions?: GitFileReadActions }) {
  const copy = useGitToolsCopy();
  const history = useCallback(() => actions?.history?.(path), [actions, path]);
  const blame = useCallback(() => actions?.blame?.(path), [actions, path]);
  const versions = useCallback(() => actions?.versions?.(path), [actions, path]);
  const lfs = useCallback(() => actions?.lfs?.(path), [actions, path]);
  if (!actions?.history && !actions?.blame && !actions?.versions && !actions?.lfs) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        accessibilityRole="button"
        style={styles.touchMenuControl}
        accessibilityLabel={`${copy("More")} · ${path}`}
        testID={`git-read-file-actions-${path}`}
      >
        <Text style={styles.text}>{copy("More")}</Text>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {actions.lfs ? (
          <DropdownMenuItem onSelect={lfs}>{copy("LFS file details")}</DropdownMenuItem>
        ) : null}
        {actions.versions ? (
          <DropdownMenuItem onSelect={versions}>{copy("Compare versions")}</DropdownMenuItem>
        ) : null}
        {actions.history ? (
          <DropdownMenuItem onSelect={history}>{copy("History of this file")}</DropdownMenuItem>
        ) : null}
        {actions.blame ? (
          <DropdownMenuItem onSelect={blame}>{copy("Blame at this commit")}</DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
