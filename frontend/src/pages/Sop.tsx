// SOP 流程：01 新進員工報到（打勾清單＋店長看進度）、02 帶看→簽約→點交流程、公司組織圖
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, CheckCheck } from 'lucide-react';
import api from '../api/client';
import { Page } from '../components/Layout';
import { Empty } from '../components/ui';
import { ProgressBar, SopChecklist } from '../components/SopChecklist';
import { DEAL_SOP, ONBOARDING_SOP, SHOWING_SOP, SopSection, SopState } from '../lib/sop';
import { fmtDate } from '../lib/labels';
import { isAdmin } from '../lib/permissions';
import { useAuth } from '../context/AuthContext';

type Row = { id: string; name: string; active: boolean; createdAt: string; onboarding: SopState | null; progress: { done: number; total: number } };

export default function Sop() {
  const [tab, setTab] = useState<'onboard' | 'flow' | 'org'>('onboard');
  return (
    <Page title="SOP 流程" sub="新進員工報到・帶看簽約點交・公司組織">
      <div className="flex gap-2 mb-4 overflow-x-auto">
        {([['onboard', '01 新進員工報到'], ['flow', '02 帶看・簽約・點交'], ['org', '公司與組織圖']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ${tab === k ? 'bg-brand text-white' : 'bg-white text-gray-600 border border-gray-100'}`}>{l}</button>
        ))}
      </div>
      {tab === 'onboard' && <Onboarding />}
      {tab === 'flow' && <Flow />}
      {tab === 'org' && <Org />}
    </Page>
  );
}

// ══ 01 新進員工報到 ═══════════════════════════════════════════
function Onboarding() {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.get('/sop/onboarding').then((r) => {
      setRows(r.data);
      if (!admin && r.data[0]) setOpen(r.data[0].id);
    }).catch(() => setRows([]));
  }, [admin]);

  async function change(id: string, body: Record<string, unknown>) {
    setErr('');
    try {
      const r = await api.put(`/sop/onboarding/${admin ? id : 'me'}`, body);
      setRows((rs) => rs!.map((x) => (x.id === id ? { ...x, onboarding: r.data.onboarding, progress: r.data.progress } : x)));
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
    }
  }

  if (!rows) return <div className="text-sm text-gray-400 py-10 text-center">載入中...</div>;

  const intro = (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 mb-4 text-sm text-gray-600">
      報到當天上午：行政與門禁、環境導覽、加入 LINE 群組、認識對接窗口；下午：下載常用 APP 與系統、認識公司起源與組織圖。
      {admin ? '每位業務帳號都有一張報到清單，新人或帶新人的同事、會計都可以幫忙打勾，店長在這裡看進度。' : '完成一項就勾一項，店長看得到進度。'}
    </div>
  );

  if (!admin) {
    const me = rows[0];
    if (!me) return <Empty>找不到你的報到清單</Empty>;
    return (
      <>
        {intro}
        <div className="bg-white rounded-2xl border border-gray-100 p-4">
          <div className="mb-4"><ProgressBar {...me.progress} /></div>
          <SopChecklist defs={ONBOARDING_SOP} state={me.onboarding} onChange={(b) => change(me.id, b)} />
          {err && <p className="text-sm text-red-500 mt-3">{err}</p>}
        </div>
      </>
    );
  }

  return (
    <>
      {intro}
      {rows.length === 0 ? (
        <Empty>還沒有業務帳號。到「帳號權限」新增業務後，這裡會出現他的報到清單。</Empty>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => {
            const expanded = open === r.id;
            const full = r.progress.done === r.progress.total;
            return (
              <div key={r.id} className={`bg-white rounded-2xl border border-gray-100 ${r.active ? '' : 'opacity-60'}`}>
                <button onClick={() => setOpen(expanded ? null : r.id)} className="w-full p-4 flex items-center gap-3 text-left">
                  {expanded ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
                  <div className="w-28 min-w-0">
                    <div className="font-medium text-gray-800 truncate">{r.name}</div>
                    <div className="text-xs text-gray-400">{fmtDate(r.createdAt)} 建立{r.active ? '' : '・停用'}</div>
                  </div>
                  <div className="flex-1"><ProgressBar {...r.progress} /></div>
                  {full && <span className="text-xs text-green-600">已完成</span>}
                </button>
                {expanded && (
                  <div className="px-4 pb-4 border-t border-gray-50 pt-3">
                    {!full && (
                      <div className="flex justify-end mb-2">
                        <button onClick={() => { if (confirm(`把 ${r.name} 的報到清單全部勾選？（老員工或已完成報到時用）`)) change(r.id, { all: true }); }} className="text-xs text-gray-500 hover:text-brand flex items-center gap-1">
                          <CheckCheck className="w-3.5 h-3.5" />全部勾選
                        </button>
                      </div>
                    )}
                    <SopChecklist defs={ONBOARDING_SOP} state={r.onboarding} onChange={(b) => change(r.id, b)} />
                    {err && <p className="text-sm text-red-500 mt-3">{err}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

// ══ 02 帶看 → 簽約 → 點交 ═════════════════════════════════════
function pick(defs: SopSection[], ids: string[]) {
  return defs.filter((s) => ids.includes(s.id));
}

function SectionList({ sections }: { sections: SopSection[] }) {
  return (
    <div className="space-y-3">
      {sections.map((s) => (
        <div key={s.id}>
          <div className="text-sm font-semibold text-gray-700">{s.title}{s.who && <span className="ml-2 text-xs font-normal text-gray-400">{s.who}</span>}</div>
          <ul className="mt-1 space-y-0.5">
            {s.items.map((i) => (
              <li key={i.key} className="text-sm text-gray-600 flex gap-1.5">
                <span className="text-brand">・</span>
                <span>
                  {i.text ? `記錄${i.label}` : i.label}
                  {i.rentOnly && <span className="text-xs text-gray-400">（租賃）</span>}
                  {i.hint && <span className="text-xs text-gray-400">　{i.hint}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Step({ n, title, tone, children }: { n: string; title: string; tone?: 'gray'; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 ${tone === 'gray' ? 'bg-gray-200 text-gray-600' : 'bg-brand text-white'}`}>{n}</div>
      <div className="flex-1 bg-white rounded-2xl border border-gray-100 p-4 mb-3">
        <div className="font-semibold text-gray-800 mb-2">{title}</div>
        {children}
      </div>
    </div>
  );
}

function Flow() {
  return (
    <div>
      <div className="bg-white rounded-2xl border border-gray-100 p-4 mb-4 text-sm text-gray-600">
        每一筆帶看、成交都有自己的檢核表：到 <Link to="/showings" className="text-brand">帶看</Link>、<Link to="/deals" className="text-brand">成交</Link> 按該筆的「SOP」打勾。
        簽約後 15 日（業務實績登錄）、30 日（實價登錄）沒勾完，系統會在右下角通知並 LINE 提醒。
      </div>
      <Step n="1" title="例行工作">
        <ul className="space-y-1 text-sm text-gray-600">
          <li><span className="text-brand">・</span>實地走訪，認識物業與競品分析（公司房源管道：591 或 NAS 照片，可先看已退租的空房）</li>
          <li><span className="text-brand">・</span>認房時同步確認：租雜、報稅、寵物、垃圾代收條件</li>
        </ul>
      </Step>
      <Step n="2" title="帶看"><SectionList sections={pick(SHOWING_SOP, ['prep', 'notice', 'deposit'])} /></Step>
      <div className="grid lg:grid-cols-2 gap-x-4">
        <Step n="3" title="簽約點交"><SectionList sections={pick(DEAL_SOP, ['pre', 'sign', 'handover', 'special'])} /></Step>
        <Step n="4" title="不簽約" tone="gray">
          <SectionList sections={pick(SHOWING_SOP, ['nosign'])} />
          <p className="text-xs text-gray-400 mt-3">新物件釋出時，系統會依客戶需求跳出配對建議，再推播給這些客戶。</p>
        </Step>
      </div>
      <Step n="5" title="簽約完"><SectionList sections={pick(DEAL_SOP, ['after'])} /></Step>
    </div>
  );
}

// ══ 公司與組織圖 ═════════════════════════════════════════════
const ORG: { name: string; lead?: string; depts: { name: string; people: string[] }[] }[] = [
  {
    name: '紫硯空間設計',
    depts: [{ name: '設計', people: ['設計總監 黃業翔（翔哥）', '資深設計師 Gary、慧姐', '室內設計助理 家睿'] }],
  },
  {
    name: '沐築不動產租賃管理顧問有限公司', lead: '負責人 阿尚旻（旻哥）',
    depts: [
      { name: '業務部（長租）', people: ['租管師 佩怡', '業務顧問 Jeff', '業務顧問 品孜'] },
      { name: '業務部（短租）', people: ['主管 Ariel', '助理 欣玲', '清潔夥伴 小葉'] },
      { name: '會計部', people: ['棠蘋'] },
      { name: '視覺設計部', people: ['軟裝師 Scott'] },
      { name: '行銷部', people: ['美術／資訊 Weber', '媒體廣告 Jeff'] },
      { name: '工務部', people: ['水電專業 阿廷'] },
    ],
  },
  { name: '回聚玩旅', depts: [{ name: '', people: ['主管 郁嵐'] }] },
];

function Org() {
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-gray-100 p-4 text-sm text-gray-600">公司跨足三個產業：① 紫硯空間設計　② 沐築不動產租賃管理　③ 回聚玩旅。新人報到當天下午由窗口介紹公司起源與各部門。</div>
      {ORG.map((c, i) => (
        <div key={c.name} className="bg-white rounded-2xl border border-gray-100 p-4">
          <div className="flex items-baseline gap-2 mb-3">
            <span className="w-6 h-6 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
            <span className="font-semibold text-gray-800">{c.name}</span>
            {c.lead && <span className="text-sm text-gray-500">{c.lead}</span>}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {c.depts.map((d) => (
              <div key={d.name || c.name} className="bg-warm rounded-xl p-3">
                {d.name && <div className="text-xs font-semibold text-brand mb-1">{d.name}</div>}
                {d.people.map((p) => <div key={p} className="text-sm text-gray-700">{p}</div>)}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
