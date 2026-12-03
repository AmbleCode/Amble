import { mkdir, readFile, writeFile, copyFile, utimes } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { zipSync, unzipSync, gzipSync, strToU8 } from '../../app/node_modules/fflate/esm/index.mjs';
import { FIXED_DATE, swatchPng, tarArchive, rarArchive, savedPdf } from './assets.mjs';
import { legacyDoc, legacyPpt } from './legacy.mjs';
import { proposalDocx, roadmapPptx, openDocument, XML } from './modern-office.mjs';
const require = createRequire(new URL('../../app/packages/app/package.json', import.meta.url));
const XLSX = require('xlsx'),
  zahl = require('xlsx/dist/xlsx.zahl.js');
const repo = fileURLToPath(new URL('../../', import.meta.url));
const here = fileURLToPath(new URL('./', import.meta.url));
const outputRoot = path.join(repo, 'output/file-reader-examples-20261008');
const destination = path.resolve(process.argv[2] || here);
const inside = (target, root) => target === root || target.startsWith(root + path.sep);
if (!inside(destination, path.resolve(here)) && !inside(destination, outputRoot))
  throw new Error('Output must remain in the assigned sample/evidence scope');
await mkdir(destination, { recursive: true });
await mkdir(path.join(destination, 'archive-members'), { recursive: true });
await mkdir(path.join(destination, 'NOTICES'), { recursive: true });
const sampleRows = [];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
function zip(files) {
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, value]) => [
        name,
        [
          typeof value === 'string' ? strToU8(value) : value,
          { mtime: FIXED_DATE, level: name === 'mimetype' ? 0 : 6 },
        ],
      ]),
    ),
  );
}
async function sample(fileName, bytes, metadata) {
  await writeFile(path.join(destination, fileName), bytes);
  await utimes(path.join(destination, fileName), FIXED_DATE, FIXED_DATE);
  sampleRows.push({
    fileName,
    path: `examples/file-readers/${fileName}`,
    bytes: bytes.length,
    sha256: sha(bytes),
    ...metadata,
  });
}
const generated =
  'Authored by the repository sample generator; content/layout demo, not external application acceptance.';
await sample('proposal.docx', zip(proposalDocx()), {
  reader: 'office',
  format: 'DOCX',
  purpose: 'Proposal with headings, numbered items, Unicode and a delivery table',
  expectedText: ['A calmer project handoff', 'Working prototype', '日本語'],
  provenance: generated,
});
await sample('legacy-unicode.doc', legacyDoc(), {
  reader: 'office',
  format: 'DOC',
  purpose: 'Typed legacy piece-table demo with mixed ASCII and UTF-16',
  expectedText: ['Legacy Unicode memo', 'Unicode: α Ω — 日本語'],
  provenance:
    'Independently generated minimal FIB/piece-table OLE demo. Not Word-authored or an external Word compatibility claim.',
});
await sample('report.odt', zip(openDocument()), {
  reader: 'office',
  format: 'ODT',
  purpose: 'Quarterly report with headings, bullets and results table',
  expectedText: ['Quarterly delivery report', 'Milestones reviewed', '3 of 3'],
  provenance: generated,
});
const memo =
  '{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Arial;}}\\f0\\fs24 Team memo\\par Next review: Friday at 10:00.\\par\\bullet Bring one useful change\\par\\bullet Keep the handoff short\\par Unicode example: \\u945? and \\u937?.\\par}';
