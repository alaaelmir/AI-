// Text from Word, PowerPoint, plain text and Markdown files, as a list of "pages": one per slide,
// or one per section of about SECTION_CHARS. PDFs are read with unpdf in process-document.
// No dependencies and no Deno/Node APIs (see validate-doc.ts): DOCX and PPTX are zip files of
// XML, DOC and PPT are OLE compound files.

export const SECTION_CHARS = 3000;
const MAX_UNZIPPED = 60 * 1024 * 1024; // a small file must not expand without end

export class ExtractError extends Error {}
const damaged = () => new ExtractError('The file could not be read. It may be damaged.');

export async function extractPages(ext: string, bytes: Uint8Array): Promise<string[]> {
  if (ext === 'txt' || ext === 'md') return sections(plainText(bytes).split('\n'));
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const ole = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (!zip && !ole) throw new ExtractError(`The file is not a ${ext.toUpperCase()} file.`);
  try {
    // The content decides the reader: a renamed .doc or .docx is still read correctly.
    if (ext === 'docx' || ext === 'doc') return sections(zip ? await docxLines(bytes) : docLines(oleStreams(bytes)));
    if (ext === 'pptx' || ext === 'ppt') return zip ? await pptxSlides(bytes) : pptSlides(oleStreams(bytes));
  } catch (e) {
    throw e instanceof ExtractError ? e : damaged();
  }
  throw new ExtractError('This file type is not supported.');
}

// Lines into sections, starting a new one at a heading once the current one has some length.
export function sections(lines: string[], max = SECTION_CHARS): string[] {
  const out: string[] = [];
  let now = '';
  const push = () => { if (now) out.push(now); now = ''; };
  for (const raw of lines) {
    let line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    if (/^#{1,6} /.test(line) && now.length > max / 3) push();
    while (line.length > max) {
      push();
      const space = line.lastIndexOf(' ', max);
      const cut = space > max / 2 ? space : max;
      out.push(line.slice(0, cut));
      line = line.slice(cut).trim();
    }
    if (now.length + line.length + 1 > max) push();
    now = now ? `${now}\n${line}` : line;
  }
  push();
  return out;
}

function plainText(bytes: Uint8Array): string {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  const text = new TextDecoder(encoding).decode(bytes);
  if (text.includes('\u0000')) throw new ExtractError('The file is not a text file.');
  return text;
}

// ---- zip (DOCX, PPTX) ----

type Zip = { names: string[]; read: (name: string) => Promise<string | null> };

function unzip(bytes: Uint8Array): Zip {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw damaged();
  const entries = new Map<string, { method: number; size: number; at: number }>();
  let p = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (view.getUint32(p, true) !== 0x02014b50) throw damaged();
    const nameLength = view.getUint16(p + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength));
    entries.set(name, { method: view.getUint16(p + 10, true), size: view.getUint32(p + 20, true), at: view.getUint32(p + 42, true) });
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  let unpacked = 0;
  return {
    names: [...entries.keys()],
    async read(name) {
      const e = entries.get(name);
      if (!e) return null;
      const start = e.at + 30 + view.getUint16(e.at + 26, true) + view.getUint16(e.at + 28, true);
      const data = bytes.slice(start, start + e.size);
      const chunks: Uint8Array[] = [];
      const stream = e.method === 0
        ? new Blob([data]).stream()
        : new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const reader = stream.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        unpacked += value.length;
        if (unpacked > MAX_UNZIPPED) throw new ExtractError('The file is too large once unpacked.');
        chunks.push(value);
      }
      return await new Blob(chunks as BlobPart[]).text();
    },
  };
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (s: string) => s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (all, e: string) => {
  if (e[0] !== '#') return entities[e] ?? all;
  const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

// Lines of WordprocessingML or DrawingML (prefix "w" or "a"): a paragraph is a line, and a table
// row is one line with its cells separated by "|".
function xmlLines(xml: string, prefix: 'w' | 'a', marks = new Map<string, string>()): string[] {
  const lines: string[] = [];
  let line = '';
  let mark = ''; // "# " for a heading, "- " for a list item
  let cells: string[] = [];
  let cellDepth = 0;
  // Text boxes are stored twice; the fallback copy is skipped.
  const body = xml.replace(/<mc:Fallback[\s>][\s\S]*?<\/mc:Fallback>/g, '');
  const token = new RegExp(`<(/?)${prefix}:(t|p|tc|tr|tab|br|pStyle|numPr)\\b([^>]*?)(/?)>([^<]*)`, 'g');
  for (const [, closing, tag, attrs, selfClosing, text] of body.matchAll(token)) {
    if (tag === 't') { if (!closing && !selfClosing) line += decodeXml(text); }
    else if (tag === 'tab' || tag === 'br') line += ' ';
    else if (tag === 'pStyle') {
      const style = /val="([^"]*)"/.exec(attrs)?.[1] ?? '';
      mark = marks.get(style) ?? mark;
    } else if (tag === 'numPr') { if (!closing && !mark) mark = '- '; }
    else if (tag === 'tc') {
      if (!closing && !selfClosing) cellDepth++;
      else if (closing) { cellDepth--; cells.push(line.trim()); line = ''; }
    } else if (tag === 'tr') {
      if (closing && cells.some(Boolean)) lines.push(cells.join(' | '));
      if (closing) cells = [];
    } else if (closing || selfClosing) { // end of a paragraph
      if (cellDepth > 0) line += ' ';
      else { if (line.trim()) lines.push(mark + line.trim()); line = ''; }
      mark = '';
    }
  }
  return lines;
}

