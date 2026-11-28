// Uncompressed UTF-8 ZIP, readable by Python zipfile and ordinary ZIP tools.
const enc = new TextEncoder();
const table = Array.from({length:256},(_,n) => {
  for(let k=0;k<8;k++) n = n&1 ? 0xedb88320^(n>>>1) : n>>>1;
  return n>>>0;
});
function crc(bytes) {
  let c=0xffffffff;
  for(const b of bytes) c=table[(c^b)&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
export async function packBundle(entries) {
  const local=[], central=[]; let offset=0, centralSize=0;
  for(const [name,blob] of entries) {
    const bytes=new Uint8Array(await blob.arrayBuffer()), path=enc.encode(name);
    const header=new Uint8Array(30+path.length), h=new DataView(header.buffer);
    h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(6,0x800,true);
    h.setUint32(14,crc(bytes),true); h.setUint32(18,bytes.length,true); h.setUint32(22,bytes.length,true);
    h.setUint16(26,path.length,true); header.set(path,30);
    const directory=new Uint8Array(46+path.length), d=new DataView(directory.buffer);
    d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);
    d.setUint32(16,crc(bytes),true);d.setUint32(20,bytes.length,true);d.setUint32(24,bytes.length,true);
    d.setUint16(28,path.length,true);d.setUint32(42,offset,true);directory.set(path,46);
    local.push(header,bytes); central.push(directory);offset+=header.length+bytes.length;centralSize+=directory.length;
  }
  const end=new Uint8Array(22), e=new DataView(end.buffer);
  e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);
  e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:'application/zip'});
}
export async function unpackBundle(blob) {
  const bytes=new Uint8Array(await blob.arrayBuffer()), view=new DataView(bytes.buffer), result=new Map();
  let offset=0;
  while(offset+30<=bytes.length && view.getUint32(offset,true)===0x04034b50) {
    if (view.getUint16(offset+8,true)!==0 || view.getUint16(offset+6,true)&8) throw new Error('이 편집기의 프로젝트 ZIP만 불러올 수 있습니다.');
    const size=view.getUint32(offset+18,true), n=view.getUint16(offset+26,true), extra=view.getUint16(offset+28,true);
    const start=offset+30+n+extra, name=new TextDecoder().decode(bytes.slice(offset+30,offset+30+n));
    if(start+size>bytes.length || result.has(name)) throw new Error('손상된 프로젝트 ZIP');
    const data=bytes.slice(start,start+size);
    if(crc(data)!==view.getUint32(offset+14,true)) throw new Error('프로젝트 파일 검증 실패');
    result.set(name,new Blob([data]));offset=start+size;
  }
  if(!result.has('editor.json')) throw new Error('editor.json을 찾지 못했습니다.');
  return result;
}
