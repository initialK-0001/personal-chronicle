<?php
declare(strict_types=1);
namespace Chronicle;

/** Resolve links only against the published catalogue, never the management draft. */
final class PublicCharacters {
    private array $byAlias=[];
    private array $byPost=[];
    private ?array $legacyLinks=null;

    public function __construct(private Store $store,array $posts) {
        foreach ($posts as $room) foreach ($room['characterWorks']??[] as $w) {
            if (!preg_match('/^vroid-([1-9][0-9]{0,17})-([1-9][0-9]{0,19})$/D',$w['key'],$m)
                || (string)$room['id']!==$m[1]) continue;
            $root=(string)($w['intro']??$w['key']);
            $link=['root'=>$root,'name'=>$w['name'],'url'=>"/exhibitions/$m[1]?character=$m[2]"];
            foreach (array_merge([$w['key']],$w['aliases']??[]) as $key) $this->byAlias[$key]=$link;
            $this->byPost[$root]=$link;
        }
        // Resolve version parents before related posts, regardless of publication order.
        foreach (['version','related'] as $role) foreach ($posts as $post) {
            if (($post['work']['role']??null)!==$role) continue;
            $parent=$post['work']['parent']??'';
            $link=$this->byPost[$parent]??$this->byAlias[$parent]??null;
            if ($link) $this->byPost[$post['id']]=$link;
        }
    }

    public function annotate(array &$posts):void {
        foreach ($posts as $i=>$post) {
            $id=$post['id'];$links=[];
            if (isset($this->byPost[$id])) {
                $link=$this->byPost[$id];$links[$link['root']]=$link;
            }
            // Generated Hub photos link to one or more published models or gallery characters.
            // Never parse the title, body or user-provided links for associations.
            if (str_starts_with((string)$id,'hub-')) foreach ($post['hubLinks']??[] as $ref) {
                $url=$ref['url'];$link=null;
                if (preg_match('~^/\?post=(hub-[0-9]+-model-[0-9]+|[0-9]+)$~D',$url,$m))
                    $link=$this->byPost[$m[1]]??null;
                elseif (preg_match('~^/exhibitions/([0-9]+)\?character=([0-9]+)(?:&model=[0-9]+)?$~D',$url,$m))
                    $link=$this->byAlias['vroid-'.$m[1].'-'.$m[2]]??null;
                if ($link) $links[$link['root']]=$link;
            }
            if ($links) $posts[$i]['postCharacters']=array_values($links);
        }
    }

    private function associations():array {
        if ($this->legacyLinks!==null) return $this->legacyLinks;
        $this->legacyLinks=[];
        if (!$this->byAlias) return [];
        $q=$this->store->db->query("SELECT legacy_id,character_keys FROM chronicle_legacy_characters WHERE character_keys<>'[]'");
        foreach ($q as $row) {
            foreach (json_decode($row['character_keys'],true,16,JSON_THROW_ON_ERROR) as $key) {
                $link=$this->byAlias[$key]??null;
                if ($link) $this->legacyLinks[$row['legacy_id']][$link['root']]=$link;
            }
        }
        return $this->legacyLinks;
    }

    /** Call only after Legacy::find or Legacy::posts has checked visibility. */
    public function forLegacy(int $id):array {
        return array_values($this->associations()[$id]??[]);
    }

    public function archive(Legacy $legacy,?array $ids=null):array {
        $cards=$legacy->posts($ids);$byId=[];
        foreach ($this->associations() as $id=>$links) $byId['legacy-'.$id]=array_values($links);
        foreach ($cards as $i=>$card) if (isset($byId[$card['id']])) $cards[$i]['postCharacters']=$byId[$card['id']];
        return $cards;
    }

    public function related(Legacy $legacy,string $root):array {
        $ids=[];
        foreach ($this->associations() as $id=>$links) if (isset($links[$root])) $ids[]=$id;
        return $ids ? $this->archive($legacy,$ids) : [];
    }

    public static function feed(Store $store,Legacy $legacy,?array $ids=null):array {
        $posts=$store->publicPosts(true);
        $links=new self($store,$posts);
        $links->annotate($posts);
        return array_merge($posts,$links->archive($legacy,$ids));
    }

    public static function labels(array $links):string {
        $items=[];
        foreach ($links as $link) {
            if (!preg_match('~^/exhibitions/[0-9]+\?character=[0-9]+$~D',$link['url']??'')) continue;
            $escape=static fn(string $s)=>htmlspecialchars($s,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');
            $items[]='<a href="'.$escape($link['url']).'">'.$escape($link['name']).'</a>';
        }
        return $items?'<div class="post-characters" aria-label="キャラクター">'.implode(' ',$items).'</div>':'';
    }
}
