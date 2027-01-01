// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Extracted from agent-stream/view; existing provider actions and plan/tool presentation retained.
import { permissionRequestTitle } from "@/agent-stream/permission-title";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { View, Text, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Check from "lucide-react-native/icons/check";
import X from "lucide-react-native/icons/x";
import { createAssistantImageOccurrenceKey } from "@/assistant-image/acquisition-cache";
import { MarkdownOccurrenceContext } from "@/components/markdown/occurrence-context";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useIsCompactFormFactor } from "@/constants/layout";
import { PlanCard } from "@/components/plan-card";
import { PluginFreeMarkdown } from "@/plugins/markdown-surface";
import { ToolCallDetailsContent } from "@/components/tool-call-details";
import { QuestionFormCard } from "@/components/question-form-card";
import { dismissChatNotifications } from "@/features/navigation/notifications/delivered";
import { useApprovalArmed, type ApprovalPlace } from "@/features/safety/approval-arrival";
import { ApprovalFactsBlock } from "@/features/safety/approval-facts";
import { useSessionStore } from "@/stores/session-store";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import type { Theme } from "@/styles/theme";
import type { PendingPermission } from "@/types/shared";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type {
  AgentPermissionAction,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";
import { BrowserPressCard } from "@/features/browser-access/browser-press-guard/press-card";
import { SiteLoginCredentialsCard, SiteLoginRememberCard } from "./site-login-card";
import { parseSiteLoginCredentialsPrompt, parseSiteLoginRememberPrompt } from "./site-login";
import { CheckoutVaultCard } from "./checkout-vault-card";
import { parseCheckoutVaultPrompt } from "./checkout-vault";
import { SecureKeysCard } from "./secure-keys-card";
import { parseSecureKeysPrompt } from "./secure-keys";
import {
  getPendingInputModel,
  pendingInputIdentity,
  isCurrentPendingInput,
  isRegisteredPendingInputModel,
} from "./model";

export interface PermissionRequestCardProps {
  serverId: string;
  permission: PendingPermission;
  client: DaemonClient | null;
  /** Where the card sits among others, for the arrival guard. Alone on its own when unset. */
  place?: ApprovalPlace;
}

/** A card that has just appeared under the finger does not take an answer yet. */
function useCardArmed({ serverId, permission, place }: PermissionRequestCardProps): boolean {
  const key = pendingInputIdentity(serverId, permission);
  return useApprovalArmed(key, place ?? { surface: key });
}

export function PermissionRequestCard(props: PermissionRequestCardProps) {
  const { agentId, request } = props.permission;
  const occurrenceContext = useMemo(
    () => ({
      occurrenceKey: createAssistantImageOccurrenceKey({
        agentId,
        itemId: `permission:${request.id}`,
      }),
    }),
    [agentId, request.id],
  );
  if (parseCheckoutVaultPrompt(props.permission.request)) {
    return (
      <CheckoutVaultRequestCard
        key={pendingInputIdentity(props.serverId, props.permission)}
        {...props}
      />
    );
  }
  if (parseSiteLoginCredentialsPrompt(props.permission.request)) {
    return (
      <SiteLoginRequestCard
        key={pendingInputIdentity(props.serverId, props.permission)}
        {...props}
      />
    );
  }
  if (parseSiteLoginRememberPrompt(props.permission.request)) {
    return (
      <SiteLoginRememberRequestCard
        key={pendingInputIdentity(props.serverId, props.permission)}
        {...props}
      />
    );
  }
  if (parseSecureKeysPrompt(props.permission.request)) {
    return (
      <SecureKeysRequestCard
        key={pendingInputIdentity(props.serverId, props.permission)}
        {...props}
      />
    );
  }
  return (
    <MarkdownOccurrenceContext.Provider value={occurrenceContext}>
      <PluginFreeMarkdown>
        <PermissionRequestCardContent
          key={pendingInputIdentity(props.serverId, props.permission)}
          {...props}
        />
      </PluginFreeMarkdown>
    </MarkdownOccurrenceContext.Provider>
  );
}

function CheckoutVaultRequestCard(props: PermissionRequestCardProps) {
  const { t } = useTranslation();
  const { request } = props.permission;
  const prompt = parseCheckoutVaultPrompt(request);
  const { state, canRespond, waitingForSync, isResponding, handleResponse } =
    usePendingInputResponse(props);
  const armed = useCardArmed(props);
  if (!prompt) return null;
  return (
    <CheckoutVaultCard
      prompt={prompt}
      disabled={isResponding || !armed}
      feedback={resolvePermissionFeedback(canRespond, waitingForSync, state.response, t)}
      onRespond={handleResponse}
    />
  );
}

function SiteLoginRequestCard(props: PermissionRequestCardProps) {
  const { t } = useTranslation();
  const { request } = props.permission;
  const prompt = parseSiteLoginCredentialsPrompt(request);
  const { state, canRespond, waitingForSync, isResponding, handleResponse } =
    usePendingInputResponse(props);
  const armed = useCardArmed(props);
  if (!prompt) return null;
  return (
    <SiteLoginCredentialsCard
      prompt={prompt}
      reason={
        request.description ??
        t("siteLogin.reason", { defaultValue: "This agent needs you to sign in to keep going." })
      }
      disabled={isResponding || !armed}
      feedback={resolvePermissionFeedback(canRespond, waitingForSync, state.response, t)}
      onRespond={handleResponse}
    />
  );
}

function SiteLoginRememberRequestCard(props: PermissionRequestCardProps) {
  const { t } = useTranslation();
  const { request } = props.permission;
  const prompt = parseSiteLoginRememberPrompt(request);
  const { state, canRespond, waitingForSync, isResponding, handleResponse } =
    usePendingInputResponse(props);
  const armed = useCardArmed(props);
  if (!prompt) return null;
  return (
    <SiteLoginRememberCard
      prompt={prompt}
      disabled={isResponding || !armed}
      feedback={resolvePermissionFeedback(canRespond, waitingForSync, state.response, t)}
      onRespond={handleResponse}
    />
  );
}

function SecureKeysRequestCard(props: PermissionRequestCardProps) {
  const { t } = useTranslation();
  const { request } = props.permission;
  const prompt = useMemo(() => parseSecureKeysPrompt(request), [request]);
  const { state, canRespond, waitingForSync, isResponding, handleResponse } =
    usePendingInputResponse(props);
  const armed = useCardArmed(props);
  if (!prompt) return null;
  return (
    <SecureKeysCard
      prompt={prompt}
      reason={request.description ?? ""}
      disabled={isResponding || !armed}
      feedback={resolvePermissionFeedback(canRespond, waitingForSync, state.response, t)}
      onRespond={handleResponse}
    />
  );
}

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const ThemedCheckIcon = withUnistyles(Check);
const ThemedXIcon = withUnistyles(X);

const primaryColorMapping = (theme: Theme) => ({
  color: theme.colors.foreground,
});
const mutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});

