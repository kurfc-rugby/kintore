  // ===== src/app/16-workout.js：やったメニュー（任意の種目・重さ・回数・セット・自己ベスト・履歴のワンタップ・下書き・セットごと・総負荷量） =====
  // ---------- やったメニュー（トレーニング内容。任意） ----------
  // 選手が自分で、その日にやった種目・重さ・回数・セットを残す（入れなくても「実施した」は動画だけで付く）。
  // 見られるのは本人と幹部（管理者・マネージャー・主将・副主将）だけ。サーバーの workouts／saveWorkout（1人1日1行・上書き）
  // データの形（サーバーと同じ）：items＝[{n, w, r, s}] の「行」。2.29.0 からは1セット＝1行（s=1）で書く。
  //   同じ種目が続く行を1つの種目として扱う（入力画面では種目のカードにまとめる）。前の版の「80kg×5回×3セット（s=3）」もそのまま読める
  S.wk = {}; // 部員ID → [{d, items:[{n,w,r,s}], note, at}]（新しい順）。'loading' は読み込み中
  S.wkErr = {};
  S.wkVolMode = 'day'; // 総負荷量のグラフ：day（日ごと）／week（週ごと）
  const WK_PAST = 60, WK_MAX = 100, WK_MAX_EX = 30, WK_SPLIT_MAX = 20; // 行（セット）は100まで・種目は30まで（サーバーと同じ）
  const wkCanSee = (mid) => { const m = me(); return !!m && m.perm !== 'guest' && (m.id === mid || can('anyStaff')); };
  const WKP = {}; // 部員ID → 読み込み中の分。もう一度頼まれたら、終わるのを一緒に待つ（2.34.0。前は「読み込めませんでした」になった）
  function loadWk(mid, force) {
    if (WKP[mid]) return force ? WKP[mid].then(() => loadWk(mid, true)) : WKP[mid];
    if (!force && Array.isArray(S.wk[mid])) return Promise.resolve(S.wk[mid]);
    const p = loadWk1(mid).finally(() => { if (WKP[mid] === p) delete WKP[mid]; });
    WKP[mid] = p;
    return p;
  }
  async function loadWk1(mid) {
    S.wk[mid] = 'loading'; delete S.wkErr[mid];
    try {
      let n, r;
      do { n = wkWrote; r = await api('workouts', { memberId: mid }); } while (wkWrote !== n); // 読んでいる間に自分の分を保存していたら、読み直す（保存した分が入っていない一覧を使わない）
      S.wk[mid] = r.workouts || []; wkNoteToday();
    } catch (e) {
      if (e && e.code === 'relogin') return null; // 待っている間にログインが変わった（2.32.0-t20）：前の人の分は、もう片づけてある（forgetSeen）
      delete S.wk[mid]; S.wkErr[mid] = e.message || 'error';
    }
    return Array.isArray(S.wk[mid]) ? S.wk[mid] : null;
  }
  /** 自分の分を保存した回数（読み込みと行きちがったのを見分ける） */
  let wkWrote = 0;
  const wkSum = (items) => ({ ex: wkExCount(items), sets: wkTotals(items).sets });
  /** 今日の自分の分を覚えておく（次に開いたとき、ホームのカードをすぐ出す：2.34.0） */
  function wkNoteToday() {
    const m = me();
    if (!m || !Array.isArray(S.wk[m.id])) return;
    const cur = wkOf(m.id, S.data.today);
    homeKeep('wk', { d: S.data.today, v: cur ? wkSum(cur.items) : null });
  }
  /** 今日の自分のやったメニュー（ホームのカード用）：{ ex, sets }＝ある・null＝ない・undefined＝まだわからない。
   *  「保存」を押して裏で送っている間は入れた中身で、読み込む前は前に開いたときの内容で（2.34.0） */
  function wkToday() {
    const m = me(), d = S.data.today, dr = wkPressed.has(d) ? wkDraftAll()[wkDraftKey(d)] : null;
    if (dr && dr.q === 1) return wkSum(wkFromEx(dr.ex));
    if (Array.isArray(S.wk[m.id])) { const cur = wkOf(m.id, d); return cur ? wkSum(cur.items) : null; }
    const h = homeSeen('wk');
    return h && h.d === d ? h.v : undefined;
  }
  const wkList = (mid) => (Array.isArray(S.wk[mid]) ? S.wk[mid] : []);
  const wkOf = (mid, d) => wkList(mid).find((x) => x.d === d) || null;
  const wkNum = (v) => (v === null || v === undefined || v === '' ? '' : String(v));
  const wkN = (v) => (v === null || v === undefined || v === '' || !isFinite(+v) ? null : +v);
  /** 推定1RM（2.29.0：重さ×(1＋回数÷40)。部員が使っている記録アプリと同じ式）。重さと回数がそろっているときだけ */
  const wk1rm = (w, r) => { w = wkN(w); r = wkN(r); return w && r && r >= 1 ? w * (1 + r / 40) : null; };
  /** kg の書き方：10未満は小数2けた（1.56）、それ以上は1けた（75.0） */
  const wkKg = (v) => (v < 10 ? (Math.round(v * 100) / 100).toFixed(2) : (Math.round(v * 10) / 10).toFixed(1));
  /** 同じ種目が続く行をまとめる → [{k, n, its}] */
  function wkGroups(items) {
    const g = [];
    (items || []).forEach((it) => { const k = L.exKey(it.n), last = g[g.length - 1]; if (last && last.k === k) last.its.push(it); else g.push({ k: k, n: it.n, its: [it] }); });
    return g;
  }
  const wkExCount = (items) => wkGroups(items).filter((g) => g.n).length;
  /** その日の合計（2.29.0）：種目数・セット数・レップ数・総負荷量（重さ×回数の合計。重さのない種目は0） */
  function wkTotals(items) {
    let sets = 0, reps = 0, vol = 0;
    (items || []).forEach((it) => {
      if (!it.n) return;
      const n = wkN(it.s) || 1, w = wkN(it.w), r = wkN(it.r);
      sets += n; if (r) reps += r * n; if (w && r) vol += w * r * n;
    });
    return { ex: wkExCount(items), sets: sets, reps: reps, vol: Math.round(vol * 10) / 10 };
  }
  const wkVolText = (v) => Math.round(v).toLocaleString('ja-JP') + 'kg';
  const wkTotText = (t) => t.ex + '種目・' + t.sets + 'セット' + (t.reps ? '・' + t.reps + 'レップ' : '') + (t.vol ? '・総負荷量 ' + wkVolText(t.vol) : '');
  // ---- 種目の同じさ（2.29.0）：種目辞典（17-exdict.js）と「種目の動画」に名前・別の書き方・略語があれば、その種目として扱う（名前のゆれは L.exFold でそろえる） ----
  const wkCanon = (n) => exCanonKey(n);
  /** 部位を数えるときの種目（辞典か登録の種目。なければ前から合う種目） */
  const wkExForParts = (n) => exPartsDef(n);
  const wkAgo = (d) => Math.round((Date.parse(S.data.today + 'T00:00:00Z') - Date.parse(d + 'T00:00:00Z')) / 864e5);
  const wkAgoText = (d) => { const a = wkAgo(d); return a <= 0 ? '今日' : a === 1 ? '昨日' : a + '日前'; };
  // ---- 前回の数字（2.29.0 案1）：その日より前で、いちばん近い日のその種目 ----
  function wkPrevOf(n, d) {
    if (!n || !me()) return null;
    const k = wkCanon(n);
    const x = wkList(me().id).find((y) => y.d < d && y.items.some((it) => it.n && wkCanon(it.n) === k)); // 新しい順
    return x ? { d: x.d, its: x.items.filter((it) => it.n && wkCanon(it.n) === k) } : null;
  }
  /** 前回のセット（数の入っているものだけ。前の版の s=3 は3つに分ける） */
  function wkPrevSets(p) {
    const out = [];
    if (p) wkToEx(p.its).forEach((c) => c.sets.forEach((x) => { if (x.w !== null || x.r !== null) out.push({ w: x.w, r: x.r }); }));
    return out;
  }
  /** 前回とくらべた一言：推定1RM（いちばん高いセット）。重さのない種目はいちばん多い回数 */
  function wkCmp(c, p) {
    if (!p) return null;
    const now = (c.sets || []).filter((x) => x.w !== null || x.r !== null), ps = wkPrevSets(p);
    if (!now.length || !ps.length) return null;
    const best = (l) => Math.max(0, ...l.map((x) => wk1rm(x.w, x.r) || 0));
    const a = best(ps), b = best(now);
    if (a && b) {
      const d = Math.round((b - a) * 10) / 10;
      return d > 0 ? { up: true, t: '▲ 推定1RM ' + wkKg(a) + ' → ' + wkKg(b) + '（前回より +' + d.toFixed(1) + 'kg）' } : { up: false, t: d === 0 ? '推定1RM は前回と同じ（' + wkKg(b) + '）' : '推定1RM 前回 ' + wkKg(a) + ' → 今回 ' + wkKg(b) };
    }
    if (ps.some((x) => wkN(x.w)) || now.some((x) => wkN(x.w))) return null;
    const ra = Math.max(0, ...ps.map((x) => wkN(x.r) || 0)), rb = Math.max(0, ...now.map((x) => wkN(x.r) || 0));
    if (!ra || !rb) return null;
    return rb > ra ? { up: true, t: '▲ 回数 ' + ra + '回 → ' + rb + '回（前回より +' + (rb - ra) + '回）' } : { up: false, t: rb === ra ? '回数は前回と同じ（' + rb + '回）' : '回数 前回 ' + ra + '回 → 今回 ' + rb + '回' };
  }
  // ---- 重さの目安（2.29.0 案2）：ベンチプレス・スクワット・デッドリフトは ExRx の基準（18〜39歳の男性。logic.js の exrxLevels）で
  // 基本・目標・上級（初心者・中級・上級）。ほかの種目は部で決めた体重×倍率（2.5kg 単位）。12-members.js の liftBlock・サーバーの wkPRs と同じ。
  // 種目は名前か「種目の動画」の別の書き方で同じとみなす ----
  const wkLiftOf = (n) => {
    const k = wkCanon(n), x = L.EXRX_LIFTS.find((l) => wkCanon(l) === k);
    return x ? { name: x, ex: true } : ((S.data.liftRatios || []).find((y) => wkCanon(y.name) === k) || null);
  };
  /** その体重での目安（kg）：ExRx の種目は [基本, 目標, 上級]、ほかの種目は [体重×倍率] */
  const wkTargets = (lift, bw) => !lift || !(bw > 0) ? null : lift.ex ? L.exrxLevels(lift.name, bw) : [Math.round(bw * lift.ratio / 2.5) * 2.5];
  /** 体重の「重さの目安」に出す、部で決めたほかの種目（ExRx の3種目と同じ種目は出さない） */
  const wkOwnLifts = () => (S.data.liftRatios || []).filter((x) => { const l = wkLiftOf(x.name); return !(l && l.ex); });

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
  /** 1種目の書き方。同じ重さ・回数が続くセットはまとめる（「60kg × 10回 × 3セット → 70kg × 8回」） */
  function wkLinesText(its) {
    const runs = [];
    its.forEach((it) => {
      const w = wkN(it.w), r = wkN(it.r), n = wkN(it.s) || 1, last = runs[runs.length - 1];
      if (last && last.w === w && last.r === r) last.n += n; else runs.push({ w: w, r: r, n: n });
    });
    return runs.map((x) => { const a = []; if (x.w !== null) a.push(x.w + 'kg'); if (x.r !== null) a.push(x.r + '回'); if (x.n > 1) a.push(x.n + 'セット'); return a.join(' × '); }).filter(Boolean).join(' → ');
  }
  /** ワンタップで入れられるもの（2.28.1：履歴を「日ごと」と「種目ごと」の両方で）
   *  g='day'：前にやった日をまるごと（いちばん近い日は「前回と同じ」）・g='ex'：種目ごと（その種目を最後にやった日の分）・
   *  g='menu'：その日の部のメニュー（自分が対象のものが先）と自主トレのおすすめ */
  function wkSources(d) {
    const m = me(), out = [];
    const hist = wkList(m.id).filter((x) => x.d !== d && x.items.length);
    const before = hist.filter((x) => x.d < d);
    const days = (before.length ? before : []).concat(hist.filter((x) => x.d > d)).slice(0, 5);
    days.forEach((x, i) => out.push({ g: 'day', k: i === 0 && x.d < d ? 'prev' : 'd:' + x.d, label: i === 0 && x.d < d ? '前回と同じ' : mdw(x.d), sub: (i === 0 && x.d < d ? mdw(x.d) + '・' : '') + wkExCount(x.items) + '種目', items: x.items.map((y) => Object.assign({}, y)) }));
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
    menus.forEach((w) => { const its = wkFromMenu(w.content, w.detail); out.push({ g: 'menu', k: 'm:' + w.id, label: w.title || 'メニュー', sub: (w.targets.indexOf(m.id) >= 0 ? 'この日のメニュー' : 'この日のメニュー（ほかの人向け）') + '・' + wkExCount(its) + '種目', items: its }); });
    (S.data.selfRecs || []).forEach((t) => { const its = wkFromMenu(t.content, t.detail); out.push({ g: 'menu', k: 't:' + t.id, label: t.title || 'おすすめ', sub: '自主トレのおすすめ・' + wkExCount(its) + '種目', items: its }); });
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
    (items || []).forEach((it) => { const c = wkCand(it); if (!c) return; const k = wkCanon(it.n); if (wkBetter(c, o[k])) o[k] = Object.assign({ n: it.n }, c); }); // 別名も同じ種目（前回の数字と同じ数え方：A-008）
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
    return wkGroups(items).map((g) => { const t = wkLinesText(g.its); return '<li><b>' + esc(g.n) + '</b>' + (prs && g.n && prs.has(d + '|' + wkCanon(g.n)) ? '<em class="wk-pr">ベスト更新</em>' : '') + (t ? '<span>' + esc(t) + '</span>' : '') + '</li>'; }).join('');
  }

  // ---- 入れかけの下書き（2.28.1）：保存できなかったり閉じたりしても、このスマホに残しておく（14日・8件まで）。2.29.0 から種目カードのまま（ex）しまう ----
  const wkDraftKey = (d) => (me() ? me().id : '') + '|' + d;
  const wkDraftAll = () => { const o = store.get('wkDraft', {}); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; };
  function wkDraftGet(d) { const x = wkDraftAll()[wkDraftKey(d)]; return x && (Array.isArray(x.ex) || Array.isArray(x.items)) && Date.now() - (+x.t || 0) < 14 * 864e5 ? x : null; }
  /** 今の入力を下書きにしまう。しまえたら true */
  function wkDraftSave() {
    if (!WK || !me()) return false;
    const o = wkDraftAll(), old = o[wkDraftKey(WK.d)];
    o[wkDraftKey(WK.d)] = Object.assign({ ex: WK.ex, note: WK.note || '', t: Date.now() }, WK.aiKey ? { ai: WK.aiKey } : {}, // ai：どのAIの下書きから開いたか（2.32.0-t17）
      old && old.q ? { q: 2, msg: '', base: old.base || '', was: old.was || [] } : {}); // 保存できなかった分を、あとで直している途中：自動では保存しない（ホームのお知らせは残す。2.33.0）
    Object.keys(o).forEach((k) => { if (Date.now() - (+o[k].t || 0) > 14 * 864e5) delete o[k]; });
    Object.keys(o).filter((k) => !o[k].q).sort((a, b) => (+o[b].t || 0) - (+o[a].t || 0)).slice(8).forEach((k) => delete o[k]); // 保存待ちの分は、数えずに残す
    return store.set('wkDraft', o);
  }
  function wkDraftDrop(d) { const o = wkDraftAll(), k = wkDraftKey(d); if (o[k]) { delete o[k]; store.set('wkDraft', o); } }
  const wkSig = (ex, note) => JSON.stringify([wkFromEx(ex).map((it) => [it.n || '', wkNum(it.w), wkNum(it.r), wkNum(it.s)]), String(note || '').trim()]);
  /** 保存する。base（2.33.0-t2）：元にした記録の時刻（at。なければ空）。そのあいだに変わっていたら、サーバーが断る（conflict）
   *  保存できたら、読み込み済みの一覧に入れて、新しい時刻を返す。待っている間にログインが変わっていたら null */
  async function wkSend(d, items, note, base) {
    const m = me(), ln = loginN;
    const r = await api('saveWorkout', { date: d, items: items.map((it) => ({ n: it.n, w: it.w, r: it.r, s: it.s })), note: note, base: base || '' });
    if (loginN !== ln) return null;
    wkWrote++;
    if (Array.isArray(S.wk[m.id])) { // まだ読んでいない（読んでいる途中）なら、入れない：この1日分だけの一覧を、全部だと思わないように
      const list = wkList(m.id).filter((x) => x.d !== d);
      if (r.workout) list.push(r.workout);
      S.wk[m.id] = list.sort((a, b) => (a.d < b.d ? 1 : -1));
      wkNoteToday();
    } else if (d === S.data.today) homeKeep('wk', { d: d, v: r.workout ? wkSum(items) : null });
    if (S.wkPR) S.wkPR.at = 0; // 幹部の「ベストを更新した人」を読み直す（読み終わるまでは、今の一覧を出しておく：2.34.0）
    return r.workout ? r.workout.at || '' : '';
  }
  /** 保存できたあとの下書き：送っている間に直していたら（送った中身 sent とちがえば）残し、そうでなければ片づける。
   *  直してもう一度「保存」を押してあれば（q：1）、今の記録を元にして、続けて送る */
  function wkSaved(d, sent, at) {
    const dr = wkDraftAll()[wkDraftKey(d)], left = !!dr && wkSig(dr.ex, dr.note) !== sent;
    if (left) wkDraftMark(d, { q: dr.q === 1 ? 1 : 2, msg: '', base: at, was: [] }); else wkDraftDrop(d);
    if (WK && WK.d === d) { WK.base = at; WK.had = true; wkNotice(d, left ? '前の内容は保存しました。直した分は、もう一度「保存」を押してください' : ''); }
  }
  /** 保存している途中の日を開いているとき：上の「いま保存しています」を、結果にあわせてかえる（空なら消す） */
  function wkNotice(d, text) {
    const n = wkOpenOn(d) && WK.restored && $('#sheet-root .wk-restored');
    if (!n || (text && !WK.sending)) return;
    WK.sending = false;
    if (text) $('span', n).textContent = text; else { WK.restored = false; n.remove(); }
  }
  let wkDraftTimer = 0;
  // 2.30.0：1セット目に入れた数を下のセットに写すのはやめた（セットごとに自分で入れる）
  document.addEventListener('input', (ev) => {
    if (!WK || !ev.target || !ev.target.closest || !ev.target.closest('form[data-form="workout"]')) return;
    wkLive(); // セットごとの推定1RMと、その日の合計をすぐ直す
    clearTimeout(wkDraftTimer);
    wkDraftTimer = setTimeout(() => { wkDraftTimer = 0; if (WK && $('#sheet-root form[data-form="workout"]')) { wkRead(); wkDraftSave(); } }, 300);
  });
  /** 閉じるとき：打った直後の分まで下書きに入れる。保存していない入れかけがあれば true（閉じたときに知らせる。2.33.0） */
  function wkKeep() {
    if (!WK || !me() || !$('#sheet-root form[data-form="workout"]')) return false;
    if (wkDraftTimer) { clearTimeout(wkDraftTimer); wkDraftTimer = 0; wkRead(); wkDraftSave(); }
    const dr = wkDraftGet(WK.d), cur = wkOf(me().id, WK.d);
    if (!dr || dr.q || !Array.isArray(dr.ex)) return false;
    const has = wkFromEx(dr.ex).length > 0 || !!String(dr.note || '').trim();
    return has && wkSig(dr.ex, dr.note) !== wkSig(cur ? wkToEx(cur.items) : [], cur ? cur.note : '');
  }

  // ---- 保存できなかった分（電波がない・サーバーが混んでいる・ログインが切れた）：下書きに「保存待ち」の印（q）を付けておき、つながったら自動で保存する（2.33.0） ----
  // 2.34.0：「保存」は、押したらこの保存待ちにしてすぐ閉じ、裏で送る（前は返事を待っていた。まん中で約3秒・1割は7秒以上）。送っている途中でアプリを閉じても、次に開いたときに送る
  // q：1＝保存待ち（自動で保存する）・2＝自分で確かめてもらう（その間にほかの端末で同じ日が変わった・中身のまちがい。msg にわけ）。base：保存を押したときの、サーバーの記録の時刻（at。なければ空）
  // was：送ったが、届いたかわからない中身（前の分も。断られたとき、サーバーにあるのが自分の分かを見分ける）
  const wkWaitErr = (e) => !!e && (e.busy || /^(network|timeout|auth)$/.test(e.code || ''));
  function wkDraftMark(d, x) { const o = wkDraftAll(), k = wkDraftKey(d); if (!o[k]) return false; o[k] = Object.assign({}, o[k], x); return store.set('wkDraft', o); }
  /** 「保存」を押して、送っている日 → 保存できたときの知らせの文。1回目の結果が出るまでは、ホームに「未保存」と出さない */
  const wkPressed = new Map();
  /** 今ログインしている人の、保存できていない日 [{ d, q, msg }]（新しい順） */
  function wkWaits() {
    const m = me(), o = m ? wkDraftAll() : {};
    return Object.keys(o).filter((k) => o[k] && o[k].q && k.indexOf(m.id + '|') === 0 && Date.now() - (+o[k].t || 0) < 14 * 864e5).map((k) => ({ d: k.slice(m.id.length + 1), q: o[k].q, msg: o[k].msg || '' })).sort((a, b) => (a.d < b.d ? 1 : -1));
  }
  const WK_CHANGED = 'そのあいだに、同じ日の記録がほかの端末で変わっています。';
  const wkOpenOn = (d) => !!(WK && WK.d === d && $('#sheet-root form[data-form="workout"]'));
  /** 下書きを1つ送る。だれかが（ほかの端末で）変えていたら conflict で断られる。ただし、今サーバーにあるのが自分の前に送った中身なら（返事だけ届かなかった分）、それを元にして送り直す */
  async function wkSendDraft(d, dr) {
    const note = String(dr.note || '').trim(), items = wkFromEx(dr.ex), sent = wkSig(dr.ex, note), was = Array.isArray(dr.was) ? dr.was : [];
    wkDraftMark(d, { was: [sent].concat(was.filter((x) => x !== sent)).slice(0, 3) });
    let at;
    try { at = await wkSend(d, items, note, dr.base); } catch (e) {
      if (!e || e.code !== 'conflict' || !was.length) throw e;
      const cur = ((await api('workouts', { memberId: me().id })).workouts || []).find((x) => x.d === d);
      if (!cur || was.indexOf(wkSig(wkToEx(cur.items), cur.note)) < 0) throw e;
      at = await wkSend(d, items, note, cur.at || '');
    }
    if (at !== null) wkSaved(d, sent, at);
  }
  const wkWhy = (e) => (e.code === 'auth' ? 'ログインが切れていて、まだ保存できていません。ログインし直すと、自動で保存します。'
    : (e.code === 'timeout' || e.busy ? 'サーバーから返事がなく、まだ保存できていません。' : '電波が弱くて、まだ保存できていません。') + 'つながったら自動で保存します。');
  let wkFlushing = false, wkMore = false, wkFlushT = 0, wkFlushN = 0;
  /** 保存待ちの分を保存する（「保存」を押したとき・開いたとき・表示に戻ったとき・電波がもどったとき・ホームの「保存する」）。上書きなので、2回送っても二重にはならない */
  async function wkFlush(byHand) {
    if (!me() || !S.data || !S.data.loginAll) return;
    if (wkFlushing) { wkMore = true; return; } // 送っている間に押した分は、終わったら続けて送る
    const days = wkWaits().filter((x) => x.q === 1 && !wkOpenOn(x.d)).map((x) => x.d);
    if (!days.length) return;
    if (!navigator.onLine) {
      if (byHand) toast('電波がありません。つながったら自動で保存します', 'err');
      else if (wkPressed.size) toast('電波がないので、まだ保存できていません。つながったら自動で保存します。', 'err');
      wkPressed.clear(); renderBg(); return;
    }
    clearTimeout(wkFlushT); wkFlushing = true; wkMore = false;
    const ln = loginN, ok = [], live = wkPressed.size ? toastWait('保存しています…') : null;
    let again = null, bad = '';
    if (S.route.name === 'home' && !wkPressed.size) renderBg(); // 「保存」を押したときは、もう描き直してある
    try {
      for (const d of days) {
        const dr = wkDraftAll()[wkDraftKey(d)];
        if (!dr || dr.q !== 1 || wkOpenOn(d)) continue;
        const text = wkPressed.get(d);
        try {
          await wkSendDraft(d, dr);
          if (loginN !== ln) break;
          ok.push([d, text]);
        } catch (e) {
          if (loginN !== ln) break;
          wkNotice(d, '前に保存できなかった内容です（まだ保存していません）');
          if (wkWaitErr(e)) { again = e; break; }
          const msg = e.code === 'conflict' ? WK_CHANGED : e.message || '';
          if (e.code === 'conflict') { await loadWk(me().id, true); if (loginN !== ln) break; } // 今の記録を読んでおく：開いてもう一度「保存」を押したら、それを元にして置きかえる
          wkDraftMark(d, { q: 2, msg: msg }); if (text) bad = mdw(d) + 'のやったメニューは、まだ保存していません。' + msg + 'ホームの「開く」から確かめてください。';
        }
        const now = wkDraftAll()[wkDraftKey(d)]; if (!(now && now.q === 1)) wkPressed.delete(d); // もう一度押してあれば、続けて送る
      }
    } finally { wkFlushing = false; }
    if (loginN !== ln) { if (live) live(); return; }
    if (!again) wkFlushN = 0;
    const press = ok.filter((x) => x[1] && !wkPressed.has(x[0])), old = ok.filter((x) => !x[1]).map((x) => mdw(x[0]));
    if (again && wkPressed.size) { if (live) live(wkWhy(again), 'err'); wkPressed.clear(); }
    else if (bad) { if (live) live(bad, 'err'); else toast(bad, 'err'); }
    else if (press.length) { if (live) live(press[press.length - 1][1]); else toast(press[press.length - 1][1]); }
    else if (live) live();
    if (old.length) toast(old.join('・') + ' のやったメニューを保存しました'); else if (again && byHand) toast('まだ保存できませんでした。つながったら自動で保存します', 'err');
    if (!S.data || gated()) return;
    if (again && again.code === 'auth' && live) await loadState(); // ログインが切れていた：ログインの画面にする（入れた中身は、その人の保存待ちとして残っている）
    if (!$('#cam-root .cam')) renderBg();
    if (wkMore) { wkFlush(); return; }
    if (again && again.code !== 'auth' && navigator.onLine && wkFlushN < 6) wkFlushT = setTimeout(() => { wkFlushN++; wkFlush(); }, 30000 * (wkFlushN + 1)); // 電波はあるのに返事がなかった：間をあけて6回まで
  }
  /** ホームのお知らせ：まだ保存できていないやったメニュー */
  function wkWaitBanner() {
    if (!loginAll() || !mePlayer()) return '';
    return wkWaits().filter((x) => !(x.q === 1 && wkPressed.has(x.d))).map((x) => '<div class="banner warn draft clipnote wk-wait" role="status">' + (wkFlushing && x.q === 1 ? '<span class="spin"></span>' : icon('alert')) + '<span>' + mdw(x.d) + (wkFlushing && x.q === 1 ? 'のやったメニューを保存しています…' : 'のやったメニューが未保存です') +
      '<small>' + (x.q === 1 ? '電波がもどったら、自動で保存します。' : esc(x.msg) + '開いて確かめてから、「保存」を押してください。') + '</small></span>' +
      (x.q === 1 ? '<button class="btn small primary" data-act="wk-flush"' + (wkFlushing ? ' disabled' : '') + '>保存する</button>' : '') + '<button class="btn small' + (x.q === 1 ? '' : ' primary') + '" data-act="wk-open" data-d="' + x.d + '">開く</button></div>').join('');
  }

  // ---- 入力（シート）。2.29.0：種目ごとのカードに、セットを1行ずつ（↑↓で並べ替え）。2.30.0：空のセット3つから・＋は空のセットを足す ----
  let WK = null; // { d, ex:[{ n, sets:[{w, r}] }], note, had, moreEx, restored }
  const WK_DEF_SETS = 3; // 2.30.0：種目のカードは空のセット3つから
  const wkBlankSets = (k) => Array.from({ length: k }, () => ({ w: null, r: null }));
  // auto：セットの行が最初のまま（足す・消すをしていない）。数のないカードを保存するとき、この行の数は「◯セット」と数えない
  const wkBlank = (k) => ({ n: '', sets: wkBlankSets(k || WK_DEF_SETS), auto: true });
  const wkFilledSet = (x) => x.w !== null || x.r !== null;
  /** 行（サーバーの形）→ 種目カード。s が2以上の行は、その数だけセットの行に分ける（20まで） */
  function wkToEx(items) {
    const ex = [];
    (items || []).forEach((it) => {
      const n = String(it.n || ''), last = ex[ex.length - 1];
      let c = last && n && last.n && L.exKey(last.n) === L.exKey(n) ? last : null;
      if (!c) { c = { n: n, sets: [] }; ex.push(c); }
      const w = wkN(it.w), r = wkN(it.r), k = Math.min(Math.max(1, Math.round(wkN(it.s) || 1)), WK_SPLIT_MAX);
      for (let i = 0; i < k; i++) c.sets.push({ w: w, r: r });
    });
    // 数もセット数もない行（種目名だけ）は、空のセット3つのカードに
    ex.forEach((c) => { if (c.sets.length <= 1 && !c.sets.some(wkFilledSet)) { c.sets = wkBlankSets(WK_DEF_SETS); c.auto = true; } });
    return ex;
  }
  /** 種目カード → 行（保存する形）。空のセットは捨てる。数のないカードは「種目名（＋セット数）」の1行。空のカードは捨てる */
  function wkFromEx(ex) {
    const out = [];
    (ex || []).forEach((c) => {
      const n = String(c.n || '').trim(), filled = (c.sets || []).filter(wkFilledSet);
      if (!n && !filled.length) return;
      if (!filled.length) { out.push({ n: n, w: null, r: null, s: !c.auto && c.sets.length > 1 ? c.sets.length : null }); return; }
      const z = (v) => (v === 0 ? null : v), before = out.length; // 0kg・0回は「なし」（自重の種目など）
      filled.forEach((x) => { if (z(x.w) !== null || z(x.r) !== null) out.push({ n: n, w: z(x.w), r: z(x.r), s: 1 }); });
      if (out.length === before) out.push({ n: n, w: null, r: null, s: filled.length > 1 ? filled.length : null });
    });
    return out;
  }
  const wkSetCount = () => WK.ex.reduce((a, c) => a + c.sets.length, 0);
  /** pre：AIの下書き（2.32.0-t10）{ items, note, mode（add＝その日の分に足す・replace＝置きかえる・空＝その日はまだない） }。入れかけの下書きより先に使う。保存は本人が押す */
  async function openWorkout(d, pre) {
    const m = me();
    if (!m || !mePlayer()) return;
    d = d || S.data.today;
    openSheet('やったメニュー・' + mdw(d), '<p class="empty small loading">読み込んでいます…</p>', { wide: true });
    dictNeed(); // 種目を辞典から探す
    const list = await loadWk(m.id);
    if (!$('#sheet-root .sheet')) return;
    if (!list) { $('#sheet-root .sheet-b').innerHTML = '<p class="form-err">読み込めませんでした。' + esc(S.wkErr[m.id] || '') + '</p><div class="actions"><button type="button" class="btn" data-act="sheet-close">閉じる</button><button type="button" class="btn primary" data-act="wk-open" data-d="' + d + '">もう一度</button></div>'; return; }
    const cur = wkOf(m.id, d);
    WK = { d: d, ex: cur ? wkToEx(cur.items) : [], note: cur ? cur.note : '', had: !!cur, base: cur ? cur.at || '' : '', undo: null, wait: 0, moreEx: false, restored: false, ai: !!pre, aiKey: pre && pre.key ? pre.key + ':' + (pre.mode || 'new') : '', merged: '' };
    // 入れかけの下書き（まだ保存していないもの）：保存した中身と違えば dex に（2.28.1 の下書き＝行の形も読める）
    const dr = wkDraftGet(d);
    let dex = null;
    if (dr) {
      dex = Array.isArray(dr.ex) ? dr.ex.map((c) => ({ n: String(c.n || ''), sets: (Array.isArray(c.sets) && c.sets.length ? c.sets : [{}]).map((x) => ({ w: wkN(x.w), r: wkN(x.r) })), auto: !!c.auto })) : wkToEx(dr.items);
      if (wkSig(dex, dr.note) === wkSig(WK.ex, WK.note) || wkFromEx(dex).length + (String(dr.note || '').trim() ? 1 : 0) === 0) { dex = null; if (!pre) wkDraftDrop(d); }
    }
    const own = !!(pre && pre.key && dex && String(dr.ai || '').split(':')[0] === pre.key); // その入れかけは、同じAIの下書きを前に開いて直していたもの
    if (own && dr.ai === WK.aiKey) { WK.ex = dex; WK.note = dr.note || ''; WK.merged = 'again'; } // その続き
    else if (pre) {
      if (own) dex = null; // 「足す」「置きかえる」を選び直した：初めから作る（AIの分が二重に入らないように）
      // 手で入れかけていた内容があれば、それに足す（2.32.0-t17：前は、AIの下書きを保存すると、入れかけが消えていた）。「置きかえる」を選んだときだけ、入れかけは使わない
      const from = dex && pre.mode !== 'replace' ? { ex: dex.filter((c) => c.n || c.sets.some((x) => x.w !== null || x.r !== null)), note: dr.note || '', join: 1 } : pre.mode === 'add' ? { ex: WK.ex, note: WK.note, join: 1 } : { ex: [], note: WK.note, join: 0 };
      WK.ex = from.ex.concat(wkToEx(pre.items || []));
      WK.note = pre.note ? (from.join && from.note ? from.note + ' / ' + pre.note : pre.note) : from.note;
      WK.merged = dex ? (pre.mode === 'replace' ? 'drop' : 'add') : '';
    } else if (dex) { WK.ex = dex; WK.note = dr.note || ''; WK.restored = true; WK.wait = dr.q || 0; WK.sending = dr.q === 1 && wkPressed.has(d); WK.aiKey = dr.ai || ''; }
    if (!WK.ex.length) WK.ex.push(wkBlank());
    wkRender();
  }
  /** 空いているセットのうすい数（前回の同じ番号のセット。足りなければ前回の最後のセット） */
  const wkPh = (ps, si, k) => { const v = ps.length ? (ps[si] || ps[ps.length - 1])[k] : null; return v !== null && v !== undefined ? String(v) : (k === 'w' ? 'kg' : '回'); };
  function wkSetHtml(x, ci, si, ps) {
    const no = si + 1, rm = wk1rm(x.w, x.r);
    ps = ps || [];
    const pw = wkPh(ps, si, 'w'), pr = wkPh(ps, si, 'r');
    return '<li class="wk-set" data-s="' + si + '"><span class="wk-no num">' + no + '</span>' +
      '<input type="number" name="w" inputmode="decimal" step="any" min="0" max="1000" value="' + esc(wkNum(x.w)) + '" placeholder="' + esc(pw) + '"' + (pw !== 'kg' ? ' class="pv"' : '') + ' aria-label="' + no + 'セット目の重さ（kg）">' +
      '<input type="number" name="r" inputmode="numeric" step="1" min="0" max="1000" value="' + esc(wkNum(x.r)) + '" placeholder="' + esc(pr) + '"' + (pr !== '回' ? ' class="pv"' : '') + ' aria-label="' + no + 'セット目の回数">' +
      '<span class="wk-rm num' + (rm ? '' : ' none') + '" aria-label="推定1RM">' + (rm ? wkKg(rm) : '—') + '</span>' +
      '<button type="button" class="wk-sdel" data-act="wk-set-del" data-c="' + ci + '" data-s="' + si + '" aria-label="' + no + 'セット目を消す">' + icon('trash') + '</button></li>';
  }
  function wkPrevHtml(c, ci, p) {
    if (!p) return '<div class="wk-prev" hidden></div>';
    return '<div class="wk-prev"><span class="wk-pd">前回 ' + mdw(p.d) + '</span><b>' + esc(wkLinesText(p.its) || '種目だけ') + '</b>' +
      (wkPrevSets(p).length ? '<button type="button" class="wk-puse" data-act="wk-prev-use" data-c="' + ci + '">前回と同じを入れる</button>' : '') + '</div>';
  }
  function wkCmpHtml(c, p) {
    const x = wkCmp(c, p);
    return '<p class="wk-cmp' + (x && x.up ? ' up' : '') + '"' + (x ? '' : ' hidden') + '>' + (x ? esc(x.t) : '') + '</p>';
  }
  function wkCardHtml(c, ci, n) {
    const p = c.n ? wkPrevOf(c.n, WK.d) : null, ps = wkPrevSets(p);
    return '<li class="wk-ex" data-c="' + ci + '"' + (c.auto ? ' data-auto="1"' : '') + ' data-pk="' + esc(c.n ? wkCanon(c.n) : '') + '">' +
      '<div class="wk-exh"><input type="text" class="wk-n" name="n" maxlength="40" placeholder="種目（例：ベンチ・スクワット）" value="' + esc(c.n || '') + '" aria-label="種目名（辞典から探せます）" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false">' +
      '<button type="button" class="wk-mv up" data-act="wk-ex-up" data-c="' + ci + '" aria-label="この種目を上へ"' + (ci === 0 ? ' disabled' : '') + '>' + icon('next') + '</button>' +
      '<button type="button" class="wk-mv dn" data-act="wk-ex-down" data-c="' + ci + '" aria-label="この種目を下へ"' + (ci === n - 1 ? ' disabled' : '') + '>' + icon('next') + '</button>' +
      '<button type="button" class="xbtn wk-del" data-act="wk-ex-del" data-c="' + ci + '" aria-label="この種目を消す">×</button></div>' +
      '<div class="exs" hidden></div>' + wkFreeHtml(c) +
      wkPrevHtml(c, ci, p) +
      '<div class="wk-sh" aria-hidden="true"><span>セット</span><span>重さ（kg）</span><span>回数</span><span>推定1RM</span><span></span></div>' +
      '<ol class="wk-sets">' + c.sets.map((x, si) => wkSetHtml(x, ci, si, ps)).join('') + '</ol>' + (WK.undo && WK.undo.set && WK.undo.ci === ci ? wkUndoHtml(WK.undo) : '') + wkCmpHtml(c, p) +
      '<button type="button" class="wk-sadd" data-act="wk-set-add" data-c="' + ci + '">' + icon('plus') + 'セットを足す</button></li>';
  }
  function wkTotHtml() {
    const t = wkTotals(wkFromEx(WK.ex));
    const box = (l, v) => '<div><small>' + l + '</small><b class="num">' + v + '</b></div>';
    return box('種目', t.ex) + box('セット', t.sets) + box('レップ', t.reps) + box('総負荷量', wkVolText(t.vol));
  }
  /** 辞典にも登録にもない種目名のとき、名前の下に一言（そのまま保存できる） */
  const wkFreeHtml = (c) => '<p class="wk-nfree"' + (c.n && DICT && !exResolve(c.n) ? '' : ' hidden') + '>辞典にない種目です（このまま保存できます）</p>';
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
    const sc = wkSetCount();
    $('#sheet-root .sheet-b').innerHTML =
      (WK.ai ? aiBackHtml() : '') + // AIの下書きから開いた（2.32.0-t10）：AIの会話にもどれる
      '<form data-form="workout" class="form wk-form">' +
      (WK.ai ? aiDraftNote('', { add: '保存していなかった入れかけの内容に、足してあります。', drop: '保存していなかった入れかけの内容は、入れていません。', again: '前に開いて直していた続きです。' }[WK.merged] || '') : '<p class="lead-line small">やった種目を残しておくと、部員のページの「やった種目」に重さの推移と自己ベストが出ます。入れるかどうかは自由です（「実施した」は動画で付きます）。</p>') +
      (WK.restored ? '<p class="wk-restored" role="status">' + icon('alert') + '<span>' + (WK.sending ? 'いま保存しています。直したら、もう一度「保存」を押してください' : WK.wait ? '前に保存できなかった内容です（まだ保存していません）' : '前に入れかけた内容を戻しました（まだ保存していません）') + '</span>' + (WK.sending ? '' : '<button type="button" class="textbtn" data-act="wk-draft-drop">捨てる</button>') + '</p>' : '') +
      (src.length ? '<div class="wk-src"><p class="wk-src-t">ワンタップで入れる</p>' +
        grp('day', '日ごと', '前にやった日の種目をまるごと') + grp('ex', '種目ごと', '前回の重さ・回数で1種目') + grp('menu', '部のメニュー') + '</div>' : '') +
      '<div class="wk-tot" aria-live="polite" aria-label="この日の合計">' + wkTotHtml() + '</div>' +
      '<ul class="wk-exs">' + WK.ex.map((c, ci) => (WK.undo && WK.undo.card && WK.undo.ci === ci ? '<li>' + wkUndoHtml(WK.undo) + '</li>' : '') + wkCardHtml(c, ci, WK.ex.length)).join('') +
      (WK.undo && WK.undo.card && WK.undo.ci >= WK.ex.length ? '<li>' + wkUndoHtml(WK.undo) + '</li>' : '') + '</ul>' +
      '<button type="button" class="btn small wk-add" data-act="wk-add"' + (WK.ex.length >= WK_MAX_EX || sc >= WK_MAX ? ' disabled' : '') + '>' + icon('plus') + '種目を足す</button>' +
      '<label>メモ（任意）<textarea name="note" rows="2" maxlength="300" placeholder="例：ベンチが軽く感じた／肩に違和感">' + esc(WK.note || '') + '</textarea></label>' +
      '<p class="hint">重さ・回数は、わかるところだけで大丈夫です。空いているセットは保存しません（3つのうち2セットだけ入れれば2セット）。空いているセットのうすい数字は前回の分です（そのまま入れるときは「前回と同じを入れる」）。推定1RM は「重さ×(1＋回数÷40)」です。見られるのは自分と幹部（管理者・マネージャー・主将・副主将）だけです。</p>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions">' + (WK.had ? '<button type="button" class="btn danger" data-act="wk-clear">この日の分を消す</button>' : '<button type="button" class="btn" data-act="sheet-close">やめる</button>') +
      '<button class="btn primary" type="submit">保存</button></div></form>';
    stickActions(); // 「保存」をいつも下に（46-form.js）
  }
  /** 画面の入力を WK に写す（足す・消す・並べ替え・ワンタップの前に、打ちかけの分を消さないように） */
  function wkRead() {
    if (!WK) return;
    const cards = $$('#sheet-root .wk-ex');
    if (!cards.length) return;
    const num = (x) => { x = String(x || '').trim(); return x === '' ? null : Number(x.normalize('NFKC')); };
    const val = (el, n) => { const x = el.querySelector('[name="' + n + '"]'); return x ? x.value : ''; };
    WK.ex = cards.map((li) => ({ n: val(li, 'n').trim(), sets: Array.from(li.querySelectorAll('.wk-set')).map((row) => ({ w: num(val(row, 'w')), r: num(val(row, 'r')) })), auto: li.dataset.auto === '1' }));
    const nt = $('#sheet-root textarea[name="note"]');
    if (nt) WK.note = nt.value;
  }
  /** 打っている間：セットごとの推定1RMと、その日の合計だけ書き直す（入力欄は作り直さない） */
  function wkLive() {
    if (!WK || !$('#sheet-root .wk-ex')) return;
    wkRead();
    $$('#sheet-root .wk-ex').forEach((li, ci) => {
      const c = WK.ex[ci];
      if (!c) return;
      li.querySelectorAll('.wk-set').forEach((row, si) => { const x = c.sets[si], el = row.querySelector('.wk-rm'); if (x && el) { const rm = wk1rm(x.w, x.r); el.textContent = rm ? wkKg(rm) : '—'; el.classList.toggle('none', !rm); } });
      // 種目名が変わったら、前回の行と、空いているセットのうすい数を作り直す（入力欄は作り直さない）
      const pk = c.n ? wkCanon(c.n) : '', p = c.n ? wkPrevOf(c.n, WK.d) : null;
      if (li.dataset.pk !== pk) {
        li.dataset.pk = pk;
        const old = li.querySelector('.wk-prev'), tmp = document.createElement('div');
        tmp.innerHTML = wkPrevHtml(c, ci, p);
        if (old && tmp.firstChild) old.replaceWith(tmp.firstChild);
        const ps = wkPrevSets(p);
        li.querySelectorAll('.wk-set').forEach((row, si) => ['w', 'r'].forEach((k) => { const inp = row.querySelector('input[name="' + k + '"]'); if (!inp) return; const ph = wkPh(ps, si, k); inp.placeholder = ph; inp.classList.toggle('pv', ph !== (k === 'w' ? 'kg' : '回')); }));
      }
      const nf = li.querySelector('.wk-nfree');
      if (nf) nf.hidden = !(c.n && DICT && !exResolve(c.n) && !(EXS && EXS.input === li.querySelector('.wk-n')));
      const cm = li.querySelector('.wk-cmp'), x = wkCmp(c, p);
      if (cm) { cm.textContent = x ? x.t : ''; cm.hidden = !x; cm.classList.toggle('up', !!(x && x.up)); }
    });
    const t = $('#sheet-root .wk-tot');
    if (t) t.innerHTML = wkTotHtml();
  }
  const wkAfter = () => { wkRender(); wkDraftSave(); };
  function wkAdd() {
    wkRead();
    if (WK.ex.length >= WK_MAX_EX) { toast('種目は' + WK_MAX_EX + '個までです', 'err'); return; }
    const room = WK_MAX - wkSetCount();
    if (room < 1) { toast('セットは全部で' + WK_MAX + 'セットまでです', 'err'); return; }
    WK.ex.push(wkBlank(Math.min(WK_DEF_SETS, room))); wkAfter();
    const l = $$('#sheet-root .wk-n'); if (l.length) l[l.length - 1].focus();
  }
  /** セットを足す：空のセットを1つ（2.30.0。前は前のセットの数を写していた）。うすい数字は前回の分 */
  function wkSetAdd(ci) {
    wkRead();
    const c = WK.ex[ci];
    if (!c) return;
    if (wkSetCount() >= WK_MAX) { toast('セットは全部で' + WK_MAX + 'セットまでです', 'err'); return; }
    c.sets.push({ w: null, r: null }); c.auto = false;
    wkAfter();
  }
  function wkSetDel(ci, si) {
    wkRead();
    const c = WK.ex[ci];
    if (!c) return;
    const x = c.sets[si], last = c.sets.length === 1;
    if (last) c.sets = [{ w: null, r: null }]; else c.sets.splice(si, 1);
    c.auto = false;
    wkUndoSet(x && wkFilledSet(x) ? { ci: ci, si: si, set: x, last: last, t: (c.n || '種目') + 'の' + (si + 1) + 'セット目' } : null);
    wkAfter();
  }
  // 消したものを、すぐ戻せるように（2.33.0）：消した所に「○○を消しました［元に戻す］」を10秒出す。中身のないカード・セットのときは出さない
  let wkUndoT = 0;
  function wkUndoSet(u) {
    clearTimeout(wkUndoT); WK.undo = u;
    if (u) wkUndoT = setTimeout(() => { if (WK && WK.undo === u) { WK.undo = null; const el = $('#sheet-root .wk-undo'); if (el) el.remove(); } }, 10000);
  }
  function wkUndo() {
    const u = WK && WK.undo;
    if (!u) return;
    wkRead();
    if (u.card) {
      if (WK.ex.length === 1 && !WK.ex[0].n && !WK.ex[0].sets.some(wkFilledSet)) WK.ex = []; // 全部消したときに出る、空のカード
      WK.ex.splice(Math.min(u.ci, WK.ex.length), 0, u.card);
    } else {
      const c = WK.ex[u.ci];
      if (c) { if (u.last && c.sets.length === 1 && !wkFilledSet(c.sets[0])) c.sets = [u.set]; else c.sets.splice(Math.min(u.si, c.sets.length), 0, u.set); }
    }
    wkUndoSet(null);
    wkAfter(); toast('元に戻しました');
  }
  const wkUndoHtml = (u) => '<div class="wk-undo" role="status"><span>' + esc(u.t) + 'を消しました</span><button type="button" class="btn small" data-act="wk-undo">元に戻す</button></div>';
  /** 「前回と同じを入れる」：空いているセットに前回の数を入れ、前回のほうが多ければセットを足す（入れてあるセットはそのまま） */
  function wkPrevUse(ci) {
    wkRead();
    const c = WK.ex[ci];
    if (!c || !c.n) return;
    const p = wkPrevOf(c.n, WK.d), ps = wkPrevSets(p);
    if (!ps.length) { toast('前回は重さ・回数を入れていませんでした'); return; }
    const n = Math.max(c.sets.length, ps.length), out = [];
    for (let i = 0; i < n; i++) { const x = c.sets[i]; out.push(x && wkFilledSet(x) ? x : ps[i] ? { w: ps[i].w, r: ps[i].r } : x || { w: null, r: null }); }
    while (out.length > ps.length && out.length > 1 && !wkFilledSet(out[out.length - 1])) out.pop();
    if (wkSetCount() - c.sets.length + out.length > WK_MAX) { toast('セットは全部で' + WK_MAX + 'セットまでです', 'err'); return; }
    const same = JSON.stringify(out) === JSON.stringify(c.sets);
    c.sets = out; c.auto = false;
    wkAfter();
    toast(same ? '前回の分は、もう入っています' : '前回（' + mdw(p.d) + '）と同じ数を入れました。違うところは直してください');
  }
  function wkExDel(ci) {
    wkRead();
    const c = WK.ex.splice(ci, 1)[0], n = c ? c.sets.filter(wkFilledSet).length : 0;
    if (!WK.ex.length) WK.ex.push(wkBlank());
    wkUndoSet(c && (c.n || n) ? { ci: ci, card: c, t: (c.n || '種目') + (n ? '（' + n + 'セット）' : '') } : null);
    wkAfter();
  }
  function wkExMove(ci, dir) {
    wkRead();
    const j = ci + dir;
    if (j < 0 || j >= WK.ex.length) return;
    const t = WK.ex[ci]; WK.ex[ci] = WK.ex[j]; WK.ex[j] = t;
    wkUndoSet(null); // 並びが変わると、戻す場所がわからなくなる
    wkAfter();
    const b = $('#sheet-root .wk-ex[data-c="' + j + '"] .wk-mv.' + (dir < 0 ? 'up' : 'dn'));
    if (b && !b.disabled) b.focus(); // 続けて押せるように
  }
  function wkMoreEx() { wkRead(); WK.moreEx = !WK.moreEx; wkRender(); }
  function wkDraftThrow() {
    wkDraftDrop(WK.d);
    const cur = wkOf(me().id, WK.d);
    WK.ex = cur ? wkToEx(cur.items) : [wkBlank()];
    WK.note = cur ? cur.note : ''; WK.restored = false; WK.wait = 0; WK.aiKey = ''; wkUndoSet(null);
    wkRender(); toast('入れかけの内容を捨てました');
  }
  /** ワンタップ：中身の種目をカードで足す（空のカードは置きかえる）。もう入っている種目は足さない（数のないカードなら数を入れる） */
  function wkUseSource(k) {
    wkRead();
    const x = wkSources(WK.d).find((y) => y.k === k);
    if (!x) return;
    const keep = WK.ex.filter((c) => c.n || c.sets.some(wkFilledSet));
    let added = 0;
    wkToEx(x.items).forEach((c) => {
      const same = keep.find((e) => e.n && L.exKey(e.n) === L.exKey(c.n));
      if (same) { if (!same.sets.some(wkFilledSet) && c.sets.some(wkFilledSet)) { same.sets = c.sets; same.auto = false; added++; } return; }
      if (keep.length < WK_MAX_EX && keep.reduce((a, e) => a + e.sets.length, 0) + c.sets.length <= WK_MAX) { keep.push(c); added++; }
    });
    WK.ex = keep.length ? keep : [wkBlank()];
    wkAfter();
    toast(added ? '「' + x.label + '」を入れました。重さや回数を直せます' : '「' + x.label + '」の種目は、もう入っています');
  }
  async function wkSave(btn, clear) {
    wkRead();
    const items = clear ? [] : wkFromEx(WK.ex);
    if (items.some((it) => !it.n)) { sheetError('種目名が空のカードがあります。種目名を入れるか、×で消してください。'); return; }
    if (items.some((it) => [it.w, it.r, it.s].some((v) => v !== null && (!isFinite(v) || v < 0)))) { sheetError('重さ・回数は数で入れてください。'); return; }
    if (items.length > WK_MAX || wkExCount(items) > WK_MAX_EX) { sheetError('セットは全部で' + WK_MAX + 'セット、種目は' + WK_MAX_EX + '個までです。'); return; }
    const note = clear ? '' : (WK.note || '').trim();
    if (!clear && !items.length && !note) { sheetError(WK.had ? '空にするときは「この日の分を消す」を押してください。' : '種目を1つ以上入れてください（ワンタップでも入れられます）。'); return; }
    const m = me(), d = WK.d;
    clearTimeout(wkDraftTimer); wkDraftTimer = 0;
    // 先にこのスマホへしまえたら、待たずに閉じて、裏で送る（2.34.0）。しまえないとき（空きがない など）と「この日の分を消す」は、返事を待つ
    if (!clear && wkDraftSave() && wkDraftMark(d, { q: 1, msg: '', base: WK.base || '' })) {
      const prs = wkPRsFor(wkList(m.id), d, items);
      wkPressed.set(d, 'やったメニューを残しました（' + wkTotText(wkTotals(items)) + '）');
      WK = null; closeSheet(); render();
      if (prs.length) wkCelebrate(prs);
      wkFlush();
      return;
    }
    const sent = wkSig(WK.ex, note), base = WK.base || '', wk0 = WK;
    const here = () => WK === wk0 && wkOpenOn(d); // 待っている間に閉じたり、ほかの画面を開いたりしていないか
    const say = (t) => { if (here()) sheetError(t); else toast(t, 'err'); };
    await busy(btn, async () => {
      try {
        const prs = clear ? [] : wkPRsFor(wkList(m.id), d, items);
        const at = await wkSend(d, items, note, base);
        if (at === null) return;
        if (clear) wkDraftDrop(d);
        else if (here()) {
          wkRead(); wkDraftDrop(d);
          if (wkSig(WK.ex, WK.note) !== sent) { // 待っている間に直していた（2.33.0-t2）：閉じずに残す。前は、直した分が消えていた
            WK.base = at; WK.had = true; wkDraftSave(); render();
            sheetError('ここまでの内容は保存しました。そのあと直した分は、もう一度「保存」を押してください。');
            return;
          }
        } else wkSaved(d, sent, at); // 閉じたあとに直した分があれば、下書きに残す
        if (here()) { WK = null; closeSheet(); }
        render();
        if (prs.length && !$('#sheet-root .sheet')) wkCelebrate(prs);
        else toast(clear ? mdw(d) + 'のやったメニューを消しました' : 'やったメニューを残しました（' + wkTotText(wkTotals(items)) + '）');
      } catch (e) {
        if (e.code === 'conflict') { // そのあいだに、同じ日の記録が変わっていた：今の記録を読んでおく（もう一度押すと、この内容に置きかわる）
          await loadWk(m.id, true);
          const cur = wkOf(m.id, d);
          if (WK && WK.d === d) { WK.base = cur ? cur.at || '' : ''; WK.had = !!cur; }
          say(e.message); return;
        }
        if (clear || !wkWaitErr(e)) { say(e.message + (clear ? '' : '（入れた内容はこのスマホに残してあります）')); return; }
        // つながらない・混んでいる・ログインが切れた：保存待ちにする（2.33.0）。このあと直したら、直した分をもう一度「保存」してもらう（下書きを書き直すと印が消える）
        const dr = wkDraftAll()[wkDraftKey(d)];
        wkDraftMark(d, { q: dr && wkSig(dr.ex, dr.note) === sent ? 1 : 2, msg: '', base: base }); // 送っている間に直していたら、直した分は自動では保存しない
        const why = wkWhy(e);
        if (S.route.name === 'home') render(); // うしろのホームに「まだ保存できていません」を出しておく
        if (here()) sheetError(why + '入れた内容は残してあるので、このまま閉じても大丈夫です。'); else toast(why, 'err');
        if (e.code !== 'auth' && navigator.onLine) { clearTimeout(wkFlushT); wkFlushT = setTimeout(wkFlush, 30000); }
      }
    });
  }
  /** 自己ベストを更新したお祝い（2.28.1） */
  function wkCelebrate(prs) {
    openSheet('自己ベスト更新！', '<div class="wk-cele"><p class="wk-cele-i" aria-hidden="true">🎉</p><ul class="wk-cele-l">' + prs.slice(0, 6).map((x) =>
      '<li><b>' + esc(x.n) + '</b><span class="num">' + esc(wkPRText(x)) + '</span></li>').join('') + '</ul>' +
      '<p class="lead-line small">部員のページの「やった種目」で推移を見られます。</p>' +
      '<div class="actions"><button type="button" class="btn primary" data-act="sheet-close">閉じる</button></div></div>');
  }

  // ---- ホーム：入れる入口。2.30.0：その日の動画を出したあとに「今日のトレーニング」のカード（やったメニュー・マックス） ----
  function homeWkCta(posted) {
    const m = me();
    if (!m || !mePlayer() || !loginAll() || !posted) return '';
    const today = S.data.today;
    // カメラの裏では読まない（2.34.0）：「送る」と重なって遅くなる。閉じて描き直したときに読む
    if (S.wk[m.id] === undefined && !S.wkErr[m.id] && !$('#cam-root .cam')) loadWk(m.id).then(() => { if (S.route.name === 'home') renderBg(); });
    // 読み込む前でも、カードは出しておく（2.34.0）：前に開いたときの内容で。わからなければ「まだない」として出す（動画を出した直後は、ふつうまだない）。届いてちがっていたら、そこで直る
    const cur = wkToday(), skip = !cur && store.get('wkSkip', '') === today;
    const maxBtn = '<button type="button" class="textbtn wk-max" data-act="max-new" data-id="' + m.id + '">' + icon('plus') + 'マックスを入れる</button>';
    if (skip) return '<div class="wk-cta-row"><button type="button" class="textbtn wk-cta" data-act="wk-open" data-d="' + today + '">' + icon('plus') + 'やったメニューを残す（任意）</button>' + maxBtn + '</div>';
    let body;
    if (cur) {
      body = '<p><b>今日のトレーニング</b>やったメニュー：' + cur.ex + '種目・' + cur.sets + 'セット</p>' +
        '<div class="wk-ask-b"><button type="button" class="btn small" data-act="wk-open" data-d="' + today + '">見る・直す</button></div>';
    } else if (wkWaits().some((x) => x.d === today)) { // 入れたのに、まだ保存できていない：もう一度入れるように聞かない（2.33.0）
      body = '<p><b>今日のトレーニング</b>やったメニューは入れてあります（未保存）</p>' +
        '<div class="wk-ask-b"><button type="button" class="btn small" data-act="wk-open" data-d="' + today + '">開く</button></div>';
    } else {
      body = '<p><b>今日のトレーニング</b>今日の1本、おつかれさまでした！今日やったメニューも記録しますか？<small>種目・重さ・回数を残すと、自己ベストと重さの推移が見られます（任意）</small></p>' +
        '<div class="wk-ask-b"><button type="button" class="btn small" data-act="wk-skip">今日はしない</button><button type="button" class="btn primary small" data-act="wk-open" data-d="' + today + '">' + icon('plus') + '記録する</button></div>';
    }
    return '<div class="wk-ask" role="group" aria-label="今日のトレーニング">' + body + '<div class="wk-max-row"><small>マックスを測った日は</small>' + maxBtn + '</div></div>';
  }

  // ---- 自分のページのカレンダー：日を押すと、その日のこと（動画・やったメニュー）。2.30.0 ----
  /** やったメニューを入れられる日か（今日から WK_PAST 日前まで） */
  const wkDayOk = (d) => d <= S.data.today && d >= L.addDays(S.data.today, -WK_PAST);
  /** やったメニューの入口（その日の分があれば「見る・直す」） */
  function wkDayBtn(mid, d, cls) {
    if (!wkDayOk(d)) return '';
    const cur = wkOf(mid, d);
    return '<button type="button" class="btn' + (cls || '') + (cur ? '' : ' primary') + '" data-act="wk-open" data-d="' + d + '">' + icon(cur ? 'check' : 'plus') +
      (cur ? 'やったメニュー（' + wkExCount(cur.items) + '種目）を見る・直す' : 'この日のやったメニューを入れる') + '</button>';
  }
  function openMyDay(d) {
    const m = me();
    if (!m) return;
    const st = L.cellState(S.idx, memberById(m.id), d, S.data.today);
    const cl = clipDayMap(m.id, { from: d, to: d })[d];
    let h = '<p class="lead-line">' + cellOf(st)[1] + '</p>';
    if (cl) h += '<div class="toolbar"><button class="btn" data-act="clip-open" data-id="' + esc(cl.id) + '">' + icon('cam') + 'この日の動画を見る</button></div>';
    if (!Array.isArray(S.wk[m.id])) h += '<p class="empty small loading">やったメニューを読み込んでいます…</p>';
    else if (wkDayOk(d)) {
      const cur = wkOf(m.id, d);
      h += '<h3 class="myday-h">やったメニュー</h3>' + (cur ? '<p>' + wkGroups(cur.items).filter((g) => g.n).map((g) => esc(g.n)).join('、') + '</p>' : '<p class="hint">まだ入れていません（任意）。</p>') +
        '<div class="toolbar">' + wkDayBtn(m.id, d) + '</div>';
    } else h += '<p class="hint">やったメニューを入れられるのは、今日から' + WK_PAST + '日前までです。</p>';
    openSheet(mdw(d), h + '<div class="actions"><button type="button" class="btn" data-act="sheet-close">閉じる</button></div>');
    if (!Array.isArray(S.wk[m.id])) loadWk(m.id).then(() => { if ($('#sheet-root .sheet') && S.sheetDay === d) openMyDay(d); });
    S.sheetDay = d;
  }
  // ---- ホーム（幹部）：この7日で自己ベストを更新した人（2.28.1） ----
  S.wkPR = null; // { at, list, goals, err }
  let wkPRBusy = false;
  function loadWkPR() {
    if (wkPRBusy) return;
    wkPRBusy = true;
    const old = S.wkPR; // 読んでいる間も、今の一覧を出しておく（2.34.0。前は消えて、下の物がずれていた）
    api('wkPRs', { days: 7 }, { bg: true }).then((r) => { S.wkPR = { at: Date.now(), list: r.prs || [], goals: r.goals || [] }; homeKeep('pr', { list: S.wkPR.list, goals: S.wkPR.goals }); })
      .catch((e) => { if (e && e.code === 'relogin') return; S.wkPR = { at: Date.now(), list: old && old.list ? old.list : [], goals: old && old.goals ? old.goals : [], err: e.message || 'error' }; })
      .then(() => { wkPRBusy = false; if (S.route.name === 'home') renderBg(); });
  }
  function homeWkPR() {
    const m = me();
    if (!m || !loginAll() || m.perm === 'guest' || !can('anyStaff')) return '';
    if (!S.wkPR) { const h = homeSeen('pr'); if (h) S.wkPR = { at: 0, list: h.list || [], goals: h.goals || [] }; } // 前に開いたときの一覧（2.34.0）
    if (!S.wkPR || Date.now() - S.wkPR.at > 300000) loadWkPR();
    const st = S.wkPR;
    if (!st) return '';
    return homeWkGoals(st) + homeWkPRList(st);
  }
  /** 目安に届いた人（2.29.0 案2）：重さの目安（ExRx の3種目は 基本・目標・上級、ほかは部で決めた体重×倍率）に、推定1RM がこの7日ではじめて届いた人（サーバーの wkPRs の goals） */
  function homeWkGoals(st) {
    const g = (st.goals || []).filter((x) => memberById(x.m));
    if (!g.length) return '';
    const by = new Map();
    g.forEach((x) => { if (!by.has(x.m)) by.set(x.m, []); by.get(x.m).push(x); });
    const ids = Array.from(by.keys());
    return '<section class="block wk-goals"><div class="block-h"><h2>目安に届いた人</h2><span class="count">この7日・' + ids.length + '人</span></div><ul class="wk-prl">' +
      ids.slice(0, 10).map((id) => { const l = by.get(id);
        return '<li><button type="button" class="wk-prb" data-act="wk-goto" data-id="' + esc(id) + '" data-k="' + esc(L.exKey(l[0].en || l[0].n)) + '"><span class="wk-prn">' + esc(nameOf(id)) + '</span><span class="wk-prx">' +
          l.slice(0, 3).map((x) => '<span><b>' + esc(x.n) + '</b> 推定1RM ' + wkKg(x.rm) + 'kg（' + (x.lv >= 0 && L.EXRX_LV[x.lv] ? L.EXRX_LV[x.lv] : '目安') + ' ' + x.t + 'kg）</span>').join('') + (l.length > 3 ? '<span>ほか' + (l.length - 3) + '種目</span>' : '') + '</span>' + icon('next') + '</button></li>'; }).join('') +
      (ids.length > 10 ? '<li class="more-n">ほか' + (ids.length - 10) + '人</li>' : '') + '</ul><p class="note">推定1RM が、重さの目安にはじめて届いた人です（ベンチプレス・スクワット・デッドリフトは ExRx の基準の 基本・目標・上級。いまの体重で出します）。幹部だけに見えています。</p></section>';
  }
  function homeWkPRList(st) {
    if (!st.list.length) return '';
    const by = new Map();
    st.list.forEach((x) => { if (!memberById(x.m)) return; if (!by.has(x.m)) by.set(x.m, []); const l = by.get(x.m); if (!l.some((y) => L.exKey(y.n) === L.exKey(x.n))) l.push(x); });
    const ids = Array.from(by.keys());
    return '<section class="block wk-prs"><div class="block-h"><h2>自己ベストを更新した人</h2><span class="count">この7日・' + ids.length + '人</span></div><ul class="wk-prl">' +
      ids.slice(0, 10).map((id) => { const l = by.get(id);
        return '<li><button type="button" class="wk-prb" data-act="wk-goto" data-id="' + esc(id) + '" data-k="' + esc(L.exKey(l[0].n)) + '"><span class="wk-prn">' + esc(nameOf(id)) + '</span><span class="wk-prx">' +
          l.slice(0, 3).map((x) => '<span><b>' + esc(x.n) + '</b> ' + esc(wkPRText(x)) + '</span>').join('') + (l.length > 3 ? '<span>ほか' + (l.length - 3) + '種目</span>' : '') + '</span>' + icon('next') + '</button></li>'; }).join('') +
      (ids.length > 10 ? '<li class="more-n">ほか' + (ids.length - 10) + '人</li>' : '') + '</ul><p class="note">やったメニューを残した人の分だけです（幹部だけに見えています）。</p></section>';
  }

  // ---- 部員のページ：やった種目（重さの推移・自己ベスト・総負荷量・これまで） ----
  /** 種目ごとにまとめる。自己ベスト＝いちばん重い重さ（同じ重さなら回数の多い方）。重さのない種目は回数。推定1RM はいちばん高いセット */
  function wkByEx(list) {
    const map = new Map();
    list.slice().sort((a, b) => (a.d < b.d ? -1 : 1)).forEach((x) => x.items.forEach((it) => {
      if (!it.n) return;
      const k = L.exKey(it.n);
      let g = map.get(k);
      if (!g) { g = { name: it.n, n: 0, days: new Set(), pts: {}, best: null, rm: null }; map.set(k, g); }
      g.name = it.n; g.n++; g.days.add(x.d);
      const w = wkN(it.w), r = wkN(it.r);
      const p = g.pts[x.d];
      if (w !== null) { if (!p || p.w === null || w > p.w) g.pts[x.d] = { w: w, r: r }; }
      else if (r !== null && (!p || (p.w === null && r > (p.r || 0)))) g.pts[x.d] = { w: null, r: r };
      const b = g.best, cand = { w: w, r: r, d: x.d };
      if (w !== null ? (!b || b.w === null || w > b.w || (w === b.w && (r || 0) > (b.r || 0))) : (r !== null && (!b || (b.w === null && r > (b.r || 0))))) g.best = cand;
      const rm = wk1rm(w, r);
      if (rm && (!g.rm || rm > g.rm.v)) g.rm = { v: rm, d: x.d };
    }));
    return Array.from(map.values()).filter((g) => g.best).sort((a, b) => b.days.size - a.days.size || (a.name < b.name ? -1 : 1));
  }
  /** 総負荷量（重さ×回数の合計）の棒グラフ。日ごと＝記録した日（新しい14日分）・週ごと＝この週までの10週 */
  function wkVolChart(list, mode) {
    const byD = {};
    list.forEach((x) => { const v = wkTotals(x.items).vol; if (v > 0) byD[x.d] = (byD[x.d] || 0) + v; });
    let bars;
    if (mode === 'week') {
      const ws0 = L.weekStart(S.data.today);
      bars = [];
      for (let i = 9; i >= 0; i--) {
        const ws = L.addDays(ws0, -7 * i);
        let v = 0;
        for (let k = 0; k < 7; k++) v += byD[L.addDays(ws, k)] || 0;
        bars.push({ lab: md(ws) + '〜', v: v, t: md(ws) + '〜の週' });
      }
    } else bars = Object.keys(byD).sort().slice(-14).map((d) => ({ lab: md(d), v: byD[d], t: mdw(d) }));
    if (!bars.some((b) => b.v > 0)) return '<p class="empty small">重さと回数を入れた日の分が、ここに出ます。</p>';
    const W = 320, H = 136, P = 6, top = 18, bot = 22, bw = (W - P * 2) / bars.length, barW = Math.min(bw * 0.66, 24);
    const max = Math.max(...bars.map((b) => b.v)), step = Math.ceil(bars.length / 7);
    const x = (i) => P + bw * i + bw / 2;
    return '<svg class="bchart wk-vol" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="総負荷量の' + (mode === 'week' ? '週ごと' : '日ごと') + 'の推移">' +
      bars.map((b, i) => { const bh = b.v / max * (H - top - bot);
        return '<rect x="' + (x(i) - barW / 2).toFixed(1) + '" y="' + (H - bot - bh).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(bh, b.v ? 1 : 0).toFixed(1) + '" rx="2"><title>' + b.t + ' ' + wkVolText(b.v) + '</title></rect>' +
          ((bars.length - 1 - i) % step === 0 ? '<text x="' + x(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + b.lab + '</text>' : ''); }).join('') +
      '<text x="2" y="12" class="ax">' + wkVolText(max) + '</text></svg>';
  }
  function wkBlock(m) {
    if (!wkCanSee(m.id)) return '';
    dictNeed(); // 種目の同じさ・部位・重さの目安に使う
    const st = S.wk[m.id], mine = me().id === m.id;
    if (st === undefined && !S.wkErr[m.id]) loadWk(m.id).then(() => { if (S.route.name === 'member') renderBg(); });
    const head = '<section class="block wk-block"><div class="block-h"><h2>やった種目</h2>' + (mine && mePlayer() ? '<span class="bh-a"><button class="btn small" data-act="wk-open" data-d="' + S.data.today + '">' + icon('plus') + '今日の分</button><button class="btn small" data-act="wk-pick">日付を選ぶ</button></span>' : '') + '</div>';
    if (S.wkErr[m.id]) return head + '<p class="empty small clip-err" role="alert">読み込めませんでした。<button type="button" class="btn small" data-act="wk-retry" data-id="' + m.id + '">もう一度</button></p></section>';
    if (!Array.isArray(st)) return head + '<p class="empty small loading">読み込んでいます…</p></section>';
    const note = '<p class="note">' + (mine ? '自分と幹部（管理者・マネージャー・主将・副主将）だけが見られます。' : '本人と幹部だけが見られます。') + '推定1RM は「重さ×(1＋回数÷40)」です。</p>';
    if (!st.length) return head + '<p class="empty small">' + (mine ? 'まだ残していません。やった日に「今日の分」から種目・重さ・回数を入れると、ここに重さの推移と自己ベストが出ます。' : 'まだ残していません。') + '</p>' + note + '</section>';
    const ex = wkByEx(st);
    const sel = ex.find((g) => L.exKey(g.name) === S.wkEx) || ex[0];
    const prs = wkPRSet(st);
    // 体重比（2.28.1）：自己ベストの日かそれより前のいちばん近い体重（なければいちばん新しい体重）
    const bw = (typeof bodyOf === 'function' ? bodyOf(m.id) : []).filter((b) => b[3]);
    const bwAt = (d) => { let v = null; bw.forEach((b) => { if (b[2] <= d) v = b[3]; }); return v || (bw.length ? bw[bw.length - 1][3] : null); };
    let h = head;
    if (ex.length) {
      // 重さの目安とくらべる（2.29.0 案2）：いまの体重での目安（体重の「重さの目安」と同じ）と、推定1RM のいちばん高いセット。
      // ExRx の種目は 基本・目標・上級 の3つに分けた棒（届いた段階は塗りつぶし、いまの段階は途中まで）と「次の段階まで あと○kg」
      const bwNow = bw.length ? bw[bw.length - 1][3] : null;
      const shown = ex.slice(0, 12), lifts = new Map(shown.map((g) => [g, wkLiftOf(g.name)]));
      const hasEx = shown.some((g) => (lifts.get(g) || {}).ex), hasOwn = shown.some((g) => lifts.get(g) && !lifts.get(g).ex);
      const goalHtml = (g) => {
        const lift = lifts.get(g), ts = wkTargets(lift, bwNow);
        if (!ts || !g.rm) return '';
        const v = Math.round(g.rm.v * 10) / 10, kg = (x) => (Math.round(x * 10) / 10).toFixed(1);
        if (!lift.ex) {
          const t = ts[0], ok = v >= t, d = Math.abs(v - t);
          return '<span class="wk-goal' + (ok ? ' ok' : '') + '"><span class="wk-gbar"><i style="width:' + Math.min(100, Math.round(v / t * 100)) + '%"></i></span>' +
            '<small>目安 ' + t + 'kg（体重×' + lift.ratio + '）</small><b>' + (ok ? '達成' + (d >= 0.05 ? '（+' + kg(d) + 'kg）' : '') : 'あと ' + kg(d) + 'kg（' + Math.floor(v / t * 100) + '%）') + '</b></span>';
        }
        const lv = ts.filter((t) => v >= t).length, LV = L.EXRX_LV;
        const segs = ts.map((t, i) => { const lo = i ? ts[i - 1] : 0, f = Math.max(0, Math.min(1, (v - lo) / (t - lo)));
          return '<span' + (i < lv ? ' class="on"' : '') + '><span class="sb"><i style="width:' + Math.round(f * 100) + '%"></i></span><em>' + LV[i] + '</em></span>'; }).join('');
        const st = lv ? LV[lv - 1] + ' 達成' : 'あと ' + kg(ts[0] - v) + 'kg で' + LV[0];
        const nw = (x) => '<span class="nw">' + x + '</span>';
        const next = !lv ? LV[0] + ' ' + ts[0] + 'kg' : lv < 3 ? nw(LV[lv] + ' ' + ts[lv] + 'kg まで') + ' ' + nw('あと ' + kg(ts[lv] - v) + 'kg') : LV[2] + ' ' + ts[2] + 'kg' + (v - ts[2] >= 0.05 ? '（+' + kg(v - ts[2]) + 'kg）' : '');
        return '<span class="wk-goal wk-lv' + (lv ? ' ok' : '') + '" title="' + ts.map((t, i) => LV[i] + ' ' + t + 'kg').join('・') + '"><span class="wk-segs">' + segs + '</span>' +
          '<b>' + st + '</b><small>' + next + '</small></span>';
      };
      h += '<h3 class="sub3">自己ベスト</h3>' +
        (hasEx || hasOwn ? '<p class="wk-goal-note">' + (bwNow ? '推定1RM を、体重 ' + bwNow + 'kg での重さの目安とくらべます' + (hasEx ? '（ベンチプレス・スクワット・デッドリフトは ExRx の基準の 基本・目標・上級）' : '（部で決めた体重×倍率）') + '。' : '体重を入れると、重さの目安とくらべられます。') + '</p>' : '') +
        '<ul class="lifts wk-best">' + shown.map((g) => {
        const b = g.best;
        return '<li class="' + (g === sel ? 'on' : '') + '"><button type="button" class="wk-exbtn" data-act="wk-ex" data-k="' + esc(L.exKey(g.name)) + '" aria-pressed="' + (g === sel) + '">' +
          '<span class="lf-n">' + esc(g.name) + '</span><span class="lf-v">' + (b.w !== null ? '<b class="num">' + b.w + '</b>kg' + (b.r ? '×' + b.r + '回' : '') : '<b class="num">' + b.r + '</b>回') + '</span>' +
          '<small>' + md(b.d) + (g.rm ? '・推定1RM ' + wkKg(g.rm.v) + 'kg' : '') + (b.w && bwAt(b.d) ? '・体重の' + (b.w / bwAt(b.d)).toFixed(2) + '倍' : '') + '・' + g.days.size + '日</small>' + goalHtml(g) + '</button></li>';
      }).join('') + '</ul>';
      if (sel) {
        const days = Object.keys(sel.pts).sort();
        const useW = days.some((d) => sel.pts[d].w !== null);
        const rows = days.filter((d) => (useW ? sel.pts[d].w !== null : sel.pts[d].r !== null)).map((d) => [0, 0, d, useW ? sel.pts[d].w : sel.pts[d].r]);
        h += '<h3 class="sub3">' + esc(sel.name) + 'の' + (useW ? '重さ' : '回数') + 'の推移<small>その日のいちばん' + (useW ? '重い重さ' : '多い回数') + '</small></h3>' +
          (rows.length >= 2 ? bodyChart(rows, 3, useW ? 'kg' : '回', null) : '<p class="empty small">2日分以上残すと、推移のグラフが出ます。</p>');
      }
    }
    h += wkPartsHtml(st);
    // 総負荷量の推移（2.29.0）：日ごと・週ごと
    const vm = S.wkVolMode === 'week' ? 'week' : 'day';
    h += '<div class="wk-volh"><h3 class="sub3">総負荷量の推移<small>重さ×回数の合計</small></h3><div class="seg small wk-volseg" role="group" aria-label="総負荷量のまとめ方">' +
      [['day', '日ごと'], ['week', '週ごと']].map((x) => '<button type="button" data-act="wk-vol" data-v="' + x[0] + '" aria-pressed="' + (vm === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>' +
      wkVolChart(st, vm);
    h += '<details class="goal-more"><summary>これまでのやったメニュー（' + st.length + '日）</summary><ul class="wk-hist">' + st.map((x) =>
      '<li><div class="wk-hd"><span class="ex-d">' + mdw(x.d) + '</span>' + (mine && x.d >= L.addDays(S.data.today, -WK_PAST) ? '<button type="button" class="textbtn" data-act="wk-open" data-d="' + x.d + '">直す</button>' : '') + '</div>' +
      '<p class="wk-dt">' + esc(wkTotText(wkTotals(x.items))) + '</p>' +
      '<ul class="wk-items">' + wkItemsHtml(x.items, x.d, prs) + '</ul>' +
      (x.note ? '<p class="wk-note">' + esc(x.note) + '</p>' : '') + '</li>').join('') + '</ul></details>';
    return h + note + '</section>';
  }
  /** 部位ごとのセット数（2.29.0 案3）：この7日。種目の部位は「種目の動画」に登録した部位（1つの種目を、登録したすべての部位で数える） */
  const WK_PARTS = ['胸', '肩', '背中', '腕', '腹', '脚', '尻', '首'];
  function wkPartsHtml(list) {
    const today = S.data.today, from = L.addDays(today, -6);
    const cnt = {}, last = {}, unknown = [];
    let any = 0;
    list.forEach((x) => {
      if (x.d > today) return;
      const inWeek = x.d >= from;
      x.items.forEach((it) => {
        if (!it.n) return;
        const n = wkN(it.s) || 1, def = wkExForParts(it.n), parts = def && Array.isArray(def.parts) ? def.parts : [];
        if (inWeek) any += n;
        if (!parts.length) { if (inWeek && unknown.indexOf(it.n) < 0) unknown.push(it.n); return; }
        parts.forEach((p) => { if (inWeek) cnt[p] = (cnt[p] || 0) + n; if (!last[p] || x.d > last[p]) last[p] = x.d; });
      });
    });
    const head = '<h3 class="sub3">部位ごとのセット数<small>この7日（' + md(from) + '〜' + md(today) + '）</small></h3>';
    if (!any) return '<div class="wk-parts-box">' + head + '<p class="empty small">この7日は、まだ記録がありません。</p></div>';
    const parts = WK_PARTS.concat(cnt['全身'] ? ['全身'] : []);
    const max = Math.max(1, ...parts.map((p) => cnt[p] || 0));
    const zero = WK_PARTS.filter((p) => !cnt[p]);
    return '<div class="wk-parts-box">' + head + '<ul class="wk-parts">' + parts.map((p) => {
      const c = cnt[p] || 0;
      return '<li class="' + (c ? '' : 'zero') + '"><span class="pn">' + p + '</span><span class="pb"><i style="width:' + Math.round(c / max * 100) + '%"></i></span><b class="num">' + c + '</b>' +
        '<small>' + (last[p] ? '最後 ' + wkAgoText(last[p]) : 'まだなし') + '</small></li>';
    }).join('') + '</ul>' +
      (zero.length && zero.length < WK_PARTS.length ? '<p class="wk-pwarn">' + zero.join('・') + ' は、この7日 0セットです</p>' : '') +
      (unknown.length ? '<p class="note">部位がわからない種目：' + esc(unknown.slice(0, 6).join('・')) + (unknown.length > 6 ? 'ほか' + (unknown.length - 6) + '種目' : '') + '（辞典にない種目です。幹部が「種目一覧」で部の種目として登録すると数えます）</p>' : '') +
      '<p class="note">種目辞典の部位で数えます（部の種目は、登録した部位）。1つの種目を、そのすべての部位で数えます。</p></div>';
  }
  function wkPick() {
    const today = S.data.today;
    openSheet('日付を選ぶ', '<form data-form="wkpick" class="form"><label>どの日のやったメニューを入れますか<input type="date" name="d" value="' + today + '" min="' + L.addDays(today, -WK_PAST) + '" max="' + today + '" required></label>' +
      '<p class="hint">' + WK_PAST + '日前の分まで入れられます。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">次へ</button></div></form>');
  }
