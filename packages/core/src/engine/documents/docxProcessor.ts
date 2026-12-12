import JSZip from 'jszip';
import {
  scanRestoreTokens,
  type EffectiveRestoreEntry,
} from '../restore';
import { getCategoryColor } from '../categoryColors';
import type {
  DocxBodyBlock,
  DocxParagraphStyle,
  DocxParsedDocument,
  DocxRunStyle,
  DocxSectionType,
  DocxTableCell,
  DocxTableRow,
  DocxTextSegment,
  MappingEntry,
  RedactionSpan,
  RulePack,
} from '../../types';

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

interface CharMapping {
  tNode: Element | null;
  offsetInNode: number;
}

function getAttrByLocalName(el: Element, localName: string): string | null {
  for (let i = 0; i < el.attributes.length; i += 1) {
    const attr = el.attributes[i];
    if (attr.localName === localName || attr.name === localName || attr.name.endsWith(`:${localName}`)) {
      return attr.value;
    }
  }
  return null;
}

function getDirectChildrenByLocalName(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1 && (child as Element).localName === localName) {
      out.push(child as Element);
    }
  }
  return out;
}

function getFirstDirectChildByLocalName(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1 && (child as Element).localName === localName) {
      return child as Element;
    }
  }
  return null;
}

function getAllElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const all = root.getElementsByTagName('*');
  const out: Element[] = [];
  for (let i = 0; i < all.length; i += 1) {
    if (all[i].localName === localName) {
      out.push(all[i]);
    }
  }
  return out;
}

function hasAncestorLocalName(el: Element, localName: string, stopAt?: Element): boolean {
  let cur: Node | null = el.parentNode;
  while (cur && cur !== stopAt) {
    if (cur.nodeType === 1 && (cur as Element).localName === localName) {
      return true;
    }
    cur = cur.parentNode;
  }
  return false;
}

function parseXmlStrict(xmlStr: string, partPath: string): Document {
  const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
  if (!doc.documentElement || getAllElementsByLocalName(doc, 'parsererror').length > 0) {
    throw new Error(`Malformed XML in ${partPath}`);
  }
  return doc;
}

function getContentParagraphs(root: Document | Element): Element[] {
  return getAllElementsByLocalName(root, 'p').filter((p) => !hasAncestorLocalName(p, 'Fallback'));
}

/**
 * Matches redaction spans to their owning DocxTextSegment in O(N + M) via two-pointer scan.
 */
export function mapSpansToSegments(
  segments: DocxTextSegment[],
  spans: RedactionSpan[],
): Map<string, DocxTextSegment> {
  const map = new Map<string, DocxTextSegment>();
  if (segments.length === 0 || spans.length === 0) return map;

  const sortedSpans = [...spans].sort((a, b) => a.start - b.start);
  let segIdx = 0;

  for (const sp of sortedSpans) {
    while (segIdx < segments.length && segments[segIdx].end <= sp.start) {
      segIdx += 1;
    }
    const seg = segments[segIdx];
    if (seg && sp.start >= seg.start && sp.end <= seg.end) {
      map.set(sp.id, seg);
    }
  }

  return map;
}

/**
 * Extracts text, run style spans, and exact character->XML-node offset mappings
 * for a single <w:p> element.
 * - Skips deleted track-change text (<w:del>)
 * - Keeps inserted track-change text (<w:ins>)
 * - Does not descend into nested <w:p> (e.g., inside <w:txbxContent>) since each nested <w:p>
 *   is indexed as its own segment.
 */
