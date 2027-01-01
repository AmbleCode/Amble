import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ToolApprovalFileState,
  ToolApprovalRuleEntry,
  ToolApprovalRulesOperation,
  ToolApprovalRulesResult,
} from "@getpaseo/protocol/tool-approval-rules";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { toolRuleKeys } from "./tool-permissions";

interface ApprovalRulesClient {
  approvalRules: {
    run(operation: ToolApprovalRulesOperation): Promise<{ result: ToolApprovalRulesResult }>;
  };
}

export interface ConnectorToolPermissionsState {
  supported: boolean;
  loading: boolean;
  pending: boolean;
  fileState: ToolApprovalFileState;
  rules: readonly ToolApprovalRuleEntry[];
  error: string | null;
  /** Toggle one tool: off writes host `deny` rule(s); on removes them (never writes `allow`). */
  setToolEnabled(toolName: string, enabled: boolean): void;
  /** Toggle a group of tools: off writes `deny` rules; on removes them (never writes `allow`). */
  setToolsEnabled(toolNames: readonly string[], enabled: boolean): void;
}

const NO_RULES: readonly ToolApprovalRuleEntry[] = [];

/**
 * Reads and edits the host's `tool-approval-rules.json` for one connector's underlying MCP tool
 * names. Turning a tool or category OFF adds `deny` rules; turning it ON removes those `deny`
 * rules so the default approval-before-use behavior applies again. Nothing ever becomes looser.
 */
export function useConnectorToolPermissions(input: {
  serverId: string;
  serverNames: readonly string[];
  enabled: boolean;
}): ConnectorToolPermissionsState {
  const { serverId, serverNames } = input;
  const featureSupported = useHostFeature(serverId, "toolApprovalRules");
  const connected = useHostRuntimeIsConnected(serverId);
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId) as ApprovalRulesClient | null;
  const supported = Boolean(featureSupported && connected && canManage && client?.approvalRules);

  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [fileState, setFileState] = useState<ToolApprovalFileState>("missing");
  const [rules, setRules] = useState<readonly ToolApprovalRuleEntry[]>(NO_RULES);
  const [error, setError] = useState<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!input.enabled || !supported || !client) return;
    let alive = true;
    setLoading(true);
    setError(null);
    void client.approvalRules
      .run({ op: "list" })
      .then(({ result }) => {
        if (!alive || result.op !== "list") return result;
        setFileState(result.snapshot.fileState);
        setRules(result.snapshot.rules);
        return result;
      })
      .catch(() => {
        if (!alive) return;
        setError("approval_rules_unavailable");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [client, input.enabled, supported]);

  const applyForTools = useCallback(
    (toolNames: readonly string[], enabled: boolean) => {
      if (
        !supported ||
        !client ||
        pending ||
        fileState === "unreadable" ||
        toolNames.length === 0
      ) {
        return;
      }
      const keys = toolNames.flatMap((name) => toolRuleKeys(serverNames, name));
      if (keys.length === 0) return;
      setPending(true);
      setError(null);
      void (async () => {
        try {
          for (const rule of keys) {
            const op: ToolApprovalRulesOperation = enabled
              ? { op: "remove", rule }
              : { op: "put", rule, verb: "deny" };
            const { result } = await client.approvalRules.run(op);
            if (!aliveRef.current) return;
            if (result.op === "put" || result.op === "remove") {
              setFileState(result.snapshot.fileState);
              setRules(result.snapshot.rules);
            }
          }
        } catch {
          if (aliveRef.current) setError("approval_rules_save_failed");
        } finally {
          if (aliveRef.current) setPending(false);
        }
      })();
    },
    [client, fileState, pending, serverNames, supported],
  );

  const setToolEnabled = useCallback(
    (toolName: string, enabled: boolean) => applyForTools([toolName], enabled),
    [applyForTools],
  );

  return useMemo(
    () => ({
      supported,
      loading,
      pending,
      fileState,
      rules,
      error,
      setToolEnabled,
      setToolsEnabled: applyForTools,
    }),
    [applyForTools, error, fileState, loading, pending, rules, setToolEnabled, supported],
  );
}
