/** What the Git history panel needs from Amble: the host's Git operations and icons. */
import ArrowDownToLine from "lucide-react-native/icons/arrow-down-to-line";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import ArrowUpFromLine from "lucide-react-native/icons/arrow-up-from-line";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Filter from "lucide-react-native/icons/funnel";
import GitBranch from "lucide-react-native/icons/git-branch";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Search from "lucide-react-native/icons/search";
import X from "lucide-react-native/icons/x";
import type { LucideIcon } from "lucide-react-native";
import { createContext, useCallback, useContext } from "react";
import type { z } from "zod";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

export interface GitHistoryTheme {
  colors: {
    surface0: string;
    surface1: string;
    surface2: string;
    border: string;
    foreground: string;
    foregroundMuted: string;
    accent: string;
    accentForeground: string;
    statusSuccess: string;
    statusWarning: string;
    statusDanger: string;
  };
}

const ICONS: Record<string, LucideIcon> = {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Filter,
  GitBranch,
  RefreshCw,
  Search,
  X,
};

export function Icon({ name, size, color }: { name: string; size: number; color: string }) {
  const Glyph = ICONS[name];
  return Glyph ? <Glyph size={size} color={color} /> : null;
}

const ServerContext = createContext<string>("");
export const GitHistoryServerProvider = ServerContext.Provider;

const WRITE_OPS = new Set(["branch", "commit_action"]);

interface Operation<Input extends z.ZodType, Output extends z.ZodType> {
  name: string;
  input: Input;
  output: Output;
}

export function useGitHistoryOp<Input extends z.ZodType, Output extends z.ZodType>(
  op: Operation<Input, Output>,
): (input: z.input<Input>) => Promise<z.output<Output>> {
  const client = useHostRuntimeClient(useContext(ServerContext));
  return useCallback(
    async (input: z.input<Input>) => {
      if (!client) throw new Error("This computer is not connected");
      const { directory, ...rest } = input as { directory: string } & Record<string, unknown>;
      const kind = WRITE_OPS.has(op.name) || rest["sync"] ? "write" : "read";
      const output = await client.runGitHistory(kind, { cwd: directory, op: op.name, input: rest });
      return op.output.parse(output);
    },
    [client, op],
  );
}
