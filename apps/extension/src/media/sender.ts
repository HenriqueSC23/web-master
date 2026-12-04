import { checkEditorPage } from '../editor-page';
import type { NativeSender } from '../native/sender';
/** Own media pages only; coordinator records ownership before enabling their IDs. */
export const MEDIA_POSTS:Readonly<Record<string,readonly number[]>>={'8086':[52], '8087':[111]};
export function mediaSender(s:NativeSender,extensionId:string):{tabId:number;documentId:string;origin:string;postId:number}|null {
 if(s.id!==extensionId || !Number.isInteger(s.tab?.id) || s.tab!.id!<0 || s.frameId!==0 || typeof s.documentId!=='string' || !/^[A-Za-z0-9]{8,128}$/.test(s.documentId) || typeof s.url!=='string')return null;
 if(/[\\%#]/.test(s.url))return null;
 const p=checkEditorPage(s.url,true);if(!p.ok)return null;const u=new URL(s.url);
 if(u.pathname!=='/wp-admin/post.php'||[...u.searchParams.keys()].some(k=>k!=='post'&&k!=='action'))return null;
 if(!['http://127.0.0.1:8086','http://127.0.0.1:8087'].includes(u.origin) || s.origin!==u.origin || !MEDIA_POSTS[u.port]?.includes(p.postId))return null;
 return {tabId:s.tab!.id!,documentId:s.documentId,origin:u.origin,postId:p.postId};
}