function extractParagraphContent(pEl: Element): {
  text: string;
  runs: DocxRunStyle[];
  charMap: CharMapping[];
} {
  let text = '';
  const runs: DocxRunStyle[] = [];
  const charMap: CharMapping[] = [];

  const readRunStyle = (rEl: Element): Omit<DocxRunStyle, 'start' | 'end'> => {
    const rPr = getFirstDirectChildByLocalName(rEl, 'rPr');
    if (!rPr) return {};

    const style: Omit<DocxRunStyle, 'start' | 'end'> = {};

    const bEl = getFirstDirectChildByLocalName(rPr, 'b');
    if (bEl) {
      const val = getAttrByLocalName(bEl, 'val');
      if (val !== '0' && val !== 'false') style.bold = true;
    }

    const iEl = getFirstDirectChildByLocalName(rPr, 'i');
    if (iEl) {
      const val = getAttrByLocalName(iEl, 'val');
      if (val !== '0' && val !== 'false') style.italic = true;
    }

    const uEl = getFirstDirectChildByLocalName(rPr, 'u');
    if (uEl) {
      const val = getAttrByLocalName(uEl, 'val');
      if (val !== 'none') style.underline = true;
    }

    const strikeEl =
      getFirstDirectChildByLocalName(rPr, 'strike') ??
      getFirstDirectChildByLocalName(rPr, 'dstrike');
    if (strikeEl) {
      const val = getAttrByLocalName(strikeEl, 'val');
      if (val !== '0' && val !== 'false') style.strike = true;
    }

    const colorEl = getFirstDirectChildByLocalName(rPr, 'color');
    if (colorEl) {
      const val = getAttrByLocalName(colorEl, 'val');
      if (val && val !== 'auto' && /^[0-9a-fA-F]{6}$/.test(val)) {
        style.color = `#${val}`;
      }
    }

    return style;
  };

  const walk = (node: Element, activeRunStyle: Omit<DocxRunStyle, 'start' | 'end'>) => {
    for (let i = 0; i < node.childNodes.length; i += 1) {
      const child = node.childNodes[i];
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      const name = el.localName;

      // Skip deleted track changes, nested paragraphs (e.g. textboxes), and non-content props
      if (
        name === 'del' ||
        name === 'delText' ||
        name === 'p' ||
        name === 'pPr' ||
        name === 'rPr' ||
        name === 'txbxContent' ||
        name === 'mc:Fallback' ||
        name === 'Fallback'
      ) {
        continue;
      }

      if (name === 'r') {
        const nextStyle = readRunStyle(el);
        walk(el, nextStyle);
        continue;
      }

      if (name === 't') {
        const raw = el.textContent ?? '';
        if (raw.length > 0) {
          const start = text.length;
          text += raw;
          for (let j = 0; j < raw.length; j += 1) {
            charMap.push({ tNode: el, offsetInNode: j });
          }
          if (
            activeRunStyle.bold ||
            activeRunStyle.italic ||
            activeRunStyle.underline ||
            activeRunStyle.strike ||
            activeRunStyle.color
          ) {
            runs.push({ start, end: text.length, ...activeRunStyle });
          }
        }
        continue;
      }

      if (name === 'tab') {
        text += '\t';
        charMap.push({ tNode: null, offsetInNode: 0 });
        continue;
      }

      if (name === 'br' || name === 'cr') {
        text += '\n';
        charMap.push({ tNode: null, offsetInNode: 0 });
        continue;
      }

      // Recurse into containers like <w:ins>, <w:hyperlink>, <w:sdt>, <w:sdtContent>, <w:smartTag>
      walk(el, activeRunStyle);
    }
  };

  walk(pEl, {});
  return { text, runs, charMap };
}

function parseStyleHeadingMap(stylesXml: string | undefined): Map<string, 1 | 2 | 3 | 4 | 5 | 6> {
  const map = new Map<string, 1 | 2 | 3 | 4 | 5 | 6>();
  if (!stylesXml) return map;

  const doc = new DOMParser().parseFromString(stylesXml, 'application/xml');
  if (!doc.documentElement || getAllElementsByLocalName(doc, 'parsererror').length > 0) {
    return map;
  }
  const styles = getAllElementsByLocalName(doc, 'style');
  for (const styleEl of styles) {
    const styleId = getAttrByLocalName(styleEl, 'styleId');
    if (!styleId) continue;

    const nameEl = getFirstDirectChildByLocalName(styleEl, 'name');
    const nameVal = (nameEl ? getAttrByLocalName(nameEl, 'val') : null) ?? styleId;
    const level = inferHeadingLevel(nameVal) ?? inferHeadingLevel(styleId);
    if (level) {
      map.set(styleId.toLowerCase(), level);
    }
  }
  return map;
}

function inferHeadingLevel(raw: string): 1 | 2 | 3 | 4 | 5 | 6 | undefined {
  const s = raw.trim().toLowerCase();
  if (s === 'title' || s === '标题') return 1;
  if (s === 'subtitle' || s === '副标题') return 2;
  const match = s.match(/^(?:heading|标题)\s*([1-6])$/i);
  if (match) {
    return Number(match[1]) as 1 | 2 | 3 | 4 | 5 | 6;
  }
  return undefined;
}

