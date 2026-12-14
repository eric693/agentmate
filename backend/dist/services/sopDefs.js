"use strict";
// SOP 清單定義（前後端共用，前端 frontend/src/lib/sop.ts 內容相同）
// 來源：沐築業務部 01 新進員工報到 SOP、02 帶看簽約點交 SOP 流程圖
// item key 一旦上線就不要改（勾選進度用 key 存），文字可以改。
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEAL_SOP = exports.SHOWING_SOP = exports.ONBOARDING_SOP = void 0;
exports.sopSections = sopSections;
exports.sopChecks = sopChecks;
exports.sopProgress = sopProgress;
// ══ 01 新進員工報到 ═══════════════════════════════════════════
exports.ONBOARDING_SOP = [
    {
        id: 'before', title: '報到前準備', who: '新人自備',
        items: [
            { key: 'bank', label: '中國信託存摺', hint: '薪資轉帳用' },
            { key: 'idcopy', label: '身分證正反面影本' },
            { key: 'easycard', label: '悠遊卡', hint: '設定門禁卡用' },
        ],
    },
    {
        id: 'admin', title: '行政與門禁', who: '窗口：會計',
        items: [
            { key: 'form', label: '填寫新進員工報到資料' },
            { key: 'door', label: '門禁卡設定完成' },
        ],
    },
    {
        id: 'tour', title: '環境導覽', who: '窗口：業務部租管師',
        items: [
            { key: 'tour_boss', label: '老闆辦公室' },
            { key: 'tour_seat', label: '部門座位區' },
            { key: 'tour_docs', label: '常用文件區' },
            { key: 'tour_meeting', label: '會議室' },
            { key: 'tour_pantry', label: '茶水間與洗手間' },
        ],
    },
    {
        id: 'line', title: '加入 LINE 群組',
        items: [
            { key: 'line_all', label: '紫硯、沐築公司內討論區', hint: '加入後歡迎與自我介紹' },
            { key: 'line_sales', label: '沐築業務群' },
            { key: 'line_ads', label: '沐築廣告名單專區' },
        ],
    },
    {
        id: 'contacts', title: '認識業務必要對接窗口',
        items: [
            { key: 'ct_boss', label: '老闆：晏哥' },
            { key: 'ct_sales', label: '業務部：佩怡、品孜' },
            { key: 'ct_acct', label: '會計部：棠蘋' },
            { key: 'ct_works', label: '工務部：阿廷' },
            { key: 'ct_design', label: '視覺設計部：軟裝師 Scott' },
        ],
    },
    {
        id: 'apps', title: '下載常用 APP 與系統', who: '窗口：業務部租管師',
        items: [
            { key: 'app_591', label: '591 房屋交易' },
            { key: 'app_power', label: '住戶用電管家 App' },
            { key: 'app_taipower', label: '台灣電力 App' },
            { key: 'app_water', label: '台灣自來水／台北自來水事業處 App' },
            { key: 'xls_lease', label: '長租合約 Excel 表單' },
            { key: 'xls_ads', label: '廣告名單專區 Excel 表單' },
            { key: 'app_agentmate', label: '業務報表：登入 AgentMate（本系統）', hint: '設定頁綁定 LINE，才收得到帶看、到期通知' },
        ],
    },
    {
        id: 'apps2', title: '下載常用 APP 與系統', who: '窗口：行銷 Weber',
        items: [
            { key: 'app_timetree', label: 'TimeTree' },
            { key: 'app_gdrive', label: 'Google Drive' },
            { key: 'oa_tenant', label: '沐築（房客）官方 LINE@' },
            { key: 'oa_owner', label: '沐築（業主）官方 LINE@' },
        ],
    },
    {
        id: 'company', title: '認識公司',
        items: [{ key: 'org', label: '已閱讀公司起源、跨足產業與組織圖', hint: '在「SOP 流程」頁的組織圖' }],
    },
];
// ══ 02 帶看（每筆帶看一張） ═══════════════════════════════════
exports.SHOWING_SOP = [
    {
        id: 'prep', title: '出發前準備',
        items: [
            { key: 'contract', label: '帶契約書' },
            { key: 'receipt', label: '帶收據' },
            { key: 'lock', label: '確認門禁／電子鎖密碼' },
            { key: 'safety', label: '安全報備', hint: '告知主管或同事帶看時間、地點、客戶' },
        ],
    },
    {
        id: 'notice', title: '帶看時說明', who: '預告規範，避免入住後爭議',
        items: [
            { key: 'rules', label: '生活公約' },
            { key: 'subsidy', label: '租金補貼' },
            { key: 'pet', label: '寵物規定' },
            { key: 'power', label: '電費儲值規則' },
            { key: 'clean', label: '入退住清潔規範' },
        ],
    },
    {
        id: 'deposit', title: '付斡旋或定金・談條件',
        items: [
            { key: 'ask_deposit', label: '確認是否付斡旋或定金' },
            { key: 'terms', label: '房客要談的條件', text: true },
            { key: 'report', label: '已彙報主管，與房東協調確認後再收定' },
        ],
    },
    {
        id: 'nosign', title: '沒有簽約時',
        items: [
            { key: 'reason', label: '不簽約的理由', text: true },
            { key: 'line_tag', label: '官方 LINE@ 建立標籤', hint: '例如［帶看未果］［追蹤-觀望中］' },
            { key: 'match', label: '更新客戶需求（客需媒合）', hint: '有新物件時系統會跳配對建議，再推播給客戶' },
        ],
    },
];
// ══ 02 簽約點交（每筆成交一張） ═══════════════════════════════
exports.DEAL_SOP = [
    {
        id: 'pre', title: '簽約前準備',
        items: [
            { key: 'photo', label: '先到現場拍照並上傳 NAS' },
            { key: 'print', label: '照片放入合約書一起列印' },
            { key: 'notify', label: '通知承租人準備：二押一租＋服務費＋電費儲值 1,000 元＋身分證正本＋影本正反面 1 份', rentOnly: true },
        ],
    },
    {
        id: 'sign', title: '簽約時收款與文件',
        items: [
            { key: 'pay_deposit', label: '收押金（二個月）', rentOnly: true },
            { key: 'pay_rent', label: '收第一個月租金', rentOnly: true },
            { key: 'pay_fee', label: '收服務費' },
            { key: 'pay_power', label: '收電費儲值 1,000 元', rentOnly: true },
            { key: 'id_check', label: '身分證正本驗證＋影本正反面 1 份' },
            { key: 'receipt', label: '開立收據' },
            { key: 'cash', label: '款項處理：現金繳回會計／轉帳請客戶傳截圖到官方 LINE@' },
            { key: 'group', label: '業務 LINE 群組填單回報，請會計查覆' },
        ],
    },
    {
        id: 'handover', title: '入住點交', who: '點交完畢 3 項交付',
        items: [
            { key: 'condition', label: '入住點交＋屋況拍照' },
            { key: 'keys', label: '鑰匙／磁卡交付' },
            { key: 'smartlock', label: '教電子鎖使用（變更密碼、更換電池）' },
            { key: 'power_app', label: '協助下載「住戶用電管家 App」', rentOnly: true },
        ],
    },
    {
        id: 'special', title: '客戶特殊需求',
        items: [
            { key: 'special', label: '需求內容', text: true },
            { key: 'furn_out', label: '不要某些軟裝或家具 → 已回報主管確認收回，再找軟裝師', hint: '沒有這項需求也可以直接勾' },
            { key: 'furn_in', label: '要增加家具 → 已找房東協調意願，再回覆客戶', hint: '沒有這項需求也可以直接勾' },
            { key: 'repair', label: '維修問題 → 現場拍照、列待修清單，當日交給工務部', hint: '可直接到「維修」開報修單' },
        ],
    },
    {
        id: 'after', title: '簽約完成',
        items: [
            { key: 'to_manager', label: '合約書交給租管師確認與建檔' },
            { key: 'filing15', label: '業務實績登錄（包租／代管）', hint: '簽約後 15 日內', dueDays: 15, rentOnly: true },
            { key: 'filing30', label: '實價登錄（包租／居間）', hint: '簽約後 30 日內', dueDays: 30 },
        ],
    },
];
function sopSections(defs, dealType) {
    return defs
        .map((s) => ({ ...s, items: s.items.filter((i) => !(i.rentOnly && dealType === 'SALE')) }))
        .filter((s) => s.items.length);
}
/** 需要打勾的項目 */
function sopChecks(defs, dealType) {
    return sopSections(defs, dealType).flatMap((s) => s.items.filter((i) => !i.text));
}
function sopProgress(defs, state, dealType) {
    const c = (state ?? {}).c ?? {};
    const items = sopChecks(defs, dealType);
    return { done: items.filter((i) => c[i.key]).length, total: items.length };
}
