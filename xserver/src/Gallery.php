<?php
declare(strict_types=1);
namespace Chronicle;

/** Every entry in this catalogue is already a public snapshot. */
final class Gallery {
    private array $posts;

    public function __construct(array $posts) {
        $this->posts = array_column($posts, null, 'id');
    }

    public static function shell(string $title, string $body): string {
        $title = Web::escape($title);
        return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'.$title.' | Brand-new TOKYO</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/gallery.css"></head><body><div class="masthead"><header><a class="brand" href="/">Brand-new <strong>TOKYO</strong></a></header></div><main class="gallery-page"><nav aria-label="閲覧メニュー"><a href="/">タイムライン</a> <a href="/works">ギャラリー</a> <a href="/series">シリーズ</a> <a href="/exhibitions">展示室</a> <a href="/rediscover">過去の投稿を再発見</a></nav><h1>'.$title.'</h1>'.$body.'</main><script type="module" src="/gallery.js"></script></body></html>';
    }

    public static function title(array $p): string {
        if (trim($p['title']) !== '') return $p['title'];
        foreach ($p['blocks'] as $block) {
            $text = trim($block['text'] ?? $block['alt'] ?? '');
            if ($text !== '') return mb_strimwidth($text, 0, 80, '…');
        }
        return Web::date($p['date']).'の投稿';
    }

    public static function label(array $p): string {
        return Web::escape(self::title($p));
    }

    private static function link(array $p): string {
        return '<a href="'.Web::escape($p['url'] ?? '/?post='.$p['id']).'">'.self::label($p).'</a>';
    }

    private function get(string $id): array {
        return $this->posts[$id] ?? throw new Failure('投稿が見つかりません',404);
    }

    private static function ordered(array $posts, bool $newest = false): array {
        $times = [];
        $ids = [];
        foreach ($posts as $p) {
            $times[] = !empty($p['date']) ? strtotime($p['date']) : PHP_INT_MIN;
            $ids[] = (string)$p['id'];
        }
        $direction = $newest ? SORT_DESC : SORT_ASC;
        array_multisort($times,$direction,SORT_NUMERIC,$ids,$direction,SORT_NATURAL,$posts);
        return $posts;
    }

    private static function feed(array $posts, int $page, string $url, callable $render): string {
        $offset = $page * 30;
        if ($page && $offset >= count($posts)) throw new Failure('ページがありません',404);
        if (!$posts) return '<p>該当する公開投稿はありません</p>';
        $html = '<div class="feed timeline">'.implode('',array_map($render,array_slice($posts,$offset,30))).'</div>';
        $url .= str_contains($url,'?') ? '&' : '?';
        if ($page) $html .= '<a href="'.Web::escape($url.'page='.($page-1)).'">前のページ</a> ';
        if ($offset+30 < count($posts)) $html .= '<a href="'.Web::escape($url.'page='.($page+1)).'">次のページ</a>';
        return $html;
    }

    public function series(string $tag, int $page): string {
        $groups = [];
        $matches = [];
        foreach ($this->posts as $post) {
            if (!Works::eligible($post)) continue;
            if ($tag !== '') {
                if (in_array($tag,$post['tags'],true)) $matches[] = $post;
            } else {
                foreach ($post['tags'] as $name) if ($name !== '') $groups[$name] = true;
            }
        }
        if ($tag !== '') {
            if (!$matches) throw new Failure('シリーズが見つかりません',404);
            $url = '/series?tag='.rawurlencode($tag);
            return self::shell($tag,'<p><a href="/series">シリーズ一覧へ</a></p>'.self::feed(self::ordered($matches),$page,$url,[Web::class,'card']));
        }
        ksort($groups,SORT_NATURAL | SORT_FLAG_CASE);
        $html = '<div class="collectionlinks">';
        foreach (array_keys($groups) as $name) $html .= '<a href="/series?tag='.rawurlencode((string)$name).'">'.Web::escape((string)$name).'</a>';
        return self::shell('シリーズ',$groups ? $html.'</div>' : '<p>タグの付いた公開投稿はありません</p>');
    }

    public function exhibitions(int $page): string {
        $rooms = array_filter($this->posts,fn($p) => !empty($p['isExhibition']));
        return self::shell('展示室',self::feed(self::ordered($rooms,true),$page,'/exhibitions',fn($p) =>
            '<article><h2><a href="/exhibitions/'.$p['id'].'">'.self::label($p).'</a></h2><time>'.Web::date($p['date']).'</time></article>'));
    }

