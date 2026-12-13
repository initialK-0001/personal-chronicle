<?php
declare(strict_types=1);
require_once __DIR__.'/../src/bootstrap.php';
use Chronicle\{Store,Nichijo,Failure};
function ensureTalk(bool $ok,string $msg):void{if(!$ok)throw new RuntimeException($msg);}
$room='nichijo-'.str_repeat('a',32).'-';
$link='https://example.org/info?q=123&sort=desc';
$source=['type'=>'link','id'=>$room.'url','url'=>$link,'text'=>$link];
$turn=['type'=>'paragraph','id'=>$room.'1-1','text'=>"加恋\n春です🌸",'nichijo'=>['v'=>1,'parts'=>[['karen','wine',7,0]]]];
$p=['title'=>'春の便り','tags'=>['自動日常系'],'blocks'=>[$source,$turn]];
$db=new Store(new PDO('sqlite::memory:'));
$db->initialize();
$draft=$db->create($p);
$draftId=(int)$draft['id'];
$saved=json_decode($db->one($draftId)['draft_json'],true);
ensureTalk($saved['blocks']==$p['blocks'] && $db->publicPosts()===[],'private');
ensureTalk(Nichijo::cast($db->publicPosts())===[],'no unpublished avatars');
$db->change($draftId,(int)$draft['revision'],'release',$p);
$feed=$db->publicPosts();
$block=$feed[0]['blocks'][1];
ensureTalk(!isset($block['id'])&&$block['nichijo']===$turn['nichijo']&&$feed[0]['blocks'][0]['url']===$link,'public');
$work=static fn($id,$name)=>['key'=>'vroid-3-'.$id,'name'=>$name];
$gallery=['id'=>'3','characterWorks'=>[$work('41','Yamada Karen'),$work('42','Yamada Midori'),$work('43','Rouge')]];
ensureTalk(Nichijo::cast($feed)['karen']['url']===null,'no match');
$cast=Nichijo::cast([...$feed,$gallery]);
ensureTalk(array_keys($cast)===['karen']&&$cast['karen']['url']==='/exhibitions/3?character=41','published names');
$gallery['characterWorks'][]=$work('44','山田 加恋');
ensureTalk(Nichijo::cast([...$feed,$gallery])['karen']['url']===null,'ambiguous');
unset($turn['nichijo']);
ensureTalk(Nichijo::publicBlock($turn)['nichijo']===['v'=>0],'legacy');
$turn['id']='journal';
ensureTalk(!isset(Nichijo::publicBlock($turn)['nichijo']),'unrelated');
foreach ([['karen','url(bad)',7,0],['no','wine',7,0],['karen','wine',-1,0],['karen','wine',7,99]] as $bad){
    $badPost=$p;$badPost['blocks'][1]['nichijo']['parts']=[$bad];
    try{Store::content($badPost);throw new RuntimeException('accepted invalid');}catch(Failure){}
}
echo "OK nichijo\n";