function parseNumberingOrderedMap(
  numberingXml: string | undefined,
): Map<string, Map<number, boolean>> {
  const numIdToOrdered = new Map<string, Map<number, boolean>>();
  if (!numberingXml) return numIdToOrdered;

  const doc = new DOMParser().parseFromString(numberingXml, 'application/xml');
  if (!doc.documentElement || getAllElementsByLocalName(doc, 'parsererror').length > 0) {
    return numIdToOrdered;
  }
  const abstractOrdered = new Map<string, Map<number, boolean>>();

  for (const absEl of getAllElementsByLocalName(doc, 'abstractNum')) {
    const absId = getAttrByLocalName(absEl, 'abstractNumId');
    if (!absId) continue;
    const levelMap = new Map<number, boolean>();
    for (const lvlEl of getDirectChildrenByLocalName(absEl, 'lvl')) {
      const ilvlAttr = getAttrByLocalName(lvlEl, 'ilvl');
      const ilvl = ilvlAttr !== null ? Number(ilvlAttr) : 0;
      const numFmtEl = getFirstDirectChildByLocalName(lvlEl, 'numFmt');
      const fmt = numFmtEl ? getAttrByLocalName(numFmtEl, 'val') : null;
      if (!Number.isNaN(ilvl)) {
        levelMap.set(ilvl, fmt !== 'bullet' && fmt !== 'none');
      }
    }
    abstractOrdered.set(absId, levelMap);
  }

  for (const numEl of getAllElementsByLocalName(doc, 'num')) {
    const numId = getAttrByLocalName(numEl, 'numId');
    const absRef = getFirstDirectChildByLocalName(numEl, 'abstractNumId');
    const absId = absRef ? getAttrByLocalName(absRef, 'val') : null;
    if (!numId || !absId) continue;

    const baseLevels = abstractOrdered.get(absId);
    const levelMap = new Map<number, boolean>(baseLevels);

    for (const overrideEl of getDirectChildrenByLocalName(numEl, 'lvlOverride')) {
      const overrideIlvlAttr = getAttrByLocalName(overrideEl, 'ilvl');
      const overrideLvlEl = getFirstDirectChildByLocalName(overrideEl, 'lvl');
      if (!overrideLvlEl) continue;
      const lvlAttr = getAttrByLocalName(overrideLvlEl, 'ilvl') ?? overrideIlvlAttr;
      const ilvl = lvlAttr !== null ? Number(lvlAttr) : 0;
      const numFmtEl = getFirstDirectChildByLocalName(overrideLvlEl, 'numFmt');
      const fmt = numFmtEl ? getAttrByLocalName(numFmtEl, 'val') : null;
      if (!Number.isNaN(ilvl) && fmt !== null) {
        levelMap.set(ilvl, fmt !== 'bullet' && fmt !== 'none');
      }
    }

    if (levelMap.size > 0) {
      numIdToOrdered.set(numId, levelMap);
    }
  }

  return numIdToOrdered;
}

function extractParagraphStyle(
  pEl: Element,
  headingMap: Map<string, 1 | 2 | 3 | 4 | 5 | 6>,
  orderedMap: Map<string, Map<number, boolean>>,
  isTextbox: boolean,
): DocxParagraphStyle {
  const style: DocxParagraphStyle = {};
  if (isTextbox) style.isTextbox = true;

  const pPr = getFirstDirectChildByLocalName(pEl, 'pPr');
  if (!pPr) return style;

  const pStyleEl = getFirstDirectChildByLocalName(pPr, 'pStyle');
  if (pStyleEl) {
    const val = getAttrByLocalName(pStyleEl, 'val');
    if (val) {
      const level = headingMap.get(val.toLowerCase()) ?? inferHeadingLevel(val);
      if (level) style.headingLevel = level;
    }
  }

  const jcEl = getFirstDirectChildByLocalName(pPr, 'jc');
  if (jcEl) {
    const val = getAttrByLocalName(jcEl, 'val');
    if (val === 'center') style.align = 'center';
    else if (val === 'right' || val === 'end') style.align = 'right';
    else if (val === 'both' || val === 'distribute') style.align = 'justify';
    else if (val === 'left' || val === 'start') style.align = 'left';
  }

  const numPr = getFirstDirectChildByLocalName(pPr, 'numPr');
  if (numPr) {
    style.isListItem = true;
    const ilvlEl = getFirstDirectChildByLocalName(numPr, 'ilvl');
    const ilvlVal = ilvlEl ? Number(getAttrByLocalName(ilvlEl, 'val') ?? '0') : 0;
    style.listLevel = Number.isNaN(ilvlVal) ? 0 : Math.min(Math.max(ilvlVal, 0), 5);
    const numIdEl = getFirstDirectChildByLocalName(numPr, 'numId');
    const numId = numIdEl ? getAttrByLocalName(numIdEl, 'val') : null;
    if (numId && orderedMap.has(numId)) {
      const levelMap = orderedMap.get(numId);
      style.listOrdered = levelMap?.get(style.listLevel) ?? levelMap?.get(0);
    }
  }

  return style;
}

function getSectionPaths(zip: JSZip): Array<{ path: string; section: DocxSectionType }> {
  const allFiles = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  const sortByNum = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

  const headers = allFiles.filter((f) => /^word\/header\d*\.xml$/i.test(f)).sort(sortByNum);
  const footers = allFiles.filter((f) => /^word\/footer\d*\.xml$/i.test(f)).sort(sortByNum);
  const comments = allFiles.filter((f) => /^word\/comments\.xml$/i.test(f));
  const footnotes = allFiles.filter((f) => /^word\/footnotes\.xml$/i.test(f));
  const endnotes = allFiles.filter((f) => /^word\/endnotes\.xml$/i.test(f));

  const ordered: Array<{ path: string; section: DocxSectionType }> = [];
  for (const p of headers) ordered.push({ path: p, section: 'header' });
  ordered.push({ path: 'word/document.xml', section: 'body' });
  for (const p of footers) ordered.push({ path: p, section: 'footer' });
  for (const p of comments) ordered.push({ path: p, section: 'comment' });
  for (const p of footnotes) ordered.push({ path: p, section: 'footnote' });
  for (const p of endnotes) ordered.push({ path: p, section: 'endnote' });
  return ordered;
}

