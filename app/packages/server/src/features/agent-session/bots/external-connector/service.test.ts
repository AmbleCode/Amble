// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createCipheriv, randomBytes, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Webhook } from "standardwebhooks";
import { afterEach, expect, test } from "vitest";
import { ExternalConnectorError } from "./contracts.js";
import { ExternalConnectorService, sanitizeExternalBotText } from "./service.js";
import type { ExternalWebhookPost, ExternalWebhookRequest } from "./webhooks.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function fixture(
  options: {
    now?: () => number;
    postWebhook?: ExternalWebhookPost;
  } = {},
) {
  const directory = await createTempDir("amble-external-bots-", { cleanup: "manual" });
  cleanups.push(() => removeTempDir(directory));
  const service = new ExternalConnectorService({
    directory,
    autoProcessDeliveries: false,
    ...(options.now ? { now: options.now } : {}),
    ...(options.postWebhook ? { postWebhook: options.postWebhook } : {}),
  });
  await service.start();
  cleanups.push(() => service.dispose());
  return { directory, service };
}

function recordingWebhook(
  responder: (request: ExternalWebhookRequest) => { status: number; body?: unknown } = () => ({
    status: 200,
  }),
) {
  const requests: ExternalWebhookRequest[] = [];
  const postWebhook: ExternalWebhookPost = async (request) => {
    requests.push(request);
    const reply = responder(request);
    return {
      status: reply.status,
      body: Buffer.from(reply.body === undefined ? "{}" : JSON.stringify(reply.body), "utf8"),
      headers: {},
    };
  };
  return { requests, postWebhook };
}

async function enabledBot(
  service: ExternalConnectorService,
  vendor: "grok-bot" | "claude-code-routine" | "chatgpt" = "grok-bot",
) {
  await service.configure({ enabled: true, publicBaseUrl: "https://amble.example" });
  return await service.createBot({ name: "Researcher", vendor });
}

test("connector is off by default, requires a public address, and stores secrets encrypted", async () => {
  const { service, directory } = await fixture();
  expect((await service.status()).enabled).toBe(false);
  await expect(service.configure({ enabled: true })).rejects.toMatchObject({
    code: "EXTERNAL_BOTS_INVALID",
  });
  await expect(
    service.registerOAuthClient({
      client_name: "Hosted Agent",
      redirect_uris: ["https://hosted.example/callback"],
    }),
  ).rejects.toMatchObject({ error: "temporarily_unavailable", status: 503 });
  const created = await enabledBot(service);
  expect(created.token).toMatch(/^amble_eb_/u);
  expect(created.consentKey).toMatch(/^amk_/u);
  const publicStatus = await service.status();
  expect(JSON.stringify(publicStatus)).not.toContain(created.token);
  expect(JSON.stringify(publicStatus)).not.toContain(created.consentKey);
  expect(JSON.stringify(await service.listBots())).not.toContain(created.token);
  const encrypted = await readFile(path.join(directory, "state.enc"));
  expect(encrypted.includes(Buffer.from(created.token))).toBe(false);
  expect(encrypted.includes(Buffer.from(created.consentKey))).toBe(false);
  expect(encrypted.includes(Buffer.from("Researcher"))).toBe(false);
  const key = await readFile(path.join(directory, "store.key"));
  expect(key.length).toBe(32);
});

test("corrupt encrypted state fails closed instead of resetting", async () => {
  const directory = await createTempDir("amble-external-bots-corrupt-", { cleanup: "manual" });
  cleanups.push(() => removeTempDir(directory));
  await writeFile(path.join(directory, "store.key"), randomBytes(32));
  const cipher = createCipheriv("aes-256-gcm", Buffer.alloc(32), Buffer.alloc(12));
  const garbage = Buffer.concat([randomBytes(20), cipher.update("not-json")]);
  await writeFile(path.join(directory, "state.enc"), garbage);
  const service = new ExternalConnectorService({ directory, autoProcessDeliveries: false });
  await expect(service.start()).rejects.toMatchObject({ code: "EXTERNAL_BOTS_UNAVAILABLE" });
});

