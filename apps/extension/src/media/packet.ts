import { assertBoundedJsonValue } from '@webmaster/contracts';
import { sanitizeAtomicTree, normalizeTree, withFreshLocalStyleIds, type AtomicElement } from '../native/atomic-subset';

export type MediaTree = Omit<AtomicElement, 'widgetType' | 'elements'> & { widgetType?: string; elements: MediaTree[] };
export interface MediaSelection { tree: MediaTree; imageElementId: string; attachmentId: number; elementCount: number; omitted: string[] }
const exact = (v: any, keys: string[]) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
export function imageValue(id: number) { if (!Number.isSafeInteger(id) || id < 1) throw new Error('attachment-id'); return { $$type: 'image', value: { src: { $$type: 'image-src', value: { id: { $$type: 'image-attachment-id', value: id }, url: null } }, size: { $$type: 'string', value: 'full' } } }; }
function imageId(v: any): number | null {
 if (!exact(v,['$$type','value']) || v.$$type!=='image' || !exact(v.value,['src','size'])) return null;
 const {src,size}=v.value;
 if (!exact(src,['$$type','value']) || src.$$type!=='image-src' || !exact(src.value,['id','url']) || src.value.url!==null || !exact(src.value.id,['$$type','value']) || src.value.id.$$type!=='image-attachment-id') return null;
 if (!exact(size,['$$type','value']) || size.$$type!=='string' || size.value!=='full') return null;
 return Number.isSafeInteger(src.value.id.value) && src.value.id.value>0 ? src.value.id.value : null;
}
/** Image nodes are projected to an inert paragraph only while reusing the existing strict validator.
 * No projected node is inserted. The validated image prop is restored, keyed by its unique element ID.
 * All other settings/element fields remain in the projection and therefore still fail closed. */
export function sanitizeMediaTree(raw: unknown): MediaSelection | null {
 try {
  assertBoundedJsonValue(raw,{maxBytes:65536,maxNodes:4000,maxDepth:40});
  const copy=structuredClone(raw) as any; let found: {id:string;attachmentId:number}|null=null; let n=0;
  const walk=(e:any,depth:number) => {
   if (++n>40 || depth>6 || !e || typeof e!=='object' || !Array.isArray(e.elements??[])) throw 0;
   if(e.elType==='widget' && e.widgetType==='e-image') {
    if(found || !e.settings || typeof e.id!=='string') throw 0;
    if(Object.keys(e.settings).some(k=>!['classes','image','link','_element_id'].includes(k)))throw 0;
    if(Object.hasOwn(e.settings,'link')){const l=e.settings.link;if(!exact(l,['$$type','value'])||l.$$type!=='link'||!exact(l.value,['isTargetBlank'])||l.value.isTargetBlank!==null)throw 0;delete e.settings.link;}
    const id=imageId(e.settings.image); if(id===null) throw 0;
    found={id:e.id,attachmentId:id};e.widgetType='e-paragraph';e.settings={...e.settings,paragraph:{$$type:'escaped-html',value:'WebMaster media placeholder'}};delete e.settings.image;
   }
   for(const c of e.elements??[])walk(c,depth+1);
  };walk(copy,1);
  if(!found)return null;
  const clean=sanitizeAtomicTree(copy);if(!clean.ok)return null;
  const f=found as {id:string;attachmentId:number};
  const restore=(e:any):MediaTree=>({...e,...(e.id===f.id?{widgetType:'e-image',settings:{...e.settings,paragraph:undefined,image:imageValue(f.attachmentId)}}:{}),elements:e.elements.map(restore)});
  const tree=restore(clean.tree);const finish=(e:any)=>{if(e.id===f.id)delete e.settings.paragraph;e.elements.forEach(finish);};finish(tree);
  return {tree,imageElementId:f.id,attachmentId:f.attachmentId,elementCount:clean.elementCount,omitted:clean.omitted};
 }catch{return null;}
}
export function projectMedia(tree:MediaTree):AtomicElement {
 const walk=(e:MediaTree):any=>{const settings={...e.settings};if(e.widgetType==='e-image'){delete settings.image;settings.paragraph={$$type:'escaped-html',value:'WebMaster media placeholder'};}
 return {...e,widgetType:e.widgetType==='e-image'?'e-paragraph':e.widgetType,settings,elements:e.elements.map(walk)};};return walk(tree);
}
export function rewriteMedia(tree:MediaTree,attachmentId:number):MediaTree {
 const walk=(e:MediaTree):MediaTree=>({...e,settings:e.widgetType==='e-image'?{...e.settings,image:imageValue(attachmentId)}:{...e.settings},elements:e.elements.map(walk)});return walk(tree);
}
export function freshMediaStyles(tree:MediaTree,random:(n:number)=>string):MediaTree {
 const old=sanitizeMediaTree(tree);if(!old)throw new Error('media-tree');
 let draws=0;
 const guardedRandom=(n:number)=>{if(++draws>512)throw new Error('style-random');const value=random(n);if(!new RegExp(`^[a-f0-9]{${n}}$`).test(value))throw new Error('style-random');return value;};
 const p=withFreshLocalStyleIds(projectMedia(tree),guardedRandom);
 const walk=(e:AtomicElement):MediaTree=>({...e,...(e.id===old.imageElementId?{widgetType:'e-image',settings:{...e.settings,image:imageValue(old.attachmentId)}}:{}),elements:e.elements.map(walk)});
 const out=walk(p);const finish=(e:any)=>{if(e.widgetType==='e-image')delete e.settings.paragraph;e.elements.forEach(finish);};finish(out);const checked=sanitizeMediaTree(out);if(!checked)throw new Error('style-collision');return checked.tree;
}
export function mediaShape(tree:MediaTree):string{return normalizeTree(projectMedia(tree));}
