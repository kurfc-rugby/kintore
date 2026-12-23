  // ===== src/app/10-home.js：ホーム（表彰・応援・最近の達成・声をかけたい人・分析） =====
  // ---------- ホーム ----------
  function vHome() {
    const d = S.data, today = d.today, p = curPeriod(), pv = L.prevPeriod(S.kind, p.from);
    const cur = periodStats(d, S.idx, p.from, p.to, today, { goal: goal() });
    const isNow = today >= p.from && today <= p.to;
    // 途中の週・月は、前の期間も「同じ時点まで」で比べる（月の半ばに前の月まるごとと比べない）
    const span = Math.round((Date.parse(today) - Date.parse(p.from)) / 864e5);
    const pvTo = isNow && L.addDays(pv.from, span) < pv.to ? L.addDays(pv.from, span) : pv.to;
    const pre = periodStats(d, S.idx, pv.from, pvTo, today, { goal: goal() });
    const rk = L.rank(cur.rows, 'count');
    const ranked = rk.filter((r) => r.rank !== null);
    const prevWord = (S.kind === 'week' ? '前の週' : '前の月') + (pvTo !== pv.to ? 'の同じ時点' : '');
    const t = cur.team;
    let h = rosterDownBanner() + promoBanner() + backupErrBanner() + rateTripBanner() + pinReqBanner() + newRegBanner() + exReqBanner() + canceledBanner() + wkWaitBanner() + selfCard() + homeClips() + homeWkPR() + periodBar();
    h += '<section class="board" aria-label="部全体の状況"><svg class="board-streaks" viewBox="25 40 85 66" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#jk-streaks"/></svg>' +
      '<div class="board-main"><div class="board-k">部全体の実施回数</div>' +
      '<div class="board-v"><span class="num" data-count="' + t.done + '">' + t.done + '</span><span class="unit">回</span></div>' +
      '<div class="board-s">' + prevWord + ' ' + pre.team.done + '回 ' + delta(t.done, pre.team.done, '回') + '</div></div>' +
      '<div class="board-side">' +
      goalCell(t, p.from) +
      '</div></section>';
    // ホームは「いまの状況」だけ。くわしい分析はランキングの「分析」へ
    if (isNow) h += todayCard();
    if (S.kind === 'week') h += goalBlock(cur.rows, isNow, p);
    if (S.kind === 'week' && isNow) h += voiceBlock();
    h += '<section class="block"><div class="block-h"><h2>ランキング</h2><a class="more" href="#rank">すべて見る</a></div>';
    if (!ranked.length) h += emptyState('rank', 'この期間の記録はまだありません', can('mark') ? 'やった人の「実施した」を押すと、ここに順位が出ます。' : (loginAll() ? '動画を送ると、ここに順位が出ます。' : 'マネージャーが記録すると、ここに順位が出ます。'), can('record') ? '<div class="toolbar center"><a class="btn primary" href="#record">' + icon('check') + '記録をつける</a></div>' : '');
    else {
      const pod = podiumPeople(ranked);
      // ホームは表彰台だけ（4位から下はランキングで）。表彰台に乗せきれないときは上位3行
      if (pod.length) h += podium(pod);
      else h += '<ol class="rlist">' + ranked.slice(0, 3).map(rankRow).join('') + '</ol>';
    }
    h += '</section>';
    if (isNow) h += feedBlock();
    if (S.kind === 'month') h += awardsBlock(cur.rows, pre.rows, p, isNow);
    h += '<a class="to-stats" href="#rank" data-act="to-stats">' + icon('rank') + '<span><b>くわしい分析</b><small>FW対BK・ポジション別・達成率の分布' + (S.kind === 'month' ? '・週ごとの達成' : '') + '</small></span>' + icon('next') + '</a>';
    h += '<a class="to-stats exl-link" href="#exlist">' + icon('menu') + '<span><b>種目一覧</b><small>約970種目のフォームの動画・やり方を、部位・器具で探す</small></span>' + icon('next') + '</a>';
    return h;
  }

  // 週◯回（マスト）の達成。週間は人数、月間は「終わった週」の達成率
  function goalCell(t, pfrom) {
    // 週間・月間とも「週◯回の達成率」。％＋メーター＋内訳1行の同じ形（切り替えで高さが変わらない）
    const g = t.goalMax && t.goalMax !== t.goal ? t.goal + '〜' + t.goalMax : t.goal; // 期間の途中で目標回数が変わったら「週3〜4回」（D-007）
    let r, sub;
    if (S.kind === 'week') {
      const n = t.goalNow + t.goalClosed, ok = t.goalNowOk + t.goalHit;
      r = n ? Math.round(ok / n * 100) : null;
      const preWk = S.idx && S.idx.goalFrom && pfrom && L.weekStart(pfrom) < S.idx.goalFrom;
      sub = preWk ? '週の目標は' + mdw(S.idx.goalFrom) + 'の週から数えます' : n ? '達成 ' + ok + '/' + n + '人' + (t.goalNowEx ? '・免除' + t.goalNowEx + '人' : '') : (t.goalNowEx ? '今週は全員免除' : 'まだ対象の人がいません');
    } else {
      r = t.goalClosed ? Math.round(t.goalHit / t.goalClosed * 100) : null;
      sub = t.goalClosed ? '達成 のべ' + t.goalHit + '/' + t.goalClosed + '週' : 'まだ終わった週がありません';
    }
    return '<div class="board-cell"><div class="board-k">週' + g + '回の達成率（マスト）</div>' +
      '<div class="board-v2"><span class="num"' + (r === null ? '' : ' data-count="' + r + '"') + '>' + (r === null ? '－' : r) + '</span>' + (r === null ? '' : '<span class="unit">%</span>') + '</div>' +
      '<div class="meter" role="img" aria-label="' + (r || 0) + '%"><i style="width:' + (r || 0) + '%"></i></div>' +
      '<div class="board-s">' + sub + '</div></div>';
  }
  function goalBlock(rows, isNow, p) {
    const g = goalFor(p.from);
    const list = rows.filter((r) => r.goal.weeks.length).map((r) => Object.assign({ w: r.goal.weeks[0] }, r));
    if (!list.length) return '';
    const exempt = list.filter((r) => r.w.exempt).sort((a, b) => a.sort - b.sort);
    const miss = list.filter((r) => !r.w.exempt && !r.w.ok).sort((a, b) => (a.w.left - b.w.left) || (b.w.count - a.w.count) || (a.sort - b.sort));
    const okN = list.filter((r) => r.w.ok).length;
    let h = '<section class="block goal"><div class="block-h"><h2>週' + g + '回（マスト）' + (isNow ? 'まだの人' : '届かなかった人') + '</h2><span class="count">' + miss.length + '人</span></div>';
    if (!miss.length) h += '<p class="goal-all">' + icon('check') + '全員が週' + g + '回を達成' + (isNow ? 'しています' : 'しました') + '。</p>';
    else {
      const li = (r) => '<li><a href="#member/' + r.id + '">' + avatarOf(r.id, 'av-xs') + '<span class="goal-n">' + esc(r.name) + '</span>' +
        '<span class="goal-c"><b class="num">' + r.w.count + '</b>/' + r.w.need + '</span>' +
        '<span class="goal-s' + (isNow ? '' : ' ng') + '">' + (isNow ? 'あと' + r.w.left : '届かず') + '</span></a></li>';
      const FIRST = 8;
      h += '<ul class="goal-list">' + miss.slice(0, FIRST).map(li).join('') + '</ul>';
      if (miss.length > FIRST) h += '<details class="goal-more"><summary>ほか ' + (miss.length - FIRST) + '人を見る</summary><ul class="goal-list">' + miss.slice(FIRST).map(li).join('') + '</ul></details>';
    }
    if (exempt.length) h += '<p class="goal-ex"><b>今週は免除</b>' + exempt.map((r) => '<a href="#member/' + r.id + '">' + esc(r.name) + '</a>').join('、') + '</p>';
    if (can('record') || can('menu')) h += '<div class="share-row"><button class="btn small" data-act="goal-copy" data-from="' + p.from + '">' + icon('copy') + 'LINE用の文章をコピー</button>' +
      '<button class="btn small line" data-act="goal-line" data-from="' + p.from + '">LINEで送る</button></div>';
    return h + '</section>';
  }
  /** LINE に貼る文章（その週の「まだの人」） */
  function goalText(from) {
    const d = S.data, today = d.today, to = L.addDays(from, 6), g = goalFor(from);
    const st = periodStats(d, S.idx, from, to, today, { goal: g });
    const list = st.rows.filter((r) => r.goal.weeks.length).map((r) => Object.assign({ w: r.goal.weeks[0] }, r));
    const open = to >= today;
    const miss = list.filter((r) => !r.w.exempt && !r.w.ok);
    const okN = list.filter((r) => r.w.ok).length, n = list.filter((r) => !r.w.exempt).length;
    const sn = (r) => r.name.split(/\s+/)[0];
    const dup = {}; list.forEach((r) => { dup[sn(r)] = (dup[sn(r)] || 0) + 1; });
    const sur = (r) => (dup[sn(r)] > 1 ? r.name : sn(r)); // 同じ名字が2人以上いればフルネーム
    let t = '【筋トレ 週' + g + '回チェック】' + mdw(from) + '〜' + mdw(to) + '\n';
    t += '達成 ' + okN + '/' + n + '人' + (open ? '（' + mdw(to) + 'まで）' : '') + '\n';
    if (!miss.length) t += '\n全員達成！' + (open ? 'この調子で' : 'おつかれさま') + '\n';
    else if (open) {
      const by = {};
      miss.forEach((r) => { (by[r.w.left] = by[r.w.left] || []).push(r); });
      Object.keys(by).sort((a, b) => a - b).forEach((k) => { t += '\nあと' + k + '回：' + by[k].sort((a, b) => a.sort - b.sort).map(sur).join('、'); });
      t += '\n\n' + mdw(to) + 'までに週' + g + '回！\n' + (loginAll() ? '筋トレをしたら、アプリで「今日の1本」を撮って送ってください\n' : '');
    } else {
      t += '\nまだ：' + miss.sort((a, b) => a.sort - b.sort).map((r) => sur(r) + '(' + r.w.count + '/' + r.w.need + ')').join('、') + '\n';
    }
    return t + location.origin + location.pathname;
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (x) { ok = false; }
      ta.remove(); return ok;
    }
  }

  function todayCard() {
    const d = S.data, today = d.today;
    const ds = L.dayStatus(d, S.idx, today);
    const menus = menuOrder(S.idx.menusByDate[today] || []);
    if (!menus.length && !can('mark')) return '';
    let h = '<section class="todaycard"><div class="today-h"><h2><span>今日</span>' + mdw(today) + '</h2>' +
      (can('mark') ? '<a class="btn small primary" href="#record">' + icon('check') + '記録する</a>' : '') + '</div>';
    if (menus.length) {
      h += '<ul class="today-menus">' + menus.map((w) => '<li><button data-act="menu-open" data-id="' + w.id + '">' + targetChip(w) + '<b>' + esc(w.title) + '</b>' + menuMeTag(w) + '<span>対象' + w.targets.length + '人</span></button></li>').join('') + '</ul>';
      h += '<p class="today-s">メニュー対象者のうち <b>' + ds.targetDone + '/' + ds.targets + '人</b> が実施' + (ds.targets > ds.targetDone ? (loginAll() ? '。動画を出していない人は明日から「実施していない」になります' : '。記録のない人は明日から「実施していない」になります') : '') + '</p>';
    } else h += '<p class="today-s">今日のメニューはありません。</p>';
    if (ds.othersDone) h += '<p class="today-s">メニュー対象以外で実施 <b>' + ds.othersDone + '人</b></p>';
    return h + '</section>';
  }
  /** 自分が対象のメニューか・自分の分を先に（同じ日の中で。2.33.0：FWの人にも、いつもBKが先に出ていた） */
  const menuMine = (w) => { const id = selfId(); return !!id && (w.targets || []).indexOf(id) >= 0; };
  const menuOrder = (list) => list.map((w, i) => [w, i]).sort((a, b) => (menuMine(b[0]) - menuMine(a[0])) || (a[1] - b[1])).map((x) => x[0]);
  const menuMeTag = (w) => (menuMine(w) ? '<i class="me-tag">自分が対象</i>' : '');
  function targetChip(w) {
    if (w.positions && w.positions.length) return '<span class="chip g-' + w.group + '">' + w.positions.map(esc).join('・') + '</span>';
    return '<span class="chip g-' + w.group + '">' + MGROUP[w.group] + '</span>';
  }

  /** 表彰台に乗せる人：3位以内の人（同率はみんな）。5人をこえるときは1位の人だけ、それでも多ければ乗せない */
  function podiumPeople(ranked) {
    let top = ranked.filter((r) => r.rank !== null && r.rank <= 3);
    if (top.length > 5) top = ranked.filter((r) => r.rank === 1);
    return top.length > 5 ? [] : top;
  }
  function podium(top) {
    const tie = top.filter((r) => r.rank === 1).length > 1 || top.length > 3; // 1位が複数・4人以上のときだけ横並び
    // 同率がなければ 2位・1位・3位 の並び。同率があれば順位の順に同じ大きさで並べる
    const order = !tie && top.length === 3 ? [top[1], top[0], top[2]] : top;
    return '<ol class="podium n' + top.length + (tie ? ' tie' + (top.length > 3 ? ' many' : '') : '') + '">' + order.map((r) =>
      '<li class="pod r' + r.rank + (r.rank === 1 ? ' lead' : '') + '"><a href="#member/' + r.id + '" aria-label="' + r.rank + '位 ' + esc(r.name) + ' ' + (r.podLabel || r.done + '回') + '">' +
      '<span class="pod-j">' + jersey({ num: r.rank, suffix: '位', name: r.name.split(/\s+/)[0], shine: r.rank === 1 && top.filter((x) => x.rank === 1).length === 1 }) + avatarOf(r.id, 'av-badge') + '</span>' +
      '<span class="pod-name">' + esc(r.name) + '</span>' +
      '<span class="pod-val">' + (r.podVal || '<span class="num">' + r.done + '</span>回' + (r.rate !== null ? '<small>' + Math.round(r.rate * 100) + '%</small>' : '')) + '</span>' +
      '</a></li>').join('') + '</ol>';
  }
  const meTag = '<i class="me-tag" aria-hidden="true">自分</i><span class="sr">（自分）</span>';
  function rankRow(r) {
    const mine = r.id === selfId(); // 自分の行に色と「自分」（2.33.0）
    return '<li class="rrank' + (r.rank && r.rank <= 3 ? ' is-top' : '') + (mine ? ' is-me' : '') + '"><a href="#member/' + r.id + '">' +
      '<span class="rk">' + (r.rank === null ? '－' : r.rank + '<small>位</small>') + '</span>' +
      (iconsOn() ? '<span class="rname has-av">' + avatarOf(r.id, 'av-sm') + '<span>' : '<span class="rname">') + '<b>' + esc(r.name) + (mine ? meTag : '') + '</b><small><span class="pos-tag g-' + (r.group || 'X') + '">' + posLabel(r) + '</span>' + titleTag(r.id) + '</small></span>' + (iconsOn() ? '</span>' : '') +
      '<span class="rcount"><span class="num">' + r.done + '</span>回</span>' +
      '<span class="rrate">' + (r.rate === null ? '<span class="dash">－</span>' : '<span class="num">' + Math.round(r.rate * 100) + '</span>%') + '</span>' +
      '</a></li>';
  }

  function formationBlock(p) {
    const d = S.data;
    const ps = L.positionStats(d, S.idx, p.from, p.to, d.today, positions());
    const max = Math.max(1, ...positions().map((x) => (ps[x.code].members ? ps[x.code].done / ps[x.code].members : 0)));
    let h = '<section class="block"><div class="block-h"><h2>ポジション別</h2><span class="count">1人あたりの実施回数</span></div>' +
      '<div class="pitch" role="list">' +
      '<svg class="pitch-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
      '<rect x="1" y="1" width="98" height="98" rx="2"/><line x1="1" y1="16" x2="99" y2="16" class="dash"/><line x1="1" y1="46" x2="99" y2="46"/><line x1="1" y1="76" x2="99" y2="76" class="dash"/></svg>';
    positions().forEach((pos) => {
      const s = ps[pos.code];
      const xy = FORMATION[pos.code] || [50, 50];
      const per = s.members ? s.done / s.members : 0;
      const heat = s.members ? Math.max(0.15, per / max) : 0;
      h += '<div role="listitem" class="pnode' + (s.members ? '' : ' empty') + '" style="left:' + xy[0] + '%;top:' + xy[1] + '%;--heat:' + heat.toFixed(2) + '" aria-label="' + esc(pos.name) + ' ' + s.members + '人 実施' + s.done + '回">' +
        jersey({ num: pos.code, kind: s.members ? 'heat' : 'ghost', cls: 'pj' }) +
        '<span class="pn-num">' + pos.numbers.join('・') + '</span>' +
        '<span class="pn-val">' + (s.members ? '<b class="num">' + (Math.round(per * 10) / 10) + '</b>回<small>' + s.members + '人</small>' : '<small>0人</small>') + '</span></div>';
    });
    h += '</div>';
    const none = ps[''];
    h += '<p class="note">ジャージが濃いほど、1人あたりの実施回数が多いポジションです。' +
      (none.members ? '<br>ポジション未設定の部員が ' + none.members + '人います。' + (can('admin') ? '<a class="tap" href="#members">部員</a>の「まとめて編集」で設定できます。' : '') : '') + '</p></section>';
    return h;
  }

  // ---------- 月間の表彰（MVP・週◯回の皆勤・いちばん伸びた人） ----------
  function awardsOf(rows, preRows) {
    const top = Math.max(0, ...rows.map((r) => r.done));
    const mvp = top > 0 ? rows.filter((r) => r.done === top).sort((a, b) => a.sort - b.sort) : [];
    const perfect = rows.filter((r) => r.goal.every).sort((a, b) => (b.done - a.done) || (a.sort - b.sort));
    const prev = {};
    (preRows || []).forEach((r) => { prev[r.id] = r.done; });
    let best = 0;
    rows.forEach((r) => { if (prev[r.id] !== undefined) best = Math.max(best, r.done - prev[r.id]); });
    const up = best > 0 ? rows.filter((r) => prev[r.id] !== undefined && r.done - prev[r.id] === best).sort((a, b) => a.sort - b.sort) : [];
    return { top: top, mvp: mvp, perfect: perfect, up: up, best: best, closed: Math.max(0, ...rows.map((r) => r.goal.closed)) };
  }
  function awardsBlock(rows, preRows, p, isNow) {
    const a = awardsOf(rows, preRows), g = goalFor(p.from);
    if (!a.mvp.length && !a.perfect.length) return '';
    const names = (list) => list.map((r) => '<a href="#member/' + r.id + '">' + esc(r.name) + '</a>').join('、');
    let h = '<section class="block awards"><div class="block-h"><h2>' + ymLabel(p.from) + 'の表彰' + (isNow ? '<small>（途中）</small>' : '') + '</h2></div><ul class="award-list">';
    if (a.mvp.length) h += '<li><span class="award-k">MVP</span><span class="award-v">' + names(a.mvp) + '<small>実施 ' + a.top + '回</small></span></li>';
    if (a.perfect.length) h += '<li><span class="award-k">週' + g + '回 皆勤</span><span class="award-v">' + names(a.perfect.slice(0, 12)) + (a.perfect.length > 12 ? ' ほか' + (a.perfect.length - 12) + '人' : '') + '<small>終わった' + a.closed + '週すべて達成</small></span></li>';
    if (a.up.length) h += '<li><span class="award-k">いちばん伸びた</span><span class="award-v">' + names(a.up) + '<small>前の月より +' + a.best + '回</small></span></li>';
    h += '</ul><div class="share-row"><button class="btn small" data-act="award-copy" data-from="' + p.from + '">' + icon('copy') + 'LINE用の文章をコピー</button></div></section>';
    return h;
  }
  function monthAwards(from) {
    const d = S.data, today = d.today, p = L.monthRange(from), pv = L.prevPeriod('month', p.from);
    const cur = periodStats(d, S.idx, p.from, p.to, today, { goal: goal() });
    const pre = periodStats(d, S.idx, pv.from, pv.to, today, { goal: goal() });
    return { p: p, a: awardsOf(cur.rows, pre.rows), open: today <= p.to };
  }
  function awardText(from) {
    const x = monthAwards(from), a = x.a, g = goalFor(x.p.from);
    let t = '【筋トレ ' + ymLabel(x.p.from) + 'の表彰】' + (x.open ? '（途中）' : '') + '\n';
    if (a.mvp.length) t += '\nMVP：' + a.mvp.map((r) => r.name).join('、') + '（' + a.top + '回）';
    if (a.perfect.length) t += '\n週' + g + '回 皆勤：' + a.perfect.map((r) => r.name).join('、');
    if (a.up.length) t += '\nいちばん伸びた：' + a.up.map((r) => r.name).join('、') + '（+' + a.best + '回）';
    return t + '\n\n' + location.origin + location.pathname;
  }
  function continuityBlock(rows) {
    const g = goal();
    const list = rows.filter((r) => r.goal.weeks.length);
    if (!list.length) return '';
    list.sort((a, b) => (b.goal.hit - a.goal.hit) || (b.done - a.done) || (a.sort - b.sort));
    const closed = Math.max(...list.map((r) => r.goal.closed));
    const every = list.filter((r) => r.goal.every);
    let h = '<section class="block"><div class="block-h"><h2>週' + g + '回の達成（マスト）</h2></div>' +
      (closed ? '<p class="lead-line"><span class="num">' + every.length + '</span>人が、終わった' + closed + '週すべてで週' + g + '回を達成しています。</p>' : '<p class="lead-line small">この月はまだ終わった週がありません。</p>') + '<ul class="cont">';
    list.forEach((r) => {
      const gs = r.goal;
      h += '<li><a href="#member/' + r.id + '"><span class="cont-n">' + esc(r.name) + '</span>' +
        '<span class="cont-w" role="img" aria-label="' + gs.closed + '週のうち' + gs.hit + '週で達成">' + gs.weeks.map((w) => '<i class="' + (w.exempt ? 'ex' : w.ok ? 'on' : w.open ? 'open' : 'ng') + '" title="' + mdw(w.from) + '〜 ' + (w.exempt ? '免除' : w.count + '/' + w.need + '回') + '"></i>').join('') + '</span>' +
        '<span class="cont-v">' + gs.hit + '/' + gs.closed + '週</span></a></li>';
    });
    return h + '</ul><p class="note">月曜始まりの週ごとに、' + g + '回以上「実施した」なら ■（達成）、足りなければ赤枠、終わっていない週は点線、灰色は免除の週。月曜がその月にある週を、その月に数えます。</p></section>';
  }

  // ---------- 応援スタンプ・最近の達成・ピンチ ----------
  const STAMPS = [['clap', '👏', 'すごい'], ['fire', '🔥', '燃えてる'], ['muscle', '💪', 'ナイス筋トレ'], ['party', '🎉', 'おめでとう'], ['hundred', '💯', '完璧'],
    ['rugby', '🏉', 'ナイスラン'], ['crown', '👑', '王者'], ['star', '⭐', 'キラリ'], ['cheer', '📣', 'がんばれ']];
  const stampOf = (t, e) => (S.stampMap && S.stampMap[t + '|' + e]) || { t: t, e: e, c: {}, f: [], mine: [] };
  function stampBar(target, event, opt) {
    const x = stampOf(target, event);
    const own = PREF.self && PREF.self === target;
    const open = S.stampOpen && S.stampOpen[target + '|' + event];
    let extra = 0;
    // ふだんは押されたスタンプだけを見せる。「＋」で全部（9種類）を出す
    const btns = STAMPS.map((k) => {
      const n = x.c[k[0]] || 0, on = x.mine.indexOf(k[0]) >= 0;
      const ex = !n && !on;
      if (ex) extra++;
      return '<button class="stamp' + (on ? ' on' : '') + (n ? '' : ' zero') + (ex ? ' extra' : '') + '" data-act="stamp" data-k="' + k[0] + '" aria-pressed="' + on + '" aria-label="' + k[2] + (n ? ' ' + n : '') + '"' + (own ? ' disabled' : '') + '><span aria-hidden="true">' + k[1] + '</span>' + (n ? '<b class="num">' + n + '</b>' : '') + '</button>';
    }).join('');
    return '<div class="stamps' + (opt && opt.small ? ' small' : '') + (open ? ' open' : '') + '" data-t="' + esc(target) + '" data-e="' + esc(event) + '">' + btns +
      (extra && !own ? '<button class="stamp more' + (extra === STAMPS.length && !open ? ' first' : '') + '" data-act="stamp-more" aria-label="' + (open ? 'スタンプを閉じる' : '応援スタンプを送る') + '" aria-expanded="' + !!open + '"><span aria-hidden="true">' + (open ? '−' : '＋') + '</span>' + (extra === STAMPS.length && !open ? '<small>応援</small>' : '') + '</button>' : '') + '</div>';
  }
  function stampSum(list) {
    const c = {};
    list.forEach((x) => { Object.keys(x.c).forEach((k) => { c[k] = (c[k] || 0) + x.c[k]; }); });
    const total = Object.keys(c).reduce((a, k) => a + c[k], 0);
    return { c: c, total: total, html: STAMPS.filter((k) => c[k[0]]).map((k) => '<span class="ssum">' + k[1] + '<b class="num">' + c[k[0]] + '</b></span>').join('') };
  }
  /** その人あての応援（新しい順） */
  function cheersFor(id) {
    return (S.data.stamps || []).filter((x) => x.t === id && Object.keys(x.c).length).sort((a, b) => (a.at < b.at ? 1 : -1));
  }
  function eventLabel(e) {
    const k = e.split(':');
    if (k[0] === 'g') return mdw(k[1]) + 'の週 週' + goalFor(k[1]) + '回達成';
    if (k[0] === 'c') return '通算' + k[1] + '回';
    if (k[0] === 'f') return '初めての記録';
    if (k[0] === 'v') return mdw(k[1]) + 'の週のMVP';
    if (k[0] === 'b') { const b = L.badgeList(goal()).find((x) => x.key === k[1]); return '称号「' + (b ? b.name : k[1]) + '」'; }
    return '';
  }
  function fromNames(list) {
    const ids = [];
    list.forEach((x) => (x.f || []).forEach((id) => { if (ids.indexOf(id) < 0) ids.push(id); }));
    const names = ids.map(nameOf).filter(Boolean);
    return names.length ? names.slice(0, 3).map(esc).join('、') + (names.length > 3 ? 'ほか' : '') + ' から' : '';
  }

  /** 「わたし」：設定で自分の名前を選んだ人だけに出す */
  function selfCard() {
    const m = PREF.self && memberById(PREF.self);
    if (!m || !m.player || !m.active) return '';
    const today = S.data.today, ws = L.weekStart(today), g = goal();
    const c = L.weekCount(S.idx, m, ws), nd = L.weekNeed(S.idx, m, ws, g);
    const streak = L.streakWeeks(S.idx, m, today, S.data.range.from, g);
    const recent = cheersFor(m.id).filter((x) => x.at.slice(0, 10) >= L.addDays(today, -14));
    const sum = stampSum(recent);
    const hit = nd.need && c >= nd.need;
    // 連続は「いまいくつか」と分かる書き方に（未達のときの数は先週までの連続：C-004）
    const state = (nd.extra ? '今週' + c + '回（動画の特例）' : nd.pre ? '週の目標は' + mdw(S.idx.goalFrom) + 'の週から' : nd.need === 0 ? '今週は免除' : hit ? '今週の週' + nd.need + '回を達成' : '今週はあと' + (nd.need - c) + '回で達成') +
      (streak ? (hit ? '・' : '・いま') + streak + '週連続中' : '');
    if (hit && !store.get('cele:' + m.id + ':' + ws, 0)) S.celebrate = { key: 'cele:' + m.id + ':' + ws, text: '今週の週' + nd.need + '回を達成しました' };
    const ms = milestoneOf(m);
    if (ms && !store.get('cele:' + m.id + ':' + ms.key, 0)) S.celebrate = { key: 'cele:' + m.id + ':' + ms.key, text: '通算' + ms.n + '回になりました' };
    return '<a class="selfcard' + (ms ? ' mile' : '') + '" href="#member/' + m.id + '"><span class="self-j">' + jersey({ num: c, name: m.name.split(/\s+/)[0] }) + '</span>' +
      '<span class="self-t"><small>わたし</small>' + avatar(m, 'av-xs') + '<b>' + esc(m.name) + '</b>' + titleTag(m.id) + (ms ? '<span class="self-m">通算<b class="num">' + ms.n + '</b>回 達成！</span>' : '') +
      '<span class="self-s' + (hit ? ' ok' : '') + '">' + state + '</span>' +
      '<span class="self-p">' + vsLastWeek(c, lastWeekSoFar(m, today)) + '</span>' +
      (sum.total ? '<span class="self-c">' + fromNames(recent) + '応援が届いています ' + sum.html + '</span>' : '') + '</span>' + icon('next') + '</a>';
  }
  /** 最近7日に通算の節目（10・30・50・100回…）を迎えたか。迎えた日と回数 */
  function milestoneOf(m) {
    const lf = S.data.life && S.data.life[m.id];
    if (!lf) return null;
    const ds = L.doneDates(S.idx, m.id), before = lf[0] - ds.length, since = L.addDays(S.data.today, -7);
    let hit = null;
    ds.forEach((d, i) => { const n = before + i + 1; if (d >= since && L.TOTAL_MARKS.indexOf(n) >= 0) hit = { n: n, date: d, key: 'c:' + n }; });
    return hit;
  }
  function pinchBlock() {
    const list = pinchList(S.data, S.idx, S.data.today, goal(), S.data.range.from);
    if (!list.length) return '';
    const g = goal();
    return '<div class="pinch"><h3 class="sub3">連続記録がピンチ<small>' + list.length + '人</small></h3>' +
      '<ul class="pinch-list">' + list.map((r) => '<li class="' + (r.slack <= 0 ? 'hot' : r.slack <= 1 ? 'warm' : '') + '"><a href="#member/' + r.id + '">' +
        '<span class="pinch-n">' + esc(r.name) + '<small>' + r.streak + '週連続中</small></span>' +
        '<span class="pinch-v">あと<b class="num">' + r.left + '</b>回<small>' + (r.slack < 0 ? '今週は届かない' : '残り' + r.daysLeft + '日') + '</small></span></a></li>').join('') + '</ul></div>';
  }
  function feedBlock() {
    const ev = feedEvents(S.data, S.idx, S.data.today, goal(), S.data.life || {}, 10);
    if (!ev.length) return '';
    const FIRST = 4;
    const li = (e) => {
      const what = e.kind === 'goal' ? '週' + (e.goal || goal()) + '回を達成' + (e.streak >= 2 ? '<em>' + e.streak + '週連続</em>' : '')
        : e.kind === 'total' ? '通算<em>' + e.n + '回</em>' : '初めての記録';
      return '<li class="feed-i' + (e.mark || e.kind !== 'goal' ? ' big' : '') + '"><div class="feed-h"><a href="#member/' + e.id + '"><b>' + esc(e.name) + '</b></a><span>' + what + '</span><time>' + mdw(e.date) + '</time></div>' + stampBar(e.id, e.key, { small: true }) + '</li>';
    };
    let h = '<section class="block feed"><div class="block-h"><h2>最近の達成</h2><span class="count">10日間</span></div><ul class="feed-list">' + ev.slice(0, FIRST).map(li).join('') + '</ul>';
    if (ev.length > FIRST) h += '<details class="goal-more"><summary>ほか ' + (ev.length - FIRST) + '件を見る</summary><ul class="feed-list">' + ev.slice(FIRST).map(li).join('') + '</ul></details>';
    return h + '</section>';
  }
  // ---------- v2.9：MVP・FW対BK・落ちてきている人・分布・先週との比べ ----------
  /** 声をかけたい人：連続がピンチ（みんな）と、落ちてきている人（幹部だけ）をひとつに */
  function voiceBlock() {
    const pin = pinchBlock(), slip = slipBlock();
    if (!pin && !slip) return '';
    return '<section class="block voice"><div class="block-h"><h2>声をかけたい人</h2></div>' + pin + slip + '</section>';
  }
  /** FW対BK：1人あたりの実施回数で比べる（週の目標の達成率も添える） */
  function versusBlock(p) {
    const d = S.data;
    const side = (g) => {
      const st = periodStats(d, S.idx, p.from, p.to, d.today, { goal: goal(), group: g });
      const t = st.team, n = st.rows.length;
      const ach = S.kind === 'week' ? (t.goalNow + t.goalClosed ? (t.goalNowOk + t.goalHit) / (t.goalNow + t.goalClosed) : null) : (t.goalClosed ? t.goalHit / t.goalClosed : null);
      return { g: g, n: n, done: t.done, per: n ? t.done / n : 0, ach: ach };
    };
    const fw = side('FW'), bk = side('BK');
    if (!fw.n || !bk.n) return '';
    const sum = fw.per + bk.per, share = sum ? fw.per / sum : 0.5;
    const lead = Math.abs(fw.per - bk.per) < 0.05 ? '' : fw.per > bk.per ? 'FW' : 'BK';
    const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
    const col = (x) => '<div class="vs-side vs-' + x.g + (lead === x.g ? ' win' : '') + '"><span class="vs-g">' + x.g + '</span><span class="vs-v"><b class="num">' + f1(x.per) + '</b>回<small>1人あたり</small></span>' +
      '<span class="vs-s">' + x.n + '人・計' + x.done + '回' + (x.ach === null ? '' : '・達成' + Math.round(x.ach * 100) + '%') + '</span></div>';
    return '<section class="block versus"><div class="block-h"><h2>FW対BK</h2><span class="count">' + (lead ? lead + 'がリード' : '互角') + '</span></div>' +
      '<div class="vs">' + col(fw) + '<span class="vs-x" aria-hidden="true">VS</span>' + col(bk) + '</div>' +
      '<div class="vs-bar" role="img" aria-label="1人あたりの実施回数 FW ' + f1(fw.per) + '回・BK ' + f1(bk.per) + '回"><i style="width:' + (share * 100).toFixed(1) + '%"></i></div>' +
      '<p class="note">人数が違うので、1人あたりの実施回数で比べます。達成は週' + goal() + '回（マスト）を達成した割合です。</p></section>';
  }
  /** 落ちてきている人（幹部だけ）：終わった直近2週とも週の目標に届かなかった人 */
  /** 部で最初に「実施した」が記録された日（通算の最初の日の中でいちばん前） */
  function teamStart() {
    let st = '';
    Object.keys(S.data.life || {}).forEach((k) => { const f = S.data.life[k][1]; if (f && (!st || f < st)) st = f; });
    (S.data.records || []).forEach((r) => { if (+r[2] === 1 && (!st || r[1] < st)) st = r[1]; });
    return st;
  }
  function slipBlock() {
    if (!can('record') && !can('menu')) return '';
    const list = slipList(S.data, S.idx, S.data.today, goal(), teamStart());
    if (!list.length) return '';
    const FIRST = 6;
    const li = (r) => '<li><a href="#member/' + r.id + '"><span class="slip-n">' + esc(r.name) + '<small>先週' + r.weeks[1].count + '回・先々週' + r.weeks[0].count + '回・' +
      (r.last ? '最後の実施 ' + mdw(r.last) : 'まだ記録なし') + '</small></span>' + icon('next') + '</a></li>';
    return '<div class="slip"><h3 class="sub3">ペースが落ちている人<small>' + list.length + '人・幹部だけに表示</small></h3>' +
      '<ul class="slip-list">' + list.slice(0, FIRST).map(li).join('') + '</ul>' +
      (list.length > FIRST ? '<details class="goal-more"><summary>ほか ' + (list.length - FIRST) + '人を見る</summary><ul class="slip-list">' + list.slice(FIRST).map(li).join('') + '</ul></details>' : '') +
      '</div>';
  }
  /** 達成率の分布：週は「回数÷必要な回数」、月は「達成した週÷終わった週」で、何人がどのくらいか */
  function spreadBlock(rows) {
    const B = [['0%', (x) => x === 0], ['1〜49%', (x) => x > 0 && x < 0.5], ['50〜99%', (x) => x >= 0.5 && x < 1], ['100%', (x) => x >= 1]];
    const vals = [];
    rows.forEach((r) => {
      const gs = r.goal;
      if (!gs || !gs.weeks.length) return;
      if (S.kind === 'week') { const w = gs.weeks[0]; if (!w.exempt) vals.push(Math.min(1, w.count / w.need)); }
      else if (gs.closed) vals.push(gs.hit / gs.closed);
    });
    if (vals.length < 2) return '';
    const cnt = B.map((b) => vals.filter(b[1]).length), max = Math.max(...cnt, 1);
    return '<section class="block"><div class="block-h"><h2>達成率の分布</h2><span class="count">' + vals.length + '人</span></div>' +
      '<ul class="spread">' + B.map((b, i) => '<li class="sp-' + i + '"><span class="sp-k">' + b[0] + '</span><span class="sp-bar"><i style="width:' + (cnt[i] / max * 100).toFixed(1) + '%"></i></span><span class="sp-v"><b class="num">' + cnt[i] + '</b>人</span></li>').join('') + '</ul>' +
      '<p class="note">' + (S.kind === 'week' ? 'この週の「実施回数 ÷ 必要な回数（週' + goal() + '回。免除の日があれば減る）」' : 'この月の「週' + goal() + '回を達成した週 ÷ 終わった週」') + 'で分けています。免除の人は入りません。</p></section>';
  }
  /** 先週の同じ曜日までの回数（比べる用） */
  function lastWeekSoFar(m, today) {
    const ws = L.weekStart(today), off = (L.dow(today) + 6) % 7, pw = L.addDays(ws, -7);
    let n = 0;
    for (let i = 0; i <= off; i++) { const r = L.getRec(S.idx, m.id, L.addDays(pw, i)); if (r && r.s === 1) n++; }
    return n;
  }
  function vsLastWeek(cur, prev) {
    const d = cur - prev;
    return '前の週の同じ時点 ' + prev + '回' + '<span class="nw">' + (d > 0 ? '（<b class="up">▲' + d + '回</b>）' : d < 0 ? '（<b class="down">▼' + -d + '回</b>）' : '（±0回）') + '</span>'; // 狭い画面でも「▲2／回）」と割れない（B-006）
  }

  function pinReqBanner() {
    const list = can('admin') ? (S.data.pinRequests || []) : [];
    if (!list.length) return '';
    return '<a class="banner warn" href="#settings">' + icon('lock') + '<span>暗証番号の再発行の依頼が <b>' + list.length + '件</b>（' + list.map((x) => esc(x.name)).join('、') + '）</span>' + icon('next') + '</a>';
  }

  /** 管理者：会計アプリの名簿が読めず、最後に読めた控えで動いているとき（F-026） */
  function rosterDownBanner() {
    const d = can('admin') ? S.data.rosterDown : null;
    if (!d) return '';
    const at = String(d.at || '');
    return '<div class="banner warn draft rosterdown" role="alert">' + icon('alert') + '<span>会計アプリの名簿が読めません' +
      '<small>' + (at ? mdw(at.slice(0, 10)) + ' ' + at.slice(11, 16) + ' に読めた名簿で動いています（部員はそのまま使えます）。' : '') +
      '会計アプリの部員シートの見出し（名前・学年など）や共有を確かめてください。読めるようになると、このお知らせは自動で消えます。</small>' +
      (d.msg ? '<small class="rd-msg">' + esc(d.msg) + '</small>' : '') + '</span></div>';
  }
  /** 管理者：進級が途中で止まったまま（A-014）。続きを進めるか、やめるまで出す */
  function promoBanner() {
    const p = can('admin') ? S.data.promoPending : null;
    if (!p) return '';
    return '<div class="banner warn draft rosterdown" role="alert">' + icon('alert') + '<span>進級が途中で止まっています' +
      '<small>' + p.done + '人まで済み・残り ' + (p.total - p.done) + '人。「進級を開く」から、続きを進めるか、やめるかを選んでください。</small></span>' +
      '<button type="button" class="btn small primary" data-act="promote-open">進級を開く</button></div>';
  }
  /** 管理者：毎週のバックアップが取れなかったとき（F-014）。次に取れたら自動で消える */
  function backupErrBanner() {
    const d = can('admin') ? S.data.backupErr : null;
    if (!d) return '';
    const at = String(d.at || '');
    return '<div class="banner warn draft rosterdown" role="alert">' + icon('alert') + '<span>毎週のバックアップが取れませんでした' +
      '<small>' + (at ? mdw(at.slice(0, 10)) + ' ' + at.slice(11, 16) + ' ' : '') + esc(d.msg || '') + '。次に取れると、このお知らせは消えます。続くようなら知らせてください。</small></span></div>';
  }
  /** 管理者：今日、呼び出しが多すぎて一部を断ったとき（E-010） */
  function rateTripBanner() {
    const d = can('admin') ? S.data.rateTrip : null;
    if (!d) return '';
    return '<div class="banner warn draft rosterdown" role="status">' + icon('alert') + '<span>今日 ' + esc(String(d.at || '').slice(11, 16)) + ' ごろ、呼び出しが多すぎたため一部を断りました' +
      '<small>Google の1日の上限を使い切らないための仕組みです。だれかが機械で大量に呼んでいる（いたずら）可能性があります。何度も出るようなら知らせてください。</small></span></div>';
  }
  /** 管理者：新しい登録（だれでも自分で登録できるので、本人か確かめてもらう。E-001） */
  function newRegBanner() {
    const list = can('admin') && loginAll() ? (S.data.newRegs || []) : [];
    if (!list.length) return '';
    const staff = list.some((x) => x.perm !== 'member');
    const when = (at) => { const d = String(at).slice(0, 10); return mdw(d) + ' ' + String(at).slice(11, 16); };
    return '<div class="banner warn draft newregs' + (staff ? ' staff' : '') + '" role="status">' + icon('alert') +
      '<span>新しい登録が <b>' + list.length + '人</b>' +
      '<small class="nr-list">' + list.map((x) => (x.perm !== 'member' ? '<b class="nr-staff">' : '<span>') + esc(x.name) + '（' + (x.perm !== 'member' ? esc(PERM[x.perm] || '') + '・' : '') + when(x.at) + (x.dev ? '・' + esc(x.dev) : '') + '）' + (x.perm !== 'member' ? '</b>' : '</span>')).join('、') + '</small>' +
      '<small>本人の登録でなければ「部員の登録」から消してください。</small></span>' +
      '<button type="button" class="btn small" data-act="regs-open">部員の登録を開く</button><button type="button" class="btn small primary" data-act="regs-ack" data-upto="' + (+list[list.length - 1].n || 0) + '">確認した</button></div>';
  }

