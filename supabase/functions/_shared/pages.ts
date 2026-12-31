// Pure helpers for stored page text (ADR 0009). No Deno/Node APIs, like validate-doc.ts.

export type PageRow = { document_id: string; page_number: number; text: string };

// One row per PDF page, in order. Postgres rejects NUL and unpaired surrogates, which PDF
// text extraction can produce.
export function pageRows(documentId: string, pages: string[]): PageRow[] {
  return pages.map((page, i) => ({
    document_id: documentId,
    page_number: i + 1,
    text: page.replaceAll('\u0000', '').toWellFormed().replace(/\s+/g, ' ').trim(),
  }));
}
