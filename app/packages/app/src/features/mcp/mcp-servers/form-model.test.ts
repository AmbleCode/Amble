// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import {
  RESERVED_SERVER_NAME,
  SAVED_SECRET_PLACEHOLDER,
  createSecretDraft,
  diffMcpServerLaunch,
  draftFromSummary,
  emptyMcpServerDraft,
  parseArgumentLines,
  parseToolPatterns,
  validateMcpServerDraft,
  validateRemoteUrl,
  type McpServerDraft,
} from "./form-model";

function draft(overrides: Partial<McpServerDraft> = {}): McpServerDraft {
  return { ...emptyMcpServerDraft(), ...overrides };
}

function validLocal(overrides: Partial<McpServerDraft> = {}): McpServerDraft {
  return draft({ type: "local", name: "github", command: "npx", ...overrides });
}

describe("parseArgumentLines", () => {
  test("treats one line as one argument, so a value with spaces stays intact", () => {
    expect(parseArgumentLines("npx\n-y\n--label My Server")).toEqual([
      "npx",
      "-y",
      "--label My Server",
    ]);
  });

  test("drops blank lines rather than submitting empty arguments", () => {
    expect(parseArgumentLines("  -y  \n\n\n--flag\n")).toEqual(["-y", "--flag"]);
  });

  test("returns nothing for an empty textarea", () => {
    expect(parseArgumentLines("   \n  ")).toEqual([]);
  });
});

describe("validateMcpServerDraft", () => {
  test("a complete local draft produces a stdio config", () => {
    const result = validateMcpServerDraft(
      validLocal({
        argsText: "-y\nserver-github",
        alwaysLoad: true,
        toolFilterInclude: "search_*\nread_file\nsearch_*",
        toolFilterExclude: "delete_*",
      }),
    );

    expect(result.config).toEqual({
      type: "stdio",
      command: "npx",
      args: ["-y", "server-github"],
      alwaysLoad: true,
      toolFilter: { include: ["search_*", "read_file"], exclude: ["delete_*"] },
    });
    expect(result.firstUnmet).toBeNull();
  });

  test("tool filter patterns must be short and free of whitespace, at most 64 per list", () => {
    expect(parseToolPatterns("  search_* \n\nsearch_* \nread_file ")).toEqual([
      "search_*",
      "read_file",
    ]);
    expect(
      validateMcpServerDraft(validLocal({ toolFilterInclude: "bad pattern" })).firstUnmet,
    ).toEqual({
      field: "toolFilter",
      code: "toolFilterInvalid",
    });
    expect(
      validateMcpServerDraft(validLocal({ toolFilterExclude: Array(65).fill("tool").join("\n") }))
        .firstUnmet,
    ).toEqual({ field: "toolFilter", code: "toolFilterInvalid" });
  });

  test("a complete remote draft produces an http config with headers", () => {
    const result = validateMcpServerDraft(
      draft({
        type: "remote",
        name: "remote",
        url: "https://mcp.example.com/v1",
        transport: "sse",
        headers: [createSecretDraft("Authorization", "Bearer token")],
      }),
    );

    expect(result.config).toEqual({
      type: "sse",
      url: "https://mcp.example.com/v1",
      headers: { Authorization: "Bearer token" },
    });
  });

  test("no config is produced while anything is unmet, so a partial edit cannot submit", () => {
    const result = validateMcpServerDraft(validLocal({ name: "" }));

    expect(result.config).toBeNull();
    expect(result.firstUnmet).toEqual({ field: "name", code: "nameRequired" });
  });

  test("the first unmet requirement is the topmost field, not the first found", () => {
    const result = validateMcpServerDraft(draft({ type: "local", name: "", command: "" }));

    expect(result.firstUnmet?.field).toBe("name");
    expect(result.issues.map((issue) => issue.code)).toContain("commandRequired");
  });

  test("a name outside the documented character set is rejected", () => {
    expect(validateMcpServerDraft(validLocal({ name: "my server" })).firstUnmet).toEqual({
      field: "name",
      code: "nameInvalid",
    });
  });

  test.each([RESERVED_SERVER_NAME, "amble", "amble"])(
    "reserved name %s is reported rather than silently accepted",
    (name) => {
      expect(validateMcpServerDraft(validLocal({ name })).firstUnmet).toEqual({
        field: "name",
        code: "nameReserved",
      });
    },
  );

  test("a name already in the registry is a duplicate, not a silent overwrite", () => {
    const result = validateMcpServerDraft(validLocal({ name: "github" }), {
      existingNames: ["github"],
    });

    expect(result.firstUnmet).toEqual({ field: "name", code: "nameDuplicate" });
  });

  test("a secret row with a key but no value blocks the save", () => {
    const result = validateMcpServerDraft(
      validLocal({ env: [createSecretDraft("GITHUB_TOKEN", "")] }),
    );

    expect(result.firstUnmet).toEqual({ field: "env", code: "secretValueRequired" });
    expect(result.config).toBeNull();
  });

  test("a blank secret row is a row being added, not an error", () => {
    const result = validateMcpServerDraft(
      validLocal({ env: [createSecretDraft("GITHUB_TOKEN", "ghp"), createSecretDraft()] }),
    );

    expect(result.config).toEqual({
      type: "stdio",
      command: "npx",
      env: { GITHUB_TOKEN: "ghp" },
    });
  });

  test("a secret key that is not a valid variable name is rejected", () => {
    const result = validateMcpServerDraft(
      validLocal({ env: [createSecretDraft("not a name", "value")] }),
    );

    expect(result.firstUnmet).toEqual({ field: "env", code: "secretKeyInvalid" });
  });

  test("a masked saved secret round-trips so editing keeps the stored value", () => {
    const result = validateMcpServerDraft(
      validLocal({ env: [createSecretDraft("GITHUB_TOKEN", SAVED_SECRET_PLACEHOLDER)] }),
    );

    expect(result.config?.type).toBe("stdio");
  });

  test("plain http is refused for a remote host", () => {
    const result = validateMcpServerDraft(
      draft({ type: "remote", name: "remote", url: "http://mcp.example.com" }),
    );

    expect(result.firstUnmet).toEqual({ field: "url", code: "urlInsecure" });
  });

  test("plain http is allowed for loopback, which never leaves the machine", () => {
    for (const host of ["localhost:3000", "127.0.0.1:8080"]) {
      const result = validateMcpServerDraft(
        draft({ type: "remote", name: "remote", url: `http://${host}/mcp` }),
      );
      expect(result.config, host).not.toBeNull();
    }
  });
});

