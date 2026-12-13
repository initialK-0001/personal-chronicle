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
                (!isset(self::NAMES[$speaker])||!in_array($color,$colors,true))) $fail();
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
                    if (isset(self::NAMES[$speaker])) $ids[$speaker]=true;
                    // v1 の文字数はコードポイント単位。本文や引用中の名前を話者にしない。
                    if ($color==='white'&&$quote===0&&isset(self::NAMES[$speaker])) {
                        $head=explode("\n",mb_substr($b['text']??'',$pos,min($length,40),'UTF-8'),2)[0];
                        $names=explode('・',$head);
                        if (count($names)>=2&&count($names)<=4&&$names[0]===self::NAMES[$speaker][0]&&
                            count(array_unique($names))===count($names)&&!array_diff($names,array_column(self::NAMES,0))) {
                            foreach (self::NAMES as $id=>$aliases) if (in_array($aliases[0],$names,true)) $ids[$id]=true;
                        }
                    }
                    $pos+=$length+2;
                }
            } elseif (($b['nichijo']['v']??null)===0 || self::marked($b)) {
                $text=$b['text']??'';
                foreach (self::NAMES as $id=>$names) if (str_contains($text,$names[0])) $ids[$id]=true;
            }
        }
        return $ids;
    }

    /** Use published names only. A missing or ambiguous name leaves a plain portrait. */
    public static function cast(array $posts,?Store $admin=null):array {
        $ids=self::used($posts);
        if (!$ids) return [];
        $normalize=static fn(string $name):string=>strtolower(preg_replace('/[\s　]+/u','',$name));
        $photos=__DIR__.'/nichijo-faces.json';
        $images=is_file($photos)?json_decode((string)file_get_contents($photos),true):[];
        $index=[];
        foreach (($admin?$admin->publicPosts():$posts) as $p) foreach ($p['characterWorks']??[] as $w) {
            if (!preg_match('#^vroid-([1-9][0-9]{0,17})-([1-9][0-9]{0,19})$#D',$w['key']??'',$m) ||
                $m[1] !== (string)$p['id']) continue;
            $index[$normalize($w['name'])]["/exhibitions/$m[1]?character=$m[2]"]=true;
        }
        $cast=[];
        foreach ($ids as $id=>$_) {
            $matches=[];
            foreach (self::NAMES[$id] as $name) $matches+=$index[$normalize($name)]??[];
            $cast[$id]=['face'=>$images[$id]??null,'url'=>count($matches)===1?array_key_first($matches):null];
        }
        return $cast;
    }
}
