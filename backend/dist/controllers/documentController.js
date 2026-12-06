"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOC_KINDS = exports.DOC_DIR = void 0;
exports.listDocuments = listDocuments;
exports.uploadDocument = uploadDocument;
exports.updateDocument = updateDocument;
exports.downloadDocument = downloadDocument;
exports.deleteDocument = deleteDocument;
exports.photosZip = photosZip;
// 物件文件：委託書、要約書、不動產說明書、契約…（含個資，不放公開的 uploads，只能登入後下載）
// 另外提供「照片打包下載」給業務上傳到 591、樂屋網等平台用。
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const adm_zip_1 = __importDefault(require("adm-zip"));
const audit_1 = require("../services/audit");
const watermark_1 = require("../services/watermark");
const app_1 = require("../app");
exports.DOC_DIR = path_1.default.resolve(__dirname, '../../private/docs');
exports.DOC_KINDS = ['委託書', '要約書', '斡旋金收據', '不動產說明書', '買賣契約', '租賃契約', '權狀／謄本', '其他'];
const MIME_EXT = {
    'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic',
    'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};
const MAX = 10 * 1024 * 1024;
async function storeListing(req, id) {
    return app_1.prisma.listing.findFirst({ where: { id, storeId: req.userId }, select: { id: true, code: true, title: true, photos: true } });
}
async function listDocuments(req, res) {
    const l = await storeListing(req, req.params.id);
    if (!l) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    res.json(await app_1.prisma.listingDocument.findMany({
        where: { listingId: l.id }, include: { uploadedBy: { select: { name: true } } }, orderBy: { createdAt: 'desc' },
    }));
}
/** 上傳：{ kind, name, data: dataURL, note } */
async function uploadDocument(req, res) {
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
    const kind = exports.DOC_KINDS.includes(req.body.kind) ? req.body.kind : '其他';
    const file = `${Date.now()}-${crypto_1.default.randomBytes(8).toString('hex')}.${ext}`;
    fs_1.default.mkdirSync(exports.DOC_DIR, { recursive: true });
    fs_1.default.writeFileSync(path_1.default.join(exports.DOC_DIR, file), buf);
    const name = String(req.body.name ?? '').trim().slice(0, 120) || `${kind}.${ext}`;
    const doc = await app_1.prisma.listingDocument.create({
        data: { storeId: req.userId, listingId: l.id, kind, name, path: file, size: buf.length, mime: m[1], note: String(req.body.note ?? '').trim() || null, uploadedById: req.authUserId },
        include: { uploadedBy: { select: { name: true } } },
    });
    await (0, audit_1.audit)(req, 'create', 'document', doc.id, `${l.code} ${doc.kind}`, { 檔名: [null, doc.name] });
    res.status(201).json(doc);
}
async function updateDocument(req, res) {
    const d = await app_1.prisma.listingDocument.findFirst({ where: { id: req.params.docId, listingId: req.params.id, storeId: req.userId } });
    if (!d) {
        res.status(404).json({ error: '找不到文件' });
        return;
    }
    res.json(await app_1.prisma.listingDocument.update({
        where: { id: d.id },
        data: {
            kind: exports.DOC_KINDS.includes(req.body.kind) ? req.body.kind : undefined,
            name: req.body.name ? String(req.body.name).trim().slice(0, 120) : undefined,
            note: req.body.note === undefined ? undefined : String(req.body.note ?? '').trim() || null,
        },
        include: { uploadedBy: { select: { name: true } } },
    }));
}
async function downloadDocument(req, res) {
    const d = await app_1.prisma.listingDocument.findFirst({ where: { id: req.params.docId, listingId: req.params.id, storeId: req.userId } });
    const file = d && path_1.default.join(exports.DOC_DIR, path_1.default.basename(d.path));
    if (!d || !file || !fs_1.default.existsSync(file)) {
        res.status(404).json({ error: '找不到文件' });
        return;
    }
    res.setHeader('Content-Type', d.mime);
    res.setHeader('Content-Disposition', `${req.query.inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.name)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    fs_1.default.createReadStream(file).pipe(res);
}
async function deleteDocument(req, res) {
    const d = await app_1.prisma.listingDocument.findFirst({ where: { id: req.params.docId, listingId: req.params.id, storeId: req.userId } });
    if (!d) {
        res.status(404).json({ error: '找不到文件' });
        return;
    }
    if (req.role !== 'ADMIN' && d.uploadedById !== req.authUserId) {
        res.status(403).json({ error: '只能刪除自己上傳的文件（或請店長刪除）' });
        return;
    }
    await app_1.prisma.listingDocument.delete({ where: { id: d.id } });
    await (0, audit_1.audit)(req, 'delete', 'document', d.id, d.kind, { 檔名: [d.name, null] });
    fs_1.default.rmSync(path_1.default.join(exports.DOC_DIR, path_1.default.basename(d.path)), { force: true });
    res.json({ ok: true });
}
/** 照片打包成 zip（上傳 591、樂屋網用） */
async function photosZip(req, res) {
    const l = await storeListing(req, req.params.id);
    if (!l) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    // 店家有開浮水印就印上店名（?wm=0 可下載原圖）
    const store = await app_1.prisma.user.findUnique({ where: { id: req.userId }, select: { watermark: true, watermarkText: true, storeName: true } });
    const text = req.query.wm === '0' ? null : (0, watermark_1.watermarkTextOf)(store);
    const zip = new adm_zip_1.default();
    let i = 0;
    for (const p of l.photos) {
        const file = path_1.default.join(app_1.UPLOAD_DIR, p.replace(/^\/uploads\//, ''));
        if (!file.startsWith(app_1.UPLOAD_DIR) || !fs_1.default.existsSync(file))
            continue;
        const name = `${l.code}-${String(++i).padStart(2, '0')}`;
        const raw = fs_1.default.readFileSync(file);
        if (text) {
            try {
                zip.addFile(`${name}.jpg`, await (0, watermark_1.watermark)(raw, text));
                continue;
            }
            catch { /* 讀不了的格式就放原圖 */ }
        }
        zip.addFile(`${name}${path_1.default.extname(file)}`, raw);
    }
    if (!zip.getEntries().length) {
        res.status(400).json({ error: '這個物件還沒有照片' });
        return;
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${l.code}-${l.title}-照片${text ? '（浮水印）' : ''}.zip`)}`);
    res.send(zip.toBuffer());
}
