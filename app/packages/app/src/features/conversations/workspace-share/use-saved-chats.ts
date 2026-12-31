import { useCallback, useEffect, useState } from "react";
import { liveChats, savedChats } from "./guest-ports";
import type { SavedSharedChat } from "./saved-chats";

/** The device's saved shared chats, reloaded after a join or a removal. */
export function useSavedSharedChats() {
  const [chats, setChats] = useState<SavedSharedChat[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    setLoaded(false);
    try {
      setChats(await savedChats.list());
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  const remove = useCallback(
    async (shareId: string) => {
      // Stops its connection too.
      await liveChats.leave(shareId);
      await reload();
    },
    [reload],
  );
  return { chats, loaded, failed, reload, remove };
}
