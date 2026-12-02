import { describe, expect, test, vi } from "vitest";
import {
  ContainerCliRuntime,
  TEMPORARY_CONTAINER_EXPIRES_LABEL,
  TEMPORARY_CONTAINER_LABEL,
  type ContainerCommandResult,
  type ContainerCommandRunner,
} from "./runtime.js";

const NOW = new Date("2026-09-21T10:00:00.000Z");

function ok(stdout: string): ContainerCommandResult {
  return { stdout, stderr: "", exitCode: 0 };
}

function fail(exitCode = 1): ContainerCommandResult {
  return { stdout: "", stderr: "command failed", exitCode };
}

function dockerListLine(input: {
  id: string;
  name: string;
  image?: string;
  expiresAt?: string | null;
}): string {
  const labels = [`${TEMPORARY_CONTAINER_LABEL}=true`];
  if (input.expiresAt) {
    labels.push(`${TEMPORARY_CONTAINER_EXPIRES_LABEL}=${input.expiresAt}`);
  }
  return JSON.stringify({
    ID: input.id,
    Names: input.name,
    Image: input.image ?? "alpine:latest",
    State: "running",
    Status: "Up 1 minute",
    CreatedAt: "2026-09-21T09:59:00.000Z",
    Labels: labels.join(","),
  });
}

function createRuntime(runner: ContainerCommandRunner) {
  return new ContainerCliRuntime({
    runner,
    now: () => NOW,
    randomSuffix: () => "abc123",
  });
}

