/**
 * KURFC 筋トレ管理アプリ — サーバー（Google Apps Script・スプレッドシートに紐付け）  v2
 *
 * 画面は GitHub Pages（kurfc-rugby.github.io/kintore）に置き、このスクリプトを JSON API として呼ぶ。
 * 部員名簿（名前・学年・役割・在籍・FW/BK・ポジション）は部の共通名簿（ライブラリ KurfcRoster ＝
 * 会計アプリの「部員」シート）を使う。このスプレッドシートには筋トレだけの情報（取り組み方・権限・
 * 暗証番号・メニュー・実施記録・履歴）を置く。権限チェックはすべてここで行う。
 *
 * 必要なもの：ライブラリ「KURFC 共通名簿」を ID「KurfcRoster」で追加しておく。
 * 最初にやること：スプレッドシートのメニュー「筋トレ管理」→「管理者を登録」
 * 詳しくは 04_ドキュメント/筋トレ管理アプリ_使い方と引き継ぎ.md
 */
const APP_VERSION = '2.34.0-t2';
const SCHEMA_VERSION = '21'; // 13：トレーニング内容（やったメニュー）のシート。14：マックス測定のシート。15：動画の「審議の理由」の列（2.31.6）。16：部員設定の「動画の特例」の列（2.32.0）。17：AIとの会話のシート（2.32.0）。18：AIとの会話の「題」「続きの候補」「答え方」「消した日時」の列（2.32.0-t8）。19：AIとの会話の「考える深さ」「添付」の列（2.32.0-t9）。20：AIとの会話の「AIの提案」の列（2.32.0-t10）。21：AIとの会話の「モデルごとの時間」「題を変えた人」の列（2.32.0-t17）
const TZ = 'Asia/Tokyo';
const SESSION_DAYS = 90;
const VIEW_SESSION_DAYS = 180;
const PIN_MIN = 6;
const PIN_MAX = 32;
const LOCK_EVERY = 5;
const LOCK_MINUTES = 15;
/** 続けてまちがえた回数 n（5の倍数）で止める長さ（分）。5回目は15分、10回目は1時間、15回目からは1日（D-006：部全体の停止のかわりに1人ずつ強く。ユーザーの決定 12/6） */
function lockMinutes_(n) { return n >= 15 ? 1440 : n >= 10 ? 60 : LOCK_MINUTES; }
const lockLabel_ = function (min) { return min >= 1440 ? '1日' : min >= 60 ? '1時間' : min + '分'; };
/** ロックが解ける時刻の言い方（同じ日なら HH:MM、次の日以降なら M/D HH:MM） */
function lockUntilLabel_(until) { const u = String(until || ''); return (u.slice(0, 10) === now_().slice(0, 10) ? '' : md_(u.slice(0, 10)) + ' ') + u.slice(11, 16); }
/** まちがえた回数 n を数えて、5の倍数ならロックをかける（rec.failCount・rec.lockUntil を書きかえる） */
function countBadPin_(rec) {
  const n = (parseInt(rec.failCount, 10) || 0) + 1;
  rec.failCount = String(n);
  if (n % LOCK_EVERY === 0) rec.lockUntil = nowPlusMin_(lockMinutes_(n));
  return n;
}
/** ログインで暗証番号を違えたとき：あと何回で止まるかを伝え、止まったその回に「HH:MM まで」と言う（C-002。名前は一覧から選ぶので「名前か」は言わない） */
function loginBadPin_(n, lockUntil) {
  if (n % LOCK_EVERY === 0) return err_('locked', '暗証番号を続けてまちがえたため、' + lockUntilLabel_(lockUntil) + ' までログインできません。');
  const next = Math.ceil(n / LOCK_EVERY) * LOCK_EVERY;
  return err_('login_failed', '暗証番号が違います。（あと' + (next - n) + '回まちがえると、' + lockLabel_(lockMinutes_(next)) + 'ログインできなくなります）');
}
const HASH_ROUNDS = 300;
const DEFAULT_BACK_DAYS = 100;
const DEFAULT_AHEAD_DAYS = 60;
const MAX_RANGE_DAYS = 800;
const OLD_DATE = '2000-01-01';

// ---------------------------------------------------------------------------
// シート定義（列は見出し名で探すので、並べ替えや列の追加に強い）
// ---------------------------------------------------------------------------
const DEF = {
  people: { name: '部員設定', cols: [
    ['id', '部員ID'], ['nameMemo', '名前（控え）'], ['mode', '取り組み方'], ['perm', '権限'],
    ['start', '開始日'], ['left', '退部日'],
    ['pinHash', '暗証番号ハッシュ'], ['pinSalt', 'ソルト'], ['mustChange', '要変更'], ['failCount', '失敗回数'],
    ['lockUntil', 'ロック解除'], ['createdAt', '作成日時'], ['updatedAt', '更新日時'], ['pinReqAt', '暗証番号の再発行依頼'],
    ['targetWeight', '目標体重(kg)'], ['targetDate', '目標体重の期日'], ['icon', 'アイコン'], ['clipOk', '動画の特例']] },
  history: { name: '設定変更履歴', cols: [
    ['memberId', '部員ID'], ['effDate', '適用開始日'], ['group', 'グループ'], ['mode', '取り組み方'],
    ['position', 'ポジション'], ['subPositions', 'サブポジション'], ['by', '変更者ID'], ['at', '変更日時']] },
  menus: { name: 'メニュー', cols: [
    ['id', 'ID'], ['date', '実施予定日'], ['group', '対象グループ'], ['positions', '対象ポジション'], ['title', 'メニュー名'],
    ['content', 'トレーニング内容'], ['detail', '回数・セット数・重量'], ['note', '備考'], ['targets', '対象者ID'],
    ['createdBy', '作成者ID'], ['createdAt', '作成日時'], ['updatedBy', '更新者ID'], ['updatedAt', '更新日時'],
    ['deletedBy', '削除者ID'], ['deletedAt', '削除日時'], ['video', '動画リンク'], ['templateId', '型ID']] },
  records: { name: '実施記録', cols: [
    ['memberId', '部員ID'], ['date', '日付'], ['status', '実施状況'], ['target', 'メニュー対象'], ['menuIds', 'メニューID'],
    ['createdBy', '記録者ID'], ['createdAt', '記録日時'], ['updatedBy', '修正者ID'], ['updatedAt', '修正日時']] },
  sessions: { name: 'ログイン', cols: [
    ['tokenHash', 'トークンハッシュ'], ['memberId', '部員ID'], ['kind', '種類'], ['createdAt', '作成日時'], ['expiresAt', '有効期限'], ['device', '端末']] },
  logs: { name: '操作履歴', cols: [
    ['at', '日時'], ['actorId', '操作者ID'], ['actorName', '操作者'], ['role', '権限'], ['action', '操作'], ['detail', '内容']] },
  settings: { name: '設定', cols: [['key', '項目'], ['value', '値']] },
  exempts: { name: '免除', cols: [
    ['id', 'ID'], ['memberId', '部員ID'], ['from', '開始日'], ['to', '終了日'], ['reason', '理由'], ['note', 'メモ'],
    ['createdBy', '登録者ID'], ['createdAt', '登録日時'], ['deletedBy', '削除者ID'], ['deletedAt', '削除日時']] },
  templates: { name: 'メニューの型', cols: [
    ['id', 'ID'], ['title', 'メニュー名'], ['group', '対象グループ'], ['positions', '対象ポジション'], ['content', 'トレーニング内容'],
    ['detail', '回数・セット数・重量'], ['note', '備考'], ['video', '動画リンク'],
    ['repeat', '繰り返す曜日'], ['repeatFrom', '繰り返しの開始日'], ['repeatTo', '繰り返しの終了日'],
    ['createdBy', '作成者ID'], ['createdAt', '作成日時'], ['updatedBy', '更新者ID'], ['updatedAt', '更新日時'],
    ['deletedBy', '削除者ID'], ['deletedAt', '削除日時'], ['selfRec', '自主トレのおすすめ']] },
  trash: { name: '取り消した記録', cols: [
    ['id', 'ID'], ['memberId', '部員ID'], ['date', '日付'], ['status', '実施状況'], ['target', 'メニュー対象'], ['menuIds', 'メニューID'],
    ['createdBy', '記録者ID'], ['createdAt', '記録日時'], ['removedBy', '取り消した人ID'], ['removedAt', '取り消し日時'],
    ['restoredBy', '戻した人ID'], ['restoredAt', '戻した日時']] },
  body: { name: '体組成', cols: [
    ['id', 'ID'], ['memberId', '部員ID'], ['date', '測定日'], ['weight', '体重(kg)'], ['fat', '体脂肪率(%)'], ['muscle', '筋肉量(kg)'], ['note', 'メモ'],
    ['createdBy', '記録者ID'], ['createdAt', '記録日時'], ['updatedBy', '修正者ID'], ['updatedAt', '修正日時'],
    ['deletedBy', '削除者ID'], ['deletedAt', '削除日時']] },
  // 2.30.0：マックス測定（ベンチプレス・スクワット・デッドリフト。入れるのは本人と幹部。数値はログインした人みんなが見られる。メモは本人と幹部だけ）
  maxes: { name: 'マックス測定', cols: [
    ['id', 'ID'], ['memberId', '部員ID'], ['date', '測定日'], ['bp', 'ベンチプレス(kg)'], ['sq', 'スクワット(kg)'], ['dl', 'デッドリフト(kg)'], ['note', 'メモ'],
    ['createdBy', '記録者ID'], ['createdAt', '記録日時'], ['updatedBy', '修正者ID'], ['updatedAt', '修正日時'],
    ['deletedBy', '削除者ID'], ['deletedAt', '削除日時']] },
  stamps: { name: '応援', cols: [
    ['id', 'ID'], ['target', '相手の部員ID'], ['event', 'できごと'], ['kind', 'スタンプ'], ['fromId', '送った部員ID'], ['device', '端末'], ['at', '日時']] },
  push: { name: '通知の宛先', cols: [
    ['id', 'ID'], ['endpoint', '宛先'], ['memberId', '部員ID（本人が選んだ名前）'], ['staffId', 'ログインした人のID'], ['kinds', '受け取る通知'],
    ['device', '端末'], ['createdAt', '登録日時'], ['updatedAt', '更新日時'], ['okAt', '最後に届いた日時'], ['failCount', '失敗回数']] },
  // setlog（v3 テスト）：部員がアプリの中で撮った3秒の動画。動画はドライブ、サムネイルは別のシート
  clips: { name: '動画', cols: [
    ['id', '動画ID'], ['memberId', '部員ID'], ['date', '日付'], ['recordedAt', '撮影日時'], ['uploadedAt', '送信日時'], ['fileId', 'ファイルID'],
    ['mime', '形式'], ['size', '大きさ'], ['code', '今日の数字'], ['status', '状態'], ['flags', '気になる（部員ID）'],
    ['canceledBy', '取り消した人ID'], ['canceledAt', '取り消し日時'], ['reason', '取り消しの理由'], ['checkedBy', '確認した人ID'], ['deletedAt', '削除日時'],
    ['flagWhy', '審議の理由']] }, // 2.31.6：{部員ID: 理由}（JSON）。幹部にだけ見せる
  clipThumbs: { name: '動画のサムネイル', cols: [['id', '動画ID'], ['thumb', 'サムネイル（JPEG）']] },
  // 120日より前の動画の行（動画のファイルはもう消えている）。毎回読む「動画」のシートを小さく保つため、毎日の手入れでここへ移す
  clipsOld: { name: '動画（古い）', cols: [
    ['id', '動画ID'], ['memberId', '部員ID'], ['date', '日付'], ['recordedAt', '撮影日時'], ['uploadedAt', '送信日時'], ['fileId', 'ファイルID'],
    ['mime', '形式'], ['size', '大きさ'], ['code', '今日の数字'], ['status', '状態'], ['flags', '気になる（部員ID）'],
    ['canceledBy', '取り消した人ID'], ['canceledAt', '取り消し日時'], ['reason', '取り消しの理由'], ['checkedBy', '確認した人ID'], ['deletedAt', '削除日時'],
    ['flagWhy', '審議の理由']] }, // 2.31.6：{部員ID: 理由}（JSON）。幹部にだけ見せる
  // 免除の申し込み（全員ログイン版）：選手が自分で申し込み、主将・副主将（名簿の役割）か管理者が認める
  exemptReqs: { name: '免除の申し込み', cols: [
    ['id', 'ID'], ['memberId', '部員ID'], ['from', '開始日'], ['to', '終了日'], ['reason', '理由'], ['note', 'メモ'], ['status', '状態'],
    ['createdAt', '申し込み日時'], ['decidedBy', '判断した人ID'], ['decidedAt', '判断日時'], ['answer', '返事'], ['exemptId', '免除ID']] },
  // 一人一人のアイコンの写真（setlog）。「部員設定」のアイコンが「p:…」の人だけ、ここに 128×128 の JPEG がある
  icons: { name: 'アイコン写真', cols: [['memberId', '部員ID'], ['data', '画像（JPEG・base64）'], ['updatedAt', '更新日時']] },
  // 部員名簿にいない「見るだけ」の人（監督・コーチ・OB など）
  guests: { name: '見るだけの人', cols: [
    ['id', 'ID'], ['name', '名前'], ['note', 'メモ'], ['pinHash', '暗証番号ハッシュ'], ['pinSalt', 'ソルト'], ['mustChange', '要変更'],
    ['failCount', '失敗回数'], ['lockUntil', 'ロック解除'], ['createdAt', '作成日時'], ['createdBy', '作成者ID'], ['deletedAt', '削除日時']] },
  feedback: { name: '要望・不具合', cols: [
    ['id', 'ID'], ['kind', '種類'], ['text', '内容'], ['fromId', '送った部員ID'], ['page', '画面'], ['version', '版'], ['device', '端末'], ['at', '日時'],
    ['doneBy', '対応した人ID'], ['doneAt', '対応日時']] },
  // 種目ごとのフォーム動画。1回登録すれば、その種目が入っているメニューすべてに出る
  exercises: { name: '種目の動画', cols: [
    ['id', 'ID'], ['name', '種目名'], ['aliases', '別の書き方'], ['video', '動画リンク'],
    ['createdBy', '登録者ID'], ['createdAt', '登録日時'], ['updatedBy', '更新者ID'], ['updatedAt', '更新日時'],
    ['deletedBy', '削除者ID'], ['deletedAt', '削除日時'], ['parts', '部位'], ['points', 'ポイント'], ['gear', '器具']] },
  // やったメニュー（任意）：選手が自分で、その日にやった種目・重さ・回数・セットを残す。1人1日1行。種目は JSON（[{n,w,r,s}]）。
  // 見られるのは本人と幹部（管理者・マネージャー・主将・副主将）だけ。「実施した」の数え方には使わない
  workouts: { name: 'トレーニング内容', cols: [
    ['id', 'ID'], ['memberId', '部員ID'], ['date', '日付'], ['items', '種目（JSON）'], ['note', 'メモ'],
    ['createdBy', '記録者ID'], ['createdAt', '記録日時'], ['updatedBy', '修正者ID'], ['updatedAt', '修正日時'], ['deletedAt', '削除日時']] },
  // AIとの会話（2.32.0）：1行＝1回の質問と答え。見られるのは本人だけ（管理者は回数だけ見る）。部全体の質問でも、Google には名前を送らない
  aiChats: { name: 'AIとの会話', cols: [
    ['id', 'ID'], ['memberId', '部員ID'], ['threadId', '会話ID'], ['at', '日時'], ['day', '日付'], ['kind', '種類'], ['ref', '対象'],
    ['q', '質問'], ['a', '答え'], ['model', 'モデル'], ['note', 'メモ'], ['ms', 'かかった時間(ms)'],
    // 2.32.0-t8：題（会話の最初の行だけ。AIが付ける・本人が変えられる）・続きの候補（改行区切り）・答え方（作り直しの short／long／easy）・
    // 消した日時（本人が会話を消した／質問を直したり作り直したりして置きかわった。本人の画面と、AIに送る前のやりとりから外す。回数には入れたまま）
    ['title', '題'], ['next', '続きの候補'], ['style', '答え方'], ['deletedAt', '消した日時'],
    // 2.32.0-t9：考える深さ（medium／熟考の high）・添付（JSON：Google に置いたファイルの id・uri・種類・大きさ・名前・置いた時刻。48時間で Google から消える）
    ['think', '考える深さ'], ['files', '添付'],
    // 2.32.0-t10：AIの提案（JSON：聞き返したときの答えの候補 choices・記録の下書き rec（やったメニュー／マックス）・グラフの種類 chart）
    ['act', 'AIの提案'],
    // 2.32.0-t17：モデルごとの結果と秒数（例 helium:busy:1.2｜3.5-flash-lite:ok:4.1。どこで時間がかかったか調べるため。中身は入れない）・題を本人が変えたか（me。聞き直しても題を変えない）
    ['flow', 'モデルごとの時間'], ['titleBy', '題を変えた人']] }
};
/** 種目の部位（筋トレ辞典の部位別にならう。ラグビー部なので「首」も） */
const EX_PARTS = ['胸', '肩', '背中', '腕', '腹', '脚', '尻', '首', '全身'];
/** 種目に使う器具（空なら自重） */
const EX_GEAR = ['ダンベル', 'バーベル', 'ケトルベル', 'バランスボール', 'チューブ', 'メディシンボール', 'マシン', '鉄棒', 'ベンチ', '椅子', 'プレート', '台', 'テーブル', 'タオル', 'ロープ',
  'ケーブル', 'スミスマシン', 'EZバー', 'ランドマイン', 'トラップバー', 'サスペンション', 'アブローラー', 'ディップスタンド', 'スレッド', 'サンドバッグ', 'タイヤ']; // 2.29.0：種目辞典の器具を足した（画面の EX_GEAR・dev/exdict-build.js と同じ）
function gearOf_(v) { return EX_GEAR.filter(function (g) { return Array.isArray(v) && v.indexOf(g) >= 0; }); }
const DATE_COLS = { start: 1, left: 1, effDate: 1, date: 1, from: 1, to: 1, repeatFrom: 1, repeatTo: 1, targetDate: 1 };

const ENC = {
  mode: { leader: 'メニュー参加', self: '自主トレ' },
  perm: { admin: '管理者', manager: 'マネージャー', captain: '主将', leader: '副主将', member: '一般部員', guest: '見るだけ' },
  status: { done: '実施した', not: '実施していない' },
  mgroup: { FW: 'FW', BK: 'BK', ALL: '全体' },
  fbkind: { idea: '要望', bug: '不具合', other: 'その他' },
  clipst: { ok: '実施した', pending: '確認待ち', canceled: '取り消し', draft: '下書き' },
  exreqst: { pending: '申し込み中', ok: '認めた', no: '認めない', canceled: '本人が取り消し', revoked: '幹部が取り消し' },
  bool: { '1': 'はい', '0': 'いいえ' }
};
const FIELD_ENC = {
  people: { mode: 'mode', perm: 'perm', mustChange: 'bool' },
  history: { mode: 'mode' },
  menus: { group: 'mgroup' },
  records: { status: 'status', target: 'bool' },
  templates: { group: 'mgroup', selfRec: 'bool' },
  feedback: { kind: 'fbkind' },
  trash: { status: 'status', target: 'bool' },
  clips: { status: 'clipst' },
  clipsOld: { status: 'clipst' },
  exemptReqs: { status: 'exreqst' },
  guests: { mustChange: 'bool' }
};
const STAFF = { admin: 1, manager: 1, captain: 1, leader: 1 };
/** 前の呼び方でシートに書いてあるもの（読むときだけ使う。書くときは今の呼び方） */
const ENC_OLD = { perm: { 'FWリーダー': 'leader', 'FW・BKリーダー': 'leader', 'BKリーダー': 'leader', 'リーダー': 'leader' }, mode: { 'リーダーメニュー': 'leader' } };

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------
function doGet() {
  return out_({ ok: true, app: 'KURFC 筋トレ管理', version: APP_VERSION });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (x) {
    return out_({ ok: false, error: 'bad_request', message: '送信内容を読み取れませんでした。' });
  }
  // 通知の中身を取りに来た端末（Service Worker）にはすぐ返す。ほかの操作のように、先に「送る」のメモをシートに書いたり
  // 名簿を確かめたりすると、そのあいだ待たされて、スマホが待ちきれずに「新しいお知らせがあります」とだけ出してしまう
  if (req && req.op === 'pushInbox') { try { return out_(opPushInbox_({ req: req })); } catch (x) { return out_({ ok: true, messages: [] }); } }
  // AIを待っている間の様子見（2〜4秒ごと）も、すぐ返す（2.32.0-t17）：設定もシートも読まず、呼び出しの回数（E-010）にも数えない。
  // 聞いた本人かどうかは、聞き始めたときのログインの印と比べる。確かめられないときは、下のふつうの道で確かめる
  if (req && req.op === 'aiProgress') { const p = aiProgressFast_(req); if (p) return out_(p); }
  const gate = rateGate_(req);
  if (gate) return out_(gate);
  // 速さの記録（2.34.0）も、設定もシートも読まずにすぐ返す
  if (req && req.op === 'perf') { try { return out_(opPerf_(req)); } catch (x) { console.error(x); return out_({ ok: true, saved: false }); } }
  const t0 = Date.now();
  LAST_T_ = null;
  const res = handle_(req);
  if (LAST_T_ && res && typeof res === 'object') res._t = Object.assign({ total: Date.now() - t0 }, LAST_T_);
  return out_(res);
}
// ---- 呼び出しの回数を抑える（E-010） ----
// Apps Script の上限（一般アカウント：設定の読み書き 5万回/日・同時に30 など）はアカウントで共有（本番・テスト・会計）。
// 大量に呼ばれても使い切らないように、設定やシートを読む前に、キャッシュ（回数の上限なし）で数えて断る。
// min：1分あたり・six：6時間あたり（キャッシュは最長6時間なので6時間ごとに数え直す）。u〜：ログインしない操作（トークンなし）
const RL = { min: 600, six: 5000, umin: 120, usix: 1500 };
function rateGate_(req) {
  try {
    if (!req || typeof req !== 'object') return null;
    const c = CacheService.getScriptCache();
    const t = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); // 例 2026-11-30 14:05:09
    const m = t.slice(0, 16), w = t.slice(0, 10) + '-' + Math.floor(+t.slice(11, 13) / 6);
    const anon = !req.token && has_(LOGIN_FREE, String(req.op || ''));
    const mk = ['rl:m:' + m].concat(anon ? ['rl:um:' + m] : []), wk = ['rl:w:' + w].concat(anon ? ['rl:uw:' + w] : []);
    const got = c.getAll(mk.concat(wk));
    const nm = mk.map(function (k) { return (+got[k] || 0) + 1; }), nw = wk.map(function (k) { return (+got[k] || 0) + 1; });
    const pm = {}, pw = {};
    mk.forEach(function (k, i) { pm[k] = String(nm[i]); });
    wk.forEach(function (k, i) { pw[k] = String(nw[i]); });
    c.putAll(pm, 120); c.putAll(pw, 21600); // 1分の数は2分で消す（キャッシュの件数の上限1000に響かないように）
    const over = nm[0] > RL.min ? 'all-min' : nw[0] > RL.six ? 'all-6h' : anon && nm[1] > RL.umin ? 'anon-min' : anon && nw[1] > RL.usix ? 'anon-6h' : '';
    if (!over) return null;
    rateTrip_(c, w, over);
    return { ok: false, error: 'busy', message: 'いま混み合っています。少し待ってもう一度試してください。' };
  } catch (x) { console.error(x); return null; } // 数えられないときは止めない
}
/** 断り始めたとき（6時間に1回）：管理者のホームに出す・「管理者へのお知らせ」の通知は1日1回 */
function rateTrip_(c, w, kind) {
  if (c.get('rl:trip:' + w)) return;
  c.put('rl:trip:' + w, '1', 21600);
  REQ_ = { tables: {}, ss: null, roster: null };
  try {
    const p = PropertiesService.getScriptProperties(), at = now_(), day = at.slice(0, 10);
    p.setProperty('RL_TRIP', JSON.stringify({ at: at, kind: kind }));
    if (p.getProperty('RL_ALERT_DAY') !== day) {
      p.setProperty('RL_ALERT_DAY', day);
      notifyAdmins_('⚠️ 呼び出しが多すぎます', at.slice(11, 16) + ' ごろから、呼び出しが多すぎるため一部を断っています（Google の上限を使い切らないため）。いたずらの可能性があります。', './');
    }
  } catch (x) { console.error(x); } finally { REQ_ = null; }
}
/** かかった時間（調べるとき用。リクエストに timing:1 があるときだけ返事に付ける。中身は時間だけ） */
let LAST_T_ = null;
function lap_(k) {
  if (!REQ_ || !REQ_.wantT) return;
  const n = Date.now();
  (REQ_.laps || (REQ_.laps = {}))[k] = n - (REQ_.lt || REQ_.t0);
  REQ_.lt = n;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

let REQ_ = null; // 1回のリクエストの間だけ使う読み取りキャッシュ

/** 押し直しても二重にしない操作（作るもの。A-012）。画面（app.js の ONCE_OPS）と同じ */
// 2.28.1：書く操作は全部（対策③。画面が時間切れ・混雑のときに自動で送り直すため）
const ONCE_OPS = { saveMenu: 1, copyMenu: 1, saveTemplate: 1, saveExempt: 1, saveExercise: 1, importExercises: 1, guestSave: 1, feedback: 1, exemptRequest: 1, saveBody: 1, saveMax: 1, deleteMax: 1,
  register: 1, login: 1, changePin: 1, unregister: 1, regsAck: 1, clipFlag: 1, clipCancel: 1, clipApprove: 1, setIcon: 1, resetIcon: 1,
  exemptDecide: 1, exemptCancel: 1, guestDelete: 1, deleteRecord: 1, restoreRecord: 1, deleteMenu: 1, deleteTemplate: 1, saveMember: 1, bulkMembers: 1,
  importMembers: 1, setMemberActive: 1, promote: 1, deleteExempt: 1, resetPin: 1, saveSettings: 1, deleteBody: 1, saveBodyGoal: 1, deleteExercise: 1,
  stamp: 1, pinRequest: 1, dismissPinRequest: 1, logoutSession: 1, bulkPerms: 1, feedbackDone: 1, aiSettings: 1, aiThread: 1 };
/** 「送る」のメモをシートに書かずに済ませる操作（速さが大事なもの）。ほかの操作は、読む前に必ず書く */
const NO_FLUSH = { clipStart: 1, clipDraft: 1, clipDraftDrop: 1, ping: 1, aiProgress: 1, aiFileStart: 1, aiFileChunk: 1, aiStop: 1 }; // aiProgress：AIを待っている間に2〜4秒ごとに来る（軽く・速く）。aiFile〜：添付を送る（大きいので、ほかの仕事をしない）
function handle_(req) {
  REQ_ = { tables: {}, ss: null, roster: null, t0: Date.now(), wantT: !!(req && req.timing) };
  try {
    if (!req || typeof req !== 'object') throw err_('bad_request', '送った内容が正しくありません。画面を読み込み直してから、もう一度試してください。');
    const P = REQ_.pre = {}; let pt = Date.now(); const plap = function (k) { const n = Date.now(); P[k] = n - pt; pt = n; };
    // DV（データの印）を先に読み、表の印はそのあと（D-004）。逆だと、その間に書き込みが終わったとき、
    // 古い表の中身を新しい DV の鍵で作り置きしてしまい、部員の画面が次の書き込みまで古いままになる
    propsAll_(); cachePre_(); plap('pre');
    ensureSchema_(); plap('schema');
    syncRoster_(); plap('roster');
    maintFromRequest_(); plap('maint');
    if (setlogOn_() && !has_(NO_FLUSH, String(req.op || ''))) {
      // 「送る」のメモをシートに書く・下書きの動画をつける・届かない動画の確認。速さが大事な操作（「送る」・下書き）ではしない（ほかの操作がする）
      flushCommits_(); plap('flush');
      attachPendingMaybe_(); expireClipsMaybe_(); plap('expire');
    }
    const ctx = { req: req, me: null, view: false };
    resolveSession_(ctx); plap('session'); REQ_.lt = Date.now();
    REQ_.tOk = isTestEnv_() || !!(ctx.me && ctx.me.perm === 'admin'); // 処理時間の内訳（timing:1）を返すのは、テスト環境と管理者だけ（F-013）
    const op = String(req.op || '');
    if (setlogOn_() && !ctx.me && !has_(LOGIN_FREE, String(req.op || ''))) throw err_('auth', 'ログインしてから使ってください。');
    // 最初の暗証番号のまま（mustChange）のときに通すのは、変更とログイン・端末まわりだけ。state は暗証番号を変える画面に要る分だけ返す（D-002：ユーザーの決定 12/6）
    const open = { ping: 1, state: 1, login: 1, register: 1, logout: 1, viewLogin: 1, changePin: 1, pinRequest: 1, pushUnregister: 1, pushInbox: 1, pushMove: 1, clientError: 1 };
    if (!has_(open, op) && ctx.me && ctx.me.mustChange) {
      throw err_('must_change_pin', '先に暗証番号を変更してください。');
    }
    // 押し直しても二重にできない（A-012）：画面が同じ中身の送り直しに同じ印（rid）を付ける。1回目の結果を10分覚えて、2回目にはそれを返す。
    // 1回目がまだ動いている間に2回目が来たら「まだ処理中」と返す（ロックを待って二重に作らないように）
    const rid = has_(ONCE_OPS, op) && /^[0-9a-f]{16,32}$/.test(String(req.rid || '')) ? 'rid:' + req.rid : '';
    let res = null;
    if (rid) {
      const c = CacheService.getScriptCache(), got = c.get(rid);
      if (got === 'busy') throw err_('busy', '前に押した分を、まだ処理しています。少し待ってから、画面を読み直して確かめてください。');
      if (got) { res = JSON.parse(got); res.again = true; } else c.put(rid, 'busy', 600);
    }
    if (!res) {
      try { res = dispatch_(op, ctx); } catch (x) { if (rid) CacheService.getScriptCache().remove(rid); throw x; }
      if (rid) { try { const s = JSON.stringify(res); CacheService.getScriptCache().put(rid, s.length < 90000 ? s : JSON.stringify({ ok: res.ok !== false }), 600); } catch (x) { console.error(x); } }
    }
    // 書いたあとの最新の情報も一緒に返す（画面が「書く→読み直す」の2往復をしなくて済む）。頼まれたときだけ。
    // ログイン・登録（2.34.0）：いまできたログインの印（res.token）で、その人の情報を作る
    if (req.after && typeof req.after === 'object' && res && res.ok !== false && !has_(NO_AFTER, op)) {
      try {
        const c2 = { req: { token: res.token || req.token, viewToken: req.viewToken, device: req.device, from: req.after.from, to: req.after.to }, me: null, view: false };
        resolveSession_(c2);
        res._state = stateNow_(c2);
      } catch (x) { console.error(x); } // 作れなくても、書いた結果は返す（画面が読み直す）
    }
    lap_('after');
    return res;
  } catch (x) {
    if (x && x.appError) return { ok: false, error: x.code, message: x.message };
    try { console.error(x && x.stack ? x.stack : x); } catch (y) { /* noop */ }
    const msg = x && x.message ? String(x.message) : '';
    // 共通名簿（ライブラリ）が出した、利用者向けの文はそのまま見せる
    if (/会計アプリ|名簿|ポジション|グループ|名前|学年|役割/.test(msg) && msg.length < 200) {
      return { ok: false, error: 'roster', message: msg };
    }
    return { ok: false, error: 'server_error', message: 'サーバーでエラーが起きました。少し待ってもう一度試してください。' };
  } finally {
    // 記録の節目（A-001）：このリクエストで新しく「実施した」になった行があれば、ロックを出たここで数えて知らせる（失敗しても返事はそのまま）
    if (REQ_ && REQ_.msIns && REQ_.msIns.length) { const ins = REQ_.msIns; REQ_.msIns = null; milestonesAfter_(ins); }
    if (REQ_ && REQ_.wantT && REQ_.tOk) LAST_T_ = { pre: REQ_.pre || {}, laps: REQ_.laps || {}, reads: REQ_.reads || [], lib: REQ_.lib || 0 };
    REQ_ = null;
  }
}

/** 操作ごとの処理へ振り分ける */
function dispatch_(op, ctx) {
  switch (op) {
    case 'ping': return { ok: true, version: APP_VERSION, today: today_(), now: Date.now() }; // now：サーバーの今の時刻（画面がスマホの時計のずれを知る：D-013）
    case 'register': return opRegister_(ctx);
    case 'clipStart': return healAgain_(opClipStart_(ctx), ctx);
    case 'clipDraft': return opClipDraft_(ctx);
    case 'clipDraftDrop': return opClipDraftDrop_(ctx);
    case 'clipUpload': return healAgain_(opClipUpload_(ctx), ctx);
    case 'clips': return opClips_(ctx);
    case 'clipThumbs': return opClipThumbs_(ctx);
    case 'clipVideo': return opClipVideo_(ctx);
    case 'clipFlag': return opClipFlag_(ctx);
    case 'clipCancel': return opClipCancel_(ctx);
    case 'clipApprove': return opClipApprove_(ctx);
    case 'setIcon': return opSetIcon_(ctx);
    case 'icons': return opIcons_(ctx);
    case 'resetIcon': return opResetIcon_(ctx);
    case 'unregister': return opUnregister_(ctx);
    case 'regsAck': return opRegsAck_(ctx);
    case 'exemptRequest': return opExemptRequest_(ctx);
    case 'exemptDecide': return opExemptDecide_(ctx);
    case 'exemptCancel': return opExemptCancel_(ctx);
    case 'guestSave': return opGuestSave_(ctx);
    case 'guestDelete': return opGuestDelete_(ctx);
    case 'state': return stateNow_(ctx);
    case 'viewLogin': return opViewLogin_(ctx);
    case 'login': return opLogin_(ctx);
    case 'logout': return opLogout_(ctx);
    case 'changePin': return opChangePin_(ctx);
    case 'saveRecords': return opSaveRecords_(ctx);
    case 'saveRecordsWeek': return opSaveRecordsWeek_(ctx);
    case 'deleteRecord': return opDeleteRecord_(ctx);
    case 'saveMenu': return opSaveMenu_(ctx);
    case 'deleteMenu': return opDeleteMenu_(ctx);
    case 'saveMember': return opSaveMember_(ctx);
    case 'bulkMembers': return opBulkMembers_(ctx);
    case 'importMembers': return opImportMembers_(ctx);
    case 'setMemberActive': return opSetMemberActive_(ctx);
    case 'promote': return opPromote_(ctx);
    case 'saveExempt': return opSaveExempt_(ctx);
    case 'deleteExempt': return opDeleteExempt_(ctx);
    case 'resetPin': return opResetPin_(ctx);
    case 'logs': return opLogs_(ctx);
    case 'saveSettings': return opSaveSettings_(ctx);
    case 'memberHistory': return opMemberHistory_(ctx);
    case 'saveTemplate': return opSaveTemplate_(ctx);
    case 'deleteTemplate': return opDeleteTemplate_(ctx);
    case 'copyMenu': return opCopyMenu_(ctx);
    case 'menuArchive': return opMenuArchive_(ctx);
    case 'trash': return opTrash_(ctx);
    case 'restoreRecord': return opRestoreRecord_(ctx);
    case 'saveBody': return opSaveBody_(ctx);
    case 'workouts': return opWorkouts_(ctx);
    case 'saveWorkout': return opSaveWorkout_(ctx);
    case 'wkPRs': return opWkPRs_(ctx);
    case 'wkNames': return opWkNames_(ctx);
    case 'deleteBody': return opDeleteBody_(ctx);
    case 'saveMax': return opSaveMax_(ctx);
    case 'deleteMax': return opDeleteMax_(ctx);
    case 'stamp': return opStamp_(ctx);
    case 'pinRequest': return opPinRequest_(ctx);
    case 'dismissPinRequest': return opDismissPinRequest_(ctx);
    case 'sessions': return opSessions_(ctx);
    case 'logoutSession': return opLogoutSession_(ctx);
    case 'bulkPerms': return opBulkPerms_(ctx);
    case 'pushRegister': return opPushRegister_(ctx);
    case 'pushUnregister': return opPushUnregister_(ctx);
    case 'pushTest': return opPushTest_(ctx);
    case 'pushInbox': return opPushInbox_(ctx);
    case 'pushMove': return opPushMove_(ctx);
    case 'clientError': return opClientError_(ctx);
    case 'feedback': return opFeedback_(ctx);
    case 'feedbackList': return opFeedbackList_(ctx);
    case 'feedbackMine': return opFeedbackMine_(ctx);
    case 'feedbackDone': return opFeedbackDone_(ctx);
    case 'saveBodyGoal': return opSaveBodyGoal_(ctx);
    case 'aiAsk': return opAiAsk_(ctx);
    case 'aiProgress': return opAiProgress_(ctx);
    case 'aiStop': return opAiStop_(ctx); // 2.32.0-t17：作り直しを止める
    case 'aiFileStart': return opAiFileStart_(ctx); // 2.32.0-t9：添付を Google に置く
    case 'aiFileChunk': return opAiFileChunk_(ctx);
    case 'aiChats': return opAiChats_(ctx);
    case 'aiThread': return opAiThread_(ctx);
    case 'aiSettings': return opAiSettings_(ctx);
    case 'aiUsage': return opAiUsage_(ctx);
    case 'perfStats': return opPerfStats_(ctx);
    case 'saveExercise': return opSaveExercise_(ctx);
    case 'deleteExercise': return opDeleteExercise_(ctx);
    case 'importExercises': return opImportExercises_(ctx);
    default: throw err_('unknown_op', 'この操作はできません（アプリが古いかもしれません）。画面を読み込み直してください。');
  }
}
/** 書いたあとの最新の情報を付けない操作（読むだけ・ログインまわり・動画を送るなど） */
const NO_AFTER = { perf: 1, perfStats: 1, wkPRs: 1, wkNames: 1, workouts: 1, ping: 1, aiProgress: 1, state: 1, logout: 1, viewLogin: 1, changePin: 1, clipStart: 1, clipDraft: 1, clipDraftDrop: 1, clipUpload: 1, clipVideo: 1, clips: 1, clipThumbs: 1, icons: 1, logs: 1, sessions: 1, trash: 1, feedbackList: 1, feedbackMine: 1, memberHistory: 1, menuArchive: 1, pushInbox: 1, pushMove: 1, clientError: 1 };

/** 許可リスト（ふつうのオブジェクト）に、その名前が本当にあるか。constructor・toString などは「ない」とする（D-001） */
function has_(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function err_(code, message) {
  const e = new Error(message);
  e.appError = true; e.code = code;
  return e;
}

// ---------------------------------------------------------------------------
// 日付・時刻
// ---------------------------------------------------------------------------
// 2.31.0：アプリの「今日」は朝4時で切り替わる（夜中0〜3時台は前の日。logic.js の todayJST と同じ）
function today_() { return Utilities.formatDate(new Date(Date.now() - KLogic.DAY_START_H * 3600000), TZ, 'yyyy-MM-dd'); }
function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function nowPlusMin_(min) { return Utilities.formatDate(new Date(Date.now() + min * 60000), TZ, 'yyyy-MM-dd HH:mm:ss'); }
// 日付の計算・週の必要回数・連続・在籍の判定は、画面と同じ logic.js（このプロジェクトの「logic.gs」）を使う（F-012：ルールを1か所に）
function isDate_(s) { return KLogic.isDate(s); } // YYYY-MM-DD で、ある日付か（2月30日などは×）
function addDays_(s, n) { return KLogic.addDays(s, n); }
function dow_(s) { return KLogic.dow(s); } // 0=日
function reqDate_(v, label) {
  const s = String(v == null ? '' : v);
  if (!isDate_(s)) throw err_('bad_date', (label || '日付') + 'が正しくありません。');
  return s;
}

// ---------------------------------------------------------------------------
// スプレッドシートの読み書き
// ---------------------------------------------------------------------------
function ss_() {
  if (REQ_ && REQ_.ss) return REQ_.ss;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw err_('no_sheet', 'スプレッドシートが見つかりません。');
  if (REQ_) REQ_.ss = ss;
  return ss;
}

function decodeCell_(v, key) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, DATE_COLS[key] ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm:ss');
  if (v === null || v === undefined) return '';
  return String(v).trim();
}
function decodeField_(tkey, key, s) {
  const kind = (FIELD_ENC[tkey] || {})[key];
  if (!kind) return s;
  const map = ENC[kind];
  for (const k in map) if (map[k] === s) return k;
  if (map[s] !== undefined) return s;
  if (ENC_OLD[kind] && ENC_OLD[kind][s]) return ENC_OLD[kind][s];
  if (kind === 'bool') return (s === 'TRUE' || s === 'true' || s === '1') ? '1' : '0';
  return s;
}
function encodeField_(tkey, key, v) {
  const kind = (FIELD_ENC[tkey] || {})[key];
  let s = v === null || v === undefined ? '' : String(v);
  if (kind) {
    if (kind === 'bool') s = (v === true || s === '1' || s === 'true') ? '1' : '0';
    if (ENC[kind][s] !== undefined) s = ENC[kind][s];
  }
  if (/^[=+\-@']/.test(s)) s = "'" + s; // 「'」で始まる文字も（シートが先頭の「'」を消すため：D-004）
  return s;
}

/** シートの見出しだけ読む（列の場所）。行は読まない */
function meta_(tkey) {
  if (REQ_ && REQ_.metas && REQ_.metas[tkey]) return REQ_.metas[tkey];
  const def = DEF[tkey];
  const sheet = ss_().getSheetByName(def.name);
  if (!sheet) throw err_('no_sheet', 'シート「' + def.name + '」がありません。初期設定を実行してください。');
  const width = Math.max(sheet.getLastColumn(), 1);
  const head = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h).trim(); });
  const col = {};
  def.cols.forEach(function (c) {
    const i = head.indexOf(c[1]);
    if (i < 0) throw err_('bad_sheet', 'シート「' + def.name + '」に列「' + c[1] + '」がありません。初期設定を実行してください。');
    col[c[0]] = i;
  });
  const t = { key: tkey, sheet: sheet, col: col, width: head.length || width };
  if (REQ_) { REQ_.metas = REQ_.metas || {}; REQ_.metas[tkey] = t; }
  return t;
}
/** ある列が value の行だけ読む（大きいシート用）。まずその列だけ読んで行を探し、見つかった範囲だけ読む */
function rowsWhere_(tkey, colKey, value) { return rowsMatch_(tkey, colKey, function (v) { return v === value; }); }
/** ある列が条件に合う行だけ読む（まずその列だけ読み、合った最初の行から最後の行までを読む） */
function rowsMatch_(tkey, colKey, ok) {
  if (REQ_ && REQ_.tables[tkey]) return REQ_.tables[tkey].rows.filter(function (r) { return ok(r[colKey]); });
  const t = meta_(tkey);
  const last = t.sheet.getLastRow();
  if (last < 2) return [];
  const colVals = t.sheet.getRange(2, t.col[colKey] + 1, last - 1, 1).getValues();
  let lo = -1, hi = -1;
  colVals.forEach(function (r, i) { if (ok(decodeCell_(r[0], colKey))) { if (lo < 0) lo = i; hi = i; } });
  if (lo < 0) return [];
  const vals = t.sheet.getRange(2 + lo, 1, hi - lo + 1, t.width).getValues();
  const def = DEF[tkey], first = def.cols[0][0], out = [];
  vals.forEach(function (raw, i) {
    const o = { _r: 2 + lo + i };
    def.cols.forEach(function (c) { o[c[0]] = decodeField_(tkey, c[0], decodeCell_(raw[t.col[c[0]]], c[0])); });
    if (o[first] && ok(o[colKey])) out.push(o);
  });
  return out;
}
/** リクエストの最初に、毎回見るキャッシュの印をまとめて1回で読む（1つずつ読むと、そのたびに待つ） */
const CPRE_KEYS = ['k:roster', 'k:synced', 'k:maint', 'k:trig', 'k:clipexp', 'k:pend', 'k:pgen', 'k:sesgen'];
function cachePre_() {
  if (!REQ_) return;
  const keys = CPRE_KEYS.concat(Object.keys(DEF).map(tgenKey_));
  try { REQ_.cpre = CacheService.getScriptCache().getAll(keys) || {}; REQ_.cpreSet = {}; keys.forEach(function (k) { REQ_.cpreSet[k] = 1; }); } catch (x) { REQ_.cpre = null; }
}
/** キャッシュを読む（まとめて読んだものがあれば、それを使う） */
function cget_(k) {
  if (REQ_ && REQ_.cpre && REQ_.cpreSet[k]) return REQ_.cpre[k] || null;
  return CacheService.getScriptCache().get(k);
}
function cput_(k, v, ttl) {
  if (REQ_ && REQ_.cpre && REQ_.cpreSet[k]) REQ_.cpre[k] = v;
  CacheService.getScriptCache().put(k, v, ttl);
}
function cdel_(keys) {
  if (REQ_ && REQ_.cpre) keys.forEach(function (k) { delete REQ_.cpre[k]; });
  CacheService.getScriptCache().removeAll(keys);
}
/** スクリプトのプロパティを読む（1回のリクエストでまとめて1回だけ読む） */
function prop_(k) { const v = propsAll_()[k]; return v === undefined ? null : v; }
/** 部員の設定（筋トレのシート「部員設定」）を数分覚えておく（ログインの確認のたびに読むと遅いため）。
 *  書きかえたら印（世代）を変える。ロックの中（fresh）ではいつも読み直す */
function peopleGen_() {
  if (REQ_ && REQ_.peopleGen) return REQ_.peopleGen;
  let g = cget_('k:pgen');
  if (!g) { g = Utilities.getUuid().slice(0, 8); try { cput_('k:pgen', g, 21600); } catch (x) { /* noop */ } }
  if (REQ_) REQ_.peopleGen = g;
  return g;
}
function bumpPeopleGen_() {
  const g = Utilities.getUuid().slice(0, 8);
  try { CacheService.getScriptCache().put('k:pgen', g, 21600); } catch (x) { /* noop */ }
  if (REQ_) REQ_.peopleGen = g;
}
function peopleRows_() {
  if ((REQ_ && REQ_.tables.people) || (REQ_ && REQ_.fresh) || !REQ_) return table_('people').rows;
  const c = CacheService.getScriptCache(), key = 'k:people:' + peopleGen_();
  const hit = c.get(key);
  if (hit) { try { return JSON.parse(hit); } catch (x) { /* 読み直す */ } }
  const rows = table_('people').rows;
  try { c.put(key, JSON.stringify(rows), 600); } catch (x) { /* 大きすぎたら覚えない */ }
  return rows;
}
function table_(tkey) {
  if (REQ_ && REQ_.tables[tkey]) return REQ_.tables[tkey];
  const useC = tcacheOk_(tkey);
  const gen = useC ? tgens_()[tkey] : '';
  if (useC && !REQ_.warm) { const hit = tcacheGet_(tkey, gen); if (hit) { REQ_.tables[tkey] = hit; return hit; } }
  const def = DEF[tkey];
  const sheet = ss_().getSheetByName(def.name);
  if (!sheet) throw err_('no_sheet', 'シート「' + def.name + '」がありません。初期設定を実行してください。');
  const tr = Date.now();
  const values = sheet.getDataRange().getValues();
  if (REQ_ && REQ_.wantT) (REQ_.reads || (REQ_.reads = [])).push(tkey + ':' + (Date.now() - tr) + ':' + values.length);
  const head = values.length ? values[0].map(function (h) { return String(h).trim(); }) : [];
  const col = {};
  def.cols.forEach(function (c) {
    const i = head.indexOf(c[1]);
    if (i < 0) throw err_('bad_sheet', 'シート「' + def.name + '」に列「' + c[1] + '」がありません。初期設定を実行してください。');
    col[c[0]] = i;
  });
  const first = def.cols[0][0];
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const raw = values[r];
    const o = { _r: r + 1 };
    def.cols.forEach(function (c) { o[c[0]] = decodeField_(tkey, c[0], decodeCell_(raw[col[c[0]]], c[0])); });
    if (!o[first]) continue;
    rows.push(o);
  }
  const t = { key: tkey, sheet: sheet, col: col, width: head.length, rows: rows, lastRow: values.length };
  if (REQ_) REQ_.tables[tkey] = t;
  if (useC) tcachePut_(tkey, gen, t);
  return t;
}
/** 書きかえる前に：キャッシュから出した表なら、シートから読み直す（行の番号・最後の行を確かにする） */
function tableW_(tkey) {
  if (REQ_ && REQ_.tables[tkey] && REQ_.tables[tkey].cached) delete REQ_.tables[tkey];
  if (REQ_) { const d = REQ_.lockDepth; REQ_.lockDepth = d || 1; try { return table_(tkey); } finally { REQ_.lockDepth = d; } }
  return table_(tkey);
}

// ---------------------------------------------------------------------------
// シートの中身のキャッシュ（シートを1枚読むと、中身が少なくても約0.3秒かかるため）
//   - 表ごとに「世代」の印を持ち、書いたら印を変える（古い中身は使われなくなる）。印はキャッシュに置く
//   - 読むときは、先に印を読んでからシートを読み、その印で覚える（あとから書かれたら、その印は使われない）
//   - ロックの中（書くとき）は、いつもシートから読む。書くための行の番号を確かにするため
//   - 手でシートを直したときは onEdit が印を変える。念のため2時間で忘れる（1時間ごとの処理が読み直して覚え直す）
// ---------------------------------------------------------------------------
const TCACHE_TTL = 7200; // 1時間ごとの処理（pushHourly）が覚え直すので、ふだんは切れない
const TCACHE_SKIP = { logs: 1, clipThumbs: 1, clipsOld: 1, workouts: 1, aiChats: 1 }; // 大きくて、ふだん読まない表（トレーニング内容は、部員のページを開いたときだけ読む。AIとの会話は、AIの操作のときだけ要る行を読む：2.32.0-t17）
const TCACHE_CHUNK = 90000;
function tcacheOk_(tkey) { return !!(REQ_ && !REQ_.lockDepth && !REQ_.fresh && !REQ_.noTcache && !TCACHE_SKIP[tkey] && DEF[tkey]); }
const tgenKey_ = function (k) { return 'k:tg:' + k; };
function tgens_() {
  if (REQ_ && REQ_.tg) return REQ_.tg;
  const keys = Object.keys(DEF), out = {}, put = {};
  let got = {};
  if (REQ_ && REQ_.cpre) got = REQ_.cpre;
  else { try { got = CacheService.getScriptCache().getAll(keys.map(tgenKey_)) || {}; } catch (x) { got = {}; } }
  keys.forEach(function (k) {
    let g = got[tgenKey_(k)];
    if (!g) { g = Utilities.getUuid().slice(0, 8); put[tgenKey_(k)] = g; }
    out[k] = g;
  });
  if (Object.keys(put).length) { try { CacheService.getScriptCache().putAll(put, 21600); } catch (x) { /* 覚えられなくても、毎回シートを読むだけ */ } }
  if (REQ_) REQ_.tg = out;
  return out;
}
/** 表が書きかわった：印を変える（ロックの中なら、ロックを出るときにまとめて） */
function touch_(tkey) {
  if (REQ_ && REQ_.lockDepth) { (REQ_.touched || (REQ_.touched = {}))[tkey] = 1; return; }
  try { SpreadsheetApp.flush(); } catch (x) { /* noop */ } // 書いた内容がほかの実行から読めるようになってから印を変える
  bumpTables_([tkey]);
  bumpWrittenGens_([tkey]);
}
/** 部員設定・ログインの印を、書いた内容がシートに出たあとでもう一度変える（2.28.1）。
 *  書く前に変えた印のまま、ほかの実行がまだ古いシートを読んで覚えてしまうことがある（登録した直後に「未登録」のまま10分出た件）。
 *  書いたあと（flush のあと）にもう一度変えれば、その古い覚えは使われない */
function bumpWrittenGens_(keys) {
  try {
    if (keys.indexOf('people') >= 0) bumpPeopleGen_();
    if (keys.indexOf('sessions') >= 0) bumpSesGen_();
  } catch (x) { console.error(x); }
}
function bumpTables_(keys) {
  if (!keys.length) return;
  const o = {};
  keys.forEach(function (k) { o[tgenKey_(k)] = Utilities.getUuid().slice(0, 8); });
  try { CacheService.getScriptCache().putAll(o, 21600); } catch (x) {
    console.error(x);
    try { CacheService.getScriptCache().removeAll(Object.keys(o)); } catch (y) { /* noop */ }
  }
  if (REQ_ && REQ_.tg) keys.forEach(function (k) { REQ_.tg[k] = o[tgenKey_(k)]; });
  if (REQ_ && REQ_.cpre) Object.keys(o).forEach(function (k) { REQ_.cpre[k] = o[k]; });
}
/** シートを丸ごと書きかえたとき（バックアップから戻す・シートを作り直す）：覚えているものを全部忘れる */
function bumpAllTables_() {
  bumpTables_(Object.keys(DEF));
  try { bumpPeopleGen_(); bumpSesGen_(); CacheService.getScriptCache().remove('k:clipidx'); } catch (x) { console.error(x); }
}
const tdataKey_ = function (k, gen) { return 't:' + k + ':' + gen; };
/** 1回目に表が要るとき、覚えてある表をまとめて取り出す（キャッシュへの問い合わせを1〜2回で済ませる） */
function tcachePrefetch_() {
  if (REQ_.tpre) return REQ_.tpre;
  const g = tgens_(), keys = Object.keys(DEF).filter(function (k) { return !TCACHE_SKIP[k]; });
  const out = {};
  try {
    const c = CacheService.getScriptCache();
    const got = c.getAll(keys.map(function (k) { return tdataKey_(k, g[k]); })) || {};
    const more = [];
    keys.forEach(function (k) {
      const v = got[tdataKey_(k, g[k])];
      if (!v) return;
      if (v.charAt(0) === 'Z') out[k] = v.slice(1);
      else if (v.charAt(0) === 'N') { const n = parseInt(v.slice(1), 10); for (let i = 0; i < n; i++) more.push(tdataKey_(k, g[k]) + ':' + i); out[k] = { n: n }; }
    });
    if (more.length) {
      const got2 = c.getAll(more) || {};
      keys.forEach(function (k) {
        if (!out[k] || typeof out[k] === 'string') return;
        let z = '';
        for (let i = 0; i < out[k].n; i++) { const v = got2[tdataKey_(k, g[k]) + ':' + i]; if (!v) { z = null; break; } z += v; }
        if (z) out[k] = z; else delete out[k];
      });
    }
    Object.keys(out).forEach(function (k) { out[k] = { g: g[k], z: out[k] }; }); // どの印のときの中身か
  } catch (x) { console.error(x); }
  REQ_.tpre = out;
  return out;
}
function tcacheGet_(tkey, gen) {
  const p = tcachePrefetch_()[tkey];
  if (!p || p.g !== gen || typeof p.z !== 'string') return null;
  const z = p.z;
  try {
    const o = JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(z), 'application/x-gzip')).getDataAsString());
    const t = { key: tkey, col: o.col, width: o.width, rows: o.rows, lastRow: o.lastRow, cached: true };
    Object.defineProperty(t, 'sheet', { get: function () { return ss_().getSheetByName(DEF[tkey].name); }, configurable: true, enumerable: false });
    if (REQ_.wantT) (REQ_.reads || (REQ_.reads = [])).push(tkey + ':c');
    return t;
  } catch (x) { console.error(x); return null; }
}
function tcachePut_(tkey, gen, t) {
  try {
    const s = JSON.stringify({ col: t.col, width: t.width, rows: t.rows, lastRow: t.lastRow });
    tcachePutZ_(tkey, gen, Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(s, 'application/json')).getBytes()));
  } catch (x) { console.error(x); }
}
/** 縮めた中身 z を覚える（大きければ分けて）。期限は TCACHE_TTL */
function tcachePutZ_(tkey, gen, z) {
  try {
    const key = tdataKey_(tkey, gen), o = {};
    if (z.length <= TCACHE_CHUNK) o[key] = 'Z' + z;
    else {
      const n = Math.ceil(z.length / TCACHE_CHUNK);
      if (n > 20) return;
      for (let i = 0; i < n; i++) o[key + ':' + i] = z.slice(i * TCACHE_CHUNK, (i + 1) * TCACHE_CHUNK);
      o[key] = 'N' + n;
    }
    CacheService.getScriptCache().putAll(o, TCACHE_TTL);
  } catch (x) { console.error(x); }
}
/** シートを手で直したとき：その表の印を変える（簡単なトリガー。ほかのことはしない） */
function onEdit(e) {
  try {
    const name = e && e.range ? e.range.getSheet().getName() : '';
    const keys = Object.keys(DEF).filter(function (k) { return DEF[k].name === name; });
    if (keys.length) bumpTables_(keys);
    if (keys.indexOf('people') >= 0) bumpPeopleGen_();
    if (keys.indexOf('sessions') >= 0) bumpSesGen_();
    if (keys.indexOf('clips') >= 0) CacheService.getScriptCache().remove('k:clipidx'); // 1日1本の索引も作り直す（D-009）
  } catch (x) { /* noop */ }
  // 手で直したときも、部員向けの作り置きを作り直す（D-004）。アプリの表を直したときだけ
  try { const nm = e && e.range ? e.range.getSheet().getName() : ''; if (Object.keys(DEF).some(function (k) { return DEF[k].name === nm; })) bumpDataVersion_(); } catch (x) { /* noop */ }
}

function rowArray_(t, o) {
  const arr = [];
  for (let i = 0; i < t.width; i++) arr.push('');
  DEF[t.key].cols.forEach(function (c) { arr[t.col[c[0]]] = encodeField_(t.key, c[0], o[c[0]]); });
  return arr;
}
/** 足すだけの表（操作の記録）。シート全体を読まずに、最後の行のあとへ書く */
const APPEND_ONLY = { logs: 1, clipThumbs: 1, records: 1, clipsOld: 1, aiChats: 1 }; // 書き足すとき、まだ読んでいなければ全部を読まずに最後に足す
function insert_(tkey, objs) {
  if (!objs.length) return;
  if (tkey === 'clips' && REQ_) REQ_.clipDirty = true;
  if (tkey === 'people') bumpPeopleGen_();
  if (APPEND_ONLY[tkey] && !(REQ_ && REQ_.tables[tkey] && !REQ_.tables[tkey].cached)) { if (REQ_ && REQ_.tables[tkey]) delete REQ_.tables[tkey]; append_(tkey, objs); return; }
  const t = tableW_(tkey);
  const rows = objs.map(function (o) { return rowArray_(t, o); });
  // シートの行が足りなければ足す（新しいシートは1000行。足りないまま書くとエラーになる）
  const lack = t.lastRow + rows.length - t.sheet.getMaxRows();
  if (lack > 0) t.sheet.insertRowsAfter(t.sheet.getMaxRows(), lack + 200);
  const range = t.sheet.getRange(t.lastRow + 1, 1, rows.length, t.width);
  range.setNumberFormat('@'); // 日付や数字に勝手に変えられないよう、文字として書く
  range.setValues(rows);
  objs.forEach(function (o, i) { o._r = t.lastRow + 1 + i; t.rows.push(o); });
  t.lastRow += rows.length;
  touch_(tkey);
}
function append_(tkey, objs) {
  const def = DEF[tkey];
  const sheet = ss_().getSheetByName(def.name);
  if (!sheet) throw err_('no_sheet', 'シート「' + def.name + '」がありません。初期設定を実行してください。');
  const width = Math.max(sheet.getLastColumn(), 1);
  const head = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h).trim(); });
  const col = {};
  def.cols.forEach(function (c) {
    const i = head.indexOf(c[1]);
    if (i < 0) throw err_('bad_sheet', 'シート「' + def.name + '」に列「' + c[1] + '」がありません。初期設定を実行してください。');
    col[c[0]] = i;
  });
  const t = { key: tkey, sheet: sheet, col: col, width: width };
  const rows = objs.map(function (o) { return rowArray_(t, o); });
  const last = Math.max(sheet.getLastRow(), 1);
  const lack = last + rows.length - sheet.getMaxRows();
  if (lack > 0) sheet.insertRowsAfter(sheet.getMaxRows(), lack + 200);
  const range = sheet.getRange(last + 1, 1, rows.length, width);
  range.setNumberFormat('@');
  range.setValues(rows);
  touch_(tkey);
}
function update_(tkey, o) {
  if (tkey === 'clips' && REQ_) REQ_.clipDirty = true;
  if (tkey === 'sessions') bumpSesGen_();
  if (tkey === 'people') bumpPeopleGen_();
  const t0 = REQ_ && REQ_.tables[tkey];
  const t = (t0 && !t0.cached) ? t0 : meta_(tkey); // 1行を書きかえるだけなので、シート全部は読まない
  const cur = t.sheet.getRange(o._r, 1, 1, t.width).getValues()[0];
  DEF[tkey].cols.forEach(function (c) { cur[t.col[c[0]]] = encodeField_(tkey, c[0], o[c[0]]); });
  for (let i = 0; i < cur.length; i++) {
    if (cur[i] instanceof Date) cur[i] = Utilities.formatDate(cur[i], TZ, 'yyyy-MM-dd HH:mm:ss');
  }
  t.sheet.getRange(o._r, 1, 1, t.width).setValues([cur]);
  // 全部読んである表に、別に読んだ同じ行があれば中身をそろえる
  if (t0 && t0.rows) t0.rows.forEach(function (x) { if (x !== o && x._r === o._r) DEF[tkey].cols.forEach(function (c) { x[c[0]] = o[c[0]]; }); });
  touch_(tkey);
}
function remove_(tkey, o) {
  if (tkey === 'clips' && REQ_) REQ_.clipDirty = true;
  if (tkey === 'sessions') bumpSesGen_(); // 行が消えると、覚えておいたログイン（行の番号つき）を使わない
  if (tkey === 'people') bumpPeopleGen_();
  const t = tableW_(tkey);
  t.sheet.deleteRow(o._r);
  const r = o._r;
  t.rows = t.rows.filter(function (x) { return x !== o && x._r !== r; }); // 一部だけ読んだ行（rowsWhere_）でも消せるよう、行の番号でも比べる
  t.rows.forEach(function (x) { if (x._r > r) x._r--; });
  t.lastRow--;
  touch_(tkey);
}
function removeMany_(tkey, list) {
  list.slice().sort(function (a, b) { return b._r - a._r; }).forEach(function (o) { remove_(tkey, o); });
}

function withLock_(fn, opt) {
  const keep = !!(opt && opt.keepRoster); // 名簿（会計アプリ）を読み直さない（直前に確かめた名簿で足りるとき。読み直すと数秒かかる）
  // quiet（2.32.0-t17）：AIとの会話だけを書くとき。ほかの人の画面には出ないので、全員分の作り置き（state）は捨てない
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
  } catch (x) {
    throw err_('busy', 'いま混み合っています。少し待ってもう一度試してください。');
  }
  const outer = !(REQ_ && REQ_.lockDepth);
  if (REQ_) { REQ_.lockDepth = (REQ_.lockDepth || 0) + 1; if (outer) REQ_.touched = {}; }
  try {
    SpreadsheetApp.flush(); // ほかの実行が書いた内容を読めるように（同じ実行の中で前に読んだ内容を使い回させない）
    if (REQ_) {
      REQ_.tables = {}; REQ_.goalHist = null; REQ_.pend = null; REQ_.props = null; REQ_.cmt = null; // 下書き・「送る」のメモも、ほかの実行が書いたものを読み直す
      if (!keep) { REQ_.roster = null; REQ_.members = null; REQ_.rinfo = null; REQ_.fresh = true; }
    }
    const res = fn();
    SpreadsheetApp.flush();
    if (REQ_ && outer) { const tk = Object.keys(REQ_.touched || {}); REQ_.touched = {}; bumpTables_(tk); bumpWrittenGens_(tk); }
    if (!(opt && opt.quiet)) bumpDataVersion_();
    if (REQ_ && REQ_.clipDirty) { REQ_.clipDirty = false; try { saveClipIndex_(); } catch (x) { console.error(x); } } // 動画の行が変わった：小さな索引を作り直す（ロックの中なので確か）
    return res;
  } finally {
    if (REQ_) {
      if (!keep) { REQ_.roster = null; REQ_.members = null; } REQ_.fresh = false; REQ_.goalHist = null;
      REQ_.lockDepth = Math.max(0, (REQ_.lockDepth || 1) - 1);
      if (outer && REQ_.touched && Object.keys(REQ_.touched).length) { const tk = Object.keys(REQ_.touched); REQ_.touched = {}; try { SpreadsheetApp.flush(); } catch (x) { /* noop */ } bumpTables_(tk); bumpWrittenGens_(tk); } // 途中でエラーになっても、書いた分は忘れる
    }
    lock.releaseLock();
  }
}

/** データが変わるたびに変える印（見る人向けの返事の作り置きを使い直さないため） */
function bumpDataVersion_() {
  try {
    const v = Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    PropertiesService.getScriptProperties().setProperty('DV', v);
    if (REQ_ && REQ_.props) REQ_.props.DV = v;
  } catch (x) { /* noop */ }
}
function dataVersion_() { return prop_('DV') || '0'; }

function setting_(key) {
  const row = table_('settings').rows.filter(function (r) { return r.key === key; })[0];
  return row ? row.value : '';
}
/** 週の目標回数（週◯回以上がマスト）。設定が無ければ3 */
const DEFAULT_WEEK_GOAL = 3;
function goalNum_(v) { v = parseInt(v, 10); return v >= 1 && v <= 7 ? v : DEFAULT_WEEK_GOAL; }
/**
 * 週の目標回数の移り変わり [{from: 月曜の日付, goal}]（古い順）。それぞれの週は、その週の回数で数える。
 * 移り変わりが無い（v2.20 まで）ときは、今の設定がずっと続いていたことにする
 */
/** 集計を始める日（設定 countFrom）。それより前の記録は数えない（消さない）。週の目標は、そのあとの最初の月曜の週から */
function countFrom_() { const v = setting_('countFrom') || ''; return isDate_(v) ? v : ''; }
/** 通知の日付は画面と同じ「11/7」（月日に0を付けない：C-015） */
function md_(date) { const a = String(date).split('-'); return (+a[1]) + '/' + (+a[2]); }
function goalHist_() {
  if (REQ_ && REQ_.goalHist) return REQ_.goalHist;
  let list = [];
  const raw = setting_('weekGoalHist');
  if (raw) {
    try { list = JSON.parse(raw).filter(function (x) { return x && isDate_(String(x.from)) && goalNum_(x.goal) === Number(x.goal); }); } catch (x) { list = []; }
  }
  if (!list.length) list = [{ from: OLD_DATE, goal: goalNum_(setting_('weekGoal')) }];
  list = list.map(function (x) { return { from: String(x.from), goal: Number(x.goal) }; }).sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
  if (REQ_) REQ_.goalHist = list;
  return list;
}
/** その週（月曜の日付）の目標回数 */
function weekGoalAt_(ws) { return KLogic.goalAt(goalHist_(), ws, DEFAULT_WEEK_GOAL); } // 画面と同じ（logic.js）
/** 今週の目標回数 */
function weekGoal_() { return weekGoalAt_(weekStartOf_(today_())); }
function setSetting_(key, value) {
  const row = table_('settings').rows.filter(function (r) { return r.key === key; })[0];
  if (row) { row.value = value; update_('settings', row); } else insert_('settings', [{ key: key, value: value }]);
}

function log_(me, action, detail) {
  insert_('logs', [logRow_(me, action, detail)]);
}
function logRow_(me, action, detail) {
  return { at: now_(), actorId: me ? me.id : '', actorName: me ? me.name : '', role: me ? ENC.perm[me.perm] || '' : '', action: action, detail: detail };
}

// ---------------------------------------------------------------------------
// 共通名簿（ライブラリ KurfcRoster）
// ---------------------------------------------------------------------------
function rosterLib_() {
  if (typeof KurfcRoster === 'undefined') {
    throw err_('no_roster', '共通名簿（ライブラリ KurfcRoster）が追加されていません。Apps Script のエディタで追加してください。');
  }
  return KurfcRoster;
}
// 名簿とポジションは覚えておく（会計アプリのシートを全部読むと2秒くらいかかる）。筋トレアプリから名簿を書き換えたときは、すぐ忘れる。
// 2.33.0-t2：前は10分で忘れていたので、10分だれも使わないと、次に開いた人が読み直しを待っていた。今は6時間覚えておき、1分以上たっていたら名簿の「版」だけを確かめる。
// 版は、会計アプリ・筋トレアプリのどちらで直しても、部員シートを手で直しても変わる。ちがっていれば読み直すので、会計アプリで直した名簿は1分以内に出る（前は最大10分）。
// 版が変わらない直し方（行ごと消した・シートの版の履歴から戻した など）のために、1時間ごとの処理（pushHourly）がリクエストの外で全部を読み直す。
// ロックの中（保存するとき）は、いつもライブラリから読み直す
const ROSTER_TTL = 21600, ROSTER_VER_MS = 60000;
const ROSTER_SYNC_TTL = 600; // 名簿の変化を取り込む確かめ（syncRoster_）は、今までどおり10分ごと
function rosterInfo_() {
  if (REQ_ && REQ_.rinfo) return REQ_.rinfo;
  let info = null;
  if (!(REQ_ && REQ_.fresh)) {
    const hit = cget_('k:roster');
    if (hit) { try { info = JSON.parse(hit); } catch (x) { info = null; } }
    if (info && !info.stale) info = rosterSame_(info);
  }
  if (!info) info = rosterRead_();
  if (REQ_) REQ_.rinfo = info;
  return info;
}
/** 覚えてある名簿を、まだ使ってよいか。1分以内に確かめてあればそのまま。たっていれば版を見て、同じなら使い、ちがう・確かめられないなら null（読み直す） */
function rosterSame_(info) {
  const now = Date.now();
  if (!info.ver || !(now - info.at < ROSTER_TTL * 1000)) return null; // 前の版が覚えたもの・6時間たったもの（1時間ごとの処理が止まっているとき）
  if (now - info.vAt < ROSTER_VER_MS && now >= info.vAt) return info;
  let v = '';
  try { v = String(rosterLib_().version()); } catch (x) { console.error(x); }
  if (REQ_) REQ_.lib = Date.now() - now;
  if (v !== info.ver) return null;
  info.vAt = now;
  try { cput_('k:roster', JSON.stringify(info), ROSTER_TTL); } catch (x) { /* 覚えられなくても動く */ }
  return info;
}
/** 名簿を全部読んで覚える。読めなければ、最後に読めた控えで動く */
function rosterRead_() {
  const tl = Date.now();
  let info = null;
  try {
    const ver = String(rosterLib_().version()); // 版を先に読む：読んでいる間に名簿が変わったら、次に確かめたときに読み直す
    const list = rosterLib_().list(), pos = rosterLib_().positions();
    info = { list: list, pos: pos, sig: sha256Hex_(JSON.stringify([list, pos])).slice(0, 16), ver: ver, at: tl, vAt: tl };
    rosterBakSave_(info);
    if (prop_('ROSTER_DOWN')) rosterUp_();
    try { cput_('k:roster', JSON.stringify(info), ROSTER_TTL); } catch (x) { /* 覚えられなくても動く */ }
  } catch (x) {
    // 名簿が読めない（会計アプリの見出し・共有・Google の障害など）：最後に読めた控えで動き、管理者に知らせる（F-026）
    const bak = rosterBakLoad_();
    if (!bak) throw x;
    info = { list: bak.list, pos: bak.pos, sig: bak.sig, stale: bak.at };
    rosterDown_(bak.at, x);
    try { cput_('k:roster', JSON.stringify(info), ROSTER_STALE_TTL); } catch (y) { /* noop */ }
  }
  if (REQ_) REQ_.lib = Date.now() - tl;
  return info;
}
// ---- 名簿の控え（F-026）：名簿が読めるたびに、変わっていればこのスプレッドシートの「名簿の控え」に残す ----
const ROSTER_BAK_SHEET = '名簿の控え', ROSTER_STALE_TTL = 60; // 控えで動いているあいだは、1分ごとに名簿を読み直してみる
function rosterBakSave_(info) {
  try {
    if (prop_('ROSTER_BAK_SIG') === info.sig) return;
    const ss = ss_();
    let sh = ss.getSheetByName(ROSTER_BAK_SHEET);
    if (!sh) { sh = ss.insertSheet(ROSTER_BAK_SHEET); try { sh.hideSheet(); } catch (x) { /* 見えていても動く */ } }
    const json = JSON.stringify({ list: info.list, pos: info.pos, sig: info.sig, at: now_() });
    const parts = [];
    for (let i = 0; i < json.length; i += 40000) parts.push(['j' + json.slice(i, i + 40000)]); // 頭に1文字つけて、「=」などで始まっても式にならないように
    const last = sh.getLastRow();
    if (last > 0) sh.getRange(1, 1, last, 1).clearContent();
    sh.getRange(1, 1, parts.length, 1).setValues(parts);
    PropertiesService.getScriptProperties().setProperty('ROSTER_BAK_SIG', info.sig);
    if (REQ_ && REQ_.props) REQ_.props.ROSTER_BAK_SIG = info.sig;
  } catch (x) { console.error(x); } // 控えを残せなくても、ふだんの動きは止めない
}
function rosterBakLoad_() {
  try {
    const sh = ss_().getSheetByName(ROSTER_BAK_SHEET);
    const last = sh ? sh.getLastRow() : 0;
    if (!last) return null;
    const b = JSON.parse(sh.getRange(1, 1, last, 1).getValues().map(function (r) { return String(r[0]).slice(1); }).join(''));
    return b && Array.isArray(b.list) && b.list.length ? b : null;
  } catch (x) { console.error(x); return null; }
}
/** 名簿が読めない：管理者のホームに出す（ROSTER_DOWN）。「管理者へのお知らせ」の通知は1日1回まで */
function rosterDown_(bakAt, x) {
  try {
    const p = PropertiesService.getScriptProperties();
    let cur = null;
    try { cur = JSON.parse(prop_('ROSTER_DOWN') || 'null'); } catch (y) { cur = null; }
    const v = JSON.stringify({ since: cur && cur.since || now_(), at: bakAt, msg: String(x && x.message || x || '').slice(0, 160) });
    p.setProperty('ROSTER_DOWN', v);
    if (REQ_ && REQ_.props) REQ_.props.ROSTER_DOWN = v;
    if (prop_('ROSTER_ALERT_DAY') !== today_()) {
      p.setProperty('ROSTER_ALERT_DAY', today_());
      if (REQ_ && REQ_.props) REQ_.props.ROSTER_ALERT_DAY = today_();
      notifyAdmins_('⚠️ 名簿が読めません', '会計アプリの部員シートが読めないため、' + String(bakAt).slice(5, 16).replace('-', '/') + ' に読めた名簿で動いています。部員シートの見出しや共有を確かめてください。', './');
    }
  } catch (y) { console.error(y); }
}
function rosterUp_() {
  try {
    PropertiesService.getScriptProperties().deleteProperty('ROSTER_DOWN');
    if (REQ_ && REQ_.props) delete REQ_.props.ROSTER_DOWN;
  } catch (x) { console.error(x); }
}
function rosterDownInfo_() { try { return JSON.parse(prop_('ROSTER_DOWN') || 'null'); } catch (x) { return null; } }
/** 筋トレアプリから名簿を書き換えたあとに呼ぶ */
function rosterChanged_() {
  try { cdel_(['k:roster']); } catch (x) { /* noop */ }
  if (REQ_) REQ_.rinfo = null; // このリクエストの中の一覧（REQ_.roster）は今までどおり。読み直すときは REQ_.roster = null にする
}
function rosterAdd_(people) { noRosterWriteInTest_(); const r = rosterLib_().add(people); rosterChanged_(); return r; }
function rosterUpdate_(id, patch) { noRosterWriteInTest_(); const r = rosterLib_().update(id, patch); rosterChanged_(); return r; }
function roster_() {
  if (REQ_ && REQ_.roster) return REQ_.roster;
  const list = rosterInfo_().list;
  if (REQ_) REQ_.roster = list;
  return list;
}
function positionsList_() {
  if (REQ_ && REQ_.positions) return REQ_.positions;
  const p = rosterInfo_().pos;
  if (REQ_) REQ_.positions = p;
  return p;
}
function positionCodes_() { return positionsList_().map(function (p) { return p.code; }); }
function nameKey_(s) { return String(s || '').replace(/[\s　]+/g, ''); }

/** 名簿＋筋トレの設定を合わせた部員一覧 */
function members_() {
  if (REQ_ && REQ_.members) return REQ_.members;
  const sets = {};
  const prow = peopleRows_();
  prow.forEach(function (s) { sets[s.id] = s; });
  const seen = {};
  const list = roster_().map(function (r) {
    seen[r.id] = 1;
    return mergeMember_(r, sets[r.id] || null);
  });
  // 名簿から消された人（会計アプリで行ごと削除）は、筋トレの記録を見られるように控えの名前で残す
  prow.forEach(function (s) {
    if (seen[s.id]) return;
    list.push(mergeMember_({ id: s.id, name: s.nameMemo || s.id, grade: '', role: '部員', active: false, order: 99999,
      group: '', position: '', subPositions: [], player: true, finance: false, gone: true }, s));
  });
  if (REQ_) REQ_.members = list;
  return list;
}
function mergeMember_(r, s) {
  return {
    id: r.id, name: r.name, grade: r.grade, clubRole: r.role, active: !!r.active, order: Number(r.order) || 0,
    group: r.group || '', position: r.position || '', subs: (r.subPositions || []).slice(), player: !!r.player, finance: !!r.finance,
    gone: !!r.gone,
    mode: (s && s.mode) || 'self', perm: memberPerm_(r, s), start: (s && s.start) || '', left: (s && s.left) || '',
    autoLeader: autoLeader_(r, s), set: s
  };
}
/** 名簿の役割が「主将」「副主将」の在籍の選手は、権限が一般部員でも、アプリの権限も主将・副主将（メニューを作れる・免除を認める）として扱う。
 *  部員設定の権限は書き換えない（副主将でなくなれば元に戻る）。管理者・マネージャーの人はそのまま */
// 権限は、管理者だけ「部員設定」で付け、ほかは会計アプリの名簿の役割どおり（主将・副主将・マネージャー）。
// 部員設定に残っている「主将」「副主将」「マネージャー」は使わない（名簿と二重にならないように）
const ROLE_PERM = { '主将': 'captain', '副主将': 'leader', 'マネージャー': 'manager' };
function rolePerm_(r) {
  const p = ROLE_PERM[r && r.role];
  if (!p || !r.active || r.gone) return '';
  return p === 'manager' || r.player ? p : ''; // 主将・副主将は選手だけ
}
/** 権限が名簿の役割で決まっているか（管理者でない・役割が主将／副主将／マネージャー） */
function autoLeader_(r, s) { return ((s && s.perm) || '') !== 'admin' && !!rolePerm_(r); }
function memberPerm_(r, s) { return ((s && s.perm) || '') === 'admin' ? 'admin' : (rolePerm_(r) || 'member'); }
/** 部員（members_ の形）の権限を、部員設定の行から決め直す */
function permOf_(m, s) { return memberPerm_({ role: m.clubRole, active: m.active, gone: m.gone, player: m.player }, s); }
function memberById_(id) {
  return members_().filter(function (m) { return m.id === String(id); })[0] || null;
}
/** 動画の特例（2.32.0）：選手でない人（マネージャーなど）でも、管理者が付けると動画を出せて「実施した」が数えられる。
 *  回数・ランキング・称号には入るが、週の目標（マスト）・落ちてきている人・免除には入らない（logic.js の extra） */
function extra_(m) { return !!(m && !m.player && m.active && !m.gone && m.set && m.set.clipOk === '1'); }
/** 筋トレを数える人（選手か、動画の特例の人） */
function counted_(m) { return !!(m && (m.player || extra_(m))); }
/** 筋トレの設定の行。なければ作る（ロックの中で呼ぶ） */
function peopleRow_(m) {
  if (m.set) return m.set;
  const now = now_();
  // 名簿の役割（主将・副主将・マネージャー）で決まる権限は書かない（書くと役割を外しても残る：A-013）
  const row = { id: m.id, nameMemo: m.name, mode: m.mode, perm: m.perm === 'admin' ? 'admin' : 'member', start: m.start, left: m.left,
    pinHash: '', pinSalt: '', mustChange: '0', failCount: '0', lockUntil: '', createdAt: now, updatedAt: '', pinReqAt: '' };
  insert_('people', [row]);
  m.set = row;
  return row;
}

/**
 * 名簿の変化を筋トレ側に取り込む（毎回のリクエストの最初）。
 *   - 在籍が外れた人に退部日を入れる／戻った人の退部日を消す
 *   - グループ・ポジションの変更を「設定変更履歴」に今日から記録する（過去の集計は変えない）
 *   - 名前の控えを最新にする
 * 変える必要があるときだけロックを取って書く。
 */
function syncRoster_() {
  // 名簿が前に確かめたときと同じなら、10分のあいだは確かめ直さない（筋トレアプリの中の変更は、その操作が自分で履歴を足す）
  if (cget_('k:synced') === rosterInfo_().sig) return;
  syncRosterNow_();
  try { cput_('k:synced', rosterInfo_().sig, ROSTER_SYNC_TTL); } catch (x) { /* noop */ }
}
// 名簿を一度でも全部取り込んだか（ROSTER_SYNCED）。取り込んだあとに名簿に増えた人だけ、その日を開始日にする（D-001）
function rosterSynced_() { return prop_('ROSTER_SYNCED') === '1'; }
function markRosterSynced_() {
  if (rosterSynced_()) return;
  PropertiesService.getScriptProperties().setProperty('ROSTER_SYNCED', '1');
  if (REQ_ && REQ_.props) REQ_.props.ROSTER_SYNCED = '1';
}
function syncRosterNow_() {
  if (!needsSync_()) { markRosterSynced_(); return; }
  withLock_(function () {
    if (!needsSync_()) { markRosterSynced_(); return; }
    const today = today_(), now = now_();
    const hist = historyIndex_();
    const first = !rosterSynced_(); // はじめての取り込み（名簿の全員）。このときは開始日を入れない
    const newHist = [];
    let activeChanged = false;
    members_().forEach(function (m) {
      if (m.gone) {
        if (m.set && !m.set.left) { m.set.left = today; m.set.updatedAt = now; update_('people', m.set); activeChanged = true; }
        return;
      }
      if (!m.active && !m.left) { const s = peopleRow_(m); s.left = today; s.updatedAt = now; update_('people', s); m.left = today; activeChanged = true; }
      if (m.active && m.left) {
        absenceExempt_(m, m.left, ''); // 離れていた期間は「在籍なし」の免除（D-002）
        const s = peopleRow_(m); s.left = ''; s.updatedAt = now; update_('people', s); m.left = ''; activeChanged = true;
      }
      if (m.set && m.set.nameMemo !== m.name) { m.set.nameMemo = m.name; update_('people', m.set); }
      const list = hist[m.id];
      const last = list && list.length ? list[list.length - 1] : null;
      if (!last) {
        // 会計アプリの名簿に新しく増えた人：今日から記録の対象（入部前の週を「届かず」に数えない。D-001）
        if (!first && !m.start) { const s = peopleRow_(m); s.start = today; s.updatedAt = now; update_('people', s); m.start = today; }
        newHist.push({ memberId: m.id, effDate: m.start || OLD_DATE, group: m.group, mode: m.mode, position: m.position, subPositions: m.subs.join(','), by: '', at: now });
      } else if (histDiffers_(last, m)) {
        addHistory_(m, today, now, '', hist, newHist);
      }
    });
    insert_('history', newHist);
    markRosterSynced_();
    if (newHist.length || activeChanged) refreshFutureTargets_(); // 会計アプリで在籍を外す・戻すときも、今日以降のメニューの対象を作り直す（D-009）
  });
}
function needsSync_() {
  const hist = historyIndex_();
  return members_().some(function (m) {
    if (m.gone) return !!(m.set && !m.set.left);
    if (!m.active && !m.left) return true;
    if (m.active && m.left) return true;
    if (m.set && m.set.nameMemo !== m.name) return true;
    const list = hist[m.id];
    const last = list && list.length ? list[list.length - 1] : null;
    return !last || histDiffers_(last, m);
  });
}
function histDiffers_(h, m) {
  return h.group !== m.group || h.position !== m.position || h.subPositions !== m.subs.join(',') || h.mode !== m.mode;
}
/**
 * 今日から適用する履歴を足す（今日の分がすでにあれば書き換える）。
 * ただし、まだだれも設定していない人（履歴が自動で作ったものだけ）を管理者が初めて設定したときは、
 * 「最初の設定」として前の日付にもさかのぼって使う（設定前の状態には意味がないため）。
 */
function addHistory_(m, today, now, by, hist, pending) {
  const list = hist[m.id] || [];
  if (by && list.length && list.every(function (h) { return !h.by && h._r; })) {
    const base = list[0];
    Object.assign(base, { group: m.group, mode: m.mode, position: m.position, subPositions: m.subs.join(','), by: by, at: now });
    update_('history', base);
    removeMany_('history', list.slice(1));
    hist[m.id] = [base];
    return;
  }
  const todays = list.filter(function (h) { return h.effDate === today && h._r; })[0];
  const row = { memberId: m.id, effDate: today, group: m.group, mode: m.mode, position: m.position, subPositions: m.subs.join(','), by: by, at: now };
  if (todays) { Object.assign(todays, row); update_('history', todays); return; }
  const p = pending ? pending.filter(function (h) { return h.memberId === m.id && h.effDate === today; })[0] : null;
  if (p) { Object.assign(p, row); return; }
  if (pending) pending.push(row); else insert_('history', [row]);
}

// ---------------------------------------------------------------------------
// 初期設定・移行
// ---------------------------------------------------------------------------
// シートの形の版が、このコードの版と同じか新しければ何もしない（F-004：古い版のコードに戻したとき、新しい列を消したり作り直したりしない）
function schemaUpToDate_(v) { return v !== null && v !== undefined && v !== '' && Number(v) >= Number(SCHEMA_VERSION); }
function ensureSchema_() {
  const props = PropertiesService.getScriptProperties();
  if (schemaUpToDate_(REQ_ ? prop_('SCHEMA') : props.getProperty('SCHEMA'))) return;
  withLock_(function () {
    if (schemaUpToDate_(props.getProperty('SCHEMA'))) return;
    prepareSheets_();
    migrateV1_();
    props.setProperty('SCHEMA', SCHEMA_VERSION);
  });
}

function prepareSheets_() {
  const ss = ss_();
  Object.keys(DEF).forEach(function (k) {
    const def = DEF[k];
    let sh = ss.getSheetByName(def.name);
    if (!sh) sh = ss.insertSheet(def.name);
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setNumberFormat('@');
    const lastCol = sh.getLastColumn();
    const head = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
    const missing = def.cols.filter(function (c) { return head.indexOf(c[1]) < 0; }).map(function (c) { return c[1]; });
    if (missing.length) sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing]);
    sh.setFrozenRows(1);
  });
  bumpAllTables_();
  const blank = ss.getSheetByName('シート1') || ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  if (REQ_) REQ_.tables = {};
}

/** v1（筋トレ専用の「部員」シート）から、共通名簿＋「部員設定」へ移す。何度呼んでもよい */
function migrateV1_() {
  const ss = ss_();
  const old = ss.getSheetByName('部員');
  if (!old) return;
  const values = old.getDataRange().getValues();
  const head = (values[0] || []).map(function (h) { return String(h).trim(); });
  const ix = function (name) { return head.indexOf(name); };
  if (ix('ID') < 0 || ix('名前') < 0) return;
  const lib = rosterLib_();
  const roster = lib.list();
  const byKey = {};
  roster.forEach(function (r) { byKey[nameKey_(r.name)] = r; });
  const map = {}; // 旧ID → 新ID
  const sets = {};
  table_('people').rows.forEach(function (s) { sets[s.id] = s; });
  const now = now_();
  const rev = function (kind, s) { const m = ENC[kind]; for (const k in m) if (m[k] === s) return k; return m[s] !== undefined ? s : ''; };
  for (let r = 1; r < values.length; r++) {
    const v = values[r];
    const oldId = String(v[ix('ID')] || '').trim();
    const name = String(v[ix('名前')] || '').trim();
    if (!oldId || !name) continue;
    const get = function (h) { const i = ix(h); return i >= 0 ? String(v[i] instanceof Date ? Utilities.formatDate(v[i], TZ, 'yyyy-MM-dd') : v[i]).trim() : ''; };
    let rr = byKey[nameKey_(name)];
    if (!rr) {
      const player = get('選手') !== 'いいえ';
      const res = lib.add([{ name: name, group: player ? get('グループ') : '', role: player ? '部員' : 'マネージャー' }]);
      rr = res.added[0] || roster.filter(function (x) { return x.id === (res.skipped[0] || {}).id; })[0];
      if (!rr) continue;
      byKey[nameKey_(name)] = rr;
    }
    map[oldId] = rr.id;
    if (sets[rr.id]) continue;
    const row = {
      id: rr.id, nameMemo: rr.name, mode: rev('mode', get('取り組み方')) || 'self', perm: rev('perm', get('権限')) || 'member',
      start: get('開始日'), left: get('退部日'),
      pinHash: get('暗証番号ハッシュ'), pinSalt: get('ソルト'), mustChange: get('要変更') === 'はい' ? '1' : '0',
      failCount: get('失敗回数') || '0', lockUntil: get('ロック解除'), createdAt: get('作成日時') || now, updatedAt: now
    };
    insert_('people', [row]);
    sets[rr.id] = row;
  }
  // 記録・履歴・メニュー・ログインの部員IDを付け替える
  const remap = function (id) { return map[id] || id; };
  table_('records').rows.forEach(function (x) {
    const n = { memberId: remap(x.memberId), createdBy: remap(x.createdBy), updatedBy: remap(x.updatedBy) };
    if (n.memberId !== x.memberId || n.createdBy !== x.createdBy || n.updatedBy !== x.updatedBy) { Object.assign(x, n); update_('records', x); }
  });
  table_('history').rows.forEach(function (x) {
    const n = { memberId: remap(x.memberId), by: remap(x.by) };
    if (n.memberId !== x.memberId || n.by !== x.by) { Object.assign(x, n); update_('history', x); }
  });
  table_('menus').rows.forEach(function (x) {
    const t = x.targets ? x.targets.split(',').map(remap).join(',') : '';
    const n = { targets: t, createdBy: remap(x.createdBy), updatedBy: remap(x.updatedBy), deletedBy: remap(x.deletedBy) };
    if (n.targets !== x.targets || n.createdBy !== x.createdBy || n.updatedBy !== x.updatedBy || n.deletedBy !== x.deletedBy) { Object.assign(x, n); update_('menus', x); }
  });
  table_('sessions').rows.forEach(function (x) {
    if (map[x.memberId]) { x.memberId = map[x.memberId]; update_('sessions', x); }
  });
  let name = '旧_部員（v1）';
  for (let i = 2; ss.getSheetByName(name); i++) name = '旧_部員（v1）' + i;
  old.setName(name);
  insert_('logs', [logRow_(null, '共通名簿へ移行', Object.keys(map).length + '人')]);
  if (REQ_) { REQ_.members = null; REQ_.roster = null; }
}

// ---------------------------------------------------------------------------
// 認証
// ---------------------------------------------------------------------------
function sha256Hex_(s) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += ('0' + (bytes[i] & 0xff).toString(16)).slice(-2);
  return hex;
}
function pinHash_(salt, pin) {
  let h = salt + ':' + pin;
  for (let i = 0; i < HASH_ROUNDS; i++) h = sha256Hex_(salt + ':' + h);
  return h;
}
function randomHex_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); }
function randomPin_() {
  const n = parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) % 1000000;
  return ('000000' + n).slice(-6);
}
function checkPinFormat_(pin) {
  if (typeof pin !== 'string' || pin.length < PIN_MIN || pin.length > PIN_MAX || !/^[\x21-\x7e]+$/.test(pin)) {
    throw err_('bad_pin', '暗証番号は半角' + PIN_MIN + '文字以上にしてください。');
  }
  if (weakPin_(pin)) throw err_('weak_pin', '当てられやすい暗証番号です（同じ文字の並び・123456 のような連番・くり返し・生年月日の形など）。ほかの番号にしてください。');
}
// 当てられやすい暗証番号（E-008）。新しく登録・変更するときだけ断る（今使っている番号はそのまま使える）
const WEAK_PINS = { password: 1, passw0rd: 1, qwerty: 1, qwertyui: 1, asdfgh: 1, zxcvbn: 1, abc123: 1, a12345: 1, iloveyou: 1, kurfc: 1, rugby1: 1 };
function weakPin_(pin) {
  const p = String(pin).toLowerCase();
  if (WEAK_PINS[p]) return true;
  if (/^(.)\1+$/.test(p)) return true; // 000000・aaaaaa
  // 連番（123456・654321・abcdef・901234 のような一周も）
  let up = true, down = true;
  for (let i = 1; i < p.length; i++) {
    const d = p.charCodeAt(i) - p.charCodeAt(i - 1);
    if (!(d === 1 || (p[i] === '0' && p[i - 1] === '9'))) up = false;
    if (!(d === -1 || (p[i] === '9' && p[i - 1] === '0'))) down = false;
  }
  if (up || down) return true;
  // 2〜3文字のくり返し（121212・123123・abab12 は除く）
  for (let k = 2; k <= 3; k++) { if (p.length % k === 0 && p === p.slice(0, k).repeat(p.length / k)) return true; }
  // 生年月日の形（19xx・20xx 年の8けた）
  const m = p.match(/^(19|20)(\d{2})(\d{2})(\d{2})$/);
  if (m && +m[3] >= 1 && +m[3] <= 12 && +m[4] >= 1 && +m[4] <= 31) return true;
  return false;
}
// 部全体の暗証番号のまちがい（E-008）。10分ごとに数え、30回になったら管理者に知らせる（1日1回）。
// 2.31.1：部全体のログインを止めるのはやめた（いたずらで全員が入れなくなるため：D-006）。かわりに1人ずつのロックを長くする（lockMinutes_）
const LOGIN_FAIL_MAX = 30;
function loginFailKey_() { return 'lf:' + now_().slice(0, 15); }
function loginFail_() {
  try {
    const c = CacheService.getScriptCache(), k = loginFailKey_();
    const n = parseInt(c.get(k) || '0', 10) + 1;
    c.put(k, String(n), 1200);
    if (n === LOGIN_FAIL_MAX) {
      const day = today_(), p = PropertiesService.getScriptProperties();
      if (p.getProperty('LF_ALERT_DAY') !== day) {
        p.setProperty('LF_ALERT_DAY', day);
        notifyAdmins_('暗証番号のまちがいが続いています', '10分のあいだに' + LOGIN_FAIL_MAX + '回まちがいがありました。まちがえた人の名前ごとにロックしています（続くほど長く）。心当たりがなければ、操作履歴を確かめてください。', './#settings');
      }
    }
  } catch (x) { console.error(x); }
}
function meOf_(m) {
  return { id: m.id, name: m.name, perm: m.perm, mustChange: !!(m.set && m.set.mustChange === '1') };
}
function canLogin_(m) {
  return !!(m && m.active && !m.gone && (STAFF[m.perm] || setlogOn_()) && m.set && m.set.pinHash);
}

/** ログインの行を数分覚えておく（毎回ログインのシートを全部読むと遅いため）。
 *  ログインの行が消えたり変わったりしたら印（世代）を変えて、覚えたものを全部使わなくする */
const SES_CACHE_SEC = 600;
function sesGen_() {
  if (REQ_ && REQ_.sesGen) return REQ_.sesGen;
  let g = cget_('k:sesgen');
  if (!g) { g = Utilities.getUuid().slice(0, 8); try { cput_('k:sesgen', g, 21600); } catch (x) { /* noop */ } }
  if (REQ_) REQ_.sesGen = g;
  return g;
}
function bumpSesGen_() {
  const g = Utilities.getUuid().slice(0, 8);
  try { CacheService.getScriptCache().put('k:sesgen', g, 21600); } catch (x) { /* noop */ }
  if (REQ_) REQ_.sesGen = g;
}
function findSession_(h) {
  const c = CacheService.getScriptCache(), key = 'k:s:' + sesGen_() + ':' + h.slice(0, 40);
  const hit = c.get(key);
  if (hit) { try { const o = JSON.parse(hit); if (o && o.tokenHash === h) return o; } catch (x) { /* 読み直す */ } }
  const s = table_('sessions').rows.filter(function (r) { return r.tokenHash === h && r.kind === 'staff'; })[0];
  if (s) { try { c.put(key, JSON.stringify(s), SES_CACHE_SEC); } catch (x) { /* noop */ } }
  return s || null;
}
function resolveSession_(ctx) {
  const req = ctx.req;
  const now = now_();
  if (req.token && typeof req.token === 'string') {
    const h = sha256Hex_(req.token);
    const t0 = Date.now();
    const s = findSession_(h);
    if (REQ_ && REQ_.pre) REQ_.pre.sesFind = Date.now() - t0;
    if (s && s.expiresAt > now) {
      if (isGuestId_(s.memberId)) {
        const g = guestById_(s.memberId);
        if (g) { ctx.me = guestMe_(g); ctx.session = s; }
      } else {
        const m = memberById_(s.memberId);
        if (canLogin_(m)) { ctx.me = meOf_(m); ctx.session = s; }
      }
      if (ctx.me && setlogOn_()) extendSession_(s);
    }
  }
  if (req.viewToken && typeof req.viewToken === 'string') {
    // 合言葉のトークンは、確かめた結果を10分覚えておく（合言葉を変えると印が変わって無効になる）
    const h2 = sha256Hex_(req.viewToken);
    const c = CacheService.getScriptCache(), ck = 'k:vt:' + (prop_('VIEWGEN') || '0') + ':' + h2.slice(0, 32);
    const hit = c.get(ck);
    if (hit) { if (hit > now) ctx.view = true; }
    else {
      const v = table_('sessions').rows.filter(function (r) { return r.tokenHash === h2 && r.kind === 'view'; })[0];
      if (v && v.expiresAt > now) { ctx.view = true; try { c.put(ck, v.expiresAt, 600); } catch (x) { /* noop */ } }
    }
  }
}

function requireRole_(ctx, perms) {
  if (!ctx.me) throw err_('auth', 'ログインが必要です。');
  // 主将は、副主将（leader）ができることはすべてできる
  if (perms.indexOf(ctx.me.perm) < 0 && !(ctx.me.perm === 'captain' && perms.indexOf('leader') >= 0)) throw err_('forbidden', 'この操作をする権限がありません。');
  return ctx.me;
}

function staffList_() {
  return members_().filter(canLogin_).map(function (m) { return { id: m.id, name: m.name, perm: m.perm }; });
}

function killSessions_(memberId, keepHash) {
  removeMany_('sessions', table_('sessions').rows.filter(function (r) { return r.memberId === memberId && r.tokenHash !== keepHash; }));
}

function opLogin_(ctx) {
  const id = String(ctx.req.memberId || '');
  const pin = String(ctx.req.pin == null ? '' : ctx.req.pin);
  if (isGuestId_(id)) return guestLogin_(ctx, id, pin);
  return withLock_(function () {
    const m = memberById_(id);
    const bad = err_('login_failed', '暗証番号が違います。');
    if (!canLogin_(m)) throw bad;
    const s = m.set;
    const now = now_();
    if (s.lockUntil && s.lockUntil > now) {
      throw err_('locked', '暗証番号を続けてまちがえたため、' + lockUntilLabel_(s.lockUntil) + ' までログインできません。');
    }
    if (pinHash_(s.pinSalt, pin) !== s.pinHash) {
      const n = countBadPin_(s);
      update_('people', s);
      log_(meOf_(m), 'ログイン失敗', n + '回目');
      loginFail_();
      throw loginBadPin_(n, s.lockUntil);
    }
    s.failCount = '0'; s.lockUntil = '';
    update_('people', s);
    removeMany_('sessions', table_('sessions').rows.filter(function (r) { return r.expiresAt <= now; }));
    const token = randomHex_();
    insert_('sessions', [{ tokenHash: sha256Hex_(token), memberId: m.id, kind: 'staff', createdAt: now, expiresAt: nowPlusMin_(sessionDays_() * 1440), device: deviceLabel_(ctx.req.deviceName) }]);
    const me = meOf_(m);
    log_(me, 'ログイン', '');
    return { ok: true, token: token, me: me };
  });
}

function opLogout_(ctx) {
  if (!ctx.session) return { ok: true };
  return withLock_(function () {
    const h = ctx.session.tokenHash;
    removeMany_('sessions', table_('sessions').rows.filter(function (r) { return r.tokenHash === h; }));
    return { ok: true };
  });
}

function opChangePin_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member', 'guest']);
  if (me.perm === 'guest') return guestChangePin_(ctx, me);
  const oldPin = String(ctx.req.oldPin == null ? '' : ctx.req.oldPin);
  const newPin = String(ctx.req.newPin == null ? '' : ctx.req.newPin);
  checkPinFormat_(newPin);
  if (oldPin === newPin) throw err_('bad_pin', '今と違う暗証番号にしてください。');
  return withLock_(function () {
    const m = memberById_(me.id);
    const s = m.set;
    // 今の暗証番号のまちがいも、ログインと同じく数えて止める（E-008）
    if (s.lockUntil && s.lockUntil > now_()) throw err_('locked', '暗証番号を続けてまちがえたため、' + lockUntilLabel_(s.lockUntil) + ' まで変更できません。');
    if (pinHash_(s.pinSalt, oldPin) !== s.pinHash) {
      const n = countBadPin_(s);
      update_('people', s);
      log_(me, '暗証番号の変更に失敗', n + '回目');
      loginFail_();
      throw err_('login_failed', '今の暗証番号が違います。');
    }
    s.failCount = '0'; s.lockUntil = '';
    s.pinSalt = randomHex_().slice(0, 32);
    s.pinHash = pinHash_(s.pinSalt, newPin);
    s.mustChange = '0'; s.updatedAt = now_();
    update_('people', s);
    killSessions_(me.id, ctx.session.tokenHash);
    dropPushOf_(me.id, ctx.req.endpoint);
    log_(me, '暗証番号を変更', '');
    return { ok: true, me: meOf_(m) };
  });
}

function opViewLogin_(ctx) {
  const pass = String(ctx.req.pass == null ? '' : ctx.req.pass);
  const cache = CacheService.getScriptCache();
  const fails = parseInt(cache.get('viewFails') || '0', 10);
  if (fails >= 20) throw err_('locked', 'まちがいが続いたため、しばらく入力できません。10分ほど待ってください。');
  const hash = setting_('viewPassHash');
  if (!hash) return { ok: true, viewToken: '' };
  if (pinHash_(setting_('viewPassSalt'), pass) !== hash) {
    cache.put('viewFails', String(fails + 1), 600);
    throw err_('login_failed', '合言葉が違います。');
  }
  return withLock_(function () {
    const token = randomHex_();
    insert_('sessions', [{ tokenHash: sha256Hex_(token), memberId: '', kind: 'view', createdAt: now_(), expiresAt: nowPlusMin_(VIEW_SESSION_DAYS * 1440), device: deviceLabel_(ctx.req.deviceName) }]);
    return { ok: true, viewToken: token };
  });
}

// ---------------------------------------------------------------------------
// 部員の状態（在籍・その日の所属と取り組み方）
// ---------------------------------------------------------------------------
/** その日に在籍しているか。画面に送るときと同じく「名簿から消えた人（gone）は在籍していない」にそろえてから、画面と同じ判定（logic.js）に渡す */
function inRoster_(m, date) { return KLogic.inRoster({ player: counted_(m), active: !!m.active && !m.gone, start: m.start, left: m.left }, date); }
function historyIndex_() {
  const by = {};
  table_('history').rows.forEach(function (h) { (by[h.memberId] = by[h.memberId] || []).push(h); });
  for (const k in by) by[k].sort(function (a, b) { return a.effDate < b.effDate ? -1 : a.effDate > b.effDate ? 1 : a._r - b._r; });
  return by;
}
/** その日の時点のグループ・取り組み方・ポジション。設定を変えても過去の日付の答えは変わらない */
function stateAt_(m, date, hist) {
  const list = hist[m.id];
  if (!list || !list.length) return { group: m.group, mode: m.mode, position: m.position, subs: m.subs };
  let pick = list[0];
  for (let i = 0; i < list.length; i++) { if (list[i].effDate <= date) pick = list[i]; else break; }
  return { group: pick.group, mode: pick.mode, position: pick.position, subs: pick.subPositions ? pick.subPositions.split(',') : [] };
}
/** メニューの対象者：その日の時点でメニュー参加の人のうち、ポジション指定があればそのポジション（サブも含む）、なければグループで絞る */
function computeTargets_(date, group, positions, hist) {
  const ids = [];
  members_().forEach(function (m) {
    if (!inRoster_(m, date)) return;
    const st = stateAt_(m, date, hist);
    if (st.mode !== 'leader') return;
    if (positions.length) {
      const mine = [st.position].concat(st.subs).filter(Boolean);
      if (!mine.some(function (p) { return positions.indexOf(p) >= 0; })) return;
    } else if (group !== 'ALL' && st.group !== group) return;
    ids.push(m.id);
  });
  return ids;
}
function menuPositions_(w) { return w.positions ? w.positions.split(',').filter(Boolean) : []; }
function targetMap_(date) {
  const map = {};
  rowsWhere_('menus', 'date', date).forEach(function (w) { // その日のメニューだけ読む
    if (w.deletedAt || w.date !== date) return;
    w.targets.split(',').forEach(function (id) { if (id) (map[id] = map[id] || []).push(w.id); });
  });
  return map;
}
/** メニューや設定が変わったとき、その日の記録の「メニュー対象」をそろえる（過去の日付は対象外→対象だけ） */
function syncRecordTargets_(date) {
  const today = today_();
  const map = targetMap_(date);
  table_('records').rows.forEach(function (r) {
    if (r.date !== date) return;
    const want = map[r.memberId] ? '1' : '0';
    if (r.target === want) return;
    if (want === '0' && date < today) return;
    r.target = want; r.menuIds = (map[r.memberId] || []).join(',');
    update_('records', r);
  });
}
/** 今日以降のメニューの対象者を、今の設定で作り直す */
function refreshFutureTargets_() {
  const today = today_();
  const hist = historyIndex_();
  const dates = {};
  table_('menus').rows.forEach(function (w) {
    if (w.deletedAt || w.date < today) return;
    const t = computeTargets_(w.date, w.group, menuPositions_(w), hist).join(',');
    if (t !== w.targets) { w.targets = t; update_('menus', w); dates[w.date] = 1; }
  });
  if (dates[today]) syncRecordTargets_(today);
}

// ---------------------------------------------------------------------------
// 読み取り
// ---------------------------------------------------------------------------
function memberWire_(m, admin) {
  const o = {
    id: m.id, name: m.name, grade: m.grade, clubRole: m.clubRole, group: m.group, position: m.position, subs: m.subs,
    player: counted_(m), active: m.active && !m.gone, start: m.start, left: m.left, sort: m.order,
    mode: m.mode, perm: m.perm, finance: m.finance
  };
  if (extra_(m)) o.extra = 1; // 動画の特例（選手ではないが数える。週の目標はなし）
  const g = m.set || {};
  if (g.targetWeight) { o.goalW = Number(g.targetWeight); o.goalD = g.targetDate || ''; }
  if (g.icon && setlogOn_()) o.ic = g.icon; // アイコン：「e:色:絵文字」か「p:版」（写真は icons で取る）
  if (m.autoLeader) o.autoL = 1; // 名簿の役割が「主将」「副主将」なので、自動でアプリの権限も主将・副主将
  if (admin) {
    const s = m.set || {};
    o.pinSet = !!s.pinHash; o.mustChange = s.mustChange === '1';
    o.locked = !!(s.lockUntil && s.lockUntil > now_());
  }
  return o;
}
function menuWire_(w) {
  return {
    id: w.id, date: w.date, group: w.group, positions: menuPositions_(w), title: w.title, content: w.content, detail: w.detail, note: w.note,
    targets: w.targets ? w.targets.split(',') : [], createdBy: w.createdBy, updatedAt: w.updatedAt || w.createdAt,
    video: w.video || '', templateId: w.templateId || '', edited: !!w.updatedBy
  };
}
function recordsWire_(from, to) {
  const out = [];
  // ロックの中では、その期間の行だけシートから読む（F-016：1週間分を返すのに、全部の記録を読んでいた）。
  // ロックの外では、みんなで使う表の作り置き（キャッシュ）を使う
  const inRange = function (d) { return d >= from && d <= to; };
  const src = (REQ_ && REQ_.tables.records) || tcacheOk_('records') ? table_('records').rows.filter(function (r) { return inRange(r.date); }) : rowsMatch_('records', 'date', inRange);
  src.forEach(function (r) {
    if (r.date < from || r.date > to) return;
    out.push([r.memberId, r.date, r.status === 'done' ? 1 : 0, r.target === '1' ? 1 : 0, r.updatedBy || r.createdBy, r.createdBy]);
  });
  return out;
}

/**
 * 画面に出す情報。見る人（ログインしていない人・合言葉の人）のふつうの範囲は、みんな同じ内容なので作り置きする
 * （データが変わるたびに変える印・日付・名簿の印で見分ける。10分で忘れる）。応援の「自分が押した」だけは端末ごとに足す
 */
const STATE_TTL = 600;
/** state に、サーバーの今の時刻（now）を足す（作り置きの中には入れない。画面がスマホの時計のずれを知る：D-013） */
function stateNow_(ctx) {
  const r = opState_(ctx);
  if (r && typeof r === 'object') r.now = Date.now();
  return r;
}
function opState_(ctx) {
  const today = today_();
  if (setlogOn_() && !ctx.me) return loginList_(today);
  // 最初の暗証番号のまま：変更するまで何も見せない（暗証番号を変える画面に要る分だけ：D-002）
  if (ctx.me && ctx.me.mustChange) return { ok: true, version: APP_VERSION, today: today, me: ctx.me, pinGate: true, loginAll: setlogOn_() };
  const dflt = dfltRange_(ctx.req, today);
  // ログインした一般部員・見るだけの人は、見る人と同じ作り置きを使う（幹部だけは毎回作る）
  if (ctx.me && !STAFF[ctx.me.perm] && dflt) {
    const r = pubState_({ req: ctx.req, me: null, view: true }, today); lap_('pub');
    r.me = ctx.me;
    if (r.maxes) { // 作り置きには、だれのメモも入っていない。本人のマックスのメモだけ足す（2.30.0）
      const own = {};
      table_('maxes').rows.forEach(function (x) { if (!x.deletedAt && x.memberId === ctx.me.id && x.note) own[x.id] = x.note; });
      if (Object.keys(own).length) r.maxes = r.maxes.map(function (x) { return own[x[0]] ? x.slice(0, 6).concat([own[x[0]], x[7]]) : x; });
    }
    if (setlogOn_()) { Object.assign(r, clipState_(ctx, today)); lap_('clip'); Object.assign(r, exReqState_(ctx, today)); lap_('exreq'); }
    if (ctx.me.perm !== 'guest') { const ac = aiConf_(); if (ac.on && ac.keySet) r.ai = { on: true, lim: ac.perDay, files: ac.files ? 1 : 0 }; } // 2.32.0：AIに聞く（作り置きには入れない）
    return r;
  }
  if (!ctx.me && dflt) return pubState_(ctx, today);
  const st = buildState_(ctx, today, false).base; lap_('build');
  if (setlogOn_() && ctx.me) { Object.assign(st, clipState_(ctx, today)); lap_('clip'); Object.assign(st, exReqState_(ctx, today)); lap_('exreq'); }
  return st;
}
/** 期間の指定がない・ふだんと同じ期間か（2.34.0：アプリに戻ったときの読み直しは、期間を付けて送ってくる。同じなら作り置きを使える） */
function dfltRange_(req, today) {
  return (!req.from && !req.to) || (String(req.from || '') === addDays_(today, -DEFAULT_BACK_DAYS) && String(req.to || '') === addDays_(today, DEFAULT_AHEAD_DAYS));
}
function pubState_(ctx, today) {
  const key = 'st:' + today + ':' + dataVersion_() + ':' + rosterInfo_().sig;
  let p = null;
  const hit = cacheGetBig_(key);
  if (hit) { try { p = JSON.parse(hit); } catch (x) { p = null; } }
  if (REQ_ && REQ_.wantT) REQ_.pubHit = !!p;
  lap_(p ? 'pubHit' : 'pubMiss');
  if (!p) {
    p = buildState_(ctx, today, true); lap_('pubBuild');
    cachePutBig_(key, JSON.stringify(p), STATE_TTL); lap_('pubPut');
  }
  return finishPublic_(p, ctx);
}
/** 作り置きから、この人への返事を作る */
function finishPublic_(p, ctx) {
  const base = p.base;
  if (base.viewLock && !ctx.view) {
    return { ok: true, version: base.version, today: base.today, me: null, staff: base.staff, viewLock: true, weekGoal: base.weekGoal,
      positions: base.positions, pushKey: base.pushKey, locked: true };
  }
  const mine = (p.mine || {})[String(ctx.req.device || '')] || {};
  (base.stamps || []).forEach(function (o) { o.mine = mine[o.t + '|' + o.e] || []; });
  return base;
}
function buildState_(ctx, today, pub) {
  const base = { ok: true, version: APP_VERSION, today: today, me: ctx.me, staff: staffList_(), viewLock: !!setting_('viewPassHash'), weekGoal: weekGoal_(),
    goalHist: goalHist_(), positions: positionsList_(), pushKey: vapidKeys_().pub, countFrom: countFrom_() };
  lap_('b.head');
  if (!pub && base.viewLock && !ctx.me && !ctx.view) { base.locked = true; return { base: base }; }
  let from = ctx.req.from ? reqDate_(ctx.req.from, '開始日') : addDays_(today, -DEFAULT_BACK_DAYS);
  let to = ctx.req.to ? reqDate_(ctx.req.to, '終了日') : addDays_(today, DEFAULT_AHEAD_DAYS);
  if (to < from) { const x = from; from = to; to = x; }
  if (addDays_(from, MAX_RANGE_DAYS) < to) from = addDays_(to, -MAX_RANGE_DAYS);
  const me = pub ? null : ctx.me;
  const admin = !!(me && me.perm === 'admin');
  base.range = { from: from, to: to };
  base.members = members_().map(function (m) { return memberWire_(m, admin); }); lap_('b.members');
  base.menus = table_('menus').rows.filter(function (w) { return !w.deletedAt && w.date >= from && w.date <= to; }).map(menuWire_);
  base.records = recordsWire_(from, to); lap_('b.records');
  // 免除は全期間（連続の週を、読み込む範囲より前までさかのぼって数えるため）
  base.exempts = exemptsWire_('0000-01-01', '9999-12-31', me); lap_('b.exempts');
  const lp = lifeAndPast_(from); lap_('b.life');
  base.life = lp.life;
  if (setlogOn_()) { try { base.titles = titlesMap_(); } catch (x) { console.error(x); } lap_('b.titles'); }
  if (me && me.perm !== 'guest') { const ac = aiConf_(); if (ac.on && ac.keySet) base.ai = { on: true, lim: STAFF[me.perm] ? ac.staffPerDay : ac.perDay, files: ac.files ? 1 : 0 }; } // 2.32.0：AIに聞く // 2.32.0：名前の横に出す、いちばん新しい称号
  if (lp.past) base.pastWeeks = lp.past;
  base.body = bodyWire_(me);
  base.maxes = maxWire_(me);
  let mine = null;
  if (pub) { const sw = stampsAll_(addDays_(today, -STAMP_DAYS)); base.stamps = sw.list; mine = sw.mine; }
  else base.stamps = stampsWire_(addDays_(today, -STAMP_DAYS), ctx.req.device);
  lap_('b.stamps');
  // 型は全員が見られる（作る・直す・消すのは管理者・主将・副主将だけ）
  base.templates = table_('templates').rows.filter(function (t) { return !t.deletedAt; }).map(templateWire_);
  if (admin) {
    if (setlogOn_()) base.newRegs = newRegs_();
    const rdown = rosterDownInfo_();
    if (rdown) base.rosterDown = rdown;
    const ppend = promoPendingWire_();
    if (ppend) base.promoPending = ppend;
    const berr = backupErr_();
    if (berr) base.backupErr = berr;
    try { const rt = JSON.parse(prop_('RL_TRIP') || 'null'); if (rt && KLogic.dayOfAt(rt.at) === today_()) base.rateTrip = rt; } catch (x) { /* noop */ }
    base.pinRequests = pinRequests_(); base.feedbackOpen = table_('feedback').rows.filter(function (f) { return !f.doneAt; }).length;
    base.backup = backupInfo_();
  }
  lap_('b.admin');
  base.selfRecs = table_('templates').rows.filter(function (t) { return !t.deletedAt && t.selfRec === '1'; }).map(templateWire_);
  base.liftRatios = liftRatios_();
  base.exercises = exercisesWire_(); lap_('b.tail');
  return { base: base, mine: mine };
}

/** 大きな文字列をキャッシュに置く（gzip して、9万文字ずつに分ける） */
function cachePutBig_(key, str, ttl) {
  try {
    const z = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(str, 'application/json')).getBytes());
    const n = Math.ceil(z.length / 90000);
    if (n > 30) return false;
    const o = {};
    for (let i = 0; i < n; i++) o[key + ':' + i] = z.slice(i * 90000, (i + 1) * 90000);
    o[key] = String(n);
    CacheService.getScriptCache().putAll(o, ttl);
    return true;
  } catch (x) { console.error(x); return false; }
}
function cacheGetBig_(key) {
  try {
    const c = CacheService.getScriptCache();
    const n = parseInt(c.get(key) || '0', 10);
    if (!n) return null;
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(key + ':' + i);
    const got = c.getAll(keys);
    let z = '';
    for (let i = 0; i < n; i++) { const v = got[keys[i]]; if (!v) return null; z += v; }
    return Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(z), 'application/x-gzip')).getDataAsString();
  } catch (x) { console.error(x); return null; }
}

// ---------------------------------------------------------------------------
// 実施記録（管理者・マネージャー）。「実施した」だけを記録する。記録の無い対象日は、翌日から「実施していない」になる
// ---------------------------------------------------------------------------
/** 手で「実施した」を付ける・取り消した記録を見る・戻すのはだれか。2.30.1：動画で記録する形では管理者だけ（マネージャーは付けない） */
function markRoles_() { return setlogOn_() ? ['admin'] : ['admin', 'manager']; }
function opSaveRecords_(ctx) {
  const me = requireRole_(ctx, markRoles_());
  const date = reqDate_(ctx.req.date);
  if (date > today_()) throw err_('future_date', '未来の日付は記録できません。');
  const items = Array.isArray(ctx.req.items) ? ctx.req.items : [];
  if (!items.length) throw err_('empty', '記録する内容がありません。');
  if (items.length > 500) throw err_('too_many', '一度に送る件数が多すぎます。');
  const res = withLock_(function () {
    const r = saveDay_(me, date, items);
    delete r.inserted;
    return r;
  });
  // 節目（通算・週の目標の連続）は、handle_ の最後にロックの外で数える（F-016・A-001）
  return res;
}
/** 1週間ぶんをまとめて記録・修正する（マネージャー・管理者）。days … [{ date, items }]（7日まで） */
function opSaveRecordsWeek_(ctx) {
  const me = requireRole_(ctx, markRoles_());
  const days = Array.isArray(ctx.req.days) ? ctx.req.days : [];
  if (!days.length) throw err_('empty', '記録する内容がありません。');
  if (days.length > 7) throw err_('too_many', 'まとめて記録できるのは7日分までです。');
  const today = today_();
  const list = days.map(function (d) {
    const date = reqDate_(d && d.date);
    if (date > today) throw err_('future_date', '未来の日付は記録できません。');
    const items = Array.isArray(d.items) ? d.items : [];
    if (items.length > 500) throw err_('too_many', '一度に送る件数が多すぎます。');
    return { date: date, items: items };
  }).filter(function (d) { return d.items.length; });
  if (!list.length) throw err_('empty', '記録する内容がありません。');
  const dates = list.map(function (d) { return d.date; }).sort();
  if (addDays_(dates[0], 6) < dates[dates.length - 1]) throw err_('bad_range', 'まとめて記録できるのは1週間の中だけです。');
  const res = withLock_(function () {
    const out = { ok: true, saved: 0, removed: 0, updated: 0, unchanged: 0, rejected: [], days: [] };
    list.forEach(function (d) {
      const r = saveDay_(me, d.date, d.items);
      ['saved', 'removed', 'updated', 'unchanged'].forEach(function (k) { out[k] += r[k]; });
      r.rejected.forEach(function (x) { x.date = d.date; out.rejected.push(x); });
      out.days.push(d.date);
    });
    out.records = recordsWire_(dates[0], dates[dates.length - 1]);
    return out;
  });
  return res; // 節目は handle_ の最後にロックの外で（F-016・A-001）
}
/** 1日ぶんの記録（ロックの中で呼ぶ）。inserted … 新しく「実施した」になった行 */
/** その日の本人の動画（取り消されていない・まだ消えていない）がある「実施した」（全員ログイン版）。
 *  記録の画面からは外さず、動画の取り消しで外す（動画と「実施した」が食いちがわないように）。3か月たって動画が消えたら、ふつうの記録にもどる */
/** 動画で付いた「実施した」か（本人が動画を出して付いた・確認待ちの動画を「確認した」で付いた記録は、本人が付けた形で残る）。
 *  マネージャー・管理者が記録画面で手で付けた記録は違う → 動画を取り消しても残す（A-001） */
function recByVideo_(r) { return !!r && (r.createdBy === r.memberId || r.updatedBy === r.memberId); }
function fromVideo_(r) {
  if (!r || r.status !== 'done' || !setlogOn_()) return false;
  return table_('clips').rows.some(function (c) { return c.memberId === r.memberId && c.date === r.date && c.status === 'ok' && !c.deletedAt; });
}
function saveDay_(me, date, items) {
  {
    const existing = {};
    rowsWhere_('records', 'date', date).forEach(function (r) { existing[r.memberId] = r; }); // その日の行だけ読む
    const tgt = targetMap_(date);
    const now = now_();
    const inserts = [], removes = [], logs = [], rejected = [], seen = {};
    let updated = 0, unchanged = 0;
    items.forEach(function (it) {
      const id = String((it && it.memberId) || '');
      const done = it && (it.done === true || it.status === 'done') ? true : it && (it.done === false || it.status === 'not') ? false : null;
      const m = memberById_(id);
      if (!m || done === null) { rejected.push({ memberId: id, reason: 'invalid', message: '内容が正しくありません。' }); return; }
      if (seen[id]) return;
      seen[id] = 1;
      const ex = existing[id];
      if (done) {
        if (ex && ex.status === 'done') { unchanged++; return; }
        if (ex) {
          ex.status = 'done'; ex.updatedBy = me.id; ex.updatedAt = now;
          update_('records', ex); updated++;
          logs.push(logRow_(me, '記録を修正', m.name + ' ' + date + '：実施した'));
          return;
        }
        if (!inRoster_(m, date)) {
          rejected.push({ memberId: id, name: m.name, reason: 'not_in_roster', message: 'この日は記録の対象ではありません。' });
          return;
        }
        inserts.push({ memberId: id, date: date, status: 'done', target: tgt[id] ? '1' : '0', menuIds: (tgt[id] || []).join(','),
          createdBy: me.id, createdAt: now, updatedBy: '', updatedAt: '' });
        logs.push(logRow_(me, '記録を追加', m.name + ' ' + date + '：実施した'));
      } else {
        if (!ex) { unchanged++; return; }
        if (fromVideo_(ex)) { // 自分の分も、記録の画面からは外さない（動画は「実施した」のまま記録だけ外れる、にならないように：A-004）
          rejected.push({ memberId: id, name: m.name, reason: 'from_video', message: me.id === ex.memberId ? '自分の動画でついた「実施した」です。外すときは、ほかの幹部にその日の動画を取り消してもらってください。'
            : '動画でついた「実施した」です。外すときは、その日の動画を開いて「取り消す」を押してください（ホームの「今日の動画」→「すべて見る」）。' });
          return;
        }
        if (me.perm === 'manager' && ex.createdBy !== me.id) {
          rejected.push({ memberId: id, name: m.name, reason: 'not_owner', message: 'ほかの人が入力した記録は、管理者だけが取り消せます。' });
          return;
        }
        removes.push(ex);
        logs.push(logRow_(me, '記録を取り消し', m.name + ' ' + date + '：' + ENC.status[ex.status] + ' → 記録なし'));
      }
    });
    insertTrash_(removes, me, now);
    removeMany_('records', removes);
    insert_('records', inserts);
    insert_('logs', logs);
    // 節目の通知は、どの経路で「実施した」になっても（記録の画面・動画・確認・付け直し）、リクエストの最後にロックの外でまとめて数える（A-001）
    if (REQ_ && inserts.length) (REQ_.msIns || (REQ_.msIns = [])).push.apply(REQ_.msIns, inserts);
    return { ok: true, date: date, saved: inserts.length, removed: removes.length, updated: updated, unchanged: unchanged, rejected: rejected, records: recordsWire_(date, date), inserted: inserts };
  }
}

function opDeleteRecord_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const date = reqDate_(ctx.req.date);
  const id = String(ctx.req.memberId || '');
  return withLock_(function () {
    const r = table_('records').rows.filter(function (x) { return x.memberId === id && x.date === date; })[0];
    if (!r) throw err_('not_found', 'その記録は見つかりません。');
    if (fromVideo_(r)) throw err_('from_video', '動画でついた「実施した」です。外すときは、その日の動画を開いて「取り消す」を押してください（ホームの「今日の動画」→「すべて見る」）。');
    const m = memberById_(id);
    insertTrash_([r], me, now_());
    remove_('records', r);
    log_(me, '記録を削除', (m ? m.name : id) + ' ' + date + '：' + ENC.status[r.status] + ' → 記録なし');
    return { ok: true, date: date, records: recordsWire_(date, date) };
  });
}

// ---------------------------------------------------------------------------
// メニュー（管理者・主将・副主将）
// ---------------------------------------------------------------------------
function text_(v, max, label, required) {
  const s = String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim();
  if (required && !s) throw err_('required', label + 'を入力してください。');
  if (s.length > max) throw err_('too_long', label + 'は' + max + '文字以内にしてください。');
  return s;
}
function cleanPositions_(arr) {
  const codes = positionCodes_();
  const list = Array.isArray(arr) ? arr : [];
  const out = [];
  list.forEach(function (p) {
    const s = String(p || '');
    if (!s) return;
    if (codes.indexOf(s) < 0) throw err_('bad_position', 'ポジション「' + s + '」が正しくありません。');
    if (out.indexOf(s) < 0) out.push(s);
  });
  return codes.filter(function (c) { return out.indexOf(c) >= 0; });
}
function groupOfPositions_(list) {
  const gs = {};
  positionsList_().forEach(function (p) { if (list.indexOf(p.code) >= 0) gs[p.group] = 1; });
  const keys = Object.keys(gs);
  return keys.length === 1 ? keys[0] : 'ALL';
}
function menuLabel_(w) {
  const pos = menuPositions_(w);
  return w.title + '（' + w.date + '・' + (pos.length ? pos.join('/') : ENC.mgroup[w.group]) + '）';
}

// メニューは今日以降の日にだけ作る・動かす（A-011）
const PAST_MENU_MSG = 'メニューは今日以降の日にだけ作れます（過ぎた日に作ったり、対象を変えたりすると、その日に記録の無い人が「実施していない」になるため）。過ぎた日のメニューは、名前や内容だけ直せます。';
function opSaveMenu_(ctx) {
  const me = requireRole_(ctx, ['admin', 'leader']);
  const src = ctx.req.menu || {};
  const positions = cleanPositions_(src.positions);
  const data = {
    date: reqDate_(src.date, '実施予定日'),
    group: positions.length ? groupOfPositions_(positions) : (['FW', 'BK', 'ALL'].indexOf(src.group) >= 0 ? src.group : null),
    positions: positions.join(','),
    title: text_(src.title, 60, 'メニュー名', true),
    content: text_(src.content, 3000, 'トレーニング内容', true),
    detail: text_(src.detail, 3000, '回数・セット数・重量', false),
    note: text_(src.note, 1000, '備考', false),
    video: url_(src.video, '動画リンク')
  };
  if (!data.group) throw err_('bad_group', '対象グループを選んでください。');
  let fresh = null;
  const res = withLock_(function () {
    const hist = historyIndex_();
    const now = now_();
    let w;
    if (src.id) {
      w = table_('menus').rows.filter(function (x) { return x.id === String(src.id) && !x.deletedAt; })[0];
      if (!w) throw err_('not_found', 'そのメニューは見つかりません。ほかの人が消したのかもしれません。画面を読み直してください。');
      const oldDate = w.date;
      const moved = w.date !== data.date || w.group !== data.group || w.positions !== data.positions;
      // 過ぎた日へ動かす・過ぎた日のメニューの対象を変えると、その日に記録の無い人が「実施していない」になる（A-011）。名前や内容だけなら直せる
      if (moved && (data.date < today_() || oldDate < today_())) throw err_('past_date', PAST_MENU_MSG);
      const before = menuLabel_(w);
      Object.assign(w, { title: data.title, content: data.content, detail: data.detail, note: data.note, video: data.video, date: data.date, group: data.group, positions: data.positions });
      if (moved || w.date >= today_()) w.targets = computeTargets_(w.date, w.group, positions, hist).join(',');
      w.updatedBy = me.id; w.updatedAt = now;
      update_('menus', w);
      syncRecordTargets_(w.date);
      if (oldDate !== w.date) syncRecordTargets_(oldDate);
      log_(me, 'メニューを編集', before + ' → ' + menuLabel_(w));
    } else {
      if (data.date < today_()) throw err_('past_date', PAST_MENU_MSG); // 過ぎた日には作らない（A-011）
      w = {
        id: 'w' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), date: data.date, group: data.group, positions: data.positions,
        title: data.title, content: data.content, detail: data.detail, note: data.note, video: data.video, templateId: '',
        targets: computeTargets_(data.date, data.group, positions, hist).join(','),
        createdBy: me.id, createdAt: now, updatedBy: '', updatedAt: '', deletedBy: '', deletedAt: ''
      };
      insert_('menus', [w]);
      syncRecordTargets_(w.date);
      log_(me, 'メニューを作成', menuLabel_(w) + '・対象' + (w.targets ? w.targets.split(',').length : 0) + '人');
      fresh = w;
    }
    return { ok: true, menu: menuWire_(w) };
  });
  if (fresh) notifyMenu_(fresh);
  return res;
}

function opDeleteMenu_(ctx) {
  const me = requireRole_(ctx, ['admin', 'leader']);
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const w = table_('menus').rows.filter(function (x) { return x.id === id && !x.deletedAt; })[0];
    if (!w) throw err_('not_found', 'そのメニューは見つかりません。');
    w.deletedBy = me.id; w.deletedAt = now_();
    update_('menus', w);
    syncRecordTargets_(w.date);
    log_(me, 'メニューを削除', menuLabel_(w));
    return { ok: true, id: id };
  });
}

// ---------------------------------------------------------------------------
// 部員（管理者）。名簿の項目は共通名簿へ、筋トレの項目はこのシートへ書く
// ---------------------------------------------------------------------------
function activeAdmins_() {
  return members_().filter(function (m) { return m.active && !m.gone && m.perm === 'admin'; });
}
function describe_(m) {
  const pos = m.position ? m.position + (m.subs.length ? '/' + m.subs.join('/') : '') : (m.group || '－');
  return (m.player ? pos + '・' + ENC.mode[m.mode] : '選手以外' + (extra_(m) ? '・動画の特例' : '')) + '・' + ENC.perm[m.perm] + (m.clubRole && CAPTAIN_ROLES[m.clubRole] && m.clubRole !== ENC.perm[m.perm] ? '・' + m.clubRole : '');
}

/** 筋トレの項目（取り組み方・権限・開始日）を書き、必要なら履歴を足す */
function applyAppFields_(m, d, me, now) {
  const s = peopleRow_(m);
  const modeChanged = d.mode !== undefined && s.mode !== d.mode;
  const before = m.perm;
  if (d.mode !== undefined) s.mode = d.mode;
  if (d.perm !== undefined) s.perm = d.perm === 'admin' ? 'admin' : 'member'; // 部員設定に書くのは管理者かどうかだけ
  const after = permOf_(m, s), permChanged = after !== before;
  if (d.start !== undefined) s.start = d.start;
  if (d.clipOk !== undefined) s.clipOk = d.clipOk && !m.player ? '1' : ''; // 動画の特例は選手でない人だけ
  s.nameMemo = m.name; s.updatedAt = now;
  // 全員ログインのときは、役職が変わっても自分で決めた暗証番号はそのまま（以前は一般部員に戻すと消していた）
  if (permChanged && !STAFF[after] && !setlogOn_()) { s.pinHash = ''; s.pinSalt = ''; s.mustChange = '0'; s.failCount = '0'; s.lockUntil = ''; }
  update_('people', s);
  m.mode = s.mode; m.perm = after; m.autoLeader = autoLeader_({ role: m.clubRole, active: m.active, gone: m.gone, player: m.player }, s); m.start = s.start;
  // ログインを切るのは、管理者を付け外ししたときだけ（名簿の役割で決まる権限は、操作のたびに名簿から決め直すので切らなくてよい）
  if ((before === 'admin') !== (after === 'admin')) killSessions_(m.id, '');
  return { modeChanged: modeChanged, permChanged: permChanged };
}
function rosterPatch_(m, d) {
  const p = {};
  if (d.grade !== undefined && d.grade !== m.grade) p.grade = d.grade;
  if (d.clubRole !== undefined && d.clubRole !== m.clubRole) p.role = d.clubRole;
  if (d.position !== undefined && d.position !== m.position) p.position = d.position;
  if (d.subs !== undefined && d.subs.join(',') !== m.subs.join(',')) p.subPositions = d.subs;
  const pos = d.position !== undefined ? d.position : m.position;
  if (d.group !== undefined && d.group !== m.group && !pos) p.group = d.group;
  return p;
}
function memberInput_(src, isNew) {
  const d = {};
  if (isNew) d.name = text_(src.name, 30, '名前', true);
  if (src.grade !== undefined) d.grade = text_(src.grade, 10, '学年', false);
  if (src.clubRole !== undefined) d.clubRole = text_(src.clubRole, 20, '役割', false) || '部員';
  if (src.position !== undefined) {
    d.position = src.position ? cleanPositions_([src.position])[0] : '';
  }
  if (src.subs !== undefined) d.subs = cleanPositions_(src.subs).filter(function (p) { return p !== (d.position !== undefined ? d.position : ''); });
  if (src.group !== undefined) {
    if (src.group && ['FW', 'BK'].indexOf(src.group) < 0) throw err_('bad_group', 'グループは FW か BK です。');
    d.group = src.group || '';
  }
  if (src.mode !== undefined) d.mode = src.mode === 'leader' ? 'leader' : 'self';
  if (src.perm !== undefined) {
    if (src.perm !== 'admin' && src.perm !== 'member') throw err_('bad_perm', '主将・副主将・マネージャーは、会計アプリの名簿の役割で決まります。ここで付けられるのは管理者だけです。');
    d.perm = src.perm;
  }
  if (src.start !== undefined) d.start = src.start ? reqDate_(src.start, '開始日') : '';
  if (src.clipOk !== undefined) d.clipOk = !!src.clipOk; // 動画の特例（2.32.0）
  return d;
}

function opSaveMember_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const src = ctx.req.member || {};
  const isNew = !src.id;
  const d = memberInput_(src, isNew);
  return withLock_(function () {
    const now = now_(), today = today_();
    let m;
    if (isNew) {
      const res = rosterAdd_([{ name: d.name, grade: d.grade || '', role: d.clubRole || '部員', group: d.group || '', position: d.position || '', subPositions: d.subs || [] }]);
      if (!res.added.length) {
        const sk = res.skipped[0] || {};
        throw err_('duplicate', sk.reason === 'inactive'
          ? '同じ名前の人が名簿にいます（在籍なし）。部員の一覧の「在籍していない部員」から戻してください。'
          : '同じ名前の部員が名簿にすでにいます。');
      }
      REQ_.roster = null; REQ_.members = null;
      m = memberById_(res.added[0].id);
      if (!d.start) d.start = today; // 途中で入った人：入れなければ今日から記録の対象（D-001）
      applyAppFields_(m, d, me, now);
      addHistory_(m, OLD_DATE, now, me.id, historyIndex_(), null);
      log_(me, '部員を追加', m.name + '（' + describe_(m) + '）');
    } else {
      m = memberById_(src.id);
      if (!m || m.gone) throw err_('not_found', 'その部員は見つかりません。');
      if (m.perm === 'admin' && d.perm && d.perm !== 'admin' && activeAdmins_().length <= 1) {
        throw err_('last_admin', '管理者が1人もいなくなるので変更できません。先に別の人を管理者にしてください。');
      }
      const before = m.name + '（' + describe_(m) + '）';
      const patch = rosterPatch_(m, d);
      if (Object.keys(patch).length) {
        const r = rosterUpdate_(m.id, patch);
        Object.assign(m, { grade: r.grade, clubRole: r.role, group: r.group, position: r.position, subs: r.subPositions, player: r.player, finance: r.finance });
      }
      const ch = applyAppFields_(m, d, me, now);
      if (patch.position !== undefined || patch.subPositions !== undefined || patch.group !== undefined || ch.modeChanged) {
        addHistory_(m, today, now, me.id, historyIndex_(), null);
      }
      log_(me, '部員を編集', before + ' → ' + m.name + '（' + describe_(m) + '）');
    }
    REQ_.roster = null; REQ_.members = null;
    refreshFutureTargets_();
    return { ok: true, member: memberWire_(memberById_(m.id), true) };
  });
}

/** まとめて編集：rows = [{id, position, subs, mode}] */
function opBulkMembers_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const rows = Array.isArray(ctx.req.rows) ? ctx.req.rows : [];
  if (!rows.length) throw err_('empty', '変更がありません。');
  if (rows.length > 200) throw err_('too_many', '一度に変えられるのは200人までです。');
  const input = rows.map(function (r) { return { id: String(r.id || ''), d: memberInput_({ position: r.position, subs: r.subs, mode: r.mode }, false) }; });
  return withLock_(function () {
    const now = now_(), today = today_();
    let n = 0;
    const names = [];
    input.forEach(function (x) {
      const m = memberById_(x.id);
      if (!m || m.gone) return;
      const patch = rosterPatch_(m, x.d);
      if (Object.keys(patch).length) {
        const r = rosterUpdate_(m.id, patch);
        Object.assign(m, { group: r.group, position: r.position, subs: r.subPositions });
      }
      const ch = applyAppFields_(m, { mode: x.d.mode }, me, now);
      if (Object.keys(patch).length || ch.modeChanged) {
        addHistory_(m, today, now, me.id, historyIndex_(), null);
        n++; names.push(m.name);
      }
    });
    if (n) log_(me, '部員をまとめて編集', n + '人：' + names.join('、'));
    REQ_.roster = null; REQ_.members = null;
    refreshFutureTargets_();
    return { ok: true, changed: n };
  });
}

/** 一覧の貼り付け：rows = [{name, grade, position, subs, group, mode}]。名簿にいる人は更新、いない人は追加 */
function opImportMembers_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const rows = Array.isArray(ctx.req.rows) ? ctx.req.rows : [];
  if (!rows.length) throw err_('empty', '貼り付けた一覧に部員がいません。');
  if (rows.length > 200) throw err_('too_many', '一度に扱えるのは200人までです。');
  // 書いてある項目だけを使う（空の項目で名簿の値を消さない）
  const input = rows.map(function (r) {
    const src = { name: r.name };
    if (r.position) src.position = r.position;
    if (r.subs && r.subs.length) src.subs = r.subs;
    if (r.group) src.group = r.group;
    if (r.mode) src.mode = r.mode;
    if (r.grade) src.grade = r.grade;
    return memberInput_(src, true);
  });
  return withLock_(function () {
    const now = now_(), today = today_();
    const byKey = {};
    members_().forEach(function (m) { if (!m.gone) byKey[nameKey_(m.name)] = m; });
    const toAdd = [], updated = [], skipped = [];
    input.forEach(function (d) {
      const m = byKey[nameKey_(d.name)];
      if (!m) { toAdd.push(d); return; }
      if (!m.active) { skipped.push(m.name + '（在籍なし）'); return; }
      const patch = rosterPatch_(m, d);
      if (Object.keys(patch).length) {
        const r = rosterUpdate_(m.id, patch);
        Object.assign(m, { group: r.group, position: r.position, subs: r.subPositions, grade: r.grade });
      }
      const ch = applyAppFields_(m, { mode: d.mode }, me, now);
      if (Object.keys(patch).length || ch.modeChanged) { addHistory_(m, today, now, me.id, historyIndex_(), null); updated.push(m.name); }
    });
    let added = [];
    if (toAdd.length) {
      const res = rosterAdd_(toAdd.map(function (d) {
        return { name: d.name, grade: d.grade || '', group: d.group || '', position: d.position || '', subPositions: d.subs || [] };
      }));
      REQ_.roster = null; REQ_.members = null;
      res.added.forEach(function (r) {
        const m = memberById_(r.id);
        const d = toAdd.filter(function (x) { return nameKey_(x.name) === nameKey_(r.name); })[0];
        applyAppFields_(m, { mode: d.mode, perm: 'member', start: today }, me, now); // 今日から記録の対象（D-001）
        addHistory_(m, OLD_DATE, now, me.id, historyIndex_(), null);
      });
      added = res.added.map(function (r) { return r.name; });
      res.skipped.forEach(function (s) { skipped.push(s.name); });
    }
    log_(me, '部員の一覧を反映', '追加' + added.length + '人・変更' + updated.length + '人');
    REQ_.roster = null; REQ_.members = null;
    refreshFutureTargets_();
    return { ok: true, added: added.length, updated: updated.length, skipped: skipped };
  });
}

/** 在籍を戻したとき、離れていた期間（退部日〜昨日）を「在籍なし」の免除にする（D-002）。
 *  免除の週は週の目標・連続に数えないので、離れていた週がさかのぼって「届かず」にならない */
function absenceExempt_(m, leftDate, byId) {
  const to = addDays_(today_(), -1);
  if (!leftDate || leftDate > to || !m.player) return null;
  const e = { id: 'x' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), memberId: m.id, from: leftDate, to: to,
    reason: '在籍なし', note: '在籍を外していた期間（自動）', createdBy: byId || '', createdAt: now_(), deletedBy: '', deletedAt: '' };
  insert_('exempts', [e]);
  return e;
}
function opSetMemberActive_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const id = String(ctx.req.id || '');
  const active = !!ctx.req.active;
  return withLock_(function () {
    const m = memberById_(id);
    if (!m || m.gone) throw err_('not_found', 'その部員は見つかりません。');
    if (!active) {
      if (m.id === me.id) throw err_('self', '自分の在籍は外せません。ほかの管理者に頼んでください。');
      if (m.perm === 'admin' && activeAdmins_().length <= 1) throw err_('last_admin', '管理者が1人もいなくなるので外せません。先に別の人を管理者にしてください。');
    }
    rosterUpdate_(m.id, { active: active });
    const s = peopleRow_(m);
    const ex = active ? absenceExempt_(m, s.left || m.left, me.id) : null; // 離れていた期間は「在籍なし」の免除（D-002）
    s.left = active ? '' : today_(); s.updatedAt = now_();
    update_('people', s);
    if (!active) { killSessions_(m.id, ''); dropPushOf_(m.id, ''); }
    log_(me, active ? '部員を戻す' : '部員の在籍を外す', m.name + (active ? (ex ? '（離れていた ' + ex.from + '〜' + ex.to + ' は免除「在籍なし」）' : '') : '（過去の記録は残ります）'));
    REQ_.roster = null; REQ_.members = null;
    refreshFutureTargets_();
    return { ok: true, member: memberWire_(memberById_(m.id), true) };
  });
}

// ---------------------------------------------------------------------------
// 進級（学年をまとめて1つ上げる。4年・M2 は卒業／進学／そのままを選ぶ）
//   1年→2年→3年→4年、M1→M2（留年などで「そのまま」も選べる）。4年は「卒業」「M1へ」「4年のまま」、M2は「卒業」「M2のまま」。
//   それ以外の学年（空・その他）はそのまま。名簿は共通なので会計アプリの学年も変わる。
//   二重に押されないよう、画面が見た名簿（sig）と今の名簿が同じときだけ実行する。
// ---------------------------------------------------------------------------
const GRADE_NEXT = { '1年': '2年', '2年': '3年', '3年': '4年', 'M1': 'M2' };
const GRADE_TOP = { '4年': ['grad', 'M1', 'stay'], 'M2': ['grad', 'stay'] };
function promoteTargets_() {
  return members_().filter(function (m) { return m.active && !m.gone; })
    .sort(function (a, b) { return a.id < b.id ? -1 : 1; });
}
function promoteSig_(list) {
  return list.map(function (m) { return m.id + ':' + (m.grade || ''); }).join(',');
}
// 進級は名簿（会計アプリ）を1人ずつ書く。途中で失敗しても、どこまで進んだかを PROMO に残して、
// 「続きを進める」で残りの人だけ進める（開き直してやり直すと2学年上がる、を防ぐ。A-014）。
//   PROMO = { at, by, byName, sig, steps: [[id, 'g'|'x', 前の学年, 後の学年, 名前], …], n: 済んだ数, up, grad, stay, notGrad, skipped, err }
const PROMO_KEY = 'PROMO';
function promoJob_() { try { return JSON.parse(prop_(PROMO_KEY) || 'null'); } catch (x) { return null; } }
function promoSave_(job) {
  const v = JSON.stringify(job);
  PropertiesService.getScriptProperties().setProperty(PROMO_KEY, v);
  if (REQ_ && REQ_.props) REQ_.props[PROMO_KEY] = v;
}
function promoClear_() {
  PropertiesService.getScriptProperties().deleteProperty(PROMO_KEY);
  if (REQ_ && REQ_.props) delete REQ_.props[PROMO_KEY];
}
/** 管理者の画面に出す「途中で止まった進級」 */
function promoPendingWire_() {
  const j = promoJob_();
  if (!j || !j.steps) return null;
  return { at: j.at, byName: j.byName || '', done: j.n, total: j.steps.length, err: j.err || '',
    left: j.steps.slice(j.n).map(function (s) { return { name: s[4], from: s[2], to: s[1] === 'x' ? '卒業' : s[3] }; }) };
}
function opPromote_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const choice = ctx.req.choice && typeof ctx.req.choice === 'object' ? ctx.req.choice : {};
  return withLock_(function () {
    const pending = promoJob_();
    if (ctx.req.discard) {
      if (!pending) throw err_('changed', '途中で止まっている進級はありません。画面を開き直してください。');
      promoClear_();
      log_(me, '進級', '途中で止まった進級の続きをやめた（済み ' + pending.n + '人・残り ' + (pending.steps.length - pending.n) + '人はそのまま）');
      return { ok: true, discarded: true };
    }
    if (ctx.req.resume) {
      if (!pending) throw err_('changed', '途中で止まっている進級はありません。画面を開き直してください。');
      return promoRun_(me, pending, true);
    }
    if (pending) throw err_('promo_pending', '前回の進級が途中で止まっています。画面を開き直して、「続きを進める」か「続きをやめる」を選んでください。');
    const list = promoteTargets_();
    if (String(ctx.req.sig || '') !== promoteSig_(list)) {
      throw err_('changed', '名簿がほかの所で変わったか、進級がすでに済んでいます。画面を開き直してから、もう一度確かめてください。');
    }
    // 先に全員分の予定を作る（名簿はまだ書かない）
    const admins = activeAdmins_().length;
    let stay = 0, gradAdmins = 0;
    const steps = [], errs = [];
    list.forEach(function (m) {
      const g = m.grade || '';
      if (GRADE_NEXT[g]) {
        if (choice[m.id] === 'stay') { stay++; return; } // 留年など
        steps.push([m.id, 'g', g, GRADE_NEXT[g], m.name]); return;
      }
      if (!GRADE_TOP[g]) return;
      const c = GRADE_TOP[g].indexOf(choice[m.id]) >= 0 ? choice[m.id] : 'stay';
      if (c === 'M1') { steps.push([m.id, 'g', g, 'M1', m.name]); return; }
      if (c !== 'grad') { stay++; return; }
      if (m.id === me.id) { errs.push(m.name + '（自分自身）'); stay++; return; }
      if (m.finance) { errs.push(m.name + '（財務は会計アプリで）'); stay++; return; }
      if (m.perm === 'admin' && admins - gradAdmins <= 1) { errs.push(m.name + '（最後の管理者）'); stay++; return; }
      if (m.perm === 'admin') gradAdmins++;
      steps.push([m.id, 'x', g, '', m.name]);
    });
    if (steps.length) noRosterWriteInTest_(); // テスト環境では名簿を書けない（予定も残さない）
    const job = { at: now_(), by: me.id, byName: me.name, sig: promoteSig_(list), steps: steps, n: 0, up: 0, grad: 0, stay: stay, notGrad: errs, skipped: [], err: '' };
    if (steps.length) promoSave_(job);
    return promoRun_(me, job, false);
  });
}
/** 予定（job）を n 番目から進める。1人終わるごとに PROMO を書く。失敗したらそこで止めて知らせる */
function promoRun_(me, job, resume) {
  const byId = {};
  members_().forEach(function (m) { byId[m.id] = m; });
  let admins = resume ? activeAdmins_().length : 0;
  let graded = false;
  try {
    while (job.n < job.steps.length) {
      const s = job.steps[job.n], id = s[0], m = byId[id];
      let rosterDone = false;
      if (resume) {
        // 止まっているあいだに会計アプリで学年・在籍が変わった人は飛ばす（二重に上げない）
        const sameGrade = !!m && !m.gone && (m.grade || '') === s[2];
        if (s[1] === 'x' && sameGrade && !m.active) rosterDone = true; // 名簿は書けて、そのあとで止まった人：残りの片付けだけする
        else if (!sameGrade || !m.active) { job.skipped.push(s[4]); job.n++; promoSave_(job); continue; }
        if (s[1] === 'x' && !rosterDone && m.perm === 'admin') {
          if (admins <= 1) { job.notGrad.push(s[4] + '（最後の管理者）'); job.stay++; job.n++; promoSave_(job); continue; }
          admins--;
        }
      }
      if (s[1] === 'g') {
        rosterUpdate_(id, { grade: s[3] }); job.up++;
      } else {
        if (!rosterDone) rosterUpdate_(id, { active: false });
        const row = peopleRow_(m);
        row.left = today_(); row.updatedAt = now_();
        update_('people', row);
        killSessions_(id, '');
        dropPushOf_(id, '');
        job.grad++; graded = true;
      }
      job.n++;
      if (job.n < job.steps.length) promoSave_(job); // 次の人から続けられるように
    }
  } catch (x) {
    const msg = x && x.message ? String(x.message) : String(x);
    job.err = msg.slice(0, 200);
    try { promoSave_(job); } catch (y) { console.error(y); }
    REQ_.roster = null; REQ_.members = null;
    if (graded) refreshFutureTargets_();
    log_(me, '進級', '途中で止まった：' + job.n + '人まで済み・残り ' + (job.steps.length - job.n) + '人（' + job.err + '）');
    throw err_('promo_partial', '進級が途中で止まりました（' + job.n + '人まで済み・残り ' + (job.steps.length - job.n) + '人）。' +
      '少し待ってから「続きを進める」を押すと、残りの人だけ進めます。（原因：' + job.err + '）');
  }
  promoClear_();
  const gradNames = job.steps.filter(function (s) { return s[1] === 'x' && job.skipped.indexOf(s[4]) < 0 && !job.notGrad.some(function (e) { return e.indexOf(s[4] + '（') === 0; }); })
    .map(function (s) { return s[4]; });
  log_(me, '進級', (resume ? '（続き）' : '') + '学年を上げた ' + job.up + '人・卒業 ' + job.grad + '人' + (gradNames.length ? '（' + gradNames.join('、') + '）' : '') +
    '・そのまま ' + job.stay + '人' + (job.skipped.length ? '・飛ばした ' + job.skipped.length + '人（' + job.skipped.join('、') + '）' : ''));
  REQ_.roster = null; REQ_.members = null;
  if (job.grad) refreshFutureTargets_();
  return { ok: true, up: job.up, grad: job.grad, stay: job.stay, notGrad: job.notGrad, skipped: job.skipped, resumed: !!resume };
}

// ---------------------------------------------------------------------------
// 免除（怪我・病気・テスト期間など）。その日は「週の目標」と「メニューの対象日」から外す。
//   部員ごと：管理者・マネージャーが登録。部全体のオフ期間（部員ID＝ALL）：管理者だけ。
//   一般公開の画面には、部員ごとの理由・メモは出さない（「免除」とだけ出す）。
// ---------------------------------------------------------------------------
const EXEMPT_MAX_DAYS = 366;
function exemptsWire_(from, to, me) {
  const staff = !!(me && STAFF[me.perm]);
  return table_('exempts').rows.filter(function (e) { return !e.deletedAt && e.from <= to && e.to >= from; })
    .map(function (e) {
      const team = e.memberId === 'ALL';
      const o = { id: e.id, memberId: e.memberId, from: e.from, to: e.to,
        reason: team || staff ? e.reason : '', note: staff ? e.note : '', createdBy: staff ? e.createdBy : '' };
      if (staff && setlogOn_() && fromExReq_(e)) o.req = 1; // 選手の申し込みから（主将・副主将が認めた）。マネージャーも取り消せる
      return o;
    });
}
function opSaveExempt_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager']);
  const memberId = String(ctx.req.memberId || '');
  const team = memberId === 'ALL';
  if (team && me.perm !== 'admin') throw err_('forbidden', '部全体のオフ期間は管理者だけが登録できます。');
  const from = reqDate_(ctx.req.from, '開始日'), to = reqDate_(ctx.req.to, '終了日');
  if (to < from) throw err_('bad_range', '終了日は、開始日と同じ日かそれより後にしてください。');
  if (addDays_(from, EXEMPT_MAX_DAYS) < to) throw err_('bad_range', '一度に登録できるのは1年までです。');
  const reason = text_(ctx.req.reason, 20, '理由', true);
  const note = text_(ctx.req.note, 100, 'メモ', false);
  return withLock_(function () {
    let label = '部全体';
    if (!team) {
      const m = memberById_(memberId);
      if (!m || m.gone) throw err_('not_found', 'その部員は見つかりません。');
      if (!m.player) throw err_('not_player', '選手ではない人は免除の対象になりません。');
      label = m.name;
    }
    const e = { id: 'x' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), memberId: memberId, from: from, to: to,
      reason: reason, note: note, createdBy: me.id, createdAt: now_(), deletedBy: '', deletedAt: '' };
    insert_('exempts', [e]);
    log_(me, team ? 'オフ期間を登録' : '免除を登録', label + '：' + from + '〜' + to + '（' + reason + '）');
    return { ok: true, exempt: exemptsWire_(from, to, me).filter(function (x) { return x.id === e.id; })[0] };
  });
}
function opDeleteExempt_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager']);
  const id = String(ctx.req.id || '');
  const res = withLock_(function () {
    const e = table_('exempts').rows.filter(function (x) { return x.id === id && !x.deletedAt; })[0];
    if (!e) throw err_('not_found', 'その免除は見つかりません。');
    if (me.perm !== 'admin' && (e.memberId === 'ALL' || (e.createdBy !== me.id && !fromExReq_(e)))) throw err_('forbidden', '自分が登録した免除だけ取り消せます。ほかは管理者に頼んでください。');
    e.deletedBy = me.id; e.deletedAt = now_();
    update_('exempts', e);
    const m = e.memberId === 'ALL' ? null : memberById_(e.memberId);
    log_(me, e.memberId === 'ALL' ? 'オフ期間を取り消し' : '免除を取り消し', (m ? m.name : '部全体') + '：' + e.from + '〜' + e.to + '（' + e.reason + '）');
    // 本人の申し込みを認めてできた免除なら、申し込みも「幹部が取り消し」にして、本人に知らせる（本人は免除のつもりのまま未達にならないように：A-008）
    const q = setlogOn_() ? table_('exemptReqs').rows.filter(function (r) { return r.exemptId === e.id && r.status === 'ok'; })[0] : null;
    if (q) { q.status = 'revoked'; q.decidedBy = me.id; q.decidedAt = e.deletedAt; update_('exemptReqs', q); }
    return { ok: true, id: id, revoked: q ? { m: q.memberId, from: q.from, to: q.to, reason: q.reason } : null };
  });
  if (res.revoked) {
    try {
      const v = res.revoked, span = md_(v.from) + '〜' + md_(v.to);
      sendPush_(pushRowsOf_(v.m), function () {
        return { title: withEmoji_('📝', '免除が取り消されました'), body: span + '（' + v.reason + '）の免除は取り消されました。この期間も週の目標に数えます。わからないときはマネージャーに聞いてください。', url: './#member/' + v.m + '/exempt', tag: 'exreq' };
      });
    } catch (x) { console.error(x); }
  }
  delete res.revoked;
  return res;
}

function opResetPin_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const m = memberById_(id);
    if (!m || !m.active || m.gone) throw err_('not_found', 'その部員は見つかりません。');
    if (!STAFF[m.perm]) throw err_('not_staff', setlogOn_() ? '選手の暗証番号は本人が決めます。忘れたときは「部員の登録」で登録を消すと、本人がもう一度登録できます。' : '一般部員はログインしないので、暗証番号はありません。');
    const pin = issuePin_(m);
    log_(me, '暗証番号を発行', m.name);
    return { ok: true, id: m.id, name: m.name, tempPin: pin };
  });
}
function issuePin_(m) {
  const pin = randomPin_();
  const s = peopleRow_(m);
  s.pinSalt = randomHex_().slice(0, 32);
  s.pinHash = pinHash_(s.pinSalt, pin);
  s.mustChange = '1'; s.failCount = '0'; s.lockUntil = ''; s.pinReqAt = ''; s.updatedAt = now_();
  update_('people', s);
  killSessions_(m.id, '');
  return pin;
}

// ---------------------------------------------------------------------------
// 操作履歴・設定（管理者）
// ---------------------------------------------------------------------------
function opLogs_(ctx) {
  requireRole_(ctx, ['admin']);
  const limit = Math.min(Math.max(parseInt(ctx.req.limit, 10) || 100, 1), 500);
  const offset = Math.max(parseInt(ctx.req.offset, 10) || 0, 0);
  const rows = table_('logs').rows;
  const out = [];
  for (let i = rows.length - 1 - offset; i >= 0 && out.length < limit; i--) {
    const r = rows[i];
    out.push({ at: r.at, name: r.actorName, role: r.role, action: r.action, detail: r.detail });
  }
  return { ok: true, logs: out, total: rows.length };
}

function opSaveSettings_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  return withLock_(function () {
    if (ctx.req.weekGoal !== undefined) {
      const g = Number(ctx.req.weekGoal);
      if (!(g >= 1 && g <= 7 && Math.floor(g) === g)) throw err_('bad_goal', '週の目標回数は1〜7回で選んでください。');
      // 今週から／来週から。その週より前は、前の回数のまま数える
      const thisWs = weekStartOf_(today_());
      const from = ctx.req.weekGoalFrom === 'next' ? addDays_(thisWs, 7) : thisWs;
      const hist = goalHist_();
      const keep = hist.filter(function (x) { return x.from < from; });
      const prev = keep.length ? keep[keep.length - 1].goal : DEFAULT_WEEK_GOAL;
      // その週より後の予定（例：「来週から週4回」）は消さずに残す（以前は「今週から」で保存すると知らせもなく消えていた：A-024）。
      // 予定をやめるときは、予定の週から今と同じ回数を保存する（同じ回数が続くところは1つにまとめる）
      const later = hist.filter(function (x) { return x.from > from; });
      const next = [];
      keep.concat(prev === g && keep.length ? [] : [{ from: from, goal: g }]).concat(later).forEach(function (x) {
        if (!next.length || next[next.length - 1].goal !== x.goal) next.push(x);
      });
      if (JSON.stringify(next) !== JSON.stringify(hist)) {
        const before = weekGoalAt_(from);
        setSetting_('weekGoalHist', JSON.stringify(next));
        setSetting_('weekGoal', String(next[next.length - 1].goal)); // 古い版のアプリ向け
        REQ_.goalHist = null;
        log_(me, '週の目標回数を変更', '週' + before + '回 → 週' + g + '回（' + Number(from.slice(5, 7)) + '/' + Number(from.slice(8, 10)) + 'の週から）' +
          (later.length ? '。そのあとの予定（' + later.map(function (x) { return Number(x.from.slice(5, 7)) + '/' + Number(x.from.slice(8, 10)) + 'の週から週' + x.goal + '回'; }).join('・') + '）はそのまま' : ''));
      }
    }
    if (ctx.req.countFrom !== undefined) {
      const v = String(ctx.req.countFrom || '');
      if (v && !isDate_(v)) throw err_('bad_date', '集計を始める日の形が正しくありません。');
      if (v && v > addDays_(today_(), 366)) throw err_('bad_date', '集計を始める日は1年先までにしてください。');
      const before = countFrom_();
      if (v !== before) {
        setSetting_('countFrom', v);
        log_(me, '集計を始める日', (before || 'はじめの記録') + ' → ' + (v || 'はじめの記録'));
      }
    }
    if (ctx.req.viewPass !== undefined) {
      const p = String(ctx.req.viewPass == null ? '' : ctx.req.viewPass);
      if (p === '') {
        setSetting_('viewPassHash', ''); setSetting_('viewPassSalt', '');
        PropertiesService.getScriptProperties().setProperty('VIEWGEN', Date.now().toString(36));
        log_(me, '閲覧の合言葉を解除', '');
      } else {
        if (p.length < 4 || p.length > 64) throw err_('bad_pass', '合言葉は4文字以上にしてください。');
        const salt = randomHex_().slice(0, 32);
        setSetting_('viewPassSalt', salt); setSetting_('viewPassHash', pinHash_(salt, p));
        removeMany_('sessions', table_('sessions').rows.filter(function (r) { return r.kind === 'view'; }));
        PropertiesService.getScriptProperties().setProperty('VIEWGEN', Date.now().toString(36));
        log_(me, '閲覧の合言葉を設定', '');
      }
    }
    if (ctx.req.liftRatios !== undefined) {
      const list = cleanLiftRatios_(ctx.req.liftRatios);
      setSetting_('liftRatios', JSON.stringify(list));
      log_(me, '重さの目安を変更', list.map(function (x) { return x.name + '×' + x.ratio; }).join('、') || '（なし）');
    }
    return { ok: true, viewLock: !!setting_('viewPassHash'), weekGoal: weekGoal_(), goalHist: goalHist_(), liftRatios: liftRatios_(), countFrom: countFrom_() };
  });
}

// ---------------------------------------------------------------------------
// 共通の小道具（v2.5）
// ---------------------------------------------------------------------------
function newId_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function url_(v, label) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (s.length > 500 || !/^https?:\/\/[^\s<>"']+$/.test(s)) throw err_('bad_url', label + 'は https:// から始まるURLにしてください。');
  return s;
}
function deviceLabel_(v) { return String(v == null ? '' : v).replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 40); }
/** 合言葉がかかっているとき、合言葉もログインも無ければ断る */
function requireView_(ctx) {
  if (setting_('viewPassHash') && !ctx.me && !ctx.view) throw err_('locked', '部の合言葉を入れてから使ってください。');
}
function memberOrThrow_(id) {
  const m = memberById_(id);
  if (!m || m.gone) throw err_('not_found', 'その部員は見つかりません。');
  return m;
}

// ---------------------------------------------------------------------------
// 1日1回の手入れ（最初のリクエストで）。メニューの型の繰り返しを先まで作る・古い応援を片付ける
// ---------------------------------------------------------------------------
const REPEAT_AHEAD_DAYS = 28;
const STAMP_DAYS = 60;          // 画面に返す応援の期間
const STAMP_KEEP_DAYS = 400;    // これより古い応援はシートから消す
/**
 * 毎日の作業は1時間ごとの処理（pushHourly）がする。リクエストでは、その日の分が済んでいるかを見るだけ。
 * 1時間ごとの処理が止まっていたら入れ直し、2日以上あいていたらここでする（だれかが少し待つ）
 */
function maintFromRequest_() {
  const today = today_();
  if (cget_('k:maint') === today) return;
  const on = setting_('maintOn');
  if (on === today) { try { cput_('k:maint', today, 21600); } catch (x) { /* noop */ } return; }
  const hourly = ensureHourly_();
  if (hourly && on && on >= addDays_(today, -1)) { try { cput_('k:maint', today, 600); } catch (x) { /* noop */ } return; } // 1時間以内に1時間ごとの処理がする（10分は確かめ直さない）
  dailyMaint_();
}
/** テスト環境では、1時間ごとの処理を入れない（上限をアカウントで本番と分け合うため：F-006）。
 *  試すときだけ、スクリプトのプロパティ TEST_HOURLY に 1 を入れる */
function hourlyWanted_() { return !isTestEnv_() || prop_('TEST_HOURLY') === '1'; }
function dropHourly_() {
  try { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'pushHourly') ScriptApp.deleteTrigger(t); }); } catch (x) { console.error(x); }
}
/** 1時間ごとの処理（時間主導のトリガー）があるか、1日1回確かめて、無ければ入れる */
function ensureHourly_() {
  const c = CacheService.getScriptCache(), today = today_();
  if (cget_('k:trig') === today) return true;
  if (!hourlyWanted_()) { dropHourly_(); try { c.put('k:trig', today, 21600); } catch (x) { /* noop */ } return false; }
  try {
    let has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'pushHourly'; });
    if (!has) {
      withLock_(function () {
        has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'pushHourly'; });
        if (!has) { ScriptApp.newTrigger('pushHourly').timeBased().everyHours(1).create(); has = true; }
      });
    }
    c.put('k:trig', today, 21600);
    return has;
  } catch (x) {
    console.error(x);
    return false;
  }
}
// ---------------------------------------------------------------------------
// 自動バックアップ（v2.21）：毎週、別のスプレッドシート「バックアップ」に日付のタブで写しを取る。2か月より古いタブは消す
//   タブの中は、シートごとに「■ シート名 / 行数」の行・見出し・中身を縦に並べる。ログインの情報は入れない
//   戻すときは、スプレッドシートのメニュー「筋トレ管理」→「バックアップから戻す」
// ---------------------------------------------------------------------------
const BACKUP_EVERY_DAYS = 7;
const BACKUP_KEEP_DAYS = 62;
// 写さないもの：ログイン（復元すると全員がログインし直しになるだけ）、動画のサムネイル・アイコンの写真（画像の文字が大きく、毎週写すと
// バックアップが数十MB〜になって重く・失敗しやすくなる。サムネイルは3か月で消え、アイコンは決め直せるので、なくても困らない）
const BACKUP_SKIP = { sessions: 1, clipThumbs: 1, icons: 1, aiChats: 1 }; // aiChats（2.32.0-t17）：本人が消した会話が写しに残らないように（ユーザーの決定 12/22）。戻すときも、いまのシートはそのまま
const BACKUP_TITLE = 'KURFC 筋トレ管理 バックアップ（自動・2か月で消えます）';
const LOG_ARCHIVE = '操作履歴（古い分）';
const LOG_KEEP_DAYS = 366;

function backupInfo_() {
  const id = prop_('BACKUP_ID');
  return { last: prop_('BACKUP_LAST') || '', url: id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : '', keepDays: BACKUP_KEEP_DAYS, err: backupErr_() };
}
function hourJST_() { return +now_().slice(11, 13); }
/** 1時間ごとの処理から呼ぶ。前のバックアップから7日たったら、深夜（3〜5時）に取る。8日以上あいたら時間に関係なく取る */
function weeklyBackup_() {
  if (isTestEnv_()) return null; // テスト環境ではバックアップを取らない（本番のバックアップと混ざらないように）
  const today = today_(), last = PropertiesService.getScriptProperties().getProperty('BACKUP_LAST') || '';
  if (last && last > addDays_(today, -BACKUP_EVERY_DAYS)) return null;
  const h = hourJST_();
  if (last && last > addDays_(today, -BACKUP_EVERY_DAYS - 1) && (h < 3 || h >= 6)) return null;
  try {
    // 読むのはロックの中（表どうしがそろった写しにする）。大きな書き込みはロックの外（その間もみんなが保存できるように）（F-021）
    const res = backupWrite_(today, backupSnapshot_());
    if (prop_('BACKUP_ERR')) { PropertiesService.getScriptProperties().deleteProperty('BACKUP_ERR'); if (REQ_ && REQ_.props) delete REQ_.props.BACKUP_ERR; }
    return res;
  } catch (x) { console.error(x); backupFailed_(x); return null; } // 黙って止まらないように知らせる（F-014）
}
/** バックアップのスプレッドシート（無ければ作る。消されていたら作り直す） */
function backupBook_(create) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('BACKUP_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (x) { /* 消された */ } }
  if (!create) return null;
  const book = SpreadsheetApp.create(BACKUP_TITLE);
  const first = book.getSheets()[0];
  first.setName('説明');
  const lines = [
    ['KURFC 筋トレ管理アプリが、毎週自動で作るバックアップです（このファイルは消さないでください）。'],
    ['・毎週1回、日付の名前のタブに、筋トレ管理のスプレッドシートの全部のシート（ログインの情報を除く）の写しを取ります。'],
    ['・2か月より古いタブは自動で消えます。'],
    ['・戻すときは、筋トレ管理のスプレッドシートのメニュー「筋トレ管理」→「バックアップから戻す…」を使ってください。'],
    ['・部員名簿は会計アプリのスプレッドシートにあるので、ここには入っていません。']
  ];
  first.getRange(1, 1, lines.length, 1).setValues(lines);
  props.setProperty('BACKUP_ID', book.getId());
  return book;
}
function backupCell_(v, key) {
  let x;
  if (v instanceof Date) x = Utilities.formatDate(v, TZ, key && DATE_COLS[key] ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm:ss');
  else if (v === null || v === undefined) x = '';
  else x = String(v);
  return /^[=+\-@']/.test(x) ? "'" + x : x;
}
/** いまの状態を、name のタブに写す（同じ名前のタブがあれば作り直す）。戻り値 { name, rows, url } */
function backupNow_(name) { return backupWrite_(name, backupRead_()); }
/** ロックの中で、全部の表を読む（ほかの人の保存と混ざらない写しにする）。読むだけなので、作り置きの印は変えない */
function backupSnapshot_() {
  if (REQ_ && REQ_.lockDepth) return backupRead_();
  const lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (x) { throw err_('busy', 'いま混み合っています。少し待ってもう一度試してください。'); }
  try { SpreadsheetApp.flush(); return backupRead_(); } finally { lock.releaseLock(); }
}
function backupRead_() {
  const src = ss_();
  const out = [];
  let width = 3, tables = 0;
  Object.keys(DEF).forEach(function (k) {
    if (BACKUP_SKIP[k]) return;
    const sh = src.getSheetByName(DEF[k].name);
    if (!sh) return;
    const values = sh.getDataRange().getValues();
    const head = values.length ? values[0].map(function (h) { return String(h).trim(); }) : [];
    const keys = head.map(function (h) { const c = DEF[k].cols.filter(function (x) { return x[1] === h; })[0]; return c ? c[0] : ''; });
    const body = values.slice(1).filter(function (r) { return r.some(function (v) { return v !== '' && v !== null; }); });
    out.push(['■', DEF[k].name, String(body.length)]);
    out.push(head.map(function (h) { return backupCell_(h, ''); }));
    body.forEach(function (r) { out.push(r.map(function (v, i) { return backupCell_(v, keys[i]); })); });
    width = Math.max(width, head.length);
    tables++;
  });
  return { out: out, width: width, tables: tables };
}
/** 読んだ写しを、バックアップのスプレッドシートの name のタブに書く（ロックは要らない） */
function backupWrite_(name, snap) {
  const book = backupBook_(true), width = snap.width, tables = snap.tables;
  const rows = snap.out.map(function (r) { const a = r.slice(0, width); while (a.length < width) a.push(''); return a; });
  let sh = book.getSheetByName(name);
  // 1つのスプレッドシートのセルの上限に届かないように、古いタブから消す（F-014）。入らなければ、同じ名前のタブも含めて何も消さない
  makeRoomForBackup_(book, Math.max(rows.length, 1000) * width - (sh ? sh.getMaxRows() * sh.getMaxColumns() : 0), sh);
  if (sh) book.deleteSheet(sh);
  sh = book.insertSheet(name, 1);
  if (sh.getMaxRows() < rows.length) sh.insertRowsAfter(sh.getMaxRows(), rows.length - sh.getMaxRows());
  if (sh.getMaxColumns() > width) sh.deleteColumns(width + 1, sh.getMaxColumns() - width);
  const range = sh.getRange(1, 1, rows.length, width);
  range.setNumberFormat('@');
  range.setValues(rows);
  pruneBackups_(book);
  if (/^\d{4}-\d{2}-\d{2}$/.test(name)) PropertiesService.getScriptProperties().setProperty('BACKUP_LAST', name);
  return { name: name, rows: rows.length, tables: tables, url: 'https://docs.google.com/spreadsheets/d/' + book.getId() + '/edit' };
}
// ---- バックアップのファイルのセル数（F-014） ----
// 1つのスプレッドシートに入るセルには上限がある（以前は1,000万、2026年9月から2,000万）。余裕をみて900万までにする
const BK = { maxCells: 9000000 };
function bookCells_(book) {
  return book.getSheets().reduce(function (a, sh) { return a + sh.getMaxRows() * sh.getMaxColumns(); }, 0);
}
/** need セルを足しても入るように、古い日付のタブから消す。
 *  古いタブを全部消しても入らないときは、何も消さずにエラー（今あるバックアップを失わないように） */
function makeRoomForBackup_(book, need, keep) {
  const tabs = book.getSheets().filter(function (sh) { return sh !== keep && /^\d{4}-\d{2}-\d{2}/.test(sh.getName()); })
    .sort(function (a, b) { return a.getName() < b.getName() ? -1 : 1; }); // 古い順
  const size = function (sh) { return sh.getMaxRows() * sh.getMaxColumns(); };
  let total = bookCells_(book);
  if (total + need <= BK.maxCells) return;
  const floor = total - tabs.reduce(function (a, sh) { return a + size(sh); }, 0);
  if (floor + need > BK.maxCells) throw err_('backup_full', 'バックアップのファイルに入りきりません（' + Math.round((floor + need) / 10000) + '万セル）。');
  while (total + need > BK.maxCells && tabs.length) { const sh = tabs.shift(); total -= size(sh); book.deleteSheet(sh); }
}
/** バックアップが取れなかった：管理者のホームに出す（BACKUP_ERR）。「管理者へのお知らせ」の通知は1日1回 */
function backupFailed_(x) {
  try {
    const p = PropertiesService.getScriptProperties(), at = now_();
    const v = JSON.stringify({ at: at, msg: String(x && x.message || x || '').slice(0, 160) });
    p.setProperty('BACKUP_ERR', v);
    if (REQ_ && REQ_.props) REQ_.props.BACKUP_ERR = v;
    if (p.getProperty('BACKUP_ALERT_DAY') !== at.slice(0, 10)) {
      p.setProperty('BACKUP_ALERT_DAY', at.slice(0, 10));
      notifyAdmins_('⚠️ バックアップが取れませんでした', '毎週の自動のバックアップが取れませんでした（' + String(x && x.message || x || '').slice(0, 80) + '）。', './');
    }
  } catch (y) { console.error(y); }
}
function backupErr_() { try { return JSON.parse(prop_('BACKUP_ERR') || 'null'); } catch (x) { return null; } }
/** 2か月より古いタブを消す（いちばん新しいバックアップは残す） */
function pruneBackups_(book) {
  const limit = addDays_(today_(), -BACKUP_KEEP_DAYS);
  const tabs = book.getSheets().filter(function (sh) { return /^\d{4}-\d{2}-\d{2}/.test(sh.getName()); })
    .sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; });
  tabs.forEach(function (sh, i) { if (i > 0 && sh.getName().slice(0, 10) < limit) book.deleteSheet(sh); });
}
/** バックアップのタブを読む { シート名: { head, rows } } */
function readBackupTab_(sh) {
  const v = sh.getDataRange().getValues();
  const out = {};
  for (let i = 0; i < v.length; i++) {
    if (String(v[i][0]) !== '■') continue;
    const name = String(v[i][1]), n = parseInt(v[i][2], 10) || 0;
    const head = v[i + 1].map(function (h) { return String(h).trim(); });
    let w = head.length;
    while (w > 0 && !head[w - 1]) w--;
    out[name] = { head: head.slice(0, w), rows: v.slice(i + 2, i + 2 + n).map(function (r) { return r.slice(0, w); }) };
    i += 1 + n;
  }
  return out;
}
/** バックアップから戻す。names … 戻すシート名の配列（空ならログイン以外の全部）。戻す前の状態は「日付 戻す前」のタブに残す */
function restoreBackup_(tabName, names, opt) {
  const book = backupBook_(false);
  if (!book) throw new Error('バックアップのファイルが見つかりません。');
  const tab = book.getSheetByName(tabName);
  if (!tab) throw new Error('「' + tabName + '」のタブが見つかりません。');
  const data = readBackupTab_(tab);
  const allowed = {};
  Object.keys(DEF).forEach(function (k) { if (!BACKUP_SKIP[k]) allowed[DEF[k].name] = 1; });
  const list = (names && names.length ? names : Object.keys(data)).filter(function (n) { return allowed[n] && data[n]; });
  if (!list.length) throw new Error('戻せるシートがありません。シートの名前を確かめてください。');
  return withLock_(function () {
    // 戻す前の写し。取れないとき（ファイルがいっぱいなど）は、確かめてから写しなしで戻せる（F-014）
    let safe = '';
    try { safe = backupNow_(today_() + ' 戻す前'); }
    catch (x) { if (!(opt && opt.noSafe)) throw err_('no_safe', '戻す前の写しが取れませんでした（' + (x && x.message ? x.message : x) + '）。'); safe = null; }
    const ss = ss_();
    list.forEach(function (n) {
      const d = data[n];
      let sh = ss.getSheetByName(n);
      if (!sh) sh = ss.insertSheet(n);
      // 見出しは今のシート（アプリが使う列）を残し、バックアップの中身は見出しの名前で合わせて書く（D-005）。
      // 古い版のバックアップに無い列は空、バックアップにしか無い列は右に残す
      const def = Object.keys(DEF).map(function (k) { return DEF[k]; }).filter(function (x) { return x.name === n; })[0];
      const lastC0 = sh.getLastColumn();
      const head = (lastC0 ? sh.getRange(1, 1, 1, lastC0).getValues()[0] : []).map(function (h) { return String(h).trim(); });
      while (head.length && !head[head.length - 1]) head.pop();
      (def ? def.cols.map(function (c) { return c[1]; }) : []).concat(d.head).forEach(function (h) { if (h && head.indexOf(h) < 0) head.push(h); });
      const at = head.map(function (h) { return d.head.indexOf(h); });
      const lastR = sh.getLastRow(), lastC = Math.max(sh.getLastColumn(), head.length);
      if (lastR > 0) sh.getRange(1, 1, lastR, lastC).clearContent();
      const rows = [head].concat(d.rows.map(function (r) { return at.map(function (j) { return j < 0 ? '' : backupCell_(r[j], ''); }); }));
      if (sh.getMaxRows() < rows.length) sh.insertRowsAfter(sh.getMaxRows(), rows.length - sh.getMaxRows() + 200);
      if (sh.getMaxColumns && sh.getMaxColumns() < head.length) sh.insertColumnsAfter(sh.getMaxColumns(), head.length - sh.getMaxColumns());
      const range = sh.getRange(1, 1, rows.length, head.length);
      range.setNumberFormat('@');
      range.setValues(rows);
    });
    REQ_.tables = {}; bumpAllTables_();
    try { prepareSheets_(); } catch (x) { console.error(x); } // 足りない列があれば足す（初期設定と同じ）
    log_(null, 'バックアップから戻した', tabName + '：' + list.join('、'));
    return { restored: list, safe: safe ? safe.name : '' };
  });
}
function menuBackupNow() {
  const ui = SpreadsheetApp.getUi();
  REQ_ = { tables: {}, ss: null, roster: null };
  let r;
  try { ensureSchema_(); r = backupNow_(today_()); } finally { REQ_ = null; }
  ui.alert('バックアップを取りました', '「' + r.name + '」のタブに写しました（' + r.tables + 'シート）。\n\n' + r.url, ui.ButtonSet.OK);
}
function menuRestoreBackup() {
  const ui = SpreadsheetApp.getUi();
  REQ_ = { tables: {}, ss: null, roster: null };
  try {
    ensureSchema_();
    const book = backupBook_(false);
    const tabs = book ? book.getSheets().map(function (sh) { return sh.getName(); }).filter(function (n) { return /^\d{4}-\d{2}-\d{2}/.test(n); }).sort().reverse() : [];
    if (!tabs.length) { ui.alert('まだバックアップがありません。'); return; }
    const r1 = ui.prompt('バックアップから戻す（1/2）', 'どのバックアップから戻しますか？ 下から選んで、そのまま入力してください。\n\n' + tabs.join('\n'), ui.ButtonSet.OK_CANCEL);
    if (r1.getSelectedButton() !== ui.Button.OK) return;
    const tabName = String(r1.getResponseText() || '').trim();
    if (tabs.indexOf(tabName) < 0) { ui.alert('「' + tabName + '」というバックアップはありません。'); return; }
    const inTab = Object.keys(readBackupTab_(book.getSheetByName(tabName)));
    const r2 = ui.prompt('バックアップから戻す（2/2）', '戻すシートの名前を入力してください（いくつかなら「、」で区切る）。全部戻すときは「すべて」。\n\n' + inTab.join('、'), ui.ButtonSet.OK_CANCEL);
    if (r2.getSelectedButton() !== ui.Button.OK) return;
    const text = String(r2.getResponseText() || '').trim();
    const names = text === 'すべて' ? [] : text.split(/[、,，\s]+/).filter(Boolean);
    const bad = names.filter(function (n) { return inTab.indexOf(n) < 0; });
    if (!text || bad.length) { ui.alert('シートの名前が違います：' + (bad.join('、') || '（空）')); return; }
    const ok = ui.alert('確認', '「' + tabName + '」の「' + (names.length ? names.join('、') : 'すべてのシート') + '」で、今のデータを置きかえます。\n置きかえる前の状態は、バックアップに「' + today_() + ' 戻す前」として残します。\n\n戻しますか？', ui.ButtonSet.YES_NO);
    if (ok !== ui.Button.YES) return;
    let res;
    try { res = restoreBackup_(tabName, names); }
    catch (x) {
      if (!(x && x.code === 'no_safe')) throw x;
      // 戻す前の写しが取れない（バックアップのファイルがいっぱいなど）：確かめてから、写しなしで戻す（F-014）
      const go = ui.alert('戻す前の写しが取れません', x.message + '\n\n写しを残さずに戻すと、今の状態には戻れなくなります。それでも戻しますか？', ui.ButtonSet.YES_NO);
      if (go !== ui.Button.YES) return;
      res = restoreBackup_(tabName, names, { noSafe: true });
    }
    ui.alert('戻しました', res.restored.join('、') + ' を「' + tabName + '」の状態に戻しました。\n' + (res.safe ? '戻す前の状態は「' + res.safe + '」のタブにあります。' : '戻す前の写しは残っていません。'), ui.ButtonSet.OK);
  } catch (x) {
    ui.alert('戻せませんでした：' + (x && x.message ? x.message : x));
  } finally { REQ_ = null; }
}
/** 月に1回、1年より前の操作の記録を「操作履歴（古い分）」のシートへ移す */
function archiveLogs_() {
  const month = today_().slice(0, 7);
  if (setting_('logArchiveOn') === month) return;
  withLock_(function () {
    if (setting_('logArchiveOn') === month) return;
    const t = table_('logs');
    const limit = addDays_(today_(), -LOG_KEEP_DAYS);
    let n = 0;
    while (n < t.rows.length && String(t.rows[n].at).slice(0, 10) < limit) n++;
    if (n) {
      const last = t.rows[n - 1]._r;
      const values = t.sheet.getRange(1, 1, last, t.width).getValues();
      const ss = ss_();
      let arc = ss.getSheetByName(LOG_ARCHIVE);
      if (!arc) {
        arc = ss.insertSheet(LOG_ARCHIVE);
        arc.getRange(1, 1, 1, t.width).setValues([values[0].map(function (h) { return backupCell_(h, ''); })]);
        try { arc.setFrozenRows(1); } catch (x) { /* noop */ }
      }
      const rows = values.slice(1).map(function (r) { return r.map(function (v) { return backupCell_(v, ''); }); });
      const at = Math.max(arc.getLastRow(), 1);
      if (arc.getMaxRows() < at + rows.length) arc.insertRowsAfter(arc.getMaxRows(), at + rows.length - arc.getMaxRows() + 200);
      const range = arc.getRange(at + 1, 1, rows.length, t.width);
      range.setNumberFormat('@');
      range.setValues(rows);
      t.sheet.deleteRows(2, last - 1); touch_('logs');
      delete REQ_.tables.logs;
    }
    setSetting_('logArchiveOn', month);
  });
}

function dailyMaint_() {
  if (setlogOn_()) { try { purgeClips_(); archiveClips_(); } catch (x) { console.error(x); } }
  if (setlogOn_()) { try { healRecentRecords_(); } catch (x) { console.error(x); } }
  const today = today_();
  if (setting_('maintOn') === today) return;
  withLock_(function () {
    if (setting_('maintOn') === today) return;
    const hist = historyIndex_();
    table_('templates').rows.forEach(function (t) { if (!t.deletedAt && t.repeat) fillTemplate_(t, hist, today); });
    pruneStamps_(today);
    setSetting_('maintOn', today);
  });
  if (setlogOn_()) { try { renameClipFolder_(); } catch (x) { console.error(x); } }
}
/** 動画のフォルダの名前を、今の保存期間に合わせる（前に「1か月で消えます」で作ったフォルダ。1日1回） */
function renameClipFolder_() {
  const id = PropertiesService.getScriptProperties().getProperty('CLIP_FOLDER');
  if (!id) return;
  const f = DriveApp.getFolderById(id), name = f.getName();
  if (/1か月/.test(name)) f.setName(name.replace('1か月', '3か月'));
}
function pruneStamps_(today) {
  const t = table_('stamps');
  const limit = addDays_(today, -STAMP_KEEP_DAYS);
  let n = 0;
  for (let i = 0; i < t.rows.length && t.rows[i].at.slice(0, 10) < limit; i++) n++;
  if (!n) return;
  t.sheet.deleteRows(2, t.rows[n - 1]._r - 1); // 途中に空の行があっても、n件目の行までまとめて消す
  touch_('stamps');
  REQ_.tables.stamps = null; delete REQ_.tables.stamps;
}

// ---------------------------------------------------------------------------
// メニューの型（テンプレート）と繰り返し（管理者・主将・副主将）
//   型はそのまま「型から作る」に使える。曜日を選ぶと、その曜日のメニューを今日から4週間先まで自動で作る（毎日のばす）。
//   型を直すと、まだだれも手で直していない今日以降のメニューもそろえる。手で直した・消したメニューは触らない。
// ---------------------------------------------------------------------------
function templateWire_(t) {
  return { id: t.id, title: t.title, group: t.group, positions: menuPositions_(t), content: t.content, detail: t.detail, note: t.note, video: t.video,
    repeat: t.repeat ? t.repeat.split(',').map(Number) : [], repeatFrom: t.repeatFrom, repeatTo: t.repeatTo, createdBy: t.createdBy, updatedAt: t.updatedAt || t.createdAt,
    selfRec: t.selfRec === '1' };
}
function repeatDays_(arr) {
  const list = Array.isArray(arr) ? arr : [];
  const out = [];
  list.forEach(function (x) { const n = Number(x); if (n >= 0 && n <= 6 && Math.floor(n) === n && out.indexOf(n) < 0) out.push(n); });
  return out.sort();
}
function onSchedule_(t, date) {
  if (!t.repeat) return false;
  if (t.repeatFrom && date < t.repeatFrom) return false;
  if (t.repeatTo && date > t.repeatTo) return false;
  return t.repeat.split(',').map(Number).indexOf(dow_(date)) >= 0;
}
/** 繰り返しのメニューを先まで作る。作った件数を返す（ロックの中で呼ぶ） */
function fillTemplate_(t, hist, today) {
  if (!t.repeat || t.deletedAt) return 0;
  let to = addDays_(today, REPEAT_AHEAD_DAYS - 1);
  if (t.repeatTo && t.repeatTo < to) to = t.repeatTo;
  const from = t.repeatFrom && t.repeatFrom > today ? t.repeatFrom : today;
  const have = {};
  table_('menus').rows.forEach(function (w) { if (w.templateId === t.id) have[w.date] = 1; }); // 消したメニューの日も作り直さない
  const now = now_(), rows = [];
  const pos = menuPositions_(t);
  for (let d = from; d <= to; d = addDays_(d, 1)) {
    if (have[d] || !onSchedule_(t, d)) continue;
    rows.push({ id: newId_('w'), date: d, group: t.group, positions: t.positions, title: t.title, content: t.content, detail: t.detail, note: t.note,
      video: t.video, templateId: t.id, targets: computeTargets_(d, t.group, pos, hist).join(','),
      createdBy: t.updatedBy || t.createdBy, createdAt: now, updatedBy: '', updatedAt: '', deletedBy: '', deletedAt: '' });
  }
  insert_('menus', rows);
  if (rows.some(function (w) { return w.date === today; })) syncRecordTargets_(today);
  return rows.length;
}
function opSaveTemplate_(ctx) {
  const me = requireRole_(ctx, ['admin', 'leader']);
  const src = ctx.req.template || {};
  const positions = cleanPositions_(src.positions);
  const days = repeatDays_(src.repeat);
  const data = {
    group: positions.length ? groupOfPositions_(positions) : (['FW', 'BK', 'ALL'].indexOf(src.group) >= 0 ? src.group : null),
    positions: positions.join(','),
    title: text_(src.title, 60, 'メニュー名', true),
    content: text_(src.content, 3000, 'トレーニング内容', true),
    detail: text_(src.detail, 3000, '回数・セット数・重量', false),
    note: text_(src.note, 1000, '備考', false),
    video: url_(src.video, '動画リンク'),
    repeat: days.join(','),
    repeatFrom: src.repeatFrom ? reqDate_(src.repeatFrom, '繰り返しの開始日') : '',
    repeatTo: src.repeatTo ? reqDate_(src.repeatTo, '繰り返しの終了日') : '',
    selfRec: src.selfRec ? '1' : '0'
  };
  if (!data.group) throw err_('bad_group', '対象グループを選んでください。');
  if (data.repeatFrom && data.repeatTo && data.repeatTo < data.repeatFrom) throw err_('bad_range', '繰り返しの終了日は、開始日と同じ日かそれより後にしてください。');
  return withLock_(function () {
    const now = now_(), today = today_(), hist = historyIndex_();
    let t, updated = 0, removed = 0;
    if (src.id) {
      t = table_('templates').rows.filter(function (x) { return x.id === String(src.id) && !x.deletedAt; })[0];
      if (!t) throw err_('not_found', 'その型は見つかりません。');
      Object.assign(t, data, { updatedBy: me.id, updatedAt: now });
      update_('templates', t);
      // 手で直していない今日以降のメニューをそろえる（予定から外れた日のものは消す）
      const gone = [];
      table_('menus').rows.forEach(function (w) {
        if (w.templateId !== t.id || w.deletedAt || w.updatedBy || w.date < today) return;
        if (!onSchedule_(t, w.date)) { if (w.date > today) gone.push(w); return; }
        Object.assign(w, { group: t.group, positions: t.positions, title: t.title, content: t.content, detail: t.detail, note: t.note, video: t.video });
        w.targets = computeTargets_(w.date, w.group, positions, hist).join(',');
        update_('menus', w); updated++;
      });
      removeMany_('menus', gone); removed = gone.length;
      log_(me, 'メニューの型を編集', t.title + repeatLabel_(t));
    } else {
      t = Object.assign({ id: newId_('t') }, data, { createdBy: me.id, createdAt: now, updatedBy: '', updatedAt: '', deletedBy: '', deletedAt: '' });
      insert_('templates', [t]);
      log_(me, 'メニューの型を作成', t.title + repeatLabel_(t));
    }
    const created = fillTemplate_(t, hist, today);
    syncRecordTargets_(today);
    return { ok: true, template: templateWire_(t), created: created, updated: updated, removed: removed };
  });
}
function repeatLabel_(t) {
  if (!t.repeat) return '';
  const W = ['日', '月', '火', '水', '木', '金', '土'];
  return '（毎週' + t.repeat.split(',').map(function (n) { return W[+n]; }).join('・') + '）';
}
function opDeleteTemplate_(ctx) {
  const me = requireRole_(ctx, ['admin', 'leader']);
  const id = String(ctx.req.id || '');
  const keep = !!ctx.req.keepMenus;
  return withLock_(function () {
    const t = table_('templates').rows.filter(function (x) { return x.id === id && !x.deletedAt; })[0];
    if (!t) throw err_('not_found', 'その型は見つかりません。');
    t.deletedBy = me.id; t.deletedAt = now_();
    update_('templates', t);
    let removed = 0;
    if (!keep) {
      const today = today_();
      const gone = table_('menus').rows.filter(function (w) { return w.templateId === t.id && !w.deletedAt && !w.updatedBy && w.date > today; });
      removeMany_('menus', gone); removed = gone.length;
    }
    log_(me, 'メニューの型を削除', t.title + (removed ? '・明日以降の繰り返し ' + removed + '件も削除' : ''));
    return { ok: true, id: id, removed: removed };
  });
}

/** メニューを別の日にコピー（最大31日分） */
function opCopyMenu_(ctx) {
  const me = requireRole_(ctx, ['admin', 'leader']);
  const id = String(ctx.req.id || '');
  const dates = (Array.isArray(ctx.req.dates) ? ctx.req.dates : []).map(function (d) { return reqDate_(d, 'コピー先の日付'); })
    .filter(function (d, i, a) { return a.indexOf(d) === i; }).sort();
  if (!dates.length) throw err_('empty', 'コピー先の日付を選んでください。');
  if (dates.length > 31) throw err_('too_many', '一度にコピーできるのは31日分までです。');
  if (dates[0] < today_()) throw err_('past_date', PAST_MENU_MSG); // 過ぎた日にはコピーしない（A-011）
  return withLock_(function () {
    const src = table_('menus').rows.filter(function (x) { return x.id === id && !x.deletedAt; })[0];
    if (!src) throw err_('not_found', 'そのメニューは見つかりません。');
    const hist = historyIndex_(), now = now_(), pos = menuPositions_(src);
    const rows = dates.map(function (d) {
      return { id: newId_('w'), date: d, group: src.group, positions: src.positions, title: src.title, content: src.content, detail: src.detail, note: src.note,
        video: src.video, templateId: '', targets: computeTargets_(d, src.group, pos, hist).join(','),
        createdBy: me.id, createdAt: now, updatedBy: '', updatedAt: '', deletedBy: '', deletedAt: '' };
    });
    insert_('menus', rows);
    dates.forEach(syncRecordTargets_);
    log_(me, 'メニューをコピー', menuLabel_(src) + ' → ' + dates.map(function (d) { return d.slice(5).replace('-', '/'); }).join('、'));
    return { ok: true, created: rows.length };
  });
}

/** これまでのメニューの一覧（引き継ぎ用。管理者・主将・副主将・マネージャー） */
function opMenuArchive_(ctx) {
  requireRole_(ctx, ['admin', 'leader', 'manager']);
  const list = table_('menus').rows.filter(function (w) { return !w.deletedAt; })
    .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; })
    .map(function (w) { const o = menuWire_(w); o.targetCount = o.targets.length; delete o.targets; return o; });
  return { ok: true, menus: list };
}

// ---------------------------------------------------------------------------
// 取り消した記録（ごみ箱）と復元（管理者・マネージャー。マネージャーは自分が取り消したものだけ戻せる）
// ---------------------------------------------------------------------------
const TRASH_LIST = 200;
/** 取り消す記録をゴミ箱（取り消した記録）に写す。同じ記録（部員・日・記録日時が同じ）の写しがまだ戻されずに
 *  入っていれば、もう入れない：写したあと記録を消す所で止まって送り直しても、ゴミ箱に2件たまらない（A-019） */
function insertTrash_(recs, me, now) {
  if (!recs.length) return;
  const key = function (x) { return x.memberId + '|' + x.date + '|' + (x.createdAt || ''); };
  const have = {};
  table_('trash').rows.forEach(function (x) { if (!x.restoredAt) have[key(x)] = 1; });
  const rows = [];
  recs.forEach(function (r) { const k = key(r); if (have[k]) return; have[k] = 1; rows.push(trashRow_(r, me, now)); });
  insert_('trash', rows);
}
function trashRow_(r, me, now) {
  return { id: newId_('r'), memberId: r.memberId, date: r.date, status: r.status, target: r.target, menuIds: r.menuIds,
    createdBy: r.createdBy, createdAt: r.createdAt, removedBy: me.id, removedAt: now, restoredBy: '', restoredAt: '' };
}
function opTrash_(ctx) {
  requireRole_(ctx, markRoles_());
  const rows = table_('trash').rows;
  const out = [];
  for (let i = rows.length - 1; i >= 0 && out.length < TRASH_LIST; i--) {
    const x = rows[i];
    if (x.restoredAt) continue;
    const m = memberById_(x.memberId);
    out.push({ id: x.id, memberId: x.memberId, name: m ? m.name : x.memberId, date: x.date, status: x.status,
      createdBy: x.createdBy, removedBy: x.removedBy, removedByName: (memberById_(x.removedBy) || {}).name || '', removedAt: x.removedAt });
  }
  return { ok: true, trash: out };
}
function opRestoreRecord_(ctx) {
  const me = requireRole_(ctx, markRoles_());
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const x = table_('trash').rows.filter(function (t) { return t.id === id && !t.restoredAt; })[0];
    if (!x) throw err_('not_found', 'その記録は見つかりません。すでに戻した可能性があります。');
    if (me.perm !== 'admin' && x.removedBy !== me.id) throw err_('forbidden', '自分が取り消した記録だけ戻せます。ほかは管理者に頼んでください。');
    const m = memberById_(x.memberId);
    if (!m || !inRoster_(m, x.date)) throw err_('not_roster', 'この日はその部員が在籍していない日（入部前・退部後など）なので、戻せません。'); // A-009
    if (table_('records').rows.some(function (r) { return r.memberId === x.memberId && r.date === x.date; })) {
      throw err_('exists', 'この日はもう記録があるので戻せません。');
    }
    const now = now_();
    let target = x.target, menuIds = x.menuIds;
    if (x.date >= today_()) { const tgt = targetMap_(x.date); target = tgt[x.memberId] ? '1' : '0'; menuIds = (tgt[x.memberId] || []).join(','); }
    insert_('records', [{ memberId: x.memberId, date: x.date, status: x.status, target: target, menuIds: menuIds,
      createdBy: x.createdBy, createdAt: x.createdAt, updatedBy: me.id, updatedAt: now }]);
    x.restoredBy = me.id; x.restoredAt = now;
    update_('trash', x);
    log_(me, '記録を戻した', (m ? m.name : x.memberId) + ' ' + x.date + '：' + ENC.status[x.status]);
    return { ok: true, date: x.date, records: recordsWire_(x.date, x.date) };
  });
}

// ---------------------------------------------------------------------------
// 部員ごとの全期間の記録（自己ベスト・称号用。だれでも見られる）
// ---------------------------------------------------------------------------
function opMemberHistory_(ctx) {
  requireView_(ctx);
  const m = memberOrThrow_(String(ctx.req.memberId || ''));
  const recs = [];
  table_('records').rows.forEach(function (r) {
    if (r.memberId === m.id) recs.push([r.memberId, r.date, r.status === 'done' ? 1 : 0, r.target === '1' ? 1 : 0, r.updatedBy || r.createdBy, r.createdBy]);
  });
  const ex = exemptsWire_('0000-01-01', '9999-12-31', ctx.me).filter(function (e) { return e.memberId === m.id || e.memberId === 'ALL'; });
  const only = {}; only[m.id] = 1;
  return { ok: true, memberId: m.id, records: recs, exempts: ex, xb: badgeExtras_(only)[m.id] || null };
}
// ---------------------------------------------------------------------------
// 称号（2.32.0）：記録以外から取れる称号の材料と、部員ごとの「いちばん新しい称号」
// ---------------------------------------------------------------------------
// 「いちばん新しい称号」は、全部の記録・動画・応援・やったメニュー・マックス・体重を読んで数えるので、本物のサーバーで2秒くらいかかる（記録が増えるほど長くなる）。
// 2.33.0-t2：1時間ごとの処理（pushHourly）が数えて、スクリプトのプロパティ TITLES にしまっておく。画面を開いたときは読むだけ
// （前は10分ごと、やったメニュー・マックス・体重を書くたびに、次に開いた人が数え終わるのを待っていた）。
// しまった分がない・古いときだけ、その場で数える：1時間ごとの処理が止まっているとき・1時間ごとの処理を入れないテスト環境。
// 名前の横の称号は、取ってから最大1時間おくれて変わる。自分のページの称号は、開くたびに数えるのですぐ出る
const TITLES_OLD_MS = 3 * 3600000, TITLES_OLD_TEST_MS = 3600000;
/**
 * 称号の材料（logic.js の badgeExtra の xb）。only … { 部員ID: 1 }（なければ全員）
 *  wk … やったメニューを残した日と、その日が10トン以上か（中身は本人と幹部にしか見せないので、重さそのものは返さない）
 *  am・nt … 朝4〜9時・夜中0〜4時に撮った動画の日（認められた動画だけ）。sent・got … 応援を送った・もらった日
 */
function badgeExtras_(only) {
  const out = {};
  const want = function (id) { return !!id && (!only || !!only[id]); };
  const get = function (id) { return out[id] || (out[id] = { wk: [], am: [], nt: [], sent: [], got: [] }); };
  table_('workouts').rows.forEach(function (r) {
    if (r.deletedAt || !want(r.memberId)) return;
    let items = [];
    try { items = JSON.parse(r.items || '[]'); } catch (x) { items = []; }
    let ton = 0;
    (Array.isArray(items) ? items : []).forEach(function (it) { if (it && it.w > 0 && it.r > 0) ton += it.w * it.r * (it.s > 0 ? it.s : 1); });
    get(r.memberId).wk.push([r.date, ton >= KLogic.TON_MARK ? KLogic.TON_MARK : 0]);
  });
  ['clips', 'clipsOld'].forEach(function (k) {
    table_(k).rows.forEach(function (c) {
      if (c.deletedAt || c.status !== 'ok' || !want(c.memberId)) return;
      const h = Number(String(c.recordedAt || '').slice(11, 13));
      if (!/^\d{4}-\d{2}-\d{2} \d{2}/.test(String(c.recordedAt || ''))) return;
      if (h >= 4 && h < 9) get(c.memberId).am.push(c.date);
      else if (h < KLogic.DAY_START_H) get(c.memberId).nt.push(c.date);
    });
  });
  table_('stamps').rows.forEach(function (st) {
    const d = String(st.at || '').slice(0, 10);
    if (!d) return;
    if (want(st.fromId)) get(st.fromId).sent.push(d);
    if (want(st.target)) get(st.target).got.push(d);
  });
  return out;
}
/** 部員ごとの、いちばん新しく取った称号 { 部員ID: 称号のキー } */
function titlesMap_() {
  let v = null;
  try { v = JSON.parse(prop_('TITLES') || 'null'); } catch (x) { v = null; }
  return v && v.m && Math.abs(Date.now() - v.at) < (hourlyWanted_() ? TITLES_OLD_MS : TITLES_OLD_TEST_MS) ? v.m : titlesCount_();
}
/** 数えて、しまっておく */
function titlesCount_() {
  const today = today_(), goal = weekGoal_(), idx = logicIdx_(), xb = badgeExtras_(null);
  const maxes = maxWire_(null), body = bodyWire_(null);
  const order = {};
  KLogic.badgeList(goal).forEach(function (b, i) { order[b.key] = i; });
  const out = {};
  members_().forEach(function (m) {
    if (!m.active || m.gone || !counted_(m)) return;
    const mw = memberWire_(m, false);
    const p = KLogic.personal(idx, mw, today, goal, KLogic.badgeExtra(maxes, body, xb[m.id] || null, m.id));
    let best = '', bd = '';
    Object.keys(p.earned).forEach(function (k) {
      const d = p.earned[k];
      if (d > bd || (d === bd && (order[k] || 0) > (order[best] || 0))) { best = k; bd = d; }
    });
    if (best) out[m.id] = best;
  });
  try {
    const s = JSON.stringify({ at: Date.now(), m: out });
    PropertiesService.getScriptProperties().setProperty('TITLES', s);
    if (REQ_ && REQ_.props) REQ_.props.TITLES = s;
  } catch (x) { console.error(x); } // しまえなくても、数えた分は返す
  return out;
}
/** 部員ごとの通算の実施回数と最初の記録日 { id: [回数, 最初の日] } */
/**
 * 通算の回数と、読み込む範囲より前の週ごとの回数。
 * past … { from: いちばん古い週の月曜, to: 範囲の中で最初のまるごとの週の月曜（ここから前の週）, c: { 部員ID: 週ごとの回数を1けたずつ並べた文字 } }
 */
function lifeAndPast_(from) {
  const life = {};
  const cf = countFrom_();
  const rows = cf ? table_('records').rows.filter(function (r) { return r.date >= cf; }) : table_('records').rows; // 集計を始める前は数えない
  rows.forEach(function (r) {
    if (r.status !== 'done') return;
    const x = life[r.memberId] || (life[r.memberId] = [0, r.date]);
    x[0]++; if (r.date < x[1]) x[1] = r.date;
  });
  if (!from) return { life: life, past: null };
  const B = dow_(from) === 1 ? from : addDays_(weekStartOf_(from), 7);
  let first = '';
  rows.forEach(function (r) { if (r.status === 'done' && r.date < B && (!first || r.date < first)) first = r.date; });
  if (!first) return { life: life, past: null };
  const W0 = weekStartOf_(first);
  const weeks = Math.round((Date.parse(B) - Date.parse(W0)) / 604800000);
  const cnt = {};
  rows.forEach(function (r) {
    if (r.status !== 'done' || r.date >= B) return;
    const i = Math.floor((Date.parse(r.date) - Date.parse(W0)) / 604800000);
    const a = cnt[r.memberId] || (cnt[r.memberId] = []);
    a[i] = (a[i] || 0) + 1;
  });
  const c = {};
  Object.keys(cnt).forEach(function (id) {
    let str = '';
    for (let i = 0; i < weeks; i++) str += String(Math.min(9, cnt[id][i] || 0));
    c[id] = str.replace(/0+$/, '');
  });
  return { life: life, past: { from: W0, to: B, c: c } };
}

// ---------------------------------------------------------------------------
// 体重・体組成（入力は管理者・マネージャー・主将・副主将。数値はだれでも見られる。メモは幹部だけ）
// ---------------------------------------------------------------------------
const BODY_RANGE = { weight: [20, 250, '体重'], fat: [1, 70, '体脂肪率'], muscle: [5, 150, '筋肉量'] };
function bodyNum_(v, key) {
  const s = String(v == null ? '' : v).trim().replace(/[０-９．]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); });
  if (!s) return '';
  const n = Number(s), r = BODY_RANGE[key];
  if (!isFinite(n) || n < r[0] || n > r[1]) throw err_('bad_number', r[2] + 'は ' + r[0] + '〜' + r[1] + ' の数で入れてください。');
  return String(Math.round(n * 10) / 10);
}
function bodyWire_(me) {
  const staff = !!(me && STAFF[me.perm]);
  return table_('body').rows.filter(function (b) { return !b.deletedAt; })
    .map(function (b) { return [b.id, b.memberId, b.date, b.weight === '' ? null : Number(b.weight), b.fat === '' ? null : Number(b.fat), b.muscle === '' ? null : Number(b.muscle), staff ? b.note : '', staff ? b.createdBy : '']; });
}
// ---- マックス測定（2.30.0）。入れる・直す・消すのは本人と幹部。数値はみんなが見られる。メモは本人と幹部だけ ----
const MAX_KEYS = [['bp', 'ベンチプレス'], ['sq', 'スクワット'], ['dl', 'デッドリフト']];
function maxNum_(v, label) {
  const s = String(v == null ? '' : v).trim().replace(/[０-９．]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); });
  if (!s) return '';
  const n = Number(s);
  if (!isFinite(n) || n < 1 || n > 500) throw err_('bad_number', label + 'は 1〜500 の数（kg）で入れてください。');
  return String(Math.round(n * 10) / 10);
}
function maxWire_(me) {
  const staff = !!(me && STAFF[me.perm]);
  return table_('maxes').rows.filter(function (x) { return !x.deletedAt; }).map(function (x) {
    const mine = !!(me && me.id === x.memberId);
    return [x.id, x.memberId, x.date, x.bp === '' ? null : Number(x.bp), x.sq === '' ? null : Number(x.sq), x.dl === '' ? null : Number(x.dl), staff || mine ? x.note : '', staff ? x.createdBy : ''];
  });
}
function maxCanEdit_(me, memberId) { return !!me && me.perm !== 'guest' && (me.id === String(memberId) || !!STAFF[me.perm]); }
/** 入れる（同じ人・同じ測定日は上書き）。本人は自分の分だけ。幹部は全員分（まとめて入れるのも） */
/** 操作履歴の「○人（名前…）」：同じ人の行が何行あっても名前は1回（行の数がちがうときは「○件・」を前に付ける） */
function logNames_(names) {
  const un = names.filter(function (n, i) { return names.indexOf(n) === i; });
  return (un.length !== names.length ? names.length + '件・' : '') + un.length + '人（' + un.slice(0, 10).join('、') + (un.length > 10 ? 'ほか' : '') + '）';
}
function opSaveMax_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const rows = Array.isArray(ctx.req.rows) ? ctx.req.rows : [];
  if (!rows.length) throw err_('empty', 'ベンチプレス・スクワット・デッドリフトのどれかを入れてください。');
  if (rows.length > 200) throw err_('too_many', '一度に入れられるのは200人分までです。');
  const today = today_();
  const input = rows.map(function (r) {
    try {
      // replace：「直す」（その日の記録を見せたまま保存）だけ true。ほかは入れた種目だけを書きかえ、空の種目とメモは前の値を残す（A-004・D-003：ユーザーの決定 12/6）
      const d = { memberId: String(r.memberId || ''), date: reqDate_(r.date, '測定日'), note: text_(r.note, 100, 'メモ', false), replace: r.replace === true };
      MAX_KEYS.forEach(function (k) { d[k[0]] = maxNum_(r[k[0]], k[1]); });
      if (d.date > today) throw err_('future_date', '未来の日付には入れられません。');
      if (d.bp === '' && d.sq === '' && d.dl === '') throw err_('empty', 'ベンチプレス・スクワット・デッドリフトのどれかを入れてください。');
      if (!maxCanEdit_(me, d.memberId)) throw err_('forbidden', 'ほかの人のマックスを入れられるのは幹部だけです。');
      return d;
    } catch (e) {
      // まとめて入れるとき：だれの欄かが分かるように名前を付ける（B-010）
      if (rows.length > 1 && e && e.appError) { const mm = memberById_(String(r.memberId || '')); if (mm) e.message = mm.name + ' さん：' + e.message; }
      throw e;
    }
  });
  return withLock_(function () {
    const now = now_(), cur = {};
    table_('maxes').rows.forEach(function (x) { if (!x.deletedAt) cur[x.memberId + '|' + x.date] = x; });
    const missing = [];
    input.forEach(function (d) {
      const m = memberById_(d.memberId);
      if (!m || m.gone) { const n = m ? m.name : 'ID ' + d.memberId; if (missing.indexOf(n) < 0) missing.push(n); }
    });
    if (missing.length) throw err_('not_found', '名簿に見つからない人がいます（' + missing.join('、') + '）。だれのマックスも変えていません。画面を開き直してから入れ直してください。');
    const ins = [], names = [];
    let upd = 0;
    input.forEach(function (d) {
      const m = memberOrThrow_(d.memberId), ex = cur[d.memberId + '|' + d.date];
      if (ex) {
        if (d.replace) Object.assign(ex, { bp: d.bp, sq: d.sq, dl: d.dl, note: d.note });
        else {
          MAX_KEYS.forEach(function (k) { if (d[k[0]] !== '') ex[k[0]] = d[k[0]]; });
          if (d.note) ex.note = d.note;
        }
        Object.assign(ex, { updatedBy: me.id, updatedAt: now });
        update_('maxes', ex); upd++;
      } else {
        const row = Object.assign({ id: newId_('x') }, { memberId: d.memberId, date: d.date, bp: d.bp, sq: d.sq, dl: d.dl, note: d.note }, { createdBy: me.id, createdAt: now, updatedBy: '', updatedAt: '', deletedBy: '', deletedAt: '' });
        ins.push(row); cur[d.memberId + '|' + d.date] = row;
      }
      names.push(m.name);
    });
    insert_('maxes', ins);
    log_(me, 'マックスを記録', logNames_(names));
    return { ok: true, added: ins.length, updated: upd, maxes: maxWire_(me) };
  });
}
function opDeleteMax_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const x = table_('maxes').rows.filter(function (r) { return r.id === id && !r.deletedAt; })[0];
    if (!x) throw err_('not_found', 'その記録は見つかりません。');
    if (!maxCanEdit_(me, x.memberId)) throw err_('forbidden', 'ほかの人のマックスを消せるのは幹部だけです。');
    x.deletedBy = me.id; x.deletedAt = now_();
    update_('maxes', x);
    log_(me, 'マックスを削除', ((memberById_(x.memberId) || {}).name || x.memberId) + ' ' + x.date);
    return { ok: true, id: id, maxes: maxWire_(me) };
  });
}
// 2.31.1：使い終わった特例の関数（前のマックスのフォームの取りこみ importMaxFromForm・退部日の特例 fixLeftDate1205・夜中の動画の付け替え fixNightClips）は消した（A-007・D-007。記録は PROJECT_LOG と git に残っている）

// ---- やったメニュー（トレーニング内容。任意） ----
// 2.29.0：画面は1セット＝1行で送る（同じ種目が続く行が1つの種目）。行は100まで・種目（続く行のまとまり）は30まで
const WK_MAX_ITEMS = 100, WK_MAX_EX = 30, WK_PAST_DAYS = 60;
/** 同じ種目が続く行をまとめる → [{k, n}]（画面の wkGroups と同じ） */
function wkGroups_(items) {
  const g = [];
  items.forEach(function (it) { const k = exKey_(it.n); if (!g.length || g[g.length - 1].k !== k) g.push({ k: k, n: it.n }); });
  return g;
}
/** 見てよい人：本人と幹部（管理者・マネージャー・主将・副主将）。見るだけの人は見られない */
function wkCanSee_(me, memberId) { return !!me && me.perm !== 'guest' && (me.id === String(memberId) || !!STAFF[me.perm]); }
function wkWire_(r) {
  let items = [];
  try { items = JSON.parse(r.items || '[]'); } catch (x) { items = []; }
  return { d: r.date, items: Array.isArray(items) ? items : [], note: r.note || '', at: r.updatedAt || r.createdAt || '' };
}
/** 数：空なら null。範囲の外・数でないものはエラー */
function wkNum_(v, label, max, step) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).normalize('NFKC').trim());
  if (!isFinite(n) || n <= 0 || n > max) throw err_('bad_number', label + 'は 0 より大きく ' + max + ' 以下の数で入れてください。');
  return step === 1 ? Math.round(n) : Math.round(n * 100) / 100;
}
function wkItems_(arr) {
  const list = Array.isArray(arr) ? arr : [];
  if (list.length > WK_MAX_ITEMS) throw err_('too_many', 'セットは全部で' + WK_MAX_ITEMS + 'セットまでです。');
  const out = [];
  list.forEach(function (it) {
    it = it || {};
    const n = text_(it.n, 40, '種目名', false);
    const w = wkNum_(it.w, '重さ（kg）', 1000, 0), r = wkNum_(it.r, '回数', 1000, 1), s = wkNum_(it.s, 'セット数', 100, 1);
    if (!n) { if (w !== null || r !== null || s !== null) throw err_('required', '種目名を入れてください（重さ・回数・セットだけの行があります）。'); return; }
    out.push({ n: n, w: w, r: r, s: s });
  });
  if (wkGroups_(out).length > WK_MAX_EX) throw err_('too_many', '種目は' + WK_MAX_EX + '個までです。');
  return out;
}
function opWorkouts_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const mid = String(ctx.req.memberId || me.id);
  if (!wkCanSee_(me, mid)) throw err_('forbidden', 'やったメニューを見られるのは、本人と幹部だけです。');
  const from = ctx.req.from ? reqDate_(ctx.req.from, '開始日') : '', to = ctx.req.to ? reqDate_(ctx.req.to, '終了日') : '';
  const rows = table_('workouts').rows.filter(function (r) { return r.memberId === mid && !r.deletedAt && (!from || r.date >= from) && (!to || r.date <= to); })
    .sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 500);
  return { ok: true, memberId: mid, workouts: rows.map(wkWire_) };
}
/** 自己ベストの比べ方（画面の wkBetter と同じ）：重いほう。同じ重さなら回数の多いほう。重さのない種目は回数 */
function wkBetter_(a, b) {
  if (!b) return true;
  if (a.w !== null) return b.w === null || a.w > b.w || (a.w === b.w && (a.r || 0) > (b.r || 0));
  return a.r !== null && b.w === null && a.r > (b.r || 0);
}
/** 幹部：この数日（ふつうは7日）で自己ベストを更新した人（2.28.1）。初めて入れた種目は数えない */
function opWkPRs_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  if (!me || me.perm === 'guest' || !STAFF[me.perm]) throw err_('forbidden', '自己ベストを更新した人の一覧を見られるのは、幹部だけです。');
  const days = Math.min(31, Math.max(1, Math.round(+ctx.req.days || 7)));
  const today = today_(), from = addDays_(today, -(days - 1));
  const by = {};
  table_('workouts').rows.forEach(function (r) { if (!r.deletedAt && r.date <= today) (by[r.memberId] || (by[r.memberId] = [])).push(r); });
  const out = [], canon0 = exCanonMap_(); // 種目は「種目の動画」の別の書き方も同じとみなす（画面の自己ベストと同じ：A-008）
  Object.keys(by).forEach(function (mid) {
    const m = memberById_(mid);
    if (!m || m.gone) return;
    const best = {};
    by[mid].sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (r) {
      const day = {};
      wkWire_(r).items.forEach(function (it) {
        if (!it || !it.n) return;
        const w = it.w === null || it.w === undefined || it.w === '' ? null : +it.w, rp = it.r ? +it.r : null;
        if (w === null && rp === null) return;
        const k = exCanon_(canon0, it.n), c = { w: w, r: rp };
        if (!day[k] || wkBetter_(c, day[k].c)) day[k] = { c: c, n: it.n };
      });
      Object.keys(day).forEach(function (k) {
        const x = day[k], prev = best[k];
        if (r.date >= from && prev && wkBetter_(x.c, prev)) out.push({ m: mid, d: r.date, n: x.n, w: x.c.w, r: x.c.r, pw: prev.w, pr: prev.r });
        if (wkBetter_(x.c, prev)) best[k] = x.c;
      });
    });
  });
  out.sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; });
  // 目安に届いた人（2.29.0）：重さの目安に、推定1RM（重さ×(1＋回数÷40)）がこの期間にはじめて届いた人。
  // ベンチプレス・スクワット・デッドリフトは ExRx の基準（18〜39歳の男性。logic.js の exrxLevels）で、いちばん新しい体重の 基本・目標・上級。
  // この期間にはじめて届いた段階のうち、いちばん上を1つ出す（lv：0＝基本・1＝目標・2＝上級）。ほかの種目は部で決めた体重×倍率（2.5kg単位。lv なし）。
  // 種目は名前か「種目の動画」の別の書き方で同じとみなす（画面の wkBlock・liftBlock と同じ）
  const goals = [];
  {
    const canon = exCanonMap_(), bw = {}, seen = {};
    const lifts = KLogic.EXRX_LIFTS.map(function (n) { return { name: n, ex: true }; }).concat(liftRatios_()).filter(function (x) {
      const k = exCanon_(canon, x.name);
      if (seen[k]) return false;
      seen[k] = 1; x.key = k; return true;
    });
    table_('body').rows.forEach(function (b) { const w = +b.weight; if (b.deletedAt || !(w > 0)) return; if (!bw[b.memberId] || b.date >= bw[b.memberId].d) bw[b.memberId] = { d: b.date, w: w }; });
    Object.keys(by).forEach(function (mid) {
      const m = memberById_(mid);
      if (!m || m.gone || !bw[mid]) return;
      const days = by[mid].slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).map(function (r) { return { d: r.date, items: wkWire_(r).items }; });
      lifts.forEach(function (lift) {
        const ts = lift.ex ? KLogic.exrxLevels(lift.name, bw[mid].w) : [Math.round(bw[mid].w * (+lift.ratio || 0) / 2.5) * 2.5];
        if (!ts || !(ts[0] > 0)) return;
        const first = ts.map(function () { return ''; });
        let best = 0, en = '';
        days.forEach(function (x) {
          x.items.forEach(function (it) {
            if (!it || !it.n || exCanon_(canon, it.n) !== lift.key) return;
            const v = wk1rm_(it.w, it.r), v1 = Math.round(v * 10) / 10;
            if (v > best) { best = v; en = it.n; }
            ts.forEach(function (t, k) { if (!first[k] && v1 >= t) first[k] = x.d; });
          });
        });
        for (let k = ts.length - 1; k >= 0; k--) {
          if (!first[k]) continue; // まだ届いていない段階
          if (first[k] >= from) { const g = { m: mid, n: lift.name, en: en, d: first[k], rm: Math.round(best * 10) / 10, t: ts[k] }; if (lift.ex) g.lv = k; goals.push(g); }
          break; // 届いているいちばん上の段階が、この期間より前なら、新しく届いたものはない
        }
      });
    });
    goals.sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; });
  }
  return { ok: true, from: from, to: today, prs: out.slice(0, 200), goals: goals.slice(0, 200) };
}
/**
 * やったメニューに出てくる種目名（2.29.0）：幹部の「種目の動画」で、種目辞典にも登録にもない名前を出すため（辞典は画面が持っているので、ここでは名前を集めるだけ）。
 * この1年の分。名前のゆれ（exFold）が同じものは1つにまとめ、いちばん多い書き方を出す。{n: 名前, c: 行の数, m: 人数, d: いちばん新しい日}
 */
function opWkNames_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  if (!me || me.perm === 'guest' || !STAFF[me.perm]) throw err_('forbidden', '種目名の一覧を見られるのは、幹部だけです。');
  const from = addDays_(today_(), -365), by = {};
  table_('workouts').rows.forEach(function (r) {
    if (r.deletedAt || r.date < from) return;
    const m = memberById_(r.memberId);
    if (!m || m.gone) return;
    wkWire_(r).items.forEach(function (it) {
      const n = it && it.n ? String(it.n).trim() : '';
      const k = n ? KLogic.exFold(n) : '';
      if (!k) return;
      const o = by[k] || (by[k] = { names: {}, c: 0, mem: {}, d: '' });
      o.names[n] = (o.names[n] || 0) + 1;
      o.c++; o.mem[r.memberId] = 1;
      if (r.date > o.d) o.d = r.date;
    });
  });
  const out = Object.keys(by).map(function (k) {
    const o = by[k], names = Object.keys(o.names).sort(function (a, b) { return o.names[b] - o.names[a]; });
    return { n: names[0], c: o.c, m: Object.keys(o.mem).length, d: o.d };
  }).sort(function (a, b) { return b.c - a.c || (a.d < b.d ? 1 : -1); });
  return { ok: true, names: out.slice(0, 500) };
}
/** 推定1RM（2.29.0）：重さ×(1＋回数÷40)。重さと回数がそろっているときだけ（画面の wk1rm と同じ） */
function wk1rm_(w, r) { w = +w || 0; r = +r || 0; return w > 0 && r >= 1 ? w * (1 + r / 40) : 0; }
/** 種目名 → くらべるときの鍵の表：「種目の動画」の名前と別の書き方 → その ID（画面の wkCanon と同じ） */
/**
 * 種目の同じさ（2.29.0）：名前のゆれをそろえた形（logic.js の exFold）で、「種目の動画」の名前・別の書き方を同じ種目とみなす。
 * ベンチプレス・スクワット・デッドリフトは、種目辞典の別名（logic.js の EXRX_ALIASES）も同じ種目（画面の種目辞典と同じ答え）
 */
function exCanonMap_() {
  const m = {};
  table_('exercises').rows.forEach(function (x) {
    if (x.deletedAt) return;
    [x.name].concat(x.aliases ? String(x.aliases).split('、') : []).forEach(function (a) { const k = KLogic.exFold(a); if (k && !m[k]) m[k] = 'x:' + x.id; });
  });
  KLogic.EXRX_LIFTS.forEach(function (lift) {
    const names = [lift].concat(KLogic.EXRX_ALIASES[lift] || []);
    let c = '';
    names.forEach(function (n) { const k = KLogic.exFold(n); if (!c && m[k]) c = m[k]; });
    c = c || 'e:' + KLogic.exFold(lift);
    names.forEach(function (n) { const k = KLogic.exFold(n); if (!m[k]) m[k] = c; });
  });
  return m;
}
function exCanon_(map, n) { const k = KLogic.exFold(n); return map[k] || 'k:' + k; }
/** 自分のその日のやったメニューを残す（上書き）。種目もメモも空なら、その日の分を消す */
function opSaveWorkout_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const m = memberById_(me.id);
  if (!m || !counted_(m) || m.gone) throw err_('not_player', 'やったメニューを残せるのは選手だけです。');
  const today = today_();
  const date = reqDate_(ctx.req.date, '日付');
  if (date > today) throw err_('future_date', '未来の日付には入れられません。');
  if (date < addDays_(today, -WK_PAST_DAYS)) throw err_('too_old', WK_PAST_DAYS + '日より前の日には入れられません。');
  const items = wkItems_(ctx.req.items), note = text_(ctx.req.note, 300, 'メモ', false);
  return withLock_(function () {
    const now = now_();
    const ex = table_('workouts').rows.filter(function (r) { return r.memberId === me.id && r.date === date && !r.deletedAt; })[0] || null;
    // base（2.33.0-t2）：画面が元にした記録の時刻（at。その日の記録がなければ空）。そのあとで変わっていて、中身もちがうときは上書きしない。
    // ＝途中で止まっていた前の「保存」がおくれて届いたとき・ほかの端末で直したあとに古い画面から保存したときに、新しい中身が消えないように。base の無い前の版の画面は、今までどおり上書きする
    if (typeof ctx.req.base === 'string' && (items.length || note || ex)) {
      const same = !!ex && ex.items === JSON.stringify(items) && String(ex.note || '') === note;
      if (same) return { ok: true, workout: wkWire_(ex) }; // 同じ中身がもう入っている（送り直しで2回届いたときなど）
      if ((ex ? wkWire_(ex).at : '') !== ctx.req.base) throw err_('conflict', 'この日の記録が、そのあいだに変わっています。もう一度「保存」を押すと、この内容に置きかえます。');
    }
    if (!items.length && !note) {
      if (ex) { ex.deletedAt = now; ex.updatedBy = me.id; ex.updatedAt = now; update_('workouts', ex); log_(me, 'やったメニューを消した', date); }
      return { ok: true, removed: true, date: date };
    }
    let row = ex;
    if (ex) Object.assign(ex, { items: JSON.stringify(items), note: note, updatedBy: me.id, updatedAt: now });
    else row = { id: newId_('w'), memberId: me.id, date: date, items: JSON.stringify(items), note: note, createdBy: me.id, createdAt: now, updatedBy: '', updatedAt: '', deletedAt: '' };
    if (ex) update_('workouts', ex); else insert_('workouts', [row]);
    const gs = wkGroups_(items);
    log_(me, 'やったメニューを記録', date + '：' + gs.length + '種目・' + items.reduce(function (a, i) { return a + (i.s || 1); }, 0) + 'セット' + (gs.length ? '（' + gs.slice(0, 3).map(function (g) { return g.n; }).join('、') + (gs.length > 3 ? 'ほか' : '') + '）' : ''));
    return { ok: true, workout: wkWire_(row) };
  });
}

function opSaveBody_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader']);
  const rows = Array.isArray(ctx.req.rows) ? ctx.req.rows : [];
  if (!rows.length) throw err_('empty', '体重・体脂肪率・筋肉量のどれかを入れてください。');
  if (rows.length > 200) throw err_('too_many', '一度に入れられるのは200人分までです。');
  const today = today_();
  const input = rows.map(function (r) {
    try {
      const d = { memberId: String(r.memberId || ''), date: reqDate_(r.date, '測定日'),
        weight: bodyNum_(r.weight, 'weight'), fat: bodyNum_(r.fat, 'fat'), muscle: bodyNum_(r.muscle, 'muscle'), note: text_(r.note, 100, 'メモ', false) };
      if (d.date > today) throw err_('future_date', '未来の日付には入れられません。');
      if (d.weight === '' && d.fat === '' && d.muscle === '') throw err_('empty', '体重・体脂肪率・筋肉量のどれかを入れてください。');
      if (r.replace === true) Object.defineProperty(d, '_replace', { value: true }); // 書きこむ列には入れない
      return d;
    } catch (e) {
      if (rows.length > 1 && e && e.appError) { const mm = memberById_(String(r.memberId || '')); if (mm) e.message = mm.name + ' さん：' + e.message; } // だれの欄か（B-010）
      throw e;
    }
  });
  return withLock_(function () {
    const now = now_();
    const cur = {};
    table_('body').rows.forEach(function (b) { if (!b.deletedAt) cur[b.memberId + '|' + b.date] = b; });
    // 書く前に全員を確かめる：1人でも見つからなければ、だれの体重も変えずに止める（A-019）
    const missing = [];
    input.forEach(function (d) {
      const m = memberById_(d.memberId);
      if (!m || m.gone) { const n = m ? m.name : 'ID ' + d.memberId; if (missing.indexOf(n) < 0) missing.push(n); }
    });
    if (missing.length) throw err_('not_found', '名簿に見つからない人がいます（' + missing.join('、') + '）。退部などで名簿から外れた可能性があります。だれの体重も変えていません。画面を開き直してから入れ直してください。');
    const ins = [], names = [];
    let upd = 0;
    input.forEach(function (d) {
      const m = memberOrThrow_(d.memberId);
      const ex = cur[d.memberId + '|' + d.date];
      if (ex) {
        // 入れた項目だけを書きかえ、空の項目とメモは前の値を残す（まとめて入れると、本人のメモや体脂肪率が消えていた：A-004）
        if (d._replace) Object.assign(ex, { weight: d.weight, fat: d.fat, muscle: d.muscle, note: d.note });
        else {
          ['weight', 'fat', 'muscle'].forEach(function (k) { if (d[k] !== '') ex[k] = d[k]; });
          if (d.note) ex.note = d.note;
        }
        Object.assign(ex, { updatedBy: me.id, updatedAt: now });
        update_('body', ex); upd++;
      } else {
        const row = Object.assign({ id: newId_('b') }, d, { createdBy: me.id, createdAt: now, updatedBy: '', updatedAt: '', deletedBy: '', deletedAt: '' });
        ins.push(row); cur[d.memberId + '|' + d.date] = row;
      }
      names.push(m.name);
    });
    insert_('body', ins);
    log_(me, '体組成を記録', logNames_(names));
    return { ok: true, added: ins.length, updated: upd, body: bodyWire_(me) };
  });
}
function opDeleteBody_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader']);
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const b = table_('body').rows.filter(function (x) { return x.id === id && !x.deletedAt; })[0];
    if (!b) throw err_('not_found', 'その記録は見つかりません。');
    if (me.perm !== 'admin' && b.createdBy !== me.id) throw err_('forbidden', '自分が入れた体重の記録だけ消せます。ほかは管理者に頼んでください。');
    b.deletedBy = me.id; b.deletedAt = now_();
    update_('body', b);
    log_(me, '体組成を削除', ((memberById_(b.memberId) || {}).name || b.memberId) + ' ' + b.date);
    return { ok: true, id: id };
  });
}

// ---------------------------------------------------------------------------
// 応援スタンプ（ログイン不要。端末ごとに同じ相手・できごと・スタンプは1回。もう一度押すと取り消し）
// ---------------------------------------------------------------------------
const STAMP_KINDS = { clap: 1, fire: 1, muscle: 1, party: 1, hundred: 1, rugby: 1, crown: 1, star: 1, cheer: 1 };
const STAMP_DAY_MAX = 300;        // 1人（ログインしていないときは1端末）1日あたり
const STAMP_ALL_DAY_MAX = 3000;   // 部全体で1日あたり（E-013：端末の番号を変えても超えられないように）
const FEEDBACK_DAY_MAX = 10;      // 要望・不具合：1人（ログインしていないときは1端末）1日あたり
const FEEDBACK_ALL_DAY_MAX = 40;  // 部全体で1日あたり（1件ごとに管理者へ通知が行くので）
/** 1日の件数を数える鍵：ログインした人ごと（いなければ端末ごと）と、部全体（E-013） */
function dayKeys_(prefix, ctx, device) {
  const day = today_();
  return { one: prefix + ':' + (ctx.me ? 'u:' + ctx.me.id : 'd:' + device) + ':' + day, all: prefix + ':all:' + day };
}
/** 応援をまとめる（端末ごとの「自分が押した」は別に返す。作り置き用） */
function stampsAll_(from) {
  const by = {}, mine = {};
  table_('stamps').rows.forEach(function (s) {
    if (s.at.slice(0, 10) < from) return;
    const k = s.target + '|' + s.event;
    const o = by[k] || (by[k] = { t: s.target, e: s.event, c: {}, f: [], mine: [], at: '' });
    o.c[s.kind] = (o.c[s.kind] || 0) + 1;
    if (s.fromId && o.f.indexOf(s.fromId) < 0) o.f.push(s.fromId);
    if (s.at > o.at) o.at = s.at;
    if (s.device) { const d = mine[s.device] || (mine[s.device] = {}); (d[k] = d[k] || []).push(s.kind); }
  });
  return { list: Object.keys(by).map(function (k) { return by[k]; }), mine: mine };
}
function stampsWire_(from, device) {
  const dev = String(device || '');
  const by = {};
  table_('stamps').rows.forEach(function (s) {
    if (s.at.slice(0, 10) < from) return;
    const k = s.target + '|' + s.event;
    const o = by[k] || (by[k] = { t: s.target, e: s.event, c: {}, f: [], mine: [], at: '' });
    o.c[s.kind] = (o.c[s.kind] || 0) + 1;
    if (s.fromId && o.f.indexOf(s.fromId) < 0) o.f.push(s.fromId);
    if (dev && s.device === dev) o.mine.push(s.kind);
    if (s.at > o.at) o.at = s.at;
  });
  return Object.keys(by).map(function (k) { return by[k]; });
}
function opStamp_(ctx) {
  requireView_(ctx);
  const req = ctx.req;
  const target = String(req.target || ''), event = String(req.event || ''), kind = String(req.kind || '');
  const device = String(req.device || ''), fromId = setlogOn_() ? (ctx.me && ctx.me.perm !== 'guest' ? ctx.me.id : '') : String(req.from || ''); // 全員ログイン版：送った人はログインした本人だけ（見るだけの人は名前なし）
  if (!has_(STAMP_KINDS, kind)) throw err_('bad_stamp', 'そのスタンプは使えません。');
  if (!/^[a-z]:[0-9A-Za-z:\-]{1,40}$/.test(event)) throw err_('bad_stamp', '応援する内容が正しくありません。');
  if (!/^[0-9a-f]{16,40}$/.test(device)) throw err_('bad_stamp', 'この端末からは送れません。画面を開き直してください。');
  const m = memberOrThrow_(target);
  if (!m.active || !counted_(m)) throw err_('not_found', 'その部員には送れません。');
  if (fromId && !memberById_(fromId)) throw err_('not_found', '送る人が見つかりません。');
  const cache = CacheService.getScriptCache();
  const dk = dayKeys_('stamp', ctx, device), ck = dk.one;
  const n = parseInt(cache.get(ck) || '0', 10), na = parseInt(cache.get(dk.all) || '0', 10);
  if (n >= STAMP_DAY_MAX || na >= STAMP_ALL_DAY_MAX) throw err_('too_many', '今日はもう送れません。また明日どうぞ。');
  const res = withLock_(function () {
    const t = table_('stamps');
    const ex = t.rows.filter(function (s) { return s.device === device && s.target === target && s.event === event && s.kind === kind; })[0];
    let on;
    if (ex) { remove_('stamps', ex); on = false; }
    else {
      insert_('stamps', [{ id: newId_('s'), target: target, event: event, kind: kind, fromId: fromId, device: device, at: now_() }]);
      on = true;
      cache.put(ck, String(n + 1), 86400); cache.put(dk.all, String(na + 1), 86400);
    }
    const mine = stampsWire_('0000-01-01', device).filter(function (o) { return o.t === target && o.e === event; })[0] || { t: target, e: event, c: {}, f: [], mine: [], at: '' };
    return { ok: true, on: on, stamp: mine };
  });
  if (res.on && fromId !== target) notifyCheer_(target, kind, fromId); // 2.28.1：応援はすぐ知らせる（ロックの外。自分への応援は知らせない）
  return res;
}
/** 応援が届いたことを、すぐ本人に知らせる（2.28.1。前は1時間ごとにまとめて・夜は送らなかった）。
 *  続けて押されたときに何度も鳴らないよう、同じ人への通知は1分に1回まで（同じ tag なので、届いた通知は置きかわる） */
const CHEER_GAP_SEC = 60;
function notifyCheer_(target, kind, fromId) {
  try {
    const c = CacheService.getScriptCache(), key = 'cheerpush:' + target;
    if (c.get(key)) return;
    const rows = pushTargets_('cheer').filter(function (r) { return r.memberId === target && pushSelfOk_(r); });
    if (!rows.length) return;
    c.put(key, '1', CHEER_GAP_SEC);
    const f = fromId ? memberById_(fromId) : null;
    sendPush_(rows, function () {
      return { title: withEmoji_(f ? pushEmoji_(f.id, '📣') : '📣', '応援が届きました ' + (STAMP_EMOJI[kind] || '')), body: cheerFrom_(f ? [f.name] : []) + 'スタンプが届いています。', url: './#member/' + target, tag: 'cheer' };
    }, { light: true });
  } catch (x) { console.error(x); }
}

// ---------------------------------------------------------------------------
// 暗証番号を忘れたとき：ログイン画面から管理者に再発行を頼む（ログイン不要。何度も送れないようにする）
// ---------------------------------------------------------------------------
const PIN_REQ_DAYS = 14;
function opPinRequest_(ctx) {
  const id = String(ctx.req.memberId || '');
  const cache = CacheService.getScriptCache();
  const all = parseInt(cache.get('pinreq:all') || '0', 10);
  if (all >= 30) throw err_('busy', '依頼が多すぎます。しばらく待ってから送ってください。');
  if (cache.get('pinreq:' + id)) throw err_('already', 'すでに依頼を送っています。管理者が暗証番号を出し直すのを待ってください。');
  const m = withLock_(function () {
    const m = memberById_(id);
    if (!m || !m.active || m.gone || !STAFF[m.perm]) throw err_('not_found', 'ログインできる人の中から選んでください。');
    const s = peopleRow_(m);
    s.pinReqAt = now_();
    update_('people', s);
    log_(meOf_(m), '暗証番号の再発行を依頼', '');
    cache.put('pinreq:' + id, '1', 1800);
    cache.put('pinreq:all', String(all + 1), 3600);
    return m;
  });
  notifyPinRequest_(m);
  return { ok: true };
}
function pinRequests_() {
  const limit = nowPlusMin_(-PIN_REQ_DAYS * 1440);
  return members_().filter(function (m) { return m.set && m.set.pinReqAt && m.set.pinReqAt > limit && m.active && !m.gone && STAFF[m.perm]; })
    .map(function (m) { return { id: m.id, name: m.name, perm: m.perm, at: m.set.pinReqAt }; });
}
function opDismissPinRequest_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const m = memberOrThrow_(id);
    const s = peopleRow_(m);
    if (!s.pinReqAt) return { ok: true };
    s.pinReqAt = '';
    update_('people', s);
    log_(me, '再発行の依頼を閉じた', m.name);
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// ログインしている端末（自分の分だけ見る・ログアウトさせる）
// ---------------------------------------------------------------------------
// 自分のログイン中の端末の一覧とログアウト。全員ログイン版では、部員・見るだけの人も（なくしたスマホをログアウトできるように：A-020）。
// 見えるのは自分の端末だけ
function opSessions_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member', 'guest']);
  const now = now_(), cur = ctx.session.tokenHash;
  const list = table_('sessions').rows.filter(function (r) { return r.kind === 'staff' && r.memberId === me.id && r.expiresAt > now; })
    .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; })
    .map(function (r) { return { key: r.tokenHash.slice(0, 16), device: r.device || '', createdAt: r.createdAt, expiresAt: r.expiresAt, current: r.tokenHash === cur }; });
  return { ok: true, sessions: list };
}
function opLogoutSession_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member', 'guest']);
  const key = String(ctx.req.key || '');
  const cur = ctx.session.tokenHash;
  return withLock_(function () {
    const mine = table_('sessions').rows.filter(function (r) { return r.kind === 'staff' && r.memberId === me.id && r.tokenHash !== cur; });
    const gone = key === 'others' ? mine : mine.filter(function (r) { return key.length >= 16 && r.tokenHash.slice(0, 16) === key; });
    if (!gone.length) throw err_('not_found', 'その端末は見つかりません（もうログアウトしているかもしれません）。');
    removeMany_('sessions', gone);
    if (key === 'others') dropPushOf_(me.id, ctx.req.endpoint); // 1台ずつのときは、どの通知の宛先か分からないので残す
    log_(me, 'ほかの端末をログアウト', gone.length + '台');
    return { ok: true, removed: gone.length };
  });
}

// ---------------------------------------------------------------------------
// 役職（権限）をまとめて付け替え（新年度の主将・副主将・マネージャーの交代）。管理者だけ
//   新しくログインする人には暗証番号を発行して返す（この画面にだけ出す）。外れた人はログインできなくなる。
// ---------------------------------------------------------------------------
function opBulkPerms_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const rows = Array.isArray(ctx.req.rows) ? ctx.req.rows : [];
  if (!rows.length) throw err_('empty', '変更がありません。');
  if (rows.length > 200) throw err_('too_many', '一度に変えられるのは200人までです。');
  rows.forEach(function (r) { if (!r || (r.perm !== 'admin' && r.perm !== 'member')) throw err_('bad_perm', '主将・副主将・マネージャーは、会計アプリの名簿の役割で決まります。ここで付け替えられるのは管理者だけです。'); });
  return withLock_(function () {
    const now = now_();
    const want = {};
    rows.forEach(function (r) { want[String(r.id)] = r.perm; });
    if (want[me.id] && want[me.id] !== 'admin') throw err_('self', '自分の役職は、ここでは変えられません。ほかの管理者に頼んでください。');
    const admins = activeAdmins_().filter(function (m) { return !want[m.id] || want[m.id] === 'admin'; }).length +
      Object.keys(want).filter(function (id) { const m = memberById_(id); return want[id] === 'admin' && m && m.active && !m.gone && m.perm !== 'admin'; }).length;
    if (admins < 1) throw err_('last_admin', '管理者が1人もいなくなるので変更できません。先に別の人を管理者にしてください。');
    const pins = [], changed = [];
    Object.keys(want).forEach(function (id) {
      const m = memberById_(id);
      if (!m || !m.active || m.gone || (m.perm === 'admin') === (want[id] === 'admin')) return;
      const before = m.perm;
      applyAppFields_(m, { perm: want[id] }, me, now);
      if (m.perm === before) return;
      changed.push(m.name + '（' + ENC.perm[before] + '→' + ENC.perm[m.perm] + '）');
      // 全員ログインのときは、マネージャー・主将・副主将は自分で登録する。暗証番号を出すのは管理者にしたときだけ
      if (STAFF[m.perm] && !(m.set && m.set.pinHash) && (!setlogOn_() || m.perm === 'admin')) pins.push({ id: m.id, name: m.name, perm: m.perm, pin: issuePin_(m) });
    });
    if (changed.length) log_(me, '役職をまとめて変更', changed.join('、') + (pins.length ? '・暗証番号を発行 ' + pins.length + '人' : ''));
    REQ_.members = null;
    return { ok: true, changed: changed.length, pins: pins };
  });
}

// ---------------------------------------------------------------------------
// Web Push の署名（VAPID・ES256）。Apps Script には楕円曲線の署名が無いので、P-256 の ECDSA をここで計算する
//   秘密鍵はスクリプトのプロパティ（VAPID_D）にだけ置く。公開鍵（VAPID_PUB）は画面に渡す。
//   k は RFC 6979（決定的）で作るので、乱数の質に頼らない。
// ---------------------------------------------------------------------------
// Apps Script のエディタは BigInt の書き方（0n など）を読めないので、BigInt() で作っておく
const N0_ = BigInt(0), N1_ = BigInt(1), N2_ = BigInt(2), N3_ = BigInt(3), N4_ = BigInt(4), N8_ = BigInt(8), N255_ = BigInt(255);
const EC_P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
const EC_N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
const EC_G = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
function ecMod_(a, m) { const r = a % m; return r < N0_ ? r + m : r; }
function ecInv_(a, m) {
  let t = N0_, nt = N1_, r = m, nr = ecMod_(a, m);
  while (nr !== N0_) { const q = r / nr; [t, nt] = [nt, t - q * nt]; [r, nr] = [nr, r - q * nr]; }
  return ecMod_(t, m);
}
// ヤコビアン座標 [X, Y, Z]（Z=0 は無限遠点）
function ecDbl_(P) {
  const [X, Y, Z] = P, p = EC_P;
  if (Z === N0_ || Y === N0_) return [N0_, N1_, N0_];
  const YY = ecMod_(Y * Y, p), S = ecMod_(N4_ * X * YY, p), ZZ = ecMod_(Z * Z, p);
  const M = ecMod_(N3_ * (X - ZZ) * (X + ZZ), p); // a = -3
  const X3 = ecMod_(M * M - N2_ * S, p);
  const Y3 = ecMod_(M * (S - X3) - N8_ * YY * YY, p);
  const Z3 = ecMod_(N2_ * Y * Z, p);
  return [X3, Y3, Z3];
}
function ecAdd_(P, Q) {
  if (P[2] === N0_) return Q;
  if (Q[2] === N0_) return P;
  const p = EC_P;
  const Z1Z1 = ecMod_(P[2] * P[2], p), Z2Z2 = ecMod_(Q[2] * Q[2], p);
  const U1 = ecMod_(P[0] * Z2Z2, p), U2 = ecMod_(Q[0] * Z1Z1, p);
  const S1 = ecMod_(P[1] * Q[2] * Z2Z2, p), S2 = ecMod_(Q[1] * P[2] * Z1Z1, p);
  if (U1 === U2) return S1 === S2 ? ecDbl_(P) : [N0_, N1_, N0_];
  const H = ecMod_(U2 - U1, p), R = ecMod_(S2 - S1, p);
  const HH = ecMod_(H * H, p), HHH = ecMod_(H * HH, p), V = ecMod_(U1 * HH, p);
  const X3 = ecMod_(R * R - HHH - N2_ * V, p);
  const Y3 = ecMod_(R * (V - X3) - S1 * HHH, p);
  const Z3 = ecMod_(H * P[2] * Q[2], p);
  return [X3, Y3, Z3];
}
function ecMul_(k, G) {
  let R = [N0_, N1_, N0_], A = [G[0], G[1], N1_];
  while (k > N0_) { if (k & N1_) R = ecAdd_(R, A); A = ecDbl_(A); k >>= N1_; }
  if (R[2] === N0_) return null;
  const zi = ecInv_(R[2], EC_P), zi2 = ecMod_(zi * zi, EC_P);
  return [ecMod_(R[0] * zi2, EC_P), ecMod_(R[1] * zi2 * zi, EC_P)];
}
function bytesU_(arr) { return Array.prototype.map.call(arr, function (b) { return b & 255; }); }
function bytesS_(arr) { return arr.map(function (b) { return b > 127 ? b - 256 : b; }); }
function bigToBytes_(x, len) { const out = []; for (let i = len - 1; i >= 0; i--) { out[i] = Number(x & N255_); x >>= N8_; } return out; }
function bytesToBig_(arr) { let x = N0_; for (let i = 0; i < arr.length; i++) x = (x << N8_) | BigInt(arr[i] & 255); return x; }
function utf8_(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(++i) - 0xdc00); }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | c >> 6, 0x80 | c & 63);
    else if (c < 0x10000) out.push(0xe0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63);
    else out.push(0xf0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63);
  }
  return out;
}
const B64U_ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function b64u_(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    s += B64U_[n >> 18 & 63] + B64U_[n >> 12 & 63] + (i + 1 < bytes.length ? B64U_[n >> 6 & 63] : '') + (i + 2 < bytes.length ? B64U_[n & 63] : '');
  }
  return s;
}
function sha256_(bytes) { return bytesU_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytesS_(bytes))); }
function hmac_(key, msg) { return bytesU_(Utilities.computeHmacSha256Signature(bytesS_(msg), bytesS_(key))); }
/** ES256 の署名（r||s の64バイト）。d は秘密鍵（BigInt） */
function ecSign_(d, msgBytes) {
  const h1 = sha256_(msgBytes);
  const e = ecMod_(bytesToBig_(h1), EC_N);
  const x = bigToBytes_(d, 32), h1o = bigToBytes_(e, 32);
  let V = [], K = [];
  for (let i = 0; i < 32; i++) { V.push(1); K.push(0); }
  K = hmac_(K, V.concat([0], x, h1o)); V = hmac_(K, V);
  K = hmac_(K, V.concat([1], x, h1o)); V = hmac_(K, V);
  for (let tries = 0; tries < 64; tries++) {
    V = hmac_(K, V);
    const k = bytesToBig_(V);
    if (k >= N1_ && k < EC_N) {
      const R = ecMul_(k, EC_G);
      const r = ecMod_(R[0], EC_N);
      if (r !== N0_) {
        const s = ecMod_(ecInv_(k, EC_N) * (e + r * d), EC_N);
        if (s !== N0_) return bigToBytes_(r, 32).concat(bigToBytes_(s, 32));
      }
    }
    K = hmac_(K, V.concat([0])); V = hmac_(K, V);
  }
  throw new Error('署名を作れませんでした');
}
/** 鍵を作る（d と、公開鍵 0x04||X||Y の base64url） */
function ecKeygen_() {
  let seed = [];
  for (let i = 0; i < 4; i++) seed = seed.concat(utf8_(Utilities.getUuid() + ':' + Date.now() + ':' + Math.random()));
  const d = ecMod_(bytesToBig_(sha256_(seed)), EC_N - N1_) + N1_;
  const Q = ecMul_(d, EC_G);
  return { d: d.toString(16), pub: b64u_([4].concat(bigToBytes_(Q[0], 32), bigToBytes_(Q[1], 32))) };
}

// ---------------------------------------------------------------------------
// 通知（Web Push）。中身は送らず「お知らせがある」とだけ押し、端末が pushInbox で中身を取りに来る
//   （中身を暗号化しなくてよいので、Apps Script だけで送れる）。届いた中身はキャッシュに6時間だけ置く。
//   種類：goal＝今週あと○回（土曜18時・日曜9時）／cheer＝応援が届いた（押されたらすぐ。同じ人へは1分に1回まで：2.28.1）／pinreq＝暗証番号の再発行の依頼（管理者）
// ---------------------------------------------------------------------------
const PUSH_KINDS = { goal: 1, cheer: 1, pinreq: 1, menu: 1, milestone: 1, clipq: 1, exreq: 1, clipnew: 1 }; // clipq：動画の確認（全員ログイン版の幹部）、exreq：免除の申し込み（キャプテン・管理者）、clipnew：だれかが動画を出したとき（全員ログイン版）
// 通知サービスの宛先は、実在する各社のホストだけ（E-006：google.com の下のどんな名前でも通していた）
const PUSH_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|jmt\d+\.google\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const PUSH_PER_PERSON = 5; // 1人あたりの端末（E-006）。超えたら古いものから入れかえる
const PUSH_MAX = 400;
const PUSH_SUB = 'https://kurfc-rugby.github.io/kintore/';
function vapidKeys_() {
  let d = prop_('VAPID_D'), pub = prop_('VAPID_PUB');
  if (d && pub) return { d: d, pub: pub };
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    d = props.getProperty('VAPID_D'); pub = props.getProperty('VAPID_PUB');
    if (!(d && pub)) { const k = ecKeygen_(); props.setProperty('VAPID_D', k.d); props.setProperty('VAPID_PUB', k.pub); d = k.d; pub = k.pub; }
  } finally { lock.releaseLock(); }
  return { d: d, pub: pub };
}
function vapidHeader_(endpoint) {
  const aud = endpoint.match(/^https:\/\/[^\/]+/)[0];
  const cache = CacheService.getScriptCache();
  const ck = 'vapid:' + aud;
  const hit = cache.get(ck);
  const keys = vapidKeys_();
  if (hit) return 'vapid t=' + hit + ', k=' + keys.pub;
  const head = b64u_(utf8_(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u_(utf8_(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: PUSH_SUB })));
  const jwt = head + '.' + body + '.' + b64u_(ecSign_(BigInt('0x' + keys.d), utf8_(head + '.' + body)));
  cache.put(ck, jwt, 6 * 3600);
  return 'vapid t=' + jwt + ', k=' + keys.pub;
}
// 通知の中身は受け箱（キャッシュ）に置き、端末は知らせを受けてから取りに来る。受け箱は最長6時間しか持てないので、
// 知らせ（TTL）もそれに合わせる。6時間をこえて届いた知らせは中身が無く、空の通知になってしまうため（F-008）
const INBOX_TTL = 21600;
function pushKey_(endpoint) { return 'inbox:' + sha256Hex_(endpoint).slice(0, 40); }
/** 受け箱を「読む→足す（取り出す）→書く」の間に、ほかの実行が同じ宛先の受け箱を書くと、1件消える（F-002）。
 *  短いロックの中で、まとめて読んでまとめて書く（キャッシュを2回さわるだけなので、すぐ終わる）。
 *  ロックが取れないときは、ロックなしで書く（通知は届く。まれに中身が「新しいお知らせがあります」になるだけ） */
function inboxLocked_(fn) {
  if (REQ_ && REQ_.lockDepth) return fn(); // もうロックの中
  const lock = LockService.getScriptLock();
  let got = false;
  try { got = lock.tryLock(5000); } catch (x) { got = false; }
  try { return fn(); } finally { if (got) lock.releaseLock(); }
}
function inboxAdd_(adds) {
  const cache = CacheService.getScriptCache();
  inboxLocked_(function () {
    const keys = [];
    adds.forEach(function (a) { if (keys.indexOf(a.k) < 0) keys.push(a.k); });
    let got = {};
    try { got = cache.getAll(keys) || {}; } catch (x) { got = {}; }
    const boxes = {};
    keys.forEach(function (k) { let b = []; try { b = JSON.parse(got[k] || '[]'); } catch (x) { b = []; } boxes[k] = Array.isArray(b) ? b : []; });
    adds.forEach(function (a) { boxes[a.k].push(a.msg); });
    const out = {};
    keys.forEach(function (k) { out[k] = JSON.stringify(boxes[k].slice(-5)); });
    try { cache.putAll(out, INBOX_TTL); } catch (x) { console.error(x); }
  });
}
function cleanEndpoint_(v) {
  const s = String(v || '');
  const m = s.match(/^https:\/\/([^\/?#]+)\/[^\s<>"']{4,1500}$/);
  if (!m || !PUSH_HOSTS.test(m[1])) throw err_('bad_push', 'この端末の通知の宛先を読み取れませんでした。');
  return s;
}
/**
 * 通知を送る。rows＝宛先の行、msgOf(row)＝{title, body, url, tag}（null なら送らない）
 * ロックの外から呼んでよい（宛先の行の更新だけロックを取る）
 */
/** 通知の頭の絵文字。その人のアイコンが絵文字なら、その絵文字（だれの通知かひと目でわかる）。
 *  写真・まだ決めていない人・人に関係ない通知は、通知の種類の絵文字。iPhone でも Android でも文字として出る */
function pushEmoji_(who, fallback) {
  const m = who && typeof who === 'object' ? who : (who ? memberById_(String(who)) : null);
  const ic = setlogOn_() && m && m.set && m.set.icon ? String(m.set.icon) : '';
  if (ic.slice(0, 2) === 'e:') { const em = ic.slice(ic.indexOf(':', 2) + 1); if (em) return em; }
  return fallback;
}
function withEmoji_(em, title) { return em ? em + ' ' + title : title; }
function sendPush_(rows, msgOf, opt) {
  const light = !!(opt && opt.light); // 速さが大事な操作から：届いた記録（okAt）は書かない。届かない宛先があったときだけロックを取る
  const reqs = [], used = [], adds = [];
  rows.forEach(function (r) {
    const m = msgOf(r);
    if (!m) return;
    adds.push({ k: pushKey_(r.endpoint), msg: { title: String(m.title).slice(0, 60), body: String(m.body || '').slice(0, 200), url: m.url || './', tag: m.tag || '' } });
    reqs.push({ url: r.endpoint, method: 'post', headers: { Authorization: vapidHeader_(r.endpoint), TTL: String(INBOX_TTL), Urgency: 'normal' }, payload: '', muteHttpExceptions: true });
    used.push(r);
  });
  if (!reqs.length) return { sent: 0, gone: 0 };
  inboxAdd_(adds); // 知らせより先に中身を置く（端末は知らせを受けてから取りに来る）
  let res = [];
  try { res = UrlFetchApp.fetchAll(reqs); } catch (x) {
    // どれか1つの宛先で送れない（存在しないホストなど）と、まとめて送る全体が例外になる。1件ずつ送り直し、
    // 送れなかった宛先は失敗として数える（E-006：例外のときに、失敗の数え・届かない宛先の片付けが丸ごと飛ばないように）
    console.error(x);
    res = reqs.map(function (q) {
      try { return UrlFetchApp.fetch(q.url, { method: q.method, headers: q.headers, payload: q.payload, muteHttpExceptions: true }); }
      catch (y) { return { getResponseCode: function () { return 0; } }; }
    });
  }
  const now = now_();
  let sent = 0;
  const gone = [], touched = [];
  res.forEach(function (rr, i) {
    const code = rr.getResponseCode(), row = used[i];
    if (code >= 200 && code < 300) { sent++; row.okAt = now; row.failCount = '0'; touched.push(row); }
    else if (code === 404 || code === 410) gone.push(row.endpoint);
    else if (code === 429 || code >= 500) { /* 通知の係が混んでいる・障害（一時的）：数えない。消すと本人が知らないうちに通知が来なくなる（F-009） */ }
    else { row.failCount = String((parseInt(row.failCount, 10) || 0) + 1); touched.push(row); if (+row.failCount >= 6) gone.push(row.endpoint); }
  });
  if (light && !gone.length && !touched.some(function (x) { return x.failCount !== '0'; })) return { sent: sent, gone: 0 };
  withLock_(function () {
    const t = table_('push');
    const by = {};
    t.rows.forEach(function (x) { by[x.endpoint] = x; });
    touched.forEach(function (x) { const y = by[x.endpoint]; if (y && gone.indexOf(x.endpoint) < 0) { y.okAt = x.okAt || y.okAt; y.failCount = x.failCount; update_('push', y); } });
    removeMany_('push', gone.map(function (e) { return by[e]; }).filter(Boolean));
  });
  return { sent: sent, gone: gone.length };
}
function pushRowWire_(r) {
  return r ? { memberId: r.memberId, kinds: r.kinds ? r.kinds.split(',') : [], staff: !!r.staffId, okAt: r.okAt } : null;
}
function opPushRegister_(ctx) {
  requireView_(ctx);
  const sub = ctx.req.sub || {};
  const endpoint = cleanEndpoint_(sub.endpoint);
  // setlog（全員ログイン）：だれあての通知を受け取るかは、画面から来た名前ではなく、ログインしている本人で決める（E-003）。
  // 選手としてログインした人だけ。幹部で選手でない人・見るだけの人・ログインしていない人は、本人あての通知をひもづけない
  const SL = setlogOn_();
  const memberId = SL ? pushSelfId_(ctx.me) : String(ctx.req.memberId || '');
  const want = (Array.isArray(ctx.req.kinds) ? ctx.req.kinds : []).map(String).filter(function (k, i, a) { return has_(PUSH_KINDS, k) && a.indexOf(k) === i; });
  return withLock_(function () {
    if (memberId) { const m = memberById_(memberId); if (!m || m.gone || !m.active) throw err_('not_found', SL ? '部員の名簿に見つかりませんでした。画面を読み込み直してから、もう一度オンにしてください。' : '自分の名前をもう一度選んでください。'); } // 全員ログイン版では名前を選ばない（C-012）
    const kinds = want.filter(function (k) {
      if (k === 'pinreq') return !!(ctx.me && ctx.me.perm === 'admin');
      if (k === 'clipq') return !!(ctx.me && STAFF[ctx.me.perm] && setlogOn_());
      if (k === 'exreq') return !!(setlogOn_() && canJudgeExempt_(ctx.me));
      if (k === 'clipnew') return !!(setlogOn_() && ctx.me); // ログインした人ならだれでも（選手でなくても）
      return !!memberId;
    });
    const forStaff = kinds.indexOf('pinreq') >= 0 || kinds.indexOf('clipq') >= 0 || kinds.indexOf('exreq') >= 0 || kinds.indexOf('clipnew') >= 0; // 幹部・キャプテン向けの通知と「みんなの動画」は、ログインした本人（staffId）にひもづける
    const t = table_('push');
    let r = t.rows.filter(function (x) { return x.endpoint === endpoint; })[0];
    const now = now_();
    const staffId = SL ? (ctx.me ? ctx.me.id : '') : (ctx.me ? ctx.me.id : (r ? r.staffId : ''));
    const owner = SL || forStaff ? staffId : ''; // setlog では、登録した本人をいつも残す（本人あての通知は、登録した本人の端末にだけ送る）
    // 受け取る種類が1つも無ければ、宛先を残さない（E-006：一度も送られない行がたまらないように）
    if (!kinds.length) {
      if (r) removeMany_('push', [r]);
      return { ok: true, push: null };
    }
    if (r) {
      Object.assign(r, { memberId: memberId, staffId: owner, kinds: kinds.join(','), device: deviceLabel_(ctx.req.deviceName) || r.device, updatedAt: now });
      update_('push', r);
    } else {
      if (t.rows.length >= PUSH_MAX) throw err_('too_many', '通知を受け取る端末が多すぎます。管理者に伝えてください。');
      r = { id: newId_('p'), endpoint: endpoint, memberId: memberId, staffId: owner, kinds: kinds.join(','),
        device: deviceLabel_(ctx.req.deviceName), createdAt: now, updatedAt: now, okAt: '', failCount: '0' };
      insert_('push', [r]);
    }
    // 1人あたり5台まで。超えたら、いちばん前に更新した端末から外す（E-006：だれか1人で上限の400件を埋められないように）
    const who = r.staffId || r.memberId;
    if (who) {
      const mine = table_('push').rows.filter(function (x) { return (x.staffId || x.memberId) === who; })
        .sort(function (a, b) { return (a.updatedAt || a.createdAt) < (b.updatedAt || b.createdAt) ? -1 : 1; });
      if (mine.length > PUSH_PER_PERSON) removeMany_('push', mine.slice(0, mine.length - PUSH_PER_PERSON).filter(function (x) { return x.endpoint !== endpoint; }));
    }
    return { ok: true, push: pushRowWire_(r) };
  });
}
function opPushUnregister_(ctx) {
  const endpoint = String((ctx.req.sub && ctx.req.sub.endpoint) || ctx.req.endpoint || '');
  return withLock_(function () {
    removeMany_('push', table_('push').rows.filter(function (x) { return x.endpoint === endpoint; }));
    return { ok: true };
  });
}
function opPushTest_(ctx) {
  const endpoint = String(ctx.req.endpoint || '');
  const r = table_('push').rows.filter(function (x) { return x.endpoint === endpoint; })[0];
  if (!r) throw err_('not_found', 'この端末は通知の登録がありません。もう一度オンにしてください。');
  const cache = CacheService.getScriptCache();
  const ck = 'pushtest:' + sha256Hex_(endpoint).slice(0, 20);
  const n = parseInt(cache.get(ck) || '0', 10);
  if (n >= 5) throw err_('too_many', 'テストは10分に5回までです。');
  cache.put(ck, String(n + 1), 600);
  const m = r.memberId ? memberById_(r.memberId) : null;
  const res = sendPush_([r], function () { return { title: withEmoji_('🔔', 'KURFC 筋トレ'), body: (m ? m.name + ' さん、' : '') + '通知のテストです。届いていればOKです。', url: './#settings', tag: 'test' }; });
  if (!res.sent) throw err_('push_failed', '通知を送れませんでした。いったんオフにして、もう一度オンにしてください。');
  return { ok: true };
}
/** 端末（Service Worker）が中身を取りに来る。宛先のURLを知っている端末だけが読める */
function opPushInbox_(ctx) {
  const endpoint = String(ctx.req.endpoint || '');
  if (!endpoint) return { ok: true, messages: [] };
  const cache = CacheService.getScriptCache();
  const k = pushKey_(endpoint);
  // 取り出す間に新しいお知らせが足されると、消してしまう（F-002）。足すのと同じロックの中で取り出す
  const box = inboxLocked_(function () {
    let b = [];
    try { b = JSON.parse(cache.get(k) || '[]'); } catch (x) { b = []; }
    cache.remove(k);
    return Array.isArray(b) ? b : [];
  });
  return { ok: true, messages: box };
}
/** 通知の宛先がブラウザの都合で変わったとき（Service Worker から）。前の宛先を知っている端末だけが移せる */
function opPushMove_(ctx) {
  const oldEp = String(ctx.req.old || '');
  const ep = cleanEndpoint_((ctx.req.sub || {}).endpoint);
  return withLock_(function () {
    const t = table_('push');
    const r = t.rows.filter(function (x) { return x.endpoint === oldEp; })[0];
    if (!r) return { ok: true, moved: false };
    if (t.rows.some(function (x) { return x.endpoint === ep; })) { remove_('push', r); return { ok: true, moved: false }; }
    r.endpoint = ep; r.updatedAt = now_(); r.failCount = '0';
    update_('push', r);
    return { ok: true, moved: true };
  });
}
/** 選手としてログインしている本人の部員ID（それ以外は ''） */
function pushSelfId_(me) {
  if (!me || me.perm === 'guest') return '';
  const m = memberById_(me.id);
  return m && m.active && !m.gone && counted_(m) ? m.id : '';
}
/** 本人あての通知（応援・今週あと○回・節目・メニュー）を、この宛先に送ってよいか。
 *  setlog では、登録したのが本人（staffId）のものだけ。前の版で他人の名前で登録された行には送らない（E-003） */
function pushSelfOk_(r) {
  return !!r.memberId && (!setlogOn_() || r.staffId === r.memberId);
}
/** その人の端末（動画の取り消し・免除の結果）。setlog では、その人が自分で登録したものだけ（E-003） */
function pushRowsOf_(id) {
  if (!id) return [];
  return table_('push').rows.filter(function (r) { return setlogOn_() ? r.staffId === id : (r.staffId === id || r.memberId === id); });
}
/** その人の通知の宛先を消す（登録を消した・在籍を外した・卒業・見るだけの人を消した・ほかの端末をログアウト：A-006）。
 *  ログインは切れても宛先が残ると、本人あての通知（免除の返事・動画の取り消しの理由など）がその端末に届き続けるため。
 *  keepEndpoint（いま使っている端末）は残す。ロックの中で呼ぶ */
function dropPushOf_(id, keepEndpoint) {
  if (!id) return 0;
  const keep = String(keepEndpoint || '');
  const gone = table_('push').rows.filter(function (r) { return (r.staffId === id || r.memberId === id) && !(keep && r.endpoint === keep); });
  if (gone.length) removeMany_('push', gone);
  return gone.length;
}
function pushTargets_(kind) {
  return table_('push').rows.filter(function (r) { return (',' + r.kinds + ',').indexOf(',' + kind + ',') >= 0; });
}
/** 暗証番号の再発行の依頼を管理者に知らせる（失敗しても依頼そのものは成功にする） */
function notifyPinRequest_(m) {
  try {
    const admins = {};
    activeAdmins_().forEach(function (a) { admins[a.id] = 1; });
    const rows = pushTargets_('pinreq').filter(function (r) { return admins[r.staffId]; });
    sendPush_(rows, function () { return { title: withEmoji_(pushEmoji_(m, '🔑'), '暗証番号の再発行の依頼'), body: m.name + ' さん（' + ENC.perm[m.perm] + '）から。設定から発行してください。', url: './#settings', tag: 'pinreq' }; });
  } catch (x) { console.error(x); }
}
/** 画面と同じ集計（logic.js）に渡す索引を、記録・免除・週の目標回数の移り変わり・集計を始める日から作る（F-012）。
 *  記録の表をなめるので、何人分も数えるときは1回作って渡す */
function logicIdx_() {
  const recs = table_('records').rows.map(function (r) { return [r.memberId, r.date, r.status === 'done' ? 1 : 0, r.target === '1' ? 1 : 0, r.updatedBy || r.createdBy]; });
  const ex = table_('exempts').rows.filter(function (e) { return !e.deletedAt; }).map(function (e) { return { id: e.id, memberId: e.memberId, from: e.from, to: e.to, reason: e.reason }; });
  return KLogic.buildIndex({ records: recs, exempts: ex, goalHist: goalHist_(), countFrom: countFrom_() });
}
/** その人のその週の回数と必要な回数（免除の日数で減らす）。集計を始める前の週は数えない（「今週あと○回」も送らない） */
function weekStatus_(m, ws, idx) {
  idx = idx || logicIdx_();
  const g = KLogic.goalAt(idx.goals, ws, DEFAULT_WEEK_GOAL), nd = KLogic.weekNeed(idx, m, ws, DEFAULT_WEEK_GOAL);
  if (nd.pre) return { count: 0, need: 0, goal: g };
  return { count: KLogic.weekCount(idx, m, ws), need: nd.need, goal: g };
}
const STAMP_EMOJI = { clap: '👏', fire: '🔥', muscle: '💪', party: '🎉', hundred: '💯', rugby: '🏉', crown: '👑', star: '⭐', cheer: '📣' };
/** 1時間ごと（時間主導のトリガー）。応援のまとめと、土日の「今週あと○回」 */
function pushHourly() {
  REQ_ = { tables: {}, ss: null, roster: null };
  const t0 = Date.now(), T = {};
  try {
    if (!hourlyWanted_()) { dropHourly_(); return; } // テスト環境：自分のトリガーを消して終わる
    ensureSchema_();
    if (setlogOn_()) flushCommits_(); // 「送る」のメモが残っていればシートに書く
    // 毎日の作業・毎週のバックアップ・毎月の操作の記録の整理（失敗しても通知は続ける）。それぞれにかかった時間も覚える（F-021）
    // 名簿の読み直し（最初に）と称号の数え直し（最後に）も、ここでしておく：画面を開いた人が待たないように（2.33.0-t2）
    [['roster', rosterRead_], ['daily', dailyMaint_], ['backup', weeklyBackup_], ['logs', archiveLogs_], ['titles', function () { if (setlogOn_()) titlesCount_(); }]].forEach(function (f) { const t = Date.now(); try { f[1](); } catch (x) { console.error(x); } T[f[0]] = Date.now() - t; });
    const now = new Date();
    const hour = +Utilities.formatDate(now, TZ, 'yyyy-MM-dd HH:mm:ss').slice(11, 13);
    const today = today_();
    const dow = dow_(today);
    // 応援は 2.28.1 から押されたときにすぐ知らせる（notifyCheer_）。1時間ごとのまとめはしない（使っていなかった pushCheers_ は 2.31.1 で消した）
    const slot = (dow === 6 && hour === 18) ? 'sat' : (dow === 0 && hour === 9) ? 'sun' : '';
    if (slot && setting_('pushGoalSent') !== today + slot) {
      withLock_(function () { setSetting_('pushGoalSent', today + slot); });
      pushGoal_(today, slot);
    }
  } finally { REQ_ = null; }
  const w = warmTables_();
  // 1時間ごとの処理にかかった時間（6分を超えると止まるので、増えてきたら気づけるように）。スクリプトのプロパティ HOURLY_LAST で見る
  try { PropertiesService.getScriptProperties().setProperty('HOURLY_LAST', JSON.stringify({ at: now_(), ms: Date.now() - t0, steps: T, warm: w })); } catch (x) { /* noop */ }
}
/** 表の作り置きを、切れないように覚え直す（朝いちばんの人も待たないように。1時間ごとの処理から呼ぶ）。
 *  書きかわっていない表（今の印の作り置きがある）は、シートを読まずに期限だけのばす（F-021：毎時すべての表を読み直していた）。
 *  手で直したのに印が変わらなかったとき（版の履歴から戻した など）の念のため、6時間に1回は全部をシートから読み直す */
const WARM_FULL_SEC = 21600;
function warmTables_() {
  REQ_ = { tables: {}, ss: null, roster: null, warm: true };
  const t0 = Date.now();
  let read = 0, kept = 0;
  try {
    const c = CacheService.getScriptCache();
    const full = !c.get('k:warmfull');
    const g = tgens_(), pre = full ? {} : tcachePrefetch_();
    Object.keys(DEF).forEach(function (k) {
      if (TCACHE_SKIP[k]) return;
      const p = pre[k];
      if (p && p.g === g[k] && typeof p.z === 'string') { tcachePutZ_(k, g[k], p.z); kept++; return; }
      try { table_(k); read++; } catch (x) { console.error(x); }
    });
    if (full) { try { c.put('k:warmfull', '1', WARM_FULL_SEC); } catch (x) { /* noop */ } }
  } finally { REQ_ = null; }
  return { read: read, kept: kept, ms: Date.now() - t0 };
}
/** 応援の通知の「だれから」：「前田 剛 さん・石川 大地 さん（ほか1人）から」（C-016） */
function cheerFrom_(names) {
  return names.length ? names.slice(0, 2).map(function (n) { return n + ' さん'; }).join('・') + (names.length > 2 ? '（ほか' + (names.length - 2) + '人）' : '') + 'から' : 'だれかから';
}
function pushGoal_(today, slot) {
  const ws = weekStartOf_(today);
  let idx = null;
  sendPush_(pushTargets_('goal').filter(pushSelfOk_), function (r) {
    const m = memberById_(r.memberId);
    if (!m || !m.active || m.gone || !m.player) return null;
    const st = weekStatus_(m, ws, idx || (idx = logicIdx_()));
    if (st.need === 0 || st.count >= st.need) return null;
    const left = st.need - st.count;
    return { title: withEmoji_('⏰', '今週あと' + left + '回'), body: (slot === 'sun' ? '今日が今週の最後の日です。' : '日曜までに週' + st.need + '回。') + 'いま ' + st.count + '回です。' + (setlogOn_() ? '筋トレをしたら、今日の1本を撮って送ろう。' : ''), url: './#member/' + m.id, tag: 'goal' };
  });
}
/** 時間主導のトリガーを入れ直す（エディタから1回実行する） */
function setupPush() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'pushHourly') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('pushHourly').timeBased().everyHours(1).create();
  REQ_ = { tables: {}, ss: null, roster: null };
  try { ensureSchema_(); vapidKeys_(); } finally { REQ_ = null; } // 2.31.1：使っていない pushCheerAt は書かない（F-008）
  return 'ok';
}

// ---------------------------------------------------------------------------
// 記録の節目の通知（v2.9）：週の目標を達成して連続が自己ベストに並んだ・更新した／通算○回
// ---------------------------------------------------------------------------
function weekStartOf_(d) { return KLogic.weekStart(d); } // 月曜
/** 保存したあと（ロックの外）で節目を数えて知らせる。失敗しても、保存は成功のまま（F-016） */
function milestonesAfter_(inserted) {
  if (!inserted || !inserted.length) return;
  try { notifyMilestones_(milestonesFresh_(milestoneNotes_(inserted))); } catch (x) { console.error(x); }
}
/** 同じ節目を2回知らせない（記録を外して付け直したときなど：A-010）。知らせた節目を部員ごとにスクリプトのプロパティ（MS_部員ID）に覚える。
 *  t … 知らせた通算のいちばん大きい節目、w … 知らせた連続（「週の月曜:週数」の最近8つ）、cf … そのときの集計を始める日（変わったら数え直し） */
function milestonesFresh_(notes) {
  if (!notes || !notes.length) return [];
  const p = PropertiesService.getScriptProperties(), cf = countFrom_(), memo = {}, out = [];
  const rec = function (id) {
    if (!memo[id]) {
      let v = null;
      try { v = JSON.parse(p.getProperty('MS_' + id) || 'null'); } catch (x) { v = null; }
      if (!v || v.cf !== cf) v = { t: 0, w: [], cf: cf };
      memo[id] = { v: v, dirty: false };
    }
    return memo[id];
  };
  notes.forEach(function (x) {
    const r = rec(x.id), v = r.v;
    if (x.kind === 'total') { if (x.n <= v.t) return; v.t = x.n; }
    else { const k = x.ws + ':' + x.n; if (v.w.indexOf(k) >= 0) return; v.w = v.w.concat([k]).slice(-8); }
    r.dirty = true; out.push(x);
  });
  Object.keys(memo).forEach(function (id) { if (memo[id].dirty) p.setProperty('MS_' + id, JSON.stringify(memo[id].v)); });
  return out;
}
/** 新しく「実施した」になった行から、知らせる節目を拾う（ロックを出てから呼ぶ。今週と先週の分だけ） */
function milestoneNotes_(inserted) {
  const out = [];
  if (!inserted || !inserted.length) return out;
  const today = today_(), lastWs = addDays_(weekStartOf_(today), -7);
  const byMember = {};
  const cf = countFrom_();
  inserted.forEach(function (r) { if (!cf || r.date >= cf) (byMember[r.memberId] = byMember[r.memberId] || []).push(r.date); }); // 集計を始める前の記録は節目に数えない
  let idx = null; // 画面と同じ数え方（logic.js）。1回だけ作る
  Object.keys(byMember).forEach(function (id) {
    const m = memberById_(id);
    if (!m || !counted_(m) || !m.active) return;
    idx = idx || logicIdx_();
    const mine = KLogic.doneDates(idx, id); // 集計を始める前の記録は入らない
    // 通算：今回の記録で節目をまたいだか
    const total = mine.length, before = total - byMember[id].length;
    KLogic.TOTAL_MARKS.forEach(function (n) { if (before < n && total >= n) out.push({ id: id, kind: 'total', n: n }); });
    if (extra_(m)) return; // 動画の特例の人は週の目標がない（2.32.0）
    // 週の目標：今回の記録で達成した週（今週・先週）
    const weeks = {};
    byMember[id].forEach(function (d) { const ws = weekStartOf_(d); if (ws >= lastWs) weeks[ws] = (weeks[ws] || 0) + 1; });
    Object.keys(weeks).sort().forEach(function (ws) {
      const we = addDays_(ws, 6);
      const cnt = mine.filter(function (d) { return d >= ws && d <= we; }).length;
      const st = weekStatus_(m, ws, idx);
      if (st.need === 0 || cnt < st.need || cnt - weeks[ws] >= st.need) return; // 今回で届いたときだけ
      const sk = KLogic.streakAt(idx, m, ws, DEFAULT_WEEK_GOAL);
      if (sk.now >= 2 && sk.now >= sk.bestBefore) out.push({ id: id, kind: sk.now > sk.bestBefore ? 'best' : 'tie', n: sk.now, goal: st.goal, ws: ws });
    });
  });
  return out;
}
/** 節目を本人の端末に知らせる（失敗しても記録は成功のまま） */
function notifyMilestones_(notes) {
  if (!notes || !notes.length) return;
  try {
    const by = {};
    notes.forEach(function (x) { (by[x.id] = by[x.id] || []).push(x); });
    sendPush_(pushTargets_('milestone').filter(function (r) { return by[r.memberId] && pushSelfOk_(r); }), function (r) {
      const list = by[r.memberId];
      const top = list.filter(function (x) { return x.kind === 'best' || x.kind === 'tie'; })[0] || list[0];
      const m = memberById_(r.memberId);
      const extra = list.filter(function (x) { return x !== top; }).map(function (x) { return x.kind === 'total' ? '通算' + x.n + '回' : ''; }).filter(Boolean);
      let title, body;
      if (top.kind === 'total') { title = '通算' + top.n + '回 達成'; body = (m ? m.name + ' さん、' : '') + 'これまでの実施が' + top.n + '回になりました。'; }
      else if (top.kind === 'best') { title = '自己ベスト更新：' + top.n + '週連続'; body = '週' + top.goal + '回を' + top.n + '週続けて達成。いちばん長い連続を更新しました。'; }
      else { title = '自己ベストに並びました：' + top.n + '週連続'; body = '週' + top.goal + '回を' + top.n + '週続けて達成。来週も届けば自己ベスト更新です。'; }
      if (extra.length) body += '（' + extra.join('・') + 'も達成）';
      return { title: withEmoji_('🏆', title), body: body, url: './#member/' + r.memberId, tag: 'milestone' };
    });
  } catch (x) { console.error(x); }
}
/** 新しいメニューを対象の人に知らせる（今日以降のものだけ。失敗してもメニューは保存済み） */
function notifyMenu_(w) {
  try {
    if (w.date < today_() || !w.targets) return;
    const set = {};
    w.targets.split(',').forEach(function (id) { if (id) set[id] = 1; });
    const md = md_(w.date) + '(' + '日月火水木金土'.charAt(dow_(w.date)) + ')'; // 画面と同じ「11/7(土)」（C-015）
    sendPush_(pushTargets_('menu').filter(function (r) { return set[r.memberId] && pushSelfOk_(r); }), function () {
      return { title: withEmoji_('📋', '新しいメニュー：' + md), body: w.title + (w.positions ? '（' + w.positions.split(',').join('・') + '）' : w.group === 'ALL' ? '（全体）' : '（' + w.group + '）'), url: './#menus', tag: 'menu' };
    });
  } catch (x) { console.error(x); }
}

// ---------------------------------------------------------------------------
// 画面のエラーを自動で記録する（v2.9。ログイン不要。1端末1日20件・全体で1日200件まで、同じ内容は1日1回）
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// AIに聞く（2.32.0）：Google の Gemini（無料枠）。キーはスクリプトのプロパティ AI_KEY（画面には返さない・操作履歴にも残さない）
//   2.32.0-t4：何でも聞ける（えらばない）。毎回、その人が見られるものを全部いっしょに送る（ユーザーの決定 12/21「送る量はB」）：
//   自分の記録（選手・動画の特例）・部のメニュー・使い方ガイドの要点（画面から）・種目の説明（種目の画面から開いたとき／質問に種目名があるとき）・
//   幹部は部全体の記録。名前は送らない（全員の名前を「部員A」などにかえる：aiMasker_）
//   無料枠の上限はモデルごと・プロジェクトごと。上限（429）や混雑（503）のモデルは断られたら次のモデルへ（aiCall_）
// ---------------------------------------------------------------------------
// ふだんの順（2.32.0-t17：ユーザーの希望 12/22「Hydrogen・3.8・3.6 は返信が遅いから Helium をできるだけ使いたい」）：まず Gemini Helium（1日20回）、だめならすぐ Flash-Lite（それぞれ1日500回）。
// 3.6 Flash・4 Hydrogen・3.8 Flash は、Flash-Lite が2つともだめなときだけの予備。テストの記録（12/20〜22）：答えまで Helium 3〜20秒・3.5 Flash-Lite はほとんど11秒以内・3.6 Flash 34秒・
// 3.8 Flash 63〜182秒。Helium が混んでいるときは、ほかの3つもほぼ同じように混んでいた（9回のうち答えたのは3.6 Flash の1回だけ）
const AI_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
const AI_MODEL_NAMES = { 'gemini-helium': 'Gemini Helium', 'gemini-4-hydrogen': 'Gemini 4 Hydrogen', 'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.6-flash': 'Gemini 3.6 Flash',
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite', 'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite' };
// 無料枠の回数：部のプロジェクト（KURFC Kintore・無料枠）を AI Studio で見た数（2026-12-21。Google は API では数字を返さないので、目安として出すだけ）
const AI_FREE_HINT = 'ふだんは、まず Gemini Helium（部全体で1日20回）、だめならすぐ 3.5 Flash-Lite・3.1 Flash-Lite（それぞれ1日500回。考える深さは「高」）で答えます。3.6 Flash・4 Hydrogen・3.8 Flash（それぞれ1日20回）は、どれもだめなときの予備です。' +
  '熟考は Helium・4 Hydrogen・3.8 Flash・3.6 Flash の順です。回数は2026年12月に AI Studio で見た数で、毎日夕方5時ごろ戻ります。混雑で断られた分も、数えられることがあります';
const AI_Q_MAX = 500, AI_CTX_MAX = 3000, AI_EX_MAX = 1500, AI_GUIDE_MAX = 12000, AI_A_MAX = 20000;
// 1つのモデルを待つ長さ（秒。2.32.0-t17）。決めないと Google への通信は6分まで待つので（UrlFetchApp の timeoutSeconds のはじめの値）、1つが固まっただけで Apps Script の
// 6分の上限に当たり、エラーも残さずに止まっていた（12/21 に2回）。ふだんの答えまでの時間より長めにしてある。添付（動画など）があるときは AI_WAIT_FILE_S を足す
const AI_WAIT_S = {
  medium: { 'gemini-helium': 75, 'gemini-3.5-flash-lite': 60, 'gemini-3.1-flash-lite': 60, 'gemini-3.6-flash': 90, 'gemini-4-hydrogen': 90, 'gemini-3.8-flash': 200 },
  high: { 'gemini-3.5-flash-lite': 90, 'gemini-3.1-flash-lite': 90, 'gemini-helium': 150, 'gemini-4-hydrogen': 150, 'gemini-3.8-flash': 240, 'gemini-3.6-flash': 150 }
};
const AI_WAIT_FILE_S = 45;
const AI_END_MS = 315000; // リクエストが始まってからここまでに、答えかエラーを決める（そのあとの保存に最長30秒ほど。Apps Script は1回6分で止まる）
const AI_MIN_S = 15;      // 残りがこれより短ければ、次のモデルは試さない（Google の締め切りは10秒より短くできない）
// 飛ばす長さ（2.32.0-t17：ユーザーの決定 12/22）。Helium に「混雑」と言われたら2分だけ飛ばす：1日20回の節約のため（断られた分も数えられているようで、混雑のあと約2分以内に聞いた4回は全部また混雑だった）。
// どのモデルでも、断られる・時間切れになるまで AI_SLOW_S 秒以上待たされたら10分飛ばす。すぐ断られたほかのモデルは、今までどおり毎回試す（12/21「確認に1秒もかからないなら休ませない」）
const AI_SLOW_S = 20, AI_SKIP_BUSY_S = 120, AI_SKIP_SLOW_S = 600;
const AI_RUNS_MAX = 10; // 同時に答えるのは10人まで（2.32.0-t17）。Google の「同時に動ける数」（30本。本番・テスト・会計で分け合う）を使い切らないように。こえた分は、画面が待って、空いたら始める
// 前のやりとりは、新しいほうから字数（質問＋答え）で5万字まで送る（2.32.0-t7：ユーザーの決定 12/21「上限は5万字にしたい」。前は直近6回）。
// 無料枠は1分25万トークン（どのモデルも）なので、ふつうの会話なら最初から全部入る。こえた古い分は送らない（AIは覚えていない）
const AI_HIST_CHARS = 50000;
/** 送る前のやりとり（新しいほうから AI_HIST_CHARS まで。少なくとも直前の1回は入れる） */
function aiHistory_(prev) {
  const out = [];
  let n = 0;
  for (let i = prev.length - 1; i >= 0; i--) {
    const len = String(prev[i].q || '').length + String(prev[i].a || '').length;
    if (out.length && n + len > AI_HIST_CHARS) break;
    n += len; out.unshift(prev[i]);
  }
  return out;
}
// 2.32.0-t9：考える深さは「中」（medium）。熟考ボタンのときだけ「高」（high）（ユーザーの決定 12/21「普段のモデルの考える深さは中にして熟考ボタンを押したときだけ高にしたい」）。
// 答えの長さの上限（maxOutputTokens）には考える分も入るので、深いほど広くする。熟考は時間がかかってもいいときのものなので、Flash-Lite には落とさない（Helium → 4 Hydrogen → 3.8 Flash → 3.6 Flash。2.32.0-t17 でもそのまま）
const AI_THINK = { medium: 16384, high: 32768 };
// 2.32.0-t18：ふだんの質問でも、Flash-Lite だけは「高」で聞く（ユーザーの決定 12/22：Helium が混んでいて Flash-Lite になることが多いので、代わりの答えをよくする）。
// 「高」が使えないと言われたら（400）、同じモデルに「中」で聞き直す（aiCall_）
const AI_HIGH_ALWAYS = { 'gemini-3.5-flash-lite': 1, 'gemini-3.1-flash-lite': 1 };
const AI_DEEP_MODELS = ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash'];
// 2.32.0-t9：添付（写真・動画・音声・PDF・テキスト）。Gemini の Files API に置く（Google が48時間で消す）。画面 → このサーバー → Google の順に送る（キーは画面に出さない）。
// 大きいファイルは分けて送る（1回4MBくらい：Google のアップロードの単位の倍数）。置いた印（id・uri）は署名つきで画面に返し、聞くときに確かめる（ほかの人のファイルは使えない）。
// 続きの質問でも、48時間以内のファイルは前のやりとりと一緒にもう一度見せる（新しいほうから6つまで）
const AI_FILE_KINDS = { image: 20 * 1048576, video: 50 * 1048576, audio: 30 * 1048576, pdf: 30 * 1048576, text: 2 * 1048576 }; // 種類ごとの大きさの上限
const AI_FILE_NAME = { image: '写真', video: '動画', audio: '音声', pdf: 'PDF', text: 'テキスト' };
const AI_FILE_MAX = 3, AI_FILE_CHUNK = 4 * 1048576, AI_FILE_LIVE_MS = 47 * 3600000, AI_FILE_WAIT_MS = 120000, AI_HIST_FILES = 6, AI_FILE_PER6H = 30;
const AI_UP_URL = 'https://generativelanguage.googleapis.com/upload/v1beta/files';
// 温度（temperature）は決めない（1.0 のまま）：Google は Gemini 3 では 1.0 のままを強くすすめている（下げると、同じことのくり返し・遅れ・答えの質が下がることがある）
// 2.32.0-t11：AIが開ける画面（go.to）。記号・何の画面か・使える人（空はみんな）。画面の AI_GO（22-ai.js）と同じ記号（テストで確かめる）
const AI_PLACES = [
  ['self', '自分のページ（今週の回数・カレンダー・免除）', ''], ['wk', '自分のやった種目（やったメニューの一覧）', '選手'], ['best', '自分の自己ベスト・称号・届いた応援', ''],
  ['maxbody', '自分のマックス・体重', ''], ['exreq', '免除を申し込む（幹部は免除を追加）', '選手'], ['shoot', '今日の1本（2秒の動画）を撮る', '選手'],
  ['clips', 'みんなの動画・審議', ''], ['today', '今日のメニュー（ホーム）', ''], ['menus', 'メニューの一覧', ''], ['rank', 'ランキング・分析', ''],
  ['cal', 'カレンダー', ''], ['exlist', '種目一覧（フォームの動画・やり方）', ''], ['members', '部員の一覧・体重（最新）', ''], ['push', '通知の設定', ''],
  ['feedback', '要望・不具合を送る', ''], ['help', '使い方ガイド', ''], ['menunew', 'メニューを作る', '主将・副主将・管理者'],
  ['exreqs', '免除の申し込みを認める', '主将・副主将・管理者'], ['bodybulk', '体重をまとめて入れる', '管理者・マネージャー・主将・副主将'],
  ['queue', '動画の確認（確認待ち・審議）', '管理者・マネージャー・主将・副主将'], ['record', '記録をつける（手で「実施した」）', '管理者'], ['logs', '操作履歴', '管理者']
];
const AI_PLACE_IDS = {};
AI_PLACES.forEach(function (x) { AI_PLACE_IDS[x[0]] = 1; });
/** AIへの指示。免除の申し込みの決まり（EXREQ_〜：このファイルのあとのほうで決める）を使うので、読み込むときではなく、はじめて使うときに作る */
let AI_SYSTEM_ = '';
function aiSystem_() {
  if (!AI_SYSTEM_) AI_SYSTEM_ = aiSystemLines_().join('\n');
  return AI_SYSTEM_;
}
function aiSystemLines_() {
  return [
  'あなたは鹿児島大学ラグビー部（KURFC）の筋トレ管理アプリの中のアシスタントです。部員・マネージャー・主将などからの質問に、日本語で、わかりやすく答えます。',
  '筋トレのやり方・メニュー作り・食事や睡眠や休み方・ラグビーのための体づくり・アプリの使い方など、何でも答えます。「アプリのデータ」に答えがないことは、ふつうの知識で答えます（「データにありません」だけで終わらせない）。',
  '「アプリのデータ」は、質問に関係するときに使います。記録の数字・日付・名前は、データにあるものだけを使い、作ってはいけません。データからわからないことを聞かれたら、そう伝えたうえで、わかる範囲で答えます。「来週の水曜」などの日付は、「日付と曜日」で確かめます。',
  'メニューを頼まれたら、種目・重さの目安・回数×セット・休み・順番・注意点を具体的に書きます。マックスやポジション（FW・BK）がわかるときは、それに合わせます（重さはマックスの何%か、など）。部のメニューに出てくる種目名をなるべく使います。',
  '人は「部員A」「部員B」などで書かれています。その書き方のまま答えてください（本当の名前を推測しない）。「（名前）」は伏せた名前です。',
  'アプリの使い方は「アプリの使い方」に書かれたことだけで答えます（書かれていない機能やボタンを作らない）。',
  'けが・痛み・体調については一般的な注意にとどめ、気になるときはトレーナーや病院に相談するよう必ず添えます。薬・サプリの量や、危ない減量・増量はすすめません。',
  '答えは見出しや箇条書きで読みやすくします。ふつうは400字くらいまで、メニューを作るときは800字くらいまでにします。',
  'メニューや、いくつかのものを比べるときは Markdown の表で書きます（例：| 種目 | 重さの目安 | 回数×セット | 休み |）。表は5列くらいまでにします。',
  '添付（写真・動画・音声・PDF・テキスト）があるときは、その中身をよく見て答えます。動画のフォームは、良いところと直すところを、何秒あたりかも添えて具体的に書きます。' +
    '写っている人・声の人がだれかは推測しません。添付が見られない・はっきりしないときは、そう伝えます。',
  // 2.32.0-t10：聞き返す（どの質問でも、必要なときだけ）・記録の下書き・グラフ（ユーザーの決定 12/21）
  '【聞き返す】質問があいまいなとき、または答えるのに大事なことがわからないとき（例：メニューを作るのに、週の回数・部位・時間・器具がわからない。記録するのに、重さ・回数・日付・どの種目かがわからない）は、' +
    '答える前に短く聞き返します。そのとき answer は聞き返す文だけ（1〜2文）、choices に答えの候補を2〜5個（それぞれ15字以内）。わかることは聞き返さずに答えます（聞き返しすぎない）。',
  '【記録の下書き】やった種目・重さ・回数・セット（やったメニュー）や、ベンチプレス・スクワット・デッドリフトのマックスを、文・写真・音声で伝えられたら、rec に記録の下書きを入れます。' +
    'あなたはアプリに保存できません。本人が「入れる」を押して、開いた画面で確かめて保存・送信します（「保存しました」「送りました」とは書かない）。下書きは聞いている本人の分だけ（ほかの人の分は作らない。幹部の「体重をまとめて入れる」だけは別）。answer は短く（中身の表は画面がカードで出すので、answer には書かない）。',
  '・やったメニュー：rec.type は workout。items は1セット1行（n＝種目名・w＝重さkg・r＝回数・s＝1）。「3セット」なら3行。自重は w を空に。種目名は「よく使う種目名」や部のメニューにある名前に合わせ、なければ言われたまま。' +
    'rec.date はやった日（今日・昨日・12/18 などを YYYY-MM-DD に。言われなければ今日）。未来の日・60日より前の日は入れられないので、そう伝えます。',
  '・その日にもう「やったメニュー」が入っているときは、足すか置きかえるかを言われていなければ rec を入れずに聞き返します（「この日はもう〇〇が入っています。足しますか？置きかえますか？」choices：足す・置きかえる・やめる）。' +
    '決まったら rec.mode を add（足す）か replace（置きかえる）に。その日にまだないときは rec.mode は空。',
  '・重さや回数がわからない・どの種目かわからない（例：「ベンチ」がベンチプレスかインクラインか）・写真の字が読めないときは、rec を入れずに聞き返します。選手でない人は、やったメニューを入れられません。',
  '・マックス：rec.type は max。bp（ベンチプレス）・sq（スクワット）・dl（デッドリフト）を kg で、言われた種目だけ。その日のマックスがもうあって数が違うときは、直してよいか聞き返します。3種目のほかはマックスに入れられません（やったメニューなら入れられる）。',
  // 2.32.0-t11：免除の申し込み・要望・不具合・体重をまとめて（幹部）・画面の案内（ユーザーの決定 12/21）
  '・免除の申し込み：けが・病気・試験などで筋トレできない期間を伝えられたら、rec.type は exempt。from・to（YYYY-MM-DD。1日だけなら同じ日）・reason（' + EXREQ_REASONS.map(function (x) { return '「' + x + '」'; }).join('') + 'のどれか）・' +
    'note（短いメモ。100字まで。例：右足首の捻挫、全治2週間）。選手だけが申し込めます（主将・副主将か管理者が認めると免除になる）。立場が管理者・マネージャーの人は、申し込まずに自分の免除をそのまま登録する画面が開きます。' +
    EXREQ_BACK_DAYS + '日より前の分・半年より先の分は申し込めません（' + EXREQ_BACK_DAYS + '日より前の分はマネージャーに伝える）。一度に' + EXREQ_MAX_DAYS + '日まで。いつからいつまでかわからないとき（「当分」「治るまで」など、終わりの日がわからないときも）は聞き返します（遠い先の日付を入れない）。' +
    '「自分の免除」「申し込み中」と重なる期間は、そう伝えます。けがのことは一般的な注意にとどめます。',
  '・要望・不具合：アプリへの「こうしてほしい」や、おかしいところを管理者に伝えたいと言われたら（または、送るとよさそうなら、送るかを聞いてから）、rec.type は feedback。' +
    'kind（idea＝要望・アイデア、bug＝不具合・おかしいところ、other＝その他）・text（管理者に送る文。1000字まで。本人の言葉をもとに、要望なら何をしたいか、不具合ならどの画面で・何をしたら・どうなったかがわかるように整える）。' +
    '不具合で、どの画面か・何をしたらそうなったかがわからないときは聞き返します。',
  '・体重をまとめて入れる：立場が管理者・マネージャー・主将・副主将の人が、何人かの体重を伝えたら（文・写真の表など）、rec.type は body。date（測った日。言われなければ今日。未来の日はだめ）・' +
    'people（n＝名前。データの「部員A」などはそのまま、写真や文の名前は書かれたとおり。w＝体重kg。20〜250）。読めない数・名前は people に入れずに answer で伝えます。ほかの立場の人には作りません（体重は幹部が入れる）。',
  '【画面の案内】アプリの機能や画面の場所を聞かれたら（または、その画面を開くと早いときは）、go.to に下の「開ける画面」の記号を1つ入れます（押すとその画面が開いて、その場所が光る）。answer には、そこで何をするかを短く書きます。' +
    '使える人が決まっている画面は、その立場の人にだけ。開ける画面（記号：何の画面か［使える人］）：' + AI_PLACES.map(function (x) { return x[0] + '：' + x[1] + (x[2] ? '［' + x[2] + '］' : ''); }).join('／'),
  '【グラフ】推移を見たいと言われたら（または、見せるとわかりやすいときは）、chart にグラフの種類だけを入れます（数は入れない。アプリが本人の記録から描く）。kind：max（マックスの推移。ex に bench・squat・dead のどれか、空なら3種目）・' +
    'count（週ごとの実施回数）・body（体重）・lift（やったメニューの種目の重さの推移。ex に種目名）・volume（やったメニューの総負荷量）。グラフは聞いた本人の記録だけです。answer には、データからわかることを短く書きます（数はデータにあるものだけ）。',
  '返す形：answer に答え（Markdown）。choices は聞き返したときだけ（それ以外は空）。rec・chart・go は上のときだけ。next に、このあと質問した人が聞きたくなりそうな短い質問を2〜3個（質問した人の言葉で・20字以内・この会話とデータに合うもの。聞き返したときは空）。' +
    'title に、この会話の短い題（15字以内。【会話の題がいる】と書かれたときだけ。それ以外は空）。'
  ];
}
// 答えの形（Gemini の structured output）。answer を先に書かせる（長さの上限で切れても答えは残る）
// 2.32.0-t10：choices（聞き返したときの答えの候補）・rec（記録の下書き）・chart（グラフの種類）。数は null にできる（自重の種目など）
const AI_NUM = { type: 'NUMBER', nullable: true };
const AI_SCHEMA = { type: 'OBJECT', properties: {
  answer: { type: 'STRING' },
  choices: { type: 'ARRAY', items: { type: 'STRING' }, description: '聞き返したときの答えの候補（2〜5個）。聞き返さないときは空' },
  rec: { type: 'OBJECT', description: '下書き（やったメニュー・マックス・免除の申し込み・要望や不具合・体重をまとめて：そのときだけ）', properties: {
    type: { type: 'STRING', enum: ['workout', 'max', 'exempt', 'feedback', 'body'] }, date: { type: 'STRING', description: 'YYYY-MM-DD' }, mode: { type: 'STRING', description: 'add・replace・空' },
    items: { type: 'ARRAY', items: { type: 'OBJECT', properties: { n: { type: 'STRING' }, w: AI_NUM, r: AI_NUM, s: AI_NUM }, required: ['n'] } },
    bp: AI_NUM, sq: AI_NUM, dl: AI_NUM, note: { type: 'STRING' },
    from: { type: 'STRING', description: '免除の開始日 YYYY-MM-DD' }, to: { type: 'STRING', description: '免除の終了日 YYYY-MM-DD' }, reason: { type: 'STRING', description: '免除の理由' },
    kind: { type: 'STRING', description: '要望・不具合の種類：idea・bug・other' }, text: { type: 'STRING', description: '要望・不具合の内容' },
    people: { type: 'ARRAY', description: '体重をまとめて入れる人', items: { type: 'OBJECT', properties: { n: { type: 'STRING' }, w: AI_NUM }, required: ['n'] } } }, required: ['type'] },
  chart: { type: 'OBJECT', description: 'グラフの種類（推移を見せるときだけ）', properties: {
    kind: { type: 'STRING', enum: ['max', 'count', 'body', 'lift', 'volume'] }, ex: { type: 'STRING' }, title: { type: 'STRING' } }, required: ['kind'] },
  go: { type: 'OBJECT', description: '開く画面（画面の場所を案内するときだけ）', properties: { to: { type: 'STRING', enum: AI_PLACES.map(function (x) { return x[0]; }) } }, required: ['to'] },
  next: { type: 'ARRAY', items: { type: 'STRING' } }, title: { type: 'STRING' } },
  required: ['answer'], propertyOrdering: ['answer', 'choices', 'rec', 'chart', 'go', 'next', 'title'] };
// 作り直すときの答え方（2.32.0-t8）
const AI_STYLE = { short: '短く。要点だけ、200字くらいで', long: 'くわしく。理由・具体例・注意点まで', easy: 'やさしく。はじめての人にもわかる言葉で（むずかしい言葉は言いかえる）' };
/**
 * Gemini の答え（JSON：answer・next・title）を読む。JSON でなければ文をそのまま答えにする（古い形・まねのとき）。
 * 長さの上限で切れて JSON がこわれていても、answer のところだけは取り出す。「ここで切れました」と書くのは、答えの文そのものが途中で切れたときだけ（2.32.0-t17）
 */
function aiParse_(text) {
  const t = String(text || '').trim();
  let o = null;
  if (/^\{/.test(t)) {
    try { o = JSON.parse(t); } catch (e) {
      const m = /"answer"\s*:\s*"((?:[^"\\]|\\.)*)("?)/.exec(t); // m[2]：答えの終わりの「"」。あれば、切れたのは答えのあと（続きの候補など）
      if (m) {
        const raw = (m[2] ? m[1] : m[1].replace(/\\u[0-9a-fA-F]{0,3}$/, '')).replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, '\\t');
        try { o = { answer: JSON.parse('"' + raw + '"') + (m[2] ? '' : '\n\n（答えが長すぎて、ここで切れました）') }; } catch (e2) { o = null; }
      }
    }
  }
  if (!o || typeof o !== 'object') return { answer: t, next: [], title: '', act: {} };
  const line = function (x, n) { return String(x || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n); };
  const next = (Array.isArray(o.next) ? o.next : []).map(function (x) { return line(x, 40); }).filter(Boolean).slice(0, 3), act = aiAct_(o);
  let a = typeof o.answer === 'string' ? o.answer.trim() : '';
  if (!a) a = act.rec ? '下書きを作りました。下のカードで確かめてください。' : act.choices ? 'どれですか？' : act.chart ? 'グラフです。' : act.go ? '下のボタンから開けます。' : ''; // 文がなくても、提案があれば答えにする
  return { answer: a, next: next, title: line(o.title, 30), act: act };
}
/**
 * AIの提案（2.32.0-t10）を確かめて形をそろえる：choices（聞き返したときの答えの候補。5つまで）・rec（記録の下書き）・chart（グラフの種類）。
 * どれも画面に出すだけ（記録は本人が開いた画面で確かめて保存する）。おかしいものは捨てる
 */
const AI_CHART_KINDS = { max: 1, count: 1, body: 1, lift: 1, volume: 1 }, AI_EX_FAR = 366; // AI_EX_FAR：免除の下書きの日付は、今日から前後1年まで
function aiAct_(o) {
  const out = {}, line = function (x, n) { return String(x == null ? '' : x).replace(/[\x00-\x1f]+/g, ' ').trim().slice(0, n); };
  const num = function (v, max, pos) { if (v === null || v === undefined || v === '') return null; const x = Number(v); return isFinite(x) && x >= 0 && x <= max && (!pos || x > 0) ? Math.round(x * 100) / 100 : null; };
  const ch = (Array.isArray(o.choices) ? o.choices : []).map(function (x) { return line(x, 30); }).filter(Boolean).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 5);
  if (ch.length) out.choices = ch;
  const day = function (v) { v = String(v == null ? '' : v).trim(); return isDate_(v) ? v : ''; }; // ある日付だけ（2月30日などは空）
  const r = o.rec && typeof o.rec === 'object' ? o.rec : null, date = r ? day(r.date) : '';
  if (r && r.type === 'workout') {
    const items = (Array.isArray(r.items) ? r.items : []).slice(0, 100).map(function (it) {
      it = it || {};
      const w = num(it.w, 1000, true), rr = num(it.r, 1000, true), sx = num(it.s, 100, true);
      return { n: line(it.n, 40), w: w, r: rr === null ? null : Math.round(rr), s: sx === null ? null : Math.round(sx) };
    }).filter(function (it) { return it.n; });
    if (items.length) out.rec = { type: 'workout', date: date, mode: r.mode === 'add' || r.mode === 'replace' ? r.mode : '', items: items, note: line(r.note, 300) };
  } else if (r && r.type === 'max') {
    const m = { type: 'max', date: date, bp: num(r.bp, 1000, true), sq: num(r.sq, 1000, true), dl: num(r.dl, 1000, true), note: line(r.note, 100) };
    if (m.bp !== null || m.sq !== null || m.dl !== null) out.rec = m;
  } else if (r && r.type === 'exempt') {
    // 2.32.0-t11：免除の申し込み。日付が1つなら、その日だけ。逆なら入れかえる。理由は申し込みの理由のどれか（言いかえはそろえる・わからなければ「その他」）
    let f = day(r.from), t = day(r.to);
    if ((r.from && !f) || (r.to && !t)) f = t = ''; // 片方がおかしい日付なら捨てる（1日だけの免除にしてしまわない）
    if (!f) f = t; if (!t) t = f;
    if (f && t < f) { const x = f; f = t; t = x; }
    // 2.32.0-t17：終わりは1年先まで（cut：短くした）。「当分休む」を 9999-12-31 にしてきたとき、画面が日数を数えきれずに固まっていた。1年より前から・1年より先からのものは捨てる
    const far = addDays_(today_(), AI_EX_FAR), cut = !!t && t > far;
    if (cut) t = far;
    if (f && f <= t && f >= addDays_(today_(), -AI_EX_FAR)) { out.rec = { type: 'exempt', from: f, to: t, reason: aiReason_(r.reason), note: line(r.note, 100) }; if (cut) out.rec.cut = 1; }
  } else if (r && r.type === 'feedback') {
    const text = String(r.text == null ? '' : r.text).replace(/\r/g, '').replace(/[\x00-\x09\x0b-\x1f]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1000);
    if (text) out.rec = { type: 'feedback', kind: ['idea', 'bug', 'other'].indexOf(r.kind) >= 0 ? String(r.kind) : 'other', text: text };
  } else if (r && r.type === 'body') {
    const people = (Array.isArray(r.people) ? r.people : []).slice(0, 200).map(function (x) {
      x = x || {};
      const w = num(x.w, 250, true);
      return { n: line(x.n, 40), w: w !== null && w >= 20 ? Math.round(w * 10) / 10 : null };
    }).filter(function (x) { return x.n && x.w !== null; });
    if (people.length) out.rec = { type: 'body', date: date, people: people };
  }
  const c = o.chart && typeof o.chart === 'object' ? o.chart : null;
  if (c && AI_CHART_KINDS[c.kind]) out.chart = { kind: String(c.kind), ex: line(c.ex, 40), title: line(c.title, 40) };
  const g = o.go && typeof o.go === 'object' ? o.go : null;
  if (g && AI_PLACE_IDS[g.to]) out.go = { to: String(g.to) };
  return out;
}
/** 免除の理由を、申し込みの理由（EXREQ_REASONS）のどれかにそろえる */
const AI_REASON_ALIAS = [[/怪我|ケガ|捻挫|骨折|故障|けが/, 'けが'], [/病|体調|風邪|かぜ|熱|インフル|コロナ/, '病気・体調不良'], [/試験|テスト|定期/, '試験'], [/就活|就職|実習|インターン|教育実習/, '就活・実習'], [/家|帰省|冠婚葬祭|法事/, '家の用事']];
function aiReason_(v) {
  const t = String(v || '').trim();
  if (EXREQ_REASONS.indexOf(t) >= 0) return t;
  for (let i = 0; i < AI_REASON_ALIAS.length; i++) if (AI_REASON_ALIAS[i][0].test(t)) return AI_REASON_ALIAS[i][1];
  return 'その他';
}
// files：ファイルを付けられるか（2.32.0-t9。はじめはオン。管理者がオフにできる）
function aiConf_() {
  return { on: setting_('aiOn') === '1', perDay: Number(setting_('aiPerDay')) || 0, staffPerDay: Number(setting_('aiStaffPerDay')) || 0, keySet: !!prop_('AI_KEY'),
    files: setting_('aiFiles') !== '0' };
}
/** 行の添付（JSON）を読む。読めなければ空 */
function aiFilesOf_(r) {
  if (!r || !r.files) return [];
  try { const v = JSON.parse(r.files); return Array.isArray(v) ? v.filter(function (f) { return f && f.id && f.uri; }) : []; } catch (x) { return []; }
}
function aiWire_(r) {
  return { id: r.id, th: r.threadId, at: r.at, kind: r.kind, ref: r.ref || '', q: r.q, a: r.a, model: r.model, note: r.note || '',
    title: r.title || '', next: r.next ? String(r.next).split('\n').filter(Boolean) : [], style: r.style || '',
    think: r.think || '', files: aiFilesOf_(r).map(function (f) { return { k: f.k, n: f.n || '', s: Number(f.s) || 0 }; }), // 添付は種類・名前・大きさだけ（uri は画面に出さない）
    act: aiActOf_(r) }; // AIの提案（2.32.0-t10）
}
function aiActOf_(r) {
  if (!r || !r.act) return {};
  try { const v = JSON.parse(r.act); return v && typeof v === 'object' ? v : {}; } catch (x) { return {}; }
}
/** 今日（朝4時で切りかえ）その人が使った回数 */
function aiUsedToday_(memberId) {
  return rowsWhere_('aiChats', 'day', today_()).filter(function (r) { return r.memberId === memberId; }).length; // 今日の行だけ読む（2.32.0-t17）
}
/** 太平洋時間の0時（無料枠の1日の上限が戻る時刻）までの秒数 */
function aiResetSec_() {
  const t = Utilities.formatDate(new Date(), 'America/Los_Angeles', 'HH:mm:ss').split(':').map(Number);
  return 86400 - (t[0] * 3600 + t[1] * 60 + t[2]);
}
/** 同じ。キャッシュは6時間までなので、それより長いときは6時間 */
function aiSecToReset_() { return Math.max(60, Math.min(21600, aiResetSec_())); }
/** 上限が戻る時刻：冬は「夕方5時ごろ」、アメリカの夏時間の間は「夕方4時ごろ」 */
function aiResetText_() {
  const h = Number(Utilities.formatDate(new Date(Date.now() + (aiResetSec_() + 60) * 1000), TZ, 'HH:mm:ss').slice(0, 2));
  return '夕方' + (h - 12) + '時ごろ';
}
/**
 * 名前を「部員A」などにかえる表（2.32.0-t4：だれの質問でも、送る文の中の名前は全部かえる）。答えの「部員A」は名前にもどす
 * 姓名（間の空白あり・なし）はどこでもかえる。姓だけ・名だけは、ほかの言葉の一部でないとき（前後が漢字・カタカナ・英数字でない）か、
 * 後ろに「さん・くん・先輩」などがつくときだけ（「東京」の東・「大胸筋」の大はかえない）。1文字の名だけは「さん・くん」などがつくときだけ。
 * 2人以上に同じ姓（名）があるときは「（名前）」にする（だれかわからないので、もどさない）
 * 2.32.0-t17：「今」「中間」「元気」のように、ふつうの言葉としてよく使う姓・名（AI_WORDY）も「さん・くん」などがつくときだけ。「林の中」「山を走る」など場所の言い方（AI_PLACEY）はかえない
 */
const AI_HONOR = /^(さん|くん|君|ちゃん|先輩|せんぱい|選手|様|さま|氏|主将|副主将|コーチ)/;
const AI_WORDY = {};
('今 前 後 上 下 中 左 右 力 体 足 手 胸 肩 腕 腰 背 首 心 本 元 間 朝 昼 夜 春 夏 秋 冬 月 火 水 木 金 土 日 光 風 一 二 三 中間 上下 前後 元気 勇気 未来 希望 平和 自然 全力 本気 一番 大事').split(' ').forEach(function (w) { AI_WORDY[w] = 1; });
const AI_PLACEY = /^(の中|の方|のほう|の近く|の上|を走|で走|を歩|で歩|を登|に登|で泳|に向|向き|から吹)/;
function aiWordCh_(c) { return !!c && /[\u3400-\u9FFF\uF900-\uFAFF々〆ヵヶ\u30A0-\u30FF\u31F0-\u31FF\uFF66-\uFF9FA-Za-z0-9]/.test(c); }
function aiMasker_(people) {
  const label = function (i) { let s = ''; i++; while (i > 0) { const k = (i - 1) % 26; s = String.fromCharCode(65 + k) + s; i = Math.floor((i - 1) / 26); } return '部員' + s; };
  const map = {}, back = {}, ids = {}, full = [], part = {};
  people.forEach(function (m, i) {
    const l = label(i), nm = String(m.name || '').trim();
    map[m.id] = l; back[l] = nm; ids[l] = m.id;
    if (!nm) return;
    full.push([nm, l]);
    const tight = nm.replace(/\s+/g, '');
    if (tight !== nm) full.push([tight, l]);
    const ps = nm.split(/\s+/).filter(function (w) { return w.length >= 1; });
    if (ps.length > 1) ps.forEach(function (w, k) { (part[w] = part[w] || []).push({ l: l, given: k > 0 }); });
  });
  full.sort(function (a, b) { return b[0].length - a[0].length; });
  const parts = Object.keys(part).sort(function (a, b) { return b.length - a.length; });
  const maskParts = function (s) {
    parts.forEach(function (w) {
      const hits = part[w], to = hits.length === 1 ? hits[0].l : '（名前）', needHonor = AI_WORDY[w] || (w.length === 1 && hits.every(function (h) { return h.given; }));
      let out = '', i = 0, j;
      while ((j = s.indexOf(w, i)) >= 0) {
        const after = s.slice(j + w.length), honor = AI_HONOR.test(after);
        const ok = !aiWordCh_(j > 0 ? s.charAt(j - 1) : '') && (honor || (!needHonor && !aiWordCh_(after.charAt(0)) && !AI_PLACEY.test(after)));
        out += s.slice(i, j) + (ok ? to : w);
        i = j + w.length;
      }
      s = out + s.slice(i);
    });
    return s;
  };
  return {
    of: function (id) { return map[id] || ''; },
    idOf: function (l) { return ids[l] || ''; },
    mask: function (t) { let s = String(t || ''); full.forEach(function (w) { s = s.split(w[0]).join(w[1]); }); return maskParts(s); },
    unmask: function (t) { return String(t || '').replace(/部員([A-Z]{1,2})(?![A-Za-z])/g, function (all, k) { return back['部員' + k] ? back['部員' + k] : all; }); }
  };
}
/** 名前をかえる人：部全体の記録に出す人（この順で部員A・B…）のあとに、ほかの全員（マネージャー・やめた人も。質問に名前が出ても送らないように） */
function aiMaskPeople_(first) {
  const seen = {}, out = [];
  first.concat(members_().slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); })).forEach(function (m) {
    if (m && m.id && !seen[m.id]) { seen[m.id] = 1; out.push(m); }
  });
  return out;
}
/** 聞いている人（名前は送らない）：立場と、選手ならポジション */
function aiWho_(me, m) {
  const parts = ['立場：' + (ENC.perm[me.perm] || '部員')];
  if (m && m.player) parts.push('選手（' + (m.group || 'FW・BK未設定') + (m.position ? '・' + m.position : '') + '）');
  else if (m && counted_(m)) parts.push('選手ではない（動画の特例で記録をつけている）');
  else parts.push('選手ではない');
  return parts.join('・');
}
/** 2026-12-22（火） */
function aiYmd_(d) { return d + '（' + '日月火水木金土'.charAt(dow_(d)) + '）'; }
/** 日付と曜日（2.32.0-t17）：「来週の月〜水」などを数えまちがえないように、先週から再来週までの月曜〜日曜 */
function aiCal_(today) {
  const ws = weekStartOf_(today), mdw = function (d) { return md_(d) + '(' + '日月火水木金土'.charAt(dow_(d)) + ')'; };
  return ['先週', '今週', '来週', '再来週'].map(function (l, i) { const a = addDays_(ws, (i - 1) * 7); return l + ' ' + mdw(a) + '〜' + mdw(addDays_(a, 6)); }).join('・');
}
/** 1人分の記録の数字（自分の記録・部全体の両方で使う） */
function aiMemberLines_(m, idx, goal, today, xb, maxes, body) {
  const mw = memberWire_(m, false), ds = KLogic.doneDates(idx, m.id), ws = weekStartOf_(today);
  const weeks = [];
  for (let i = 11; i >= 0; i--) { const w = addDays_(ws, -7 * i), nd = KLogic.weekNeed(idx, mw, w, goal); weeks.push(KLogic.weekCount(idx, mw, w) + (nd.need ? '/' + nd.need : '')); }
  const month = ds.filter(function (d) { return d.slice(0, 7) === today.slice(0, 7); }).length;
  const streak = mw.extra ? 0 : KLogic.streakWeeks(idx, mw, today, ds[0] || today, goal);
  const mx = maxes.filter(function (x) { return x[1] === m.id; }).sort(function (a, b) { return a[2] < b[2] ? -1 : 1; });
  const bw = body.filter(function (x) { return x[1] === m.id && x[3] !== null; }).sort(function (a, b) { return a[2] < b[2] ? -1 : 1; });
  const p = KLogic.personal(idx, mw, today, goal, KLogic.badgeExtra(maxes, body, xb, m.id));
  const names = {};
  KLogic.badgeList(goal).forEach(function (b) { names[b.key] = b.name; });
  return {
    total: ds.length, month: month, streak: streak, last: ds[ds.length - 1] || '', weeks: weeks,
    max: mx.length ? 'ベンチ' + (mx[mx.length - 1][3] || '－') + '・スクワット' + (mx[mx.length - 1][4] || '－') + '・デッド' + (mx[mx.length - 1][5] || '－') + 'kg（' + mx[mx.length - 1][2] + '）' : '',
    maxHist: mx.slice(-6).map(function (x) { return x[2] + '：ベンチ' + (x[3] || '－') + '・スクワット' + (x[4] || '－') + '・デッド' + (x[5] || '－'); }),
    bw: bw.length ? bw[bw.length - 1][3] + 'kg（' + bw[bw.length - 1][2] + '）' : '',
    bwHist: bw.slice(-8).map(function (x) { return x[2] + '：' + x[3] + 'kg'; }),
    titles: Object.keys(p.earned).sort(function (a, b) { return p.earned[a] < p.earned[b] ? 1 : -1; }).slice(0, 12).map(function (k) { return names[k] + '（' + p.earned[k] + '）'; })
  };
}
/** info があれば、集めた数（待っている間の流れに出す）を入れる。masker：種目名（本人が自由に書く）に人の名前が入っていても、そのまま送らない（2.32.0-t20：精査 12/22 の15番） */
function aiDataMe_(m, today, info, masker) {
  const goal = weekGoal_(), idx = logicIdx_(), only = {};
  only[m.id] = 1;
  const xb = badgeExtras_(only)[m.id] || null, maxes = maxWire_(null), body = bodyWire_(null);
  const x = aiMemberLines_(m, idx, goal, today, xb, maxes, body);
  // 2.32.0-t10：やったメニューは20日分（記録の下書きで「その日にもう入っているか」を見るため）・よく使う種目名（種目名をそろえるため。多い順に40まで）
  const wkRows = table_('workouts').rows.filter(function (r) { return r.memberId === m.id && !r.deletedAt; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  const wk = wkRows.slice(0, 20).map(function (r) {
    const w = wkWire_(r);
    return r.date + '：' + w.items.map(function (it) { return masker.mask(it.n) + (it.w ? ' ' + it.w + 'kg' : '') + (it.r ? '×' + it.r + '回' : '') + (it.s ? '×' + it.s + 'セット' : ''); }).join('、');
  });
  const used = {};
  wkRows.forEach(function (r) { wkWire_(r).items.forEach(function (it) { if (it.n) used[it.n] = (used[it.n] || 0) + 1; }); });
  const usedNames = Object.keys(used).sort(function (a, b) { return used[b] - used[a]; }).slice(0, 40).map(function (n) { return masker.mask(n); });
  // 2.32.0-t11：免除（自分の分と部全体のオフ）と、申し込み中のもの（免除の申し込みの下書きで、重なりを伝えるため）。
  // 2.32.0-t17：期間だけ。理由（けが・病気など）は Google に送らない（ユーザーの決定 12/22。管理者が入れた理由は本人の画面にも出ない）
  const since = addDays_(today, -60);
  const exs = table_('exempts').rows.filter(function (e) { return !e.deletedAt && (e.memberId === m.id || e.memberId === 'ALL') && e.to >= since; })
    .sort(function (a, b) { return a.from < b.from ? -1 : 1; }).slice(-12).map(function (e) { return e.from + '〜' + e.to + (e.memberId === 'ALL' ? '（部全体のオフ）' : ''); });
  const reqs = setlogOn_() ? table_('exemptReqs').rows.filter(function (r) { return r.memberId === m.id && r.status === 'pending'; }).map(function (r) { return r.from + '〜' + r.to; }) : [];
  if (info) { info.total = x.total; info.weeks = x.weeks.length; info.max = x.maxHist.length; info.bw = x.bwHist.length; info.titles = x.titles.length; info.wk = wk.length; }
  return [
    '今日：' + aiYmd_(today) + '（週の目標は週' + goal + '回以上' + (m.player ? '' : '。この人は動画の特例で、週の目標はありません') + '）',
    'ポジション：' + (m.position || m.group || '未設定') + '・取り組み方：' + ENC.mode[m.mode],
    '通算の実施：' + x.total + '回・今月：' + x.month + '回・週の目標の連続達成：' + x.streak + '週・最後に実施した日：' + (x.last || 'なし'),
    '週ごとの実施（古い順・12週。「回数/目標」）：' + x.weeks.join('、'),
    'マックス（新しい順ではなく古い順）：' + (x.maxHist.join('／') || 'なし'),
    '体重：' + (x.bwHist.join('／') || 'なし'),
    '取った称号（新しい順）：' + (x.titles.join('、') || 'なし'),
    'やったメニュー（新しい順・20日分）：' + (wk.join('／') || 'なし'),
    'よく使う種目名：' + (usedNames.join('、') || 'なし'),
    '自分の免除（60日前から先の分。期間だけ）：' + (exs.join('／') || 'なし'),
    '免除の申し込み中：' + (reqs.join('／') || 'なし')
  ].join('\n');
}
function aiDataTeam_(today, masker, people) {
  const goal = weekGoal_(), idx = logicIdx_(), xb = badgeExtras_(null), maxes = maxWire_(null), body = bodyWire_(null);
  let weekSum = 0, hit = 0, need = 0;
  const lines = people.map(function (m) {
    const x = aiMemberLines_(m, idx, goal, today, xb[m.id] || null, maxes, body), mw = memberWire_(m, false);
    const nd = KLogic.weekNeed(idx, mw, weekStartOf_(today), goal), c = KLogic.weekCount(idx, mw, weekStartOf_(today));
    weekSum += c; if (nd.need) { need++; if (c >= nd.need) hit++; }
    return masker.of(m.id) + '｜' + (m.player ? (m.group || '－') + '・' + (m.position || '－') + '・' + ENC.mode[m.mode] : 'マネージャー（動画の特例）') + '｜' + (m.grade || '') +
      '｜今週' + c + (nd.need ? '/' + nd.need : '') + '回｜直近12週：' + x.weeks.join(',') + '｜連続' + x.streak + '週｜最後' + (x.last || 'なし') + '｜通算' + x.total + '回｜今月' + x.month + '回' +
      (x.max ? '｜マックス：' + x.max : '') + (x.bw ? '｜体重' + x.bw : '');
  });
  return [
    '今日：' + aiYmd_(today) + '（週の目標は週' + goal + '回以上。「回数/目標」で書く。目標がない週は回数だけ）',
    '部全体：今週の実施' + weekSum + '回・週の目標を達成した人 ' + hit + '/' + need + '人',
    '部員ごと（名前は「部員A」などにかえてあります）：',
    lines.join('\n')
  ].join('\n');
}
function aiDataMenu_(today, info) {
  const from = addDays_(today, -21), to = addDays_(today, 14);
  const rows = table_('menus').rows.filter(function (w) { return !w.deletedAt && w.date >= from && w.date <= to; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).slice(-30);
  if (info) { info.n = rows.length; info.from = rows.length ? rows[0].date : ''; info.to = rows.length ? rows[rows.length - 1].date : ''; }
  return [
    '今日：' + aiYmd_(today) + '（週の目標は週' + weekGoal_() + '回以上）',
    '最近と、これからのメニュー（日付｜対象｜メニュー名｜内容｜回数・セット）：',
    rows.map(function (w) { return w.date + '｜' + (w.group || '全員') + (w.positions ? '（' + w.positions + '）' : '') + '｜' + w.title + '｜' + String(w.content || '').slice(0, 200).replace(/\n/g, ' ') + '｜' + String(w.detail || '').slice(0, 120).replace(/\n/g, ' '); }).join('\n') || 'なし'
  ].join('\n');
}
/**
 * 待っている間の段階（2.32.0-t5）：画面が aiProgress で2〜4秒ごとに見る。キャッシュ ai-prog:<rid>（1時間）。
 * steps（2.32.0-t6：くわしく）：recv（受け取った・前のやりとりの数）→ me（自分の記録の数）→ menu（メニューの件数）→ team（人数）→ ex（種目名）→
 * guide（字数）→ mask（名前をかえた人数）→ send（送る字数）→ ask（モデルごと：ok | why・code・skip（とばした）・left（あと何秒とばすか）、d＝かかった時間）→ answer（字数）→ save。
 * どれも t＝始めてから何ミリ秒。名前や質問の中身は入れない。
 * 答えができたら done（item・used・lim）も入れる：返事が画面に届かなかったとき（時間切れ・通信が止まった）でも、画面が受け取れるように
 */
function aiProg_(rid, who, token) {
  const c = CacheService.getScriptCache(), t0 = Date.now(), st = { who: who, tk: token ? aiTk_(token) : '', at: t0, steps: [] }; // tk：聞いた人のログインの印（ハッシュ。aiProgressFast_ で比べる）
  const save = function () { if (!rid) return; try { c.put('ai-prog:' + rid, JSON.stringify(st), 3600); } catch (x) { /* noop */ } };
  return {
    step: function (x) { x.t = Date.now() - t0; st.steps.push(x); save(); return x; }, // t：始めてから何ミリ秒
    end: function (x) { x.d = Date.now() - t0 - x.t; save(); }, // d：その段階にかかった時間
    upd: save,
    done: function (out) { st.done = out; save(); },
    fail: function (code, message) { st.err = { code: code, message: message }; save(); },
    view: function () { return { at: st.at, steps: st.steps, now: Date.now() }; } // 答えといっしょに返す（画面で「どう進んだか」を出すため）
  };
}
/**
 * 使えなかった理由（2.32.0-t4）。429 は Google の返事の中の上限の種類を見る：
 * day＝1日の上限（太平洋時間の0時まで）・min＝1分あたりの上限・zero＝このプロジェクトでは無料枠なし・lim＝上限だが種類がわからない・404＝モデルがない・
 * busy＝混雑（503 など）・gerr＝Google 側のエラー（500）・slow＝時間内に返事がない（504・こちらの待つ長さをこえた：2.32.0-t17）・
 * conf＝考える深さなど、頼み方がそのモデルに合わない（400）・bad＝Google が受け付けない頼み方（400。添付の形式など。ファイルの403も）・
 * deny＝そのモデルを Google が断った（403。無料枠で確認がいる・このキーでは使えない など：2.32.0-t12）。
 * ほかに net＝つながらない・empty＝答えが空・safe＝安全のため答えなかった（aiCall_ で決める）
 */
function aiWhy_(code, j, msg) {
  if (code === 404) return '404';
  if (code === 400) return /think/i.test(msg) ? 'conf' : 'bad';
  if (code === 403) return /file/i.test(msg) ? 'bad' : 'deny';
  if (code === 504) return 'slow';
  if (code === 500) return 'gerr';
  if (code !== 429) return 'busy';
  const ids = [];
  let zero = /limit:\s*0(\D|$)/.test(msg), retry = false;
  (((j && j.error) || {}).details || []).forEach(function (d) {
    const t = String((d && d['@type']) || '');
    if (/QuotaFailure/.test(t)) (d.violations || []).forEach(function (v) { ids.push(String(v.quotaId || '') + ' ' + String(v.quotaMetric || '')); if (String(v.quotaValue) === '0') zero = true; });
    if (/RetryInfo/.test(t) && /^\d/.test(String(d.retryDelay || ''))) retry = true;
  });
  if (zero) return 'zero';
  if (ids.some(function (x) { return /PerDay/i.test(x); })) return 'day';
  return ids.some(function (x) { return /PerMinute/i.test(x); }) || retry ? 'min' : 'lim';
}
// 答えの下の「切りかえた理由」・エラー・管理者の「モデルごとの、前回の結果」に使う短い言葉。混雑は、自分の使った回数とは関係ないと分かるように「Google 側が」と書く（2.32.0-t17）
const AI_WHY_SHORT = { day: '今日の上限', min: '1分あたりの上限', zero: 'このキーでは無料枠なし', lim: '上限', '404': '使えないモデル', busy: 'Google 側が混雑', gerr: 'Google 側のエラー', slow: '時間内に返事なし',
  net: 'つながらない', empty: '答えが空', safe: '安全のため答えない', conf: '設定が合わない', bad: '受け付けない', deny: '使えない状態' };
const AI_WHY_NOTE = { day: 'が今日の上限（部全体）だった', min: 'が1分あたりの上限だった', zero: 'がこのキーでは使えなかった', lim: 'が上限だった', '404': 'が使えないモデルだった', busy: 'は Google 側が混んでいた', gerr: 'は Google 側のエラーだった',
  slow: 'は時間内に返事がなかった', net: 'につながらなかった', empty: 'の答えが空だった', safe: 'が安全のため答えなかった', conf: 'は設定が合わなかった', bad: 'が受け付けなかった', deny: 'が使えない状態だった' };
/** Google に頼む。sec＝待つ長さ（秒）。timeoutSeconds はこちらが待つ長さ（UrlFetchApp の引数）。srv なら、Google 側の締め切り（X-Server-Timeout。こえたら 504。Google の SDK も付けている）も付ける */
function aiFetch_(url, o, sec, srv) {
  const h0 = o.headers;
  if (srv) o.headers = Object.assign({}, h0, { 'X-Server-Timeout': String(sec) });
  o.timeoutSeconds = sec + (srv ? 3 : 0); // 先に Google の返事（504）が届くように、こちらは少し長く
  for (;;) {
    try { return UrlFetchApp.fetch(url, o); } catch (x) {
      const m = String((x && x.message) || ''); // 引数・見出しが使えないと言われたら、それだけ外してもう一度（念のため。質問が全部失敗しないように）
      if (o.timeoutSeconds && /timeoutSeconds/i.test(m)) delete o.timeoutSeconds;
      else if (o.headers !== h0 && /X-Server-Timeout/i.test(m)) o.headers = h0;
      else throw x;
    }
  }
}
/** そのモデルを飛ばす印（ai-skip:<モデル>）。{ why, left（あと何秒） }。なければ null */
function aiSkipOf_(v) {
  let x = null;
  try { x = JSON.parse(v || 'null'); } catch (e) { x = null; }
  const left = x ? Math.ceil((Number(x.until) - Date.now()) / 1000) : 0;
  return left > 0 ? { why: String(x.why || 'busy'), left: left } : null;
}
const AI_FILE_GONE = /permission to access the file|file\b.*(not (exist|found)|expired|not in an active state)/i; // Google に置いたファイルが、もう読めないと言われた
/** Google が安全のために答えなかったか */
function aiBlocked_(j, cand) {
  return !!((j.promptFeedback && j.promptFeedback.blockReason) || /^(SAFETY|PROHIBITED_CONTENT|BLOCKLIST|SPII|RECITATION)$/.test(String(cand.finishReason || '')));
}
/**
 * Gemini に聞く。使えないモデルは飛ばして次へ。{ pa（読んだ答え：aiParse_）, model（使ったモデルのID）, note（切りかえたときの説明）, flow（モデルごとの結果と秒数） }
 * opt：{ deep（熟考：考える深さを高に。Flash-Lite は使わない）, files（この質問にファイルがあるか）, stopped（止めたか。次のモデルに進む前に見る） }
 * 2.32.0-t17：1つのモデルを待つ長さ（AI_WAIT_S）と、全体の締め切り（AI_END_MS）を決めた。印（ai-skip）のあるモデルは後回し（ほかがだめなら、予備のモデルの前に試す）
 */
function aiCall_(key, contents, prog, opt) {
  opt = opt || {};
  const c = CacheService.getScriptCache(), skipped = [], flow = [];
  const groups = opt.deep ? [AI_DEEP_MODELS] : [AI_MODELS.slice(0, 3), AI_MODELS.slice(3)]; // ふだん：Helium と Flash-Lite → だめなときだけ予備の3つ
  const nAll = groups.reduce(function (n, g) { return n + g.length; }, 0), end = ((REQ_ && REQ_.t0) || Date.now()) + AI_END_MS;
  prog = prog || { step: function (x) { return x; }, end: function () {}, upd: function () {} };
  let safe = 0, late = false;
  // 前回の結果（いつ・理由・秒数・Google の言葉。管理者の画面に6時間出す。1日の上限は、上限が戻るまで）
  const note = function (model, why, sec, msg) {
    try {
      const t = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); // 例 2026-12-21 01:47:34 → 12/21 01:47
      c.put('ai-last:' + model, JSON.stringify({ at: Number(t.slice(5, 7)) + '/' + Number(t.slice(8, 10)) + ' ' + t.slice(11, 16), why: why, sec: Math.round(sec * 10) / 10, msg: String(msg || '').replace(/[\x00-\x1f]/g, ' ').slice(0, 200) }),
        why === 'day' ? aiSecToReset_() : 21600);
      const n = why === 'busy' || why === 'slow' || why === 'net' || why === 'gerr' ? (sec >= AI_SLOW_S ? AI_SKIP_SLOW_S : why === 'busy' && model === AI_MODELS[0] ? AI_SKIP_BUSY_S : 0) : 0;
      if (n) c.put('ai-skip:' + model, JSON.stringify({ why: why, until: Date.now() + n * 1000 }), n); else if (why === 'ok') c.remove('ai-skip:' + model);
    } catch (x) { console.error(x); }
  };
  const one = function (model, lv) {
    const level = lv || (opt.deep || AI_HIGH_ALWAYS[model] ? 'high' : 'medium');
    const room = Math.floor((end - Date.now()) / 1000);
    if (room < AI_MIN_S) { late = true; return null; }
    if (opt.stopped && opt.stopped()) throw err_('ai_stopped', '止めました。');
    const sec = Math.min(room, (AI_WAIT_S[level][model] || 90) + (opt.files ? AI_WAIT_FILE_S : 0)), st = prog.step({ k: 'ask', m: model }), t1 = Date.now();
    let res = null, why = '', code = 0, msg = '', pa = null, j = null;
    try {
      res = aiFetch_('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, muteHttpExceptions: true,
        payload: JSON.stringify({ systemInstruction: { parts: [{ text: aiSystem_() }] }, contents: contents,
          // 考える分も上限に入る（Google の説明）。答え・続きの候補・題を1回で（2.32.0-t8）。考える深さはふだん中・熟考と Flash-Lite は高（2.32.0-t9・t18）
          generationConfig: { maxOutputTokens: AI_THINK[level], responseMimeType: 'application/json', responseSchema: AI_SCHEMA, thinkingConfig: { thinkingLevel: level } } })
      }, sec, true);
    } catch (x) { msg = String((x && x.message) || x); }
    const d = (Date.now() - t1) / 1000;
    if (!res) why = d >= sec - 1 || /タイムアウト|timed? ?out/i.test(msg) ? 'slow' : 'net'; // 時間切れの言葉は、本物の Apps Script で「タイムアウト: https://…」（12/22 に確かめた）
    else {
      code = res.getResponseCode();
      try { j = JSON.parse(res.getContentText()); } catch (x) { j = null; }
      if (code === 200 && j) {
        const cand = (j.candidates || [])[0] || {};
        const text = ((cand.content || {}).parts || []).filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('').trim();
        pa = text ? aiParse_(text) : null;
        if (!pa || !pa.answer) { why = aiBlocked_(j, cand) ? 'safe' : 'empty'; msg = 'finishReason ' + String(cand.finishReason || (j.promptFeedback && j.promptFeedback.blockReason) || ''); } // 答えが空（2.32.0-t17：JSON の形はあるのに answer が空のときも）
      } else {
        msg = j && j.error ? String(j.error.message || '') : '';
        if (aiKeyErr_(code, j, msg)) throw err_('ai_key', 'AIのキーが正しくないか、使えなくなっています。管理者に伝えてください。');
        why = aiWhy_(code, j, msg);
      }
    }
    flow.push(model.replace(/^gemini-/, '') + (level === 'high' && !opt.deep ? '(高)' : '') + ':' + (why || 'ok') + ':' + Math.round(d * 10) / 10);
    note(model, why || 'ok', d, (code && why ? code + ' ' : '') + msg);
    if (!why) {
      st.ok = 1; prog.end(st);
      return { pa: pa, model: String(j.modelVersion || model), note: aiNote_(skipped, model), flow: flow.join('｜') };
    }
    st.why = why; if (code) st.code = code;
    prog.end(st);
    if (why === 'conf' && level === 'high' && !opt.deep) return one(model, 'medium');
    skipped.push({ model: model, why: why });
    if (why === 'bad' && opt.files && AI_FILE_GONE.test(msg)) throw err_('ai_bad', '付けたファイルが Google から消えていて、見られませんでした。もう一度ファイルを付けて送ってください。'); // どのモデルでも同じなので、ほかは試さない
    if (why === 'safe' && ++safe >= 2) throw err_('ai_safe', 'Gemini が、安全のためこの質問には答えませんでした。言い方を変えて、もう一度聞いてください。体のことで心配なことは、トレーナーや病院に相談してください。'); // 2つのモデルが断ったら、ほかも同じ
    return null;
  };
  for (let g = 0; g < groups.length && !late; g++) {
    const marks = c.getAll(groups[g].map(function (k) { return 'ai-skip:' + k; })) || {}, later = [];
    for (let i = 0; i < groups[g].length && !late; i++) {
      const model = groups[g][i], sk = aiSkipOf_(marks['ai-skip:' + model]);
      if (sk) { later.push(model); prog.step({ k: 'ask', m: model, skip: 1, why: sk.why, left: sk.left }); skipped.push({ model: model, why: sk.why, skip: 1 }); continue; }
      const r = one(model);
      if (r) return r;
    }
    for (let i = 0; i < later.length && !late; i++) { // 飛ばしたモデルしか残っていない：もう待たずに試す
      const at = skipped.map(function (x) { return x.model; }).indexOf(later[i]), was = skipped.splice(at, 1)[0], n = skipped.length;
      const r = one(later[i]);
      if (r) return r;
      if (skipped.length === n) skipped.push(was); // 時間がなくて試せなかった
    }
  }
  const whys = skipped.map(function (x) { return x.why; }), full = !late && skipped.length === nAll;
  const all = function (list) { return whys.length > 0 && whys.every(function (w) { return list.indexOf(w) >= 0; }); };
  if (all(['bad'])) throw err_('ai_bad', opt.files ? '付けたファイルを Gemini が受け付けませんでした（形式が合わないなど）。ファイルを外すか、別の形式で付け直してください。' : 'Gemini がこの質問を受け付けませんでした。言い方を変えるか短くして、もう一度送ってください。');
  if (opt.deep) {
    const why = whys.filter(function (w, k) { return whys.indexOf(w) === k; }).map(function (w) { return AI_WHY_SHORT[w] || AI_WHY_SHORT.busy; }).join('・');
    throw err_('ai_deep', (late ? '熟考が、時間内に終わりませんでした' : '熟考に使う Gemini（Helium・4 Hydrogen・3.8 Flash・3.6 Flash）が、いま使えません') + (why ? '（' + why + '）' : '') + '。熟考をオフにすると、Flash-Lite でも答えます。');
  }
  if (full && all(['deny'])) throw err_('ai_key', 'Google が、このキーではどのモデルも使えないと返しました（AI Studio で確認がいるかもしれません）。管理者に伝えてください。');
  if (full && all(['day', 'zero', '404', 'conf', 'deny'])) throw err_('ai_busy', 'AIの無料枠を、部全体で今日の分まで使い切りました。' + aiResetText_() + 'に戻ります。');
  if (whys.indexOf('min') >= 0 || whys.indexOf('lim') >= 0) throw err_('ai_busy', 'AIが混み合っています（1分あたりの上限）。1分ほどしてから、もう一度試してください。');
  if (late || whys.indexOf('slow') >= 0) throw err_('ai_slow', '時間内に答えができませんでした（Google 側が混んでいるか、質問が長いため）。少し待つか質問を短くして、もう一度送ってください。');
  throw err_('ai_busy', 'Google 側が混んでいて、いまはどのモデルも答えられませんでした（自分が使った回数とは関係ありません）。1〜2分してから、もう一度送ってください。');
}
/**
 * キーそのものの問題か（2.32.0-t12）：401・Google の理由がキー（API_KEY_〜・SERVICE_DISABLED・CONSUMER_SUSPENDED）・
 * 言葉がキー（API key・API が止まっている）で、モデルや無料枠の話ではないとき。そうでない403は、そのモデルだけ断られたとして次のモデルへ
 */
function aiKeyErr_(code, j, msg) {
  if (code === 401) return true;
  if (code !== 400 && code !== 403) return false;
  const reasons = ((j && j.error && j.error.details) || []).map(function (d) { return String((d && d.reason) || ''); }).join(' ');
  if (/API_KEY|SERVICE_DISABLED|CONSUMER_SUSPENDED/i.test(reasons)) return true;
  return !/model|tier|verif/i.test(msg) && /API key|api_key|has not been used in project|it is disabled|suspended/i.test(msg);
}
/** 切りかえたときの説明：「Gemini Helium は Google 側が混んでいたので、Gemini 3.5 Flash-Lite で答えました」 */
function aiNote_(skipped, model) {
  if (!skipped.length) return '';
  const nm = function (k) { return AI_MODEL_NAMES[k] || k; };
  const head = skipped.length === 1 ? nm(skipped[0].model) + ' ' + (AI_WHY_NOTE[skipped[0].why] || AI_WHY_NOTE.busy)
    : skipped.map(function (x) { return nm(x.model) + '（' + (AI_WHY_SHORT[x.why] || AI_WHY_SHORT.busy) + '）'; }).join('・') + ' が使えなかった';
  return head + 'ので、' + nm(model) + ' で答えました';
}
/** 種目の説明（画面が辞典から作って送る。質問に出てきた種目）：[{ n: 種目名, t: 説明 }] を2つまで */
function aiExList_(v) {
  return (Array.isArray(v) ? v : []).slice(0, 2).map(function (x) {
    return { n: String((x && x.n) || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 60), t: String((x && x.t) || '').replace(/\r/g, '').slice(0, AI_EX_MAX) };
  }).filter(function (x) { return x.n && x.t; });
}
// ---------- 添付（2.32.0-t9） ----------
/** Google に渡す形式（Gemini が読める MIME）。読めない形式は ''。画面が付けた種類（kind）と、形式・拡張子で決める */
function aiFileMime_(kind, mime, name) {
  const m = String(mime || '').toLowerCase().split(';')[0].trim(), ext = ((/\.([a-z0-9]{1,5})$/i.exec(String(name || '')) || [])[1] || '').toLowerCase();
  if (kind === 'pdf') return m === 'application/pdf' || ext === 'pdf' ? 'application/pdf' : '';
  if (kind === 'text') return /^text\//.test(m) || /^(txt|md|csv|tsv|json)$/.test(ext) || m === 'application/json' ? 'text/plain' : ''; // テキストは全部 text/plain で渡す
  const MAP = {
    image: { 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1, 'image/heic': 1, 'image/heif': 1, jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' },
    video: { 'video/mp4': 1, 'video/mpeg': 1, 'video/webm': 1, 'video/3gpp': 1, 'video/x-flv': 1, 'video/quicktime': 'video/mov', 'video/mov': 1, 'video/x-msvideo': 'video/avi', 'video/avi': 1, 'video/x-ms-wmv': 'video/wmv', 'video/wmv': 1,
      mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mov', webm: 'video/webm', '3gp': 'video/3gpp', mpg: 'video/mpeg', mpeg: 'video/mpeg', avi: 'video/avi', wmv: 'video/wmv' },
    audio: { 'audio/wav': 1, 'audio/x-wav': 'audio/wav', 'audio/wave': 'audio/wav', 'audio/mp3': 1, 'audio/mpeg': 'audio/mp3', 'audio/aiff': 1, 'audio/x-aiff': 'audio/aiff', 'audio/aac': 1, 'audio/x-aac': 'audio/aac',
      'audio/ogg': 1, 'audio/flac': 1, 'audio/x-flac': 'audio/flac', 'audio/mp4': 1, 'audio/m4a': 'audio/mp4', 'audio/x-m4a': 'audio/mp4', 'audio/webm': 1,
      wav: 'audio/wav', mp3: 'audio/mp3', aif: 'audio/aiff', aiff: 'audio/aiff', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', weba: 'audio/webm' }
  }[kind];
  if (!MAP) return '';
  const v = MAP[m] || MAP[ext] || '';
  return v === 1 ? (MAP[m] ? m : '') : v;
}
/** 置いた印の署名（画面に返し、聞くときに確かめる）。秘密はスクリプトのプロパティ（はじめて使うときに作る） */
function aiFileSig_(f, who) {
  const p = PropertiesService.getScriptProperties();
  let sec = p.getProperty('AI_FILE_SECRET');
  if (!sec) { sec = randomHex_(); p.setProperty('AI_FILE_SECRET', sec); if (REQ_) REQ_.props = null; }
  return hmac_(utf8_(sec), utf8_([f.id, f.uri, f.m, f.k, f.s, f.at, who].join('|'))).slice(0, 16).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
}
/** 返事の見出し（名前は小文字にそろえる） */
function aiHdr_(res) {
  const h = {}, a = res && res.getAllHeaders ? res.getAllHeaders() : {};
  Object.keys(a || {}).forEach(function (k) { h[k.toLowerCase()] = String(a[k]); });
  return h;
}
function aiUpErr_(code) {
  if (code === 401 || code === 403) return err_('ai_key', 'AIのキーが正しくないか、使えなくなっています。管理者に伝えてください。');
  if (!code || code === 429 || code >= 500) return err_('ai_file_busy', 'Google が混み合っていて、ファイルを置けませんでした。少し待ってから付け直してください。');
  return err_('ai_file', 'このファイルは Google に置けませんでした（形式が合わない・大きすぎるなど。Google の返事 ' + code + '）。');
}
/** Google にファイルを置き始める（resumable の start）。{ url（続きを送る先）, gran（分けて送るときの単位） } */
function aiUpStart_(key, kind, mime, size) {
  let res = null;
  try {
    res = aiFetch_(AI_UP_URL, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': key, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(size), 'X-Goog-Upload-Header-Content-Type': mime },
      payload: JSON.stringify({ file: { display_name: 'kintore-' + kind } }) }, 60); // 名前はファイル名にしない（人の名前が入っていることがある）
  } catch (x) { throw aiUpErr_(0); }
  const code = res.getResponseCode(), h = aiHdr_(res);
  if (code !== 200 || !h['x-goog-upload-url']) throw aiUpErr_(code);
  return { url: h['x-goog-upload-url'], gran: Number(h['x-goog-upload-chunk-granularity']) || 0 };
}
/** 続きを置く（off の位置から）。last なら終わりにして、置けたファイル（name・uri・state）を返す */
function aiUpPut_(key, url, bytes, off, last) {
  let res = null;
  try {
    res = aiFetch_(url, { method: 'post', contentType: 'application/octet-stream', muteHttpExceptions: true, payload: bytes,
      headers: { 'x-goog-api-key': key, 'X-Goog-Upload-Offset': String(off), 'X-Goog-Upload-Command': last ? 'upload, finalize' : 'upload' } }, 150);
  } catch (x) { throw aiUpErr_(0); }
  const code = res.getResponseCode();
  if (code !== 200) throw aiUpErr_(code);
  if (!last) return null;
  let j = null;
  try { j = JSON.parse(res.getContentText()); } catch (x) { j = null; }
  const f = j && (j.file || j);
  if (!f || !/^files\/[a-z0-9-]{1,64}$/.test(String(f.name || '')) || String(f.uri || '').indexOf('https://generativelanguage.googleapis.com/') !== 0) throw aiUpErr_(502);
  return f;
}
/** 画面に返す印（署名つき） */
function aiFileOut_(f, u, who) {
  const o = { id: String(f.name), uri: String(f.uri), m: u.mime, k: u.kind, s: u.size, n: u.name, at: Date.now() };
  o.sig = aiFileSig_(o, who);
  return o;
}
/** 付けられるか（AIがオン・添付がオン・1人6時間に30個まで）。数えるのはキャッシュ（6時間） */
function aiFileGate_(me) {
  const conf = aiConf_();
  if (!conf.on || !conf.keySet) throw err_('ai_off', 'AIは今は使えません（管理者がオフにしています）。');
  if (!conf.files) throw err_('ai_files_off', 'ファイルを付けるのは、管理者がオフにしています。');
}
/**
 * ファイルを置き始める（2.32.0-t9）。{ kind, mime, name, size, data? }。data（base64）があれば1回で全部置いて { file } を返す。
 * なければ続きを送る印（up）と1回に送る大きさ（chunk）を返す（aiFileChunk で送る）
 */
function opAiFileStart_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  aiFileGate_(me);
  const r = ctx.req, kind = String(r.kind || '');
  const mime = Object.prototype.hasOwnProperty.call(AI_FILE_KINDS, kind) ? aiFileMime_(kind, r.mime, r.name) : '';
  if (!mime) throw err_('ai_file', 'このファイルは付けられません（写真・動画・音声・PDF・テキストだけ。形式が合わないものもあります）。');
  const size = Number(r.size);
  if (!(size >= 1 && Math.floor(size) === size)) throw err_('bad_request', 'ファイルの大きさがわかりませんでした。');
  if (size > AI_FILE_KINDS[kind]) throw err_('ai_file_big', AI_FILE_NAME[kind] + 'は' + Math.round(AI_FILE_KINDS[kind] / 1048576) + 'MBまでです。');
  const c = CacheService.getScriptCache(), qk = 'ai-fq:' + me.id, used = Number(c.get(qk)) || 0;
  if (used >= AI_FILE_PER6H) throw err_('ai_file_many', 'ファイルを付けすぎです（6時間に' + AI_FILE_PER6H + '個まで）。少し待ってから付けてください。');
  const key = prop_('AI_KEY');
  const u = { kind: kind, mime: mime, size: size, name: String(r.name || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 80), by: me.id, off: 0 };
  let data = null;
  if (r.data != null) {
    data = Utilities.base64Decode(String(r.data));
    if (data.length !== size) throw err_('bad_request', 'ファイルが途中で切れました。付け直してください。');
  }
  const s = aiUpStart_(key, kind, mime, size);
  c.put(qk, String(used + 1), 21600);
  if (data) return { ok: true, file: aiFileOut_(aiUpPut_(key, s.url, data, 0, true), u, me.id) };
  u.url = s.url;
  const up = newId_('u');
  c.put('ai-up:' + up, JSON.stringify(u), 21600);
  // 1回に送る大きさ：Google の単位（なければ 8MB：Google の SDK と同じ）の倍数で、4MBくらい
  const g = s.gran > 0 ? s.gran : 8 * 1048576;
  return { ok: true, up: up, chunk: g >= AI_FILE_CHUNK ? g : Math.floor(AI_FILE_CHUNK / g) * g };
}
/**
 * 続きを送る（2.32.0-t9）。{ up, off, data（base64） }。終わりまで届いたら { file }、まだなら { off（次に送る位置） }。
 * 返事が届かずに同じ分を送り直しても、二重には置かない（もう届いた分は飛ばす）
 */
function opAiFileChunk_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  aiFileGate_(me);
  const up = String(ctx.req.up || ''), c = CacheService.getScriptCache();
  let u = null;
  try { u = /^u[0-9a-f]{10}$/.test(up) ? JSON.parse(c.get('ai-up:' + up) || 'null') : null; } catch (x) { u = null; }
  if (!u || u.by !== me.id) throw err_('ai_file_gone', 'ファイルを送るのが途中で切れました。付け直してください。');
  if (u.file) return { ok: true, file: u.file }; // もう全部届いている（返事が届かなかった分の送り直し）
  const off = Number(ctx.req.off), data = Utilities.base64Decode(String(ctx.req.data || '')), len = data.length;
  if (len && off + len <= u.off) return { ok: true, off: u.off }; // もう届いている分
  if (off !== u.off || !len || off + len > u.size) throw err_('ai_file_gone', 'ファイルを送る順番がずれました。付け直してください。');
  if (c.get('ai-upl:' + up)) throw err_('busy', '前に送った分を、まだ Google に置いています。少し待ってください。');
  c.put('ai-upl:' + up, '1', 160);
  try {
    const last = off + len === u.size, f = aiUpPut_(prop_('AI_KEY'), u.url, data, off, last);
    u.off = off + len;
    if (last) u.file = aiFileOut_(f, u, me.id);
    c.put('ai-up:' + up, JSON.stringify(u), 21600);
    return last ? { ok: true, file: u.file } : { ok: true, off: u.off };
  } finally { c.remove('ai-upl:' + up); }
}
/** 聞くときに画面が送ってきた添付を確かめる（署名・48時間）。3つまで */
function aiFilesIn_(v, who) {
  const list = Array.isArray(v) ? v : [];
  if (list.length > AI_FILE_MAX) throw err_('ai_file', 'ファイルは1回に' + AI_FILE_MAX + 'つまでです。');
  return list.map(function (x) {
    x = x || {};
    const o = { id: String(x.id || ''), uri: String(x.uri || ''), m: String(x.m || ''), k: String(x.k || ''), s: Number(x.s) || 0, n: String(x.n || '').replace(/[\x00-\x1f]/g, ' ').slice(0, 80), at: Number(x.at) || 0 };
    if (!/^files\/[a-z0-9-]{1,64}$/.test(o.id) || !AI_FILE_NAME[o.k] || String(x.sig || '') !== aiFileSig_(o, who)) throw err_('ai_file', '付けたファイルを確かめられませんでした。付け直してください。');
    if (Date.now() - o.at > AI_FILE_LIVE_MS) throw err_('ai_file_old', '付けたファイルは48時間たって Google から消えました。もう一度付けてください。');
    return o;
  });
}
/** 付けたファイルが Google で読めるようになるまで待つ（動画は少しかかる）。読めないファイルはエラー */
function aiFilesReady_(key, files, prog) {
  if (!files.length) return;
  const st = prog.step({ k: 'file', n: files.length, kinds: files.map(function (f) { return f.k; }) }), t0 = Date.now();
  let left = files.slice();
  for (let round = 0; left.length; round++) {
    left = left.filter(function (f) {
      let res = null, j = null;
      try { res = aiFetch_('https://generativelanguage.googleapis.com/v1beta/' + f.id, { headers: { 'x-goog-api-key': key }, muteHttpExceptions: true }, 20); } catch (x) { res = null; }
      const code = res ? res.getResponseCode() : 0;
      try { j = res ? JSON.parse(res.getContentText()) : null; } catch (x) { j = null; }
      const state = String((j && j.state) || '');
      if (code === 200 && state === 'FAILED') { st.why = 'failed'; prog.end(st); throw err_('ai_file', AI_FILE_NAME[f.k] + 'を Google が読めませんでした（形式が合わないなど）。別の形式で付け直してください。'); }
      if (code === 403 || code === 404) { st.why = 'gone'; prog.end(st); throw err_('ai_file_old', '付けたファイルが Google に見つかりませんでした（48時間たって消えたなど）。もう一度付けてください。'); }
      return !(code === 200 && (state === 'ACTIVE' || !state)); // PROCESSING・混雑・つながらない：もう少し待つ
    });
    if (!left.length) break;
    if (Date.now() - t0 > AI_FILE_WAIT_MS || round >= 60) { st.why = 'slow'; prog.end(st); throw err_('ai_file_wait', '動画などの準備に時間がかかっています（Google 側）。1〜2分してから、もう一度送ってください。'); }
    Utilities.sleep(2500);
  }
  prog.end(st);
}
/** 「動画1つ・写真2つ」 */
function aiFilesText_(files) {
  const n = {};
  files.forEach(function (f) { n[f.k] = (n[f.k] || 0) + 1; });
  return Object.keys(AI_FILE_NAME).filter(function (k) { return n[k]; }).map(function (k) { return AI_FILE_NAME[k] + n[k] + 'つ'; }).join('・');
}
// ---------- いま Google に聞いている質問（2.32.0-t17） ----------
// キャッシュ ai-runs に { 印: [始めた時刻, 部員ID] }。6分（Apps Script の上限）より古いものは数えない。同じ瞬間に2人が始めると1つ数えそこねることがあるが、目安なのでよい
function aiRuns_() {
  const now = Date.now(), out = {};
  let v = null;
  try { v = JSON.parse(CacheService.getScriptCache().get('ai-runs') || '{}'); } catch (x) { v = null; }
  Object.keys(v || {}).forEach(function (k) { if (Array.isArray(v[k]) && now - Number(v[k][0]) < 365000) out[k] = v[k]; });
  return out;
}
function aiRunsPut_(v) { try { CacheService.getScriptCache().put('ai-runs', JSON.stringify(v), 600); } catch (x) { console.error(x); } }
const AI_RID = /^[A-Za-z0-9_-]{8,40}$/;
function opAiAsk_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const conf = aiConf_();
  if (!conf.on || !conf.keySet) throw err_('ai_off', 'AIは今は使えません（管理者がオフにしています）。');
  const rid = AI_RID.test(String(ctx.req.rid || '')) ? String(ctx.req.rid) : '';
  if (aiStopped_(rid, me.id)) throw err_('ai_stopped', '止めました。'); // 画面が「届いていない」とみなして送り直したあとに、おくれて届いた分（2.32.0-t20：精査 12/22 の16番。同じ質問に2回答えない）
  // 2.32.0-t9：添付（質問を直す・作り直すときは、置きかえる質問に付けていたファイルをそのまま使う：下）。添付があれば質問の文はなくてもよい
  const from = String(ctx.req.from || ''), style = Object.prototype.hasOwnProperty.call(AI_STYLE, ctx.req.style) ? String(ctx.req.style) : '';
  let files = from ? [] : aiFilesIn_(ctx.req.files, me.id);
  if (files.length && !conf.files) throw err_('ai_files_off', 'ファイルを付けるのは、管理者がオフにしています。');
  const q = text_(ctx.req.q, AI_Q_MAX, '質問', false), deep = !!ctx.req.deep;
  const m = memberById_(me.id), staff = !!STAFF[me.perm];
  const lim = staff ? conf.staffPerDay : conf.perDay, used = aiUsedToday_(me.id);
  if (lim && used >= lim) throw err_('ai_limit', '今日の分（' + lim + '回）を使い切りました。明日（朝4時から）また使えます。');
  // 続きの会話：同じ会話IDの、自分の前のやりとり（消したもの・置きかわったものは入れない）。
  // 2.32.0-t17：会話IDは画面が決めて送る（最初の質問を止めて次を聞いても、同じ会話になるように）。その会話の行だけ読む
  let th = String(ctx.req.thread || '');
  const thOk = /^t[0-9a-f]{10}$/.test(th);
  let prev = thOk ? aiThreadRows_(th, me.id) : [];
  // 2.32.0-t8：質問を直す・作り直す（from＝その行から先を、新しい答えで置きかえる）。置きかえる行は、答えができてから「消した日時」を入れる（失敗したら前のまま）
  let drop = [];
  if (from) {
    const at = prev.map(function (r) { return r.id; }).indexOf(from);
    if (at < 0) throw err_('not_found', 'その質問は見つかりませんでした（ほかの画面で消したか、もう新しい答えに置きかわっています）。会話を開き直してください。');
    drop = prev.slice(at); prev = prev.slice(0, at);
    files = aiFilesOf_(drop[0]); // 2.32.0-t9：その質問に付けていたファイル（Google から消えていたら作り直せない）
    if (files.length && !conf.files) throw err_('ai_files_off', 'この質問にはファイルが付いています。いまはファイルを使うのを管理者がオフにしているので、作り直せません。'); // 2.32.0-t20（精査 12/22 の17番）
    if (files.some(function (f) { return Date.now() - Number(f.at) > AI_FILE_LIVE_MS; })) throw err_('ai_file_old', 'この質問に付けたファイルは48時間たって Google から消えたので、作り直せません。もう一度ファイルを付けて聞いてください。');
  }
  if (!q && !files.length) throw err_('required', '質問を入力してください。');
  if (!thOk) th = newId_('t');
  const today = today_();
  // 2.32.0-t17：同時に答えるのは AI_RUNS_MAX 人まで（こえた分は画面が待って、空いたら送り直す）。いま答えている自分の分も1日の回数に入れて数える
  const runs = aiRuns_(), run = rid || newId_('r'), others = Object.keys(runs).filter(function (k) { return k !== run; });
  const mine = others.filter(function (k) { return runs[k][1] === me.id; }).length;
  if (lim && used + mine >= lim) throw err_('ai_own', 'いま答えている質問で、今日の分（' + lim + '回）がいっぱいです。その答えができてから、もう一度送ってください。');
  if (others.length >= AI_RUNS_MAX) throw err_('ai_wait', 'いま、ほかの人の質問に答えています（同時に' + AI_RUNS_MAX + '人まで）。少し待ってから、もう一度送ってください。');
  runs[run] = [Date.now(), me.id]; aiRunsPut_(runs);
  const prog = aiProg_(rid, me.id, ctx.req.token);
  try {
    return aiAskRun_(ctx, me, m, staff, q, th, prev, today, lim, used, prog, { drop: drop, style: style, files: files, deep: deep, rid: rid, nofiles: !conf.files });
  } catch (e) {
    prog.fail((e && e.code) || 'error', (e && e.message) || String(e));
    throw e;
  } finally { const v = aiRuns_(); delete v[run]; aiRunsPut_(v); }
}
/** その番号の質問を止めたか（opAiStop_ が付けた印） */
function aiStopped_(rid, who) { return !!rid && CacheService.getScriptCache().get('ai-stop:' + rid) === who; }
/** その行が、まだ消えていないか（シートの1行だけ読む。行の場所がずれていたら、会話の行を読み直す）。ロックの中で、書く直前に使う（2.32.0-t20） */
function aiRowLive_(r) {
  const t = meta_('aiChats');
  if (r._r <= t.sheet.getLastRow()) {
    const v = t.sheet.getRange(r._r, 1, 1, t.width).getValues()[0], at = function (k) { return decodeCell_(v[t.col[k]], k); };
    if (at('id') === r.id) return !at('deletedAt');
  }
  return aiThreadRows_(r.threadId, r.memberId).some(function (x) { return x.id === r.id; });
}
/** その会話の、自分の行（古い順。消したもの・置きかわったものは入れない）。シートの全部は読まない（2.32.0-t17） */
function aiThreadRows_(th, memberId) {
  return rowsWhere_('aiChats', 'threadId', th).filter(function (r) { return r.memberId === memberId && !r.deletedAt; }).sort(aiByAt_);
}
/** 古い順。同じ秒のものは、シートで上の行が先（2.32.0-t17：止めてすぐ次を聞くと、同じ秒に2つ入ることがある） */
function aiByAt_(a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : a._r - b._r; }
/** 会話の行を消す（ロックの中で呼ぶ。2.32.0-t17：ユーザーの決定 12/22）：質問・答え・題・添付・提案の中身も空にして、回数を数えるための行（だれ・いつ・モデル）だけ残す。元にはもどせない */
const AI_WIPE = ['ref', 'q', 'a', 'title', 'next', 'files', 'act', 'titleBy'];
function aiWipe_(rows) {
  if (!rows.length) return;
  const t = meta_('aiChats'), a1 = function (r, k) { let n = t.col[k] + 1, s = ''; while (n > 0) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); } return s + r._r; };
  const cells = [];
  rows.forEach(function (r) { AI_WIPE.forEach(function (k) { cells.push(a1(r, k)); }); });
  t.sheet.getRangeList(rows.map(function (r) { return a1(r, 'deletedAt'); })).setValue(now_());
  t.sheet.getRangeList(cells).clearContent();
  if (REQ_) delete REQ_.tables.aiChats;
  touch_('aiChats');
}
/**
 * 残す形の AIの提案（JSON。答えの候補・グラフの題・記録のメモは「部員A」を名前にもどす）。なければ空。
 * known：聞いた人が使っている種目名と、説明を送った種目名（関数。いるときだけ呼ぶ）。種目名は、伏せた形が同じものがあれば、もとの書き方（「〇〇くんの補助」など）にそのままもどす
 * （前からある種目名とずれると、グラフや前回の重さがつながらないため）。なければ「部員A」を名前にもどす（2.32.0-t20：前は種目名が「部員A…」のままだった）
 */
function aiActOut_(act, masker, known) {
  act = act || {};
  if (!Object.keys(act).length) return '';
  const o = JSON.parse(JSON.stringify(act));
  const exName = function (n) {
    if (!/部員[A-Z]|（名前）/.test(n)) return n;
    return known().filter(function (x) { return masker.mask(x) === n; })[0] || masker.unmask(n).slice(0, 40);
  };
  if (o.choices) o.choices = o.choices.map(function (x) { return masker.unmask(x); });
  if (o.chart) { o.chart.title = masker.unmask(o.chart.title); o.chart.ex = exName(o.chart.ex); }
  if (o.rec && o.rec.type === 'workout') o.rec.items.forEach(function (it) { it.n = exName(it.n); });
  if (o.rec && o.rec.note != null) o.rec.note = masker.unmask(o.rec.note);
  if (o.rec && o.rec.type === 'feedback') o.rec.text = masker.unmask(o.rec.text);
  // 体重をまとめて（2.32.0-t11）：「部員A」は名簿の人にもどし、だれの欄かも付ける。写真などの名前は、名簿の名前とはっきり合うときだけ付ける（決められなければ画面で「見つからない」）
  if (o.rec && o.rec.type === 'body') o.rec.people = o.rec.people.map(function (x) {
    const lb = /^(部員[A-Z]{1,2})(さん|くん|君)?$/.exec(x.n), id = lb ? masker.idOf(lb[1]) : aiFindMember_(x.n);
    return { n: lb && id ? masker.unmask(lb[1]) : masker.unmask(x.n), w: x.w, id: id || '' };
  });
  return JSON.stringify(o).slice(0, 20000);
}
/** その人が「やったメニュー」に書いた種目名（多い順でなくてよい。同じものは1つ） */
function aiMyExNames_(memberId) {
  const seen = {};
  table_('workouts').rows.forEach(function (r) { if (r.memberId === memberId && !r.deletedAt) wkWire_(r).items.forEach(function (it) { if (it.n) seen[it.n] = 1; }); });
  return Object.keys(seen);
}
/** 名前（写真や文に書かれたもの）から、在籍の選手を1人に決める：同じ名前 → 空白を除いて同じ → 名字か名前だけで1人。決められなければ空 */
function aiFindMember_(name) {
  const t = String(name || '').replace(/(さん|くん|君)$/, '').trim(), tight = t.replace(/\s+/g, '');
  if (!tight) return '';
  const list = members_().filter(function (m) { return m.active && !m.gone && m.player; });
  const one = function (f) { const hit = list.filter(f); return hit.length === 1 ? hit[0].id : ''; };
  return one(function (m) { return String(m.name || '').trim() === t; }) || one(function (m) { return String(m.name || '').replace(/\s+/g, '') === tight; }) ||
    one(function (m) { return String(m.name || '').trim().split(/\s+/).indexOf(tight) >= 0; });
}
/** opAiAsk_ の本体（送るものを作る → Gemini に聞く → 残す）。段階を prog に書く */
function aiAskRun_(ctx, me, m, staff, q, th, prev, today, lim, used, prog, redo) {
  redo = redo || { drop: [], style: '' };
  const files = redo.files || [];
  const stopped = function () { return aiStopped_(redo.rid, me.id); }; // 作り直しを止めた（2.32.0-t17：opAiStop_）・画面が送り直した（2.32.0-t20）
  const needTitle = !prev.length; // 会話の最初の質問：AIに題も付けてもらう（同じ1回の中で。回数は増えない）
  const hist = aiHistory_(prev);
  prog.step({ k: 'recv', prev: hist.length, all: prev.length }); // all：この会話の前のやりとりの数（prev より多ければ、古い分は送っていない）
  // 送るもの（えらばない・毎回ぜんぶ：ユーザーの決定 12/21）。種類は「見たもの」として残す（me・menu・team・ex・guide）
  const team = staff ? sortedPeople_() : [];
  const maskPeople = aiMaskPeople_(team), masker = aiMasker_(maskPeople);
  const keys = [], blocks = ['■ 聞いている人：' + aiWho_(me, m) + '\n今日：' + aiYmd_(today) + '（週の目標は週' + weekGoal_() + '回以上）\n日付と曜日：' + aiCal_(today)];
  if (m && counted_(m)) { const info = { k: 'me' }; keys.push('me'); blocks.push('■ 自分の記録\n' + aiDataMe_(m, today, info, masker)); prog.step(info); }
  const mi = { k: 'menu' };
  keys.push('menu'); blocks.push('■ 部のメニュー\n' + masker.mask(aiDataMenu_(today, mi))); prog.step(mi);
  if (staff) { keys.push('team'); blocks.push('■ 部全体の記録\n' + aiDataTeam_(today, masker, team)); prog.step({ k: 'team', n: team.length }); }
  const ref = text_(ctx.req.ref, 60, '種目名', false), exs = aiExList_(ctx.req.exs), names = [];
  if (ref && String(ctx.req.ctx || '').trim()) { names.push(ref); blocks.push('■ 種目の説明：' + masker.mask(ref) + '（この種目の画面から聞いています）\n' + masker.mask(String(ctx.req.ctx).slice(0, AI_CTX_MAX))); }
  exs.forEach(function (x) { if (names.indexOf(x.n) < 0) { names.push(x.n); blocks.push('■ 種目の説明：' + masker.mask(x.n) + '\n' + masker.mask(x.t)); } });
  if (names.length) { keys.push('ex'); prog.step({ k: 'ex', names: names }); }
  const guide = String(ctx.req.guide || '').replace(/\r/g, '').slice(0, AI_GUIDE_MAX).trim();
  if (guide) { keys.push('guide'); blocks.push('■ アプリの使い方（使い方ガイドの要点）\n' + masker.mask(guide)); prog.step({ k: 'guide', n: guide.length }); }
  const key = prop_('AI_KEY');
  prog.step({ k: 'mask', n: maskPeople.length });
  aiFilesReady_(key, files, prog); // 動画などは Google が読めるようになるまで待つ
  // 2.32.0-t9：前のやりとりに付けたファイルも、48時間以内なら一緒に見せる（新しいほうから AI_HIST_FILES まで。それより古い・多い分は「もう見られない」と書く）
  const histFiles = hist.map(function (r) { return aiFilesOf_(r); });
  /** 送る中身。old：前のやりとりのファイルも見せるか。{ contents, n（見せる前のファイルの数） } */
  const build = function (old) {
    const contents = [], fs2 = [];
    let room = old && !redo.nofiles ? AI_HIST_FILES : 0, n = 0; // nofiles：管理者がファイルをオフにしている（前のやりとりの分も見せない。2.32.0-t20）
    for (let i = histFiles.length - 1; i >= 0; i--) {
      fs2[i] = histFiles[i].map(function (f) { const live = room > 0 && Date.now() - Number(f.at) < AI_FILE_LIVE_MS; if (live) { room--; n++; } return { f: f, live: live }; });
    }
    hist.forEach(function (r, i) {
      const fs = fs2[i], gone = fs.filter(function (x) { return !x.live; }).map(function (x) { return x.f; });
      const parts = fs.filter(function (x) { return x.live; }).map(function (x) { return { fileData: { mimeType: x.f.m, fileUri: x.f.uri } }; });
      parts.push({ text: (gone.length ? '【添付：' + aiFilesText_(gone) + '（もう見られません）】\n' : '') + (masker.mask(r.q) || '（添付だけ）') });
      contents.push({ role: 'user', parts: parts }, { role: 'model', parts: [{ text: masker.mask(r.a) }] });
    });
    const cur = files.map(function (f) { return { fileData: { mimeType: f.m, fileUri: f.uri } }; }); // 付けたファイルは質問の文より前に（Google のすすめ）
    cur.push({ text: '【アプリのデータ】\n' + blocks.join('\n\n') + (files.length ? '\n\n【添付】' + aiFilesText_(files) + '（この質問に付けたもの）' : '') +
      '\n\n【質問】\n' + (masker.mask(q) || '（文はなし。付けたファイルを見て、何が写っている・入っているかと、筋トレやラグビーにどう役立てるかを答えて）') +
      (redo.style ? '\n\n【答え方】' + AI_STYLE[redo.style] : '') + (needTitle ? '\n\n【会話の題がいる】' : '') });
    contents.push({ role: 'user', parts: cur });
    return { contents: contents, n: n };
  };
  const send = function (b) {
    const chars = aiSystem_().length + b.contents.reduce(function (n, x) { return n + x.parts.reduce(function (k, p) { return k + (p.text ? p.text.length : 0); }, 0); }, 0);
    prog.step({ k: 'send', n: chars, keys: keys, deep: redo.deep ? 1 : 0, files: files.length + b.n });
    return aiCall_(key, b.contents, prog, { deep: !!redo.deep, files: files.length + b.n > 0, stopped: stopped });
  };
  const t0 = Date.now(), first = build(true);
  let out = null;
  try { out = send(first); } catch (e) {
    if (!(e && e.code === 'ai_bad' && first.n)) throw e;
    prog.step({ k: 'refile' }); // 前のやりとりのファイルが読めなくなっていた：外してもう一度（2.32.0-t17：前は、その会話の続きがずっと聞けなくなっていた）
    out = send(build(false));
  }
  const pa = out.pa;
  if (pa.act.rec && pa.act.rec.type === 'body' && !staff) delete pa.act.rec; // 体重をまとめて入れるのは幹部だけ（2.32.0-t11）
  prog.step({ k: 'answer', n: pa.answer.length, m: out.model });
  if (stopped()) throw err_('ai_stopped', '止めました。');
  // 最初の質問を直したとき：本人が変えた題はそのまま（2.32.0-t17）。AIが題を付けなければ前の題
  const old0 = needTitle && redo.drop.length ? redo.drop[0] : null, own = !!(old0 && old0.titleBy);
  let ans = masker.unmask(pa.answer);
  if (ans.length > AI_A_MAX) ans = ans.slice(0, AI_A_MAX) + '\n\n（長いので、ここまでにしました）';
  const row = { id: newId_('a'), memberId: me.id, threadId: th, at: now_(), day: today, kind: keys.join('+'), ref: names.join('・').slice(0, 200), q: q,
    a: ans, model: out.model, note: out.note, ms: String(Date.now() - t0),
    title: needTitle ? (own ? old0.title : masker.unmask(pa.title) || (old0 && old0.title) || '').slice(0, 30) : '', titleBy: own ? old0.titleBy : '',
    next: pa.next.map(function (x) { return masker.unmask(x); }).join('\n'), style: redo.style, deletedAt: '',
    think: redo.deep ? 'high' : 'medium', files: files.length ? JSON.stringify(files.map(function (f) { return { id: f.id, uri: f.uri, m: f.m, k: f.k, s: f.s, n: f.n, at: f.at }; })) : '',
    act: aiActOut_(pa.act, masker, function () { return names.concat(aiMyExNames_(me.id)); }), flow: out.flow };
  // 保存（名簿は読み直さない・ほかの人の作り置きは捨てない）。混み合っていて保存できなくても、できた答えは返す（nosave：履歴には残っていない。2.32.0-t17）
  // 2.32.0-t20（精査 12/22 の 3・8・18番）：書く直前に、ロックの中でもう一度確かめる。lost：残さなかったわけ
  //  stop＝答えができてから止めた（前の答えのまま）　moved＝置きかえる元の答えが、ほかの画面でもう置きかわった・消された　gone＝待っている間に、ほかの画面で会話が消された
  // 「書き始めた」の印（ai-save）を付けてから「止めたか」を見る。opAiStop_ は止めた印を付けてから、この印を見る。だから、ちょうど同時でも、どちらかが必ず気づく
  let saved = false, lost = '';
  try {
    withLock_(function () {
      const c = CacheService.getScriptCache(), mk = 'ai-save:' + redo.rid;
      if (redo.rid) c.put(mk, me.id, 900);
      try {
        if (stopped()) lost = 'stop';
        else if (redo.drop.length) lost = aiRowLive_(redo.drop[0]) ? '' : 'moved';
        else if (prev.length && !aiRowLive_(prev[prev.length - 1]) && !aiThreadRows_(th, me.id).length) lost = 'gone';
        if (lost) return;
        insert_('aiChats', [row]);
        SpreadsheetApp.flush(); // 本当に書けたかを、ここで確かめる（書けなければエラーになる）
        saved = true; // ここから先（前の答えを消す）で失敗しても、新しい答えは残っている
        const ids = redo.drop.map(function (r) { return r.id; });
        if (ids.length) aiWipe_(aiThreadRows_(th, me.id).filter(function (r) { return ids.indexOf(r.id) >= 0; })); // 置きかえた行：読み直してから（行の番号を確かにする）
      } finally { if (redo.rid && !saved) c.remove(mk); }
    }, { keepRoster: true, quiet: true });
  } catch (x) { console.error(x); }
  if (lost === 'stop') throw err_('ai_stopped', '止めました。');
  if (lost === 'moved') throw err_('not_found', 'その質問は、待っている間にほかの画面で消したか、もう新しい答えに置きかわっていました。');
  prog.step(saved ? { k: 'save' } : { k: 'save', ng: lost ? 2 : 1 });
  const item = aiWire_(row);
  if (!saved) { item.id = ''; item.nosave = lost ? 2 : 1; } // 2：会話がほかの画面で消されていたので、残していない
  const out2 = { ok: true, item: item, used: used + (saved ? 1 : 0), lim: lim, replaced: saved ? redo.drop.map(function (r) { return r.id; }) : [] };
  prog.done({ item: out2.item, used: out2.used, lim: out2.lim });
  out2.prog = prog.view();
  return out2;
}
/** 様子見（aiProgress）の速い道（2.32.0-t17）：キャッシュだけ読む。聞き始めたときのログインの印（ハッシュ）と同じなら、そのまま返す。ちがえば null（ふつうの道で、だれかを確かめる） */
function aiTk_(token) { return sha256Hex_('ai-prog|' + String(token)).slice(0, 32); }
function aiProgressFast_(req) {
  try {
    const rid = String(req.rid || '');
    if (!req.token || typeof req.token !== 'string' || !AI_RID.test(rid)) return null;
    const v = CacheService.getScriptCache().get('ai-prog:' + rid);
    if (!v) return { ok: true, p: null, now: Date.now() }; // まだ始まっていない（または1時間たった）
    const p = JSON.parse(v);
    if (!p.tk || p.tk !== aiTk_(req.token)) return null;
    delete p.who; delete p.tk;
    return { ok: true, p: p, now: Date.now() };
  } catch (x) { console.error(x); return null; }
}
/**
 * 作り直し・質問の直しを止める（2.32.0-t17）：答えができても置きかえない・残さない。次のモデルにも進まない（もう Google に頼んだ分は止められない）
 * late（2.32.0-t20：精査 12/22 の3番）：もう新しい答えを書いていた（止めるのが間に合わなかった）。書いている途中なら、書き終わるのを待ってから答える。画面は会話を読み直す
 */
function opAiStop_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']), rid = String(ctx.req.rid || '');
  if (!AI_RID.test(rid)) return { ok: true };
  const c = CacheService.getScriptCache(), saving = function () { return c.get('ai-save:' + rid) === me.id; };
  c.put('ai-stop:' + rid, me.id, 900);
  return { ok: true, late: saving() && withLock_(saving, { keepRoster: true, quiet: true }) };
}
/** 待っている間の段階（2.32.0-t5）：聞いた本人だけ読める。キャッシュを読むだけ（軽い） */
function opAiProgress_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const rid = String(ctx.req.rid || '');
  if (!AI_RID.test(rid)) return { ok: true, p: null };
  let p = null;
  try { p = JSON.parse(CacheService.getScriptCache().get('ai-prog:' + rid) || 'null'); } catch (x) { p = null; }
  if (!p || p.who !== me.id) return { ok: true, p: null };
  delete p.who; delete p.tk;
  return { ok: true, p: p, now: Date.now() }; // now：画面の時計と合わせるため（段階の t は p.at からのミリ秒）
}
/** 部全体の質問で並べる人：数える人（選手・動画の特例）で、在籍している人。部員の一覧と同じ順 */
function sortedPeople_() {
  return members_().filter(function (m) { return m.active && !m.gone && counted_(m); }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
}
function opAiChats_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const rows = rowsWhere_('aiChats', 'memberId', me.id).filter(function (r) { return !r.deletedAt; }).sort(function (a, b) { return aiByAt_(b, a); }).slice(0, 300);
  const conf = aiConf_();
  return { ok: true, items: rows.map(aiWire_), used: aiUsedToday_(me.id), lim: STAFF[me.perm] ? conf.staffPerDay : conf.perDay };
}
/** 2.32.0-t8：会話の題を変える（act rename）・会話を消す（act delete）。本人の会話だけ。消すと、質問と答えなどの中身もシートから消える（2.32.0-t17）。回数を数えるための行は残す（今日の回数はそのまま） */
function opAiThread_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const th = String(ctx.req.thread || ''), act = String(ctx.req.act || '');
  if (!/^t[0-9a-f]{10}$/.test(th) || (act !== 'rename' && act !== 'delete')) throw err_('not_found', 'その会話は見つかりませんでした。');
  const title = act === 'rename' ? text_(ctx.req.title, 30, '題', true).replace(/\n+/g, ' ') : '';
  return withLock_(function () {
    const rows = aiThreadRows_(th, me.id);
    if (!rows.length) throw err_('not_found', 'その会話は見つかりませんでした（もう消したかもしれません）。');
    if (act === 'rename') { rows[0].title = title; rows[0].titleBy = 'me'; update_('aiChats', rows[0]); return { ok: true, title: title }; }
    aiWipe_(rows);
    return { ok: true, n: rows.length };
  }, { keepRoster: true, quiet: true });
}
function opAiSettings_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const r = ctx.req, keyIn = String(r.key || '').trim();
  if (r.save) {
    if (keyIn && !/^[A-Za-z0-9_.\-]{20,200}$/.test(keyIn)) throw err_('bad_key', 'キーの形が正しくありません。Google AI Studio で作ったキーをそのまま貼ってください。');
    const lim = function (v, label) { if (v === '' || v === null || v === undefined) return ''; const n = Number(v); if (!(n >= 1 && n <= 1000 && Math.floor(n) === n)) throw err_('bad_number', label + 'は1〜1000回（空なら無制限）で入れてください。'); return String(n); };
    const perDay = lim(r.perDay, '部員の1日の回数'), staffPerDay = lim(r.staffPerDay, '幹部の1日の回数');
    const hasFiles = Object.prototype.hasOwnProperty.call(r, 'files'); // 2.32.0-t9：ファイルを付けられるか（前の画面は送ってこないので、そのときは変えない）
    withLock_(function () {
      setSetting_('aiOn', r.on ? '1' : ''); setSetting_('aiPerDay', perDay); setSetting_('aiStaffPerDay', staffPerDay);
      if (hasFiles) setSetting_('aiFiles', r.files ? '1' : '0');
      const p = PropertiesService.getScriptProperties();
      if (keyIn) p.setProperty('AI_KEY', keyIn);
      if (r.clearKey) p.deleteProperty('AI_KEY');
      if (REQ_) REQ_.props = null;
      log_(me, 'AIの設定', (r.on ? 'オン' : 'オフ') + '・1日の回数 部員' + (perDay || '無制限') + '・幹部' + (staffPerDay || '無制限') + (hasFiles ? '・ファイル' + (r.files ? '可' : '不可') : '') + (keyIn ? '・キーを登録（…' + keyIn.slice(-4) + '）' : '') + (r.clearKey ? '・キーを消した' : ''));
    });
  }
  const conf = aiConf_(), k = prop_('AI_KEY') || '';
  return { ok: true, ai: { on: conf.on, perDay: conf.perDay, staffPerDay: conf.staffPerDay, files: conf.files, keySet: !!k, keyTail: k ? k.slice(-4) : '' } };
}
/** 使った回数（管理者）：今日と7日間。人ごと・モデルごと。中身（質問と答え）は返さない */
function opAiUsage_(ctx) {
  requireRole_(ctx, ['admin']);
  const today = today_(), from = addDays_(today, -6), c = CacheService.getScriptCache();
  const rows = rowsMatch_('aiChats', 'day', function (v) { return v >= from; });
  const byDay = {}, byMember = {}, byModel = {};
  rows.forEach(function (r) {
    byDay[r.day] = (byDay[r.day] || 0) + 1;
    const x = byMember[r.memberId] || (byMember[r.memberId] = { today: 0, week: 0 });
    x.week++; if (r.day === today) { x.today++; byModel[r.model] = (byModel[r.model] || 0) + 1; }
  });
  const members = Object.keys(byMember).map(function (id) { const m = memberById_(id); return { id: id, name: m ? m.name : id, today: byMember[id].today, week: byMember[id].week }; })
    .sort(function (a, b) { return b.today - a.today || b.week - a.week; });
  // 2.32.0-t17：モデルごとの、前回の結果（うまくいったときも）と、いま飛ばしているか
  const marks = c.getAll([].concat(AI_MODELS.map(function (k) { return 'ai-last:' + k; }), AI_MODELS.map(function (k) { return 'ai-skip:' + k; }))) || {};
  const models = AI_MODELS.map(function (k) {
    let last = null;
    try { last = JSON.parse(marks['ai-last:' + k] || 'null'); } catch (x) { last = null; }
    return { model: k, name: AI_MODEL_NAMES[k], last: last, skip: aiSkipOf_(marks['ai-skip:' + k]) };
  });
  return { ok: true, today: today, byDay: byDay, members: members, byModel: byModel, models: models, hint: AI_FREE_HINT, reset: aiResetText_() };
}

function opClientError_(ctx) {
  const req = ctx.req;
  const msg = String(req.message || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 300);
  if (!msg) return { ok: true, logged: false };
  const device = /^[0-9a-f]{16,40}$/.test(String(req.device || '')) ? String(req.device) : 'unknown';
  const cache = CacheService.getScriptCache();
  const day = today_();
  // ログインしていない画面（ログイン・登録の画面）のエラーは、部全体で1日30行まで。だれでも送れるので、操作履歴が埋もれないように（E-015）
  const anon = !ctx.me;
  const kd = 'cerr:d:' + device + ':' + day, ka = (anon ? 'cerr:anon:' : 'cerr:all:') + day, km = 'cerr:m:' + sha256Hex_(msg + '|' + String(req.src || '')).slice(0, 24) + ':' + day;
  const nd = parseInt(cache.get(kd) || '0', 10), na = parseInt(cache.get(ka) || '0', 10);
  if (nd >= 20 || na >= (anon ? 30 : 200) || cache.get(km)) return { ok: true, logged: false };
  cache.put(kd, String(nd + 1), 86400); cache.put(ka, String(na + 1), 86400); cache.put(km, '1', 86400);
  const where = String(req.src || '').replace(/^.*\//, '').slice(0, 40) + (req.line ? ':' + parseInt(req.line, 10) : '');
  const detail = 'v' + String(req.version || '?').slice(0, 12) + ' ' + String(req.page || '').slice(0, 30) + '｜' + msg + (where ? '（' + where + '）' : '') +
    '｜' + deviceLabel_(req.ua);
  return withLock_(function () {
    insert_('logs', [{ at: now_(), actorId: ctx.me ? ctx.me.id : '', actorName: ctx.me ? ctx.me.name : '（ログイン前の画面）', role: ctx.me ? ENC.perm[ctx.me.perm] || '' : '', action: '画面のエラー', detail: detail.slice(0, 500) }]);
    return { ok: true, logged: true };
  });
}

// ---------------------------------------------------------------------------
// 速さの記録（2.34.0）：本物のスマホで、アプリを開いてから「中身が見えるまで」「最新の情報が届くまで」に何秒かかったか。1台から1日1回だけ届く
//   残すのは、日付・版・機種の種類（iPhone・Android・パソコン）・時間の区切りごとの件数だけ。ログインの印も端末の印も受け取らないので、だれの記録かはわからない
//   スクリプトのプロパティ PERF_（週の月曜）に、{ '12-24|2.34.0|i': '見えるまでの件数/届くまでの件数' } の形で12週間ぶん
// ---------------------------------------------------------------------------
const PERF_SEC = [0.5, 1, 1.5, 2, 3, 5, 8]; // 区切り（秒）。画面（90-boot.js）と同じ。区切りより短ければその番号、いちばん後ろは8秒以上
const PERF_DAY_MAX = 300, PERF_KEEP_WEEKS = 12;
function opPerf_(req) {
  const n = PERF_SEC.length + 1, v = String(req.v || ''), k = String(req.k || '');
  const num = function (x) { return typeof x === 'number' && x >= 0 && x < n && Math.floor(x) === x; };
  if (!/^\d{1,2}\.\d{1,3}\.\d{1,3}(-t\d{1,3})?$/.test(v) || !/^[iap]$/.test(k) || !num(req.s) || !num(req.f)) return { ok: true, saved: false };
  const c = CacheService.getScriptCache(), today = today_(), ck = 'perf:' + today, used = parseInt(c.get(ck) || '0', 10);
  if (used >= PERF_DAY_MAX) return { ok: true, saved: false }; // だれでも送れるので、1日の数を決めておく。ここは、すぐ断るための目安（キャッシュは6時間で消える）。正しい数は、下で残してある分から数える
  c.put(ck, String(used + 1), 21600);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return { ok: true, saved: false }; // だれかの保存と重なった：数えなくてよい（保存を待たせない）
  try {
    const p = PropertiesService.getScriptProperties(), key = 'PERF_' + weekStartOf_(today), id = today.slice(5) + '|' + v + '|' + k;
    let w = {}, isNew = false;
    try { const cur = p.getProperty(key); isNew = !cur; w = JSON.parse(cur || '{}'); } catch (x) { w = {}; }
    const done = Object.keys(w).filter(function (x) { return x.indexOf(today.slice(5) + '|') === 0; }).reduce(function (sum, x) { return perfCounts_(w[x])[0].reduce(function (a, b) { return a + b; }, sum); }, 0);
    if (done >= PERF_DAY_MAX) return { ok: true, saved: false };
    const cnt = perfCounts_(w[id]);
    cnt[0][req.s]++; cnt[1][req.f]++;
    w[id] = cnt[0].join(',') + '/' + cnt[1].join(',');
    const s = JSON.stringify(w);
    if (s.length > 8500) return { ok: true, saved: false }; // プロパティ1つは9KBまで
    p.setProperty(key, s);
    if (isNew) { const cut = 'PERF_' + addDays_(weekStartOf_(today), -7 * PERF_KEEP_WEEKS); p.getKeys().forEach(function (x) { if (/^PERF_\d/.test(x) && x < cut) p.deleteProperty(x); }); }
    return { ok: true, saved: true };
  } finally { lock.releaseLock(); }
}
function perfCounts_(s) {
  const n = PERF_SEC.length + 1;
  return [0, 1].map(function (i) { const a = String(s || '').split('/')[i], l = (a || '').split(',').map(Number); const o = []; for (let j = 0; j < n; j++) o.push(l[j] > 0 ? l[j] : 0); return o; });
}
/** 管理者：版と機種の種類ごとの件数（新しい版から） */
function opPerfStats_(ctx) {
  requireRole_(ctx, ['admin']);
  const all = propsAll_(), by = {};
  Object.keys(all).forEach(function (key) {
    if (!/^PERF_\d/.test(key)) return;
    let w = {};
    try { w = JSON.parse(all[key]); } catch (x) { return; }
    const ws = key.slice(5);
    Object.keys(w).forEach(function (id) {
      const a = id.split('|'), g = a[1] + '|' + a[2], cnt = perfCounts_(w[id]);
      let d = ws.slice(0, 4) + '-' + a[0]; if (d < ws) d = (+ws.slice(0, 4) + 1) + '-' + a[0]; // 年をまたぐ週
      const r = by[g] || (by[g] = { v: a[1], k: a[2], from: d, to: d, s: perfCounts_('')[0], f: perfCounts_('')[1] });
      if (d < r.from) r.from = d; if (d > r.to) r.to = d;
      cnt[0].forEach(function (x, i) { r.s[i] += x; }); cnt[1].forEach(function (x, i) { r.f[i] += x; });
    });
  });
  const rows = Object.keys(by).map(function (g) { return by[g]; });
  rows.sort(function (a, b) { return a.v === b.v ? (a.k < b.k ? -1 : 1) : KLogic.newerVersion(a.v, b.v) ? -1 : 1; });
  return { ok: true, sec: PERF_SEC, rows: rows.slice(0, 30) };
}

// ---------------------------------------------------------------------------
// 要望・不具合を送る（v2.9。だれでも。1人（ログインしていなければ1端末）1日10件・部全体で40件まで）。管理者は一覧で見て「対応済み」にする
// ---------------------------------------------------------------------------
function feedbackWire_(f) {
  const m = f.fromId ? memberById_(f.fromId) : null;
  const g = !m && f.fromId ? table_('guests').rows.filter(function (x) { return x.id === f.fromId; })[0] : null; // 見るだけの人（A-021）
  return { id: f.id, kind: f.kind, text: f.text, from: m ? m.name : g ? g.name + '（見るだけ）' : '', page: f.page, version: f.version, at: f.at, done: !!f.doneAt, doneAt: f.doneAt };
}
function opFeedback_(ctx) {
  requireView_(ctx);
  const req = ctx.req;
  const kind = ['idea', 'bug', 'other'].indexOf(req.kind) >= 0 ? req.kind : 'other';
  const text = text_(req.text, 1000, '内容', true);
  const device = String(req.device || '');
  if (!/^[0-9a-f]{16,40}$/.test(device)) throw err_('bad_device', 'この端末からは送れません。画面を開き直してください。');
  const fromId = ctx.me ? ctx.me.id : String(req.from || '');
  // 見るだけの人（監督・コーチ・OB など）は名簿の部員ではないので、見るだけの人の名前で受け付ける（A-021）
  const who = fromId ? (memberById_(fromId) || (ctx.me && ctx.me.perm === 'guest' ? guestById_(fromId) : null)) : null;
  if (fromId && !who) throw err_('not_found', '送る人が見つかりません。');
  const cache = CacheService.getScriptCache();
  const dk = dayKeys_('fb', ctx, device), ck = dk.one;
  const n = parseInt(cache.get(ck) || '0', 10), na = parseInt(cache.get(dk.all) || '0', 10);
  if (n >= FEEDBACK_DAY_MAX || na >= FEEDBACK_ALL_DAY_MAX) throw err_('too_many', '今日はもう送れません。また明日どうぞ。');
  const row = { id: newId_('f'), kind: kind, text: text, fromId: fromId, page: String(req.page || '').slice(0, 30), version: String(req.version || '').slice(0, 12),
    device: device, at: now_(), doneBy: '', doneAt: '' };
  withLock_(function () { insert_('feedback', [row]); });
  cache.put(ck, String(n + 1), 86400); cache.put(dk.all, String(na + 1), 86400);
  try {
    const admins = {};
    activeAdmins_().forEach(function (a) { admins[a.id] = 1; });
    const m = fromId ? memberById_(fromId) : null;
    sendPush_(pushTargets_('pinreq').filter(function (r) { return admins[r.staffId]; }), function () {
      return { title: withEmoji_(pushEmoji_(m, '📮'), ENC.fbkind[kind] + 'が届きました'), body: (who ? who.name + ' さん：' : '') + text.slice(0, 80), url: './#feedback', tag: 'feedback' };
    });
  } catch (x) { console.error(x); }
  return { ok: true };
}
/** 自分が送った要望・不具合（2.33.0）：新しい順に30件。中身と、対応済みかどうかだけ（ほかの人の分は返さない） */
function opFeedbackMine_(ctx) {
  if (!ctx.me) throw err_('auth', 'ログインが必要です。');
  const id = ctx.me.id;
  const rows = table_('feedback').rows.filter(function (f) { return f.fromId === id; }).sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
  return { ok: true, items: rows.slice(0, 30).map(function (f) { return { id: f.id, kind: f.kind, text: f.text, at: f.at, done: !!f.doneAt, doneAt: f.doneAt || '' }; }) };
}
function opFeedbackList_(ctx) {
  requireRole_(ctx, ['admin']);
  const rows = table_('feedback').rows.slice().sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
  return { ok: true, feedback: rows.slice(0, 300).map(feedbackWire_), open: rows.filter(function (f) { return !f.doneAt; }).length };
}
function opFeedbackDone_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const f = table_('feedback').rows.filter(function (x) { return x.id === id; })[0];
    if (!f) throw err_('not_found', 'その要望は見つかりません。');
    if (ctx.req.done === false) { f.doneBy = ''; f.doneAt = ''; } else { f.doneBy = me.id; f.doneAt = now_(); }
    update_('feedback', f);
    return { ok: true, item: feedbackWire_(f), open: table_('feedback').rows.filter(function (x) { return !x.doneAt; }).length };
  });
}

// ---------------------------------------------------------------------------
// 目標体重（v2.9。幹部が入れる。数値はだれでも見られる）と、種目ごとの重さの目安（体重×倍率。管理者が決める）
// ---------------------------------------------------------------------------
function opSaveBodyGoal_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader']);
  const m = memberOrThrow_(String(ctx.req.memberId || ''));
  const w = bodyNum_(ctx.req.weight, 'weight');
  const date = w && ctx.req.date ? reqDate_(ctx.req.date, '期日') : '';
  return withLock_(function () {
    const s = peopleRow_(m);
    s.targetWeight = w; s.targetDate = date; s.updatedAt = now_();
    update_('people', s);
    log_(me, '目標体重を' + (w ? '設定' : '解除'), m.name + (w ? '：' + w + 'kg' + (date ? '（' + date + 'まで）' : '') : ''));
    return { ok: true, memberId: m.id, goalW: w ? Number(w) : null, goalD: date };
  });
}
// 重さの目安（2.29.0）：ベンチプレス・スクワット・デッドリフトは ExRx の基準（logic.js の exrxLevels）で出すので、ここで決めるのは「ほかの種目」の体重×倍率だけ。
// 2.28 までの既定（ベンチ×1.0・スクワット×1.5・デッド×1.8）はなくした。前に保存した3種目の倍率は使わない
function exrxKeys_() { const o = {}; KLogic.EXRX_LIFTS.forEach(function (n) { o[exKey_(n)] = 1; }); return o; }
function cleanLiftRatios_(v) {
  const list = Array.isArray(v) ? v : [];
  if (list.length > 12) throw err_('too_many', '種目は12個までです。');
  const seen = {}, canon = exCanonMap_(), ex = {};
  KLogic.EXRX_LIFTS.forEach(function (n) { ex[exCanon_(canon, n)] = n; });
  return list.map(function (x) {
    const name = text_(x && x.name, 20, '種目名', true);
    const exn = ex[exCanon_(canon, name)];
    if (exn) throw err_('exrx', exn + 'は ExRx の基準（基本・目標・上級）で出すので、ここには入れなくて大丈夫です。');
    const r = Number(String(x && x.ratio).replace(/[０-９．]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); }));
    if (!isFinite(r) || r < 0.1 || r > 5) throw err_('bad_number', name + 'の倍率は 0.1〜5 の数で入れてください。');
    if (seen[name]) throw err_('dup', '同じ種目が2つあります：' + name);
    seen[name] = 1;
    return { name: name, ratio: Math.round(r * 100) / 100 };
  });
}
function liftRatios_() {
  const v = setting_('liftRatios');
  let a = [];
  if (v) { try { a = JSON.parse(v); } catch (x) { a = []; } }
  const ex = exrxKeys_();
  return (Array.isArray(a) ? a : []).filter(function (x) { return x && x.name && !ex[exKey_(x.name)]; });
}

// ---------------------------------------------------------------------------
// スプレッドシートのメニュー（持ち主が最初に使う）
// ---------------------------------------------------------------------------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('筋トレ管理')
    .addItem('初期設定（シートを用意する）', 'setup')
    .addItem('管理者を登録／暗証番号を出し直す', 'menuRegisterAdmin')
    .addSeparator()
    .addItem('いますぐバックアップを取る', 'menuBackupNow')
    .addItem('バックアップから戻す…', 'menuRestoreBackup')
    .addToUi();
}

/** シートと見出しを用意し、v1 のデータを共通名簿へ移す。何度実行してもよい */
function setup() {
  REQ_ = { tables: {}, ss: null, roster: null };
  try {
    withLock_(function () {
      prepareSheets_();
      migrateV1_();
      PropertiesService.getScriptProperties().setProperty('SCHEMA', SCHEMA_VERSION);
    });
    syncRoster_();
  } finally {
    REQ_ = null;
  }
  try { SpreadsheetApp.getActiveSpreadsheet().toast('準備ができました。', '筋トレ管理', 5); } catch (x) { /* noop */ }
  return 'ok';
}

/** 管理者を登録する。名簿にいる名前なら、その人を管理者にして暗証番号を出し直す */
function menuRegisterAdmin() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('管理者を登録', '管理者にする人の名前を入力してください（部員名簿にいる名前）。\n登録済みの名前なら、暗証番号を出し直します。', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const name = String(res.getResponseText() || '').trim();
  if (!name) { ui.alert('名前が空です。'); return; }
  const pin = registerAdmin_(name);
  ui.alert('管理者：' + name + '\n最初の暗証番号：' + pin + '\n\n' + (setlogOn_() ? 'アプリを開き、ログインの画面で自分の名前を選んでこの番号を入れると、新しい暗証番号を決める画面になります。' : 'アプリの「設定」→「ログイン」で入力すると、新しい暗証番号を決める画面になります。') + '\nこの番号はここにしか表示されません。');
}
function registerAdmin_(name) {
  REQ_ = { tables: {}, ss: null, roster: null };
  try {
    ensureSchema_();
    return withLock_(function () {
      let m = members_().filter(function (x) { return !x.gone && x.active && nameKey_(x.name) === nameKey_(name); })[0];
      const now = now_();
      if (!m) {
        const r = rosterAdd_([{ name: name, role: '部員' }]);
        REQ_.roster = null; REQ_.members = null;
        m = memberById_((r.added[0] || {}).id || (r.skipped[0] || {}).id);
        if (!m) throw new Error('名簿に追加できませんでした。');
      }
      applyAppFields_(m, { perm: 'admin' }, null, now);
      const pin = issuePin_(m);
      insert_('logs', [logRow_(null, '管理者を登録（スプレッドシートから）', m.name)]);
      return pin;
    });
  } finally {
    REQ_ = null;
  }
}

// ---------------------------------------------------------------------------
// 種目の動画（主将・副主将・管理者が登録。みんなが見られる）
// ---------------------------------------------------------------------------
function exercisesWire_() {
  return table_('exercises').rows.filter(function (x) { return !x.deletedAt; })
    .map(function (x) { return { id: x.id, name: x.name, aliases: x.aliases ? x.aliases.split('、') : [], video: x.video, parts: x.parts ? x.parts.split(',') : [], points: x.points || '', gear: x.gear ? x.gear.split(',') : [] }; })
    .sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
}
/** 名前の比べ方：全角半角・大文字小文字・空白の違いを無視 */
function exKey_(s) { return String(s || '').replace(/[①-⑳]/g, function (c) { return '#' + (c.charCodeAt(0) - 0x245F); }).normalize('NFKC').toLowerCase().replace(/\s+/g, ''); }
function opSaveExercise_(ctx) {
  const me = requireRole_(ctx, ['admin', 'leader']);
  const src = ctx.req.exercise || {};
  const name = text_(src.name, 40, '種目名', true).replace(/\s+/g, ' ');
  const aliases = String(src.aliases == null ? '' : src.aliases).split(/[、,，\n]/).map(function (a) { return a.replace(/\s+/g, ' ').trim().slice(0, 40); })
    .filter(function (a, i, arr) { return a && exKey_(a) !== exKey_(name) && arr.map(exKey_).indexOf(exKey_(a)) === i; }).slice(0, 10);
  const video = url_(src.video, '動画リンク'); // 2.29.0：動画なしでも登録できる（名前・部位・別の書き方だけ先に。動画はあとで足せる）
  const parts = EX_PARTS.filter(function (p) { return Array.isArray(src.parts) && src.parts.indexOf(p) >= 0; });
  const points = text_(src.points, 400, 'ポイント', false);
  const gear = gearOf_(src.gear);
  return withLock_(function () {
    const now = now_();
    const rows = table_('exercises').rows.filter(function (x) { return !x.deletedAt && x.id !== String(src.id || ''); });
    const used = {};
    rows.forEach(function (x) { used[exKey_(x.name)] = x.name; (x.aliases ? x.aliases.split('、') : []).forEach(function (a) { used[exKey_(a)] = x.name; }); });
    [name].concat(aliases).forEach(function (n) { if (used[exKey_(n)]) throw err_('dup_exercise', '「' + n + '」は「' + used[exKey_(n)] + '」で登録済みです。'); });
    let x;
    if (src.id) {
      x = table_('exercises').rows.filter(function (r) { return r.id === String(src.id) && !r.deletedAt; })[0];
      if (!x) throw err_('not_found', 'その種目は見つかりません。');
      Object.assign(x, { name: name, aliases: aliases.join('、'), video: video, parts: parts.join(','), points: points, gear: gear.join(','), updatedBy: me.id, updatedAt: now });
      update_('exercises', x);
      log_(me, '部の種目を編集', name);
    } else {
      x = { id: newId_('x'), name: name, aliases: aliases.join('、'), video: video, parts: parts.join(','), points: points, gear: gear.join(','), createdBy: me.id, createdAt: now, updatedBy: '', updatedAt: '', deletedBy: '', deletedAt: '' };
      insert_('exercises', [x]);
      log_(me, '部の種目を登録', name);
    }
    return { ok: true, exercises: exercisesWire_() };
  });
}
function opDeleteExercise_(ctx) {
  const me = requireRole_(ctx, ['admin', 'leader']);
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const x = table_('exercises').rows.filter(function (r) { return r.id === id && !r.deletedAt; })[0];
    if (!x) throw err_('not_found', 'その種目は見つかりません。');
    Object.assign(x, { deletedBy: me.id, deletedAt: now_() });
    update_('exercises', x);
    log_(me, '部の種目を削除', x.name);
    return { ok: true, exercises: exercisesWire_() };
  });
}
/** まとめて登録（SAVAS「筋トレ辞典」の動画などから選んだもの）。登録済みの名前・別の書き方と重なるものは飛ばす */
function opImportExercises_(ctx) {
  const me = requireRole_(ctx, ['admin', 'leader']);
  const list = Array.isArray(ctx.req.items) ? ctx.req.items : [];
  if (!list.length) throw err_('empty', '登録する種目を選んでください。');
  if (list.length > 400) throw err_('too_many', '一度に登録できるのは400件までです。');
  return withLock_(function () {
    const now = now_(), used = {}, rows = [];
    table_('exercises').rows.filter(function (x) { return !x.deletedAt; }).forEach(function (x) {
      used[exKey_(x.name)] = 1; (x.aliases ? x.aliases.split('、') : []).forEach(function (a) { used[exKey_(a)] = 1; });
    });
    let skipped = 0;
    list.forEach(function (src) {
      let name, video;
      try { name = text_(src && src.name, 40, '種目名', true).replace(/\s+/g, ' '); video = url_(src.video, '動画リンク'); } catch (e) { skipped++; return; }
      if (!video || used[exKey_(name)]) { skipped++; return; }
      const aliases = (Array.isArray(src.aliases) ? src.aliases : []).map(function (a) { return String(a).replace(/\s+/g, ' ').trim().slice(0, 40); })
        .filter(function (a) { return a && !used[exKey_(a)] && exKey_(a) !== exKey_(name); }).slice(0, 10);
      const parts = EX_PARTS.filter(function (p) { return Array.isArray(src.parts) && src.parts.indexOf(p) >= 0; });
      used[exKey_(name)] = 1; aliases.forEach(function (a) { used[exKey_(a)] = 1; });
      let points = '';
      try { points = text_(src.points, 400, 'ポイント', false); } catch (e) { points = ''; }
      rows.push({ id: newId_('x'), name: name, aliases: aliases.join('、'), video: video, parts: parts.join(','), points: points, gear: gearOf_(src.gear).join(','), createdBy: me.id, createdAt: now, updatedBy: '', updatedAt: '', deletedBy: '', deletedAt: '' });
    });
    if (rows.length) { insert_('exercises', rows); log_(me, '部の種目をまとめて登録', rows.length + '件' + (skipped ? '（' + skipped + '件は登録済みなどで飛ばした）' : '')); }
    return { ok: true, added: rows.length, skipped: skipped, exercises: exercisesWire_() };
  });
}

// ---------------------------------------------------------------------------
// setlog（v3・テスト環境だけ）：部員全員のログイン、アプリの中で撮る3秒の動画、自動の「実施した」
//   スクリプトのプロパティ SETLOG=1 のときだけ動く。本番（SETLOG なし）は今までどおり
// ---------------------------------------------------------------------------
const LONG_SESSION_DAYS = 180;       // 開くたびに、この日数だけのばす
const CLIP_KEEP_DAYS = 90;           // 動画は3か月で消す（ドライブは選手30人・週3回で約0.5〜0.8GB）
const CLIP_MAX_BYTES = 2 * 1024 * 1024;
const CLIP_LATE_HOURS = 24;          // 撮ってから24時間以内に届いたものだけ
const CLIP_MIMES = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const LOGIN_FREE = { perf: 1, ping: 1, state: 1, login: 1, register: 1, logout: 1, pinRequest: 1, clientError: 1, pushInbox: 1, pushMove: 1, pushUnregister: 1 };

function setlogOn_() {
  if (REQ_ && REQ_.setlogOn != null) return REQ_.setlogOn; // 1回の実行で何度も聞くので覚えておく
  const v = (REQ_ ? prop_('SETLOG') : PropertiesService.getScriptProperties().getProperty('SETLOG')) === '1';
  if (REQ_) REQ_.setlogOn = v;
  return v;
}
function isTestEnv_() { return (REQ_ ? prop_('ENV') : PropertiesService.getScriptProperties().getProperty('ENV')) === 'test'; }
function noRosterWriteInTest_() {
  if (isTestEnv_()) throw err_('test_env', 'テスト環境では部員名簿（会計アプリ）は変えられません。');
}
function sessionDays_() { return setlogOn_() ? LONG_SESSION_DAYS : SESSION_DAYS; }
/** 開くたびに期限をのばす（1日に1回だけ書く。作り置きの印は使わない）
 *  覚えておいた行の番号は、ほかの実行がログインの行を消す（ログアウトなど）とずれ、別の人の行に書いてしまう（F-002）。
 *  短いロックの中で、トークンの印で行を探し直してから書く。ロックがすぐ取れないときは、次に開いたときにのばす */
function extendSession_(s) {
  const want = nowPlusMin_(LONG_SESSION_DAYS * 1440);
  if (s.expiresAt >= nowPlusMin_((LONG_SESSION_DAYS - 1) * 1440)) return;
  if (REQ_ && REQ_.lockDepth) return; // ロックの中からは呼ばない（念のため）
  const lock = LockService.getScriptLock();
  let got = false;
  try { got = lock.tryLock(3000); } catch (x) { got = false; }
  if (!got) return;
  try {
    SpreadsheetApp.flush(); // ほかの実行が消した・足した行を読めるように
    const t = table_('sessions'), sh = t.sheet, n = sh.getLastRow();
    if (n < 2) return;
    const hs = sh.getRange(2, t.col.tokenHash + 1, n - 1, 1).getValues();
    let row = 0;
    for (let i = 0; i < hs.length; i++) { if (String(hs[i][0]).trim() === s.tokenHash) { row = i + 2; break; } }
    if (!row) return; // もう消えていた（ログアウトなど）
    sh.getRange(row, t.col.expiresAt + 1).setValue(want);
    SpreadsheetApp.flush();
    touch_('sessions');
    s.expiresAt = want; s._r = row;
    bumpSesGen_();
  } catch (x) { console.error(x); } finally { lock.releaseLock(); }
}

// ---- ログインの画面に出す名前の一覧（ログインしていない人に返すのはこれだけ） ----
function loginList_(today) {
  const people = members_().filter(function (m) { return m.active && !m.gone && (!m.player || inRoster_(m, today) || STAFF[m.perm]); })
    .map(function (m) { return { id: m.id, name: m.name, grade: m.grade || '', group: m.group || '', staff: !!STAFF[m.perm], admin: m.perm === 'admin', reg: !!(m.set && m.set.pinHash) }; });
  const guests = table_('guests').rows.filter(function (g) { return !g.deletedAt; }).map(function (g) { return { id: g.id, name: g.name }; });
  return { ok: true, version: APP_VERSION, today: today, me: null, needLogin: true, people: people, guests: guests };
}

// ---- 部員が自分で登録する（名前を選んで暗証番号を決める） ----
function opRegister_(ctx) {
  if (!setlogOn_()) throw err_('forbidden', 'この操作はできません。');
  const id = String(ctx.req.memberId || '');
  const pin = String(ctx.req.pin == null ? '' : ctx.req.pin);
  checkPinFormat_(pin);
  const cache = CacheService.getScriptCache();
  const n = parseInt(cache.get('regCount') || '0', 10);
  if (n >= 60) throw err_('too_many', '登録が続いたため、しばらく登録できません。1時間ほど待ってください。');
  return withLock_(function () {
    const m = memberById_(id);
    if (!m || !m.active || m.gone) throw err_('not_found', 'その名前は見つかりません。');
    // マネージャー・主将・副主将も、選手と同じく自分で決める。管理者だけは、ほかの管理者が出した暗証番号で（いちばん強い権限なので）
    if (m.perm === 'admin') throw err_('staff', '管理者は、ほかの管理者からもらった暗証番号でログインしてください。');
    if (m.set && m.set.pinHash) throw err_('already', 'この名前はもう登録されています。自分で登録していなければ、管理者に「登録を消して」と伝えてください。');
    const s = peopleRow_(m);
    s.pinSalt = randomHex_().slice(0, 32);
    s.pinHash = pinHash_(s.pinSalt, pin);
    s.mustChange = '0'; s.failCount = '0'; s.lockUntil = ''; s.updatedAt = now_();
    update_('people', s);
    const token = randomHex_(), now = now_();
    insert_('sessions', [{ tokenHash: sha256Hex_(token), memberId: m.id, kind: 'staff', createdAt: now, expiresAt: nowPlusMin_(LONG_SESSION_DAYS * 1440), device: deviceLabel_(ctx.req.deviceName) }]);
    const me = meOf_(memberById_(m.id) || m);
    me.perm = m.perm;
    log_(me, '部員の登録', m.name + '（' + deviceLabel_(ctx.req.deviceName) + '）');
    newRegAdd_(m, deviceLabel_(ctx.req.deviceName));
    cache.put('regCount', String(n + 1), 3600);
    notifyAdmins_(withEmoji_(pushEmoji_(m, '👋'), STAFF[m.perm] ? '幹部の登録' : '部員の登録'), m.name + ' さん' + (STAFF[m.perm] ? '（' + ENC.perm[m.perm] + '）' : '') + 'が登録しました。本人が登録したのでなければ（なりすまし）、設定の「部員の登録」から消してください。', './#settings');
    return { ok: true, token: token, me: me };
  });
}
// ---- 新しい登録（E-001・E-002）：だれでも自分で登録できるので、管理者がホームで必ず気づけるようにする ----
// 通知をオフにしていても、管理者が「確認した」を押すまで、管理者のホームに出し続ける
const NEWREGS_KEY = 'NEWREGS', REGACK_KEY = 'REGACK', NEWREGS_MAX = 60;
function newRegsRead_() { try { const a = JSON.parse(prop_(NEWREGS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (x) { return []; } }
function newRegAdd_(m, device) {
  const list = newRegsRead_();
  const n = list.reduce(function (a, r) { return Math.max(a, +r.n || 0); }, 0) + 1; // 通し番号（同じ秒に何人登録しても区別できるように）
  const v = JSON.stringify(list.concat([{ n: n, id: m.id, at: now_(), dev: String(device || '').slice(0, 30) }]).slice(-NEWREGS_MAX));
  PropertiesService.getScriptProperties().setProperty(NEWREGS_KEY, v);
  if (REQ_ && REQ_.props) REQ_.props[NEWREGS_KEY] = v;
}
/** 管理者がまだ確認していない登録（いまも登録が残っている人だけ。同じ人は最後の1回） */
function newRegs_() {
  const ack = +(prop_(REGACK_KEY) || 0), last = {};
  newRegsRead_().forEach(function (r) { if (r && r.id && (+r.n || 0) > ack) last[r.id] = r; });
  return Object.keys(last).map(function (id) {
    const m = memberById_(id), r = last[id];
    return m && m.active && !m.gone && m.set && m.set.pinHash ? { n: +r.n, id: id, name: m.name, perm: m.perm, at: String(r.at), dev: String(r.dev || '') } : null;
  }).filter(Boolean).sort(function (a, b) { return a.n - b.n; });
}
/** 管理者：新しい登録を「確認した」。画面に出ていた最後の番号まで（見たあとに来た登録は残す） */
function opRegsAck_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const upto = String(ctx.req.upto == null ? '' : ctx.req.upto);
  if (!/^\d{1,9}$/.test(upto)) throw err_('bad_input', '確認する登録の番号が正しくありません。');
  return withLock_(function () {
    const max = newRegsRead_().reduce(function (a, r) { return Math.max(a, +r.n || 0); }, 0);
    const v = Math.min(+upto, max);
    if (v > +(prop_(REGACK_KEY) || 0)) {
      PropertiesService.getScriptProperties().setProperty(REGACK_KEY, String(v));
      if (REQ_ && REQ_.props) REQ_.props[REGACK_KEY] = String(v);
    }
    log_(me, '新しい登録を確認', '');
    return { ok: true, newRegs: newRegs_() };
  });
}
/** 管理者：部員の登録を消す（なりすましのとき）。本人はもう一度登録できる */
function opUnregister_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const id = String(ctx.req.memberId || '');
  return withLock_(function () {
    const m = memberById_(id);
    if (!m) throw err_('not_found', 'その部員は見つかりません。');
    if (m.perm === 'admin') throw err_('staff', '管理者の暗証番号は「暗証番号を発行」で出し直してください。');
    const s = peopleRow_(m);
    s.pinHash = ''; s.pinSalt = ''; s.mustChange = '0'; s.failCount = '0'; s.lockUntil = ''; s.updatedAt = now_();
    update_('people', s);
    killSessions_(m.id, '');
    dropPushOf_(m.id, '');
    log_(me, '部員の登録を消した', m.name);
    return { ok: true };
  });
}
function notifyAdmins_(title, body, url) {
  try {
    const admins = {};
    activeAdmins_().forEach(function (a) { admins[a.id] = 1; });
    const rows = pushTargets_('pinreq').filter(function (r) { return admins[r.staffId]; });
    sendPush_(rows, function () { return { title: title, body: body, url: url || './', tag: 'admin' }; });
  } catch (x) { console.error(x); }
}

// ---- 見るだけの人（部員名簿にいない人。管理者が作って、仮の暗証番号を渡す） ----
function isGuestId_(id) { return /^G\d{3,}$/.test(String(id || '')); }
function guestById_(id) { return table_('guests').rows.filter(function (g) { return g.id === id && !g.deletedAt && g.pinHash; })[0] || null; }
function guestMe_(g) { return { id: g.id, name: g.name, perm: 'guest', mustChange: g.mustChange === '1' }; }
function guestLogin_(ctx, id, pin) {
  return withLock_(function () {
    const g = table_('guests').rows.filter(function (x) { return x.id === id && !x.deletedAt; })[0];
    const bad = err_('login_failed', '暗証番号が違います。');
    if (!g || !g.pinHash) throw bad;
    const now = now_();
    if (g.lockUntil && g.lockUntil > now) throw err_('locked', '暗証番号を続けてまちがえたため、' + lockUntilLabel_(g.lockUntil) + ' までログインできません。');
    if (pinHash_(g.pinSalt, pin) !== g.pinHash) {
      const n = countBadPin_(g);
      update_('guests', g);
      log_(guestMe_(g), 'ログイン失敗', n + '回目（見るだけ）'); // 見るだけの人のまちがいも残す（E-008）
      loginFail_();
      throw loginBadPin_(n, g.lockUntil);
    }
    g.failCount = '0'; g.lockUntil = '';
    update_('guests', g);
    const token = randomHex_();
    insert_('sessions', [{ tokenHash: sha256Hex_(token), memberId: g.id, kind: 'staff', createdAt: now, expiresAt: nowPlusMin_(sessionDays_() * 1440), device: deviceLabel_(ctx.req.deviceName) }]);
    const me = guestMe_(g);
    log_(me, 'ログイン', '見るだけ');
    return { ok: true, token: token, me: me };
  });
}
function guestChangePin_(ctx, me) {
  const oldPin = String(ctx.req.oldPin == null ? '' : ctx.req.oldPin);
  const newPin = String(ctx.req.newPin == null ? '' : ctx.req.newPin);
  checkPinFormat_(newPin);
  if (oldPin === newPin) throw err_('bad_pin', '今と違う暗証番号にしてください。');
  return withLock_(function () {
    const g = guestById_(me.id);
    if (!g) throw err_('auth', 'ログインが必要です。');
    if (g.lockUntil && g.lockUntil > now_()) throw err_('locked', '暗証番号を続けてまちがえたため、' + lockUntilLabel_(g.lockUntil) + ' まで変更できません。');
    if (pinHash_(g.pinSalt, oldPin) !== g.pinHash) {
      const n = countBadPin_(g);
      update_('guests', g);
      log_(me, '暗証番号の変更に失敗', n + '回目（見るだけ）');
      loginFail_();
      throw err_('login_failed', '今の暗証番号が違います。');
    }
    g.failCount = '0'; g.lockUntil = '';
    g.pinSalt = randomHex_().slice(0, 32);
    g.pinHash = pinHash_(g.pinSalt, newPin);
    g.mustChange = '0';
    update_('guests', g);
    killSessions_(g.id, ctx.session.tokenHash);
    log_(me, '暗証番号を変更', '');
    return { ok: true, me: guestMe_(g) };
  });
}
function opGuestSave_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  if (!setlogOn_()) throw err_('forbidden', 'この操作はできません。');
  const name = text_(ctx.req.name, 30, '名前', true);
  const note = text_(ctx.req.note, 60, 'メモ', false);
  return withLock_(function () {
    const t = table_('guests');
    const id = String(ctx.req.id || '');
    if (id) {
      const g = t.rows.filter(function (x) { return x.id === id && !x.deletedAt; })[0];
      if (!g) throw err_('not_found', 'その人は見つかりません。');
      g.name = name; g.note = note;
      let pin = '';
      if (ctx.req.reissue) { pin = randomPin_(); g.pinSalt = randomHex_().slice(0, 32); g.pinHash = pinHash_(g.pinSalt, pin); g.mustChange = '1'; g.failCount = '0'; g.lockUntil = ''; killSessions_(g.id, ''); }
      update_('guests', g);
      log_(me, '見るだけの人を変更', name + (pin ? '（暗証番号を発行）' : ''));
      return { ok: true, guest: { id: g.id, name: g.name, note: g.note }, tempPin: pin };
    }
    let max = 0;
    t.rows.forEach(function (x) { const n = parseInt(String(x.id).slice(1), 10); if (n > max) max = n; });
    const pin = randomPin_();
    const salt = randomHex_().slice(0, 32);
    const g = { id: 'G' + ('000' + (max + 1)).slice(-3), name: name, note: note, pinHash: pinHash_(salt, pin), pinSalt: salt, mustChange: '1', failCount: '0', lockUntil: '', createdAt: now_(), createdBy: me.id, deletedAt: '' };
    insert_('guests', [g]);
    log_(me, '見るだけの人を追加', name);
    return { ok: true, guest: { id: g.id, name: g.name, note: g.note }, tempPin: pin };
  });
}
function opGuestDelete_(ctx) {
  const me = requireRole_(ctx, ['admin']);
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const g = table_('guests').rows.filter(function (x) { return x.id === id && !x.deletedAt; })[0];
    if (!g) throw err_('not_found', 'その人は見つかりません。');
    g.deletedAt = now_(); g.pinHash = ''; g.pinSalt = '';
    update_('guests', g);
    killSessions_(g.id, '');
    dropPushOf_(g.id, '');
    log_(me, '見るだけの人を削除', g.name);
    return { ok: true };
  });
}

// ---- 動画 ----
/** その日の「今日の数字」（10〜99。撮影画面と動画に入る） */
function clipCode_(date) {
  const props = PropertiesService.getScriptProperties();
  let sec = props.getProperty('CLIP_SECRET');
  if (!sec) { sec = randomHex_(); props.setProperty('CLIP_SECRET', sec); }
  return 10 + parseInt(sha256Hex_(sec + ':' + date).slice(0, 6), 16) % 90;
}
function clipWire_(c, me) {
  const staff = !!(me && STAFF[me.perm]);
  const flags = clipFlags_(c);
  return { id: c.id, m: c.memberId, d: c.date, at: c.recordedAt, st: c.status, gone: !!c.deletedAt, nv: !c.fileId && !c.deletedAt && !pendGet_(c.memberId, c.recordedAt) ? 1 : 0,
    nf: staff && !(me && me.id === c.memberId) ? flags.length : undefined, /* 審議の数：本人（幹部でも）には見せない */
    fb: staff && !(me && me.id === c.memberId) && flags.length ? flags.slice() : undefined, /* 審議を押した人（2.31.3）：幹部だけ。本人（幹部でも）には見せない */
    fw: staff && !(me && me.id === c.memberId) && flags.length ? clipFlagWhyOf_(c, flags) : undefined, /* 審議の理由（2.31.6）：幹部だけ。本人（幹部でも）には見せない */ mine: !!(me && flags.indexOf(me.id) >= 0), why: (staff || (me && me.id === c.memberId)) ? (c.reason || '') : '' };
}
/** 幹部の「確認」の一覧に入るか。審議だけの動画は、出した本人（主将など）の一覧には入れない（だれかが押したことが本人に伝わらないように） */
// 幹部も、自分の動画は「問題なし」「確認して実施した」「取り消す」ができない。確認の一覧にも出さない（E-005：免除の申し込みと同じく、ほかの幹部が判断）
const OWN_CLIP_MSG = '自分の動画は、ほかの幹部が確認します。';
const CLIP_CANCELED_MSG = 'この動画は、すでに取り消されています。';
const CLIP_GONE_MSG = 'この動画は3か月たって消えたので、確認や取り消しはできません（「実施した」を外すときは、記録の画面から外せます）。';
function clipInQueue_(c, me) {
  if (me && me.id === c.memberId) return false;
  if (c.status === 'pending') return true;
  return c.status === 'ok' && !c.checkedBy && clipFlags_(c).length > 0 && !(me && me.id === c.memberId);
}
function clipFlags_(c) { try { const a = JSON.parse(c.flags || '[]'); return Array.isArray(a) ? a : []; } catch (x) { return []; } }
/** 審議の理由（2.31.6）：{部員ID: 理由}。押した人が書いたときだけ入る（任意） */
function clipFlagWhy_(c) { try { const o = JSON.parse(c.flagWhy || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (x) { return {}; } }
/** state に足すもの：今日の数字、最近7日の動画（サムネイルなし）、幹部には確認が要る数。
 *  2.31.1：35日分 → 7日分（毎回読む量と端末にしまう量を減らす：F-002・ユーザーの決定）。それより前の日の一覧は、開いたときに clips で読む */
const STATE_CLIP_DAYS = 7; // 今日を入れて7日（画面の STATE_CLIP_DAYS と同じ）
const CLIP_DAY_MARK_DAYS = 35; // 「動画でついた記録」の印は、前と同じく35日分（記録の画面で、動画でついた記録を手で外せないように）
function clipState_(ctx, today) {
  const from = addDays_(today, -(STATE_CLIP_DAYS - 1)), markFrom = addDays_(today, -CLIP_DAY_MARK_DAYS);
  const me = ctx.me;
  const staff = !!(me && STAFF[me.perm]);
  const rows = table_('clips').rows;
  const list = rows.filter(function (c) { return shown_(c) && c.date >= from && (c.status !== 'canceled' || staff || (me && c.memberId === me.id)); });
  // 7日より前で、動画でついた「実施した」がある日（部員と日付だけ。記録の画面の鍵の印に使う。fromVideo_ と同じ条件）
  const marks = {};
  rows.forEach(function (c) { if (c.date >= markFrom && c.date < from && c.status === 'ok' && !c.deletedAt) marks[c.memberId + '|' + c.date] = 1; });
  const out = { loginAll: true, clipCode: clipCode_(today), clips: list.map(function (c) { return clipWire_(c, me); }), clipDays: Object.keys(marks) };
  if (me && me.perm === 'admin') {
    out.regs = {};
    members_().forEach(function (m) { if (m.set && m.set.pinHash && m.perm !== 'admin') out.regs[m.id] = 1; }); // 自分で登録する人（管理者以外）
    out.guests = table_('guests').rows.filter(function (g) { return !g.deletedAt; }).map(function (g) { return { id: g.id, name: g.name, note: g.note }; });
  }
  // 確認の一覧は、state にない古い確認待ち・審議も数える（動画が残っている3か月まで。以前は35日で一覧から消え、記録がずっとつかなかった：A-003）
  if (staff) out.clipQueue = clipQueueOf_(me, today).length;
  return out;
}
function clipQueueOf_(me, today) {
  const from = addDays_(today, -CLIP_KEEP_DAYS);
  return table_('clips').rows.filter(function (c) { return shown_(c) && !c.deletedAt && c.date >= from && clipInQueue_(c, me); });
}
/** 動画を受け取る：撮った日を自動で「実施した」にする（取り消された日に撮り直したものは確認待ち） */
/** 動画の出し方（2段階）
 *  1. clipStart：撮った時刻・今日の数字・サムネイルだけ送る → すぐ「実施した」（動画は「届くのを待っている」状態）
 *  2. clipUpload：動画を送る → 1の行に動画をつける
 *  24時間たっても動画が届かなければ、取り消して「実施した」も外す（expireClips_）。
 *  1をしないで2だけ送ってきたとき（古い画面）は、2で両方やる。 */
function clipCheck_(ctx, me) {
  if (!setlogOn_()) throw err_('forbidden', 'この操作はできません。');
  const m = memberById_(me.id);
  if (!m || !counted_(m)) throw err_('not_player', '動画を出せるのは選手だけです。');
  const mime = String(ctx.req.mime || '').split(';')[0].trim();
  if (!has_(CLIP_MIMES, mime)) throw err_('bad_type', 'この形式の動画は送れません。アプリの「撮る」で撮り直してください。');
  const at = String(ctx.req.recordedAt || '');
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(at)) throw err_('bad_time', '撮った時刻が正しくありません。スマホの時計を確かめてから撮り直してください。');
  if (at > nowPlusMin_(10)) throw err_('bad_time', 'スマホの時計がずれています。時刻を合わせてから撮り直してください。');
  if (at < nowPlusMin_(-CLIP_LATE_HOURS * 60)) throw err_('too_late', '撮ってから24時間以上たった動画は送れません。');
  const date = KLogic.dayOfAt(at); // 2.31.0：夜中0〜3時台に撮った動画は前の日の分
  if (Number(ctx.req.code) !== clipCode_(date)) throw err_('bad_code', 'アプリの中のカメラで撮った動画だけ送れます。');
  if (!inRoster_(m, date)) throw err_('not_in_roster', 'この日は記録の対象ではありません。');
  if (clipDayTaken_(me.id, date, at)) throw err_('too_many', md_(date) + 'の動画はもう出しています。動画は1日1本です。');
  return { m: m, mime: mime, at: at, date: date };
}
/** ロックの中で：その日に、ほかの動画（取り消されていないもの）の行がもうあるか（A-003・D-005） */
function clipDayDup_(rows, memberId, date, at) {
  return rows.some(function (c) { return c.memberId === memberId && c.date === date && c.recordedAt !== at && (c.status === 'ok' || c.status === 'pending'); });
}
/** 2.31.0：動画は1日1本（4時区切り）。その日に、ほかの動画（取り消されていないもの）をもう出しているか。
 *  同じ撮影時刻の動画（送り直し）は数えない。取り消された日は撮り直せる（確認待ちになる） */
function clipDayTaken_(memberId, date, at) {
  const pre = memberId + '|', ix = clipIndex_();
  const same = function (key, d) { const a = key.slice(pre.length); return a !== at && (d || KLogic.dayOfAt(a)) === date; };
  if (Object.keys(ix.r).some(function (key) { const e = ix.r[key]; return key.indexOf(pre) === 0 && (e[0] === 'ok' || e[0] === 'pending') && same(key, e[3]); })) return true;
  const cms = commitAll_();
  return Object.keys(cms).some(function (key) { return key.indexOf(pre) === 0 && cms[key].st !== 'canceled' && same(key, cms[key].d); });
}
function clipThumbArg_(ctx) {
  const thumb = String(ctx.req.thumb || '');
  if (thumb.length > 40000 || !/^[A-Za-z0-9+/=]*$/.test(thumb)) throw err_('bad_thumb', '動画の絵（サムネイル）を読み取れませんでした。撮り直してください。');
  return thumb;
}
/** 「送る」・下書きの確認に使う小さな索引（ここ2日分の動画の行だけ）。シートの動画の一覧を毎回読まずに済ませる。
 *  r：「部員ID|撮影時刻」→ [状態, 動画あり(1/0), 行の数, その日]、c：取り消しがある「部員ID|日付」。
 *  動画の行を書いたら、ロックの中で作り直す（withLock_）。キャッシュに無ければシートから作る */
function clipIndexBuild_() {
  const lim = addDays_(today_(), -2), r = {}, c = {};
  table_('clips').rows.forEach(function (x) {
    if (x.date < lim) return;
    const k = x.memberId + '|' + x.recordedAt, e = r[k];
    if (!e || (e[0] === 'draft' && x.status !== 'draft')) r[k] = [x.status, x.fileId ? 1 : 0, (e ? e[2] : 0) + 1, x.date];
    else e[2]++;
    if (x.status === 'canceled') c[x.memberId + '|' + x.date] = 1;
  });
  return { r: r, c: c };
}
function saveClipIndex_() {
  const idx = clipIndexBuild_();
  if (REQ_) REQ_.clipIdx = idx;
  CacheService.getScriptCache().put('k:clipidx', JSON.stringify(idx), 21600);
  return idx;
}
function clipIndex_() {
  if (REQ_ && REQ_.clipIdx) return REQ_.clipIdx;
  let idx = null;
  try { const hit = CacheService.getScriptCache().get('k:clipidx'); if (hit) idx = JSON.parse(hit); } catch (x) { /* 作り直す */ }
  if (!idx) { try { idx = saveClipIndex_(); } catch (x) { idx = clipIndexBuild_(); } }
  if (REQ_) REQ_.clipIdx = idx;
  return idx;
}
const clipRowsFor_ = function (memberId, at) { return table_('clips').rows.filter(function (c) { return c.memberId === memberId && c.recordedAt === at; }); };
/** 同じ人・同じ撮影時刻の行（ふつうは1つ）。下書きでない行を先に返す */
const findClip_ = function (memberId, at) {
  const l = clipRowsFor_(memberId, at);
  return l.filter(function (c) { return c.status !== 'draft'; })[0] || l[0] || null;
};
/** 下書きで届いた動画のメモ（スクリプトのプロパティ「CP:部員ID|撮影時刻」）。
 *  下書きは、ドライブに置いたらここに書いてすぐ返事をする（シートの書き込みと順番待ちをしない）。
 *  シートの行につけるのは、「送る」が来たとき、またはあとでまとめて（attachPendingMaybe_）。それまでも一覧・再生はこのメモを見る */
const PEND_PREFIX = 'CP:';
/** スクリプトのプロパティをまとめて読む（1回の実行で1回。ロックを取ったら読み直す） */
function propsAll_() {
  if (REQ_ && REQ_.props) return REQ_.props;
  const a = PropertiesService.getScriptProperties().getProperties();
  if (REQ_) REQ_.props = a;
  return a;
}
function pendAll_() {
  if (REQ_ && REQ_.pend) return REQ_.pend;
  const all = propsAll_(), out = {};
  Object.keys(all).forEach(function (k) { if (k.indexOf(PEND_PREFIX) === 0) { try { out[k.slice(PEND_PREFIX.length)] = JSON.parse(all[k]); } catch (x) { /* 壊れたメモは無視 */ } } });
  if (REQ_) REQ_.pend = out;
  return out;
}
function pendGet_(memberId, at) { return pendAll_()[memberId + '|' + at] || null; }
function pendSet_(memberId, at, v) {
  PropertiesService.getScriptProperties().setProperty(PEND_PREFIX + memberId + '|' + at, JSON.stringify(v));
  if (REQ_ && REQ_.pend) REQ_.pend[memberId + '|' + at] = v;
  if (REQ_ && REQ_.props) REQ_.props[PEND_PREFIX + memberId + '|' + at] = JSON.stringify(v);
}
function pendDel_(memberId, at) {
  PropertiesService.getScriptProperties().deleteProperty(PEND_PREFIX + memberId + '|' + at);
  if (REQ_ && REQ_.pend) delete REQ_.pend[memberId + '|' + at];
  if (REQ_ && REQ_.props) delete REQ_.props[PEND_PREFIX + memberId + '|' + at];
}
/** 「送る」のメモ（スクリプトのプロパティ「CS:部員ID|撮影時刻」、サムネイルは「CT:部員ID|撮影時刻#番号」に分けて）。
 *  「送る」は、ここに書いてすぐ返事をする（シートの書き込みと順番待ちをしない）。
 *  シートに書くのは、次に誰かがアプリを使ったとき（flushCommits_。読む前に必ず書くので、ほかの人の画面がずれることはない） */
const CMT_PREFIX = 'CS:', CTH_PREFIX = 'CT:', CTH_CHUNK = 8000;
function commitAll_() {
  if (REQ_ && REQ_.cmt) return REQ_.cmt;
  const all = propsAll_(), out = {};
  Object.keys(all).forEach(function (k) { if (k.indexOf(CMT_PREFIX) === 0) { try { out[k.slice(CMT_PREFIX.length)] = JSON.parse(all[k]); } catch (x) { /* 壊れたメモは無視 */ } } });
  if (REQ_) REQ_.cmt = out;
  return out;
}
function commitSet_(key, v, thumb) {
  const o = {};
  v.n = 0;
  for (let i = 0; i < thumb.length; i += CTH_CHUNK) { o[CTH_PREFIX + key + '#' + v.n] = thumb.slice(i, i + CTH_CHUNK); v.n++; }
  o[CMT_PREFIX + key] = JSON.stringify(v);
  PropertiesService.getScriptProperties().setProperties(o, false);
  if (REQ_ && REQ_.cmt) REQ_.cmt[key] = v;
}
function commitThumb_(key, n) {
  const p = PropertiesService.getScriptProperties();
  let s = '';
  for (let i = 0; i < (n || 0); i++) s += p.getProperty(CTH_PREFIX + key + '#' + i) || '';
  return s;
}
function commitDel_(key, n) {
  const p = PropertiesService.getScriptProperties();
  p.deleteProperty(CMT_PREFIX + key);
  for (let i = 0; i < (n || 0); i++) p.deleteProperty(CTH_PREFIX + key + '#' + i);
  if (REQ_ && REQ_.cmt) delete REQ_.cmt[key];
}
/** シートに書く前の「送る」を、画面に返す形にする */
function commitWire_(me, k, cm) {
  return { id: cm.id, m: me.id, d: k.date, at: k.at, st: cm.st, gone: false, nv: pendGet_(me.id, k.at) ? 0 : 1,
    nf: STAFF[me.perm] ? 0 : undefined, mine: false, why: '' };
}
/** 「送る」のメモをシートに書く（行を作る・「実施した」・下書きの動画をつける）。メモが無ければ何もしない */
function flushCommits_() {
  try {
    if (!Object.keys(commitAll_()).length) return 0;
    return withLock_(function () {
      const cms = commitAll_(), lim = nowPlusMin_(-CLIP_LATE_HOURS * 60 - 60);
      let n = 0;
      Object.keys(cms).forEach(function (key) {
        const i = key.indexOf('|'), mid = key.slice(0, i), at = key.slice(i + 1), cm = cms[key];
        try {
          const m = memberById_(mid);
          let c = healClip_(mid, at);
          if (m && !(c && c.status !== 'draft')) {
            clipAddRow_(m, { m: m, mime: cm.m, at: at, date: cm.d }, c ? '' : commitThumb_(key, cm.n), null, null, null, c && c.status === 'draft' ? c : null, cm.id);
            c = findClip_(mid, at);
          } else if (c) healDayRecord_(mid, c.date, 'メモの書き出し'); // 前の回で行だけ書けて、記録が書けなかったとき
          if (c) attachPend_(c);
          commitDel_(key, cm.n);
          n++;
        } catch (x) {
          console.error(x);
          if (cm.t < lim) commitDel_(key, cm.n); // ずっと書けないメモは捨てる
        }
      });
      return n;
    }, { keepRoster: true });
  } catch (x) { console.error(x); return 0; }
}
/** 行に動画が無く、メモにあればつける（ロックの中で呼ぶ）。つけたら true */
function attachPend_(c) {
  if (!c || c.fileId || c.status === 'draft') return false;
  const p = pendGet_(c.memberId, c.recordedAt);
  if (!p) return false;
  c.fileId = p.f; c.mime = p.m; c.size = String(p.s); c.uploadedAt = p.t;
  update_('clips', c);
  pendDel_(c.memberId, c.recordedAt);
  return true;
}
/** メモの動画をシートの行にまとめてつける。行が無いまま1時間たったメモ（撮ったけど出さなかった）は動画ごと消す。30秒に1回まで */
function attachPendingMaybe_() {
  try {
    const keys = Object.keys(pendAll_());
    if (!keys.length) return 0;
    if (cget_('k:pend')) return 0;
    cput_('k:pend', '1', 30);
    return withLock_(function () {
      const pend = pendAll_(), cms = commitAll_(), lim = nowPlusMin_(-60);
      let n = 0;
      Object.keys(pend).forEach(function (key) {
        const i = key.indexOf('|'), mid = key.slice(0, i), at = key.slice(i + 1), p = pend[key];
        const row = findClip_(mid, at);
        if (row && row.status !== 'draft' && !row.fileId) { attachPend_(row); n++; return; }
        if (row && row.fileId && row.fileId !== p.f) { try { DriveApp.getFileById(p.f).setTrashed(true); } catch (x) { /* noop */ } pendDel_(mid, at); return; }
        if (row && row.fileId === p.f) { pendDel_(mid, at); return; }
        if (!row && !cms[key] && p.t < lim) { try { DriveApp.getFileById(p.f).setTrashed(true); } catch (x) { /* noop */ } pendDel_(mid, at); }
      });
      return n;
    }, { keepRoster: true });
  } catch (x) { console.error(x); return 0; }
}
/** 同じ動画の行が2つできてしまったとき（「送る」と下書きがほぼ同時に着いたとき）に1つにまとめる。ロックの中で呼ぶ。
 *  下書きの動画を、出した行（「実施した」の行）につけて、下書きの行は消す（動画のファイルは残す） */
function healClip_(memberId, at) {
  const l = clipRowsFor_(memberId, at);
  const main = l.filter(function (c) { return c.status !== 'draft'; })[0];
  const drafts = l.filter(function (c) { return c.status === 'draft'; });
  if (!main || !drafts.length) return main || l[0] || null;
  const withFile = drafts.filter(function (d) { return d.fileId; })[0];
  if (withFile && !main.fileId) {
    main.fileId = withFile.fileId; main.mime = withFile.mime; main.size = withFile.size; main.uploadedAt = withFile.uploadedAt;
    update_('clips', main);
  }
  drafts.forEach(function (d) { if (d.fileId && d.fileId !== main.fileId) { try { DriveApp.getFileById(d.fileId).setTrashed(true); } catch (x) { /* noop */ } } });
  const ids = {};
  drafts.forEach(function (d) { ids[d.id] = 1; });
  removeMany_('clips', drafts);
  removeMany_('clipThumbs', table_('clipThumbs').rows.filter(function (t) { return ids[t.id]; }));
  return findClip_(memberId, at);
}
/** 出した行に動画が無いのに、下書きの行に動画がある（まとめる必要がある） */
const needHeal_ = function (memberId, at) {
  const l = clipRowsFor_(memberId, at);
  return l.some(function (c) { return c.status !== 'draft' && !c.fileId; }) && l.some(function (c) { return c.status === 'draft' && c.fileId; });
};
// ---- 「実施した」の動画があるのに、その日の記録が無いときに直す（A-015） ----
// 動画の行を書いたあと、記録を書く途中でシートが一時的にエラーになると、動画は「実施した」なのに記録が無いまま残る。
// 送り直し（again）・メモの書き出し・毎日の手入れで見つけて付け直す
const CLIP_SYS = { id: 'system', name: '自動', perm: 'admin' };
const CLIP_DUP_REASON = '同じ日にもう1本出ていたため（動画は1日1本）';
function dayNeedsRecord_(memberId, date) {
  if (!memberId || !date) return false;
  if (!table_('clips').rows.some(function (c) { return c.memberId === memberId && c.date === date && c.status === 'ok'; })) return false;
  return !table_('records').rows.some(function (r) { return r.memberId === memberId && r.date === date && r.status === 'done'; });
}
/** ロックの中で呼ぶ。付け直したら true。記録は本人が動画で付けた形（取り消せば外れる：A-001） */
function healDayRecord_(memberId, date, why) {
  if (!dayNeedsRecord_(memberId, date)) return false;
  const m = memberById_(memberId);
  try {
    const r = saveDay_({ id: memberId, name: m ? m.name : '', perm: 'admin' }, date, [{ memberId: memberId, done: true }]);
    if (r.saved + r.updated > 0) { log_(CLIP_SYS, '記録を直した', (m ? m.name : memberId) + ' ' + date + '（「実施した」の動画があるのに記録が無かった・' + why + '）'); return true; }
  } catch (x) { console.error(x); }
  return false;
}
/** 送り直し（again）の返事を返す前に、記録が無ければ付け直す */
function healAgain_(res, ctx) {
  try {
    const me = ctx && ctx.me, c = res && res.again && res.clip;
    if (!me || !c || !c.d || c.m !== me.id || !dayNeedsRecord_(me.id, c.d)) return res;
    const run = function () { return healDayRecord_(me.id, c.d, '送り直し'); };
    const fixed = REQ_ && REQ_.lockDepth ? run() : withLock_(run, { keepRoster: true });
    if (fixed) { res.records = recordsWire_(c.d, c.d); res.recorded = true; }
  } catch (x) { console.error(x); } // 直せなくても、送り直しの返事はそのまま返す
  return res;
}
/** 毎日の手入れ：直近14日で「実施した」の動画があって記録が無い日を直す */
function healRecentRecords_() {
  const from = addDays_(today_(), -14), seen = {};
  const need = table_('clips').rows.filter(function (c) {
    const k = c.memberId + '|' + c.date;
    if (c.status !== 'ok' || c.date < from || seen[k]) return false;
    seen[k] = 1;
    return dayNeedsRecord_(c.memberId, c.date);
  });
  if (!need.length) return 0;
  return withLock_(function () {
    let n = 0;
    need.forEach(function (c) { if (healDayRecord_(c.memberId, c.date, '毎日の手入れ')) n++; });
    return n;
  }, { keepRoster: true });
}
/** 行を足して「実施した」にする（ロックの中で呼ぶ）。file が無ければ動画待ち */
function clipAddRow_(me, k, thumb, file, bytes, T, draft, presetId) {
  let tt = Date.now(); const lap = function (key) { if (!T) return; const n = Date.now(); T[key] = (T[key] || 0) + n - tt; tt = n; };
  const t = table_('clips');
  lap('read');
  const canceledDay = t.rows.some(function (c) { return c.memberId === me.id && c.date === k.date && c.status === 'canceled'; });
  // 動画は1日1本（2.31.0）。clipDayTaken_ はロックの外で確かめるので、ほぼ同時に2本届くと両方通ることがある（A-003・D-005）。
  // ロックの中のここで確かめ直し、その日にほかの動画（取り消されていないもの）がもうあれば、この動画は「取り消し」にして記録には数えない
  const dupDay = clipDayDup_(t.rows, me.id, k.date, k.at);
  const now = now_();
  let c = draft || null;
  if (dupDay) {
    if (c) { c.status = 'canceled'; c.canceledBy = 'system'; c.canceledAt = now; c.reason = CLIP_DUP_REASON; update_('clips', c); }
    else {
      c = { id: presetId || ('C' + Utilities.getUuid().replace(/-/g, '').slice(0, 12)), memberId: me.id, date: k.date, recordedAt: k.at, uploadedAt: file ? now : '', fileId: file ? file.getId() : '',
        mime: k.mime, size: bytes ? String(bytes.length) : '', code: String(clipCode_(k.date)), status: 'canceled', flags: '[]', canceledBy: 'system', canceledAt: now, reason: CLIP_DUP_REASON, checkedBy: '', deletedAt: '' };
      insert_('clips', [c]);
    }
    log_(CLIP_SYS, '2本目の動画を取り消した', k.m.name + ' ' + k.date + '（動画は1日1本）');
    return { ok: true, clip: clipWire_(c, me), recorded: false, pending: false, dup: true, records: recordsWire_(k.date, k.date) };
  }
  if (c) {
    // 下書き（撮ってすぐ送っておいた動画）を出す
    c.status = canceledDay ? 'pending' : 'ok';
    update_('clips', c);
  } else {
    c = { id: presetId || ('C' + Utilities.getUuid().replace(/-/g, '').slice(0, 12)), memberId: me.id, date: k.date, recordedAt: k.at, uploadedAt: file ? now : '', fileId: file ? file.getId() : '',
      mime: k.mime, size: bytes ? String(bytes.length) : '', code: String(clipCode_(k.date)), status: canceledDay ? 'pending' : 'ok', flags: '[]', canceledBy: '', canceledAt: '', reason: '', checkedBy: '', deletedAt: '' };
    insert_('clips', [c]);
    if (thumb) {
      insert_('clipThumbs', [{ id: c.id, thumb: thumb }]);
      if (thumb.length < 90000) { try { CacheService.getScriptCache().put('th:' + c.id, thumb, THUMB_TTL); } catch (x) { /* noop */ } }
    }
  }
  lap('ins');
  let recorded = false;
  if (!canceledDay) { const r = saveDay_(me, k.date, [{ memberId: me.id, done: true }]); recorded = r.saved + r.updated > 0 || r.unchanged > 0; }
  lap('day');
  if (canceledDay) {
    log_(me, '動画を出した', k.m.name + ' ' + k.date + '（確認待ち）'); // 「実施した」にしたときは、記録の追加の履歴が残るので書かない
    notifyStaffClip_(withEmoji_(pushEmoji_(k.m && k.m.id, '⏳'), '確認待ちの動画が届きました'), k.m.name + ' さんの ' + md_(k.date) + ' の動画（取り消された日に撮り直したもの）。確認すると「実施した」になります。');
  }
  const out = { ok: true, clip: clipWire_(c, me), recorded: recorded, pending: canceledDay, records: recordsWire_(k.date, k.date) };
  lap('log');
  return out;
}
function clipTimesSave_(T) {
  if (REQ_ && REQ_.pre) T.pre = REQ_.pre;
  console.log('clip ' + JSON.stringify(T));
  if (!isTestEnv_()) return; // テスト環境だけ：直近20回の内訳をしまう（ほかの人の実行のログは画面で見られないため）。clipTimes() で見る
  try {
    const props = PropertiesService.getScriptProperties();
    let l = []; try { l = JSON.parse(props.getProperty('CLIP_TIMES') || '[]'); } catch (x) { l = []; }
    T.at = now_(); l.push(T); props.setProperty('CLIP_TIMES', JSON.stringify(l.slice(-20)));
  } catch (x) { /* noop */ }
}
function opClipStart_(ctx) {
  const T = { op: 'start', start: Date.now() - ((REQ_ && REQ_.t0) || Date.now()) }, t1 = Date.now();
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const k = clipCheck_(ctx, me);
  const thumb = clipThumbArg_(ctx);
  const key = me.id + '|' + k.at;
  const ix = clipIndex_(), e = ix.r[key];
  // もう行がある（送り直し）・行が2つある（前の版の下書き）ときだけ、シートの一覧を読む（めったに無い）
  const dup = e ? findClip_(me.id, k.at) : null;
  if (dup && dup.status !== 'draft' && !needHeal_(me.id, k.at)) return { ok: true, clip: clipWire_(dup, me), again: true, records: recordsWire_(k.date, k.date) };
  if (dup && needHeal_(me.id, k.at)) {
    // 行が2つある（前の版で下書きの行ができていた）：めったに無いので、ここだけロックしてまとめる
    return withLock_(function () {
      const d2 = healClip_(me.id, k.at);
      if (d2 && d2.status !== 'draft') { attachPend_(d2); return { ok: true, clip: clipWire_(d2, me), again: true, records: recordsWire_(k.date, k.date) }; }
      return clipAddRow_(me, k, d2 ? '' : thumb, null, null, null, d2);
    }, { keepRoster: true });
  }
  const cm0 = commitAll_()[key];
  if (cm0) return { ok: true, clip: commitWire_(me, k, cm0), again: true };
  // 取り消された日なら確認待ち（シートに書くときにもう一度確かめる）
  const canceledDay = dup ? table_('clips').rows.some(function (c) { return c.memberId === me.id && c.date === k.date && c.status === 'canceled'; }) : !!ix.c[me.id + '|' + k.date];
  T.check = Date.now() - t1; T.drive = 0;
  // シートには書かない（順番待ちをしない）。メモに書いてすぐ返事。シートは次に誰かが使ったときに書く
  const t3 = Date.now();
  const cm = { id: 'C' + Utilities.getUuid().replace(/-/g, '').slice(0, 12), d: k.date, m: k.mime, st: canceledDay ? 'pending' : 'ok', t: now_() };
  try { commitSet_(key, cm, dup ? '' : thumb); }
  catch (x) {
    // メモがいっぱい（スクリプトのプロパティは全部で500KBまで。一斉に送られて、まだシートに書けていないとき）：
    // たまったメモをシートに書き出してから、この1本はシートに直接書く（少し遅くなるが、送れなくはならない）
    console.error(x);
    try { commitDel_(key, cm.n); } catch (y) { /* 途中まで書けたものを消す */ }
    flushCommits_();
    const res1 = withLock_(function () {
      const d2 = healClip_(me.id, k.at);
      if (d2 && d2.status !== 'draft') { attachPend_(d2); return { ok: true, clip: clipWire_(d2, me), again: true, records: recordsWire_(k.date, k.date) }; }
      const o = clipAddRow_(me, k, d2 ? '' : thumb, null, null, null, d2);
      const c = findClip_(me.id, k.at);
      if (c && attachPend_(c)) o.clip = clipWire_(c, me);
      return o;
    }, { keepRoster: true });
    if (res1.ok && !res1.again && !res1.pending && res1.clip) notifyNewClip_(me, k, res1.clip.id);
    return res1;
  }
  T.save = Date.now() - t3;
  if (!canceledDay) { const t4 = Date.now(); notifyNewClip_(me, k, cm.id); T.push = Date.now() - t4; }
  clipTimesSave_(T);
  const res = { ok: true, queued: true, clip: commitWire_(me, k, cm), recorded: !canceledDay, pending: canceledDay };
  if (isTestEnv_()) res.t = T;
  return res;
}
function opClipUpload_(ctx) {
  // どこに時間がかかったか
  const T = { op: 'upload', start: Date.now() - ((REQ_ && REQ_.t0) || Date.now()) }, t1 = Date.now();
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const k = clipCheck_(ctx, me);
  let bytes;
  try { bytes = Utilities.base64Decode(String(ctx.req.data || '')); } catch (x) { throw err_('bad_data', '動画を読み取れませんでした。撮り直してください。'); }
  if (!bytes.length || bytes.length > CLIP_MAX_BYTES) throw err_('too_big', '動画が大きすぎます（2MBまで）。');
  // 同じ動画を送り直したとき（電波が切れて返事が届かなかったなど）は、前のものを返す
  // 下書きの動画がもう届いている（メモがある）：送られた分は使わず、出す／つける
  if (pendGet_(me.id, k.at)) {
    return withLock_(function () {
      let c = healClip_(me.id, k.at);
      if (!c || c.status === 'draft') { const o = clipAddRow_(me, k, clipThumbArg_(ctx), null, null, null, c && c.status === 'draft' ? c : null); c = findClip_(me.id, k.at); attachPend_(c); o.clip = clipWire_(c, me); o.again = true; return o; }
      attachPend_(c);
      return { ok: true, clip: clipWire_(c, me), again: true };
    }, { keepRoster: true });
  }
  // 行が2つできていたら（下書きに動画がある）まとめる。動画はもう届いているので送られた分は使わない
  if (needHeal_(me.id, k.at)) {
    return withLock_(function () { const c = healClip_(me.id, k.at); return { ok: true, clip: clipWire_(c, me), again: true }; }, { keepRoster: true });
  }
  const dup = findClip_(me.id, k.at);
  if (dup && dup.status === 'draft' && dup.fileId) {
    // 下書きで動画はもう届いている：動画を送ってきた＝「出す」とみなす
    const res0 = withLock_(function () {
      const c = healClip_(me.id, k.at);
      if (c && c.status !== 'draft') return { ok: true, clip: clipWire_(c, me), again: true };
      return clipAddRow_(me, k, '', null, null, null, c);
    }, { keepRoster: true });
    return res0;
  }
  if (dup && dup.fileId) return { ok: true, clip: clipWire_(dup, me), again: true };
  if (dup && dup.deletedAt) throw err_('too_late', 'この動画は受け付けが終わりました。');
  const thumb = dup ? '' : clipThumbArg_(ctx);
  T.check = Date.now() - t1;
  const t2 = Date.now();
  const file = saveClipFile_(bytes, k.mime, me.id + '_' + k.at.replace(/[^0-9]/g, '') + '.' + CLIP_MIMES[k.mime]);
  T.drive = Date.now() - t2;
  const t3 = Date.now();
  const res = withLock_(function () {
    const c = healClip_(me.id, k.at);
    if (c && c.fileId) { try { file.setTrashed(true); } catch (x) { /* noop */ } return { ok: true, clip: clipWire_(c, me), again: true }; }
    if (c) {
      // 先に「実施した」にしてある行に、動画をつける
      c.fileId = file.getId(); c.mime = k.mime; c.size = String(bytes.length); c.uploadedAt = now_();
      update_('clips', c);
      return { ok: true, clip: clipWire_(c, me), attached: true };
    }
    return clipAddRow_(me, k, thumb, file, bytes, T);
  }, { keepRoster: true });
  if (res.ok && !res.again && !res.attached && !res.pending && res.clip) notifyNewClip_(me, k, res.clip.id);
  T.save = Date.now() - t3; T.kb = Math.round(bytes.length / 1024);
  clipTimesSave_(T);
  if (isTestEnv_()) res.t = T;
  return res;
}
/** 下書き：撮り終わったらすぐ（「送る」を押す前に）動画を送っておく。だれにも見えない。
 *  「送る」（clipStart）で出す／撮り直し・閉じる（clipDraftDrop）で消す／1時間たったら消す。
 *  先に clipStart が着いていたら（動画待ちの行がある）、その行に動画をつける */
/** 動画をドライブに置く。置けた大きさが送られた大きさと違う（0バイトになった）ときは置き直す。
 *  2026-11-19 に、受け取った 611KB が 0バイトのファイルになったことがあった（再生できない）。
 *  置き直してもだめならエラーにする（スマホは動画をしまったまま、あとで送り直す） */
function saveClipFile_(bytes, mime, name) {
  const folder = clipFolder_();
  for (let i = 0; i < 3; i++) {
    const file = folder.createFile(Utilities.newBlob(bytes, mime, name));
    let size = 0;
    try { size = file.getSize(); if (size !== bytes.length) { Utilities.sleep(500); size = DriveApp.getFileById(file.getId()).getSize(); } } catch (x) { size = -1; }
    if (size === bytes.length) return file;
    console.error('clip file size mismatch: ' + size + ' / ' + bytes.length + ' (' + name + ')');
    try { file.setTrashed(true); } catch (x) { /* noop */ }
  }
  throw err_('drive_failed', '動画を保存できませんでした。少し待ってからもう一度送ってください（動画はスマホに残っています）。');
}
function opClipDraft_(ctx) {
  const T = { op: 'draft', start: Date.now() - ((REQ_ && REQ_.t0) || Date.now()) }, t1 = Date.now();
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const k = clipCheck_(ctx, me);
  let bytes;
  try { bytes = Utilities.base64Decode(String(ctx.req.data || '')); } catch (x) { throw err_('bad_data', '動画を読み取れませんでした。撮り直してください。'); }
  if (!bytes.length || bytes.length > CLIP_MAX_BYTES) throw err_('too_big', '動画が大きすぎます（2MBまで）。');
  const e = clipIndex_().r[me.id + '|' + k.at];
  if ((e && e[1]) || pendGet_(me.id, k.at)) return { ok: true, again: true, saved: true };
  T.check = Date.now() - t1;
  const t2 = Date.now();
  const file = saveClipFile_(bytes, k.mime, me.id + '_' + k.at.replace(/[^0-9]/g, '') + '.' + CLIP_MIMES[k.mime]);
  T.drive = Date.now() - t2;
  // シートには書かない（順番待ちをしない）。メモに書いてすぐ返事
  const t3 = Date.now();
  pendSet_(me.id, k.at, { f: file.getId(), m: k.mime, s: bytes.length, t: now_() });
  T.save = Date.now() - t3; T.kb = Math.round(bytes.length / 1024);
  clipTimesSave_(T);
  const res = { ok: true, saved: true };
  if (isTestEnv_()) res.t = T;
  return res;
}
function opClipDraftDrop_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const at = String(ctx.req.recordedAt || '');
  const p = pendGet_(me.id, at);
  if (p && !findClip_(me.id, at)) { try { DriveApp.getFileById(p.f).setTrashed(true); } catch (x) { /* noop */ } pendDel_(me.id, at); return { ok: true }; }
  const c = findClip_(me.id, at);
  if (!c || c.status !== 'draft') return { ok: true, none: true };
  return withLock_(function () { dropDrafts_([findClip_(me.id, at)].filter(function (x) { return x && x.status === 'draft'; })); return { ok: true }; }, { keepRoster: true });
}
/** 下書きを消す（ロックの中で呼ぶ）：ドライブの動画・行・サムネイル */
function dropDrafts_(list) {
  if (!list.length) return 0;
  const ids = {};
  list.forEach(function (c) { try { DriveApp.getFileById(c.fileId).setTrashed(true); } catch (x) { /* もう無い */ } ids[c.id] = 1; });
  removeMany_('clips', list);
  removeMany_('clipThumbs', table_('clipThumbs').rows.filter(function (t) { return ids[t.id]; }));
  return list.length;
}
const shown_ = function (c) { return c.status !== 'draft'; }; // 下書きはだれにも見せない
/** 動画が届かないまま24時間たった行を取り消す（その日のほかの動画が無ければ「実施した」も外す）。10分に1回まで */
function expireClipsMaybe_() {
  try {
    if (cget_('k:clipexp')) return;
    cput_('k:clipexp', '1', 600);
    expireClips_();
  } catch (x) { console.error(x); }
}
function expireClips_() {
  // 1時間たった下書き（撮ったけど出さなかった動画）を消す
  const dlim = nowPlusMin_(-60);
  if (table_('clips').rows.some(function (c) { return c.status === 'draft' && c.uploadedAt < dlim; })) {
    withLock_(function () { dropDrafts_(table_('clips').rows.filter(function (c) { return c.status === 'draft' && c.uploadedAt < dlim; })); }, { keepRoster: true });
  }
  const limit = nowPlusMin_(-(CLIP_LATE_HOURS + 1) * 60); // 送り直しの時間（24時間）＋少しの余裕
  const late = function (c) { return !c.fileId && !pendGet_(c.memberId, c.recordedAt) && !c.deletedAt && c.status !== 'canceled' && c.status !== 'draft' && c.recordedAt < limit; };
  if (!table_('clips').rows.some(late)) return 0;
  const sys = { id: 'system', name: '自動', perm: 'admin' };
  const done = withLock_(function () {
    const now = now_(), out = [];
    const all = table_('clips').rows;
    all.filter(late).forEach(function (c) {
      c.status = 'canceled'; c.canceledBy = 'system'; c.canceledAt = now; c.reason = '動画が24時間以内に届きませんでした';
      update_('clips', c);
      const others = all.some(function (x) { return x.id !== c.id && x.memberId === c.memberId && x.date === c.date && x.status === 'ok'; });
      if (!others) {
        const r = table_('records').rows.filter(function (x) { return x.memberId === c.memberId && x.date === c.date; })[0];
        if (r && recByVideo_(r)) { insertTrash_([r], sys, now); remove_('records', r); } // 手で付けた記録は残す（A-001）
      }
      const m = memberById_(c.memberId);
      log_(sys, '動画が届かず取り消した', (m ? m.name : c.memberId) + ' ' + c.date);
      out.push(c);
    });
    return out;
  }, { keepRoster: true });
  done.forEach(function (c) {
    try {
      const rows = pushRowsOf_(c.memberId);
      sendPush_(rows, function () { return { title: withEmoji_('⚠️', '動画が届かなかったので取り消しました'), body: md_(c.date) + ' の「実施した」を外しました（動画が届かなかったため）。その日に筋トレしていたら、管理者に伝えてください（「実施した」を付け直せます）。', url: './#clips', tag: 'clipexp' }; });
    } catch (x) { console.error(x); }
  });
  return done.length;
}
/** エディタから実行：動画を送ったときの時間の内訳（ミリ秒）。start=受け取ってから動画の処理まで（ログイン確認など）、check=確認、drive=ドライブに保存、save=記録 */
function clipTimes() {
  const l = JSON.parse(PropertiesService.getScriptProperties().getProperty('CLIP_TIMES') || '[]');
  l.forEach(function (t) { const k = Object.keys(t).filter(function (x) { return x !== 'at'; }); console.log(t.at + '  合計 ' + (t.start + t.check + t.drive + t.save) + 'ms  ' + k.map(function (x) { return x + ' ' + (typeof t[x] === 'object' ? JSON.stringify(t[x]) : t[x]); }).join('  ')); });
  return l;
}
/** サムネイルを、要る分の行だけ読む（シートは大きいので、まず動画IDの列だけ読んで行を探す） */
/** サムネイルは動画ごとに1回書くだけで変わらないので、動画IDごとにキャッシュに覚える */
const THUMB_TTL = 21600;
function clipThumbsFor_(ids0) {
  const out = {};
  if (!Object.keys(ids0).length) return out;
  if (REQ_ && REQ_.tables.clipThumbs) { REQ_.tables.clipThumbs.rows.forEach(function (t) { if (ids0[t.id]) out[t.id] = t.thumb; }); return out; }
  let got = {};
  try { got = CacheService.getScriptCache().getAll(Object.keys(ids0).map(function (id) { return 'th:' + id; })) || {}; } catch (x) { got = {}; }
  const ids = {};
  Object.keys(ids0).forEach(function (id) { const v = got['th:' + id]; if (v) out[id] = v; else ids[id] = 1; });
  if (!Object.keys(ids).length) return out;
  const found = clipThumbsSheet_(ids);
  const put = {};
  Object.keys(found).forEach(function (id) { out[id] = found[id]; if (found[id] && found[id].length < 90000) put['th:' + id] = found[id]; });
  if (Object.keys(put).length) { try { CacheService.getScriptCache().putAll(put, THUMB_TTL); } catch (x) { /* 覚えられなくても動く */ } }
  return out;
}
function clipThumbsSheet_(ids) {
  const out = {};
  const sheet = ss_().getSheetByName(DEF.clipThumbs.name);
  if (!sheet) return out;
  const last = sheet.getLastRow();
  if (last < 2) return out;
  const width = Math.max(sheet.getLastColumn(), 2);
  const head = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h).trim(); });
  const ci = head.indexOf(DEF.clipThumbs.cols[0][1]), ct = head.indexOf(DEF.clipThumbs.cols[1][1]);
  if (ci < 0 || ct < 0) return out;
  const idCol = sheet.getRange(2, ci + 1, last - 1, 1).getValues();
  const hit = [];
  idCol.forEach(function (r, i) { if (ids[String(r[0])]) hit.push(i); });
  if (!hit.length) return out;
  // 要る行だけ読む（F-015：見つかった最初の行から最後の行まで、あいだのサムネイルも全部読んでいた）。
  // 読むのはサムネイルの列だけ。近い行（あいだが THUMB_GAP 行まで）はまとめて1回で読む（1回ずつ読むと、そのたびに待つ）
  const runs = [];
  hit.forEach(function (i) { const l = runs[runs.length - 1]; if (l && i - l[1] <= THUMB_GAP) l[1] = i; else runs.push([i, i]); });
  runs.forEach(function (rg) {
    const n = rg[1] - rg[0] + 1, v = sheet.getRange(2 + rg[0], ct + 1, n, 1).getValues();
    for (let k = 0; k < n; k++) { const id = String(idCol[rg[0] + k][0]); if (ids[id]) out[id] = String(v[k][0]); }
  });
  return out;
}
const THUMB_GAP = 3;
function clipFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CLIP_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (x) { /* 消された */ } }
  const f = DriveApp.createFolder('KURFC 筋トレ 動画' + (isTestEnv_() ? '（テスト）' : '') + '（3か月で消えます）');
  props.setProperty('CLIP_FOLDER', f.getId());
  return f;
}
/** 動画の一覧（サムネイルつき）。from〜to、または memberId */
function opClips_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member', 'guest']);
  const today = today_();
  const from = ctx.req.from ? reqDate_(ctx.req.from, '開始日') : addDays_(today, -6);
  const to = ctx.req.to ? reqDate_(ctx.req.to, '終了日') : today;
  const staff = !!STAFF[me.perm];
  const mid = String(ctx.req.memberId || '');
  let list = table_('clips').rows.filter(function (c) {
    return shown_(c) && c.date >= from && c.date <= to && (!mid || c.memberId === mid) && (c.status !== 'canceled' || staff || c.memberId === me.id);
  });
  if (ctx.req.queue && staff) list = clipQueueOf_(me, today); // 確認の一覧：期間にかかわらず、動画が残っている確認待ち・審議すべて（A-003）
  list = list.sort(function (a, b) { return a.recordedAt < b.recordedAt ? 1 : -1; }).slice(0, 200);
  const ids = {};
  list.forEach(function (c) { ids[c.id] = 1; });
  // nothumb：一覧だけすぐ返す（サムネイルは clipThumbs で、見えるものから少しずつ取る）
  const th = ctx.req.nothumb ? {} : clipThumbsFor_(ids);
  return { ok: true, from: from, to: to, clips: list.map(function (c) { const w = clipWire_(c, me); if (!ctx.req.nothumb) w.th = c.deletedAt ? '' : (th[c.id] || ''); return w; }) };
}
/** サムネイルだけを、指定した動画の分（一度に40本まで）。見られない動画の分は返さない。無いものは '' */
function opClipThumbs_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member', 'guest']);
  const staff = !!STAFF[me.perm];
  const want = {};
  (Array.isArray(ctx.req.ids) ? ctx.req.ids : []).slice(0, 40).forEach(function (id) { want[String(id)] = 1; });
  const ids = {};
  table_('clips').rows.forEach(function (c) { if (want[c.id] && shown_(c) && !c.deletedAt && (c.status !== 'canceled' || staff || c.memberId === me.id)) ids[c.id] = 1; });
  const th = clipThumbsFor_(ids);
  const out = {};
  Object.keys(want).forEach(function (id) { out[id] = th[id] || ''; });
  return { ok: true, th: out };
}
function opClipVideo_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member', 'guest']);
  const c = table_('clips').rows.filter(function (x) { return x.id === String(ctx.req.id || '') && shown_(x); })[0];
  if (!c) throw err_('not_found', 'その動画は見つかりません。');
  if (c.status === 'canceled' && !STAFF[me.perm] && c.memberId !== me.id) throw err_('not_found', 'その動画は見つかりません。');
  if (c.deletedAt) throw err_('gone', '3か月たったので、この動画は消えました。');
  const fid = c.fileId || (pendGet_(c.memberId, c.recordedAt) || {}).f;
  if (!fid) throw err_('not_yet', 'この動画はまだ届いていません（撮った人のスマホから送っているところです）。');
  let blob;
  try { blob = DriveApp.getFileById(fid).getBlob(); } catch (x) { throw err_('gone', 'この動画は見つかりませんでした。'); }
  return { ok: true, id: c.id, mime: c.mime, data: Utilities.base64Encode(blob.getBytes()) };
}
/** 部員の「審議」（押す・やめる。シートの列名は「気になる」のまま）。自分の動画には押せない */
function opClipFlag_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const on = ctx.req.on !== false;
  const why = on ? text_(ctx.req.reason, 80, '理由', false) : ''; // 2.31.6：審議の理由（任意）
  return withLock_(function () {
    const c = table_('clips').rows.filter(function (x) { return x.id === String(ctx.req.id || '') && shown_(x); })[0];
    if (!c) throw err_('not_found', 'その動画は見つかりません。');
    if (c.status === 'canceled') throw err_('canceled', CLIP_CANCELED_MSG); // A-022：消えたのではなく、取り消されたと伝える
    if (c.deletedAt) throw err_('gone', CLIP_GONE_MSG); // A-003
    if (c.memberId === me.id) throw err_('own', '自分の動画には「審議」を押せません。');
    const f0 = clipFlags_(c), added = on && f0.indexOf(me.id) < 0; // 新しく押した（もう押してある人がもう一度送ったときは数えない）
    const f = f0.filter(function (x) { return x !== me.id; });
    if (on) f.push(me.id);
    c.flags = JSON.stringify(f);
    // 審議の理由（2.31.6）：押したときに書いた理由を入れる。外したら、その人の理由も消す。もう押してある人が送り直したときは、書いた理由で置きかえる（空なら前の理由のまま）
    const w = clipFlagWhy_(c);
    if (!on) delete w[me.id]; else if (why) w[me.id] = why;
    c.flagWhy = Object.keys(w).length ? JSON.stringify(w) : '';
    // 「問題なし」（確認ずみ）の動画に、新しく審議がついた：確認ずみを外して確認の一覧に戻し、幹部がもう一度見る（A-002。
    // 同じ人が外してまた押しても戻る。それでよいと決めた）
    const reopen = added && c.status === 'ok' && !!c.checkedBy;
    if (reopen) c.checkedBy = '';
    update_('clips', c);
    if (added && (f.length === 1 || reopen)) {
      const m = memberById_(c.memberId);
      notifyStaffClip_(withEmoji_(pushEmoji_(m, '⚖️'), '審議の動画があります'), (m ? m.name : '') + ' さんの ' + md_(c.date) + ' の動画に「審議」がつきました（押した人：' + me.name + (why ? '・理由：' + why : '') + '）。動画を見て確認してください。', c.memberId);
    }
    return { ok: true, clip: clipWire_(c, me) };
  });
}
/** いま審議を押している人の理由だけ（外した人の理由は出さない）。書いていない人は入れない */
function clipFlagWhyOf_(c, flags) {
  const w = clipFlagWhy_(c), out = {};
  flags.forEach(function (id) { if (w[id]) out[id] = String(w[id]); });
  return Object.keys(out).length ? out : undefined;
}
function notifyStaffClip_(title, body, exceptId) {
  try {
    const staff = {};
    members_().forEach(function (m) { if (m.active && !m.gone && STAFF[m.perm] && m.id !== exceptId) staff[m.id] = 1; }); // 審議は、動画を出した本人には送らない
    const rows = pushTargets_('clipq').filter(function (r) { return staff[r.staffId]; }); // 「動画の確認」をオンにした幹部だけ
    sendPush_(rows, function () { return { title: title, body: body, url: './#clips/queue', tag: 'clipq' }; });
  } catch (x) { console.error(x); }
}
/** だれかが動画を出したとき（「みんなの動画」をオンにした人へ。出した本人の端末には送らない）。
 *  「送る」の返事を待たせないよう、宛先が無ければ何もしない・届いた記録は書かない */
function notifyNewClip_(me, k, clipId) {
  try {
    const act = {};
    members_().forEach(function (m) { if (m.active && !m.gone) act[m.id] = 1; });
    const rows = pushTargets_('clipnew').filter(function (r) { return act[r.staffId || r.memberId] && r.memberId !== me.id && r.staffId !== me.id; }); // いま部にいる人だけ
    if (!rows.length) return;
    const name = (k.m && k.m.name) || me.name || '';
    const hm = String(k.at || '').slice(11, 16);
    sendPush_(rows, function () {
      return { title: withEmoji_(pushEmoji_(me.id, '🎥'), name + ' さんが動画を出しました'), body: '今日の1本' + (hm ? '（' + hm + '）' : '') + '。押すと見られます', url: './#clips', tag: 'clipnew-' + clipId };
    }, { light: true });
  } catch (x) { console.error(x); }
}
/** 幹部：取り消す。その日の「実施した」を外し、本人に知らせる */
function opClipCancel_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader']);
  const reason = text_(ctx.req.reason, 80, '理由', false);
  const res = withLock_(function () {
    const c = table_('clips').rows.filter(function (x) { return x.id === String(ctx.req.id || '') && shown_(x); })[0];
    if (!c) throw err_('not_found', 'その動画は見つかりません。');
    if (c.memberId === me.id) throw err_('own_clip', OWN_CLIP_MSG); // 自分の動画は自分で判断しない（E-005）
    if (c.status === 'canceled') return { ok: true, clip: clipWire_(c, me), already: true };
    if (c.deletedAt) throw err_('gone', CLIP_GONE_MSG); // A-003（「実施した」を外すときは、記録の画面から外せる：動画が消えると動画の記録ではなくなる）
    const now = now_();
    c.status = 'canceled'; c.canceledBy = me.id; c.canceledAt = now; c.reason = reason; c.checkedBy = me.id;
    update_('clips', c);
    // その日のほかの動画が「実施した」のまま残っていなければ、記録を外す
    const others = table_('clips').rows.some(function (x) { return x.id !== c.id && x.memberId === c.memberId && x.date === c.date && x.status === 'ok'; });
    let removed = false, kept = false;
    if (!others) {
      const r = table_('records').rows.filter(function (x) { return x.memberId === c.memberId && x.date === c.date; })[0];
      if (r && recByVideo_(r)) { insertTrash_([r], me, now); remove_('records', r); removed = true; }
      else if (r && r.status === 'done') kept = true; // 手で付けた「実施した」は残す
    }
    const m = memberById_(c.memberId);
    log_(me, '動画を取り消した', (m ? m.name : c.memberId) + ' ' + c.date + (reason ? '：' + reason : ''));
    return { ok: true, clip: clipWire_(c, me), removed: removed, kept: kept, memberId: c.memberId, date: c.date, records: recordsWire_(c.date, c.date) };
  });
  if (!res.already) {
    try {
      const rows = pushRowsOf_(res.memberId);
      sendPush_(rows, function () { return { title: withEmoji_('⚠️', '動画が取り消されました'), body: md_(res.date) + ' の動画' + (reason ? '（' + reason + '）' : '') + '。' + (res.date === today_() ? '今日のうちに撮り直すと、確認待ちになります。' : 'その日の分はもう撮り直せないので、筋トレしていたら管理者に伝えてください。'), url: './#clips', tag: 'clipcancel' }; });
    } catch (x) { console.error(x); }
  }
  return res;
}
/** 幹部：確認待ち・審議の動画を「問題なし」にする（確認待ちなら実施したにする） */
function opClipApprove_(ctx) {
  const me = requireRole_(ctx, ['admin', 'manager', 'leader']);
  return withLock_(function () {
    const c = table_('clips').rows.filter(function (x) { return x.id === String(ctx.req.id || '') && shown_(x); })[0];
    if (!c) throw err_('not_found', 'その動画は見つかりません。');
    if (c.status === 'canceled') throw err_('canceled', CLIP_CANCELED_MSG); // A-022
    if (c.deletedAt) throw err_('gone', CLIP_GONE_MSG); // A-003：3か月たって消えた動画は、見て確かめられないので確認しない
    if (c.memberId === me.id) throw err_('own_clip', OWN_CLIP_MSG); // 自分の動画は自分で判断しない（E-005）
    if (c.status === 'pending') { // 退部したあとの日など、記録がつかない日の動画は「実施した」にしない（動画だけ「実施した」で記録が無い、にならないように：A-005）
      const mm = memberById_(c.memberId);
      if (!mm || !inRoster_(mm, c.date)) throw err_('not_in_roster', 'この日は記録の対象ではない日（入部前・退部後など）なので、「実施した」にできません。動画はそのままにしました。');
    }
    c.checkedBy = me.id;
    let recorded = false;
    if (c.status === 'pending') {
      c.status = 'ok';
      const m = memberById_(c.memberId);
      // 記録は本人が動画で付けた形で残す（取り消したら外れるように。だれが確認したかは動画の checkedBy に残る：A-001）
      const r = saveDay_({ id: c.memberId, name: m ? m.name : '', perm: 'admin' }, c.date, [{ memberId: c.memberId, done: true }]);
      recorded = r.saved + r.updated > 0;
      log_(me, '動画を確認した', (m ? m.name : '') + ' ' + c.date + '：実施した');
    }
    update_('clips', c);
    return { ok: true, clip: clipWire_(c, me), recorded: recorded, records: recordsWire_(c.date, c.date) };
  });
}
/** 3か月より古い動画をドライブから消す（行は残す） */
function purgeClips_() {
  const limit = addDays_(today_(), -CLIP_KEEP_DAYS);
  const old = table_('clips').rows.filter(function (c) { return !c.deletedAt && c.date < limit; });
  if (!old.length) return 0;
  return withLock_(function () {
    const now = now_();
    const ids = {};
    table_('clips').rows.forEach(function (c) {
      if (c.deletedAt || c.date >= limit) return;
      try { DriveApp.getFileById(c.fileId).setTrashed(true); } catch (x) { /* もう無い */ }
      c.deletedAt = now;
      update_('clips', c);
      ids[c.id] = 1;
    });
    removeMany_('clipThumbs', table_('clipThumbs').rows.filter(function (t) { return ids[t.id]; }));
    return Object.keys(ids).length;
  });
}
/** テスト環境を用意する（エディタから1回だけ実行。スプレッドシートをコピーしたあと） */
function setupTestEnv() {
  const props = PropertiesService.getScriptProperties();
  props.setProperty('ENV', 'test');
  props.setProperty('SETLOG', '1');
  ['BACKUP_ID', 'BACKUP_LAST', 'CLIP_FOLDER', 'DV'].forEach(function (k) { props.deleteProperty(k); });
  REQ_ = { tables: {}, ss: null, roster: null };
  try {
    ensureSchema_();
    withLock_(function () { removeMany_('sessions', table_('sessions').rows); removeMany_('push', table_('push').rows); });
  } finally { REQ_ = null; }
  cdel_(['k:roster', 'k:synced', 'k:maint', 'k:trig']);
  return 'テスト環境にしました';
}

// ---------------------------------------------------------------------------
// アイコン（setlog）：一人一人が自分で決める。絵文字と背景の色、または写真（丸く切り抜いた 128×128 の JPEG）。
// 幹部（管理者・マネージャー）は、ほかの人のアイコンを元に戻せる。
// ---------------------------------------------------------------------------
const ICON_COLORS = ['#8c1d2f', '#1b1b1b', '#1f3a68', '#2b7bb9', '#1f7a4d', '#b8860b', '#c2185b', '#6b7280'];
const ICON_MAX_BYTES = 30 * 1024;
// 写真のデータ（base64）の形。これ以外の文字が入ったものは受け取らない・配らない（画面の中にスクリプトを入れられないように）
const ICON_B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
function iconValue_(req) {
  const kind = String(req.kind || '');
  if (kind === '') return { val: '', data: '' };
  if (kind === 'e') {
    const emoji = String(req.emoji || '').trim(), color = String(req.color || '');
    if (!emoji || emoji.length > 16 || /[\s<>&"'\\:]/.test(emoji) || /^[\x20-\x7e]+$/.test(emoji)) throw err_('bad_icon', '絵文字を1つ選んでください。');
    if (ICON_COLORS.indexOf(color) < 0) throw err_('bad_icon', '背景の色を選んでください。');
    return { val: 'e:' + color + ':' + emoji, data: '' };
  }
  if (kind === 'p') {
    const data = String(req.data || '');
    if (!ICON_B64_RE.test(data)) throw err_('bad_icon', '写真を読み取れませんでした。');
    let bytes;
    try { bytes = Utilities.base64Decode(data); } catch (x) { throw err_('bad_icon', '写真を読み取れませんでした。'); }
    if (bytes.length < 200 || bytes.length > ICON_MAX_BYTES) throw err_('bad_icon', '写真が大きすぎます。');
    if ((bytes[0] & 255) !== 0xFF || (bytes[1] & 255) !== 0xD8) throw err_('bad_icon', '写真（JPEG）だけ使えます。');
    return { val: 'p:' + Date.now().toString(36), data: Utilities.base64Encode(bytes) }; // 受け取った文字はそのまま使わず、写真の中身から作り直す
  }
  throw err_('bad_icon', 'アイコンの種類が違います。');
}
function iconPhotoSet_(memberId, data) {
  const rows = rowsWhere_('icons', 'memberId', memberId);
  if (data) {
    if (rows.length) { rows[0].data = data; rows[0].updatedAt = now_(); update_('icons', rows[0]); rows.slice(1).forEach(function (r) { remove_('icons', r); }); }
    else insert_('icons', [{ memberId: memberId, data: data, updatedAt: now_() }]);
  } else rows.forEach(function (r) { remove_('icons', r); });
}
function opSetIcon_(ctx) {
  if (!setlogOn_()) throw err_('unknown_op', 'この操作はできません。');
  const me = requireRole_(ctx, ['admin', 'manager', 'leader', 'member']);
  const v = iconValue_(ctx.req);
  return withLock_(function () {
    const m = memberOrThrow_(me.id);
    const s = peopleRow_(m);
    s.icon = v.val; s.updatedAt = now_();
    update_('people', s);
    iconPhotoSet_(m.id, v.data);
    return { ok: true, memberId: m.id, ic: v.val, data: v.data || undefined };
  });
}
function opIcons_(ctx) {
  if (!setlogOn_()) throw err_('unknown_op', 'この操作はできません。');
  requireView_(ctx);
  const want = {};
  (Array.isArray(ctx.req.ids) ? ctx.req.ids : []).slice(0, 300).forEach(function (id) { want[String(id)] = 1; });
  const icons = {};
  table_('icons').rows.forEach(function (r) { if (want[r.memberId] && r.data && ICON_B64_RE.test(String(r.data))) icons[r.memberId] = r.data; });
  const vers = {};
  members_().forEach(function (m) { if (want[m.id] && m.set && m.set.icon) vers[m.id] = m.set.icon; });
  return { ok: true, icons: icons, vers: vers };
}
function opResetIcon_(ctx) {
  if (!setlogOn_()) throw err_('unknown_op', 'この操作はできません。');
  const me = requireRole_(ctx, ['admin', 'manager']);
  const m = memberOrThrow_(String(ctx.req.memberId || ''));
  return withLock_(function () {
    const s = peopleRow_(m);
    if (s.icon) { s.icon = ''; s.updatedAt = now_(); update_('people', s); }
    iconPhotoSet_(m.id, '');
    log_(me, 'アイコンを元に戻した', m.name);
    return { ok: true, memberId: m.id, ic: '' };
  });
}

// ---------------------------------------------------------------------------
// 古い動画の行を「動画（古い）」へ移す（毎日の手入れ）。動画のファイルは3か月で消えるが、行は残るので、
// 1年で数千行になり、毎回の読み込みが少しずつ重くなる。120日より前で、ファイルを消した（または取り消し・下書きの）行だけ移す。
// 一度に移すのは200行まで（ロックを長く持たない）
// ---------------------------------------------------------------------------
const CLIP_ARCHIVE_DAYS = 120; // 動画を消す（90日）より後
function archiveClips_() {
  const limit = addDays_(today_(), -CLIP_ARCHIVE_DAYS);
  const due = function (c) { return c.date < limit && (c.deletedAt || c.status === 'canceled' || c.status === 'draft'); };
  if (!table_('clips').rows.some(due)) return 0;
  return withLock_(function () {
    const rows = table_('clips').rows.filter(due).slice(0, 200);
    if (!rows.length) return 0;
    insert_('clipsOld', rows.map(function (c) { const o = {}; Object.keys(c).forEach(function (k) { if (k !== '_r') o[k] = c[k]; }); return o; }));
    const ids = {};
    rows.forEach(function (c) { ids[c.id] = 1; });
    removeMany_('clips', rows);
    removeMany_('clipThumbs', table_('clipThumbs').rows.filter(function (t) { return ids[t.id]; }));
    return rows.length;
  });
}

// ---------------------------------------------------------------------------
// 免除の申し込み（全員ログイン版）
//   選手：自分のページから申し込む（期間・理由・メモ）。申し込み中なら取り消せる。
//   主将・副主将（名簿の役割）と管理者：認める／認めない。認めると、ふつうの免除になる。
//   理由・メモは、本人と、認める人（主将・副主将・管理者）にだけ見える。認めたあとの免除は、今までどおり幹部に見える。
// ---------------------------------------------------------------------------
const EXREQ_REASONS = ['けが', '病気・体調不良', '試験', '就活・実習', '家の用事', 'その他'];
const EXREQ_BACK_DAYS = 14;   // 何日前の分まで申し込めるか（休んだあとで申し込むこともある）
const EXREQ_MAX_DAYS = 120;   // 一度に申し込める長さ
const EXREQ_AHEAD_DAYS = 180; // どこまで先の分を申し込めるか
const EXREQ_PENDING_MAX = 3;
/** 主将・副主将：免除の申し込みを認める。アプリの権限（主将・副主将）か、名簿の役割（会計アプリと共通）のどちらかで決まる */
const CAPTAIN_ROLES = { '主将': 1, '副主将': 1 };
function isCaptain_(m) { return !!(m && CAPTAIN_ROLES[m.clubRole] && m.player && m.active && !m.gone && setlogOn_()); }
/** 申し込みを認められる人：管理者か、主将・副主将（ログインできる人だけ） */
function canJudgeExempt_(me) {
  if (!me || me.perm === 'guest') return false;
  return me.perm === 'admin' || me.perm === 'captain' || me.perm === 'leader' || isCaptain_(memberById_(me.id));
}
function exReqJudges_() {
  const out = {};
  members_().forEach(function (m) { if (m.active && !m.gone && (m.perm === 'admin' || m.perm === 'captain' || m.perm === 'leader' || isCaptain_(m))) out[m.id] = 1; });
  return out;
}
function exReqWire_(r) {
  return { id: r.id, m: r.memberId, from: r.from, to: r.to, reason: r.reason, note: r.note, st: r.status, at: r.createdAt,
    by: r.decidedBy || '', dt: r.decidedAt || '', ans: r.answer || '' };
}
/** その免除は、申し込みを認めてできたものか */
function fromExReq_(e) {
  if (!e || !setlogOn_()) return false;
  return table_('exemptReqs').rows.some(function (r) { return r.exemptId === e.id; });
}
/** 画面に出す申し込み：自分の（申し込み中と、30日以内に決まったもの）＋認める人には、ほかの人の申し込み中のもの */
function exReqState_(ctx, today) {
  const me = ctx.me;
  if (!me || me.perm === 'guest') return {};
  const judge = canJudgeExempt_(me);
  const since = addDays_(today, -30);
  const list = table_('exemptReqs').rows.filter(function (r) {
    if (r.memberId === me.id) return r.status === 'pending' || String(r.decidedAt || r.createdAt).slice(0, 10) >= since;
    return judge && r.status === 'pending';
  });
  const out = { exReqs: list.map(exReqWire_) };
  if (judge) out.exJudge = 1;
  return out;
}
function opExemptRequest_(ctx) {
  if (!setlogOn_()) throw err_('forbidden', 'この操作はできません。');
  const me = requireRole_(ctx, ['member', 'leader', 'manager', 'admin']);
  const today = today_();
  const from = reqDate_(ctx.req.from, '開始日'), to = reqDate_(ctx.req.to, '終了日');
  if (to < from) throw err_('bad_range', '終了日は、開始日と同じ日かそれより後にしてください。');
  if (from < addDays_(today, -EXREQ_BACK_DAYS)) throw err_('bad_range', '申し込めるのは、' + EXREQ_BACK_DAYS + '日前の分からです。それより前は、マネージャーに伝えてください。');
  if (to > addDays_(today, EXREQ_AHEAD_DAYS)) throw err_('bad_range', '申し込めるのは、半年先の分までです。');
  if (addDays_(from, EXREQ_MAX_DAYS - 1) < to) throw err_('bad_range', '一度に申し込めるのは' + EXREQ_MAX_DAYS + '日までです。');
  const reason = String(ctx.req.reason || '');
  if (EXREQ_REASONS.indexOf(reason) < 0) throw err_('bad_reason', '理由を選んでください。');
  const note = text_(ctx.req.note, 100, 'メモ', false);
  const res = withLock_(function () {
    const m = memberById_(me.id);
    if (!m || !m.player || !m.active || m.gone) throw err_('not_player', '免除を申し込めるのは選手だけです。');
    const mine = table_('exemptReqs').rows.filter(function (r) { return r.memberId === me.id && r.status === 'pending'; });
    if (mine.length >= EXREQ_PENDING_MAX) throw err_('too_many', '申し込み中のものが' + EXREQ_PENDING_MAX + '件あります。認められるのを待つか、取り消してから申し込んでください。');
    if (mine.some(function (r) { return r.from <= to && r.to >= from; })) throw err_('overlap', 'この期間と重なる申し込みが、もうあります。');
    const r = { id: 'q' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), memberId: me.id, from: from, to: to, reason: reason, note: note,
      status: 'pending', createdAt: now_(), decidedBy: '', decidedAt: '', answer: '', exemptId: '' };
    insert_('exemptReqs', [r]);
    log_(me, '免除を申し込み', m.name + '：' + from + '〜' + to + '（' + reason + '）');
    return { ok: true, req: exReqWire_(r), name: m.name };
  });
  try {
    const judges = exReqJudges_();
    delete judges[me.id]; // 自分の申し込みは、自分には知らせない
    const rows = pushTargets_('exreq').filter(function (r) { return judges[r.staffId]; });
    const body = res.name + ' さん：' + md_(res.req.from) + '〜' + md_(res.req.to) + '（' + res.req.reason + '）';
    sendPush_(rows, function () { return { title: withEmoji_(pushEmoji_(me.id, '📝'), '免除の申し込みが届きました'), body: body, url: './#home/exreq', tag: 'exreq' }; }); // 2.33.0：押すと、認める画面が直接開く（画面の openDeep）
  } catch (x) { console.error(x); }
  delete res.name;
  return res;
}
function opExemptDecide_(ctx) {
  if (!setlogOn_()) throw err_('forbidden', 'この操作はできません。');
  const me = requireRole_(ctx, ['member', 'leader', 'manager', 'admin']);
  if (!canJudgeExempt_(me)) throw err_('forbidden', '免除の申し込みを認められるのは、主将・副主将と管理者です。');
  const id = String(ctx.req.id || '');
  const ok = !!ctx.req.ok;
  const answer = text_(ctx.req.answer, 60, '返事', false);
  const res = withLock_(function () {
    const r = table_('exemptReqs').rows.filter(function (x) { return x.id === id; })[0];
    if (!r) throw err_('not_found', 'その申し込みは見つかりません。');
    if (r.status !== 'pending') throw err_('decided', r.status === 'canceled' ? '本人が取り消しました。' : 'もう決まっています（' + ENC.exreqst[r.status] + '）。');
    if (r.memberId === me.id) throw err_('own', '自分の申し込みは、ほかの主将・副主将（または管理者）が認めます。');
    const m = memberById_(r.memberId);
    const now = now_();
    if (ok) {
      const e = { id: 'x' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), memberId: r.memberId, from: r.from, to: r.to,
        reason: r.reason, note: r.note, createdBy: me.id, createdAt: now, deletedBy: '', deletedAt: '' };
      insert_('exempts', [e]);
      r.exemptId = e.id;
    }
    r.status = ok ? 'ok' : 'no'; r.decidedBy = me.id; r.decidedAt = now; r.answer = answer;
    update_('exemptReqs', r);
    log_(me, ok ? '免除の申し込みを認めた' : '免除の申し込みを認めなかった', (m ? m.name : r.memberId) + '：' + r.from + '〜' + r.to + '（' + r.reason + '）' + (answer ? '／' + answer : ''));
    return { ok: true, req: exReqWire_(r) };
  });
  try {
    const q = res.req;
    const rows = pushRowsOf_(q.m);
    const span = md_(q.from) + '〜' + md_(q.to);
    sendPush_(rows, function () {
      return ok ? { title: withEmoji_('✅', '免除が認められました'), body: span + '（' + q.reason + '）は、週の目標の判定から外れます。', url: './#member/' + q.m + '/exempt', tag: 'exreq' }
        : { title: withEmoji_('📝', '免除は認められませんでした'), body: span + (q.ans ? '：' + q.ans : '') + '。わからないときは主将・副主将に聞いてください。', url: './#member/' + q.m + '/exempt', tag: 'exreq' };
    });
  } catch (x) { console.error(x); }
  return res;
}
function opExemptCancel_(ctx) {
  if (!setlogOn_()) throw err_('forbidden', 'この操作はできません。');
  const me = requireRole_(ctx, ['member', 'leader', 'manager', 'admin']);
  const id = String(ctx.req.id || '');
  return withLock_(function () {
    const r = table_('exemptReqs').rows.filter(function (x) { return x.id === id; })[0];
    if (!r || r.memberId !== me.id) throw err_('not_found', 'その申し込みは見つかりません。');
    if (r.status !== 'pending') throw err_('decided', 'もう決まっているので取り消せません。免除を外すときは、マネージャーに伝えてください。');
    r.status = 'canceled'; r.decidedAt = now_();
    update_('exemptReqs', r);
    log_(me, '免除の申し込みを取り消し', r.from + '〜' + r.to);
    return { ok: true, req: exReqWire_(r) };
  });
}
