import { useEffect, useMemo, useState } from "react";
import type { Dot } from "../agent-session/bots/model";
import { customIdOfChoice } from "../agent-session/bots/pets/custom-pets";
import { useHostPetsStore } from "../agent-session/bots/pets/host-pets";
import { carPlayPetSource } from "./bot-pictures";
import { renderCarPlayPictureFile } from "./bot-picture-files";

/** The latest picture made for each Bot; older files of that Bot are deleted when it is made. */
const rendered = new Map<string, { key: string; uri: string }>();

/**
 * A picture file for each Bot whose Pet the phone can draw, keyed by Bot id. A Bot with no Pet,
 * or whose Pet sheet has not arrived, is absent and the car keeps its orb or symbol. Files are
 * made again when the Bot's Pet changes or its sheet is replaced.
 */
export function useCarPlayBotPictures(
  dots: readonly Pick<Dot, "id" | "mascot">[],
  enabled: boolean,
): ReadonlyMap<string, string> {
  const sheets = useHostPetsStore((state) => state.sheets);
  const [files, setFiles] = useState<ReadonlyMap<string, string>>(new Map());

  // Imported Pets live on the person's computers: ask for each sheet a Bot needs.
  useEffect(() => {
    if (!enabled) return;
    for (const dot of dots) {
      const id = customIdOfChoice(dot.mascot);
      if (id && !sheets[id]) void useHostPetsStore.getState().ensureSheet(id);
    }
  }, [dots, enabled, sheets]);

  const wanted = useMemo(
    () =>
      enabled
        ? dots.flatMap((dot) => {
            const source = carPlayPetSource(dot.mascot, sheets);
            return source ? [{ botId: dot.id, ...source }] : [];
          })
        : [],
    [dots, enabled, sheets],
  );
  const signature = wanted.map((row) => `${row.botId}|${row.key}`).join("\n");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const next = new Map<string, string>();
      for (const row of wanted) {
        const known = rendered.get(row.botId);
        let uri = known?.key === row.key ? known.uri : undefined;
        if (!uri) {
          uri =
            (await renderCarPlayPictureFile(row.botId, row.uri, row.key)) ??
            undefined;
          if (uri) rendered.set(row.botId, { key: row.key, uri });
        }
        if (uri) next.set(row.botId, uri);
      }
      if (!cancelled) setFiles(next);
    })();
    return () => {
      cancelled = true;
    };
    // `signature` stands for `wanted`: a new array with the same rows must not redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return files;
}