async function docxLines(bytes: Uint8Array): Promise<string[]> {
  const zip = unzip(bytes);
  const xml = await zip.read('word/document.xml');
  if (xml === null) throw damaged();
  return xmlLines(xml, 'w', styleMarks(await zip.read('word/styles.xml') ?? ''));
}

// Which styles make a paragraph a heading or a list item. Style ids follow the language of Word,
// but the names of the built-in styles are always English.
function styleMarks(xml: string): Map<string, string> {
  const marks = new Map<string, string>();
  for (const [, attrs, body] of xml.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const id = /w:styleId="([^"]*)"/.exec(attrs)?.[1];
    const name = /<w:name w:val="([^"]*)"/.exec(body)?.[1] ?? '';
    const level = /^heading (\d)/i.exec(name)?.[1];
    if (!id) continue;
    if (level || /^title$/i.test(name)) marks.set(id, `${'#'.repeat(Math.min(Number(level ?? 1), 6))} `);
    else if (body.includes('<w:numPr')) marks.set(id, '- ');
  }
  return marks;
}

// Targets of a part's relationships, by id, as full paths.
async function relations(zip: Zip, part: string): Promise<Map<string, { type: string; path: string }>> {
  const folder = part.slice(0, part.lastIndexOf('/') + 1);
  const xml = await zip.read(`${folder}_rels/${part.slice(folder.length)}.rels`) ?? '';
  const found = new Map<string, { type: string; path: string }>();
  for (const [tag] of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const get = (a: string) => new RegExp(`\\b${a}="([^"]*)"`).exec(tag)?.[1] ?? '';
    const path: string[] = [];
    const target = get('Target');
    for (const step of (target.startsWith('/') ? target.slice(1) : folder + target).split('/')) {
      if (step === '..') path.pop(); else path.push(step);
    }
    found.set(get('Id'), { type: get('Type'), path: path.join('/') });
  }
  return found;
}

async function pptxSlides(bytes: Uint8Array): Promise<string[]> {
  const zip = unzip(bytes);
  const deck = await zip.read('ppt/presentation.xml');
  if (deck === null) throw damaged();
  const rels = await relations(zip, 'ppt/presentation.xml');
  const slides: string[] = [];
  // The order of the slides is the order of this list, not the file names.
  for (const [, id] of deck.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)) {
    const path = rels.get(id)?.path;
    const xml = path ? await zip.read(path) : null;
    if (!path || xml === null) throw damaged();
    const titles: string[] = [];
    const rest: string[] = [];
    // Shapes and tables, in the order they appear.
    for (const [shape] of xml.matchAll(/<p:(sp|graphicFrame)\b[\s\S]*?<\/p:\1>/g)) {
      const role = /<p:ph\b[^>]*\btype="(\w+)"/.exec(shape)?.[1];
      if (role === 'sldNum' || role === 'dt' || role === 'ftr') continue;
      const lines = xmlLines(shape, 'a');
      if (role === 'title' || role === 'ctrTitle') titles.push(...lines.map((l) => `# ${l}`));
      else rest.push(...lines);
    }
    const notes = [...(await relations(zip, path)).values()].find((r) => r.type.endsWith('/notesSlide'));
    const noteXml = notes ? await zip.read(notes.path) : null;
    for (const [shape] of (noteXml ?? '').matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)) {
      if (/<p:ph\b[^>]*\btype="body"/.test(shape)) rest.push(...xmlLines(shape, 'a').map((l) => `Notes: ${l}`));
    }
    slides.push([...titles, ...rest].join('\n'));
  }
  return slides;
}

