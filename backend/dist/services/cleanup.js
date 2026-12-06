"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleanupOrphanFiles = cleanupOrphanFiles;
// 每晚清掉沒被任何資料用到的檔案：
//   uploads/listings：表單上傳後取消、物件刪除、照片被移除後留下的照片
//   private/docs：文件紀錄已刪除但檔案還在的
// 只刪 24 小時前的檔案（正在填表單、剛上傳還沒按儲存的照片不會被刪）；示範照片資料夾 demo/ 不動。
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
// 不 import app（才能單獨執行測試），路徑與 app.ts / documentController.ts 相同
const UPLOAD_DIR = path_1.default.resolve(__dirname, '../../uploads');
const DOC_DIR = path_1.default.resolve(__dirname, '../../private/docs');
const GRACE_MS = 24 * 3600 * 1000;
function oldFiles(dir, now) {
    if (!fs_1.default.existsSync(dir))
        return [];
    return fs_1.default.readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => path_1.default.join(dir, e.name))
        .filter((f) => now - fs_1.default.statSync(f).mtimeMs > GRACE_MS);
}
async function cleanupOrphanFiles(prisma, now = Date.now(), dryRun = false) {
    const listings = await prisma.listing.findMany({ select: { photos: true } });
    const used = new Set(listings.flatMap((l) => l.photos).map((p) => path_1.default.join(UPLOAD_DIR, p.replace(/^\/uploads\//, ''))));
    const docs = new Set((await prisma.listingDocument.findMany({ select: { path: true } })).map((d) => path_1.default.join(DOC_DIR, path_1.default.basename(d.path))));
    const photoOrphans = oldFiles(path_1.default.join(UPLOAD_DIR, 'listings'), now).filter((f) => !used.has(f));
    const docOrphans = oldFiles(DOC_DIR, now).filter((f) => !docs.has(f));
    let bytes = 0;
    for (const f of [...photoOrphans, ...docOrphans]) {
        bytes += fs_1.default.statSync(f).size;
        if (!dryRun)
            fs_1.default.rmSync(f, { force: true });
    }
    const r = { photos: photoOrphans.length, docs: docOrphans.length, mb: +(bytes / 1048576).toFixed(1), dryRun };
    if (r.photos || r.docs)
        console.log('[cleanup]', JSON.stringify(r));
    return r;
}
