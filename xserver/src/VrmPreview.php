<?php
declare(strict_types=1);
namespace Chronicle;

/** Display-only package. Never assemble a VRM or expose the source-file URL to a reader. */
final class VrmPreview {
    private const FRAME=1048576;
    private const SPKI='3059301306072a8648ce3d020106082a8648ce3d03010703420004';

    // Use an independent ephemeral key on each side for each rendering.
    public static function exchange(string $client):array {
        if(strlen($client)!==91 || !str_starts_with($client,hex2bin(self::SPKI)))throw new Failure('表示用の鍵が無効です',400);
        $peer=@openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\n".chunk_split(base64_encode($client),64,"\n")."-----END PUBLIC KEY-----\n");
        if(!$peer)throw new Failure('表示用の鍵が無効です',400);
        $own=openssl_pkey_new(['private_key_type'=>OPENSSL_KEYTYPE_EC,'curve_name'=>'prime256v1']);
        if(!$own)throw new Failure('3D表示を準備できません',503);
        $pub=base64_decode(preg_replace('/-----.*?-----|\s/','',openssl_pkey_get_details($own)['key']),true);
        $shared=openssl_pkey_derive($peer,$own,32);
        if(!$shared||strlen($shared)!==32||strlen($pub)!==91)throw new Failure('3D表示を準備できません',503);
        return [$pub,hash_hkdf('sha256',$shared,32,'BNT preview 1',$client.$pub)];
    }

    // Only omit a dedicated trailing thumbnail. Shared textures and all drawing metadata stay intact.
    private static function omitCover(object $doc):void {
        $meta=$doc->extensions->VRMC_vrm->meta??null;
        if(!isset($meta->thumbnailImage))return;
        $i=$meta->thumbnailImage;
        unset($meta->thumbnailImage);
        if(!is_int($i)||$i!==array_key_last($doc->images??[]))return;
        $v=$doc->images[$i]->bufferView??null;
        if(!is_int($v)||!isset($doc->bufferViews[$v]))return;
        foreach($doc->textures??[] as $texture){
            if(($texture->source??null)===$i||!empty($texture->extensions))return;
        }
        foreach($doc->images as $n=>$image)if($n!==$i&&($image->bufferView??null)===$v)return;
        foreach($doc->accessors??[] as $a){
            if(($a->bufferView??null)===$v||($a->sparse->indices->bufferView??null)===$v||($a->sparse->values->bufferView??null)===$v)return;
        }
        foreach($doc->extensionsUsed??[] as $ext)if(!in_array($ext,[
            'KHR_materials_clearcoat','KHR_materials_unlit','KHR_materials_emissive_strength',
            'KHR_texture_transform','VRMC_materials_mtoon','VRMC_vrm','VRMC_springBone',
            'VRMC_node_constraint','VRMC_materials_hdr_emissiveMultiplier'
        ],true))return;
        array_pop($doc->images);
        array_splice($doc->bufferViews,$v,1);
        foreach($doc->images as $image)if($image->bufferView>$v)--$image->bufferView;
        foreach($doc->accessors??[] as $a){
            foreach([$a,$a->sparse->indices??null,$a->sparse->values??null] as $ref){
                if(($ref->bufferView??-1)>$v)--$ref->bufferView;
            }
        }
        if(!$doc->images)unset($doc->images);
    }

