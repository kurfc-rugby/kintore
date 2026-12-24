  // ===== src/app/19-max.js：マックス測定（2.30.0） =====
  // 入れる・直す・消すのは本人と幹部。数値とランキングはログインした人みんなが見られる。メモは本人と幹部だけ
  // S.data.maxes の1行：[id, 部員ID, 測定日, ベンチプレス, スクワット, デッドリフト, メモ, 記録者ID]
  const MAX_K = [['bp', 'ベンチプレス', 3], ['sq', 'スクワット', 4], ['dl', 'デッドリフト', 5]];
  const maxCanEdit = (mid) => { const m = me(); return !!m && m.perm !== 'guest' && (m.id === mid || can('anyStaff')); };
  function maxOf(id) { return (S.data.maxes || []).filter((x) => x[1] === id).sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)); }
  /** 一人一人の種目ごとのベスト（いちばん重い記録。同じ重さなら早い日）→ { bp:{v,d}, sq, dl, total } */
  function maxBests(list) {
    const b = {};
    MAX_K.forEach((k) => {
      list.forEach((x) => { const v = x[k[2]]; if (v !== null && v !== undefined && (!b[k[0]] || v > b[k[0]].v)) b[k[0]] = { v: v, d: x[2] }; });
    });
    if (MAX_K.every((k) => b[k[0]])) b.total = { v: Math.round(MAX_K.reduce((a, k) => a + b[k[0]].v, 0) * 10) / 10, d: MAX_K.map((k) => b[k[0]].d).sort().pop() };
    return b;
  }
  const maxKg = (v) => (Math.round(v * 10) / 10).toLocaleString('ja-JP', { maximumFractionDigits: 1 });
  // ---------- 部員のページ（「MAX・体重」のタブ） ----------
  function maxBlock(m) {
    const list = maxOf(m.id), edit = maxCanEdit(m.id);
    if (!list.length && !edit) return '';
    let h = '<section class="block maxb"><div class="block-h"><h2>マックス</h2>' + (edit ? '<span class="bh-a"><button class="btn small" data-act="max-new" data-id="' + m.id + '">' + icon('plus') + '入れる</button></span>' : '') + '</div>';
    if (!list.length) return h + '<p class="empty small">まだ記録がありません。測ったら「入れる」から入れてください。</p></section>';
    const b = maxBests(list);
    h += '<div class="bnow">' + MAX_K.concat([['total', '合計']]).map((k) => {
      const x = b[k[0]];
      return '<div class="bv"><span class="best-k">' + k[1] + '</span><span class="best-v">' + (x ? '<b class="num">' + maxKg(x.v) + '</b>kg' : '<span class="dash">－</span>') + '</span>' +
        (x && k[0] !== 'total' ? '<small>' + md(x.d) + '</small>' : '') + '</div>';
    }).join('') + '</div><p class="note is-top">種目ごとのいちばん重い記録です。合計は3種目のベストを足した数（3種目そろったときだけ）。</p>';
    h += '<details class="goal-more"' + (list.length <= 3 ? ' open' : '') + '><summary>これまでの測定（' + list.length + '回）</summary><ul class="blist">' + list.slice().reverse().map((x) =>
      '<li><span class="ex-d">' + x[2].replace(/-/g, '/') + '</span><span>' + MAX_K.map((k) => (x[k[2]] === null ? '' : k[1] + ' ' + maxKg(x[k[2]]) + 'kg')).filter(Boolean).join('・') + (x[6] ? '<small>' + esc(x[6]) + '</small>' : '') + '</span>' +
      (edit ? '<span class="mx-a"><button class="textbtn" data-act="max-edit" data-id="' + esc(x[0]) + '">直す</button><button class="textbtn" data-act="max-del" data-id="' + esc(x[0]) + '">消す</button></span>' : '') + '</li>').join('') + '</ul></details>';
    return h + '</section>';
  }
  const maxOn = (memberId, date) => (S.data.maxes || []).find((r) => r[1] === memberId && r[2] === date) || null;
  /** その日の記録の値を入れる（無ければ空）。記録があるときは「直す」として保存する（空にした種目は消える） */
  function maxFill(f, memberId, date) {
    const x = maxOn(memberId, date);
    MAX_K.forEach((k) => { f[k[0]].value = x && x[k[2]] !== null && x[k[2]] !== undefined ? x[k[2]] : ''; });
    f.note.value = x ? x[6] || '' : '';
    f.replace.value = x ? '1' : '';
  }
  function openMax(memberId, id) {
    // その日の記録がもうあれば、その値を出して「直す」形で開く（日付を変えたら、その日の値に入れかえる：A-004）
    const m = memberById(memberId), x = id ? (S.data.maxes || []).find((r) => r[0] === id) : maxOn(memberId, S.data.today);
    const v = (i) => (x && x[i] !== null && x[i] !== undefined ? x[i] : '');
    openSheet('マックス（' + m.name + '）',
      '<form data-form="max1" class="form"><input type="hidden" name="memberId" value="' + esc(memberId) + '"><input type="hidden" name="replace" value="' + (x ? '1' : '') + '">' +
      '<label>測定日<input type="date" name="date" value="' + (x ? x[2] : S.data.today) + '" max="' + S.data.today + '" required data-act-change="max-date"></label>' +
      MAX_K.map((k) => '<label>' + k[1] + '<span class="opt">kg・測った種目だけ</span><input type="text" inputmode="decimal" name="' + k[0] + '" value="' + v(k[2]) + '" autocomplete="off" aria-label="' + k[1] + '（kg）"></label>').join('') +
      '<label>メモ<span class="opt">任意・本人と幹部だけに見える</span><input type="text" name="note" maxlength="100" value="' + esc(x ? x[6] || '' : '') + '" placeholder="例：ベルトあり"></label>' +
      '<p class="hint">数値とランキングは部員みんなが見られます。その日の記録があるときは、今の値を出しています。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  /** 幹部：測定の日に、全員分をまとめて入れる */
  /** まとめて入れる表に、その日にもう入っている値を入れておく（data-orig に元の値。変えた人の分だけ送る：A-004） */
  function maxBulkFill(f) {
    const date = f.date.value;
    $$('.bulk-r', f).forEach((el) => {
      const x = maxOn(el.dataset.id, date);
      MAX_K.forEach((k) => { const inp = f[k[0] + '_' + el.dataset.id], v = x && x[k[2]] !== null && x[k[2]] !== undefined ? String(x[k[2]]) : ''; inp.value = v; inp.dataset.orig = v; inp.removeAttribute('aria-invalid'); });
    });
  }
  function openMaxBulk() {
    const list = sortMembers(S.data.members.filter((m) => m.active && m.player));
    openSheet('マックスをまとめて入れる',
      '<form data-form="maxbulk" class="form"><label>測定日<input type="date" name="date" value="' + S.data.today + '" max="' + S.data.today + '" required data-act-change="maxbulk-date"></label>' +
      '<p class="hint">測った人・測った種目だけ入れてください。その日にもう入っている値は出しています（空の欄は今の値のまま残ります。消すときは部員のページの「直す」から）。数値は部員みんなが見られます。</p>' +
      '<div class="bulk maxbk"><div class="bulk-h"><span>名前</span>' + MAX_K.map((k) => '<span>' + k[1].replace('リフト', '').replace('プレス', '') + '</span>').join('') + '</div>' +
      list.map((m) => '<div class="bulk-r" data-id="' + m.id + '"><span class="bulk-n"><b>' + esc(m.name) + '</b><small>' + esc(m.position || m.group || '') + '</small></span>' +
        MAX_K.map((k) => '<input type="text" inputmode="decimal" name="' + k[0] + '_' + m.id + '" aria-label="' + esc(m.name) + 'の' + k[1] + '（kg）" autocomplete="off" data-orig="">').join('') + '</div>').join('') +
      '</div>' +
      '<div class="actions sticky"><p class="form-err" hidden role="alert"></p><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>', { wide: true });
    const f = $('#sheet-root form[data-form="maxbulk"]');
    if (f) maxBulkFill(f);
  }
  // ---------- ランキング（「マックス」のタブ） ----------
  const MAX_EV = [['bp', 'ベンチプレス', 'ベンチ'], ['sq', 'スクワット', 'スクワット'], ['dl', 'デッドリフト', 'デッド'], ['total', '合計', '合計']]; // [鍵, 名前, ボタンの短い名前]
  /** その種目のランキング：在籍中の選手で、記録のある人だけ。同じ重さは同じ順位 */
  function maxRank(ev, grp) {
    const by = {};
    (S.data.maxes || []).forEach((x) => { (by[x[1]] || (by[x[1]] = [])).push(x); });
    const rows = S.data.members.filter((m) => m.active && m.player && by[m.id] && (grp === 'ALL' || m.group === grp)).map((m) => {
      const b = maxBests(by[m.id])[ev];
      return b ? { id: m.id, name: m.name, group: m.group, position: m.position, subs: m.subs, v: b.v, d: b.d } : null;
    }).filter(Boolean).sort((a, b) => b.v - a.v || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    rows.forEach((r, i) => { r.rank = i && rows[i - 1].v === r.v ? rows[i - 1].rank : i + 1; });
    return rows;
  }
  function vRankMax() {
    const ev = S.maxEv || 'bp', grp = S.maxGrp || 'ALL';
    let h = '<div class="fbar"><div class="seg wide3 wide4" role="group" aria-label="種目">' + MAX_EV.map((x) => '<button data-act="max-ev" data-v="' + x[0] + '" aria-pressed="' + (ev === x[0]) + '" aria-label="' + x[1] + '">' + x[2] + '</button>').join('') + '</div></div>' +
      '<div class="fbar"><div class="seg small" role="group" aria-label="グループ">' + [['ALL', '全体'], ['FW', 'FW'], ['BK', 'BK']].map((x) => '<button data-act="max-grp" data-v="' + x[0] + '" aria-pressed="' + (grp === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>';
    if (can('anyStaff')) h += '<div class="toolbar"><button class="btn" data-act="max-bulk">' + icon('plus') + 'マックスをまとめて入れる</button></div>';
    const rk = maxRank(ev, grp), evName = MAX_EV.find((x) => x[0] === ev)[1];
    if (!rk.length) return h + emptyState('people', 'まだ' + evName + 'の記録がありません', ev === 'total' ? '3種目そろった人が出ます。' : '部員のページの「MAX・体重」から入れられます。');
    const top = podiumPeople(rk).map((r) => Object.assign({}, r, { podVal: '<span class="num">' + maxKg(r.v) + '</span>kg', podLabel: maxKg(r.v) + 'kg' }));
    h += '<section class="block maxrk">';
    if (top.length) h += podium(top);
    h += '<div class="rhead"><span>順位</span><span>名前</span><span>' + MAX_EV.find((x) => x[0] === ev)[2] + '</span><span>測定日</span></div><ol class="rlist full">' + rk.map((r) =>
      '<li class="rrank' + (r.rank <= 3 ? ' is-top' : '') + (r.id === selfId() ? ' is-me' : '') + '"><a href="#member/' + r.id + '">' +
      '<span class="rk">' + r.rank + '<small>位</small></span>' +
      (iconsOn() ? '<span class="rname has-av">' + avatarOf(r.id, 'av-sm') + '<span>' : '<span class="rname">') + '<b>' + esc(r.name) + (r.id === selfId() ? meTag : '') + '</b><small><span class="pos-tag g-' + (r.group || 'X') + '">' + posLabel(r) + '</span>' + titleTag(r.id) + '</small></span>' + (iconsOn() ? '</span>' : '') +
      '<span class="rcount"><span class="num">' + maxKg(r.v) + '</span>kg</span><span class="rrate"><small>' + md(r.d) + '</small></span></a></li>').join('') + '</ol>' +
      '<p class="note">一人一人のいちばん重い記録で並べます（同じ重さは同じ順位）。合計は3種目のベストを足した数で、3種目そろった人だけ出ます。在籍中の選手だけです。</p></section>';
    return h;
  }
