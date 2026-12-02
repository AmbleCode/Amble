import "@/i18n/test-locales";
import { expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import {
  guideSteps as buildGuideSteps,
  walkthroughExplanations as buildWalkthrough,
  shareProduct as shareStatus,
  type GuideContext,
  type ProductSharePorts,
} from "./model";

const t = i18n.getFixedT("en");
const guideSteps = (context: GuideContext) => buildGuideSteps(context, t);
const walkthroughExplanations = (context: GuideContext) => buildWalkthrough(context, t);
const shareProduct = async (p: ProductSharePorts) => t(await shareStatus(p));

const ports = (): ProductSharePorts => ({
  share: vi.fn(async () => "opened" as const),
  copy: vi.fn(async () => {}),
  rate: vi.fn(async () => {}),
  feedback: vi.fn(async () => {}),
});
test("guide reflects disconnected, restricted and connected development contexts without performing actions", () => {
  const offline = guideSteps({
    computerName: "Office PC",
    connected: false,
    canChangeProjects: true,
  });
  expect(offline).toHaveLength(5);
  expect(offline[0].text).toContain("Office PC is not connected");
  expect(offline.some((step) => step.text.includes("offline"))).toBe(false);
  expect(offline[1].text).toContain("unavailable");
  const viewer = guideSteps({ connected: true, canChangeProjects: false });
  expect(viewer[0].text).toContain("choose a shared app in Projects");
  expect(viewer[0].text).not.toContain("choose a project");
  expect(viewer[2].text).toContain("unavailable with App-only access");
  expect(viewer[3].text).toContain("restore your access");
  const developer = guideSteps({ connected: true, canChangeProjects: true });
  expect(developer[3].text).toContain("Start preview");
  expect(developer[3].text).toContain("stop the app and agent separately");
  expect(developer[4].text).toContain("create an invitation");
  expect(developer[4].text).toContain("App-only access");
  expect(developer[4].text).toContain("link or QR code");
  expect(developer[4].text).toContain("five minutes to redeem");
  expect(developer[4].text).toContain("access continues afterward");
  expect(developer[4].text).toContain("Remove access in sharing controls");
  expect(developer[4].text).toContain("preview setup and sharing permission");
  expect(guideSteps({ connected: false, canChangeProjects: false })[0].text).toContain(
    "does not require an Amble account",
  );
});
test("sharing distinguishes unavailable, cancellation and completion without implicitly copying", async () => {
  const p = ports();
  expect(await shareProduct(p)).toContain("cannot confirm delivery");
  p.share = async () => "unavailable";
  expect(await shareProduct(p)).toContain("choose Copy link");
  p.share = async () => "cancelled";
  expect(await shareProduct(p)).toContain("cancelled");
  p.share = async () => {
    throw { name: "AbortError" };
  };
  expect(await shareProduct(p)).toContain("cancelled");
  p.share = async () => {
    throw new Error("secret native detail");
  };
  expect(await shareProduct(p)).toContain("LYRE_PRODUCT_SHARE_FAILED");
  expect(await shareProduct(p)).not.toContain("secret");
  expect(p.copy).not.toHaveBeenCalled();
});

test("the reused setup presentation starts with an explanation and preserves all five contextual lessons", () => {
  const context = { connected: false, canChangeProjects: false };
  const lessons = walkthroughExplanations(context);
  expect(lessons).toHaveLength(6);
  expect(lessons[0].title).toBe("How Amble works");
  expect(lessons.slice(1)).toEqual(guideSteps(context));
});

test("injected locales interpolate computer names and retain restricted/offline guidance", () => {
  const spanish = i18n.getFixedT("es");
  const viewer = buildGuideSteps(
    { connected: true, canChangeProjects: false, computerName: "Estudio <&>" },
    spanish,
  );
  expect(viewer[0].text).toBe(
    "Estudio <&> está conectada. Ahora elige una app compartida en Proyectos.",
  );
  expect(viewer[2].text).toContain("El acceso solo a la app no permite");
  expect(viewer[4].text).toContain("no permite crear invitaciones");
  const chinese = buildGuideSteps(
    { connected: false, canChangeProjects: true, computerName: "工作室" },
    i18n.getFixedT("zh-CN"),
  );
  expect(chinese[0].text).toContain("工作室 未连接");
  expect(chinese[1].text).toContain("项目编辑不可用");
  const developer = buildGuideSteps({ connected: true, canChangeProjects: true }, spanish);
  expect(developer[4].text).toContain("cinco minutos para canjearla; el acceso continúa después");
});

test("Chinese guide directions use the visible Projects navigation label", () => {
  const chinese = i18n.getFixedT("zh-CN");
  const library = chinese("sidebar.actions.library");
  expect(library).toBe("项目");
  const steps = buildGuideSteps({ connected: false, canChangeProjects: false }, chinese);
  expect(steps[0].text).toContain(library);
  expect(steps[1].title).toBe(`在${library}中选择项目`);
  for (const connected of [false, true]) {
    for (const canChangeProjects of [false, true]) {
      const lessons = buildGuideSteps({ connected, canChangeProjects }, chinese);
      expect(lessons.flatMap(({ title, text }) => [title, text]).join(" ")).not.toContain("资料库");
    }
  }
});
