import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const base = fileURLToPath(new URL('./', import.meta.url));
const evidence = fileURLToPath(
  new URL('../../output/file-reader-examples-20261008/', import.meta.url),
);
const manifestBytes = await readFile(path.join(base, 'manifest.json'));
const manifest = JSON.parse(manifestBytes.toString('utf8'));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const escape = (text) =>
  String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const mime = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  odt: 'application/vnd.oasis.opendocument.text',
  rtf: 'application/rtf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  odp: 'application/vnd.oasis.opendocument.presentation',
  pages: 'application/vnd.apple.pages',
  key: 'application/vnd.apple.keynote',
  numbers: 'application/vnd.apple.numbers',
  xlsb: 'application/vnd.ms-excel.sheet.binary.macroenabled.12',
  epub: 'application/epub+zip',
  zip: 'application/zip',
  '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar',
  tgz: 'application/gzip',
  gz: 'application/gzip',
  rar: 'application/vnd.rar',
};
const groups = [
  ['documents', 'Documents', ['proposal.docx', 'legacy-unicode.doc', 'report.odt', 'memo.rtf']],
  ['slides', 'Slides', ['roadmap.pptx', 'legacy-slides.ppt', 'roadmap.odp']],
  ['apple', 'Pages & Keynote', ['notes.pages', 'notes-saved-preview.pages', 'presentation.key']],
  ['spreadsheets', 'Spreadsheets', ['budget.numbers', 'budget.xlsb']],
  ['ebook', 'Ebook', ['field-guide.epub']],
  [
    'archives',
    'Archives',
    [
      'deliverables.zip',
      'deliverables.7z',
      'deliverables.tar',
      'deliverables.tgz',
      'deliverables.tar.gz',
      'deliverables.rar',
    ],
  ],
];
const ordered = groups.flatMap((group) => group[2]);
if (ordered.length !== manifest.samples.length || new Set(ordered).size !== 19)
  throw new Error('Gallery inventory differs from the 19-sample manifest');
const captures = [],
  links = [],
  sampleHtml = new Map();
