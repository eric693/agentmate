// 範例資料：讓每個模組都有東西可以看。
//   node scripts/demo/seed.mjs <店長帳號>          建立範例資料
//   node scripts/demo/seed.mjs <店長帳號> --remove 刪除範例資料（只刪這支腳本建立的）
// 建立的每一筆 id 都記在 data/demo-seed-<店長id>.json，刪除時照清單刪，不會動到真實資料。
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const PHOTO_DIR = path.join(ROOT, 'uploads/listings/demo');
const DOC_DIR = path.join(ROOT, 'private/docs');

const [email, flag] = process.argv.slice(2);
if (!email) {
  console.error('用法：node scripts/demo/seed.mjs <店長帳號> [--remove]');
  process.exit(1);
}

const DAY = 86400e3;
const now = Date.now();
// 以台灣時間（UTC+8）設定幾點幾分，伺服器時區是什麼都一樣
const TPE = 8 * 3600e3;
const atTaipei = (base, h, m) => { const t = new Date(base + TPE); t.setUTCHours(h, m, 0, 0); return new Date(t.getTime() - TPE); };
const daysAgo = (d, h = 10) => atTaipei(now - d * DAY, h, 0);
const daysLater = (d, h = 10, m = 0) => atTaipei(now + d * DAY, h, m);
const token = () => crypto.randomBytes(12).toString('base64url');
const photos = (i, n = 6) => Array.from({ length: n }, (_, j) => `/uploads/listings/demo/demo-${String(i % 16).padStart(2, '0')}-${j}.jpg`);