    /** Keep each byte range intact, including overlapping views, with the same alignment. */
    public static function layout(string $file):array {
        $h=fopen($file,'rb');
        if(!$h)throw new Failure('3Dデータがありません',404);
        try{
            $header=unpack('a4magic/Vversion/Vsize/Vlength/a4type',fread($h,20));
            $len=$header['length'];
            if($header['magic']!=='glTF'||$header['version']!==2||$header['type']!=='JSON'
                ||$header['size']!==filesize($file)||$len<4||$len>8388608)throw new Failure('3Dデータが不正です',422);
            $doc=json_decode(fread($h,$len),false,96,JSON_THROW_ON_ERROR);
            $bin=unpack('Vlength/a4type',fread($h,8));
            if($bin['type']!=="BIN\0"||$len+28+$bin['length']!==$header['size']||count($doc->buffers)!==1
                ||isset($doc->buffers[0]->uri))throw new Failure('3Dデータが不正です',422);
        }finally{fclose($h);}
        unset($doc->asset->generator);
        self::omitCover($doc);
        // Some extensions address the base buffer directly. Preserve their offsets.
        if(in_array('EXT_meshopt_compression',$doc->extensionsUsed??[],true)){
            $ranges=[[0,$doc->buffers[0]->byteLength,0]];
        }else{
            $views=$doc->bufferViews;
            usort($views,static fn($a,$b)=>($a->byteOffset??0)<=>($b->byteOffset??0));
            $groups=[];
            foreach($views as $v){
                $off=$v->byteOffset??0;$end=$off+$v->byteLength;
                if($v->buffer!==0||$off<0||$end>$bin['length']||$end<=$off)throw new Failure('3Dデータの範囲が不正です',422);
                $j=count($groups)-1;
                if($j<0||$off>=$groups[$j][1])$groups[]=[$off,$end,[$v]];
                else{$groups[$j][1]=max($end,$groups[$j][1]);$groups[$j][2][]=$v;}
            }
            $ranges=[];$size=0;
            foreach(array_reverse($groups) as [$start,$end,$members]){
                $pad=($start-$size)&3;
                foreach($members as $view)$view->byteOffset=($view->byteOffset??0)-$start+$size+$pad;
                $ranges[]=[$start,$end-$start,$pad];
                $size+=$end-$start+$pad;
            }
            $doc->buffers[0]->byteLength=$size;
        }
        // Use round-trip float precision. Material factors and bone transforms must not be quantized.
        if(ini_get('serialize_precision')!=='-1')ini_set('serialize_precision','-1');
        $scene=json_encode($doc,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
        $size=$doc->buffers[0]->byteLength;
        if(strlen($scene)>16777216||$size<1||$size>68*1048576)throw new Failure('3Dデータのサイズが不正です',422);
        return [$scene,$ranges,$len+28,$size];
    }

    private static function seal(string $data,string $key,string $head,int $index):string {
        $iv=pack('NNN',0,0,$index);
        $cipher=openssl_encrypt($data,'aes-256-gcm',$key,OPENSSL_RAW_DATA,$iv,$tag,$head.pack('N',$index),16);
        if($cipher===false||strlen($tag)!==16)throw new Failure('3D表示を準備できません',503);
        return $cipher.$tag;
    }

    public static function frames(string $file,array $layout,array $exchange):\Generator {
        [$scene,$ranges,$base,$size]=$layout;
        [$pub,$key]=$exchange;
        $head='BTP1'.$pub.pack('NN',strlen($scene),$size);
        yield $head.self::seal($scene,$key,$head,0);
        $h=fopen($file,'rb');$pending='';$index=1;
        try{
            foreach($ranges as [$off,$n,$pad]){
                if(fseek($h,$base+$off)!==0)throw new Failure('3Dデータを読み込めません',503);
                $pending.=str_repeat("\0",$pad);
                while($n>0){
                    $take=min($n,self::FRAME);
                    $chunk=fread($h,$take);
                    if(strlen($chunk)!==$take)throw new Failure('3Dデータを読み込めません',503);
                    $pending.=$chunk;$n-=$take;
                    while(strlen($pending)>=self::FRAME){
                        yield self::seal(substr($pending,0,self::FRAME),$key,$head,$index++);
                        $pending=substr($pending,self::FRAME);
                    }
                }
            }
            if($pending!=='')yield self::seal($pending,$key,$head,$index);
        }finally{fclose($h);}
    }

    public static function send(string $file,string $origin):never {
        if(($_SERVER['HTTP_ORIGIN']??'')!==$origin||($_SERVER['HTTP_SEC_FETCH_SITE']??'same-origin')!=='same-origin')
            throw new Failure('サイト内で3D表示を開いてください',403);
        if(($_SERVER['CONTENT_TYPE']??'')!=='application/octet-stream')throw new Failure('表示要求が不正です',400);
        $exchange=self::exchange(file_get_contents('php://input',false,null,0,92));
        Media::prepareUpload();
        $layout=self::layout($file);
        $total=103+strlen($layout[0])+$layout[3]+16*(1+(int)ceil($layout[3]/self::FRAME));
        header('Content-Type: application/octet-stream');
        header('Cross-Origin-Resource-Policy: same-origin');
        header('Cache-Control: private, no-store, no-transform');
        header('Content-Length: '.$total);
        foreach(self::frames($file,$layout,$exchange) as $frame){
            echo $frame;
            if(connection_aborted())break;
        }
        exit;
    }
}