    public static function publishedRoom(Store $store,string $id): array {
        $q = $store->db->prepare("SELECT snapshot_json FROM chronicle_posts WHERE id=? AND visibility='public'");
        $q->execute([$id]); $raw = $q->fetchColumn();
        $snapshot = $raw === false ? [] : json_decode($raw,true,512,JSON_THROW_ON_ERROR);
        if (!isset($snapshot['exhibition'])) throw new Failure('展示室が見つかりません',404);
        return $snapshot;
    }

    public function exhibition(string $id, array $snapshot, int $page): string {
        $items = [];
        foreach ($snapshot['exhibition'] as $key) {
            if ($key !== $id && isset($this->posts[$key])) $items[] = $this->posts[$key];
        }
        $body = '<p><a href="/?post='.$id.'">紹介投稿を読む</a></p>';
        return self::shell($snapshot['title'] ?: '展示室',$body.self::feed($items,$page,'/exhibitions/'.$id,[Web::class,'card']));
    }

    public function versions(string $root, string $left, string $right, int $li, int $ri): string {
        $work = $this->get($root);
        if (($work['work']['role'] ?? '') !== 'work' || !Works::eligible($work)) throw new Failure('作品が見つかりません',404);
        $versions = array_values(array_filter($this->posts,fn($p) =>
            Works::eligible($p) && ($p['work']['role'] ?? '') === 'version' && $p['work']['parent'] === $root));
        $versions = self::ordered($versions);
        $body = '<p>'.self::link($work).'</p>';
        if (!$versions) return self::shell('制作の変遷',$body.'<p>公開されたバージョンはありません</p>');
        $pool = array_column($versions,null,'id');
        // With a single version the work introduction is also available as a comparison.
        $pool = [$root=>$work] + $pool;
        $left = $left ?: (count($versions)>1 ? $versions[count($versions)-2]['id'] : $root);
        $right = $right ?: $versions[array_key_last($versions)]['id'];
        if (!isset($pool[$left],$pool[$right])) throw new Failure('この作品のバージョンが見つかりません',404);
        $body .= '<form class="compare-controls" method="get">';
        foreach (['a'=>$left,'b'=>$right] as $name=>$value) {
            $body .= '<label>'.($name==='a'?'左の版':'右の版').' <select name="'.$name.'">';
            foreach ($pool as $p) $body .= '<option value="'.$p['id'].'"'.($p['id']===$value?' selected':'').'>'.self::label($p).'</option>';
            $body .= '</select></label>';
        }
        $body .= '<button>版を比較</button></form>'.self::comparison($pool[$left],$pool[$right],$li,$ri);
        $sequence = array_values($pool);
        $position = array_search($right,array_column($sequence,'id'),true);
        $body .= '<nav aria-label="制作順に比較">';
        if ($position > 1) $body .= '<a href="?a='.$sequence[$position-2]['id'].'&amp;b='.$sequence[$position-1]['id'].'">ひとつ前の比較へ</a>';
        if ($position < count($sequence)-1) $body .= '<a href="?a='.$right.'&amp;b='.$sequence[$position+1]['id'].'">次の版と比較</a>';
        $body .= '</nav>';
        $body .= '<h2>制作順に見る</h2><ol>';
        foreach ($versions as $i=>$p) {
            $previous = $versions[$i-1] ?? $work;
            $body .= '<li><time>'.Web::date($p['date']).'</time> '.self::link($p).' <a href="?a='.$previous['id'].'&amp;b='.$p['id'].'">前の版と比較</a></li>';
        }
        return self::shell('制作の変遷',$body.'</ol>');
    }

    private static function comparison(array $left, array $right, int $li, int $ri): string {
        $html = '<div class="comparison">';
        $pictures = [];
        $form = '';
        foreach ([[$left,$li,'ai','左'],[$right,$ri,'bi','右']] as [$p,$index,$name,$side]) {
            $images = array_values(array_filter($p['blocks'],fn($b)=>$b['type']==='image'));
            $index = isset($images[$index]) ? $index : 0;
            if ($images) $pictures[] = $images[$index];
            if (count($images)>1) {
                $form .= '<label>'.$side.'の画像 <select name="'.$name.'">';
                foreach ($images as $i=>$image) $form .= '<option value="'.$i.'"'.($i===$index?' selected':'').'>'.($i+1).'枚目 '.Web::escape($image['alt']??'').'</option>';
                $form .= '</select></label>';
            }
            $html .= '<section><h2>'.self::link($p).'</h2><time>'.Web::date($p['date']).'</time>';
            if ($images) $html .= Web::blocks([$images[$index]]);
            $html .= '<div class="rendered">'.Web::blocks(array_filter($p['blocks'],fn($b)=>$b['type']!=='image')).'</div></section>';
        }
        $html .= '</div>';
        if ($form) $html = '<form class="compare-controls"><input type="hidden" name="a" value="'.Web::escape($left['id']).'"><input type="hidden" name="b" value="'.Web::escape($right['id']).'">'.$form.'<button>画像を変更</button></form>'.$html;
        if (count($pictures) === 2) {
            $html .= '<section class="overlay-comparison" hidden><h2>画像を重ねて比較</h2><div class="overlay-frame">';
            foreach (array_reverse($pictures) as $i=>$image) $html .= '<img class="'.($i?'overlay-left':'overlay-right').'" src="'.Web::escape($image['src']).'" alt="'.Web::escape($image['alt']??'').'">';
            $html .= '</div><label>左右の境界 <input type="range" min="0" max="100" value="50"></label></section>';
        }
        return $html;
    }