// ---- OLE compound file (DOC, PPT) ----

type Streams = (name: string) => Uint8Array | null;

function oleStreams(bytes: Uint8Array): Streams {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (at: number) => view.getUint32(at, true);
  const size = 1 << view.getUint16(0x1e, true);
  const miniSize = 1 << view.getUint16(0x20, true);
  const sector = (n: number) => bytes.subarray((n + 1) * size, (n + 2) * size);

  // Where the sectors of the allocation table are: 109 in the header, more in chained sectors.
  const tableSectors: number[] = [];
  for (let i = 0; i < 109; i++) tableSectors.push(u32(0x4c + i * 4));
  for (let next = u32(0x44), left = u32(0x48); left > 0 && next < 0xfffffffa; left--) {
    const base = (next + 1) * size;
    for (let i = 0; i < size / 4 - 1; i++) tableSectors.push(u32(base + i * 4));
    next = u32(base + size - 4);
  }
  const fat: number[] = [];
  for (const s of tableSectors.slice(0, u32(0x2c))) for (let i = 0; i < size / 4; i++) fat.push(u32((s + 1) * size + i * 4));

  const chain = (start: number, table: number[], get: (n: number) => Uint8Array, length: number): Uint8Array => {
    const out = new Uint8Array(length);
    let done = 0;
    for (let n = start; done < length; n = table[n]) {
      if (n === undefined || n >= 0xfffffffa) break;
      const part = get(n).subarray(0, length - done);
      if (!part.length) break;
      out.set(part, done);
      done += part.length;
    }
    return out.subarray(0, done);
  };
  const stream = (start: number, length: number) => chain(start, fat, sector, Math.min(length, bytes.length));

  const directory = stream(u32(0x30), bytes.length);
  const entries: { name: string; type: number; start: number; length: number }[] = [];
  for (let at = 0; at + 128 <= directory.length; at += 128) {
    const e = new DataView(directory.buffer, directory.byteOffset + at, 128);
    const nameBytes = Math.max(0, Math.min(e.getUint16(0x40, true), 64) - 2);
    entries.push({
      name: new TextDecoder('utf-16le').decode(directory.subarray(at, at + nameBytes)),
      type: e.getUint8(0x42), start: e.getUint32(0x74, true), length: e.getUint32(0x78, true),
    });
  }
  const root = entries.find((e) => e.type === 5);
  if (!root) throw damaged();
  const miniData = stream(root.start, root.length);
  const miniBytes = stream(u32(0x3c), bytes.length);
  const miniFat: number[] = [];
  const miniView = new DataView(miniBytes.buffer, miniBytes.byteOffset, miniBytes.byteLength);
  for (let i = 0; i + 4 <= miniBytes.length; i += 4) miniFat.push(miniView.getUint32(i, true));
  const cutoff = u32(0x38);

  return (name) => {
    const e = entries.find((x) => x.type === 2 && x.name === name);
    if (!e) return null;
    return e.length < cutoff
      ? chain(e.start, miniFat, (n) => miniData.subarray(n * miniSize, (n + 1) * miniSize), e.length)
      : stream(e.start, e.length);
  };
}

const dataView = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

