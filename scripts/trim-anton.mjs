// Writes assets/fonts/Anton-Trimmed.ttf: Anton with its line box trimmed to
// its capitals. Anton's own metrics reserve 1.18em above the baseline (room
// for accents) and 0.33em below, though its capitals are 0.86em tall. The app
// sets display type in tight line heights, and iOS sits text at the bottom of
// its line, so with the stock metrics the tops of the capitals were cut off.
// Display type is always uppercase, so the trimmed box only has to hold
// capitals, a little over them, and the tails of Q and commas below.
//
//   node scripts/trim-anton.mjs
//
// Rerun after updating @expo-google-fonts/anton.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const SOURCE = "node_modules/@expo-google-fonts/anton/400Regular/Anton_400Regular.ttf";
const OUT = "assets/fonts/Anton-Trimmed.ttf";
// In ems.
const ASCENT = 0.96;
const DESCENT = 0.16;

const font = Buffer.from(readFileSync(SOURCE));
const numTables = font.readUInt16BE(4);
const tables = {};
for (let i = 0; i < numTables; i++) {
  const at = 12 + 16 * i;
  tables[font.toString("latin1", at, at + 4)] = {
    record: at,
    offset: font.readUInt32BE(at + 8),
    length: font.readUInt32BE(at + 12),
  };
}

const upm = font.readUInt16BE(tables.head.offset + 18);
const ascent = Math.round(ASCENT * upm);
const descent = Math.round(DESCENT * upm);

// hhea: ascender, descender, lineGap (what iOS and Android lay out by).
const hhea = tables.hhea.offset;
font.writeInt16BE(ascent, hhea + 4);
font.writeInt16BE(-descent, hhea + 6);
font.writeInt16BE(0, hhea + 8);
// OS/2: the typo and Windows metrics (what browsers use), kept the same.
const os2 = tables["OS/2"].offset;
font.writeInt16BE(ascent, os2 + 68);
font.writeInt16BE(-descent, os2 + 70);
font.writeInt16BE(0, os2 + 72);
font.writeUInt16BE(ascent, os2 + 74);
font.writeUInt16BE(descent, os2 + 76);

// A name of its own ("Anton-Trimmed" for "Anton-Regular", the same length so
// no offsets move): iOS keeps a font registered by this name for as long as
// the app runs, so with the stock name a running app could keep the old box.
const name = tables.name.offset;
const count = font.readUInt16BE(name + 2);
const strings = name + font.readUInt16BE(name + 4);
for (let i = 0; i < count; i++) {
  const record = name + 6 + 12 * i;
  const platform = font.readUInt16BE(record);
  const length = font.readUInt16BE(record + 8);
  const start = strings + font.readUInt16BE(record + 10);
  const encoding = platform === 3 || platform === 0 ? "utf16le" : "latin1";
  const raw = Buffer.from(font.subarray(start, start + length));
  if (encoding === "utf16le") raw.swap16();
  const text = raw.toString(encoding);
  const renamed = text.replace("Anton-Regular", "Anton-Trimmed").replace("Anton Regular", "Anton Trimmed");
  if (renamed === text) continue;
  const out = Buffer.from(renamed, encoding);
  if (encoding === "utf16le") out.swap16();
  out.copy(font, start);
}

// Table checksums, then the whole-file adjustment in head.
function checksum(offset, length) {
  let sum = 0;
  for (let i = 0; i < length; i += 4) {
    const word =
      i + 4 <= length
        ? font.readUInt32BE(offset + i)
        : Buffer.concat([font.subarray(offset + i, offset + length), Buffer.alloc(4)]).readUInt32BE(0);
    sum = (sum + word) >>> 0;
  }
  return sum;
}
font.writeUInt32BE(0, tables.head.offset + 8);
for (const { record, offset, length } of Object.values(tables))
  font.writeUInt32BE(checksum(offset, length), record + 4);
font.writeUInt32BE((0xb1b0afba - checksum(0, font.length)) >>> 0, tables.head.offset + 8);

mkdirSync("assets/fonts", { recursive: true });
writeFileSync(OUT, font);
console.log(`${OUT}: ascent ${ascent}, descent ${descent} of ${upm} units per em`);
