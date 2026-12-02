import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DropdownMenuItem, useDropdownMenuClose } from "@/components/ui/dropdown-menu";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import { markdownExportName } from "../native-editor/index";
import type { Page, DotsData } from "../model";
import { ChordsExtensionSlot, type ChordsExtensionSlotProps } from "./slot";
import { useChordsScope } from "./host";
type Format = Parameters<
  Extract<ChordsExtensionSlotProps, { slot: "export-formats" }>["render"]
>[0];
function ExportItem({
  format,
  title,
  isCurrent,
}: {
  format: Format;
  title: string;
  isCurrent(): boolean;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = useDropdownMenuClose();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const save = useCallback(async () => {
    setPending(true);
    setFailed(false);
    try {
      const result = await format.convert();
      if (!result || !alive.current || !isCurrent()) return;
      const saved = await saveFileToDevice(
        new TextEncoder().encode(result.contents),
        `${markdownExportName(title).slice(0, -3)}.${result.extension}`,
        {
          maximumBytes: 400000,
          mimeType: result.mimeType,
          isActive: () => alive.current && isCurrent(),
        },
      );
      if (saved && alive.current && isCurrent()) close();
    } catch {
      if (alive.current) setFailed(true);
    } finally {
      if (alive.current) setPending(false);
    }
  }, [format, title, isCurrent, close]);
  return (
    <DropdownMenuItem closeOnSelect={false} onSelect={save} disabled={pending}>
      {failed ? "Could not save file. Retry. DOTS_EXPORT_FAILED" : format.contribution.label}
    </DropdownMenuItem>
  );
}
export function ChordsPageExports({
  page,
  data,
  active,
}: {
  page: Page;
  data: DotsData;
  active: boolean;
}) {
  const space = data.spaces.find((entry) => entry.id === page.spaceId);
  const selection = useMemo(
    () => ({
      space: { id: page.spaceId, name: space?.name ?? "" },
      page: { id: page.id, title: page.title },
    }),
    [page.spaceId, page.id, page.title, space?.name],
  );
  const scope = useChordsScope(
    space?.hostBinding?.serverId ?? null,
    selection,
    active && data.selectedPageId === page.id,
  );
  const current = useRef({ scope, page });
  current.current = { scope, page };
  const identity = JSON.stringify([scope.serverId, page.id, page.revision]);
  const isCurrent = useCallback(
    () =>
      current.current.scope.access === "allowed" &&
      current.current.scope.visible &&
      JSON.stringify([
        current.current.scope.serverId,
        current.current.page.id,
        current.current.page.revision,
      ]) === identity,
    [identity],
  );
  const markdown = useCallback(() => current.current.page.content, []);
  const render = useCallback(
    (format: Format) => <ExportItem format={format} title={page.title} isCurrent={isCurrent} />,
    [page.title, isCurrent],
  );
  return (
    <ChordsExtensionSlot {...scope} slot="export-formats" getMarkdown={markdown} render={render} />
  );
}
