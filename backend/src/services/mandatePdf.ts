// 產生委託書 PDF（線上簽署後自動歸檔）。條款依內政部「不動產委託銷售／出租契約書範本」重點精簡。
import PDFDocument from 'pdfkit';

const FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc';
const FONT_NAME = 'NotoSansCJKtc-Regular';
const BOLD = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc';
const BOLD_NAME = 'NotoSansCJKtc-Bold';

export type MandateTerms = {
  dealType: 'SALE' | 'RENT';
  mandateType: 'EXCLUSIVE' | 'GENERAL';
  start: string; // YYYY-MM-DD
  end: string;
  price: number | null; // 售：萬元；租：元／月
  feeRate: number | null; // 賣方（出租方）服務費 %；出租時為「月租金的幾成」以 % 表示
  listingCode: string;
  title: string;
  address: string;
  community?: string | null;
  propertyType?: string | null;
  buildingPing?: number | null;
  landPing?: number | null;
  parking?: string | null;
  ownerName: string;
  ownerPhone?: string | null;
  storeName: string;
  agentName: string;
  agentPhone?: string | null;
  extra?: string | null; // 其他約定事項
};

export const MANDATE_TYPE_ZH = { EXCLUSIVE: '專任委託', GENERAL: '一般委託' };

export function priceZh(t: MandateTerms) {
  if (t.price == null) return '另議';
  return t.dealType === 'SALE' ? `新臺幣 ${t.price.toLocaleString()} 萬元整` : `每月新臺幣 ${t.price.toLocaleString()} 元整`;
}

export function feeZh(t: MandateTerms) {
  if (t.feeRate == null) return '依雙方另行約定';
  return t.dealType === 'SALE'
    ? `成交價的 ${t.feeRate}%（依內政部規定，買賣雙方合計不超過成交價 6%）`
    : `一個月租金的 ${t.feeRate}%（依內政部規定，出租、承租雙方合計不超過一個半月租金）`;
}

/** 條款（簽署頁和 PDF 共用，確保屋主看到的就是歸檔的內容） */
export function mandateClauses(t: MandateTerms): [string, string][] {
  const sale = t.dealType === 'SALE';
  const verb = sale ? '銷售' : '出租';
  const ex = t.mandateType === 'EXCLUSIVE';
  return [
    ['委託標的', `${t.address}${t.community ? `（${t.community}）` : ''}${t.buildingPing ? `，建物權狀 ${t.buildingPing} 坪` : ''}${t.landPing ? `，土地 ${t.landPing} 坪` : ''}${t.parking ? `，車位：${t.parking}` : ''}。物件編號 ${t.listingCode}。`],
    [`委託${verb}價格`, `${priceZh(t)}。受託人應以此價格對外${verb}；如有買方（承租方）出價低於委託價格，受託人應告知委託人，由委託人決定是否同意。`],
    ['委託期間', `自 ${t.start} 起至 ${t.end} 止。期間屆滿未成交者，本委託自動失效，雙方得另行續約。`],
    ['委託種類', ex
      ? `專任委託：委託期間內，委託人不得另行委託其他仲介業${verb}本標的，亦不得自行${verb}予受託人介紹之對象；違反者，視為受託人已完成仲介，委託人應支付約定之服務報酬。`
      : `一般委託：委託期間內，委託人得同時委託其他仲介業或自行${verb}。`],
    ['服務報酬', `${feeZh(t)}。於${sale ? '買賣契約' : '租賃契約'}簽訂時，由委託人支付予受託人。未成交者，受託人不得收取任何費用。`],
    ['受託人義務', `受託人應盡善良管理人之注意義務，據實提供市場行情與實價登錄資料，定期向委託人回報帶看、出價情形；製作不動產說明書並經委託人確認後，始得交付買方（承租方）。`],
    ['委託人義務', `委託人應據實告知標的現況（含有無漏水、海砂屋、輻射屋、凶宅、違建、占用、租約或抵押等），並提供權狀、謄本等必要文件。因隱匿致受託人或第三人受損害者，委託人應負賠償責任。`],
    ['個人資料', `受託人僅於本委託目的範圍內蒐集、處理及利用委託人之個人資料，並依個人資料保護法妥善保管。`],
    ['契約審閱', `本委託書於委託人收受（首次開啟）時起，有三日以上之審閱期間。委託人於審閱期滿前簽署者，係已充分了解本委託書內容並出於自願。`],
    ['電子簽署', `雙方同意以電子方式簽署本委託書，其效力與書面簽名蓋章相同（電子簽章法第 4、9 條）。簽署時以傳送至委託人手機之簡訊驗證碼，或其他經雙方同意之方式確認簽署人身分；簽署歷程（時間、IP、驗證紀錄）與文件雜湊值併同保存，以確保內容完整未經竄改。委託人得隨時向受託人索取本委託書副本。`],
    ...(t.extra ? [['其他約定', t.extra] as [string, string]] : []),
  ];
}

