<?php
declare(strict_types=1);
namespace Chronicle;

/** Display data is derived at read time. Never persist URLs or image data supplied by a speaker. */
final class Nichijo {
    private const NAMES=[
        'karen'=>['加恋','山田加恋','Yamada Karen','Karen Yamada','Karen'],
        'midori'=>['美都理','山田美都理','Yamada Midori','Midori Yamada','Midori'],
        'rouge'=>['Rouge'],'violet'=>['Violet'],'frieda'=>['Frieda'],
    ];
    private const COLORS='mint sky lilac rose peach lemon lime soda coral sand pine marine dusk plum wine white ivory silver charcoal black';

    // 管理者の連携先が指定した通常記事だけを照合する。公開・非公開・ゴミ箱の状態は常に記事が決める。
    private static function roomMarker(string $room, mixed $first, mixed $second):int {
        if (!preg_match('/^[a-f0-9-]{7,48}$/D',$room)) return 0;
        $prefix='nichijo-'.$room.'-';
        $id=$first===$prefix.'url'?$second:$first;
        return is_string($id)&&preg_match('/^'.$prefix.'1-([1-9][0-9]{0,5})$/D',$id,$m)?(int)$m[1]:0;
    }

    private static function listing(Store $store, mixed $links):array {
        if (!is_array($links)||!array_is_list($links)||count($links)>50) throw new Failure('会話を選び直してください');
        $ids=[];
        foreach ($links as $link) {
            if (!is_string($link['post']??null)||!preg_match('/^[1-9][0-9]{0,18}$/D',$link['post'])||
                !is_string($link['room']??null)) throw new Failure('会話を選び直してください');
            $ids[$link['post']]=$link['room'];
        }
        if (!$ids) return ['items'=>[]];
        $db=$store->db;
        $mysql=$db->getAttribute(\PDO::ATTR_DRIVER_NAME)==='mysql';
        $col=static function(string $path) use($mysql):string {
            $sql="JSON_EXTRACT(draft_json,'$.$path')";
            return $mysql?"JSON_UNQUOTE($sql)":$sql;
        };
        $in=implode(',',array_fill(0,count($ids),'?'));
        $query=$db->prepare("SELECT id,revision,visibility,created_at,published_at,".$col('title')." AS caption,".
            $col('blocks[0].id')." AS part1,".$col('blocks[1].id')." AS part2 FROM chronicle_posts
            WHERE id IN ($in) AND visibility IN ('public','private') ORDER BY id DESC");
        $query->execute(array_keys($ids));
        $items=[];
        foreach ($query as $row) {
            $id=(string)$row['id'];
            $room=$ids[$id];
            $count=self::roomMarker($room,$row['part1'],$row['part2']);
            if (!$count) continue;
            $items[]=['post'=>$id,'room'=>$room,'revision'=>(int)$row['revision'],'title'=>$row['caption'],
                'created'=>$row['created_at'],'count'=>$count,'visibility'=>$row['visibility'],'published'=>$row['published_at']!==null];
        }
        return ['items'=>$items];
    }

    // 1記事につき最新の暗号化された再開情報だけを保管。投稿本文・公開用スナップショット・公開APIには混ぜない。
    private static function resumeTable(\PDO $db):void {
        try { $db->query('SELECT post_id FROM chronicle_nichijo_resume WHERE 1=0'); }
        catch (\PDOException $e) {
            if ($e->getCode()!=='42S02' && !str_contains($e->getMessage(),'no such table')) throw $e;
            $db->exec('CREATE TABLE IF NOT EXISTS chronicle_nichijo_resume (
                post_id BIGINT PRIMARY KEY, version INTEGER NOT NULL, digest VARCHAR(64) NOT NULL, sealed MEDIUMTEXT NOT NULL
            )'.($db->getAttribute(\PDO::ATTR_DRIVER_NAME)==='mysql'?' ENGINE=InnoDB':''));
        }
    }

    public static function history(Store $store, array $request):array {
        $op=$request['op']??'';
        if ($op==='characters') {
            $items=[];
            foreach ($store->state()['state']['characterWorks']??[] as $work) {
                $items[]=['id'=>$work['key'],'name'=>$work['name'],'aliases'=>$work['aliases'],
                    'intro'=>$work['intro']??null,'image'=>$work['image']??''];
            }
            return ['characters'=>$items];
        }
        if ($op==='list') return self::listing($store,$request['links']??null);
        $id=$request['post']??null;
        $room=$request['room']??null;
        if (!in_array($op,['read','attach'],true)||!is_string($id)||!preg_match('/^[1-9][0-9]{0,18}$/D',$id)||
            !is_string($room)) throw new Failure('会話を選び直してください');
        $db=$store->db;
        self::resumeTable($db);
        $db->beginTransaction();
        try {
            $lock=$op==='attach' && $db->getAttribute(\PDO::ATTR_DRIVER_NAME)==='mysql';
            $q=$db->prepare('SELECT * FROM chronicle_posts WHERE id=?'.($lock?' FOR UPDATE':''));
            $q->execute([$id]);
            $row=$q->fetch();
            if (!$row||$id!==(string)$row['id']||!in_array($row['visibility'],['public','private'],true))
                throw new Failure('履歴にありません',404);
            $blocks=json_decode($row['draft_json'],true,512,JSON_THROW_ON_ERROR)['blocks']??[];
            if (!self::roomMarker($room,$blocks[0]['id']??null,$blocks[1]['id']??null))
                throw new Failure('会話と記事が一致しません',409);
            $q=$db->prepare('SELECT * FROM chronicle_nichijo_resume WHERE post_id=?');
            $q->execute([$id]);
            $meta=$q->fetch();
            $version=(int)($meta['version']??0);
            if ($op==='read') {
                // 公開履歴の有無だけを返し、別の版の本文は返さない。
                $row['snapshot_json']=$row['snapshot_json']===null?null:'{}';
                $result=['post'=>$row,'version'=>$version,'sealed'=>$meta['sealed']??null];
            } else {
                $digest=$request['digest']??null;
                $sealed=$request['sealed']??null;
                if (!is_string($digest)||!preg_match('/^[a-f0-9]{64}$/D',$digest)||!is_string($sealed)||
                    strlen($sealed)<40||strlen($sealed)>990000||strspn($sealed,'0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+/=.')!==strlen($sealed))
                    throw new Failure('再開情報が不正です');
                if (($request['revision']??null)!==(int)$row['revision']) throw new Failure('投稿が更新されています',409);
                if (!$meta||!hash_equals($meta['digest'],$digest)) {
                    if (($request['version']??null)!==$version) throw new Failure('会話が更新されています',409);
                    $q=$db->prepare($meta?'UPDATE chronicle_nichijo_resume SET version=?,digest=?,sealed=? WHERE post_id=? AND version=?':
                        'INSERT INTO chronicle_nichijo_resume (version,digest,sealed,post_id) VALUES (?,?,?,?)');
                    $args=[$version+1,$digest,$sealed,$id];
                    if ($meta) $args[]=$version;
                    $q->execute($args);
                    if ($q->rowCount()!==1) throw new Failure('会話が更新されています',409);
                    $version++;
                }
                $result=['version'=>$version,'digest'=>$digest];
            }
            $db->commit();
            return $result;
        } catch (\Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }

    private static function marked(array $b):bool {
        return ($b['type']??null)==='paragraph' && is_string($b['id']??null)
            && preg_match('/^nichijo-[a-f0-9-]{7,48}-(?:1-[1-9][0-9]{0,5}|[1-9][0-9]{0,2})$/D',$b['id'])===1;
    }

    public static function metadata(array $b):array {
        $meta=$b['nichijo'];
        $fail=static fn()=>throw new Failure('談話室の発言形式を確認してください');
        if (!self::marked($b)||!is_array($meta)||($meta['v']??null)!==1||count($meta)!==2||
            !is_array($meta['parts']??null)||!array_is_list($meta['parts'])||!$meta['parts']) $fail();
        $colors=explode(' ',self::COLORS);
        foreach ($meta['parts'] as $part) {
            if (!is_array($part)||count($part)!==4||!array_is_list($part)) $fail();
            [$speaker,$color,$length,$quote]=$part;
            if (!is_string($speaker)||!is_int($length)||$length<1||$length>200000||
                !is_int($quote)||$quote<0||$quote>=$length) $fail();
            if ($speaker==='' ? ($color!==''||$quote!==0) :
                ((!isset(self::NAMES[$speaker])&&!preg_match('/^vroid-[1-9][0-9]{0,17}-[1-9][0-9]{0,19}$/D',$speaker))||!in_array($color,$colors,true))) $fail();
        }
        // An edited paragraph may no longer have the original boundaries. The reader uses
        // plain text in that case, so the author's edit remains readable and reversible.
        return ['v'=>1,'parts'=>$meta['parts']];
    }

    public static function publicBlock(array $b):array {
        if (!isset($b['nichijo']) && self::marked($b)) $b['nichijo']=['v'=>0];
        unset($b['id']);
        return $b;
    }

    private static function used(array $posts):array {
        $ids=[];
        foreach ($posts as $post) foreach ($post['blocks']??[] as $b) {
            if (isset($b['nichijo']['parts'])) {
                $pos=0;
                foreach ($b['nichijo']['parts'] as [$speaker,$color,$length,$quote]) {
                    if ($speaker!=='') $ids[$speaker]=true;
                    // v1 の文字数はコードポイント単位。本文や引用中の名前を話者にしない。
                    if ($color==='white'&&$quote===0&&$speaker!=='') {
                        $head=explode("\n",mb_substr($b['text']??'',$pos,$length,'UTF-8'),2)[0];
                        $names=explode('・',$head);
                        if (count($names)>=2 && count(array_unique($names))===count($names)) {
                            foreach (self::NAMES as $id=>$aliases) if (in_array($aliases[0],$names,true)) $ids[$id]=true;
                        }
                    }
                    $pos+=$length+2;
                }
            } elseif (($b['nichijo']['v']??null)===0 || self::marked($b)) {
                $text=$b['text']??'';
                $ids['manual']=true;
                foreach (self::NAMES as $id=>$names) if (str_contains($text,$names[0])) $ids[$id]=true;
            }
        }
        return $ids;
    }

    /** Use published names only. A missing or ambiguous name leaves a plain portrait. */
    public static function cast(array $posts,?Store $admin=null):array {
        $ids=self::used($posts);
        if (!$ids && !array_filter($posts,static fn($p)=>in_array('自動日常系',$p['tags']??[],true))) return [];
        $normalize=static fn(string $name):string=>strtolower(preg_replace('/[\s　]+/u','',$name));
        $photos=__DIR__.'/nichijo-faces.json';
        $images=is_file($photos)?json_decode((string)file_get_contents($photos),true):[];
        $index=[];$cast=[];
        foreach (($admin?$admin->publicPosts():$posts) as $p) foreach ($p['characterWorks']??[] as $w) {
            if (!preg_match('#^vroid-([1-9][0-9]{0,17})-([1-9][0-9]{0,19})$#D',$w['key']??'',$m) ||
                $m[1] !== (string)$p['id']) continue;
            $url="/exhibitions/$m[1]?character=$m[2]";
            $index[$normalize($w['name'])][$url]=true;
            foreach ($w['aliases']??[$w['key']] as $key) {
                if ($key!==$w['key'] && !isset($ids[$key])) continue;
                $cast[$key]=['name'=>$w['name'],'url'=>$url,'image'=>$w['image']??''];
            }
        }
        foreach ($ids as $id=>$_) {
            if (!isset(self::NAMES[$id])) continue;
            $matches=[];
            foreach (self::NAMES[$id] as $name) $matches+=$index[$normalize($name)]??[];
            $cast[$id]=['face'=>$images[$id]??null,'url'=>count($matches)===1?array_key_first($matches):null];
        }
        return $cast;
    }
}
