// Turns the pixel art in src/art.js into a 512×512 PNG, which `tauri icon`
// then converts into every icon format (Windows .ico, macOS .icns, …).
// Run it with: npm run icon
// It uses only Node's built-in modules: a PNG is a header plus zlib-compressed pixel rows.

import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { frame, PALETTE, SPRITE_W, SPRITE_H } from '../src/art.js';

const SIZE = 512;
const scale = Math.floor(SIZE / SPRITE_W); // 32
const offY = Math.floor((SIZE - SPRITE_H * scale) / 2);
const rows = frame('stand');
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// Raw RGBA pixels; each row starts with a filter byte (0 = none).
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const ch = rows[Math.floor((y - offY) / scale)]?.[Math.floor(x / scale)];
    if (y < offY || !ch || ch === '.') continue; // leave transparent
    raw.set([...hex(PALETTE[ch]), 255], y * (SIZE * 4 + 1) + 1 + x * 4);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit, RGBA

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync(new URL('../src-tauri/icons/source.png', import.meta.url), png);
console.log('wrote src-tauri/icons/source.png');
