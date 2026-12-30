// image() takes an asset relative to the app home, never a project path. Stage just this window's
// bounded snapshot. Don't ask a converter to interpret untrusted files, URLs or renderer directives.
import { Buffer } from "buffer";
import { mkdir, unlink, writeFile } from "fs/promises";
import { appHome, exec } from "herdr";
// Kanade’s shared PowerShell helper carries its own attribution (see licenses/kumi-LICENSE).
import { powershell } from "./native-process.js";

const LIMIT = 4 << 20;
const DIR = "kanade/preview";
export const raster = /\.(png|jpe?g|webp)$/i;

// One byte past the limit distinguishes "too large" even when the file grows during the read.
// The path is data: never part of a script, nor an option to a command.
const READ = `[ -f "$1" ] && [ -r "$1" ] || exit 1
head -c ${LIMIT + 1} < "$1" | base64 | tr -d '\\r\\n'`;
const WINDOWS = `$stream = [IO.File]::OpenRead($path)
try {
  $size = $stream.Length
  if ($size -gt ${LIMIT}) { [Console]::Write('large') }
  else {
    $data = [IO.BinaryReader]::new($stream).ReadBytes([int]$size)
    [Console]::Write([Convert]::ToBase64String($data))
  }
} finally { $stream.Dispose() }`;

/** Check the signature and the decoded dimensions, not the extension. Still pictures only.
 * @param {Uint8Array} bytes */
export function dimensions(bytes) {
  const b = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), n = bytes.length;
  if (n < 24) return null;
  if (b.getUint32(0) === 0x89504e47 && b.getUint32(4) === 0x0d0a1a0a && b.getUint32(8) === 13 && b.getUint32(12) === 0x49484452) {
    // Refuse animated PNGs (acTL), and incomplete chunks.
    let data = false;
    for (let i = 33; i <= n - 12;) {
      const kind = b.getUint32(i + 4);
      i += b.getUint32(i) + 12;
      if (i > n || kind === 0x6163544c) return null;
      if (kind === 0x49444154) data = true;
      if (kind === 0x49454e44 && data) return { ext: "png", width: b.getUint32(16), height: b.getUint32(20) };
    }
  }
  if (b.getUint16(0) === 0xffd8 && b.getUint16(n - 2) === 0xffd9) {
    // JPEG's frame header follows a variable number of metadata segments.
    for (let i = 2; i < n - 9 && bytes[i] === 255;) {
      if (bytes[i + 1] === 255) { i++; continue; }
      const marker = bytes[i + 1], size = b.getUint16(i + 2);
      if (size < 2 || i + 2 + size > n || marker === 0xda) break;
      if (marker >= 0xc0 && marker <= 0xc2 && size >= 8) return { ext: "jpg", width: b.getUint16(i + 7), height: b.getUint16(i + 5) };
      i += 2 + size;
    }
  }
  if (n >= 30 && b.getUint32(0) === 0x52494646 && b.getUint32(4, true) + 8 === n && b.getUint32(8) === 0x57454250) {
    return webp(b);
  }
  return null;
}

/** Read the frame, not just the optional VP8X canvas: both have to fit. @param {DataView} b */
function webp(b) {
  let canvas = null;
  for (let i = 12; i <= b.byteLength - 8;) {
    const kind = b.getUint32(i), length = b.getUint32(i + 4, true), start = i + 8;
    i = start + length + (length % 2);
    if (i > b.byteLength) return null;
    if (kind === 0x56503858) {
      if (canvas || length !== 10 || b.getUint8(start) & 2) return null;
      canvas = { width: 1 + (b.getUint32(start + 4, true) & 0xffffff), height: 1 + (b.getUint32(start + 6, true) >>> 8) };
      continue;
    }
    let width, height;
    if (kind === 0x56503820 && length >= 10 && b.getUint16(start + 3) === 0x9d01 && b.getUint8(start + 5) === 0x2a) {
      width = b.getUint16(start + 6, true) & 16383; height = b.getUint16(start + 8, true) & 16383;
    } else if (kind === 0x5650384c && length >= 5 && b.getUint8(start) === 0x2f) {
      const size = b.getUint32(start + 1, true);
      width = 1 + (size & 16383); height = 1 + ((size >>> 14) & 16383);
    } else continue;
    if (canvas && (width !== canvas.width || height !== canvas.height)) return null;
    return { ext: "webp", width, height };
  }
  return null;
}

/** @param {string} asset */
export const remove = asset => unlink(`${appHome()}/${asset}`).catch(() => {});

/** @param {import("./inspect.js").InspectProps} target @param {() => boolean} gone */
export async function picture({ file, on }, gone) {
  const result = /^[a-z]:[\\/]|^\\\\/i.test(file)
    ? await powershell((cmd, args, opts) => exec(cmd, args, { ...opts, on }), WINDOWS, file)
    : await exec("sh", ["-c", READ, "preview", file], { on, timeout: 8000 }).then(r => r.code === 0 ? r.stdout : null);
  if (gone()) return null;
  if (!result) return "This image couldn’t be read";
  if (result === "large" || result.length > 4 * Math.ceil(LIMIT / 3)) return "Images up to 4 MiB can be previewed";
  const bytes = Buffer.from(result, "base64");
  if (bytes.length > LIMIT) return "Images up to 4 MiB can be previewed";
  const size = dimensions(bytes);
  if (!size) return "Only still PNG, JPEG and WebP images can be previewed";
  if (!size.width || !size.height || size.width * size.height > 16_000_000) return "Image dimensions outside the preview limit (16 megapixels)";
  const asset = `${DIR}/${Date.now()}-${Math.random().toString(36).slice(2)}.${size.ext}`;
  await mkdir(`${appHome()}/${DIR}`, { recursive: true });
  if (gone()) return null;
  try { await writeFile(`${appHome()}/${asset}`, bytes); }
  catch (error) { await remove(asset); throw error; }
  return { ...size, asset };
}