/**
 * Pure-browser .docx parser extracting structured blocks, inline run styles,
 * headers/footers/comments/textboxes/footnotes/endnotes, and character offsets.
 */
export async function parseDocx(buffer: ArrayBuffer): Promise<DocxParsedDocument> {
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) {
    throw new Error('Invalid .docx file: missing word/document.xml');
  }

  const stylesXml = await zip.file('word/styles.xml')?.async('string');
  const numberingXml = await zip.file('word/numbering.xml')?.async('string');
  const headingMap = parseStyleHeadingMap(stylesXml);
  const orderedMap = parseNumberingOrderedMap(numberingXml);

  let hasImages = Object.keys(zip.files).some(
    (name) => !zip.files[name].dir && /^word\/media\/.+/.test(name),
  );

  const segments: DocxTextSegment[] = [];
  const bodyBlocks: DocxBodyBlock[] = [];
  const headerSegmentIds: string[] = [];
  const footerSegmentIds: string[] = [];
  const commentSegmentIds: string[] = [];
  const footnoteSegmentIds: string[] = [];
  const endnoteSegmentIds: string[] = [];

  const textParts: string[] = [];
  let cursor = 0;
  let nextBlockIndex = 0;

  const pushSegment = (
    partPath: string,
    section: DocxSectionType,
    pIndexInPart: number,
    blockIndex: number | undefined,
    pEl: Element,
    isTextbox: boolean,
  ): DocxTextSegment => {
    const { text, runs } = extractParagraphContent(pEl);
    if (textParts.length > 0) {
      cursor += 1; // '\n' separator
    }
    const start = cursor;
    const end = start + text.length;
    textParts.push(text);
    cursor = end;

    const seg: DocxTextSegment = {
      id: `${partPath}::${pIndexInPart}`,
      partPath,
      section,
      pIndexInPart,
      blockIndex,
      text,
      start,
      end,
      style: extractParagraphStyle(pEl, headingMap, orderedMap, isTextbox),
      runs,
    };
    segments.push(seg);
    return seg;
  };

  const parts = getSectionPaths(zip);

  for (const { path, section } of parts) {
    const xmlStr = path === 'word/document.xml' ? docXml : await zip.file(path)?.async('string');
    if (!xmlStr) continue;

    const xmlDoc = parseXmlStrict(xmlStr, path);
    if (!hasImages) {
      if (
        getAllElementsByLocalName(xmlDoc, 'blip').length > 0 ||
        getAllElementsByLocalName(xmlDoc, 'imagedata').length > 0
      ) {
        hasImages = true;
      }
    }

    const allPs = getContentParagraphs(xmlDoc);
    const pIndexMap = new Map<Element, number>();
    allPs.forEach((p, idx) => pIndexMap.set(p, idx));

    if (section === 'body') {
      const bodyEl = getAllElementsByLocalName(xmlDoc, 'body')[0];
      if (!bodyEl) {
        throw new Error('Invalid .docx file: missing w:body');
      }

      const visitedPs = new Set<Element>();

      const processTable = (tblEl: Element, blockIndex: number): DocxBodyBlock => {
        const trEls = getDirectChildrenByLocalName(tblEl, 'tr');
        // Intermediate grid for vMerge calculation
        const rawRows: Array<{
          isHeader: boolean;
          cells: Array<{
            colStart: number;
            colSpan: number;
            vMerge: 'none' | 'restart' | 'continue';
            segmentIds: string[];
          }>;
        }> = [];

        for (const trEl of trEls) {
          const trPr = getFirstDirectChildByLocalName(trEl, 'trPr');
          const isHeader = Boolean(trPr && getFirstDirectChildByLocalName(trPr, 'tblHeader'));
          const tcEls = getDirectChildrenByLocalName(trEl, 'tc');
          const rowCells: (typeof rawRows)[number]['cells'] = [];
          let colCursor = 0;

          for (const tcEl of tcEls) {
            const tcPr = getFirstDirectChildByLocalName(tcEl, 'tcPr');
            let colSpan = 1;
            let vMerge: 'none' | 'restart' | 'continue' = 'none';

            if (tcPr) {
              const gridSpanEl = getFirstDirectChildByLocalName(tcPr, 'gridSpan');
              if (gridSpanEl) {
                const spanVal = Number(getAttrByLocalName(gridSpanEl, 'val') ?? '1');
                if (!Number.isNaN(spanVal) && spanVal > 1) colSpan = spanVal;
              }
              const vMergeEl = getFirstDirectChildByLocalName(tcPr, 'vMerge');
              if (vMergeEl) {
                const val = getAttrByLocalName(vMergeEl, 'val');
                vMerge = val === 'restart' ? 'restart' : 'continue';
              }
            }

            const cellSegmentIds: string[] = [];
            const cellPs = getContentParagraphs(tcEl);
            for (const cellP of cellPs) {
              if (visitedPs.has(cellP)) continue;
              visitedPs.add(cellP);
              const pIdx = pIndexMap.get(cellP);
              if (pIdx === undefined) continue;
              const isTextbox = hasAncestorLocalName(cellP, 'txbxContent', tcEl);
              const seg = pushSegment(path, 'body', pIdx, blockIndex, cellP, isTextbox);
              cellSegmentIds.push(seg.id);
            }

            rowCells.push({
              colStart: colCursor,
              colSpan,
              vMerge,
              segmentIds: cellSegmentIds,
            });
            colCursor += colSpan;
          }

          rawRows.push({ isHeader, cells: rowCells });
        }

        // Resolve vMerge into rowSpan
        const finalRows: DocxTableRow[] = [];
        const activeMergeByCol = new Map<number, DocxTableCell>();

        for (let r = 0; r < rawRows.length; r += 1) {
          const rawRow = rawRows[r];
          const finalCells: DocxTableCell[] = [];

          for (const cell of rawRow.cells) {
            if (cell.vMerge === 'continue') {
              const master = activeMergeByCol.get(cell.colStart);
              if (master) {
                master.rowSpan += 1;
                if (cell.segmentIds.length > 0) {
                  master.segmentIds.push(...cell.segmentIds);
                }
                continue;
              }
            }

            const tableCell: DocxTableCell = {
              colSpan: cell.colSpan,
              rowSpan: 1,
              isHeader: rawRow.isHeader,
              segmentIds: [...cell.segmentIds],
            };
            finalCells.push(tableCell);

            if (cell.vMerge === 'restart') {
              activeMergeByCol.set(cell.colStart, tableCell);
            } else {
              activeMergeByCol.delete(cell.colStart);
            }
          }

          finalRows.push({ cells: finalCells });
        }

        return { type: 'table', blockIndex, rows: finalRows };
      };

      const processBodyContainer = (container: Element) => {
        for (let i = 0; i < container.childNodes.length; i += 1) {
          const child = container.childNodes[i];
          if (child.nodeType !== 1) continue;
          const el = child as Element;

          if (el.localName === 'p') {
            const blockIndex = nextBlockIndex;
            nextBlockIndex += 1;
            const pIdx = pIndexMap.get(el);
            if (pIdx !== undefined && !visitedPs.has(el)) {
              visitedPs.add(el);
              const seg = pushSegment(path, 'body', pIdx, blockIndex, el, false);
              bodyBlocks.push({ type: 'paragraph', blockIndex, segmentId: seg.id });
            }

            // Also capture any textbox paragraphs nested inside this <w:p>
            const nestedPs = getContentParagraphs(el);
            for (const nestedP of nestedPs) {
              if (visitedPs.has(nestedP)) continue;
              visitedPs.add(nestedP);
              const nestedIdx = pIndexMap.get(nestedP);
              if (nestedIdx === undefined) continue;
              const seg = pushSegment(path, 'body', nestedIdx, blockIndex, nestedP, true);
              if (seg.text.trim().length > 0) {
                bodyBlocks.push({ type: 'paragraph', blockIndex, segmentId: seg.id });
              }
            }
          } else if (el.localName === 'tbl') {
            const blockIndex = nextBlockIndex;
            nextBlockIndex += 1;
            const tableBlock = processTable(el, blockIndex);
            bodyBlocks.push(tableBlock);
          } else if (el.localName === 'sdt') {
            const sdtContent = getFirstDirectChildByLocalName(el, 'sdtContent');
            if (sdtContent) processBodyContainer(sdtContent);
          }
        }
      };

      processBodyContainer(bodyEl);
    } else {
      // Non-body parts: headers, footers, comments, footnotes, endnotes
      for (let i = 0; i < allPs.length; i += 1) {
        const pEl = allPs[i];
        // Skip empty separator paragraphs in footnotes/endnotes
        const isTextbox = hasAncestorLocalName(pEl, 'txbxContent');
        const seg = pushSegment(path, section, i, undefined, pEl, isTextbox);
        if (!seg.text.trim()) continue;

        if (section === 'header') headerSegmentIds.push(seg.id);
        else if (section === 'footer') footerSegmentIds.push(seg.id);
        else if (section === 'comment') commentSegmentIds.push(seg.id);
        else if (section === 'footnote') footnoteSegmentIds.push(seg.id);
        else if (section === 'endnote') endnoteSegmentIds.push(seg.id);
      }
    }
  }

  return {
    extractedText: textParts.join('\n'),
    paragraphCount: segments.length,
    hasImages,
    segments,
    bodyBlocks,
    headerSegmentIds,
    footerSegmentIds,
    commentSegmentIds,
    footnoteSegmentIds,
    endnoteSegmentIds,
  };
}

