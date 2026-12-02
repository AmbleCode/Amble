import type { FlyApiClient, FlyApiRequest, FlyApiResponse } from "./types.js";

interface FakeVolume {
  id: string;
  name: string;
  state: string;
  size_gb: number;
  encrypted: boolean;
}

interface FakeMachine {
  id: string;
  name: string;
  state: string;
  config: Record<string, unknown>;
}

interface FakeApp {
  name: string;
  org: string;
  network?: string;
  volumes: FakeVolume[];
  machines: FakeMachine[];
}

export interface FakeFlyApi extends FlyApiClient {
  readonly apps: Map<string, FakeApp>;
  readonly requests: FlyApiRequest[];
  /** Next request whose path contains `fragment` returns this status. */
  failNext(fragment: string, status: number): void;
}

/** In-memory Fly Machines API for tests. */
export function createFakeFlyApi(): FakeFlyApi {
  const apps = new Map<string, FakeApp>();
  const requests: FlyApiRequest[] = [];
  const failures: Array<{ fragment: string; status: number }> = [];
  let counter = 0;
  const id = (prefix: string) => `${prefix}${(++counter).toString(16).padStart(6, "0")}`;
  const ok = (body?: unknown, status = 200): FlyApiResponse => ({ status, body });

  function handle(req: FlyApiRequest): FlyApiResponse {
    const url = new URL(req.path, "https://fake.invalid");
    const parts = url.pathname.split("/").filter(Boolean); // v1 apps [app] [kind] [id] [action]
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (parts.length === 2) {
      if (req.method === "POST") {
        const name = String(body.name);
        apps.set(name, {
          name,
          org: String(body.org_slug),
          network: typeof body.network === "string" ? body.network : undefined,
          volumes: [],
          machines: [],
        });
        return ok(undefined, 201);
      }
      const org = url.searchParams.get("org_slug");
      return ok({
        apps: [...apps.values()].filter((a) => a.org === org).map((a) => ({ name: a.name })),
      });
    }
    const app = apps.get(parts[2] ?? "");
    if (!app) return ok(undefined, 404);
    if (parts.length === 3) return ok({ name: app.name });
    const kind = parts[3];
    if (kind === "volumes") {
      if (req.method === "POST") {
        const volume: FakeVolume = {
          id: id("vol_"),
          name: String(body.name),
          state: "created",
          size_gb: Number(body.size_gb),
          encrypted: body.encrypted === true,
        };
        app.volumes.push(volume);
        return ok(volume, 201);
      }
      return ok(app.volumes);
    }
    if (kind === "ip_assignments") return ok({}, 201);
    if (kind !== "machines") return ok(undefined, 404);
    if (parts.length === 4) {
      if (req.method === "POST") {
        const machine: FakeMachine = {
          id: id("mach"),
          name: String(body.name),
          state: "started",
          config: body.config as Record<string, unknown>,
        };
        app.machines.push(machine);
        return ok(machine, 201);
      }
      return ok(app.machines);
    }
    const machine = app.machines.find((m) => m.id === parts[4]);
    if (!machine) return ok(undefined, 404);
    const action = parts[5];
    if (req.method === "DELETE") {
      app.machines.splice(app.machines.indexOf(machine), 1);
      return ok();
    }
    if (action === "stop") machine.state = "stopped";
    else if (action === "start") machine.state = "started";
    else if (action !== "wait") return ok(undefined, 404);
    return ok();
  }

  return {
    apps,
    requests,
    failNext(fragment, status) {
      failures.push({ fragment, status });
    },
    async request(req) {
      requests.push(req);
      const index = failures.findIndex((f) => req.path.includes(f.fragment));
      if (index >= 0) {
        const [failure] = failures.splice(index, 1);
        return { status: failure!.status, body: { error: "secret-bearing body" } };
      }
      return handle(req);
    },
  };
}
