/** @vitest-environment jsdom */
import { useEffect, useLayoutEffect, type ReactNode } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { WorkspaceToolsModelsProvider, WorkspaceToolsPresentation } from "./models-provider";

// Exercise the real presentation owner without creating host sessions or models.
vi.mock("@/features/work-tracking/workspace-board", () => ({
  WorkspaceBoardHostModelsProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/features/workspaces/workspace-environments", () => ({
  WorkspaceEnvironmentsHostModelsProvider: ({ children }: { children: ReactNode }) => children,
}));

afterEach(cleanup);

type SurfaceName = "route" | "catalog";
type EffectPhase = "layout" | "passive";
interface Ports {
  owner: Record<EffectPhase, SurfaceName | null>;
  events: string[];
}
function createPorts(): Ports {
  return { owner: { layout: null, passive: null }, events: [] };
}

function bind(
  ports: Ports,
  phase: EffectPhase,
  name: SurfaceName,
  active: boolean,
  revision: number,
) {
  // Model adapters can detach even from an inactive effect. The presentation
  // boundary must prevent a displaced adapter from running that effect again.
  if (!active) {
    ports.owner[phase] = null;
    ports.events.push(`${phase}:inactive:${name}:${revision}`);
    return;
  }
  ports.owner[phase] = name;
  ports.events.push(`${phase}:bind:${name}:${revision}`);
  return () => {
    ports.owner[phase] = null;
    ports.events.push(`${phase}:detach:${name}:${revision}`);
  };
}

function InstrumentedAdapter({
  ports,
  name,
  active,
  revision,
}: {
  ports: Ports;
  name: SurfaceName;
  active: boolean;
  revision: number;
}) {
  useLayoutEffect(
    () => bind(ports, "layout", name, active, revision),
    [ports, name, active, revision],
  );
  useEffect(() => bind(ports, "passive", name, active, revision), [ports, name, active, revision]);
  return (
    <div hidden={!active}>
      <input aria-label={`${name} draft`} defaultValue="" />
    </div>
  );
}

interface SurfaceState {
  shown: boolean;
  active: boolean;
  revision: number;
}
const ACTIVE_SURFACE = { active: true } as const;
const INACTIVE_SURFACE = { active: false } as const;
const UPDATED_INACTIVE_SURFACE = { active: false, revision: 1 } as const;
const UNMOUNTED_SURFACE = { shown: false } as const;

function Surface({
  ports,
  name,
  shown = true,
  active = false,
  revision = 0,
}: { ports: Ports; name: SurfaceName } & Partial<SurfaceState>) {
  if (!shown) return null;
  return (
    <WorkspaceToolsPresentation active={active}>
      <InstrumentedAdapter ports={ports} name={name} active={active} revision={revision} />
    </WorkspaceToolsPresentation>
  );
}

function Surfaces({
  ports,
  route = ACTIVE_SURFACE,
  catalog,
}: {
  ports: Ports;
  route?: Partial<SurfaceState>;
  catalog?: Partial<SurfaceState>;
}) {
  return (
    <WorkspaceToolsModelsProvider>
      <Surface ports={ports} name="route" {...route} />
      <Surface ports={ports} name="catalog" {...catalog} />
    </WorkspaceToolsModelsProvider>
  );
}

test("the same surface retains its input draft while hidden and resumes its effects", () => {
  const ports = createPorts();
  const view = render(<Surfaces ports={ports} />);
  const input = view.getByLabelText("route draft") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "Keep my unsaved recipe" } });

  view.rerender(<Surfaces ports={ports} route={INACTIVE_SURFACE} />);
  expect(view.getByLabelText("route draft")).toBe(input);
  expect(input.value).toBe("Keep my unsaved recipe");
  expect(input.parentElement?.hidden).toBe(true);
  expect(ports.owner).toEqual({ layout: null, passive: null });
  expect(view.queryByLabelText("catalog draft")).toBeNull();

  view.rerender(<Surfaces ports={ports} route={ACTIVE_SURFACE} />);
  expect(view.getByLabelText("route draft")).toBe(input);
  expect(input.value).toBe("Keep my unsaved recipe");
  expect(input.parentElement?.hidden).toBe(false);
  expect(ports.owner).toEqual({ layout: "route", passive: "route" });
});

