import { useEffect } from "react";
import { useSidebarCallouts } from "@/contexts/sidebar-callout-context";
import {
  agentDesktopApprovalCopy,
  agentDesktopCalloutText,
  agentDesktopControlApprovalCopy,
  agentDesktopControlNote,
  pendingApprovals,
  pendingControls,
  type AgentDesktopControlAction,
  type AgentDesktopSessionRow,
} from "./model";

export const AGENT_DESKTOP_CALLOUT_ID = "agent-remote-desktop";
export const AGENT_DESKTOP_APPROVAL_CALLOUT_ID = "agent-remote-desktop-approval";
export const AGENT_DESKTOP_CONTROL_CALLOUT_ID = "agent-remote-desktop-control";
export const AGENT_DESKTOP_CONTROL_APPROVAL_CALLOUT_ID = "agent-remote-desktop-control-approval";

/**
 * Sidebar notes for ADR-0158. A non-dismissible note while an agent is viewing this computer, with a Stop action,
 * and an approval prompt (Allow / Don't allow) for the oldest unexpired request. Presentation only: the host
 * decides, and re-checks Owner authority when `onDecide` or `onStop` reach it.
 */
export function AgentRemoteDesktopCalloutSource(props: {
  sessions: readonly AgentDesktopSessionRow[];
  computerName: string;
  /** Distinguishes this computer's callouts from another host's when several are shown. */
  hostKey?: string;
  nowMs: number;
  onDecide(sessionId: string, decision: "approve" | "deny"): void;
  onStop(sessionId: string): void;
  onDecideControl(sessionId: string, decision: "approve-control" | "deny-control"): void;
  onControl(sessionId: string, action: AgentDesktopControlAction): void;
}) {
  const callouts = useSidebarCallouts();
  const { sessions, computerName, nowMs, onDecide, onStop, hostKey } = props;
  const { onDecideControl, onControl } = props;
  const suffix = hostKey ? `:${hostKey}` : "";
  const text = agentDesktopCalloutText(sessions, computerName);
  const firstActive = sessions.find((row) => row.state === "active");
  const pending = pendingApprovals(sessions, nowMs)[0];
  const title = text?.title;
  const description = text?.description;
  const activeId = firstActive?.sessionId;

  useEffect(() => {
    if (!title || !description || !activeId) return;
    return callouts.show({
      id: `${AGENT_DESKTOP_CALLOUT_ID}${suffix}`,
      title,
      description,
      priority: 100,
      dismissible: false,
      actions: [
        { label: "Stop", onPress: () => onStop(activeId), testID: "agent-remote-desktop-stop" },
      ],
      testID: "agent-remote-desktop-callout",
    });
  }, [callouts, title, description, activeId, onStop, suffix]);

  const pendingId = pending?.sessionId;
  const copy = pending ? agentDesktopApprovalCopy(pending, computerName) : undefined;
  const approvalTitle = copy?.title;
  const approvalBody = copy?.body;
  const approveLabel = copy?.approveLabel;
  const denyLabel = copy?.denyLabel;
  useEffect(() => {
    if (!pendingId || !approvalTitle || !approvalBody || !approveLabel || !denyLabel) return;
    return callouts.show({
      id: `${AGENT_DESKTOP_APPROVAL_CALLOUT_ID}${suffix}`,
      title: approvalTitle,
      description: approvalBody,
      priority: 200,
      dismissible: false,
      actions: [
        {
          label: approveLabel,
          onPress: () => onDecide(pendingId, "approve"),
          testID: "agent-remote-desktop-approve",
        },
        {
          label: denyLabel,
          onPress: () => onDecide(pendingId, "deny"),
          variant: "secondary",
          testID: "agent-remote-desktop-deny",
        },
      ],
      testID: "agent-remote-desktop-approval",
    });
  }, [callouts, pendingId, approvalTitle, approvalBody, approveLabel, denyLabel, onDecide, suffix]);

  const controlNote = agentDesktopControlNote(sessions, computerName);
  // The rows are polled, so effects depend on the words and ids, never on object identity.
  const controlKey = controlNote ? JSON.stringify(controlNote) : "";
  useEffect(() => {
    if (!controlKey) return;
    const note = JSON.parse(controlKey) as NonNullable<typeof controlNote>;
    return callouts.show({
      id: `${AGENT_DESKTOP_CONTROL_CALLOUT_ID}${suffix}`,
      title: note.title,
      description: note.description,
      priority: 300,
      dismissible: false,
      variant: "error",
      actions: note.actions.map((entry) => ({
        label: entry.label,
        onPress: () => onControl(note.sessionId, entry.action),
        variant: entry.action === "take-over" ? ("primary" as const) : ("secondary" as const),
        testID: `agent-remote-desktop-${entry.action}`,
      })),
      testID: "agent-remote-desktop-control",
    });
  }, [callouts, controlKey, onControl, suffix]);

  const controlRequest = pendingControls(sessions)[0];
  const controlRequestId = controlRequest?.sessionId;
  const controlCopy = controlRequest
    ? agentDesktopControlApprovalCopy(controlRequest, computerName)
    : undefined;
  const controlTitle = controlCopy?.title;
  const controlBody = controlCopy?.body;
  const controlAllow = controlCopy?.approveLabel;
  const controlDeny = controlCopy?.denyLabel;
  useEffect(() => {
    if (!controlRequestId || !controlTitle || !controlBody || !controlAllow || !controlDeny) return;
    return callouts.show({
      id: `${AGENT_DESKTOP_CONTROL_APPROVAL_CALLOUT_ID}${suffix}`,
      title: controlTitle,
      description: controlBody,
      priority: 250,
      dismissible: false,
      variant: "error",
      actions: [
        {
          label: controlDeny,
          onPress: () => onDecideControl(controlRequestId, "deny-control"),
          variant: "primary",
          testID: "agent-remote-desktop-control-deny",
        },
        {
          label: controlAllow,
          onPress: () => onDecideControl(controlRequestId, "approve-control"),
          variant: "secondary",
          testID: "agent-remote-desktop-control-approve",
        },
      ],
      testID: "agent-remote-desktop-control-approval",
    });
  }, [
    callouts,
    controlRequestId,
    controlTitle,
    controlBody,
    controlAllow,
    controlDeny,
    onDecideControl,
    suffix,
  ]);

  return null;
}
