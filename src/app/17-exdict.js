  // ===== src/app/17-exdict.js：種目辞典（約970種目・探す・記録の種目選び・種目のページ・辞典にない種目） =====
  // ---------- 種目辞典（2.29.0）：部の独自の約970種目（media/exdict.json。作り方は dev/exdict-build.js） ----------
  // 1種目＝日本語名・英語名・別名（略語）・部位・器具・動画（SAVAS・LIFE FIT）・SmartWorkout のページ・YouTube のやり方の動画（2.29.0-t8。どれもない種目に。リンクで開くだけ）。
  // 使う所：記録の種目選び（探して選ぶ。なければ自由に入れる）・「種目の動画」（全員が全部見られる）・メニューの「フォーム」・部位ごとのセット数・前回の数字・重さの目安。
  // 「種目の動画」に部で登録した種目（S.data.exercises）があれば、そちらが先（名前→別の書き方→動画の順で、同じ辞典の種目につなぐ）
  let DICT = null, dictLoading = null, DICT_ERR = 0; // DICT_ERR：読めなかった時刻（F-010）
  const EXD_SW = 'https://smartworkout.app/ja/exercise-library/';
  const exdVideoUrl = (k) => (k.slice(0, 3) === 'lf:' ? 'https://www.youtube.com/watch?v=' + k.slice(3) : 'https://www.instagram.com/reel/' + k.slice(3) + '/');
  /** 辞典の YouTube の動画（yt＝ID、ショートは shorts/ID）。アプリの中では流さず、YouTube で開く */
  const exdYtUrl = (y) => 'https://www.youtube.com/' + (y.indexOf('shorts/') === 0 ? y : 'watch?v=' + y);
  /** 動画も解説もない種目：YouTube の検索結果を開くだけ（「種目名 やり方」） */
  const exdYouTube = (name) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(name + ' やり方');
  function loadDict() {
    if (DICT) return Promise.resolve(DICT);
    if (!dictLoading) {
      DICT_ERR = 0;
      dictLoading = fetch('media/exdict.json?v=' + VERSION).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then((d) => {
          DICT = d.items.map((o) => ({ id: o.id, name: o.n, en: o.e || '', aliases: o.a || [], parts: o.p || [], gear: o.g || [],
            videos: (o.v || []).map((k) => ({ key: k, vid: k.slice(3), url: exdVideoUrl(k) })), sw: o.sw ? EXD_SW + o.sw : '',
            yt: o.yt ? exdYtUrl(o.yt) : '', ytEn: o.yl === 'en' }));
          exdAfterLoad();
          return DICT;
        })
        .catch(() => { dictLoading = null; DICT_ERR = Date.now(); exdAfterLoad(); return null; }); // 読めなかった：「読み込んでいます…」のまま止めず、［もう一度］を出す（F-010）
    }
    return dictLoading;
  }
  /** 画面が辞典を使うとき：まだ無ければ読む。読めなかった直後（30秒）は、勝手に何度も読み直さない（［もう一度］で読む） */
  function dictNeed() { if (!DICT && !dictLoading && (!DICT_ERR || Date.now() - DICT_ERR > 30000)) loadDict(); }
  /** 辞典がまだ無いときの文：読み込み中か、読めなかった（［もう一度］） */
  function dictWait(cls) {
    return DICT_ERR && !dictLoading ? '<p class="' + (cls || 'empty small') + ' dict-err" role="alert">種目辞典を読み込めませんでした。<button type="button" class="btn small" data-act="dict-retry">もう一度</button></p>'
      : '<p class="' + (cls || 'empty small') + '">種目辞典を読み込んでいます…</p>';
  }
  // ---------- 種目の説明（部で書いたもの）と「効く筋肉」の図（2.30.0・第7弾） ----------
  // media/exguide.json（作り方は dev/exguide-build.js）：辞典の ID → { m: {筋肉のキー: 2（メイン）| 1（サブ）}, s: やり方, p: ポイント, c: 気をつけること }
  // 図：muscle-base.webp（ChatGPT で作った前と後ろの体。灰色の筋肉）＋ muscle-map.png（どの画素がどの筋肉か。値＝番号×9、255＝筋肉でない）。
  // 効く筋肉だけ、灰色の濃さ（筋の線）を残したまま、メイン＝赤・サブ＝うすい赤にぬる（画面の canvas で）
  const MUSCLES = [['neck', '首'], ['traps_u', '僧帽筋（上部）'], ['traps_m', '僧帽筋（中部・下部）'], ['delt_f', '三角筋（前部）'], ['delt_s', '三角筋（中部）'], ['delt_r', '三角筋（後部）'],
    ['chest_u', '大胸筋（上部）'], ['chest_l', '大胸筋（中部・下部）'], ['serratus', '前鋸筋'], ['biceps', '上腕二頭筋'], ['brachialis', '上腕筋'], ['triceps', '上腕三頭筋'],
    ['forearm_f', '前腕（手のひら側）'], ['forearm_e', '前腕（手の甲側）'], ['abs', '腹直筋'], ['obliques', '腹斜筋'], ['lats', '広背筋'], ['teres', '棘下筋・大円筋'], ['erectors', '脊柱起立筋'],
    ['glute_max', '大殿筋'], ['glute_med', '中殿筋'], ['hipflex', '腸腰筋・大腿筋膜張筋'], ['adductors', '内転筋'], ['quads', '大腿四頭筋'], ['hams', 'ハムストリングス'],
    ['calves', '腓腹筋'], ['soleus', 'ヒラメ筋'], ['tibialis', '前脛骨筋']];
  const MUSCLE_IX = {}; MUSCLES.forEach((m, i) => { MUSCLE_IX[m[0]] = i; });
  // 同じ筋肉の部分が全部そろったら、まとめた名前で書く（例：大胸筋（上部）＋（中部・下部）→ 大胸筋）
  const MUSCLE_JOIN = [[['chest_u', 'chest_l'], '大胸筋'], [['traps_u', 'traps_m'], '僧帽筋'], [['delt_f', 'delt_s', 'delt_r'], '三角筋'], [['forearm_f', 'forearm_e'], '前腕'], [['calves', 'soleus'], 'ふくらはぎ（腓腹筋・ヒラメ筋）']];
  /** 筋肉のキーの並び → 「大胸筋・上腕三頭筋」 */
  function muscleNames(keys) {
    const left = keys.slice(), out = [];
    MUSCLE_JOIN.forEach((j) => { if (j[0].every((k) => left.indexOf(k) >= 0)) { out.push({ at: Math.min.apply(null, j[0].map((k) => MUSCLE_IX[k])), t: j[1] }); j[0].forEach((k) => left.splice(left.indexOf(k), 1)); } });
    left.forEach((k) => out.push({ at: MUSCLE_IX[k], t: MUSCLES[MUSCLE_IX[k]][1] }));
    return out.sort((a, b) => a.at - b.at).map((x) => x.t).join('・');
  }
  let EXGUIDE = null, exGuideLoading = null, MIMG = null, GUIDE_ERR = 0;
  function loadGuide() {
    if (EXGUIDE) return Promise.resolve(EXGUIDE);
    if (!exGuideLoading) {
      GUIDE_ERR = 0;
      exGuideLoading = fetch('media/exguide.json?v=' + VERSION).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then((d) => { EXGUIDE = d.items || {}; const k = $('#sheet-root .exguide-wait'); if (k) openExEntry(k.dataset.k); return EXGUIDE; })
        .catch(() => { exGuideLoading = null; GUIDE_ERR = 1; const k = $('#sheet-root .exguide-wait'); if (k) openExEntry(k.dataset.k); if (S.route.name === 'exlist' && !$('#sheet-root').innerHTML) exl2Render(); return null; });
    }
    return exGuideLoading;
  }
  /** 図の2枚を読み、画素の値を覚える（1回だけ） */
  function muscleImgs() {
    if (!MIMG) {
      const one = (src) => new Promise((ok, ng) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ng; im.src = src; });
      MIMG = Promise.all([one('muscle-base.webp?v=1'), one('muscle-map.png?v=1')]).then((a) => {
        const w = a[0].naturalWidth, h = a[0].naturalHeight, c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(a[0], 0, 0); const base = x.getImageData(0, 0, w, h);
        x.clearRect(0, 0, w, h); x.drawImage(a[1], 0, 0, w, h); const map = x.getImageData(0, 0, w, h).data;
        const lab = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) { const v = map[i * 4]; lab[i] = v >= 250 ? 255 : Math.round(v / 9); }
        return { w: w, h: h, base: base, lab: lab };
      }).catch((e) => { MIMG = null; throw e; });
    }
    return MIMG;
  }
  /** 効く筋肉をぬった図を canvas に描く */
  function paintMuscles(cv) {
    let lv = {};
    try { lv = JSON.parse(cv.dataset.lv || '{}'); } catch (e) { /* 空のまま */ }
    const want = new Uint8Array(MUSCLES.length);
    Object.keys(lv).forEach((k) => { if (MUSCLE_IX[k] != null) want[MUSCLE_IX[k]] = lv[k]; });
    muscleImgs().then((M) => {
      if (!cv.isConnected) return;
      cv.width = M.w; cv.height = M.h;
      const x = cv.getContext('2d'), img = x.createImageData(M.w, M.h), o = img.data, b = M.base.data;
      for (let i = 0; i < M.w * M.h; i++) {
        const g = b[i * 4], l = M.lab[i], w = l < want.length ? want[l] : 0, j = i * 4;
        if (w) { const f = g / 185, c = w === 2 ? [208, 24, 44] : [240, 140, 150]; o[j] = Math.min(255, c[0] * f); o[j + 1] = Math.min(255, c[1] * f); o[j + 2] = Math.min(255, c[2] * f); }
        else { o[j] = o[j + 1] = o[j + 2] = g; }
        o[j + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      cv.classList.add('ready');
    }).catch(() => { cv.closest('.mfig') && cv.closest('.mfig').classList.add('nofig'); });
  }
  /** 種目のページに出す「効く筋肉」「やり方」「ポイント」「気をつけること」 */
  function exGuideHtml(g) {
    const keys = (lv) => MUSCLES.map((m) => m[0]).filter((k) => g.m[k] === lv);
    const main = keys(2), sub = keys(1);
    return '<h3>効く筋肉</h3><figure class="mfig"><canvas class="mfig-c" width="640" height="606" data-lv="' + esc(JSON.stringify(g.m)) + '" role="img" aria-label="効く筋肉の図：メイン ' + esc(muscleNames(main)) + (sub.length ? '、サブ ' + esc(muscleNames(sub)) : '') + '"></canvas>' +
      '<figcaption><span class="mf-k"><i class="mf-main"></i>メイン</span>' + esc(muscleNames(main)) + (sub.length ? '<br><span class="mf-k"><i class="mf-sub"></i>サブ</span>' + esc(muscleNames(sub)) : '') + '</figcaption></figure>' +
      '<h3>やり方</h3><ol class="exsteps">' + g.s.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ol>' +
      (g.p && g.p.length ? '<h3>ポイント</h3><ul class="dots exgpoints">' + g.p.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
      (g.c && g.c.length ? '<h3>気をつけること</h3><ul class="dots excaution">' + g.c.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
      '<p class="hint exgnote">部で書いた説明です。体に合わないときは無理をせず、幹部に相談してください。</p>';
  }

  /** 辞典が届いたら、使っている所を新しくする（入力中のシートは作り直さない） */
  function exdAfterLoad() {
    if (EXS) exsRender();
    if (WK && $('#sheet-root form[data-form="workout"]')) wkLive();
    if (!$('#sheet-root').innerHTML && S.data && ['menus', 'member', 'exlist'].indexOf(S.route.name) >= 0) render();
  }

  // ---- 同じ種目かどうか ----
  let EXI = null;
  function exIndex() {
    const reg = S.data ? exList() : []; // 部で登録した種目（ポイントが空なら動画元の説明で補ったもの）
    if (EXI && EXI.reg === reg && EXI.dict === DICT) return EXI;
    const dk = new Map(), dv = new Map(), rk = new Map(), link = new Map(), linked = new Set();
    (DICT || []).forEach((d) => {
      [d.name].concat(d.aliases).forEach((n) => { const k = L.exFold(n); if (k && !dk.has(k)) dk.set(k, d); });
      d.videos.forEach((v) => { if (!dv.has(v.vid)) dv.set(v.vid, d); });
    });
    reg.forEach((x) => {
      const names = [x.name].concat(x.aliases || []);
      let d = null;
      for (const n of names) { d = dk.get(L.exFold(n)) || null; if (d) break; }
      if (!d) d = dv.get(vidKey(x.video)) || null;
      if (d) { link.set(x.id, d); linked.add(d.id); }
      names.forEach((n) => { const k = L.exFold(n); if (k && !rk.has(k)) rk.set(k, x); });
    });
    EXI = { reg: reg, dict: DICT, dk: dk, dv: dv, rk: rk, link: link, linked: linked, all: null, byKey: null, match: null };
    return EXI;
  }
  /** その名前の種目：{reg: 部で登録した種目, dict: 辞典の種目}（名前のゆれは exFold でそろえる）。どちらにもなければ null */
  function exResolve(n) {
    const ix = exIndex(), k = L.exFold(n);
    if (!k) return null;
    const r = ix.rk.get(k);
    if (r) return { reg: r, dict: ix.link.get(r.id) || null };
    const d = ix.dk.get(k);
    return d ? { reg: null, dict: d } : null;
  }
  /** くらべるときの鍵：辞典の種目なら d:ID、部で登録しただけの種目なら x:ID、どちらでもなければ名前（k:） */
  function exCanonKey(n) { const x = exResolve(n); return x ? (x.dict ? 'd:' + x.dict.id : 'x:' + x.reg.id) : 'k:' + L.exFold(n); }

  // ---- 一覧（部で登録した種目＋辞典。1つの種目は1つにまとめる） ----
  function exEntry(r, d) {
    const name = r ? r.name : d.name, fk = L.exFold(name);
    const videos = [];
    if (r && r.video) videos.push({ url: r.video, vid: vidKey(r.video), reg: true });
    (d ? d.videos : []).forEach((v) => { if (!videos.some((y) => y.vid && y.vid === v.vid)) videos.push({ url: v.url, vid: v.vid }); });
    const aliases = [];
    (r ? r.aliases || [] : []).concat(d ? [d.name].concat(d.aliases) : []).forEach((a) => { const k = L.exFold(a); if (k && k !== fk && !aliases.some((b) => L.exFold(b) === k)) aliases.push(a); });
    return {
      key: d ? 'd:' + d.id : 'x:' + r.id, reg: r, dict: d, name: name, en: d ? d.en : '', aliases: aliases,
      parts: r && r.parts && r.parts.length ? r.parts : d ? d.parts : [], gear: r && r.gear && r.gear.length ? r.gear : d ? d.gear : [],
      videos: videos, sw: d ? d.sw : '', yt: d ? d.yt : '', ytEn: !!(d && d.ytEn), points: (r && r.points) || '', psrc: (r && r.points && r.autoSrc) || '', // psrc：ポイントを動画元の説明で補ったときの出どころ
      fk: fk, ak: aliases.map(L.exFold), ek: d ? L.exFold(d.en) : ''
    };
  }
  function exEntries() {
    const ix = exIndex();
    if (ix.all) return ix.all;
    const out = ix.reg.map((x) => exEntry(x, ix.link.get(x.id) || null));
    (DICT || []).forEach((d) => { if (!ix.linked.has(d.id)) out.push(exEntry(null, d)); });
    ix.all = out;
    ix.byKey = new Map(out.map((e) => [e.key, e]));
    return out;
  }
  const exEntryByKey = (key) => { exEntries(); return exIndex().byKey.get(key) || null; };
  const exEntryOf = (n) => { const x = exResolve(n); return x ? exEntryByKey(x.dict ? 'd:' + x.dict.id : 'x:' + x.reg.id) : null; };
  /** 部位を数えるときの種目：名前・別名が同じ種目。なければ前から合う種目（「ベンチプレス（ナロー）」→ ベンチプレス） */
  function exPartsDef(n) {
    const e = exEntryOf(n);
    if (e) return e;
    const ix = exIndex();
    if (!ix.match) ix.match = exEntries().map((x) => ({ name: x.name, aliases: x.aliases, parts: x.parts, e: x }));
    const m = L.exMatch(ix.match, n);
    return m ? m.e : null;
  }
  /** メニューの「フォーム」に使う種目（動画か SmartWorkout のページか YouTube の動画があるもの）。L.exMatch・exInText の形 */
  function exMenuList() {
    const ix = exIndex();
    if (!ix.menu) ix.menu = exEntries().filter((e) => e.videos.length || e.sw || e.yt).map((e) => ({ id: e.key, name: e.name, aliases: e.aliases, video: e.videos.length ? e.videos[0].url : '', sw: e.sw, yt: e.yt, ytEn: e.ytEn, gear: e.gear, parts: e.parts }));
    return ix.menu;
  }

  // ---- 探す：名前がぴったり → 別名がぴったり → 名前のお尻 → 名前の頭 → 別名のお尻 → 別名の頭 → 名前の途中 → 別名の途中 → 英語名 ----
  // 種目名は後ろが「何の種目か」なので、お尻で合う名前を頭で合う名前より先に
  //（「スクワット」→ ワイドスクワット・ブルガリアンスクワット が スクワットアブダクション より先、「ロウ」→ ベントオーバーロウ が ロウワーバックアーチ より先）
  const exEnds = (s, k) => s.length > k.length && s.lastIndexOf(k) === s.length - k.length;
  function exRank(e, k) {
    if (!k) return 9;
    if (e.fk === k) return 0;
    if (e.ak.indexOf(k) >= 0) return 1;
    if (exEnds(e.fk, k)) return 2;
    if (e.fk.indexOf(k) === 0) return 2.5;
    if (e.ak.some((a) => exEnds(a, k))) return 3;
    if (e.ak.some((a) => a.indexOf(k) === 0)) return 3.5;
    if (e.fk.indexOf(k) > 0) return 4;
    if (e.ak.some((a) => a.indexOf(k) > 0)) return 5;
    if (e.ek && e.ek.indexOf(k) >= 0) return 6;
    return 99;
  }
  /** よく使う種目を先に：自分が前にやった（mine）・部で登録した・動画がある */
  const exPop = (e, mine) => (mine && mine.get(e.key) ? 100 + mine.get(e.key) : 0) + (e.reg ? 20 : 0) + (e.videos.length ? 5 : 0) + (e.sw ? 2 : 0);
  function exSearch(q, part, mine) {
    const k = L.exFold(q), res = [];
    exEntries().forEach((e) => {
      if (part && e.parts.indexOf(part) < 0) return;
      const r = exRank(e, k);
      if (r < 99) res.push({ e: e, r: r, p: exPop(e, mine) });
    });
    res.sort((a, b) => a.r - b.r || b.p - a.p || a.e.name.length - b.e.name.length || (a.e.name < b.e.name ? -1 : a.e.name > b.e.name ? 1 : 0));
    return res.map((x) => x.e);
  }
  /** 記録に入れる名前：辞典の名前。その名前が部で登録した別の種目の書き方になっているときは、この種目に合う別名を使う */
  function exPickName(e) {
    const ok = (n) => { const x = exResolve(n); return x && (x.dict ? 'd:' + x.dict.id : 'x:' + x.reg.id) === e.key; };
    if (ok(e.name)) return e.name;
    return e.aliases.find(ok) || e.name;
  }
  const exMetaText = (e) => e.parts.join('・') + (e.gear.length ? '｜' + e.gear.join('・') : '');

  // ---- 記録の種目選び（入力欄の下に出る一覧）。2.29.0：辞典から探して選ぶ。なければ打った名前のまま ----
  let EXS = null; // { input, box, part, sel, mine }
  let exsQuiet = null; // 一覧を閉じたあとに送る input（前回の数字などを直すため）では、一覧を開き直さない
  function exsMine() {
    const m = new Map();
    wkList(me().id).forEach((x) => x.items.forEach((it) => { if (it.n) { const k = exCanonKey(it.n); m.set(k, (m.get(k) || 0) + 1); } }));
    return m;
  }
  function exsOpen(input) {
    const box = input.closest('.wk-ex') && input.closest('.wk-ex').querySelector('.exs');
    if (!box) return;
    if (EXS && EXS.input !== input) exsClose();
    if (!EXS) EXS = { input: input, box: box, part: '', sel: -1, mine: exsMine() };
    dictNeed();
    exsRender();
  }
  function exsClose() {
    if (!EXS) return;
    EXS.box.hidden = true; EXS.box.innerHTML = '';
    if (EXS.input) EXS.input.setAttribute('aria-expanded', 'false');
    EXS = null;
  }
  function exsList() {
    const q = EXS.input.value.trim();
    if (!q && !EXS.part) {
      // 何も打っていない：自分が前にやった種目（多い順）
      const keys = Array.from(EXS.mine.entries()).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
      return { head: keys.length ? '前にやった種目' : '', list: keys.map(exEntryByKey).filter(Boolean).slice(0, 8) };
    }
    return { head: '', list: exSearch(q, EXS.part, EXS.mine).slice(0, q ? 20 : 40) };
  }
  function exsRender() {
    if (!EXS || !document.body.contains(EXS.input)) { EXS = null; return; }
    const q = EXS.input.value.trim(), x = exsList();
    EXS.items = x.list;
    if (EXS.sel >= x.list.length) EXS.sel = -1;
    const exact = q && x.list.some((e) => e.fk === L.exFold(q) || e.ak.indexOf(L.exFold(q)) >= 0);
    EXS.box.innerHTML = '<div class="exs-parts seg small" role="group" aria-label="部位で絞る">' + [''].concat(EX_PARTS).map((p) =>
      '<button type="button" data-act="exs-part" data-v="' + p + '" aria-pressed="' + (EXS.part === p) + '">' + (p || 'すべて') + '</button>').join('') + '</div>' +
      (x.head ? '<p class="exs-h">' + x.head + '</p>' : '') +
      (x.list.length ? '<ul class="exs-l" role="listbox" aria-label="種目の候補">' + x.list.map((e, i) =>
        '<li role="option" aria-selected="' + (i === EXS.sel) + '"><button type="button" class="exs-i' + (i === EXS.sel ? ' on' : '') + '" data-act="exs-pick" data-k="' + esc(e.key) + '">' +
        '<span class="exs-n">' + esc(e.name) + (e.reg ? '<i class="exs-club">部</i>' : '') + '</span><small>' + esc(exMetaText(e)) + '</small>' +
        (e.videos.length ? '<span class="exs-v" aria-label="動画あり">' + icon('play') + '</span>' : '') + '</button></li>').join('') + '</ul>' :
        (DICT ? '<p class="exs-none">' + (q ? '辞典に見つかりません。' : '') + '</p>' : dictWait('exs-none'))) +
      (q && !exact ? '<button type="button" class="exs-free" data-act="exs-close">「' + esc(q) + '」のまま入れる<small>辞典にない種目として残します</small></button>' : '') +
      (!q && !EXS.part ? '<p class="exs-hint">名前・略語（ベンチ、RDL など）を打つか、部位を選ぶと、約' + (DICT ? Math.floor(DICT.length / 10) * 10 : 970) + '種目の辞典から探せます。</p>' : '');
    EXS.box.hidden = false;
    EXS.input.setAttribute('aria-expanded', 'true');
  }
  function exsPick(key) {
    if (!EXS) return;
    const e = exEntryByKey(key), input = EXS.input;
    if (!e) return;
    input.value = exPickName(e);
    exsClose();
    exsQuiet = input; input.dispatchEvent(new Event('input', { bubbles: true })); exsQuiet = null; // 前回の数字・推定1RM・下書き
    const card = input.closest('.wk-ex'), w = card && card.querySelector('.wk-set input[name="w"]');
    if (w && String(w.value).trim() === '') w.focus();
  }
  document.addEventListener('focusin', (ev) => { const t = ev.target; if (t && t.classList && t.classList.contains('wk-n')) exsOpen(t); });
  // 「のまま入れる」・Esc で一覧を閉じたあとも、入力欄のまま打ち直す・押し直すと、また一覧が出る
  const exsAgain = (t) => !EXS && t && t !== exsQuiet && t.classList && t.classList.contains('wk-n') && document.activeElement === t;
  document.addEventListener('input', (ev) => { const t = ev.target; if (EXS && t === EXS.input) { EXS.sel = -1; exsRender(); } else if (exsAgain(t)) exsOpen(t); });
  document.addEventListener('click', (ev) => { if (exsAgain(ev.target)) exsOpen(ev.target); });
  document.addEventListener('focusout', (ev) => {
    if (!EXS || ev.target !== EXS.input) return;
    const to = ev.relatedTarget;
    if (to && EXS.box.contains(to)) return; // 一覧のボタンを押したとき
    setTimeout(() => { if (EXS && document.activeElement !== EXS.input && !(document.activeElement && EXS.box.contains(document.activeElement))) exsClose(); }, 150);
  });
  document.addEventListener('keydown', (ev) => {
    if (!EXS || ev.target !== EXS.input) return;
    const n = (EXS.items || []).length;
    if (ev.key === 'ArrowDown' && n) { ev.preventDefault(); EXS.sel = (EXS.sel + 1) % n; exsRender(); }
    else if (ev.key === 'ArrowUp' && n) { ev.preventDefault(); EXS.sel = EXS.sel <= 0 ? n - 1 : EXS.sel - 1; exsRender(); }
    else if (ev.key === 'Enter') { if (EXS.sel >= 0 && EXS.items[EXS.sel]) { ev.preventDefault(); exsPick(EXS.items[EXS.sel].key); } else { ev.preventDefault(); exsClose(); } }
    else if (ev.key === 'Escape') { ev.stopImmediatePropagation(); exsClose(); } // シートは閉じない
  });
  // 一覧のボタンを押しても入力欄から外れないように（スマホで一覧が消えないように）
  document.addEventListener('mousedown', (ev) => { if (EXS && ev.target.closest && ev.target.closest('.exs') === EXS.box) ev.preventDefault(); });

  // ---- 種目のページ（辞典の種目・部で登録した種目のどちらも） ----
  function exVideoButtons(e) {
    const vs = e.videos;
    return (vs.length ? vs.map((v, i) => '<a class="btn ' + (i ? 'small' : 'primary exgo') + '" href="' + esc(v.url) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play" data-name="' + esc(e.name) + '">' + icon('play') + (i ? '別の動画' + (vs.length > 2 ? i : '') : 'フォームの動画を見る') + '</a>').join('') : '') +
      (e.sw ? '<a class="btn' + (vs.length ? ' small' : ' primary exgo') + ' exsw" href="' + esc(e.sw) + '" target="_blank" rel="noopener noreferrer">' + icon('link') + 'SmartWorkout で見る</a>' : '') +
      (e.yt ? '<a class="btn' + (vs.length || e.sw ? ' small' : ' primary exgo') + ' exytv" href="' + esc(e.yt) + '" target="_blank" rel="noopener noreferrer">' + icon('link') + 'YouTube で見る' + (e.ytEn ? '（英語）' : '') + '</a>' : '') +
      (!vs.length && !e.sw && !e.yt ? '<a class="btn exyt" href="' + esc(exdYouTube(e.name)) + '" target="_blank" rel="noopener noreferrer">' + icon('link') + 'YouTube で探す</a>' : '');
  }
  /** 一覧の行の小さい字（動画のない種目）：SmartWorkout の解説／YouTube の動画／動画なし */
  const exNoVidLabel = (e) => (e.sw ? 'SmartWorkout の解説' : e.yt ? 'YouTube の動画' + (e.ytEn ? '（英語）' : '') : '動画なし（YouTube で探す）');
  function openExEntry(key) {
    const e = exEntryByKey(key);
    if (!e) return;
    const d = S.data, list = [{ id: e.key, name: e.name, aliases: e.aliases }];
    const menus = d.menus.filter((w) => w.date >= d.today && L.exInText(list, w.content).length).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 5);
    const guide = e.dict && EXGUIDE ? EXGUIDE[e.dict.id] || null : null;
    if (e.dict && !EXGUIDE && !GUIDE_ERR) loadGuide();
    const cat = !e.points && !guide && e.videos.length && CAT ? e.videos.map((v) => CAT.get(v.vid)).find(Boolean) : null; // 部で書いた説明があれば、動画元の説明の要約は出さない
    const own = guide && e.psrc ? '' : e.points; // 部で書いた説明があれば、動画元の説明で補ったポイントも出さない（部で書いたポイントだけ「部のポイント」に）
    const points = own || (cat ? cat.t : ''), psrc = cat ? cat.src : own ? e.psrc : '';
    openSheet(e.name,
      '<div class="detail"><p class="detail-meta exparts">' + e.parts.map((p) => '<i>' + p + '</i>').join('') + (e.gear.length ? gearTag(e.gear) : '<span class="nogear">器具なし（自重）</span>') +
      (e.reg ? '<i class="exs-club">部で登録</i>' : '') + '</p>' +
      (e.en ? '<p class="exen">' + esc(e.en) + '</p>' : '') +
      '<div class="exbtns">' + exVideoButtons(e) + '</div>' +
      (!e.videos.length && !e.sw && e.yt ? '<p class="hint exythint">YouTube にある、この種目のやり方の動画です（' + (e.ytEn ? '英語。日本語の動画は見つかりませんでした' : '日本語') + '）。部で作った動画ではありません。</p>' :
        !e.videos.length && !e.sw ? '<p class="hint">この種目はまだ部の動画がないので、YouTube の検索を開きます。</p>' : '') +
      (guide ? exGuideHtml(guide) : e.dict && !EXGUIDE ? (GUIDE_ERR && !exGuideLoading ? '<p class="hint" role="alert">説明を読み込めませんでした。<button type="button" class="btn small" data-act="guide-retry" data-k="' + esc(e.key) + '">もう一度</button></p>' : '<p class="hint exguide-wait" data-k="' + esc(e.key) + '">説明を読み込んでいます…</p>') : '') +
      (points ? '<h3>' + (guide ? '部のポイント' : 'やり方とポイント') + '</h3><ul class="dots expoints">' + points.split('\n').filter((t) => t.trim()).map((t) => '<li>' + esc(t.trim()) + '</li>').join('') + '</ul>' +
        (psrc ? '<p class="hint exsrc">' + esc(psrc) + 'の説明を短くまとめたものです。</p>' : '') : '') +
      exlMineHtml(e) +
      (e.aliases.length ? '<h3>別の書き方・略語</h3><p>' + e.aliases.map(esc).join('、') + '</p>' : '') +
      (menus.length ? '<h3>この種目が入っているメニュー</h3><ul class="exmenus">' + menus.map((w) => '<li><button data-act="menu-open" data-id="' + w.id + '">' + mdw(w.date) + '<b>' + esc(w.title) + '</b></button></li>').join('') + '</ul>' : '') +
      (can('menu') ? '<div class="actions">' + (e.reg ? '<button class="btn" data-act="ex-edit" data-id="' + e.reg.id + '">編集</button>' :
        '<button class="btn" data-act="exd-reg" data-k="' + esc(e.key) + '">部の種目として登録</button>') + '</div>' +
        (e.reg ? '' : '<p class="hint">部の種目にすると、部の動画・やり方・別の書き方を決められます（動画は任意）。</p>') : '') + '</div>');
    $$('#sheet-root .mfig-c').forEach(paintMuscles);
  }
  /** 辞典の種目を、部の種目として登録する画面（名前・部位・器具・別名・動画を入れておく） */
  function exdRegister(key, alias) {
    const e = exEntryByKey(key);
    if (!e) return;
    const aliases = e.aliases.filter((a) => !e.dict || a !== e.dict.name).slice(0, 8);
    if (alias && !aliases.some((a) => L.exFold(a) === L.exFold(alias))) aliases.unshift(alias);
    openExerciseForm('', e.name, { aliases: aliases.slice(0, 10), parts: e.parts, gear: e.gear, video: e.videos.length ? e.videos[0].url : '', points: '' });
  }

  // ---- 「種目の動画」の一覧（全員）。探す・部位で絞る。部で登録した種目を先に ----
  let EXL_N = 60;
  function exlRow(e) {
    const c = !e.points && CAT && e.videos.length ? CAT.get(e.videos[0].vid) : null;
    const pts = (e.points || (c ? c.t : '')).split('\n')[0];
    return '<li><button class="exlib-v" ' + (e.reg ? 'data-act="ex-open" data-id="' + esc(e.reg.id) + '"' : 'data-act="exe-open" data-k="' + esc(e.key) + '"') + '><span class="exlib-play' + (e.videos.length ? '' : e.sw ? ' sw' : e.yt ? ' yt' : ' none') + '">' + icon(e.videos.length ? 'play' : 'link') + '</span><span class="exlib-t"><b>' + esc(e.name) + '</b>' +
      '<span class="exparts">' + e.parts.map((p) => '<i>' + p + '</i>').join('') + gearTag(e.gear) + (e.reg ? '<i class="exs-club">部</i>' : '') + '</span>' +
      (pts ? '<small>' + esc(pts) + '</small>' : !e.videos.length ? '<small>' + exNoVidLabel(e) + '</small>' : '') + '</span>' + icon('next') + '</button></li>';
  }
  function exlHtml() {
    const q = (S.exQ || '').trim(), part = S.exPart || '';
    if (!q && !part) {
      const reg = exEntries().filter((e) => e.reg);
      const groups = EX_PARTS.map((p) => [p, reg.filter((x) => x.parts[0] === p)]).concat([['そのほか', reg.filter((x) => !x.parts.length)]]).filter((g) => g[1].length);
      return (reg.length ? '<h2 class="dayhead">部で登録した種目<small>' + reg.length + '</small></h2>' + groups.map((g) => '<h3 class="sub3">' + g[0] + '</h3><ul class="exlib">' + g[1].map(exlRow).join('') + '</ul>').join('') : '') +
        (DICT ? '<p class="note exl-more-note">このほかに、種目辞典の ' + (DICT.length - exIndex().linked.size) + ' 種目があります。上の欄で名前・略語を探すか、部位を選んでください。</p>' : dictWait('note exl-more-note'));
    }
    const list = exSearch(q, part, null);
    if (!list.length) return DICT ? '<p class="empty small">見つかりません。別の書き方（例：ベンチ→ベンチプレス、RDL）でも探せます。</p>' : dictWait();
    return '<p class="exl-count">' + list.length + '種目' + (q ? '（「' + esc(q) + '」）' : '') + '</p><ul class="exlib">' + list.slice(0, EXL_N).map(exlRow).join('') + '</ul>' +
      (list.length > EXL_N ? '<button type="button" class="btn small exl-more" data-act="exl-more">もっと見る（あと' + (list.length - EXL_N) + '）</button>' : '');
  }
  function exlRender() { const el = $('#exl'); if (el) el.innerHTML = exlHtml(); }

  // ---- 記録に出てくるのに、辞典にも登録にもない種目（幹部だけ。サーバーの wkNames） ----
  function loadWkNames() {
    if (S.wkNames === 'loading') return;
    S.wkNames = 'loading';
    api('wkNames', {}, { bg: true }).then((r) => { S.wkNames = { at: Date.now(), list: r.names || [] }; })
      .catch(() => { S.wkNames = { at: Date.now(), list: [], err: true }; })
      .then(() => { if (S.route.name === 'menus' && S.menuTab === 'exercises' && !$('#sheet-root').innerHTML) render(); });
  }
  function exUnknownHtml() {
    if (!can('menu') || !loginAll()) return '';
    if (!S.wkNames || (S.wkNames !== 'loading' && Date.now() - S.wkNames.at > 300000)) loadWkNames();
    if (!S.wkNames || S.wkNames === 'loading' || !DICT) return '';
    const list = S.wkNames.list.filter((x) => !exResolve(x.n));
    if (!list.length) return '';
    return '<details class="block exmiss exunk"><summary class="block-h"><h2>記録に出てくる、辞典にない種目</h2><span class="count">' + list.length + '</span></summary>' +
      '<p class="note">部員が自分で打った種目名です。押すと、部の種目として登録するか、ある種目の「別の書き方」にできます（どちらも、それまでの記録も同じ種目として数えます）。</p><div class="chips wrap">' +
      list.slice(0, 40).map((x) => '<button class="chip-btn" data-act="exn-open" data-v="' + esc(x.n) + '">' + esc(x.n) + '<small>' + x.c + '回・' + x.m + '人</small></button>').join('') + '</div></details>';
  }
  /** 辞典にない名前：部の種目として登録するか、ある種目の別の書き方にする */
  let EXN = null;
  function openExUnknown(name) {
    EXN = { name: name, q: '' };
    openSheet('「' + name + '」',
      '<p class="lead-line small">記録に出てくる、辞典にも登録にもない名前です。</p>' +
      '<div class="actions"><button class="btn primary" data-act="ex-new" data-v="' + esc(name) + '">新しい種目として登録</button></div>' +
      '<h3>ある種目の「別の書き方」にする</h3><p class="hint">略し方や打ちまちがいのときは、こちら。選んだ種目の別の書き方に「' + esc(name) + '」を足します。</p>' +
      '<input type="search" class="search exn-q" data-act-input="exn-q" placeholder="種目名・略語で探す" aria-label="別の書き方にする種目を探す" value="">' +
      '<div id="exn-l"></div><p class="form-err" role="alert" hidden></p>');
    exnRender();
  }
  function exnRender() {
    const el = $('#exn-l');
    if (!el || !EXN) return;
    const q = EXN.q.trim() || EXN.name.replace(/[\s　]*[\d０-９].*$/, '').slice(0, 3);
    const list = exSearch(q, '', null).slice(0, 12);
    el.innerHTML = list.length ? '<ul class="exs-l">' + list.map((e) => '<li><button type="button" class="exs-i" data-act="exn-alias" data-k="' + esc(e.key) + '"><span class="exs-n">' + esc(e.name) + (e.reg ? '<i class="exs-club">部</i>' : '') + '</span><small>' + esc(exMetaText(e)) + '</small></button></li>').join('') + '</ul>' : '<p class="empty small">見つかりません。</p>';
  }
  async function exnAlias(btn, key) {
    const e = exEntryByKey(key), name = EXN && EXN.name;
    if (!e || !name) return;
    if (!e.reg) { closeSheet(); exdRegister(key, name); return; } // 辞典の種目：部の種目として登録する画面に、別の書き方を入れて開く
    const x = e.reg;
    await busy(btn, async () => {
      try {
        const r = await api('saveExercise', { exercise: { id: x.id, name: x.name, aliases: (x.aliases || []).concat([name]).join('、'), video: x.video, parts: x.parts, points: x.points, gear: x.gear } });
        S.data.exercises = r.exercises; EXN = null; closeSheet(); render(); toast('「' + x.name + '」の別の書き方に「' + name + '」を足しました');
      } catch (err) { sheetError(err.message); }
    });
  }
