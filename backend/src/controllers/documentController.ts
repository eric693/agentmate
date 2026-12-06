// 物件文件：委託書、要約書、不動產說明書、契約…（含個資，不放公開的 uploads，只能登入後下載）
// 另外提供「照片打包下載」給業務上傳到 591、樂屋網等平台用。
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { audit } from '../services/audit';
import { watermark, watermarkTextOf } from '../services/watermark';
import { prisma, UPLOAD_DIR } from '../app';

export const DOC_DIR = path.resolve(__dirname, '../../private/docs');
export const DOC_KINDS = ['委託書', '要約書', '斡旋金收據', '不動產說明書', '買賣契約', '租賃契約', '權狀／謄本', '其他'];
const MIME_EXT: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic',
  'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};
const MAX = 10 * 1024 * 1024;

async function storeListing(req: AuthRequest, id: string) {
  return prisma.listing.findFirst({ where: { id, storeId: req.userId! }, select: { id: true, code: true, title: true, photos: true } });
}

export async function listDocuments(req: AuthRequest, res: Response) {
  const l = await storeListing(req, req.params.id);
  if (!l) {
    res.status(404).json({ error: '找不到物件' });
    return;
  }
  res.json(await prisma.listingDocument.findMany({
    where: { listingId: l.id }, include: { uploadedBy: { select: { name: true } } }, orderBy: { createdAt: 'desc' },
  }));
}

/** 上傳：{ kind, name, data: dataURL, note } */
export async function uploadDocument(req: AuthRequest, res: Response) {
  const l = await storeListing(req, req.params.id);
  if (!l) {
    res.status(404).json({ error: '找不到物件' });
    return;
  }
  const m = /^data:([\w.+/-]+);base64,(.+)$/s.exec(String(req.body.data ?? ''));
  const ext = m && MIME_EXT[m[1]];
  if (!m || !ext) {
    res.status(400).json({ error: '只接受 PDF、Word 或照片檔' });
    return;
  }
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX) {
    res.status(400).json({ error: '檔案太大（上限 10MB）' });
    return;
  }
  const kind = DOC_KINDS.includes(req.body.kind) ? req.body.kind : '其他';
  const file = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  fs.mkdirSync(DOC_DIR, { recursive: true });
  fs.writeFileSync(path.join(DOC_DIR, file), buf);
  const name = String(req.body.name ?? '').trim().slice(0, 120) || `${kind}.${ext}`;
  const doc = await prisma.listingDocument.create({
    data: { storeId: req.userId!, listingId: l.id, kind, name, path: file, size: buf.length, mime: m[1], note: String(req.body.note ?? '').trim() || null, uploadedById: req.authUserId! },
    include: { uploadedBy: { select: { name: true } } },
  });
  await audit(req, 'create', 'document', doc.id, `${l.code} ${doc.kind}`, { 檔名: [null, doc.name] });
  res.status(201).json(doc);
}

export async function updateDocument(req: AuthRequest, res: Response) {
  const d = await prisma.listingDocument.findFirst({ where: { id: req.params.docId, listingId: req.params.id, storeId: req.userId! } });
  if (!d) {
    res.status(404).json({ error: '找不到文件' });
    return;
  }
  res.json(await prisma.listingDocument.update({
    where: { id: d.id },
    data: {
      kind: DOC_KINDS.includes(req.body.kind) ? req.body.kind : undefined,
      name: req.body.name ? String(req.body.name).trim().slice(0, 120) : undefined,
      note: req.body.note === undefined ? undefined : String(req.body.note ?? '').trim() || null,
    },
    include: { uploadedBy: { select: { name: true } } },
  }));
}

export async function downloadDocument(req: AuthRequest, res: Response) {
  const d = await prisma.listingDocument.findFirst({ where: { id: req.params.docId, listingId: req.params.id, storeId: req.userId! } });
  const file = d && path.join(DOC_DIR, path.basename(d.path));
  if (!d || !file || !fs.existsSync(file)) {
    res.status(404).json({ error: '找不到文件' });
    return;
  }
  res.setHeader('Content-Type', d.mime);
  res.setHeader('Content-Disposition', `${req.query.inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.name)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  fs.createReadStream(file).pipe(res);
}

export async function deleteDocument(req: AuthRequest, res: Response) {
  const d = await prisma.listingDocument.findFirst({ where: { id: req.params.docId, listingId: req.params.id, storeId: req.userId! } });
  if (!d) {
    res.status(404).json({ error: '找不到文件' });
    return;
  }
  if (req.role !== 'ADMIN' && d.uploadedById !== req.authUserId) {
    res.status(403).json({ error: '只能刪除自己上傳的文件（或請店長刪除）' });
    return;
  }
  await prisma.listingDocument.delete({ where: { id: d.id } });
  await audit(req, 'delete', 'document', d.id, d.kind, { 檔名: [d.name, null] });
  fs.rmSync(path.join(DOC_DIR, path.basename(d.path)), { force: true });
  res.json({ ok: true });
}

/** 照片打包成 zip（上傳 591、樂屋網用） */
export async function photosZip(req: AuthRequest, res: Response) {
  const l = await storeListing(req, req.params.id);
  if (!l) {
    res.status(404).json({ error: '找不到物件' });
    return;
  }
  // 店家有開浮水印就印上店名（?wm=0 可下載原圖）
  const store = await prisma.user.findUnique({ where: { id: req.userId! }, select: { watermark: true, watermarkText: true, storeName: true } });
  const text = req.query.wm === '0' ? null : watermarkTextOf(store);
  const zip = new AdmZip();
  let i = 0;
  for (const p of l.photos) {
    const file = path.join(UPLOAD_DIR, p.replace(/^\/uploads\//, ''));
    if (!file.startsWith(UPLOAD_DIR) || !fs.existsSync(file)) continue;
    const name = `${l.code}-${String(++i).padStart(2, '0')}`;
    const raw = fs.readFileSync(file);
    if (text) {
      try {
        zip.addFile(`${name}.jpg`, await watermark(raw, text));
        continue;
      } catch { /* 讀不了的格式就放原圖 */ }
    }
    zip.addFile(`${name}${path.extname(file)}`, raw);
  }
  if (!zip.getEntries().length) {
    res.status(400).json({ error: '這個物件還沒有照片' });
    return;
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${l.code}-${l.title}-照片${text ? '（浮水印）' : ''}.zip`)}`);
  res.send(zip.toBuffer());
}
