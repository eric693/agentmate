// 物件資料完整度與各平台刊登文案
import { PROPERTY_TYPES, layoutText, priceText } from './labels';

type L = Record<string, any>;

export interface Check { label: string; ok: boolean; weight: number; tip: string }

/** 物件資料完整度：資料越完整，刊登曝光與客戶詢問越好；也提醒委託書要歸檔 */
export function completeness(l: L) {
  const docs: string[] = (l.documents ?? []).map((d: any) => d.kind);
  const land = l.propertyType === 'LAND' || l.propertyType === 'PARKING';
  const checks: Check[] = [
    { label: '照片 5 張以上', ok: (l.photos?.length ?? 0) >= 5, weight: 20, tip: `目前 ${l.photos?.length ?? 0} 張，平台上照片多的物件點閱率高很多` },
    { label: '價格', ok: l.price != null, weight: 10, tip: '填開價' },
    { label: '坪數', ok: l.buildingPing != null || (land && l.landPing != null), weight: 10, tip: '填權狀坪數' },
    { label: '格局', ok: land || l.rooms != null, weight: 5, tip: '填房廳衛' },
    { label: '樓層', ok: land || !!l.floor, weight: 5, tip: '填所在樓層／總樓層' },
    { label: '屋齡', ok: land || l.builtYear != null, weight: 5, tip: '填建築完成年' },
    { label: '物件介紹 80 字以上', ok: (l.description ?? '').length >= 80, weight: 10, tip: '寫生活機能、交通、屋況亮點' },
    { label: '特色標籤 3 個以上', ok: (l.features?.length ?? 0) >= 3, weight: 5, tip: '例：近捷運、有陽台、採光好' },
    { label: '對外地址（路段）', ok: !!l.addressPublic, weight: 5, tip: '分享頁與刊登用，例：中山區南京東路二段' },
    { label: '屋主資料', ok: !!l.ownerId || !!l.owner, weight: 5, tip: '連結屋主' },
    { label: '委託期間', ok: !!l.mandateEnd, weight: 10, tip: '填委託起訖日，系統才會提醒到期' },
    { label: '委託書已上傳', ok: docs.includes('委託書'), weight: 10, tip: '到「文件」分頁上傳簽好的委託書' },
  ];
  const total = checks.reduce((t, c) => t + c.weight, 0);
  const got = checks.filter((c) => c.ok).reduce((t, c) => t + c.weight, 0);
  const score = Math.round((got / total) * 100);
  return { score, checks, missing: checks.filter((c) => !c.ok) };
}

