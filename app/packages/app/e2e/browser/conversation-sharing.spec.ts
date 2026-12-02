import { expect, test } from "@playwright/test";

// This public route must work without the daemon fixtures or a signed-in account.
const id = "a".repeat(32),
  secret = "s".repeat(43);
const project = "https://abcdefghijklmnopqrst.supabase.co";
const endpoint = `${project}/functions/v1/amble-conversation-shares/resolve`;
const raw = () =>
  JSON.stringify(
    {
      format: "amble-session-reference",
      version: 1,
      purpose: "human-review-only",
      exportedAt: new Date().toISOString(),
      title: "Selected conversation independent of its source computer",
      provider: "codex",
      model: null,
      transcript: [
        {
          kind: "assistant_message",
          timestamp: "now",
          text: "A reviewed response. <script>globalThis.stolen=true</script> ![image](https://external.invalid/pixel) [run](javascript:alert(1))",
        },
      ],
      selection: { partial: true, description: "Selected visible messages" },
      workingTreeDiff: null,
      verification: [],
      redactions: 0,
    },
    null,
    2,
  );

for (const width of [1200, 390])
  test(`standalone conversation route reload, revoke and invalid link work without host startup at ${width}px`, async ({
    page,
  }, info) => {
    test.setTimeout(120000);
    if (
      process.env.EXPO_PUBLIC_SUPABASE_URL !== project ||
      process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY !== "sb_publishable_fixture"
    )
      throw new Error(
        "Conversation sharing browser evidence requires explicit fake public account configuration before Metro starts",
      );
    const metroPort = process.env.E2E_METRO_PORT;
    if (!metroPort || !/^\d+$/.test(metroPort)) throw new Error("Isolated Metro port required");
    const forbidden: string[] = [],
      requests: { authorization: string | undefined; body: unknown; url: string }[] = [],
      sockets: string[] = [];
    let revoked = false;
    await page.route(
      (url) =>
        !(
          url.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(url.hostname) &&
          url.port === metroPort
        ),
      async (route) => {
        const request = route.request();
        if (request.url() === endpoint && request.method() === "POST") {
          const headers = await request.allHeaders();
          requests.push({
            authorization: headers.authorization,
            body: request.postDataJSON(),
            url: request.url(),
          });
          await route.fulfill({
            status: revoked ? 404 : 200,
            contentType: "application/json",
            headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" },
            body: JSON.stringify(
              revoked
                ? { code: "SESSION_LINK_NOT_FOUND" }
                : {
                    bundle: raw(),
                    createdAt: new Date().toISOString(),
                    expiresAt: new Date(Date.now() + 3600000).toISOString(),
                  },
            ),
          });
        } else if (request.url() === endpoint && request.method() === "OPTIONS")
          await route.fulfill({
            status: 204,
            headers: {
              "Access-Control-Allow-Origin": "*",
              "Access-Control-Allow-Headers": "authorization,apikey,content-type",
              "Access-Control-Allow-Methods": "POST",
            },
          });
        else {
          forbidden.push(request.url());
          await route.abort();
        }
      },
    );
    await page.routeWebSocket(
      (url) => !(["localhost", "127.0.0.1"].includes(url.hostname) && url.port === metroPort),
      async (socket) => {
        sockets.push(socket.url());
        await socket.close();
      },
    );
    await page.addInitScript(() => {
      localStorage.clear();
      // A stale saved host must not start merely because a visitor opened a snapshot.
      localStorage.setItem(
        "@paseo:daemon-registry",
        JSON.stringify([
          { serverId: "private-old-host", endpoint: "127.0.0.1:6767", label: "Private computer" },
        ]),
      );
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({ theme: "dark", language: "en" }),
      );
    });
    await page.setViewportSize({ width, height: 950 });
    await page.goto(`http://localhost:${metroPort}/share/${id}#${secret}`);
    await expect(page.getByTestId("session-link-snapshot")).toContainText("A reviewed response", {
      timeout: 60000,
    });
    expect(new URL(page.url()).hash).toBe(`#${secret}`);
    await expect(page.getByTestId("session-link-snapshot")).not.toContainText("{{time}}");
    await page.reload();
    await expect(page.getByTestId("session-link-snapshot")).toContainText("A reviewed response", {
      timeout: 45000,
    });
    expect(requests.length).toBeGreaterThanOrEqual(2);
    for (const request of requests) {
      expect(request.url).toBe(endpoint);
      expect(request.authorization).toBe(`Bearer ${secret}`);
      expect(request.body).toEqual({ id });
    }
    expect(
      await page.getByTestId("session-link-snapshot").locator("img,a,iframe,script").count(),
    ).toBe(0);
    expect(await page.evaluate(() => (globalThis as { stolen?: boolean }).stolen)).toBeUndefined();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await info.attach(`shared-conversation-${width}`, {
      body: await page.screenshot({ path: info.outputPath(`shared-conversation-${width}.png`) }),
      contentType: "image/png",
    });
    revoked = true;
    await page.getByRole("button", { name: "Refresh conversation", exact: true }).click();
    await expect(page.getByTestId("session-link-unavailable")).toContainText("revoked");
    await expect(page.getByTestId("session-link-snapshot")).toHaveCount(0);
    const before = requests.length;
    for (const path of ["/share", "/share/not-an-id", "/share/malformed/extra"]) {
      await page.goto(`http://localhost:${metroPort}${path}#private-fragment-not-for-display`);
      await expect(page.getByTestId("session-link-unavailable")).toContainText(
        "SESSION_LINK_INVALID",
      );
      await expect(page.locator("body")).not.toContainText("private-fragment-not-for-display");
    }
    expect(requests).toHaveLength(before);
    expect(forbidden).toEqual([]);
    expect(sockets).toEqual([]);
  });