function fidelity(name) {
  if (name === 'legacy-unicode.doc')
    return 'Typed legacy demo: main document text. External Word compatibility is unverified.';
  if (name === 'legacy-slides.ppt')
    return 'Typed legacy demo: saved text sections. Current slide order and revisions may differ.';
  if (name === 'notes-saved-preview.pages')
    return 'Added saved PDF preview; it may differ from the current document layout.';
  if (name === 'presentation.key')
    return 'Real Apple fixture: text may include notes and template content; reading order may differ.';
  if (name === 'notes.pages')
    return 'Real Apple fixture: text preview, with layout and reading order differences.';
  return '';
}
for (const [index, fileName] of ordered.entries()) {
  if (!/^[a-z\d.-]+$/i.test(fileName)) throw new Error('Unsafe gallery filename');
  const sample = manifest.samples.find((row) => row.fileName === fileName);
  if (!sample) throw new Error(`Missing sample ${fileName}`);
  const payload = await readFile(path.join(base, fileName));
  if (payload.length !== sample.bytes || sha(payload) !== sample.sha256)
    throw new Error(`Sample hash mismatch: ${fileName}`);
  const id = `sample-${index + 1}`,
    figures = [];
  for (const [mode, suffix, width, label] of [
    ['desktop', '1200-light', 1200, 'Desktop · light'],
    ['phone', '390-dark', 390, 'Phone · dark'],
  ]) {
    const capturePath = `previews/${fileName}-${suffix}.png`,
      png = await readFile(path.join(base, capturePath));
    if (
      png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.toString('ascii', 12, 16) !== 'IHDR'
    )
      throw new Error(`Invalid capture PNG: ${capturePath}`);
    const imageWidth = png.readUInt32BE(16),
      height = png.readUInt32BE(20);
    if (!imageWidth || !height) throw new Error(`Invalid capture dimensions: ${capturePath}`);
    const hash = sha(png);
    captures.push({
      path: `examples/file-readers/${capturePath}`,
      fileName,
      mode,
      captureCaseWidth: width,
      width: imageWidth,
      height,
      bytes: png.length,
      sha256: hash,
      evidenceType: 'actual source browser previews',
    });
    figures.push(
      `<figure class="capture ${mode}-shot"><figcaption><span>${label}</span><label class="enlarge"><input type="checkbox" aria-label="Enlarge ${escape(fileName)} ${mode} preview"><span>Full size</span></label></figcaption><div class="image-frame"><img src="data:image/png;base64,${png.toString('base64')}" width="${imageWidth}" height="${height}" loading="lazy" alt="${escape(fileName)} — actual source browser preview, ${mode === 'desktop' ? 'desktop light' : 'phone dark'}" data-capture-sha256="${hash}"></div></figure>`,
    );
  }
  const type = mime[fileName.split('.').at(-1)],
    note = fidelity(fileName);
  links.push({
    fileName,
    bytes: payload.length,
    sha256: sample.sha256,
    mimeType: type,
  });
  sampleHtml.set(
    fileName,
    `<details class="sample" id="${id}"${index === 0 ? ' open' : ''}><summary><span class="summary-inner"><span class="file-name">${escape(fileName)}</span><span class="purpose">${escape(sample.purpose)}</span></span></summary><div class="sample-body"><div class="sample-actions"><a class="file-link" href="data:${type};base64,${payload.toString('base64')}" download="${escape(fileName)}" data-file-sha256="${sample.sha256}">Download sample<span class="sr-only"> ${escape(fileName)}</span></a><span class="capture-evidence">Actual source browser previews</span></div>${note ? `<p class="fidelity">${note}</p>` : ''}<div class="capture-pair">${figures.join('')}</div></div></details>`,
  );
}
const css = `
:root{color-scheme:light dark;--bg:#f8f9fa;--surface:#fff;--text:#20252a;--muted:#535d65;--line:#d8dde1;--active:#e7edf0;--focus:#216675;--link:#175866}
@media(prefers-color-scheme:dark){:root{--bg:#141719;--surface:#1c2023;--text:#edf0f2;--muted:#bcc4c9;--line:#3b444a;--active:#303b40;--focus:#9bdae4;--link:#b1dfe6}}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;font:15px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--bg);color:var(--text)}.page{min-height:100vh;background:var(--bg);color:var(--text)}.wrap{max-width:1080px;margin:auto;padding:32px 24px}h1{font-size:28px;line-height:1.2;margin:0 0 12px;font-weight:600}h2{font-size:18px;font-weight:600;margin:0 0 12px}p{margin:0 0 12px}.intro{max-width:720px;color:var(--muted)}a{color:var(--link);text-underline-offset:3px}a:focus-visible,summary:focus-visible,input:focus-visible{outline:3px solid var(--focus);outline-offset:3px}nav{display:flex;flex-wrap:wrap;gap:8px 20px;margin:20px 0}nav a{min-height:44px;display:flex;align-items:center}.controls{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:start;padding:16px 0 24px;border-bottom:1px solid var(--line)}fieldset{margin:0;padding:0;border:0;display:flex;flex-wrap:wrap;gap:8px}legend{color:var(--muted);font-size:13px;margin-bottom:8px}.choice,.appearance summary,.enlarge{display:inline-flex;align-items:center;gap:8px;min-height:44px;cursor:pointer}.choice{padding:8px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)}input{accent-color:var(--focus);width:18px;height:18px;flex:none}.choice:has(input:checked){background:var(--active)}.appearance{color:var(--muted)}.appearance summary{padding:0 8px}.appearance fieldset{padding:12px 0}.section{margin-top:32px;scroll-margin-top:24px}.sample{border-top:1px solid var(--line)}.sample:last-child{border-bottom:1px solid var(--line)}.sample>summary{display:block;padding:16px 4px;cursor:pointer;min-height:60px;list-style:none}.summary-inner{display:grid;grid-template-columns:1fr;gap:4px}.file-name,.purpose{display:block}.sample>summary:before{content:"+";position:absolute;margin-left:-20px;color:var(--muted)}.sample[open]>summary:before{content:"−"}.file-name{font-weight:500;overflow-wrap:anywhere}.purpose{color:var(--muted);font-size:14px}.sample-body{padding:0 4px 24px}.sample-actions{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;margin:4px 0 12px}.file-link{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:8px 16px;border:1px solid var(--line);border-radius:8px;text-decoration:none;background:var(--surface)}.file-link:hover{background:var(--active)}.capture-evidence,.fidelity{font-size:13px;color:var(--muted)}.fidelity{max-width:720px;margin-bottom:12px}.capture{margin:0}.capture figcaption{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;min-height:44px;font-size:13px;color:var(--muted)}.enlarge{padding:0 8px}.image-frame{max-width:100%;overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:8px;max-height:680px;overscroll-behavior:contain}.capture img{display:block;max-width:100%;width:auto;height:auto;margin:auto}.phone-shot img{max-width:min(100%,390px)}.capture:has(.enlarge input:checked) img{max-width:none;margin:0}.capture:has(.enlarge input:checked) .image-frame{max-height:80vh}.capture-pair{display:grid;gap:20px}body:has(#desktop:checked) .phone-shot{display:none}body:has(#phone:checked) .desktop-shot{display:none}body:has(#theme-light:checked){color-scheme:light;--bg:#f8f9fa;--surface:#fff;--text:#20252a;--muted:#535d65;--line:#d8dde1;--active:#e7edf0;--focus:#216675;--link:#175866}body:has(#theme-dark:checked){color-scheme:dark;--bg:#141719;--surface:#1c2023;--text:#edf0f2;--muted:#bcc4c9;--line:#3b444a;--active:#303b40;--focus:#9bdae4;--link:#b1dfe6}footer{border-top:1px solid var(--line);margin-top:32px;padding-top:20px;font-size:13px;color:var(--muted)}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media(max-width:600px){.wrap{padding:24px}.sample>summary{padding:16px 0}.summary-inner{grid-template-columns:1fr;gap:4px}h1{font-size:24px}.controls{gap:12px}.image-frame{padding:4px}.purpose{font-size:13px}.section{margin-top:24px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{.controls,nav,.sample-actions,.enlarge{display:none}.sample-body{display:block}.image-frame{max-height:none;overflow:visible}.capture img{max-width:100%}}
`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Everyday file examples · Amble</title><style>${css}</style></head><body><main class="page"><div class="wrap"><header><h1>Everyday file examples</h1><p class="intro">See how 19 sample files look in Amble. Open <strong>examples/file-readers</strong> in your project's Files panel, then choose a file to try its reader.</p><p class="intro">Choose a preview size, open a sample row, and use Full size to inspect the capture.</p><nav aria-label="Sample groups">${groups.map(([id, title]) => `<a href="#${id}">${title}</a>`).join('')}</nav><div class="controls"><fieldset><legend>Preview</legend><label class="choice"><input type="radio" id="desktop" name="preview" checked>Desktop · light</label><label class="choice"><input type="radio" id="phone" name="preview">Phone · dark</label></fieldset><details class="appearance"><summary>Page colors</summary><fieldset><legend class="sr-only">Page colors</legend><label class="choice"><input type="radio" name="theme" id="theme-system" checked>System</label><label class="choice"><input type="radio" name="theme" id="theme-light">Light</label><label class="choice"><input type="radio" name="theme" id="theme-dark">Dark</label></fieldset></details></div></header>${groups.map(([id, title, names]) => `<section class="section" id="${id}" aria-labelledby="${id}-heading"><h2 id="${id}-heading">${title}</h2>${names.map((name) => sampleHtml.get(name)).join('')}</section>`).join('')}<footer><p>Capture evidence: actual source browser previews, in desktop/light and phone/dark capture cases. Installed app and physical-device acceptance are separate.</p><p>Sample sources, licenses, format limits and reproduction instructions are in the accompanying README.</p></footer></div></main></body></html>`;
// Verify embedded payloads/captures against source hashes before writing anything.
const pngHashes = [
  ...html.matchAll(/src="data:image\/png;base64,([^"]+)"[^>]*data-capture-sha256="([^"]+)"/g),
].map((match) => ({
  actual: sha(Buffer.from(match[1], 'base64')),
  expected: match[2],
}));
const fileHashes = [
  ...html.matchAll(
    /href="data:[^;]+;base64,([^"]+)" download="([^"]+)" data-file-sha256="([^"]+)"/g,
  ),
].map((match) => ({
  fileName: match[2],
  actual: sha(Buffer.from(match[1], 'base64')),
  expected: match[3],
}));
if (
  pngHashes.length !== 38 ||
  fileHashes.length !== 19 ||
  [...pngHashes, ...fileHashes].some((row) => row.actual !== row.expected)
)
  throw new Error('Embedded capture/file hash verification failed');
