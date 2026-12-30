// A very small PDF writer for the fake sample bills and the tests: text in
// Helvetica, lines and boxes, any number of A4 pages. Enough to make real PDFs
// that PDF readers (and Gemini) open, with no PDF library.

export type PdfText = { x: number; y: number; text: string; size?: number; bold?: boolean; gray?: number };
export type PdfLine = { x1: number; y1: number; x2: number; y2: number; width?: number };
export type PdfPage = { texts: PdfText[]; lines?: PdfLine[] };

// PDF strings: brackets and backslashes escaped; only Latin-1 text (no ₹, so "Rs.")
const escapeText = (text: string) => text.replace(/[\\()]/g, (char) => `\\${char}`).replace(/[^\x20-\x7e]/g, "?");

export const makePdf = (pages: PdfPage[]): Buffer => {
  const objects: string[] = [];
  // returns the new object's number (objects count from 1)
  const add = (body: string) => objects.push(body);
  const catalog = add("");
  const pageTree = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const bold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];
  for (const page of pages) {
    const ops: string[] = [];
    for (const line of page.lines ?? []) ops.push(`${line.width ?? 0.8} w ${line.x1} ${line.y1} m ${line.x2} ${line.y2} l S`);
    for (const item of page.texts) {
      const gray = item.gray ?? 0;
      ops.push(`BT ${gray} g /${item.bold ? "F2" : "F1"} ${item.size ?? 10} Tf ${item.x} ${item.y} Td (${escapeText(item.text)}) Tj ET`);
    }
    const stream = ops.join("\n");
    const content = add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    pageIds.push(
      add(`<< /Type /Page /Parent ${pageTree} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R >>`),
    );
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pageTree} 0 R >>`;
  objects[pageTree - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
};