function createRunWithText(
  doc: Document,
  sourceRun: Element,
  text: string,
  shdFill?: string,
): Element {
  const nextRun = doc.createElementNS(WORD_NS, 'w:r');
  const sourceRPr = getFirstDirectChildByLocalName(sourceRun, 'rPr');
  let nextRPr: Element | null = sourceRPr ? (sourceRPr.cloneNode(true) as Element) : null;

  if (shdFill) {
    if (!nextRPr) {
      nextRPr = doc.createElementNS(WORD_NS, 'w:rPr');
    }
    const existingShd = getFirstDirectChildByLocalName(nextRPr, 'shd');
    if (existingShd) {
      nextRPr.removeChild(existingShd);
    }
    const shd = doc.createElementNS(WORD_NS, 'w:shd');
    shd.setAttributeNS(WORD_NS, 'w:val', 'clear');
    shd.setAttributeNS(WORD_NS, 'w:color', 'auto');
    shd.setAttributeNS(WORD_NS, 'w:fill', shdFill);
    nextRPr.appendChild(shd);
  }

  if (nextRPr) {
    nextRun.appendChild(nextRPr);
  }

  const nextT = doc.createElementNS(WORD_NS, 'w:t');
  nextT.textContent = text;
  if (/^\s|\s$/.test(text)) {
    nextT.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  }
  nextRun.appendChild(nextT);
  return nextRun;
}

