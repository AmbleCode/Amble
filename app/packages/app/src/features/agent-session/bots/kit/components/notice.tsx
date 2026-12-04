import type { ReactNode } from "react";
import { Alert, type AlertVariant } from "@/components/ui/alert";

const ALERT_VARIANT: Record<"danger" | "warning" | "info", AlertVariant> = {
  danger: "error",
  warning: "warning",
  info: "default",
};

/**
 * A line that says something went wrong, or needs the person, and what to do next: `danger` for
 * what failed, `warning` for what waits on them, `info` for no color at all. `details` is accepted
 * for shared screens; Amble has no share-details sheet, so it draws nothing.
 */
export function Notice({
  tone = "danger",
  message,
  action,
  testID,
}: {
  tone?: "danger" | "warning" | "info";
  message?: string;
  action?: ReactNode;
  details?: boolean;
  testID?: string;
}) {
  if (!message) return null;
  return (
    <Alert variant={ALERT_VARIANT[tone]} description={message} testID={testID}>
      {action}
    </Alert>
  );
}
