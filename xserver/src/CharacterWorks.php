<?php
declare(strict_types=1);
namespace Chronicle;

require_once __DIR__.'/VroidExhibition.php';

/** Character IDs from a room identify works even before an introduction is written. */
final class CharacterWorks {
    public static function valid(mixed $key): bool {
        return is_string($key) && preg_match('/^vroid-[1-9][0-9]{0,17}-[1-9][0-9]{0,19}$/D',$key)===1;
    }

    public static function catalogue(string $room,string $packed): array {
        $groups=[];
        foreach (VroidExhibition::displayModels(VroidExhibition::decode($packed)) as $m) {
            $name=$m['name'];
            $groups[$name][$m['character']]=true;
        }
        $works=[];
        foreach ($groups as $name=>$ids) {
            $ids=array_map('strval',array_keys($ids));
            sort($ids,SORT_STRING);
            $id=$ids[0];
            $works[]=['key'=>"vroid-$room-$id",'name'=>(string)$name,'room'=>$room,'character'=>$id,
                'aliases'=>array_map(static fn($cid)=>"vroid-$room-$cid",$ids),
                'url'=>"/exhibitions/$room?character=$id"];
        }
        usort($works,static fn($a,$b)=>strnatcasecmp($a['name'],$b['name']));
        return $works;
    }

    public static function byAlias(array $works): array {
        $byAlias=[];
        foreach ($works as $work) foreach ($work['aliases'] as $key) $byAlias[$key]=$work;
        return $byAlias;
    }

    /** Attach introductions from the same visibility layer as the supplied catalogues. */
    public static function withIntroductions(array $works,array $posts): array {
        $index=self::byAlias($works);
        $ids=[];
        foreach ($posts as $p) {
            $key=$p['work']['character']??'';
            if (($p['work']['role']??'')==='work' && isset($index[$key]) && Works::eligible($p)) {
                $ids[$index[$key]['key']]=(string)$p['id'];
            }
        }
        foreach ($works as &$w) $w['intro']=$ids[$w['key']]??null;
        return $works;
    }

    public static function roots(array $posts): array {
        $roots=[];
        foreach ($posts as $post) foreach ($post['characterWorks']??[] as $w) {
            if ($w['intro']===null) $roots[]=['id'=>$w['key'],'title'=>$w['name'],'url'=>$w['url'],'blocks'=>[],
                'tags'=>['VRoid'],'date'=>$post['date'],'work'=>['role'=>'work','parent'=>null]];
        }
        return $roots;
    }
}
