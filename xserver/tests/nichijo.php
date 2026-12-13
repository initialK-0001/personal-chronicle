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
$first="美都理\n発表します🌷";
$chorus="加恋・Rouge\nええーっ？";
$b=['type'=>'paragraph','id'=>$room.'1-2','text'=>$first."\n\n".$chorus,'nichijo'=>['v'=>1,
    'parts'=>[['midori','mint',mb_strlen($first),0],['karen','white',mb_strlen($chorus),0]]]];
$test=$db->create(['title'=>'会話','tags'=>['自動日常系'],'blocks'=>[$b]]);
$doc=json_decode($db->one((int)$test['id'])['draft_json'],true);
ensureTalk($doc['blocks'][0]==$b,'multi speaker round trip');
ensureTalk(!isset(Nichijo::cast($db->publicPosts())['rouge']),'no private speaker');
$cast=Nichijo::cast([$doc,$gallery]);
ensureTalk(count($cast)===3&&$cast['rouge']['url']==='/exhibitions/3?character=43','also link the second listener');
echo "OK nichijo\n";

$connect=['post'=>(string)$draftId,'room'=>str_repeat('a',32)];
$list=fn()=>Nichijo::history($db,['op'=>'list','links'=>[$connect]]);
$get=fn()=>Nichijo::history($db,['op'=>'read']+$connect);
$info=$list()['items'];
ensureTalk(count($info)===1 && $info[0]['count']===1 && $info[0]['title']==='春の便り' && !isset($info[0]['blocks']),'header only');
ensureTalk(Nichijo::history($db,['op'=>'list','links'=>[['room'=>str_repeat('b',32)]+$connect]])['items']===[],'mapping');
ensureTalk($get()['version']===0,'no private state');
$meta=$connect+['op'=>'attach','revision'=>2,'version'=>0,'sealed'=>str_repeat('s',80),'digest'=>str_repeat('c',64)];
ensureTalk(Nichijo::history($db,$meta)['version']===1 && Nichijo::history($db,$meta)['version']===1,'retry');
ensureTalk($get()['sealed']===$meta['sealed']&&!str_contains(Store::json([$db->publicPosts(),$db->state()]),$meta['sealed']),'admin only');
try{Nichijo::history($db,['digest'=>str_repeat('e',64)]+$meta);throw new RuntimeException('stale save');}catch(Failure $e){ensureTalk($e->status===409,'conflict');}
$db->change($draftId,2,'trash');
ensureTalk($list()['items']===[],'hide when trashed');
foreach(['read','attach'] as $op){
    try{Nichijo::history($db,['op'=>$op]+$meta);throw new RuntimeException('trash visible');}catch(Failure $e){ensureTalk($e->status===404,'trash');}
}
$db->change($draftId,3,'restore');
ensureTalk($list()['items'][0]['published']===true && $get()['sealed']===$meta['sealed'],'restore');
echo "OK history\n";
