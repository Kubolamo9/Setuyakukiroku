import * as L from './lib.js';

const KEY = 'setuyakukiroku';
const $ = (id) => document.getElementById(id);
const editor = $('editor');
const settings = $('settings');
const form = editor.querySelector('form');
const settingsForm = settings.querySelector('form');

const today = () => L.dateKey(new Date());
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

let state = load();
let month = L.monthOf(today());
let editing = null; // 編集中の記録。新規なら null

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// ---- 保存 ----
function load() {
  const raw = localStorage.getItem(KEY);
  if (raw === null) return L.emptyState();
  try {
    return L.parseState(raw);
  } catch {
    // 読めないデータを次の保存で上書きして失わないよう、別名で残す
    localStorage.setItem(`${KEY}-broken-${Date.now()}`, raw);
    queueMicrotask(() => toast('保存データを読めませんでした。元のデータは別に残してあります'));
    return L.emptyState();
  }
}

function commit(next) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    toast('保存できませんでした。端末の空き容量やブラウザの設定を確認してください');
    return false;
  }
  state = next;
  render();
  return true;
}

let toastTimer;
function toast(message, undo) {
  const box = $('toast');
  const button = box.querySelector('button');
  box.querySelector('span').textContent = message;
  button.hidden = !undo;
  button.onclick = () => { box.classList.remove('on'); undo(); };
  box.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('on'), 6000);
}

const without = (id) => ({ ...state, entries: state.entries.filter((e) => e.id !== id) });

function addEntry(entry) {
  if (!commit({ ...state, entries: [...state.entries, entry] })) return false;
  toast(`${L.yen(L.saved(entry))} を記録しました`, () => commit(without(entry.id)));
  return true;
}

// ---- 表示 ----
const monthLabel = (m) => `${Number(m.slice(0, 4))}年${Number(m.slice(5))}月`;

function split(entries) {
  const of = (kind) => L.yen(L.total(entries.filter((e) => e.kind === kind)));
  return `${entries.length}件　買わなかった\u00a0${of('skip')}　節約した\u00a0${of('save')}`;
}

function bar(label, note, value, max) {
  const fill = el('div', { className: 'fill' });
  fill.style.width = `${max ? (value / max) * 100 : 0}%`;
  return el('div', { className: 'row' },
    el('span', {}, label, el('small', { textContent: note })),
    el('span', { className: 'value', textContent: L.yen(value) }),
    el('div', { className: 'track' }, fill));
}

function render() {
  const current = L.monthOf(today());
  const entries = L.inMonth(state.entries, month);
  const sum = L.total(entries);
  $('month').textContent = monthLabel(month);
  $('next').disabled = month >= current;
  $('month-total').textContent = L.yen(sum);
  $('month-split').textContent = split(entries);

  $('goal').hidden = !state.goal;
  if (state.goal) {
    $('goal-fill').style.width = `${Math.min(100, (sum / state.goal) * 100)}%`;
    $('goal-text').textContent = sum >= state.goal
      ? `目標 ${L.yen(state.goal)} を達成`
      : `目標 ${L.yen(state.goal)} まで あと ${L.yen(state.goal - sum)}`;
  }

  const again = month === current ? L.frequent(state.entries) : [];
  $('again').hidden = !again.length;
  $('again-list').replaceChildren(...again.map((e) => el('button', {
    type: 'button', className: 'chip',
    onclick: () => addEntry({ ...e, id: newId(), date: today(), memo: '', createdAt: Date.now() }),
  }, e.name, el('b', { textContent: L.yen(L.saved(e)) }))));

  renderList(entries);
  renderReview(current);
}

function renderList(entries) {
  if (!entries.length) {
    $('list').replaceChildren(el('p', {
      className: 'empty',
      textContent: state.entries.length ? 'この月の記録はありません。' : '我慢したコーヒー1杯でも、見送ったコート1着でも。最初の1件を記録してみてください。',
    }));
    return;
  }
  const nodes = [];
  let day;
  for (const e of L.newestFirst(entries)) {
    if (e.date !== day) {
      day = e.date;
      const label = new Date(`${day}T00:00`).toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' });
      nodes.push(el('h3', { textContent: label }));
    }
    const detail = [L.KINDS[e.kind], e.category, e.memo].filter(Boolean).join('・');
    const amount = el('span', { className: 'amount' }, L.yen(L.saved(e)));
    if (e.kind === 'save') amount.append(el('small', { textContent: `${L.yen(e.price)} → ${L.yen(e.paid)}` }));
    nodes.push(el('button', { type: 'button', className: 'entry', onclick: () => openEditor(e) },
      el('span', {}, e.name, el('small', { textContent: detail })), amount));
  }
  $('list').replaceChildren(...nodes);
}

function renderReview(current) {
  $('all-total').textContent = L.yen(L.total(state.entries));
  $('all-split').textContent = split(state.entries);
  const months = L.byMonth(state.entries, current, 6);
  const recent = state.entries.filter((e) => L.monthOf(e.date) >= months[0].month && L.monthOf(e.date) <= current);
  const sizes = L.bySize(recent);
  const categories = L.byCategory(recent);
  const max = (rows) => Math.max(...rows.map((r) => r.total));
  $('by-month').replaceChildren(...months.map((m) => bar(monthLabel(m.month), '', m.total, max(months))));
  $('by-size').replaceChildren(...sizes.map((s) => bar(s.label, `${s.note}・${s.count}件`, s.total, max(sizes))));
  $('by-category').replaceChildren(...(categories.length
    ? categories.map((c) => bar(c.label, `${c.count}件`, c.total, max(categories)))
    : [el('p', { className: 'sub', textContent: 'まだ記録がありません。' })]));
}