const pressableStyle = ({
  pressed,
  hovered = false,
}: PressableStateCallbackType & { hovered?: boolean }) => [
  permissionStyles.optionButton,
  hovered ? permissionStyles.optionButtonHovered : null,
  pressed ? permissionStyles.optionButtonPressed : null,
];

interface PermissionActionButtonProps {
  action: AgentPermissionAction;
  isRespondingAction: boolean;
  isResponding: boolean;
  armed: boolean;
  isPrimary: boolean;
  Icon: typeof ThemedCheckIcon;
  testID: string;
  onPress: (action: AgentPermissionAction) => void;
}

function PermissionActionButton({
  action,
  isRespondingAction,
  isResponding,
  armed,
  isPrimary,
  Icon,
  testID,
  onPress,
}: PermissionActionButtonProps) {
  const handlePress = useCallback(() => onPress(action), [onPress, action]);
  const optionTextStyle = isPrimary
    ? [permissionStyles.optionText, permissionStyles.optionTextPrimary]
    : permissionStyles.optionText;
  const colorMapping = isPrimary ? primaryColorMapping : mutedColorMapping;
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      style={pressableStyle}
      onPress={handlePress}
      disabled={isResponding || !armed}
    >
      {isRespondingAction ? (
        <ThemedLoadingSpinner size="small" uniProps={colorMapping} />
      ) : (
        <View style={permissionStyles.optionContent}>
          <View style={permissionStyles.optionIcon}>
            <Icon size={14} uniProps={colorMapping} />
          </View>
          <Text style={optionTextStyle}>{action.label}</Text>
        </View>
      )}
    </Pressable>
  );
}

