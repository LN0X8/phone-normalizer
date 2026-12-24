import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Character classes for the number part of each line:
// 0 = invalid, 1 = digit, 2 = noise, 3 = LF, 4 = CR, 5 = '+', 6 = letter or '#' (extension start)
const CHAR_CLASS = new Uint8Array(256);
for (let c = 48; c <= 57; c++) CHAR_CLASS[c] = 1;
CHAR_CLASS[9] = 2;  // '\t'
CHAR_CLASS[32] = 2; // ' '
CHAR_CLASS[40] = 2; // '('
CHAR_CLASS[41] = 2; // ')'
CHAR_CLASS[45] = 2; // '-'
CHAR_CLASS[46] = 2; // '.'
CHAR_CLASS[47] = 2; // '/'
CHAR_CLASS[10] = 3; // '\n'
CHAR_CLASS[13] = 4; // '\r'
CHAR_CLASS[43] = 5; // '+'
CHAR_CLASS[35] = 6; // '#'
for (let c = 65; c <= 90; c++) CHAR_CLASS[c] = 6;
for (let c = 97; c <= 122; c++) CHAR_CLASS[c] = 6;

// Calling code table indexed by the first 3 digits (0..999).
// Because no calling code is a prefix of another and every valid number has >= 8 digits
// after any international prefix, a single lookup resolves code length, trunk rule,
// allowed national lengths, and minimum allowed first national digit byte.
// Bit layout:
//   bits  0..11: allowed national number length bitmask (bit L = length L allowed)
//   bit      12: 1 if country has trunk prefix '0', else 0
//   bits 13..14: calling code length in digits (1, 2, or 3)
//   bits 16..23: minimum allowed first byte of national number (48='0', 49='1', 50='2')
const CODE_TABLE = new Int32Array(1000);

const CALLING_CODES: readonly [number, number, number][] = [
  [1, 0, 1 << 10],
  [20, 1, (1 << 8) | (1 << 9) | (1 << 10)],
  [27, 1, 1 << 9],
  [30, 0, 1 << 10],
  [31, 1, 1 << 9],
  [32, 1, (1 << 8) | (1 << 9)],
  [33, 1, 1 << 9],
  [34, 0, 1 << 9],
  [39, 0, (1 << 6) | (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11)],
  [40, 1, 1 << 9],
  [41, 1, 1 << 9],
  [44, 1, (1 << 9) | (1 << 10)],
  [45, 0, 1 << 8],
  [46, 1, (1 << 7) | (1 << 8) | (1 << 9)],
  [47, 0, 1 << 8],
  [48, 0, 1 << 9],
  [49, 1, (1 << 6) | (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11)],
  [51, 1, (1 << 8) | (1 << 9)],
  [52, 0, 1 << 10],
  [55, 1, (1 << 10) | (1 << 11)],
  [56, 0, 1 << 9],
  [60, 1, (1 << 8) | (1 << 9) | (1 << 10)],
  [61, 1, 1 << 9],
  [64, 1, (1 << 8) | (1 << 9) | (1 << 10)],
  [65, 0, 1 << 8],
  [66, 1, (1 << 8) | (1 << 9)],
  [81, 1, (1 << 9) | (1 << 10)],
  [82, 1, (1 << 8) | (1 << 9) | (1 << 10)],
  [84, 1, (1 << 9) | (1 << 10)],
  [86, 1, (1 << 10) | (1 << 11)],
  [90, 1, 1 << 10],
  [91, 1, 1 << 10],
  [92, 1, (1 << 9) | (1 << 10)],
  [94, 1, 1 << 9],
  [212, 1, 1 << 9],
  [234, 1, (1 << 8) | (1 << 10)],
  [254, 1, 1 << 9],
  [351, 0, 1 << 9],
  [353, 1, (1 << 7) | (1 << 8) | (1 << 9)],
  [380, 1, 1 << 9],
  [420, 0, 1 << 9],
  [852, 0, 1 << 8],
  [886, 1, (1 << 8) | (1 << 9)],
  [966, 1, 1 << 9],
  [971, 1, (1 << 8) | (1 << 9)],
  [972, 1, (1 << 8) | (1 << 9)],
];

for (let i = 0; i < CALLING_CODES.length; i++) {
  const [code, trunk, mask] = CALLING_CODES[i];
  const minFirst = code === 39 ? 48 : code === 1 ? 50 : 49;
  if (code < 10) {
    const entry = mask | (trunk << 12) | (1 << 13) | (minFirst << 16);
    const base = code * 100;
    for (let k = 0; k < 100; k++) CODE_TABLE[base + k] = entry;
  } else if (code < 100) {
    const entry = mask | (trunk << 12) | (2 << 13) | (minFirst << 16);
    const base = code * 10;
    for (let k = 0; k < 10; k++) CODE_TABLE[base + k] = entry;
  } else {
    CODE_TABLE[code] = mask | (trunk << 12) | (3 << 13) | (minFirst << 16);
  }
}

const dig = new Uint8Array(18);

