"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.mandateSignConfig = mandateSignConfig;
exports.listMandateSigns = listMandateSigns;
exports.createMandateSign = createMandateSign;
exports.cancelMandateSign = cancelMandateSign;
exports.getMandateByToken = getMandateByToken;
exports.sendMandateOtp = sendMandateOtp;
exports.verifyMandateOtp = verifyMandateOtp;
exports.signMandateByToken = signMandateByToken;
exports.mandatePdfByToken = mandatePdfByToken;
// 委託書線上簽署：業務產生連結（LINE 傳給屋主）→ 屋主手機開啟、確認條款、手寫簽名 → 自動產生 PDF 存入物件「文件」
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const app_1 = require("../app");
const audit_1 = require("../services/audit");
const lineService_1 = require("../services/lineService");
const mandatePdf_1 = require("../services/mandatePdf");
const documentController_1 = require("./documentController");
const dates_1 = require("../utils/dates");
const smsService_1 = require("../services/smsService");
const automation_1 = require("../services/automation");
// ── 簡訊驗證與審閱期設定 ──
const OTP_TTL_MS = 10 * 60 * 1000; // 驗證碼 10 分鐘有效
const OTP_RESEND_MS = 60 * 1000; // 60 秒後才能重寄
const OTP_MAX_SENDS = 5; // 每份最多寄 5 次
const OTP_MAX_ATTEMPTS = 5; // 每組碼最多輸入錯 5 次
const OTP_VALID_MS = 30 * 60 * 1000; // 驗證通過後 30 分鐘內要完成簽署
const REVIEW_MS = 3 * dates_1.DAY_MS; // 定型化契約審閱期 3 日
const maskPhone = (p) => (p ? p.replace(/^(\d{4})\d+(\d{3})$/, '$1***$2') : null);
const otpHashOf = (token, code) => crypto_1.default.createHash('sha256').update(`${token}:${code}`).digest('hex');
const clientIp = (req) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
const EVENT_ZH = {
    created: '業務建立簽署連結', viewed: '委託人首次開啟', otp_sent: '寄出簡訊驗證碼', otp_failed: '驗證碼輸入錯誤',
    otp_verified: '簡訊驗證成功', signed: '委託人完成簽署',
};
/** 簽署歷程（寫入 PDF 作為舉證紀錄） */
async function addEvent(id, ev, at = new Date()) {
    const cur = await app_1.prisma.mandateSign.findUnique({ where: { id }, select: { events: true } });
    const list = Array.isArray(cur?.events) ? cur.events : [];
    await app_1.prisma.mandateSign.update({ where: { id }, data: { events: [...list, { ...ev, at: at.toISOString() }].slice(-100) } });
}
function mandateSignConfig(_req, res) {
    res.json({ smsEnabled: (0, smsService_1.smsEnabled)() });
}
const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null);
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
async function storeListing(req) {
    return app_1.prisma.listing.findFirst({
        where: { id: req.params.id, storeId: req.userId },
        include: { owner: true, agent: { select: { id: true, name: true, phone: true } } },
    });
}
async function listMandateSigns(req, res) {
    const l = await storeListing(req);
    if (!l) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    const rows = await app_1.prisma.mandateSign.findMany({
        where: { listingId: l.id }, orderBy: { createdAt: 'desc' },
        include: { createdBy: { select: { name: true } } },
    });
    res.json(rows.map(({ otpHash, ...r }) => r));
}
/** 建立簽署連結：條件預設帶物件上的委託資料，可在送出前修改 */
async function createMandateSign(req, res) {
    const l = await storeListing(req);
    if (!l) {
        res.status(404).json({ error: '找不到物件' });
        return;
    }
    const b = req.body ?? {};
    const ownerName = String(b.ownerName ?? l.owner?.name ?? '').trim();
    const start = ymd(b.start), end = ymd(b.end);
    if (!ownerName) {
        res.status(400).json({ error: '請填寫委託人（屋主）姓名' });
        return;
    }
    if (!start || !end || end <= start) {
        res.status(400).json({ error: '請填寫正確的委託期間（結束日要晚於開始日）' });
        return;
    }
    // 簡訊驗證：預設要；不用時要寫原因（會印在委託書上）
    const requireOtp = b.requireOtp !== false;
    const otpSkipReason = requireOtp ? null : String(b.otpSkipReason ?? '').trim().slice(0, 200);
    const ownerMobile = (0, smsService_1.mobileOf)(String(b.ownerPhone ?? l.owner?.phone ?? ''));
    if (requireOtp && !(0, smsService_1.smsEnabled)()) {
        res.status(400).json({ error: '系統尚未設定簡訊帳號，無法使用簡訊驗證；請聯絡店長設定，或取消勾選簡訊驗證並填寫原因' });
        return;
    }
    if (requireOtp && !ownerMobile) {
        res.status(400).json({ error: '簡訊驗證需要屋主的手機號碼（09 開頭）' });
        return;
    }
    if (!requireOtp && !otpSkipReason) {
        res.status(400).json({ error: '不使用簡訊驗證時，請填寫原因（例：屋主無台灣手機）' });
        return;
    }
    const store = await app_1.prisma.user.findUnique({ where: { id: req.userId }, select: { storeName: true, name: true } });
    const agent = l.agent ?? (await app_1.prisma.user.findUnique({ where: { id: req.authUserId }, select: { id: true, name: true, phone: true } }));
    const terms = {
        dealType: l.dealType, mandateType: b.mandateType === 'GENERAL' ? 'GENERAL' : 'EXCLUSIVE', start, end,
        price: num(b.price) ?? (l.price == null ? null : Number(l.price)),
        feeRate: num(b.feeRate) ?? (l.sellerFeeRate == null ? null : Number(l.sellerFeeRate)),
        listingCode: l.code, title: l.title, address: l.address, community: l.community, propertyType: l.propertyType,
        buildingPing: l.buildingPing == null ? null : Number(l.buildingPing), landPing: l.landPing == null ? null : Number(l.landPing),
        parking: l.parking, ownerName, ownerPhone: (requireOtp ? ownerMobile : null) ?? (String(b.ownerPhone ?? l.owner?.phone ?? '').trim() || null),
        storeName: store?.storeName || store?.name || '本公司', agentName: agent?.name ?? '', agentPhone: agent?.phone ?? null,
        extra: String(b.extra ?? '').trim().slice(0, 1000) || null,
    };
    // 同一物件只留一張待簽的，舊的自動取消
    await app_1.prisma.mandateSign.updateMany({ where: { listingId: l.id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
    const s = await app_1.prisma.mandateSign.create({
        data: {
            storeId: req.userId, listingId: l.id, token: crypto_1.default.randomBytes(18).toString('base64url'), terms: terms,
            ownerName, ownerPhone: terms.ownerPhone, createdById: req.authUserId, expiresAt: new Date(Date.now() + 14 * dates_1.DAY_MS),
            requireOtp, otpSkipReason,
            events: [{ at: new Date().toISOString(), type: 'created', note: `${agent?.name ?? ''}${requireOtp ? `；簡訊驗證 ${maskPhone(terms.ownerPhone)}` : `；不使用簡訊驗證：${otpSkipReason}`}` }],
        },
        include: { createdBy: { select: { name: true } } },
    });
    await (0, audit_1.audit)(req, 'create', 'mandate', l.id, `${l.code} ${l.title}`, {
        委託人: [null, ownerName], 委託種類: [null, mandatePdf_1.MANDATE_TYPE_ZH[terms.mandateType]], 委託期間: [null, `${start}～${end}`],
        簡訊驗證: [null, requireOtp ? `要（${maskPhone(terms.ownerPhone)}）` : `不用：${otpSkipReason}`],
    });
    res.status(201).json(s);
}
async function cancelMandateSign(req, res) {
    const s = await app_1.prisma.mandateSign.findFirst({ where: { id: req.params.sid, listingId: req.params.id, storeId: req.userId } });
    if (!s || s.status !== 'PENDING') {
        res.status(404).json({ error: '找不到待簽的委託書' });
        return;
    }
    await app_1.prisma.mandateSign.update({ where: { id: s.id }, data: { status: 'CANCELLED' } });
    res.json({ ok: true });
}
// ── 屋主簽署（公開，不需登入）──
async function byToken(token) {
    const s = await app_1.prisma.mandateSign.findUnique({ where: { token } });
    if (!s)
        return { error: '找不到這份委託書，請向業務確認連結是否正確', status: 404 };
    if (s.status === 'CANCELLED')
        return { error: '這份委託書已取消，請向業務索取新的連結', status: 410 };
    if (s.status === 'PENDING' && s.expiresAt < new Date())
        return { error: '簽署連結已過期，請向業務索取新的連結', status: 410 };
    return { s };
}
async function getMandateByToken(req, res) {
    const r = await byToken(req.params.token);
    if (!r.s) {
        res.status(r.status).json({ error: r.error });
        return;
    }
    let s = r.s;
    // 第一次開啟：記錄時間（審閱期起算）
    if (s.status === 'PENDING' && !s.firstViewedAt) {
        const now = new Date();
        const n = await app_1.prisma.mandateSign.updateMany({ where: { id: s.id, firstViewedAt: null }, data: { firstViewedAt: now } });
        if (n.count) {
            await addEvent(s.id, { type: 'viewed', ip: clientIp(req) }, now);
            s = { ...s, firstViewedAt: now };
        }
    }
    const t = s.terms;
    const now = Date.now();
    res.json({
        status: s.status, signedAt: s.signedAt, signerName: s.signerName, expiresAt: s.expiresAt,
        requireOtp: s.requireOtp, otpPhone: maskPhone(t.ownerPhone),
        otpVerified: Boolean(s.otpVerifiedAt && now - s.otpVerifiedAt.getTime() < OTP_VALID_MS),
        otpResendIn: s.otpSentAt ? Math.max(0, Math.ceil((s.otpSentAt.getTime() + OTP_RESEND_MS - now) / 1000)) : 0,
        otpSendsLeft: Math.max(0, OTP_MAX_SENDS - s.otpSendCount),
        firstViewedAt: s.firstViewedAt, reviewUntil: s.firstViewedAt ? new Date(s.firstViewedAt.getTime() + REVIEW_MS) : null,
        pdfHash: s.status === 'SIGNED' ? s.pdfHash : null,
        terms: { ...t, ownerPhone: maskPhone(t.ownerPhone) },
        title: t.dealType === 'SALE' ? '不動產委託銷售契約書' : '不動產委託出租契約書',
        mandateTypeZh: mandatePdf_1.MANDATE_TYPE_ZH[t.mandateType], priceZh: (0, mandatePdf_1.priceZh)(t), feeZh: (0, mandatePdf_1.feeZh)(t),
        clauses: (0, mandatePdf_1.mandateClauses)(t),
    });
}
/** 寄簡訊驗證碼到業務建立時填的手機（簽署頁不能改號碼） */
async function sendMandateOtp(req, res) {
    const r = await byToken(req.params.token);
    if (!r.s) {
        res.status(r.status).json({ error: r.error });
        return;
    }
    const s = r.s;
    const t = s.terms;
    if (s.status !== 'PENDING' || !s.requireOtp) {
        res.status(409).json({ error: '這份委託書不需要簡訊驗證' });
        return;
    }
    const phone = (0, smsService_1.mobileOf)(t.ownerPhone);
    if (!phone) {
        res.status(400).json({ error: '委託書上的手機號碼有誤，請聯絡承辦業務' });
        return;
    }
    if (s.otpSendCount >= OTP_MAX_SENDS) {
        res.status(429).json({ error: '驗證碼寄送次數已達上限，請聯絡承辦業務重新產生連結' });
        return;
    }
    if (s.otpSentAt && Date.now() - s.otpSentAt.getTime() < OTP_RESEND_MS) {
        res.status(429).json({ error: '驗證碼剛寄出，請稍候一分鐘再重寄' });
        return;
    }
    const code = String(crypto_1.default.randomInt(0, 1000000)).padStart(6, '0');
    const now = new Date();
    // 先記錄寄送（同時檢查沒有被別的請求搶先），再發簡訊
    const n = await app_1.prisma.mandateSign.updateMany({
        where: { id: s.id, otpSendCount: s.otpSendCount },
        data: { otpHash: otpHashOf(s.token, code), otpExpiresAt: new Date(now.getTime() + OTP_TTL_MS), otpSentAt: now, otpSendCount: { increment: 1 }, otpAttempts: 0 },
    });
    if (!n.count) {
        res.status(429).json({ error: '驗證碼剛寄出，請稍候一分鐘再重寄' });
        return;
    }
    const body = `【${t.storeName}】委託書簽署驗證碼：${code}，10 分鐘內有效。請勿將驗證碼告訴任何人（包含業務人員）。`;
    const sent = await (0, smsService_1.sendSms)({ storeId: s.storeId, phone, body, kind: 'MANDATE_OTP', logBody: body.replace(code, '******') });
    if (!sent.ok) {
        await app_1.prisma.mandateSign.update({ where: { id: s.id }, data: { otpHash: null, otpSentAt: null, otpSendCount: { decrement: 1 } } });
        res.status(502).json({ error: sent.error ?? '簡訊寄送失敗，請稍後再試' });
        return;
    }
    await addEvent(s.id, { type: 'otp_sent', ip: clientIp(req), note: maskPhone(phone) ?? undefined }, now);
    res.json({ ok: true, phone: maskPhone(phone), resendIn: OTP_RESEND_MS / 1000, sendsLeft: OTP_MAX_SENDS - s.otpSendCount - 1 });
}
async function verifyMandateOtp(req, res) {
    const r = await byToken(req.params.token);
    if (!r.s) {
        res.status(r.status).json({ error: r.error });
        return;
    }
    const s = r.s;
    const code = String(req.body?.code ?? '').replace(/\D/g, '');
    if (s.status !== 'PENDING' || !s.requireOtp) {
        res.status(409).json({ error: '這份委託書不需要簡訊驗證' });
        return;
    }
    if (!s.otpHash || !s.otpExpiresAt) {
        res.status(400).json({ error: '請先按「寄送驗證碼」' });
        return;
    }
    if (s.otpExpiresAt < new Date()) {
        res.status(400).json({ error: '驗證碼已過期，請重新寄送' });
        return;
    }
    if (s.otpAttempts >= OTP_MAX_ATTEMPTS) {
        res.status(429).json({ error: '輸入錯誤太多次，請重新寄送驗證碼' });
        return;
    }
    const ok = code.length === 6 && crypto_1.default.timingSafeEqual(Buffer.from(otpHashOf(s.token, code)), Buffer.from(s.otpHash));
    if (!ok) {
        const left = OTP_MAX_ATTEMPTS - s.otpAttempts - 1;
        // 錯太多次就作廢這組碼
        await app_1.prisma.mandateSign.update({ where: { id: s.id }, data: { otpAttempts: { increment: 1 }, ...(left <= 0 ? { otpHash: null } : {}) } });
        await addEvent(s.id, { type: 'otp_failed', ip: clientIp(req) });
        res.status(400).json({ error: left > 0 ? `驗證碼不正確，還可以再試 ${left} 次` : '輸入錯誤太多次，請重新寄送驗證碼' });
        return;
    }
    const now = new Date();
    await app_1.prisma.mandateSign.update({ where: { id: s.id }, data: { otpVerifiedAt: now, otpHash: null } });
    await addEvent(s.id, { type: 'otp_verified', ip: clientIp(req), note: maskPhone(s.terms.ownerPhone) ?? undefined }, now);
    res.json({ ok: true });
}
const ID_RE = /^[A-Z][12489]\d{8}$/; // 本國人與新式居留證
async function signMandateByToken(req, res) {
    const r = await byToken(req.params.token);
    if (!r.s) {
        res.status(r.status).json({ error: r.error });
        return;
    }
    const s = r.s;
    if (s.status === 'SIGNED') {
        res.status(409).json({ error: '這份委託書已經簽署完成' });
        return;
    }
    const signerName = String(req.body.signerName ?? '').trim().slice(0, 40);
    const idNo = String(req.body.idNo ?? '').trim().toUpperCase();
    const m = /^data:image\/png;base64,(.+)$/.exec(String(req.body.signature ?? ''));
    if (!req.body.agreed) {
        res.status(400).json({ error: '請先勾選「我已閱讀並同意以上條款」' });
        return;
    }
    if (!signerName) {
        res.status(400).json({ error: '請填寫您的姓名' });
        return;
    }
    if (idNo && !ID_RE.test(idNo)) {
        res.status(400).json({ error: '身分證字號格式不正確' });
        return;
    }
    if (s.requireOtp && !(s.otpVerifiedAt && Date.now() - s.otpVerifiedAt.getTime() < OTP_VALID_MS)) {
        res.status(403).json({ error: '請先完成簡訊驗證（驗證後 30 分鐘內要完成簽署）', needOtp: true });
        return;
    }
    // 審閱期：首次開啟未滿三日要勾選自願提前簽署
    const viewedAt = s.firstViewedAt ?? s.createdAt;
    const early = Date.now() - viewedAt.getTime() < REVIEW_MS;
    if (early && !req.body.reviewWaived) {
        res.status(400).json({ error: '尚未滿三日審閱期：請勾選「已充分審閱，自願於審閱期滿前簽署」，或於審閱期滿後再簽署' });
        return;
    }
    const image = m ? Buffer.from(m[1], 'base64') : null;
    if (!image || image.length < 800 || image.length > 2 * 1024 * 1024) {
        res.status(400).json({ error: '請在簽名框內簽名' });
        return;
    }
    // 先佔住（避免連按兩次產生兩份）
    const lock = await app_1.prisma.mandateSign.updateMany({ where: { id: s.id, status: 'PENDING' }, data: { status: 'SIGNING' } });
    if (!lock.count) {
        res.status(409).json({ error: '這份委託書已經簽署完成' });
        return;
    }
    try {
        const t = s.terms;
        const signedAt = new Date();
        const ip = clientIp(req);
        const ua = String(req.headers['user-agent'] ?? '');
        const masked = idNo ? `${idNo.slice(0, 3)}****${idNo.slice(-3)}` : null;
        const hash = crypto_1.default.createHash('sha256').update(JSON.stringify(t)).digest('hex');
        const events = [...(Array.isArray(s.events) ? s.events : []), { at: signedAt.toISOString(), type: 'signed', ip }];
        const pdf = await (0, mandatePdf_1.buildMandatePdf)(t, {
            signerName, signerIdNo: masked, signedAt, ip, ua, image, hash,
            otp: s.requireOtp ? { phone: maskPhone(t.ownerPhone) ?? '', verifiedAt: s.otpVerifiedAt } : null,
            otpSkipReason: s.otpSkipReason, viewedAt, reviewWaived: early,
            events: events.map((e) => ({ at: new Date(e.at), label: EVENT_ZH[e.type] ?? e.type, ip: e.ip, note: e.note })),
        });
        const pdfHash = crypto_1.default.createHash('sha256').update(pdf).digest('hex');
        const file = `${Date.now()}-${crypto_1.default.randomBytes(8).toString('hex')}.pdf`;
        fs_1.default.mkdirSync(documentController_1.DOC_DIR, { recursive: true });
        fs_1.default.writeFileSync(path_1.default.join(documentController_1.DOC_DIR, file), pdf);
        const listing = await app_1.prisma.listing.findUnique({ where: { id: s.listingId } });
        const doc = await app_1.prisma.listingDocument.create({
            data: {
                storeId: s.storeId, listingId: s.listingId, kind: '委託書', name: `委託書-${t.listingCode}-${signerName}-線上簽署.pdf`,
                path: file, size: pdf.length, mime: 'application/pdf',
                note: `屋主線上簽署（${mandatePdf_1.MANDATE_TYPE_ZH[t.mandateType]} ${t.start}～${t.end}）${s.requireOtp ? `・簡訊驗證 ${maskPhone(t.ownerPhone)}` : '・未簡訊驗證'}・SHA-256 ${pdfHash.slice(0, 16)}…`,
                uploadedById: s.createdById,
            },
        });
        await app_1.prisma.mandateSign.update({
            where: { id: s.id },
            data: {
                status: 'SIGNED', signerName, signerIdNo: masked, signedAt, signIp: ip, signUa: ua.slice(0, 300), documentId: doc.id,
                pdfHash, reviewWaived: early, events: events,
            },
        });
        // 物件的委託資料同步成簽好的條件；開發中的物件轉為銷售中
        if (listing) {
            await app_1.prisma.listing.update({
                where: { id: listing.id },
                data: {
                    mandateType: t.mandateType, mandateStart: new Date(`${t.start}T00:00:00+08:00`), mandateEnd: new Date(`${t.end}T23:59:59+08:00`),
                    ...(t.price != null ? { price: t.price } : {}), ...(t.feeRate != null ? { sellerFeeRate: t.feeRate } : {}),
                    // 開發中、或委託到期後重新簽約 → 回到銷售中
                    ...(listing.status === 'DEVELOPING' || listing.status === 'EXPIRED' ? { status: 'ACTIVE' } : {}),
                },
            });
            if (t.price != null && listing.price != null && Number(listing.price) !== t.price) {
                await app_1.prisma.priceLog.create({ data: { listingId: listing.id, oldPrice: listing.price, newPrice: t.price, byName: `${signerName}（屋主線上簽署）` } }).catch(() => { });
            }
        }
        await app_1.prisma.auditLog.create({
            data: {
                storeId: s.storeId, userId: null, userName: `${signerName}（屋主）`, action: 'sign', entity: 'mandate', entityId: s.listingId,
                label: `${t.listingCode} ${t.title}`, changes: {
                    委託種類: [null, mandatePdf_1.MANDATE_TYPE_ZH[t.mandateType]], 委託期間: [null, `${t.start}～${t.end}`], 簽署人: [null, signerName],
                    身分驗證: [null, s.requireOtp ? `簡訊 ${maskPhone(t.ownerPhone)}` : `未簡訊驗證（${s.otpSkipReason ?? ''}）`],
                    ...(early ? { 審閱期: [null, '自願提前簽署'] } : {}),
                    ...(t.price != null && listing && Number(listing.price ?? NaN) !== t.price ? { 價格: [listing.price == null ? null : Number(listing.price), t.price] } : {}),
                    ...(listing?.status === 'DEVELOPING' ? { 狀態: ['開發中', '銷售中'] } : listing?.status === 'EXPIRED' ? { 狀態: ['委託到期', '銷售中'] } : {}),
                },
            },
        }).catch(() => { });
        if (listing && (listing.status === 'DEVELOPING' || listing.status === 'EXPIRED'))
            (0, automation_1.notifyListingMatches)(listing.id).catch(() => { });
        (0, lineService_1.sendAgentOrStore)(listing?.agentId, s.storeId, `✍️ 屋主 ${signerName} 已線上簽署委託書\n${t.listingCode} ${t.title}\n${mandatePdf_1.MANDATE_TYPE_ZH[t.mandateType]}：${t.start}～${t.end}\n已自動存到物件的「文件」。`).catch(() => { });
        res.json({ ok: true, signedAt, today: (0, dates_1.taipeiYMD)(signedAt) });
    }
    catch (e) {
        await app_1.prisma.mandateSign.update({ where: { id: s.id }, data: { status: 'PENDING' } });
        throw e;
    }
}
/** 屋主簽完可以下載自己的副本 */
async function mandatePdfByToken(req, res) {
    const s = await app_1.prisma.mandateSign.findUnique({ where: { token: req.params.token } });
    const d = s?.status === 'SIGNED' && s.documentId ? await app_1.prisma.listingDocument.findUnique({ where: { id: s.documentId } }) : null;
    const file = d && path_1.default.join(documentController_1.DOC_DIR, path_1.default.basename(d.path));
    if (!d || !file || !fs_1.default.existsSync(file)) {
        res.status(404).json({ error: '找不到文件' });
        return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(d.name)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    fs_1.default.createReadStream(file).pipe(res);
}