function applyReplacementsToParagraph(
  pEl: Element,
  replacements: Array<{ start: number; end: number; replacement: string; highlightFill?: string }>,
) {
  if (replacements.length === 0) return;
  const { charMap } = extractParagraphContent(pEl);

  // Reverse-order writeback so earlier offsets stay valid
  const sorted = [...replacements].sort((a, b) => b.start - a.start);

  for (const rep of sorted) {
    if (rep.start < 0 || rep.end > charMap.length || rep.start >= rep.end) continue;

    // Group contiguous character indices by their <w:t> element
    const nodeRanges = new Map<Element, { firstOffset: number; lastOffset: number }>();
    const orderedNodes: Element[] = [];

    for (let i = rep.start; i < rep.end; i += 1) {
      const entry = charMap[i];
      if (!entry.tNode) continue;
      const existing = nodeRanges.get(entry.tNode);
      if (existing) {
        existing.lastOffset = entry.offsetInNode;
      } else {
        nodeRanges.set(entry.tNode, {
          firstOffset: entry.offsetInNode,
          lastOffset: entry.offsetInNode,
        });
        orderedNodes.push(entry.tNode);
      }
    }

    if (orderedNodes.length === 0) continue;

    // Clear covered ranges in subsequent <w:t> nodes first
    for (let nIdx = orderedNodes.length - 1; nIdx >= 1; nIdx -= 1) {
      const tNode = orderedNodes[nIdx];
      const range = nodeRanges.get(tNode)!;
      const curText = tNode.textContent ?? '';
      const nextText = curText.slice(0, range.firstOffset) + curText.slice(range.lastOffset + 1);
      tNode.textContent = nextText;
      if (/^\s|\s$/.test(nextText)) {
        tNode.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      }
    }

    const firstT = orderedNodes[0];
    const firstRange = nodeRanges.get(firstT)!;
    const curText = firstT.textContent ?? '';
    const before = curText.slice(0, firstRange.firstOffset);
    const after = curText.slice(firstRange.lastOffset + 1);

    // Preview-only highlight: split into [before run (original)] + [highlighted run] + [after run]
    const parentRun = firstT.parentNode as Element | null;
    const runContainer = parentRun?.parentNode as Element | null;
    const doc = firstT.ownerDocument;

    if (rep.highlightFill && parentRun?.localName === 'r' && runContainer && doc) {
      firstT.textContent = before;
      if (/^\s|\s$/.test(before)) {
        firstT.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      }

      const insertRef = parentRun.nextSibling;
      const highlightedRun = createRunWithText(doc, parentRun, rep.replacement, rep.highlightFill);
      runContainer.insertBefore(highlightedRun, insertRef);

      if (after.length > 0) {
        const afterRun = createRunWithText(doc, parentRun, after);
        runContainer.insertBefore(afterRun, insertRef);
      }
    } else {
      const nextText = before + rep.replacement + after;
      firstT.textContent = nextText;
      if (/^\s|\s$/.test(nextText)) {
        firstT.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      }
    }
  }
}

