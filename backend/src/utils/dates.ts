// 日期工具。伺服器跑在 UTC，但業務日以台北時間為準。
const TZ = 'Asia/Taipei';

export function taipeiYMD(d: Date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** 台北時間今天 00:00 */
export function startOfTodayTaipei(now: Date = new Date()) {
  return new Date(`${taipeiYMD(now)}T00:00:00+08:00`);
}

/** 台北時間某月 1 號 00:00（month 1-12） */
export function startOfMonthTaipei(year: number, month: number) {
  return new Date(`${year}-${String(month).padStart(2, '0')}-01T00:00:00+08:00`);
}

export const DAY_MS = 86400000;

/** 給使用者看的台北時間：12/5 14:30 */
export function fmtTaipei(d: Date, withTime = true) {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: TZ, month: 'numeric', day: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  }).format(d);
}
