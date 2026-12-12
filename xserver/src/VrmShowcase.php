<?php
declare(strict_types=1);
namespace Chronicle;

require_once __DIR__.'/VrmPreview.php';
if(is_file(__DIR__.'/VroidTimeline.php'))require_once __DIR__.'/VroidTimeline.php';

/** VRM files live outside the document root. Each version has its own draft and release. */
final class VrmShowcase {
    public const LIMIT=64*1024*1024;
    private const BACKGROUNDS=[
        'mint','sky','lilac','rose','peach',
        'lemon','lime','soda','coral','sand',
        'pine','marine','dusk','plum','wine',
        'white','ivory','silver','charcoal','black',
    ];
    private const KEY='(?:[1-9][0-9]{0,17}|hub-[1-9][0-9]{0,17}-model-[1-9][0-9]{0,19})';
    private string $root;
    public function __construct(private Store $store, array $config) {
        $base=realpath($config['images']??'');
        $web=realpath(($_SERVER['DOCUMENT_ROOT']??'')?:__DIR__.'/../public');
        if (empty($config['images']) || !$base || !$web || !is_dir($base) || $base===$web || str_starts_with($base,$web.'/'))
            throw new Failure('VRMの保存先を確認してください',503);
        $this->root=$base.'/vrm-showcase';
        if (is_link($this->root)) throw new Failure('VRMの保存先を確認してください',503);
    }
    private static function checkKey(string $key): void {
        if (!preg_match('~^'.self::KEY.'$~D',$key)) throw new Failure('モデルが見つかりません',404);
    }
    /** Resolve visibility against live snapshots, never a cached list of public filenames. */
    public function visible(string $key):bool {
        self::checkKey($key);
        if (str_starts_with($key,'hub-')) return class_exists(VroidTimeline::class) && VroidTimeline::visible($this->store,$key);
        $q=$this->store->db->prepare("SELECT snapshot_json FROM chronicle_posts WHERE id=? AND visibility='public'");
        $q->execute([$key]); $json=$q->fetchColumn();
        if (!$json) return false;
        $item=json_decode($json,true,512,JSON_THROW_ON_ERROR);
        if (($item['work']['role']??'')!=='version'||!Works::eligible($item))return false;
        $parent=$item['work']['parent']??'';
        $isCharacter=class_exists(CharacterWorks::class) && CharacterWorks::valid($parent);
        $q->execute([$isCharacter?explode('-',$parent)[1]:$parent]);
        $json=$q->fetchColumn();
        if (!$json) return false;
        $root=json_decode($json,true,512,JSON_THROW_ON_ERROR);
        if (!Works::eligible($root))return false;
        if (!$isCharacter) return ($root['work']['role']??'')==='work';
        return isset($root['vroidHub']) && isset(CharacterWorks::byAlias(CharacterWorks::catalogue(explode('-',$parent)[1],$root['vroidHub']))[$parent]);
    }
    public function choices():array {
        $items=[];$parents=[];
        $rows=$this->store->db->query("SELECT id,draft_json,snapshot_json,visibility FROM chronicle_posts WHERE visibility<>'trash' ORDER BY id DESC");
        foreach($rows as $row) {
            $key=(string)$row['id'];
            $sources=[$row['draft_json']];
            if ($row['visibility']==='public' && $row['snapshot_json']!==$row['draft_json'])$sources[]=$row['snapshot_json'];
            foreach($sources as $json) {
                $p=json_decode($json,true,512,JSON_THROW_ON_ERROR);
                if (!Works::eligible($p))continue;
                if (($p['work']['role']??'')==='work') $parents[$key]??=$p['title'];
                if (($p['work']['role']??'')==='version') {
                    $items[$key]??=['key'=>$key,'name'=>$p['title']?:'バージョン '.$key,'parent'=>$p['work']['parent']??''];
                }
                if (!isset($p['vroidHub'])||!class_exists(VroidTimeline::class))continue;
                foreach(VroidExhibition::displayModels(VroidExhibition::decode($p['vroidHub'])) as $m) {
                    $parents['vroid-'.$key.'-'.$m['character']]=$m['name'];
                    $model=VroidTimeline::modelKey($key,(string)$m['id']);
                    if (preg_match('~^'.self::KEY.'$~D',$model))
                        $items[$model]??=['key'=>$model,'name'=>trim($m['name'].'　'.$m['version']),'parent'=>''];
                }
            }
        }
        foreach($items as &$item){
            $parent=$parents[$item['parent']]??'';
            if ($parent!=='' && !str_contains($item['name'],$parent)) $item['name']=$parent.'　'.$item['name'];
            unset($item['parent']);
        }
        unset($item);
        return $items;
    }
    public static function validate(string $file):string {
        $bad=static function():never {throw new Failure('VRM 0.x または VRM 1.0 のファイルを選んでください',422);};
        $size=filesize($file);
        if ($size>self::LIMIT)throw new Failure('VRMは64MBまでです',413);
        if ($size<44)$bad();
        $h=fopen($file,'rb');
        try {
            $header=unpack('a4magic/Vversion/Vsize/Vlength/a4type',fread($h,20));
            $length=$header['length'];
            if ($header['magic']!=='glTF'||$header['version']!==2||$header['size']!==$size||$header['type']!=='JSON'
                ||$length%4 || $length<4 || $length>min(8*1024*1024,$size-28))$bad();
            try{$d=json_decode(fread($h,$length),true,96,JSON_THROW_ON_ERROR);}catch(\JsonException){$bad();}
            $bin=unpack('Vlength/a4type',fread($h,8));
            if ($bin['type']!=="BIN\0"||$bin['length']%4||$length+28+$bin['length']!==$size)$bad();
        } finally {fclose($h);}
        if (($d['asset']['version']??'')!=='2.0' || !is_array($d['buffers']??null) || count($d['buffers'])!==1
            || isset($d['buffers'][0]['uri']) || !is_int($d['buffers'][0]['byteLength']??null)
            || $bin['length']-$d['buffers'][0]['byteLength']<0 || $bin['length']-$d['buffers'][0]['byteLength']>3
            || !is_array($d['meshes']??null)||empty($d['meshes'][0]['primitives'])|| !is_array($d['nodes']??null)
            || !is_array($d['bufferViews']??null) || empty($d['bufferViews']))$bad();
        foreach($d['bufferViews'] as $view){
            $offset=$view['byteOffset']??0;$len=$view['byteLength']??0;
            if (($view['buffer']??-1)!==0||!is_int($offset)||!is_int($len)||$offset<0||$len<=0||$offset+$len>$bin['length'])$bad();
        }
        if (!is_array($d['images']??[]))$bad();
        foreach($d['images']??[] as $image){
            if (isset($image['uri'])||!is_int($image['bufferView']??null)||!isset($d['bufferViews'][$image['bufferView']])
                || !in_array($image['mimeType']??'',['image/png','image/jpeg','image/webp'],true))$bad();
        }
        $new=$d['extensions']['VRMC_vrm']??null;
        if (is_array($new) && ($new['specVersion']??'')==='1.0') {
            $bones=$new['humanoid']['humanBones']??[];$version='1.0';
        } else {
            $legacy=$d['extensions']['VRM']['humanoid']['humanBones']??null;
            if (!is_array($legacy))$bad();
            $bones=array_column($legacy,null,'bone');$version='0.x';
        }
        $required=['hips','spine','head'];
        foreach(['left','right'] as $side)foreach(['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot'] as $joint)$required[]=$side.$joint;
        foreach($required as $name){
            $id=$bones[$name]['node']??null;
            if(!is_int($id)||!isset($d['nodes'][$id]))$bad();
        }
        return $version;
    }
    private function state(string $key):array {
        self::checkKey($key);
        $file=$this->root.'/'.$key.'.json';
        return is_file($file)?json_decode(file_get_contents($file),true,32,JSON_THROW_ON_ERROR):['revision'=>0,'draft'=>null,'live'=>null];
    }
    private function file(array $item):string {
        if(!preg_match('/^[a-f0-9]{64}$/D',$item['hash']??''))throw new Failure('データを確認してください',503);
        return $this->root.'/'.$item['hash'].'.vrm';
    }
    private function upload($input):array {
        if((int)($_SERVER['CONTENT_LENGTH']??0)>self::LIMIT)throw new Failure('VRMは64MBまでです',413);
        $tmp=tempnam($this->root,'upload-');
        try {
            $out=fopen($tmp,'wb');
            try {$n=stream_copy_to_stream($input,$out,self::LIMIT+1);} finally {fclose($out);}
            if (!$n||$n>self::LIMIT)throw new Failure('空のファイルまたは容量の上限を超えています',413);
            $info=['hash'=>hash_file('sha256',$tmp),'bytes'=>$n,'format'=>self::validate($tmp)];
            $dest=$this->file($info);
            if(!is_file($dest)&&!rename($tmp,$dest))throw new Failure('VRMを保存できません',503);
            return $info;
        } finally {if(is_file($tmp))unlink($tmp);}
    }
    /** Keep editor text private. Only allow known animation parameters in the public snapshot. */
    private const DIRECTION=[
        'face'=>['tired','cool','shy','gentle','bright','angry','sad'],
        'smile'=>['off','on','small','end'],'speed'=>['slow','fast'],
        'gaze'=>['lift','down','aside','front'],'amount'=>['small','still','big'],
        'lids'=>['half'],'mouth'=>['closed'],'wave'=>['on','off'],'wink'=>['on','off'],
        'tilt'=>['on','off'],'turn'=>['on','off'],'bow'=>['on','off']
    ];
    private static function acting(array $options,?array $draft):array {
        // A legacy editor may only update the motion or background.
        if (!array_key_exists('prompt',$options)&&!array_key_exists('direction',$options)) {
            return array_intersect_key($draft??[],['prompt'=>true,'direction'=>true]);
        }
        $text=$options['prompt']??null;$cues=$options['direction']??null;
        if (!is_string($text)||!preg_match('/\A.{0,240}\z/us',$text)||!is_array($cues)||($text===''&&$cues))
            throw new Failure('表情と動きの指定を確認してください',422);
        foreach ($cues as $name=>$value) {
            if (!isset(self::DIRECTION[$name])||!in_array($value,self::DIRECTION[$name],true))
                throw new Failure('対応していない演出です',422);
        }
        return ['prompt'=>$text,'direction'=>$cues];
    }
    // Only numeric weights and slots belonging to this version are published.
    private static function faceValues(mixed $values):array {
        if (!is_array($values)||!array_is_list($values)||count($values)>1025)
            throw new Failure('表情の設定を確認してください',422);
        if (!$values) return [];
        if (count($values)%2!==1||!is_int($values[0])||$values[0]<0||$values[0]>100)
            throw new Failure('自動表情の強さを確認してください',422);
        $last=-1;
        for ($i=1;$i<count($values);$i+=2) {
            $slot=$values[$i];$weight=$values[$i+1];
            if (!is_int($slot)||$slot<=$last||$slot>65535||!is_int($weight)||$weight < -100||$weight>200)
                throw new Failure('表情の値を確認してください',422);
            $last=$slot;
        }
        return $values;
    }
    public function change(string $key,int $revision,string $action,array $options,$input=null):array {
        self::checkKey($key);
        if (!in_array($action,['hide','discard'],true) && !isset($this->choices()[$key])) throw new Failure('バージョンを選んでください',404);
        if(!is_dir($this->root)&&!mkdir($this->root,0700)&&!is_dir($this->root))throw new Failure('保存先に書き込めません',503);
        $lock=fopen($this->root.'/write.lock','c');
        if(!$lock||!flock($lock,LOCK_EX))throw new Failure('保存できません',503);
        try {
            $s=$this->state($key);
            if($revision!==$s['revision'])throw new Failure('別の画面で変更されています　再読み込みしてください',409);
            if($action==='hide')$s['live']=null;
            elseif($action==='discard')$s['draft']=$s['live'];
            elseif($action==='publish'){
                if(!$s['draft']||!is_file($this->file($s['draft']))||!$this->visible($key))throw new Failure('先に作品とバージョンを公開してください',409);
                if(($options['confirm']??false)!==true)throw new Failure('モデルデータの公開を確認してください',422);
                $s['live']=$s['draft'];
            }elseif($action==='upload'||$action==='save'){
                $motion=$options['motion']??'auto';$color=$options['color']??'mint';
                if(!in_array($motion,['auto','wave','turn','calm','orbit'],true)||!in_array($color,self::BACKGROUNDS,true))throw new Failure('演出を確認してください');
                $acting=self::acting($options,$s['draft']);
                $contact=array_key_exists('eyeContact',$options)?$options['eyeContact']:($s['draft']['eyeContact']??false);
                if(!is_bool($contact))throw new Failure('目線の指定を確認してください',422);
                $acting['eyeContact']=$contact;
                $face=array_key_exists('face',$options)?self::faceValues($options['face']):null;
                $item=$action==='upload'?$this->upload($input):$s['draft'];
                if (!$item)throw new Failure('VRMを選んでください');
                $s['draft']=array_replace($item,['motion'=>$motion,'color'=>$color],$acting);
                if ($face!==null) {
                    if ($face) $s['draft']['face']=$face;
                    else unset($s['draft']['face']);
                }
            }else throw new Failure('未対応の操作です',400);
            ++$s['revision'];
            $data=Store::json($s);$tmp=tempnam($this->root,'save-');
            try{
                if(file_put_contents($tmp,$data)!==strlen($data)||!rename($tmp,$this->root.'/'.$key.'.json'))
                    throw new Failure('保存できません',503);
            }finally{if(is_file($tmp))unlink($tmp);}
            return $s;
        }finally{fclose($lock);}
    }
    public function released(string $key):?array {
        $item=$this->state($key)['live'];
        return $item && $this->visible($key) && is_file($this->file($item))?$item:null;
    }
    private static function releaseId(string $key,array $item,array $config):string {
        return hash_hmac('sha256','vrm-view/'.$key.'/'.$item['hash'],$config['rate_secret']);
    }
    public static function decorate(string $html):string {
        $path=parse_url($_SERVER['REQUEST_URI']??'/',PHP_URL_PATH);
        $admin=in_array($path,['/admin/vrm','/admin','/admin.html','/admin/works','/admin/vroid-exhibition'],true);
        $detail=($path==='/'&&isset($_GET['post'])) || (preg_match('~^/exhibitions/[0-9]+/?$~D',$path)&&isset($_GET['model']));
        if(!$admin&&!$detail)return $html;
        return str_replace('</head>','<link rel="stylesheet" href="/vrm/stage.css"><script type="module" src="/vrm/stage.js"></script></head>',$html);
    }
    public static function route(Store $store,array $config,string $method,string $path):void {
        if ($method==='GET'&&preg_match('~^/vrm/(stage\.js|stage\.css|viewer\.js|orbit-reach\.js|preview\.js|direction\.js)$~D',$path,$m)){
            header('Content-Type: '.(str_ends_with($path,'.css')?'text/css':'text/javascript').'; charset=UTF-8');
            readfile(__DIR__.'/../ui/vrm/'.$m[1]);exit;
        }
        if(str_starts_with($path,'/api/vrm/')){
            if(!preg_match('~^/api/vrm/('.self::KEY.')(/preview)?$~D',$path,$m))throw new Failure('ページがありません',404);
            $service=new self($store,$config);
            $item=$service->released($m[1]);
            $id=$item?self::releaseId($m[1],$item,$config):null;
            if(!isset($m[2])&&$method==='GET'){
                $public=$item?['id'=>$id,'bytes'=>$item['bytes'],'motion'=>$item['motion'],'color'=>$item['color']]:null;
                if (!empty($item['eyeContact']))$public['eyeContact']=true;
                if (!empty($item['face']))$public['face']=$item['face'];
                if (!empty($item['direction']))$public['direction']=$item['direction'];
                \respond(['item'=>$public]);
            }
            if($method!=='POST'||!isset($m[2])||!$item||($_GET['v']??null)!==$id)throw new Failure('公開されていません',404);
            VrmPreview::send($service->file($item),$config['origin']);
        }
        if($path!=='/admin/vrm'&&!str_starts_with($path,'/api/admin/vrm/'))return;
        $auth=new Auth($store,$config);$auth->start();
        if ($path==='/admin/vrm'&&!$auth->loggedIn()){header('Location: /login',true,303);exit;}
        $auth->guard();
        if($method!=='GET')$auth->mutation();
        session_write_close();
        $service=new self($store,$config);
        if($method==='GET'&&$path==='/admin/vrm'){
            \serveHTML(file_get_contents(__DIR__.'/../ui/vrm/admin.html'));
        }
        if($method==='GET'&&$path==='/api/admin/vrm/list')\respond(['models'=>array_values($service->choices())]);
        if($method==='POST'&&$path==='/api/admin/vrm/sample'){
            VrmPreview::send(__DIR__.'/../ui/vrm/robot.bin',$config['origin']);
        }
        if(!preg_match('~^/api/admin/vrm/('.self::KEY.')(?:/(preview|upload|save|discard|publish|hide))?$~D',$path,$m))throw new Failure('ページがありません',404);
        $key=$m[1];$action=$m[2]??'';
        if($method==='POST'&&$action==='preview'){
            $state=$service->state($key);
            if(!$state['draft']||($_GET['v']??'')!==(string)$state['revision'])throw new Failure('下書きを再読み込みしてください',409);
            VrmPreview::send($service->file($state['draft']),$config['origin']);
        }
        if ($method==='GET'&&$action==='')$s=$service->state($key);
        elseif($method==='POST'){
            $rev=filter_var($_SERVER['HTTP_X_VRM_REVISION']??'',FILTER_VALIDATE_INT);
            if($rev===false||$rev<0)throw new Failure('再読み込みしてください',409);
            if($action==='upload'){
                Media::prepareUpload();
                $options=array_intersect_key($_GET,['color'=>true,'motion'=>true]);
                // Binary uploads use an encoded header so the prompt never goes in a URL.
                if (isset($_SERVER['HTTP_X_VRM_ACTING'])) {
                    $header=$_SERVER['HTTP_X_VRM_ACTING'];
                    $acting=strlen($header)<=4096?json_decode(rawurldecode($header),true,4):null;
                    if (!is_array($acting)||!isset($acting['prompt'],$acting['direction']))throw new Failure('演出を読み取れません',422);
                    $options+=array_intersect_key($acting,['prompt'=>true,'direction'=>true,'eyeContact'=>true]);
                }
                if (isset($_SERVER['HTTP_X_VRM_FACE'])) {
                    $face=$_SERVER['HTTP_X_VRM_FACE'];
                    $options['face']=strlen($face)<=6144?json_decode($face,true,3):null;
                }
                $s=$service->change($key,$rev,$action,$options,fopen('php://input','rb'));
            } else {
                $options=json_decode(file_get_contents('php://input',false,null,0,12289),true,8,JSON_THROW_ON_ERROR);
                if (!is_array($options))throw new Failure('設定を確認してください');
                $s=$service->change($key,$rev,$action,$options);
            }
        } else throw new Failure('未対応の操作です',405);
        \respond($s+['visible'=>$service->visible($key)]);
    }
}