export const scoreCls = (s: number) => (s >= 80 ? 'bg-green-100 text-green-700' : s >= 60 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-600');

// ── 刊登文案 ──────────────────────────────────────────────
function specLines(l: L) {
  const sale = l.dealType === 'SALE';
  const age = l.builtYear ? new Date().getFullYear() - l.builtYear : null;
  return [
    ['類型', PROPERTY_TYPES[l.propertyType]],
    ['格局', layoutText(l)],
    ['權狀坪數', l.buildingPing ? `${Number(l.buildingPing)} 坪` : ''],
    ['主建物', l.mainPing ? `${Number(l.mainPing)} 坪` : ''],
    ['土地坪數', l.landPing ? `${Number(l.landPing)} 坪` : ''],
    ['樓層', l.floor ? `${l.floor}${l.totalFloors ? ` / ${l.totalFloors}` : ''} 樓` : ''],
    ['屋齡', age != null ? `${age} 年` : ''],
    ['車位', l.parking ?? ''],
    ['座向', l.orientation ?? ''],
    ['管理費', l.managementFee ? `${Number(l.managementFee).toLocaleString()} 元/月` : ''],
    ['社區', l.community ?? ''],
    ['單價', sale && l.price && l.buildingPing ? `${(Number(l.price) / Number(l.buildingPing)).toFixed(1)} 萬/坪` : ''],
  ].filter(([, v]) => v) as [string, string][];
}

export interface PostingText { key: string; name: string; hint: string; title?: string; body: string }

export function postingTexts(l: L, agent: { name?: string; phone?: string | null } | null, storeName?: string | null): PostingText[] {
  const sale = l.dealType === 'SALE';
  const price = priceText(l.dealType, l.price);
  const area = `${l.city ?? ''}${l.district ?? ''}${l.addressPublic ? ` ${l.addressPublic}` : ''}`;
  const spec = specLines(l);
  const feats: string[] = l.features ?? [];
  const contact = [agent?.name ? `${storeName ? `${storeName} ` : ''}${agent.name}` : storeName, agent?.phone].filter(Boolean).join(' ');
  const shortSpec = [l.buildingPing ? `${Number(l.buildingPing)}坪` : '', layoutText(l), l.floor ? `${l.floor}樓` : ''].filter(Boolean).join('・');
  const title591 = `${l.community || l.district || ''}${feats[0] ? `｜${feats[0]}` : ''}｜${shortSpec}`.slice(0, 30);
  const desc = (l.description ?? '').trim();

  return [
    {
      key: '591', name: '591 房屋交易', hint: '標題限 30 字；規格欄位請照下方填，介紹貼到「屋況說明」',
      title: title591,
      body: [
        `【${sale ? '出售' : '出租'}】${l.title}`,
        `📍 ${area}`,
        `💰 ${price}`,
        '',
        ...spec.map(([k, v]) => `▸ ${k}：${v}`),
        feats.length ? `\n✨ 特色：${feats.join('、')}` : '',
        desc ? `\n${desc}` : '',
        contact ? `\n📞 ${contact}` : '',
        `物件編號 ${l.code}`,
      ].filter((x) => x !== '').join('\n'),
    },
    {
      key: 'housefun', name: '好房網', hint: '標題 30 字內；「物件介紹」欄貼內文，特色可勾選對應標籤',
      title: `${l.title}｜${shortSpec}`.slice(0, 30),
      body: [
        `■ ${l.title}（${sale ? '出售' : '出租'}）`,
        `■ ${area}`,
        `■ ${sale ? '總價' : '租金'}：${price}`,
        '',
        ...spec.map(([k, v]) => `・${k}：${v}`),
        feats.length ? `\n【特色】${feats.join('／')}` : '',
        desc ? `\n【物件介紹】\n${desc}` : '',
        contact ? `\n【聯絡】${contact}` : '',
        `物件編號 ${l.code}`,
      ].filter((x) => x !== '').join('\n'),
    },
    {
      key: 'rakuya', name: '樂屋網', hint: '標題 25 字內；「物件特色」欄可貼特色，「詳細介紹」貼內文',
      title: `${l.title}｜${shortSpec}`.slice(0, 25),
      body: [
        `${l.title}（${sale ? '售' : '租'} ${price}）`,
        area,
        '',
        '【物件資訊】',
        ...spec.map(([k, v]) => `${k}：${v}`),
        feats.length ? `\n【物件特色】\n${feats.map((f) => `・${f}`).join('\n')}` : '',
        desc ? `\n【詳細介紹】\n${desc}` : '',
        contact ? `\n洽詢：${contact}` : '',
      ].filter((x) => x !== '').join('\n'),
    },
    {
      key: 'fb', name: 'Facebook 社團／粉專', hint: '口語、加表情符號，結尾附分享頁連結',
      body: [
        `🏠 ${sale ? '好屋出售' : '優質出租'}｜${l.title}`,
        `📍 ${area}`,
        `💰 ${price}${sale && l.price && l.buildingPing ? `（約 ${(Number(l.price) / Number(l.buildingPing)).toFixed(1)} 萬/坪）` : ''}`,
        shortSpec ? `📐 ${shortSpec}` : '',
        feats.length ? `\n${feats.map((f) => `✅ ${f}`).join('\n')}` : '',
        desc ? `\n${desc.slice(0, 300)}${desc.length > 300 ? '…' : ''}` : '',
        l.shareUrl ? `\n👉 看照片與詳細資料：${l.shareUrl}` : '',
        contact ? `📞 ${contact}（歡迎私訊預約看屋）` : '',
        `\n#${(l.district ?? '').replace(/區$/, '')}${sale ? '買房' : '租屋'} #${PROPERTY_TYPES[l.propertyType] ?? ''} #${l.city ?? ''}${sale ? '房屋' : '租屋'}`,
      ].filter((x) => x !== '').join('\n'),
    },
    {
      key: 'line', name: 'LINE 傳給客戶', hint: '短版，適合直接傳給配對到的客戶',
      body: [
        `【${l.title}】${price}`,
        `${area}・${shortSpec}`,
        feats.slice(0, 3).join('・'),
        l.shareUrl ?? '',
      ].filter(Boolean).join('\n'),
    },
  ];
}
