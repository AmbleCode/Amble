import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { createWebConnectionModel, type WebConnectionClient } from "./web-connection-model";

export function useWebConnection(
  cwd: string,
  inputs: {
    client: WebConnectionClient | null;
    visible: boolean;
    onProviders: Parameters<
      ReturnType<typeof createWebConnectionModel>["setInputs"]
    >[0]["onProviders"];
  },
) {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const [model] = useState(() =>
    createWebConnectionModel(cwd, (id) => tRef.current(`storePublishTools.web.connection.${id}`)),
  );
  const { client, visible, onProviders } = inputs;
  useEffect(() => {
    model.setInputs({ client, visible, onProviders });
  }, [model, client, visible, onProviders]);
  useEffect(() => () => model.close(), [model]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  return { model, state };
}
