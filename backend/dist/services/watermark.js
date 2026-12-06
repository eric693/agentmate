"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.watermark = watermark;
exports.watermarkTextOf = watermarkTextOf;
// 照片浮水印：刊登到 591、樂屋網等平台時印上店名，避免被別家盜用。
// 不改動原圖，只在打包下載時產生加了浮水印的副本。
const sharp_1 = __importDefault(require("sharp"));
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const FONT = "'Noto Sans CJK TC','Noto Sans TC','Noto Sans CJK SC',sans-serif";
/** 在照片中央斜印淡淡的大字，右下角印清楚的小字。回傳 JPEG。 */
async function watermark(input, text) {
    const img = (0, sharp_1.default)(input, { failOn: 'none' }).rotate(); // 依 EXIF 轉正
    // 太大的照片先縮到長邊 2560（平台也會再壓縮，這樣檔案小、下載快）
    const resized = await img.resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = resized.info;
    const t = esc(text);
    const big = Math.round(Math.min(w, h) / 9);
    const small = Math.max(14, Math.round(Math.min(w, h) / 28));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-family="${FONT}" font-weight="700"
      font-size="${big}" fill="#ffffff" fill-opacity="0.28" stroke="#000000" stroke-opacity="0.12" stroke-width="${Math.max(1, big / 40)}"
      transform="rotate(-24 ${w / 2} ${h / 2})">${t}</text>
    <text x="${w - small}" y="${h - small}" text-anchor="end" font-family="${FONT}" font-weight="700" font-size="${small}"
      fill="#ffffff" fill-opacity="0.92" stroke="#000000" stroke-opacity="0.45" stroke-width="${Math.max(1, small / 14)}" paint-order="stroke">${t}</text>
  </svg>`;
    return (0, sharp_1.default)(resized.data).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
}
/** 店家的浮水印文字（沒設定就用店名，再沒有就不印） */
function watermarkTextOf(store) {
    if (!store?.watermark)
        return null;
    return (store.watermarkText || store.storeName || '').trim() || null;
}