test("a new surface cleans up the previous adapters before binding either effect phase", () => {
  const ports = createPorts();
  const view = render(<Surfaces ports={ports} />);
  ports.events.length = 0;

  // Focus notifications can overlap. A new claimant must still displace the
  // previous surface before either adapter gets the shared models' ports.
  view.rerender(<Surfaces ports={ports} catalog={ACTIVE_SURFACE} />);

  expect(view.queryByLabelText("route draft")).toBeNull();
  expect(view.getByLabelText("catalog draft")).toBeTruthy();
  for (const phase of ["layout", "passive"] as const) {
    const detached = ports.events.indexOf(`${phase}:detach:route:0`);
    const bound = ports.events.indexOf(`${phase}:bind:catalog:0`);
    expect(detached).toBeGreaterThanOrEqual(0);
    expect(bound).toBeGreaterThan(detached);
  }
  expect(ports.owner).toEqual({ layout: "catalog", passive: "catalog" });
});

test("an inactive displaced surface cannot detach the current owner's effects on rerender", () => {
  const ports = createPorts();
  const view = render(<Surfaces ports={ports} />);
  view.rerender(<Surfaces ports={ports} route={INACTIVE_SURFACE} catalog={ACTIVE_SURFACE} />);
  const input = view.getByLabelText("catalog draft");
  const settledEvents = [...ports.events];

  view.rerender(
    <Surfaces ports={ports} route={UPDATED_INACTIVE_SURFACE} catalog={ACTIVE_SURFACE} />,
  );

  expect(view.queryByLabelText("route draft")).toBeNull();
  expect(view.getByLabelText("catalog draft")).toBe(input);
  expect(ports.events).toEqual(settledEvents);
  expect(ports.owner).toEqual({ layout: "catalog", passive: "catalog" });
});

test("unmounting a displaced claimant cannot release the replacement's ownership", () => {
  const ports = createPorts();
  const view = render(<Surfaces ports={ports} />);
  view.rerender(<Surfaces ports={ports} route={INACTIVE_SURFACE} catalog={ACTIVE_SURFACE} />);
  const input = view.getByLabelText("catalog draft") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "Replacement draft" } });
  const settledEvents = [...ports.events];

  view.rerender(<Surfaces ports={ports} route={UNMOUNTED_SURFACE} catalog={ACTIVE_SURFACE} />);

  expect(view.getByLabelText("catalog draft")).toBe(input);
  expect(input.value).toBe("Replacement draft");
  expect(ports.events).toEqual(settledEvents);
  expect(ports.owner).toEqual({ layout: "catalog", passive: "catalog" });
});

test("the current claimant cleans up on unmount and a later claim can bind safely", () => {
  const ports = createPorts();
  const view = render(<Surfaces ports={ports} />);
  view.rerender(<Surfaces ports={ports} route={INACTIVE_SURFACE} catalog={ACTIVE_SURFACE} />);
  ports.events.length = 0;

  view.rerender(<Surfaces ports={ports} route={INACTIVE_SURFACE} catalog={UNMOUNTED_SURFACE} />);
  expect(view.queryByLabelText("route draft")).toBeNull();
  expect(view.queryByLabelText("catalog draft")).toBeNull();
  expect(ports.owner).toEqual({ layout: null, passive: null });
  expect(ports.events).toEqual(["layout:detach:catalog:0", "passive:detach:catalog:0"]);

  view.rerender(<Surfaces ports={ports} route={ACTIVE_SURFACE} catalog={UNMOUNTED_SURFACE} />);
  expect(view.getByLabelText("route draft")).toBeTruthy();
  expect(ports.owner).toEqual({ layout: "route", passive: "route" });
  ports.events.length = 0;
  view.unmount();
  expect(ports.owner).toEqual({ layout: null, passive: null });
  expect(ports.events).toEqual(["layout:detach:route:0", "passive:detach:route:0"]);
});

for (const dismissed of ["hidden", "unmounted"] as const) {
  test(`restores an already-active pane after the newer surface is ${dismissed}`, () => {
    const ports = createPorts();
    const view = render(<Surfaces ports={ports} />);
    view.rerender(<Surfaces ports={ports} catalog={ACTIVE_SURFACE} />);
    expect(ports.owner).toEqual({ layout: "catalog", passive: "catalog" });
    ports.events.length = 0;

    view.rerender(
      <Surfaces
        ports={ports}
        catalog={dismissed === "hidden" ? INACTIVE_SURFACE : UNMOUNTED_SURFACE}
      />,
    );

    expect(view.getByLabelText("route draft")).toBeTruthy();
    expect(ports.owner).toEqual({ layout: "route", passive: "route" });
    for (const phase of ["layout", "passive"] as const) {
      const detached = ports.events.indexOf(`${phase}:detach:catalog:0`);
      const bound = ports.events.indexOf(`${phase}:bind:route:0`);
      expect(detached).toBeGreaterThanOrEqual(0);
      expect(bound).toBeGreaterThan(detached);
    }
  });
}