describe("ContainerCliRuntime", () => {
  test("probe prefers docker and caches the detected runtime", async () => {
    const run = vi.fn(async (_command: string, args: readonly string[]) =>
      args[0] === "version" ? ok("27.1.1\n") : fail(),
    );
    const runtime = createRuntime({ run });

    await expect(runtime.probe()).resolves.toEqual({
      available: true,
      runtime: "docker",
      version: "27.1.1",
    });
    await runtime.probe();
    expect(run).toHaveBeenCalledTimes(1);
  });

  test("probe falls back to podman and reports an absent runtime", async () => {
    const podmanRun = vi.fn(async (command: string, args: readonly string[]) => {
      if (command === "docker") return fail(127);
      return args[0] === "version" ? ok("5.0.1\n") : fail();
    });
    await expect(createRuntime({ run: podmanRun }).probe()).resolves.toEqual({
      available: true,
      runtime: "podman",
      version: "5.0.1",
    });

    const absentRun = vi.fn(async () => fail(127));
    await expect(createRuntime({ run: absentRun }).probe()).resolves.toEqual({
      available: false,
      runtime: null,
      version: null,
    });
  });

  test("a slow Docker Desktop startup still detects the installed runtime", async () => {
    const run = vi.fn(
      async (command: string, args: readonly string[], options: { timeoutMs: number }) => {
        if (command !== "docker" || args[0] !== "version") return fail(127);
        // The real runner aborts a command once its timeout elapses. A cold
        // Docker Desktop response can take longer than the former five seconds.
        return options.timeoutMs >= 6_000 ? ok("28.1.1\n") : fail();
      },
    );

    await expect(createRuntime({ run }).probe()).resolves.toEqual({
      available: true,
      runtime: "docker",
      version: "28.1.1",
    });
  });

  test("the running scope lists every running container with ports and no label filter", async () => {
    const run = vi.fn(async (_command: string, args: readonly string[]) => {
      if (args[0] === "version") return ok("27.1.1\n");
      return ok(
        JSON.stringify({
          ID: "web1",
          Names: "/web",
          Image: "nginx:latest",
          State: "running",
          Status: "Up 5 minutes",
          Ports: "0.0.0.0:8080->80/tcp",
          CreatedAt: "2026-09-21T09:00:00.000Z",
        }),
      );
    });
    const result = await createRuntime({ run }).list("running");

    expect(run).toHaveBeenCalledWith("docker", ["ps", "--size", "--format", "{{json .}}"], {
      timeoutMs: expect.any(Number),
    });
    expect(result.containers).toEqual([
      {
        id: "web1",
        name: "web",
        image: "nginx:latest",
        state: "running",
        status: "Up 5 minutes",
        ports: "0.0.0.0:8080->80/tcp",
        createdAt: "2026-09-21T09:00:00.000Z",
        expiresAt: null,
      },
    ]);
  });

  test("the all scope includes stopped containers and merges live resource usage", async () => {
    const run = vi.fn(async (_command: string, args: readonly string[]) => {
      if (args[0] === "version") return ok("27.1.1\n");
      if (args[0] === "stats") {
        return ok(
          JSON.stringify({
            ID: "web1",
            Name: "web",
            CPUPerc: "1.25%",
            MemUsage: "32MiB / 1GiB",
            MemPerc: "3.13%",
          }),
        );
      }
      return ok(
        JSON.stringify({
          ID: "web1",
          Names: "web",
          Image: "nginx:latest",
          State: "exited",
          Status: "Exited (0) 1 minute ago",
          Command: '"nginx -g daemon off;"',
          Size: "24MB (virtual 190MB)",
          CreatedAt: "2026-09-21T09:00:00.000Z",
        }),
      );
    });
    const result = await createRuntime({ run }).list("all");

    expect(run).toHaveBeenCalledWith("docker", ["ps", "-a", "--size", "--format", "{{json .}}"], {
      timeoutMs: expect.any(Number),
    });
    expect(result.containers[0]).toMatchObject({
      state: "exited",
      command: '"nginx -g daemon off;"',
      size: "24MB (virtual 190MB)",
      cpuPercent: 1.25,
      memoryUsage: "32MiB / 1GiB",
      memoryPercent: 3.13,
    });
  });

  test("list parses docker JSON lines and returns only Amble labeled containers", async () => {
    const run = vi.fn(async (_command: string, args: readonly string[]) => {
      if (args[0] === "version") return ok("27.1.1\n");
      return ok(
        [
          dockerListLine({
            id: "abc123",
            name: "amble-tmp-abc123",
            expiresAt: "2026-09-21T11:00:00.000Z",
          }),
          "not json",
        ].join("\n"),
      );
    });
    const result = await createRuntime({ run }).list();

    expect(run).toHaveBeenCalledWith(
      "docker",
      ["ps", "-a", "--filter", `label=${TEMPORARY_CONTAINER_LABEL}=true`, "--format", "{{json .}}"],
      { timeoutMs: expect.any(Number) },
    );
    expect(result.status).toEqual({ available: true, runtime: "docker", version: "27.1.1" });
    expect(result.containers).toEqual([
      {
        id: "abc123",
        name: "amble-tmp-abc123",
        image: "alpine:latest",
        state: "running",
        status: "Up 1 minute",
        createdAt: "2026-09-21T09:59:00.000Z",
        expiresAt: "2026-09-21T11:00:00.000Z",
      },
    ]);
  });

  test("list parses a podman JSON array and normalizes its field names", async () => {
    const run = vi.fn(async (command: string, args: readonly string[]) => {
      if (args[0] === "version") {
        return command === "docker" ? fail(127) : ok("5.0.1\n");
      }
      return ok(
        JSON.stringify([
          {
            Id: "def456",
            Names: ["amble-tmp-def456"],
            Image: "busybox:latest",
            State: "running",
            Status: "Up 2 minutes",
            Created: 1758448800,
            Labels: {
              [TEMPORARY_CONTAINER_LABEL]: "true",
              [TEMPORARY_CONTAINER_EXPIRES_LABEL]: "2026-09-21T11:00:00.000Z",
            },
          },
        ]),
      );
    });
    const result = await createRuntime({ run }).list();

    expect(result.containers).toEqual([
      {
        id: "def456",
        name: "amble-tmp-def456",
        image: "busybox:latest",
        state: "running",
        status: "Up 2 minutes",
        createdAt: new Date(1758448800 * 1000).toISOString(),
        expiresAt: "2026-09-21T11:00:00.000Z",
      },
    ]);
  });

  test("create runs a self-expiring container and verifies it through list", async () => {
    const record = dockerListLine({ id: "abc123", name: "amble-tmp-abc123" });
    const run = vi.fn(async (_command: string, args: readonly string[]) => {
      if (args[0] === "version") return ok("27.1.1\n");
      if (args[0] === "run") return ok("abc123\n");
      return ok(record);
    });
    const created = await createRuntime({ run }).create({
      image: "alpine:latest",
      name: "",
      ttlMinutes: 60,
    });

    const runCall = run.mock.calls.find((call) => call[1][0] === "run");
    expect(runCall?.[0]).toBe("docker");
    expect(runCall?.[1]).toEqual([
      "run",
      "-d",
      "--rm",
      "--label",
      `${TEMPORARY_CONTAINER_LABEL}=true`,
      "--label",
      `${TEMPORARY_CONTAINER_EXPIRES_LABEL}=2026-09-21T11:00:00.000Z`,
      "--name",
      "amble-tmp-abc123",
      "alpine:latest",
      "sleep",
      "3600",
    ]);
    expect(created.id).toBe("abc123");
  });

  test("create surfaces a refusal instead of inventing a container record", async () => {
    const run = vi.fn(async (_command: string, args: readonly string[]) => {
      if (args[0] === "version") return ok("27.1.1\n");
      return fail();
    });
    await expect(
      createRuntime({ run }).create({ image: "alpine:latest", name: "job", ttlMinutes: 15 }),
    ).rejects.toThrow("refused");
  });

  test("remove refuses an unlabeled container and removes an owned one", async () => {
    const unlabeledRun = vi.fn(async (_command: string, args: readonly string[]) => {
      if (args[0] === "version") return ok("27.1.1\n");
      if (args[0] === "ps") return ok("");
      return ok("abc123\n");
    });
    const runtime = createRuntime({ run: unlabeledRun });
    await expect(runtime.remove("abc123")).resolves.toBe(false);
    expect(unlabeledRun.mock.calls.some((call) => call[1][0] === "rm")).toBe(false);

    const removeCalls: string[][] = [];
    const ownedRun = vi.fn(async (_command: string, callArgs: readonly string[]) => {
      if (callArgs[0] === "version") return ok("27.1.1\n");
      if (callArgs[0] === "ps") {
        return ok(dockerListLine({ id: "abc123", name: "amble-tmp-abc123" }));
      }
      removeCalls.push([...callArgs]);
      return ok("abc123\n");
    });
    await expect(createRuntime({ run: ownedRun }).remove("abc123")).resolves.toBe(true);
    expect(removeCalls).toEqual([["rm", "-f", "abc123"]]);
  });

  test("runs lifecycle actions with fixed argv", async () => {
    const run = vi.fn(async (_command: string, args: readonly string[]) =>
      args[0] === "version" ? ok("27.1.1\n") : ok("web1\n"),
    );
    const runtime = createRuntime({ run });
    await expect(runtime.action("web1", "restart")).resolves.toBe(true);
    await expect(runtime.action("web1", "remove")).resolves.toBe(true);
    expect(run).toHaveBeenCalledWith("docker", ["restart", "web1"], {
      timeoutMs: expect.any(Number),
    });
    expect(run).toHaveBeenCalledWith("docker", ["rm", "-f", "web1"], {
      timeoutMs: expect.any(Number),
    });
  });

  test("runs tools with fixed argv and keeps file paths as one argument", async () => {
    const run = vi.fn(async (_command: string, args: readonly string[]) =>
      args[0] === "version" ? ok("27.1.1\n") : ok("output\n"),
    );
    const runtime = createRuntime({ run });

    await expect(
      runtime.tool({ containerId: "web1", operation: "list-files", path: "/tmp/a;whoami" }),
    ).resolves.toEqual({ output: "output", truncated: false });
    expect(run).toHaveBeenCalledWith(
      "docker",
      ["exec", "web1", "ls", "-la", "--", "/tmp/a;whoami"],
      { timeoutMs: expect.any(Number) },
    );
  });

  test("inspect omits environment values, host mount sources, and raw labels", async () => {
    const inspection = JSON.stringify([
      {
        Id: "web1",
        Name: "/web",
        Config: {
          Env: ["PUBLIC_MODE=on", "API_TOKEN=secret-value"],
          Labels: { "com.example.public": "value", password: "also-secret" },
        },
        Mounts: [{ Type: "bind", Source: "C:/Users/user/private", Destination: "/data" }],
      },
    ]);
    const run = vi.fn(async (_command: string, args: readonly string[]) =>
      args[0] === "version" ? ok("27.1.1\n") : ok(inspection),
    );

    const result = await createRuntime({ run }).tool({
      containerId: "web1",
      operation: "inspect",
    });

    expect(result.output).toContain("API_TOKEN");
    expect(result.output).toContain("/data");
    expect(result.output).not.toContain("secret-value");
    expect(result.output).not.toContain("also-secret");
    expect(result.output).not.toContain("C:/Users/user/private");
  });
});