describe("validateRemoteUrl", () => {
  test("an empty url is required, not invalid", () => {
    expect(validateRemoteUrl("  ")).toEqual({ field: "url", code: "urlRequired" });
  });

  test("text that is not a url is reported as invalid", () => {
    expect(validateRemoteUrl("mcp.example.com")).toEqual({ field: "url", code: "urlInvalid" });
  });
});

describe("draftFromSummary", () => {
  const localSummary = {
    name: "github",
    transport: "stdio" as const,
    command: "npx -y server-github",
    host: null,
    url: null,
    alwaysLoad: false,
    envNames: ["GITHUB_TOKEN"],
    headerNames: [],
  };

  test("saved tool filters reopen and round-trip", () => {
    const withFilter = {
      ...localSummary,
      toolFilter: { include: ["search_*"], exclude: ["delete_*"] },
    };
    const draftState = draftFromSummary(withFilter);
    expect(draftState.toolFilterInclude).toBe("search_*");
    expect(draftState.toolFilterExclude).toBe("delete_*");
    expect(draftState.advancedOpen).toBe(true);
    expect(validateMcpServerDraft(draftState).config).toMatchObject({
      toolFilter: { include: ["search_*"], exclude: ["delete_*"] },
    });
  });

  test("a saved local server reopens with its command and arguments split apart", () => {
    const result = draftFromSummary(localSummary);

    expect(result.type).toBe("local");
    expect(result.command).toBe("npx");
    expect(result.argsText).toBe("-y\nserver-github");
  });

  test("a saved secret comes back masked, never as its stored value", () => {
    const result = draftFromSummary(localSummary);

    expect(result.env).toHaveLength(1);
    expect(result.env[0]?.key).toBe("GITHUB_TOKEN");
    expect(result.env[0]?.value).toBe(SAVED_SECRET_PLACEHOLDER);
  });

  test("a saved remote server reopens on the remote type with its url", () => {
    const result = draftFromSummary({
      name: "remote",
      transport: "sse",
      command: null,
      host: "mcp.example.com",
      url: "https://mcp.example.com/v1",
      alwaysLoad: true,
      envNames: [],
      headerNames: ["Authorization"],
    });

    expect(result.type).toBe("remote");
    expect(result.transport).toBe("sse");
    expect(result.url).toBe("https://mcp.example.com/v1");
    expect(result.alwaysLoad).toBe(true);
    expect(result.headers[0]?.value).toBe(SAVED_SECRET_PLACEHOLDER);
  });

  test("an alwaysLoad server reopens with the advanced disclosure already open", () => {
    expect(draftFromSummary({ ...localSummary, alwaysLoad: true }).advancedOpen).toBe(true);
  });

  test("reopening a saved server produces a config the host accepts unchanged", () => {
    const result = validateMcpServerDraft(draftFromSummary(localSummary));

    expect(result.config).toEqual({
      type: "stdio",
      command: "npx",
      args: ["-y", "server-github"],
      env: { GITHUB_TOKEN: SAVED_SECRET_PLACEHOLDER },
    });
  });
});

describe("diffMcpServerLaunch", () => {
  const previous = {
    name: "github",
    transport: "stdio" as const,
    command: "npx -y old",
    host: null,
    url: null,
    alwaysLoad: false,
    envNames: ["TOKEN"],
    headerNames: [],
  };

  test("names changed launch fields and lists secret edits without values", () => {
    const diff = diffMcpServerLaunch(previous, {
      type: "stdio",
      command: "npx",
      args: ["-y", "new"],
      env: { TOKEN: "new-secret", EXTRA: SAVED_SECRET_PLACEHOLDER },
      alwaysLoad: true,
      toolFilter: { include: ["read_*"] },
    });
    expect(diff.changed).toBe(true);
    expect(diff.changes).toEqual(
      expect.arrayContaining([
        { kind: "command", before: "npx -y old", after: "npx -y new" },
        { kind: "alwaysLoad", before: false, after: true },
        {
          kind: "toolFilter",
          before: "",
          after: "include read_*",
        },
        { kind: "secret", field: "env", action: "replace", name: "TOKEN" },
        { kind: "secret", field: "env", action: "add", name: "EXTRA" },
      ]),
    );
    expect(JSON.stringify(diff)).not.toContain("new-secret");
  });

  test("an unchanged edit has no diff", () => {
    expect(
      diffMcpServerLaunch(previous, {
        type: "stdio",
        command: "npx",
        args: ["-y", "old"],
        env: { TOKEN: SAVED_SECRET_PLACEHOLDER },
      }).changed,
    ).toBe(false);
  });
});
