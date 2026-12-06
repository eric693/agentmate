// 每晚清掉沒被任何資料用到的檔案：
//   uploads/listings：表單上傳後取消、物件刪除、照片被移除後留下的照片
//   private/docs：文件紀錄已刪除但檔案還在的
// 只刪 24 小時前的檔案（正在填表單、剛上傳還沒按儲存的照片不會被刪）；示範照片資料夾 demo/ 不動。
import fs from 'fs';
import path from 'path';
import type { PrismaClient } from '@prisma/client';

// 不 import app（才能單獨執行測試），路徑與 app.ts / documentController.ts 相同
const UPLOAD_DIR = path.resolve(__dirname, '../../uploads');
const DOC_DIR = path.resolve(__dirname, '../../private/docs');

const GRACE_MS = 24 * 3600 * 1000;

function oldFiles(dir: string, now: number) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.join(dir, e.name))
    .filter((f) => now - fs.statSync(f).mtimeMs > GRACE_MS);
}

export async function cleanupOrphanFiles(prisma: PrismaClient, now = Date.now(), dryRun = false) {
  const listings = await prisma.listing.findMany({ select: { photos: true } });
  const used = new Set(listings.flatMap((l) => l.photos).map((p) => path.join(UPLOAD_DIR, p.replace(/^\/uploads\//, ''))));
  const docs = new Set((await prisma.listingDocument.findMany({ select: { path: true } })).map((d) => path.join(DOC_DIR, path.basename(d.path))));

  const photoOrphans = oldFiles(path.join(UPLOAD_DIR, 'listings'), now).filter((f) => !used.has(f));
  const docOrphans = oldFiles(DOC_DIR, now).filter((f) => !docs.has(f));
  let bytes = 0;
  for (const f of [...photoOrphans, ...docOrphans]) {
    bytes += fs.statSync(f).size;
    if (!dryRun) fs.rmSync(f, { force: true });
  }
  const r = { photos: photoOrphans.length, docs: docOrphans.length, mb: +(bytes / 1048576).toFixed(1), dryRun };
  if (r.photos || r.docs) console.log('[cleanup]', JSON.stringify(r));
  return r;
}
