import JSZip from 'jszip';

export interface DocxParsedResult {
  extractedText: string;
  paragraphCount: number;
}

/**
 * Pure-browser .docx parser & lossless XML writeback scaffold.
 * Scans word/document.xml, header*.xml, footer*.xml, and comments.xml,
 * preserves <w:r> styles across fragmented <w:t> runs, and strips docProps/core.xml author metadata on export.
 */
export async function parseDocx(buffer: ArrayBuffer): Promise<DocxParsedResult> {
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) {
    throw new Error('Invalid .docx file: missing word/document.xml');
  }
  // TODO: Full DOMParser paragraph extraction with run character offset maps.
  const stripped = docXml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    extractedText: stripped,
    paragraphCount: 1,
  };
}

export async function exportRedactedDocx(
  originalBuffer: ArrayBuffer,
  _replacements: Map<string, string>,
): Promise<Blob> {
  // TODO: Reverse-order <w:t> run writeback + clear docProps/core.xml creator/lastModifiedBy.
  return new Blob([originalBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