    public function rediscover(string $mode, string $left, string $right, string $search, int $page, ?\DateTimeImmutable $now=null): string {
        $body = '<nav aria-label="探し方"><a href="/rediscover">昨年の今月</a> <a href="/rediscover?mode=random">ランダムに読む</a> <a href="/rediscover?mode=choose">比較する投稿を探す</a></nav>';
        $posts = $this->posts;
        if ($left !== '' && $right !== '') {
            $a = $this->get($left); $b = $this->get($right);
            $body .= '<p><a href="?mode=choose&amp;a='.rawurlencode($left).'">比較する相手を変更</a></p>'.self::comparison($a,$b,self::number('ai'),self::number('bi'));
        } elseif ($mode === 'random') {
            $previous = $left;
            if (count($posts)>1) unset($posts[$previous]);
            if ($posts) {
                $p = $posts[array_rand($posts)];
                $body .= Web::card($p).'<p><a href="?mode=random&amp;a='.rawurlencode($p['id']).'">別の投稿を読む</a>　<a href="?mode=choose&amp;a='.rawurlencode($p['id']).'">この投稿と比べる</a></p>';
            } else $body .= '<p>該当する公開投稿はありません</p>';
        } else {
            $url = '/rediscover';
            if ($mode === 'choose') {
                $label = $left === '' ? '最初の投稿を選ぶ' : '比較する相手を選ぶ';
                $body .= '<h2>'.$label.'</h2>';
                if ($left !== '') {$body .= '<p>選択中　'.self::link($this->get($left)).'</p>';unset($posts[$left]);}
                $body .= '<form><input type="hidden" name="mode" value="choose"><input type="hidden" name="a" value="'.Web::escape($left).'"><label>タイトル・本文・タグ <input name="q" type="search" value="'.Web::escape($search).'"></label> <button>検索</button></form>';
                if ($search !== '') $posts = array_filter($posts,fn($p)=>mb_stripos(implode(' ',[$p['title'],...$p['tags'],...array_column($p['blocks'],'text')]),$search)!==false);
                $url .= '?'.http_build_query(['mode'=>$mode,'a'=>$left,'q'=>$search]);
            } elseif ($mode === '') {
                $now = ($now ?? new \DateTimeImmutable())->setTimezone(new \DateTimeZone('Asia/Tokyo'));
                $month = $now->modify('first day of this month')->modify('-1 year')->format('Y/m');
                $body .= '<h2>'.Web::escape($month).'の投稿</h2>';
                $posts = array_filter($posts,fn($p)=>str_starts_with(Web::date($p['date']),$month.'/'));
            } else throw new Failure('探し方が見つかりません',404);
            $body .= self::feed(self::ordered($posts,true),$page,$url,static function ($p) use ($left) {
                $query = $left === '' ? ['mode'=>'choose','a'=>$p['id']] : ['a'=>$left,'b'=>$p['id']];
                return '<section>'.Web::card($p).'<a href="?'.Web::escape(http_build_query($query)).'">'.($left===''?'この投稿と比べる':'この組み合わせを見る').'</a></section>';
            });
        }
        return self::shell('過去の投稿を再発見',$body);
    }

    public static function param(string $key): string {
        $v = $_GET[$key] ?? '';
        if (!is_string($v) || strlen($v)>2000) throw new Failure('指定を確認してください');
        return $v;
    }
    public static function number(string $key): int {
        $v = self::param($key);
        if ($v === '') return 0;
        if (!preg_match('/^[0-9]{1,6}$/D',$v)) throw new Failure('番号を確認してください');
        return (int)$v;
    }
}
