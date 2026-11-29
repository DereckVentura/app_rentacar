export function jpegDimensions(data:Uint8Array) {
  if(data[0]!==255||data[1]!==216)return null;
  for(let i=2;i+8<data.length;){
    if(data[i++]!==255)return null;
    while(data[i]===255)i++;
    const marker=data[i++];
    if(marker===0xda||marker===0xd9)return null;
    const length=(data[i]<<8)|data[i+1];
    if(length<2||i+length>data.length)return null;
    if([0xc0,0xc1,0xc2].includes(marker)&&length>=8)
      return {width:(data[i+5]<<8)|data[i+6],height:(data[i+3]<<8)|data[i+4]};
    i+=length;
  }
  return null;
}

export function normalizedPhotoDimensions(data:Uint8Array) {
 if(data.length>=33&&[137,80,78,71,13,10,26,10].every((byte,index)=>byte===data[index])
   &&new TextDecoder().decode(data.subarray(12,16))==='IHDR'){
   const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
   if(view.getUint32(8)===13)return {width:view.getUint32(16),height:view.getUint32(20)};
 }
 return jpegDimensions(data);
}
