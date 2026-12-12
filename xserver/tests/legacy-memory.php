<?php
declare(strict_types=1);
require __DIR__.'/../src/bootstrap.php';
require_once __DIR__.'/../src/Backup.php';
use Chronicle\{Store,Legacy,LegacyEditor,LegacyMemory,Backup,Failure};
function verifyMemory($ok,string $reason):void { if(!$ok)throw new RuntimeException($reason); }
function rejectsMemory(callable $fn,int $code):void {
    try{$fn();throw new RuntimeException('無効な指定を受け付けました');}
    catch(Failure $e){verifyMemory($e->status===$code,'想定外の応答 '.$e->getMessage());}
}
$s=new Store(new PDO('sqlite::memory:'));$s->initialize();
$packed=base64_encode(gzencode(Store::json(['models'=>[
    ['name'=>'花','character'=>'101'],['name'=>'花','character'=>'102'],['name'=>'空','character'=>'103']
]])));
$s->db->prepare("INSERT INTO chronicle_posts(id,draft_json,created_at) VALUES(1,?,?)")
  ->execute([Store::json(['title'=>'展示','blocks'=>[],'tags'=>[],'vroidHub'=>$packed]),gmdate('c')]);
$rows=[];
foreach(range(1,54) as $i) {
    $rows[]=['legacy_id'=>$i,'type'=>'post','title'=>'','terms'=>[],'path'=>'/old/'.$i,'status'=>$i===3?'private':'publish',
      'original_record'=>['post_password'=>$i===4?'test':''],'published_at'=>$i===1?'2025-12-31T15:00:00Z':'2024-01-01T03:00:00Z',
      'updated_at'=>null,'original_html'=>'<p>花と空の写真 '.$i.'</p>'.($i===1?'<img src="/wp-content/uploads/test.jpg">':''),
      'archive_source'=>$i<=4?'mixi2':'X'];
}
$s->stageImport($rows);
$l=new Legacy($s,true);$e=new LegacyEditor($s,$l);$m=new LegacyMemory($s,$l);
$a='vroid-1-101';$b='vroid-1-103';$alias='vroid-1-102';
$one=fn(int $id)=>$m->browse(['id'=>(string)$id])['post'];
$ids=fn(array $filters)=>array_column($m->browse($filters)['posts'],'id');
$save=fn(string $op,array $posts,array $keys)=>$m->save(['action'=>$op,'posts'=>$posts,'characters'=>$keys]);
verifyMemory(count($ids([]))===50&&count($ids(['offset'=>'50']))===4,'ページ送り');
verifyMemory($ids(['view'=>'images','year'=>'2026','month'=>'01','search'=>'空の写真'])===[1],'日本時間・画像・本文');
verifyMemory($ids(['source'=>'mixi2','view'=>'articles','visibility'=>'private'])===[4,3],'非公開・文章のみ');
verifyMemory(!$m->memories($a)['posts']&&!$ids(['character'=>'linked']),'本文の名前だけでは未設定');
$e->change(1,0,'draft',['title'=>'未公開の変更','html'=>'<p>下書き</p>']);
$before=$e->one(1);
$save('set',[$one(1)],[$a,$alias,$b]);
verifyMemory($one(1)['characters']===[$a,$b]&&$e->one(1)===$before,'別名の統合と編集状態');
$save('add',[$one(2),$one(3),$one(4)],[$b]);
verifyMemory(array_column($m->memories($b)['posts'],'id')===['legacy-1','legacy-2'],'非公開とパスワード保護を除外');
verifyMemory(!str_contains(Store::json($m->memories($alias)),'下書き')&&count($m->memories($a)['posts'])===1,'他のキャラと下書きを除外');
$old=$one(2);$save('add',[$old],[$a]);
rejectsMemory(fn()=>$save('remove',[$one(1),$old],[$b]),409);
verifyMemory($one(1)['characters']===[$a,$b],'競合時に一括処理を取り消す');
$save('remove',[$one(1),$one(2)],[$b]);
verifyMemory($ids(['character'=>$alias])===[1,2]&&!$m->memories($b)['posts'],'ほかのキャラを維持');
$save('set',[$one(2)],[]);
verifyMemory($ids(['source'=>'mixi2','character'=>'none'])===[2],'未設定に戻す');
rejectsMemory(fn()=>$save('set',[$one(1)],['invalid']),400);
rejectsMemory(fn()=>$m->memories(null),400);
rejectsMemory(fn()=>$one(400),404);
$e->change(1,1,'unpublish',null);
verifyMemory(!$m->memories($a)['posts']&&$one(1)['characters']===[$a],'公開停止で参照停止');
$tmp=sys_get_temp_dir().'/memory-test-'.bin2hex(random_bytes(8));mkdir($tmp,0700);
try{
    foreach(['img','legacy','restored'] as $dir)mkdir($tmp.'/'.$dir,0700);
    Backup::export($s,['images'=>$tmp.'/img','legacy_uploads'=>$tmp.'/legacy'],$tmp.'/save');
    $target=new Store(new PDO('sqlite::memory:'));$target->initialize();
    Backup::restore($target,['images'=>$tmp.'/restored'],$tmp.'/save');
    $restored=new LegacyMemory($target,new Legacy($target,true));
    verifyMemory($restored->browse(['id'=>'1'])['post']===$one(1),'キャラの復元');
}finally{
    foreach(new RecursiveIteratorIterator(new RecursiveDirectoryIterator($tmp,FilesystemIterator::SKIP_DOTS),RecursiveIteratorIterator::CHILD_FIRST) as $file)
        $file->isDir()?rmdir($file->getPathname()):unlink($file->getPathname());
    rmdir($tmp);
}
echo "旧記事の検索・紐付け・競合・公開範囲・バックアップ復元を確認\n";
