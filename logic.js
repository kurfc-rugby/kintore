/*
 * KURFC 筋トレ管理アプリ — 集計ロジック（画面・サーバー・テストで共用）
 * サーバー（Apps Script）にも「logic.gs」として同じ中身を入れて使う（F-012：週の必要回数・連続・在籍の判定・日付の計算を1か所に）
 *
 * 用語
 *   実施回数   … マネージャーが「実施した」と記録した日数
 *   対象日     … FWリーダーメニューの対象になった日（同じ日に複数メニューがあっても1回）
 *   実施率     … 実施した対象日 ÷ 記録済みの対象日 × 100（未記録は分母・分子に入れない）
 *   未記録     … 対象日なのにまだ記録が無い（「実施していない」とは別）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KLogic = factory();
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this, function () { // self：ブラウザ、globalThis：Apps Script
  'use strict';

  // ---------- 日付（すべて 'YYYY-MM-DD' の文字列・Asia/Tokyo の暦日） ----------
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function ymd(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function parse(s) { var a = s.split('-'); return new Date(Date.UTC(+a[0], +a[1] - 1, +a[2])); }
  function fmt(dt) { return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()); }
  function isDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    return fmt(parse(s)) === s;
  }
  function addDays(s, n) { var d = parse(s); d.setUTCDate(d.getUTCDate() + n); return fmt(d); }
  function dow(s) { return parse(s).getUTCDay(); } // 0=日
  function weekStart(s) { var w = dow(s); return addDays(s, w === 0 ? -6 : 1 - w); } // 月曜始まり
  function weekRange(s) { var a = weekStart(s); return { from: a, to: addDays(a, 6) }; }
  function monthRange(s) {
    var y = +s.slice(0, 4), m = +s.slice(5, 7);
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: ymd(y, m, 1), to: ymd(y, m, last) };
  }
  function addMonths(s, n) {
    var y = +s.slice(0, 4), m = +s.slice(5, 7) - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return ymd(y, m + 1, 1);
  }
  // 2.31.0：1日の切り替えは朝4時（夜中0〜3時台は前の日の分。夜の筋トレが0時をまたいでも1日のまま）
  var DAY_START_H = 4;
  function todayJST(nowMs) { return fmt(new Date((nowMs == null ? Date.now() : nowMs) + (9 - DAY_START_H) * 3600 * 1000)); }
  /** 日本時間の「yyyy-MM-dd HH:mm:ss」（撮った時刻など）が、どの日の分か */
  function dayOfAt(at) {
    var d = String(at || '').slice(0, 10), h = +String(at || '').slice(11, 13);
    return isDate(d) && h < DAY_START_H ? addDays(d, -1) : d;
  }
  function dateList(from, to) { var out = []; for (var d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; }
  function prevPeriod(kind, from) {
    if (kind === 'week') { var a = addDays(from, -7); return { from: a, to: addDays(a, 6) }; }
    return monthRange(addMonths(from, -1));
  }
  function nextPeriod(kind, from) {
    if (kind === 'week') { var a = addDays(from, 7); return { from: a, to: addDays(a, 6) }; }
    return monthRange(addMonths(from, 1));
  }

  // ---------- 索引 ----------
  // state: { members:[{id,player,active,start,left,group,position,subs,mode,...}], menus:[{id,date,targets:[id]}], records:[[memberId,date,s,t,by]] }
  function buildIndex(state) {
    var rec = Object.create(null), pre = Object.create(null), tgt = Object.create(null), menusByDate = Object.create(null);
    // 集計を始める日（管理者の設定）。それより前の記録は数えない（pre に分けて、カレンダー・履歴に薄く出すだけ）
    var from = state.countFrom || '';
    (state.records || []).forEach(function (r) {
      (from && r[1] < from ? pre : rec)[r[0] + '|' + r[1]] = { s: +r[2] === 1 ? 1 : 0, t: +r[3] === 1 ? 1 : 0, by: r[4] || '' };
    });
    (state.menus || []).forEach(function (m) {
      (menusByDate[m.date] = menusByDate[m.date] || []).push(m);
      var set = (tgt[m.date] = tgt[m.date] || Object.create(null));
      (m.targets || []).forEach(function (id) { set[id] = 1; });
    });
    // 免除（怪我・テスト期間など）。memberId が 'ALL' のものは部全体のオフ期間
    var ex = Object.create(null), exAll = [];
    (state.exempts || []).forEach(function (e) {
      if (!e || !e.from || !e.to) return;
      var v = { id: e.id, from: e.from, to: e.to, reason: e.reason || '' };
      if (e.memberId === 'ALL') exAll.push(v); else (ex[e.memberId] = ex[e.memberId] || []).push(v);
    });
    var idx = { rec: rec, pre: pre, tgt: tgt, menusByDate: menusByDate, ex: ex, exAll: exAll, from: from, goalFrom: from ? firstMonday(from) : '' };
    // 記録の開始日が空の人は、週の目標を部で最初に記録した日の週から数える（使い始める前の週を「届かず」に数えない。D-001）
    var ts = teamStartOf(state);
    idx.teamStart = ts;
    (state.members || []).forEach(function (m) { if (m && !m.start) m.start0 = ts; else if (m) delete m.start0; });
    // 週の目標回数の移り変わり（古い順）。あれば、それぞれの週はその週の回数で数える
    if (state.goalHist && state.goalHist.length) {
      idx.goals = state.goalHist.filter(function (x) { return x && x.from; }).map(function (x) { return { from: x.from, goal: goalOf(x.goal) }; })
        .sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
    }
    // 読み込んだ範囲より前の週ごとの回数（サーバーが数えたもの）。to より前の週はこれを使う
    var pw = state.pastWeeks;
    if (pw && pw.from && pw.to && pw.c) idx.past = { from: pw.from, to: pw.to, c: pw.c };
    return idx;
  }
  /** その日が免除なら免除の内容（部全体のオフを先に見る）、違えば null */
  function exemptOn(idx, id, date) {
    var a = idx.exAll || [], i;
    for (i = 0; i < a.length; i++) if (date >= a[i].from && date <= a[i].to) return a[i];
    var b = (idx.ex && idx.ex[id]) || [];
    for (i = 0; i < b.length; i++) if (date >= b[i].from && date <= b[i].to) return b[i];
    return null;
  }
  /** 部で最初に記録した日（通算 life の最初の日。無ければ読み込んだ記録から）。集計を始める日より前は見ない */
  function teamStartOf(state) {
    var st = '', from = state.countFrom || '';
    var life = state.life || {};
    Object.keys(life).forEach(function (k) { var f = life[k] && life[k][1]; if (f && f >= from && (!st || f < st)) st = f; });
    (state.records || []).forEach(function (r) { if (+r[2] === 1 && r[1] >= from && (!st || r[1] < st)) st = r[1]; });
    return st;
  }
  /** その日以降で最初の月曜（その日が月曜ならその日）。週の目標は、集計を始める日のあとの最初の月曜の週から数える */
  function firstMonday(d) { return dow(d) === 1 ? d : addDays(weekStart(d), 7); }
  function getRec(idx, id, date) { return idx.rec[id + '|' + date] || null; }
  function inRoster(m, date) {
    if (!m.player) return false;
    if (m.start && date < m.start) return false;
    if (m.left && date >= m.left) return false;
    if (m.active === false && !m.left) return false;
    return true;
  }
  function inRosterRange(m, from, to) {
    if (!m.player) return false;
    if (m.start && to < m.start) return false;
    if (m.left && from >= m.left) return false;
    if (m.active === false && !m.left) return false;
    return true;
  }
  /** メイン・サブのどちらかがそのポジションか */
  function hasPosition(m, code) {
    return m.position === code || (m.subs || []).indexOf(code) >= 0;
  }
  // 記録があれば記録時点の対象フラグ、無ければ現在のメニューの対象者で判定
  function isTarget(idx, id, date) {
    var r = getRec(idx, id, date);
    if (r && r.t === 1) return true;
    return !!(idx.tgt[date] && idx.tgt[date][id]);
  }
  // マス目の状態
  //  done=実施した / not=実施していない（メニューの対象日で記録が無く、その日が過ぎた）/ today=今日の対象（記録待ち）
  //  planned=これからの対象日 / none=予定なし・記録なし / out=在籍期間外
  function cellState(idx, m, date, today) {
    if (idx.from && date < idx.from) { // 集計を始める前：記録があれば薄く「集計の前」、無ければ空
      var p = idx.pre[m.id + '|' + date];
      return p && p.s === 1 ? 'pre' : inRoster(m, date) ? 'none' : 'out';
    }
    var r = getRec(idx, m.id, date);
    if (r) return r.s === 1 ? 'done' : 'not';
    if (!inRoster(m, date)) return 'out';
    if (exemptOn(idx, m.id, date)) return 'ex';
    if (idx.tgt[date] && idx.tgt[date][m.id]) return date < today ? 'not' : date === today ? 'today' : 'planned';
    return 'none';
  }

  // ---------- 個人の集計 ----------
  //  targetDays … 集計に入れる対象日（過ぎた対象日＋今日実施した対象日）
  //  rate       … 実施した対象日 ÷ targetDays。対象日が無ければ null（自主トレの人など）
  function memberStats(idx, m, from, to, today) {
    var s = { id: m.id, done: 0, notDone: 0, targetDays: 0, doneT: 0, todayOpen: 0, rate: null, lastDone: '' };
    var end = to < today ? to : today;
    for (var d = idx.from && from < idx.from ? idx.from : from; d <= end; d = addDays(d, 1)) {
      var r = getRec(idx, m.id, d);
      var done = !!(r && r.s === 1);
      if (done) { s.done++; s.lastDone = d; }
      var tg = r ? (r.t === 1 || !!(idx.tgt[d] && idx.tgt[d][m.id])) : (inRoster(m, d) && !!(idx.tgt[d] && idx.tgt[d][m.id]));
      if (!tg) continue;
      if (!done && exemptOn(idx, m.id, d)) continue; // 免除の日は対象日に数えない
      if (d === today && !done) { s.todayOpen++; continue; }
      s.targetDays++;
      if (done) s.doneT++; else s.notDone++;
    }
    if (s.targetDays > 0) s.rate = s.doneT / s.targetDays;
    return s;
  }

  // ---------- 期間の集計 ----------
  // opt.group: 'ALL' | 'FW' | 'BK'、opt.position: 'PR' など（メイン・サブのどちらか）
  function matches(m, opt) {
    if (opt.group && opt.group !== 'ALL' && m.group !== opt.group) return false;
    if (opt.position && !hasPosition(m, opt.position)) return false;
    return true;
  }
  function periodStats(state, idx, from, to, today, opt) {
    opt = opt || {};
    var rows = [], team = { done: 0, notDone: 0, targetDays: 0, doneT: 0, rate: null, active: 0, members: 0, leaderMembers: 0, todayOpen: 0, goal: 0, goalMax: 0, goalClosed: 0, goalHit: 0, goalNow: 0, goalNowOk: 0, goalNowEx: 0 };
    // この期間に数える週（月曜がこの期間にある週）の目標回数。途中で変わっていれば goal〜goalMax（D-007：月の見出しを前の月の回数で出さない）
    for (var gw = weekStart(from) < from ? addDays(weekStart(from), 7) : weekStart(from); gw <= to; gw = addDays(gw, 7)) {
      var gg = goalAt(idx.goals, gw, opt.goal);
      if (!team.goal || gg < team.goal) team.goal = gg;
      if (gg > team.goalMax) team.goalMax = gg;
    }
    if (!team.goal) team.goal = team.goalMax = goalAt(idx.goals, weekStart(from), opt.goal);
    (state.members || []).forEach(function (m) {
      if (!inRosterRange(m, from, to)) return;
      if (!matches(m, opt)) return;
      var s = memberStats(idx, m, from, to, today);
      s.name = m.name; s.group = m.group; s.mode = m.mode; s.sort = m.sort || 0;
      s.position = m.position || ''; s.subs = m.subs || []; s.grade = m.grade || '';
      s.goal = goalSummary(idx, m, from, to, today, opt.goal);
      rows.push(s);
      team.goalClosed += s.goal.closed; team.goalHit += s.goal.hit;
      if (s.goal.now) { team.goalNow++; if (s.goal.now.ok) team.goalNowOk++; }
      if (s.goal.nowExempt) team.goalNowEx++;
      team.members++;
      if (m.mode === 'leader') team.leaderMembers++;
      team.done += s.done; team.notDone += s.notDone; team.targetDays += s.targetDays; team.doneT += s.doneT; team.todayOpen += s.todayOpen;
      if (s.done > 0) team.active++;
    });
    if (team.targetDays > 0) team.rate = team.doneT / team.targetDays;
    return { from: from, to: to, rows: rows, team: team };
  }

  /** ポジションごとの集計（メインのポジションで数える） */
  function positionStats(state, idx, from, to, today, positions) {
    var out = {};
    (positions || []).forEach(function (p) { out[p.code] = { code: p.code, group: p.group, members: 0, done: 0, doneT: 0, targetDays: 0, active: 0, rate: null }; });
    var none = { code: '', members: 0, done: 0, doneT: 0, targetDays: 0, active: 0, rate: null };
    (state.members || []).forEach(function (m) {
      if (!inRosterRange(m, from, to)) return;
      var o = out[m.position] || none;
      var s = memberStats(idx, m, from, to, today);
      o.members++; o.done += s.done; o.doneT += s.doneT; o.targetDays += s.targetDays;
      if (s.done > 0) o.active++;
    });
    Object.keys(out).concat(['']).forEach(function (k) {
      var o = k ? out[k] : none;
      if (o.targetDays > 0) o.rate = o.doneT / o.targetDays;
    });
    out[''] = none;
    return out;
  }

  function byName(a, b) { return (a.sort - b.sort) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); }
  // by: 'count' | 'rate'
  //  count … 実施回数の多い順。同数は同順位。0回は順位なし
  //  rate  … 実施率の高い順。同率なら実施回数の多い方が上。実施率を出せない人は順位なしで下に並べる
  function rank(rows, by) {
    var list = rows.slice(), out = [], i, prev = null, rk = 0;
    if (by === 'rate') {
      var has = list.filter(function (r) { return r.rate !== null; });
      var no = list.filter(function (r) { return r.rate === null; });
      has.sort(function (a, b) { return (b.rate - a.rate) || (b.done - a.done) || byName(a, b); });
      for (i = 0; i < has.length; i++) {
        if (!prev || prev.rate !== has[i].rate) rk = i + 1; // 実施率が同じなら同じ順位（並びは回数の多い人が先）
        out.push(Object.assign({ rank: rk }, has[i])); prev = has[i];
      }
      no.sort(function (a, b) { return (b.done - a.done) || byName(a, b); });
      no.forEach(function (r) { out.push(Object.assign({ rank: null }, r)); });
      return out;
    }
    list.sort(function (a, b) {
      return (b.done - a.done) || ((b.rate === null ? -1 : b.rate) - (a.rate === null ? -1 : a.rate)) || byName(a, b);
    });
    for (i = 0; i < list.length; i++) {
      if (list[i].done <= 0) { out.push(Object.assign({ rank: null }, list[i])); continue; }
      if (!prev || prev.done !== list[i].done) rk = i + 1;
      out.push(Object.assign({ rank: rk }, list[i])); prev = list[i];
    }
    return out;
  }

  // ---------- その日の状況 ----------
  function dayStatus(state, idx, date) {
    var o = { date: date, targets: 0, targetDone: 0, done: 0, others: 0, othersDone: 0, roster: 0 };
    (state.members || []).forEach(function (m) {
      var r = getRec(idx, m.id, date);
      if (!r && !inRoster(m, date)) return;
      o.roster++;
      var done = !!(r && r.s === 1);
      if (done) o.done++;
      if (isTarget(idx, m.id, date)) { o.targets++; if (done) o.targetDone++; }
      else { o.others++; if (done) o.othersDone++; }
    });
    return o;
  }

  // ---------- 週の目標（週◯回以上がマスト。週は月曜〜日曜） ----------
  var DEFAULT_GOAL = 3;
  function goalOf(g) { g = Number(g); return g >= 1 && g <= 7 ? Math.floor(g) : DEFAULT_GOAL; }
  /** その週（月曜 ws）の目標回数。list … [{from, goal}]（古い順）。無ければ goal */
  function goalAt(list, ws, goal) {
    if (!list || !list.length) return goalOf(goal);
    var g = goalOf(goal), hit = false;
    for (var i = 0; i < list.length; i++) { if (list[i].from <= ws) { g = goalOf(list[i].goal); hit = true; } else break; }
    return hit ? g : goalOf(list[0].goal);
  }
  /** その週（月曜 ws から7日）に「実施した」日数。読み込んだ範囲より前の週は、サーバーが数えた回数 */
  function weekCount(idx, m, ws) {
    var p = idx.past;
    if (p && ws < p.to) {
      if (ws < p.from) return 0;
      var s = p.c[m.id] || '', i = Math.round((parse(ws) - parse(p.from)) / 604800000);
      return i < s.length ? +s.charAt(i) : 0;
    }
    var n = 0;
    for (var j = 0; j < 7; j++) { var r = getRec(idx, m.id, addDays(ws, j)); if (r && r.s === 1) n++; }
    return n;
  }
  /** その週の免除の日数と、必要な回数（免除の日数に応じて減らす。7日とも免除なら0＝その週は対象外） */
  function weekNeed(idx, m, ws, goal) {
    if (m && m.extra) return { ex: 0, need: 0, extra: true }; // 2.32.0：動画の特例の人（選手ではない）は週の目標がない
    if (idx.goalFrom && ws < idx.goalFrom) return { ex: 0, need: 0, pre: true }; // 集計を始める前の週は、週の目標に数えない
    if (m && m.start && m.start > ws) return { ex: 0, need: 0, pre: true, join: true }; // 2.31.1：週の途中で入部した週は数えない（退部した週と同じ。「今週あと○回」も送らない：A-005）
    goal = goalAt(idx.goals, ws, goal);
    var ex = 0;
    for (var i = 0; i < 7; i++) if (exemptOn(idx, m.id, addDays(ws, i))) ex++;
    return { ex: ex, need: ex >= 7 ? 0 : Math.ceil(goal * (7 - ex) / 7) };
  }
  /**
   * 期間の中の週（月曜が期間内にあり、今日までに始まった週）ごとの達成状況。週の途中で期間が終わっても、週はまるごと数える。
   * 在籍していない週は入れない。open … まだ終わっていない週（今日が日曜でもまだ終わっていない扱い）
   * exempt … 7日とも免除で、その週は対象外（達成にも未達にも数えない）。need … 免除を引いた必要回数
   */
  function goalWeeks(idx, m, from, to, today, goal) {
    goal = goalOf(goal);
    var out = [];
    for (var ws = weekStart(from); ws <= to && ws <= today; ws = addDays(ws, 7)) {
      if (ws < from) continue; // 月の初めの週は、月曜が前の月なら前の月に入れる
      var we = addDays(ws, 6);
      if (!inRosterRange(m, ws, we)) continue;
      if (m.extra) continue; // 2.32.0：動画の特例の人は週の目標がない（達成率・まだの人に入れない）
      if (m.left && m.left <= we) continue; // 2.30.2：週の途中で退部した週は数えない（まだの人・達成率に入れない）
      if (m.start && m.start > ws) continue; // 2.31.1：週の途中で入部した週も数えない（A-005）
      if (idx.goalFrom && ws < idx.goalFrom) continue; // 集計を始める前の週は数えない
      if (!m.start && m.start0 && we < m.start0) continue; // 開始日が空の人：部で最初に記録した日より前の週は数えない（D-001）
      var c = weekCount(idx, m, ws), n = weekNeed(idx, m, ws, goal);
      var exempt = n.need === 0;
      out.push({ from: ws, to: we, count: c, need: n.need, ex: n.ex, exempt: exempt, ok: exempt ? null : c >= n.need, open: we >= today, left: exempt ? 0 : Math.max(0, n.need - c) });
    }
    return out;
  }
  /** 週の目標のまとめ。closed … 終わった週の数、hit … そのうち達成した週、now … 終わっていない週（無ければ null）。免除の週は数えない */
  function goalSummary(idx, m, from, to, today, goal) {
    var ws = goalWeeks(idx, m, from, to, today, goal), closed = 0, hit = 0, now = null, nowEx = null;
    ws.forEach(function (w) {
      if (w.exempt) { if (w.open) nowEx = w; return; }
      if (w.open) now = w; else { closed++; if (w.ok) hit++; }
    });
    return { weeks: ws, closed: closed, hit: hit, now: now, nowExempt: nowEx, every: closed > 0 && hit === closed };
  }
  // 続けて目標を達成している週の数（今週がまだ未達なら先週から数える）。免除の週はとばす（切れも増えもしない）。minDate より前は数えない
  function streakWeeks(idx, m, today, minDate, goal) {
    goal = goalOf(goal);
    var ws = weekStart(today), n = 0, first = true;
    var lo = idx.past && idx.past.from < minDate ? idx.past.from : minDate; // 前の週の回数があれば、そこまでさかのぼる
    for (; ws >= weekStart(lo); ws = addDays(ws, -7)) {
      var nd = weekNeed(idx, m, ws, goal);
      if (nd.need === 0) { first = false; continue; }
      var ok = weekCount(idx, m, ws) >= nd.need;
      if (first) { first = false; if (!ok) continue; }
      if (!ok) break;
      n++;
    }
    return n;
  }


  /**
   * ある週（月曜 ws0）の時点の、週の目標の連続達成。now … その週に達成していれば、その週までの連続（していなければ0）、
   * bestBefore … その週より前でいちばん長かった連続。免除の週・集計を始める前の週はとばす（連続を切らない）。
   * サーバーの節目の通知（「連続○週・自己ベスト」）はこれで数える
   */
  function streakAt(idx, m, ws0, goal) {
    var ds = doneDates(idx, m.id);
    if (!ds.length) return { now: 0, bestBefore: 0 };
    var streak = 0, best = 0, now = 0;
    for (var ws = weekStart(ds[0]); ws <= ws0; ws = addDays(ws, 7)) {
      var nd = weekNeed(idx, m, ws, goal);
      if (nd.need === 0) { if (ws === ws0) now = streak; continue; }
      var ok = weekCount(idx, m, ws) >= nd.need;
      if (ok) streak++; else if (ws < ws0) streak = 0;
      if (ws < ws0) { if (streak > best) best = streak; } else now = ok ? streak : 0;
    }
    return { now: now, bestBefore: best };
  }

  // ---------- 自己ベスト・称号（1人の全期間の記録から） ----------
  //  idx は buildIndex({ records: その人の全記録, exempts: その人と部全体の免除 }) で作る
  var STREAK_MARKS = [4, 8, 12, 26, 52];
  var MONTH_MARKS = [10, 15, 20];
  var TOTAL_MARKS = [10, 30, 50, 100, 200, 300, 500];
  // 2.32.0：称号を増やした（マックス・やったメニュー・時間帯・応援・隠し称号）
  var BP_MARKS = [100, 125, 150];   // ベンチプレスが体重の何%か（100＝体重と同じ）
  var BIG3_MARKS = [300, 400, 500]; // ベンチ・スクワット・デッドの自己ベストの合計（kg）
  var WK_MARKS = [1, 10, 50];       // やったメニューを残した日数
  var CHEER_MARKS = [10, 50, 100];  // 応援を送った・もらった数
  var TON_MARK = 10000;             // 1日の総負荷量（重さ×回数×セット）10トン
  /**
   * 称号のための、記録以外のもの（2.32.0）。
   *  maxes … state.maxes（[id, 部員ID, 日付, bp, sq, dl, …]）、body … state.body（[id, 部員ID, 日付, 体重, …]）
   *  xb … サーバーが数えたその人の分 { wk: [[日付, 総負荷量kg]…], am: [朝4〜9時に撮った動画の日…], nt: [夜中0〜4時の動画の日…], sent: [応援を送った日…], got: [もらった日…] }
   */
  function badgeExtra(maxes, body, xb, id) {
    var o = { mx: [], bw: [], wk: [], am: [], nt: [], sent: [], got: [] };
    (maxes || []).forEach(function (r) { if (r[1] === id) o.mx.push([r[2], r[3], r[4], r[5]]); });
    (body || []).forEach(function (r) { if (r[1] === id && r[3] !== null && r[3] > 0) o.bw.push([r[2], r[3]]); });
    var by = function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; };
    o.mx.sort(by); o.bw.sort(by);
    if (xb) {
      o.wk = (xb.wk || []).slice().sort(by);
      ['am', 'nt', 'sent', 'got'].forEach(function (k) { o[k] = (xb[k] || []).slice().sort(); });
    }
    return o;
  }
  /** その人が「実施した」日（古い順）。
   *  部員ごとの一覧は、はじめて呼ばれたときに記録を1回なめて作っておく（F-018：部員ごとに全部の記録をなめていて、
   *  150人・1年分でホームの描き直しに0.7秒かかっていた）。idx.rec は buildIndex のあと書きかえないので、作り直しは要らない */
  function doneDates(idx, id) {
    var by = idx._done;
    if (!by) {
      by = Object.create(null);
      for (var k in idx.rec) {
        if (idx.rec[k].s !== 1) continue;
        var i = k.indexOf('|'), mid = k.slice(0, i);
        (by[mid] || (by[mid] = [])).push(k.slice(i + 1));
      }
      for (var x in by) by[x].sort();
      Object.defineProperty(idx, '_done', { value: by, enumerable: false, configurable: true });
    }
    return (by[id] || []).slice();
  }
  /**
   * 週ごと・月ごとの集計と、称号を取った日。
   *  total … 通算の実施回数、streakMax … いちばん長い連続達成（週）、streakNow … 今の連続
   *  bestWeek {count, from}、bestMonth {count, month('YYYY-MM')}、perfectMonths … 週の目標を全部達成した月（終わった週が3つ以上）
   *  earned … { key: 取った日 }
   */
  function personal(idx, m, today, goal, xtra) {
    goal = goalOf(goal);
    var ds = doneDates(idx, m.id);
    var o = { total: ds.length, first: ds[0] || '', last: ds[ds.length - 1] || '', streakMax: 0, streakNow: 0,
      bestWeek: { count: 0, from: '' }, bestMonth: { count: 0, month: '' }, goalHits: 0, perfectMonths: [], earned: {}, earnedGoal: {} };
    // earnedGoal … 週の目標にかかわる称号を取ったときの目標回数（称号の名前は、取った週の回数で出す：D-007）
    var earn = function (k, d, g) { if (!o.earned[k]) { o.earned[k] = d; if (g) o.earnedGoal[k] = g; } };
    o.prog = {};
    // 記録がなくても取れる称号（マックス・応援など。2.32.0）
    if (xtra) personalExtra(o, ds, xtra, earn, today);
    if (!ds.length) return o;
    earn('first', ds[0]);
    TOTAL_MARKS.forEach(function (n) { if (ds.length >= n) earn('t' + n, ds[n - 1]); });
    // 月
    var months = {};
    ds.forEach(function (d) {
      var k = d.slice(0, 7), x = months[k] || (months[k] = []);
      x.push(d);
    });
    Object.keys(months).sort().forEach(function (k) {
      var list = months[k];
      if (list.length > o.bestMonth.count) o.bestMonth = { count: list.length, month: k };
      MONTH_MARKS.forEach(function (n) { if (list.length >= n) earn('m' + n, list[n - 1]); });
    });
    // 週（最初の記録の週から今週まで）
    var streak = 0, monthWeeks = {}, missRun = 0;
    for (var ws = weekStart(ds[0]); ws <= today; ws = addDays(ws, 7)) {
      var we = addDays(ws, 6), cnt = 0, hitDay = '', gw = goalAt(idx.goals, ws, goal);
      var nd = weekNeed(idx, m, ws, goal);
      for (var i = 0; i < 7; i++) {
        var d = addDays(ws, i), r = getRec(idx, m.id, d);
        if (r && r.s === 1) { cnt++; if (nd.need && cnt === nd.need) hitDay = d; if (cnt === 5) earn('w5', d); }
      }
      if (cnt > o.bestWeek.count) o.bestWeek = { count: cnt, from: ws };
      var open = we >= today;
      var mk = ws.slice(0, 7), mw = monthWeeks[mk] || (monthWeeks[mk] = { closed: 0, hit: 0, open: false, end: '', goal: 0 });
      if (nd.need === 0) { if (open) mw.open = true; continue; } // 免除の週はとばす
      var ok = cnt >= nd.need;
      if (open) mw.open = true; else { mw.closed++; if (ok) mw.hit++; mw.end = we; mw.goal = gw; }
      if (ok) {
        if (missRun >= 2 && o.goalHits > 0) earn('back', hitDay, gw); // 2週以上とぎれてから、また達成
        missRun = 0;
        o.goalHits++;
        earn('goal1', hitDay, gw);
        streak++;
        if (streak > o.streakMax) o.streakMax = streak;
        STREAK_MARKS.forEach(function (n) { if (streak >= n) earn('s' + n, hitDay, gw); });
      } else if (!open) { streak = 0; missRun++; }
    }
    o.streakNow = streakWeeks(idx, m, today, ds[0], goal);
    Object.keys(monthWeeks).sort().forEach(function (k) {
      var mw = monthWeeks[k];
      // 月曜がその月にある週が全部終わり、3週以上あって全部達成
      if (!mw.open && mw.closed >= 3 && mw.hit === mw.closed) { o.perfectMonths.push(k); earn('pm', mw.end, mw.goal); }
    });
    // 2.32.0：記録の日から分かる称号（土日・7日連続・元日・クリスマス）と、次の称号まで「あと何回」
    var wkend = ds.filter(function (d) { var w = dow(d); return w === 0 || w === 6; });
    if (wkend.length >= 10) earn('we10', wkend[9]);
    var run = 1;
    for (var j = 1; j < ds.length; j++) { run = addDays(ds[j - 1], 1) === ds[j] ? run + 1 : 1; if (run >= 7) { earn('d7', ds[j]); break; } }
    ds.forEach(function (d) { if (d.slice(5) === '01-01') earn('ny', d); if (d.slice(5) === '12-25') earn('xmas', d); });
    var thisMonth = ds.filter(function (d) { return d.slice(0, 7) === today.slice(0, 7); }).length;
    var thisWeek = ds.filter(function (d) { return d >= weekStart(today); }).length;
    TOTAL_MARKS.forEach(function (n) { o.prog['t' + n] = [ds.length, n]; });
    MONTH_MARKS.forEach(function (n) { o.prog['m' + n] = [thisMonth, n]; });
    STREAK_MARKS.forEach(function (n) { o.prog['s' + n] = [o.streakNow, n]; });
    o.prog.w5 = [thisWeek, 5];
    o.prog.we10 = [wkend.length, 10];
    return o;
  }
  /** 記録以外の称号（マックス・やったメニュー・時間帯・応援）。personal から呼ぶ */
  function personalExtra(o, ds, x, earn, today) {
    // マックス：測った日の体重（その日以前でいちばん近い日。なければいちばん古い体重）で割る
    var best = { bp: 0, sq: 0, dl: 0 }, bpRate = 0;
    var bwAt = function (d) { var w = 0; x.bw.forEach(function (b) { if (b[0] <= d) w = b[1]; }); return w || (x.bw[0] ? x.bw[0][1] : 0); };
    x.mx.forEach(function (r) {
      var d = r[0], pr = false;
      [['bp', r[1]], ['sq', r[2]], ['dl', r[3]]].forEach(function (p) {
        if (p[1] === null || p[1] === undefined || !(p[1] > 0)) return;
        if (best[p[0]] && p[1] > best[p[0]]) pr = true;
        if (p[1] > best[p[0]]) best[p[0]] = p[1];
      });
      if (pr) earn('pr', d);
      var bw = bwAt(d);
      if (r[1] > 0 && bw > 0) {
        var rate = Math.floor(r[1] / bw * 100 + 1e-9);
        if (rate > bpRate) bpRate = rate;
        BP_MARKS.forEach(function (n) { if (rate >= n) earn('bp' + n, d); });
      }
      var tot = best.bp + best.sq + best.dl;
      if (best.bp && best.sq && best.dl) BIG3_MARKS.forEach(function (n) { if (tot >= n) earn('b3' + n, d); });
    });
    var big3 = best.bp && best.sq && best.dl ? best.bp + best.sq + best.dl : 0;
    BP_MARKS.forEach(function (n) { o.prog['bp' + n] = [bpRate, n]; });
    BIG3_MARKS.forEach(function (n) { o.prog['b3' + n] = [big3, n]; });
    // やったメニュー
    WK_MARKS.forEach(function (n) { if (x.wk.length >= n) earn('wk' + n, x.wk[n - 1][0]); o.prog['wk' + n] = [x.wk.length, n]; });
    for (var i = 0; i < x.wk.length; i++) if (x.wk[i][1] >= TON_MARK) { earn('ton10', x.wk[i][0]); break; }
    // 時間帯
    if (x.am.length >= 10) earn('am10', x.am[9]);
    o.prog.am10 = [x.am.length, 10];
    if (x.nt.length) earn('night', x.nt[0]);
    // 応援
    CHEER_MARKS.forEach(function (n) {
      if (x.sent.length >= n) earn('cs' + n, x.sent[n - 1]);
      if (x.got.length >= n) earn('cg' + n, x.got[n - 1]);
      o.prog['cs' + n] = [x.sent.length, n]; o.prog['cg' + n] = [x.got.length, n];
    });
  }
  /** 称号の一覧（取った順の判定は personal の earned を見る） */
  function badgeList(goal) {
    goal = goalOf(goal);
    var b = [
      { key: 'first', name: 'はじめの一歩', desc: '初めて「実施した」がついた' },
      { key: 'goal1', name: '週' + goal + '回クリア', desc: '初めて週' + goal + '回を達成' }
    ];
    STREAK_MARKS.forEach(function (n) { b.push({ key: 's' + n, name: (n === 26 ? '半年' : n === 52 ? '1年' : n + '週') + '連続', desc: '週' + goal + '回を' + n + '週続けて達成' }); });
    MONTH_MARKS.forEach(function (n) { b.push({ key: 'm' + n, name: '月' + n + '回', desc: '1か月に' + n + '回実施' }); });
    b.push({ key: 'pm', name: '皆勤の月', desc: '1か月の週すべてで週' + goal + '回を達成' });
    b.push({ key: 'w5', name: '週5回', desc: '1週間に5回実施' });
    b.push({ key: 'back', name: '復活', desc: '2週以上とぎれたあと、また週' + goal + '回を達成' });
    TOTAL_MARKS.forEach(function (n) { b.push({ key: 't' + n, name: '通算' + n + '回', desc: 'これまでに' + n + '回実施' }); });
    b.forEach(function (x) { x.cat = 'count'; });
    b.push({ key: 'we10', cat: 'time', name: '土日も筋トレ', desc: '土曜・日曜に合わせて10回実施' });
    b.push({ key: 'am10', cat: 'time', name: '朝トレ', desc: '朝4時〜9時に撮った動画が10本' });
    BP_MARKS.forEach(function (n) { b.push({ key: 'bp' + n, cat: 'max', name: 'ベンチ体重×' + (n / 100), desc: 'ベンチプレスのマックスが体重の' + (n / 100) + '倍以上（測った日の体重で）' }); });
    BIG3_MARKS.forEach(function (n) { b.push({ key: 'b3' + n, cat: 'max', name: 'BIG3 ' + n + 'kg', desc: 'ベンチプレス・スクワット・デッドリフトの自己ベストの合計が' + n + 'kg以上' }); });
    b.push({ key: 'pr', cat: 'max', name: '自己ベスト更新', desc: 'マックスの自己ベストを初めて更新した' });
    WK_MARKS.forEach(function (n) { b.push({ key: 'wk' + n, cat: 'wk', name: n === 1 ? 'メニューを記録' : 'メニュー記録' + n + '日', desc: n === 1 ? '初めて「やったメニュー」を残した' : '「やったメニュー」を' + n + '日分残した' }); });
    b.push({ key: 'ton10', cat: 'wk', name: '10トン', desc: '1日の総負荷量（重さ×回数×セット）が10トン以上' });
    CHEER_MARKS.forEach(function (n) { b.push({ key: 'cs' + n, cat: 'cheer', name: '応援' + n + '回', desc: '応援スタンプを' + n + '回送った' }); });
    CHEER_MARKS.forEach(function (n) { b.push({ key: 'cg' + n, cat: 'cheer', name: '応援され' + n + '回', desc: '応援スタンプを' + n + '回もらった' }); });
    // 隠し称号：取るまで中身を見せない
    b.push({ key: 'd7', cat: 'hidden', hidden: true, name: '7日連続', desc: '7日続けて毎日実施' });
    b.push({ key: 'night', cat: 'hidden', hidden: true, name: '夜ふかしトレーニー', desc: '夜中0時〜4時に動画を出した' });
    b.push({ key: 'ny', cat: 'hidden', hidden: true, name: '筋トレはじめ', desc: '1月1日に実施' });
    b.push({ key: 'xmas', cat: 'hidden', hidden: true, name: '聖夜の筋トレ', desc: '12月25日に実施' });
    return b;
  }

  // ---------- 連続がピンチの人（今週まだ目標に届かず、先週までの連続が2週以上、残りの日の余裕が2日以下） ----------
  var PINCH_SLACK = 2;
  function pinchList(state, idx, today, goal, minDate) {
    goal = goalOf(goal);
    var ws = weekStart(today), we = addDays(ws, 6), out = [];
    var daysLeft = Math.round((parse(we) - parse(today)) / 86400000) + 1; // 今日を含めて日曜まで
    (state.members || []).forEach(function (m) {
      if (!inRosterRange(m, ws, we) || m.active === false) return;
      var nd = weekNeed(idx, m, ws, goal);
      if (nd.need === 0) return;
      var c = weekCount(idx, m, ws);
      if (c >= nd.need) return;
      var pw = addDays(ws, -7), pn = weekNeed(idx, m, pw, goal);
      if (pn.need > 0 && weekCount(idx, m, pw) < pn.need) return; // 先週で切れている
      var st = streakWeeks(idx, m, addDays(ws, -1), minDate, goal);
      if (st < 2) return;
      var left = nd.need - c;
      if (daysLeft - left > PINCH_SLACK) return; // まだ余裕がある人は出さない（週の初めに全員が並ばないように）
      out.push({ id: m.id, name: m.name, sort: m.sort || 0, streak: st, count: c, need: nd.need, left: left, daysLeft: daysLeft, slack: daysLeft - left });
    });
    return out.sort(function (a, b) { return (a.slack - b.slack) || (b.streak - a.streak) || (a.sort - b.sort); });
  }

  // ---------- 落ちてきている人（終わった直近2週とも、週の目標に届かなかった） ----------
  //  start … 部で最初に記録した日。記録を始める前の週は「届かなかった週」に数えない（使い始めに全員が並ばないように）
  function slipList(state, idx, today, goal, start) {
    goal = goalOf(goal);
    var ws = weekStart(today), w1 = addDays(ws, -7), w2 = addDays(ws, -14), out = [];
    if (!start || w2 < weekStart(start)) return out;
    (state.members || []).forEach(function (m) {
      if (!m.player || m.active === false || !inRosterRange(m, w2, addDays(w1, 6))) return;
      var n1 = weekNeed(idx, m, w1, goal), n2 = weekNeed(idx, m, w2, goal);
      if (n1.need === 0 || n2.need === 0) return;
      var c1 = weekCount(idx, m, w1), c2 = weekCount(idx, m, w2);
      if (c1 >= n1.need || c2 >= n2.need) return;
      var last = '';
      (state.records || []).forEach(function (r) { if (r[0] === m.id && +r[2] === 1 && r[1] <= today && r[1] > last && r[1] >= (idx.from || '')) last = r[1]; });
      out.push({ id: m.id, name: m.name, sort: m.sort || 0, group: m.group || '', weeks: [{ from: w2, count: c2, need: n2.need }, { from: w1, count: c1, need: n1.need }],
        now: weekCount(idx, m, ws), last: last });
    });
    return out.sort(function (a, b) { return ((a.weeks[0].count + a.weeks[1].count) - (b.weeks[0].count + b.weeks[1].count)) || (a.last < b.last ? -1 : a.last > b.last ? 1 : 0) || (a.sort - b.sort); });
  }

  // ---------- おめでとう（最近のできごと） ----------
  //  life … { id: [通算回数, 最初の日] }（サーバーが全期間で数えたもの）。days … 何日前までを出すか
  //  g:<週の月曜> 週の目標を達成（連続の週数つき） / c:<回数> 通算○回 / f:first 初めての記録
  function feedEvents(state, idx, today, goal, life, days) {
    goal = goalOf(goal);
    var since = addDays(today, -(days || 14)), out = [];
    var minDate = (state.range && state.range.from) || addDays(today, -100);
    (state.members || []).forEach(function (m) {
      if (!m.player || m.active === false) return;
      var ds = doneDates(idx, m.id);
      // 週の目標（今週と先週）
      [weekStart(today), addDays(weekStart(today), -7)].forEach(function (ws) {
        if (ws < weekStart(minDate)) return;
        var nd = weekNeed(idx, m, ws, goal);
        if (nd.need === 0) return;
        var cnt = 0, hit = '';
        for (var i = 0; i < 7; i++) { var d = addDays(ws, i), r = getRec(idx, m.id, d); if (r && r.s === 1) { cnt++; if (cnt === nd.need) hit = d; } }
        if (!hit || hit < since) return;
        var st = streakWeeks(idx, m, addDays(ws, 6) < today ? addDays(ws, 6) : today, minDate, goal);
        out.push({ key: 'g:' + ws, id: m.id, name: m.name, sort: m.sort || 0, date: hit, kind: 'goal', streak: st, mark: STREAK_MARKS.indexOf(st) >= 0, goal: goalAt(idx.goals, ws, goal) });
      });
      // 通算（サーバーの通算から、読み込んだ期間の前の回数を引いて数える）
      var lf = life && life[m.id];
      if (lf && ds.length) {
        var before = lf[0] - ds.length;
        ds.forEach(function (d, i) {
          var n = before + i + 1;
          if (d < since) return;
          if (n === 1 && lf[1] === d) out.push({ key: 'f:first', id: m.id, name: m.name, sort: m.sort || 0, date: d, kind: 'first' });
          if (TOTAL_MARKS.indexOf(n) >= 0) out.push({ key: 'c:' + n, id: m.id, name: m.name, sort: m.sort || 0, date: d, kind: 'total', n: n });
        });
      }
    });
    var rank = { total: 0, first: 1, goal: 2 };
    return out.sort(function (a, b) { return (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || ((b.mark ? 1 : 0) - (a.mark ? 1 : 0)) || (rank[a.kind] - rank[b.kind]) || (a.sort - b.sort); });
  }

  // ---- 種目の動画：メニューの「トレーニング内容」の各行から、登録した種目を見つける ----
  /** 名前の比べ方：全角半角・大文字小文字・空白の違いを無視 */
  //  ②③（同じ名前の別の動画）は数字にしない（「デッドリフト 2セット」がデッドリフト②に合わないように）
  function exKey(s) { return String(s || '').replace(/[①-⑳]/g, function (c) { return '#' + (c.charCodeAt(0) - 0x245F); }).normalize('NFKC').toLowerCase().replace(/\s+/g, ''); }
  /** 内容を行ごとに分け、1行の中の「/」「、」区切りも別の種目として取り出す（先頭の・や番号は外す） */
  function exLines(text) {
    return String(text || '').split('\n').map(function (line) {
      var parts = line.split(/[\/／、,，]/).map(function (t) {
        return t.replace(/^[\s・\-－‐●○◯■□▶▷*＊]+/, '').replace(/^(\d+[.．)）:：]|[①-⑳])\s*/, '').trim();
      }).filter(Boolean);
      return { line: line, parts: parts };
    });
  }
  /**
   * 種目名をくらべる・探すときの形（2.29.0 種目辞典）：exKey に加えて、ひらがな→カタカナ、記号・かっこ・中黒をはずし、
   * 書き方のゆれ（ヴ→ブ、ティ→テ、ディ→デ、語の終わりのロー→ロウ）をそろえ、長音「ー」と小さい「ッ」をはずす。
   * 例：「ベントオーバーロー」「ベントオーバーロウ」「べんとおーばーろう」はどれも同じ。辞典の名前・別名どうしは、この形で重ならないようにしてある（dev/exdict-build.js）
   * ロー→ロウ は語の終わり（後ろにカタカナが続かない）だけ：「ロウ」（row）で探したときに ローバースクワット・ロープ・ロシアンツイスト まで出ないように
   */
  function exFold(s) {
    var t = String(s || '').replace(/[①-⑳]/g, function (c) { return '#' + (c.charCodeAt(0) - 0x245F); }).normalize('NFKC').toLowerCase();
    t = t.replace(/[\u3041-\u3096]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); });
    t = t.replace(/ロー(?![ァ-ヶー])/g, 'ロウ'); // 記号・空白をはずす前に（「ベントオーバーロー 10回」「Tバーロー(…)」も語の終わり）
    t = t.replace(/°/g, '度').replace(/[\s・･\-‐－―−_()（）\[\]［］「」『』【】\/／.,，、。'"’”&＆~〜～:：;；!！?？*＊]/g, '');
    t = t.replace(/ヴァ/g, 'バ').replace(/ヴィ/g, 'ビ').replace(/ヴェ/g, 'ベ').replace(/ヴォ/g, 'ボ').replace(/ヴ/g, 'ブ');
    t = t.replace(/ティ/g, 'テ').replace(/ディ/g, 'デ');
    return t.replace(/[ーッ]/g, '');
  }
  /** その書き方で始まる種目のうち、いちばん長い名前で合うもの（「スクワット 5×5」→スクワット。「ブルガリアンスクワット」にスクワットは合わない）。くらべ方は exFold */
  // 2.31.1：一覧ごとに「ゆれをそろえた名前 → 種目」の表を1回だけ作って覚える（前は呼ぶたびに約1,600の名前をそろえ直していた：F-003）。
  // 同じ一覧（配列）を渡す限り表を使い回す。一覧の中身を書きかえるときは、新しい配列にすること
  var EXM_CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
  function exMatchMap(exercises) {
    var m = EXM_CACHE ? EXM_CACHE.get(exercises) : null;
    if (m) return m;
    m = new Map();
    exercises.forEach(function (x) {
      [x.name].concat(x.aliases || []).forEach(function (n) { var nk = exFold(n); if (nk && !m.has(nk)) m.set(nk, x); });
    });
    if (EXM_CACHE) EXM_CACHE.set(exercises, m);
    return m;
  }
  /** token の頭に、いちばん長く合う名前（別名）の種目。同じ長さなら一覧の前の方 */
  function exMatch(exercises, token) {
    if (!exercises || !exercises.length) return null;
    var k = exFold(token), m = exMatchMap(exercises);
    for (var i = k.length; i > 0; i--) { var x = m.get(k.slice(0, i)); if (x) return x; }
    return null;
  }
  /** 内容に出てくる、動画のある種目（出てきた順・重複なし） */
  function exInText(exercises, text) {
    var out = [], seen = {};
    exLines(text).forEach(function (l) { l.parts.forEach(function (p) { var x = exMatch(exercises, p); if (x && !seen[x.id]) { seen[x.id] = 1; out.push(x); } }); });
    return out;
  }

  /** 版の比べ方（F-005）：'2.27.3-t11' のような版で、a が b より新しいか。数字のかたまりを前から比べる */
  function newerVersion(a, b) {
    const na = String(a || '').match(/\d+/g) || [], nb = String(b || '').match(/\d+/g) || [];
    for (let i = 0; i < Math.max(na.length, nb.length); i++) {
      const x = Number(na[i] || 0), y = Number(nb[i] || 0);
      if (x !== y) return x > y;
    }
    return false;
  }
  function pct(rate) { return rate === null || rate === undefined ? '－' : Math.round(rate * 100) + '%'; }

  // ---- 重さの目安の ExRx の基準（2.29.0）：18〜39歳の男性・1RM（kg）。体重の区分ごとの Novice・Intermediate・Advanced を、
  // 部の 基本（初心者）・目標（中級）・上級（上級）にする。出どころ：ExRx.net「Bench Press / Squat / Deadlift Standards（kg）」。
  // あいだの体重は前後の区分から直線で出し、2.5kg 単位に丸める。145kg より重い人は「145+」の行、52kg 以下の人は 52kg の行。
  // 画面（体重の「重さの目安」・自己ベストのカード）とサーバー（幹部のホームの「目安に届いた人」）で共用
  var EXRX_BW = [52, 56, 60, 67, 75, 82, 90, 100, 110, 125, 145];
  var EXRX = {
    'ベンチプレス': { rows: [[50, 60, 82.5], [52.5, 62.5, 90], [57.5, 70, 95], [65, 77.5, 107.5], [70, 85, 115], [75, 90, 125], [80, 97.5, 132.5], [82.5, 102.5, 137.5], [85, 105, 142.5], [87.5, 107.5, 147.5], [90, 112.5, 152.5]], over: [92.5, 115, 155] },
    'スクワット': { rows: [[65, 80, 107.5], [70, 87.5, 117.5], [77.5, 92.5, 127.5], [85, 105, 142.5], [92.5, 112.5, 155], [100, 122.5, 167.5], [105, 130, 177.5], [110, 135, 185], [115, 140, 192.5], [117.5, 145, 197.5], [122.5, 147.5, 202.5]], over: [125, 150, 207.5] },
    'デッドリフト': { rows: [[82.5, 92.5, 135], [87.5, 100, 145], [95, 110, 155], [107.5, 122.5, 172.5], [115, 135, 185], [125, 142.5, 200], [132.5, 152.5, 207.5], [137.5, 160, 217.5], [145, 165, 222.5], [147.5, 170, 227.5], [152.5, 172.5, 230]], over: [155, 177.5, 232.5] }
  };
  var EXRX_LIFTS = ['ベンチプレス', 'スクワット', 'デッドリフト'];
  // 3種目の別の書き方（種目辞典 media/exdict.json の別名と同じ。dev/test-setlog.js で確かめる）。サーバーは辞典を持たないので、ここで同じ種目とみなす
  var EXRX_ALIASES = {
    'ベンチプレス': ['ベンチ', 'BP', 'バーベルベンチプレス', 'フラットベンチプレス', 'フラットベンチ'],
    'スクワット': ['バックスクワット', 'バーベルスクワット', 'ハイバースクワット', 'SQ'],
    'デッドリフト': ['デッド', 'DL', 'コンベンショナルデッドリフト', 'バーベルデッドリフト']
  };
  var EXRX_LV = ['基本', '目標', '上級'];
  /** その体重の 基本・目標・上級（kg、2.5kg 単位）。種目が表にない・体重がないときは null */
  function exrxLevels(lift, bw) {
    var t = EXRX[lift];
    bw = +bw;
    if (!t || !(bw > 0)) return null;
    var row;
    if (bw > EXRX_BW[EXRX_BW.length - 1]) row = t.over;
    else if (bw <= EXRX_BW[0]) row = t.rows[0];
    else {
      var i = 1;
      while (EXRX_BW[i] < bw) i++;
      var f = (bw - EXRX_BW[i - 1]) / (EXRX_BW[i] - EXRX_BW[i - 1]);
      row = t.rows[i - 1].map(function (v, k) { return v + (t.rows[i][k] - v) * f; });
    }
    return row.map(function (v) { return Math.round(v / 2.5) * 2.5; });
  }

  return {
    newerVersion: newerVersion, pad: pad, ymd: ymd, parse: parse, fmt: fmt, isDate: isDate, addDays: addDays, dow: dow, weekStart: weekStart,
    weekRange: weekRange, monthRange: monthRange, addMonths: addMonths, todayJST: todayJST, DAY_START_H: DAY_START_H, dayOfAt: dayOfAt, dateList: dateList,
    prevPeriod: prevPeriod, nextPeriod: nextPeriod,
    buildIndex: buildIndex, getRec: getRec, inRoster: inRoster, inRosterRange: inRosterRange, isTarget: isTarget, hasPosition: hasPosition,
    cellState: cellState, memberStats: memberStats, periodStats: periodStats, positionStats: positionStats, rank: rank, dayStatus: dayStatus,
    DEFAULT_GOAL: DEFAULT_GOAL, goalOf: goalOf, goalAt: goalAt, weekCount: weekCount, weekNeed: weekNeed, exemptOn: exemptOn, goalWeeks: goalWeeks, goalSummary: goalSummary, streakWeeks: streakWeeks, pct: pct,
    personal: personal, badgeExtra: badgeExtra, TON_MARK: TON_MARK, streakAt: streakAt, firstMonday: firstMonday, badgeList: badgeList, pinchList: pinchList, slipList: slipList, TOTAL_MARKS: TOTAL_MARKS, feedEvents: feedEvents, doneDates: doneDates,
    exKey: exKey, exLines: exLines, exMatch: exMatch, exInText: exInText,
    EXRX_LIFTS: EXRX_LIFTS, EXRX_LV: EXRX_LV, EXRX_ALIASES: EXRX_ALIASES, exrxLevels: exrxLevels, exFold: exFold
  };
});