function usePendingInputResponse({ serverId, permission, client }: PermissionRequestCardProps) {
  const model = getPendingInputModel(serverId, permission);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const session = useSessionStore((store) => store.sessions[serverId]);
  const generation = session?.clientGeneration;
  const runtime = getHostRuntimeStore();
  const subscribe = useCallback(
    (listener: () => void) => runtime.subscribe(serverId, listener),
    [runtime, serverId],
  );
  const currentConnection = useCallback(() => {
    const snapshot = runtime.getSnapshot(serverId);
    return Boolean(
      client?.isConnected &&
      snapshot?.client === client &&
      snapshot.connectionStatus === "online" &&
      snapshot.clientGeneration === generation &&
      runtime.hasCurrentAgentSnapshot(serverId),
    );
  }, [client, generation, runtime, serverId]);
  const synchronized = useSyncExternalStore(subscribe, currentConnection, currentConnection);
  const canRespond = Boolean(
    synchronized &&
    client?.isConnected &&
    session?.client === client &&
    session.hasHydratedAgents &&
    isCurrentPendingInput(serverId, permission, session.pendingPermissions),
  );
  const isResponding =
    !canRespond || state.response === "sending" || state.response === "awaiting-host";
  const handleResponse = useCallback(
    (response: AgentPermissionResponse) => {
      void model.respond({
        response,
        isCurrent: () => {
          const current = useSessionStore.getState().sessions[serverId];
          return Boolean(
            currentConnection() &&
            client?.isConnected &&
            current?.client === client &&
            current.clientGeneration === generation &&
            current.hasHydratedAgents &&
            isRegisteredPendingInputModel(serverId, permission, model) &&
            isCurrentPendingInput(serverId, permission, current.pendingPermissions),
          );
        },
        // Here, not after `respond`: the host can drop the request before it acknowledges.
        send: async (answer) => {
          const resolved = await client!.respondToPermissionAndWait(
            permission.agentId,
            permission.request.id,
            answer,
            15000,
            { answeredBy: "person" },
          );
          // The host keeps a key request open when it won't take this device's answer.
          if (
            answer.behavior === "allow" &&
            resolved.resolution.behavior === "deny" &&
            parseSecureKeysPrompt(permission.request)
          )
            throw new Error("The computer did not save the keys.");
          void dismissChatNotifications({ serverId, agentId: permission.agentId });
          return resolved;
        },
      });
    },
    [client, currentConnection, generation, model, permission, serverId],
  );

  const waitingForSync = Boolean(
    client?.isConnected && session?.client === client && !synchronized,
  );
  return { model, state, canRespond, waitingForSync, isResponding, handleResponse };
}

function resolvePermissionFeedback(
  canRespond: boolean,
  waitingForSync: boolean,
  response: string,
  t: ReturnType<typeof useTranslation>["t"],
): string | null {
  if (waitingForSync)
    return t("agentStream.permission.synchronizingRequest", {
      defaultValue: "Updating this request. Your answer is kept until this computer is ready.",
    });
  if (!canRespond)
    return t("agentStream.permission.unavailableRequest", {
      defaultValue: "This request is no longer available, or the computer is disconnected.",
    });
  if (response === "failed")
    return t("agentStream.permission.responseFailed", {
      defaultValue: "Could not resolve this request. Try again.",
    });
  if (response === "awaiting-host")
    return t("agentStream.permission.resolvingRequest", {
      defaultValue: "Response sent. Waiting for the computer to update this request.",
    });
  return null;
}