test("per-agent tokens are isolated, rotatable, revocable and paused bots receive no work", async () => {
  const { service } = await fixture();
  await service.configure({ enabled: true, publicBaseUrl: "https://amble.example" });
  const first = await service.createBot({ name: "Alpha", vendor: "grok-bot" });
  const second = await service.createBot({ name: "Beta", vendor: "chatgpt" });
  const taskA = await service.assignTask({
    botId: first.bot.id,
    title: "Alpha only",
    instructions: "Do alpha work.",
  });
  const taskB = await service.assignTask({
    botId: second.bot.id,
    title: "Beta only",
    instructions: "Do beta work.",
  });

  expect(await service.authenticateBearer(first.token)).toMatchObject({
    botId: first.bot.id,
    kind: "static-token",
  });
  expect(await service.authenticateBearer(second.token)).toMatchObject({ botId: second.bot.id });
  expect(await service.authenticateBearer(`${first.token}x`)).toBeNull();
  expect(await service.authenticateBearer("")).toBeNull();

  const checkA = await service.checkIn(first.bot.id);
  expect(checkA.tasks.map((task: { id: string }) => task.id)).toEqual([taskA.id]);
  expect(JSON.stringify(checkA)).not.toContain(taskB.id);
  await expect(service.claimTask(first.bot.id, taskB.id)).rejects.toMatchObject({
    code: "EXTERNAL_BOTS_NOT_FOUND",
  });
  await expect(
    service.reportResult(first.bot.id, { task_id: taskB.id, result: "done" }),
  ).rejects.toMatchObject({ code: "EXTERNAL_BOTS_NOT_FOUND" });

  await service.setPaused(first.bot.id, true);
  const paused = await service.checkIn(first.bot.id);
  expect(paused).toMatchObject({ paused: true, tasks: [], currentTask: null });
  await expect(service.claimTask(first.bot.id, taskA.id)).rejects.toMatchObject({
    code: "EXTERNAL_BOTS_CONFLICT",
  });
  expect(await service.processDeliveries()).toBe(0);

  const rotated = await service.rotateTokens(first.bot.id);
  expect(rotated.token).not.toBe(first.token);
  expect(await service.authenticateBearer(first.token)).toBeNull();
  expect(await service.authenticateBearer(rotated.token)).toMatchObject({ botId: first.bot.id });
  await service.removeBot(second.bot.id);
  expect(await service.authenticateBearer(second.token)).toBeNull();
  expect(await service.listTasks(second.bot.id)).toEqual([]);
});

test("task lifecycle is idempotent, bounded, and treats Bot output as untrusted", async () => {
  const { service } = await fixture();
  const { bot, token } = await enabledBot(service);
  expect(await service.authenticateBearer(token)).toMatchObject({ botId: bot.id });
  const task = await service.assignTask({
    botId: bot.id,
    title: "Summarise",
    instructions: "Read task data and report.",
  });
  await service.claimTask(bot.id, task.id);
  await expect(service.claimTask(bot.id, task.id)).resolves.toMatchObject({ id: task.id });
  const progress = await service.reportProgress(bot.id, {
    task_id: task.id,
    text: "working\u0000\u0007 on it",
    key: "p1",
  });
  expect(progress).toMatchObject({ accepted: true });
  await expect(
    service.reportProgress(bot.id, { task_id: task.id, text: "different", key: "p1" }),
  ).rejects.toMatchObject({ code: "EXTERNAL_BOTS_CONFLICT" });
  const secretText = `Result sk-${"a".repeat(24)} and key abcd${"f".repeat(40)}`;
  const result = await service.reportResult(bot.id, {
    task_id: task.id,
    result: secretText,
  });
  expect(result).toMatchObject({ accepted: true, status: "completed" });
  const stored = (await service.listTasks(bot.id)).find((entry) => entry.id === task.id)!;
  expect(stored.result).toMatchObject({ outcome: "completed", untrusted: true });
  expect(stored.result?.text).toContain("[redacted]");
  expect(stored.result?.text).not.toContain("a".repeat(24));
  expect(stored.progress[0]?.text).toBe("working on it");
  expect(sanitizeExternalBotText("x\u0000\u0001y")).toBe("xy");

  const idempotent = await service.reportResult(bot.id, {
    task_id: task.id,
    result: secretText,
  });
  expect(idempotent).toMatchObject({ accepted: true, idempotent: true });
  await expect(
    service.reportResult(bot.id, { task_id: task.id, result: "other" }),
  ).rejects.toMatchObject({ code: "EXTERNAL_BOTS_CONFLICT" });
});

