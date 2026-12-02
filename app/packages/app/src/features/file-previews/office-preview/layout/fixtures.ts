import { strToU8, zipSync } from "fflate";

export function richDocxFixture(png: Uint8Array) {
  const w =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const parts: Record<string, string | Uint8Array> = {
    "[Content_Types].xml":
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>',
    "_rels/.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="doc" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/_rels/document.xml.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="style" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="photo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo.png"/><Relationship Id="header" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="external" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.invalid/document-secret" TargetMode="External"/></Relationships>',
    "word/styles.xml": `<w:styles ${w}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:color w:val="174A7A"/><w:sz w:val="56"/></w:rPr></w:style></w:styles>`,
    "word/header1.xml": `<w:hdr ${w}><w:p><w:r><w:t>Project studio</w:t></w:r></w:p></w:hdr>`,
    "word/document.xml": `<w:document ${w}><w:body><w:p><w:pPr><w:pStyle w:val="Title"/><w:jc w:val="center"/></w:pPr><w:r><w:t>Styled document with image</w:t></w:r></w:p><w:p><w:r><w:rPr><w:i/><w:color w:val="AA2200"/></w:rPr><w:t>Rich text stays styled.</w:t></w:r></w:p><w:p><w:r><w:drawing><wp:inline><wp:extent cx="1828800" cy="1371600"/><wp:docPr id="1" name="Brand swatch" descr="A three-color brand swatch"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="Brand swatch"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="photo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1828800" cy="1371600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:p><w:hyperlink r:id="external"><w:r><w:t>An inert link</w:t></w:r></w:hyperlink></w:p><w:p><w:r><w:br w:type="page"/><w:t>Second page content</w:t></w:r></w:p><w:sectPr><w:headerReference w:type="default" r:id="header"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360"/></w:sectPr></w:body></w:document>`,
    "word/media/photo.png": png,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(parts).map(([name, data]) => [
        name,
        typeof data === "string" ? strToU8(data) : data,
      ]),
    ),
  );
}

export async function richPptxFixture(png: Uint8Array) {
  const {
    createPresentation,
    addBlankSlide,
    addSlideTextBox,
    setShapeTextFormat,
    addSlideImage,
    addSlideChart,
    setSlideBackground,
    inches,
    savePresentation,
  } = await import("@office-kit/pptx");
  const deck = createPresentation();
  const slide = addBlankSlide(deck);
  setSlideBackground(slide, "#F2F6FB");
  const heading = addSlideTextBox(slide, {
    x: inches(0.5),
    y: inches(0.4),
    w: inches(7),
    h: inches(0.6),
    text: "Positioned slide with chart",
  });
  setShapeTextFormat(heading, { size: 28, bold: true, color: "#174A7A" });
  addSlideImage(slide, png, {
    x: inches(0.5),
    y: inches(1.5),
    w: inches(2),
    h: inches(1.5),
    format: "png",
  });
  addSlideChart(slide, {
    x: inches(3),
    y: inches(1.5),
    w: inches(5),
    h: inches(3),
    spec: {
      kind: "column",
      categories: ["Q1", "Q2"],
      series: [{ name: "Revenue", values: [120, 180] }],
    },
  });
  const second = addBlankSlide(deck);
  addSlideTextBox(second, {
    x: inches(1),
    y: inches(1),
    w: inches(6),
    h: inches(1),
    text: "The second authored slide",
  });
  return savePresentation(deck);
}
