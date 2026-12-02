// Builds a small valid text PDF in memory, so the e2e and perf scripts need no fixture files
// and never use real student material. Text only (no parentheses or backslashes in the sentences).
const SENTENCES = [
  'Photosynthesis converts light energy into chemical energy stored in glucose molecules.',
  'The light reactions happen in the thylakoid membranes and produce ATP and NADPH.',
  'The Calvin cycle uses that ATP and NADPH to fix carbon dioxide into sugar in the stroma.',
  'Chlorophyll absorbs mostly red and blue light and reflects green light.',
  'Stomata open to let carbon dioxide in, and close to reduce water loss in dry air.',
  'Cellular respiration releases the energy in glucose by oxidising it to carbon dioxide and water.',
  'Enzymes lower the activation energy of a reaction without being used up.',
  'Membranes control what enters and leaves a cell through channels and pumps.',
];

// pages: number of pages. linesPerPage: lines of about 90 characters (22 lines is roughly 2000 characters).
export function makePdf(pages = 1, linesPerPage = 6) {
  const pageObjs = [];
  let n = 0;
  for (let p = 0; p < pages; p++) {
    const lines = [];
    for (let l = 0; l < linesPerPage; l++) {
      const s = SENTENCES[(p * 3 + l) % SENTENCES.length];
      lines.push(`(Topic ${p + 1}.${l + 1} ${s}) Tj 0 -14 Td`);
      n += s.length;
    }
    pageObjs.push(`BT /F1 10 Tf 40 760 Td\n${lines.join('\n')}\nET`);
  }
  // Objects: 1 catalog, 2 pages, 3 font, then per page: page object (4+2i) and its content stream (5+2i).
  const kids = pageObjs.map((_, i) => `${4 + 2 * i} 0 R`).join(' ');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  pageObjs.forEach((stream, i) => {
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { bytes: Buffer.from(out, 'latin1'), textChars: n };
}
