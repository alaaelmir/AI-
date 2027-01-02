// Lays out a Study Buddy answer: the Markdown it is asked to write (headings, lists, code, bold),
// and plain prose from answers without any. No word of the answer is dropped.
import { paragraphs } from './paragraphs.ts';

export type Block =
  | { kind: 'heading'; text: string; level: number }
  | { kind: 'paragraph' | 'example'; text: string }
  | { kind: 'item'; marker: string; text: string }
  | { kind: 'code'; text: string };

const EXAMPLE = /^(\*\*)?(for example|for instance|example|real-world example|par exemple|exemple|مثال)\b/i;

export function answerBlocks(answer: string): Block[] {
  const out: Block[] = [];
  let code: string[] | null = null;
  for (const line of answer.replace(/\r/g, '').split('\n')) {
    if (line.trim().startsWith('```')) {
      if (code) out.push({ kind: 'code', text: code.join('\n') });
      code = code ? null : [];
      continue;
    }
    if (code) { code.push(line); continue; }
    const text = line.trim();
    if (!text) continue;
    const heading = /^(#{1,6})\s+(.*)$/.exec(text);
    const item = /^([-*•]|\d+[.)])\s+(.*)$/.exec(text);
    if (heading) out.push({ kind: 'heading', level: heading[1].length, text: heading[2] });
    else if (item) out.push({ kind: 'item', marker: /\d/.test(item[1]) ? item[1].replace(')', '.') : '•', text: item[2] });
    // Long prose is split into short paragraphs.
    else for (const part of paragraphs(text)) out.push({ kind: EXAMPLE.test(part) ? 'example' : 'paragraph', text: part });
  }
  if (code) out.push({ kind: 'code', text: code.join('\n') }); // never closed
  return out;
}

export type Span = { text: string; kind: 'plain' | 'bold' | 'code' };

export function spans(text: string): Span[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((part) => {
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return { kind: 'bold', text: part.slice(2, -2) };
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return { kind: 'code', text: part.slice(1, -1) };
    return { kind: 'plain', text: part };
  });
}
