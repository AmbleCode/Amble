import { useCallback, useRef, useState } from "react";
import { Image } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { useFilePicker } from "@/hooks/use-file-picker";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useToast } from "@/contexts/toast-context";
import {
  localIconKey,
  localProjectIcons,
  projectIconDataUri,
  useLocalProjectIcons,
} from "./local-icon-store";
import { readIconUpload, saveLocalIconChoice } from "./icon-choice";

/** Only composed in project surfaces backed by owner/developer project discovery. */
export function ProjectIconMenuItems({
  serverId,
  projectId,
  localOnly = false,
}: {
  serverId: string;
  projectId: string;
  /** Restricted Settings retain device-local icon choices without host writes. */
  localOnly?: boolean;
}) {
  const { pickFiles } = useFilePicker();
  const localDaemon = useLocalDaemonServerIdState();
  const localServerId = localDaemon.status === "resolved" ? localDaemon.serverId : null;
  const client = useHostRuntimeClient(serverId);
  const overrides = useLocalProjectIcons();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const change = useCallback(
    async (reset: boolean) => {
      if (pending.current) return;
      if (localDaemon.status !== "resolved") {
        toast.error("Could not identify this computer yet. Try again in a moment.");
        return;
      }
      pending.current = true;
      setBusy(true);
      try {
        const file = reset ? null : (await pickFiles())?.[0];
        if (!reset && !file) return;
        const icon = file ? readIconUpload(await file.readBytes(512 * 1024)) : null;
        if (icon) {
          const dimensions = await new Promise<{ width: number; height: number }>(
            (resolve, reject) => {
              Image.getSize(
                projectIconDataUri(icon)!,
                (width, height) => resolve({ width, height }),
                reject,
              );
            },
          );
          if (
            dimensions.width <= 0 ||
            dimensions.width !== dimensions.height ||
            dimensions.width > 1024
          )
            throw new Error("Choose a square image up to 1024 × 1024.");
        }
        await saveLocalIconChoice({
          serverId,
          projectId,
          localServerId: localOnly ? null : localServerId,
          icon,
          client,
          store: localProjectIcons,
        });
        await queryClient.invalidateQueries({ queryKey: ["projectIcon", serverId] });
        await queryClient.invalidateQueries({ queryKey: ["projects"] });
        toast.show(reset ? "Original app icon restored." : "App icon saved on this computer.", {
          variant: "success",
        });
      } catch {
        console.warn("PROJECT_ICON_SAVE_FAILED");
        toast.error(
          "Could not save the icon. Choose a square PNG, JPEG, WebP, GIF or ICO up to 512 KB and 1024 × 1024, then retry.",
        );
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [
      client,
      localDaemon.status,
      localServerId,
      localOnly,
      pickFiles,
      projectId,
      queryClient,
      serverId,
      toast,
    ],
  );
  const choose = useCallback(() => {
    void change(false);
  }, [change]);
  const reset = useCallback(() => {
    void change(true);
  }, [change]);
  const canReset =
    (!localOnly && serverId === localServerId) ||
    Boolean(overrides[localIconKey(serverId, projectId)]);
  return (
    <>
      <DropdownMenuLabel>App icon on this computer</DropdownMenuLabel>
      <DropdownMenuItem onSelect={choose} disabled={busy}>
        Choose app icon…
      </DropdownMenuItem>
      {canReset ? (
        <DropdownMenuItem onSelect={reset} disabled={busy}>
          Use original icon
        </DropdownMenuItem>
      ) : null}
    </>
  );
}
