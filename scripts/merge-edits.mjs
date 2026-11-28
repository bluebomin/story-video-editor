// Apply only changes made in the incoming draft; keep newer artwork and inserted scenes.
export function mergeIncoming(base,incoming,current){
  if(JSON.stringify(base)===JSON.stringify(incoming))return structuredClone(current);
  if(Array.isArray(base)&&Array.isArray(incoming)&&Array.isArray(current)&&base.length===incoming.length&&base.length===current.length)
    return incoming.map((v,i)=>mergeIncoming(base[i],v,current[i]));
  if(base&&incoming&&current&&[base,incoming,current].every(v=>typeof v==='object'&&!Array.isArray(v))){
    const result={};
    for(const key of new Set([...Object.keys(current),...Object.keys(base),...Object.keys(incoming)])){
      const value=mergeIncoming(base[key],incoming[key],current[key]);
      if(value!==undefined)result[key]=value;
    }
    return result;
  }
  return structuredClone(incoming);
}