async function main() {
  const store = await prisma.user.findUnique({ where: { email } });
  if (!store || store.role !== 'ADMIN') throw new Error(`找不到店長帳號 ${email}`);
  const recordFile = path.join(ROOT, `data/demo-seed-${store.id}.json`);

  if (flag === '--remove') return remove(recordFile);
  if (fs.existsSync(recordFile)) throw new Error('已經建立過範例資料。要重建請先執行 --remove');

  const rec = { users: [], owners: [], listings: [], clients: [], prospects: [], deals: [], docs: [] };
  const save = () => { fs.mkdirSync(path.dirname(recordFile), { recursive: true }); fs.writeFileSync(recordFile, JSON.stringify(rec, null, 1)); };

  // 照片（扁平插畫）
  if (!fs.existsSync(path.join(PHOTO_DIR, 'demo-15-5.jpg'))) {
    execFileSync('python3', [path.join(HERE, 'assets.py'), PHOTO_DIR, path.join(HERE, 'docs')], { stdio: 'inherit' });
  }

  // ── 業務 ──
  const password = crypto.randomBytes(6).toString('base64url');
  const hash = await bcrypt.hash(password, 10);
  const domain = email.includes('@') ? email.split('@')[1] : 'demo';
  const agents = {};
  for (const [key, name, phone] of [['lin', '林志明', '0912-345-678'], ['chen', '陳怡君', '0922-876-543'], ['wang', '王大偉', '0933-112-233']]) {
    const u = await prisma.user.create({
      data: {
        email: `${key}@${domain}`, password: hash, name, phone, role: 'STAFF', ownerId: store.id,
        permissions: ['dashboard', 'prospects', 'listings', 'owners', 'clients', 'showings', 'offers', 'deals'],
      },
    });
    agents[key] = u.id;
    rec.users.push(u.id);
  }
  agents.boss = store.id;
  if (!store.phone) await prisma.user.update({ where: { id: store.id }, data: { phone: '0910-000-888' } });
  if (!store.storeName) await prisma.user.update({ where: { id: store.id }, data: { storeName: 'AgentMate 示範房屋' } });
  save();

  // ── 屋主 ──
  const ownerRows = [
    ['張美玲', '0915-221-334', '想換大一點的房子，希望年底前賣掉'], ['李國華', '0928-556-778', '退休要搬回南部'], ['黃淑芬', '0937-889-001', ''],
    ['吳建宏', '0955-123-987', '投資客，價格有彈性'], ['蔡明哲', '0918-765-432', '自住換屋'], ['鄭雅婷', '0926-345-123', '海外工作，委託全權處理'],
    ['周文彬', '0963-777-888', '家族共有，需全員同意'], ['許志豪', '0910-222-111', ''], ['楊佩珊', '0919-444-555', '出租給上班族為主'],
    ['謝宗翰', '0932-666-999', '公司名義持有'], ['林秀英', '0920-101-202', ''], ['陳冠宇', '0958-303-404', '店面租約明年到期'],
  ];
  const owners = [];
  for (const [name, phone, note] of ownerRows) {
    const o = await prisma.owner.create({ data: { storeId: store.id, name, phone, note: note || null } });
    owners.push(o.id);
    rec.owners.push(o.id);
  }
  save();

  // ── 物件 ──
  // [交易, 類型, 狀態, 案名, 縣市, 區, 地址, 對外路段, 社區, 價格, 底價, 坪數, 主建物, 房, 廳, 衛, 樓層, 總樓層, 年, 車位, 特色, 屋主, 業務, 建立天數, 委託]
  const L = [
    ['SALE', 'BUILDING', 'ACTIVE', '南京三民捷運景觀3房', '台北市', '松山區', '台北市松山區南京東路五段188號9樓', '南京東路五段', '南京首璽', 2680, 2550, 34.5, 22.1, 3, 2, 2, '9', 15, 2009, '坡道平面', ['近捷運', '景觀戶', '有陽台', '採光好', '管理佳'], 0, 'boss', 150, 'EXCLUSIVE'],
    ['SALE', 'APARTMENT', 'NEGOTIATING', '師大商圈三樓公寓', '台北市', '大安區', '台北市大安區和平東路一段120巷5號3樓', '和平東路一段', null, 1580, 1500, 26, 22.5, 3, 1, 1, '3', 5, 1982, null, ['近捷運', '學區', '低公設'], 1, 'lin', 120, 'EXCLUSIVE'],
    ['SALE', 'BUILDING', 'ACTIVE', '板橋新埔捷運2房車位', '新北市', '板橋區', '新北市板橋區文化路一段266號12樓', '文化路一段', '新埔晶華', 1450, 1380, 30.2, 17.8, 2, 2, 1, '12', 18, 2012, '坡道平面', ['近捷運', '含車位', '有陽台'], 2, 'chen', 100, 'GENERAL'],
    ['SALE', 'MANSION', 'ACTIVE', '中和景安華廈4房', '新北市', '中和區', '新北市中和區景平路512號6樓', null, null, 1680, null, 38, null, 4, 2, 2, '6', 7, 1996, null, [], 3, 'wang', 80, null],
    ['SALE', 'BUILDING', 'CLOSED', '內湖科技園區3房平車', '台北市', '內湖區', '台北市內湖區成功路四段80號7樓', '成功路四段', '湖光帝景', 2350, 2250, 40.1, 25.3, 3, 2, 2, '7', 14, 2006, '坡道平面', ['近捷運', '含車位', '管理佳'], 4, 'lin', 175, 'EXCLUSIVE'],
    ['SALE', 'BUILDING', 'ACTIVE', '信義計畫區豪景4房', '台北市', '信義區', '台北市信義區松仁路100號18樓', '松仁路', '信義之星', 6880, 6500, 68.5, 42, 4, 2, 3, '18', 28, 2015, '坡道平面', ['景觀戶', '飯店式管理', '含車位', '採光好', '近捷運'], 5, 'boss', 140, 'EXCLUSIVE'],
    ['SALE', 'TOWNHOUSE', 'DEVELOPING', '新店中興路透天別墅', '新北市', '新店區', '新北市新店區中興路三段45號', '中興路三段', null, 3280, null, 62, 50, 5, 2, 4, '1-4', 4, 1998, '自有車庫', ['有庭院', '可停車'], 6, 'chen', 10, null],
    ['SALE', 'APARTMENT', 'CLOSED', '士林夜市旁公寓', '台北市', '士林區', '台北市士林區大東路60號4樓', '大東路', null, 1280, 1220, 22, 19, 2, 1, 1, '4', 5, 1980, null, ['近捷運', '生活機能佳'], 7, 'wang', 178, 'GENERAL'],
    ['SALE', 'BUILDING', 'CLOSED', '三重台北橋2房', '新北市', '三重區', '新北市三重區重新路二段78號10樓', '重新路二段', '台北橋國寶', 1320, 1260, 27.3, 16.5, 2, 2, 1, '10', 15, 2010, null, ['近捷運', '有陽台'], 8, 'chen', 90, 'EXCLUSIVE'],
    ['SALE', 'STORE', 'ACTIVE', '八德路四段金店面', '台北市', '松山區', '台北市松山區八德路四段692號1樓', '八德路四段', null, 5200, 4900, 45, 38, null, null, 1, '1', 12, 1993, null, ['三角窗', '人潮多', '適合餐飲'], 9, 'boss', 60, 'EXCLUSIVE'],
    ['RENT', 'SUITE', 'ACTIVE', '中山捷運站獨立套房', '台北市', '中山區', '台北市中山區林森北路107巷8號5樓', '林森北路', null, 16000, 15000, 9, 7.5, 1, 0, 1, '5', 7, 1990, null, ['近捷運', '可開伙', '有電梯'], 10, 'lin', 30, 'GENERAL'],
    ['RENT', 'BUILDING', 'ACTIVE', '大安森林公園2房', '台北市', '大安區', '台北市大安區復興南路一段250號8樓', '復興南路一段', '森林首席', 42000, 40000, 28, 18, 2, 1, 1, '8', 12, 2005, '機械', ['近捷運', '公園第一排', '家具家電全配', '管理佳'], 1, 'chen', 45, 'EXCLUSIVE'],
    ['RENT', 'APARTMENT', 'CLOSED', '板橋車站3房公寓', '新北市', '板橋區', '新北市板橋區中山路一段158號3樓', '中山路一段', null, 26000, 25000, 30, 27, 3, 2, 1, '3', 5, 1985, null, ['近車站', '可養寵物'], 11, 'wang', 40, 'GENERAL'],
    ['RENT', 'OFFICE', 'ACTIVE', '內湖瑞光路辦公室', '台北市', '內湖區', '台北市內湖區瑞光路513巷22號6樓', '瑞光路', null, 85000, 80000, 60, 48, null, null, 2, '6', 12, 2001, '平面', ['科技園區', '可登記公司', '含管理費'], 9, 'boss', 25, 'GENERAL'],
    ['RENT', 'MANSION', 'CLOSED', '永和頂溪2房華廈', '新北市', '永和區', '新北市永和區永和路二段210號4樓', '永和路二段', null, 22000, 21000, 24, 19, 2, 1, 1, '4', 8, 1999, null, ['近捷運', '有陽台'], 8, 'lin', 130, 'GENERAL'],
    ['SALE', 'BUILDING', 'EXPIRED', '木柵動物園景觀3房', '台北市', '文山區', '台北市文山區木柵路三段102號11樓', '木柵路三段', '貓空之星', 1880, 1800, 33, 21, 3, 2, 2, '11', 14, 2003, '坡道機械', ['景觀戶', '近捷運'], 0, 'wang', 170, 'GENERAL'],
    ['SALE', 'BUILDING', 'CLOSED', '汐止社區兩房', '新北市', '汐止區', '新北市汐止區大同路二段300號9樓', '大同路二段', '遠雄新未來', 980, 950, 25, 15, 2, 2, 1, '9', 20, 2014, null, ['社區中庭', '近火車站'], 2, 'chen', 110, 'EXCLUSIVE'],
    ['RENT', 'SUITE', 'CLOSED', '西門町捷運套房', '台北市', '萬華區', '台北市萬華區漢中街50號6樓', '漢中街', null, 15500, 15000, 8.5, 7, 1, 0, 1, '6', 9, 1992, null, ['近捷運', '可短租'], 10, 'wang', 70, 'GENERAL'],
  ];
  const listings = [];
  let sN = 0, rN = 0;
  const existing = await prisma.listing.findMany({ where: { storeId: store.id }, select: { code: true } });
  for (const c of existing) {
    const n = Number(c.code.slice(1)) || 0;
    if (c.code[0] === 'S') sN = Math.max(sN, n); else rN = Math.max(rN, n);
  }
  for (const [i, x] of L.entries()) {
    const [dealType, propertyType, status, title, city, district, address, addressPublic, community, price, floorPrice, ping, mainPing, rooms, livingRooms, bathrooms, floor, totalFloors, builtYear, parking, features, ownerIdx, agent, created, mandateType] = x;
    const createdAt = daysAgo(created);
    const sale = dealType === 'SALE';
    const lowQuality = i === 3 || i === 6;
    const l = await prisma.listing.create({
      data: {
        storeId: store.id, code: sale ? `S${String(++sN).padStart(4, '0')}` : `R${String(++rN).padStart(4, '0')}`,
        dealType, propertyType, status, title, city, district, address, addressPublic, community,
        price, floorPrice, buildingPing: ping, mainPing, rooms, livingRooms, bathrooms, floor, totalFloors, builtYear, parking,
        orientation: lowQuality ? null : ['坐北朝南', '坐東朝西', '坐南朝北', '坐西朝東'][i % 4],
        managementFee: propertyType === 'BUILDING' || propertyType === 'MANSION' ? Math.round(ping * 80) : null,
        features,
        description: lowQuality ? '屋主自住，屋況維持良好。' : `${title}，位於${district}${addressPublic ?? ''}，${features.slice(0, 3).join('、')}。\n格局方正、${rooms ? `${rooms}房` : '空間'}規劃實用，採光通風良好，生活機能完善，步行即可到達市場、超商與學校。\n${sale ? '屋主誠意出售，歡迎預約看屋。' : '可隨時入住，歡迎預約看屋。'}`,
        photos: lowQuality ? photos(i, 2) : photos(i),
        mandateType: mandateType ?? null,
        mandateStart: mandateType ? createdAt : null,
        mandateEnd: mandateType ? new Date(createdAt.getTime() + (status === 'EXPIRED' ? 150 : i === 0 ? 168 : i === 2 ? 115 : i === 10 ? 50 : 180) * DAY) : null,
        sellerFeeRate: sale ? 4 : 100, // 售：賣方 4%；租：出租方一個月（月租 100%）
        buyerFeeRate: sale ? 2 : 50,
        keyStatus: ['IN_STORE', 'NONE', 'CODE_LOCK', 'IN_STORE'][i % 4],
        keyNote: i % 4 === 2 ? '密碼 2580#' : i % 4 === 0 ? '鑰匙櫃 A-0' + (i + 1) : null,
        publicToken: token(), published: status !== 'DEVELOPING',
        ownerId: owners[ownerIdx], agentId: agents[agent], createdAt,
      },
    });
    listings.push(l);
    rec.listings.push(l.id);
  }
  save();

  // 調價、鑰匙紀錄
  await prisma.priceLog.createMany({ data: [
    { listingId: listings[5].id, oldPrice: 7280, newPrice: 6880, byName: '店長', createdAt: daysAgo(40) },
    { listingId: listings[3].id, oldPrice: 1780, newPrice: 1680, byName: '王大偉', createdAt: daysAgo(20) },
    { listingId: listings[0].id, oldPrice: 2780, newPrice: 2680, byName: '店長', createdAt: daysAgo(60) },
  ] });
  await prisma.keyLog.createMany({ data: [
    { listingId: listings[0].id, userId: agents.lin, purpose: '帶看', outAt: daysAgo(6, 14), returnedAt: daysAgo(6, 17) },
    { listingId: listings[11].id, userId: agents.chen, purpose: '帶看', outAt: daysAgo(0, 9) },
    { listingId: listings[2].id, userId: agents.chen, purpose: '量屋拍照', outAt: daysAgo(30, 10), returnedAt: daysAgo(30, 12) },
  ] });
  await prisma.listing.update({ where: { id: listings[11].id }, data: { keyStatus: 'OUT' } });

  // ── 客戶 ──
  // [名, 電話, 來源, 交易, 等級, 狀態, 區, 類型, 預算低, 預算高, 坪低, 坪高, 房, 車位, 需求, 業務, 建立天數, 下次追蹤(天後, 負=過期)]
  const C = [
    ['陳先生', '0911-111-222', '591', 'SALE', 'A', 'ACTIVE', ['松山區', '中山區', '大安區'], ['BUILDING'], 2200, 2800, 28, 40, 3, true, '小孩明年上小學，要好學區', 'boss', 60, 0],
    ['林小姐', '0922-333-444', '來電', 'SALE', 'A', 'ACTIVE', ['大安區', '中正區'], ['APARTMENT', 'MANSION'], 1300, 1700, 20, 30, 2, false, '首購，預算有限，想要近捷運', 'lin', 45, -1],
    ['黃先生夫婦', '0933-555-666', '介紹', 'SALE', 'B', 'ACTIVE', ['板橋區', '中和區', '永和區'], ['BUILDING', 'MANSION'], 1200, 1600, 25, 38, 3, true, '雙薪家庭，要有車位', 'chen', 70, 2],
    ['王太太', '0955-777-888', '來店', 'SALE', 'B', 'ACTIVE', ['信義區', '松山區'], ['BUILDING'], 5000, 7500, 50, 80, 4, true, '換屋，要景觀與管理', 'boss', 30, 3],
    ['張先生', '0966-999-000', '網路', 'SALE', 'C', 'ACTIVE', ['內湖區', '南港區'], ['BUILDING'], 1800, 2400, 30, 40, 3, true, '還在觀望，不急', 'wang', 90, 10],
    ['周小姐', '0977-123-456', '591', 'RENT', 'A', 'ACTIVE', ['中山區', '大同區'], ['SUITE'], 12000, 18000, 6, 12, 1, false, '上班族，近捷運，下個月要入住', 'lin', 10, 0],
    ['吳經理', '0988-234-567', '來電', 'RENT', 'A', 'ACTIVE', ['內湖區'], ['OFFICE'], 60000, 100000, 40, 80, null, true, '新創公司 20 人，下季要搬', 'boss', 15, 1],
    ['鄭先生', '0919-345-678', '介紹', 'RENT', 'B', 'ACTIVE', ['大安區', '信義區'], ['BUILDING'], 35000, 45000, 20, 30, 2, false, '外派主管，要家具家電全配', 'chen', 20, -2],
    ['許先生', '0928-456-789', '舊客', 'SALE', 'B', 'CLOSED', ['內湖區'], ['BUILDING'], 2200, 2400, 35, 42, 3, true, '已成交 內湖成功路', 'lin', 170, null],
    ['楊小姐', '0937-567-890', '591', 'SALE', 'B', 'CLOSED', ['士林區', '北投區'], ['APARTMENT'], 1100, 1300, 18, 25, 2, false, '已成交 士林大東路', 'wang', 180, null],
    ['蔡先生', '0956-678-901', '來店', 'SALE', 'A', 'CLOSED', ['三重區', '新莊區'], ['BUILDING'], 1200, 1400, 22, 30, 2, false, '已成交 三重重新路', 'chen', 95, null],
    ['劉小姐', '0965-789-012', '網路', 'RENT', 'B', 'CLOSED', ['板橋區'], ['APARTMENT'], 22000, 28000, 25, 35, 3, false, '已成交 板橋中山路', 'wang', 45, null],
    ['謝先生', '0975-890-123', '來電', 'SALE', 'C', 'LOST', ['文山區'], ['BUILDING'], 1500, 1800, 25, 35, 3, false, '預算不夠，暫停找房', 'wang', 150, null],
    ['何小姐', '0986-901-234', '介紹', 'SALE', 'B', 'CLOSED', ['汐止區'], ['BUILDING'], 900, 1050, 20, 30, 2, false, '已成交 汐止大同路', 'chen', 115, null],
    ['羅先生', '0912-012-345', '591', 'RENT', 'C', 'CLOSED', ['萬華區', '中正區'], ['SUITE'], 13000, 16000, 6, 10, 1, false, '已成交 西門町套房', 'wang', 75, null],
    ['江先生', '0923-135-246', '來店', 'RENT', 'B', 'CLOSED', ['永和區'], ['MANSION', 'APARTMENT'], 20000, 24000, 20, 28, 2, false, '已成交 永和頂溪', 'lin', 135, null],
  ];
  const clients = [];
  for (const [name, phone, source, dealType, grade, status, districts, propertyTypes, bMin, bMax, pMin, pMax, roomsMin, needParking, requirement, agent, created, next] of C) {
    const c = await prisma.client.create({
      data: {
        storeId: store.id, name, phone, source, dealType, grade, status,
        cities: districts.some((d) => ['板橋區', '中和區', '永和區', '三重區', '新莊區', '汐止區', '新店區'].includes(d)) ? ['新北市'] : ['台北市'],
        districts, propertyTypes, budgetMin: bMin, budgetMax: bMax, pingMin: pMin, pingMax: pMax, roomsMin, needParking, requirement,
        agentId: agents[agent], createdAt: daysAgo(created),
        lastContactAt: daysAgo(Math.max(1, Math.min(created, 5))),
        nextFollowUpAt: next == null ? null : next >= 0 ? daysLater(next, 9) : daysAgo(-next, 9),
      },
    });
    clients.push(c);
    rec.clients.push(c.id);
  }
  save();

  // 追蹤紀錄
  const fu = [
    [0, 'boss', '電話', '看了南京東路那間很有興趣，週末要帶太太來看第二次', 3], [0, 'boss', '見面', '來店聊需求，學區是第一優先', 20],
    [1, 'lin', 'LINE', '傳了師大公寓的資料，覺得價格偏高，想再談', 2], [1, 'lin', '電話', '首購貸款試算給她，可負擔 1500 萬左右', 15],
    [2, 'chen', '電話', '板橋新埔那間車位是坡道平面，很滿意，等先生休假一起看', 4],
    [3, 'boss', '見面', '信義計畫區那間景觀很喜歡，覺得 6880 萬還有空間', 6], [4, 'wang', 'LINE', '推薦內湖兩間，回覆說年後再說', 25],
    [5, 'lin', '電話', '中山套房約明天下午看', 1], [6, 'boss', '見面', '到公司拜訪，需要 50 坪以上、可登記', 5],
    [7, 'chen', 'LINE', '傳大安森林公園那間照片，要等太太來台灣再看', 7], [12, 'wang', '電話', '客戶表示預算不夠，暫停', 40],
  ];
  for (const [ci, agent, method, content, ago] of fu) {
    await prisma.followUp.create({ data: { storeId: clients[ci].storeId, clientId: clients[ci].id, userId: agents[agent], method, content, createdAt: daysAgo(ago, 15) } });
  }

  // ── 帶看 ──
  const sh = [
    // [物件, 客戶, 業務, 時間, 狀態, 喜好, 回饋]
    [0, 0, 'boss', daysAgo(12, 14), 'DONE', 4, '喜歡格局與景觀，嫌公設比高'], [0, 0, 'boss', daysLater(0, 15), 'SCHEDULED'],
    [1, 1, 'lin', daysAgo(8, 19), 'DONE', 5, '很喜歡，想出價'], [2, 2, 'chen', daysAgo(5, 11), 'DONE', 4, '車位好停，廚房小了點'],
    [2, 2, 'chen', daysLater(1, 10, 30), 'SCHEDULED'], [5, 3, 'boss', daysAgo(15, 16), 'DONE', 4, '景觀一流，價格要再談'],
    [10, 5, 'lin', daysLater(0, 18, 30), 'SCHEDULED'], [13, 6, 'boss', daysLater(2, 14), 'SCHEDULED'],
    [11, 7, 'chen', daysLater(5, 11), 'SCHEDULED'], [3, 2, 'chen', daysAgo(20, 10), 'DONE', 2, '屋齡太老，不考慮'],
    [4, 8, 'lin', daysAgo(100, 14), 'DONE', 5, '非常滿意'], [7, 9, 'wang', daysAgo(155, 15), 'DONE', 4, '價格合理'],
    [8, 10, 'chen', daysAgo(40, 11), 'DONE', 5, '馬上要下斡旋'], [12, 11, 'wang', daysAgo(10, 19), 'DONE', 4, '可以養狗很加分'],
    [15, 12, 'wang', daysAgo(120, 14), 'NO_SHOW'], [16, 13, 'chen', daysAgo(70, 10), 'DONE', 4, '社區中庭很喜歡'],
    [17, 14, 'wang', daysAgo(35, 20), 'DONE', 3, '小了點但地點好'], [14, 15, 'lin', daysAgo(118, 19), 'DONE', 4, '交通方便'],
    [0, 3, 'boss', daysAgo(25, 11), 'DONE', 3, '想要更大的'], [9, 6, 'boss', daysAgo(3, 15), 'CANCELLED'],
  ];
  for (const [li, ci, agent, at, status, interest, feedback] of sh) {
    await prisma.showing.create({ data: { storeId: store.id, listingId: listings[li].id, clientId: clients[ci].id, agentId: agents[agent], scheduledAt: at, status, interest: interest ?? null, feedback: feedback ?? null, createdAt: new Date(at.getTime() - 2 * DAY) } });
  }

  // ── 出價 ──
  const of = [
    // [物件, 客戶, 業務, 方式, 價, 斡旋金, 回價, 有效(天後), 狀態, 建立天數]
    [1, 1, 'lin', 'DEPOSIT', 1450, 100000, 1540, 2, 'PENDING', 1],
    [5, 3, 'boss', 'OFFER', 6200, null, 6650, -5, 'REJECTED', 12],
    [0, 3, 'boss', 'OFFER', 2400, null, null, -20, 'WITHDRAWN', 24],
    [4, 8, 'lin', 'DEPOSIT', 2250, 200000, 2320, -95, 'ACCEPTED', 98],
    [7, 9, 'wang', 'DEPOSIT', 1200, 100000, 1250, -152, 'ACCEPTED', 154],
    [8, 10, 'chen', 'DEPOSIT', 1250, 100000, 1290, -38, 'ACCEPTED', 39],
    [16, 13, 'chen', 'OFFER', 940, null, 960, -68, 'ACCEPTED', 69],
    [0, 0, 'boss', 'DEPOSIT', 2500, 200000, null, 3, 'PENDING', 0],
  ];
  for (const [li, ci, agent, kind, price, deposit, counter, valid, status, created] of of) {
    await prisma.offer.create({ data: { storeId: store.id, listingId: listings[li].id, clientId: clients[ci].id, agentId: agents[agent], kind, price, deposit, counterPrice: counter, validUntil: valid >= 0 ? daysLater(valid, 23) : daysAgo(-valid, 23), status, createdAt: daysAgo(created, 16) } });
  }
  await prisma.listing.update({ where: { id: listings[0].id }, data: { status: 'NEGOTIATING' } });

  // ── 成交（分散在近 6 個月，儀表板圖表才有資料） ──
  const dl = [
    // [物件, 客戶, 價, 簽約天數, 階段, 賣方費, 買方費, 分配]
    [7, 9, 1250, 150, 'HANDED_OVER', 500000, 250000, [['wang', '開發＋銷售', 100]]],
    [14, 15, 22000, 125, 'HANDED_OVER', 22000, 11000, [['lin', '開發＋銷售', 100]]],
    [4, 8, 2320, 95, 'HANDED_OVER', 928000, 464000, [['lin', '開發', 50], ['boss', '銷售', 50]]],
    [16, 13, 960, 65, 'TAX_PAID', 384000, 192000, [['chen', '開發＋銷售', 100]]],
    [8, 10, 1290, 36, 'STAMPED', 516000, 258000, [['chen', '開發', 60], ['wang', '銷售', 40]]],
    [17, 14, 15500, 30, 'HANDED_OVER', 15500, 7750, [['wang', '開發＋銷售', 100]]],
    [12, 11, 25500, 3, 'SIGNED', 25500, 12750, [['wang', '開發', 50], ['lin', '銷售', 50]]],
  ];
  for (const [li, ci, price, ago, stage, sellerFee, buyerFee, splits] of dl) {
    const signedAt = daysAgo(ago, 14);
    const total = sellerFee + buyerFee;
    const order = ['SIGNED', 'STAMPED', 'TAX_PAID', 'HANDED_OVER'];
    const idx = order.indexOf(stage);
    const d = await prisma.deal.create({
      data: {
        storeId: store.id, listingId: listings[li].id, clientId: clients[ci].id, dealType: listings[li].dealType, price, signedAt, stage,
        stampedAt: idx >= 1 ? new Date(signedAt.getTime() + 7 * DAY) : null,
        taxPaidAt: idx >= 2 ? new Date(signedAt.getTime() + 20 * DAY) : null,
        handoverAt: idx >= 3 ? new Date(signedAt.getTime() + 35 * DAY) : null,
        sellerFee, buyerFee, createdAt: signedAt,
        splits: { create: splits.map(([a, role, pct], k) => ({ userId: agents[a], role, percent: pct, amount: k === 0 ? total - splits.slice(1).reduce((t, s) => t + Math.round((total * s[2]) / 100), 0) : Math.round((total * pct) / 100) })) },
      },
    });
    rec.deals.push(d.id);
  }
  save();

  // ── 開發紀錄 ──
  const pr = [
    // [屋主, 電話, 交易, 類型, 縣市, 區, 地址, 社區, 期望, 來源, 狀態, 業務, 下次追蹤, 備註, 紀錄]
    ['周文彬', '0963-777-888', 'SALE', 'TOWNHOUSE', '新北市', '新店區', '新北市新店區中興路三段45號', null, 3300, '轉介', 'SIGNED', 'chen', null, '家族共有透天，已簽一般委託', [['拜訪', '到府拜訪，家族同意出售', 15], ['電話', '確認委託條件，下週簽約', 12]]],
    ['趙先生', '0912-888-777', 'SALE', 'BUILDING', '台北市', '中山區', '台北市中山區民生東路二段141號8樓', '民生華城', 2300, '踩線', 'CONTACTING', 'lin', 0, '社區公告欄看到屋主自售', [['電話', '屋主自售中，先不考慮委託，答應下週再聊', 6]]],
    ['孫太太', '0935-246-135', 'SALE', 'APARTMENT', '台北市', '大安區', '台北市大安區師大路93巷6號2樓', null, 1650, '網路（591 屋主自售）', 'VISITED', 'lin', 2, '591 屋主自售三個月沒賣掉', [['電話', '約看屋', 10], ['看屋', '屋況不錯，屋主開價偏高，提供附近實價給她參考', 4]]],
    ['錢先生', '0921-357-246', 'RENT', 'BUILDING', '台北市', '信義區', '台北市信義區基隆路一段380號15樓', '台北信義', 48000, '舊客戶', 'CONTACTING', 'boss', -1, '舊客戶，房子要出租', [['LINE', '租客年底到期，要找新租客', 3]]],
    ['馮小姐', '0918-147-258', 'SALE', 'MANSION', '新北市', '永和區', '新北市永和區竹林路120號5樓', null, null, '社區駐點', 'NEW', 'wang', 1, '社區駐點登記，想了解行情', []],
    ['衛先生', '0939-258-369', 'SALE', 'STORE', '台北市', '松山區', '台北市松山區饒河街150號1樓', null, 4500, '電話開發', 'LOST', 'boss', null, '已委託別家專任', [['電話', '已委託其他家專任三個月', 30]]],
    ['蔣先生', '0952-369-147', 'SALE', 'BUILDING', '新北市', '板橋區', '新北市板橋區縣民大道二段7號20樓', '板橋新站', 2100, '電話開發', 'CONTACTING', 'chen', 4, '工作調職要賣', [['電話', '有意願，先寄行情分析', 8]]],
    ['沈小姐', '0961-753-951', 'RENT', 'SUITE', '台北市', '中正區', '台北市中正區羅斯福路三段210號7樓', null, 14000, '踩線', 'NEW', 'wang', 0, '大樓門口貼出租', []],
  ];
  for (const [ownerName, phone, dealType, propertyType, city, district, address, community, expectedPrice, source, status, agent, next, note, logs] of pr) {
    const p = await prisma.prospect.create({
      data: {
        storeId: store.id, agentId: agents[agent], ownerName, phone, dealType, propertyType, city, district, address, community, expectedPrice, source, status, note,
        nextAt: next == null ? null : next >= 0 ? daysLater(next, 9) : daysAgo(-next, 9),
        lastContactAt: logs.length ? daysAgo(logs[logs.length - 1][2]) : null,
        listingId: status === 'SIGNED' ? listings[6].id : null,
        createdAt: daysAgo(logs.length ? logs[0][2] + 2 : 1),
        logs: { create: logs.map(([method, content, ago]) => ({ method, content, userId: agents[agent], createdAt: daysAgo(ago, 15) })) },
      },
    });
    rec.prospects.push(p.id);
  }
  save();

  // ── 文件 ──
  fs.mkdirSync(DOC_DIR, { recursive: true });
  const docs = [
    [0, '委託書', 'mandate.pdf', '南京首璽-專任委託書.pdf', '專任 6 個月'], [0, '不動產說明書', 'disclosure.pdf', '南京首璽-不動產說明書.pdf', null],
    [1, '委託書', 'mandate.pdf', '師大公寓-專任委託書.pdf', null], [1, '要約書', 'offer.pdf', '林小姐-斡旋金收據與要約.pdf', '斡旋金 10 萬'],
    [2, '委託書', 'mandate.pdf', '新埔晶華-一般委託書.pdf', null], [4, '委託書', 'mandate.pdf', '湖光帝景-專任委託書.pdf', null],
    [4, '不動產說明書', 'disclosure.pdf', '湖光帝景-不動產說明書.pdf', null], [5, '委託書', 'mandate.pdf', '信義之星-專任委託書.pdf', null],
    [9, '委託書', 'mandate.pdf', '八德路店面-專任委託書.pdf', null], [11, '委託書', 'mandate.pdf', '森林首席-出租委託書.pdf', null],
    [8, '委託書', 'mandate.pdf', '台北橋國寶-專任委託書.pdf', null], [16, '委託書', 'mandate.pdf', '遠雄新未來-專任委託書.pdf', null],
  ];
  for (const [li, kind, src, name, note] of docs) {
    const file = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.pdf`;
    const buf = fs.readFileSync(path.join(HERE, 'docs', src));
    fs.writeFileSync(path.join(DOC_DIR, file), buf);
    const d = await prisma.listingDocument.create({ data: { storeId: store.id, listingId: listings[li].id, kind, name, path: file, size: buf.length, mime: 'application/pdf', note, uploadedById: listings[li].agentId } });
    rec.docs.push(d.id);
  }
  save();

  console.log(`✅ 範例資料建立完成：業務 3 位、屋主 ${owners.length}、物件 ${listings.length}、客戶 ${clients.length}、帶看 ${sh.length}、出價 ${of.length}、成交 ${dl.length}、開發 ${pr.length}、文件 ${docs.length}`);
  console.log(`業務帳號：lin@${domain}、chen@${domain}、wang@${domain}　密碼：${password}`);
}

async function remove(recordFile) {
  if (!fs.existsSync(recordFile)) throw new Error('沒有範例資料紀錄，無法刪除');
  const rec = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
  const docs = await prisma.listingDocument.findMany({ where: { id: { in: rec.docs } } });
  for (const d of docs) fs.rmSync(path.join(DOC_DIR, path.basename(d.path)), { force: true });
  await prisma.listingDocument.deleteMany({ where: { id: { in: rec.docs } } });
  await prisma.prospect.deleteMany({ where: { id: { in: rec.prospects } } });
  await prisma.deal.deleteMany({ where: { id: { in: rec.deals } } });
  await prisma.client.deleteMany({ where: { id: { in: rec.clients } } }); // 追蹤、帶看、出價一起刪
  await prisma.deal.deleteMany({ where: { listingId: { in: rec.listings } } });
  await prisma.listing.deleteMany({ where: { id: { in: rec.listings } } });
  await prisma.owner.deleteMany({ where: { id: { in: rec.owners } } });
  await prisma.user.deleteMany({ where: { id: { in: rec.users } } });
  fs.rmSync(recordFile);
  console.log('✅ 已刪除範例資料');
}

main().catch((e) => { console.error('❌', e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
