/** Static host-owned worker code. Only bytes/format cross the decoder boundary. */
export const MANAGER_DECODE_WORKER = String.raw`
const { parentPort, workerData } = require('node:worker_threads');
const { bytes, format, filename, entries } = workerData;
const passages = [];
let limited = false, characters = 0;
function append(locator, value) {
  if (passages.length >= 30 || characters >= 24000) { limited = true; return false; }
  const original = String(value), text = original.slice(0, Math.min(1200, 24000 - characters));
  if (!text.trim()) return true;
  limited ||= text.length < original.length || locator.length > 512;
  passages.push({ locator: locator.slice(0, 512), text }); characters += text.length;
  return true;
}
async function pdf(input) {
  const reader = await import(entries.pdf);
  const document = await reader.readPdfText(input);
  limited ||= document.limited;
  for (const page of document.pages) for (const item of page.items)
    if (!append('page ' + page.number + ' item ' + item.index, item.text)) return;
  if (!passages.length) limited = true; // Stored text is absent; no OCR claim.
}
function spreadsheetCells(reader, sheet, scan) {
  const rows = new Map();
  // !fullref records content the existing bounded parser could not retain.
  limited ||= !!sheet['!fullref'] && reader.spreadsheetRange(sheet).limited;
  for (const address of Object.keys(sheet)) {
    if (++scan.visited > 100000) { limited = true; scan.stopped = true; break; }
    const match = /^([A-Z]{1,3})([1-9][0-9]{0,6})$/.exec(address);
    if (!match) continue;
    let column = 0;
    for (const char of match[1]) column = column * 26 + char.charCodeAt(0) - 64;
    const row = Number(match[2]);
    const cell = reader.spreadsheetCell(sheet, row - 1, column - 1);
    if (!String(cell.text).trim() && !cell.formula) continue;
    if (column > reader.SPREADSHEET_MAX_COLUMNS || row > reader.SPREADSHEET_MAX_ROWS) {
      limited = true; continue;
    }
    const value = cell.formula ? cell.text + ' (saved formula: ' + cell.formula + ')' : cell.text;
    const cells = rows.get(row) || [];
    cells.push({ address, column, encoded: JSON.stringify(String(value)) });
    rows.set(row, cells);
  }
  return [...rows].sort((left, right) => left[0] - right[0]);
}
function appendSpreadsheetCell(name, cell) {
  const prefix = cell.address + '=';
  for (let offset = 0; offset < cell.encoded.length;) {
    const maximum = Math.min(1200, 24000 - characters) - prefix.length;
    if (maximum <= 0) { limited = true; return false; }
    const part = cell.encoded.slice(offset, offset + maximum);
    const locator = 'sheet ' + JSON.stringify(name) + ' cell ' + cell.address +
      ' encoded saved text characters ' + (offset + 1) + '-' + (offset + part.length);
    if (!append(locator, prefix + part)) return false;
    offset += part.length;
  }
  return true;
}
function appendSpreadsheetRow(name, cells) {
  let text = '', first = '', last = '';
  const flush = () => {
    if (!text) return true;
    const accepted = append('sheet ' + JSON.stringify(name) + ' range ' + first + ':' + last, text);
    text = ''; first = ''; last = '';
    return accepted;
  };
  for (const cell of cells.sort((left, right) => left.column - right.column)) {
    const value = cell.address + '=' + cell.encoded;
    if (value.length > 1200) {
      if (!flush() || !appendSpreadsheetCell(name, cell)) return false;
      continue;
    }
    if (text.length && text.length + 2 + value.length > 1200 && !flush()) return false;
    if (!first) first = cell.address;
    text += (text ? '; ' : '') + value;
    last = cell.address;
  }
  return flush();
}
async function spreadsheet() {
  const reader = await import(entries.spreadsheet);
  const document = reader.readSpreadsheet(bytes, filename);
  const scan = { visited: 0, stopped: false };
  for (const name of document.names) {
    const rows = spreadsheetCells(reader, document.workbook.Sheets[name], scan);
    for (const [, cells] of rows) if (!appendSpreadsheetRow(name, cells)) return;
    if (scan.stopped) return;
  }
}
async function office() {
  const reader = await import(entries.office);
  const document = await reader.readOfficeDocument(bytes, filename);
  // The retained content decoder explicitly omits layout/media and some authored content.
  limited = true;
  for (let page = 0; page < document.pages.length; page++) {
    const blocks = document.pages[page].blocks;
    for (let block = 0; block < blocks.length; block++) {
      const value = blocks[block], locator = 'section ' + (page + 1) + ' block ' + (block + 1);
      if (value.kind === 'table') {
        for (let row = 0; row < value.rows.length; row++)
          if (!append(locator + ' row ' + (row + 1), value.rows[row].join('\t'))) return;
      } else if (!append(locator, value.text)) return;
    }
  }
}
async function apple() {
  const reader = await import(entries.apple);
  const document = reader.decodeAppleDocument(bytes, filename);
  limited = true; // Saved preview/text is not a reconstruction of the authored document.
  if (document.kind === 'pdf') return pdf(document.bytes);
  if (document.kind === 'text') for (let i = 0; i < document.paragraphs.length; i++)
    if (!append('stored paragraph ' + (i + 1), document.paragraphs[i])) return;
  // A thumbnail is available to a viewer, but supplies no knowledge text.
}
(async () => {
  try {
    if (format === 'pdf') await pdf(bytes);
    else if (['xlsx','xls','xlsm','xlsb','numbers','ods','csv','tsv'].includes(format)) await spreadsheet();
    else if (['doc','docx','odt','rtf','ppt','pptx','odp'].includes(format)) await office();
    else if (['pages','key','keynote'].includes(format)) await apple();
    else throw new Error('Unsupported format');
    parentPort.postMessage({ ok: true, passages, limited });
  } catch (error) {
    const code = typeof error?.code === 'string' ? error.code : 'MANAGER_SOURCE_UNAVAILABLE';
    parentPort.postMessage({ ok: false, code });
  }
})();
`;
