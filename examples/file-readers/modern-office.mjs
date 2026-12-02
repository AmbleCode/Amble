export const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = 'http://schemas.openxmlformats.org';
const REL = `${NS}/package/2006/relationships`;
export function relationships(items) {
  return `${XML}<Relationships xmlns="${REL}">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${NS}/officeDocument/2006/relationships/${type}" Target="${target}"/>`).join('')}</Relationships>`;
}
export function properties(title) {
  return {
    'docProps/core.xml': `${XML}<cp:coreProperties xmlns:cp="${NS}/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${title}</dc:title><dc:creator>Amble sample library</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">2026-10-08T12:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-10-08T12:00:00Z</dcterms:modified></cp:coreProperties>`,
    'docProps/app.xml': `${XML}<Properties xmlns="${NS}/officeDocument/2006/extended-properties" xmlns:vt="${NS}/officeDocument/2006/docPropsVTypes"><Application>Amble sample generator</Application></Properties>`,
  };
}
function types(overrides) {
  return `${XML}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${Object.entries(
    overrides,
  )
    .map(([part, type]) => `<Override PartName="/${part}" ContentType="${type}"/>`)
    .join('')}</Types>`;
}
function rootRelationships(main) {
  return `${XML}<Relationships xmlns="${REL}"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="${main}"/><Relationship Id="rId2" Type="${NS}/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${NS}/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`;
}
function coreTypes() {
  return {
    'docProps/core.xml': 'application/vnd.openxmlformats-package.core-properties+xml',
    'docProps/app.xml': 'application/vnd.openxmlformats-officedocument.extended-properties+xml',
  };
}
function wordParagraph(text, style = null, list = false) {
  return `<w:p>${style || list ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${list ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}</w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`;
}
export function proposalDocx() {
  const table = [
    ['Milestone', 'Owner', 'Target'],
    ['Working prototype', 'Design team', 'October 15'],
    ['Accessibility review', 'Product team', 'October 22'],
    ['Share with partners', 'Delivery team', 'October 29'],
  ];
  const document =
    wordParagraph('A calmer project handoff', 'Title') +
    wordParagraph('A proposal for a small team building an app together.') +
    wordParagraph('What we will deliver', 'Heading1') +
    wordParagraph('One useful workflow, a readable preview, and a clear way to share the result.') +
    wordParagraph('Keep the first delivery focused', null, true) +
    wordParagraph('Review with the people who will use it', null, true) +
    wordParagraph('Deliverable plan', 'Heading1') +
    `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders></w:tblPr><w:tblGrid>${table[0].map(() => '<w:gridCol w:w="2880"/>').join('')}</w:tblGrid>${table.map((row) => `<w:tr>${row.map((cell) => `<w:tc><w:tcPr><w:tcW w:w="2880" w:type="dxa"/></w:tcPr>${wordParagraph(cell)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>` +
    wordParagraph('Unicode belongs in everyday work: café, α, Ω, 日本語.') +
    '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>';
  return {
    '[Content_Types].xml': types({
      ...coreTypes(),
      'word/document.xml':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
      'word/styles.xml':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml',
      'word/numbering.xml':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml',
      'word/settings.xml':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml',
    }),
    '_rels/.rels': rootRelationships('word/document.xml'),
    ...properties('A calmer project handoff'),
    'word/document.xml': `${XML}<w:document xmlns:w="${NS}/wordprocessingml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><w:body>${document}</w:body></w:document>`,
    'word/_rels/document.xml.rels': relationships([
      ['rId1', 'styles', 'styles.xml'],
      ['rId2', 'numbering', 'numbering.xml'],
      ['rId3', 'settings', 'settings.xml'],
    ]),
    'word/styles.xml': `${XML}<w:styles xmlns:w="${NS}/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style></w:styles>`,
    'word/numbering.xml': `${XML}<w:numbering xmlns:w="${NS}/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    'word/settings.xml': `${XML}<w:settings xmlns:w="${NS}/wordprocessingml/2006/main"><w:zoom w:percent="100"/></w:settings>`,
  };
}
const A = `${NS}/drawingml/2006/main`,
  P = `${NS}/presentationml/2006/main`;
const palette =
  '<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="24333B"/></a:dk2><a:lt2><a:srgbClr val="E2E6E8"/></a:lt2>' +
  ['338D98', 'E2B34F', '556CA8', '559977', 'AA6688', '7766AA']
    .map((color, i) => `<a:accent${i + 1}><a:srgbClr val="${color}"/></a:accent${i + 1}>`)
    .join('') +
  '<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink>';
const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
const theme = `${XML}<a:theme xmlns:a="${A}" name="Amble demo"><a:themeElements><a:clrScheme name="Demo">${palette}</a:clrScheme><a:fontScheme name="Demo"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Demo"><a:fillStyleLst>${solid.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${[6350, 12700, 19050].map((w) => `<a:ln w="${w}" cap="flat" cmpd="sng" algn="ctr">${solid}<a:prstDash val="solid"/></a:ln>`).join('')}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${solid.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
function shape(id, title, texts) {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${title ? 'Title' : 'Body'}"/><p:cNvSpPr txBox="1"/><p:nvPr><p:ph type="${title ? 'title' : 'body'}" idx="${title ? 0 : 1}"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="548640" y="${title ? 365760 : 1463040}"/><a:ext cx="8046720" cy="${title ? 914400 : 3200400}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${texts.map((text) => `<a:p>${title ? '' : '<a:pPr lvl="0"><a:buChar char="•"/></a:pPr>'}<a:r><a:rPr lang="en-US" sz="${title ? 3000 : 2200}"/><a:t>${text}</a:t></a:r><a:endParaRPr lang="en-US"/></a:p>`).join('')}</p:txBody></p:sp>`;
}
const group =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
export const ROADMAP = [
  [
    'A useful first delivery',
    ['Prototype the main workflow', 'Keep the preview readable', 'Ask for feedback early'],
  ],
  [
    'Review and improve',
    [
      'Test keyboard and touch controls',
      'Check light and dark themes',
      'Resolve the issues that block use',
    ],
  ],
  [
    'Share the result',
    ['Prepare a short handoff', 'Invite the right people', 'Keep the next action clear'],
  ],
];
export function roadmapPptx() {
  const files = {
    '_rels/.rels': rootRelationships('ppt/presentation.xml'),
    ...properties('A useful first delivery'),
    'ppt/presentation.xml': `${XML}<p:presentation xmlns:p="${P}" xmlns:a="${A}" xmlns:r="${NS}/officeDocument/2006/relationships"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId4"/></p:sldMasterIdLst><p:sldIdLst>${ROADMAP.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="9144000" cy="5143500" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': relationships([
      ...ROADMAP.map((_, i) => [`rId${i + 1}`, 'slide', `slides/slide${i + 1}.xml`]),
      ['rId4', 'slideMaster', 'slideMasters/slideMaster1.xml'],
    ]),
    'ppt/slideMasters/slideMaster1.xml': `${XML}<p:sldMaster xmlns:p="${P}" xmlns:a="${A}" xmlns:r="${NS}/officeDocument/2006/relationships"><p:cSld name="Demo master"><p:spTree>${group}</p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': relationships([
      ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
      ['rId2', 'theme', '../theme/theme1.xml'],
    ]),
    'ppt/slideLayouts/slideLayout1.xml': `${XML}<p:sldLayout xmlns:p="${P}" xmlns:a="${A}" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${group}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': relationships([
      ['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml'],
    ]),
    'ppt/theme/theme1.xml': theme,
  };
  ROADMAP.forEach(([title, body], i) => {
    files[`ppt/slides/slide${i + 1}.xml`] =
      `${XML}<p:sld xmlns:p="${P}" xmlns:a="${A}"><p:cSld name="${title}"><p:spTree>${group}${shape(2, true, [title])}${shape(3, false, body)}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = relationships([
      ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
    ]);
  });
  const overrides = { ...coreTypes() };
  for (const name of Object.keys(files)) {
    let type;
    if (name === 'ppt/presentation.xml') type = 'presentation.main';
    else if (/ppt\/slides\/slide\d+\.xml/.test(name)) type = 'slide';
    else if (name === 'ppt/slideMasters/slideMaster1.xml') type = 'slideMaster';
    else if (name === 'ppt/slideLayouts/slideLayout1.xml') type = 'slideLayout';
    if (type)
      overrides[name] = `application/vnd.openxmlformats-officedocument.presentationml.${type}+xml`;
  }
  overrides['ppt/theme/theme1.xml'] = 'application/vnd.openxmlformats-officedocument.theme+xml';
  files['[Content_Types].xml'] = types(overrides);
  return files;
}
const ODF =
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0"';
export function openDocument(presentation = false) {
  const type = presentation ? 'presentation' : 'text',
    mime = `application/vnd.oasis.opendocument.${type}`;
  const body = presentation
    ? ROADMAP.map(
        ([title, items], i) =>
          `<draw:page draw:name="Slide ${i + 1}" draw:style-name="Page" draw:master-page-name="Default"><draw:frame draw:name="Title ${i + 1}" svg:x="1cm" svg:y="1cm" svg:width="25cm" svg:height="2cm" presentation:class="title"><draw:text-box><text:h text:outline-level="1">${title}</text:h></draw:text-box></draw:frame><draw:frame draw:name="Body ${i + 1}" svg:x="1cm" svg:y="4cm" svg:width="25cm" svg:height="10cm" presentation:class="outline"><draw:text-box><text:list text:style-name="Bullets">${items.map((item) => `<text:list-item><text:p>${item}</text:p></text:list-item>`).join('')}</text:list></draw:text-box></draw:frame></draw:page>`,
      ).join('')
    : '<text:h text:outline-level="1">Quarterly delivery report</text:h><text:p>The team shipped a working preview and collected useful feedback.</text:p><text:h text:outline-level="2">What changed</text:h><text:list text:style-name="Bullets"><text:list-item><text:p>Fewer steps to the first useful result</text:p></text:list-item><text:list-item><text:p>Clearer recovery when a computer is offline</text:p></text:list-item></text:list><table:table table:name="Results"><table:table-column table:number-columns-repeated="2"/><table:table-row><table:table-cell office:value-type="string"><text:p>Measure</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>Result</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell office:value-type="string"><text:p>Milestones reviewed</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>3 of 3</text:p></table:table-cell></table:table-row></table:table><text:p>Next: test the shared app with two partners.</text:p>';
  return {
    mimetype: mime,
    'META-INF/manifest.xml': `${XML}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="${mime}" manifest:version="1.3"/>${['content.xml', 'styles.xml', 'meta.xml', 'settings.xml'].map((name) => `<manifest:file-entry manifest:full-path="${name}" manifest:media-type="text/xml"/>`).join('')}</manifest:manifest>`,
    'content.xml': `${XML}<office:document-content ${ODF} office:version="1.3"><office:automatic-styles><style:style style:name="Page" style:family="drawing-page"/><text:list-style style:name="Bullets"><text:list-level-style-bullet text:level="1" text:bullet-char="•"/></text:list-style></office:automatic-styles><office:body><office:${type}>${body}</office:${type}></office:body></office:document-content>`,
    'styles.xml': `${XML}<office:document-styles ${ODF} office:version="1.3"><office:styles><style:default-style style:family="paragraph"><style:text-properties fo:font-size="12pt"/></style:default-style></office:styles><office:automatic-styles><style:page-layout style:name="Layout"><style:page-layout-properties fo:page-width="${presentation ? '28' : '21'}cm" fo:page-height="${presentation ? '15.75' : '29.7'}cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="Layout"/></office:master-styles></office:document-styles>`,
    'meta.xml': `${XML}<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.3"><office:meta><meta:generator>Amble sample generator</meta:generator><dc:title>${presentation ? 'A useful first delivery' : 'Quarterly delivery report'}</dc:title><dc:creator>Amble sample library</dc:creator><meta:creation-date>2026-10-08T12:00:00</meta:creation-date></office:meta></office:document-meta>`,
    'settings.xml': `${XML}<office:document-settings xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.3"><office:settings/></office:document-settings>`,
  };
}
