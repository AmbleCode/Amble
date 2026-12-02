import { expect, test } from "vitest";
import type { AgentToolCallData } from "@/types/stream";
import {
  conversationMcpResult,
  hasConversationMcpUi,
  verifyConversationDocument,
  verifyConversationLaunch,
} from "./resolve";
import type { ToolDiagnosticReview } from "@getpaseo/protocol/tool-connection-diagnostics";
const sample = (): AgentToolCallData => ({
  provider: "codex",
  callId: "call-1",
  name: "mcp__research-validation__validation_totals",
  status: "completed",
  error: null,
  metadata: {
    nativeMcp: {
      origin: "codex-mcpToolCall",
      server: "research-validation",
      tool: "validation_totals",
      callId: "call-1",
    },
  },
  detail: {
    type: "unknown",
    input: {},
    output: {
      content: [{ type: "text", text: "Alpha: 1" }],
      structuredContent: { Alpha: 1 },
      _meta: { ui: { resourceUri: "ui://validation/totals" } },
    },
  },
});
test("UI guidance requires a valid advertised resource, without restricting declaration-only UI discovery", () => {
  const data = sample();
  expect(hasConversationMcpUi(data)).toBe(true);
  if (data.detail.type !== "unknown") throw new Error("fixture");
  data.detail.output = { content: [{ type: "text", text: "ordinary result" }] };
  expect(hasConversationMcpUi(data)).toBe(false);
  expect(conversationMcpResult(data)).not.toBeNull();
  for (const resourceUri of ["https://wrong.invalid", "ui://" + "x".repeat(2048), null]) {
    data.detail.output = { _meta: { ui: { resourceUri } } };
    expect(hasConversationMcpUi(data)).toBe(false);
  }
});
test("native identity and bounded text/structured result survive without accepting HTML metadata", () => {
  const source = conversationMcpResult(sample());
  expect(source).toMatchObject({
    server: "research-validation",
    tool: "validation_totals",
    resourceUri: "ui://validation/totals",
    result: { structuredContent: { Alpha: 1 } },
  });
  expect(source?.result).not.toHaveProperty("_meta");
  expect(
    verifyConversationDocument(
      {
        serverName: "research-validation",
        toolName: "validation_totals",
        resourceUri: "ui://validation/totals",
        mimeType: "text/html;profile=mcp-app",
        html: "",
        provenance: "tools/list → resources/read",
      },
      source!,
      "ui://validation/totals",
    ),
  ).toBe(true);
});
test("running, failed, invalid provider and display-name-only calls never become UI sources", () => {
  for (const patch of [
    { status: "running" },
    { status: "failed" },
    { provider: "" },
    { provider: "x".repeat(101) },
    { metadata: {} },
    {
      metadata: {
        nativeMcp: { origin: "codex-mcpToolCall", server: "x", tool: "x", callId: "different" },
      },
    },
  ])
    expect(conversationMcpResult({ ...sample(), ...patch } as AgentToolCallData)).toBeNull();
});
test("declared UI URI is bounded; oversized result and error result use text fallback", () => {
  const data = sample();
  if (data.detail.type !== "unknown") throw new Error("fixture");
  for (const output of [
    { isError: true },
    { _meta: { ui: { resourceUri: "https://wrong.invalid" } } },
    { content: [{ type: "text", text: "x".repeat(32769) }] },
  ]) {
    data.detail.output = output;
    expect(conversationMcpResult(data)).toBeNull();
  }
});
test("native result requires active captured private-config match for this agent, before and after read", () => {
  const source = conversationMcpResult(sample())!;
  const review: ToolDiagnosticReview = {
    serverName: "research-validation",
    revision: "private-hmac",
    transport: "http",
    provenance: "saved-host-registry",
    launch: {
      agentId: "agent",
      provider: "codex",
      status: "matches",
      authentication: "not-established-by-sdk-probe",
      discovery: "native-discovery-not-reported",
    },
  };
  expect(verifyConversationLaunch(review, source, "agent")).toBe(true);
  expect(verifyConversationLaunch(review, source, "agent", "private-hmac")).toBe(true);
  expect(verifyConversationLaunch(review, source, "foreign-agent")).toBe(false);
  expect(verifyConversationLaunch(review, source, "agent", "previous-config")).toBe(false);
  const alias = conversationMcpResult({ ...sample(), provider: "opaque-account-fixture" })!;
  expect(alias.provider).toBe("opaque-account-fixture");
  const aliasReview: ToolDiagnosticReview = {
    ...review,
    launch: { ...review.launch!, provider: alias.provider, nativeMcpAdapter: "codex" },
  };
  expect(verifyConversationLaunch(aliasReview, alias, "agent")).toBe(true);
  // Same native adapter does not authorize another account, conversation or old peer.
  expect(verifyConversationLaunch(review, alias, "agent")).toBe(false);
  expect(verifyConversationLaunch(aliasReview, alias, "sibling-agent")).toBe(false);
  expect(verifyConversationLaunch(aliasReview, alias, "agent", "stale-config")).toBe(false);
  expect(
    verifyConversationLaunch(
      { ...aliasReview, launch: { ...aliasReview.launch!, nativeMcpAdapter: undefined } },
      alias,
      "agent",
    ),
  ).toBe(false);
  expect(
    verifyConversationLaunch(
      { ...review, launch: { ...review.launch!, provider: "opaque-account-fixture" } },
      source,
      "agent",
    ),
  ).toBe(false);
  for (const status of ["different", "unknown", "missing", "unsupported", "unavailable"] as const)
    expect(
      verifyConversationLaunch(
        { ...review, launch: { ...review.launch!, status } },
        source,
        "agent",
      ),
    ).toBe(false);
});

test("provider-looking names and output metadata cannot establish native adapter lineage", () => {
  const data = sample();
  data.provider = "codex-work";
  if (data.detail.type !== "unknown") throw new Error("fixture");
  data.detail.output = {
    _meta: { ui: { resourceUri: "ui://validation/totals" }, nativeMcpAdapter: "codex" },
  };
  const source = conversationMcpResult(data)!;
  const review: ToolDiagnosticReview = {
    serverName: source.server,
    revision: "private-hmac",
    transport: "http",
    provenance: "saved-host-registry",
    launch: {
      agentId: "agent",
      provider: "codex-work",
      status: "matches",
      authentication: "not-established-by-sdk-probe",
      discovery: "native-discovery-not-reported",
    },
  };
  expect(verifyConversationLaunch(review, source, "agent")).toBe(false);
  data.metadata = {};
  expect(conversationMcpResult(data)).toBeNull();
});

test("alias qualification never substitutes for exact declared document identity and MIME", () => {
  const source = conversationMcpResult({ ...sample(), provider: "opaque-account" })!;
  const document = {
    serverName: source.server,
    toolName: source.tool,
    resourceUri: source.resourceUri!,
    mimeType: "text/html;profile=mcp-app" as const,
    html: "<h1>untrusted app</h1>",
    provenance: "tools/list → resources/read" as const,
  };
  expect(verifyConversationDocument(document, source, source.resourceUri!)).toBe(true);
  for (const patch of [
    { serverName: "sibling-server" },
    { toolName: "sibling-tool" },
    { resourceUri: "ui://sibling/app" },
    { mimeType: "text/html" },
    { provenance: "tool-result-html" },
  ]) {
    expect(
      verifyConversationDocument(
        { ...document, ...patch } as typeof document,
        source,
        source.resourceUri!,
      ),
    ).toBe(false);
  }
});
