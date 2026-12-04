import {afterEach,describe,it,expect,vi} from 'vitest';
import {asSerialized,createFakeEditor} from '../test/fake-editor';
import {captureMediaInPage,uploadMediaInPage} from './page-functions';
const g=globalThis as any;
afterEach(()=>{vi.useRealTimers();delete g.window;delete g.document;});
function context(mode:'success'|'delay'|'never'|'throw'='success'){
 const fake=createFakeEditor({postId:111});const events:string[]=[];let opts:any;
 const values:any={id:112,url:'http://127.0.0.1:8087/wp-content/uploads/2026/12/test.png',mime:'image/png',width:32,height:32,alt:''};
 const attachment={get:(k:string)=>values[k],save:async(v:any)=>{events.push('save');Object.assign(values,v);},fetch:async()=>{events.push('fetch');}};
 class Uploader{static queue={models:[]};supported=true;uploader:any;constructor(options:any){opts=options;events.push('construct');const nativeOptions={resize:{enabled:true},url:options.plupload.url};this.uploader={setOption:(k:string,v:any)=>{(nativeOptions as any)[k]=v;},getOption:(k:string)=>(nativeOptions as any)[k],addFile:()=>{events.push('add');if(mode==='throw')throw Error();if(mode==='success'||mode==='delay')options.success(attachment);},stop:()=>events.push('stop'),destroy:()=>events.push('destroy')};if(mode!=='never')setTimeout(()=>options.init.call(this),mode==='delay'?100:0);}}
 fake.win.wp={Uploader,ajax:{settings:{url:'/wp-admin/admin-ajax.php'}},media:{attachment:()=>attachment}};fake.win.File=File;
 const node=()=>({hidden:false,appendChild(){},remove(){events.push('remove');}});g.document={createElement:node,body:{appendChild(){}}};g.window=fake.win;
 return{fake,events,attachment,get options(){return opts;}};
}
const args=()=>({postId:111,base64:'AQIDBA==',name:'webmaster-media-'+ 'a'.repeat(16)+'-'+ 'b'.repeat(8)+'.png',alt:'Local image',target:{kind:'document'} as const});
const upload=asSerialized(uploadMediaInPage);
describe('media MAIN isolated functions (not browser proof)',()=>{
 it('remains serializable and has no generic executor/network or privileged output',()=>{for(const f of[captureMediaInPage,uploadMediaInPage]){expect(()=>asSerialized(f)).not.toThrow();for(const bad of['eval(','new Function','import(','w.fetch(','XMLHttpRequest','toJSON()','cookie','localStorage','chrome.','browser.'])expect(f.toString()).not.toContain(bad);}});
 it('waits for native init before addFile, keeps fixed upload endpoint, saves alt then reads selected fields only',async()=>{vi.useFakeTimers();const c=context('delay');const pending=upload(args());expect(c.events).toEqual(['construct']);await vi.advanceTimersByTimeAsync(101);const out=await pending;expect(c.events).toEqual(['construct','add','save','fetch','stop','destroy','remove']);expect(c.options.plupload.url).toBe('http://127.0.0.1:8087/wp-admin/async-upload.php');expect(c.options.params).toEqual({post_id:111});expect(out).toEqual({ok:true,postId:111,attachment:{id:112,url:'http://127.0.0.1:8087/wp-content/uploads/2026/12/test.png',mime:'image/png',width:32,height:32,alt:'Local image'}});});
 it('refuses missing explicit container before constructing any uploader',async()=>{const c=context();expect(await upload({...args(),target:{kind:'container',id:'gone'}})).toMatchObject({ok:false,code:'target',started:false});expect(c.events).toEqual([]);});
 it('does not add a file if navigation occurs before delayed native init',async()=>{vi.useFakeTimers();const c=context('delay');const p=upload(args());c.fake.switchDocument();await vi.advanceTimersByTimeAsync(101);expect(await p).toMatchObject({ok:false,started:false});expect(c.events).not.toContain('add');});
 it('times out before init without scheduling a late upload',async()=>{vi.useFakeTimers();const c=context('never');const p=upload(args());await vi.advanceTimersByTimeAsync(20001);expect(await p).toMatchObject({ok:false,started:false});c.options.init.call({uploader:{addFile:()=>c.events.push('late')}});await vi.runAllTimersAsync();expect(c.events).not.toContain('late');});
 it('treats failed addFile as uncertain and never retries/deletes media',async()=>{vi.useFakeTimers();const c=context('throw');const p=upload(args());await vi.runAllTimersAsync();expect(await p).toEqual({ok:false,code:'uncertain',started:true});expect(c.events.filter(e=>e==='add')).toHaveLength(1);});
 it('blocks external attachment metadata endpoint before upload',async()=>{const c=context();c.fake.win.wp.ajax.settings.url='https://example.com/steal';expect(await upload(args())).toEqual({ok:false,code:'unsupported',started:false});expect(c.events).toEqual([]);});
 it('does not upload with a native queue already active or unowned page',async()=>{const c=context();c.fake.win.wp.Uploader.queue.models=[{get:()=>true}];expect(await upload(args())).toEqual({ok:false,code:'busy',started:false});c.fake.win.location.href='http://127.0.0.1:8087/wp-admin/post.php?post=25&action=elementor';expect(await upload({...args(),postId:25})).toEqual({ok:false,code:'rejected',started:false});expect(c.events).toEqual([]);});
});