await sample('memo.rtf', strToU8(memo), {
  reader: 'office',
  format: 'RTF',
  purpose: 'A readable team memo with bullets and Unicode controls',
  expectedText: ['Team memo', 'Bring one useful change', 'Unicode example: α and Ω.'],
  provenance: generated,
});
await sample('roadmap.pptx', zip(roadmapPptx()), {
  reader: 'office',
  format: 'PPTX',
  purpose: 'Three slides: prototype, review, share',
  expectedText: ['A useful first delivery', 'Review and improve', 'Share the result'],
  pages: 3,
  provenance: generated,
});
await sample('legacy-slides.ppt', legacyPpt(), {
  reader: 'office',
  format: 'PPT',
  purpose: 'Typed legacy slide-text records with saved-section navigation',
  expectedText: ['Legacy slide demo', 'Next steps Ω'],
  pages: 2,
  provenance:
    'Independently generated SlideListWithText OLE demo. Saved record order only; not PowerPoint-authored or current-persist-graph acceptance.',
});
await sample('roadmap.odp', zip(openDocument(true)), {
  reader: 'office',
  format: 'ODP',
  purpose: 'The same three-slide roadmap in OpenDocument',
  expectedText: ['A useful first delivery', 'Review and improve', 'Share the result'],
  pages: 3,
  provenance: generated,
});
const fixtures = path.join(
  repo,
  'app/packages/app/src/features/file-previews/apple-preview/fixtures',
);
const fixtureProvenance =
  'MIT alfredchiesa/nim-iwork fixture; unmodified bytes, renamed. See NOTICES/nim-iwork-LICENSE.txt.';
