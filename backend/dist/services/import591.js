"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Import591Error = void 0;
exports.parse591Url = parse591Url;
exports.textLines = textLines;
exports.fetch591 = fetch591;
exports.download591Photos = download591Photos;
// 貼 591 網址 → 讀取該頁公開資料，帶入開發／物件表單。
// 591 沒有開放 API：這裡只讀業務一次貼上的單一頁面（不批次、不排程掃描）。
// 只讀頁面上的 JSON-LD（schema.org 結構化資料）與伺服器輸出的文字，不執行頁面上的程式。
// 591 改版時可能讀不到某些欄位：讀不到的欄位留空，由業務手動補。
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
// 不 import app（才能單獨測試），路徑與 app.ts 相同
const UPLOAD_DIR = path_1.default.resolve(__dirname, '../../uploads');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PAGE_MAX = 3 * 1024 * 1024;
const PHOTO_MAX = 8 * 1024 * 1024;
class Import591Error extends Error {
}
exports.Import591Error = Import591Error;
/** 從網址（或直接輸入的 R/S 編號）判斷是租屋還是售屋，取出物件編號 */
function parse591Url(input) {
    const s = input.trim();
    const code = /^([RS])(\d{5,10})$/i.exec(s);
    if (code)
        return canonical(code[1].toUpperCase() === 'R' ? 'rent' : 'sale', code[2]);
    let u;
    try {
        u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    }
    catch {
        return null;
    }
    const host = u.hostname.toLowerCase();
    if (host !== '591.com.tw' && !host.endsWith('.591.com.tw'))
        return null;
    const p = u.pathname;
    let m;
    if (host.startsWith('rent.')) {
        if ((m = /^\/(?:rent-detail-|home\/)?(\d{5,10})(?:\.html)?\/?$/.exec(p)))
            return canonical('rent', m[1]);
    }
    if (host.startsWith('sale.')) {
        if ((m = /\/detail\/\d\/(\d{5,10})\.html/.exec(p)))
            return canonical('sale', m[1]);
    }
    if ((m = /\/v\d\/(rent|sale)\/(\d{5,10})/.exec(p)))
        return canonical(m[1], m[2]); // 手機版
    if ((m = /^\/house\/(rent|sale)\/(\d{5,10})/.exec(p)))
        return canonical(m[1], m[2]);
    return null;
}
function canonical(kind, id) {
    return { kind, id, url: kind === 'rent' ? `https://rent.591.com.tw/${id}` : `https://sale.591.com.tw/home/house/detail/2/${id}.html` };
}
async function fetchText(url) {
    const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'zh-TW,zh;q=0.9', Accept: 'text/html' },
        redirect: 'follow',
        signal: AbortSignal.timeout(12000),
    });
    if (res.status === 404 || res.status === 410)
        throw new Import591Error('591 上找不到這個物件（可能已下架）');
    if (!res.ok)
        throw new Import591Error(`591 回應錯誤（${res.status}），請稍後再試或手動填寫`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > PAGE_MAX)
        throw new Import591Error('頁面太大，讀不到，請手動填寫');
    return buf.toString('utf8');
}
// ── HTML 處理（不執行頁面程式） ──
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
        if (e[0] === '#') {
            const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            return Number.isFinite(n) ? String.fromCodePoint(n) : all;
        }
        return ENTITIES[e.toLowerCase()] ?? all;
    });
}
/** 伺服器輸出的可見文字，一行一個區塊 */
function textLines(html) {
    const nuxt = html.indexOf('window.__NUXT__');
    const body = nuxt > 0 ? html.slice(0, nuxt) : html;
    return decode(body
        .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '\n')
        // 591 會在字中間隨機插入空標籤（例：仲<bhwb></bhwb>介），先拿掉才不會把一個詞拆成兩行
        .replace(/<([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>\s*<\/\1>/g, '')
        .replace(/<[^>]+>/g, '\n'))
        .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
/** JSON-LD 裡所有節點（攤平 @graph） */
function jsonLd(html) {
    const out = [];
    const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = re.exec(html))) {
        try {
            const j = JSON.parse(m[1]);
            for (const n of Array.isArray(j) ? j : [j])
                out.push(...(Array.isArray(n?.['@graph']) ? n['@graph'] : [n]));
        }
        catch { /* 格式錯誤就略過 */ }
    }
    return out;
}
const num = (s) => {
    const v = Number(String(s ?? '').replace(/,/g, ''));
    return Number.isFinite(v) && v > 0 ? v : null;
};
const after = (lines, label, from = 0) => {
    const i = lines.findIndex((l, k) => k >= from && label.test(l));
    return i >= 0 && i + 1 < lines.length ? lines[i + 1] : null;
};
const phoneOf = (s) => {
    const m = /0\d{1,3}[-\s]?\d{3,4}[-\s]?\d{3,4}/.exec(s);
    if (!m)
        return null;
    const d = m[0].replace(/\D/g, '');
    return /^09\d{8}$/.test(d) ? d : d.length >= 9 && d.length <= 10 ? d : null;
};
/** 591 的類型字眼 → 系統物件類型 */
function propertyTypeOf(text) {
    const rules = [
        [/車位/, 'PARKING'], [/店面/, 'STORE'], [/辦公|住辦/, 'OFFICE'], [/廠房|倉庫/, 'FACTORY'], [/土地/, 'LAND'],
        [/套房|雅房/, 'SUITE'], [/透天|別墅/, 'TOWNHOUSE'], [/華廈/, 'MANSION'], [/公寓/, 'APARTMENT'], [/電梯大樓|大樓|住宅大樓/, 'BUILDING'],
    ];
    for (const [re, t] of rules)
        if (re.test(text))
            return t;
    return null;
}
/** 591 的標籤 → 系統特色標籤（只取對得上的） */
const FEATURE_MAP = [
    [/近捷運/, '近捷運'], [/近學校|近學區/, '近學區'], [/近公園/, '近公園'], [/陽台/, '有陽台'], [/有電梯/, '有電梯'],
    [/有管理|管理員|警衛/, '有管理'], [/邊間/, '邊間'], [/採光/, '採光好'], [/景觀/, '景觀'], [/可養寵物/, '可寵物'],
    [/可報稅/, '可報稅'], [/可開伙/, '可開伙'], [/有車位|附車位/, '有車位'],
];
function featuresOf(tags) {
    const out = new Set();
    for (const t of tags)
        for (const [re, f] of FEATURE_MAP)
            if (re.test(t))
                out.add(f);
    return [...out];
}
function splitAddress(full, city, district) {
    if (!full)
        return null;
    let a = full.replace(/\s/g, '');
    if (district && !a.startsWith(district) && !(city && a.startsWith(city)))
        a = district + a;
    if (city && !a.startsWith(city))
        a = city + a;
    return a;
}
function blank(kind, id, url) {
    return {
        kind, id, sourceUrl: url, dealType: kind === 'rent' ? 'RENT' : 'SALE', propertyType: null, title: null, price: null,
        city: null, district: null, address: null, community: null, buildingPing: null, mainPing: null,
        rooms: null, livingRooms: null, bathrooms: null, floor: null, totalFloors: null, builtYear: null,
        managementFee: null, parking: null, features: [], description: null, ownerName: null, phone: null, posterRole: null,
        photos: [], missing: [],
    };
}
function fromJsonLd(r, nodes) {
    const prop = nodes.find((n) => n?.['@id']?.endsWith('#property')) ?? nodes.find((n) => n?.image && n?.name);
    const offer = prop?.offers ?? nodes.find((n) => n?.offers)?.offers;
    if (prop?.name)
        r.title = String(prop.name).trim();
    if (Array.isArray(prop?.image))
        r.photos = prop.image.map(String);
    else if (typeof prop?.image === 'string')
        r.photos = [prop.image];
    const addr = prop?.address;
    if (addr) {
        r.city = addr.addressRegion ?? null;
        r.district = addr.addressLocality ?? null;
        r.address = addr.streetAddress ?? null;
    }
    if (prop?.floorSize?.value)
        r.buildingPing = num(prop.floorSize.value);
    if (prop?.numberOfRooms)
        r.rooms = num(prop.numberOfRooms);
    const price = num(offer?.price);
    if (price)
        r.price = r.kind === 'sale' ? Math.round(price / 100) / 100 : price; // 售：元 → 萬
}
function parseRent(r, html) {
    fromJsonLd(r, jsonLd(html));
    const L = textLines(html);
    const joined = L.join('\n');
    // 麵包屑：台北市 / 松山區 / 整層住家 / R22143473
    const ci = L.indexOf(`R${r.id}`);
    if (ci >= 3) {
        if (!r.city && /[市縣]$/.test(L[ci - 3]))
            r.city = L[ci - 3];
        if (!r.district && /[區鄉鎮市]$/.test(L[ci - 2]))
            r.district = L[ci - 2];
    }
    const head = ci >= 0 ? L.slice(ci, ci + 80) : L;
    const headText = head.join('\n');
    if (!r.title)
        r.title = /<title>([^<]*?)\s*-\s*591[^<]*<\/title>/.exec(html)?.[1]?.trim() ?? null;
    let m = /(\d+)房(\d+)廳(\d+)衛/.exec(headText);
    if (m)
        [r.rooms, r.livingRooms, r.bathrooms] = [+m[1], +m[2], +m[3]];
    if ((m = /\n(B?\d+|頂樓加蓋)F\/(\d+)F\n/.exec(`\n${headText}\n`)))
        [r.floor, r.totalFloors] = [m[1], +m[2]];
    if (!r.price && (m = /\n([\d,]+)\n元\/月/.exec(headText)))
        r.price = num(m[1]);
    // 類型：麵包屑的「整層住家／獨立套房／車位／店面…」；整層住家再看樓層下一行的「電梯大樓／公寓／華廈／透天厝」
    const kind = ci >= 1 ? L[ci - 1] : '';
    const fi = head.findIndex((l) => /^(B?\d+|頂樓加蓋)F\/\d+F$/.test(l));
    const shape = fi >= 0 ? head[fi + 1] ?? '' : '';
    r.propertyType = (/整層|住家/.test(kind) ? null : propertyTypeOf(kind)) ?? propertyTypeOf(shape) ?? (/住家/.test(kind) ? 'BUILDING' : null);
    const loc = after(L, /^地?\s*址\s*[:：]?$/);
    if (loc)
        r.address = loc;
    r.community = after(L, /^所屬社區[:：]?$/);
    const reg = after(L, /^權狀坪數$/);
    const usable = after(L, /^可使用坪數$/);
    r.buildingPing = num(/^([\d.]+)坪/.exec(reg ?? '')?.[1]) ?? num(/^([\d.]+)坪/.exec(usable ?? '')?.[1]) ?? r.buildingPing
        ?? num(/\n([\d.]+)坪\n/.exec(`\n${headText}\n`)?.[1]);
    const age = /^(\d+)年$/.exec(after(L, /^屋齡$/) ?? '');
    if (age)
        r.builtYear = new Date().getFullYear() - Number(age[1]);
    const fee = after(L, /^管理費$/);
    if (fee && (m = /([\d,]+)元/.exec(fee)))
        r.managementFee = num(m[1]);
    // 特色標籤：標題到格局之間的短字
    const ti = r.title ? head.indexOf(r.title) : -1;
    const li = head.findIndex((l) => /房\d+廳|^\d+(\.\d+)?坪$/.test(l));
    const tags = ti >= 0 && li > ti ? head.slice(ti + 1, li).filter((l) => l.length <= 8) : [];
    const equip = sliceBetween(L, /^提供設備/, /^(屋主說|房東說|代理人說|仲介說|房屋詳情)$/);
    r.features = featuresOf([...tags, ...equip, joined.includes('電梯\n有') ? '有電梯' : '']);
    // 刊登者：屋主: 柯先生 / 代理人: 蘇先生 / 仲介: …
    const pi = L.findIndex((l) => /^(屋主|代理人|仲介|經紀人)[:：]\s*\S/.test(l));
    if (pi >= 0) {
        m = /^(屋主|代理人|仲介|經紀人)[:：]\s*(.+)$/.exec(L[pi]);
        r.posterRole = m[1] === '經紀人' ? '仲介' : m[1];
        r.ownerName = m[2].replace(/[（(].*$/, '').trim() || null;
        for (const l of L.slice(pi, pi + 30))
            if ((r.phone = phoneOf(l)))
                break;
    }
    // 物件介紹：最後一個「打電話」到「房屋詳情」之間
    const di = L.indexOf('房屋詳情');
    if (di > 0) {
        let s = di - 1;
        while (s > 0 && s > di - 60 && !/^(打電話|LINE聯絡|\(仲介勿擾\)|（仲介勿擾）)$/.test(L[s]))
            s--;
        const desc = L.slice(s + 1, di).join('\n').trim();
        if (desc.length >= 4)
            r.description = desc.slice(0, 3000);
    }
    if (equip.length)
        r.description = [r.description, `提供設備：${equip.join('、')}`].filter(Boolean).join('\n\n');
}
function sliceBetween(L, start, end) {
    const s = L.findIndex((l) => start.test(l));
    if (s < 0)
        return [];
    const out = [];
    for (const l of L.slice(s + 1, s + 40)) {
        if (end.test(l))
            break;
        if (l.length <= 8)
            out.push(l);
    }
    return out;
}
function parseSale(r, html) {
    fromJsonLd(r, jsonLd(html));
    if (r.title)
        r.title = r.title.replace(/\s*-\s*591售屋網$/, '');
    const L = textLines(html);
    const flat = L.join(''); // 售屋頁常把一個詞拆成多段標籤：「管」「理費」「：」
    let m;
    if ((m = /管理費：([\d,]+)元/.exec(flat)))
        r.managementFee = num(m[1]);
    if ((m = /型態：([^：]{1,8}?)(?:裝潢|管理費|帶租約|法定|$)/.exec(flat)))
        r.propertyType = propertyTypeOf(m[1]);
    if ((m = /車位：([^：]{1,30}?)(?:公設比|坪數說明|$)/.exec(flat)))
        r.parking = m[1].replace(/\s+/g, '').trim();
    // 社區：JSON-LD 描述「…，位於松江樂活大樓，…」（是路名門牌就不算）
    const at = /位於([^，,]{2,20})[，,]/.exec(String(jsonLd(html).find((n) => n?.description)?.description ?? ''))?.[1];
    if (at && !/[路街巷弄號段道]/.test(at))
        r.community = at;
    if (!r.city || !r.district) {
        const ci = L.findIndex((l) => l.startsWith(`當前房屋（S${r.id}`));
        if (ci >= 4) {
            r.city ?? (r.city = L.slice(ci - 6, ci).find((l) => /^.{2}[市縣]$/.test(l)) ?? null);
            r.district ?? (r.district = L.slice(ci - 6, ci).find((l) => /^.{1,3}[區鄉鎮市]$/.test(l) && l !== r.city) ?? null);
        }
    }
    r.propertyType ?? (r.propertyType = propertyTypeOf(L.find((l) => /^(住宅|公寓|華廈|電梯大樓|透天厝|店面|辦公|廠房|車位|土地)$/.test(l)) ?? '') ?? 'BUILDING');
    // 刊登者：「鍾小姐（仲介，收取服務費）」或「王先生（屋主）」
    const ri = L.findIndex((l) => /^[（(]?(屋主|仲介|代理人)[，,）)]/.test(l));
    if (ri >= 1) {
        r.posterRole = /^[（(]?(屋主|仲介|代理人)/.exec(L[ri])[1];
        const name = (/^[（(]$/.test(L[ri - 1]) ? L[ri - 2] : L[ri - 1])?.replace(/[（(]$/, '').trim();
        if (name && name.length <= 8 && !/[$:{}]/.test(name))
            r.ownerName = name;
    }
    const ph = /"mobile":"([\d-]+)"/.exec(html)?.[1];
    r.phone = (ph && phoneOf(ph)) || null;
    const si = L.indexOf('屋況特色');
    if (si >= 0) {
        const out = [];
        for (const l of L.slice(si + 1, si + 30)) {
            if (/^(房屋圖片|社區資訊|周邊地圖|房屋問答|本頁面所刊登|1\.本頁面)/.test(l) || l.startsWith('{{') || l.includes('${'))
                break;
            out.push(l);
        }
        if (out.length)
            r.description = out.join('\n').slice(0, 3000);
    }
}
/** 讀取一個 591 網址的公開資料 */
async function fetch591(input) {
    const p = parse591Url(input);
    if (!p)
        throw new Import591Error('看不懂這個網址：請貼 591 租屋或中古屋的物件頁網址（例：https://rent.591.com.tw/12345678）');
    const html = await fetchText(p.url);
    const r = blank(p.kind, p.id, p.url);
    try {
        p.kind === 'rent' ? parseRent(r, html) : parseSale(r, html);
    }
    catch (e) {
        console.warn('[591] parse error', p.url, e);
    }
    if (!r.title && !r.price)
        throw new Import591Error('讀不到這個頁面的資料（591 可能改版了），請手動填寫');
    if (r.city && r.district)
        r.address = splitAddress(r.address, r.city, r.district);
    // 同一張照片會出現在 img1／img2 兩台主機，用路徑去重
    const seen = new Set();
    r.photos = r.photos.filter((u) => {
        if (!/^https:\/\/img\d*\.591\.com\.tw\//.test(u))
            return false;
        const k = u.replace(/^https:\/\/[^/]+/, '').replace(/!.*$/, '');
        return !seen.has(k) && Boolean(seen.add(k));
    }).slice(0, 30);
    const need = [['title', '標題'], ['price', r.kind === 'rent' ? '租金' : '總價'], ['district', '行政區'], ['address', '地址'], ['buildingPing', '坪數'], ['ownerName', '屋主稱呼'], ['phone', '電話']];
    r.missing = need.filter(([k]) => r[k] === null || r[k] === '').map(([, l]) => l);
    return r;
}
/** 把 591 的照片存到本系統（之後由每晚的孤兒檔清理處理沒被用到的） */
async function download591Photos(urls, max = 30) {
    const list = urls.filter((u) => /^https:\/\/img\d*\.591\.com\.tw\//.test(u)).slice(0, max);
    const dir = path_1.default.join(UPLOAD_DIR, 'listings');
    fs_1.default.mkdirSync(dir, { recursive: true });
    const out = new Array(list.length).fill(null);
    let next = 0;
    async function worker() {
        while (next < list.length) {
            const i = next++;
            try {
                const res = await fetch(list[i], { headers: { 'User-Agent': UA, Referer: 'https://www.591.com.tw/' }, signal: AbortSignal.timeout(15000) });
                const type = res.headers.get('content-type') ?? '';
                const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : type.includes('jpeg') || type.includes('jpg') ? 'jpg' : null;
                if (!res.ok || !ext)
                    continue;
                const buf = Buffer.from(await res.arrayBuffer());
                if (buf.length < 1000 || buf.length > PHOTO_MAX)
                    continue;
                const name = `${Date.now()}-${crypto_1.default.randomBytes(4).toString('hex')}.${ext}`;
                fs_1.default.writeFileSync(path_1.default.join(dir, name), buf);
                out[i] = `/uploads/listings/${name}`;
            }
            catch { /* 單張失敗略過 */ }
        }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    return out.filter((p) => Boolean(p));
}