test("ask_person goes only to the owner Needs you list and answers return once", async () => {
  const raised: string[] = [];
  const directory = await createTempDir("amble-external-bots-q-", { cleanup: "manual" });
  cleanups.push(() => removeTempDir(directory));
  const service = new ExternalConnectorService({
    directory,
    autoProcessDeliveries: false,
    onQuestion: (question) => raised.push(question.id),
  });
  await service.start();
  cleanups.push(() => service.dispose());
  await service.configure({ enabled: true, publicBaseUrl: "https://amble.example" });
  const { bot } = await service.createBot({ name: "Asker", vendor: "chatgpt" });
  const task = await service.assignTask({
    botId: bot.id,
    title: "Ask first",
    instructions: "Ask the person before choosing.",
  });
  await service.claimTask(bot.id, task.id);
  const asked = await service.askPerson(bot.id, {
    task_id: task.id,
    question: "Which plan?",
    context: "Two options are valid.",
    choices: ["A", "B"],
  });
  expect(asked).toMatchObject({ status: "needs_you", canApprove: false, untrusted: true });
  expect(raised).toEqual([(asked as { questionId: string }).questionId]);
  const needs = await service.needsYou();
  expect(needs).toHaveLength(1);
  expect(needs[0]).toMatchObject({
    question: "Which plan?",
    status: "open",
    untrusted: true,
  });
  const openCheck = await service.checkIn(bot.id);
  expect(openCheck.openQuestions).toHaveLength(1);
  expect(openCheck.answeredQuestions).toEqual([]);
  const answered = await service.answerQuestion(needs[0]!.id, "Plan A");
  expect(answered).toMatchObject({ status: "answered", answer: "Plan A" });
  expect(await service.needsYou()).toHaveLength(0);
  expect(
    (await service.needsYou()).some((question: { status: string }) => question.status === "open"),
  ).toBe(false);
  const delivered = await service.checkIn(bot.id);
  expect(delivered.answeredQuestions).toMatchObject([
    { id: needs[0]!.id, question: "Which plan?", answer: "Plan A", untrusted: true },
  ]);
  expect((await service.checkIn(bot.id)).answeredQuestions).toEqual([]);
  await expect(service.answerQuestion(needs[0]!.id, "Again")).rejects.toMatchObject({
    code: "EXTERNAL_BOTS_CONFLICT",
  });
});

test("vendor wake senders post only when enabled and refer to check_in, never leaking secrets", async () => {
  const webhook = recordingWebhook(() => ({ status: 200 }));
  const { service } = await fixture({ postWebhook: webhook.postWebhook });
  await service.configure({ enabled: true, publicBaseUrl: "https://amble.example" });
  const grok = await service.createBot({ name: "Grok Bot", vendor: "grok-bot" });
  const claude = await service.createBot({ name: "Claude Routine", vendor: "claude-code-routine" });
  await expect(
    service.setWake(grok.bot.id, {
      kind: "claude-code-routine",
      fireUrl: "https://api.anthropic.com/v1/claude_code/routines/r1/fire",
      token: "sk-ant-oat01-secret-token",
    }),
  ).rejects.toThrow();
  await service.setWake(grok.bot.id, {
    kind: "grok-routine-webhook",
    url: "https://grok.example/hooks/routine-1",
    token: "grok-secret-key",
  });
  await service.setWake(claude.bot.id, {
    kind: "claude-code-routine",
    fireUrl: "https://api.anthropic.com/v1/claude_code/routines/r1/fire",
    token: "sk-ant-oat01-secret-token",
  });
  const grokTask = await service.assignTask({
    botId: grok.bot.id,
    title: "Prepare brief",
    instructions: "Write a brief.",
  });
  await service.assignTask({
    botId: claude.bot.id,
    title: "Check build",
    instructions: "Check the build.",
  });
  expect(webhook.requests).toHaveLength(0);
  expect(await service.processDeliveries()).toBe(2);
  expect(webhook.requests).toHaveLength(2);
  const grokRequest = webhook.requests.find(
    (request) => new URL(request.url).hostname === "grok.example",
  )!;
  expect(grokRequest.headers.authorization).toBe("Bearer grok-secret-key");
  expect(grokRequest.body.toString("utf8")).toContain(grokTask.id);
  expect(grokRequest.body.toString("utf8")).toContain("check_in");
  const claudeRequest = webhook.requests.find(
    (request) => new URL(request.url).hostname === "api.anthropic.com",
  )!;
  expect(claudeRequest.headers.authorization).toBe("Bearer sk-ant-oat01-secret-token");
  expect(claudeRequest.headers["anthropic-version"]).toBe("2023-06-01");
  expect(claudeRequest.headers["anthropic-beta"]).toBe("experimental-cc-routine-2026-04-01");
  expect(JSON.parse(claudeRequest.body.toString("utf8")).text).toContain("check_in");
  expect(JSON.stringify(await service.status())).not.toContain("grok-secret-key");
  expect(JSON.stringify(await service.status())).not.toContain("sk-ant-oat01-secret-token");
  await expect(
    service
      .setWake(grok.bot.id, null)
      .then(() =>
        service.assignTask({
          botId: grok.bot.id,
          title: "No wake",
          instructions: "Queued only.",
        }),
      )
      .then(() => service.processDeliveries()),
  ).resolves.toBe(0);
});

