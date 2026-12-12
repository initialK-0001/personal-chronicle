<?php
declare(strict_types=1);
namespace Chronicle;

use PDO;

/** Associations are independent of the archived originals and of the editing lifecycle. */
final class LegacyMemory {
    private PDO $db;
    private array $names = [];
    private array $aliases = [];

    public static function initialize(PDO $db): void {
        $tail = $db->getAttribute(PDO::ATTR_DRIVER_NAME)==='mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
        $db->exec('CREATE TABLE IF NOT EXISTS chronicle_legacy_characters (
            legacy_id BIGINT PRIMARY KEY, revision INTEGER NOT NULL, character_keys TEXT NOT NULL
        )'.$tail);
    }

    public function __construct(private Store $store, private Legacy $legacy) {
        $this->db=$store->db;
        $state=$store->state()['state'];
        $list=$state['characterWorks']??self::importedCatalogue($state['posts']);
        foreach ($list as $w) {
            $key=$w['key'];
            $this->names[$key]=$w['name'];
            foreach (array_merge([$key],$w['aliases']??[]) as $alias) $this->aliases[$alias]=$key;
        }
        natcasesort($this->names);
    }

    // Older installations can contain a packed gallery before state() exposes characterWorks.
    public static function importedCatalogue(array $posts): array {
        $list=[];
        foreach ($posts as $p) {
            if (empty($p['vroidHub']) || !Works::eligible($p)) continue;
            $bytes=base64_decode($p['vroidHub'],true);
            $json=$bytes!==false ? @gzdecode($bytes,8000000) : false;
            if (!$json) continue;
            $models=json_decode($json,true,24,JSON_BIGINT_AS_STRING)['models']??[];
            $groups=[];
            foreach ($models as $m) {
                $key='vroid-'.$p['id'].'-'.($m['character']??'');
                if (preg_match('/^vroid-[1-9][0-9]{0,17}-[1-9][0-9]{0,19}$/D',$key)&&is_string($m['name']??null))
                    $groups[$m['name']][$key]=true;
            }
            foreach ($groups as $name=>$map) {
                $keys=array_keys($map);sort($keys,SORT_STRING);
                $list[]=['key'=>$keys[0],'aliases'=>$keys,'name'=>(string)$name,'intro'=>null,
                    'url'=>'/exhibitions/'.$p['id'].'?character='.substr($keys[0],strrpos($keys[0],'-')+1)];
            }
        }
        return $list;
    }

    private function link(array $row): array {
        $keys=[];
        foreach (json_decode($row['character_keys']??'[]',true,16,JSON_THROW_ON_ERROR) as $key)
            $keys[$this->aliases[$key]??$key]=true;
        return ['characters'=>array_keys($keys),'version'=>(int)($row['link_revision']??0)];
    }

    private function key(mixed $key): string {
        if (!is_string($key)||!isset($this->aliases[$key])) throw new Failure('キャラクターを選び直してください');
        return $this->aliases[$key];
    }

    private function item(mixed $id): int {
        if (!(is_int($id)||is_string($id))||!preg_match('/^[1-9][0-9]{0,15}$/D',(string)$id)||(int)$id>9007199254740991)
            throw new Failure('記事を選び直してください');
        return (int)$id;
    }

