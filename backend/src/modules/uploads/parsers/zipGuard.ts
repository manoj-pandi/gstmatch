import { inflateRawSync } from "node:zlib";

// An .xlsx file is a zip of XML files. A "zip bomb" is a small zip that
// unpacks to gigabytes, and the size written in a zip's header can lie. So
// before exceljs opens the file, we unpack every entry ourselves with a hard
// cap on the output (zlib stops at maxOutputLength), and count the rows that
// hold values in each sheet. The unpacked data is thrown away right after.

export class ZipRejected extends Error {}

const LIMITS = {
  maxEntries: 2_000,
  // all XML together, unpacked. A 20,000-row register is about 10-15 MB.
  maxTotalBytes: 64 * 1024 * 1024,
};

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

export type ZipReport = {
  // rows holding at least one value, per worksheet path ("xl/worksheets/sheet1.xml")
  rowsPerSheet: Record<string, number>;
  unpackedBytes: number;
};

// The "end of central directory" record sits in the last 64 KB of a zip.
const findEndRecord = (zip: Buffer) => {
  const stop = Math.max(0, zip.length - 65_557);
  for (let i = zip.length - 22; i >= stop; i--) {
    if (zip.readUInt32LE(i) === EOCD_SIGNATURE) return i;
  }
  throw new ZipRejected("not a zip");
};

// Counts <row> elements that contain a value (<v> or inline <is>), straight on
// the bytes, so even a big sheet never becomes one huge JavaScript string.
// Rows that are only formatting (common in exports) don't count.
const countValueRows = (xml: Buffer) => {
  let count = 0;
  let at = xml.indexOf("<row");
  while (at !== -1) {
    const next = xml.indexOf("<row", at + 4);
    // look inside this row only (subarray doesn't copy)
    const row = xml.subarray(at, next === -1 ? xml.length : next);
    if (row.includes("<v>") || row.includes("<is>")) count++;
    at = next;
  }
  return count;
};

export const inspectZip = (zip: Buffer): ZipReport => {
  if (zip.length < 22) throw new ZipRejected("too small");
  const end = findEndRecord(zip);
  const entryCount = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  // 0xFFFF / 0xFFFFFFFF mean "see Zip64": never needed for a 10 MB workbook
  if (entryCount === 0xffff || offset === 0xffffffff) throw new ZipRejected("zip64");
  if (entryCount > LIMITS.maxEntries) throw new ZipRejected("too many entries");

  const report: ZipReport = { rowsPerSheet: {}, unpackedBytes: 0 };
  for (let i = 0; i < entryCount; i++) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== CENTRAL_SIGNATURE) throw new ZipRejected("broken");
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString("utf8", offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;

    if (localOffset + 30 > zip.length || zip.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) throw new ZipRejected("broken");
    const dataStart = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
    const compressed = zip.subarray(dataStart, dataStart + compressedSize);
    if (compressed.length !== compressedSize) throw new ZipRejected("broken");

    const budget = LIMITS.maxTotalBytes - report.unpackedBytes;
    let data: Buffer;
    if (method === 0) {
      data = compressed;
    } else if (method === 8) {
      try {
        data = inflateRawSync(compressed, { maxOutputLength: budget + 1 });
      } catch (error) {
        const code = (error as { code?: string }).code;
        throw new ZipRejected(code === "ERR_BUFFER_TOO_LARGE" ? "too big unpacked" : "broken");
      }
    } else {
      throw new ZipRejected("unknown compression");
    }
    report.unpackedBytes += data.length;
    if (report.unpackedBytes > LIMITS.maxTotalBytes) throw new ZipRejected("too big unpacked");

    if (/^xl\/worksheets\/[^/]+\.xml$/.test(name)) report.rowsPerSheet[name] = countValueRows(data);
  }
  return report;
};