function normalizeAll(src: Uint8Array, out: Uint8Array): number {
  const bufLen = src.length;
  let pos = 0;
  let o = 0;

  while (pos < bufLen) {
    if (src[pos] === 10) {
      pos++;
      out[o] = 73;
      out[o + 1] = 78;
      out[o + 2] = 86;
      out[o + 3] = 65;
      out[o + 4] = 76;
      out[o + 5] = 73;
      out[o + 6] = 68;
      out[o + 7] = 10;
      o += 8;
      continue;
    }

    let n = 0;
    let hasPlus = 0;
    let bad = 0;

    // Steps 1 & 2: single-pass scan of the line, extracting digits and validating any extension tail.
    for (;;) {
      if (pos >= bufLen) break;
      const b = src[pos++];
      if (((b - 48) >>> 0) < 10) {
        if (n < 17) {
          dig[n++] = b;
          continue;
        }
        bad = 1;
        break;
      }
      const cls = CHAR_CLASS[b];
      if (cls === 2) continue;
      if (cls === 3) break;
      if (cls === 4) {
        if (pos < bufLen && src[pos] === 10) {
          pos++;
          break;
        }
        bad = 1;
        break;
      }
      if (cls === 5) {
        if (hasPlus !== 0 || n !== 0) {
          bad = 1;
          break;
        }
        hasPlus = 1;
        continue;
      }
      if (cls === 6) {
        if (n === 0) {
          bad = 1;
          break;
        }
        // Validate extension marker: '#', 'x', 'ext', 'ext.', or 'extension' (case-insensitive)
        if (b !== 35 && (b | 32) !== 120) {
          if (
            (b | 32) !== 101 ||
            pos + 1 >= bufLen ||
            (src[pos] | 32) !== 120 ||
            (src[pos + 1] | 32) !== 116
          ) {
            bad = 1;
            break;
          }
          pos += 2;
          if (pos < bufLen) {
            const next = src[pos];
            if (next === 46) {
              pos++;
            } else if ((next | 32) === 101) {
              if (
                pos + 5 < bufLen &&
                (src[pos + 1] | 32) === 110 &&
                (src[pos + 2] | 32) === 115 &&
                (src[pos + 3] | 32) === 105 &&
                (src[pos + 4] | 32) === 111 &&
                (src[pos + 5] | 32) === 110
              ) {
                pos += 6;
              } else {
                bad = 1;
                break;
              }
            }
          }
        }
        while (pos < bufLen && (src[pos] === 32 || src[pos] === 9)) pos++;
        const extStart = pos;
        while (pos < bufLen && src[pos] >= 48 && src[pos] <= 57) pos++;
        const extDigits = pos - extStart;
        if (extDigits < 1 || extDigits > 6) {
          bad = 1;
          break;
        }
        while (pos < bufLen && (src[pos] === 32 || src[pos] === 9)) pos++;
        if (pos === bufLen) break;
        if (src[pos] === 10) {
          pos++;
          break;
        }
        if (src[pos] === 13 && pos + 1 < bufLen && src[pos + 1] === 10) {
          pos += 2;
          break;
        }
        bad = 1;
        break;
      }
      bad = 1;
      break;
    }

    if (bad !== 0) {
      while (pos < bufLen && src[pos] !== 10) pos++;
      if (pos < bufLen) pos++;
      out[o] = 73;
      out[o + 1] = 78;
      out[o + 2] = 86;
      out[o + 3] = 65;
      out[o + 4] = 76;
      out[o + 5] = 73;
      out[o + 6] = 68;
      out[o + 7] = 10;
      o += 8;
      continue;
    }

    // Step 3: international prefix
    let start = 0;
    if (n === 0) {
      bad = 1;
    } else if (hasPlus === 0) {
      const d0 = dig[0];
      if (d0 === 48) {
        if (n >= 2 && dig[1] === 48) {
          start = 2;
        } else if (n >= 3 && dig[1] === 49 && dig[2] === 49) {
          start = 3;
        } else {
          bad = 1;
        }
      } else if (n === 10 && d0 >= 50) {
        // North American 10-digit national number
        out[o] = 43;
        out[o + 1] = 49;
        out[o + 2] = d0;
        out[o + 3] = dig[1];
        out[o + 4] = dig[2];
        out[o + 5] = dig[3];
        out[o + 6] = dig[4];
        out[o + 7] = dig[5];
        out[o + 8] = dig[6];
        out[o + 9] = dig[7];
        out[o + 10] = dig[8];
        out[o + 11] = dig[9];
        out[o + 12] = 10;
        o += 13;
        continue;
      }
    }

    // Steps 4, 5, 6, 7: calling code, trunk prefix, national number validation, emit E.164
    if (bad === 0 && n - start >= 8) {
      const prefix3 = (dig[start] - 48) * 100 + (dig[start + 1] - 48) * 10 + (dig[start + 2] - 48);
      const entry = CODE_TABLE[prefix3];
      if (entry !== 0) {
        const codeEnd = start + ((entry >> 13) & 3);
        let natStart = codeEnd;
        if ((entry & 4096) !== 0 && dig[natStart] === 48) {
          natStart++;
        }
        const natLen = n - natStart;
        if (natLen <= 11 && (entry & (1 << natLen)) !== 0 && dig[natStart] >= (entry >> 16)) {
          out[o++] = 43;
          for (let i = start; i < codeEnd; i++) out[o++] = dig[i];
          for (let i = natStart; i < n; i++) out[o++] = dig[i];
          out[o++] = 10;
          continue;
        }
      }
    }

    out[o] = 73;
    out[o + 1] = 78;
    out[o + 2] = 86;
    out[o + 3] = 65;
    out[o + 4] = 76;
    out[o + 5] = 73;
    out[o + 6] = 68;
    out[o + 7] = 10;
    o += 8;
  }

  return o;
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const fileName = readdirSync(inputDir)[0];
const inputBuf = readFileSync(`${inputDir}/${fileName}`);
const src = new Uint8Array(inputBuf.buffer, inputBuf.byteOffset, inputBuf.byteLength);
const outBuf = Buffer.allocUnsafe(src.length * 8 + 16);
const out = new Uint8Array(outBuf.buffer, outBuf.byteOffset, outBuf.byteLength);
const outLen = normalizeAll(src, out);
const outName = fileName.endsWith(".in") ? `${fileName.slice(0, -3)}.out` : `${fileName}.out`;
writeFileSync(`${outputDir}/${outName}`, outBuf.subarray(0, outLen));
