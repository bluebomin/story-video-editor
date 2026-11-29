// Inline the visible layout for transitions and SVG video overlays. Scroll offsets
// are DOM state, so freeze them into child transforms before serializing/cloning.
export function cloneVisual(node){
  if(node.nodeType!==1)return node.cloneNode();
  const copy=node.cloneNode(false),style=getComputedStyle(node);
  copy.removeAttribute('id');
  for(const key of style)copy.style.setProperty(key,style.getPropertyValue(key));
  for(const child of node.childNodes){
    const cloned=cloneVisual(child);
    if((node.scrollTop||node.scrollLeft)&&cloned.nodeType===1){
      const transform=cloned.style.transform;
      cloned.style.transform=`translate(${-node.scrollLeft}px,${-node.scrollTop}px) ${transform==='none'?'':transform}`;
    }
    copy.append(cloned);
  }
  return copy;
}