await mkdir(evidence, { recursive: true });
await writeFile(path.join(base, 'gallery.html'), html);
await writeFile(
  path.join(evidence, 'gallery-hashes.json'),
  JSON.stringify(
    {
      schemaVersion: 1,
      evidenceType: 'actual source browser previews',
      sourceManifestSha256: sha(manifestBytes),
      generatorSha256: sha(await readFile(fileURLToPath(import.meta.url))),
      gallery: {
        path: 'examples/file-readers/gallery.html',
        bytes: Buffer.byteLength(html),
        sha256: sha(Buffer.from(html)),
      },
      captures,
      sampleLinks: links,
      verification: {
        captures: pngHashes.length,
        sampleLinks: fileHashes.length,
        allEmbeddedBytesMatch: true,
        samplePayloadsUnchanged: true,
        externalImageRequests: 0,
        scripts: 0,
      },
    },
    null,
    2,
  ) + '\n',
);
await writeFile(
  path.join(evidence, 'gallery-validation.log'),
  `PASS: 38 embedded PNGs and 19 embedded sample links match their existing source hashes.\nGallery bytes: ${Buffer.byteLength(html)}\nNo sample/capture binaries regenerated or modified.\n`,
);
process.stdout.write(
  `Wrote offline gallery: 19 samples, 38 actual captures, ${Buffer.byteLength(html)} bytes; all embedded hashes verified.\n`,
);
