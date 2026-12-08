import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

/**
 * A context that also reaches content drawn outside its provider. Phone sheets and their lists are
 * rendered through a portal that does not carry React context, so a Bot drawn there would otherwise
 * lose its chosen icon. A reader below a provider takes that provider's value; one outside takes the
 * value of the provider mounted last, and `initial` when none is mounted.
 */
export function createPortalContext<T>(initial: T) {
  const Context = createContext<T | null>(null);
  const mounted = new Map<object, T>();
  const listeners = new Set<() => void>();
  let latest = initial;
  const publish = () => {
    latest = [...mounted.values()].at(-1) ?? initial;
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const read = () => latest;

  function Provider({ value, children }: { value: T; children: ReactNode }) {
    const [key] = useState(() => ({}));
    useLayoutEffect(() => {
      mounted.set(key, value);
      publish();
    }, [key, value]);
    useLayoutEffect(
      () => () => {
        mounted.delete(key);
        publish();
      },
      [key],
    );
    return <Context value={value}>{children}</Context>;
  }

  function useValue(): T {
    const above = useContext(Context);
    const shared = useSyncExternalStore(subscribe, read, read);
    return above ?? shared;
  }

  return [Provider, useValue] as const;
}
