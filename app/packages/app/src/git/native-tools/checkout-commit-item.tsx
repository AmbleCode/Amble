import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { gitCommitOp } from "@getpaseo/protocol/git-history/graph";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useToast } from "@/contexts/toast-context";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { invalidateCheckoutGitQueriesForClient } from "@/git/query-keys";
import { confirmDialog } from "@/utils/confirm-dialog";

/** Checks out one commit, leaving no branch, after the person confirms. */
export function CheckoutCommitItem({
  serverId,
  cwd,
  commit,
  disabled,
  onCheckedOut,
}: {
  serverId: string;
  cwd: string;
  commit: string;
  disabled: boolean;
  onCheckedOut?: () => void;
}) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const supported = useHostFeature(serverId, "sidebarStatsAndGitHistory");
  const toast = useToast();
  const queryClient = useQueryClient();
  const checkout = useCallback(async () => {
    const sha = commit.slice(0, 7);
    const confirmed = await confirmDialog({
      title: t("builtInTools.branchGraph.checkoutTitle", { sha }),
      message: t("builtInTools.branchGraph.checkoutMessage"),
      confirmLabel: t("builtInTools.branchGraph.checkoutConfirm"),
      cancelLabel: t("builtInTools.branchGraph.cancel"),
    });
    if (!confirmed || !client) return;
    try {
      const { error } = gitCommitOp.output.parse(
        await client.runGitHistory("write", {
          cwd,
          op: gitCommitOp.name,
          input: { op: "checkout", hash: commit },
        }),
      );
      if (error) {
        toast.error(error);
        return;
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
      return;
    }
    toast.show(t("builtInTools.branchGraph.checkedOut", { sha }));
    await invalidateCheckoutGitQueriesForClient(queryClient, { serverId, cwd });
    onCheckedOut?.();
  }, [commit, serverId, cwd, client, t, toast, queryClient, onCheckedOut]);
  const press = useCallback(() => {
    void checkout();
  }, [checkout]);
  if (!supported) return null;
  return (
    <DropdownMenuItem onSelect={press} disabled={disabled} testID="git-checkout-commit">
      {t("builtInTools.branchGraph.checkout")}
    </DropdownMenuItem>
  );
}
