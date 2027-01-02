// The lecture files the app takes. Mirrors FILE_TYPES in the Edge Functions and the MIME types
// the lectures bucket allows (migration 0039).
export const FILE_TYPES = {
  pdf: { label: 'PDF', unit: 'page', mime: 'application/pdf' },
  docx: { label: 'DOCX', unit: 'section', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  doc: { label: 'DOC', unit: 'section', mime: 'application/msword' },
  pptx: { label: 'PPTX', unit: 'slide', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  ppt: { label: 'PPT', unit: 'slide', mime: 'application/vnd.ms-powerpoint' },
  txt: { label: 'TXT', unit: 'section', mime: 'text/plain' },
  md: { label: 'MD', unit: 'section', mime: 'text/markdown' },
} as const;

export type FileType = keyof typeof FILE_TYPES;

// By the extension of the name or storage path, or by MIME type when the name has none.
export function fileType(name: string, mime?: string): FileType | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  if (ext) return ext in FILE_TYPES ? ext as FileType : null;
  return (Object.keys(FILE_TYPES) as FileType[]).find((t) => FILE_TYPES[t].mime === mime) ?? null;
}

// "1 slide", "12 pages".
export function unitCount(path: string, count: number): string {
  const unit = FILE_TYPES[fileType(path) ?? 'pdf'].unit;
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}
