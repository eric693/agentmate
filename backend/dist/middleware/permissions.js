"use strict";
// 模組權限：業務（STAFF）只能呼叫有權限模組的 API。店長不受限。
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_STAFF_MODULES = exports.MODULE_KEYS = exports.MODULES = void 0;
exports.moduleForPath = moduleForPath;
exports.sanitizePermissions = sanitizePermissions;
exports.MODULES = [
    { key: 'dashboard', label: '總覽與行事曆' },
    { key: 'prospects', label: '開發紀錄（潛在屋主）' },
    { key: 'listings', label: '物件（含鑰匙、調價、文件、實價登錄）' },
    { key: 'owners', label: '屋主' },
    { key: 'clients', label: '客戶與追蹤' },
    { key: 'clients_all', label: '可看全店客戶（未勾只看自己負責的）' },
    { key: 'showings', label: '帶看' },
    { key: 'offers', label: '出價' },
    { key: 'deals', label: '成交' },
    { key: 'repairs', label: '維修管理（報修、派工、請款、備品）' },
    { key: 'leases', label: '租約管理（房客合約、收租、物業資料）' },
    { key: 'reports', label: '業績報表（全店）' },
    { key: 'settings', label: '設定（店家資料、LINE 綁定）' },
];
exports.MODULE_KEYS = exports.MODULES.map((m) => m.key);
/** 新增業務時預設勾選的模組 */
exports.DEFAULT_STAFF_MODULES = ['dashboard', 'prospects', 'listings', 'owners', 'clients', 'showings', 'offers', 'deals'];
/**
 * API 路徑前綴 → 模組。依序比對，先中先贏。
 * 沒列到的路徑（例如 /auth/me、/line/binding、/me/*）只要登入即可。
 */
const PATH_MODULES = [
    [/^\/(dashboard|calendar)/, 'dashboard'],
    [/^\/prospects/, 'prospects'],
    [/^\/(listings|realprice)/, 'listings'],
    [/^\/owners/, 'owners'],
    [/^\/clients/, 'clients'],
    [/^\/showings/, 'showings'],
    [/^\/offers/, 'offers'],
    [/^\/deals/, 'deals'],
    [/^\/repairs/, 'repairs'],
    [/^\/leases/, 'leases'],
    [/^\/reports/, 'reports'],
    [/^\/settings/, 'settings'],
];
function moduleForPath(path) {
    for (const [re, key] of PATH_MODULES)
        if (re.test(path))
            return key;
    return null;
}
function sanitizePermissions(input) {
    if (!Array.isArray(input))
        return [];
    return [...new Set(input.filter((k) => typeof k === 'string' && exports.MODULE_KEYS.includes(k)))];
}