function resolvePermissionTitle(
  request: PermissionRequestCardProps["permission"]["request"],
  t: ReturnType<typeof useTranslation>["t"],
): string {
  if (request.kind === "plan") return t("agentStream.permission.plan");
  return permissionRequestTitle(request) ?? t("agentStream.permission.required");
}

function PermissionRequestCardContent(props: PermissionRequestCardProps) {
  const { serverId, permission, client } = props;
  const armed = useCardArmed(props);
  const { t } = useTranslation();
  const isMobile = useIsCompactFormFactor();

  const { request } = permission;
  const isPlanRequest = request.kind === "plan";
  const title = resolvePermissionTitle(request, t);
  const description = request.description ?? "";
  const resolvedToolCallDetail = useMemo(
    () =>
      request.detail ?? {
        type: "unknown" as const,
        input: request.input ?? null,
        output: null,
      },
    [request.detail, request.input],
  );
  const resolvedActions = useMemo((): AgentPermissionAction[] => {
    if (request.kind === "question") {
      return [];
    }
    if (Array.isArray(request.actions) && request.actions.length > 0) {
      return request.actions;
    }
    return [
      {
        id: "reject",
        label: t("agentStream.permission.deny"),
        behavior: "deny",
        variant: "danger",
        intent: "dismiss",
      },
      {
        id: "accept",
        label: isPlanRequest
          ? t("agentStream.permission.implement")
          : t("agentStream.permission.accept"),
        behavior: "allow",
        variant: "primary",
      },
    ];
  }, [isPlanRequest, request, t]);

  const planMarkdown = useMemo(() => {
    if (!request) {
      return undefined;
    }
    const planFromMetadata =
      typeof request.metadata?.planText === "string" ? request.metadata.planText : undefined;
    if (planFromMetadata) {
      return planFromMetadata;
    }
    const candidate = request.input?.["plan"];
    if (typeof candidate === "string") {
      return candidate;
    }
    return undefined;
  }, [request]);

  const { model, state, canRespond, waitingForSync, isResponding, handleResponse } =
    usePendingInputResponse({
      serverId,
      permission,
      client,
    });
  const [respondingActionId, setRespondingActionId] = useState<string | null>(null);

  const handleActionPress = useCallback(
    (action: AgentPermissionAction) => {
      if (isResponding || !armed) return;
      setRespondingActionId(action.id);
      if (action.behavior === "allow") {
        handleResponse({
          behavior: "allow",
          selectedActionId: action.id,
        });
        return;
      }
      handleResponse({
        behavior: "deny",
        selectedActionId: action.id,
        message: "Denied by user",
      });
    },
    [armed, handleResponse, isResponding],
  );

  const optionsContainerStyle = useMemo(
    () => [
      permissionStyles.optionsContainer,
      !isMobile && permissionStyles.optionsContainerDesktop,
    ],
    [isMobile],
  );

  const feedback = resolvePermissionFeedback(canRespond, waitingForSync, state.response, t);

  if (request.kind === "question") {
    // A failed answer is said inside the card, beside the answers it kept.
    const failed = canRespond && !waitingForSync && state.response === "failed";
    return (
      <View style={permissionStyles.section}>
        <QuestionFormCard
          serverId={serverId}
          permission={permission}
          onRespond={handleResponse}
          isResponding={isResponding}
          held={!armed}
          draftModel={model}
          responseError={failed ? t("message.question.responseFailed") : null}
        />
        {feedback && !failed ? (
          <Text accessibilityRole="alert" style={permissionStyles.description}>
            {feedback}
          </Text>
        ) : null}
        {state.persistence === "unavailable" ? (
          <Text accessibilityRole="alert" style={permissionStyles.description}>
            {t("agentStream.permission.draftSaveFailed", {
              defaultValue:
                "This answer could not be saved on this device. Keep Amble open to retain it.",
            })}
          </Text>
        ) : null}
      </View>
    );
  }

  if (request.metadata?.ambleBrowserPress) {
    return (
      <BrowserPressCard
        title={title}
        description={description}
        actions={resolvedActions}
        compact={isMobile}
        disabled={isResponding}
        sendingActionId={state.response === "sending" ? respondingActionId : null}
        feedback={feedback}
        onPress={handleActionPress}
      />
    );
  }

  const footer = (
    <>
      {feedback ? (
        <Text accessibilityRole="alert" style={permissionStyles.description}>
          {feedback}
        </Text>
      ) : null}
      <Text testID="permission-request-question" style={permissionStyles.question}>
        {t("agentStream.permission.question")}
      </Text>

      <View style={optionsContainerStyle}>
        {resolvedActions.map((action) => {
          const isPrimary = action.variant === "primary";
          const isRespondingAction =
            state.response === "sending" && respondingActionId === action.id;
          const Icon = action.behavior === "allow" ? ThemedCheckIcon : ThemedXIcon;
          let testID: string;
          if (action.behavior === "deny") testID = "permission-request-deny";
          else if (action.id === "accept" || action.id === "implement")
            testID = "permission-request-accept";
          else testID = `permission-request-action-${action.id}`;

          return (
            <PermissionActionButton
              key={action.id}
              action={action}
              isRespondingAction={isRespondingAction}
              isResponding={isResponding}
              armed={armed}
              isPrimary={isPrimary}
              Icon={Icon}
              testID={testID}
              onPress={handleActionPress}
            />
          );
        })}
      </View>
    </>
  );

  if (isPlanRequest && planMarkdown) {
    return (
      <PlanCard
        title={title}
        description={description}
        text={planMarkdown}
        outcome="pending"
        footer={footer}
        testID="permission-plan-card"
        disableOuterSpacing
      />
    );
  }

  return (
    <View style={permissionStyles.container}>
      <Text style={permissionStyles.title}>{title}</Text>

      {description ? <Text style={permissionStyles.description}>{description}</Text> : null}

      <ApprovalFactsBlock metadata={request.metadata} />

      {planMarkdown ? (
        <PlanCard
          title={t("agentStream.permission.proposedPlan")}
          text={planMarkdown}
          testID="permission-plan-card"
          disableOuterSpacing
        />
      ) : null}

      {!isPlanRequest ? (
        <ToolCallDetailsContent detail={resolvedToolCallDetail} maxHeight={200} />
      ) : null}

      {footer}
    </View>
  );
}

