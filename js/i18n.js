// English / Japanese text. Language: ?lang=en|ja, then the saved choice, then the browser language.
// ?demo=1 always uses English (for the submission video).
(function () {
  'use strict';
  const AR = (window.AR = window.AR || {});

  // key: [English, Japanese]
  const D = {
    'aria.game': ['A back alley after the rain', '雨上がりの路地'],
    'aria.vol': ['Change volume', '音量切り替え'],
    'aria.tracks': ['Parts of the song', '曲のパート'],
    'aria.lang': ['Change language', '言語切り替え'],
    count: ['Lights', '灯り'],
    'vol.loud': ['Sound: loud', '音: 大'],
    'vol.quiet': ['Sound: quiet', '音: 小'],
    'vol.off': ['Sound: off', '音: なし'],

    part0: ['Rain drips', '雨だれ'],
    part1: ['Stomps', '足踏み'],
    part2: ['Glasses', 'グラス'],
    part3: ['Humming', 'ハミング'],
    part4: ['Bass', 'ベース'],
    part5: ['Chorus', 'サビ'],
    part6: ['Water voice', '水の声'],
    part7: ['Everyone sings', 'みんなの歌'],

    'title.lead': ['An alley just after the rain. Light five pumpkins and the residents who were there<br>all along appear, each adding a new part to the same song.',
      '雨上がりの路地。5つのカボチャに灯りをともすと、<br>そこにいた住人と、同じ曲の新しい音が現れる。'],
    'howto.pc': ['<b>PC</b> Move: arrow keys / WASD　Light: Space / Enter', '<b>PC</b> 移動: 矢印キー / WASD　灯す: Space / Enter'],
    'howto.phone': ['<b>Phone</b> Tap where you want to walk　Tap a pumpkin to light it', '<b>スマホ</b> タップした場所へ歩く　カボチャをタップで灯す'],
    'howto.sound': ['<b>Sound</b> Top-right button / M key', '<b>音</b> 右上のボタン / M キー'],
    'howto.note': ['Walk near the next pumpkin and you can faintly hear its part through the wall.<br>No sound on iPhone? Turn off silent mode.',
      '次のカボチャに近づくと、そこの音が壁ごしに少し聞こえる。<br>音が出ないときは iPhone のマナーモードを解除してね'],
    start: ['Start', 'はじめる'],

    'end1.p': ['Five lights, and the rain-soaked alley<br>now has a song and a party.', '5つの灯りで、雨上がりの路地に<br>一曲とパーティーができあがった。'],
    'end1.cat': ['The black cat is still asleep.<br>Someone was dancing in the puddles, too.<br>That child is waiting in the puddle by the dark alley.',
      '黒猫は、まだ寝ている。<br>水たまりの中でも、誰かが一緒に踊っていた。<br>その子は、暗い路地の前の水たまりで待っている。'],
    'end1.dance': ['Press Space (Dance on phones) to join in. Hit the beat and the lights answer.',
      'Space（スマホは「踊る」）で一緒に踊れる。拍に合わせると灯りが応える。'],
    stay: ['Keep dancing', 'このまま踊る'],
    restart: ['Start over', 'はじめから'],
    'end2.h': ['The sixth light', '6つ目の灯り'],
    'end2.p': ['The child by the dark alley had been listening to the song all along.<br>Only inside the water does that alley light up.',
      '暗い路地の子も、ずっとこの曲を聴いていた。<br>水の中でだけ、その路地には灯りがともる。'],
    'end2.cat': ['Back outside, the alley stays dark,<br>but look into its puddle and the blue light is still there.',
      '外へ戻っても、路地は暗いまま。<br>でも入口の水たまりをのぞけば、青い灯りが映っている。'],
    stay2: ['Keep listening', 'このまま聴く'],

    'act.light': ['Light', '灯す'],
    'act.dance': ['Dance', '踊る'],
    'act.look': ['Look in', 'のぞく'],
    'act.back': ['Back', '戻る'],
    'act.more': ['{n} more', 'あと{n}'],
    'p.light.key': ['Press Space to light', 'Space で灯す'],
    'p.light.touch': ['Tap to light', 'タップで灯す'],
    'p.locked': ['Light {n} more first', 'あと {n} つ灯すと点けられる'],
    'p.combo': ['♪ On the beat ×{n}', '♪ ぴったり ×{n}'],
    'p.dance.key': ['Press Space to dance (on the beat)', 'Space で一緒に踊る（拍に合わせて）'],
    'p.dance.touch': ['Tap Dance to join in', '「踊る」で一緒に踊る'],
    'p.in.key': ['Press Space to look into the puddle', 'Space で水たまりをのぞく'],
    'p.in.touch': ['Tap Look in', 'タップ「のぞく」で水たまりをのぞく'],
    'p.out.key': ['Press Space to go back out', 'Space で水の外へ戻る'],
    'p.out.touch': ['Tap Back to go back out', '「戻る」で水の外へ'],

    'pk0.place': ['The eaves', '軒先'],
    'pk0.who': ['Skeletons start dancing and stomp out the beat', '骸骨たちが踊りだし、足踏みでビートを刻む'],
    'pk1.place': ['The shop window', '店の窓'],
    'pk1.who': ['Behind the glass, a witch clinks her glasses', '窓の向こうで魔女がグラスを鳴らす'],
    'pk2.place': ['The alley bench', '路地のベンチ'],
    'pk2.who': ['Ghosts share their candy and hum', '幽霊たちがキャンディを分けながらハミング'],
    'pk3.place': ['The stair landing', '階段の踊り場'],
    'pk3.who': ['The pumpkin-head band starts on the bass', 'カボチャ頭のバンドがベースを弾きはじめる'],
    'pk4.place': ['The plaza', '広場'],
    'pk4.who': ['A hidden party. The song moves into its chorus', '隠れていたパーティー。曲はサビへ'],
    'cap.locked': ['Not yet. Light {n} more in the alley.', 'まだ灯らない。路地の灯りがあと {n} つ'],
    'cap.chorus.place': ['Chorus', 'サビ'],
    'cap.chorus': ['The whole alley became one song', '路地ぜんぶが、ひとつの曲になった'],
    'cap.sing.place': ['The alley', '路地'],
    'cap.sing': ['The hidden neighbours start singing too', '隠れていた住人たちも、一緒に歌いだした'],
    'cap.mirror.place': ['The alley in the water', '水の中の路地'],
    'cap.mirror': ['Blue lights line the alley that was always dark', '暗かったはずの路地に、青い灯りが続いている'],
    'cap.back.place': ['The alley', '路地'],
    'cap.back': ['The alley is still dark, but the water still holds the light', '路地は暗いまま。でも水の中には、灯りが映っている'],
    'cap.wait.place': ['The puddle', '水たまり'],
    'cap.wait': ['The child in the water is still waiting', '水の中の子が、まだ待っている'],
    'cap.p6.place': ['The sixth light', '6つ目の灯り'],
    'cap.p6': ['The child who listened all along adds the last voice', 'ずっと聴いていた子が、最後の音を重ねる']
  };

  function detect() {
    const q = new URLSearchParams(location.search);
    if (q.has('demo')) return 'en';
    const l = q.get('lang');
    if (l === 'en' || l === 'ja') return l;
    try { const s = localStorage.getItem('arlp-lang'); if (s === 'en' || s === 'ja') return s; } catch (e) { /* private mode */ }
    return (navigator.language || '').toLowerCase().indexOf('ja') === 0 ? 'ja' : 'en';
  }
  let lang = detect();

  function t(key, vars) {
    const e = D[key];
    let s = e ? (lang === 'ja' ? e[1] : e[0]) : key;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(String(vars[v]));
    return s;
  }
  // texts come only from the dictionary above, so innerHTML is safe here
  function apply() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.innerHTML = t(el.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria'))); });
    const b = document.getElementById('lang-btn');
    if (b) b.textContent = lang === 'ja' ? 'EN' : '日本語';
  }
  function set(l) {
    lang = l;
    try { localStorage.setItem('arlp-lang', l); } catch (e) { /* ignore */ }
    apply();
  }

  AR.I18N = { t, apply, set, get lang() { return lang; } };
})();
