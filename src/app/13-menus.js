  // ===== src/app/13-menus.js：メニュー・種目の動画・まとめて登録 =====
  // ---------- メニュー ----------
  const WD_MON = [1, 2, 3, 4, 5, 6, 0];
  const repeatLabel = (t) => (t.repeat && t.repeat.length ? '毎週' + WD_MON.filter((d) => t.repeat.indexOf(d) >= 0).map((d) => WD[d]).join('・') : '');
  function vMenus() {
    const d = S.data, today = d.today;
    const tabs = [['upcoming', '今日から'], ['past', 'これまで'], ['templates', '型'], ['exercises', '種目の動画']]; // 型は全員が見られる（作る・直すのは管理者・主将・副主将）
    let h = '<div class="fbar"><div class="seg menu-tabs" role="group" aria-label="表示">' +
      tabs.map((t) => '<button data-act="menu-tab" data-v="' + t[0] + '" aria-pressed="' + (S.menuTab === t[0]) + '">' + t[1] + '</button>').join('') + '</div>' +
      (S.menuTab === 'templates' || S.menuTab === 'exercises' ? '' : '<div class="seg small" role="group" aria-label="グループ">' + ['ALL', 'FW', 'BK'].map((g) => '<button data-act="menu-group" data-v="' + g + '" aria-pressed="' + (S.menuGroup === g) + '">' + MGROUP[g] + '</button>').join('') + '</div>') + '</div>';
    if (S.menuTab === 'templates') return h + vTemplates();
    if (S.menuTab === 'exercises') return h + vExercises();
    const all = d.menus.filter((w) => S.menuGroup === 'ALL' || w.group === S.menuGroup || w.group === 'ALL');
    const list = all.filter((w) => (S.menuTab === 'upcoming' ? w.date >= today : w.date < today));
    list.sort((a, b) => (S.menuTab === 'upcoming' ? (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) : (a.date > b.date ? -1 : a.date < b.date ? 1 : 0)) || (a.group < b.group ? -1 : 1));
    if (can('menu') || can('archive')) h += '<div class="toolbar">' + (can('menu') ? '<button class="btn primary" data-act="menu-new">' + icon('plus') + 'メニューを作成</button>' : '') +
      (can('archive') ? '<a class="btn" href="#archive">これまでのメニュー一覧（引き継ぎ）</a>' : '') + '</div>';
    if (S.menuTab === 'upcoming') h += selfRecBlock();
    if (!list.length) {
      if (S.menuTab !== 'upcoming') return h + emptyState('list', 'これまでのメニューはありません', '');
      return h + (can('menu')
        ? emptyState('menu', '今日からのメニューはまだありません', 'メニューを作ると、対象の人に通知で知らせます。よく使うメニューは「型」にすると曜日ごとに自動で作れます。', '<div class="toolbar center"><button class="btn primary" data-act="menu-new">' + icon('plus') + 'メニューを作成</button><button class="btn" data-act="menu-tab" data-v="templates">型</button></div>')
        : emptyState('menu', '今日からのメニューはまだありません', '主将・副主将がメニューを出したら、ここに出ます。' + (pushSupported() ? '通知をオンにすると、自分が対象のメニューが出たときに知らせます。' : ''), pushSupported() ? '<div class="toolbar center"><a class="btn" href="#settings/push">' + icon('bell') + '通知の設定</a></div>' : ''));
    }
    // 「今日から」は今週と来週だけ。その先はたたむ（繰り返しのメニューで長くならないように）
    const until = L.addDays(L.weekStart(today), 13);
    const near = S.menuTab === 'upcoming' ? list.filter((w) => w.date <= until) : list;
    const far = S.menuTab === 'upcoming' ? list.filter((w) => w.date > until) : [];
    h += near.length ? menuDays(near, today) : '<p class="empty small">今週と来週のメニューはまだありません。</p>';
    if (far.length) h += '<details class="goal-more menu-far"><summary>その先のメニューを見る（' + far.length + '件）</summary>' + menuDays(far, today) + '</details>';
    if (!near.length && !far.length) return h;
    return h + '<p class="note">メニューの対象は「メニュー参加」の人だけです（自主トレの人は入りません）。ポジションを指定したメニューは、メインかサブがそのポジションの人が対象です。</p>';
  }
  /** 日付の見出しごとにメニューのカードを並べる */
  function menuDays(list, today) {
    let h = '', last = '';
    list.forEach((w) => {
      if (w.date !== last) {
        if (last) h += '</ul>';
        h += '<h2 class="dayhead' + (w.date === today ? ' today' : '') + '">' + mdw(w.date) + (w.date === today ? '<span>今日</span>' : '') + '</h2><ul class="menus">';
        last = w.date;
      }
      h += '<li><button class="menu-card g-' + w.group + '" data-act="menu-open" data-id="' + w.id + '">' +
        '<span class="menu-top">' + targetChip(w) + '<b>' + esc(w.title) + '</b>' + vtagHtml(w) + '</span>' +
        '<span class="menu-body">' + esc(w.content.split('\n').slice(0, 3).join(' / ')) + '</span>' +
        '<span class="menu-foot">対象 ' + w.targets.length + '人' + (w.templateId ? '<small>繰り返し</small>' : '') + '</span></button></li>';
    });
    return h + (last ? '</ul>' : '');
  }
  /** 自主トレのおすすめ（主将・副主将が型に印を付けたもの。だれでも見られる） */
  function selfRecBlock() {
    const list = (S.data.selfRecs || []).filter((t) => S.menuGroup === 'ALL' || t.group === S.menuGroup || t.group === 'ALL');
    if (!list.length) return '';
    return '<section class="selfrec"><div class="block-h"><h2>自主トレのおすすめ</h2><span class="count">' + list.length + '件</span></div><ul class="sr-list">' +
      list.map((t) => '<li><button class="sr-card g-' + t.group + '" data-act="selfrec-open" data-id="' + t.id + '">' + targetChip(t) + '<b>' + esc(t.title) + '</b>' +
        '<span>' + esc(t.content.split('\n').slice(0, 2).join(' / ')) + '</span>' + vtagHtml(t) + '</button></li>').join('') + '</ul></section>';
  }
  function openSelfRec(id) {
    const t = (S.data.selfRecs || []).find((x) => x.id === id);
    if (!t) return;
    openSheet(t.title,
      '<div class="detail"><p class="detail-meta">' + targetChip(t) + '<small class="chip">自主トレのおすすめ</small></p>' +
      (t.video ? '<p>' + videoLink(t.video) + '</p>' : '') +
      '<h3>トレーニング内容</h3>' + contentHtml(t.content) +
      (t.detail ? '<h3>回数・セット数・重量</h3><p class="pre">' + nl2br(t.detail) + '</p>' : '') +
      (t.note ? '<h3>備考</h3><p class="pre">' + nl2br(t.note) + '</p>' : '') +
      '<p class="note">メニューがない日や自主トレの人向けに、主将・副主将がすすめているメニューです。' + (loginAll() ? 'やったら「撮る」で動画を送ってください（「実施した」になります）。' : 'やったらマネージャーに伝えてください（「実施した」がつきます）。') + '</p></div>');
  }
  // ---------- 種目の動画 ----------
  /** 種目の説明：「ポイント」が空の種目は、動画元（SAVAS・LIFE FIT）の説明の要約で補う（動画のIDで照合） */
  let CAT = null, catLoading = null;
  const exCache = { src: null, cat: null, out: null };
  function vidKey(u) {
    const m = String(u || '').match(/instagram\.com\/(?:reel|p|tv)\/([\w-]+)/) || String(u || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
    return m ? m[1] : '';
  }
  function loadCat() {
    if (CAT) return Promise.resolve(CAT);
    if (!catLoading) {
      catLoading = Promise.all([['media/savas.json', 'SAVAS「筋トレ辞典」'], ['media/lifefit.json', 'LIFE FIT「マシンの使い方」']].map((f) =>
        fetch(f[0] + '?v=' + VERSION).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => [d, f[1]])))
        .then((ds) => {
          const m = new Map();
          ds.forEach((x) => { if (x[0]) x[0].items.forEach((o) => { if (o.t) m.set(o.v, { t: o.t, src: x[1] }); }); });
          CAT = m;
          if (S.route && S.route.name === 'menus' && S.menuTab === 'exercises' && !$('#sheet-root').innerHTML) render();
          return m;
        });
    }
    return catLoading;
  }
  function exList() {
    const a = (S.data && S.data.exercises) || [];
    if (!CAT || !a.length) return a;
    if (exCache.src === a && exCache.cat === CAT) return exCache.out;
    exCache.src = a; exCache.cat = CAT;
    exCache.out = a.map((x) => { if (x.points) return x; const c = CAT.get(vidKey(x.video)); return c ? Object.assign({}, x, { points: c.t, autoSrc: c.src }) : x; });
    return exCache.out;
  }
  /** メニューに動画があるか（メニューそのものの動画か、内容に動画のある種目が入っている） */
  function hasVideo(w) { return !!(w.video || L.exInText(exList(), w.content).length); }
  function vtagHtml(w) { return hasVideo(w) ? '<span class="vtag">' + icon('play') + '動画</span>' : ''; }
  /** 「トレーニング内容」を1行ずつ。動画のある種目には、その行に「フォーム」ボタン */
  function contentHtml(text) {
    const ex = exList();
    const lines = L.exLines(text).filter((l) => l.line.trim());
    if (!ex.length || !lines.some((l) => l.parts.some((p) => L.exMatch(ex, p)))) return '<p class="pre">' + nl2br(text) + '</p>';
    return '<ul class="exlines">' + lines.map((l) => {
      const hit = [];
      l.parts.forEach((p) => { const x = L.exMatch(ex, p); if (x && hit.indexOf(x) < 0) hit.push(x); });
      const gs = []; hit.forEach((x) => (x.gear || []).forEach((g) => { if (gs.indexOf(g) < 0) gs.push(g); }));
      return '<li><span>' + esc(l.line.trim()) + (gs.length ? ' ' + gearTag(gs) : '') + '</span>' + hit.map((x) => '<a class="exbtn" href="' + esc(x.video) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play" data-name="' + esc(x.name) + '" aria-label="' + esc(x.name) + 'のフォーム動画を見る">' + icon('play') + (hit.length > 1 ? esc(x.name) : 'フォーム') + '</a>').join('') + '</li>';
    }).join('') + '</ul>';
  }
  /** メニューや型に出てくるのに、まだ動画が登録されていない種目（登録の候補） */
  function exMissing() {
    const d = S.data, ex = exList(), seen = {}, out = [];
    d.menus.filter((w) => w.date >= L.addDays(d.today, -28)).concat(d.templates || [], d.selfRecs || []).forEach((w) => {
      L.exLines(w.content).forEach((l) => l.parts.forEach((p) => {
        const name = p.replace(/[\s　]*[\d０-９].*$/, '').replace(/[（(].*$/, '').trim();
        const k = L.exKey(name);
        if (!name || name.length > 20 || seen[k] || L.exMatch(ex, name)) return;
        seen[k] = 1; out.push(name);
      }));
    });
    return out.slice(0, 30);
  }
  // 部位（筋トレ辞典の部位別にならう。ラグビー部なので「首」も）
  const EX_PARTS = ['胸', '肩', '背中', '腕', '腹', '脚', '尻', '首', '全身'];
  // 器具（空なら自重）。器具を使う種目には目印を付ける
  const EX_GEAR = ['ダンベル', 'バーベル', 'ケトルベル', 'バランスボール', 'チューブ', 'メディシンボール', 'マシン', '鉄棒', 'ベンチ', '椅子', 'プレート', '台', 'テーブル', 'タオル', 'ロープ'];
  function gearTag(g) { return g && g.length ? '<span class="gear" title="器具を使う">' + icon('menu') + g.map(esc).join('・') + '</span>' : ''; }
  /** 種目のライブラリの分け方から、部位の見当をつける（登録画面の最初の値） */
  function guessParts(name) {
    for (const c of LIB) {
      if (!c[1].some((x) => L.exKey(x[0]) === L.exKey(name))) continue;
      if (c[0] === '下半身') return ['脚', '尻'];
      if (c[0] === '胸・押す') return ['胸'];
      if (c[0] === '背中・引く') return ['背中'];
      if (c[0] === '肩・腕') return /カール|トライセプス|ディップ/.test(name) ? ['腕'] : ['肩'];
      if (c[0] === '体幹・首') return /首/.test(name) ? ['首'] : ['腹'];
      if (c[0] === 'パワー') return ['全身'];
    }
    return /首/.test(name) ? ['首'] : [];
  }
  function exLibRow(x) {
    const pts = (x.points || '').split('\n')[0];
    return '<li><button class="exlib-v" data-act="ex-open" data-id="' + x.id + '"><span class="exlib-play">' + icon('play') + '</span><span class="exlib-t"><b>' + esc(x.name) + '</b>' +
      (x.parts.length || (x.gear || []).length ? '<span class="exparts">' + x.parts.map((p) => '<i>' + p + '</i>').join('') + gearTag(x.gear) + '</span>' : '') +
      (pts ? '<small>' + esc(pts) + '</small>' : '') + '</span>' + icon('next') + '</button></li>';
  }
  function vExercises() {
    if (!CAT) loadCat();
    const ex = exList(), staff = can('menu');
    let h = staff ? '<div class="toolbar"><button class="btn primary" data-act="ex-new">' + icon('plus') + '種目の動画を登録</button><button class="btn" data-act="sv-open" data-v="savas">' + icon('play') + 'SAVASの動画から選ぶ</button><button class="btn" data-act="sv-open" data-v="lifefit">' + icon('play') + 'マシンの動画から選ぶ</button></div>' : '';
    if (staff) {
      const miss = exMissing();
      if (miss.length) h += '<details class="block exmiss"><summary class="block-h"><h2>動画がまだない種目</h2><span class="count">' + miss.length + '</span></summary><div class="chips wrap">' +
        miss.map((n) => '<button class="chip-btn" data-act="ex-new" data-v="' + esc(n) + '">' + icon('plus') + esc(n) + '</button>').join('') + '</div></details>';
    }
    if (!ex.length) return h + emptyState('play', 'まだ種目の動画がありません', staff ? '種目ごとにフォームの見本の動画を1回登録すると、その種目が入っているメニューすべてに「フォーム」ボタンが出ます。「SAVASの動画から選ぶ」「マシンの動画から選ぶ」でまとめて登録できます。' : '主将・副主将が登録すると、ここと各メニューに出ます。');
    // 部位別：使われている部位だけチップに出す
    const count = {}; ex.forEach((x) => x.parts.forEach((p) => { count[p] = (count[p] || 0) + 1; }));
    const parts = EX_PARTS.filter((p) => count[p]);
    if (S.exPart && !count[S.exPart]) S.exPart = '';
    if (parts.length) h += '<div class="fbar"><div class="seg small exparts-bar" role="group" aria-label="部位別">' +
      '<button data-act="ex-part" data-v="" aria-pressed="' + !S.exPart + '">すべて</button>' +
      parts.map((p) => '<button data-act="ex-part" data-v="' + p + '" aria-pressed="' + (S.exPart === p) + '">' + p + '<small>' + count[p] + '</small></button>').join('') + '</div></div>';
    if (S.exPart) return h + '<ul class="exlib">' + ex.filter((x) => x.parts.indexOf(S.exPart) >= 0).map(exLibRow).join('') + '</ul>';
    // すべて：いちばん初めの部位ごとに見出し（部位なしは最後）
    const groups = EX_PARTS.map((p) => [p, ex.filter((x) => x.parts[0] === p)]).concat([['そのほか', ex.filter((x) => !x.parts.length)]]).filter((g) => g[1].length);
    return h + groups.map((g) => (groups.length > 1 ? '<h2 class="dayhead">' + g[0] + '</h2>' : '') + '<ul class="exlib">' + g[1].map(exLibRow).join('') + '</ul>').join('');
  }
  // ---------- まとめて登録：SAVAS「筋トレ辞典」（自重・ダンベルなど）と LIFE FIT「マシンの使い方」 ----------
  const SV_SRC = {
    savas: { title: 'SAVASの動画から選ぶ', file: 'media/savas.json',
      hint: (d) => '明治 SAVAS<a href="' + esc(d.url) + '" target="_blank" rel="noopener noreferrer">「筋トレ辞典」</a>の動画（Instagram）です。' },
    lifefit: { title: 'マシンの動画から選ぶ', file: 'media/lifefit.json',
      hint: (d) => 'ジム LIFE FIT の<a href="' + esc(d.url) + '" target="_blank" rel="noopener noreferrer">「マシンの使い方」</a>の動画（YouTube）です。メーカーや形が部のマシンと違うことはありますが、動きと効く部位は同じです。' },
  };
  let SV = null;
  async function openSavas(key) {
    const src = SV_SRC[key] || SV_SRC.savas;
    openSheet(src.title, '<p class="empty small">読み込み中…</p>', { wide: true });
    let d;
    try { d = await fetch(src.file + '?v=' + VERSION, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(); return r.json(); }); }
    catch (e) { sheetError(''); $('#sheet-root .sheet-b').innerHTML = '<p class="form-err">一覧を読み込めませんでした。通信を確かめて、もう一度開いてください。</p>'; return; }
    const items = d.items.map((o, i) => ({ i: i, name: o.n, video: d.video + o.v + (d.end != null ? d.end : '/'), parts: o.p || [], aliases: o.a || [], gear: o.g || [], points: o.t || '' }));
    const lib = items.map((o) => ({ id: o.i, name: o.name, aliases: o.aliases }));
    const has = exList();
    items.forEach((o) => { o.done = has.some((x) => [x.name].concat(x.aliases).some((n) => L.exKey(n) === L.exKey(o.name))); });
    // おすすめ：部のメニュー・型・自主トレ・種目のライブラリに出てくる種目（いちばん長い名前で合うもの）
    const rec = new Set();
    const toks = [];
    S.data.menus.filter((w) => w.date >= L.addDays(S.data.today, -28)).concat(S.data.templates || [], S.data.selfRecs || []).forEach((w) => L.exLines(w.content).forEach((l) => toks.push.apply(toks, l.parts)));
    LIB.forEach((c) => c[1].forEach((x) => toks.push(x[0])));
    toks.forEach((t) => { const m = L.exMatch(lib, t); if (m && !items[m.id].done) rec.add(m.id); });
    SV = { src: d, items: items, rec: rec, sel: new Set(rec), part: rec.size ? 'rec' : '', q: '' };
    $('#sheet-root .sheet-b').innerHTML =
      '<p class="hint">' + src.hint(d) + '選んだ種目を「種目の動画」にまとめて登録します。<b>おすすめ</b>は部のメニューや「よく使う種目」に出てくる種目で、最初から選んであります。</p>' +
      '<input type="search" class="search sv-q" data-act-input="sv-q" placeholder="種目名でさがす（例：スクワット）" aria-label="種目名でさがす">' +
      '<div class="seg small exparts-bar sv-parts" role="group" aria-label="部位"></div>' +
      '<div id="sv-list"></div>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions sticky"><button type="button" class="btn" data-act="sv-all">表示中をすべて選ぶ</button><button type="button" class="btn primary" data-act="sv-save"></button></div>';
    svRender();
  }
  function svShown() {
    const q = L.exKey(SV.q);
    return SV.items.filter((o) => (SV.part === 'rec' ? SV.rec.has(o.i) : !SV.part || o.parts.indexOf(SV.part) >= 0) &&
      (!q || [o.name].concat(o.aliases).some((n) => L.exKey(n).indexOf(q) >= 0)));
  }
  function svRender() {
    if (!SV || !$('#sv-list')) return;
    const bar = $('#sheet-root .sv-parts');
    bar.innerHTML = (SV.rec.size ? [['rec', 'おすすめ', SV.rec.size]] : []).concat([['', 'すべて', SV.items.length]], EX_PARTS.map((p) => [p, p, SV.items.filter((o) => o.parts.indexOf(p) >= 0).length]).filter((x) => x[2]))
      .map((x) => '<button type="button" data-act="sv-part" data-v="' + x[0] + '" aria-pressed="' + (SV.part === x[0]) + '">' + x[1] + '<small>' + x[2] + '</small></button>').join('');
    const list = svShown();
    $('#sv-list').innerHTML = list.length ? '<ul class="svlist">' + list.slice(0, 400).map((o) => '<li class="' + (o.done ? 'done' : '') + '"><label><input type="checkbox" name="sv" value="' + o.i + '"' + (o.done ? ' disabled' : SV.sel.has(o.i) ? ' checked' : '') + '>' +
      '<span class="sv-n"><b>' + esc(o.name) + '</b><span class="exparts">' + o.parts.map((p) => '<i>' + p + '</i>').join('') + gearTag(o.gear) + (o.done ? '<i class="sv-done">登録済み</i>' : '') + '</span></span></label>' +
      '<a class="sv-v" href="' + esc(o.video) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play" data-name="' + esc(o.name) + '" aria-label="' + esc(o.name) + 'の動画を見る">' + icon('play') + '</a></li>').join('') + '</ul>' : '<p class="empty small">見つかりません。</p>';
    svCount();
  }
  function svCount() {
    const n = SV.sel.size, b = $('#sheet-root [data-act="sv-save"]');
    if (b) { b.textContent = n ? '選んだ ' + n + ' 件を登録' : '種目を選んでください'; b.disabled = !n; }
  }
  /** 種目のページ：動画・ポイント・この種目が入っている、これからのメニュー */
  function openExercise(id) {
    const x = exList().find((e) => e.id === id);
    if (!x) return;
    const d = S.data;
    const menus = d.menus.filter((w) => w.date >= d.today && L.exInText([x], w.content).length).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 5);
    openSheet(x.name,
      '<div class="detail"><p class="detail-meta exparts">' + x.parts.map((p) => '<i>' + p + '</i>').join('') + ((x.gear || []).length ? gearTag(x.gear) : '<span class="nogear">器具なし（自重）</span>') + '</p>' +
      '<a class="btn primary exgo" href="' + esc(x.video) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play" data-name="' + esc(x.name) + '">' + icon('play') + 'フォームの動画を見る</a>' +
      (() => { const alt = exList().filter((e) => e.id !== x.id && e.name.replace(/[②-⑤]$/, '') === x.name.replace(/[②-⑤]$/, '')); return alt.length ? '<p class="exalt">別の動画：' + alt.map((e) => '<a class="btn small" href="' + esc(e.video) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play" data-name="' + esc(e.name) + '">' + icon('play') + esc(e.name.slice(-1).match(/[②-⑤]/) ? e.name.slice(-1) : '①') + '</a>').join('') + '</p>' : ''; })() +
      (x.points ? '<h3>やり方とポイント</h3><ul class="dots expoints">' + x.points.split('\n').filter((t) => t.trim()).map((t) => '<li>' + esc(t.trim()) + '</li>').join('') + '</ul>' +
        (x.autoSrc ? '<p class="hint exsrc">' + esc(x.autoSrc) + 'の説明を短くまとめたものです。' + (can('menu') ? '「編集」で書きかえられます。' : '') + '</p>' : '') : '') +
      (x.aliases.length ? '<h3>別の書き方</h3><p>' + x.aliases.map(esc).join('、') + '</p>' : '') +
      (menus.length ? '<h3>この種目が入っているメニュー</h3><ul class="exmenus">' + menus.map((w) => '<li><button data-act="menu-open" data-id="' + w.id + '">' + mdw(w.date) + '<b>' + esc(w.title) + '</b></button></li>').join('') + '</ul>' : '') +
      (can('menu') ? '<div class="actions"><button class="btn" data-act="ex-edit" data-id="' + x.id + '">編集</button></div>' : '') + '</div>');
  }
  function openExerciseForm(id, name) {
    const x = id ? exList().find((e) => e.id === id) : null;
    const v = x || { name: name || '', aliases: [], video: '', parts: guessParts(name || ''), points: '', gear: [] };
    openSheet(x ? '種目の動画を編集' : '種目の動画を登録',
      '<form data-form="exercise" class="form" novalidate>' + (x ? '<input type="hidden" name="id" value="' + x.id + '">' : '') +
      '<label>種目名<input type="text" name="name" maxlength="40" value="' + esc(v.name) + '" placeholder="例：スクワット" required' + (v.name ? '' : ' autofocus') + '></label>' +
      '<label>フォームの見本の動画<input type="url" name="video" maxlength="500" value="' + esc(v.video) + '" placeholder="https://youtu.be/..." inputmode="url" autocomplete="off" required' + (v.name && !v.video ? ' autofocus' : '') + '></label>' +
      '<fieldset><legend>部位<span class="opt">複数可</span></legend><div class="radios">' +
      EX_PARTS.map((p) => '<label><input type="checkbox" name="parts" value="' + p + '"' + (v.parts.indexOf(p) >= 0 ? ' checked' : '') + '><span>' + p + '</span></label>').join('') + '</div></fieldset>' +
      '<fieldset><legend>器具<span class="opt">使うものを選ぶ・なければ自重</span></legend><div class="radios small">' +
      EX_GEAR.map((g) => '<label><input type="checkbox" name="gear" value="' + g + '"' + ((v.gear || []).indexOf(g) >= 0 ? ' checked' : '') + '><span>' + g + '</span></label>').join('') + '</div></fieldset>' +
      '<label>やり方とポイント<span class="opt">任意・1行に1つ</span><textarea name="points" rows="3" maxlength="400" placeholder="例：&#10;膝とつま先の向きをそろえる&#10;背中を丸めない">' + esc(v.points) + '</textarea></label>' +
      '<label>別の書き方<span class="opt">任意・「、」で区切る</span><input type="text" name="aliases" maxlength="300" value="' + esc(v.aliases.join('、')) + '" placeholder="例：SQ、バックスクワット" autocomplete="off"></label>' +
      '<p class="hint">メニューの「トレーニング内容」で、行の頭がこの名前（か別の書き方）になっている種目に「フォーム」ボタンが出ます。「スクワット 5×5」も合います。「ブルガリアンスクワット」は別の種目として登録してください。</p>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions">' + (x ? '<button type="button" class="btn danger" data-act="ex-del" data-id="' + x.id + '">削除</button>' : '<button type="button" class="btn" data-act="sheet-close">やめる</button>') +
      '<button type="submit" class="btn primary">保存</button></div></form>');
  }
  /** メニュー・型のフォーム：内容に入っている種目のうち、動画があるもの／ないもの */
  function updateExHint() {
    const f = $('#sheet-root form[data-form="menu"]') || $('#sheet-root form[data-form="template"]');
    const el = f && $('#ex-hint', f);
    if (!el) return;
    const ex = exList(), yes = [], no = [];
    L.exLines(f.content.value).forEach((l) => l.parts.forEach((p) => { const x = L.exMatch(ex, p); if (x) { if (yes.indexOf(x.name) < 0) yes.push(x.name); } else if (no.indexOf(p) < 0) no.push(p); }));
    el.innerHTML = yes.length || no.length ? (yes.length ? '<span class="ex-yes">' + icon('play') + '動画あり：' + yes.map(esc).join('、') + '</span>' : '') +
      (no.length && can('menu') ? '<span class="ex-no">動画なし：' + no.slice(0, 8).map(esc).join('、') + (no.length > 8 ? ' ほか' : '') + '（メニューの「種目の動画」で登録できます）</span>' : '') : '';
  }
  function videoLink(url) {
    return url ? '<a class="btn small vbtn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play">' + icon('play') + 'フォームの見本（動画）を見る</a>' : '';
  }
  function openMenu(id) {
    const w = S.data.menus.find((x) => x.id === id);
    if (!w) return;
    const names = w.targets.map(nameOf).filter(Boolean);
    const tpl = w.templateId && (S.data.templates || []).find((t) => t.id === w.templateId);
    openSheet(w.title,
      '<div class="detail"><p class="detail-meta">' + targetChip(w) + mdw(w.date) + (tpl ? '<small class="chip">' + esc(repeatLabel(tpl) || '型') + '</small>' : '') + '</p>' +
      (w.video ? '<p>' + videoLink(w.video) + '</p>' : '') +
      '<h3>トレーニング内容</h3>' + contentHtml(w.content) +
      (w.detail ? '<h3>回数・セット数・重量</h3><p class="pre">' + nl2br(w.detail) + '</p>' : '') +
      (w.note ? '<h3>備考</h3><p class="pre">' + nl2br(w.note) + '</p>' : '') +
      '<h3>対象者（' + names.length + '人）</h3><p class="names">' + (names.length ? names.map(esc).join('、') : 'メニュー参加の人がいません。') + '</p>' +
      '<p class="note">対象は「メニュー参加」の人です。' + (w.createdBy ? '作成：' + esc(nameOf(w.createdBy)) : '') + (w.templateId && !w.edited ? '。型を直すと、このメニューもそろいます' : '') + '</p>' +
      (can('menu') ? '<div class="actions wrap"><button class="btn" data-act="menu-copy" data-id="' + w.id + '">' + icon('copy') + '別の日にコピー</button><button class="btn" data-act="tpl-from-menu" data-id="' + w.id + '">型にする</button></div>' +
        '<div class="actions"><button class="btn danger" data-act="menu-del" data-id="' + w.id + '">削除</button><button class="btn primary" data-act="menu-edit" data-id="' + w.id + '">編集</button></div>' : '') +
      '</div>');
  }
  // 種目のライブラリ（押すとトレーニング内容に足す。回数は目安）
  const LIB = [
    ['下半身', [['スクワット', '5回×5セット'], ['フロントスクワット', '5回×4セット'], ['デッドリフト', '5回×3セット'], ['ルーマニアンデッドリフト', '8回×3セット'], ['ブルガリアンスクワット', '左右8回×3セット'], ['ランジ', '左右10回×3セット'], ['レッグプレス', '10回×3セット'], ['ヒップスラスト', '10回×3セット'], ['カーフレイズ', '15回×3セット']]],
    ['胸・押す', [['ベンチプレス', '5回×5セット'], ['インクラインベンチプレス', '8回×3セット'], ['ダンベルプレス', '10回×3セット'], ['腕立て伏せ', '20回×3セット'], ['ディップス', '10回×3セット']]],
    ['背中・引く', [['懸垂', '限界まで×3セット'], ['ベントオーバーロウ', '8回×4セット'], ['ラットプルダウン', '10回×3セット'], ['ダンベルロウ', '左右10回×3セット'], ['シュラッグ', '12回×3セット']]],
    ['肩・腕', [['ショルダープレス', '8回×3セット'], ['サイドレイズ', '15回×3セット'], ['アームカール', '12回×3セット'], ['トライセプスエクステンション', '12回×3セット']]],
    ['体幹・首', [['プランク', '60秒×3セット'], ['サイドプランク', '左右45秒×3セット'], ['アブローラー', '10回×3セット'], ['首（前後左右）', '各15回×2セット']]],
    ['パワー', [['パワークリーン', '3回×5セット'], ['ハングクリーン', '3回×4セット'], ['ボックスジャンプ', '5回×4セット'], ['メディシンボール投げ', '8回×3セット']]]
  ];
  function libPicker() {
    return '<details class="lib"><summary>' + icon('plus') + 'よく使う種目から足す</summary><p class="hint">押すと「トレーニング内容」に種目、「回数・セット数・重量」に目安を足します。あとで直せます。</p>' +
      LIB.map((c, ci) => '<div class="lib-c"><span class="lib-k">' + c[0] + '</span><div class="lib-l">' + c[1].map((x, i) => '<button type="button" class="lib-b" data-act="lib-add" data-c="' + ci + '" data-i="' + i + '">' + esc(x[0]) + (L.exMatch(exList(), x[0]) ? '<span class="lib-v" aria-label="動画あり">' + icon('play') + '</span>' : '') + '</button>').join('') + '</div></div>').join('') + '</details>';
  }
  function menuFields(v, opt) {
    opt = opt || {};
    return '<fieldset><legend>対象</legend><div class="radios">' +
      ['ALL', 'FW', 'BK'].map((g) => '<label><input type="radio" name="group" value="' + g + '"' + (v.group === g && !(v.positions || []).length ? ' checked' : '') + '><span>' + MGROUP[g] + '</span></label>').join('') + '</div>' +
      '<p class="hint">ポジションで絞るときは、下から選んでください（複数可）。選ぶと上のグループより優先します。</p>' +
      posPicker('positions', v.positions || []) +
      '<p class="hint strong" id="tgt-hint"></p></fieldset>' +
      '<label>メニュー名<input type="text" name="title" maxlength="60" value="' + esc(v.title) + '" placeholder="例：下半身の日" required' + (opt.focus ? ' autofocus' : '') + '></label>' +
      libPicker() +
      '<label>トレーニング内容<textarea name="content" rows="5" maxlength="3000" placeholder="例：&#10;スクワット&#10;デッドリフト" required>' + esc(v.content) + '</textarea></label>' +
      '<p class="hint ex-hint" id="ex-hint"></p>' +
      '<label>回数・セット数・重量<span class="opt">任意</span><textarea name="detail" rows="3" maxlength="3000" placeholder="例：スクワット 5回×5セット（MAXの80%）">' + esc(v.detail) + '</textarea></label>' +
      // フォームの動画は「種目の動画」へ。前に入れたメニューごとの動画は、消せるように残す
      (v.video ? '<label>メニュー全体の動画<span class="opt">任意・ふだんは種目ごとの動画で足ります</span><input type="url" name="video" maxlength="500" value="' + esc(v.video) + '" inputmode="url" autocomplete="off"></label>' : '') +
      '<label>備考<span class="opt">任意</span><textarea name="note" rows="2" maxlength="1000">' + esc(v.note) + '</textarea></label>';
  }
  function openMenuForm(id, prefill) {
    const w = id ? S.data.menus.find((x) => x.id === id) : null;
    const v = w || Object.assign({ date: S.data.today, group: 'FW', positions: [], title: '', content: '', detail: '', note: '', video: '' }, prefill || {});
    const tpls = (S.data.templates || []);
    openSheet(w ? 'メニューを編集' : 'メニューを作成',
      '<form data-form="menu" class="form">' + (w ? '<input type="hidden" name="id" value="' + w.id + '">' : '') +
      (!w && tpls.length ? '<label>型から作る<span class="opt">任意</span><select data-act-change="tpl-fill"><option value="">使わない</option>' + tpls.map((t) => '<option value="' + t.id + '">' + esc(t.title) + (t.repeat.length ? '（' + repeatLabel(t) + '）' : '') + '</option>').join('') + '</select></label>' : '') +
      '<label>実施予定日<input type="date" name="date" value="' + v.date + '"' + (w && w.date < S.data.today ? ' readonly' : ' min="' + S.data.today + '"') + ' required></label>' +
      (w && w.date < S.data.today ? '<p class="hint">過ぎた日のメニューは、名前や内容だけ直せます（日付・対象を変えると、その日に記録の無い人が「実施していない」になるため）。</p>' : '') + // A-011
      menuFields(v, { focus: !w && !prefill }) +
      (w && w.templateId && !w.edited ? '<p class="hint">このメニューは繰り返しの型から作られています。ここで直すと、型を直してもこの日はそろわなくなります。</p>' : '') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">' + (w ? '変更を保存' : 'メニューを登録') + '</button></div></form>');
    updateTargetHint(); updateExHint();
  }
  // 型（テンプレート）と繰り返し
  function vTemplates() {
    const d = S.data, today = d.today;
    const list = (d.templates || []).slice().sort((a, b) => ((b.repeat.length > 0) - (a.repeat.length > 0)) || (a.title < b.title ? -1 : 1));
    const edit = can('menu');
    let h = edit ? '<div class="toolbar"><button class="btn primary" data-act="tpl-new">' + icon('plus') + '型を作る</button>' + (can('archive') ? '<a class="btn" href="#archive">これまでのメニュー一覧</a>' : '') + '</div>' +
      '<p class="note is-top">よく使うメニューを「型」にしておくと、作るときに選ぶだけで入ります。曜日を選ぶと、その曜日のメニューを4週間先まで自動で作ります（先の分は毎日、自動で足されます）。</p>'
      : '<p class="note is-top">部で使っているメニューの型です。曜日が書いてある型は、その曜日のメニューとして出ます。</p>';
    if (!list.length) return h + emptyState('menu', 'まだ型がありません', edit ? 'メニューの「型にする」からも作れます。「自主トレのおすすめ」にした型は、部員みんなのメニュー画面に出ます。' : '主将・副主将が型を作ると、ここに出ます。');
    return h + '<ul class="menus">' + list.map((t) => {
      const next = d.menus.filter((w) => w.templateId === t.id && w.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
      return '<li><button class="menu-card g-' + t.group + '" data-act="tpl-open" data-id="' + t.id + '"><span class="menu-top">' + targetChip(t) + '<b>' + esc(t.title) + '</b>' + vtagHtml(t) + '</span>' +
        '<span class="menu-body">' + esc(t.content.split('\n').slice(0, 3).join(' / ')) + '</span>' +
        '<span class="menu-foot">' + (t.repeat.length ? repeatLabel(t) + (next ? '・次は ' + mdw(next.date) : '') + (t.repeatTo ? '・' + md(t.repeatTo) + 'まで' : '') : '繰り返しなし') + (t.selfRec ? '<small>自主トレのおすすめ</small>' : '') + '</span></button></li>';
    }).join('') + '</ul>';
  }
  function openTemplate(id) {
    const t = (S.data.templates || []).find((x) => x.id === id);
    if (!t) return;
    openSheet('型：' + t.title,
      '<div class="detail"><p class="detail-meta">' + targetChip(t) + (t.repeat.length ? repeatLabel(t) : '繰り返しなし') + (t.repeatFrom || t.repeatTo ? '<small>' + (t.repeatFrom ? md(t.repeatFrom) : '') + '〜' + (t.repeatTo ? md(t.repeatTo) : '') + '</small>' : '') + '</p>' +
      (t.video ? '<p>' + videoLink(t.video) + '</p>' : '') +
      '<h3>トレーニング内容</h3>' + contentHtml(t.content) +
      (t.detail ? '<h3>回数・セット数・重量</h3><p class="pre">' + nl2br(t.detail) + '</p>' : '') +
      (t.note ? '<h3>備考</h3><p class="pre">' + nl2br(t.note) + '</p>' : '') +
      '<p class="note">作成：' + esc(nameOf(t.createdBy)) + '</p>' +
      (can('menu') ? '<div class="actions wrap"><button class="btn" data-act="tpl-use" data-id="' + t.id + '">この型でメニューを作る</button></div>' +
      '<div class="actions"><button class="btn danger" data-act="tpl-del" data-id="' + t.id + '">削除</button><button class="btn primary" data-act="tpl-edit" data-id="' + t.id + '">編集</button></div>' : '') + '</div>');
  }
  function openTemplateForm(id, prefill) {
    const t = id ? (S.data.templates || []).find((x) => x.id === id) : null;
    const v = t || Object.assign({ group: 'FW', positions: [], title: '', content: '', detail: '', note: '', video: '', repeat: [], repeatFrom: '', repeatTo: '' }, prefill || {});
    openSheet(t ? '型を編集' : '型を作る',
      '<form data-form="template" class="form">' + (t ? '<input type="hidden" name="id" value="' + t.id + '">' : '') +
      menuFields(v, { focus: !t && !prefill }) +
      '<fieldset><legend>繰り返す曜日<span class="opt">任意</span></legend><div class="radios wd">' +
      WD_MON.map((d) => '<label><input type="checkbox" name="repeat" value="' + d + '"' + (v.repeat.indexOf(d) >= 0 ? ' checked' : '') + '><span>' + WD[d] + '</span></label>').join('') + '</div>' +
      '<p class="hint">選ぶと、その曜日のメニューを今日から4週間先まで自動で作ります（先の分は毎日、自動で足されます）。選ばなければ、型として保存するだけです。</p>' +
      '<div class="two"><label>開始日<span class="opt">任意</span><input type="date" name="repeatFrom" value="' + esc(v.repeatFrom || '') + '"></label><label>終了日<span class="opt">任意</span><input type="date" name="repeatTo" value="' + esc(v.repeatTo || '') + '"></label></div></fieldset>' +
      '<label class="check"><input type="checkbox" name="selfRec"' + (v.selfRec ? ' checked' : '') + '><span>自主トレのおすすめとして、部員みんなに見せる<small>メニュー画面の上に出ます。メニューがない日や自主トレの人向け</small></span></label>' +
      (t ? '<p class="hint">保存すると、今日以降の繰り返しのメニュー（手で直していないもの）も、この内容にそろえます。曜日を外した日の分は消えます。</p>' : '') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">' + (t ? '変更を保存' : '型を保存') + '</button></div></form>');
    updateTargetHint(); updateExHint();
  }
  function openCopy(id) {
    const w = S.data.menus.find((x) => x.id === id);
    if (!w) return;
    const today = S.data.today, start = L.weekStart(today);
    let cal = '<div class="mcal-w">' + ['月', '火', '水', '木', '金', '土', '日'].map((x) => '<span>' + x + '</span>').join('') + '</div><div class="mcal-g copycal">';
    let first = true;
    for (let i = 0; i < 42; i++) {
      const d = L.addDays(start, i);
      const past = d < today, same = d === w.date;
      if (past) { cal += '<span class="mday blank"></span>'; continue; }
      cal += '<label class="cday' + (same ? ' src' : '') + '"><input type="checkbox" name="dates" value="' + d + '"' + (same ? ' disabled' : '') + '><span><b>' + +d.slice(8, 10) + '</b>' + (d.slice(8, 10) === '01' || first ? '<small>' + +d.slice(5, 7) + '月</small>' : '') + '</span></label>';
      first = false;
    }
    cal += '</div>';
    openSheet('別の日にコピー',
      '<form data-form="copy" class="form"><input type="hidden" name="id" value="' + w.id + '"><p class="lead-line small">「' + esc(w.title) + '」（' + mdw(w.date) + '）を、選んだ日にコピーします。対象者はその日の設定で決まります。</p>' +
      '<div class="mcal">' + cal + '</div><p class="hint" id="copy-n">日付を選んでください（6週間先まで・複数可）</p>' +
      '<p class="form-err" hidden></p><div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">コピーする</button></div></form>');
  }
  // これまでのメニュー（引き継ぎ用）
  async function loadArchive() {
    try { const r = await api('menuArchive', {}); S.archive = { list: r.menus, q: (S.archive && S.archive.q) || '', by: (S.archive && S.archive.by) || '' }; }
    catch (e) { S.archive = { list: [], q: '', by: '', err: e.message }; }
    if (S.route.name === 'archive') render();
  }
  function archiveFiltered() {
    const a = S.archive, q = (a.q || '').trim().toLowerCase();
    return a.list.filter((w) => (!a.by || w.createdBy === a.by) && (!q || (w.title + '\n' + w.content + '\n' + w.detail + '\n' + w.note).toLowerCase().indexOf(q) >= 0));
  }
  function vArchive() {
    let h = '<div class="sub-h"><a class="ibtn" href="#menus" aria-label="戻る">' + icon('back') + '</a><h1>これまでのメニュー</h1></div>';
    if (!can('archive')) return h + '<p class="empty">これまでのメニューは、管理者・マネージャー・主将・副主将だけが見られます。</p>';
    if (!S.archive) { loadArchive(); return h + '<p class="empty">読み込み中…</p>'; }
    if (S.archive.err) return h + '<p class="empty">' + esc(S.archive.err) + '</p>';
    const a = S.archive, list = archiveFiltered();
    const authors = []; a.list.forEach((w) => { if (w.createdBy && authors.indexOf(w.createdBy) < 0) authors.push(w.createdBy); });
    h += '<p class="note is-top">主将・副主将の交代のときの引き継ぎ用です。これまでに作られたメニュー（' + a.list.length + '件）を全部見られます。いいメニューは「型にする」で次の人も使えます。</p>' +
      '<div class="fbar arch-f"><input type="search" class="search" data-act-input="arch-q" value="' + esc(a.q) + '" placeholder="メニュー名・種目で探す" aria-label="探す">' +
      '<select data-act-change="arch-by" aria-label="作った人"><option value="">作った人：全員</option>' + authors.map((id) => '<option value="' + id + '"' + (a.by === id ? ' selected' : '') + '>' + esc(nameOf(id) || id) + '</option>').join('') + '</select>' +
      '<button class="btn small" data-act="arch-csv">' + icon('copy') + '表（CSV）で保存</button></div>';
    if (!list.length) return h + '<p class="empty">見つかりません。</p>';
    let last = '';
    list.slice(0, 300).forEach((w) => {
      const mo = w.date.slice(0, 7);
      if (mo !== last) { if (last) h += '</ul>'; h += '<h2 class="dayhead">' + ymLabel(w.date) + '</h2><ul class="arch">'; last = mo; }
      h += '<li><details><summary><span class="arch-d">' + mdw(w.date) + '</span>' + targetChip(w) + '<b>' + esc(w.title) + '</b><small>' + esc(nameOf(w.createdBy)) + '・対象' + w.targetCount + '人</small></summary>' +
        (w.video ? '<p>' + videoLink(w.video) + '</p>' : '') +
        '<p class="pre">' + nl2br(w.content) + '</p>' + (w.detail ? '<p class="pre sub">' + nl2br(w.detail) + '</p>' : '') + (w.note ? '<p class="pre sub">' + nl2br(w.note) + '</p>' : '') +
        (can('menu') ? '<div class="share-row"><button class="btn small" data-act="arch-tpl" data-id="' + w.id + '">型にする</button><button class="btn small" data-act="arch-new" data-id="' + w.id + '">これを元に作る</button></div>' : '') + '</details></li>';
    });
    h += '</ul>';
    if (list.length > 300) h += '<p class="note">先頭の300件だけ表示しています。探す・作った人で絞るか、CSVで全部を保存してください。</p>';
    return h;
  }
  function archiveCsv() {
    const rows = [['日付', '対象', 'メニュー名', 'トレーニング内容', '回数・セット数・重量', '備考', '動画リンク', '作った人', '対象人数']];
    archiveFiltered().forEach((w) => rows.push([w.date, w.positions.length ? w.positions.join('・') : MGROUP[w.group], w.title, w.content, w.detail, w.note, w.video, nameOf(w.createdBy), w.targetCount]));
    const csv = '﻿' + rows.map((r) => r.map((c) => { const x = String(c == null ? '' : c); return /[",\n\r]/.test(x) || /^[=+\-@]/.test(x) ? '"' + (/^[=+\-@]/.test(x) ? "'" : '') + x.replace(/"/g, '""') + '"' : x; }).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const el = document.createElement('a'); el.href = url; el.download = 'kintore-menus-' + S.data.today + '.csv'; document.body.appendChild(el); el.click(); el.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function previewTargets(group, poss, date) {
    return S.data.members.filter((m) => L.inRoster(m, date) && m.mode === 'leader' &&
      (poss.length ? poss.some((p) => L.hasPosition(m, p)) : (group === 'ALL' || m.group === group))).length;
  }
  function posPicker(name, selected, opt) {
    opt = opt || {};
    return '<div class="pospick">' + ['FW', 'BK'].map((g) => '<div class="pospick-row"><span class="pospick-g">' + g + '</span>' +
      positions().filter((p) => p.group === g).map((p) => '<label class="pchip-l"><input type="' + (opt.single ? 'radio' : 'checkbox') + '" name="' + name + '" value="' + esc(p.code) + '"' + (selected.indexOf(p.code) >= 0 ? ' checked' : '') + '><span class="pchip g-' + g + '">' + esc(p.code) + '</span></label>').join('') +
      '</div>').join('') + (opt.single ? '<div class="pospick-row"><label class="pchip-l"><input type="radio" name="' + name + '" value=""' + (!selected.length ? ' checked' : '') + '><span class="pchip">未設定</span></label></div>' : '') + '</div>';
  }
  function menuFormValues(f) {
    const poss = $$('input[name="positions"]:checked', f).map((x) => x.value);
    const gEl = $('input[name="group"]:checked', f);
    return { poss: poss, group: gEl ? gEl.value : 'ALL' };
  }
  function updateTargetHint() {
    const f = $('#sheet-root form[data-form="menu"]') || $('#sheet-root form[data-form="template"]');
    if (!f) return;
    const v = menuFormValues(f), dt = f.date ? f.date.value : S.data.today;
    if (!L.isDate(dt)) return;
    const n = previewTargets(v.group, v.poss, dt);
    $('#tgt-hint').textContent = '対象：' + (v.poss.length ? v.poss.join('・') : MGROUP[v.group]) + 'のメニュー参加者 ' + n + '人（自主トレの人は入りません）';
  }

