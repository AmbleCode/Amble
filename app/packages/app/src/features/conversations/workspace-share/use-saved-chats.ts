import { useCallback, useEffect, useState } from "react";
import { savedChats } from "./guest-ports";
import type { SavedSharedChat } from "./saved-chats";

/** The device's saved shared chats, reloaded after a join or a removal. */
export function useSavedSharedChats() {
  const [chats, setChats] = useState<SavedSharedChat[]>([]);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    setChats(await savedChats.list().catch(() => []));
    setLoaded(true);
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  const remove = useCallback(
    async (shareId: string) => {
      await savedChats.remove(shareId);
      await reload();
    },
    [reload],
  );
  return { chats, loaded, reload, remove };
}
