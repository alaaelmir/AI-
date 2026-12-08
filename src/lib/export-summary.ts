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
