import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { AppMarkTile } from "./icons";

type BadgeVariant = "success" | "warning" | "muted" | "error";

export interface SignInCardAction {
  label: string;
  onPress(): void;
  disabled?: boolean;
  loading?: boolean;
  testID: string;
}

/**
 * The one-click way of connecting an app, shared by account connections and agent tools: who
 * it is, what Amble will see, and the one next action. The caller owns the state; this only
 * draws it.
 *
 * `primary` is the sign-in itself. `secondary` is what a state offers that is not a sign-in:
 * reopening or checking one that is under way, or disconnecting a finished one.
 *
 * The provider's mark stays in its tile, as the vendor drew it. The button is Amble's own and
 * carries no logo, so no vendor's button artwork is imitated or recoloured.
 */
export function SignInCard({
  id,
  name,
  caption,
  badge,
  access,
  account,
  message,
  error,
  primary,
  secondary,
  destructive = false,
  corner,
  children,
}: {
  id: string;
  name: string;
  /** "by Google". Omitted when it would only repeat the name. */
  caption?: string | null;
  badge: { label: string; variant: BadgeVariant };
  /** What Amble will be able to see, in a line or two. */
  access: string;
  /** Who is signed in, once someone is. */
  account?: string | null;
  /** Where the sign-in stands, when there is something to say. */
  message?: string | null;
  error?: string | null;
  primary?: SignInCardAction | null;
  secondary?: SignInCardAction | null;
  /** The secondary action removes access. */
  destructive?: boolean;
  /** The buttons of the card's top corner, above the badge. */
  corner?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={styles.card} testID="sign-in-card" accessibilityLiveRegion="polite">
      <View style={styles.identity}>
        <AppMarkTile id={id} name={name} size="sheet" />
        <View style={styles.identityText}>
          <Text style={styles.name}>{name}</Text>
          {caption ? <Text style={styles.muted}>{caption}</Text> : null}
        </View>
        <View style={styles.cornerColumn}>
          {corner ? <View style={styles.corner}>{corner}</View> : null}
          <StatusBadge label={badge.label} variant={badge.variant} />
        </View>
      </View>
      {account ? (
        <Text selectable style={styles.account}>
          {account}
        </Text>
      ) : null}
      <Text style={styles.muted}>{access}</Text>
      {children}
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {primary ? (
        <Button
          variant="default"
          onPress={primary.onPress}
          disabled={primary.disabled}
          loading={primary.loading}
          style={styles.action}
          testID={primary.testID}
        >
          {primary.label}
        </Button>
      ) : null}
      {secondary ? <SecondaryAction action={secondary} destructive={destructive} /> : null}
    </View>
  );
}

function SecondaryAction({
  action,
  destructive,
}: {
  action: SignInCardAction;
  destructive: boolean;
}) {
  return (
    <Button
      variant="outline"
      onPress={action.onPress}
      disabled={action.disabled}
      loading={action.loading}
      style={styles.action}
      textStyle={destructive ? styles.destructiveText : undefined}
      testID={action.testID}
    >
      {action.label}
    </Button>
  );
}

/** "Continue with Google". One key for every provider. */
export function useContinueWithLabel(provider: string): string {
  const { t } = useTranslation();
  return t("serviceConnections.actions.continueWith", { provider });
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  identity: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  cornerColumn: { alignItems: "flex-end", gap: theme.spacing[1] },
  // Pulls the buttons into the card's padding, so they sit in its corner.
  corner: { marginTop: -theme.spacing[3], marginRight: -theme.spacing[3] },
  identityText: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  account: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  message: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, lineHeight: 18 },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm, lineHeight: 18 },
  action: { alignSelf: "stretch" },
  destructiveText: { color: theme.colors.statusDanger },
}));