export async function buildMandatePdf(t: MandateTerms, sig: {
  signerName: string; signerIdNo: string | null; signedAt: Date; ip: string; ua: string; image: Buffer; hash: string;
  otp?: { phone: string; verifiedAt: Date } | null; // 簡訊驗證結果
  otpSkipReason?: string | null; // 未使用簡訊驗證的原因
  viewedAt?: Date | null; // 首次開啟（審閱期起算）
  reviewWaived?: boolean; // 未滿三日審閱期即簽署
  events?: { at: Date; label: string; ip?: string; note?: string }[]; // 簽署歷程
}): Promise<Buffer> {
  const tw = (d: Date) => new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d).replace(/[\s\u2000-\u200f\u202f\u205f\u3000]+/g, ' ');
  const doc = new PDFDocument({ size: 'A4', margins: { top: 56, bottom: 56, left: 60, right: 60 }, info: { Title: `委託書 ${t.listingCode}` } });
  doc.registerFont('R', FONT, FONT_NAME);
  doc.registerFont('B', BOLD, BOLD_NAME);
  const chunks: Buffer[] = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on('end', () => r(Buffer.concat(chunks))));

  const title = t.dealType === 'SALE' ? '不動產委託銷售契約書' : '不動產委託出租契約書';
  doc.font('B').fontSize(18).text(title, { align: 'center' });
  doc.font('R').fontSize(10).fillColor('#666').text(`${MANDATE_TYPE_ZH[t.mandateType]}・物件編號 ${t.listingCode}・${t.title}`, { align: 'center' });
  doc.moveDown(1).fillColor('#000').fontSize(11);
  doc.text(`委託人（以下稱甲方）：${t.ownerName}${t.ownerPhone ? `　電話：${t.ownerPhone}` : ''}`);
  doc.text(`受託人（以下稱乙方）：${t.storeName}　承辦業務：${t.agentName}${t.agentPhone ? `　電話：${t.agentPhone}` : ''}`);
  doc.moveDown(0.5).text(`甲方委託乙方${t.dealType === 'SALE' ? '銷售' : '出租'}下列不動產，雙方同意訂定條款如下：`);
  doc.moveDown(0.5);
  mandateClauses(t).forEach(([h, body], i) => {
    doc.font('B').fontSize(11).text(`第 ${i + 1} 條　${h}`);
    doc.font('R').fontSize(10.5).text(body, { indent: 0, lineGap: 2 });
    doc.moveDown(0.5);
  });

  // 簽名欄
  if (doc.y > 600) doc.addPage();
  doc.moveDown(0.5).font('B').fontSize(11).text('立約人');
  const y = doc.y + 6;
  doc.font('R').fontSize(10.5);
  doc.text(`甲方（委託人）：${sig.signerName}`, 60, y);
  if (sig.signerIdNo) doc.text(`身分證字號：${sig.signerIdNo}`, 60, y + 18);
  doc.text('簽名：', 60, y + 40);
  doc.image(sig.image, 100, y + 32, { fit: [200, 80] });
  doc.text(`乙方（受託人）：${t.storeName}`, 330, y);
  doc.text(`承辦業務：${t.agentName}`, 330, y + 18);
  doc.text(`簽署日期：${new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'long', timeStyle: 'short', hour12: false }).format(sig.signedAt).replace(/[\s\u2000-\u200f\u202f\u205f\u3000]+/g, ' ')}`, 60, y + 124);

  // 電子簽署紀錄
  doc.moveDown(2).fontSize(8).fillColor('#888');
  doc.text('— 電子簽署紀錄 —', 60);
  doc.text(`簽署時間（UTC）：${sig.signedAt.toISOString()}　IP：${sig.ip}`);
  doc.text(`裝置：${sig.ua.slice(0, 140)}`);
  doc.text(`委託條件雜湊（SHA-256）：${sig.hash}`);
  doc.text(sig.otp
    ? `身分驗證：簡訊驗證碼傳送至委託人手機 ${sig.otp.phone}，於 ${tw(sig.otp.verifiedAt)}（台北時間）驗證成功`
    : `身分驗證：未使用簡訊驗證（原因：${sig.otpSkipReason || '未填'}）`);
  if (sig.viewedAt) {
    const days = Math.floor((sig.signedAt.getTime() - sig.viewedAt.getTime()) / 86400000);
    doc.text(`契約審閱：委託人於 ${tw(sig.viewedAt)} 首次開啟，於 ${tw(sig.signedAt)} 簽署（約 ${days} 日）${sig.reviewWaived ? '；未滿三日審閱期，委託人勾選已充分審閱並自願提前簽署' : ''}`);
  }
  if (sig.events?.length) {
    doc.moveDown(0.3).text('簽署歷程（台北時間）：');
    for (const e of sig.events) doc.text(`　${tw(e.at)}　${e.label}${e.note ? `（${e.note}）` : ''}${e.ip ? `　IP ${e.ip}` : ''}`);
  }
  doc.moveDown(0.3);
  doc.text('本文件由 AgentMate 房仲系統於委託人完成線上簽署時自動產生並歸檔。');
  doc.end();
  return done;
}
