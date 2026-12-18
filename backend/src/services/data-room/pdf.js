// PDF.js se page order preserve hota hai; worker PDF scripts ya browser rendering use nahi karta.
import path from 'node:path';
import { createRequire } from 'node:module';
import { AppError } from '../../utils/app-error.js';

const require = createRequire(import.meta.url);
const MAX_PAGE_TEXT = 40_000;
const pdfError = () =>
  new AppError(415, 'INVALID_PDF', 'Upload a readable PDF without password protection.');

async function withPdf(buffer, maxPages, use) {
  if (!buffer || !buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw pdfError();
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
  // PDF.js expects a forward slash even when Node opens a Windows filesystem path.
  const folder = (name) => path.join(pdfRoot, name).split(path.sep).join('/') + '/';
  const task = getDocument({
    data: new Uint8Array(buffer),
    cMapUrl: folder('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: folder('standard_fonts'),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    stopAtErrors: true,
  });
  try {
    const document = await task.promise;
    if (document.numPages > maxPages)
      throw new AppError(413, 'PDF_PAGE_LIMIT', 'Use a PDF with at most ' + maxPages + ' pages.');
    return await use(document);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw pdfError();
  } finally {
    await task.destroy();
  }
}

export function validatePdf(buffer, maxPages) {
  return withPdf(buffer, maxPages, (document) => document.numPages);
}

export function readPdfPages(buffer, maxPages) {
  return withPdf(buffer, maxPages, async (document) => {
    const pages = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const { items } = await page.getTextContent();
      const text = items
        .filter((item) => typeof item.str === 'string')
        .map((item) => item.str + (item.hasEOL ? '\n' : ' '))
        .join('')
        .normalize('NFC')
        .replace(/\0/g, '')
        .replace(/[\t ]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .trim();
      if (text.length > MAX_PAGE_TEXT)
        throw new AppError(413, 'PDF_TEXT_LIMIT', 'A PDF page contains too much text.');
      if (text) pages.push({ pageNumber, text });
      page.cleanup();
    }
    return pages;
  });
}

export function splitPages(pages, size, overlap) {
  const chunks = [];
  // Chhote chunks targeted retrieval dete hain; overlap boundary par sentence ka context bachata hai.
  // Har page alag split hota hai taaki citation PDF ke exact page par le ja sake.
  for (const { pageNumber, text } of pages) {
    let start = 0;
    let chunkIndex = 0;
    while (start < text.length) {
      let end = Math.min(start + size, text.length);
      if (end < text.length) {
        const boundary = Math.max(text.lastIndexOf('\n', end - 1), text.lastIndexOf(' ', end - 1));
        if (boundary > start + Math.max(overlap, Math.floor(size * 0.65))) end = boundary;
      }
      const content = text.slice(start, end).trim();
      if (content) chunks.push({ pageNumber, chunkIndex: chunkIndex++, content });
      if (end === text.length) break;
      start = end - overlap;
    }
  }
  return chunks;
}
