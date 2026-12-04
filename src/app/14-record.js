  // ===== src/app/14-record.js：実施記録（1日・1週間）・記録の下書き =====
  // ---------- 実施記録（管理者・マネージャー） ----------
  function recRows() {
    const d = S.data, date = S.rec.date;
    const tgt = S.idx.tgt[date] || {};
    const rows = [];
    d.members.forEach((m) => {
      const r = L.getRec(S.idx, m.id, date);
      if (!r && !L.inRoster(m, date)) return;
      const saved = !!(r && r.s === 1);
      const isT = (r && r.t === 1) || !!tgt[m.id];
      const raw = d.records.find((x) => x[0] === m.id && x[1] === date) || [];
      const vid = saved && liveClip(m.id, date); // 動画でついた「実施した」（外すときは動画を取り消す）
      const locked = vid || (!!r && me().perm === 'manager' && raw[5] !== me().id);
      rows.push({ m: m, saved: saved, sec: isT ? 0 : (m.mode === 'self' ? 1 : 2), locked: locked, vid: vid, by: r ? r.by : '' });
    });
    const ord = recOrder(rows.map((x) => x.m), date);
    rows.sort((a, b) => (a.sec - b.sec) || (ord[a.m.id] - ord[b.m.id]));
    return rows;
  }
  const REC_SORTS = [['pos', 'ポジション'], ['grade', '学年'], ['name', '名前'], ['recent', '最近やった順']];
  /** 記録画面の並び順。recent は、その日までに最後に「実施した」日が新しい順 */
  function recOrder(list, date) {
    let arr;
    if (S.recSort === 'grade') {
      const gi = (g) => { const i = GRADES.indexOf(g || ''); return i < 0 ? 99 : i; };
      const base = sortMembers(list);
      arr = base.slice().sort((a, b) => (gi(a.grade) - gi(b.grade)) || (base.indexOf(a) - base.indexOf(b)));
    } else if (S.recSort === 'name') {
      arr = list.slice().sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    } else if (S.recSort === 'recent') {
      const last = {};
      (S.data.records || []).forEach((r) => { if (+r[2] === 1 && r[1] <= date && (!last[r[0]] || last[r[0]] < r[1])) last[r[0]] = r[1]; });
      const base = sortMembers(list);
      arr = base.slice().sort((a, b) => ((last[b.id] || '') < (last[a.id] || '') ? -1 : (last[b.id] || '') > (last[a.id] || '') ? 1 : 0) || (base.indexOf(a) - base.indexOf(b)));
    } else arr = sortMembers(list);
    const o = {};
    arr.forEach((m, i) => { o[m.id] = i; });
    return o;
  }
  const recCur = (row) => (S.rec.edits[row.m.id] !== undefined ? S.rec.edits[row.m.id] : row.saved);
  function recVisible(row) {
    if (S.rec.position) return L.hasPosition(row.m, S.rec.position);
    return S.rec.group === 'ALL' || row.m.group === S.rec.group;
  }
  function recChanges() {
    const rows = recRows();
    const add = [], del = [];
    rows.forEach((r) => {
      const e = S.rec.edits[r.m.id];
      if (e === undefined || e === r.saved) return;
      (e ? add : del).push(r);
    });
    return { add: add, del: del, rows: rows };
  }
  function recRowHtml(row) {
    const cur = recCur(row), changed = cur !== row.saved, m = row.m;
    return '<li class="rec-row' + (cur ? ' on' : '') + (changed ? ' changed' : '') + (row.locked ? ' locked' : '') + '" data-id="' + m.id + '">' +
      '<span class="rec-pos g-' + (m.group || 'X') + '">' + esc(m.position || m.group || '－') + '</span>' +
      '<div class="rec-n"><b>' + esc(m.name) + (L.exemptOn(S.idx, m.id, S.rec.date) ? '<span class="ex-tag">免除</span>' : '') + '</b><small>' + (m.grade ? esc(m.grade) : '') +
      (changed ? '・<em>未保存</em>' : row.vid ? '・動画で記録' : (row.saved && row.by ? '・記録：' + esc(nameOf(row.by)) : '')) +
      (can('admin') && row.saved && !changed && !row.vid ? '・<button class="textbtn" data-act="rec-del" data-id="' + m.id + '">取り消す</button>' : '') + '</small></div>' +
      (row.locked
        ? '<div class="rec-lock" title="' + (row.vid ? (row.m.id === me().id ? '自分の動画でついた記録です。外すときは、ほかの幹部にその日の動画を取り消してもらいます' : '動画でついた記録です。外すときは、その日の動画を開いて「取り消す」を押します') : 'ほかのマネージャーがつけた記録です') + '">' + icon(row.vid ? 'cam' : 'lock') + '<span>実施した</span></div>'
        : '<button class="rec-btn" data-act="rec-toggle" data-id="' + m.id + '" aria-pressed="' + cur + '">' + icon('check') + '<span>実施した</span></button>') +
      '</li>';
  }
  function recBarHtml() {
    const ch = recChanges();
    const vis = ch.rows;
    const on = vis.filter((r) => recCur(r)).length;
    const tg = vis.filter((r) => r.sec === 0);
    const n = ch.add.length + ch.del.length;
    return '<div class="rec-sum"><span class="s-on">' + icon('check') + '<b class="num">' + on + '</b>人</span>' +
      (tg.length ? '<span class="s-t">対象 ' + tg.filter((r) => recCur(r)).length + '/' + tg.length + '</span>' : '') + '</div>' +
      '<button class="btn primary" data-act="rec-confirm"' + (n ? '' : ' disabled') + '>' + (n ? '保存する（' + n + '件）' : '変更なし') + '</button>';
  }
  function vRecord() {
    if (!can('record') && !me() && navHint() && S.loading) return '<p class="empty">読み込んでいます…</p>'; // 開き直した直後（B-011）
    if (!can('record')) return loginAll() ? '<p class="empty">実施記録をつけられるのは、管理者とマネージャーです。<br>選手は「撮る」で動画を送ると、自動で「実施した」になります。</p>' : '<p class="empty">実施記録をつけられるのは、管理者とマネージャーです。<br><button class="btn primary" data-act="login">ログイン</button></p>';
    const d = S.data, today = d.today;
    if (!S.rec.date) S.rec.date = today;
    const date = S.rec.date;
    const menus = S.idx.menusByDate[date] || [];
    const rows = recRows();
    let h = '<div class="rec-date"><button class="ibtn" data-act="rec-day" data-v="-1" aria-label="前の日">' + icon('back') + '</button>' +
      '<label class="rec-pick"><span>' + mdw(date) + (date === today ? '<small>今日</small>' : '') + '</span><input type="date" data-act-change="rec-date" value="' + date + '" max="' + today + '" aria-label="記録する日付"></label>' +
      '<button class="ibtn" data-act="rec-day" data-v="1" aria-label="次の日"' + (date >= today ? ' disabled' : '') + '>' + icon('next') + '</button></div>';
    h += '<div class="rec-menus">' + (menus.length
      ? menus.map((w) => '<button class="mini-menu" data-act="menu-open" data-id="' + w.id + '">' + targetChip(w) + esc(w.title) + '<small>対象' + w.targets.length + '人</small></button>').join('')
      : '<span>この日のメニューはありません。自主トレの実施を記録できます。</span>') + '</div>';
    // 上は2段：絞り込み＋「その他」（1週間まとめて・取り消した記録）／並び順
    h += '<div class="fbar rec-fbar">' + filterBar(S.rec.group, 'r').replace(/^<div class="fbar">|<\/div>$/g, '') +
      '<button class="btn small rec-more" data-act="rec-more" aria-haspopup="dialog">' + icon('more') + 'その他</button></div>' +
      '<div class="fbar"><div class="seg small" role="group" aria-label="並び順">' + REC_SORTS.map((x) => '<button data-act="rec-sort" data-v="' + x[0] + '" aria-pressed="' + (S.recSort === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>';
    if (!rows.length) return h + emptyState('people', 'この日に記録できる部員がいません', '部員の在籍期間（開始日・退部日）を確認してください。');
    const secName = ['メニューの対象者', '自主トレの人', 'メニュー参加（この日は対象メニューなし）'];
    let sec = -1, shown = 0;
    rows.forEach((r) => {
      if (!recVisible(r)) return;
      if (r.sec !== sec) {
        if (sec >= 0) h += '</ul>';
        sec = r.sec;
        h += '<h2 class="rec-sec">' + secName[sec] + '<span>' + rows.filter((x) => x.sec === sec && recVisible(x)).length + '人</span></h2><ul class="rec-list">';
      }
      h += recRowHtml(r); shown++;
    });
    if (sec >= 0) h += '</ul>';
    if (!shown) h += '<p class="empty">絞り込みに合う部員がいません。</p>';
    h += '<p class="note">やった人の「実施した」を押すだけです。押していない人は「実施していない」になります（メニューの対象日だけ。翌日から集計に入ります）。もう一度押すと取り消せます。</p>' +
      '<div class="rec-bar" id="rec-bar">' + recBarHtml() + '</div>';
    return h;
  }
  // ---------- 1週間まとめて記録・修正（表） ----------
  function weekGrid() {
    const d = S.data, today = d.today, W = S.weekEd, ws = W.ws;
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => L.addDays(ws, i));
    const recOf = (id, dt) => d.records.find((x) => x[0] === id && x[1] === dt);
    const members = sortMembers(d.members.filter((m) => m.player && days.some((dt) => L.inRoster(m, dt) || recOf(m.id, dt))))
      .filter((m) => (S.rec.position ? L.hasPosition(m, S.rec.position) : S.rec.group === 'ALL' || m.group === S.rec.group));
    const n = Object.keys(W.edits).length;
    let h = '<div class="wk-nav"><button class="ibtn" data-act="week-move" data-v="-1" aria-label="前の週">' + icon('back') + '</button><b>' + mdw(ws) + '〜' + mdw(days[6]) + '</b>' +
      '<button class="ibtn" data-act="week-move" data-v="1" aria-label="次の週"' + (L.addDays(ws, 7) > today ? ' disabled' : '') + '>' + icon('next') + '</button></div>' +
      '<p class="hint">マスを押すと「実施した」⇔「なし」が切り替わります。保存するまで反映しません。' + (me().perm === 'manager' ? 'ほかの人が入れた記録（' + icon('lock') + '）は管理者だけが取り消せます。' : '') + '</p>' +
      '<div class="wk-wrap"><table class="wk"><thead><tr><th>名前</th>' + days.map((dt) => '<th class="' + (dt === today ? 'today' : '') + (dt > today ? ' fut' : '') + '"><small>' + WD[L.dow(dt)] + '</small>' + +dt.slice(8) + '</th>').join('') + '<th>計</th></tr></thead><tbody>';
    members.forEach((m) => {
      let total = 0;
      h += '<tr><th><b>' + esc(m.name) + '</b><small>' + esc(m.position || m.group || '') + '</small></th>';
      days.forEach((dt) => {
        const r = recOf(m.id, dt), saved = !!(r && +r[2] === 1), k = m.id + '|' + dt;
        const cur = W.edits[k] !== undefined ? W.edits[k] : saved;
        if (cur) total++;
        const off = dt > today || (!r && !L.inRoster(m, dt));
        const vid = saved && liveClip(m.id, dt); // 動画でついた「実施した」は、動画を取り消して外す
        const locked = vid || (saved && me().perm === 'manager' && r[5] !== me().id);
        const ex = L.exemptOn(S.idx, m.id, dt);
        h += '<td>' + (off ? '<span class="wk-off"></span>' : locked ? '<span class="wk-c on locked" title="' + (vid ? '動画でついた記録' : 'ほかの人の記録') + '">' + icon(vid ? 'cam' : 'lock') + '</span>'
          : '<button class="wk-c' + (cur ? ' on' : '') + (cur !== saved ? ' changed' : '') + (ex ? ' ex' : '') + '" data-act="week-cell" data-k="' + esc(k) + '" aria-pressed="' + cur + '" aria-label="' + esc(m.name) + ' ' + mdw(dt) + (ex ? '（免除）' : '') + '">' + (cur ? icon('check') : ex ? '免' : '') + '</button>') + '</td>';
      });
      const nd = L.weekNeed(S.idx, m, ws, goal()).need;
      h += '<td class="wk-t' + (nd && total >= nd ? ' ok' : '') + '"><b class="num">' + total + '</b></td></tr>';
    });
    if (!members.length) h += '<tr><td colspan="9">' + emptyState('people', '表示できる部員がいません', '絞り込みを確かめてください。') + '</td></tr>';
    h += '</tbody></table></div><p class="form-err" hidden></p>' +
      '<div class="actions sticky"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" data-act="week-save"' + (n ? '' : ' disabled') + '>' + (n ? '保存する（' + n + '件）' : '変更なし') + '</button></div>';
    return h;
  }
  function openWeek(ws) {
    S.weekEd = { ws: ws, edits: {} };
    openSheet('1週間まとめて記録', '<div class="wkbox">' + weekGrid() + '</div>', { wide: true });
  }
  function refreshWeek() { const b = $('#sheet-root .wkbox'); if (b) b.innerHTML = weekGrid(); }
  /** 保存の前後で、週の目標に届いた人（紙吹雪とお知らせ用） */
  function goalHitters(beforeIdx, afterIdx, weeks) {
    const out = [];
    S.data.members.filter((m) => m.player && m.active).forEach((m) => {
      weeks.forEach((ws) => {
        const nd = L.weekNeed(afterIdx, m, ws, goal()).need;
        if (nd && L.weekCount(beforeIdx, m, ws) < nd && L.weekCount(afterIdx, m, ws) >= nd && out.indexOf(m.name) < 0) out.push(m.name);
      });
    });
    return out;
  }
  function recRefreshRow(id) {
    const row = recRows().find((r) => r.m.id === id);
    const li = $('.rec-row[data-id="' + id + '"]');
    if (row && li) li.outerHTML = recRowHtml(row);
    const bar = $('#rec-bar');
    if (bar) bar.innerHTML = recBarHtml();
  }
  function recDirty() { const c = recChanges(); return c.add.length + c.del.length > 0; }
  function recLeaveOk() {
    if (!S.rec.date || !S.idx || !can('record') || !recDirty()) return true;
    if (confirm('保存していない記録があります。保存しないで移動しますか？')) { S.rec.edits = {}; saveRecDraft(); return true; }
    return false;
  }
  // ---- 記録の下書き：押した分を端末に残す（スマホがアプリを閉じても消えない）。保存できたら消す ----
  function recDraft() {
    const d = store.get('recDraft', null), m = me();
    if (!d || !m || d.by !== m.id || !d.edits || !Object.keys(d.edits).length || Date.now() - (d.at || 0) > 7 * 86400000) return null;
    return d;
  }
  function saveRecDraft() {
    const m = me();
    if (m && S.rec.date && Object.keys(S.rec.edits).length) store.set('recDraft', { date: S.rec.date, edits: S.rec.edits, by: m.id, at: Date.now() });
    else store.del('recDraft');
  }
  function draftBanner() {
    if (!S.idx || !can('record')) return '';
    const d = recDraft();
    if (!d) return '';
    if (S.rec.date === d.date && Object.keys(S.rec.edits).length) return ''; // いま開いている
    const n = Object.keys(d.edits).length;
    return '<div class="banner warn draft" role="status">' + icon('alert') + '<span>保存していない記録があります（' + mdw(d.date) + '・' + n + '人分）</span>' +
      '<button class="btn small primary" data-act="draft-resume">続ける</button><button class="btn small" data-act="draft-drop">捨てる</button></div>';
  }
  function openRecConfirm() {
    const ch = recChanges(), date = S.rec.date;
    const tgOff = ch.rows.filter((r) => r.sec === 0 && !recCur(r));
    const li = (r) => '<li><b>' + esc(r.m.name) + '</b><span>' + esc(r.m.position || r.m.group || '') + '</span></li>';
    openSheet(mdw(date) + ' の記録を保存',
      '<div class="confirm">' +
      (ch.add.length ? '<h3>「実施した」にする（' + ch.add.length + '人）</h3><ul class="clist">' + ch.add.map(li).join('') + '</ul>' : '') +
      (ch.del.length ? '<h3>取り消す（' + ch.del.length + '人）</h3><ul class="clist">' + ch.del.map(li).join('') + '</ul>' : '') +
      (tgOff.length ? '<p class="note">メニュー対象で押していない人：' + tgOff.length + '人（' + (date < S.data.today ? 'この日は「実施していない」になります' : '明日から「実施していない」になります') + '）</p>' : '') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button class="btn" data-act="sheet-close">戻って直す</button><button class="btn primary" data-act="rec-save">この内容で保存</button></div></div>');
  }

