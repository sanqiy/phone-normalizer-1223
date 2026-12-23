import { readFileSync, readdirSync, writeFileSync } from "node:fs";

// Calling-code table from the brief: code, trunk flag (1 = trunk 0),
// allowed national-number lengths. 46 codes, none a prefix of another.
const TABLE =
  "1,0,10;20,1,8 9 10;27,1,9;30,0,10;31,1,9;32,1,8 9;33,1,9;34,0,9;" +
  "39,0,6 7 8 9 10 11;40,1,9;41,1,9;44,1,9 10;45,0,8;46,1,7 8 9;47,0,8;" +
  "48,0,9;49,1,6 7 8 9 10 11;51,1,8 9;52,0,10;55,1,10 11;56,0,9;" +
  "60,1,8 9 10;61,1,9;64,1,8 9 10;65,0,8;66,1,8 9;81,1,9 10;82,1,8 9 10;" +
  "84,1,9 10;86,1,10 11;90,1,10;91,1,10;92,1,9 10;94,1,9;212,1,9;" +
  "234,1,8 10;254,1,9;351,0,9;353,1,7 8 9;380,1,9;420,0,9;852,0,8;" +
  "886,1,8 9;966,1,9;971,1,8 9;972,1,8 9";
// Indexed by numeric calling code: length bitmask (bit L set = length L
// allowed) and trunk flag. Mask 0 means the code is not in the table.
const MASKS = new Int32Array(1000);
const TRUNK = new Uint8Array(1000);
for (const row of TABLE.split(";")) {
  const [code, trunk, lengths] = row.split(",");
  let mask = 0;
  for (const len of lengths.split(" ")) mask |= 1 << Number(len);
  MASKS[Number(code)] = mask;
  TRUNK[Number(code)] = trunk === "1" ? 1 : 0;
}

const INVALID = "INVALID";
// Extension markers, longest first so "extension"/"ext." win over "ext".
const MARKERS = ["extension", "ext.", "ext", "x", "#"];

// The tail starting at index i (first letter or #) must be exactly:
// marker, blanks, 1-6 digits, blanks, end of line.
function validExtension(line, i) {
  for (const marker of MARKERS) {
    let j = 0;
    while (j < marker.length) {
      const want = marker.charCodeAt(j);
      let got = line.charCodeAt(i + j);
      if (got >= 65 && got <= 90) got += 32; // fold to lowercase
      if (got !== want) break;
      j++;
    }
    if (j < marker.length) continue;
    // First marker that matches settles the tail (longest first).
    let k = i + marker.length;
    const n = line.length;
    while (k < n && (line[k] === " " || line[k] === "\t")) k++;
    let digits = 0;
    while (k < n && line[k] >= "0" && line[k] <= "9") {
      k++;
      digits++;
    }
    if (digits < 1 || digits > 6) return false;
    while (k < n && (line[k] === " " || line[k] === "\t")) k++;
    return k === n;
  }
  return false;
}

function normalize(line) {
  // One pass: collect digits, validate characters, and stop at the
  // first letter/#, whose tail must be a well-formed extension.
  let digits = "";
  let plus = false;
  const n = line.length;
  for (let i = 0; i < n; i++) {
    const c = line.charCodeAt(i);
    if (c >= 48 && c <= 57) {
      digits += line[i];
    } else if (c === 43) {
      // '+': only one, and no digit before it.
      if (plus || digits.length > 0) return INVALID;
      plus = true;
    } else if (
      c === 32 || c === 9 || c === 45 || c === 46 || c === 47 ||
      c === 40 || c === 41
    ) {
      // Noise: space, tab, hyphen, dot, slash, brackets.
    } else if (
      (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 35
    ) {
      if (!validExtension(line, i)) return INVALID;
      break;
    } else {
      return INVALID;
    }
  }
  if (digits.length === 0) return INVALID;

  let rest;
  if (plus) {
    rest = digits;
  } else if (digits.startsWith("00")) {
    rest = digits.slice(2);
  } else if (digits.startsWith("011")) {
    rest = digits.slice(3);
  } else if (digits[0] === "0") {
    return INVALID;
  } else if (digits.length === 10 && digits[0] >= "2") {
    // Bare ten digits starting 2-9: North American national number.
    return "+1" + digits;
  } else {
    rest = digits;
  }
  if (rest.length === 0 || rest[0] === "0") return INVALID;

  // Calling code: 1, else a two-digit code, else a three-digit code.
  const d0 = rest.charCodeAt(0) - 48;
  let codeLen;
  let code;
  if (d0 === 1) {
    codeLen = 1;
    code = 1;
  } else if (
    rest.length >= 2 &&
    MASKS[(code = d0 * 10 + rest.charCodeAt(1) - 48)] !== 0
  ) {
    codeLen = 2;
  } else if (
    rest.length >= 3 &&
    MASKS[(code = d0 * 100 + (rest.charCodeAt(1) - 48) * 10 +
      rest.charCodeAt(2) - 48)] !== 0
  ) {
    codeLen = 3;
  } else {
    return INVALID;
  }
  let national = rest.slice(codeLen);
  if (TRUNK[code] === 1 && national[0] === "0") {
    national = national.slice(1);
  }
  if ((MASKS[code] & (1 << national.length)) === 0) return INVALID;
  if (national[0] === "0" && code !== 39) return INVALID;
  if (code === 1 && national[0] < "2") return INVALID;
  return "+" + rest.slice(0, codeLen) + national;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inDir)[0];
const text = readFileSync(inDir + "/" + name, "utf8");
const lines = text.split("\n");
if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
const out = new Array(lines.length);
for (let i = 0; i < lines.length; i++) {
  let line = lines[i];
  if (line.endsWith("\r")) line = line.slice(0, -1);
  out[i] = normalize(line);
}
writeFileSync(outDir + "/" + name.slice(0, -2) + "out", out.join("\n") + "\n");
