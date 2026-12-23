# KURFC 筋トレ管理アプリ

鹿児島大学ラグビー部の、筋トレ実施状況を記録・可視化するアプリです。
マネージャーが Setlog などを確認して「実施した／実施していない」を記録し、部員はランキングやカレンダーで見られます。

- アプリ: https://kurfc-rugby.github.io/kintore/
- データ: 部のGoogleアカウントのスプレッドシート「KURFC 筋トレ管理アプリ（データ）」
- 部員名簿: 会計アプリの「部員」シートと共通（Apps Script ライブラリ `KurfcRoster` 経由。`shared/KurfcRoster.gs`）
- サーバー: そのスプレッドシートに紐付いた Apps Script（ウェブアプリとして公開）

## ファイル

| ファイル | 内容 |
|---|---|
| `index.html` `style.css` `app.js` | 画面（GitHub Pages で配信）。`app.js` は `src/app/` から作るファイル（下の「画面を直す」） |
| `src/app/` | 画面の動きを、画面ごとに分けたもの（`00-core.js` 土台、`10-home.js` ホーム、…、`90-boot.js` 起動）。名前の順につなぐと `app.js` になる |
| `logic.js` | 集計のルール（週の必要回数・連続・在籍の判定・実施率・ランキングなど）。画面・サーバー・テストで共用。サーバーには「logic.gs」として同じ中身を入れる |
| `config.js` | サーバーのURL。Apps Script のURLが変わったらここだけ直す |
| `gas/Code.gs` | サーバー側のコード（権限チェック・保存）。Apps Script の「コード.gs」に貼ってあるものの控え。集計のルールは logic.gs（`logic.js` と同じ中身）を使う |
| `shared/KurfcRoster.gs` | 共通部員名簿ライブラリ（Apps Script「KURFC 共通名簿」に貼ってあるものの控え）。会計アプリ・これから作るアプリと共用 |
| `dev/` | 開発用。模擬サーバーと自動テスト |

## 更新のしかた

- **画面だけ直す**: `src/app/` のファイルを直して `node dev/build.js` を実行（`app.js` を作り直す）→ `main` に push すると、1〜2分で反映されます。
  `app.js` を直接直さないこと（次に作り直したときに消えます。`node dev/test.js` が食い違いを見つけます）。
  `index.html` の `?v=2.0.0` の数字も上げると、部員の端末に古い画面が残りません。
- **版の数字を上げる**: `src/app/00-core.js` の `VERSION`、`sw.js`、`gas/Code.gs`、`index.html`（4か所）を同じ数字にして、`node dev/build.js`。
- **サーバーを直す**: `gas/Code.gs` を直す → Apps Script のエディタの「コード.gs」に貼って保存 →
  「デプロイ」→「デプロイを管理」→ 鉛筆 → バージョン「新バージョン」→ デプロイ。
  この方法ならURLは変わりません（「新しいデプロイ」を作るとURLが変わるので注意）。
- **集計のルールを直す**: `logic.js` を直したら、画面（GitHub Pages）と、Apps Script の「logic.gs」の両方を差し替える（中身は `logic.js` と同じ）。
  片方だけだと、画面とサーバーの通知（「今週あと○回」「連続○週」）で数え方がずれます。

## テスト

```
node dev/build.js           # src/app/ から app.js を作る（--check で、作り直さずに合っているかだけ確かめる）
node dev/test.js            # サーバー・集計・名簿連動のテスト（模擬環境。本番のデータには触りません）
node dev/test-setlog.js     # 全員ログイン版（テスト環境の設定）のテスト
node dev/test-prod.js       # 全員ログイン版を本番と同じ設定（ENV なし）で：名簿の書き換え・バックアップ・役割ごとの権限
node dev/server.js          # http://localhost:8765 で、テスト用データ入りの画面を開ける（日付は本当の今日）

# 画面の自動テスト（playwright が必要）。模擬サーバーは日付を決めて起動する（TODAY。曜日や0時で結果が変わらないように）
TODAY=2026-11-19 node dev/server.js 8765                          # → node dev/ui-test.js
TODAY=2026-11-19 SETLOG=1 node dev/server.js 8766                 # → node dev/ui-test-setlog.js（全員ログイン版）
TODAY=2026-11-19 SETLOG=1 DELAY=2000 node dev/server.js 8767      # → node dev/ui-test-slow.js（往復2秒の遅い通信）
TODAY=2026-11-19 SETLOG=1 node dev/server.js 8770                 # → node dev/ui-test-ai.js（AIに聞く）
TODAY=2026-11-19 SETLOG=1 node dev/server.js 8771                 # → node dev/ui-test-login.js（ログインの切りかえ・取り消された動画のお知らせ）
TODAY=2026-11-19 SETLOG=1 node dev/server.js 8772                 # → node dev/ui-test-nav.js（操作のしやすさ：「戻る」・見ていた場所・入れかけ・電波なしの保存・動画を続けて見る・幹部と部員の画面）
```
画面のテストは、ブラウザの時計も模擬サーバーの時計（その日の12時から進む）にそろえて動きます（dev/ui-clock.js）。
日付を決めずに起動したサーバーでは、テストは始まらずに止まります。テストのたびに、模擬サーバーは起動し直してください（前のテストのデータが残るため）。

## 集計のルール

- 実施回数: マネージャーが「実施した」と記録した日数
- 実施率: FWリーダーメニューに参加している人だけ。実施した対象日 ÷ 昨日までの対象日（＋実施した今日）。記録の無い過去の対象日は「実施していない」
- ポジション: 10区分（PR/HO/LO/FL/No.8/SH/SO/CTB/WTB/FB）、メイン1つ＋サブ
- 自主トレの人は実施率を出さず、実施回数で見る
- 週は月曜〜日曜、月は1日〜月末（日本時間）
