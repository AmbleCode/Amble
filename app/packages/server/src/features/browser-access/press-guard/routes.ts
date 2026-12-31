import { Router } from "express";
import { z } from "zod";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type { PressGuardBook } from "./book.js";
import { GUARD_KINDS } from "./rules.js";

const ChangeSchema = z.union([
  z.object({ level: z.enum(["ask", "every", "never"]) }).strict(),
  z.object({ askUnattended: z.boolean() }).strict(),
  z.object({ parentAnswers: z.boolean() }).strict(),
  z
    .object({
      forget: z.object({ site: z.string().min(1).max(253), kind: z.enum(GUARD_KINDS) }).strict(),
    })
    .strict(),
]);

function apply(book: PressGuardBook, change: z.infer<typeof ChangeSchema>) {
  if ("level" in change) return book.setLevel(change.level);
  if ("askUnattended" in change) return book.setAskUnattended(change.askUnattended);
  if ("parentAnswers" in change) return book.setParentAnswers(change.parentAnswers);
  return book.forget(change.forget.site, change.forget.kind);
}

/** Host-local owner route for how much the browser asks and which sites are always allowed. */
export function createBrowserPressGuardRoutes(dependencies: { book: PressGuardBook }) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/", (_req, res) => {
    res.json(dependencies.book.get());
  });
  router.post("/", (req, res) => {
    const parsed = ChangeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: "BROWSER_PRESS_GUARD_REQUEST_INVALID" });
      return;
    }
    const change = apply(dependencies.book, parsed.data);
    change
      .then((settings) => {
        res.json(settings);
        return undefined;
      })
      .catch(() => {
        res.status(409).json({ code: "BROWSER_PRESS_GUARD_UNAVAILABLE" });
      });
  });
  return router;
}
