// A READY lecture summary, saved as Markdown or plain text (FR-3.10).

export type SummaryKind = 'md' | 'txt';

export function summaryFileName(title: string, kind: SummaryKind): string {
  const cleaned = title
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 80);
  return `${cleaned || 'summary'}.${kind}`;
}

export function summaryExport(title: string, summary: string, kind: SummaryKind): { name: string; body: string; mime: string } {
  const heading = title.trim() || 'Summary';
  const text = summary.trim();
  const body = kind === 'md' ? `# ${heading}\n\n${text}\n` : `${heading}\n\n${text}\n`;
  const mime = kind === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
  return { name: summaryFileName(title, kind), body, mime };
}

// Browser download. Returns false where there is no document (native, tests).
export function downloadTextFile(name: string, body: string, mime: string): boolean {
  if (typeof document === 'undefined') return false;
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}

const html = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The page the browser prints. Title and summary are escaped: they come from an uploaded file.
export function printHtml(title: string, summary: string, rtl: boolean): string {
  const body = summary.trim().split(/\n+/).map((p) => `<p>${html(p)}</p>`).join('');
  return `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${html(title)}</title>`
    + '<style>body{font:12pt/1.7 system-ui,sans-serif;margin:2cm;color:#161616}h1{font-size:18pt}</style></head>'
    + `<body><h1>${html(title)}</h1>${body}</body></html>`;
}

// Opens the browser's print window, where "Save as PDF" makes the file. False outside a browser.
export function printSummary(title: string, summary: string, rtl: boolean): boolean {
  if (typeof document === 'undefined') return false;
  document.getElementById('summary-print')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'summary-print';
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
  frame.onload = () => frame.contentWindow?.print();
  frame.srcdoc = printHtml(title, summary, rtl);
  document.body.appendChild(frame);
  return true;
}
