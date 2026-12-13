"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROPERTY_TYPE_ZH = void 0;
exports.priceText = priceText;
exports.nextListingCode = nextListingCode;
exports.feeLimit = feeLimit;
exports.feeFromRate = feeFromRate;
exports.matchScore = matchScore;
exports.canSeeAllClients = canSeeAllClients;
exports.completenessScore = completenessScore;
exports.phoneKey = phoneKey;
exports.findSamePhone = findSamePhone;
const app_1 = require("../app");
exports.PROPERTY_TYPE_ZH = {
    APARTMENT: '公寓', MANSION: '華廈', BUILDING: '電梯大樓', TOWNHOUSE: '透天', SUITE: '套房',
    STORE: '店面', OFFICE: '辦公', FACTORY: '廠房／倉庫', LAND: '土地', PARKING: '車位',
};
const num = (v) => (v == null ? null : Number(v));
/** 物件價格顯示：售 = 萬，租 = 元／月 */
function priceText(dealType, price) {
    const p = num(price);
    if (p == null)
        return '價格洽詢';
    return dealType === 'SALE' ? `${p.toLocaleString()} 萬` : `${p.toLocaleString()} 元／月`;
}
/** 新物件編號：售 S0001、租 R0001（店內流水號） */
async function nextListingCode(storeId, dealType) {
    const prefix = dealType === 'SALE' ? 'S' : 'R';
    const last = await app_1.prisma.listing.findMany({
        where: { storeId, code: { startsWith: prefix } },
        select: { code: true },
    });
    const max = last.reduce((m, l) => Math.max(m, Number(l.code.slice(1)) || 0), 0);
    return `${prefix}${String(max + 1).padStart(4, '0')}`;
}
// ── 服務費（不動產經紀業報酬計收標準）───────────────────────────
// 買賣：雙方合計不超過成交價 6%；租賃：雙方合計不超過一個半月租金。
function feeLimit(dealType, price) {
    return dealType === 'SALE' ? Math.round(price * 10000 * 0.06) : Math.round(price * 1.5);
}
/** 依費率算服務費（元）。售：價格單位為萬；租：費率以「月租金的 %」計（100% = 一個月） */
function feeFromRate(dealType, price, ratePercent) {
    const base = dealType === 'SALE' ? price * 10000 : price;
    return Math.round((base * ratePercent) / 100);
}
/**
 * 回傳 0-100 分與理由；不符合硬條件（買賣別、縣市、區域、類型、超出預算 15% 以上）回傳 null。
 * 條件沒填就不扣分。
 */
function matchScore(l, c) {
    if (l.dealType !== c.dealType)
        return null;
    if (c.cities.length && !c.cities.includes(l.city))
        return null;
    if (c.districts.length && !c.districts.includes(l.district))
        return null;
    if (c.propertyTypes.length && !c.propertyTypes.includes(l.propertyType))
        return null;
    const reasons = [];
    const warnings = [];
    let score = 40; // 通過硬條件的底分
    if (c.districts.length || c.cities.length)
        reasons.push(`區域符合（${l.district}）`);
    if (c.propertyTypes.length)
        reasons.push(`類型符合（${exports.PROPERTY_TYPE_ZH[l.propertyType] ?? l.propertyType}）`);
    const price = num(l.price);
    const bMin = num(c.budgetMin);
    const bMax = num(c.budgetMax);
    if (price != null && (bMin != null || bMax != null)) {
        if (bMax != null && price > bMax * 1.15)
            return null;
        if ((bMin == null || price >= bMin * 0.85) && (bMax == null || price <= bMax)) {
            score += 25;
            reasons.push('價格在預算內');
        }
        else if (bMax != null && price > bMax) {
            score += 5;
            warnings.push(`超出預算 ${Math.round(((price - bMax) / bMax) * 100)}%（有議價空間可推）`);
        }
        else {
            score += 10;
            warnings.push('低於預算下限');
        }
    }
    else {
        score += 10;
    }
    const ping = num(l.buildingPing) ?? num(l.mainPing);
    const pMin = num(c.pingMin);
    const pMax = num(c.pingMax);
    if (ping != null && (pMin != null || pMax != null)) {
        if ((pMin == null || ping >= pMin * 0.9) && (pMax == null || ping <= pMax * 1.1)) {
            score += 15;
            reasons.push(`坪數符合（${ping} 坪）`);
        }
        else {
            warnings.push(`坪數 ${ping} 坪不在需求範圍`);
        }
    }
    else {
        score += 7;
    }
    if (c.roomsMin != null) {
        if (l.rooms != null && l.rooms >= c.roomsMin) {
            score += 10;
            reasons.push(`${l.rooms} 房`);
        }
        else {
            warnings.push(`房數不足（需 ${c.roomsMin} 房）`);
        }
    }
    else {
        score += 5;
    }
    if (c.needParking) {
        if (l.parking) {
            score += 5;
            reasons.push('有車位');
        }
        else {
            score -= 10;
            warnings.push('沒有車位');
        }
    }
    if (c.maxAge != null && l.builtYear) {
        const age = new Date().getFullYear() - l.builtYear;
        if (age <= c.maxAge) {
            score += 5;
            reasons.push(`屋齡 ${age} 年`);
        }
        else {
            warnings.push(`屋齡 ${age} 年，超過需求 ${c.maxAge} 年`);
        }
    }
    return { score: Math.max(0, Math.min(100, score)), reasons, warnings };
}
/** 業務能不能看全店客戶 */
function canSeeAllClients(role, permissions) {
    return role === 'ADMIN' || Boolean(permissions?.includes('clients_all'));
}
// ── 物件資料完整度（與前端 lib/listingTools.ts 相同規則）──
function completenessScore(l) {
    const land = l.propertyType === 'LAND' || l.propertyType === 'PARKING';
    const checks = [
        [l.photos.length >= 5, 20], [l.price != null, 10], [l.buildingPing != null || (land && l.landPing != null), 10],
        [land || l.rooms != null, 5], [land || !!l.floor, 5], [land || l.builtYear != null, 5],
        [(l.description ?? '').length >= 80, 10], [l.features.length >= 3, 5], [!!l.addressPublic, 5],
        [!!l.ownerId, 5], [!!l.mandateEnd, 10], [(l.documents ?? []).some((d) => d.kind === '委託書'), 10],
    ];
    const total = checks.reduce((t, [, w]) => t + w, 0);
    return Math.round((checks.filter(([ok]) => ok).reduce((t, [, w]) => t + w, 0) / total) * 100);
}
/** 電話比對用：只留數字，+886 開頭換成 0（0912-345-678 與 0912345678 視為同一支） */
function phoneKey(p) {
    let d = String(p ?? '').replace(/\D/g, '');
    if (d.startsWith('886'))
        d = `0${d.slice(3)}`;
    return d;
}
/** 在一群資料裡找同電話的（電話欄位可能有多支：phone、phone2） */
function findSamePhone(rows, phone, fields = ['phone']) {
    const k = phoneKey(phone);
    if (k.length < 6)
        return undefined;
    return rows.find((r) => fields.some((f) => phoneKey(r[f]) === k));
}