function scrubCoreMetadata(coreXml: string): string {
  const doc = new DOMParser().parseFromString(coreXml, 'application/xml');
  const sensitiveTags = new Set([
    'creator',
    'lastModifiedBy',
    'title',
    'subject',
    'keywords',
    'description',
  ]);
  const all = doc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i += 1) {
    if (sensitiveTags.has(all[i].localName)) {
      all[i].textContent = '';
    }
  }
  return new XMLSerializer().serializeToString(doc);
}

/**
 * Losslessly writes active redaction spans back into the original .docx XML parts
 * (preserving <w:r> styles, tables, headers, footers, comments, textboxes, footnotes/endnotes)
 * and strips author metadata from docProps/core.xml.
 */
export async function exportRedactedDocx(
  originalBuffer: ArrayBuffer,
  parsed: DocxParsedDocument,
  activeSpans: RedactionSpan[],
): Promise<Blob> {
  const zip = await JSZip.loadAsync(originalBuffer);
  const enabledSpans = activeSpans.filter((s) => s.enabled);

  // Map each enabled span to its owning segment's local coordinates
  const byPart = new Map<
    string,
    Map<number, Array<{ start: number; end: number; replacement: string }>>
  >();
  const textboxSpansByPart = new Map<string, RedactionSpan[]>();
  const spanToSeg = mapSpansToSegments(parsed.segments, enabledSpans);

  for (const span of enabledSpans) {
    const seg = spanToSeg.get(span.id);
    if (!seg) continue;

    let partMap = byPart.get(seg.partPath);
    if (!partMap) {
      partMap = new Map();
      byPart.set(seg.partPath, partMap);
    }
    let list = partMap.get(seg.pIndexInPart);
    if (!list) {
      list = [];
      partMap.set(seg.pIndexInPart, list);
    }
    list.push({
      start: span.start - seg.start,
      end: span.end - seg.start,
      replacement: span.placeholder,
    });

    if (seg.style.isTextbox) {
      let tbList = textboxSpansByPart.get(seg.partPath);
      if (!tbList) {
        tbList = [];
        textboxSpansByPart.set(seg.partPath, tbList);
      }
      tbList.push(span);
    }
  }

  const serializer = new XMLSerializer();

  for (const [partPath, pReplacements] of byPart.entries()) {
    const xmlStr = await zip.file(partPath)?.async('string');
    if (!xmlStr) continue;

    const xmlDoc = parseXmlStrict(xmlStr, partPath);
    const allPs = getContentParagraphs(xmlDoc);

    for (const [pIdx, reps] of pReplacements.entries()) {
      const pEl = allPs[pIdx];
      if (!pEl) continue;
      applyReplacementsToParagraph(pEl, reps);
    }

    // Also redact matching text inside <mc:Fallback> textbox duplicates so raw XML never leaks PII
    const tbSpans = textboxSpansByPart.get(partPath);
    if (tbSpans && tbSpans.length > 0) {
      const uniqueOriginals = new Map<string, string>();
      for (const sp of tbSpans) {
        if (sp.original && !uniqueOriginals.has(sp.original)) {
          uniqueOriginals.set(sp.original, sp.placeholder);
        }
      }
      const fallbackEls = getAllElementsByLocalName(xmlDoc, 'Fallback');
      const sortedTerms = [...uniqueOriginals.entries()].sort(
        (a, b) => b[0].length - a[0].length,
      );
      for (const fbEl of fallbackEls) {
        for (const fbP of getAllElementsByLocalName(fbEl, 'p')) {
          const { text } = extractParagraphContent(fbP);
          if (!text) continue;
          const occupied = new Array<boolean>(text.length).fill(false);
          const reps: Array<{ start: number; end: number; replacement: string }> = [];
          for (const [orig, placeholder] of sortedTerms) {
            let idx = text.indexOf(orig);
            while (idx !== -1) {
              const end = idx + orig.length;
              let overlaps = false;
              for (let k = idx; k < end; k += 1) {
                if (occupied[k]) {
                  overlaps = true;
                  break;
                }
              }
              if (!overlaps) {
                for (let k = idx; k < end; k += 1) occupied[k] = true;
                reps.push({ start: idx, end, replacement: placeholder });
              }
              idx = text.indexOf(orig, end);
            }
          }
          if (reps.length > 0) {
            applyReplacementsToParagraph(fbP, reps);
          }
        }
      }
    }

    zip.file(partPath, serializer.serializeToString(xmlDoc));
  }

  // Strip author/editor metadata from docProps/core.xml
  const coreXml = await zip.file('docProps/core.xml')?.async('string');
  if (coreXml) {
    zip.file('docProps/core.xml', scrubCoreMetadata(coreXml));
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export interface DocxRestoreOptions {
  entries: Array<MappingEntry | EffectiveRestoreEntry>;
  disabledPlaceholders: ReadonlySet<string>;
  fullwidthCompat: boolean;
  rulePack?: RulePack | null;
  /** Preview-only option: splits runs and injects category-colored <w:shd> shading. Keep false for file export. */
  highlightRestored?: boolean;
}

/**
 * Losslessly writes restored original values back into the imported AI .docx XML parts
 * (preserving start-Run styles, tables, headers, footers, comments, textboxes & mc:Fallback,
 * footnotes/endnotes, <w:ins> track changes, skipping <w:del>, and keeping docProps/core.xml intact).
 */
export async function exportRestoredDocx(
  originalBuffer: ArrayBuffer,
  parsed: DocxParsedDocument,
  options: DocxRestoreOptions,
): Promise<Blob> {
  const zip = await JSZip.loadAsync(originalBuffer);
  const allMatches = scanRestoreTokens(parsed.extractedText, options.entries, {
    fullwidthCompat: options.fullwidthCompat,
    rulePack: options.rulePack,
  });
  const activeMatches = allMatches.filter(
    (m) =>
      m.matched &&
      m.original !== null &&
      !options.disabledPlaceholders.has(m.canonicalPlaceholder),
  );

  if (activeMatches.length === 0) {
    return zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
  }

  const byPart = new Map<
    string,
    Map<number, Array<{ start: number; end: number; replacement: string; highlightFill?: string }>>
  >();
  const textboxTokensByPart = new Map<string, Map<string, string>>();

  // Two-pointer scan mapping sorted restore matches to their owning DocxTextSegment
  let segIdx = 0;
  for (const match of activeMatches) {
    while (segIdx < parsed.segments.length && parsed.segments[segIdx].end <= match.start) {
      segIdx += 1;
    }
    const seg = parsed.segments[segIdx];
    if (!seg || match.start < seg.start || match.end > seg.end) continue;

    let partMap = byPart.get(seg.partPath);
    if (!partMap) {
      partMap = new Map();
      byPart.set(seg.partPath, partMap);
    }
    let list = partMap.get(seg.pIndexInPart);
    if (!list) {
      list = [];
      partMap.set(seg.pIndexInPart, list);
    }
    list.push({
      start: match.start - seg.start,
      end: match.end - seg.start,
      replacement: match.original!,
      highlightFill: options.highlightRestored
        ? getCategoryColor(match.category, options.rulePack).docxFill
        : undefined,
    });

    if (seg.style.isTextbox) {
      let tbMap = textboxTokensByPart.get(seg.partPath);
      if (!tbMap) {
        tbMap = new Map();
        textboxTokensByPart.set(seg.partPath, tbMap);
      }
      if (!tbMap.has(match.rawToken)) {
        tbMap.set(match.rawToken, match.original!);
      }
    }
  }

  const serializer = new XMLSerializer();

  for (const [partPath, pReplacements] of byPart.entries()) {
    const xmlStr = await zip.file(partPath)?.async('string');
    if (!xmlStr) continue;

    const xmlDoc = parseXmlStrict(xmlStr, partPath);
    const allPs = getContentParagraphs(xmlDoc);

    for (const [pIdx, reps] of pReplacements.entries()) {
      const pEl = allPs[pIdx];
      if (!pEl) continue;
      applyReplacementsToParagraph(pEl, reps);
    }

    // Symmetrically restore placeholders inside <mc:Fallback> textbox duplicates
    const tbTokens = textboxTokensByPart.get(partPath);
    if (tbTokens && tbTokens.size > 0) {
      const fallbackEls = getAllElementsByLocalName(xmlDoc, 'Fallback');
      const sortedTerms = [...tbTokens.entries()].sort((a, b) => b[0].length - a[0].length);
      for (const fbEl of fallbackEls) {
        for (const fbP of getAllElementsByLocalName(fbEl, 'p')) {
          const { text } = extractParagraphContent(fbP);
          if (!text) continue;
          const occupied = new Array<boolean>(text.length).fill(false);
          const reps: Array<{ start: number; end: number; replacement: string }> = [];
          for (const [rawToken, original] of sortedTerms) {
            let idx = text.indexOf(rawToken);
            while (idx !== -1) {
              const end = idx + rawToken.length;
              let overlaps = false;
              for (let k = idx; k < end; k += 1) {
                if (occupied[k]) {
                  overlaps = true;
                  break;
                }
              }
              if (!overlaps) {
                for (let k = idx; k < end; k += 1) occupied[k] = true;
                reps.push({ start: idx, end, replacement: original });
              }
              idx = text.indexOf(rawToken, end);
            }
          }
          if (reps.length > 0) {
            applyReplacementsToParagraph(fbP, reps);
          }
        }
      }
    }

    zip.file(partPath, serializer.serializeToString(xmlDoc));
  }

  // Unlike exportRedactedDocx, preserve docProps/core.xml metadata untouched
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
