// 画面に依存しない計算と検証。金額はすべて円の整数。

export const CATEGORIES = ['食事', 'カフェ・飲み物', '衣類', '日用品', '趣味・娯楽', 'サブスク', '交通', 'その他'];
export const KINDS = { skip: '買わなかった', save: '節約した' };
export const SIZES = [
  { label: '小', note: '1,000円未満', min: 0, max: 1000 },
  { label: '中', note: '1万円未満', min: 1000, max: 10000 },
  { label: '大', note: '1万円以上', min: 10000, max: Infinity },
];
const MAX_YEN = 999_999_999;

export const yen = (n) => '¥' + n.toLocaleString('ja-JP');

/** 「１，２００円」のような入力も受け付ける。金額として読めなければ null。 */
export function parseAmount(text) {
  const s = String(text ?? '').normalize('NFKC').replace(/[,\s¥\\円]/g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n <= MAX_YEN ? n : null;
}

export const saved = (e) => e.price - e.paid;
export const total = (entries) => entries.reduce((sum, e) => sum + saved(e), 0);

const pad = (n) => String(n).padStart(2, '0');
/** 端末の現地時間での YYYY-MM-DD（toISOString は UTC なので朝9時まで前日になる）。 */
export const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = (date) => date.slice(0, 7);
export function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number);
  return monthOf(dateKey(new Date(y, m - 1 + by, 1)));
}
export const inMonth = (entries, month) => entries.filter((e) => monthOf(e.date) === month);

export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d)) === s;
}

/** 記録として正しければ必要な項目だけを返し、不正なら null を返す。 */
export function cleanEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { id, kind, name, price, category, date, memo, createdAt } = raw;
  const paid = kind === 'skip' ? 0 : raw.paid;
  const yenOk = (n) => Number.isInteger(n) && n >= 0 && n <= MAX_YEN;
  if (typeof id !== 'string' || !id || !Object.hasOwn(KINDS, kind)) return null;
  if (typeof name !== 'string' || !name.trim()) return null;
  if (!yenOk(price) || !yenOk(paid) || price <= paid) return null;
  if (typeof date !== 'string' || !isDate(date)) return null;
  return {
    id, kind, name: name.trim().slice(0, 100), price, paid, date,
    category: CATEGORIES.includes(category) ? category : 'その他',
    memo: typeof memo === 'string' ? memo.trim().slice(0, 500) : '',
    createdAt: Number.isFinite(createdAt) ? createdAt : 0,
  };
}

export const emptyState = () => ({ version: 1, goal: 0, entries: [] });

/** 保存データやバックアップの文字列を読む。形式が違えば例外を投げる。 */
export function parseState(json) {
  const data = JSON.parse(json);
  if (!data || data.version !== 1 || !Array.isArray(data.entries)) throw new Error('形式が違います');
  const entries = data.entries.map(cleanEntry);
  if (entries.includes(null)) throw new Error('読み取れない記録があります');
  const goal = Number.isInteger(data.goal) && data.goal >= 0 && data.goal <= MAX_YEN ? data.goal : 0;
  return { version: 1, goal, entries };
}

/** バックアップを足し込む。同じ id は今ある記録を優先する。 */
export function mergeState(current, incoming) {
  const seen = new Set(current.entries.map((e) => e.id));
  const added = [];
  for (const e of incoming.entries) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    added.push(e);
  }
  return {
    state: { ...current, goal: current.goal || incoming.goal, entries: [...current.entries, ...added] },
    added: added.length,
  };
}

export const newestFirst = (entries) =>
  [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

/** 2回以上記録したものを、回数の多い順に。内容は最後に記録したときのもの。 */
export function frequent(entries, limit = 4) {
  const groups = new Map();
  for (const e of newestFirst(entries)) {
    const key = e.kind + '\n' + e.name;
    const g = groups.get(key);
    if (g) g.count++;
    else groups.set(key, { entry: e, count: 1 });
  }
  return [...groups.values()].filter((g) => g.count > 1).sort((a, b) => b.count - a.count).slice(0, limit).map((g) => g.entry);
}

export function byMonth(entries, lastMonth, count) {
  return Array.from({ length: count }, (_, i) => {
    const month = shiftMonth(lastMonth, i - count + 1);
    return { month, total: total(inMonth(entries, month)) };
  });
}

export const bySize = (entries) => SIZES.map((s) => {
  const hit = entries.filter((e) => saved(e) >= s.min && saved(e) < s.max);
  return { ...s, count: hit.length, total: total(hit) };
});

export const byCategory = (entries) => CATEGORIES.map((label) => {
  const hit = entries.filter((e) => e.category === label);
  return { label, count: hit.length, total: total(hit) };
}).filter((c) => c.count).sort((a, b) => b.total - a.total);
