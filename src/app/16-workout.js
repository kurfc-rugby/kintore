  // ===== src/app/16-workout.js：やったメニュー（任意の種目・重さ・回数・セット・自己ベスト・履歴のワンタップ・下書き） =====
  // ---------- やったメニュー（トレーニング内容。任意） ----------
  // 選手が自分で、その日にやった種目・重さ・回数・セットを残す（入れなくても「実施した」は動画だけで付く）。
  // 見られるのは本人と幹部（管理者・マネージャー・主将・副主将）だけ。サーバーの workouts／saveWorkout（1人1日1行・上書き）
  S.wk = {}; // 部員ID → [{d, items:[{n,w,r,s}], note, at}]（新しい順）。'loading' は読み込み中
  S.wkErr = {};
  const WK_PAST = 60, WK_MAX = 30;
  const wkCanSee = (mid) => { const m = me(); return !!m && m.perm !== 'guest' && (m.id === mid || can('anyStaff')); };
  async function loadWk(mid, force) {
    if (!force && Array.isArray(S.wk[mid])) return S.wk[mid];
    if (S.wk[mid] === 'loading') return null;
    S.wk[mid] = 'loading'; delete S.wkErr[mid];
    try { const r = await api('workouts', { memberId: mid }); S.wk[mid] = r.workouts || []; }
    catch (e) { delete S.wk[mid]; S.wkErr[mid] = e.message || 'error'; }
    return Array.isArray(S.wk[mid]) ? S.wk[mid] : null;
  }
  const wkList = (mid) => (Array.isArray(S.wk[mid]) ? S.wk[mid] : []);
  const wkOf = (mid, d) => wkList(mid).find((x) => x.d === d) || null;
  const wkNum = (v) => (v === null || v === undefined || v === '' ? '' : String(v));
  /** 1種目の書き方（「80kg × 5回 × 3セット」。無いところは書かない） */
  function wkSetText(it) {
    const a = [];
    if (it.w !== null && it.w !== undefined && it.w !== '') a.push(it.w + 'kg');
    if (it.r) a.push(it.r + '回');
    if (it.s) a.push(it.s + 'セット');
    return a.join(' × ');
  }

  /** メニューの1行（「ベンチプレス 80kg 5回×3セット」「スクワット 5×5」）から、種目・重さ・回数・セットを取り出す。
   *  「5×3」のように単位がないときは「回×セット」と読む */
  function wkParse(part) {
    let t = String(part || '').normalize('NFKC');
    let w = null, r = null, s = null, m;
    if ((m = t.match(/(\d+(?:\.\d+)?)\s*kg/i))) { w = +m[1]; t = t.replace(m[0], ' '); }
    if ((m = t.match(/(\d+)\s*(?:セット|sets?\b)/i))) { s = +m[1]; t = t.replace(m[0], ' '); }
    if ((m = t.match(/(\d+)\s*(?:回|reps?\b)/i))) { r = +m[1]; t = t.replace(m[0], ' '); }
    if ((m = t.match(/(\d+)\s*[×xX*＊]\s*(\d+)/))) { if (r === null) r = +m[1]; if (s === null) s = +m[2]; t = t.replace(m[0], ' '); }
    const name = t.replace(/[（(][^）)]*[）)]/g, ' ').replace(/[×*＊]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s・:：\-－]+|[\s・:：\-－]+$/g, '').trim();
    return { n: name, w: w, r: r, s: s };
  }
  /** メニュー（内容＋回数・セット数・重量）を、種目の行にする。種目名はライブラリの名前にそろえる */
  function wkFromMenu(content, detail) {
    const lib = exList(), def = detail ? wkParse(detail) : { w: null, r: null, s: null };
    const out = [];
    L.exLines(content).forEach((l) => l.parts.forEach((p) => {
      const x = wkParse(p);
      if (!x.n || x.n.length > 40) return;
      const hit = L.exMatch(lib, x.n);
      if (hit && L.exKey(hit.name).length >= L.exKey(x.n).length - 2) x.n = hit.name;
      out.push({ n: x.n, w: x.w !== null ? x.w : def.w, r: x.r !== null ? x.r : def.r, s: x.s !== null ? x.s : def.s });
    }));
    return out.slice(0, WK_MAX);
  }
  /** 1種目の「前のとき」の書き方（同じ種目が何行もあるときは「60kg × 10回 → 70kg × 8回」） */
  const wkLinesText = (its) => its.map(wkSetText).filter(Boolean).join(' → ');
  /** ワンタップで入れられるもの（2.28.1：履歴を「日ごと」と「種目ごと」の両方で）
   *  g='day'：前にやった日をまるごと（いちばん近い日は「前回と同じ」）・g='ex'：種目ごと（その種目を最後にやった日の分）・
   *  g='menu'：その日の部のメニュー（自分が対象のものが先）と自主トレのおすすめ */
  function wkSources(d) {
    const m = me(), out = [];
    const hist = wkList(m.id).filter((x) => x.d !== d && x.items.length);
    const before = hist.filter((x) => x.d < d);
    const days = (before.length ? before : []).concat(hist.filter((x) => x.d > d)).slice(0, 5);
    days.forEach((x, i) => out.push({ g: 'day', k: i === 0 && x.d < d ? 'prev' : 'd:' + x.d, label: i === 0 && x.d < d ? '前回と同じ' : mdw(x.d), sub: (i === 0 && x.d < d ? mdw(x.d) + '・' : '') + x.items.length + '種目', items: x.items.map((y) => Object.assign({}, y)) }));
    const seen = new Set();
    hist.forEach((x) => { // 新しい順。種目ごとに、最後にやった日の行（同じ種目が何行もあれば全部）
      const groups = new Map();
      x.items.forEach((it) => { if (!it.n) return; const k = L.exKey(it.n); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); });
      groups.forEach((its, k) => {
        if (seen.has(k)) return; seen.add(k);
        const t = wkLinesText(its);
        out.push({ g: 'ex', k: 'e:' + k, label: its[0].n, sub: (t.length > 26 ? t.slice(0, 25) + '…' : t) || md(x.d), items: its.map((y) => Object.assign({}, y)) });
      });
    });
    const menus = ((S.idx && S.idx.menusByDate[d]) || []).slice().sort((a, b) => (b.targets.indexOf(m.id) >= 0) - (a.targets.indexOf(m.id) >= 0));
    menus.forEach((w) => { const its = wkFromMenu(w.content, w.detail); out.push({ g: 'menu', k: 'm:' + w.id, label: w.title || 'メニュー', sub: (w.targets.indexOf(m.id) >= 0 ? 'この日のメニュー' : 'この日のメニュー（ほかの人向け）') + '・' + its.length + '種目', items: its }); });
    (S.data.selfRecs || []).forEach((t) => { const its = wkFromMenu(t.content, t.detail); out.push({ g: 'menu', k: 't:' + t.id, label: t.title || 'おすすめ', sub: '自主トレのおすすめ・' + its.length + '種目', items: its }); });
    return out.filter((x) => x.items.length);
  }

  // ---- 自己ベストの判定（重いほう。同じ重さなら回数の多いほう。重さのない種目は回数）。サーバーの wkBetter_ と同じ ----
  const wkCand = (it) => {
    if (!it || !it.n) return null;
    const w = it.w === null || it.w === undefined || it.w === '' ? null : +it.w, r = it.r ? +it.r : null;
    return w === null && r === null ? null : { w: w, r: r };
  };
  function wkBetter(a, b) {
    if (!b) return true;
    if (a.w !== null) return b.w === null || a.w > b.w || (a.w === b.w && (a.r || 0) > (b.r || 0));
    return a.r !== null && b.w === null && a.r > (b.r || 0);
  }
  /** その日の種目ごとのいちばん（キー → {w, r, n}） */
  function wkDayBest(items) {
    const o = {};
    (items || []).forEach((it) => { const c = wkCand(it); if (!c) return; const k = L.exKey(it.n); if (wkBetter(c, o[k])) o[k] = Object.assign({ n: it.n }, c); });
    return o;
  }
  /** d の日の items が、それより前の日のベストを超えた種目（初めての種目は数えない） */
  function wkPRsFor(list, d, items) {
    const best = {};
    list.filter((x) => x.d < d).forEach((x) => { const b = wkDayBest(x.items); Object.keys(b).forEach((k) => { if (wkBetter(b[k], best[k])) best[k] = b[k]; }); });
    const now = wkDayBest(items), out = [];
    Object.keys(now).forEach((k) => { if (best[k] && wkBetter(now[k], best[k])) out.push({ k: k, n: now[k].n, w: now[k].w, r: now[k].r, pw: best[k].w, pr: best[k].r }); });
    return out;
  }
  /** 「80→82.5kg」「80kg 5→6回」「10→12回」 */
  function wkPRText(x) {
    if (x.w !== null && x.pw !== null && x.w !== x.pw) return x.pw + '→' + x.w + 'kg' + (x.r ? '×' + x.r + '回' : '');
    if (x.w !== null && x.pw === null) return x.w + 'kg' + (x.r ? '×' + x.r + '回' : '');
    if (x.w !== null) return x.w + 'kg ' + (x.pr || 0) + '→' + x.r + '回';
    return (x.pr || 0) + '→' + x.r + '回';
  }
  /** これまでの記録のうち、その時点で自己ベストを更新した「日|種目」 */
  function wkPRSet(list) {
    const best = {}, set = new Set();
    list.slice().sort((a, b) => (a.d < b.d ? -1 : 1)).forEach((x) => {
      const b = wkDayBest(x.items);
      Object.keys(b).forEach((k) => { if (best[k] && wkBetter(b[k], best[k])) set.add(x.d + '|' + k); if (wkBetter(b[k], best[k])) best[k] = b[k]; });
    });
    return set;
  }
  /** 種目の一覧（同じ種目が続く行は1つにまとめて「60kg × 10回 → 70kg × 8回」） */
  function wkItemsHtml(items, d, prs) {
    const groups = [];
    items.forEach((it) => { const k = L.exKey(it.n), g = groups[groups.length - 1]; if (g && g.k === k) g.its.push(it); else groups.push({ k: k, n: it.n, its: [it] }); });
    return groups.map((g) => { const t = wkLinesText(g.its); return '<li><b>' + esc(g.n) + '</b>' + (prs && prs.has(d + '|' + g.k) ? '<em class="wk-pr">ベスト更新</em>' : '') + (t ? '<span>' + esc(t) + '</span>' : '') + '</li>'; }).join('');
  }

  // ---- 入れかけの下書き（2.28.1）：保存できなかったり閉じたりしても、このスマホに残しておく（14日・8件まで） ----
  const wkDraftKey = (d) => (me() ? me().id : '') + '|' + d;
  const wkDraftAll = () => { const o = store.get('wkDraft', {}); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; };
  function wkDraftGet(d) { const x = wkDraftAll()[wkDraftKey(d)]; return x && Array.isArray(x.items) && Date.now() - (+x.t || 0) < 14 * 864e5 ? x : null; }
  function wkDraftSave() {
    if (!WK || !me()) return;
    const o = wkDraftAll();
    o[wkDraftKey(WK.d)] = { items: WK.items, note: WK.note || '', t: Date.now() };
    Object.keys(o).sort((a, b) => (+o[b].t || 0) - (+o[a].t || 0)).slice(8).forEach((k) => delete o[k]);
    store.set('wkDraft', o);
  }
  function wkDraftDrop(d) { const o = wkDraftAll(), k = wkDraftKey(d); if (o[k]) { delete o[k]; store.set('wkDraft', o); } }
  const wkFilled = (items) => (items || []).filter((it) => it.n || (it.w !== null && it.w !== undefined) || (it.r !== null && it.r !== undefined) || (it.s !== null && it.s !== undefined));
  const wkSig = (items, note) => JSON.stringify([wkFilled(items).map((it) => [it.n || '', wkNum(it.w), wkNum(it.r), wkNum(it.s)]), String(note || '').trim()]);
  let wkDraftTimer = 0;
  document.addEventListener('input', (ev) => {
    if (!WK || !ev.target || !ev.target.closest || !ev.target.closest('form[data-form="workout"]')) return;
    clearTimeout(wkDraftTimer);
    wkDraftTimer = setTimeout(() => { if (WK && $('#sheet-root form[data-form="workout"]')) { wkRead(); wkDraftSave(); } }, 300);
  });

  // ---- 入力（シート） ----
  let WK = null; // { d, items, note, had }
  async function openWorkout(d) {
    const m = me();
    if (!m || !mePlayer()) return;
    d = d || S.data.today;
    openSheet('やったメニュー・' + mdw(d), '<p class="empty small loading">読み込んでいます…</p>', { wide: true });
    const list = await loadWk(m.id);
    if (!$('#sheet-root .sheet')) return;
    if (!list) { $('#sheet-root .sheet-b').innerHTML = '<p class="form-err">読み込めませんでした。' + esc(S.wkErr[m.id] || '') + '</p><div class="actions"><button type="button" class="btn" data-act="sheet-close">閉じる</button><button type="button" class="btn primary" data-act="wk-open" data-d="' + d + '">もう一度</button></div>'; return; }
    const cur = wkOf(m.id, d);
    WK = { d: d, items: cur ? cur.items.map((x) => Object.assign({}, x)) : [], note: cur ? cur.note : '', had: !!cur, moreEx: false, restored: false };
    // 入れかけの下書きがあり、保存した中身と違えば、それを戻す
    const dr = wkDraftGet(d);
    if (dr && wkSig(dr.items, dr.note) !== wkSig(WK.items, WK.note) && wkFilled(dr.items).length + (String(dr.note || '').trim() ? 1 : 0) > 0) {
      WK.items = dr.items.map((x) => ({ n: x.n || '', w: x.w === undefined ? null : x.w, r: x.r === undefined ? null : x.r, s: x.s === undefined ? null : x.s }));
      WK.note = dr.note || ''; WK.restored = true;
    } else if (dr) wkDraftDrop(d);
    if (!WK.items.length) WK.items.push({ n: '', w: null, r: null, s: null });
    wkRender();
  }
  function wkRowHtml(it, i, arr) {
    const v = (x) => esc(wkNum(x));
    const cont = i > 0 && it.n && arr && L.exKey(arr[i - 1].n) === L.exKey(it.n); // すぐ上と同じ種目（重さを変えたセット）
    return '<li class="wk-row' + (cont ? ' wk-cont' : '') + '" data-i="' + i + '">' +
      '<div class="wk-top"><input type="text" class="wk-n" name="n" maxlength="40" list="wk-names" placeholder="種目（例：ベンチプレス）" value="' + esc(it.n || '') + '" aria-label="種目名">' +
      '<button type="button" class="xbtn wk-del" data-act="wk-del" data-i="' + i + '" aria-label="この種目を消す">×</button></div>' +
      '<div class="wk-nums">' +
      '<label><input type="number" name="w" inputmode="decimal" step="0.5" min="0" max="1000" value="' + v(it.w) + '" aria-label="重さ（kg）"><span>kg</span></label>' +
      '<label><input type="number" name="r" inputmode="numeric" step="1" min="0" max="1000" value="' + v(it.r) + '" aria-label="回数"><span>回</span></label>' +
      '<label><input type="number" name="s" inputmode="numeric" step="1" min="0" max="100" value="' + v(it.s) + '" aria-label="セット数"><span>セット</span></label></div>' +
      '<button type="button" class="textbtn wk-split" data-act="wk-split" data-i="' + i + '">' + icon('plus') + '重さを変えたセットを足す</button></li>';
  }
  function wkNames() {
    const seen = new Set(), out = [];
    const add = (n) => { const k = L.exKey(n); if (n && !seen.has(k)) { seen.add(k); out.push(n); } };
    wkList(me().id).forEach((x) => x.items.forEach((it) => add(it.n)));
    exList().forEach((x) => add(x.name));
    return out.slice(0, 300);
  }
  function wkRender() {
    if (!WK || !$('#sheet-root .sheet')) return;
    const src = wkSources(WK.d);
    const chip = (x) => '<button type="button" class="wk-chip" data-act="wk-src" data-k="' + esc(x.k) + '"><b>' + esc(x.label) + '</b><small>' + esc(x.sub) + '</small></button>';
    const EXN = 10;
    const grp = (g, h, note) => {
      let l = src.filter((x) => x.g === g);
      if (!l.length) return '';
      const more = g === 'ex' && l.length > EXN ? l.length - EXN : 0;
      if (more && !WK.moreEx) l = l.slice(0, EXN);
      return '<div class="wk-sg"><p class="wk-src-h">' + h + (note ? '<small>' + note + '</small>' : '') + '</p><div class="wk-chips">' + l.map(chip).join('') +
        (more ? '<button type="button" class="wk-chip wk-more" data-act="wk-more-ex">' + (WK.moreEx ? '少なくする' : 'もっと見る（あと' + more + '）') + '</button>' : '') + '</div></div>';
    };
    $('#sheet-root .sheet-b').innerHTML =
      '<form data-form="workout" class="form wk-form">' +
      '<p class="lead-line small">やった種目を残しておくと、部員のページの「やった種目」に重さの推移と自己ベストが出ます。入れるかどうかは自由です（「実施した」は動画で付きます）。</p>' +
      (WK.restored ? '<p class="wk-restored" role="status">' + icon('alert') + '<span>前に入れかけた内容を戻しました（まだ保存していません）</span><button type="button" class="textbtn" data-act="wk-draft-drop">捨てる</button></p>' : '') +
      (src.length ? '<div class="wk-src"><p class="wk-src-t">ワンタップで入れる</p>' +
        grp('day', '日ごと', '前にやった日の種目をまるごと') + grp('ex', '種目ごと', '前回の重さ・回数で1種目') + grp('menu', '部のメニュー') + '</div>' : '') +
      '<ul class="wk-rows">' + WK.items.map(wkRowHtml).join('') + '</ul>' +
      '<datalist id="wk-names">' + wkNames().map((n) => '<option value="' + esc(n) + '">').join('') + '</datalist>' +
      '<button type="button" class="btn small wk-add" data-act="wk-add"' + (WK.items.length >= WK_MAX ? ' disabled' : '') + '>' + icon('plus') + '種目を足す</button>' +
      '<label>メモ（任意）<textarea name="note" rows="2" maxlength="300" placeholder="例：ベンチが軽く感じた／肩に違和感">' + esc(WK.note || '') + '</textarea></label>' +
      '<p class="hint">重さ・回数・セットは、わかるところだけで大丈夫です。見られるのは自分と幹部（管理者・マネージャー・主将・副主将）だけです。</p>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions">' + (WK.had ? '<button type="button" class="btn danger" data-act="wk-clear">この日の分を消す</button>' : '<button type="button" class="btn" data-act="sheet-close">やめる</button>') +
      '<button class="btn primary" type="submit">保存</button></div></form>';
  }
  /** 画面の入力を WK に写す（行を足す・消す・ワンタップの前に、打ちかけの分を消さないように） */
  function wkRead() {
    if (!WK) return;
    const rows = $$('#sheet-root .wk-row');
    if (!rows.length) return;
    WK.items = rows.map((li) => {
      const g = (n) => { const el = li.querySelector('[name="' + n + '"]'); return el ? el.value.trim() : ''; };
      const num = (x) => (x === '' ? null : Number(x.normalize('NFKC')));
      return { n: g('n'), w: num(g('w')), r: num(g('r')), s: num(g('s')) };
    });
    const nt = $('#sheet-root textarea[name="note"]');
    if (nt) WK.note = nt.value;
  }
  function wkAdd() { wkRead(); if (WK.items.length < WK_MAX) WK.items.push({ n: '', w: null, r: null, s: null }); wkRender(); wkDraftSave(); const l = $$('#sheet-root .wk-n'); if (l.length) l[l.length - 1].focus(); }
  function wkDel(i) { wkRead(); WK.items.splice(i, 1); if (!WK.items.length) WK.items.push({ n: '', w: null, r: null, s: null }); wkRender(); wkDraftSave(); }
  /** 重さを変えたセットを足す（2.28.1）：すぐ下に同じ種目の行を足す。重さは空・回数は同じ・セットは1 */
  function wkSplit(i) {
    wkRead();
    const it = WK.items[i];
    if (!it || WK.items.length >= WK_MAX) { if (it) toast('種目は' + WK_MAX + '行までです', 'err'); return; }
    if (!it.n) { sheetError('先に種目名を入れてください。'); return; }
    if (it.s === null || it.s === undefined) it.s = 1;
    WK.items.splice(i + 1, 0, { n: it.n, w: null, r: it.r, s: 1 });
    wkRender(); wkDraftSave();
    const el = $$('#sheet-root .wk-row')[i + 1];
    if (el) { const w = el.querySelector('input[name="w"]'); if (w) w.focus(); }
  }
  function wkMoreEx() { wkRead(); WK.moreEx = !WK.moreEx; wkRender(); }
  function wkDraftThrow() {
    wkDraftDrop(WK.d);
    const cur = wkOf(me().id, WK.d);
    WK.items = cur ? cur.items.map((x) => Object.assign({}, x)) : [{ n: '', w: null, r: null, s: null }];
    WK.note = cur ? cur.note : ''; WK.restored = false;
    wkRender(); toast('入れかけの内容を捨てました');
  }
  /** ワンタップ：中身の種目を足す（空の行は置きかえる）。同じものを2回押しても、同じ種目は足さない */
  function wkUseSource(k) {
    wkRead();
    const x = wkSources(WK.d).find((s) => s.k === k);
    if (!x) return;
    const keep = WK.items.filter((it) => it.n || it.w !== null || it.r !== null || it.s !== null);
    const have = new Set(keep.map((it) => L.exKey(it.n) + '|' + it.w + '|' + it.r + '|' + it.s));
    x.items.forEach((it) => { const key = L.exKey(it.n) + '|' + it.w + '|' + it.r + '|' + it.s; if (!have.has(key)) { have.add(key); keep.push(Object.assign({}, it)); } });
    WK.items = keep.slice(0, WK_MAX);
    wkRender(); wkDraftSave();
    toast('「' + x.label + '」を入れました。重さや回数を直せます');
  }
  async function wkSave(btn, clear) {
    wkRead();
    const items = clear ? [] : WK.items.filter((it) => it.n || it.w !== null || it.r !== null || it.s !== null);
    if (items.some((it) => !it.n)) { sheetError('種目名が空の行があります。種目名を入れるか、×で消してください。'); return; }
    if (items.some((it) => [it.w, it.r, it.s].some((v) => v !== null && (!isFinite(v) || v < 0)))) { sheetError('重さ・回数・セットは数で入れてください。'); return; }
    const note = clear ? '' : (WK.note || '').trim();
    if (!clear && !items.length && !note) { sheetError(WK.had ? '空にするときは「この日の分を消す」を押してください。' : '種目を1つ以上入れてください（ワンタップでも入れられます）。'); return; }
    const m = me(), d = WK.d;
    if (!clear) wkDraftSave(); // 送れなかったときのために、送る前に下書きにしておく
    await busy(btn, async () => {
      try {
        const prs = clear ? [] : wkPRsFor(wkList(m.id), d, items);
        const r = await api('saveWorkout', { date: d, items: items.map((it) => ({ n: it.n, w: it.w, r: it.r, s: it.s })), note: note });
        const list = wkList(m.id).filter((x) => x.d !== d);
        if (r.workout) list.push(r.workout);
        S.wk[m.id] = list.sort((a, b) => (a.d < b.d ? 1 : -1));
        wkDraftDrop(d);
        S.wkPR = null; // 幹部の「ベストを更新した人」を読み直す
        WK = null; closeSheet(); render();
        if (prs.length) wkCelebrate(prs);
        else toast(clear ? mdw(d) + 'のやったメニューを消しました' : 'やったメニューを残しました（' + items.length + '種目）');
      } catch (e) { sheetError(e.message + (clear ? '' : '（入れた内容はこのスマホに残してあります）')); }
    });
  }
  /** 自己ベストを更新したお祝い（2.28.1） */
  function wkCelebrate(prs) {
    openSheet('自己ベスト更新！', '<div class="wk-cele"><p class="wk-cele-i" aria-hidden="true">🎉</p><ul class="wk-cele-l">' + prs.slice(0, 6).map((x) =>
      '<li><b>' + esc(x.n) + '</b><span class="num">' + esc(wkPRText(x)) + '</span></li>').join('') + '</ul>' +
      '<p class="lead-line small">やったメニューを残しました。部員のページの「やった種目」で推移を見られます。</p>' +
      '<div class="actions"><button type="button" class="btn primary" data-act="sheet-close">閉じる</button></div></div>');
  }

  // ---- ホーム：入れる入口（2.28.1：その日の動画を出したあとだけ。出したら「記録しますか？」と聞く） ----
  function homeWkCta(posted) {
    const m = me();
    if (!m || !mePlayer() || !loginAll() || !posted) return '';
    const today = S.data.today, st = S.wk[m.id];
    if (st === undefined && !S.wkErr[m.id]) { loadWk(m.id).then(() => { if (S.route.name === 'home') render(); }); return ''; }
    if (st === 'loading') return '';
    const cur = wkOf(m.id, today);
    const btn = (t) => '<button type="button" class="textbtn wk-cta" data-act="wk-open" data-d="' + today + '">' + icon('plus') + t + '</button>';
    if (cur) return btn('今日のやったメニュー（' + cur.items.length + '種目）を見る・直す');
    if (store.get('wkSkip', '') === today) return btn('やったメニューを残す（任意）');
    return '<div class="wk-ask" role="group" aria-label="やったメニューの記録"><p><b>今日の1本、おつかれさまでした！</b>今日やったメニューも記録しますか？<small>種目・重さ・回数を残すと、自己ベストと重さの推移が見られます（任意）</small></p>' +
      '<div class="wk-ask-b"><button type="button" class="btn small" data-act="wk-skip">今日はしない</button><button type="button" class="btn primary small" data-act="wk-open" data-d="' + today + '">' + icon('plus') + '記録する</button></div></div>';
  }

  // ---- ホーム（幹部）：この7日で自己ベストを更新した人（2.28.1） ----
  S.wkPR = null; // { at, list, err } か 'loading'
  function loadWkPR() {
    if (S.wkPR === 'loading') return;
    const old = S.wkPR;
    S.wkPR = 'loading';
    api('wkPRs', { days: 7 }, { bg: true }).then((r) => { S.wkPR = { at: Date.now(), list: r.prs || [] }; })
      .catch((e) => { S.wkPR = { at: Date.now(), list: old && old.list ? old.list : [], err: e.message || 'error' }; })
      .then(() => { if (S.route.name === 'home') render(); });
  }
  function homeWkPR() {
    const m = me();
    if (!m || !loginAll() || m.perm === 'guest' || !can('anyStaff')) return '';
    if (!S.wkPR || (S.wkPR !== 'loading' && Date.now() - S.wkPR.at > 300000)) loadWkPR();
    const st = S.wkPR;
    if (!st || st === 'loading' || !st.list.length) return '';
    const by = new Map();
    st.list.forEach((x) => { if (!memberById(x.m)) return; if (!by.has(x.m)) by.set(x.m, []); const l = by.get(x.m); if (!l.some((y) => L.exKey(y.n) === L.exKey(x.n))) l.push(x); });
    const ids = Array.from(by.keys());
    return '<section class="block wk-prs"><div class="block-h"><h2>自己ベストを更新した人</h2><span class="count">この7日・' + ids.length + '人</span></div><ul class="wk-prl">' +
      ids.slice(0, 10).map((id) => { const l = by.get(id);
        return '<li><button type="button" class="wk-prb" data-act="wk-goto" data-id="' + esc(id) + '" data-k="' + esc(L.exKey(l[0].n)) + '"><span class="wk-prn">' + esc(nameOf(id)) + '</span><span class="wk-prx">' +
          l.slice(0, 3).map((x) => '<span><b>' + esc(x.n) + '</b> ' + esc(wkPRText(x)) + '</span>').join('') + (l.length > 3 ? '<span>ほか' + (l.length - 3) + '種目</span>' : '') + '</span>' + icon('next') + '</button></li>'; }).join('') +
      (ids.length > 10 ? '<li class="more-n">ほか' + (ids.length - 10) + '人</li>' : '') + '</ul><p class="note">やったメニューを残した人の分だけです（幹部だけに見えています）。</p></section>';
  }

  // ---- 部員のページ：やった種目（重さの推移・自己ベスト・これまで） ----
  /** 種目ごとにまとめる。自己ベスト＝いちばん重い重さ（同じ重さなら回数の多い方）。重さのない種目は回数 */
  function wkByEx(list) {
    const map = new Map();
    list.slice().sort((a, b) => (a.d < b.d ? -1 : 1)).forEach((x) => x.items.forEach((it) => {
      if (!it.n) return;
      const k = L.exKey(it.n);
      let g = map.get(k);
      if (!g) { g = { name: it.n, n: 0, days: new Set(), pts: {}, best: null }; map.set(k, g); }
      g.name = it.n; g.n++; g.days.add(x.d);
      const w = it.w === null || it.w === undefined || it.w === '' ? null : +it.w, r = it.r ? +it.r : null;
      const p = g.pts[x.d];
      if (w !== null) { if (!p || p.w === null || w > p.w) g.pts[x.d] = { w: w, r: r }; }
      else if (r !== null && (!p || (p.w === null && r > (p.r || 0)))) g.pts[x.d] = { w: null, r: r };
      const b = g.best, cand = { w: w, r: r, d: x.d };
      if (w !== null ? (!b || b.w === null || w > b.w || (w === b.w && (r || 0) > (b.r || 0))) : (r !== null && (!b || (b.w === null && r > (b.r || 0))))) g.best = cand;
    }));
    return Array.from(map.values()).filter((g) => g.best).sort((a, b) => b.days.size - a.days.size || (a.name < b.name ? -1 : 1));
  }
  /** 推定1RM（Epley：重さ×(1＋回数÷30)。12回以下のときだけ） */
  const wk1rm = (w, r) => (w && r && r <= 12 ? Math.round(w * (1 + (r === 1 ? 0 : r / 30)) * 2) / 2 : null);
  function wkBlock(m) {
    if (!wkCanSee(m.id)) return '';
    const st = S.wk[m.id], mine = me().id === m.id;
    if (st === undefined && !S.wkErr[m.id]) loadWk(m.id).then(() => { if (S.route.name === 'member') render(); });
    const head = '<section class="block wk-block"><div class="block-h"><h2>やった種目</h2>' + (mine && mePlayer() ? '<span class="bh-a"><button class="btn small" data-act="wk-open" data-d="' + S.data.today + '">' + icon('plus') + '今日の分</button><button class="btn small" data-act="wk-pick">日付を選ぶ</button></span>' : '') + '</div>';
    if (S.wkErr[m.id]) return head + '<p class="empty small clip-err" role="alert">読み込めませんでした。<button type="button" class="btn small" data-act="wk-retry" data-id="' + m.id + '">もう一度</button></p></section>';
    if (!Array.isArray(st)) return head + '<p class="empty small loading">読み込んでいます…</p></section>';
    const note = '<p class="note">' + (mine ? '自分と幹部（管理者・マネージャー・主将・副主将）だけが見られます。' : '本人と幹部だけが見られます。') + '</p>';
    if (!st.length) return head + '<p class="empty small">' + (mine ? 'まだ残していません。やった日に「今日の分」から種目・重さ・回数を入れると、ここに重さの推移と自己ベストが出ます。' : 'まだ残していません。') + '</p>' + note + '</section>';
    const ex = wkByEx(st);
    const sel = ex.find((g) => L.exKey(g.name) === S.wkEx) || ex[0];
    const prs = wkPRSet(st);
    // 体重比（2.28.1）：自己ベストの日かそれより前のいちばん近い体重（なければいちばん新しい体重）
    const bw = (typeof bodyOf === 'function' ? bodyOf(m.id) : []).filter((b) => b[3]);
    const bwAt = (d) => { let v = null; bw.forEach((b) => { if (b[2] <= d) v = b[3]; }); return v || (bw.length ? bw[bw.length - 1][3] : null); };
    let h = head;
    if (ex.length) {
      h += '<h3 class="sub3">自己ベスト</h3><ul class="lifts wk-best">' + ex.slice(0, 12).map((g) => {
        const b = g.best, rm = wk1rm(b.w, b.r);
        return '<li class="' + (g === sel ? 'on' : '') + '"><button type="button" class="wk-exbtn" data-act="wk-ex" data-k="' + esc(L.exKey(g.name)) + '" aria-pressed="' + (g === sel) + '">' +
          '<span class="lf-n">' + esc(g.name) + '</span><span class="lf-v">' + (b.w !== null ? '<b class="num">' + b.w + '</b>kg' + (b.r ? '×' + b.r + '回' : '') : '<b class="num">' + b.r + '</b>回') + '</span>' +
          '<small>' + md(b.d) + (rm && b.r > 1 ? '・推定1RM ' + rm + 'kg' : '') + (b.w && bwAt(b.d) ? '・体重の' + (b.w / bwAt(b.d)).toFixed(2) + '倍' : '') + '・' + g.days.size + '日</small></button></li>';
      }).join('') + '</ul>';
      if (sel) {
        const days = Object.keys(sel.pts).sort();
        const useW = days.some((d) => sel.pts[d].w !== null);
        const rows = days.filter((d) => (useW ? sel.pts[d].w !== null : sel.pts[d].r !== null)).map((d) => [0, 0, d, useW ? sel.pts[d].w : sel.pts[d].r]);
        h += '<h3 class="sub3">' + esc(sel.name) + 'の' + (useW ? '重さ' : '回数') + 'の推移<small>その日のいちばん' + (useW ? '重い重さ' : '多い回数') + '</small></h3>' +
          (rows.length >= 2 ? bodyChart(rows, 3, useW ? 'kg' : '回', null) : '<p class="empty small">2日分以上残すと、推移のグラフが出ます。</p>');
      }
    }
    h += '<details class="goal-more"><summary>これまでのやったメニュー（' + st.length + '日）</summary><ul class="wk-hist">' + st.map((x) =>
      '<li><div class="wk-hd"><span class="ex-d">' + mdw(x.d) + '</span>' + (mine && x.d >= L.addDays(S.data.today, -WK_PAST) ? '<button type="button" class="textbtn" data-act="wk-open" data-d="' + x.d + '">直す</button>' : '') + '</div>' +
      '<ul class="wk-items">' + wkItemsHtml(x.items, x.d, prs) + '</ul>' +
      (x.note ? '<p class="wk-note">' + esc(x.note) + '</p>' : '') + '</li>').join('') + '</ul></details>';
    return h + note + '</section>';
  }
  function wkPick() {
    const today = S.data.today;
    openSheet('日付を選ぶ', '<form data-form="wkpick" class="form"><label>どの日のやったメニューを入れますか<input type="date" name="d" value="' + today + '" min="' + L.addDays(today, -WK_PAST) + '" max="' + today + '" required></label>' +
      '<p class="hint">' + WK_PAST + '日前の分まで入れられます。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">次へ</button></div></form>');
  }
