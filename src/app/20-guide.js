  // ===== src/app/20-guide.js：使い方ガイド・はじめのガイド・ツアー・はじめの設定 =====
  // ---------- 使い方（くわしいガイド） ----------
  const HELP_ROLES = [['all', 'みんな'], ['manager', 'マネージャー'], ['leader', '主将・副主将'], ['admin', '管理者']];
  const kbd = (t) => '<span class="kbd">' + t + '</span>';
  const steps = (list) => '<ol class="steps">' + list.map((x) => '<li>' + x + '</li>').join('') + '</ol>';
  const tip = (t) => '<p class="tip">' + icon('star') + '<span>' + t + '</span></p>';
  const goBtn = (href, label) => '<a class="btn small" href="' + href + '">' + label + icon('next') + '</a>';
  function helpInstall() {
    const ios = isIOS();
    const iosSteps = steps([
      '<b>Safari</b> でこのページを開く。LINE の中で開いているときは、右下の ' + kbd('…') + ' や ' + kbd('⤴') + ' から「Safariで開く」',
      '画面の下（iPad は上）の <b>共有ボタン</b> ' + kbd(icon('share')) + ' を押す',
      '下へ動かして <b>「ホーム画面に追加」</b> を押す（なければいちばん下の「アクションを編集」から追加できます）',
      '右上の <b>「追加」</b> を押す → ホーム画面に「筋トレ」のアイコンができます',
      '<b>これからはアイコンから開く</b>（ホーム画面のアプリは Safari と別なので、' + (loginAll() ? '' : '自分の名前・') + 'ログイン・文字の大きさはもう一度設定します）'
    ]);
    const andSteps = steps([
      '<b>Chrome</b> でこのページを開く。LINE の中で開いているときは、右上の ' + kbd('⋮') + ' から「ブラウザで開く」',
      '右上の ' + kbd(icon('dots')) + ' を押す',
      '<b>「ホーム画面に追加」</b>または<b>「アプリをインストール」</b>を押す',
      '<b>「インストール」</b>（または「追加」）を押す → ホーム画面に「筋トレ」のアイコンができます'
    ]);
    let h = '';
    if (isStandalone()) h += '<p class="okline">' + icon('check') + 'いまホーム画面のアプリから開いています。設定は済んでいます。</p>';
    else if (PWA.prompt) h += '<div class="toolbar"><button class="btn primary" data-act="pwa-install">' + icon('plus') + 'いますぐホーム画面に追加</button></div>';
    h += '<div class="devtabs">' + (ios ? '<h4>iPhone・iPad（あなたの端末）</h4>' + iosSteps + '<h4>Android</h4>' + andSteps : '<h4>Android' + (/Android/.test(navigator.userAgent) ? '（あなたの端末）' : '') + '</h4>' + andSteps + '<h4>iPhone・iPad</h4>' + iosSteps) + '</div>';
    return h + tip('ホーム画面から開くと、アドレスバーなしの全画面で、起動も速くなります。電波が弱くても、前に読み込んだ情報は見られます。') +
      '<p class="small-note">新しいバージョンが出ると、画面の下に「アプリの新しいバージョンがあります［更新する］」が出ます。押すだけで最新になります（入れ直しは不要）。</p>';
  }
  function helpPush() {
    const iosNeedsHome = isIOS() && !isStandalone();
    return (iosNeedsHome ? '<p class="warnline">' + icon('lock') + '<span>iPhone では、<b>ホーム画面に追加したアプリから</b>でないと通知を受け取れません（iOS 16.4 以上）。先に「ホーム画面に追加」をしてください。</span></p>' : '') +
      steps((loginAll() ? [] : ['先に <b>自分の名前</b> を選ぶ（「今週あと○回」「応援」は、選んだ名前の人に届きます）']).concat([ // 今の設定の画面の形（スイッチ）にそろえる（C-012）
        '「設定」→<b>「通知」</b>の<b>「通知を受け取る」</b>をオン → スマホの確認で <b>「許可」</b>',
        'いらない種類は、その下のスイッチで外す（押すとすぐ保存）',
        '<b>「テスト通知を送る」</b> で、数秒で届けばOK'
      ])) +
      '<table class="htable"><thead><tr><th>通知</th><th>いつ</th></tr></thead><tbody>' +
      '<tr><td><b>今週あと○回</b><small>まだ週' + goal() + '回に届いていない本人だけ</small></td><td>土曜18時・日曜9時</td></tr>' +
      '<tr><td><b>応援が届いた</b><small>だれからか・どのスタンプか</small></td><td>届いたらすぐ（続けて届いたときは1分に1回まで）</td></tr>' +
      (loginAll() ? '<tr><td><b>動画が取り消された</b><small>本人だけ。理由つき</small></td><td>取り消されたらすぐ</td></tr>' +
        '<tr><td><b>動画の確認</b><small>幹部だけ。確認待ちの動画・「審議」</small></td><td>届いたらすぐ</td></tr>' +
        '<tr><td><b>免除の申し込み</b><small>主将・副主将・管理者だけ</small></td><td>届いたらすぐ</td></tr>' +
        '<tr><td><b>みんなの動画</b><small>通知をオンにすると届きます（数が多いので、いらなければ「設定」→「通知」で外す）。だれが出したか（自分の動画は来ない）</small></td><td>だれかが出すたびにすぐ</td></tr>' +
        '<tr><td><b>免除が認められた・認められなかった</b><small>申し込んだ本人</small></td><td>決まったらすぐ</td></tr>' : '') +
      '<tr><td><b>記録の節目</b><small>本人だけ。連続達成が自己ベストに並んだ・更新した、通算○回になった</small></td><td>記録がついたとき</td></tr>' + // 設定に出る種類とそろえる（C-013）
      '<tr><td><b>新しいメニュー</b><small>自分が対象のメニューだけ</small></td><td>メニューが出たらすぐ</td></tr>' +
      '<tr><td><b>管理者へのお知らせ</b><small>管理者だけ。部員の登録・暗証番号の再発行の依頼・要望や不具合</small></td><td>届いたらすぐ</td></tr></tbody></table>' +
      '<div class="toolbar">' + goBtn('#settings/push', '通知の設定を開く') + '</div>' +
      '<details class="faq"><summary>通知が来ないとき</summary><ul class="dots">' +
      '<li>「テスト通知を送る」で届くか確かめる。届かなければ「通知を受け取る」をいったんオフにして、もう一度オン</li>' +
      '<li>「許可しない」を押してしまった：<b>Android</b> はホーム画面の「筋トレ」のアイコンを長押し →「アプリ情報」→「通知」で許可。<b>iPhone</b> は「設定」アプリ →「通知」→「筋トレ」で許可</li>' +
      '<li>省電力モード・おやすみモード（集中モード）だと遅れたり出なかったりします</li>' +
      '<li>iPhone でホーム画面のアイコンを消すと、通知の設定も消えます（追加し直して、もう一度オン）</li>' +
      '<li>機種変更したら、新しいスマホでもう一度オンにしてください</li></ul></details>';
  }
  function helpSelf() {
    const players = sortMembers(S.data.members.filter((x) => x.active && x.player));
    return '<p>自分の名前を選んでおくと、こうなります。</p><ul class="dots">' +
      '<li>ホームのいちばん上に <b>「わたし」</b>（今週あと何回・何週連続・届いた応援）が出る</li>' +
      '<li>応援スタンプを送ると、<b>あなたから届いた</b>ことが相手に伝わる</li>' +
      '<li>「今週あと○回」「応援が届いた」の <b>通知</b> を受け取れる</li></ul>' +
      '<label class="guide-self">自分の名前<span>（この端末だけ・あとで変えられます）</span><select data-act-change="pref-self"><option value="">選ばない</option>' +
      players.map((x) => '<option value="' + x.id + '"' + (PREF.self === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>' +
      tip('ログインとは関係ありません。見るだけの部員も選べます。');
  }
  function helpSections() {
    const g = goal();
    return [
      ['about', 'all', 'このアプリでできること', '全体の流れ',
        (loginAll() ? '<ul class="dots"><li>選手は、筋トレをしたらアプリで <b>2秒の動画</b> を撮って送ります。送るとその日は <b>「実施した」</b> になります</li>' +
        '<li>全員が <b>自分の名前と暗証番号でログイン</b> して使います。ログインした本人が「わたし」です</li>' +
        '<li>みんなの動画は、ホームの<b>「今日の動画」→「すべて見る」</b>で見られます。応援スタンプを送れます。筋トレしているように見えない動画があったら、動画を開いた画面の下の<b>「審議」</b>を押してください。幹部が動画を見て判断します。理由も書けます（任意）。押した人の名前と理由は幹部にだけ見えます（本人には伝わりません）。幹部は確認して取り消すこともできます</li>' +
        '<li><b>週' + g + '回以上（月曜〜日曜）がマスト</b>。ホームで「まだの人」、ランキングで回数がわかります</li>' +
        '<li>主将・副主将のメニュー・自己ベスト・称号・体重の変化・通知もあります</li></ul>' +
        '<div class="flow"><span>筋トレ<small>アプリで2秒撮る</small></span>' + icon('next') + '<span>送る<small>自動で「実施した」</small></span>' + icon('next') + '<span>みんな<small>動画・ランキングで見る</small></span></div>' :
        '<ul class="dots"><li>マネージャーが、Setlog などを見て <b>筋トレをした人に「実施した」</b>をつけます</li>' +
        '<li>部員は <b>見るだけ</b>。ログインはいりません（URLを知っていれば見られます）</li>' +
        '<li><b>週' + g + '回以上（月曜〜日曜）がマスト</b>。ホームで「まだの人」、ランキングで回数がわかります</li>' +
        '<li>主将・副主将のメニュー・自己ベスト・称号・体重の変化・応援スタンプ・通知もあります</li></ul>' +
        '<div class="flow"><span>筋トレ<small>Setlog で撮る</small></span>' + icon('next') + '<span>マネージャー<small>「実施した」を押す</small></span>' + icon('next') + '<span>みんな<small>アプリで見る</small></span></div>')],
      loginAll() ? ['shoot', 'all', '今日の1本を撮る（選手）', '2秒の動画で「実施した」・送れないとき',
        steps(['筋トレをしたら、ホームの<b>「今日の1本を撮る」</b>か下の<b>「撮る」</b>', '赤いボタンを押すと<b>2秒</b>撮ります（音なし）。日時と<b>今日の数字</b>は自動で入ります', '見返して<b>「送る」</b>（撮り直すときは「撮り直す」）。押すとすぐ、その日は<b>「実施した」</b>になります', 'メーターが「送り終わりました」になれば完了']) +
        '<ul class="dots"><li><b>iPhone</b>：送り終わるまでアプリを開いたままにしてください（閉じると、次にアプリを開いたときに続きを送ります）</li>' +
        '<li><b>Android</b>：「待たずに戻る」で閉じても、裏で送ります。ホーム画面のアイコンを<b>長押し</b>すると「今日の1本を撮る」が出ます</li>' +
        '<li>その日に一度アプリを開いていれば、<b>電波がなくても</b>撮れます（つながったら送ります）</li>' +
        '<li>電波が弱くて送れないと、画面の上に<b>「送れていない動画」</b>が出ます。電波のよいところで<b>「送る」</b>を押すと送り直せます</li>' +
        '<li>動画は<b>3か月</b>で消えます。みんなの動画は、ホームの<b>「今日の動画」→「すべて見る」</b>で見られます</li>' +
        '<li>幹部に取り消されると「実施した」が外れます。<b>その日のうちに</b>撮り直すと<b>確認待ち</b>になり、幹部が確認すると「実施した」に戻ります。次の日からはその日の分を撮り直せないので、筋トレしていたら管理者に伝えてください</li>' +
        '<li>動画が24時間届かないときも、「実施した」は自動で外れます</li></ul>' +
        tip('「今日の数字」は毎日変わる数字です。アプリのカメラで、その日に撮ったことがわかるようにしています。')] : null,
      loginAll() ? ['icon', 'all', '自分のアイコン', '絵文字・写真',
        steps(['上のバーの<b>自分のアイコン</b>（またはホームの<b>「わたし」</b>）を押して自分のページを開く → <b>「アイコンを決める」</b>', '<b>絵文字</b>と背景の色を選ぶ、または<b>写真</b>（撮る／アルバムから）を選んで、指で動かして丸に合わせる', '<b>「これにする」</b>']) +
        '<ul class="dots"><li>ランキング・動画・まだの人・部員の一覧などで、名前の横に出ます</li><li>決めていない人は、名前の頭文字が出ます</li>' +
        '<li>部のみんなが見ます。ふさわしくない写真は、管理者・マネージャーが元に戻すことがあります</li></ul>'] : null,
      ['install', 'all', 'ホーム画面に追加する', 'アプリのように1タップで開ける', helpInstall()],
      loginAll() ? null : ['self', 'all', '自分の名前を選ぶ', '「わたし」・応援・通知に使う', helpSelf()],
      ['push', 'all', '通知を受け取る', '今週あと○回・応援が届いた', helpPush()],
      ['home', 'all', 'ホームの見かた', '部全体の数字・まだの人・声をかけたい人・最近の達成',
        '<dl class="defs">' +
        '<dt>部全体の数字（赤い欄）</dt><dd>部全体の実施回数と、<b>週' + g + '回の達成率</b>。途中の週・月は、前の週・月の<b>同じ時点まで</b>と比べます。上の「週間／月間」と ' + kbd('‹') + kbd('›') + ' で期間を変えられます</dd>' +
        '<dt>週' + g + '回（マスト）まだの人</dt><dd>今週まだ届いていない人と、あと何回か。週は<b>月曜〜日曜</b>で、日曜までに' + g + '回以上で達成。<b>けがなどで免除の日</b>がある人は、免除の日数に合わせて必要な回数が減ります' + '（例：3日免除なら週' + Math.ceil(g * 4 / 7) + '回、7日とも免除ならその週は数えません）' + '</dd>' +
        '<dt>声をかけたい人</dt><dd>「連続記録がピンチ」は、先週まで週' + g + '回を2週以上続けていて、今週まだ届いていない人のうち、残りの日数に余裕がなくなってきた人（余裕が2日以下。週の初めは出ません）。幹部には「ペースが落ちている人」（先々週・先週と2週続けて届かなかった人。免除の週がある人と、部で記録を始める前の週は入りません）も出ます</dd>' +
        '<dt>ランキング</dt><dd>上位3人の表彰台（ジャージの背番号が順位）。4位から下は「すべて見る」で</dd>' +
        '<dt>最近の達成</dt><dd>この10日間に週' + g + '回を達成した人・通算○回になった人。「＋応援」から<b>応援スタンプ</b>を送ると、その人に応援が届きます' + (loginAll() ? '' : '（ログイン不要。設定で自分の名前を選ぶと、だれからかも伝わります）') + '</dd>' +
        '<dt>くわしい分析</dt><dd>FW対BK・ポジション別・達成率の分布は、ランキングの<b>「分析」</b>にあります</dd></dl>'],
      ['rank', 'all', 'ランキング・カレンダー', '並べ替え・FW／BKで絞る・○×の意味',
        '<ul class="dots"><li>上の <b>全体／FW／BK</b> で絞れます。自分の行には色が付きます</li>' +
        '<li>表の見出しの<b>「実施回数」「実施率」を押す</b>と並べ替え。<b>実施率</b>はメニュー参加の人だけ（自主トレの人は「－」）</li>' +
        '<li>上の<b>「分析」</b>で、FW対BK・ポジション別（ジャージが濃いほど1人あたりの回数が多い）・達成率の分布・集計のルール</li></ul>' +
        '<div class="legend-h">' + ['done', 'not', 'today', 'planned', 'ex', 'none'].map((k) => '<span>' + cellHtml(k) + cellOf(k)[1] + '</span>').join('') + '</div>' +
        tip('「×（実施していない）」はメニューの対象日に記録がなかった日です。翌日から×になります。')],
      ['member', 'all', '部員のページ', '記録・自己ベスト・称号・マックス・体重・届いた応援',
        '<p>ランキングやカレンダーの<b>名前を押す</b>と開きます。</p><ul class="dots">' +
        '<li>上に<b>今週・今月</b>の回数と、週' + g + '回の連続達成。その下をタブで分けています</li>' +
        '<li><b>記録</b>：月ごとのカレンダーと履歴、免除</li>' +
        (loginAll() ? '<li><b>やった種目</b>：残したやったメニューの、種目ごとの重さの推移と自己ベスト（本人と幹部だけに出ます）</li>' : '') +
        '<li><b>実績</b>：自己ベスト（通算・いちばん長い連続・いちばん多い月／週）、<b>称号のメダル</b>（全' + L.badgeList(g).length + '種。押すと取った日と応援）、届いた応援</li>' +
        '<li><b>MAX・体重</b>：ベンチプレス・スクワット・デッドリフトのマックス（自分で入れられます）、体重のグラフ（入力は幹部）、目標体重、重さの目安（ExRx の基準の 基本・目標・上級）</li></ul>'],
      ['cheer', 'all', '応援スタンプを送る', loginAll() ? '「＋」から9種類' : '「＋」から9種類。ログインなしでOK',
        steps(['ホームの<b>「最近の達成」</b>の「＋応援」、または部員ページの<b>称号</b>の下のスタンプを押す', '数字が増えれば送れています。<b>もう一度押すと取り消し</b>', '相手が通知をオンにしていれば、すぐに「応援が届きました」が届きます']) +
        tip((loginAll() ? 'ログインした人の名前で「○○さんから」と伝わります（見るだけの人は名前なし）。' : '自分の名前を選んでおくと「○○さんから」と伝わります。') + '自分あてのスタンプは押せません。')],
      loginAll() ? ['new', 'all', '新しくなったところ', '動画で記録・全員ログイン・アイコン・免除の申し込み',
        '<ul class="dots"><li><b>動画で「実施した」</b>：選手は筋トレをしたらアプリで2秒の動画を送ります。送るとその日は「実施した」になります（マネージャーが押さなくてよくなりました）</li>' +
        '<li><b>全員ログイン</b>：自分の名前と暗証番号で登録して使います。ログインした本人が「わたし」です</li>' +
        '<li><b>みんなの動画</b>：ホームの「今日の動画」→「すべて見る」で、その日の動画が見られます。応援スタンプを送れます。筋トレしているように見えない動画があったら「審議」を押してください。幹部が動画を見て判断します</li>' +
        '<li><b>アイコン</b>：自分のページで、絵文字か写真のアイコンを決められます</li>' +
        '<li><b>免除の申し込み</b>：けが・病気・試験で休むときは、自分のページから申し込めます。主将・副主将（または管理者）が認めると免除になります</li>' +
        '<li><b>カレンダーから動画</b>：自分のページのカレンダーで、印のある日を押すと、その日の動画が開きます</li>' +
        '<li><b>見るだけの人</b>：監督・コーチ・OB などは「見るだけ」でログインできます</li>' +
        '<li>フォームの動画・やり方とポイント・応援スタンプ・画面の案内は、これまでどおり使えます</li></ul>'] :
      ['new', 'all', '新しくなったところ', '画面の案内・フォーム動画・やり方とポイント',
        '<ul class="dots"><li><b>画面で案内</b>：実際の画面の上で、場所を光らせて使い方を案内します。この「使い方ガイド」の上の<b>「画面で案内を見る」</b>から、立場ごとに見られます</li>' +
        '<li><b>フォームの動画</b>：メニューの種目の横の<b>「フォーム」</b>で、アプリの中で動画が流れます。<b>「種目一覧」</b>（「メニュー」の上の切り替えの右・ホームのいちばん下）で、部位や器具で絞って探せます</li>' +
        '<li><b>やり方とポイント</b>：種目を押すと、動画と一緒に短い説明が出ます（SAVAS・LIFE FIT の説明をまとめたもの）</li>' +
        '<li><b>マシンの動画</b>：ジムのマシン37台の使い方の動画を登録できるようになりました（主将・副主将）</li>' +
        '<li><b>器具の目印</b>：ダンベル・ベンチなどを使う種目に目印。目印がなければ自重でできます</li>' +
        '<li>ホームの<b>「最近の達成」</b>の<b>「＋応援」</b>から、スタンプで応援できます</li>' +
        '<li>「こうしてほしい」「おかしい」は、<b>「設定」→「要望・不具合を送る」</b>から</li></ul>'],
      ['view', 'all', '見やすくする', '文字の大きさ・ダークモード',
        '<p>「設定」→「' + (loginAll() ? '' : '自分の名前・') + '見やすさ」で変えられます（この端末だけ）。</p><ul class="dots"><li><b>文字の大きさ</b>：小・標準・大・特大</li><li><b>画面の明るさ</b>：ライト（はじめはこれ）・ダーク・スマホに合わせる</li></ul>' +
        '<div class="toolbar">' + goBtn('#settings', '設定を開く') + '</div>'],
      loginAll() ? ['ops', 'all', '戻る・入れかけ・電波がないとき', '開いた画面の閉じ方・続きから入れる・動画を続けて見る',
        '<ul class="dots"><li><b>スマホの「戻る」</b>：開いている入力画面や動画だけが閉じます。一覧に戻ると、見ていた場所のままです</li>' +
        '<li><b>入れかけ</b>：保存しないで閉じても、<b>15分</b>は同じ画面を開くと続きから入れられます（やったメニューは2週間）。いらないときは「捨てる」</li>' +
        '<li><b>動画を続けて見る</b>：開いた動画を<b>左に払う</b>と次の人、右に払うと前の人</li>' +
        '<li><b>電波がないとき</b>：やったメニューは「保存」を押しておくと、つながったときに自動で保存します（それまではホームに「未保存」と出ます）。動画も、その日に一度アプリを開いていれば撮れて、つながったら送ります</li>' +
        '<li><b>消しまちがえたとき</b>：やったメニューの種目・セットは、消したすぐあとに「元に戻す」が出ます</li></ul>'] : null,
      // AIに聞く（2.32.0-t17）。この文はAIにも「アプリの使い方」として送るので、AI自身の使い方（熟考・履歴・ファイルなど）を聞かれても答えられる
      aiOn() ? ['ai', 'all', 'AIに聞く', '聞き方・記録の下書き・熟考・履歴',
        steps(['どの画面からでも、上のバーの<b>「AI」</b>を押す', '聞きたいことを書いて送る（<b>「たとえば」「次に聞くなら」</b>のボタンでも聞けます）', 'わからないところは AI が聞き返すので、ボタンか文で答える']) +
        '<ul class="dots"><li><b>記録の下書き</b>：「今日ベンチ80kgを5回3セット」のように伝えるか、記録の写真を付けると、やったメニュー・マックスの下書きができます。開いた画面で確かめて「保存」を押すまで、記録には入りません</li>' +
        '<li><b>免除・要望</b>：「来週の月〜水は試験で休む」で免除の申し込み、「ここがおかしい」で要望・不具合の下書きができます。確かめてから申し込む・送ります</li>' +
        '<li><b>グラフ・画面の案内</b>：「マックスの伸びを見せて」でグラフ、「○○はどこ？」でその画面を開いて場所を光らせます</li>' +
        '<li><b>熟考</b>：入力欄の「熟考」を押すと、時間をかけて深く考えます（3〜5分かかることがあります）</li>' +
        (aiFilesOk() ? '<li><b>ファイル</b>：入力欄の「＋」で、写真・動画（3分まで）・音声・PDF・テキストを1回3つまで付けられます。Google に48時間置かれます</li>' : '') +
        '<li><b>直す・作り直す</b>：質問の左の ✎ で質問を直す、答えの下の「作り直す」で短く・くわしく・やさしくできます。前の答えは新しいものに置きかわります</li>' +
        '<li><b>止める</b>：待っている間は、送るボタンが■になります。止めても、できた答えは「履歴」に入ります</li>' +
        '<li><b>履歴</b>：前の会話を見返す・さがす・題を変える・消す（「…」から）。消すと中身も消えます</li>' +
        '<li><b>「Google 側が混んでいる」</b>と出ても、自分が使った回数とは関係ありません。別の AI に切りかえて答えます。<b>「今日の上限」</b>は部全体で使い切ったときで、夕方5時ごろ（夏は4時ごろ）戻ります</li></ul>' +
        tip('質問と一緒に、自分の記録と部のメニューを Google の Gemini に送ります。名前は「部員A」などにかえ、免除は期間だけ送ります（理由は送りません）。アプリで会話を見られるのは自分だけですが、部のスプレッドシートを開ける人は記録を見られます。')] : null,
      loginAll() ? ['exempt', 'all', 'けが・病気・試験で休むとき', '免除を申し込む',
        steps(['自分のページ（上のバーの<b>自分のアイコン</b>）の上にある<b>「免除を申し込む」</b>', '期間・理由（けが・病気・試験など）・メモを入れて<b>「申し込む」</b>', '<b>主将・副主将</b>が認めると「免除」になります（通知が届きます）']) +
        '<p>免除の日数に合わせて、その週に必要な回数が減ります' + '（例：3日免除なら週' + Math.ceil(g * 4 / 7) + '回、7日とも免除ならその週は数えません）' + '。免除の日はメニューの×にもなりません。</p>' +
        '<ul class="dots"><li>2週間前の分まで申し込めます。それより前や、幹部に直接頼みたいときは、マネージャーに伝えてください</li>' +
        '<li>申し込み中なら<b>「取り消す」</b>で取り消せます。認められなかったときは、理由が届きます</li></ul>' +
        tip('理由とメモは、幹部（管理者・マネージャー・主将・副主将）にしか見えません（みんなの画面には「免除」とだけ出ます）。')] :
      ['exempt', 'all', 'けが・病気で休むとき', '免除してもらう',
        '<p>けが・病気・就活などで筋トレできない期間は、<b>マネージャーに伝えてください</b>。「免除」に登録されると、免除の日数に合わせてその週に必要な回数が減ります' + '（例：3日免除なら週' + Math.ceil(g * 4 / 7) + '回、7日とも免除ならその週は数えません）' + '。免除の日はメニューの×にもなりません。</p>' +
        tip('免除の理由やメモは、幹部にしか見えません（みんなの画面には「免除」とだけ出ます）。')],
      loginAll() ? ['exjudge', 'all', '免除の申し込みを認める（主将・副主将）', '主将・副主将と管理者',
        steps(['申し込みが届くと、ホームに<b>「免除の申し込みが○件」</b>が出ます（通知の「免除の申し込み」をオンにすると、通知も届きます。押すと、申し込みの画面がそのまま開きます）', '期間・理由・メモを見て<b>「認める」</b>か<b>「認めない」</b>（まちがい防止で、2回押すと決まります）', '認めないときは理由を書くと、本人に届きます']) +
        '<ul class="dots"><li>主将・副主将は、会計アプリの名簿の<b>役割</b>が「主将」「副主将」の人です（交代は、名簿の役割を変えるとそのまま反映されます）</li>' +
        '<li>自分の申し込みは、ほかの主将・副主将（または管理者）が認めます</li>' +
        '<li>認めた免除を外すときは、マネージャーか管理者に頼んでください（その人のページの免除の「取り消す」）</li></ul>'] : null,
      ['faq', 'all', 'よくある質問', '記録がちがう・数え方・古いまま',
        '<dl class="defs"><dt>自分の記録がちがう</dt><dd>管理者に伝えてください（「実施した」の追加・取り消しは管理者ができます）</dd>' +
        (loginAll() ? '<dt>動画を送ったのに「実施した」にならない</dt><dd>画面の上に「送れていない動画」が出ていれば<b>「送る」</b>。取り消された日に撮り直した動画は、幹部が確認するまで<b>確認待ち</b>です</dd>' +
          '<dt>動画が取り消された</dt><dd>通知かホームに理由が出ます。その日のうちなら撮り直せます（確認待ちになります）</dd>' +
          '<dt>暗証番号を忘れた</dt><dd>選手は管理者に「登録を消して」と伝えると、もう一度登録できます</dd>' +
          '<dt>要望や不具合を伝えたい</dt><dd>「設定」→ <b>「要望・不具合を送る」</b>。同じ画面の下で、前に送ったものが「対応済み」になったか見られます</dd>' : '') +
        '<dt>週' + g + '回の「週」はいつから？</dt><dd>月曜〜日曜です。月曜にその週の回数が0に戻ります</dd>' +
        '<dt>自主トレの人の実施率が「－」</dt><dd>実施率は主将・副主将のメニューに参加している人だけ。自主トレの人は回数で見ます</dd>' +
        '<dt>情報が古いまま</dt><dd>画面を<b>いちばん上で下に引っぱる</b>と最新になります。ホーム画面のアプリで「アプリの新しいバージョンがあります」が出たら「更新する」</dd>' +
        '<dt>機種変更した</dt><dd>新しいスマホでホーム画面に追加し直して、' + (loginAll() ? 'ログイン' : '自分の名前') + '・通知をもう一度</dd></dl>'],
      // 幹部
      loginAll() ? ['login', 'all', 'ログイン・暗証番号', 'はじめての登録・忘れたとき',
        steps(['アプリを開くと<b>ログインの画面</b>。名前の一覧から<b>自分</b>を選ぶ', 'はじめての人は、自分だけの<b>暗証番号</b>（半角6文字以上）を決めて<b>「登録してはじめる」</b>。2回目からはその暗証番号でログイン', 'マネージャー・主将・副主将も同じ。<b>管理者</b>と<b>見るだけの人</b>だけは、管理者からもらった暗証番号でログインし、最初に自分の暗証番号に変える']) +
        '<ul class="dots"><li>アプリを開くたびに、ログインの期限が<b>半年</b>のびます</li>' +
        '<li>忘れたとき：管理者に<b>「登録を消して」</b>と伝える → もう一度登録できます（マネージャー・主将・副主将も同じ）。管理者はログイン画面の<b>「出し直しを頼む」</b></li>' +
        '<li>5回まちがえると15分ログインできません（続けてまちがえると、1時間・1日と長くなります）</li><li>ほかの人の名前で登録しないでください（管理者が消します）</li>' +
        '<li>iPhone は、ホーム画面に追加したアプリと Safari でログインが別です</li></ul>'] :
      ['login', 'staff', 'ログインする', '暗証番号・忘れたとき',
        steps(['「設定」→ <b>「ログイン」</b>', '自分の名前を選び、<b>暗証番号</b>を入れる（最初は管理者からもらった番号）', '最初のログインでは、<b>自分だけの暗証番号（半角6文字以上）</b>に変える']) +
        '<ul class="dots"><li>忘れたとき：ログイン画面の<b>「暗証番号を忘れたとき」</b>→ 名前を選んで依頼 → 管理者が新しい番号を出してくれます</li>' +
        '<li>5回まちがえると15分ログインできません（続けてまちがえると、1時間・1日と長くなります）</li><li>なくしたスマホは「設定」→「ログインしている端末」からログアウトできます</li></ul>'],
      loginAll() ? ['clipcheck', 'manager', '動画を確認する', '確認待ち・審議・取り消す',
        steps(['ホームの<b>「確認が要る動画」</b>を押す（または「今日の動画」→「すべて見る」→上の<b>「確認」</b>。数字は確認が要る本数）', '<b>確認待ち</b>（取り消された日に撮り直した動画）は、見て<b>「確認して『実施した』に」</b>', '部員が<b>「審議」</b>を押した動画は、見て<b>「問題なし」</b>か<b>「取り消す」</b>（理由は本人に届きます）。だれが押したかと、書いてあれば審議の理由が、動画を開いた画面に出ます', '1本終わると、<b>次の動画</b>がそのまま開きます']) +
        '<ul class="dots"><li>取り消すと、その日の「実施した」が外れます</li><li>動画が24時間届かなかった日は、自動で取り消されます</li></ul>'] : null,
      ['record', loginAll() ? 'admin' : 'manager', '実施記録をつける', '押すだけ・まとめて・確認して保存',
        steps(['下の <b>「記録」</b> を開く（日付は今日。' + kbd('‹') + ' で前の日にもつけられます）', 'やった人の <b>「実施した」</b> を押す（もう一度押すと戻る）', '<b>「保存する」</b>→ 内容を確かめて <b>「この内容で保存」</b>']) +
        '<ul class="dots"><li>押していない人は「実施していない」になります（メニューの対象日だけ。翌日から）</li>' +
        '<li>並び順：ポジション・学年・名前・<b>最近やった順</b>（よくやる人が上）</li>' +
        '<li>ほかのマネージャーがつけた記録は鍵マーク（変えるのは管理者）</li>' + (loginAll() ? '<li>動画を送った人は自動で「実施した」になっています（<b>動画</b>の印）。ここでは、動画を送れなかった人の分などをつけます。動画の「実施した」を外すときは、動画を取り消します</li>' : '') + '</ul>'],
      ['week', loginAll() ? 'admin' : 'manager', '1週間まとめて記録・修正', '表で7日分を一度に',
        steps(['「記録」の画面の <b>' + icon('more') + 'その他</b> →<b>「1週間まとめて記録」</b>', '部員×7日の表のマスを押すと「実施した」⇔「なし」が切り替わる（青い枠は未保存）', '<b>保存する</b>。週' + g + '回に届いた人がいると紙吹雪が出ます']) +
        tip('記録し忘れた日をあとからまとめて入れるときに便利です。左右の矢印で前の週に移れます。')],
      ['trash', loginAll() ? 'admin' : 'manager', 'まちがえて取り消したとき', '取り消した記録を戻す',
        steps(['「記録」の上の <b>「その他」</b>→<b>「取り消した記録」</b>', '戻したい記録の <b>「戻す」</b>']) + tip('マネージャーは自分が取り消したものだけ戻せます。ほかは管理者へ。')],
      ['exreg', 'manager', '免除を登録する', 'けが・病気の期間',
        steps(['部員のページを開く →「免除」の <b>「免除を追加」</b>', '開始日・終了日・理由（メモは任意）を入れて <b>「登録する」</b>']) +
        (loginAll() ? '<ul class="dots"><li>選手は自分で免除を申し込めます。<b>主将・副主将</b>（または管理者）が認めると、ここに「本人の申し込み」と出ます</li><li>申し込みから決まった免除は、マネージャーも「取り消す」で外せます</li></ul>' : '') +
        tip('部全体のオフ（試験期間・合宿など）は管理者が「設定」から登録します。')],
      ['body', 'staff', '体重を入れる', 'まとめて／1人ずつ',
        steps(['「部員」のいちばん上の <b>「体重をまとめて入れる」</b>（1人だけなら部員ページの「入れる」）', '測定日を選び、測った人だけ体重を入れる → <b>「保存」</b>']) + tip('うすい数字は、その日にもう入れてある体重です。同じ日にもう一度入れると、入れた項目だけ書きかえます（空の項目は前のまま）。数値は部員みんなが見られます（メモは幹部だけ）。')],
      ['line', 'manager', 'LINEで「まだの人」を送る', '文章を自動で作る',
        steps(['ホーム（週間・今週）の「週' + g + '回（マスト）まだの人」の下', '<b>「LINE用の文章をコピー」</b>→ LINEに貼る、または <b>「LINEで送る」</b>']) + tip('月間のホームでは、MVP・皆勤などの<b>表彰の文章</b>もコピーできます。')],
      ['menu', 'leader', 'メニューを作る', '対象・よく使う種目・動画',
        steps(['「メニュー」→ <b>「メニューを作成」</b>', '実施予定日と <b>対象</b>（全体／FW／BK、またはポジション）を選ぶ。対象人数の目安が出ます', 'メニュー名と内容を書く。<b>「よく使う種目から足す」</b>で押すだけで種目と回数の目安が入ります', '<b>「メニューを登録」</b>。内容に入れた種目にフォームの動画（部の種目か辞典）があれば、自動で「フォーム」ボタンが付きます（内容の下に「動画あり／なし」が出ます）']) +
        tip('対象は「メニュー参加」の人だけ。自主トレの人は入りません。')],
      ['exvideo', 'all', '種目のフォーム動画', '部位別に探す・やり方とポイント・登録（主将・副主将）',
        '<ul class="dots"><li>メニューを開くと、動画のある種目の行に <b>' + icon('play') + 'フォーム</b> ボタンがあります。押すと<b>アプリの中で</b>動画が流れます（Instagram・YouTube。ほかのサイトの動画はそのサイトで開きます）</li>' +
        '<li>器具（ダンベル・バーベル・ケトルベル・チューブ・ベンチ・椅子など）を使う種目には <span class="gear">' + icon('menu') + 'ダンベル</span> のような目印が付きます。目印がなければ自重でできます</li>' +
        '<li><b>「種目一覧」</b>で、<b>部位別</b>（胸・肩・背中・腕・腹・脚・尻・首・全身）に探せます。種目を押すと、動画・<b>効く筋肉の図</b>・<b>やり方・ポイント・気をつけること</b>（部で書いた説明）・その種目が入っている今後のメニューが見られます。SAVAS・マシンの動画から登録した種目には、動画元の説明を短くまとめたものが最初から入っています</li>' +
        '<li><b>「種目一覧」</b>（「メニュー」の上の切り替えの右・ホームのいちばん下）：種目辞典の約970種目を、<b>部位・器具</b>で絞ったり、<b>名前順・メニューに多い順・自分がよくやる順</b>に並べたりできます。自分が記録したことのある種目には、記録した日数の印が付きます。種目のページには<b>自分の記録</b>（日数・最後の日・いちばん重い回）も出ます</li></ul>' +
        '<h4>登録する（主将・副主将・管理者）</h4>' +
        steps(['<b>「種目一覧」</b>のいちばん上の <b>「SAVASの動画から選ぶ」</b>で、明治 SAVAS「筋トレ辞典」の動画（365本）からまとめて登録できます。同じ名前で別の動画があるものは「②」「③」が付いています。部のメニューに出てくる種目は最初から選んであります', 'ジムのマシン（チェストプレス・ラットプルダウン・レッグプレス・ハックスクワットなど37台）は <b>「マシンの動画から選ぶ」</b>で、LIFE FIT「マシンの使い方」の動画と、やり方とポイントをまとめて登録できます', '1つずつ入れるときは <b>「種目を登録」</b>（「動画がまだない種目」を押すと名前が入ります）', '種目名・動画のURL・<b>部位</b>・<b>器具</b>・<b>やり方とポイント</b>（1行に1つ）を入れて保存。「SQ」などの <b>別の書き方</b> も入れておくと、その書き方のメニューにも出ます']) +
        tip('1回登録すれば、その種目が入っているメニュー（これまで・これからの全部、型も）に出ます。メニューの「トレーニング内容」で、行の頭が種目名になっていれば合います（「スクワット 5×5」もOK）。')],
      ['tpl', 'leader', '型と繰り返し', '毎週のメニューを自動で作る',
        steps(['「メニュー」→ <b>「型」</b>→ <b>「型を作る」</b>（今あるメニューの「型にする」からも）', '<b>繰り返す曜日</b>を選ぶ → 4週間先まで自動で作られます（先の分は毎日、自動で足されます）', '型を直すと、手で直していない今日以降の分もそろいます']) +
        '<ul class="dots"><li>曜日を選ばなければ、作るときに「型から作る」で選ぶだけの型になります</li><li>1回だけ別の日にしたいとき：メニューを開いて <b>「別の日にコピー」</b></li></ul>'],
      ['selfrec', 'leader', '自主トレのおすすめ', '型に印を付けて、みんなに見せる',
        steps(['「メニュー」→ <b>「型」</b>で型を作る（または開いて編集）', '<b>「自主トレのおすすめとして、部員みんなに見せる」</b>に印を付けて保存', 'メニュー画面の上に、横に並んで出ます' + (loginAll() ? '（部員みんなに見えます）' : '（ログインしていない部員にも見えます）') + ''])],
      ['archive', 'leader', '主将・副主将の引き継ぎ', 'これまでのメニューを全部見る',
        steps(['「メニュー」→ <b>「これまでのメニュー一覧（引き継ぎ）」</b>', '種目名で探す・作った人で絞る。いいメニューは <b>「型にする」</b>', '<b>「表（CSV）で保存」</b>で、Excel やスプレッドシートに残せます'])],
      ['members', 'admin', '部員の管理', '追加・まとめて編集・進級',
        '<ul class="dots"><li><b>まとめて編集</b>：ポジション（メイン・サブ）と取り組み方を一度に</li><li><b>一覧を貼り付け</b>：「名前, PR, 参加」の形で何人でも</li>' +
        '<li><b>進級</b>：新年度に1回。1年→2年…、4年・M2は卒業／進学／そのままを選ぶ（留年は「そのまま」）</li><li>名簿は会計アプリと共通です</li></ul>'],
      loginAll() ? ['regs', 'admin', '部員の登録・主将と副主将・見るだけの人', 'だれが登録したか・登録を消す・免除を認める人・監督やOB',
        '<ul class="dots"><li>「設定」→ <b>「部員の登録」</b>：だれが登録したか（人数とまだの人）。本人ではない登録や、暗証番号を忘れた人は<b>「登録を消す」</b>→ 本人がもう一度登録できます（部員の編集画面にもあります）</li>' +
        '<li>会計アプリの名簿の<b>役割</b>が「主将」「副主将」の人は、メニューを作れて、選手の免除の申し込みを認められます（ログインは選手と同じく、本人が暗証番号を決めて登録）</li>' +
        '<li>「設定」→ <b>「見るだけの人」</b>：監督・コーチ・OB などを追加すると、最初の暗証番号が出ます。本人に直接伝えてください</li>' +
        '<li>アイコンがふさわしくないときは、その人のページで<b>「アイコンを元に戻す」</b></li></ul>'] : null,
      ['roles', 'admin', '役職の交代・暗証番号', '新年度の主将・副主将・マネージャー',
        (loginAll()
          ? steps(['主将・副主将・マネージャーの交代は、<b>会計アプリの名簿の「役割」</b>を変える（筋トレアプリにもそのまま反映。本人は自分の暗証番号のまま）', '管理者を変えるときは「設定」→ <b>「役職をまとめて付け替え」</b>で選んで保存 → 新しく管理者にした人で、まだ登録していない人には<b>最初の暗証番号</b>が出るので本人に伝える'])
          : steps(['「設定」→ <b>「役職をまとめて付け替え」</b>', '新しい主将・副主将・マネージャーを選んで保存 → <b>最初の暗証番号</b>がまとめて出るので本人に伝える'])) +
        '<ul class="dots"><li>暗証番号の<b>再発行の依頼</b>はホームと設定に出ます →「発行」</li><li>通知の「暗証番号の再発行の依頼」をオンにすると、スマホにも届きます</li></ul>'],
      ['settings', 'admin', '部のルールの設定', loginAll() ? '週の目標回数・オフ期間' : '週の目標回数・オフ期間・合言葉',
        '<ul class="dots"><li><b>週の目標回数</b>：いまは週' + g + '回（1〜7回）</li><li><b>部全体のオフ期間</b>：試験期間・合宿など、全員の目標をなしに</li>' +
        (loginAll() ? '' : '<li><b>閲覧の合言葉</b>：設定すると、知っている人だけ見られる</li>') + '<li><b>操作履歴</b>：だれが・いつ・何を変えたか</li></ul>']
    ];
  }
  /** 使い方ガイドの上：その立場の「画面で案内」 */
  function tourCard(role) {
    const key = role === 'all' ? 'all' : role, t = TOURS[key];
    if (!t) return '';
    const ok = !t.perm || can(t.perm);
    const what = (loginAll()
      ? { all: 'わたし・今日の1本・みんなの動画と審議・今日のメニュー・まだの人・ランキング・応援・免除の申し込み・フォームの動画', manager: '動画の確認・LINEで知らせる・免除', leader: 'メニューの作り方・型・部の種目の登録', admin: '部員・部員の登録・見るだけの人・役職の付け替え・要望・部のルール・操作履歴' }
      : { all: 'ホーム・ランキング・メニューとフォーム動画・応援・要望の送り方', manager: '記録のつけ方・1週間まとめて・免除・LINEで知らせる', leader: 'メニューの作り方・型・部の種目の登録', admin: '部員・役職の付け替え・要望・部のルール・操作履歴' })[key];
    return '<div class="tourcard"><span class="tourcard-i" aria-hidden="true">' + icon('play') + '</span><span class="tourcard-t"><b>画面で案内を見る（1分）</b><small>' + what + '</small></span>' +
      (ok ? '<button class="btn small primary" data-act="tour-start" data-v="' + key + '">はじめる</button>' : '<span class="tourcard-n">' + t.name + 'でログインすると見られます</span>') + '</div>';
  }
  function vHelp() {
    if (!S.helpRole) { const m = me(), p = m && m.perm === 'captain' ? 'leader' : m && m.perm; S.helpRole = p && HELP_ROLES.some((x) => x[0] === p) ? p : 'all'; } // 選手・見るだけの人は「みんな」
    const role = S.helpRole, open = S.route.arg || '';
    const show = (r) => role === 'all' ? r === 'all' : (r === role || r === 'staff' || (role === 'admin' && r !== 'all'));
    let h = '<div class="sub-h"><a class="ibtn" href="#settings" data-act="go-back" aria-label="戻る">' + icon('back') + '</a><h1>使い方ガイド</h1></div>' +
      '<div class="fbar"><div class="seg small help-seg" role="group" aria-label="だれ向け">' + HELP_ROLES.map((x) => '<button data-act="help-role" data-v="' + x[0] + '" aria-pressed="' + (role === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>' +
      // 使い方動画：全員ログイン版は1分（ログイン・撮る・見る・自分のページ。howto-login）、前の版は40秒
      '<button class="howvid" data-act="video-open" aria-label="' + howtoLen() + 'でわかる使い方の動画を全画面で再生"><span class="hv-thumb"><img src="' + howtoSrc('jpg') + '" alt="" width="132" height="235"><span class="hv-play" aria-hidden="true">' + icon('play') + '</span></span>' +
      '<span class="howvid-t"><b>' + howtoLen() + 'でわかる使い方</b><small>' + (loginAll() ? 'ログイン・今日の1本を撮る・みんなの動画とランキング・自分のページ' : 'ホーム・ランキング・自分の名前・応援・フォーム動画・要望の送り方') + '（音はありません）</small><span class="hv-go">' + icon('play') + '全画面で見る</span></span></button>' +
      (aiOn() ? aiVidBtn(true) : '') +
      (role === 'all' ? '<p class="note is-top">知りたいところを押すと開きます。マネージャー・主将・副主将・管理者の使い方は、上で切り替えてください。</p>' : '<p class="note is-top">ログインしてできることです。みんな向けの使い方は「みんな」にあります。</p>') +
      tourCard(role) +
      '<div class="help">';
    // マネージャー・主将・副主将の画面は、その立場だけの使い方を先に（幹部共通のものはあと）
    const secs = helpSections().filter((x) => x && show(x[1]));
    if (role === 'manager' || role === 'leader') secs.sort((a, b) => (a[1] === role ? 0 : 1) - (b[1] === role ? 0 : 1));
    secs.forEach((x, i) => {
      h += '<details class="hsec" id="h-' + x[0] + '"' + (open === x[0] ? ' open' : '') + '><summary><span class="hnum">' + (i + 1) + '</span><span class="ht"><b>' + x[2] + '</b><small>' + x[3] + '</small></span></summary><div class="hb">' + x[4] + '</div></details>';
    });
    h += '</div><div class="toolbar center"><button class="btn" data-act="guide">はじめの紹介をもう一度見る</button></div>';
    return h;
  }

  /** 使い方の動画を全画面で再生する（黒い画面いっぱい。×・画面の外・戻るボタン・Esc で閉じる） */
  const howtoSrc = (ext) => (loginAll() ? 'media/howto-login.' + ext + '?v=4' : 'media/howto.' + ext + '?v=3');
  function howtoLen() { return loginAll() ? '1分' : '40秒'; }
  // 2.32.0-t16：AIでできること（2分14秒・字幕＋BGM。dev/ai-howto-*.js/py で作る）。こちらは音あり（開くと音が出る。消すのは動画の消音ボタン）
  const AI_VID = { src: (ext) => 'media/ai-howto.' + ext + '?v=2', len: '2分', t: 'AIでできること' };
  /** AIの動画を開くボタン（使い方ガイド・AIの画面）。wide：使い方ガイドの大きいカード */
  function aiVidBtn(wide) {
    if (!wide) return '<button type="button" class="ai-vid" data-act="video-open" data-v="ai">' + icon('play') + '<span>' + AI_VID.len + 'の動画で、できることを見る</span></button>';
    return '<button class="howvid" data-act="video-open" data-v="ai" aria-label="' + AI_VID.len + 'でわかる、' + AI_VID.t + 'の動画を全画面で再生"><span class="hv-thumb"><img src="' + AI_VID.src('jpg') + '" alt="" width="132" height="235" loading="lazy"><span class="hv-play" aria-hidden="true">' + icon('play') + '</span></span>' +
      '<span class="howvid-t"><b><span class="nw">' + AI_VID.len + 'でわかる、</span><span class="nw">' + AI_VID.t + '</span></b><small>聞き方・熟考・ファイルを付ける・記録や免除の下書き・グラフ・画面の案内（音楽が流れます）</small><span class="hv-go">' + icon('play') + '全画面で見る</span></span></button>';
  }
  function openVideo(kind) {
    closeVideo();
    const ai = kind === 'ai';
    const src = ai ? AI_VID.src : howtoSrc, label = ai ? AI_VID.len + 'でわかる、' + AI_VID.t : howtoLen() + 'でわかる使い方';
    const el = document.createElement('div');
    el.className = 'vplayer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label);
    el.innerHTML = '<video src="' + src('mp4') + '" poster="' + src('jpg') + '" controls autoplay playsinline' + (ai ? '' : ' muted') + '></video>' +
      '<button class="vp-x" data-act="video-close" aria-label="閉じる">×</button>';
    el.addEventListener('click', (ev) => { if (ev.target === el) closeVideo(); });
    document.body.appendChild(el);
    document.body.classList.add('sheet-open');
    const v = el.querySelector('video');
    v.addEventListener('ended', () => { setTimeout(() => { if (el.isConnected) closeVideo(); }, 600); });
    const p = v.play(); if (p && p.catch) p.catch(() => { if (ai && !v.muted) { v.muted = true; const q = v.play(); if (q && q.catch) q.catch(() => {}); } }); // 音つきで始められないときは、音なしで始める（消音ボタンで音を出せる）
  }
  function closeVideo() {
    const el = $('.vplayer:not(.out)');
    if (!el) return;
    const v = el.querySelector('video'); if (v) v.pause();
    const fr = el.querySelector('iframe'); if (fr) fr.src = 'about:blank';
    el.classList.add('out');
    setTimeout(() => el.remove(), reduceMotion() ? 0 : 200);
    // うしろの画面を動かさない印は、ほかの画面（シート・「新しくなったところ」）が出ていれば残す（2.32.0-t17：お知らせから動画を開いて閉じると、うしろが動いていた）
    if (!$('#sheet-root').innerHTML && !$('#guide-root').innerHTML) document.body.classList.remove('sheet-open');
    naviWatch(); // 「戻る」でも閉じる：45-back.js（2.33.0 から、ほかのシートなどと同じ仕組み）
  }
  /** アプリの中で再生できる形（埋め込み）に直す。Instagram と YouTube。ほかは null（外で開く） */
  function embedUrl(url) {
    const s = String(url || '');
    let m = s.match(/^https:\/\/(?:www\.)?instagram\.com\/(reel|p|tv)\/([A-Za-z0-9_-]+)/);
    if (m) return { kind: 'ig', src: 'https://www.instagram.com/' + (m[1] === 'tv' ? 'p' : m[1]) + '/' + m[2] + '/embed/' };
    m = s.match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    if (m) return { kind: 'yt', src: 'https://www.youtube-nocookie.com/embed/' + m[1] + '?autoplay=1&playsinline=1&rel=0' };
    return null;
  }
  /** フォームの動画をアプリの中で再生（全画面の黒い画面）。埋め込めないリンクは今までどおり外で開く */
  function playForm(url, name, ev) {
    const e = embedUrl(url);
    if (!e) return false;
    if (ev) ev.preventDefault();
    closeVideo();
    const el = document.createElement('div');
    el.className = 'vplayer fplayer ' + e.kind; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', (name || 'フォーム') + 'の動画');
    el.innerHTML = '<div class="fp-h"><b>' + esc(name || 'フォームの動画') + '</b></div>' +
      '<div class="fp-box"><iframe src="' + esc(e.src) + '" title="' + esc(name || 'フォーム') + 'の動画" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' +
      '<a class="fp-out" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + (e.kind === 'ig' ? 'Instagram' : 'YouTube') + 'で開く</a>' +
      '<button class="vp-x" data-act="video-close" aria-label="閉じる">×</button>';
    el.addEventListener('click', (ev2) => { if (ev2.target === el || ev2.target.classList.contains('fp-box')) closeVideo(); });
    document.body.appendChild(el);
    if (e.kind === 'ig') fitInsta(el);
    document.body.classList.add('sheet-open');
    return true;
  }
  /** Instagram の埋め込みから「動画だけ」を切り抜いて見せる。
   *  埋め込みの中身：上に約54pxの名前の帯、その下に幅W×高さ1.25Wの枠があり、9:16の動画が真ん中に入っている（下は「いいね」など）。
   *  外からは中身をさわれないので、iframe をずらして、動画の部分だけが見える窓をつくる */
  const IG_HEAD = 54, IG_MIN = 326, IG_MAX = 540;
  let sbW = -1;
  /** 画面の横に場所をとるスクロールバーの幅（スマホは0。パソコンは15pxほど。埋め込みの中にも出るので、そのぶん枠が細くなる） */
  function scrollbarW() {
    if (sbW >= 0) return sbW;
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;top:-999px;width:100px;height:100px;overflow:scroll';
    document.body.appendChild(d); sbW = d.offsetWidth - d.clientWidth; d.remove();
    return sbW;
  }
  function fitInsta(el) {
    const box = $('.fp-box', el), fr = $('iframe', el);
    if (!box || !fr) return;
    const sb = scrollbarW();
    const availH = Math.max(240, window.innerHeight - 150), availW = Math.max(200, window.innerWidth - 24);
    // 中身の幅 Wc（= W − スクロールバー）に対して、枠の高さ = 1.25Wc、動画の幅 = 高さ × 9/16。画面に収まる中でいちばん大きく
    let Wc = Math.min(IG_MAX - sb, availH / 1.25, availW / (1.25 * 9 / 16));
    Wc = Math.max(IG_MIN - sb, Math.floor(Wc));
    const mh = Wc * 1.25, mw = mh * 9 / 16;
    const vw = Math.floor(mw) - 4, vh = Math.floor(mh) - 4;
    box.classList.add('igcrop');
    box.style.width = vw + 'px'; box.style.height = vh + 'px';
    Object.assign(fr.style, { width: (Wc + sb) + 'px', height: (IG_HEAD + Math.ceil(mh) + 320) + 'px', left: -Math.round((Wc - mw) / 2 + 2) + 'px', top: -(IG_HEAD + 2) + 'px' });
  }
  window.addEventListener('resize', () => { const el = $('.fplayer.ig'); if (el) fitInsta(el); });

  // ---------- はじめて開いた人への使い方ガイド（30秒） ----------
  // 30秒の紹介（初めて開いたとき）。それぞれの画面で、その場で設定もできる
  const GUIDE = [
    { t: 'KURFC 筋トレへようこそ', i: 'home', p: () => '部員みんなの筋トレの記録を見るアプリです。<b>見るだけならログインは不要</b>。<b>月曜〜日曜に週{g}回以上</b>がマストです。<br>このあと、<b>実際の画面を見ながら</b>使い方を案内します（1分）。' },
    { t: '自分の名前を選ぶ', i: 'users', p: () => '選ぶと、ホームに<b>「わたし」</b>（今週あと何回・届いた応援）が出て、通知も受け取れます。応援スタンプを送るときの名前にもなります。', x: 'self', tour: 'all' },
    { t: '通知を受け取る', i: 'bell', p: () => PUSH.endpoint ? 'この端末で通知を受け取っています。いらないものは、いつでも<b>「設定」→「通知」</b>で外せます。' : '「今週あと○回」や「応援が届いた」などを、スマホに通知します。<b>はじめはすべてオン</b>です。いらないものだけチェックを外して、下の<b>「オンにして次へ」</b>を押してください（あとで「設定」→「通知」でも変えられます）。', x: 'push' },
    { t: '見やすく・くわしく', i: 'gear', p: () => '文字の大きさと明るさは、いつでも「設定」で変えられます。わからないときは、上の ' + kbd('?') + ' の<b>「使い方ガイド」</b>を見てください。マネージャー・主将・副主将の使い方もあります。', x: 'view' }
  ];
  // 全員ログイン（setlog）：ログインした本人が「わたし」なので名前は選ばない。代わりに「今日の1本」を紹介する
  /** 紹介の版。上げると、前に見た人にも次に開いたとき1回だけもう一度出る */
  const GUIDE_REV = 2;
  const guideDue = () => (+store.get('guided', 0) || 0) < GUIDE_REV;
  function guideList() {
    const l = guideList0(), again = +store.get('guided', 0) > 0 && guideDue();
    // 前に紹介を見た人には、新しくなったことを1枚目で伝える
    return again ? l.map((g, k) => (k ? g : Object.assign({}, g, { t: '使い方の案内が新しくなりました', p: () => '使い方の案内を新しくしたので、もう一度だけ見てください（1分）。<br>' + g.p() }))) : l;
  }
  function guideList0() {
    if (!loginAll()) return GUIDE;
    return guideList1().filter((g) => !(store.get('setupDone', 0) && (g.x === 'push' || g.x === 'view'))); // はじめの設定で聞いたものは聞かない
  }
  function guideList1() {
    const pl = !!mePlayer();
    return GUIDE.map((g) => {
      if (g.x === 'self') return { intro: 1, t: '画面で使い方を見る', i: 'cam', tour: g.tour, p: () => { const l = guideList0(), last = !l.length || !!l[l.length - 1].intro; return 'このあと、<b>実際の画面を光らせながら</b>、' + (pl ? '動画の撮り方・応援スタンプ・免除の申し込み' : '選手の動画・応援スタンプ・ランキング') + 'などの場所を順に案内します（10か所ほど・1分）。' +
        (last ? '途中で<b>「閉じる」</b>を押してもかまいません。あとから「設定」→<b>「使い方の案内をもう一度」</b>で見られます。' : '途中で<b>「閉じる」</b>を押しても、紹介の続きに戻ります。'); } }; // 案内が最後の1枚なら、戻る「続き」は無い（C-005）
      if (g.i === 'home' && /ようこそ/.test(g.t)) return Object.assign({}, g, { p: () => '筋トレをしたら<b>2秒の動画</b>を送って記録し、部員みんなの記録と動画を見るアプリです。<br><b>ルールは3つ</b><br>① <b>月曜〜日曜に週{g}回以上</b>がマスト<br>② 筋トレをしたら、<b>その日のうちにアプリで2秒の動画を撮って送る</b>と「実施した」になる<br>③ けがや試験でできないときは<b>免除</b>を申し込む' });
      return g;
    });
  }
  let guideStep = 0;
  function guideExtra(x) {
    if (x === 'self') {
      const players = S.data && S.data.members ? sortMembers(S.data.members.filter((m) => m.active && m.player)) : [];
      return players.length ? '<label class="guide-self">自分の名前<span>（あとで設定で変えられます）</span><select data-act-change="pref-self"><option value="">選ばない</option>' + players.map((m) => '<option value="' + m.id + '"' + (PREF.self === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>').join('') + '</select></label>' : '';
    }
    if (x === 'push') {
      if (!pushSupported()) return '<p class="hint">この端末・ブラウザでは通知を受け取れません。</p>';
      if (!PWA.reg || !S.data.pushKey) return '<div class="guide-acts"><button class="btn" data-act="guide-push">' + icon('bell') + '通知の設定を開く</button></div>';
      if (!PUSH.ready) { loadPush().then(() => { if ($('#guide-root').innerHTML && guideList()[guideStep].x === 'push') openGuide(guideStep); }); return '<p class="empty small">読み込み中…</p>'; }
      if (PUSH.endpoint) return '<p class="okline">' + icon('check') + '通知はオンです</p>';
      const denied = Notification.permission === 'denied';
      return '<form data-form="gpush" class="form guide-push"><ul class="pushk">' + pushKindItems(pushKindsFor().map((k) => k[0])) + '</ul>' +
        (denied ? pushDeniedHelp() + '<p class="form-err" hidden></p>' : '<p class="form-err" hidden></p>') +
        (denied ? '' : '<div class="guide-acts"><button type="button" class="linkbtn" data-act="guide-next">通知はいらない（あとで「設定」から）</button></div>') + '</form>';
    }
    if (x === 'view') {
      return '<div class="guide-prefs"><div class="seg small" role="group" aria-label="文字の大きさ">' + SIZES.map((z) => '<button data-act="pref-size" data-v="' + z[0] + '" aria-pressed="' + (PREF.size === z[0]) + '">' + z[1] + '</button>').join('') + '</div>' +
        '<div class="seg small" role="group" aria-label="画面の明るさ">' + [['light', 'ライト'], ['dark', 'ダーク'], ['auto', 'スマホに<wbr>合わせる']].map((z) => '<button data-act="pref-theme" data-v="' + z[0] + '" aria-pressed="' + (PREF.theme === z[0]) + '">' + z[1] + '</button>').join('') + '</div></div>' +
        '<div class="guide-acts">' + (PUSH.endpoint ? '<button class="btn" data-act="push-test">' + icon('bell') + 'テスト通知を送る</button>' : '') + '<button class="btn" data-act="guide-help" data-v="">くわしい使い方ガイドを開く</button></div>';
    }
    return '';
  }
  /** 紹介の通知の説明で、まだオフ・いまオンにできる状態か（そのときは「次へ」を「オンにして次へ」にする） */
  const guidePushOff = () => pushSupported() && !!PWA.reg && !!(S.data && S.data.pushKey) && PUSH.ready && !PUSH.endpoint && Notification.permission !== 'denied';
  function openGuide(step) {
    const GL = guideList();
    guideStep = Math.max(0, Math.min(GL.length - 1, step || 0));
    const g = GL[guideStep], last = guideStep === GL.length - 1;
    const sub = (t) => t.replace(/\{g\}/g, goal());
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide" role="dialog" aria-modal="true" aria-label="使い方の紹介">' +
      '<div class="guide-i" aria-hidden="true">' + icon(g.i) + '</div><h2>' + esc(sub(g.t)) + '</h2><p>' + sub(g.p()) + '</p>' + guideExtra(g.x) +
      '<div class="guide-dots" aria-hidden="true">' + GL.map((x, i) => '<i class="' + (i === guideStep ? 'on' : '') + '"></i>').join('') + '</div>' +
      '<div class="actions">' + (guideStep ? '<button class="btn" data-act="guide-prev">戻る</button>' : '<button class="btn" data-act="guide-close">スキップ</button>') +
      (g.x === 'push' && guidePushOff() ? '<button class="btn primary" data-act="guide-push-next" autofocus>' + icon('bell') + 'オンにして次へ</button></div>'
        : '<button class="btn primary" data-act="' + (last && !g.tour ? 'guide-close' : 'guide-next') + '" autofocus>' + (g.tour ? '画面で案内を見る' : last ? 'はじめる' : '次へ') + '</button></div>') +
      '<p class="guide-n">' + (guideStep + 1) + ' / ' + GL.length + (guideStep ? '・<button class="linkbtn inline" data-act="guide-close">閉じる</button>' : '') + '</p></section>';
    document.body.classList.add('sheet-open');
    const b = $('#guide-root [autofocus]'); if (b) b.focus();
  }
  function closeGuide() { $('#guide-root').innerHTML = ''; if (!+store.get('guided', 0)) store.set('newsSeen', NEWS_REV); store.set('guided', GUIDE_REV); if (!$('#sheet-root').innerHTML) document.body.classList.remove('sheet-open'); if (S.data && !S.data.locked) render(); }

  // ---------- 実際の画面を指して案内する（ツアー） ----------
  // 1ステップ = { r: 画面, prep: 画面を開く前の準備, sel: 光らせる所（CSSセレクタ・配列・関数）, t: 見出し, p: 説明 }
  // 光らせる所がない（データがない・権限がない）ステップは飛ばす
  const firstPlayer = () => { const m = S.data && sortMembers(S.data.members.filter((x) => x.active && x.player))[0]; return m ? m.id : ''; };
  const segOf = (sel) => () => { const b = $(sel); return b ? b.closest('.seg') || b : null; };
  const TOURS = {
    all: { name: 'みんな', steps: [
      { r: 'home', sel: '.selfcard', t: 'わたし', p: '自分の今週の回数と、<b>あと何回で達成</b>かが出ます。届いた応援もここ。押すと自分のページ（自己ベスト・称号・体重の変化）。上のバーの<b>自分のアイコン</b>からも、どの画面からでも開けます。' },
      { r: 'home', sel: '.home-clips', login: 1, t: '今日の1本を撮る', p: () => (mePlayer() ? '筋トレをしたら' : '選手は筋トレをしたら') + '<b>「今日の1本を撮る」</b>（または下の<b>「撮る」</b>）で<b>2秒の動画</b>を送ります。日時と今日の数字は自動で入り、送るとその日は<b>「実施した」</b>になります。みんなの動画もここで見られます。' },
      { r: 'clips', login: 1, sel: () => $('.view-clips .clip-grid') || $('.view-clips .clip-unit') || $('.view-clips .toolbar'), t: 'みんなの動画・審議',
        p: () => 'ここが<b>みんなの動画</b>です（ホームの「今日の動画」→「すべて見る」で来られます）。部員みんなのその日の動画が見られます（日・週で切り替え）。押すと大きく見られて（左右に払うと次の人）、応援スタンプも送れます。' +
          (me() && me().perm !== 'guest' ? '<br>筋トレしているように見えない動画があったら、<b>動画を押して開いた画面の下</b>の<b>「審議」</b>を押してください。幹部が動画を見て判断します。理由も書けます（任意）。<b>押した人の名前と理由は幹部にだけ見えます</b>（本人には伝わりません）。' +
            ($('.view-clips .clip-grid .clip-card') ? '' : '（この日はまだ動画がありません。動画が出たら、押して開くと下に「審議」があります）') : '') },
      { r: 'home', sel: '.todaycard', t: '今日のメニュー', p: '主将・副主将が出した今日のメニューです。押すと内容と、種目ごとの<b>フォームの動画</b>が見られます。' },
      { r: 'home', sel: '.board', t: '部全体の数字', p: '部全体の実施回数と、<b>週{g}回（マスト）</b>を達成した人の割合です。すぐ上で<b>週間・月間</b>を切り替えられ、矢印で前の週・月も見られます。' },
      { r: 'home', sel: '.block.goal', t: 'まだの人', p: '今週まだ週{g}回に届いていない人です。名前を押すとその人のページ。その下の<b>「声をかけたい人」</b>は、連続達成がピンチの人です（幹部には、ペースが落ちている人も出ます）。' }, // 選手にはペースの欄は出ない（C-010）
      { r: 'home', sel: () => { const e = $('.view-home .podium') || $('.view-home .rlist'); return e ? e.closest('.block') || e : null; }, t: 'ランキング', p: 'この期間の実施回数の上位です。<b>「すべて見る」</b>で全員の順位と、FW対BK・ポジション別などの<b>分析</b>が見られます。' },
      { r: 'home', sel: '.block.feed', t: '応援スタンプを送る', p: () => '週{g}回の達成や節目が出ます。<b>「＋応援」</b>から9種類のスタンプを送れます（もう一度押すと取り消し）。' + (loginAll() ? 'あなたの名前で届きます。<b>動画</b>や<b>部員のページ</b>からも送れます。' : '自分の名前を選んでおくと、だれからか伝わります。') },
      { r: 'member', prep: () => { S.memberTab = 'rec'; }, arg: () => (loginAll() && mePlayer() ? me().id : ''), sel: () => { const b = $('#app [data-act="exreq-new"]') || $('#app [data-act="exempt-new"]'); return b ? b.closest('.block') || b : null; }, t: '免除を申し込む',
        p: () => 'けが・病気・試験などで筋トレできない期間は、自分のページのここから<b>免除</b>を' + (can('record') ? '入れます。幹部は<b>「免除を追加」</b>で、そのまま登録できます（選手は「免除を申し込む」から申し込み、主将・副主将（または管理者）が認めます）。' : '申し込みます。主将・副主将（または管理者）が認めると、') + '日数に合わせて<b>その週に必要な回数が減ります</b>（1週間まるごとなら、その週は数えません）。' },
      { r: 'exlist', sel: () => $('.view-exlist .exl-parts') || $('.view-exlist .exq-bar') || $('.view-exlist .sub-h'), t: 'フォームの動画', p: '種目の<b>フォームの動画</b>と<b>やり方・ポイント</b>は<b>「種目一覧」</b>（「メニュー」の上の切り替えの右・ホームのいちばん下）で、部位（胸・背中・脚など）や器具から探せます。メニューの種目の横の<b>「フォーム」</b>からも見られます。' },
      { r: 'home', sel: '.top-help', t: '使い方ガイド', p: () => 'わからないときはここ。<b>' + howtoLen() + 'の動画</b>と、立場ごとの使い方があります。この案内ももう一度見られます。「こうしてほしい」「ここがおかしい」は、<b>「設定」→「要望・不具合を送る」</b>から管理者に送れます。' }
    ] },
    manager: { name: 'マネージャー', perm: 'record', steps: [
      { r: 'clips', arg: () => 'queue', login: 1, sel: '.view-clips .seg', t: '動画の確認', p: '取り消された日に撮り直した<b>確認待ち</b>と、部員が<b>「審議」</b>を押した動画はここ。見て「問題なし」か「取り消す」を押すと、次の動画に進みます。動画を開くと、審議を押した人と理由（書いてあれば）も見られます。' },
      { r: 'home', need: 'mark', sel: ['.nav a.rec', '.nav a[href="#record"]'], t: '記録をつける', p: () => '記録はここから。' + (loginAll() ? '手で記録できるのは管理者だけです。' : 'マネージャーと管理者にだけ出ます。') + (loginAll() ? '動画を送った人は自動で「実施した」なので、ここは<b>動画を送れなかった人の分</b>などです。' : '') },
      { r: 'record', need: 'mark', sel: '.rec-date', t: '記録する日', p: 'ふだんは<b>今日</b>。矢印や日付を押すと、前の日の分もつけられます。' },
      { r: 'record', need: 'mark', sel: '.rec-menus', t: 'その日のメニュー', p: 'その日のメニューです。対象の人が上にまとまって出ます。' },
      { r: 'record', need: 'mark', sel: '.rec-list .rec-btn', t: '「実施した」を押すだけ', p: 'やった人の<b>「実施した」</b>を押します。もう一度押すと取り消せます。押していない対象者は「実施していない」になります。' },
      { r: 'record', need: 'mark', sel: '.rec-bar', t: '保存する', p: '押し終わったら<b>「保存する」</b>。保存するまでは反映されません。' },
      { r: 'record', need: 'mark', sel: '.rec-more', t: 'その他', p: '<b>1週間まとめて記録・修正</b>（表）と、<b>取り消した記録</b>はここです。' },
      { r: 'record', need: 'mark', sel: segOf('[data-act="rec-sort"]'), t: '並び順', p: '名前順・ポジション順などに並べ替えられます。FW・BKの絞り込みも上にあります。' },
      { r: 'home', sel: '.share-row', t: 'LINEで知らせる', p: '「まだの人」の一覧を、<b>LINE用の文章</b>にしてコピー・送信できます。' },
      { r: 'member', arg: firstPlayer, sel: '[data-act="exempt-new"][data-id]', t: '免除', p: () => 'けが・試験などで今週休む人は、その人のページで<b>「免除を追加」</b>。免除の日数に合わせて、その週に必要な回数が減ります（例：3日免除なら週' + Math.ceil(goal() * 4 / 7) + '回）。' }
    ] },
    leader: { name: '主将・副主将', perm: 'menu', steps: [
      { r: 'menus', prep: () => { S.menuTab = 'upcoming'; }, sel: '[data-act="menu-new"]', t: 'メニューを作る', p: '日付・対象（全体・FW・BK・ポジション）・内容を入れて保存すると、対象の人に<b>通知</b>が届きます。' },
      { r: 'menus', prep: () => { S.menuTab = 'upcoming'; }, sel: '.menus [data-act="menu-open"]', t: 'メニューを編集', p: 'メニューを押すと、編集・別の日にコピー・型にする・消すができます。' },
      { r: 'menus', sel: '[data-act="menu-tab"][data-v="templates"]', t: '型', p: 'よく使うメニューは<b>「型」</b>にしておくと、曜日ごとにすぐ作れます。' },
      { r: 'exlist', sel: () => { const b = $('.view-exlist [data-act="ex-new"]'); return b ? b.closest('.toolbar') || b : null; }, t: '部の種目を登録', p: '<b>「種目一覧」</b>のいちばん上の<b>「種目を登録」</b>で、種目ごとにフォームの動画を1本登録すると、メニューの種目の横に<b>「フォーム」</b>が出ます。' },
      { r: 'exlist', sel: '.view-exlist [data-act="sv-open"][data-v="savas"]', t: 'SAVASの動画から選ぶ', p: '自重・ダンベルなど<b>365本</b>から、まとめて選んで登録できます。やり方・ポイントも一緒に入ります。' },
      { r: 'exlist', sel: '.view-exlist [data-act="sv-open"][data-v="lifefit"]', t: 'マシンの動画から選ぶ', p: 'ジムのマシン<b>37台</b>の使い方の動画から選べます。' },
      { r: 'exlist', sel: '.view-exlist .exmiss', t: '動画がない種目', p: 'メニューに出てくるのに動画がない種目が、候補として出ます。押すと、名前が入った登録の画面が開きます。' },
      { r: 'home', login: 1, sel: '[data-act="exreqs-open"]', t: '免除の申し込み', p: '選手から免除の申し込みが届くと、ホームのいちばん上に出ます。押して、期間と理由を見て<b>「認める」</b>か<b>「認めない」</b>（2回押すと決まります）。' },
      { r: 'home', sel: '.share-row', t: 'LINEで知らせる', p: '「まだの人」の一覧を、<b>LINE用の文章</b>にしてコピー・送信できます。' }
    ] },
    admin: { name: '管理者', perm: 'admin', steps: [
      { r: 'settings', sel: '.links a[href="#members"]', t: '部員', p: '部員の追加・編集・権限。ポジションや取り組み方は<b>「まとめて編集」</b>が便利です。' },
      { r: 'members', sel: '[data-act="bulk-open"]', t: 'まとめて編集', p: '学年・ポジション・取り組み方を、表でまとめて直せます。' },
      { r: 'settings', sel: '[data-act="perms-open"]', t: '役職の付け替え', p: () => (loginAll() ? '<b>管理者</b>の付け替えはここ（主将・副主将・マネージャーは、会計アプリの名簿の役割で決まります）。新しく管理者にした人だけ、最初の<b>暗証番号</b>を発行します。' : '新年度の主将・副主将・マネージャーの交代はここ。新しい人の<b>暗証番号</b>もまとめて発行します。') },
      { r: 'settings', sel: '[data-act="regs-open"]', login: 1, t: '部員の登録', p: 'だれがいつ登録したか。本人ではない登録や、暗証番号を忘れた選手は<b>「登録を消す」</b>→ 本人がもう一度登録できます。' },
      { r: 'settings', sel: '[data-act="guests-open"]', login: 1, t: '見るだけの人', p: '監督・コーチ・OB などを追加すると、<b>最初の暗証番号</b>が出ます。本人に直接伝えてください。' },
      { r: 'settings', sel: '[data-act="trash-open"]', t: '取り消した記録', p: 'まちがえて取り消した「実施した」を戻せます。' },
      { r: 'settings', sel: '.links a[href="#feedback"]', t: '届いた要望・不具合', p: '部員から届いた要望です。対応したら<b>「対応済み」</b>に。' },
      { r: 'settings', sel: '[data-act="goal-open"]', t: '部のルール', p: () => '<b>週の目標回数</b>、試験や合宿の<b>オフ期間</b>、重さの目安' + (loginAll() ? '' : '、閲覧の合言葉') + 'はこの下で設定します。' },
      { r: 'settings', sel: '.links a[href="#logs"]', t: '操作履歴', p: 'だれが・いつ・何を変えたかが残ります。画面のエラーも自動で記録されます。' }
    ] }
  };
  const TOUR_FOR = { manager: 'manager', leader: 'leader', captain: 'leader', admin: 'admin' };
  let TOUR = null;
  function tourSteps(key) { return ((TOURS[key] && TOURS[key].steps) || []).filter((st) => (!st.login || loginAll()) && (!st.need || can(st.need)) && (!st.arg || st.arg())); } // need：その権限がある人だけ（2.30.1：手で記録するのは管理者だけ）
  function tourFind(st) {
    const list = typeof st.sel === 'function' ? [st.sel()] : [].concat(st.sel).map((q) => $(q));
    return list.find((el) => el && el.getClientRects().length) || null;
  }
  function tourBlock(ev) { if (TOUR && ev.cancelable) ev.preventDefault(); }
  function startTour(key, opt) {
    if (!TOURS[key]) return;
    closeSheet(); closeVideo();
    $('#guide-root').innerHTML = ''; document.body.classList.remove('sheet-open');
    TOUR = { key: key, i: -1, dir: 1, then: opt && opt.then, from: opt && opt.home ? '#home' : location.hash || '#home', el: null,
      saved: { menuTab: S.menuTab, rankTab: S.rankTab, exPart: S.exPart, memberTab: S.memberTab } };
    document.body.classList.add('touring'); document.documentElement.classList.add('touring');
    // 案内の間は「閉じる」「戻る」「次へ」だけ：画面のスクロール・ほかの所のタップはできない
    document.addEventListener('touchmove', tourBlock, { passive: false }); document.addEventListener('wheel', tourBlock, { passive: false });
    if (window.ResizeObserver) { let tm = 0; TOUR.ro = new ResizeObserver(() => { clearTimeout(tm); tm = setTimeout(tourRefit, 120); }); TOUR.ro.observe($('#app')); }
    $('#tour-root').innerHTML = '<div class="tour-bg" data-act="tour-noop"></div><div class="tour-probe" aria-hidden="true"></div><div class="tour-hole" aria-hidden="true"></div><section class="tour-tip" role="dialog" aria-modal="true" aria-live="polite"></section>';
    window.addEventListener('resize', tourPlace); window.addEventListener('scroll', tourPlace, { passive: true });
    tourGo(0, 1);
  }
  async function tourGo(i, dir) {
    if (!TOUR) return;
    const steps = tourSteps(TOUR.key);
    if (i < 0) i = 0;
    if (i >= steps.length) { endTour(true); return; }
    const st = steps[i], my = TOUR;
    if (TOUR.skip && TOUR.skip.has(i)) { tourGo(i + dir < 0 ? i + 1 : i + dir, i + dir < 0 ? 1 : dir); return; }
    TOUR.i = i; TOUR.dir = dir;
    $('#tour-root').classList.add('moving');
    if (st.prep) st.prep();
    if (st.arg && !st.arg()) { tourGo(i + dir, dir); return; }
    const hash = '#' + st.r + (st.arg ? '/' + st.arg() : '');
    TOUR.hash = hash === '#home' ? '' : hash;
    const moved = location.hash !== hash && !(hash === '#home' && (location.hash === '' || location.hash === '#'));
    if (moved) { $('#tour-root').classList.add('wait'); goHash(hash); } // 別の画面へ：中身がそろうまで、全体を暗くして待つ（途中の画面を見せない）
    else render();
    // 画面が描かれるのを待って探す（ないときは飛ばす）
    let el = null;
    for (let k = 0; k < 25 && !el; k++) { await new Promise((r) => setTimeout(r, 80)); if (TOUR !== my) return; el = S.route.name === st.r ? tourFind(st) : null; }
    if (el && moved) {
      // 後から読み込まれる中身（動画の一覧など）がそろい、場所が動かなくなるまで待つ（長くても4秒）
      const t0 = Date.now(); let last = null, still = 0;
      while (Date.now() - t0 < 4000) {
        await new Promise((r) => setTimeout(r, 100)); if (TOUR !== my) return;
        if (!el.isConnected) el = tourFind(st);
        if (!el) break;
        const y = el.getBoundingClientRect().top + window.scrollY;
        still = (!$('#app .loading') && last !== null && Math.abs(y - last) < 1) ? still + 1 : 0; last = y;
        if (still >= 2) break;
      }
    }
    $('#tour-root').classList.remove('wait');
    if (!el) { (TOUR.skip = TOUR.skip || new Set()).add(i); if (i + dir < 0) { tourGo(i + 1, 1); return; } tourGo(i + dir, dir); return; }
    TOUR.el = el;
    // 同じ画面の、まだ見ていない所で、いま無いものは先に数から外す（番号と合計が途中で変わらないように）
    steps.forEach((x, k) => { if (k > i && x.r === st.r && !x.prep && !x.arg && !st.arg && !tourFind(x)) (TOUR.skip = TOUR.skip || new Set()).add(k); });
    const fixed = (() => { for (let n = el; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return true; } return false; })();
    // 番号は、その画面に無くて飛ばした所を数えない（「7 / 10」の次が「9 / 10」にならないように）
    const skip = TOUR.skip || new Set(), total = steps.length - skip.size, no = steps.slice(0, i).filter((x, k) => !skip.has(k)).length + 1, sub = (t) => (typeof t === 'function' ? t() : String(t || '')).replace(/\{g\}/g, goal()); // 文が版で変わるものは関数
    $('.tour-tip').innerHTML = '<p class="tour-k">' + esc(TOURS[TOUR.key].name) + 'の使い方<span>' + no + ' / ' + total + '</span></p>' +
      '<h2>' + esc(sub(st.t)) + '</h2><p>' + sub(st.p) + '</p>' +
      '<div class="tour-acts"><button class="linkbtn" data-act="tour-close">閉じる</button><span></span>' +
      (i > 0 ? '<button class="btn small" data-act="tour-prev">戻る</button>' : '') +
      '<button class="btn small primary" data-act="tour-next" autofocus>' + (i === steps.length - 1 ? '終わる' : '次へ') + '</button></div>';
    let wait = 30;
    TOUR.fixed = fixed;
    if (!fixed && tourScroll(el, !reduceMotion())) wait = reduceMotion() ? 60 : 420;
    setTimeout(() => { if (TOUR === my) { tourPlace(); $('#tour-root').classList.remove('moving'); const b = $('.tour-tip [autofocus]'); if (b) b.focus({ preventScroll: true }); } }, wait);
  }
  /** 光らせる所と吹き出しが一緒に収まるようにスクロール（収まらない大きさなら、上をそろえる）。動かしたら true */
  function tourScroll(el, smooth) {
    const b = tourBounds(), r = el.getBoundingClientRect(), th = $('.tour-tip').getBoundingClientRect().height;
    const room = b.floor - b.head - 20, need = r.height + 12 + 14 + th;
    const want = need <= room ? b.head + 10 + (room - need) / 2 + 6 : b.head + 16;
    const dy = r.top - want;
    if (Math.abs(dy) <= 2) return false;
    window.scrollBy({ top: dy, behavior: smooth ? 'smooth' : 'auto' });
    return true;
  }
  /** 案内の途中で画面の中身が後から読み込まれて場所がずれたら（動画の一覧など）、光らせる所が見える位置に合わせ直す */
  function tourRefit() {
    if (!TOUR || !TOUR.el || $('#tour-root').classList.contains('moving')) return;
    if (!TOUR.el.isConnected) { const st = tourSteps(TOUR.key)[TOUR.i]; TOUR.el = st && tourFind(st); if (!TOUR.el) return; }
    if (!TOUR.fixed) {
      const b = tourBounds(), r = TOUR.el.getBoundingClientRect(), th = $('.tour-tip').getBoundingClientRect().height;
      const fits = r.height + 26 + th <= b.floor - b.head - 20;
      // 見えなくなった・吹き出しと一緒に収まらなくなったときだけ動かす（少しのずれは枠だけ合わせる）
      if (r.top < b.head || (fits ? r.bottom + 26 + th > b.floor : r.top > b.head + 40)) tourScroll(TOUR.el, false);
    }
    tourPlace();
  }
  /** 画面の使える範囲：上の見出し（固定）の下端・下のタブ（固定）の上端と、body の zoom の倍率 */
  function tourBounds() {
    const vh = window.innerHeight, probe = $('.tour-probe');
    const k = (probe && probe.getBoundingClientRect().left / 100) || 1; // 倍率は動かない目印で測る
    const top = $('.top'), tr = top && getComputedStyle(top).position.match(/sticky|fixed/) ? top.getBoundingClientRect() : null;
    const nav = $('.nav'), nr = nav ? nav.getBoundingClientRect() : null;
    return { k: k, vw: window.innerWidth, vh: vh, head: tr && tr.bottom > 0 && tr.bottom < vh / 3 ? tr.bottom : 0, floor: nr && nr.top > vh / 2 && nr.width > nr.height ? nr.top : vh };
  }
  /** 光らせる枠と吹き出しの位置（文字の大きさで body に zoom がかかっていても合うように、実際の倍率で割る） */
  function tourPlace() {
    if (!TOUR || !TOUR.el) return;
    const hole = $('.tour-hole'), tip = $('.tour-tip');
    if (!hole || !tip) return;
    if (!TOUR.el.isConnected) { const st = tourSteps(TOUR.key)[TOUR.i]; TOUR.el = st && tourFind(st); if (!TOUR.el) return; }
    const b = tourBounds(), k = b.k, vw = b.vw, vh = b.vh, pad = 6;
    const r = TOUR.el.getBoundingClientRect();
    const top = Math.max(4, r.top - pad), bot = Math.min(vh - 4, r.bottom + pad);
    const left = Math.max(4, r.left - pad), right = Math.min(vw - 4, r.right + pad);
    hole.classList.remove('cut');
    hole.style.left = left / k + 'px'; hole.style.top = top / k + 'px';
    hole.style.width = Math.max(0, right - left) / k + 'px'; hole.style.height = Math.max(0, bot - top) / k + 'px';
    const tw = Math.min(380 * k, vw - 24);
    tip.style.width = tw / k + 'px';
    const th = tip.getBoundingClientRect().height, gap = 12;
    // 光らせる所が下のタブの中なら、その上に出す
    const inNav = TOUR.el.closest('.nav');
    const floor = inNav ? Math.min(b.floor, top) : b.floor, ceil = b.head + 8;
    const cx = Math.min(Math.max(12, (left + right) / 2 - tw / 2), vw - tw - 12);
    let tx = cx, ty;
    if (!inNav && bot + gap + th <= floor - 8) ty = bot + gap; // 下
    else if (top - gap - th >= ceil) ty = top - gap - th; // 上
    else if (vw - right >= tw + gap + 12) { tx = right + gap; ty = Math.min(Math.max(ceil, top), floor - th - 8); } // 右
    else if (left >= tw + gap + 12) { tx = left - gap - tw; ty = Math.min(Math.max(ceil, top), floor - th - 8); } // 左
    else {
      // 画面に収まらない大きさ：吹き出しを下に置き、枠は吹き出しの上までにする
      ty = Math.max(ceil, floor - th - 8);
      const lim = ty - gap;
      if (lim > top + 40 && bot > lim) {
        // 行の途中で切らないように、吹き出しより上で終わる中身の区切りにそろえ、下はぼかす
        // 区切りの候補：一覧の1件（li・表の行）と、光らせる所のすぐ下の要素。なければ幅の広い要素
        const pick = (list, wide) => {
          let c = 0;
          for (let n = 0; n < list.length && n < 600; n++) {
            const rb = list[n].getBoundingClientRect();
            if (rb.height < 8 || (wide && rb.width < r.width * 0.6) || rb.bottom + pad > lim || rb.bottom <= c) continue;
            c = rb.bottom;
          }
          return c;
        };
        let cut = pick(TOUR.el.querySelectorAll(':scope > *, li, tr'), false);
        if (cut <= top + 40) cut = pick(TOUR.el.querySelectorAll('*'), true);
        const end = cut > top + 40 ? Math.min(lim, cut + pad) : lim;
        hole.style.height = Math.max(0, end - top) / k + 'px';
        hole.classList.add('cut');
        ty = end + gap; // 吹き出しは枠のすぐ下に
      }
    }
    tip.style.left = tx / k + 'px'; tip.style.top = ty / k + 'px';
  }
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { window.__tourEl = () => TOUR && TOUR.el; window.__clipCacheClear = () => { S.clipCache = {}; S.clipErr = {}; }; window.__guideOpen = (i, fakePush) => { if (fakePush && !PUSH.endpoint) PUSH.endpoint = 'https://example.invalid/dev'; openGuide(i); return guideList().length; }; window.__setupOpen = (i) => { openSetup(() => {}); if (SETUP && i) setupGo(i); return SETUP ? SETUP.list.length : 0; }; window.__clipThumbReset = () => { S.clipThumb = {}; THUMB.asked = {}; }; window.__api = (op, payload, opt) => api(op, payload, opt); window.__net = () => ({ n: NET.n, bg: NET.bg, q: NET.q.length }); window.__render = () => { const t = performance.now(); render(); return performance.now() - t; }; window.__reload = async () => { await loadState(); render(); }; window.__wkFromMenu = (t, d) => wkFromMenu(t, d); window.__wkToEx = (x) => wkToEx(x); window.__wkFromEx = (x) => wkFromEx(x); window.__wk1rm = (w, r) => { const v = wk1rm(w, r); return v ? wkKg(v) : null; }; window.__wkTotals = (x) => wkTotals(x); window.__wkLines = (x) => wkLinesText(x); window.__lastLoadAgo = (ms) => { S.lastLoad = Date.now() - ms; }; window.__camState = () => ({ stream: !!CAM.stream, live: !!(CAM.stream && CAM.stream.getTracks().some((t) => t.readyState === 'live')), paused: !!document.querySelector('[data-act="cam-resume"]') }); } // 開発時のテスト用
  function endTour(done) {
    if (!TOUR) return;
    const t = TOUR; TOUR = null;
    if (t.ro) t.ro.disconnect();
    Object.assign(S, t.saved); // 案内で切り替えたタブは元に戻す
    $('#tour-root').innerHTML = ''; $('#tour-root').classList.remove('moving', 'wait');
    document.body.classList.remove('touring'); document.documentElement.classList.remove('touring');
    document.removeEventListener('touchmove', tourBlock, { passive: false }); document.removeEventListener('wheel', tourBlock, { passive: false });
    window.removeEventListener('resize', tourPlace); window.removeEventListener('scroll', tourPlace);
    store.set('tour:' + t.key, 1);
    if (location.hash !== t.from) goHash(t.from); else render();
    if (t.then) setTimeout(t.then, 350);
    else if (done) toast('案内は「使い方ガイド」からいつでも見られます');
  }
  /** はじめてその役割でログインしたとき：画面で案内するかを聞く（1回だけ） */
  /** ログインした直後：初めてなら紹介（30秒）、見たことがあれば役職の案内 */
  function afterLogin() {
    openDeep(); // 通知から開いて、ログインが切れていたとき：ログインしたら、その画面を開く（2.33.0）
    setTimeout(() => {
      if (gated() || TOUR || $('#guide-root').innerHTML || $('#sheet-root').innerHTML || $('#cam-root .cam')) return; // カメラを開いている間は、上にかぶせない（次に開いたときに出す：2.34.0）
      if (guideDue()) openGuide(0); else if (!maybeNews() && !maybeIconAsk()) maybeRoleTour();
    }, 900);
  }

  // ---------- はじめの設定（登録した直後・もらった暗証番号を変えた直後に1回）：アイコン → 文字の大きさと明るさ → 通知 ----------
  // どれも「あとで」で飛ばせる。済んだら紹介へ（紹介では、ここで聞いた通知・見やすさは聞かない）
  let SETUP = null; // { i, list, then, wait }
  function setupSteps() {
    const m = me(), l = [];
    if (iconsOn() && m && m.perm !== 'guest' && memberById(m.id)) l.push('icon');
    l.push('view');
    if (pushSupported()) l.push('push');
    return l;
  }
  function openSetup(then) {
    if (!me()) { if (then) then(); return; }
    SETUP = { i: 0, list: setupSteps(), then: then || null, wait: 0 };
    store.set('iconAsk', 1); // ここで聞くので、「アイコンを決めませんか？」はもう出さない
    setupGo(0);
  }
  function setupGo(d) {
    if (!SETUP) return;
    SETUP.i = Math.max(0, SETUP.i + d);
    if (SETUP.i >= SETUP.list.length) { setupEnd(); return; }
    if (SETUP.list[SETUP.i] === 'icon') { const m = memberById(me().id); if (m && !S.iced) iconEditInit(m); } else S.iced = null;
    renderSetup();
    const b = $('#guide-root .setup'); if (b) b.scrollTop = 0;
  }
  function setupEnd() {
    const then = SETUP && SETUP.then;
    SETUP = null; S.iced = null;
    store.set('setupDone', 1);
    $('#guide-root').innerHTML = '';
    if (!$('#sheet-root').innerHTML) document.body.classList.remove('sheet-open');
    render();
    if (then) then();
  }
  const SETUP_HEAD = {
    icon: ['自分のアイコン', 'ランキング・応援・動画の一覧で、<b>名前の横</b>に出ます。<b>絵文字</b>か<b>写真</b>で決めてください。'],
    view: ['文字の大きさと明るさ', '押すとすぐ変わります。見やすいものを選んでください。'],
    // 選手でない人（幹部・見るだけ）には「今週あと○回」「応援」は届かないので、その人に届く種類で書く（C-022）
    push: ['通知', () => PREF.self ? '「今週あと○回」や「応援が届いた」などを、スマホに知らせます。'
      : pushKindsFor().filter((k) => k[3] !== 'self').slice(0, 2).map((k) => '「' + k[1] + '」').join('や') + 'などを、スマホに知らせます。']
  };
  function renderSetup() {
    if (!SETUP) return;
    const k = SETUP.list[SETUP.i], n = SETUP.list.length, last = SETUP.i === n - 1, m = me();
    let body = '', acts = '';
    if (k === 'icon') body = iconEditorHtml(); // 「あとで」「これにする」は中にある
    else if (k === 'view') body = setupViewHtml();
    else body = setupPushHtml();
    if (k !== 'icon') acts = '<div class="actions">' + (SETUP.i ? '<button class="btn" data-act="setup-prev">戻る</button>' : '') +
      '<button class="btn primary" data-act="setup-next" autofocus>' + (last ? 'はじめる' : '次へ') + '</button></div>';
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide setup" role="dialog" aria-modal="true" aria-label="はじめの設定">' +
      '<p class="setup-n">はじめの設定<span><b>' + (SETUP.i + 1) + '</b> / ' + n + '</span></p>' +
      (SETUP.i === 0 ? '<p class="setup-hi">ようこそ、<b>' + esc(m ? m.name : '') + '</b> さん。はじめに' + n + 'つだけ決めましょう（' + (SETUP.list.indexOf('icon') >= 0 ? 'どれもあとから変えられます。アイコンは自分のページ、ほかは「設定」から' : 'あとで「設定」からいつでも変えられます') + '）。</p>' : '') +
      '<h2>' + SETUP_HEAD[k][0] + '</h2><p>' + (typeof SETUP_HEAD[k][1] === 'function' ? SETUP_HEAD[k][1]() : SETUP_HEAD[k][1]) + '</p>' +
      '<div class="setup-b">' + body + '</div>' + acts +
      '<div class="guide-dots" aria-hidden="true">' + SETUP.list.map((x, i) => '<i class="' + (i === SETUP.i ? 'on' : '') + '"></i>').join('') + '</div></section>';
    document.body.classList.add('sheet-open');
    if (k === 'icon') iconEditorWire();
    const b = $('#guide-root [autofocus]'); if (b) b.focus();
  }
  function setupViewHtml() {
    return '<div class="setup-view">' +
      '<p class="ice-h">文字の大きさ</p><div class="seg small" role="group" aria-label="文字の大きさ">' + SIZES.map((z) => '<button data-act="pref-size" data-v="' + z[0] + '" aria-pressed="' + (PREF.size === z[0]) + '">' + z[1] + '</button>').join('') + '</div>' +
      '<p class="ice-h">画面の明るさ</p><div class="seg small" role="group" aria-label="画面の明るさ">' + [['light', 'ライト'], ['dark', 'ダーク'], ['auto', 'スマホに<wbr>合わせる']].map((z) => '<button data-act="pref-theme" data-v="' + z[0] + '" aria-pressed="' + (PREF.theme === z[0]) + '">' + z[1] + '</button>').join('') + '</div>' +
      '<div class="setup-sample" aria-hidden="true"><b>今週 2回</b><small>/3</small><span>あと1回で週3回 達成</span></div></div>';
  }
  function setupPushHtml() {
    if (!PWA.reg || !S.data.pushKey) {
      // アプリの準備（数秒）が終わるのを少し待つ
      if (SETUP.wait < 6) { SETUP.wait++; setTimeout(() => { if (SETUP && SETUP.list[SETUP.i] === 'push') renderSetup(); }, 1000); return '<p class="empty small">準備しています…</p>'; }
      return '<p class="hint">いまは通知の準備ができませんでした。あとで「設定」→「通知」でオンにしてください。</p>';
    }
    if (!PUSH.ready) { loadPush().then(() => { if (SETUP && SETUP.list[SETUP.i] === 'push') renderSetup(); }); return '<p class="empty small">読み込み中…</p>'; }
    const on = !!PUSH.endpoint, denied = Notification.permission === 'denied';
    const state = denied ? 'スマホの設定で「許可しない」になっています' : on ? 'この端末で受け取っています' : 'オフ';
    const kinds = pushKindsFor().filter((k) => !(k[3] === 'self' && !PREF.self));
    return '<div class="pmain setup-push"><label class="pk swk swmain"><span><b>通知を受け取る</b><small class="pstate' + (on ? ' on' : denied ? ' ng' : '') + '">' + state + '</small></span>' +
      '<input type="checkbox" class="sw" role="switch" data-act-change="setup-push"' + (on ? ' checked' : '') + (denied ? ' disabled' : '') + ' aria-label="通知を受け取る"></label>' +
      (denied ? pushDeniedHelp() : '') + '<p class="form-err" hidden></p></div>' +
      '<p class="hint">' + (on ? '届くもの' : 'オンにすると届くもの') + '：' + kinds.map((k) => k[1]).join('・') + '。いらないものは「設定」→「通知」で外せます。' + (kinds.some((k) => k[0] === 'clipnew') ? '<b>みんなの動画</b>は、だれかが出すたびに届くので数が多くなります。多いと感じたら、これだけ外してください。' : '') + '</p>';
  }
  /** もう登録している人で、アイコンがまだの人に1回だけ聞く（この端末で1回） */
  // ---------- アップデート情報（2.28.1。2.31.0 で「新しくなったこと」から名前を変えた）：本番に新しい機能を出したとき、前から使っている人に1回だけ知らせる ----------
  // 新しい機能を出すたびに NEWS の先頭に1つ足して NEWS_REV を上げる。はじめて使う人（紹介を見る人）には出さない
  // who：'player'＝選手だけ・'staff'＝幹部だけ・'all'＝全員（見るだけの人を除く）。p：文・l：細かいものを1つにまとめるときの、1行ずつの文
  const NEWS_REV = 10; // 7〜9 は使わない：2.32.0・2.33.0・2.34.0 は本番に一緒に出すので、テスト環境で3回に分けていたものを1つにまとめた（12/24 ユーザーの決定）
  const NEWS = [
    { rev: 10, ver: '2.34.0', date: '2026-12', title: 'AIに聞けます・すぐ開いて、すぐ撮れます', items: [
      { who: 'all', i: 'spark', on: 'ai', t: 'AIに聞く', p: '上のバーの<b>「AI」</b>から、筋トレ・食事・アプリの使い方など<b>何でも</b>聞けます。写真や動画も付けられます。「今日ベンチ80kgを5回3セット」と送ると、<b>記録の下書き</b>も作ります。自分の記録も Google に送って答えます（名前は送りません）。<button type="button" class="linkbtn inline news-vid" data-act="video-open" data-v="ai">▶ 2分の動画で見る</button>' },
      { who: 'staff', i: 'users', on: 'ai', t: 'AIに部全体の相談', p: '「今週、声をかけたほうがいい人は？」のように、<b>部全体の記録</b>を見て答えます。名前は「部員A」などにかえて送ります。' },
      { who: 'all', i: 'home', t: 'すぐ開いて、すぐ撮れます', p: '前に見た内容が<b>すぐ</b>出て、そのあと最新になります。選手は、その日に一度開いていれば<b>電波がなくても</b>撮れます（つながったら送ります）。Android は、アイコンの<b>長押し</b>でも撮れます。' },
      { who: 'all', i: 'crown', t: '称号が43種類に', p: '<b>隠し称号</b>も増えました。上のバーの<b>自分のアイコン</b>を押して「実績」を開くと、次の称号まであと何回かが見られます。' },
      { who: 'all', i: 'check', t: '細かな修正', l: ['「戻る」で、開いた画面だけが閉じます', '動画は、<b>左右に払う</b>と次の人に移ります', 'やったメニューは、<b>圏外でも</b>保存できます', '入れかけは、閉じても<b>15分</b>残ります', '打った文字が消える不具合を直しました'] },
      { who: 'staff', i: 'users', t: '幹部向けの細かな修正', l: ['動画の確認は、<b>次の動画へ自動で</b>進みます', '免除の申し込みは、<b>通知から</b>開けます', '管理者が部員の「編集」で「動画の特例」を付けると、<b>選手でない人も</b>動画を出せます'] }
    ] },
    { rev: 6, ver: '2.31.6', date: '2026-12', title: '「審議」に理由を書けるようになりました', items: [
      { who: 'all', i: 'flag', t: '「審議」に理由を書けます（任意）', p: '動画の「審議」を押すと、<b>理由を書く欄</b>が出ます。書かなくても押せます。' },
      { who: 'staff', i: 'users', t: '審議を押した人と理由が見られます', p: '審議が押された動画を開くと、<b>押した人と理由</b>が並んで出ます。幹部への通知にも理由が入ります。' },
      { who: 'player', i: 'send', t: '動画が送れないときの直し', p: '電波が弱いときなどに送信が止まっても、<b>早めに自動で送り直す</b>ようにしました。それでも送れなかったときは、そのわけ（電波・時間切れなど）が出ます。' },
      { who: 'all', i: 'menu', t: '種目の説明を直しました', p: '動画がある<b>85種目</b>の説明を、動画の中身に合わせて直しました。' }
    ] },
    { rev: 5, ver: '2.31.1', date: '2026-12', title: 'マックスの直し方・種目の説明の見直しなど', items: [
      { who: 'all', i: 'crown', t: 'マックスは今の値を見ながら直せます', p: 'その日の記録があるときは、入れる画面に<b>今の値</b>が出ます。幹部がまとめて入れるときは<b>入れた種目だけ</b>を書きかえ、空の欄は前の値のまま残ります（体重も同じ）。' },
      { who: 'all', i: 'lock', t: '暗証番号のまちがいが続いたとき', p: '同じ名前で5回まちがえると15分、さらに続けてまちがえると<b>1時間・1日</b>とログインできない時間が長くなります。ほかの人のログインは止まりません。' },
      { who: 'all', i: 'menu', t: '種目の説明を見直しました', p: '約460種目の<b>やり方・ポイント・気をつけること</b>の間違いや言い方を直しました。12種目は名前も直しました（前の名前でも探せます）。' },
      { who: 'all', i: 'menu', t: '効く筋肉の図をぬり直しました', p: '筋肉の形からはみ出したり、ぎざぎざになったりしていた所を、<b>28か所すべて</b>、前と後ろの両方で筋肉の線にそってぬり直しました。' },
      { who: 'staff', i: 'menu', t: '部の種目は種目一覧に', p: 'メニューの「種目の動画」は<b>種目一覧</b>にまとめました（メニューの上の切り替えの右）。「部の種目」を押すと、部で登録した種目だけが出ます。主将・副主将は、種目一覧のいちばん上の「種目を登録」から登録します。', go: ['#exlist', '種目一覧を開く'] },
      { who: 'staff', i: 'cal', t: '週の途中で入部した人', p: '入部した週は、退部した週と同じく<b>週の目標（マスト）の回数に数えません</b>。次の週から数えます。' }
    ] },
    { rev: 4, ver: '2.31.0', date: '2026-12', title: '動画は1日1本に・種目一覧のご案内', items: [
      { who: 'player', i: 'check', t: '動画は1日1本', p: '<b>動画は1日1本だけ</b>出せます（「実施した」は1日1回なので）。出したあとに「撮る」を押しても、カメラは開きません。幹部に動画を取り消された日だけは、撮り直せます。' },
      { who: 'player', i: 'cal', t: '夜中（0時〜4時）の動画は前の日の分', p: '夜0時〜朝4時に撮った動画は、<b>前の日の分</b>になります。夜の筋トレが0時をまたいでも、その日の1回として数えます。撮る画面の上にも「12/5の分」のように出ます。' },
      { who: 'all', i: 'menu', t: '種目一覧で種目を探せます', p: 'ホームのいちばん下にあります。約970種目を、部位や器具で絞ったり、<b>自分がよくやる順</b>に並べたりできます。種目を押すと、<b>効く筋肉の図</b>ややり方が見られます。', go: ['#exlist', '種目一覧を開く'] }
    ] },
    { rev: 3, ver: '2.30.0', date: '2026-12', title: 'マックス測定と、種目の「効く筋肉」の図が入りました', items: [
      { who: 'all', i: 'crown', t: 'マックス測定とランキング', p: 'ベンチプレス・スクワット・デッドリフトのマックスを、自分のページの「<b>MAX・体重</b>」から入れられます（幹部は全員分をまとめて入れられます）。「ランキング」の「<b>マックス</b>」で、種目ごと・合計の順位が見られます（全体・FW・BK）。' },
      { who: 'all', i: 'menu', t: '効く筋肉の図・やり方・気をつけること', p: '辞典の約970種目すべてに、<b>効く筋肉の図</b>（メインは赤・サブはうすい赤）と、部で書いた<b>やり方・ポイント・気をつけること</b>が付きました。「種目一覧」や記録の種目名から開けます。' }
    ] },
    { rev: 2, ver: '2.29.0', date: '2026-12', title: 'やったメニューと種目辞典が新しくなりました', items: [
      { who: 'player', i: 'check', t: '1セットずつ記録・前回の数字・推定1RM', p: 'やったメニューは<b>1セットずつ</b>重さと回数を入れられます。<b>前回の数字</b>がうすく出て、「前回と同じを入れる」でまとめて入ります。<b>推定1RM</b>・合計・総負荷量も出ます。' },
      { who: 'player', i: 'rank', t: '重さの目安', p: 'ベンチプレス・スクワット・デッドリフトなどは、体重から<b>基本・目標・上級</b>の目安（ExRx の基準）が出ます。' },
      { who: 'player', i: 'cal', t: '部位ごとのセット数', p: '自分のページで、<b>この7日</b>に胸・背中・脚などを何セットやったかが見られます。' },
      { who: 'all', i: 'menu', t: '種目辞典と「種目一覧」', p: '記録の種目は約970種目の<b>辞典から選べます</b>（「ベンチ」「RDL」などの略し方でも出ます）。ホームのいちばん下の<b>「種目一覧」</b>で、部位・器具で絞ったり、自分がよくやる順に並べたりできます。' },
      { who: 'staff', i: 'users', t: '目安に届いた人・辞典にない種目', p: 'ホームに<b>「目安に届いた人」</b>が出ます。種目一覧のいちばん上に、記録に出てくる<b>辞典にない種目</b>が出て、新しい種目として登録するか「別の書き方」にできます。' }
    ] },
    { rev: 1, ver: '2.28.1', date: '2026-12', title: 'やったメニューを残せるようになりました', items: [
      { who: 'player', i: 'plus', t: 'やったメニューを残せます（任意）', p: '今日の動画を出したあと、ホームに<b>「今日やったメニューも記録しますか？」</b>が出ます。種目・重さ・回数・セットを入れられます。入れなくても「実施した」は動画で付きます。見られるのは<b>自分と幹部だけ</b>です。' }
    ] }
  ];
  function newsItems(n) {
    const m = me(), pl = !!mePlayer(), st = !!(m && m.perm !== 'guest' && can('anyStaff'));
    return n.items.filter((x) => (!x.on || (x.on === 'ai' && aiOn())) && (x.who === 'all' ? !!(m && m.perm !== 'guest') : x.who === 'player' ? pl : st));
  }
  /** 前から使っている人に、まだ見ていない「アップデート情報」を出す。出したら true */
  function maybeNews() {
    const m = me();
    if (!loginAll() || !m || m.perm === 'guest' || m.mustChange || TOUR || SETUP || gated() || $('#guide-root').innerHTML || $('#sheet-root').innerHTML || $('#cam-root .cam')) return false;
    if (!+store.get('guided', 0)) return false; // はじめて使う人には出さない（紹介を閉じたときに見たことにする）
    const seen = +store.get('newsSeen', 0) || 0;
    // AIの項目は、AIがオンのときだけ出す。オフのあいだに見た人には、オンになってから、その項目だけを1回出す（newsOff。2.34.0）
    const late = seen >= NEWS_REV && aiOn() && !!store.get('newsOff', 0);
    if (seen >= NEWS_REV && !late) return false;
    // まだ見ていない回を、まとめて1枚で出す（2.31.0。前は いちばん新しい回だけで、間の回を見ないままになっていた）
    const aiN = NEWS.find((x) => x.items.some((y) => y.on === 'ai'));
    const list = (late ? [Object.assign({}, aiN, { items: aiN.items.filter((y) => y.on === 'ai') })] : NEWS.filter((x) => x.rev > seen)).filter((x) => newsItems(x).length);
    if (!list.length) { store.set('newsSeen', NEWS_REV); return false; }
    if (swSoon()) { setTimeout(maybeNews, 1000); return true; } // まもなく新しい版への切りかえで読み込み直す：出してもすぐ消えるので、そのあとで出す（2.34.0）
    openNews(list);
    return true;
  }
  const newsList = (items) => '<ul class="news-l">' + items.map((x) => '<li><span class="news-ic" aria-hidden="true">' + icon(x.i) + '</span><div><b>' + esc(x.t) + '</b><p>' + (x.l ? x.l.map((y) => '<span class="news-b">・' + y + '</span>').join('') : x.p) + '</p>' +
    (x.go ? '<button class="btn small news-go" data-act="news-go" data-v="' + esc(x.go[0]) + '">' + icon('next') + esc(x.go[1]) + '</button>' : '') + '</div></li>').join('') + '</ul>';
  /** n：1回分、または まだ見ていない回の並び（新しい順） */
  function openNews(n) {
    const list = Array.isArray(n) ? n : [n || newsLatest() || NEWS[0]];
    const one = list.length === 1, n0 = list[0];
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide news" role="dialog" aria-modal="true" aria-label="アップデート情報">' +
      '<div class="guide-i" aria-hidden="true">' + icon('star') + '</div><h2>アップデート情報</h2>' +
      (one ? '<p class="news-v">バージョン ' + esc(n0.ver) + '</p>' + newsList(newsItems(n0))
        : '<p class="news-v">前に開いてから、' + list.length + '回アップデートしました</p>' + list.map((x) => '<h3 class="news-h">バージョン ' + esc(x.ver) + '</h3>' + newsList(newsItems(x))).join('')) +
      '<div class="actions"><button class="btn primary" data-act="news-close" autofocus>わかりました</button></div>' +
      '<p class="guide-n">あとからでも「設定」→「アップデート情報」で見られます</p></section>';
    document.body.classList.add('sheet-open'); // 見たことにするのは、閉じたとき（newsDone）：出した直後に読み込み直しになると、見られないまま二度と出なかった（2.34.0）
    const b = $('#guide-root [autofocus]'); if (b) b.focus({ preventScroll: true }); // 長いときも、上（見出し）から読めるように
    const g = $('#guide-root .guide'); if (g) g.scrollTop = 0;
  }
  /** 閉じた：見たことにする。AIがオフで、AIの項目を出せていなければ、覚えておく */
  function newsDone() {
    const seen = +store.get('newsSeen', 0) || 0;
    if (aiOn()) store.del('newsOff'); else if (NEWS.some((x) => x.rev > seen && x.items.some((y) => y.on === 'ai'))) store.set('newsOff', 1);
    store.set('newsSeen', NEWS_REV);
  }
  window.__news = () => openNews();
  /** 設定に「アップデート情報」を出すか（その人に見せる中身があるときだけ） */
  /** その人に見せる中身がある、いちばん新しい「アップデート情報」（選手だけ向けの回は、マネージャーには前の回を出す） */
  const newsLatest = () => NEWS.find((x) => newsItems(x).length) || null;
  const newsAny = () => !!(loginAll() && me() && me().perm !== 'guest' && newsLatest());
  function maybeIconAsk() {
    const m = me(), mm = m && memberById(m.id);
    if (!iconsOn() || !m || m.perm === 'guest' || !mm || mm.ic || store.get('iconAsk', 0) || TOUR || SETUP || gated() || $('#guide-root').innerHTML || $('#sheet-root').innerHTML || $('#cam-root .cam')) return false;
    store.set('iconAsk', 1);
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide icon-ask" role="dialog" aria-modal="true" aria-label="自分のアイコン">' +
      '<div class="guide-av">' + avatar(mm, 'av-lg') + '</div><h2>自分のアイコンを決めませんか？</h2>' +
      '<p>ランキング・応援・動画の一覧で、<b>名前の横</b>に出ます。<b>絵文字</b>か<b>写真</b>で決められます（1分）。</p>' +
      '<div class="actions"><button class="btn" data-act="icon-ask-later">あとで</button><button class="btn primary" data-act="icon-ask-go" autofocus>アイコンを決める</button></div>' +
      '<p class="guide-n">あとからでも、上のバーの自分のアイコン → 自分のページで決められます</p></section>';
    document.body.classList.add('sheet-open');
    const b = $('#guide-root [autofocus]'); if (b) b.focus();
    return true;
  }
  function clearGuideRoot() { $('#guide-root').innerHTML = ''; if (!$('#sheet-root').innerHTML) document.body.classList.remove('sheet-open'); }
  function maybeRoleTour() {
    const m = me(), key = m && TOUR_FOR[m.perm];
    if (!key || store.get('tour:' + key, 0) || store.get('tourAsk:' + key, 0) || TOUR || $('#guide-root').innerHTML || $('#sheet-root').innerHTML || $('#cam-root .cam') || !store.get('guided', 0)) return;
    store.set('tourAsk:' + key, 1);
    const what = { manager: loginAll() ? '動画の確認と免除の登録' : '記録のつけ方', leader: 'メニューの作り方と部の種目', admin: '部員・役職・部のルールの設定' }[key];
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide" role="dialog" aria-modal="true" aria-label="' + esc(TOURS[key].name) + 'の使い方">' +
      '<div class="guide-i" aria-hidden="true">' + icon(key === 'manager' ? 'check' : key === 'leader' ? 'menu' : 'gear') + '</div><h2>' + esc(TOURS[key].name) + 'の使い方</h2>' +
      '<p>' + esc(m.name) + ' さん、ようこそ。<b>' + what + '</b>を、実際の画面で案内します（1分）。</p>' +
      '<div class="actions"><button class="btn" data-act="tour-later">あとで</button><button class="btn primary" data-act="tour-start" data-v="' + key + '" autofocus>画面で案内を見る</button></div>' +
      '<p class="guide-n">あとからでも「使い方ガイド」で見られます</p></section>';
    document.body.classList.add('sheet-open');
    const b = $('#guide-root [autofocus]'); if (b) b.focus();
  }

  function vLogs() {
    if (!can('admin')) return '<p class="empty">操作履歴を見られるのは管理者だけです。</p>';
    let h = '<div class="sub-h"><a class="ibtn" href="#settings" aria-label="戻る">' + icon('back') + '</a><h1>操作履歴</h1></div>' +
      '<div class="toolbar"><button class="btn small" data-act="perf-open">アプリの速さ（部員のスマホ）</button></div>';
    if (!S.logs) { loadLogs(0); return h + '<p class="empty">読み込み中…</p>'; }
    if (!S.logs.list.length) return h + emptyState('list', 'まだ履歴がありません', '');
    h += '<ul class="logs">' + S.logs.list.map((x) =>
      '<li><div class="log-h"><b>' + esc(x.action) + '</b><time>' + esc(x.at.slice(5, 16).replace('-', '/')) + '</time></div>' +
      (x.detail ? '<p>' + esc(x.detail) + '</p>' : '') + '<small>' + esc(x.name || 'スプレッドシート') + (x.role ? '（' + esc(x.role) + '）' : '') + '</small></li>').join('') + '</ul>';
    if (S.logs.list.length < S.logs.total) h += '<div class="toolbar"><button class="btn" data-act="logs-more">もっと見る</button></div>';
    return h;
  }
  async function loadLogs(offset) {
    try {
      const r = await api('logs', { limit: 100, offset: offset });
      S.logs = { list: (offset && S.logs ? S.logs.list : []).concat(r.logs), total: r.total };
    } catch (e) { if (e && e.code === 'relogin') return; S.logs = { list: [], total: 0 }; toast(e.message, 'err'); }
    if (S.route.name === 'logs') render();
  }

