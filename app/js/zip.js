/* ===========================================================
   zip.js — the smallest ZIP reader that can open a .docx.
   A .docx is a ZIP; we only need the few files inside it, so this
   reads the central directory and inflates each entry with the
   browser's own DecompressionStream. No library, no build step.
   =========================================================== */

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("no-decompression-stream");
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* Returns a Map of entry name -> Uint8Array. Directories are skipped. */
export async function unzip(input) {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

  /* end of central directory: scan back over the (up to 64 KB) comment */
  let eocd = -1;
  const stop = Math.max(0, u8.length - 66000);
  for (let i = u8.length - 22; i >= stop; i--) {
    if (dv.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not-a-zip");

  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const files = new Map();

  for (let n = 0; n < count; n++) {
    if (off + 46 > u8.length || dv.getUint32(off, true) !== SIG_CENTRAL) break;
    const method = dv.getUint16(off + 10, true);
    const compSize = dv.getUint32(off + 20, true);
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const commentLen = dv.getUint16(off + 32, true);
    const localOff = dv.getUint32(off + 42, true);
    const name = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + nameLen));
    off += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;
    if (localOff + 30 > u8.length || dv.getUint32(localOff, true) !== SIG_LOCAL) continue;

    const lNameLen = dv.getUint16(localOff + 26, true);
    const lExtraLen = dv.getUint16(localOff + 28, true);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const raw = u8.subarray(start, start + compSize);

    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = await inflateRaw(raw);
    else continue; /* unsupported method (rare in .docx) */

    files.set(name, data);
  }
  if (!files.size) throw new Error("empty-zip");
  return files;
}
