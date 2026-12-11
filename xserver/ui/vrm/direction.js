// Only the editor interprets text. Persist the resolved cues alongside the private note.
export const examples={
 '気だるげ':'気だるげで、やや悲しげ。肩を落とし、重心を移してゆっくり顔を上げる。手振り、ウインク、お辞儀なし。',
 'クール':'クールな真顔。ふと視線をそらす。動きは控えめに。',
 'はにかむ':'恥ずかしそうに首をかしげて、最後に少しだけ微笑む。手は振らない。',
 '元気':'元気いっぱい。笑顔で大きく手を振る。ウインクする。'
};
const quiet={smile:'off',wave:'off',wink:'off',bow:'off',tilt:'off',amount:'small'};
const profiles=[
 [/気[怠だ]る|気怠い|けだる|脱力|ダウナー|アンニュイ|気力がない|眠[そいた]|ねむ[そた]|だるそう|無気力|やる気[がのは]?(?:な|無)|かったる|億劫|ため息|物憂|気乗りしな|面倒くさそう|めんどくさそう/,
  {...quiet,face:'tired',speed:'slow',gaze:'lift'}],
 [/クール|無愛想|冷た[いくそ]|無表情|真顔|無口|無機質|凛と|すまし顔|淡々|ツンと|淡白/,
  {...quiet,face:'cool'}],
 [/悲し|切な|寂し|さびし|しょんぼり|泣きそう/,{...quiet,face:'sad',gaze:'down',speed:'slow'}],
 [/不機嫌|むすっ|ムスッ|怒[りっる]|怒って|ぷんぷん|ジト目/,{...quiet,face:'angry'}],
 [/はにか|照れ|恥ずかし|シャイ|人見知り/,{...quiet,face:'shy',gaze:'aside',smile:'small',tilt:'on'}],
 [/穏やか|おっとり|優し|やさし|落ち着[いきく]|おとなしい|大人し|柔らか|清楚|上品|しっとり/,
  {...quiet,face:'gentle',speed:'slow',smile:'small',bow:'on'}],
 [/元気|明る[いくめ]|活発|はつらつ|楽しそう|無邪気|陽気|ハイテンション/,
  {face:'bright',smile:'on',wave:'on',wink:'on',amount:'big',speed:'fast'}]
];
const gestures=[
 ['smile',/笑顔|笑[わいうえっ]|わら[わいうっ]|笑み|微笑|ほほえ|にっこり|ニッコリ|にこにこ|ニコニコ|にこっ|ニコッ|スマイル|口角[をは]?上げ/],
 ['wave',/手[をはもが]?振|手[をはもが]?ふ[らりるれっ]|手振り|バイバイ|ばいばい/],
 ['wink',/ウ[ィイ]ンク|う[ぃい]んく|片目[をは]?閉じ/],
 ['bow',/お?[辞じ]儀|おじぎ|会釈|挨拶|あいさつ|[ぺペ]こり|頭[をは]?下げ/],
 ['tilt',/首[をはも]?([傾か]しげ|傾け|かたむけ)|小首|首かしげ/],
 ['turn',/回転|[ひ一]と?回り|くる[りっ]|回[らるっ]|ターン/],
 ['cute',/媚び|こび|ぶりっ[子こ]|あざと|愛想を振りま/]
];
const negative=/^(?:.{0,16}?)(?:な[いしく]|無[いしく]|せん|ず(?!つ)|ません|禁止|不要|やめ|止め|控え[てる]|避け|やだ|嫌|抜き|NG|オフ|off|いら[んな]|要ら|ぬよう)/i;
function cues(text){
 const hits=[];
 for(const [key,re] of gestures){
  for(const match of text.matchAll(new RegExp(re,'g'))){
   hits.push({key,start:match.index,end:match.index+match[0].length,word:match[0]});
  }
 }
 hits.sort((a,b)=>a.start-b.start);
 // A shared negation can apply to a list but must stop at a verb or sentence break.
 for(let i=hits.length-1;i>=0;i--){
  const h=hits[i],next=hits[i+1];
  const after=text.slice(h.end,next?.start);
  const part=after.split(/[。！!？?\n、,・／/]/)[0];
  const list=/^(?:り|み|む|る|ること|する|も|は|と|や|及び|および|もしくは|[、,・／/])*$/;
  h.off=negative.test(part)||
   (next?.off&&(list.test(after)||(next.key==='cute'&&after==='で'))&&!/[。！!？?\n]/.test(after));
  h.before=text.slice(hits[i-1]?.end??0,h.start).split(/[。！!？?\n]/).at(-1);
  h.after=part;
 }
 return hits;
}
export function interpret(prompt){
 const text=prompt.normalize('NFKC').replace(/[ \t　]/g,'');
 const d={};
 for(const [pattern,profile] of profiles){
  const found=text.match(pattern);
  if(found&&!/^(?:じゃない|ではな|さは不要|にしない|すぎない)/.test(text.slice(found.index+found[0].length))){
   Object.assign(d,profile);break;
  }
 }
 const hits=cues(text);
 if(hits.some(h=>h.key==='cute'&&h.off))Object.assign(d,quiet);
 for(const {key,word,off,before,after} of hits){
  if(key==='cute'||off)continue;
  if(key==='smile'){
   d.smile=/最後|ラスト|終わり|終盤/.test(before+after)?'end':
    /微笑|ほほえ|少し|ちょっと|軽[くい]|かすか|ほんのり|うっすら|控えめ|薄[くい]/.test(before+word+after)?'small':'on';
  }else d[key]='on';
 }
 // Explicit prohibitions take precedence over character defaults and randomized shots.
 for(const {key,off} of hits)if(off&&key!=='cute')d[key]='off';
 if(/半目|目を細め|まぶた[をは]?重/.test(text))d.lids='half';
 if(/伏し目|うつむ|俯[きくい]|下[をに]?向|目線[はを]?下|視線[をは]?落と/.test(text))d.gaze='down';
 if(/(?:顔|目線|視線|まなざし|頭)[をはが]?(?:ゆっくり|少しずつ|そっと)?(?:上げ|あげ)|上目遣い/.test(text))d.gaze='lift';
 if(/(?:視線|目線|目|顔)[をはが]?(?:横に|少し|ふっと)?(?:そら|逸ら|外)|よそ見|横[をに]?向|流し目/.test(text))d.gaze='aside';
 if(/正面|カメラ目線|こちら[をに]?見|まっすぐ見|目を合わせ/.test(text))d.gaze='front';
 if(/(?:目|視線)[をは]?合わせ(?:な|ず)|こちら[をは]?見(?:な|ず)|カメラ目線(?:は)?(?:なし|にしない)/.test(text))d.gaze='aside';
 if(/ゆっくり|のんびり|ゆったり|スロー|遅[くめ]|緩やか|のろのろ/.test(text))d.speed='slow';
 if(/きびきび|キビキビ|素早|速[くめい]|テンポよく/.test(text))d.speed='fast';
 if(/大き[くめな]|ダイナミック|おおげさ/.test(text))d.amount='big';
 if(/(?:動き|動作|仕草|身振り)(?:は|を|も|が)?(?:小さ|控え|ひかえ|最小|少な|抑え)|小さく手|おとなしめ|静かに/.test(text))d.amount='small';
 if(/口[をはも]?(?:閉じ|とじ|開け[ずな])|口パク(?:は)?(?:なし|禁止|しない)/.test(text))d.mouth='closed';
 if(/(?:^|[、。\s])(?:全く|一切|ほぼ)?動か[なず]|動き[はも]?(?:なし|ゼロ)|静止|じっとしたまま/.test(text)){
  Object.assign(d,{amount:'still',wave:'off',wink:'off',bow:'off',tilt:'off',turn:'off'});
 }
 return d;
}
const labels={
 lids:{half:'半目'},face:{tired:'気だるげ',cool:'クール',shy:'はにかむ',gentle:'穏やか',bright:'元気',angry:'不機嫌',sad:'悲しげ'},
 smile:{off:'笑顔なし',on:'笑顔',small:'ほほ笑み',end:'最後だけほほ笑む'},
 gaze:{down:'伏し目',lift:'伏し目から顔を上げる',aside:'視線をそらす',front:'正面を向く'},
 speed:{slow:'ゆっくり',fast:'きびきび'},amount:{small:'動きは控えめ',still:'静止',big:'大きな動き'},mouth:{closed:'口を閉じる'}
};
const motions={wave:'手振り',wink:'ウインク',bow:'お辞儀',tilt:'首かしげ',turn:'一回転'};
export function describe(d){
 const result=Object.keys(labels).map(k=>labels[k][d[k]]).filter(Boolean);
 if(d.face==='tired'){
  if(d.smile==='off')result.push('やや悲しげ');
  if(d.amount!=='still')result.push('肩を落として重心を移す');
 }
 for(const state of ['on','off']){
  const group=Object.keys(motions).filter(k=>d[k]===state).map(k=>motions[k]);
  if(group.length)result.push(group.join('・')+(state==='on'?'あり':'なし'));
 }
 return result.join(' ／ ');
}
