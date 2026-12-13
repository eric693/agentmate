import { useState } from 'react';
import api from '../api/client';
import { Client } from '../types';
import { CITIES, CLIENT_SOURCES, PROPERTY_TYPES, toDateInput } from '../lib/labels';
import { AgentSelect, Chips, Field, Modal } from './ui';
import { useAuth } from '../context/AuthContext';
import { can } from '../lib/permissions';
import { TW_DISTRICTS, idNoProblem, parseTwAddress } from '../lib/twAddress';

export default function ClientForm({ client, onClose, onSaved }: { client?: (Client & { asOwner?: unknown }) | null; onClose: () => void; onSaved: (c: Client) => void }) {
  const { user } = useAuth();
  const [f, setF] = useState<Record<string, any>>({
    name: client?.name ?? '', phone: client?.phone ?? '', lineId: client?.lineId ?? '', source: client?.source ?? '來電',
    idNo: client?.idNo ?? '', address: client?.address ?? '', alsoOwner: false,
    guarantorName: client?.guarantorName ?? '', guarantorPhone: client?.guarantorPhone ?? '', guarantorIdNo: client?.guarantorIdNo ?? '',
    dealType: client?.dealType ?? 'SALE', grade: client?.grade ?? 'B', status: client?.status ?? 'ACTIVE',
    cities: client?.cities ?? [], districts: client?.districts ?? [], propertyTypes: client?.propertyTypes ?? [],
    budgetMin: client?.budgetMin ?? '', budgetMax: client?.budgetMax ?? '', pingMin: client?.pingMin ?? '', pingMax: client?.pingMax ?? '',
    roomsMin: client?.roomsMin ?? '', needParking: client?.needParking ?? false, maxAge: client?.maxAge ?? '',
    requirement: client?.requirement ?? '', note: client?.note ?? '',
    nextFollowUpAt: toDateInput(client?.nextFollowUpAt ?? (client ? null : new Date(Date.now() + 2 * 86400000))),
    agentId: client?.agentId ?? user?.id ?? '',
  });
  const [err, setErr] = useState('');
  const [dup, setDup] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const unit = f.dealType === 'SALE' ? '萬' : '元/月';
  const rent = f.dealType === 'RENT';
  const region = parseTwAddress(f.address);
  const idErr = idNoProblem(f.idNo);
  const gIdErr = idNoProblem(f.guarantorIdNo);
  // 需求行政區：依選的縣市列出可選的區（不在清單裡的舊資料也保留）
  const districtOptions = [...new Set([...(f.cities as string[]).flatMap((c) => TW_DISTRICTS[c] ?? []), ...(f.districts as string[])])];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      const body = {
        ...f,
        // 縣市取消後，不屬於任何已選縣市的行政區一起拿掉
        districts: (f.districts as string[]).filter((d) => !(f.cities as string[]).length || (f.cities as string[]).some((c) => (TW_DISTRICTS[c] ?? []).includes(d))),
        nextFollowUpAt: f.nextFollowUpAt ? new Date(`${f.nextFollowUpAt}T09:00:00`).toISOString() : null,
        allowDuplicate: dup,
      };
      const { data } = client ? await api.put(`/clients/${client.id}`, body) : await api.post('/clients', body);
      onSaved(data);
    } catch (e: any) {
      setErr(e.response?.data?.error ?? '儲存失敗');
      if (e.response?.status === 409) setDup(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={client ? `編輯客戶 ${client.name}` : '新增客戶'} onClose={onClose} wide>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="姓名 *"><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} required /></Field>
          <Field label="電話 *"><input className="input" value={f.phone} onChange={(e) => { set('phone', e.target.value); setDup(false); }} required /></Field>
          <Field label="LINE ID"><input className="input" value={f.lineId} onChange={(e) => set('lineId', e.target.value)} /></Field>
          <Field label="來源">
            <select className="input" value={f.source} onChange={(e) => set('source', e.target.value)}>{CLIENT_SOURCES.map((s) => <option key={s}>{s}</option>)}</select>
          </Field>
          <Field label="需求">
            <select className="input" value={f.dealType} onChange={(e) => set('dealType', e.target.value)}><option value="SALE">買屋</option><option value="RENT">租屋</option></select>
          </Field>
          <Field label="等級">
            <select className="input" value={f.grade} onChange={(e) => set('grade', e.target.value)}>
              <option value="A">A 積極，近期會買</option><option value="B">B 有需求，持續追蹤</option><option value="C">C 觀望</option>
            </select>
          </Field>
          {client && (
            <Field label="狀態">
              <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
                <option value="ACTIVE">追蹤中</option><option value="CLOSED">已成交</option><option value="LOST">流失／暫停</option>
              </select>
            </Field>
          )}
          {can(user, 'clients_all') && <Field label="負責業務"><AgentSelect value={f.agentId} onChange={(v) => set('agentId', v)} /></Field>}
          <Field label="身分證字號">
            <input className="input uppercase" value={f.idNo} onChange={(e) => set('idNo', e.target.value.toUpperCase())} placeholder="A123456789" maxLength={10} />
            {idErr && <p className="text-xs text-orange-600 mt-1">{idErr}</p>}
          </Field>
          <Field label="聯絡地址（自動分區）" className="col-span-2 sm:col-span-3">
            <input className="input" value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="新北市板橋區文化路一段 100 號" />
            {f.address && <p className={`text-xs mt-1 ${region.district ? 'text-green-600' : 'text-gray-400'}`}>{region.district ? `✓ 自動分到：${region.city}${region.district}` : '請從縣市開始寫，系統才能自動分區'}</p>}
          </Field>
        </div>

        {rent && (
          <div className="bg-blue-50/60 rounded-xl p-3 space-y-2">
            <div className="text-sm font-semibold text-gray-700">保證人（租屋）</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Field label="保證人姓名"><input className="input" value={f.guarantorName} onChange={(e) => set('guarantorName', e.target.value)} /></Field>
              <Field label="保證人電話"><input className="input" value={f.guarantorPhone} onChange={(e) => set('guarantorPhone', e.target.value)} /></Field>
              <Field label="保證人身分證字號">
                <input className="input uppercase" value={f.guarantorIdNo} onChange={(e) => set('guarantorIdNo', e.target.value.toUpperCase())} maxLength={10} />
                {gIdErr && <p className="text-xs text-orange-600 mt-1">{gIdErr}</p>}
              </Field>
            </div>
          </div>
        )}

        {!client?.asOwner && (
          <label className="flex items-center gap-2 text-sm text-gray-700 bg-warm rounded-xl px-3 py-2">
            <input type="checkbox" checked={f.alsoOwner} onChange={(e) => set('alsoOwner', e.target.checked)} />
            這位客戶同時也是屋主（有房子要賣／出租）— 會一併建立屋主資料
          </label>
        )}

        <div className="bg-warm rounded-xl p-3 space-y-3">
          <div className="text-sm font-semibold text-gray-700">需求條件（系統用來自動配對物件）</div>
          <Field label="縣市（不選＝不限）"><Chips options={CITIES.slice(0, 16).map((c) => [c, c])} value={f.cities} onChange={(v) => set('cities', v)} /></Field>
          <Field label="行政區（不選＝不限）">
            {districtOptions.length ? <Chips options={districtOptions.map((d) => [d, d])} value={f.districts} onChange={(v) => set('districts', v)} />
              : <p className="text-xs text-gray-400">先選上面的縣市，就會列出可以點選的行政區</p>}
          </Field>
          <Field label="類型（不選＝不限）"><Chips options={Object.entries(PROPERTY_TYPES)} value={f.propertyTypes} onChange={(v) => set('propertyTypes', v)} /></Field>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label={`預算下限（${unit}）`}><input className="input" type="number" value={f.budgetMin} onChange={(e) => set('budgetMin', e.target.value)} /></Field>
            <Field label={`預算上限（${unit}）`}><input className="input" type="number" value={f.budgetMax} onChange={(e) => set('budgetMax', e.target.value)} /></Field>
            <Field label="坪數下限"><input className="input" type="number" value={f.pingMin} onChange={(e) => set('pingMin', e.target.value)} /></Field>
            <Field label="坪數上限"><input className="input" type="number" value={f.pingMax} onChange={(e) => set('pingMax', e.target.value)} /></Field>
            <Field label="至少幾房"><input className="input" type="number" value={f.roomsMin} onChange={(e) => set('roomsMin', e.target.value)} /></Field>
            <Field label="屋齡上限（年）"><input className="input" type="number" value={f.maxAge} onChange={(e) => set('maxAge', e.target.value)} /></Field>
            <label className="flex items-center gap-2 text-sm text-gray-600 col-span-2 self-end pb-2">
              <input type="checkbox" checked={f.needParking} onChange={(e) => set('needParking', e.target.checked)} />需要車位
            </label>
          </div>
          <Field label="其他需求"><input className="input" placeholder="要近學區、可養寵物…" value={f.requirement} onChange={(e) => set('requirement', e.target.value)} /></Field>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="下次追蹤日"><input className="input" type="date" value={f.nextFollowUpAt} onChange={(e) => set('nextFollowUpAt', e.target.value)} /></Field>
          <Field label="備註" className="sm:col-span-2"><input className="input" value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
        </div>
        {err && <p className="text-sm text-red-500">{err}{dup && '。確定是不同人、要另外建立，請再按一次儲存。'}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">取消</button>
          <button type="submit" disabled={saving} className="btn-primary flex-1 disabled:opacity-60">{saving ? '儲存中...' : '儲存'}</button>
        </div>
      </form>
    </Modal>
  );
}
