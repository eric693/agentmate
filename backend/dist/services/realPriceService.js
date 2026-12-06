"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isSpecial = exports.importStatus = exports.typePrefixes = exports.normCity = exports.CITIES = exports.CITY_CODES = void 0;
exports.roadOf = roadOf;
exports.parseFile = parseFile;
exports.recentSeasons = recentSeasons;
exports.startImport = startImport;
exports.storeCities = storeCities;
exports.allStoreCities = allStoreCities;
exports.searchRealPrice = searchRealPrice;
exports.realPriceStats = realPriceStats;
exports.stats = stats;
// 實價登錄：下載內政部開放資料（每季一個 zip），匯入店家營業縣市的買賣與租賃成交，
// 提供物件頁「附近行情」與「行情查詢」。資料全系統共用，不分店家。
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const adm_zip_1 = __importDefault(require("adm-zip"));
const app_1 = require("../app");
const PING = 3.305785; // 1 坪 = 3.305785 平方公尺
const SOURCE = 'https://plvr.land.moi.gov.tw/DownloadSeason';
/** 內政部檔名的縣市代碼 */
exports.CITY_CODES = {
    a: '台北市', b: '台中市', c: '基隆市', d: '台南市', e: '高雄市', f: '新北市', g: '宜蘭縣', h: '桃園市',
    i: '嘉義市', j: '新竹縣', k: '苗栗縣', m: '南投縣', n: '彰化縣', o: '新竹市', p: '雲林縣', q: '嘉義縣',
    t: '屏東縣', u: '花蓮縣', v: '台東縣', w: '金門縣', x: '澎湖縣', z: '連江縣',
};
exports.CITIES = Object.values(exports.CITY_CODES);
const normCity = (s) => String(s ?? '').trim().replace(/臺/g, '台');
exports.normCity = normCity;
const codeOf = (city) => Object.entries(exports.CITY_CODES).find(([, n]) => n === (0, exports.normCity)(city))?.[0];
/** 物件類型 → 實價登錄「建物型態」開頭 */
const TYPE_PREFIX = {
    APARTMENT: ['公寓'], MANSION: ['華廈'], BUILDING: ['住宅大樓'], TOWNHOUSE: ['透天厝'],
    STORE: ['店面'], OFFICE: ['辦公商業大樓'], FACTORY: ['工廠', '倉庫', '廠辦'],
};
const typePrefixes = (t) => (t ? TYPE_PREFIX[t] ?? null : null);
exports.typePrefixes = typePrefixes;
// ── 解析 ──────────────────────────────────────────────────
const fullToHalf = (s) => s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
/** 地址 → 路段，例：台北市松山區八德路四段765號3樓 → 八德路四段 */
function roadOf(address) {
    if (!address)
        return null;
    const s = fullToHalf((0, exports.normCity)(address)).replace(/^.{2,3}[市縣]/, '').replace(/^.{1,4}?[區鄉鎮市]/, '');
    const m = /^(.{1,12}?(?:路|街|大道)(?:[一二三四五六七八九十0-9]{1,3}段)?)/.exec(s);
    return m ? m[1] : null;
}
/** 民國年月日 1140901 → Date（台北中午，避免時區跨日） */
function rocDate(s) {
    const m = /^(\d{2,3})(\d{2})(\d{2})$/.exec(String(s).trim());
    if (!m)
        return null;
    const y = Number(m[1]) + 1911, mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31)
        return null;
    return new Date(Date.UTC(y, mo - 1, d, 4));
}
const rocYear = (s) => {
    const m = /^(\d{2,3})\d{4}$/.exec(String(s).trim());
    return m ? Number(m[1]) + 1911 : null;
};
const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function cnInt(s) {
    // 三十二層 → 32；十五 → 15；地下一層 → -1
    const t = s.replace(/層|樓/g, '');
    if (/^\d+$/.test(t))
        return Number(t);
    let n = 0, cur = 0;
    for (const ch of t) {
        if (CN_NUM[ch])
            cur = CN_NUM[ch];
        else if (ch === '十') {
            n += (cur || 1) * 10;
            cur = 0;
        }
        else if (ch === '百') {
            n += (cur || 1) * 100;
            cur = 0;
        }
    }
    return n + cur || null;
}
const num = (s) => (s && Number.isFinite(Number(s)) ? Number(s) : 0);
/** 簡易 CSV 解析（支援引號） */
function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
            if (c === '"' && text[i + 1] === '"') {
                cell += '"';
                i++;
            }
            else if (c === '"')
                q = false;
            else
                cell += c;
        }
        else if (c === '"')
            q = true;
        else if (c === ',') {
            row.push(cell);
            cell = '';
        }
        else if (c === '\n') {
            row.push(cell.replace(/\r$/, ''));
            rows.push(row);
            row = [];
            cell = '';
        }
        else
            cell += c;
    }
    if (cell || row.length) {
        row.push(cell);
        rows.push(row);
    }
    return rows;
}
/** 一個縣市一種交易（a 買賣、c 租賃）的 CSV → 資料列 */
function parseFile(csvText, city, kind, season) {
    const rows = parseCsv(csvText.replace(/^﻿/, ''));
    if (rows.length < 3)
        return [];
    const h = rows[0];
    const col = (...names) => names.map((n) => h.indexOf(n)).find((i) => i >= 0) ?? -1;
    const I = {
        district: col('鄉鎮市區'), target: col('交易標的'), address: col('土地位置建物門牌'),
        date: col('交易年月日', '租賃年月日'), floor: col('移轉層次', '租賃層次'), totalFloors: col('總樓層數'),
        type: col('建物型態'), use: col('主要用途'), built: col('建築完成年月'),
        area: col('建物移轉總面積平方公尺', '建物總面積平方公尺'), rooms: col('建物現況格局-房'), halls: col('建物現況格局-廳'), baths: col('建物現況格局-衛'),
        total: col('總價元', '總額元'), unit: col('單價元平方公尺'), parkingPrice: col('車位總價元', '車位總額元'),
        note: col('備註'), serial: col('編號'), elevator: col('電梯', '有無電梯'), rentType: col('出租型態'),
    };
    const out = [];
    for (const r of rows.slice(2)) {
        const target = r[I.target] ?? '';
        // 只要有建物的交易（排除純土地、純車位）
        if (!(target.includes('建物') || target.includes('房屋')))
            continue;
        const serial = r[I.serial];
        const transDate = rocDate(r[I.date]);
        const total = num(r[I.total]);
        if (!serial || !transDate || total <= 0)
            continue;
        const sqm = num(r[I.area]);
        const ping = sqm > 0 ? sqm / PING : null;
        const parkingPrice = num(r[I.parkingPrice]) || null;
        let unit = num(r[I.unit]) * PING;
        if (!unit && ping)
            unit = (total - (parkingPrice ?? 0)) / ping;
        const address = fullToHalf((0, exports.normCity)(r[I.address] ?? ''));
        const rentType = I.rentType >= 0 ? r[I.rentType] : '';
        out.push({
            id: `${serial}-${kind === 'SALE' ? 'S' : 'R'}`,
            kind, city, district: r[I.district] ?? '', address, road: roadOf(address),
            transDate,
            buildingType: (r[I.type] || null) && `${r[I.type]}${rentType ? `・${rentType}` : ''}`,
            mainUse: r[I.use] || null,
            floor: r[I.floor] || null,
            totalFloors: r[I.totalFloors] ? cnInt(r[I.totalFloors]) : null,
            builtYear: r[I.built] ? rocYear(r[I.built]) : null,
            ping: ping ? Math.round(ping * 100) / 100 : null,
            rooms: r[I.rooms] ? Number(r[I.rooms]) || 0 : null,
            halls: r[I.halls] ? Number(r[I.halls]) || 0 : null,
            baths: r[I.baths] ? Number(r[I.baths]) || 0 : null,
            totalPrice: BigInt(Math.round(total)),
            unitPrice: unit > 0 ? Math.round(unit) : null,
            parkingPrice,
            elevator: r[I.elevator] === '有' ? true : r[I.elevator] === '無' ? false : null,
            note: (r[I.note] || '').slice(0, 300) || null,
            season,
        });
    }
    return out;
}
// ── 季別 ──────────────────────────────────────────────────
/** 由新到舊的季別，例：115S3、115S2…（本季還沒結算，從上一季開始） */
function recentSeasons(n, now = new Date()) {
    let y = now.getFullYear() - 1911;
    let q = Math.floor(now.getMonth() / 3) + 1; // 本季
    const out = [];
    for (let i = 0; i < n + 1; i++) {
        out.push(`${y}S${q}`);
        q -= 1;
        if (q === 0) {
            q = 4;
            y -= 1;
        }
    }
    return out; // 第一個是「本季」，內政部可能還沒提供，下載時會自動略過
}
/** season = 'CUR' 時下載「本期」（內政部每月 1、11、21 日發布最新 10 天的資料，還沒併入季檔） */
async function download(season) {
    const url = season === 'CUR'
        ? 'https://plvr.land.moi.gov.tw/Download?type=zip&fileName=lvr_landcsv.zip'
        : `${SOURCE}?season=${season}&type=zip&fileName=lvr_landcsv.zip`;
    const res = await fetch(url, { signal: AbortSignal.timeout(180000) });
    if (!res.ok)
        return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100000 || buf[0] !== 0x50 || buf[1] !== 0x4b)
        return null; // 不是 zip（該季尚未公布）
    return buf;
}
let job = { running: false, step: '尚未匯入', inserted: 0, seasons: [], cities: [] };
const importStatus = () => job;
exports.importStatus = importStatus;
const STATE_FILE = path_1.default.resolve(__dirname, '../../data/realprice-state.json');
const readState = () => { try {
    return JSON.parse(fs_1.default.readFileSync(STATE_FILE, 'utf8'));
}
catch {
    return {};
} };
const writeState = (s) => { fs_1.default.mkdirSync(path_1.default.dirname(STATE_FILE), { recursive: true }); fs_1.default.writeFileSync(STATE_FILE, JSON.stringify(s)); };
/** 匯入指定縣市最近 n 季。force=false 時已匯入過的季別縣市會跳過（最近兩季除外，內政部會補登） */
function startImport(cities, seasons = 8) {
    if (job.running)
        return job;
    const codes = [...new Set(cities.map(codeOf).filter(Boolean))];
    job = { running: true, startedAt: new Date().toISOString(), step: '準備中', inserted: 0, seasons: [], cities: codes.map((c) => exports.CITY_CODES[c]) };
    if (!codes.length) {
        Object.assign(job, { running: false, step: '沒有可匯入的縣市', finishedAt: new Date().toISOString() });
        return job;
    }
    void (async () => {
        try {
            const state = readState();
            // 先匯「本期」（最新 10 天，同一筆之後出現在季檔時以編號去重），再匯各季
            const list = ['CUR', ...recentSeasons(seasons)];
            for (const [i, season] of list.entries()) {
                const fresh = i < 4; // 本期＋本季＋最近兩季：每次都重新比對
                const todo = codes.filter((c) => fresh || !(state[season] ?? []).includes(c));
                if (!todo.length)
                    continue;
                job.step = `下載 ${season === 'CUR' ? '本期最新資料' : season}`;
                const buf = await download(season);
                if (!buf)
                    continue;
                const zip = new adm_zip_1.default(buf);
                for (const c of todo) {
                    for (const [suffix, kind] of [['a', 'SALE'], ['c', 'RENT']]) {
                        const entry = zip.getEntry(`${c}_lvr_land_${suffix}.csv`);
                        if (!entry)
                            continue;
                        job.step = `匯入 ${season === 'CUR' ? '本期' : season} ${exports.CITY_CODES[c]}${kind === 'SALE' ? '買賣' : '租賃'}`;
                        const rows = parseFile(entry.getData().toString('utf8'), exports.CITY_CODES[c], kind, season);
                        for (let k = 0; k < rows.length; k += 1000) {
                            const r = await app_1.prisma.realPrice.createMany({ data: rows.slice(k, k + 1000), skipDuplicates: true });
                            job.inserted += r.count;
                        }
                    }
                    state[season] = [...new Set([...(state[season] ?? []), c])];
                }
                job.seasons.push(season === 'CUR' ? '本期' : season);
                if (season !== 'CUR')
                    writeState(state);
            }
            job.step = '完成';
        }
        catch (e) {
            job.error = String(e?.message ?? e).slice(0, 200);
            job.step = '失敗';
        }
        finally {
            job.running = false;
            job.finishedAt = new Date().toISOString();
        }
    })();
    return job;
}
/** 店家要匯入的縣市：店長設定的，沒設定就用店內物件的縣市 */
async function storeCities(storeId) {
    const u = await app_1.prisma.user.findUnique({ where: { id: storeId }, select: { realPriceCities: true } });
    if (u?.realPriceCities.length)
        return u.realPriceCities.map(exports.normCity);
    const rows = await app_1.prisma.listing.findMany({ where: { storeId }, select: { city: true }, distinct: ['city'] });
    return rows.map((r) => (0, exports.normCity)(r.city)).filter((c) => exports.CITIES.includes(c));
}
/** 所有店家的縣市（排程用） */
async function allStoreCities() {
    const stores = await app_1.prisma.user.findMany({ where: { role: 'ADMIN', active: true }, select: { id: true } });
    const set = new Set();
    for (const s of stores)
        for (const c of await storeCities(s.id))
            set.add(c);
    return [...set];
}
function buildWhere(q) {
    const since = new Date();
    since.setMonth(since.getMonth() - (q.months ?? 24));
    const and = [];
    if (q.road)
        and.push({ OR: [{ road: { contains: q.road } }, { address: { contains: q.road } }] });
    if (q.types?.length)
        and.push({ OR: q.types.map((t) => ({ buildingType: { startsWith: t } })) });
    return {
        city: (0, exports.normCity)(q.city), kind: q.kind, transDate: { gte: since },
        ...(q.district ? { district: q.district } : {}),
        ...(q.pingMin || q.pingMax ? { ping: { gte: q.pingMin, lte: q.pingMax } } : {}),
        ...(q.ageMax ? { builtYear: { gte: new Date().getFullYear() - q.ageMax } } : {}),
        ...(and.length ? { AND: and } : {}),
    };
}
/** 特殊交易（親友、員工、共有人、債權債務、法拍…）價格不代表行情，統計時排除 */
const SPECIAL = /親友|員工|共有人|特殊關係|債權債務|拍賣|法拍|急買急賣|瑕疵|凶宅|身故|政府機關|畸零地|毛胚|含增建或未登記建物|僅含/;
const isSpecial = (note) => !!note && SPECIAL.test(note);
exports.isSpecial = isSpecial;
/** 成交明細（最新幾筆） */
async function searchRealPrice(q) {
    const rows = await app_1.prisma.realPrice.findMany({ where: buildWhere(q), orderBy: { transDate: 'desc' }, take: q.take ?? 200 });
    return rows.map((r) => ({ ...r, totalPrice: Number(r.totalPrice), ping: r.ping ? Number(r.ping) : null, special: (0, exports.isSpecial)(r.note) }));
}
/** 統計：用全部符合的成交（只取需要的欄位），不受明細筆數限制；排除特殊交易 */
async function realPriceStats(q, extra) {
    const rows = await app_1.prisma.realPrice.findMany({
        where: buildWhere(q), select: { unitPrice: true, transDate: true, note: true, road: true, address: true }, take: 100000,
    });
    return stats(rows.filter((r) => !(0, exports.isSpecial)(r.note) && (!extra || extra(r))));
}
function stats(rows) {
    const u = rows.map((r) => r.unitPrice).filter((v) => !!v).sort((a, b) => a - b);
    const empty = { count: rows.length, median: null, avg: null, p10: null, p90: null, byQuarter: [] };
    if (!u.length)
        return empty;
    const pct = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))];
    const median = (a) => (a.length % 2 ? a[(a.length - 1) / 2] : Math.round((a[a.length / 2 - 1] + a[a.length / 2]) / 2));
    // 去掉頭尾各 5% 的極端值再算平均
    const cut = Math.floor(u.length * 0.05);
    const mid = u.slice(cut, u.length - cut || undefined);
    const groups = new Map();
    for (const r of rows) {
        if (!r.unitPrice)
            continue;
        const d = new Date(r.transDate.getTime() + 8 * 3600e3);
        const key = `${d.getUTCFullYear() - 1911}Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
        const g = groups.get(key);
        if (g)
            g.push(r.unitPrice);
        else
            groups.set(key, [r.unitPrice]);
    }
    return {
        count: rows.length,
        median: median(u),
        avg: Math.round(mid.reduce((t, v) => t + v, 0) / mid.length),
        p10: pct(u, 0.1),
        p90: pct(u, 0.9),
        byQuarter: [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([q, v]) => ({ q, median: median(v.sort((a, b) => a - b)), count: v.length })),
    };
}
