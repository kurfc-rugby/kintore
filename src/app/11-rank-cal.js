  // ===== src/app/11-rank-cal.js：ランキング・カレンダー =====
  // ---------- ランキング ----------
  function vRank() {
    const d = S.data, p = curPeriod();
    const tab = S.rankTab || 'list';
    const tabs = '<div class="fbar"><div class="seg wide3" role="group" aria-label="表示">' +
      [['list', '順位'], ['max', 'マックス'], ['stats', '分析']].map((x) => '<button data-act="rank-tab" data-v="' + x[0] + '" aria-pressed="' + (tab === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>';
    if (tab === 'max') return tabs + vRankMax(); // 2.30.0：マックス測定のランキング（期間に関係なく、一人一人のベスト）
    let h = tabs + periodBar(); // 2.31.1：切り替えはどの表示でもいちばん上（マックスのときだけ上にずれないように：B-009）
    if (tab === 'stats') return h + rankStats(p);
    const cur = periodStats(d, S.idx, p.from, p.to, d.today, filterOpt());
    const rk = L.rank(cur.rows, S.sort);
    h += filterBar(S.group, 'f');
    if (!rk.length) return h + emptyState('people', '表示できる部員がいません', S.group !== 'ALL' || S.position ? '絞り込みを「全体」に戻してみてください。' : '');
    const ranked = rk.filter((r) => r.rank !== null), top = podiumPeople(ranked);
    h += '<section class="block">';
    if (top.length) h += podium(top);
    else if (ranked.length) h += '<p class="pod-skip">' + icon('crown') + '1位が ' + ranked.filter((r) => r.rank === 1).length + '人 並んでいます（同じ順位なので表彰台は省きます）</p>';
    // 並び順は表の見出しを押して変える（▼が今の並び順）
    const sh = (k, label, sub) => '<button class="rsort' + (S.sort === k ? ' on' : '') + '" data-act="sort" data-v="' + k + '" aria-pressed="' + (S.sort === k) + '" aria-label="' + label + 'の順に並べる">' + label + (S.sort === k ? '<i aria-hidden="true">▼</i>' : '') + (sub ? '<small>' + sub + '</small>' : '') + '</button>';
    h += '<div class="rhead"><span>順位</span><span>名前</span>' + sh('count', '実施回数') + sh('rate', '実施率') + '</div>' +
      '<ol class="rlist full">' + rk.map(rankRow).join('') + '</ol></section>';
    return h;
  }
  /** ランキングの「分析」：FW対BK・ポジション別・達成率の分布・週ごとの達成（月間）・集計のルール */
  function rankStats(p) {
    const d = S.data;
    const all = periodStats(d, S.idx, p.from, p.to, d.today, { goal: goal() });
    let h = versusBlock(p) + formationBlock(p) + spreadBlock(all.rows);
    if (S.kind === 'month') h += continuityBlock(all.rows);
    h += '<details class="rules"><summary><h3>集計のルール</h3></summary><ul>' +
      '<li><b>実施回数</b>：' + (loginAll() ? '動画を送った日（動画を送れなかった日に管理者がつけた分も入ります）' : 'マネージャーが「実施した」と記録した日数') + '。全員が同じ条件です。</li>' +
      '<li><b>実施率</b>：「メニュー参加」の人だけ。実施した対象日 ÷ 対象日。対象日に記録がなければ、翌日から「実施していない」になります（今日の分は、実施したときだけ数えます）。</li>' +
      '<li>自主トレの人は実施率を出さず「－」。実施回数で比べます。</li>' +
      '<li>回数（または実施率）が同じ人は<b>同じ順位</b>です。実施率が同じときの並びは、実施回数の多い人が先。表彰台にも同じ順位で並びます。</li>' +
      '<li>ポジションで絞ると、メインかサブがそのポジションの人が入ります。</li>' +
      '<li><b>週' + goal() + '回以上がマスト</b>：月曜〜日曜の週ごとに' + goal() + '回以上「実施した」で達成。週間ではその週の達成、月間では終わった週のうち達成した週の数を出します。</li>' +
      '<li>週は月曜〜日曜、月は1日〜月末（日本時間）。</li></ul></details>';
    return h;
  }

  // ---------- カレンダー ----------
  const CELL = {
    done: ['○', '実施した'], not: ['×', '実施していない'], today: ['・', '今日の対象（記録待ち）'],
    planned: ['・', '予定'], none: ['', '予定なし'], out: ['', '在籍期間外'], ex: ['免', '免除（けが・オフなど）'],
    pre: ['○', '集計を始める前の記録（数えない）']
  };
  const cellOf = (k) => (k === 'today' && loginAll() ? ['・', '今日の対象（動画待ち）'] : CELL[k]); // 全員ログイン版は、動画を送ると「実施した」
  function cellHtml(state) {
    const c = cellOf(state);
    return '<span class="cell s-' + state + '" title="' + c[1] + '"><span aria-hidden="true">' + c[0] + '</span><span class="sr">' + c[1] + '</span></span>';
  }
  function legend() {
    return '<ul class="legend">' + ['done', 'not', 'today', 'planned', 'ex', 'none'].concat(S.idx && S.idx.from ? ['pre'] : []).map((k) => '<li>' + cellHtml(k) + cellOf(k)[1] + '</li>').join('') + '</ul>';
  }
  function sortMembers(list) {
    const ord = {};
    positions().forEach((p, i) => { ord[p.code] = i; });
    // 2.30.2：退部した人（在籍が外れた人）は、現役の人より下にまとめる
    return list.slice().sort((a, b) => ((a.active === false) - (b.active === false)) || ((a.group === 'BK') - (b.group === 'BK')) || ((ord[a.position] ?? 99) - (ord[b.position] ?? 99)) || (a.sort - b.sort) || (a.name < b.name ? -1 : 1));
  }
  function vCal() {
    const d = S.data, p = curPeriod(), today = d.today;
    const dates = L.dateList(p.from, p.to);
    const opt = filterOpt();
    const members = sortMembers(d.members.filter((m) => L.inRosterRange(m, p.from, p.to) && (!opt.position ? (opt.group === 'ALL' || m.group === opt.group) : L.hasPosition(m, opt.position))));
    let h = periodBar() + filterBar(S.group, 'f');
    if (!members.length) return h + '<p class="empty">表示できる部員がいません。</p>';
    h += '<div class="matrix-wrap ' + S.kind + '"><table class="matrix"><thead><tr><th class="mname">名前</th>';
    dates.forEach((dt) => {
      const w = L.dow(dt), hasMenu = !!(S.idx.menusByDate[dt] || []).length;
      h += '<th class="' + (dt === today ? 'today ' : '') + (w === 0 ? 'sun ' : w === 6 ? 'sat ' : '') + (hasMenu ? 'has-menu' : '') + '"><span class="dn">' + +dt.slice(8, 10) + '</span><span class="dw">' + WD[w] + '</span></th>';
    });
    h += '<th class="msum">回</th></tr></thead><tbody>';
    members.forEach((m) => {
      let n = 0;
      h += '<tr' + (m.id === selfId() ? ' class="is-me"' : '') + '><th class="mname"><a href="#member/' + m.id + '"><span class="pos-tag g-' + (m.group || 'X') + '">' + esc(m.position || m.group || '－') + '</span>' + esc(m.name) + (m.id === selfId() ? '<span class="sr">（自分）</span>' : '') + '</a></th>';
      dates.forEach((dt) => {
        const st = L.cellState(S.idx, m, dt, today);
        if (st === 'done') n++;
        h += '<td class="' + (dt === today ? 'today' : '') + '">' + cellHtml(st) + '</td>';
      });
      h += '<td class="msum"><span class="num">' + n + '</span></td></tr>';
    });
    return h + '</tbody></table></div>' + legend() +
      '<p class="note">日付の下に線がある日は、メニューがある日です。名前を押すと、その人のカレンダーと履歴を見られます。</p>';
  }

