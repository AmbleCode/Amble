// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NotificationPreferencesSchema,
  isQuietHoursAt,
  normalizeNotificationPreferences,
  normalizeQuietHours,
  shouldDeliverNotification,
  type NotificationPreferences,
} from "./notification-preferences.js";

describe("notification-preferences", () => {
  it("defines default preferences with master, permission, error, terminalNeedsInput, and plugins on, and finished events off", () => {
    expect(DEFAULT_NOTIFICATION_PREFERENCES).toEqual({
      enabled: true,
      hidePreviews: false,
      events: {
        agentPermission: true,
        agentError: true,
        agentFinished: false,
        terminalNeedsInput: true,
        terminalFinished: false,
      },
      plugins: {
        enabled: true,
        muted: [],
      },
    });
    expect(NotificationPreferencesSchema.parse(DEFAULT_NOTIFICATION_PREFERENCES)).toEqual(
      DEFAULT_NOTIFICATION_PREFERENCES,
    );
  });

  it("normalizes undefined, partial, and malformed preference payloads to defaults", () => {
    expect(normalizeNotificationPreferences()).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
    expect(normalizeNotificationPreferences(null)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
    expect(normalizeNotificationPreferences("invalid")).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);

    const normalized = normalizeNotificationPreferences({
      enabled: false,
      hidePreviews: false,
      events: {
        agentFinished: true,
        agentError: "not-a-bool",
      },
      plugins: {
        muted: ["  review-bot ", "review-bot", "", 42, "ci-watcher"],
      },
    });

    expect(normalized).toEqual({
      enabled: false,
      hidePreviews: false,
      events: {
        agentPermission: true,
        agentError: true,
        agentFinished: true,
        terminalNeedsInput: true,
        terminalFinished: false,
      },
      plugins: {
        enabled: true,
        muted: ["ci-watcher", "review-bot"],
      },
    });
  });

  it("canonicalizes plugins.muted order so reordered arrays normalize to identical structures", () => {
    const a = normalizeNotificationPreferences({
      plugins: { muted: ["zeta", "alpha", "beta"] },
    });
    const b = normalizeNotificationPreferences({
      plugins: { muted: ["beta", "zeta", "alpha"] },
    });
    expect(a.plugins.muted).toEqual(["alpha", "beta", "zeta"]);
    expect(a).toEqual(b);
  });

  it("returns fresh cloned objects from normalizeNotificationPreferences so callers cannot mutate defaults", () => {
    const first = normalizeNotificationPreferences();
    first.events.agentFinished = true;
    first.plugins.muted.push("mutated-plugin");

    expect(DEFAULT_NOTIFICATION_PREFERENCES.events.agentFinished).toBe(false);
    expect(DEFAULT_NOTIFICATION_PREFERENCES.plugins.muted).toEqual([]);
    expect(normalizeNotificationPreferences()).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });

  it("delivers permission, error, terminal needs_input, and unmuted plugins under default preferences while blocking finished events", () => {
    const prefs = DEFAULT_NOTIFICATION_PREFERENCES;

    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "permission" })).toBe(true);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "error" })).toBe(true);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "finished" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "terminal", reason: "needs_input" })).toBe(
      true,
    );
    expect(shouldDeliverNotification(prefs, { kind: "terminal", reason: "finished" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "plugin", pluginId: "review-bot" })).toBe(true);
  });

  it("blocks every built-in event and every plugin when master enabled is false", () => {
    const prefs: NotificationPreferences = {
      enabled: false,
      hidePreviews: false,
      events: {
        agentPermission: true,
        agentError: true,
        agentFinished: true,
        terminalNeedsInput: true,
        terminalFinished: true,
      },
      plugins: {
        enabled: true,
        muted: [],
      },
    };

    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "permission" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "error" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "finished" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "terminal", reason: "needs_input" })).toBe(
      false,
    );
    expect(shouldDeliverNotification(prefs, { kind: "terminal", reason: "finished" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "plugin", pluginId: "review-bot" })).toBe(
      false,
    );
  });

  it("allows unmuted plugins when master is on and all built-in events are turned off", () => {
    const prefs: NotificationPreferences = {
      enabled: true,
      hidePreviews: false,
      events: {
        agentPermission: false,
        agentError: false,
        agentFinished: false,
        terminalNeedsInput: false,
        terminalFinished: false,
      },
      plugins: {
        enabled: true,
        muted: ["noisy-plugin"],
      },
    };

    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "permission" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "error" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "finished" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "terminal", reason: "needs_input" })).toBe(
      false,
    );
    expect(shouldDeliverNotification(prefs, { kind: "terminal", reason: "finished" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "plugin", pluginId: "review-bot" })).toBe(true);
    expect(shouldDeliverNotification(prefs, { kind: "plugin", pluginId: "noisy-plugin" })).toBe(
      false,
    );
  });

  it("blocks all plugins when plugins.enabled is false while still respecting built-in event toggles", () => {
    const prefs: NotificationPreferences = {
      enabled: true,
      hidePreviews: false,
      events: {
        agentPermission: true,
        agentError: false,
        agentFinished: true,
        terminalNeedsInput: false,
        terminalFinished: true,
      },
      plugins: {
        enabled: false,
        muted: [],
      },
    };

    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "permission" })).toBe(true);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "error" })).toBe(false);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "finished" })).toBe(true);
    expect(shouldDeliverNotification(prefs, { kind: "terminal", reason: "needs_input" })).toBe(
      false,
    );
    expect(shouldDeliverNotification(prefs, { kind: "terminal", reason: "finished" })).toBe(true);
    expect(shouldDeliverNotification(prefs, { kind: "plugin", pluginId: "review-bot" })).toBe(
      false,
    );
  });

  it("normalizes quiet hours and rejects equal or malformed ranges", () => {
    expect(normalizeQuietHours({ start: "22:00", end: "08:00" })).toEqual({
      start: "22:00",
      end: "08:00",
    });
    expect(normalizeQuietHours({ start: "7:00", end: "8:00" })).toBeUndefined();
    expect(normalizeQuietHours({ start: "22:00", end: "22:00" })).toBeUndefined();
    expect(normalizeQuietHours(null)).toBeUndefined();
    expect(
      normalizeNotificationPreferences({ quietHours: { start: "22:00", end: "08:00" } }),
    ).toMatchObject({
      quietHours: { start: "22:00", end: "08:00" },
    });
    expect(
      normalizeNotificationPreferences({ quietHours: { start: "bad", end: "08:00" } }),
    ).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });

  it("checks quiet hours across midnight and within the day", () => {
    const overnight = { start: "22:00", end: "08:00" };
    expect(isQuietHoursAt(overnight, new Date(2026, 11, 18, 23, 0))).toBe(true);
    expect(isQuietHoursAt(overnight, new Date(2026, 11, 18, 7, 59))).toBe(true);
    expect(isQuietHoursAt(overnight, new Date(2026, 11, 18, 8, 0))).toBe(false);
    expect(isQuietHoursAt(overnight, new Date(2026, 11, 18, 14, 0))).toBe(false);
    const midday = { start: "12:00", end: "14:00" };
    expect(isQuietHoursAt(midday, new Date(2026, 11, 18, 12, 0))).toBe(true);
    expect(isQuietHoursAt(midday, new Date(2026, 11, 18, 14, 0))).toBe(false);
  });

  it("holds routine notifications during quiet hours but lets permission and input prompts through", () => {
    const prefs = normalizeNotificationPreferences({
      events: { agentFinished: true, terminalFinished: true },
      quietHours: { start: "22:00", end: "08:00" },
    });
    const night = new Date(2026, 11, 18, 23, 0);
    const day = new Date(2026, 11, 18, 12, 0);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "permission" }, night)).toBe(
      true,
    );
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "error" }, night)).toBe(true);
    expect(
      shouldDeliverNotification(prefs, { kind: "terminal", reason: "needs_input" }, night),
    ).toBe(true);
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "finished" }, night)).toBe(
      false,
    );
    expect(shouldDeliverNotification(prefs, { kind: "terminal", reason: "finished" }, night)).toBe(
      false,
    );
    expect(shouldDeliverNotification(prefs, { kind: "plugin", pluginId: "bot" }, night)).toBe(
      false,
    );
    expect(shouldDeliverNotification(prefs, { kind: "agent", reason: "finished" }, day)).toBe(true);
    expect(shouldDeliverNotification(prefs, { kind: "plugin", pluginId: "bot" }, day)).toBe(true);
  });
});