test("MCP event subscriptions verify callbacks, sign task events, stop on unsubscribe, and reject replay", async () => {
  const secret = `whsec_${randomBytes(32).toString("base64")}`;
  const webhook = recordingWebhook((request) => {
    if (request.headers["webhook-id"]?.startsWith("evt_verify_")) {
      const body = JSON.parse(request.body.toString("utf8"));
      return { status: 200, body: { challenge: body.challenge } };
    }
    return { status: 200 };
  });
  const { service } = await fixture({ postWebhook: webhook.postWebhook });
  await service.configure({ enabled: true, publicBaseUrl: "https://amble.example" });
  const { bot } = await service.createBot({ name: "Dots", vendor: "chatgpt" });
  const events = await service.listEvents(bot.id);
  expect(events.map((event) => event.name)).toEqual(["task.created", "question.answered"]);
  const subscribeParams = {
    name: "task.created",
    delivery: { mode: "webhook", url: "https://hooks.example/chatgpt", secret },
  };
  const subscribed = await service.subscribeEvent(bot.id, subscribeParams);
  expect(subscribed).toMatchObject({ cursor: null, truncated: false });
  expect(webhook.requests).toHaveLength(1);
  const verification = webhook.requests[0]!;
  expect(verification.headers["webhook-id"]).toMatch(/^evt_verify_/u);
  new Webhook(secret).verify(verification.body, verification.headers as never);
  await expect(
    service.subscribeEvent(bot.id, { ...subscribeParams, cursor: "opaque" }),
  ).rejects.toMatchObject({ reason: "replay_unsupported" });
  await expect(
    service.subscribeEvent(bot.id, {
      ...subscribeParams,
      delivery: { mode: "webhook", url: "http://127.0.0.1/hook", secret },
    }),
  ).rejects.toMatchObject({ reason: "invalid_callback" });

  const task = await service.assignTask({
    botId: bot.id,
    title: "Wake dots",
    instructions: "Call check_in.",
  });
  expect(await service.processDeliveries()).toBe(1);
  const delivered = webhook.requests.at(-1)!;
  expect(delivered.url).toBe("https://hooks.example/chatgpt");
  const verifiedEvent = new Webhook(secret).verify(delivered.body, delivered.headers as never) as {
    eventId: string;
    name: string;
    data: { task_id: string; text: string };
  };
  expect(verifiedEvent).toMatchObject({
    name: "task.created",
    data: { task_id: task.id },
  });
  expect(verifiedEvent.data.text).toContain("check_in");
  expect(delivered.headers["webhook-signature"]).toMatch(/^v1,/u);
  await service.unsubscribeEvent(bot.id, {
    name: "task.created",
    delivery: { mode: "webhook", url: "https://hooks.example/chatgpt" },
  });
  await service.assignTask({ botId: bot.id, title: "Second", instructions: "No event." });
  expect(await service.processDeliveries()).toBe(0);
});

test("failed callback verification is rejected without storing a subscription", async () => {
  const webhook = recordingWebhook(() => ({ status: 200, body: { challenge: "wrong" } }));
  const { service } = await fixture({ postWebhook: webhook.postWebhook });
  await service.configure({ enabled: true, publicBaseUrl: "https://amble.example" });
  const { bot } = await service.createBot({ name: "Dots", vendor: "chatgpt" });
  await expect(
    service.subscribeEvent(bot.id, {
      name: "task.created",
      delivery: {
        mode: "webhook",
        url: "https://hooks.example/chatgpt",
        secret: `whsec_${randomBytes(32).toString("base64")}`,
      },
    }),
  ).rejects.toMatchObject({ reason: "challenge_failed" });
  expect((await service.listEvents(bot.id)).length).toBe(2);
  await service.assignTask({ botId: bot.id, title: "No subscriber", instructions: "No event." });
  expect(await service.processDeliveries()).toBe(0);
});

