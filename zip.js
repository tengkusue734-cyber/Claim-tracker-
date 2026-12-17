/* ==========================================================================
   Pembina fail ZIP ringkas — simpan sahaja (store), tiada mampatan.
   Tiada pustaka luar supaya ia tetap jalan tanpa internet.
   Gambar resit (JPEG/PNG) memang sudah dimampat, jadi "store" tak rugi saiz.
   ========================================================================== */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/* Tarikh & masa dalam format DOS yang digunakan fail ZIP */
function dosStamp(date) {
  const d = date || new Date();
  const year = Math.max(1980, d.getFullYear());
  return {
    time: ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31),
    date: (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31)
  };
}

/* Tukar data URL (contoh: "data:image/jpeg;base64,...") kepada bait mentah */
function dataUrlToBytes(dataUrl) {
  const comma = String(dataUrl || "").indexOf(",");
  if (comma === -1) return null;
  const head = dataUrl.slice(0, comma);
  const body = dataUrl.slice(comma + 1);
  if (!/;base64/i.test(head)) return null;
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function dataUrlExt(dataUrl) {
  const match = /^data:image\/([a-z0-9.+-]+)/i.exec(String(dataUrl || ""));
  const type = (match ? match[1] : "jpeg").toLowerCase();
  if (type === "jpeg" || type === "jpg") return "jpg";
  if (type === "svg+xml") return "svg";
  return type.replace(/[^a-z0-9]/g, "") || "jpg";
}

/* files: [{ name, data: Uint8Array }] → Blob ZIP */
function buildZip(files) {
  const encoder = new TextEncoder();
  const stamp = dosStamp();
  const chunks = [];
  const central = [];
  let offset = 0;

  files.forEach(file => {
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const crc = crc32(data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);   // tandatangan
    local.setUint16(4, 20, true);           // versi diperlukan
    local.setUint16(6, 0x0800, true);       // bendera: nama fail UTF-8
    local.setUint16(8, 0, true);            // kaedah: store
    local.setUint16(10, stamp.time, true);
    local.setUint16(12, stamp.date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);           // panjang extra
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);           // versi pembuat
    entry.setUint16(6, 20, true);           // versi diperlukan
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, stamp.time, true);
    entry.setUint16(14, stamp.date, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint16(30, 0, true);           // extra
    entry.setUint16(32, 0, true);           // komen
    entry.setUint16(34, 0, true);           // cakera mula
    entry.setUint16(36, 0, true);           // atribut dalaman
    entry.setUint32(38, 0, true);           // atribut luaran
    entry.setUint32(42, offset, true);      // kedudukan header tempatan
    central.push(new Uint8Array(entry.buffer), nameBytes);

    offset += 30 + nameBytes.length + data.length;
  });

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(4, 0, true);
  end.setUint16(6, 0, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  end.setUint16(20, 0, true);

  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
}
