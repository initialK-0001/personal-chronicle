<?php
declare(strict_types=1);
require __DIR__.'/../src/bootstrap.php';
require __DIR__.'/../src/Backup.php';
use Chronicle\{Store,Legacy,LegacyEditor,Gallery,RevisionHistory,Failure,Backup};

function verify(bool $pass, string $label): void {if (!$pass) throw new RuntimeException($label);}
function missing(callable $read): void {
    try {$read();} catch (Failure $e) {verify($e->status===404,'非公開の参照先');return;}
    throw new RuntimeException('非公開の参照先が読めました');
}
function post(Store $s,string $title,array $extra=[]): string {
    $p=$s->create($extra+['title'=>$title,'blocks'=>[['type'=>'paragraph','text'=>$title.'の本文']],'tags'=>['青']]);
    $s->change((int)$p['id'],1,'release');
    return (string)$p['id'];
}
function checkGallery(Store $s, Legacy $legacy): void {
    $posts=array_merge($s->publicPosts(),$legacy->posts());
    $g=new Gallery($posts);
    $page=$g->exhibition('4',Gallery::publishedRoom($s,'4'),0);
    verify(strpos($page,'旧記録')<strpos($page,'第二版') && str_contains($page,'旧記録') && !str_contains($page,'初版の本文'),'展示順と非公開化');
    verify(!str_contains(Store::json($posts),'"exhibition":') && !str_contains(Store::json($posts),'未公開追記'),'未公開データを公開APIに含めない');
    $series=$g->series('青',0);
    verify(str_contains($series,'第二版') && str_contains($series,'旧記録') && !str_contains($series,'ポーズ資料'),'公開テーマとポーズ除外');
    $history=(new RevisionHistory($s,$legacy))->page('3',0,'2','3');
    verify(str_contains($history,'未公開追記') && str_contains($history,'第二版'),'通常投稿の履歴');
    $oldHistory=(new RevisionHistory($s,$legacy))->page('legacy-80',0,'0','1');
    verify(str_contains($oldHistory,'移行時の本文') && str_contains($oldHistory,'旧記事の下書き'),'旧記事の原文と改訂');
    $versions=$g->versions('1','','',0,0);
    verify(str_contains($versions,'第二版') && !str_contains($versions,'初版の本文'),'公開中の版のみ');
    missing(fn()=>$g->versions('1','2','3',0,0));
    $month=$g->rediscover('','','','',0,new DateTimeImmutable('2026-11-30T15:01:00Z'));
    verify(str_contains($month,'2025/12の投稿') && str_contains($month,'旧記録') && !str_contains($month,'第二版の本文'),'前年同月の日本時間境界');
    verify(str_contains($g->rediscover('','legacy-80','3','',0),'第二版の本文'),'旧記事と新しい投稿の比較');
    verify(str_contains($g->rediscover('random','','','',0),'別の投稿を読む'),'ランダムに再発見');
}
$root=sys_get_temp_dir().'/chronicle-gallery-'.bin2hex(random_bytes(8));
mkdir($root);mkdir($root.'/images');mkdir($root.'/legacy');mkdir($root.'/restored');
try {
    $s=new Store(new PDO('sqlite::memory:'));$s->initialize();
    $legacy=new Legacy($s,true);
    $w=post($s,'作品',['work'=>['role'=>'work','parent'=>null]]);
    $a=post($s,'初版',['work'=>['role'=>'version','parent'=>$w]]);
    $b=post($s,'第二版',['work'=>['role'=>'version','parent'=>$w]]);
    $s->stageImport([['legacy_id'=>80,'type'=>'post','path'=>'/old-test','title'=>'旧記録','published_at'=>'2025-11-30T15:00:00Z','updated_at'=>null,'status'=>'publish','terms'=>[['taxonomy'=>'post_tag','slug'=>'blue','name'=>'青']],'original_html'=>'<p>移行時の本文</p>']]);
    (new LegacyEditor($s,$legacy))->change(80,0,'draft',['title'=>'旧記録','html'=>'<p>旧記事の下書き</p>']);
    post($s,'青い展示',['blocks'=>[],'exhibition'=>['legacy-80',$a,$b]]);
    post($s,'ポーズ資料',['tags'=>['ポーズ','青']]);
    $s->change((int)$a,2,'unpublish');
    $p=json_decode($s->one((int)$b)['draft_json'],true);$p['blocks'][]=['type'=>'paragraph','text'=>'未公開追記'];
    $s->change((int)$b,2,'draft',$p);
    checkGallery($s,$legacy);
    Backup::export($s,['images'=>$root.'/images','legacy_uploads'=>$root.'/legacy'],$root.'/backup');
    $t=new Store(new PDO('sqlite::memory:'));$t->initialize();
    Backup::restore($t,['images'=>$root.'/restored'],$root.'/backup');
    checkGallery($t,new Legacy($t,true));
    $s->change(4,2,'trash');
    missing(fn()=>(new Gallery($s->publicPosts()))->exhibition('4',Gallery::publishedRoom($s,'4'),0));
    echo "展示順・公開範囲・新旧比較・シリーズ・再発見・改訂履歴とバックアップ復元を確認\n";
} finally {
    $it=new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root,FilesystemIterator::SKIP_DOTS),RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($it as $f) $f->isDir()?rmdir($f->getPathname()):unlink($f->getPathname());
    rmdir($root);
}
