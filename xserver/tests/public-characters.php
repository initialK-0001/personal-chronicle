<?php
declare(strict_types=1);

require_once __DIR__.'/../src/bootstrap.php';
use Chronicle\{Store,Legacy,LegacyEditor,PublicCharacters,Works,Web};

function checkLinks(bool $ok,string $reason):void {
    if (!$ok) throw new RuntimeException($reason);
}
$s=new Store(new PDO('sqlite::memory:'));$s->initialize();
$legacy=new Legacy($s,true);
$db=$s->db;
$date='2026-01-01T00:00:00Z';
$label='花 & 空';
$models=[];
foreach (['121'=>$label,'122'=>$label,'123'=>'海'] as $cid=>$name) {
    $models[]=['character'=>(string)$cid,'name'=>$name,'id'=>'55'.$cid,'date'=>$date,'image'=>'','version'=>'初版'];
}
$pack=fn($models)=>base64_encode(gzencode(Store::json(['owner'=>'999','models'=>$models,'artworks'=>[]])));
$doc=fn($title)=>['title'=>$title,'tags'=>[],'blocks'=>[['type'=>'paragraph','text'=>'本文']]];
$docs=[
    1=>$doc('展示')+['vroidHub'=>$pack($models)],
    2=>$doc('人物紹介')+['work'=>['role'=>'work','character'=>'vroid-1-122','parent'=>null]],
    3=>$doc('バージョン')+['work'=>['role'=>'version','parent'=>'2']],
    4=>$doc('制作記録')+['work'=>['role'=>'related','parent'=>'3']],
    5=>$doc('無関係な記事')
];
foreach ($docs as $id=>$p) {
    $draft=$p;
    if ($id===1) {
        $models[0]['name']='下書きの名前';
        $draft['vroidHub']=$pack($models);
    }
    $db->prepare("INSERT INTO chronicle_posts(id,draft_json,snapshot_json,visibility,created_at,published_at)
       VALUES(?,?,?,'public',?,?)")->execute([$id,Store::json($draft),Store::json($p),$date,$date]);
}
foreach (range(10,14) as $id) {
    $s->stageImport([['legacy_id'=>$id,'type'=>'post','terms'=>[],'title'=>'','path'=>'/old/'.$id,
      'original_html'=>'<p>記録'.$id.'</p>','status'=>$id===11?'private':'publish',
      'updated_at'=>null,'published_at'=>'2026-01-'.$id.'T00:00:00Z',
      'original_record'=>['post_password'=>$id===12?'test':'']]]);
    $keys=match($id){
        10=>['vroid-1-122','vroid-1-121','vroid-1-123','vroid-2-800'],
        13=>['vroid-1-123'],14=>[],default=>['vroid-1-121']
    };
    $db->prepare('INSERT INTO chronicle_legacy_characters VALUES(?,1,?)')->execute([$id,Store::json($keys)]);
}
$editor=new LegacyEditor($s,$legacy);
$editor->change(10,0,'draft',['title'=>'未公開','html'=>'<p>下書き本文</p>']);
$posts=$s->publicPosts();
$posts[]=['id'=>'hub-1-model-555','work'=>['role'=>'version','parent'=>'2']];
$posts[]=['id'=>'hub-1-media-7-1','hubLinks'=>[['url'=>'/?post=hub-1-model-555'],['url'=>'/exhibitions/1?character=123']]];
$links=new PublicCharacters($s,$posts);
$links->annotate($posts);
$byId=array_column($posts,null,'id');
foreach ([2,3,4,'hub-1-model-555'] as $id)
    checkLinks(array_column($byId[$id]['postCharacters'],'name')===[$label],'親作品とバージョンのキャラ名');
checkLinks(count($byId['hub-1-media-7-1']['postCharacters'])===2,'共演の撮影作品');
checkLinks(!isset($byId[5]['postCharacters']),'無関係な記事');
$archives=$links->archive($legacy);
$cards=array_column($archives,null,'id');
checkLinks(!isset($cards['legacy-11'],$cards['legacy-12']) && count($cards)===3,'公開記事のみ');
checkLinks(!isset($cards['legacy-14']['postCharacters']),'割当なし');
checkLinks(array_column($cards['legacy-10']['postCharacters'],'name')===[$label,'海'],'複数人・統合と非公開名の除外');
checkLinks(!str_contains(Store::json([$archives,$posts]),'下書き'),'下書きの混入');
checkLinks(array_column($links->related($legacy,'2'),'id')===['legacy-10'],'キャラごとの限定');
checkLinks(count($links->related($legacy,'vroid-1-123'))===2,'紹介投稿が未作成のキャラ');
$nav=(new Works($s))->navigation('2',array_slice($posts,0,5),array_merge($archives,$archives));
checkLinks(substr_count($nav,'記録10')===1 && !str_contains($nav,'記録13') && str_contains($nav,'制作記録'),'重複と他キャラの混入');
checkLinks(strpos($nav,'記録10')<strpos($nav,'制作記録'),'初出日時の降順');
$article=$legacy->page($legacy->find('/old/10'),$links->forLegacy(10));
foreach ([$nav,$article,Web::card($byId[3])] as $html) {
    checkLinks(str_contains($html,'href="/exhibitions/1?character=121"')&&str_contains($html,'花 &amp; 空'),'キャラへのリンク');
}
$editor->change(10,1,'unpublish',null);
checkLinks(!$links->related($legacy,'2'),'公開停止の反映');
echo "旧記事・紹介・バージョン・関連投稿・共演・公開範囲を確認\n";
