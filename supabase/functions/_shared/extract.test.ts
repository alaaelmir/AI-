import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ExtractError, extractPages, sections } from './extract.ts';
import { readAll } from './read-all.ts';
import { fitPages, spread } from './validate-doc.ts';
import { pickPages } from './pick-pages.ts';

// Made by Word and PowerPoint, with made-up content.
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const read = (ext: string) => extractPages(ext, fixture(`lecture.${ext}`));

test('DOCX keeps headings, lists and table rows', async () => {
  assert.deepEqual((await read('docx'))[0].split('\n'), [
    '# Observer Pattern',
    'A subject keeps a list of observers and notifies them when its state changes. Café Ω.',
    '## Participants',
    '- Subject attaches and detaches observers',
    '- ConcreteObserver reacts to the update',
    'Pattern | Intent',
    'Strategy | Swap an algorithm',
  ]);
});

test('DOC (Word 97-2003) gives the text and table rows', async () => {
  const text = (await read('doc')).join('\n');
  assert.match(text, /^Observer Pattern\n/);
  assert.match(text, /Café Ω\./);
  assert.match(text, /Strategy \| Swap an algorithm/);
});

test('PPTX and PPT: one page per slide, in order, with titles, text boxes and tables', async () => {
  for (const ext of ['pptx', 'ppt']) {
    const slides = await read(ext);
    assert.equal(slides.length, 3, ext);
    assert.deepEqual(slides.map((s) => s.split('\n')[0]), ['# Coupling', '# Cohesion', '# Layers'], ext);
    assert.match(slides[1], /A free text box on slide two/, ext);
    assert.match(slides[2], /Business rules/, ext);
  }
  assert.match((await read('pptx'))[0], /Notes: Speaker note about coupling/);
});

test('TXT and Markdown are cut into sections without losing text', async () => {
  const text = Array.from({ length: 40 }, (_, i) => `## Part ${i}\n${'word '.repeat(100)}`).join('\n');
  const pages = await extractPages('md', new TextEncoder().encode(text));
  assert.ok(pages.length > 5 && pages.every((p) => p.length <= 3000));
  assert.equal(pages.join('\n').match(/word/g)!.length, 4000);
  assert.equal(sections(['x'.repeat(7000)]).join('').length, 7000);
});

test('a file that is not what it says, or damaged, gives a clear error', async () => {
  const bytes = (s: string) => new TextEncoder().encode(s);
  await assert.rejects(extractPages('docx', bytes('%PDF-1.4')), ExtractError);
  await assert.rejects(extractPages('pptx', fixture('lecture.pptx').slice(0, 500)), /damaged/);
  await assert.rejects(extractPages('ppt', fixture('lecture.ppt').slice(0, 900)), /damaged/);
  await assert.rejects(extractPages('txt', new Uint8Array([1, 0, 2])), /not a text file/);
});

test('long documents: all rows are read, and the prompt is spread over the whole of it', async () => {
  const rows = Array.from({ length: 2345 }, (_, i) => i);
  const got = await readAll((from, to) => Promise.resolve({ data: rows.slice(from, to + 1), error: null }));
  assert.equal(got.data.length, 2345);
  assert.deepEqual(spread([1, 2, 3, 4, 5], 3), [1, 3, 5]);

  const pages = Array.from({ length: 300 }, (_, i) => `start${i + 1} ` + 'text '.repeat(300));
  const sent = fitPages(pages, 18_000);
  assert.ok(sent.length <= 18_000);
  assert.match(sent, /start1 /);
  assert.match(sent, /start300 /);
  const picked = pickPages(pages.map((text, i) => ({ page_number: i + 1, text })), 'summarize the main points', [], 8000);
  assert.equal(picked.at(-1)!.page_number, 300);
});
