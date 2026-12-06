import api from '../api/client';

/** 下載需要登入的檔案（帶 token） */
export async function downloadAuthed(url: string, fallbackName: string, inline = false) {
  const r = await api.get(url, { responseType: 'blob' });
  const blobUrl = URL.createObjectURL(r.data);
  if (inline) {
    window.open(blobUrl, '_blank');
  } else {
    const cd = String(r.headers['content-disposition'] ?? '');
    const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = m ? decodeURIComponent(m[1]) : fallbackName;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

/** 匯出 Excel 按鈕用：帶目前的篩選條件下載 */
export async function exportXlsx(path: string, params: Record<string, string | boolean | undefined | null>, name: string) {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, v === true ? '1' : String(v)); });
  await downloadAuthed(`${path}${p.toString() ? `?${p}` : ''}`, `${name}.xlsx`);
}