const pages = new Uint8Array(await readFile(path.join(fixtures, 'simple.pages')));
const keynote = new Uint8Array(await readFile(path.join(fixtures, 'simple.key')));
await sample('notes.pages', pages, {
  reader: 'apple',
  format: 'Pages',
  purpose: 'Real Pages IWA fixture with two text paragraphs',
  expectedText: ['hello pages', 'second paragraph with some words'],
  fidelity: 'Recognized IWA text; layout and extraction order may differ',
  provenance: fixtureProvenance,
});
await sample('presentation.key', keynote, {
  reader: 'apple',
  format: 'Keynote',
  purpose: 'Real Keynote fixture with slides, bullets and presenter notes',
  expectedText: ['hello keynote', 'first bullet', 'second slide'],
  fidelity: 'Text extraction includes notes/template text; search for expected text',
  provenance: fixtureProvenance,
});
const saved = savedPdf();
await sample(
  'notes-saved-preview.pages',
  zip({ ...unzipSync(pages), 'QuickLook/Preview.pdf': saved }),
  {
    reader: 'apple',
    format: 'Pages',
    purpose: 'Real Pages package plus a generated saved PDF preview',
    expectedText: ['Hello Pages', 'second paragraph with some words'],
    fidelity: 'Saved PDF preview added by generator; not an Apple-authored current-layout claim',
    provenance:
      fixtureProvenance + ' Modified: ZIP repackaged and generated QuickLook/Preview.pdf added.',
  },
);
await writeFile(path.join(destination, 'saved-QuickLook-Preview.pdf'), saved);
const workbook = XLSX.utils.book_new();
const costs = XLSX.utils.aoa_to_sheet([
  ['Work item', 'Owner', 'Budget'],
  ['Prototype', 'Design', 1200],
  ['Review', 'Product', 450],
  ['Share', 'Delivery', 150],
  ['Total', '', 1800],
]);
costs.C5.f = 'SUM(C2:C4)';
for (const cell of ['C2', 'C3', 'C4', 'C5']) costs[cell].z = '$#,##0.00';
costs['!cols'] = [{ wch: 22 }, { wch: 18 }, { wch: 16 }];
XLSX.utils.book_append_sheet(workbook, costs, 'Budget');
XLSX.utils.book_append_sheet(
  workbook,
  XLSX.utils.aoa_to_sheet([
    ['Milestone', 'State'],
    ['Prototype', 'Ready to review'],
    ['Partner feedback', 'Planned'],
  ]),
  'Milestones',
);
workbook.Props = {
  Title: 'First delivery budget',
  Author: 'Amble sample library',
  CreatedDate: FIXED_DATE,
  ModifiedDate: FIXED_DATE,
};
// SheetJS generates template colors with Math.random. Seed only this isolated generator process.
let seed = 20261008;
const originalRandom = Math.random;
Math.random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
try {
  for (const format of ['numbers', 'xlsb']) {
    const bytes = new Uint8Array(
      XLSX.write(workbook, {
        type: 'array',
        bookType: format,
        numbers: zahl,
        compression: true,
      }),
    );
    // Normalize ZIP timestamps; contents remain the installed writer's actual output.
    await sample(`budget.${format}`, zip(unzipSync(bytes)), {
      reader: 'spreadsheet',
      format: format.toUpperCase(),
      purpose: 'Two-sheet budget with saved numeric values',
      expectedText: ['Work item', 'Prototype', 'Design', 'Milestones'],
      expectedCells: { A2: 'Prototype', C2: 1200, C5: 1800 },
      fidelity: 'Saved values; Amble does not calculate formulas. Writer may omit formula tokens.',
      provenance:
        'Written by installed Apache-2.0 SheetJS CE 0.20.3; Numbers template from xlsx.zahl.js, retained license in NOTICES.',
    });
  }
} finally {
  Math.random = originalRandom;
}
const epub = {
  mimetype: 'application/epub+zip',
  'META-INF/container.xml': `${XML}<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  'EPUB/book.opf': `${XML}<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="en"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">urn:uuid:119765b0-2026-4000-8000-202610080001</dc:identifier><dc:title>A field guide to useful handoffs</dc:title><dc:creator>Amble sample library</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-10-08T12:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="start" href="start.xhtml" media-type="application/xhtml+xml"/><item id="review" href="review.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="start"/><itemref idref="review"/></spine></package>`,
  'EPUB/nav.xhtml': `${XML}<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><h1>Contents</h1><ol><li><a href="start.xhtml">Start small</a></li><li><a href="review.xhtml">Review together</a></li></ol></nav></body></html>`,
  'EPUB/start.xhtml': `${XML}<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Start small</title></head><body><h1>Start small</h1><p>A useful first delivery makes one task easier. Begin with the action someone needs to take today.</p><h2>Choose a clear next step</h2><ul><li>Name the outcome.</li><li>Keep the supporting details readable.</li><li>Make it easy to return to the work.</li></ul></body></html>`,
  'EPUB/review.xhtml': `${XML}<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Review together</title></head><body><h1>Review together</h1><p>Try the result with a real task. Record the issues that block use before adding more features.</p><h2>Prepare the handoff</h2><ol><li>Explain what changed.</li><li>Show the next action.</li><li>Keep the original files available.</li></ol><p>Then share the result with the people who need it.</p></body></html>`,
};
await sample('field-guide.epub', zip(epub), {
  reader: 'ebook',
  format: 'EPUB',
  purpose: 'Two-chapter field guide with headings and lists',
  expectedText: ['A field guide to useful handoffs', 'Start small', 'Review together'],
  pages: 2,
  provenance: generated,
});
const members = {
  'guide.txt': strToU8(
    'Deliverables guide\nOpen budget.csv for the plan and swatch.png for a small static color sample.\nThese files are safe, local demonstration content.\n',
  ),
  'budget.csv': strToU8(
    'Work item,Owner,Budget\nPrototype,Design,1200\nReview,Product,450\nShare,Delivery,150\n',
  ),
  'swatch.png': swatchPng(),
};
for (const [name, bytes] of Object.entries(members)) {
  const file = path.join(destination, 'archive-members', name);
  await writeFile(file, bytes);
  await utimes(file, FIXED_DATE, FIXED_DATE);
}
const archiveInfo = {
  reader: 'archive',
  purpose: 'Browse guide.txt, budget.csv and a 64 × 48 static PNG without extracting to disk',
  expectedText: ['Deliverables guide', 'Prototype,Design,1200'],
  expectedMembers: Object.keys(members),
  provenance: generated,
};
await sample('deliverables.zip', zip(members), {
  ...archiveInfo,
  format: 'ZIP',
});
const tar = tarArchive(members);
await sample('deliverables.tar', tar, { ...archiveInfo, format: 'TAR' });
await sample('deliverables.tgz', gzipSync(tar, { mtime: FIXED_DATE.getTime() / 1000 }), {
  ...archiveInfo,
  format: 'TAR.GZ',
});
await sample('deliverables.tar.gz', gzipSync(tar, { mtime: FIXED_DATE.getTime() / 1000 }), {
  ...archiveInfo,
  format: 'TAR.GZ',
});
await sample('deliverables.rar', rarArchive(members), {
  ...archiveInfo,
  format: 'RAR5',
  provenance:
    'Independently authored RAR5 store-only headers/data/CRCs from official rarlab.com/technote.htm; no UnRAR source or commercial tool used.',
});
const tool = process.env.FILE_READER_TAR || (process.platform === 'win32' ? 'tar.exe' : 'bsdtar');
const args = [
  '--format',
  '7zip',
  '-cf',
  path.join(destination, 'deliverables.7z'),
  // Copy logical entries from our deterministic USTAR rather than inheriting
  // Windows access/change times from filesystem source files. No disk extraction.
  `@${path.join(destination, 'deliverables.tar')}`,
];
const packed = spawnSync(tool, args, { encoding: 'utf8', windowsHide: true });
if (packed.status !== 0) throw new Error(`7Z creation failed with ${tool}: ${packed.stderr}`);
await sample(
  'deliverables.7z',
  new Uint8Array(await readFile(path.join(destination, 'deliverables.7z'))),
  {
    ...archiveInfo,
    format: '7Z',
    provenance:
      'Created by Windows built-in bsdtar/libarchive --format 7zip from the authored deterministic USTAR; no disk extraction.',
  },
);
await copyFile(
  path.join(fixtures, 'LICENSE'),
  path.join(destination, 'NOTICES/nim-iwork-LICENSE.txt'),
);
await copyFile(
  path.join(repo, 'app/node_modules/xlsx/LICENSE'),
  path.join(destination, 'NOTICES/SheetJS-APACHE-2.0.txt'),
);
await writeFile(
  path.join(destination, 'NOTICES/README.md'),
  '# Sample provenance\n\nnotes.pages and presentation.key are renamed, byte-identical MIT nim-iwork fixtures. notes-saved-preview.pages is that Pages package repackaged with an authored saved PDF. Retain nim-iwork-LICENSE.txt. SheetJS writes the Numbers/XLSB files; Numbers includes its Apache-2.0 template, so retain SheetJS-APACHE-2.0.txt. Other sample content/assets and RAR5/OPC/ODF code are authored here, with no copied converter code. RAR facts: https://www.rarlab.com/technote.htm.\n',
);
sampleRows.sort((a, b) => a.fileName.localeCompare(b.fileName, 'en'));
const supportFiles = [];
for (const fileName of [
  'saved-QuickLook-Preview.pdf',
  ...Object.keys(members).map((name) => `archive-members/${name}`),
  'NOTICES/nim-iwork-LICENSE.txt',
  'NOTICES/SheetJS-APACHE-2.0.txt',
  'NOTICES/README.md',
]) {
  const bytes = await readFile(path.join(destination, fileName));
  supportFiles.push({ fileName, bytes: bytes.length, sha256: sha(bytes) });
}
const sourceHashes = {};
for (const fileName of ['generate.mjs', 'assets.mjs', 'legacy.mjs', 'modern-office.mjs'])
  sourceHashes[fileName] = sha(await readFile(path.join(here, fileName)));
const manifest = {
  schemaVersion: 1,
  title: 'Everyday file reader examples',
  generatedFor: '2026-10-08',
  generator: 'node examples/file-readers/generate.mjs',
  sourceHashes,
  dependencies: {
    xlsx: XLSX.version,
    fflate: '0.8.3',
    tar: spawnSync(tool, ['--version'], {
      encoding: 'utf8',
      windowsHide: true,
    }).stdout.trim(),
    zahlSha256: sha(await readFile(require.resolve('xlsx/dist/xlsx.zahl.js'))),
  },
  samples: sampleRows,
  supportFiles,
};
await writeFile(path.join(destination, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
process.stdout.write(`Generated ${sampleRows.length} actual-format samples in ${destination}\n`);
