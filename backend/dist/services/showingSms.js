"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.smsShowingConfirm = smsShowingConfirm;
exports.smsShowingRemind = smsShowingRemind;
// 帶看簡訊：預約確認、前一天提醒（店長在「設定」開啟才會自動發）
const app_1 = require("../app");
const smsService_1 = require("./smsService");
const dates_1 = require("../utils/dates");
async function compose(s, kind) {
    const [store, agent] = await Promise.all([
        app_1.prisma.user.findUnique({ where: { id: s.storeId }, select: { storeName: true, name: true, phone: true } }),
        s.agentId ? app_1.prisma.user.findUnique({ where: { id: s.agentId }, select: { name: true, phone: true } }) : null,
    ]);
    const sign = store?.storeName || store?.name || '';
    const place = `${s.listing.city ?? ''}${s.listing.district}${s.listing.addressPublic ? ` ${s.listing.addressPublic}` : ''}`;
    const who = agent ? `${agent.name}${agent.phone ? ` ${agent.phone}` : ''}` : (store?.phone ?? '');
    const head = sign ? `【${sign}】` : '';
    return kind === 'confirm'
        ? `${head}${s.client.name}您好，已為您預約 ${(0, dates_1.fmtTaipei)(s.scheduledAt)} 看屋：${s.listing.title}（${place}）。如需改期請聯絡 ${who}，謝謝！`
        : `${head}${s.client.name}您好，提醒您明天 ${(0, dates_1.fmtTaipei)(s.scheduledAt)} 約看屋：${s.listing.title}（${place}）。如需改期請聯絡 ${who}，謝謝！`;
}
async function smsShowingConfirm(s) {
    const store = await app_1.prisma.user.findUnique({ where: { id: s.storeId }, select: { smsShowingConfirm: true } });
    if (!store?.smsShowingConfirm || s.scheduledAt.getTime() < Date.now())
        return null;
    return (0, smsService_1.sendSms)({ storeId: s.storeId, phone: s.client.phone, body: await compose(s, 'confirm'), kind: 'SHOWING_CONFIRM' });
}
async function smsShowingRemind(s) {
    return (0, smsService_1.sendSms)({ storeId: s.storeId, phone: s.client.phone, body: await compose(s, 'remind'), kind: 'SHOWING_REMIND' });
}