    private function current(int $id): array {
        $q=$this->db->prepare('SELECT c.character_keys,c.revision AS link_revision
            FROM chronicle_imports i LEFT JOIN chronicle_legacy_characters c ON i.legacy_id=c.legacy_id WHERE i.legacy_id=?');
        $q->execute([$id]);$row=$q->fetch();
        if (!$row) throw new Failure('旧記事がありません',404);
        return ['id'=>$id]+$this->link($row);
    }

    public function save(array $data): array {
        $op=$data['action']??'';$rows=$data['posts']??null;$keys=$data['characters']??null;
        if (!in_array($op,['set','add','remove'],true)||!is_array($rows)||!array_is_list($rows)||!$rows||count($rows)>100
            ||($op==='set'&&count($rows)!==1)||!is_array($keys)||!array_is_list($keys)||(!$keys&&$op!=='set')||count($keys)>256)
            throw new Failure('対象の記事とキャラクターを確認してください');
        $wanted=array_values(array_unique(array_map($this->key(...),$keys)));
        $items=[];
        foreach ($rows as $row) {
            $id=$this->item($row['id']??null);$v=$row['version']??null;
            if (!is_int($v)||$v<0||isset($items[$id])) throw new Failure('記事の選択をやり直してください');
            $items[$id]=$v;
        }
        ksort($items,SORT_NUMERIC);
        $conflict='別の画面で紐付けが変わりました。一覧を読み直してからもう一度お試しください。';
        $this->db->beginTransaction();
        try {
            $insert=$this->db->prepare('INSERT INTO chronicle_legacy_characters (legacy_id,revision,character_keys) VALUES (?,1,?)');
            $update=$this->db->prepare('UPDATE chronicle_legacy_characters SET character_keys=?,revision=revision+1 WHERE legacy_id=? AND revision=?');
            $changes=[];
            foreach ($items as $id=>$version) {
                $before=$this->current($id);
                if ($before['version']!==$version) throw new Failure($conflict,409);
                $old=$before['characters'];
                $next=match($op) {
                    'set'=>$wanted,
                    'add'=>array_values(array_unique(array_merge($old,$wanted))),
                    'remove'=>array_values(array_diff($old,$wanted))
                };
                if (count($next)>256) throw new Failure('一つの記事に設定できる人数を超えています');
                if ($next!==$old) {
                    if (!$version) $insert->execute([$id,Store::json($next)]);
                    else {
                        $update->execute([Store::json($next),$id,$version]);
                        if ($update->rowCount()!==1) throw new Failure($conflict,409);
                    }
                    ++$version;
                }
                $changes[]=['id'=>$id,'version'=>$version,'characters'=>$next];
            }
            $this->db->commit();
            return ['posts'=>$changes];
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            if ($e instanceof \PDOException && (string)$e->getCode()==='23000') throw new Failure($conflict,409);
            throw $e;
        }
    }

    /** Only the named character's published snapshots. Never substitute an unfiltered feed. */
    public function memories(mixed $character): array {
        $key=$this->key($character);$ids=[];
        foreach ($this->db->query('SELECT legacy_id,character_keys FROM chronicle_legacy_characters') as $row) {
            if (in_array($key,$this->link($row)['characters'],true)) $ids[]=(int)$row['legacy_id'];
        }
        $posts=$ids ? $this->legacy->posts($ids) : [];
        usort($posts,static fn($a,$b)=>strtotime($b['date']??'')<=>strtotime($a['date']??''));
        return ['character'=>['key'=>$key,'name'=>$this->names[$key]],'posts'=>$posts];
    }

    private static function image(array $r,?array $draft): ?string {
        $src=$draft!==null && array_key_exists('thumbnail',$draft) ? $draft['thumbnail'] : ($r['thumbnail']??null);
        if (!$src && $draft===null && isset($r['archive_preview'])) $src=$r['archive_preview']['thumbnail']??null;
        if (!$src && preg_match('~<img\b[^>]*?\bsrc\s*=\s*["\x27]([^"\x27]+)~i',$draft['html']??$r['original_html']??'',$m))
            $src=html_entity_decode($m[1],ENT_QUOTES,'UTF-8');
        if (!is_string($src)||$src===''||preg_match('~[\x00-\x1f]~',$src)) return null;
        $src=Legacy::localUrl($src);
        if (preg_match('~^/api/(?:public/)?images/([a-f0-9]{64})$~D',$src,$m)) return '/api/images/'.$m[1];
        if (str_starts_with($src,'/wp-content/uploads/')) return '/admin/legacy-media/'.substr($src,20);
        if (str_starts_with($src,'https://')&&filter_var($src,FILTER_VALIDATE_URL)&&!isset(parse_url($src)['user'])) return $src;
        return null;
    }

    private static function text(array $r,?array $draft): string {
        $html=$draft['html']??$r['original_html']??'';
        $source=$r['archive_source']??'';
        if ($draft===null && ($r['archive_preview']['format']??0)===2) return $r['archive_preview']['text'];
        if ($source!=='') $html=preg_replace('~<p>\s*<a\b[^>]*>(?:X|Bluesky|Misskey|mixi2)の元投稿を開く</a>\s*</p>\s*$~iu','',$html);
        $html=preg_replace('~<(script|style)\b[^>]*>.*?</\1>~is','',$html);
        if (method_exists(Legacy::class,'previewText')) return Legacy::previewText($html);
        $html=preg_replace('~<br\b[^>]*>(?:\r\n|\r|\n)?|</(?:p|div|li|h[1-6])>~i',"\n",$html);
        return trim(html_entity_decode(strip_tags($html),ENT_QUOTES|ENT_HTML5,'UTF-8'));
    }

    private const FIELDS='i.legacy_id,i.original_json,e.draft_json,e.visibility,e.published_at,e.updated_at,
        c.character_keys,c.revision AS link_revision FROM chronicle_imports i
        LEFT JOIN chronicle_legacy_edits e ON e.legacy_id=i.legacy_id
        LEFT JOIN chronicle_legacy_characters c ON c.legacy_id=i.legacy_id';

    private static function metadata(array $row,array $r): array {
        $visibility=$row['visibility']??(($r['status']==='publish'&&($r['original_record']['post_password']??'')==='')?'public':'private');
        return [$r['published_at']??$row['published_at'],$visibility,$r['archive_source']??'WordPress'];
    }

    private function card(array $row): array {
        $r=json_decode($row['original_json'],true,512,JSON_THROW_ON_ERROR);
        $draft=$row['draft_json']===null?null:json_decode($row['draft_json'],true,512,JSON_THROW_ON_ERROR);
        [$date,$visibility,$source]=self::metadata($row,$r);
        $src=self::image($r,$draft);
        $warn=$draft===null&&!empty($r['original_record']['labels'])&&empty($r['archive_preview']['thumbnail']);
        $blocks=[];
        if ($src&&!$warn) $blocks[]=['type'=>'image','src'=>$src,'alt'=>''];
        $blocks[]=['type'=>'paragraph','text'=>mb_substr(self::text($r,$draft),0,4096)];
        return $this->link($row)+['id'=>(int)$row['legacy_id'],'title'=>$draft['title']??$r['title']??'',
            'date'=>$date,'updatedAt'=>$row['updated_at']??$r['updated_at']??null,'visibility'=>$visibility,
            'hasDraft'=>$draft!==null && $visibility==='public' && $row['draft_json']!==($row['snapshot_json']??null),
            'source'=>$source,'tags'=>array_column($r['terms']??[],'name'),'blocks'=>$blocks,'path'=>$r['path']];
    }

    public function browse(array $query): array {
        $out=['catalogue'=>(object)$this->names];
        if (isset($query['id'])) return $out+['post'=>$this->current($this->item($query['id']))];
        foreach ($query as $v) if (!is_string($v)||strlen($v)>1200) throw new Failure('検索条件を確認してください');
        $offset=filter_var($query['offset']??0,FILTER_VALIDATE_INT,['options'=>['min_range'=>0]]);
        $key=$query['character']??'';$source=$query['source']??'';$view=$query['view']??'';
        $status=$query['visibility']??'';$year=$query['year']??'';$month=$query['month']??'';
        $term=trim($query['search']??'');
        if ($offset===false||!in_array($view,['','images','articles'],true)||!in_array($status,['','public','private'],true)
            ||($year!==''&&!preg_match('/^\d{4}$/D',$year))||($month!==''&&!preg_match('/^(0[1-9]|1[0-2])$/D',$month)))
            throw new Failure('検索条件を確認してください');
        if (!in_array($key,['','none','linked'],true)) $key=$this->key($key);
        $dates=[];$sources=[];$order=[];
        // Keep only IDs and timestamps during a scan. Load rich cards only for this page.
        $db=$this->db;$mysql=$db->getAttribute(PDO::ATTR_DRIVER_NAME)==='mysql';
        if ($mysql) $db->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY,false);
        try {
            $cursor=$db->query('SELECT '.self::FIELDS.' ORDER BY i.legacy_id DESC');
            while ($row=$cursor->fetch()) {
                $r=json_decode($row['original_json'],true,512,JSON_THROW_ON_ERROR);
                [$date,$visibility,$origin]=self::metadata($row,$r);
                $sources[$origin]=true;
                $ts=$date?strtotime($date):false;
                $ym=$ts===false?'':gmdate('Ym',$ts+32400);
                if ($ym!=='') $dates[substr($ym,0,4)]=true;
                if (($year!==''&&substr($ym,0,4)!==$year)||($month!==''&&substr($ym,4,2)!==$month)
                    ||($source!==''&&$source!==$origin)||($status!==''&&$visibility!==$status)) continue;
                $keys=$this->link($row)['characters'];
                if ($key!=='' && !match($key){'none'=>!$keys,'linked'=>(bool)$keys,default=>in_array($key,$keys,true)}) continue;
                if ($view!==''||$term!=='') {
                    $draft=$row['draft_json']===null?null:json_decode($row['draft_json'],true,512,JSON_THROW_ON_ERROR);
                    if ($view!=='' && (bool)self::image($r,$draft)!==($view==='images')) continue;
                    if ($term!==''||$view==='articles') {
                        $text=self::text($r,$draft);
                        if ($view==='articles'&&trim($text)==='') continue;
                        if ($term!==''&&mb_stripos(implode("\n",[$draft['title']??$r['title']??'',$text,$origin,
                            implode(' ',array_column($r['terms']??[],'name')),implode(' ',array_intersect_key($this->names,array_flip($keys)))]),$term)===false) continue;
                    }
                }
                $order[(int)$row['legacy_id']]=$ts===false?PHP_INT_MIN:$ts;
            }
        } finally {
            if (isset($cursor)) $cursor->closeCursor();
            if ($mysql) $db->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY,true);
        }
        arsort($order,SORT_NUMERIC);
        $ids=array_slice(array_keys($order),$offset,50);$map=[];
        if ($ids) {
            $q=$db->prepare('SELECT e.snapshot_json,'.self::FIELDS.' WHERE i.legacy_id IN ('.implode(',',array_fill(0,count($ids),'?')).')');
            $q->execute($ids);
            foreach ($q as $row) $map[$row['legacy_id']]=$this->card($row);
        }
        $origins=array_keys($sources);natcasesort($origins);
        return $out+['years'=>array_keys($dates),'sources'=>array_values($origins),
            'posts'=>array_values(array_replace(array_fill_keys($ids,null),$map)),
            'more'=>$offset+count($ids)<count($order)];
    }
}