const permissionStyles = StyleSheet.create((theme) => ({
  container: {
    marginVertical: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.spacing[2],
    borderWidth: 1,
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.border,
  },
  title: {
    fontSize: theme.fontSize.base,
    lineHeight: 22,
    color: theme.colors.foreground,
  },
  description: {
    fontSize: theme.fontSize.base,
    lineHeight: 20,
    color: theme.colors.foregroundMuted,
  },
  section: {
    gap: theme.spacing[2],
  },
  sectionTitle: {
    fontSize: theme.fontSize.sm,
  },
  question: {
    fontSize: theme.fontSize.base,
    marginTop: theme.spacing[1],
    marginBottom: theme.spacing[1],
    color: theme.colors.foregroundMuted,
  },
  optionsContainer: {
    gap: theme.spacing[2],
  },
  optionsContainerDesktop: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    alignItems: "center",
    width: "100%",
  },
  optionButton: {
    maxWidth: "100%",
    minWidth: 0,
    flexShrink: 1,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    borderWidth: theme.borderWidth[1],
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.borderAccent,
  },
  optionButtonHovered: {
    backgroundColor: theme.colors.surface2,
  },
  optionButtonPressed: {
    opacity: 0.9,
  },
  optionContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    maxWidth: "100%",
    minWidth: 0,
  },
  // A long label wraps; the icon keeps its size beside it.
  optionIcon: {
    flexShrink: 0,
  },
  optionText: {
    flexShrink: 1,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
    color: theme.colors.foregroundMuted,
  },
  optionTextPrimary: {
    color: theme.colors.foreground,
  },
}));