// Word 97-2003: the text is in pieces listed by the piece table ([MS-DOC] 2.4.1).
function docLines(get: Streams): string[] {
  const doc = get('WordDocument');
  if (!doc) {
    throw get('EncryptedPackage') ? new ExtractError('The file is password protected.') : damaged();
  }
  const fib = dataView(doc);
  const flags = fib.getUint16(0x0a, true);
  if (flags & 0x0100) throw new ExtractError('The file is password protected.');
  const table = get(flags & 0x0200 ? '1Table' : '0Table');
  if (!table || fib.getUint16(0, true) !== 0xa5ec) throw damaged();
  const bodyLength = fib.getUint32(0x4c, true);
  const clxStart = fib.getUint32(0x1a2, true);
  const clx = table.subarray(clxStart, clxStart + fib.getUint32(0x1a6, true));
  const c = dataView(clx);
  let at = 0;
  while (clx[at] === 1) at += 3 + c.getUint16(at + 1, true);
  if (clx[at] !== 2) throw damaged();
  const count = (c.getUint32(at + 1, true) - 4) / 12;
  const cps = at + 5;
  let text = '';
  for (let i = 0; i < count; i++) {
    const length = Math.min(c.getUint32(cps + (i + 1) * 4, true), bodyLength) - c.getUint32(cps + i * 4, true);
    if (length <= 0) break;
    const fc = c.getUint32(cps + (count + 1) * 4 + i * 8 + 2, true);
    const narrow = (fc & 0x40000000) !== 0;
    const start = narrow ? (fc & 0x3fffffff) / 2 : fc;
    text += new TextDecoder(narrow ? 'windows-1252' : 'utf-16le').decode(doc.subarray(start, start + length * (narrow ? 1 : 2)));
  }
  return text
    .replace(/\u0013[^\u0013\u0014\u0015]*\u0014/g, '') // field codes, keeping what they show
    .replace(/\u0013[^\u0013\u0015]*\u0015/g, '')
    .replace(/\u0007\u0007/g, '\n') // end of a table row
    .replace(/\u0007/g, ' | ') // end of a table cell
    .replace(/[\u000b\u000c\r]/g, '\n')
    .replace(/[\u0000-\u0008\u000e-\u001f]/g, '')
    .split('\n');
}

// PowerPoint 97-2003 records ([MS-PPT]).
type Rec = { type: number; instance: number; container: boolean; start: number; end: number };

function records(b: Uint8Array, start: number, end: number): Rec[] {
  const v = dataView(b);
  const out: Rec[] = [];
  for (let at = start; at + 8 <= end;) {
    const head = v.getUint16(at, true);
    const length = v.getUint32(at + 4, true);
    const stop = Math.min(at + 8 + length, end);
    out.push({ type: v.getUint16(at + 2, true), instance: head >> 4, container: (head & 0xf) === 0xf, start: at + 8, end: stop });
    at = stop;
  }
  return out;
}

function pptSlides(get: Streams): string[] {
  const b = get('PowerPoint Document');
  if (!b) throw get('EncryptedPackage') ? new ExtractError('The file is password protected.') : damaged();
  const v = dataView(b);
  const offsets = new Map<number, number>(); // persist id -> where that record is; later saves win
  const top = records(b, 0, b.length);
  for (const r of top) {
    if (r.type !== 6002) continue;
    for (let at = r.start; at + 4 <= r.end;) {
      const head = v.getUint32(at, true);
      const first = head & 0xfffff;
      const count = head >>> 20;
      at += 4;
      for (let i = 0; i < count && at + 4 <= r.end; i++, at += 4) offsets.set(first + i, v.getUint32(at, true));
    }
  }
  const document = top.filter((r) => r.type === 1000).pop();
  const list = document && records(b, document.start, document.end).find((r) => r.type === 4080 && r.instance === 0);
  if (!list) throw damaged();

  type Slide = { ref: number; lines: string[] };
  const textOf = (r: Rec) => new TextDecoder(r.type === 4000 ? 'utf-16le' : 'windows-1252').decode(b.subarray(r.start, r.end));
  let kind = -1;
  const add = (slide: Slide, r: Rec) => {
    if (r.type === 3999) kind = v.getUint32(r.start, true);
    if (r.type !== 4000 && r.type !== 4008) return;
    const title = kind === 0 || kind === 6;
    for (const line of textOf(r).split(/[\r\u000b]/)) {
      if (line.trim() && line.trim() !== '*') slide.lines.push(title ? `# ${line.trim()}` : line.trim());
    }
    kind = -1;
  };
  const walk = (slide: Slide, start: number, end: number, depth: number) => {
    for (const r of records(b, start, end)) {
      if (r.container && depth < 12) walk(slide, r.start, r.end, depth + 1);
      else add(slide, r);
    }
  };

  const slides: Slide[] = [];
  for (const r of records(b, list.start, list.end)) {
    if (r.type === 1011) slides.push({ ref: v.getUint32(r.start, true), lines: [] });
    else if (slides.length) add(slides[slides.length - 1], r);
  }
  for (const slide of slides) {
    const at = offsets.get(slide.ref);
    if (at === undefined || at + 8 > b.length) continue;
    // Text boxes that are not placeholders are stored inside the slide itself.
    kind = -1;
    walk(slide, at + 8, Math.min(at + 8 + v.getUint32(at + 4, true), b.length), 0);
  }
  return slides.map((s) => [...new Set(s.lines)].join('\n'));
}