test("retries transient wake failures and stops after permanent errors or removals", async () => {
  let attempts = 0;
  const webhook = recordingWebhook(() => {
    attempts += 1;
    return attempts === 1 ? { status: 503 } : { status: 200 };
  });
  let now = 1_000_000;
  const { service } = await fixture({ now: () => now, postWebhook: webhook.postWebhook });
  await service.configure({ enabled: true, publicBaseUrl: "https://amble.example" });
  const grok = await service.createBot({ name: "Grok Retry", vendor: "grok-bot" });
  await service.setWake(grok.bot.id, {
    kind: "grok-routine-webhook",
    url: "https://grok.example/hook",
    token: "token-12345",
  });
  await service.assignTask({ botId: grok.bot.id, title: "Retry", instructions: "Retry me." });
  expect(await service.processDeliveries()).toBe(1);
  expect(webhook.requests).toHaveLength(1);
  expect(await service.processDeliveries()).toBe(0);
  now += 5_000;
  expect(await service.processDeliveries()).toBe(1);
  expect(webhook.requests).toHaveLength(2);
  const taskStatus = await service.listTasks(grok.bot.id);
  expect(taskStatus[0]?.status).toBe("queued");
  expect(await service.processDeliveries()).toBe(0);
});

test("OAuth 2.1 PKCE, DCR, refresh rotation and revocation bind tokens to one Bot", async () => {
  const { service, directory } = await fixture();
  await service.configure({ enabled: true, publicBaseUrl: "https://amble.example" });
  const { bot, consentKey } = await service.createBot({
    name: "OAuth Bot",
    vendor: "claude-duet",
  });
  const client = await service.registerOAuthClient({
    client_name: "Hosted Agent",
    redirect_uris: ["https://claude.example/callback"],
    token_endpoint_auth_method: "none",
  });
  const verifier = "a".repeat(64);
  const challenge = (await import("node:crypto"))
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");
  const startCode = async (key: string) => {
    const pending = await service.beginAuthorization({
      response_type: "code",
      client_id: client.client_id,
      redirect_uri: "https://claude.example/callback",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "state-1",
    });
    const consent = await service.createConsentSession(pending.requestId);
    if (key === "wrong") {
      await expect(
        service.approveAuthorization({
          requestId: pending.requestId,
          csrf: consent.csrf,
          botId: bot.id,
          consentKey: "wrong-key",
        }),
      ).rejects.toMatchObject({ error: "access_denied" });
      return null;
    }
    return await service.approveAuthorization({
      requestId: pending.requestId,
      csrf: consent.csrf,
      botId: bot.id,
      consentKey: key,
    });
  };
  await startCode("wrong");
  const approval = await startCode(consentKey);
  expect(approval?.state).toBe("state-1");
  await expect(
    service.exchangeToken({
      grant_type: "authorization_code",
      code: approval!.code,
      redirect_uri: "https://claude.example/callback",
      client_id: client.client_id,
      code_verifier: "b".repeat(64),
    }),
  ).rejects.toMatchObject({ error: "invalid_grant" });
  const approval2 = await startCode(consentKey);
  const tokens = await service.exchangeToken({
    grant_type: "authorization_code",
    code: approval2!.code,
    redirect_uri: "https://claude.example/callback",
    client_id: client.client_id,
    code_verifier: verifier,
  });
  expect(tokens).toMatchObject({ token_type: "Bearer", scope: "connector:tools events:read" });
  expect(await service.authenticateBearer(tokens.access_token as string)).toMatchObject({
    botId: bot.id,
    kind: "oauth",
  });
  const refreshed = await service.exchangeToken({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token as string,
    client_id: client.client_id,
  });
  expect(refreshed.refresh_token).not.toBe(tokens.refresh_token);
  expect(await service.authenticateBearer(refreshed.access_token as string)).toMatchObject({
    botId: bot.id,
    kind: "oauth",
  });
  // Reusing a rotated refresh token revokes its successor grant as well.
  await expect(
    service.exchangeToken({
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token as string,
      client_id: client.client_id,
    }),
  ).rejects.toMatchObject({ error: "invalid_grant" });
  expect(await service.authenticateBearer(refreshed.access_token as string)).toBeNull();
  const approval3 = await startCode(consentKey);
  const tokens2 = await service.exchangeToken({
    grant_type: "authorization_code",
    code: approval3!.code,
    redirect_uri: "https://claude.example/callback",
    client_id: client.client_id,
    code_verifier: verifier,
  });
  await service.revokeOAuthToken({ token: tokens2.access_token as string });
  expect(await service.authenticateBearer(tokens2.access_token as string)).toBeNull();
  const encrypted = await readFile(path.join(directory, "state.enc"));
  expect(encrypted.includes(Buffer.from(tokens2.access_token as string))).toBe(false);
  await expect(
    service.beginAuthorization({
      response_type: "code",
      client_id: "unknown-client",
      redirect_uri: "https://claude.example/callback",
      code_challenge: challenge,
    }),
  ).rejects.toMatchObject({ error: "invalid_client" });
  const approval4 = await startCode(consentKey);
  const tokens3 = await service.exchangeToken({
    grant_type: "authorization_code",
    code: approval4!.code,
    redirect_uri: "https://claude.example/callback",
    client_id: client.client_id,
    code_verifier: verifier,
  });
  await service.rotateTokens(bot.id);
  expect(await service.authenticateBearer(tokens3.access_token as string)).toBeNull();
});
test("service errors use stable codes", () => {
  const error = new ExternalConnectorError("EXTERNAL_BOTS_NOT_FOUND");
  expect(error.code).toBe("EXTERNAL_BOTS_NOT_FOUND");
});

