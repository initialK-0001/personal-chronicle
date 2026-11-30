<?php
declare(strict_types=1);
namespace Chronicle;

/** Read-only history. The router requires an authenticated administrator. */
final class RevisionHistory {
    public function __construct(private Store $store, private Legacy $legacy) {}

    public function page(string $key, int $page, string $left, string $right): string {
        $old = str_starts_with($key,'legacy-');
        $id = (int)($old ? substr($key,7) : $key);
        $db = $this->store->db;
        $editor = $old ? '/admin/legacy-edit?id='.$id : '/admin?edit='.$id;
        $where = $old ? ' FROM chronicle_legacy_history WHERE legacy_id=?' : ' FROM chronicle_history WHERE post_id=?';
        $column = $old ? 'state_json' : 'snapshot_json';
        $original = $old ? (new LegacyEditor($this->store,$this->legacy))->original($id) : null;
        $current = $old ? null : $this->store->one($id);
        $states = $db->prepare('SELECT revision,action,saved_at'.$where.' ORDER BY revision DESC LIMIT 31 OFFSET '.($page*30));
        $states->execute([$id]);
        $rows = $states->fetchAll();
        if ($page && !$rows) throw new Failure('ページがありません',404);
        if (!$rows && $current) $rows[] = ['revision'=>$current['revision'],'action'=>'draft','saved_at'=>$current['updated_at']??$current['created_at']];
        $more = count($rows)>30;
        $rows = array_slice($rows,0,30);
        if ($old && !$more) $rows[] = ['revision'=>0,'action'=>'import','saved_at'=>$original['published_at']??null];
        $labels = ['create'=>'作成','draft'=>'下書き保存','release'=>'公開・更新','unpublish'=>'非公開','trash'=>'ゴミ箱へ移動','restore'=>'非公開で復元','import'=>'移行時の原文'];
        $query = fn($args)=>'?'.Web::escape(http_build_query(['post'=>$key,'page'=>$page]+$args));
        $body = '<p><a href="'.$editor.'">編集画面へ戻る</a></p><p>管理者だけが閲覧できます</p>';
        $default = (int)$rows[0]['revision'];
        foreach (['a'=>$left,'b'=>$right] as $value) {
            if ($value !== '' && !preg_match('/^[0-9]{1,10}$/D',$value)) throw new Failure('改訂番号を確認してください');
        }
        $b = $right === '' ? $default : (int)$right;
        $a = $left === '' ? (int)($rows[1]['revision']??$default) : (int)$left;
        $body .= '<div class="comparison">';
        foreach (['左'=>$a,'右'=>$b] as $side=>$rev) {
            if ($old && $rev===0) {
                $content = ['title'=>$original['title']??'','html'=>$original['original_html']];
            } else {
                $get = $db->prepare('SELECT '.$column.$where.' AND revision=?');
                $get->execute([$id,$rev]); $data = $get->fetchColumn();
                if ($data === false && $current && (int)$current['revision']===$rev) $record = $current;
                elseif ($data !== false) $record = json_decode($data,true,512,JSON_THROW_ON_ERROR);
                else throw new Failure('改訂が見つかりません',404);
                $content = json_decode($record['draft_json'],true,512,JSON_THROW_ON_ERROR);
            }
            $body .= '<section><h2>'.$side.'　'.($old && $rev===0?'移行時の原文':'第'.$rev.'版').'</h2><h3>'.Web::escape($content['title']).'</h3><div class="rendered">';
            $body .= $old ? $this->legacy->html($content['html']) : Web::blocks($content['blocks']);
            $body .= '</div>';
            if (!empty($content['tags'])) $body .= '<p>テーマ　'.Web::escape(implode(' / ',$content['tags'])).'</p>';
            if (isset($content['exhibition'])) $body .= '<p>展示順　'.Web::escape(implode(' → ',$content['exhibition'])).'</p>';
            $body .= '</section>';
        }
        $body .= '</div><h2>保存した版</h2><ul>';
        foreach ($rows as $r) {
            $rev = (int)$r['revision'];
            $date = $r['saved_at'] ? (new \DateTimeImmutable($r['saved_at']))->setTimezone(new \DateTimeZone('Asia/Tokyo'))->format('Y/m/d H:i:s') : '';
            $body .= '<li>第'.$rev.'版　'.Web::escape($labels[$r['action']]??$r['action']).'　'.$date.'　<a href="'.$query(['a'=>$rev,'b'=>$b]).'">左に表示</a>　<a href="'.$query(['a'=>$a,'b'=>$rev]).'">右に表示</a></li>';
        }
        $body .= '</ul>';
        foreach ([$page-1=>'新しい履歴',$page+1=>'古い履歴'] as $n=>$label) {
            if ($n>=0 && ($n<$page || $more)) $body .= '<a href="?'.Web::escape(http_build_query(['post'=>$key,'page'=>$n,'a'=>$a,'b'=>$b])).'">'.$label.'</a> ';
        }
        return Gallery::shell('改訂履歴',$body);
    }
}
