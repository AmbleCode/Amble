import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
// Only presentation/lifecycle exports are replaced so public entries are usable
// in Node. Every document/archive decoder below is the actual production reader.
vi.mock('../../app/packages/app/src/features/file-previews/office-preview/preview', () => ({
  OfficePreview: () => null,
}));
vi.mock('../../app/packages/app/src/features/file-previews/apple-preview/preview', () => ({
  ApplePreview: () => null,
}));
vi.mock('../../app/packages/app/src/features/file-previews/ebook-preview/preview', () => ({
  EbookPreview: () => null,
}));
vi.mock('../../app/packages/app/src/features/file-previews/archive-preview/preview', () => ({
  ArchivePreview: () => null,
}));
vi.mock(
  '../../app/packages/app/src/features/file-previews/archive-preview/use-archive-runtime',
  () => ({
    useArchiveRuntime: () => null,
  }),
);
import { readOfficeDocument } from '../../app/packages/app/src/features/file-previews/office-preview';
import { decodeAppleDocument } from '../../app/packages/app/src/features/file-previews/apple-preview';
import { openEbook } from '../../app/packages/app/src/features/file-previews/ebook-preview';
import {
  openArchive,
  openLibarchive,
  previewArchiveMember,
  scanLibarchive,
  type ArchiveWasmModule,
} from '../../app/packages/app/src/features/file-previews/archive-preview';
// The existing spreadsheet feature exports its pure parser from model.ts; its
// main public entry exposes UI only. Use that actual owner, not a copied decoder.
import {
  readSpreadsheet,
  spreadsheetCell,
} from '../../app/packages/app/src/features/file-previews/spreadsheet-preview/model';
import libarchive from '../../app/packages/app/src/features/file-previews/archive-preview/decoder/libarchive.cjs';
import { capArchiveWasm } from '../../app/packages/app/src/features/file-previews/archive-preview/cap-wasm-memory.mjs';
import { unzipSync } from '../../app/node_modules/fflate/esm/index.mjs';
const base = fileURLToPath(new URL('./', import.meta.url));
interface Sample {
  fileName: string;
  sha256: string;
  bytes: number;
  reader: string;
  expectedText: string[];
  expectedMembers?: string[];
  pages?: number;
  expectedCells?: Record<string, string | number>;
}
const manifest = JSON.parse(readFileSync(path.join(base, 'manifest.json'), 'utf8')) as {
  samples: Sample[];
};
const bytes = (name: string) => new Uint8Array(readFileSync(path.join(base, name)));
const factory = async () =>
  (await libarchive({
    wasmBinary: capArchiveWasm(
      readFileSync(
        new URL(
          '../../app/packages/app/src/features/file-previews/archive-preview/decoder/libarchive.wasm',
          import.meta.url,
        ),
      ),
    ),
    print: () => undefined,
    printErr: () => undefined,
  })) as ArchiveWasmModule;
it.each(manifest.samples)('actual bytes/hash/content for $fileName', async (sample) => {
  const data = bytes(sample.fileName);
  expect(data.length).toBe(sample.bytes);
  expect(createHash('sha256').update(data).digest('hex')).toBe(sample.sha256);
  if (sample.reader === 'office') {
    const document = await readOfficeDocument(data, sample.fileName);
    const text = document.pages
      .flatMap((p) => p.blocks)
      .map((b) => (b.kind === 'table' ? b.rows.flat().join(' ') : b.text))
      .join('\n');
    for (const expected of sample.expectedText) expect(text).toContain(expected);
    if (sample.pages) expect(document.pages).toHaveLength(sample.pages);
  } else if (sample.reader === 'apple') {
    const document = decodeAppleDocument(data, sample.fileName);
    if (sample.fileName.includes('saved-preview')) {
      expect(document.kind).toBe('pdf');
      if (document.kind === 'pdf') {
        expect(document.bytes).toEqual(bytes('saved-QuickLook-Preview.pdf'));
        for (const expected of sample.expectedText)
          expect(new TextDecoder().decode(document.bytes)).toContain(expected);
      }
    } else {
      expect(document.kind).toBe('text');
      if (document.kind === 'text')
        for (const expected of sample.expectedText)
          expect(document.paragraphs.join('\n')).toContain(expected);
    }
  } else if (sample.reader === 'spreadsheet') {
    const document = readSpreadsheet(data, sample.fileName);
    expect(document.names).toEqual(['Budget', 'Milestones']);
    const sheet = document.workbook.Sheets.Budget;
    expect(spreadsheetCell(sheet, 1, 0).text).toBe('Prototype');
    expect(sheet.C2.v).toBe(1200);
    expect(sheet.C5.v).toBe(1800);
  } else if (sample.reader === 'ebook') {
    const document = await openEbook(data);
    expect(document.title).toBe(sample.expectedText[0]);
    expect(document.chapters).toHaveLength(2);
    const blocks = await Promise.all(document.chapters.map((c) => c.read()));
    for (const expected of sample.expectedText.slice(1))
      expect(
        blocks
          .flat()
          .map((b) => b.text)
          .join('\n'),
      ).toContain(expected);
  } else {
    const runtime = {
      scan: (data: Uint8Array, selected?: string) => scanLibarchive(data, factory, selected),
    };
    const model = /\.(7z|rar)$/.test(sample.fileName)
      ? await openLibarchive(data, sample.fileName, runtime)
      : await openArchive(data, sample.fileName);
    expect(
      model.members
        .filter((m) => !m.directory)
        .map((m) => m.path)
        .sort(),
    ).toEqual([...sample.expectedMembers!].sort());
    for (const name of sample.expectedMembers!) {
      const member = model.members.find((m) => m.path === name)!;
      expect(await member.read()).toEqual(bytes(`archive-members/${name}`));
      const preview = await previewArchiveMember(member);
      if (name.endsWith('.png')) expect(preview.kind).toBe('image');
      else {
        expect(preview.kind).toBe('text');
        if (preview.kind === 'text')
          expect(preview.text).toContain(
            name === 'guide.txt' ? 'Deliverables guide' : 'Prototype,Design,1200',
          );
      }
    }
  }
});
it.each(['proposal.docx', 'roadmap.pptx'])('$0 is a complete connected OPC package', (name) => {
  const files = unzipSync(bytes(name));
  expect(files['[Content_Types].xml']).toBeDefined();
  expect(files['_rels/.rels']).toBeDefined();
  for (const [member, data] of Object.entries(files)) {
    if (!member.endsWith('.rels')) continue;
    const text = new TextDecoder().decode(data);
    const owner = member === '_rels/.rels' ? '' : member.replace(/\/_rels\/[^/]+\.rels$/, '');
    for (const match of text.matchAll(/Target="([^"]+)"/g))
      expect(
        files[path.posix.normalize(path.posix.join(owner, match[1]))],
        `${member}: ${match[1]}`,
      ).toBeDefined();
  }
  expect(new TextDecoder().decode(files['[Content_Types].xml'])).toContain(
    name.endsWith('docx') ? 'word/document.xml' : 'ppt/presentation.xml',
  );
});
it.each(['report.odt', 'roadmap.odp', 'field-guide.epub'])(
  '$0 has first stored mimetype and required package metadata',
  (name) => {
    const data = bytes(name),
      view = new DataView(data.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(8, true)).toBe(0);
    expect(new TextDecoder().decode(data.subarray(30, 30 + view.getUint16(26, true)))).toBe(
      'mimetype',
    );
    const files = unzipSync(data);
    expect(
      files[name.endsWith('epub') ? 'META-INF/container.xml' : 'META-INF/manifest.xml'],
    ).toBeDefined();
  },
);