test("hosted chat sends are idempotent and attach only bounded same-chat context", async () => {
  const { service } = await fixture();
  const { bot } = await enabledBot(service);
  const other = await service.createBot({ name: "Other", vendor: "muse" });
  const earlier = await service.assignTask({
    botId: bot.id,
    title: "Pre-upgrade assignment",
    instructions: "Independent legacy task.",
  });
  const first = {
    botId: bot.id,
    chatId: randomUUID(),
    messageId: randomUUID(),
    text: "Summarize the options.",
  };
  const receipt = await service.sendHostedMessage(first);
  await expect(service.sendHostedMessage(first)).resolves.toEqual(receipt);
  await expect(service.sendHostedMessage({ ...first, text: "Different" })).rejects.toMatchObject({
    code: "EXTERNAL_BOTS_CONFLICT",
  });
  await expect(service.sendHostedMessage({ ...first, botId: other.bot.id })).rejects.toMatchObject({
    code: "EXTERNAL_BOTS_CONFLICT",
  });

  const claim = await service.claimTask(bot.id, receipt.taskId);
  expect(claim).not.toHaveProperty("chat");
  await service.reportProgress(bot.id, { task_id: receipt.taskId, text: "Comparing options" });
  await service.askPerson(bot.id, { task_id: receipt.taskId, question: "Which option?" });
  const [question] = await service.needsYou();
  expect(question?.question).toBe("Which option?");
  await service.answerQuestion(question!.id, "Use the first option.");
  await service.reportResult(bot.id, {
    task_id: receipt.taskId,
    result: "The first option is ready.",
  });

  const follow = await service.sendHostedMessage({
    ...first,
    messageId: randomUUID(),
    text: "Add a short introduction.",
  });
  const inbox = await service.checkIn(bot.id);
  const queued = inbox.tasks.find((item) => item.id === follow.taskId);
  expect(queued?.instructions).toContain("Add a short introduction.");
  expect(queued?.instructions).toContain(first.text);
  expect(queued?.instructions).toContain("Use the first option.");
  expect(queued?.instructions).toContain("The first option is ready.");
  expect(queued?.instructions).not.toContain("Independent legacy task.");
  expect((await service.checkIn(other.bot.id)).tasks).toEqual([]);

  const chat = await service.readHostedChat(bot.id, first.chatId);
  expect(chat.tasks.map((item) => item.instructions)).toEqual([
    first.text,
    "Add a short introduction.",
  ]);
  expect(chat.tasks[0]?.progress).toMatchObject([{ text: "Comparing options", untrusted: true }]);
  expect(chat.questions).toMatchObject([{ answer: "Use the first option.", untrusted: true }]);
  expect((await service.readHostedChat(bot.id, null)).tasks).toMatchObject([{ id: earlier.id }]);
  expect(await service.listHostedChats()).toHaveLength(2);
  await service.setPaused(bot.id, true);
  expect((await service.readHostedChat(bot.id, first.chatId)).canSend).toBe(false);
  await expect(
    service.sendHostedMessage({ ...first, messageId: randomUUID() }),
  ).rejects.toMatchObject({
    code: "EXTERNAL_BOTS_CONFLICT",
  });
});
