import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createResponsibilityModel, type ResponsibilityPorts } from "./model";
import type { ResponsibilitySelection } from "./draft";

export function useResponsibilityModel(
  target: ResponsibilitySelection,
  ports: ResponsibilityPorts,
  active: boolean,
) {
  const latest = useRef({ ports, active, authority: ports.authorityKey(), epoch: 0 });
  const authority = ports.authorityKey();
  const previous = latest.current;
  latest.current = {
    ports,
    active,
    authority,
    epoch: previous.epoch + Number(previous.active !== active || previous.authority !== authority),
  };
  const alive = useRef(false);
  const [model] = useState(() =>
    createResponsibilityModel(target, {
      execute: (request) => latest.current.ports.execute(request),
      connections: (request) => latest.current.ports.connections(request),
      drafts: ports.drafts,
      isCurrent: () => alive.current && latest.current.active && latest.current.ports.isCurrent(),
      authorityKey: () => `${latest.current.epoch}:${latest.current.ports.authorityKey()}`,
      sourceRulesSupported: () => latest.current.ports.sourceRulesSupported?.() === true,
      confirm: (input) => latest.current.ports.confirm(input),
      now: () => (latest.current.ports.now ?? Date.now)(),
      exactStop: (selection, record) =>
        latest.current.ports.exactStop?.(selection, record) ?? Promise.resolve(),
      openConversation: (selection) =>
        latest.current.ports.openConversation?.(selection) ?? Promise.resolve(),
      openConnections: (selection) => latest.current.ports.openConnections?.(selection),
      openSchedules: (selection) => latest.current.ports.openSchedules?.(selection),
    }),
  );
  useEffect(() => {
    alive.current = true;
    model.setActive(active);
    return () => {
      alive.current = false;
      model.setActive(false);
    };
  }, [model, active, authority]);
  return {
    model,
    state: useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot),
  };
}
