"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.smsEnabled = smsEnabled;
exports.mobileOf = mobileOf;
exports.sendSms = sendSms;
// 簡訊發送：使用三竹簡訊（Mitake）HTTP API。
// .env 設定 MITAKE_USERNAME、MITAKE_PASSWORD 後啟用；沒設定時不發送，但仍會記錄在 SmsLog（狀態 DISABLED）。
const app_1 = require("../app");
const MITAKE_URL = process.env.MITAKE_URL ?? 'https://smsapi.mitake.com.tw/api/mtk/SmSend?CharsetURL=UTF-8';
function smsEnabled() {
    return Boolean(process.env.MITAKE_USERNAME && process.env.MITAKE_PASSWORD);
}
/** 只收手機門號：0912-345-678、+886912345678 → 0912345678；不是手機回 null */
function mobileOf(phone) {
    let d = String(phone ?? '').replace(/\D/g, '');
    if (d.startsWith('886'))
        d = `0${d.slice(3)}`;
    return /^09\d{8}$/.test(d) ? d : null;
}
/** 三竹回應的 statuscode：0 預約、1/2 已送達業者、4 已送達手機 = 成功 */
const OK_CODES = new Set(['0', '1', '2', '4']);
/** logBody：寫進 SmsLog 的內容（驗證碼簡訊要遮掉碼，不讓能看簡訊紀錄的人拿到） */
async function sendSms(opts) {
    const phone = mobileOf(opts.phone);
    const body = opts.body.trim().slice(0, 670); // 長簡訊上限 70 字 × 約 9 則，避免誤發超長內容
    const log = (status, extra = {}) => app_1.prisma.smsLog.create({ data: { storeId: opts.storeId, userId: opts.userId ?? null, kind: opts.kind, phone: phone ?? opts.phone, body: opts.logBody ?? body, status, ...extra } });
    if (!phone) {
        await log('FAILED', { error: '不是手機號碼' });
        return { ok: false, error: '不是手機號碼，無法發簡訊' };
    }
    if (!body)
        return { ok: false, error: '簡訊內容是空的' };
    if (!smsEnabled()) {
        await log('DISABLED', { error: '尚未設定簡訊帳號' });
        return { ok: false, error: '系統尚未設定簡訊帳號（三竹簡訊），請聯絡系統管理員' };
    }
    try {
        const form = new URLSearchParams({
            username: process.env.MITAKE_USERNAME, password: process.env.MITAKE_PASSWORD, dstaddr: phone, smbody: body,
        });
        const res = await fetch(MITAKE_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(15000) });
        const text = await res.text();
        const code = /statuscode=(\w)/.exec(text)?.[1] ?? '';
        const msgId = /msgid=([^\s]+)/.exec(text)?.[1];
        if (res.ok && OK_CODES.has(code)) {
            await log('SENT', { msgId });
            return { ok: true };
        }
        const error = /Error=([^\r\n]+)/.exec(text)?.[1] ?? `發送失敗（代碼 ${code || res.status}）`;
        await log('FAILED', { error: error.slice(0, 200) });
        return { ok: false, error };
    }
    catch (e) {
        await log('FAILED', { error: String(e?.message ?? e).slice(0, 200) });
        return { ok: false, error: '簡訊服務連線失敗，請稍後再試' };
    }
}
