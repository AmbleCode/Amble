import type { PluginAmbleApi } from "./reference-api.js";
import { createContext, useContext, type ReactNode } from "react";

const AmbleApiContext = createContext<PluginAmbleApi | null>(null);

export function useAmbleContextValue(): PluginAmbleApi | null {
  return useContext(AmbleApiContext);
}

export function AmbleApiProvider({
  children,
  amble,
}: {
  children: ReactNode;
  amble: PluginAmbleApi;
}) {
  return <AmbleApiContext.Provider value={amble}>{children}</AmbleApiContext.Provider>;
}

export function useAmble(): PluginAmbleApi {
  const amble = useAmbleContextValue();
  if (!amble) throw new Error("useAmble must run inside a contributed plugin surface");
  return amble;
}
