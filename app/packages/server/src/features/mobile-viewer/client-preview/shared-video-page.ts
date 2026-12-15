import type { IncomingMessage, ServerResponse } from "node:http";

const messages: Record<string, readonly [string, string]> = {
  ar: ["مشاهدة فقط", "من {{host}}"],
  en: ["Watch only", "From {{host}}"],
  es: ["Solo ver", "Desde {{host}}"],
  fr: ["Visionnage seul", "Depuis {{host}}"],
  ja: ["視聴のみ", "{{host}} から"],
  ko: ["시청만 가능", "공유한 컴퓨터: {{host}}"],
  pt: ["Só assistir", "De {{host}}"],
  ru: ["Только просмотр", "С компьютера {{host}}"],
  uk: ["Лише перегляд", "З комп’ютера {{host}}"],
  zh: ["仅观看", "来自 {{host}}"],
};

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escape = (value: string) => value.replace(/[&<>"]/g, (character) => escapes[character]!);

function preferredLanguage(header: string | undefined): string {
  const preferences = (header ?? "").split(",").map((entry) => {
    const [tag, weight] = entry.trim().toLowerCase().split(";q=");
    return { language: tag?.split("-")[0] ?? "", priority: weight ? Number(weight) : 1 };
  });
  return (
    preferences
      .sort((a, b) => b.priority - a.priority)
      .find(({ language, priority }) => priority > 0 && Object.hasOwn(messages, language))
      ?.language ?? "en"
  );
}

export function sendSharedVideoPage(
  request: IncomingMessage,
  response: ServerResponse,
  title: string,
  hostName: string | undefined,
): void {
  const lang = preferredLanguage(request.headers["accept-language"]);
  const [scope, from] = messages[lang]!;
  const safeTitle = escape(title);
  const attribution = hostName
    ? `<p>${escape(from).replace("{{host}}", `<bdi>${escape(hostName)}</bdi>`)}</p>`
    : "";
  const body =
    Buffer.from(`<!doctype html><html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}">
    <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${safeTitle}</title>
    <style>
      :root{color-scheme:dark;background:#141618;color:#f2f2f0;font:14px/1.4 system-ui,sans-serif}
      *{box-sizing:border-box}body{margin:0}
      header{display:flex;align-items:center;min-height:52px;padding:0 24px;border-bottom:1px solid #2c3136;font-weight:500}
      main{width:min(640px,calc(100% - 48px));margin:32px auto}
      .heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}
      h1{font-size:22px;font-weight:500;overflow-wrap:anywhere;margin:0}
      p{color:#b0b0ac;font-size:12px;margin:4px 0 0}
      .scope{flex:none;border-radius:999px;padding:3px 8px;background:#33383d;color:#b0b0ac;font-size:12px}
      video{display:block;width:100%;aspect-ratio:16/9;background:#0a0a0a;border:1px solid #2c3136;border-radius:12px}
      @media(max-width:480px){main{width:calc(100% - 32px);margin:24px auto}header{padding:0 16px}h1{font-size:18px}}
    </style></head>
    <body><header>Amble</header><main><div class="heading"><div><h1 dir="auto">${safeTitle}</h1>${attribution}</div>
    <span class="scope">${escape(scope)}</span></div>
    <video src="video" controls playsinline preload="metadata" controlslist="nodownload" aria-label="${safeTitle}"></video>
    </main></body></html>`);
  response.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": body.length,
    "Content-Security-Policy":
      "default-src 'none'; script-src 'self'; connect-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
  });
  response.end(request.method === "HEAD" ? undefined : body);
}
