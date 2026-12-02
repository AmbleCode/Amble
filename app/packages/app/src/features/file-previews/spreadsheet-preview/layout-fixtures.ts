import { strToU8, unzipSync, zipSync, zlibSync } from "fflate";
import { utils, write } from "xlsx";

export function styledWorkbookFixture(
  options: { external?: boolean; svg?: string; oversizedImage?: boolean; chartType?: string } = {},
): Uint8Array {
  const book = utils.book_new();
  const sheet = utils.aoa_to_sheet([
    ["Saved layout", null, "Value"],
    ["First", null, 1200.5],
    ["Second", null, 800],
    ["Total", null, 2000.5],
  ]);
  sheet.C2.z = "$#,##0.00";
  sheet.C4.f = "SUM(C2:C3)";
  utils.book_append_sheet(book, sheet, "Budget");
  const parts = unzipSync(new Uint8Array(write(book, { type: "array", bookType: "xlsx" })));
  const xml = new TextDecoder().decode(parts["xl/worksheets/sheet1.xml"]);
  parts["xl/worksheets/sheet1.xml"] = strToU8(
    xml
      .replace(
        "<sheetData>",
        '<cols><col min="1" max="1" width="30"/><col min="2" max="2" width="15"/><col min="3" max="3" width="20"/></cols><sheetData>',
      )
      .replace(/<c r="A1"[^>]*>/, '<c r="A1" s="1" t="str">')
      .replace(/<c r="C2"[^>]*>/, '<c r="C2" s="2">')
      .replace('<row r="1">', '<row r="1" ht="36" customHeight="1">')
      .replace(
        "</worksheet>",
        '<mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells><drawing r:id="rDrawing"/></worksheet>',
      ),
  );
  parts["xl/styles.xml"] = strToU8(
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="$#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><i/><sz val="18"/><name val="Georgia"/><color rgb="FF224488"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFDD88"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="thick"><color rgb="FF224488"/></bottom></border></borders><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0"/></cellXfs></styleSheet>',
  );
  parts["xl/worksheets/_rels/sheet1.xml.rels"] = strToU8(
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rDrawing" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../../drawings/drawing1.xml"/></Relationships>',
  );
  const imageName = options.svg ? "image1.svg" : "image1.png";
  parts["xl/drawings/_rels/drawing1.xml.rels"] = strToU8(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${options.external ? "https://external.invalid/private.png" : `../../media/${imageName}`}" ${options.external ? 'TargetMode="External"' : ""}/><Relationship Id="rChart" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../../charts/chart1.xml"/></Relationships>`,
  );
  parts["xl/drawings/drawing1.xml"] = strToU8(
    '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>95250</xdr:colOff><xdr:row>5</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="1143000" cy="762000"/><xdr:pic><xdr:blipFill><a:blip r:embed="rImage"/></xdr:blipFill></xdr:pic><xdr:clientData/></xdr:oneCellAnchor><xdr:oneCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>9</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="3429000" cy="2171700"/><xdr:graphicFrame><a:graphic><a:graphicData><c:chart r:id="rChart"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>',
  );
  const chart = options.chartType ?? "barChart";
  parts["xl/charts/chart1.xml"] = strToU8(
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>Quarterly saved results</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:${chart}><c:barDir val="col"/><c:grouping val="clustered"/><c:ser><c:tx><c:v>Revenue</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="224488"/></a:solidFill></c:spPr><c:cat><c:strRef><c:f>Budget!A2:A3</c:f><c:strCache><c:ptCount val="2"/><c:pt idx="0"><c:v>First</c:v></c:pt><c:pt idx="1"><c:v>Second</c:v></c:pt></c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>Budget!C2:C3</c:f><c:numCache><c:ptCount val="2"/><c:pt idx="0"><c:v>1200.5</c:v></c:pt><c:pt idx="1"><c:v>800</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:${chart}></c:plotArea></c:chart></c:chartSpace>`,
  );
  if (options.svg) parts[`xl/media/${imageName}`] = strToU8(options.svg);
  else {
    const png = savedImageFixture();
    if (options.oversizedImage) new DataView(png.buffer).setUint32(16, 12001);
    parts[`xl/media/${imageName}`] = new Uint8Array(png);
  }
  parts["[Content_Types].xml"] = strToU8(
    new TextDecoder()
      .decode(parts["[Content_Types].xml"])
      .replace(
        "</Types>",
        `<Default Extension="png" ContentType="image/png"/><Default Extension="svg" ContentType="image/svg+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`,
      ),
  );
  return zipSync(parts);
}
/** An independently generated 8×8 RGBA PNG with real DEFLATE data and checked chunk CRCs. */
function savedImageFixture(): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, 8);
  view.setUint32(4, 8);
  header[8] = 8;
  header[9] = 6;
  const pixels = new Uint8Array(8 * 33);
  for (let row = 0; row < 8; row++)
    for (let column = 0; column < 8; column++)
      pixels.set(
        (row + column) % 2 ? [34, 68, 136, 255] : [255, 221, 136, 255],
        row * 33 + column * 4 + 1,
      );
  const parts = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    pngChunk("IHDR", header),
    pngChunk("IDAT", zlibSync(pixels)),
    pngChunk("IEND", new Uint8Array()),
  ];
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}
function pngChunk(name: string, body: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(body.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, body.length);
  bytes.set(strToU8(name), 4);
  bytes.set(body, 8);
  let crc = 0xffffffff;
  for (const value of bytes.subarray(4, bytes.length - 4)) {
    crc ^= value;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  view.setUint32(bytes.length - 4, (crc ^ 0xffffffff) >>> 0);
  return bytes;
}
export function styledOdsFixture(): Uint8Array {
  const xml =
    '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"><office:automatic-styles><style:style style:name="wide" style:family="table-column"><style:table-column-properties style:column-width="4cm"/></style:style><style:style style:name="title" style:family="table-cell"><style:text-properties fo:font-weight="bold" fo:font-style="italic" fo:font-size="18pt" fo:color="#224488"/><style:table-cell-properties fo:background-color="#FFDD88" fo:border="2pt solid #224488"/><style:paragraph-properties fo:text-align="center"/></style:style></office:automatic-styles><office:body><office:spreadsheet><table:table table:name="Styled"><table:table-column table:style-name="wide" table:number-columns-repeated="2"/><table:table-row><table:table-cell table:style-name="title" table:number-columns-spanned="2" office:value-type="string"><text:p>ODS saved title</text:p></table:table-cell><table:covered-table-cell/></table:table-row></table:table></office:spreadsheet></office:body></office:document-content>';
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([["ODS saved title", ""]]), "Styled");
  const parts = unzipSync(new Uint8Array(write(book, { type: "array", bookType: "ods" })));
  parts["content.xml"] = strToU8(xml);
  return zipSync(parts);
}