// ---- 記録フォーム ----
$('categories').append(...L.CATEGORIES.map((c) =>
  el('label', {}, el('input', { type: 'radio', name: 'category', value: c }), el('span', { textContent: c }))));

function openEditor(entry = null) {
  editing = entry;
  const f = form.elements;
  $('editor-title').textContent = entry ? '記録を直す' : '記録する';
  f.kind.value = entry?.kind ?? 'skip';
  f.name.value = entry?.name ?? '';
  f.price.value = entry ? entry.price.toLocaleString('ja-JP') : '';
  f.paid.value = entry?.paid ? entry.paid.toLocaleString('ja-JP') : '';
  f.category.value = entry?.category ?? 'その他';
  f.date.value = entry?.date ?? today();
  f.date.max = today();
  f.memo.value = entry?.memo ?? '';
  $('delete').hidden = !entry;
  $('error').textContent = '';
  updateForm();
  editor.showModal();
  if (!entry) f.name.focus();
}

const paidValue = () => (form.elements.paid.value.trim() ? L.parseAmount(form.elements.paid.value) : 0);

function updateForm() {
  const f = form.elements;
  const isSave = f.kind.value === 'save';
  $('paid-field').hidden = !isSave;
  $('price-label').textContent = isSave ? '本来の額' : '値段';
  const paid = isSave ? paidValue() : 0;
  const amount = L.parseAmount(f.price.value) - paid;
  // 小さな出費は1回分では実感しにくいので、続けたときの額を見せる
  $('hint').textContent = paid !== null && amount > 0 && amount < 10000
    ? `${isSave ? `${L.yen(amount)} の節約。` : ''}週に1回なら、1年で ${L.yen(amount * 52)}`
    : '';
}
form.addEventListener('input', updateForm);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const f = form.elements;
  const kind = f.kind.value;
  const price = L.parseAmount(f.price.value);
  const paid = kind === 'save' ? paidValue() : 0;
  const fail = (field, message) => { $('error').textContent = message; field.focus(); };
  if (!f.name.value.trim()) return fail(f.name, '「なにを」を入力してください');
  if (!price) return fail(f.price, '金額を1円以上の数字で入力してください');
  if (paid === null) return fail(f.paid, '払った額を数字で入力してください');
  if (paid >= price) return fail(f.paid, '払った額は、本来の額より小さくしてください');
  if (!L.isDate(f.date.value) || f.date.value > today()) return fail(f.date, '今日までの日付を選んでください');

  const entry = L.cleanEntry({
    id: editing?.id ?? newId(), createdAt: editing?.createdAt ?? Date.now(),
    kind, name: f.name.value, price, paid, category: f.category.value, date: f.date.value, memo: f.memo.value,
  });
  month = L.monthOf(entry.date);
  const ok = editing
    ? commit({ ...state, entries: state.entries.map((e) => (e.id === entry.id ? entry : e)) })
    : addEntry(entry);
  if (ok) {
    editor.close();
    showView('log');
  } else {
    $('error').textContent = '保存できませんでした。端末の空き容量やブラウザの設定を確認してください';
  }
});

$('delete').onclick = () => {
  const removed = editing;
  if (!commit(without(removed.id))) return;
  editor.close();
  toast('削除しました', () => commit({ ...state, entries: [...state.entries, removed] }));
};

// ---- 設定 ----
$('open-settings').onclick = () => {
  settingsForm.elements.goal.value = state.goal ? state.goal.toLocaleString('ja-JP') : '';
  $('goal-error').textContent = '';
  settings.showModal();
};

settingsForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = settingsForm.elements.goal.value.trim();
  const goal = text ? L.parseAmount(text) : 0;
  if (goal === null) {
    $('goal-error').textContent = '目標額を数字で入力してください';
    return;
  }
  if (commit({ ...state, goal })) settings.close();
});

$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: `setuyakukiroku-${today()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};
$('import').onclick = () => $('import-file').click();
$('import-file').onchange = async ({ target }) => {
  const file = target.files[0];
  if (!file) return;
  try {
    const { state: next, added } = L.mergeState(state, L.parseState(await file.text()));
    if (commit(next)) {
      settings.close();
      toast(added ? `${added}件を読み込みました` : '新しい記録はありませんでした');
    }
  } catch {
    $('goal-error').textContent = 'このファイルは読み込めません。書き出したバックアップを選んでください';
  }
  target.value = '';
};

// ---- 画面操作 ----
function showView(name) {
  for (const b of document.querySelectorAll('[data-view]')) {
    const on = b.dataset.view === name;
    $(b.dataset.view).hidden = !on;
    b.toggleAttribute('aria-current', on);
    if (on) b.setAttribute('aria-current', 'page');
  }
  scrollTo(0, 0);
}
for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => showView(b.dataset.view);
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
$('prev').onclick = () => { month = L.shiftMonth(month, -1); render(); };
$('next').onclick = () => { month = L.shiftMonth(month, 1); render(); };
$('add').onclick = () => openEditor();

// 別タブでの変更と、開いたまま日付が変わった場合に追従する
addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); render(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

render();
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
