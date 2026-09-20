#!/usr/bin/env node
/**
 * Generate XFeHelper brand icons without external dependencies.
 * Design: dark rounded tile + emerald terminal prompt glyph (">_"),
 * rendered with signed-distance fields and 4x supersampling.
 */
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const OUT_DIR = path.resolve(__dirname, '..', 'apps', 'static', 'img');

// ---------- PNG encoding ----------

function crc32(buf) {
    let table = crc32.table;
    if (!table) {
        table = crc32.table = new Int32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) {
                c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            }
            table[n] = c;
        }
    }
    let crc = -1;
    for (let i = 0; i < buf.length; i++) {
        crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
    }
    return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
    return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;  // bit depth
    ihdr[9] = 6;  // color type RGBA
    const raw = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) {
        raw[y * (width * 4 + 1)] = 0; // filter: none
        rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
    }
    const idat = zlib.deflateSync(raw, { level: 9 });
    return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function encodeICO(pngBuffers) {
    const count = pngBuffers.length;
    let offset = 6 + count * 16;
    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(count, 2);
    const entries = [];
    const images = [];
    for (const { size, png } of pngBuffers) {
        const entry = Buffer.alloc(16);
        entry[0] = size >= 256 ? 0 : size;
        entry[1] = size >= 256 ? 0 : size;
        entry[4] = 1; // planes
        entry[6] = 32; // bpp
        entry.writeUInt32LE(png.length, 8);
        entry.writeUInt32LE(offset, 12);
        offset += png.length;
        entries.push(entry);
        images.push(png);
    }
    return Buffer.concat([header, ...entries, ...images]);
}

// ---------- distance-field glyph rendering ----------

function distToSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const apx = px - ax, apy = py - ay;
    const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / (abx * abx + aby * aby)));
    const dx = apx - t * abx, dy = apy - t * aby;
    return Math.hypot(dx, dy);
}

function roundedRectDist(px, py, cx, cy, hw, hh, r) {
    const qx = Math.abs(px - cx) - (hw - r);
    const qy = Math.abs(py - cy) - (hh - r);
    const ax = Math.max(qx, 0), ay = Math.max(qy, 0);
    return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function renderIcon(size) {
    const SS = 4; // supersample
    const rgba = Buffer.alloc(size * size * 4);

    const s = size / 48; // design space normalized to 48pt grid
    const tile = { cx: 24, cy: 24, hw: 22.4 * s, hh: 22.4 * s, r: 10.6 * s };
    const chevron = [
        { ax: 17.6, ay: 17.4, bx: 25.2, by: 24.0 },
        { ax: 25.2, ay: 24.0, bx: 17.6, by: 30.6 }
    ];
    const underscore = { ax: 29.2, ay: 30.8, bx: 34.0, by: 30.8 };
    const strokeW = 3.5 * s / 2;

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let tileCov = 0, glyphCov = 0;
            for (let sy = 0; sy < SS; sy++) {
                for (let sx = 0; sx < SS; sx++) {
                    const px = x + (sx + 0.5) / SS;
                    const py = y + (sy + 0.5) / SS;
                    const designX = px / s, designY = py / s;

                    const dTile = roundedRectDist(designX, designY, tile.cx, tile.cy, tile.hw / s, tile.hh / s, tile.r / s);
                    if (dTile <= 0) tileCov++;

                    if (dTile <= 0) {
                        const d1 = distToSegment(designX, designY, chevron[0].ax, chevron[0].ay, chevron[0].bx, chevron[0].by) / s;
                        const d2 = distToSegment(designX, designY, chevron[1].ax, chevron[1].ay, chevron[1].bx, chevron[1].by) / s;
                        const d3 = distToSegment(designX, designY, underscore.ax, underscore.ay, underscore.bx, underscore.ay) / s;
                        const dGlyph = Math.min(d1, d2, d3);
                        if (dGlyph <= strokeW / s) glyphCov++;
                    }
                }
            }
            tileCov /= SS * SS;
            glyphCov /= SS * SS;

            // vertical gradient: #1D2330 -> #12151D, plus subtle top-left lift
            const g = clamp01(y / size);
            let r = Math.round(0x1d + (0x12 - 0x1d) * g);
            let gg = Math.round(0x23 + (0x15 - 0x23) * g);
            let b = Math.round(0x30 + (0x1d - 0x30) * g);

            // glyph color: emerald #2BD98A with slight vertical lightening
            const gr = 0x2b, gg2 = 0xd9, gb = 0x8a;

            r = Math.round(r + (gr - r) * glyphCov);
            gg = Math.round(gg + (gg2 - gg) * glyphCov);
            b = Math.round(b + (gb - b) * glyphCov);

            const alpha = Math.round(tileCov * 255);
            const idx = (y * size + x) * 4;
            rgba[idx] = r;
            rgba[idx + 1] = gg;
            rgba[idx + 2] = b;
            rgba[idx + 3] = alpha;
        }
    }
    return rgba;
}

fs.mkdirSync(OUT_DIR, { recursive: true });

const pngs = [16, 48, 128].map(size => {
    const png = encodePNG(size, size, renderIcon(size));
    fs.writeFileSync(path.join(OUT_DIR, `icon-${size}.png`), png);
    return { size, png };
});

// favicon.ico: 16 + 48 embedded PNG frames
const favicon = encodeICO([pngs[0], pngs[1]]);
fs.writeFileSync(path.join(OUT_DIR, 'favicon.ico'), favicon);

console.log('icons written:', pngs.map(p => `icon-${p.size}.png`).join(', '), '+ favicon.ico');
