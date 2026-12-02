import { describe, expect, it } from "vitest";
import { buildCloudCreateInput, cloudCliTarget, parseCloudKeyValues } from "./index.js";

describe("cloud CLI input", () => {
  it("requires an explicit HTTPS control origin and account token", () => {
    expect(() => cloudCliTarget({})).toThrow(/CLOUD_CLI_NOT_CONFIGURED/);
    expect(() =>
      cloudCliTarget({
        AMBLE_CLOUD_CONTROL_URL: "http://cloud.example.test",
        AMBLE_CLOUD_ACCOUNT_TOKEN: "token",
      }),
    ).toThrow(/HTTPS origin/);
    expect(
      cloudCliTarget({
        AMBLE_CLOUD_CONTROL_URL: "https://cloud.example.test/path",
        AMBLE_CLOUD_ACCOUNT_TOKEN: "token",
      }),
    ).toEqual({ endpoint: "https://cloud.example.test", token: "token" });
  });

  it("parses variables and rejects unsafe names", () => {
    expect(parseCloudKeyValues(["FOO=bar", "PORT=3000"], "variable")).toEqual({
      FOO: "bar",
      PORT: "3000",
    });
    expect(() => parseCloudKeyValues(["NO_SEPARATOR"], "variable")).toThrow(/NAME=value/);
    expect(() => parseCloudKeyValues(["__proto__=x"], "secret")).toThrow(/invalid name/);
  });

  it("passes a setup script through the same schema the desktop form uses", () => {
    const base = {
      name: "Cloud work",
      project: "project-one",
      region: "ord",
      size: "small",
      storage: "20",
    };
    expect(buildCloudCreateInput({ ...base, setupScript: "npm ci" }).setupScript).toBe("npm ci");
    expect(() => buildCloudCreateInput({ ...base, setupScript: "x".repeat(8193) })).toThrow();
  });

  it("builds extra repositories from repeated --extra-repo values", () => {
    const input = buildCloudCreateInput({
      name: "Cloud work",
      project: "project-one",
      region: "ord",
      size: "small",
      storage: "20",
      repo: "https://github.com/acme/main",
      extraRepo: ["https://github.com/acme/api main"],
    });
    expect(input.additionalRepositories).toEqual([
      { url: "https://github.com/acme/api", ref: "main", directory: "api" },
    ]);
  });

  it("builds a reviewed create input with an environment", () => {
    const input = buildCloudCreateInput({
      name: "Cloud work",
      project: "project-one",
      region: "ord",
      size: "small",
      storage: "20",
      environment: "env-one",
      variable: ["FOO=bar"],
      secret: ["TOKEN=secret"],
    });
    expect(input).toMatchObject({
      name: "Cloud work",
      projectId: "project-one",
      environmentId: "env-one",
      region: "ord",
      sizeId: "small",
      storageGiB: 20,
      variables: { FOO: "bar" },
      secrets: { TOKEN: "secret" },
      acknowledgeCloudExecution: true,
    });
  });

  it("rejects missing create fields", () => {
    expect(() =>
      buildCloudCreateInput({
        name: "",
        project: "project-one",
        region: "ord",
        size: "small",
        storage: "20",
      }),
    ).toThrow(/CLOUD_CLI_INVALID/);
  });

  describe("restore into a new computer", () => {
    const base = {
      name: "Restored",
      project: "project-one",
      region: "ord",
      size: "small",
      storage: "20",
    };

    it("builds a create input that restores from a snapshot of another computer", () => {
      const input = buildCloudCreateInput({
        ...base,
        restoreFrom: "computer-1",
        snapshot: "snap-1",
      });
      expect(input.restoreFrom).toEqual({ computerId: "computer-1", snapshotId: "snap-1" });
    });

    it("never sets restoreFrom on an ordinary create", () => {
      expect(buildCloudCreateInput(base)).not.toHaveProperty("restoreFrom");
    });

    it("requires the source computer and the snapshot together", () => {
      expect(() => buildCloudCreateInput({ ...base, restoreFrom: "computer-1" })).toThrow(
        /CLOUD_CLI_INVALID.*together/,
      );
      expect(() => buildCloudCreateInput({ ...base, snapshot: "snap-1" })).toThrow(
        /CLOUD_CLI_INVALID.*together/,
      );
    });

    it("rejects an unsafe source or snapshot id through the shared schema", () => {
      expect(() =>
        buildCloudCreateInput({ ...base, restoreFrom: "../x", snapshot: "snap-1" }),
      ).toThrow(/CLOUD_CLI_INVALID/);
    });
  });
});
