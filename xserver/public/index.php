<?php
declare(strict_types=1);
ini_set('display_errors','0');
require __DIR__.'/../src/bootstrap.php';
require_once __DIR__.'/../src/VrmShowcase.php';
header('Content-Type: application/json; charset=UTF-8');header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');header('X-Frame-Options: DENY');header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
function serveHTML(string $html,bool $public=false):void{$html=Chronicle\VrmShowcase::decorate($html);$vrmPolicy=str_contains($html,'src="/vrm/stage.js"')?" blob:; connect-src 'self' blob:":'';global $config,$legacy;$html=str_replace('</body>','<script type="module" src="/timeline-position.js"></script></body>',$html);$html=str_replace('</head>','<link rel="icon" type="image/png" sizes="32x32" href="/site-icon-32.png?v=20261117"><link rel="icon" type="image/png" sizes="192x192" href="/site-icon-192.png?v=20261117"><link rel="apple-touch-icon" sizes="180x180" href="/site-icon-180.png?v=20261117"></head>',$html);$index=$public&&($config['public_indexing']??false)===true;header('X-Robots-Tag: '.($index?'index, follow':'noindex, nofollow'));if($index)$html=str_replace('<meta name="robots" content="noindex,nofollow">','',$html);header('Content-Type: text/html; charset=UTF-8');header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:{$vrmPolicy}; frame-src https://www.youtube.com https://www.google.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");if($public&&$legacy->find('/privacy-policy'))$html=str_replace('</body>','<nav class="policy-links" aria-label="サイト情報"><a href="/privacy-policy">プライバシーポリシー</a></nav></body>',$html);if(Chronicle\Ads::enabled($config,$public)&&rtrim(parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH),'/')!=='/contact-form'){$nonce=base64_encode(random_bytes(18));$html=Chronicle\Ads::render($html,$config,$nonce);header("Content-Security-Policy: ".Chronicle\Ads::policy($nonce));}echo $html;exit;}
function hubPostOverview(array $room,string $id,bool $public): string {
    if (!isset($room['vroidHub'],$room['exhibition'])) return '';
    require_once __DIR__.'/../src/VroidExhibition.php';
    global $store;
    return Chronicle\VroidExhibition::overview($store->modelRoom($room,$id,$public),$id,$public);
}
function serveHubRoom(array $room,string $id,bool $public): void {
    $base=$public ? '/exhibitions/'.$id : '/admin/vroid-exhibition?post='.$id;
    $overviewUrl=($public ? '/works' : '/admin?view=works').'#gallery-post-'.$id;
    global $catalogue;
    require_once __DIR__.'/../src/VroidPhotoLinks.php';
    $photoPage=Chronicle\Gallery::number('photoPage');
    $character=Chronicle\Gallery::param('character');
    $model=Chronicle\Gallery::param('model');
    if ($character==='' && $model==='' && !$photoPage && empty($room['exhibition']) && Chronicle\Works::eligible($room)) {
        header('Location: '.$overviewUrl,true,302);
        exit;
    }
    global $store,$works;
    $intro='';
    $associated='';
    if ($character!=='' && $character!=='unassigned') {
        if ($public) {
            $posts=$store->publicPosts();
            $all=[];
            foreach ($posts as $post) if ($post['id']===$id) $all=$post['characterWorks']??[];
        } else {
            $state=$store->state()['state'];
            $posts=$state['posts']; $all=$state['characterWorks'];
        }
        $byAlias=Chronicle\CharacterWorks::byAlias($all);
        $w=$byAlias["vroid-$id-$character"]??null;
        if ($w && $w['intro']!==null) {
            $post=array_column($posts,null,'id')[$w['intro']];
            $url=($public?'/?post=':'/admin?view=works&post=').$post['id'];
            $label=$post['title']?:'作品紹介';
            $intro='<section aria-label="作品紹介"><h3><a href="'.Chronicle\Web::escape($url).'">'.Chronicle\Web::escape($label).'</a></h3>';
            if ($model==='' && !$photoPage) $intro.=Chronicle\Web::blocks($post['blocks']);
            if (!$public) $intro.='<p><a href="/admin?edit='.$post['id'].'">作品紹介を編集</a></p>';
            $intro.='</section>';
        }
        if ($public && $w && $model==='' && !$photoPage) {
            global $legacy;
            $root=$w['intro']??$w['key'];
            $characters=new Chronicle\PublicCharacters($store,$posts);
            $characters->annotate($posts);
            $associated=$works->navigation($root,$posts,$characters->related($legacy,$root));
        }
    }
    $room=$store->modelRoom($room,$id,$public,$posts??null);
    $body=Chronicle\VroidExhibition::section(Chronicle\VroidPhotoLinks::catalogue($room,$id),$base,$character,$model,$photoPage,Chronicle\Works::eligible($room)?$overviewUrl:$base,$public?$id:'',$intro,$public?'':$id,Chronicle\Gallery::param('order')==='oldest').$associated;
    if (!empty($room['exhibition']) && Chronicle\Gallery::param('character')==='') {
        $extra=array_column($catalogue($room['exhibition']),null,'id');
        foreach ($room['exhibition'] as $key) if (isset($extra[$key])) $body.=Chronicle\Web::card($extra[$key]);
    }
    serveHTML(Chronicle\Gallery::shell($room['title'] ?: 'VRoidキャラクター',$body,!$public),$public);
}
function respond($data,int $status=200):void{http_response_code($status);echo Chronicle\Store::json($data);exit;}
try {
    [$store,$config]=chronicle_boot();
    $works=new Chronicle\Works($store);
    $legacy=new Chronicle\Legacy($store,($config['legacy_public_enabled']??false)===true,$config['legacy_amazon_tag']??'');
    header('X-Robots-Tag: noindex, nofollow');
    $comments=new Chronicle\Comments($store,$legacy,$config['rate_secret']);
    $path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);$method=$_SERVER['REQUEST_METHOD'];
    Chronicle\VrmShowcase::route($store,$config,$method,$path);
    $dialogues=new Chronicle\Dialogues($store->db,$config['rate_secret'],$config['dialogue_deletion_ledger']??null);
    $dialoguesEnabled=($config['dialogues_enabled']??false)===true;
    $cards=fn()=>$dialoguesEnabled?$dialogues->cards():[];
    $page=static function():int {
        $value=$_GET['page']??'0';
        if (!is_string($value)||!preg_match('/^[0-9]{1,6}$/D',$value)) throw new Chronicle\Failure('ページ番号を確認してください');
        return (int)$value;
    };
    if ($path==='/api/dialogue-ingest/batches' && $method==='POST' && $dialoguesEnabled) {
        $token=$config['dialogue_ingest_sha256']??'';
        $authorization=$_SERVER['HTTP_AUTHORIZATION']??$_SERVER['REDIRECT_HTTP_AUTHORIZATION']??'';
        if (!is_string($token)||!preg_match('/^[a-f0-9]{64}$/D',$token)||
            !preg_match('/^Bearer ([A-Za-z0-9_-]{32,128})$/D',$authorization,$m)||!hash_equals($token,hash('sha256',$m[1])))
            throw new Chronicle\Failure('受信専用の認証が必要です',401);
        $raw=file_get_contents('php://input',false,null,0,1000001);
        if (strlen($raw)>1000000) throw new Chronicle\Failure('一回の受信上限を超えています',413);
        $data=json_decode($raw,true,512,JSON_THROW_ON_ERROR);
        if (!is_array($data)) throw new Chronicle\Failure('受信形式を確認してください');
        $dialogues->receive($data);
        respond(['received'=>true]);
    }
    if ($dialoguesEnabled && $method==='GET' && preg_match('~^/dialogues/([a-f0-9]{64})$~D',$path,$m)) {
        $part=$page();
        $record=$dialogues->detail($m[1],true,$part);
        $title=Chronicle\Web::escape($record['title']);
        $html='<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><title>'.$title.' | Brand-new TOKYO</title></head><body><main class="paper"><a href="/">一覧へ戻る</a><h1>'.$title.'</h1>';
        foreach ($record['messages'] as $msg) {
            $html.='<article><h2>'.Chronicle\Web::escape($msg['speaker']).'</h2><time>'.Chronicle\Web::date($msg['date']).'</time><p style="white-space:pre-wrap;overflow-wrap:anywhere">'.Chronicle\Web::escape($msg['text']).'</p></article>';
        }
        if ($part) $html.='<a href="?page='.($part-1).'">前の発言へ</a> ';
        if ($record['more']) $html.='<a href="?page='.($part+1).'">次の発言へ</a>';
        serveHTML($html.'</main></body></html>',true);
    }
    // Explicitly restore the former WordPress site icon without exposing other unreferenced media.
    $siteIcons=['/favicon.ico'=>32,'/site-icon-32.png'=>32,'/site-icon-192.png'=>192,'/site-icon-180.png'=>180];
    if(isset($siteIcons[$path])){
        if(!in_array($method,['GET','HEAD'],true)){header('Allow: GET, HEAD');throw new Chronicle\Failure('未対応の操作です',405);}
        $size=$siteIcons[$path];$file=rtrim($config['legacy_uploads']??'','/').'/2017/08/cropped-街のアイコン2-'.$size.'x'.$size.'.png';
        $info=is_file($file)?@getimagesize($file):false;
        if(!$info||$info[2]!==IMAGETYPE_PNG||$info[0]!==$size||$info[1]!==$size)throw new Chronicle\Failure('画像がありません',404);
        header('Content-Type: image/png');header('Cache-Control: public, max-age=86400');header('Content-Length: '.filesize($file));
        if($method==='GET')readfile($file);exit;
    }
    if($path==='/ads.txt'){
        if(!in_array($method,['GET','HEAD'],true)){header('Allow: GET, HEAD');throw new Chronicle\Failure('未対応の操作です',405);}
        $sellers=Chronicle\Ads::sellers($config);if($sellers===null)throw new Chronicle\Failure('見つかりません',404);
        header('Content-Type: text/plain; charset=UTF-8');if($method==='GET')echo $sellers;exit;
    }
    $catalogue = static function (?array $keys=null) use ($store,$legacy,$cards): array {
        if ($keys===null) return array_merge(Chronicle\PublicCharacters::feed($store,$legacy),$cards());
        $legacyIds=[]; $withDialogs=false;
        foreach ($keys as $key) {
            if (preg_match('/^legacy-([1-9][0-9]{0,18})$/D',$key,$m)) $legacyIds[]=$m[1];
            if (str_starts_with($key,'dialogue-')) $withDialogs=true;
        }
        $wanted=array_fill_keys($keys,true);
        return array_filter(array_merge(Chronicle\PublicCharacters::feed($store,$legacy,$legacyIds),$withDialogs?$cards():[]),fn($p)=>isset($wanted[$p['id']]));
    };
    if ($method==='GET' && preg_match('~^/works/([1-9][0-9]*|vroid-[1-9][0-9]{0,17}-[1-9][0-9]{0,19})/versions$~D',$path,$match)) {
        $posts=$store->publicPosts(true);
        if (Chronicle\CharacterWorks::valid($match[1])) {
            foreach ($posts as $room) foreach ($room['characterWorks']??[] as $w) {
                if (in_array($match[1],$w['aliases'],true)) $match[1]=$w['intro']??$w['key'];
            }
        }
        $gallery = new Chronicle\Gallery(array_merge($posts,Chronicle\CharacterWorks::roots($posts)));
        serveHTML($gallery->versions($match[1],Chronicle\Gallery::param('a'),Chronicle\Gallery::param('b'),Chronicle\Gallery::number('ai'),Chronicle\Gallery::number('bi')),true);
    }
    if ($method==='GET' && rtrim($path,'/')==='/exhibitions') {header('Location: /works',true,301);exit;}
    if ($method==='GET' && preg_match('~^/exhibitions/([1-9][0-9]*)$~D',$path,$match)) {
        $room=Chronicle\Gallery::publishedRoom($store,$match[1]);
        if (isset($room['vroidHub'])) {
            serveHubRoom($room,$match[1],true);
        }
        serveHTML((new Chronicle\Gallery($catalogue($room['exhibition'])))->exhibition($match[1],$room,$page()),true);
    }
    if ($method==='GET' && $path==='/series') serveHTML((new Chronicle\Gallery($catalogue()))->series(Chronicle\Gallery::param('tag'),$page()),true);
    if ($method==='GET' && $path==='/rediscover') {
        $left=Chronicle\Gallery::param('a'); $right=Chronicle\Gallery::param('b');
        $gallery = new Chronicle\Gallery($catalogue($left!=='' && $right!=='' ? [$left,$right] : null));
        serveHTML($gallery->rediscover(Chronicle\Gallery::param('mode'),$left,$right,Chronicle\Gallery::param('q'),$page()),true);
    }
    if($method==='GET'&&$path==='/works'){
        $posts=$store->publicPosts();
        (new Chronicle\PublicCharacters($store,$posts))->annotate($posts);
        serveHTML($works->page($posts,$config['origin']),true);
    }
    if($method==='GET'&&preg_match('~^/works/([1-9][0-9]*)$~D',$path,$wm)){
        foreach($works->published($store->publicPosts()) as $w)if($w['id']===$wm[1]){header('Location: '.$w['url'],true,302);exit;}
        throw new Chronicle\Failure('作品がありません',404);
    }
    if($path==='/api/public/works'&&$method==='GET')respond(['works'=>$works->published(array_merge($store->publicPosts(true),$legacy->posts()))]);
    if($path==='/api/public/comments'&&$method==='GET')respond(['comments'=>$comments->published(is_string($_GET['post']??null)?$_GET['post']:'')]);
    if($path==='/api/public/posts'){
        if($method!=='GET')throw new Chronicle\Failure('未対応の操作です',405);
        $feed=Chronicle\PublicCharacters::feed($store,$legacy);
        respond(['posts'=>array_merge($feed,$cards()),'nichijoCast'=>Chronicle\Nichijo::cast($feed,null,$store)]);
    }
    if(preg_match('~^/api/public/images/([a-f0-9]{64})$~D',$path,$m)&&$method==='GET')(new Chronicle\Media($store,$config['images']??''))->serve($m[1],true,$legacy->referencesImage($m[1]));
    if($method==='GET'&&str_starts_with($path,'/wp-content/uploads/'))$legacy->media($path,$config['legacy_uploads']??'');
    $publicAssets=['/gallery.css'=>'text/css','/gallery.js'=>'text/javascript','/timeline-position.js'=>'text/javascript','/date-filter.js'=>'text/javascript','/style.css'=>'text/css','/timeline.js'=>'text/javascript','/public.js'=>'text/javascript','/login.js'=>'text/javascript','/comments.js'=>'text/javascript','/contact.js'=>'text/javascript'];
    if($method==='GET'&&isset($publicAssets[$path])){header('Content-Type: '.$publicAssets[$path]);readfile(__DIR__.'/../ui'.$path);exit;}
    if($method==='GET'&&$path==='/robots.txt'){header('Content-Type: text/plain; charset=UTF-8');echo ($config['public_indexing']??false)===true?"User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /login\nSitemap: ".$config['origin']."/sitemap.xml\n":"User-agent: *\nDisallow: /\n";exit;}
    if($method==='GET'&&$path==='/sitemap.xml'){if(($config['public_indexing']??false)!==true)throw new Chronicle\Failure('見つかりません',404);header('Content-Type: application/xml; charset=UTF-8');echo Chronicle\Web::sitemap($config['origin'],array_merge($store->publicPosts(true),$cards()),$legacy,$works->published(array_merge($store->publicPosts(),$legacy->posts())));exit;}
    if($method==='GET'&&$path==='/login')serveHTML(file_get_contents(__DIR__.'/../ui/login.html'));
    if($method==='GET'&&$path==='/'){
        if(isset($_GET['wpdmdl']))$legacy->download((int)$_GET['wpdmdl'],$config['legacy_uploads']??'');
        $posts=$store->publicPosts(true);
        $characters=new Chronicle\PublicCharacters($store,$posts);
        $characters->annotate($posts);
        $selected=null;
        if(isset($_GET['post'])){if(!is_string($_GET['post']))throw new Chronicle\Failure('記事がありません',404);foreach($posts as $p)if($p['id']===$_GET['post'])$selected=$p;if(!$selected)throw new Chronicle\Failure('記事がありません',404);}
        $overview='';
        if ($selected && $selected['isExhibition']) {
            $snapshot=Chronicle\Gallery::publishedRoom($store,$selected['id']);
            $overview=hubPostOverview($snapshot,$selected['id'],true);
        }
        $html=Chronicle\Web::page(file_get_contents(__DIR__.'/../ui/index.html'),array_merge($posts,$characters->archive($legacy),$cards()),$config['origin'],$selected,'',$_GET,$overview,$selected?$works->navigation($selected['id'],$posts,$characters->related($legacy,$selected['id'])):'');
        if ($overview!=='') $html=str_replace('</head>','<link rel="stylesheet" href="/gallery.css"></head>',$html);
        serveHTML($html,true);
    }
    if($method==='GET'&&rtrim($path,'/')==='/contact-form'){
        if(!$legacy->find('/contact-form'))throw new Chronicle\Failure('見つかりません',404);
        serveHTML(str_replace('</head>','<link rel="canonical" href="'.Chronicle\Web::escape($config['origin'].'/contact-form').'"></head>',file_get_contents(__DIR__.'/../ui/contact.html')),true);
    }
    if($method==='GET'&&($r=$legacy->find($path))){
        $characters=new Chronicle\PublicCharacters($store,$store->publicPosts());
        $html=$legacy->page($r,$characters->forLegacy((int)$r['legacy_id']));
        $html=str_replace('</head>','<link rel="canonical" href="'.Chronicle\Web::escape(Chronicle\Web::url($config['origin'],$r['path'])).'"></head>',$html);serveHTML($html,true);}
    if($method==='GET'&&($category=$legacy->category($path))){$html=Chronicle\Web::page(file_get_contents(__DIR__.'/../ui/index.html'),Chronicle\PublicCharacters::feed($store,$legacy),$config['origin'],null,$category['name'],$_GET);$html=str_replace('</head>','<link rel="canonical" href="'.Chronicle\Web::escape(Chronicle\Web::url($config['origin'],$category['path'])).'"></head>',$html);serveHTML($html,true);}
    if(!str_starts_with($path,'/api/')&&!str_starts_with($path,'/admin')&&!in_array($path,['/comments-admin.js','/legacy-admin.js','/contact-admin.js','/works-admin.js'],true))throw new Chronicle\Failure('見つかりません',404);
    $auth=new Chronicle\Auth($store,$config);$auth->start();
    if($path==='/api/session'&&$method==='GET')respond(['authenticated'=>$auth->loggedIn(),'csrf'=>$_SESSION['csrf']]);
    if($method!=='GET')$auth->mutation();
    if($path==='/api/upload'&&$method==='POST'){$auth->guard();if((int)($_SERVER['CONTENT_LENGTH']??0)>Chronicle\Media::MAX_BYTES)throw new Chronicle\Failure('画像は1枚30MBまでです',413);Chronicle\Media::prepareUpload();$bytes=file_get_contents('php://input',false,null,0,Chronicle\Media::MAX_BYTES+1);respond((new Chronicle\Media($store,$config['images']??''))->upload($bytes));}
    $input=[];
    if($method==='POST'){
        if((int)($_SERVER['CONTENT_LENGTH']??0)>1000000)throw new Chronicle\Failure('容量の上限を超えています',413);
        $raw=file_get_contents('php://input',false,null,0,1000001);if(strlen($raw)>1000000)throw new Chronicle\Failure('容量の上限を超えています',413);
        $input=json_decode($raw,true,512,JSON_THROW_ON_ERROR);if(!is_array($input))throw new Chronicle\Failure('入力形式が不正です');
    }
    if($path==='/api/login'&&$method==='POST'){$auth->login(is_string($input['password']??null)?$input['password']:'');respond(['authenticated'=>true,'csrf'=>$_SESSION['csrf']]);}
    $contact=new Chronicle\Contact($store,$config['rate_secret'],$legacy->find('/contact-form')!==null);
    if($path==='/api/public/contact'&&$method==='POST'){$contact->submit($input,$_SERVER['REMOTE_ADDR']??'unknown');respond(['received'=>true],202);}
    if($path==='/api/public/comments'&&$method==='POST'){$comments->submit($input,$_SERVER['REMOTE_ADDR']??'unknown');respond(['received'=>true],202);}
    if(in_array($path,['/admin','/admin.html','/admin/dialogues','/admin/comments','/admin/legacy-edit','/admin/contact','/admin/works','/admin/history','/admin/vroid-exhibition','/admin/vroid-photo','/admin/vroid-models'],true)&&!$auth->loggedIn()){header('Location: /login',true,303);exit;}
    $auth->guard();
    if ($path==='/api/admin/nichijo' && $method==='POST') respond(Chronicle\Nichijo::history($store,$input));
    if ($method==='GET' && $path==='/admin/add-model.js') {
        header('Content-Type: text/javascript'); readfile(__DIR__.'/../ui/add-model.js'); exit;
    }
    if ($method==='GET' && $path==='/admin/vroid-models.js') {
        header('Content-Type: text/javascript'); readfile(__DIR__.'/../ui/vroid-models.js'); exit;
    }
    if (($method==='GET' && $path==='/admin/vroid-models') || ($method==='POST' && $path==='/api/admin/vroid-models')) {
        require_once __DIR__.'/../src/VroidModelEditor.php';
        $id=Chronicle\Gallery::param('post');
        $character=Chronicle\Gallery::param('character');
        if (!preg_match('/^[1-9][0-9]{0,17}$/D',$id)) throw new Chronicle\Failure('ギャラリーがありません',404);
        if ($method==='POST') respond(Chronicle\VroidModels::save($store,$id,$character,$input));
        serveHTML(Chronicle\VroidModelEditor::page($store->one((int)$id),$character,$_SESSION['csrf'],Chronicle\Gallery::param('order')==='oldest',$store));
    }
    if ($method==='GET' && $path==='/admin/vroid-photo.js') {
        header('Content-Type: text/javascript'); readfile(__DIR__.'/../ui/vroid-photo.js'); exit;
    }
    if (($method==='GET' && $path==='/admin/vroid-photo') || ($method==='POST' && $path==='/api/admin/vroid-photo')) {
        require_once __DIR__.'/../src/VroidPhotoEditor.php';
        $id=Chronicle\Gallery::param('post');
        $media=Chronicle\Gallery::param('media');
        if (!preg_match('/^[1-9][0-9]{0,17}$/D',$id)) throw new Chronicle\Failure('撮影作品がありません',404);
        if ($method==='POST') respond(Chronicle\VroidPhotoLinks::save($store,$id,$media,$input));
        serveHTML(Chronicle\VroidPhotoEditor::page($store->one((int)$id),$media,$_SESSION['csrf'],$store));
    }
    if ($method==='GET' && $path==='/admin/vroid-exhibition') {
        $id=Chronicle\Gallery::param('post');
        if (!preg_match('/^[1-9][0-9]{0,17}$/D',$id)) throw new Chronicle\Failure('ギャラリーの項目がありません',404);
        $row=$store->one((int)$id);
        $room=Chronicle\Store::readPostContent($row['draft_json']);
        if ($row['visibility']==='trash' || !isset($room['vroidHub'])) throw new Chronicle\Failure('ギャラリーの項目がありません',404);
        serveHubRoom($room,$id,false);
    }
    if ($method==='GET' && $path==='/admin/history') {
        $key = Chronicle\Gallery::param('post');
        if (!preg_match('/^(?:legacy-)?[1-9][0-9]{0,18}$/D',$key)) throw new Chronicle\Failure('記事がありません',404);
        serveHTML((new Chronicle\RevisionHistory($store,$legacy))->page($key,$page(),Chronicle\Gallery::param('a'),Chronicle\Gallery::param('b')));
    }
    if ($method==='GET' && $path==='/admin/exhibition-editor.js') {
        header('Content-Type: text/javascript'); readfile(__DIR__.'/../ui/exhibition-editor.js'); exit;
    }
    if ($method==='GET' && $path==='/api/admin/exhibition-candidates') {
        $posts = $catalogue();
        usort($posts,fn($a,$b)=>strcmp($b['date']??'', $a['date']??''));
        respond(['posts'=>array_map(fn($p)=>['id'=>$p['id'],'label'=>Chronicle\Web::date($p['date']).'　'.Chronicle\Gallery::title($p),'tags'=>$p['tags']],$posts)]);
    }
    if ($dialoguesEnabled && $method==='GET' && $path==='/admin/dialogues') serveHTML(file_get_contents(__DIR__.'/../ui/dialogues.html'));
    if ($dialoguesEnabled && $method==='GET' && in_array($path,['/admin/dialogues.js','/admin/dialogue-import.js','/admin/dialogue-export.js','/admin/dialogue-sync.js','/admin/dialogue-zip.js','/admin/dialogue-zip-import.js'],true)) {header('Content-Type: text/javascript');readfile(__DIR__.'/../ui/'.basename($path));exit;}
    if ($dialoguesEnabled && $method==='POST' && $path==='/api/admin/dialogues/import') {respond(['received'=>true]+$dialogues->receive($input));}
    if ($dialoguesEnabled && $method==='POST' && $path==='/api/admin/dialogues/capture-anchor') respond(['anchor'=>$dialogues->captureAnchor($input)]);
    if ($dialoguesEnabled && $method==='GET' && $path==='/api/admin/dialogues') {
        $filters=[];
        foreach (['month','q','state'] as $key) {
            $value=$_GET[$key]??'';
            if (!is_string($value)) throw new Chronicle\Failure('絞り込み条件を確認してください');
            $filters[]=$value;
        }
        $rows=$dialogues->listing($page(),...$filters);
        respond(['sections'=>array_slice($rows,0,50),'more'=>count($rows)>50]);
    }
    if ($dialoguesEnabled && preg_match('~^/api/admin/dialogues/([a-f0-9]{64})$~D',$path,$m)) {
        if ($method==='GET') respond($dialogues->detail($m[1],false,$page()));
        if ($method==='POST') {$dialogues->change($m[1],$input);respond(['saved'=>true]);}
    }
    if($path==='/admin/works'&&$method==='GET'){header('Location: /admin?view=works',true,303);exit;}
    if($path==='/admin/contact'&&$method==='GET')serveHTML(file_get_contents(__DIR__.'/../ui/contact-admin.html'));
    if($path==='/contact-admin.js'&&$method==='GET'){header('Content-Type: text/javascript');readfile(__DIR__.'/../ui/contact-admin.js');exit;}
    if($path==='/api/admin/contact'&&$method==='GET')respond(['messages'=>$contact->listing()]);
    if(preg_match('~^/api/admin/contact/([1-9][0-9]*)$~D',$path,$m)&&$method==='POST'){
        if(!is_int($input['revision']??null)||!is_string($input['action']??null))throw new Chronicle\Failure('操作を確認してください');
        $contact->change((int)$m[1],$input['revision'],$input['action']);respond(['saved'=>true]);
    }
    if ($path==='/admin/legacy-browser.js' && $method==='GET') {
        header('Content-Type: text/javascript'); readfile(__DIR__.'/../ui/legacy-browser.js'); exit;
    }
    if (in_array($path,['/api/admin/legacy-browse','/api/admin/legacy-characters','/api/admin/legacy-memories'],true)) {
        require_once __DIR__.'/../src/LegacyMemory.php';
        session_write_close();
        $memory=new Chronicle\LegacyMemory($store,$legacy);
        if ($method==='GET' && $path==='/api/admin/legacy-browse') respond($memory->browse($_GET));
        if ($method==='GET' && $path==='/api/admin/legacy-memories') respond($memory->memories($_GET['character']??null));
        if ($method==='POST' && $path==='/api/admin/legacy-characters') respond($memory->save($input));
        throw new Chronicle\Failure('未対応の操作です',405);
    }
    $legacyEditor=new Chronicle\LegacyEditor($store,$legacy);
    if($path==='/admin/legacy-edit'&&$method==='GET')serveHTML(file_get_contents(__DIR__.'/../ui/legacy-admin.html'));
    if($path==='/legacy-admin.js'&&$method==='GET'){header('Content-Type: text/javascript');readfile(__DIR__.'/../ui/legacy-admin.js');exit;}
    if($path==='/api/admin/legacy'&&$method==='GET')respond(['posts'=>$legacyEditor->listing()]);
    if(preg_match('~^/api/admin/legacy/([1-9][0-9]*)$~D',$path,$m)){
        if($method==='GET')respond($legacyEditor->editView((int)$m[1]));
        if($method==='POST'){
            if(!is_int($input['revision']??null)||!is_string($input['action']??null)||isset($input['content'])&&!is_array($input['content']))throw new Chronicle\Failure('更新内容を確認してください');
            respond($legacyEditor->change((int)$m[1],$input['revision'],$input['action'],$input['content']??null));
        }
        throw new Chronicle\Failure('未対応の操作です',405);
    }
    if($path==='/api/admin/legacy-preview'&&$method==='POST'){
        if(!is_string($input['html']??null)||strlen($input['html'])>900000)throw new Chronicle\Failure('本文を確認してください');respond(['html'=>$legacy->html($input['html'])]);
    }
    if($method==='GET'&&str_starts_with($path,'/admin/legacy-media/'))$legacy->media('/wp-content/uploads/'.substr($path,strlen('/admin/legacy-media/')),$config['legacy_uploads']??'',true);
    if($path==='/admin/comments'&&$method==='GET')serveHTML(file_get_contents(__DIR__.'/../ui/comments-admin.html'));
    if($path==='/comments-admin.js'&&$method==='GET'){header('Content-Type: text/javascript');readfile(__DIR__.'/../ui/comments-admin.js');exit;}
    if($path==='/api/admin/comments'&&$method==='GET')respond(['comments'=>$comments->moderation()]);
    if(preg_match('~^/api/admin/comments/([1-9][0-9]*)$~D',$path,$m)&&$method==='POST'){
        if(!is_int($input['revision']??null)||!is_string($input['action']??null))throw new Chronicle\Failure('操作を確認してください');
        $comments->change((int)$m[1],$input['revision'],$input['action'],$input['reply']??null);respond(['saved'=>true]);
    }
    if($method==='GET'&&in_array($path,['/admin','/admin.html','/admin.js'],true)){if($path==='/admin.js'){header('Content-Type: text/javascript');readfile(__DIR__.'/../ui/admin.js');exit;}$html=file_get_contents(__DIR__.'/../ui/admin.html');
        $id=$_GET['edit']??$_GET['post']??'';
        if (is_string($id) && preg_match('/^[1-9][0-9]{0,17}$/D',$id)) {
            $q=$store->db->prepare("SELECT draft_json FROM chronicle_posts WHERE id=? AND visibility <> 'trash'");
            $q->execute([$id]);
            $raw=$q->fetchColumn();
            if ($raw!==false) {
                $overview=hubPostOverview(json_decode($raw,true,512,JSON_THROW_ON_ERROR),$id,false);
                if ($overview!=='') $html=str_replace('</body>','<template id="hubPostOverview">'.$overview.'</template></body>',$html);
            }
        }
        if (($_GET['view']??'')==='works' && $id==='') {
            $templates='';
            foreach ($store->db->query("SELECT id,draft_json FROM chronicle_posts WHERE visibility <> 'trash'") as $row) {
                $post=Chronicle\Store::readPostContent($row['draft_json']);
                if (!isset($post['vroidHub'],$post['exhibition']) || !Chronicle\Works::eligible($post)) continue;
                $postId=(string)$row['id'];
                $templates.='<template id="gallery-characters-'.$postId.'">'.hubPostOverview($post,$postId,false).'</template>';
            }
            $html=str_replace('</body>',$templates.'</body>',$html);
        }
        if($dialoguesEnabled)$html=str_replace('<!-- dialogues -->','<a href="/admin/dialogues">対話記録を読む</a>',$html);serveHTML($html);}
    if($method==='GET'&&preg_match('~^/api/images/([a-f0-9]{64})$~D',$path,$m))(new Chronicle\Media($store,$config['images']??''))->serve($m[1],false);
    if($path==='/api/state'){
        if($method==='GET'){
            $result=$store->state();
            if (isset($_GET['nichijo'])) {
                $s=$result['state'];
                $result['nichijoCast']=Chronicle\Nichijo::cast(array_merge($s['posts'],$s['trash']),$store);
            }
            respond($result);
        }
        if($method!=='POST')throw new Chronicle\Failure('未対応の操作です',405);
        $id=$input['id']??($input['post']['id']??'');if(!ctype_digit((string)$id))throw new Chronicle\Failure('投稿IDを確認してください');
        $version=$input['etag'][(string)$id]??null;if(!is_int($version))throw new Chronicle\Failure('投稿を読み直してください',409);
        $store->change((int)$id,$version,$input['action']??'', $input['post']??null);respond($store->state((int)$id));
    }
    if($path==='/admin/legacy-id'&&$method==='GET'){$preview=new Chronicle\Legacy($store,true);foreach($preview->records() as $r)if((string)$r['legacy_id']===($_GET['id']??''))serveHTML($preview->page($r));throw new Chronicle\Failure('記事がありません',404);}
    if($path==='/admin/legacy'&&$method==='GET'){$preview=new Chronicle\Legacy($store,true,$config['legacy_amazon_tag']??'');$r=$preview->find($_GET['path']??'');if(!$r)throw new Chronicle\Failure('記事がありません',404);serveHTML($preview->page($r));}
    if($path==='/api/logout'&&$method==='POST'){$auth->logout();respond(['authenticated'=>false]);}
    if($path==='/api/admin/posts'&&$method==='POST')respond(['post'=>$store->create($input)],201);
    if(preg_match('~^/api/admin/posts/([1-9][0-9]*)$~D',$path,$m)){
        if($method==='GET')respond(['post'=>$store->one((int)$m[1])]);
        if($method==='POST'){
            if(!is_int($input['revision']??null)||!is_string($input['action']??null))throw new Chronicle\Failure('更新内容を確認してください');
            respond(['post'=>$store->change((int)$m[1],$input['revision'],$input['action'],$input['content']??null)]);
        }
        throw new Chronicle\Failure('未対応の操作です',405);
    }
    throw new Chronicle\Failure('見つかりません',404);
}catch(Chronicle\Failure $e){respond(['error'=>$e->getMessage()],$e->status);}catch(JsonException $e){respond(['error'=>'入力形式が不正です'],400);}catch(Throwable $e){respond(['error'=>'処理できませんでした'],503);}
