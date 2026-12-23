  // ===== src/app/18-exlist.js：種目一覧（2.29.0）。種目辞典の約970種目＋部で登録した種目を、探す・部位・器具で絞る・並べ替える。自分がやった種目に印 =====
  // 開く所：ホームのいちばん下・メニューの「種目一覧」。種目を押すと、種目のページ（17-exdict.js の openExEntry）。2.31.1 でメニューの「種目の動画」をここにまとめた（F-009）
  // 並べ替え：名前順（行ごとの見出し）・部のメニューによく出る順（S.data.menus）・自分がよくやる順（自分のやったメニュー。本人と幹部だけが見られるので、自分のだけ）
  S.exl = { q: '', part: '', gear: '', club: false, sort: store.get('exlSort', 'name'), n: 100, from: '#home' }; // club：部で登録した種目だけ（2.31.1）
  /** 器具の絞り方：辞典の器具の名前をまとめる（ベンチ・椅子・台は「ほかの器具の補助」なので、絞るときは見ない） */
  const EXL_GEAR = [
    ['none', '器具なし', (g) => !g.some((x) => EXL_MAIN.indexOf(x) >= 0 || EXL_OTHER(x))],
    ['ダンベル', 'ダンベル', (g) => g.indexOf('ダンベル') >= 0],
    ['バーベル', 'バーベル', (g) => g.some((x) => ['バーベル', 'EZバー', 'トラップバー'].indexOf(x) >= 0)],
    ['マシン', 'マシン', (g) => g.some((x) => ['マシン', 'スミスマシン'].indexOf(x) >= 0)],
    ['ケーブル', 'ケーブル', (g) => g.indexOf('ケーブル') >= 0],
    ['ケトルベル', 'ケトルベル', (g) => g.indexOf('ケトルベル') >= 0],
    ['チューブ', 'チューブ', (g) => g.indexOf('チューブ') >= 0],
    ['鉄棒', '鉄棒', (g) => g.indexOf('鉄棒') >= 0],
    ['other', 'そのほか', (g) => g.some(EXL_OTHER)]
  ];
  const EXL_MAIN = ['ダンベル', 'バーベル', 'EZバー', 'トラップバー', 'マシン', 'スミスマシン', 'ケーブル', 'ケトルベル', 'チューブ', '鉄棒'];
  const EXL_AID = ['ベンチ', '椅子', '台', 'テーブル', 'タオル']; // これだけなら「器具なし」に入れる（自重の種目の補助）
  const EXL_OTHER = (x) => EXL_MAIN.indexOf(x) < 0 && EXL_AID.indexOf(x) < 0;
  const EXL_SORT = [['name', '名前順'], ['menu', 'メニューに多い順'], ['mine', '自分がよくやる順']];
  const exlGearOk = (e, gk) => { const f = EXL_GEAR.find((x) => x[0] === gk); return !f || f[2](e.gear || []); };
  const exlMineOn = () => { const m = me(); return !!m && m.perm !== 'guest' && wkCanSee(m.id); };

  // ---- 自分がやった種目（日数・最後の日・いちばん重い／多い回）。自分のやったメニューから。種目の同じさは exCanonKey ----
  let EXL_MINE = null;
  function exlMine() {
    if (!exlMineOn()) return null;
    const list = S.wk[me().id];
    if (!Array.isArray(list)) return null;
    if (EXL_MINE && EXL_MINE.list === list && EXL_MINE.dict === DICT && EXL_MINE.reg === exList()) return EXL_MINE.map;
    const map = new Map();
    list.forEach((x) => {
      const seen = new Set();
      (x.items || []).forEach((it) => {
        if (!it || !it.n) return;
        const k = exCanonKey(it.n);
        let o = map.get(k);
        if (!o) { o = { days: 0, last: '', best: null }; map.set(k, o); }
        if (!seen.has(k)) { seen.add(k); o.days++; if (x.d > o.last) o.last = x.d; }
        const c = wkCand(it);
        if (c && wkBetter(c, o.best)) o.best = c;
      });
    });
    EXL_MINE = { list: list, dict: DICT, reg: exList(), map: map };
    return map;
  }
  /** 部のメニュー（S.data.menus）に出てきた回数（種目のキー → 回数） */
  let EXL_MENU = null;
  function exlMenuCount() {
    const menus = (S.data && S.data.menus) || [];
    if (EXL_MENU && EXL_MENU.menus === menus && EXL_MENU.dict === DICT && EXL_MENU.reg === exList()) return EXL_MENU.map;
    const lib = exEntries().map((e) => ({ id: e.key, name: e.name, aliases: e.aliases })), map = new Map();
    menus.forEach((w) => { L.exInText(lib, w.content || '').forEach((x) => map.set(x.id, (map.get(x.id) || 0) + 1)); });
    EXL_MENU = { menus: menus, dict: DICT, reg: exList(), map: map };
    return map;
  }
  /** 「80kg×5回」「12回」 */
  const exlBestText = (b) => !b ? '' : b.w !== null ? b.w + 'kg' + (b.r ? '×' + b.r + '回' : '') : b.r ? b.r + '回' : '';

  // ---- 名前順の見出し（ア行・カ行…）。カタカナ・ひらがな以外（英字・漢字）は「そのほか」で最後 ----
  const EXL_ROWS = ['ア', 'カ', 'サ', 'タ', 'ナ', 'ハ', 'マ', 'ヤ', 'ラ', 'ワ'];
  const exlColl = (typeof Intl !== 'undefined' && Intl.Collator) ? new Intl.Collator('ja') : null;
  function exlRowOf(name) {
    let c = String(name || '').normalize('NFD').charAt(0);
    const cp = c.charCodeAt(0);
    if (cp >= 0x3041 && cp <= 0x3096) c = String.fromCharCode(cp + 0x60); // ひらがな → カタカナ
    const k = c.charCodeAt(0);
    if (!(k >= 0x30A1 && k <= 0x30F4)) return EXL_ROWS.length; // そのほか
    let i = 0;
    while (i + 1 < EXL_ROWS.length && k >= EXL_ROWS[i + 1].charCodeAt(0)) i++;
    return i;
  }
  const exlRowName = (i) => (i < EXL_ROWS.length ? EXL_ROWS[i] + '行' : 'そのほか（英字・漢字）');

  /** 絞った種目（探す文字・部位・器具）。数は「絞ったあと」 */
  function exlFiltered(withQ) {
    const x = S.exl, q = withQ ? x.q.trim() : '';
    let list = q ? exSearch(q, x.part, null) : exEntries().filter((e) => !x.part || e.parts.indexOf(x.part) >= 0);
    if (x.gear) list = list.filter((e) => exlGearOk(e, x.gear));
    if (x.club) list = list.filter((e) => e.reg);
    return list;
  }
  /** 並べた種目。「メニューに多い順」「自分がよくやる順」は、回数のある種目（_hit）を多い順に上へ、
   *  残りは名前順（ア行・カ行…。探しているときは探す順）で下へ（2.31.0：前は回数0の種目が文字コード順で並び、でたらめに見えた） */
  function exlSorted() {
    const x = S.exl, q = x.q.trim(), list = exlFiltered(true).slice();
    const mine = exlMine(), menu = x.sort === 'menu' ? exlMenuCount() : null;
    const byName = (a, b) => (exlColl ? exlColl.compare(a.name, b.name) : a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    const byRow = (a, b) => a._row - b._row || byName(a, b);
    list.forEach((e) => { e._row = exlRowOf(e.name); e._hit = false; });
    const v = x.sort === 'mine' && mine ? (e) => (mine.get(e.key) || {}).days || 0 : x.sort === 'menu' ? (e) => menu.get(e.key) || 0 : null;
    if (v) {
      const hit = list.filter((e) => v(e) > 0), rest = list.filter((e) => !(v(e) > 0));
      hit.forEach((e) => { e._hit = true; });
      hit.sort((a, b) => v(b) - v(a) || (q ? 0 : byName(a, b)));
      if (!q) rest.sort(byRow);
      return hit.concat(rest);
    }
    if (!q) list.sort(byRow); // 名前順で探しているときは、探す順（合うものが先）のまま
    return list;
  }
  /** 一覧の説明の1行：部で書いた説明の「やり方」の最初（読み込む前・部で登録した種目は、ポイントの1行目） */
  function exlDesc(e) {
    const g = e.dict && EXGUIDE ? EXGUIDE[e.dict.id] : null, st = g && Array.isArray(g.s) ? g.s[0] : g && g.s ? String(g.s) : '';
    if (st) return String(st).replace(/\s+/g, ' ');
    const c = !e.points && CAT && e.videos.length ? CAT.get(e.videos[0].vid) : null;
    return (e.points || (c ? c.t : '')).split('\n')[0];
  }
  function exlRowHtml(e, mine, menu) {
    const pts = exlDesc(e);
    const my = mine && mine.get(e.key), mc = menu ? menu.get(e.key) || 0 : 0;
    // 動画があるか：丸いアイコンをやめて、文字で出す（2.31.0）
    const media = e.videos.length ? '<span class="exl-media vid">' + icon('play') + 'フォームの動画</span>' : e.sw || e.yt ? '<span class="exl-media">' + icon('link') + esc(exNoVidLabel(e)) + '</span>' : '';
    return '<li' + (my ? ' class="exl-did"' : '') + '><button class="exlib-v exl-v" ' + (e.reg ? 'data-act="ex-open" data-id="' + esc(e.reg.id) + '"' : 'data-act="exe-open" data-k="' + esc(e.key) + '"') + '>' +
      '<span class="exlib-t"><b>' + esc(e.name) + '</b>' +
      '<span class="exparts">' + e.parts.map((p) => '<i>' + p + '</i>').join('') + gearTag(e.gear) + (e.reg ? '<i class="exs-club">部</i>' : '') +
      (my ? '<i class="exl-mine" title="自分が記録した日数">' + icon('check') + my.days + '日</i>' : '') + (mc ? '<i class="exl-menu">メニュー' + mc + '回</i>' : '') + '</span>' +
      (pts ? '<small class="exl-desc">' + esc(pts) + '</small>' : '') + media + '</span>' + icon('next') + '</button></li>';
  }
  /** 名前順の一覧（ア行・カ行…の見出しつき）。grouped でなければ見出しなし */
  function exlRowsHtml(list, mine, menu, grouped) {
    if (!list.length) return '';
    if (!grouped) return '<ul class="exlib">' + list.map((e) => exlRowHtml(e, mine, menu)).join('') + '</ul>';
    let h = '', cur = -1, open = false;
    list.forEach((e) => {
      if (e._row !== cur) { if (open) h += '</ul>'; cur = e._row; h += '<h3 class="sub3 exl-row">' + exlRowName(cur) + '</h3><ul class="exlib">'; open = true; }
      h += exlRowHtml(e, mine, menu);
    });
    return h + (open ? '</ul>' : '');
  }
  /** 「胸・ダンベルで 52種目」 */
  function exlCountText(n) {
    const x = S.exl, g = EXL_GEAR.find((y) => y[0] === x.gear), q = x.q.trim();
    const conds = [x.club ? '部の種目' : '', x.part, g ? g[1] : '', q ? '「' + q + '」' : ''].filter(Boolean);
    return (conds.length ? esc(conds.join('・')) + 'で ' : '') + n + '種目';
  }
  function exlListHtml() {
    if (!DICT) return dictWait();
    if (!EXGUIDE && !GUIDE_ERR) loadGuide().then((d) => { if (d && S.route.name === 'exlist' && !$('#sheet-root').innerHTML) exl2Render(); }); // 説明の1行のため
    const x = S.exl, q = x.q.trim(), list = exlSorted();
    const mine = exlMine(), menu = x.sort === 'menu' ? exlMenuCount() : null;
    if (!list.length) return '<p class="empty small">' + (q ? '見つかりません。別の書き方（例：ベンチ→ベンチプレス、RDL）でも探せます。' : 'この組み合わせの種目はありません。') + '</p>';
    let h = '<p class="exl-count">' + exlCountText(list.length) + '</p>';
    const shown = list.slice(0, x.n);
    const ranked = (x.sort === 'mine' && mine) || x.sort === 'menu';
    if (ranked) {
      const isMine = x.sort === 'mine', nHit = list.filter((e) => e._hit).length;
      const hit = shown.filter((e) => e._hit), rest = shown.filter((e) => !e._hit);
      if (!nHit) h += '<div class="exl-none" role="note"><span class="exl-none-i" aria-hidden="true">' + icon(isMine ? 'check' : 'menu') + '</span><div><b>' + (isMine ? 'まだ記録した種目がありません' : 'まだメニューに出た種目がありません') + '</b>' +
        '<p>' + (isMine ? 'やったメニューを記録すると、ここに多い順に並びます。' : 'メニューに種目が出ると、ここに多い順に並びます。') + '下は名前順です。</p></div></div>';
      if (hit.length) h += '<h3 class="sub3 exl-sec">' + (isMine ? 'よくやる種目' : 'メニューに出た種目') + '<small>' + nHit + '</small></h3>' + exlRowsHtml(hit, mine, menu, false);
      if (rest.length) {
        if (nHit) h += '<h3 class="sub3 exl-sec">' + (isMine ? 'まだやっていない種目' : 'メニューに出ていない種目') + (q ? '' : '<small>名前順</small>') + '</h3>';
        h += exlRowsHtml(rest, mine, menu, !q);
      }
    } else h += exlRowsHtml(shown, mine, menu, x.sort === 'name' && !q);
    if (list.length > x.n) h += '<button type="button" class="btn small exl-more" data-act="exl2-more">もっと見る（あと' + (list.length - x.n) + '）</button>';
    if (x.sort === 'mine' && !mine) h = (exlMineOn() ? '<p class="note">' + (S.wkErr[me().id] ? '自分の記録を読み込めませんでした。通信を確かめて、開き直してください。' : '自分の記録を読み込んでいます…') + '</p>' : '') + h;
    return h;
  }
  function exl2Render() { const el = $('#exl2'); if (el) el.innerHTML = exlListHtml(); }

  function vExList() {
    dictNeed();
    if (!CAT) loadCat();
    if (exlMineOn() && !Array.isArray(S.wk[me().id]) && S.wk[me().id] !== 'loading' && !S.wkErr[me().id]) {
      loadWk(me().id).then(() => { if (S.route.name === 'exlist' && !$('#sheet-root').innerHTML) exl2Render(); });
    }
    const x = S.exl, back = x.from && x.from !== '#exlist' ? x.from : '#home';
    if (x.sort === 'mine' && !exlMineOn()) x.sort = 'name';
    let h = '<div class="sub-h"><a class="ibtn" href="' + esc(back) + '" data-act="go-back" aria-label="戻る">' + icon('back') + '</a><h1>種目一覧</h1></div>';
    h += exAdminBar(); // 幹部：種目を登録・動画から選ぶ（前はメニューの「種目の動画」にあった：F-009）
    if (!DICT) return h + (DICT_ERR && !dictLoading ? dictWait() : emptyState('menu', '種目辞典を読み込んでいます', ''));
    const all0 = exEntries(), nReg = all0.filter((e) => e.reg).length;
    if (x.club && !nReg) x.club = false;
    const all = x.club ? all0.filter((e) => e.reg) : all0;
    h += '<p class="note is-top">部で作った種目辞典の ' + all0.length + ' 種目です。押すと、フォームの動画・やり方・この種目が入っているメニュー' + (exlMineOn() ? '・自分の記録' : '') + 'が見られます。</p>';
    h += exAdminHtml(); // 幹部：動画がまだない種目・記録に出てくる辞典にない種目
    // 部で登録した種目だけにする（前のメニューの「種目の動画」の一覧の代わり）
    if (nReg) h += '<div class="fbar"><div class="seg small exl-club" role="group" aria-label="種目の範囲"><button data-act="exl2-club" data-v="" aria-pressed="' + !x.club + '">すべての種目</button><button data-act="exl2-club" data-v="1" aria-pressed="' + !!x.club + '">部の種目<small>' + nReg + '</small></button></div></div>';
    h += '<div class="fbar exq-bar"><input type="search" class="search exl-q" data-act-input="exl2-q" value="' + esc(x.q) + '" placeholder="種目名・略語で探す（例：ベンチ、RDL、懸垂）" aria-label="種目を探す"></div>';
    // 部位の数は器具で絞ったあと、器具の数は部位で絞ったあと（探す文字は数に入れない）
    const byGear = all.filter((e) => !x.gear || exlGearOk(e, x.gear)), byPart = all.filter((e) => !x.part || e.parts.indexOf(x.part) >= 0);
    const pc = {}; byGear.forEach((e) => e.parts.forEach((p) => { pc[p] = (pc[p] || 0) + 1; }));
    h += '<div class="fbar"><div class="seg small exparts-bar exl-parts" role="group" aria-label="部位で絞る"><button data-act="exl2-part" data-v="" aria-pressed="' + !x.part + '">部位：すべて</button>' +
      EX_PARTS.filter((p) => pc[p] || x.part === p).map((p) => '<button data-act="exl2-part" data-v="' + p + '" aria-pressed="' + (x.part === p) + '">' + p + '<small>' + (pc[p] || 0) + '</small></button>').join('') + '</div></div>';
    h += '<div class="fbar"><div class="seg small exparts-bar exl-gear" role="group" aria-label="器具で絞る"><button data-act="exl2-gear" data-v="" aria-pressed="' + !x.gear + '">器具：すべて</button>' +
      EXL_GEAR.map((g) => { const n = byPart.filter((e) => g[2](e.gear || [])).length; return n || x.gear === g[0] ? '<button data-act="exl2-gear" data-v="' + g[0] + '" aria-pressed="' + (x.gear === g[0]) + '">' + g[1] + '<small>' + n + '</small></button>' : ''; }).join('') + '</div></div>';
    h += '<div class="fbar"><div class="seg small exl-sort" role="group" aria-label="並べ替え">' +
      EXL_SORT.filter((s) => s[0] !== 'mine' || exlMineOn()).map((s) => '<button data-act="exl2-sort" data-v="' + s[0] + '" aria-pressed="' + (x.sort === s[0]) + '">' + s[1] + '</button>').join('') + '</div></div>';
    return h + '<div id="exl2">' + exlListHtml() + '</div>' +
      '<p class="note exdict-note">動画は SAVAS「筋トレ辞典」と LIFE FIT「マシンの使い方」。ほかに SmartWorkout の解説ページか、YouTube にあるやり方の動画（できるだけ日本語）があるものは、そのページを開きます。どれもない種目は YouTube の検索を開きます。「メニューに多い順」は、アプリに入っている部のメニューで数えます。</p>';
  }
  /** 種目のページの「自分の記録」（本人だけ。記録がなければ出さない） */
  function exlMineHtml(e) {
    const mine = exlMine(), my = mine && mine.get(e.key);
    if (!my) return '';
    return '<h3>自分の記録</h3><p class="exl-myrec">' + my.days + '日' + (my.last ? '・最後 ' + mdw(my.last) + '（' + wkAgoText(my.last) + '）' : '') + (my.best ? '・いちばん ' + esc(exlBestText(my.best)) : '') + '</p>';
  }
