import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { ConnectionError, connectionPath, protect, unprotect, saveProtected, saveConnection, readConnection, reasonOf, validateEndpoint, request } from './connection.mjs';

const SYSTEM_NAMES = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };
const REAUTHORIZE = new Set(['100X_NOT_CONNECTED','100X_AUTH_FAILED','100X_INVALID_TOKEN','100X_INVALID_CONFIG','100X_CREDENTIAL_UNREADABLE','100X_INVALID_URL']);
export function fitUnits(text,max) { let out=''; for(const char of String(text)) { if(out.length+char.length>max) break; out+=char; } return out; }

export function openInBrowser(url,platform=process.platform) {
  const opener=platform==='win32'?['rundll32.exe',['url.dll,FileProtocolHandler',url]]:platform==='darwin'?['/usr/bin/open',[url]]:null;
  if(!opener) return false;
  return new Promise(resolve=>{ execFile(opener[0],opener[1],{windowsHide:true,timeout:5000},error=>resolve(!error)); });
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export class DeviceConnection {
  constructor(env=process.env, dependencies={}) {
    this.env=env; this.fetch=dependencies.fetch || fetch; this.save=dependencies.save || saveConnection;
    this.protection=dependencies.protection || {}; this.host=String(dependencies.host || 'MCP'); this.open=dependencies.open || (()=>false);
    this.pending=null; this.flight=null; this.loaded=false; this.timer=null; this.state=null; this.lastPoll=0;
  }
  deviceName() { const system=' · '+(SYSTEM_NAMES[this.platform] || this.platform); return fitUnits(this.env.HUNDREDX_HOST || this.host,64-system.length)+system; }
  get platform() { return this.protection.platform || process.platform; }
  pendingPath() { return connectionPath(this.env,this.platform)+'.pending'; }
  async call(url,path,{body,token}={}) {
    const base=new URL(validateEndpoint(url));
    const endpoint=new URL('/api/mcp/'+path,base);
    let response;
    try { response=await this.fetch(endpoint,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})}); }
    catch(error) { throw new ConnectionError('100X_NETWORK','暂时未能连接，恢复网络后可重试。',reasonOf(error)); }
    let value; try { value=await response.json(); } catch(error) { throw new ConnectionError('100X_PROTOCOL_ERROR','100x 服务响应无效。','HTTP '+response.status+'，'+reasonOf(error)); }
    if(!response.ok) throw new ConnectionError(value.code || (response.status===401?'100X_AUTH_FAILED':'100X_SERVICE_UNAVAILABLE'), response.status===401?'授权已失效，请重新连接。':'100x 暂不可用，请稍后重试。','HTTP '+response.status);
    return value;
  }
  async load() {
    if(this.loaded) return; this.loaded=true;
    try { const record=JSON.parse(await readFile(this.pendingPath(),'utf8')); const data=JSON.parse(await unprotect(record.cipher,this.protection)); if(data && data.deviceCode && new Date(data.expires_at).getTime()>Date.now()) { validateEndpoint(data.url); this.pending=data; this.lastPoll=Date.now(); } }
    catch(error) { if(error.code!=='ENOENT') this.state={status:'unavailable',message:'上次连接未恢复，请重新连接。'}; }
  }
  async persist() {
    const path=this.pendingPath();
    await saveProtected(path,{cipher:await protect(JSON.stringify(this.pending || {}),{...this.protection,platform:this.platform,env:this.env,path,scope:'pending'})},this.protection);
  }
  async connect() {
    await this.load();
    if(this.flight) return this.flight;
    this.flight=(async()=>{
      await this.advancing?.catch(()=>{});
      if(this.pending && Date.parse(this.pending.expires_at)>Date.now()) { this.schedule(); return await this.opened(); }
      this.pending=null; this.state=null;
      try { const current=await this.status(); if(current.status==='connected') return current; } catch(error) { if(!REAUTHORIZE.has(error.code)) throw error; }
      const url=validateEndpoint(this.env.HUNDREDX_URL || 'https://100xspeed.app/api/mcp');
      const deviceCode=randomBytes(32).toString('hex');
      const result=await this.call(url,'device',{body:{device_code:deviceCode,device_name:this.deviceName()}});
      const verification=new URL(result.verification_uri);
      const local=['127.0.0.1','localhost','[::1]'].includes(new URL(url).hostname);
      if(!['http:','https:'].includes(verification.protocol) || (!local && verification.origin!==new URL(url).origin) || (local && !['127.0.0.1','localhost','[::1]'].includes(verification.hostname))) throw new ConnectionError('100X_PROTOCOL_ERROR','授权页面地址无效。');
      this.pending={url,deviceCode,user_code:result.user_code,verification_uri:verification.href,expires_at:result.expires_at}; this.lastPoll=Date.now();
      await this.persist(); this.state={status:'waiting'}; this.schedule(); return await this.opened();
    })().finally(()=>this.flight=null);
    return this.flight;
  }
  schedule() {
    if(this.timer || !this.pending) return;
    const interval=this.delay || 3100, due=this.lastPoll ? this.lastPoll+interval-Date.now() : interval;
    this.timer=setTimeout(()=>{ this.timer=null; if(this.lastPoll+interval>Date.now()) return this.schedule(); void this.advance().catch(()=>{}); },Math.max(0,due)); this.timer.unref();
  }
  async opened() {
    const state=this.publicState();
    let opened=false; try { opened=await this.open(state.verification_uri,this.platform)===true; } catch {}
    return {...state,browser_opened:opened};
  }
  publicState() {
    return {...(this.state || {status:'waiting'}),...(this.pending?{user_code:this.pending.user_code,verification_uri:this.pending.verification_uri,expires_at:this.pending.expires_at,poll_after_ms:3100}:{})};
  }
  async advance() {
    if(this.advancing) return this.advancing;
    this.advancing=(async()=>{
      const p=this.pending;
      try {
        if(!p) return;
        this.lastPoll=Date.now();
        if(Date.parse(p.expires_at)<Date.now()) { this.state={status:'expired',message:'连接已过期，请重新连接。'}; this.pending=null; await this.persist(); return; }
        if(!p.token) {
          const result=await this.call(p.url,'token',{body:{device_code:p.deviceCode}});
          if(result.status==='denied') { this.state={status:'denied',message:'本次授权已取消。'}; this.pending=null; await this.persist(); return; }
          if(result.status==='pending') { this.state={status:'waiting'}; return; }
          if(result.status==='connected') {
            const saved=await readConnection(this.env,this.protection); await this.call(saved.url,'connection',{token:saved.token});
            this.state={status:'connected'}; this.pending=null; await this.persist(); return;
          }
          if(result.status!=='approved' || typeof result.access_token!=='string') throw new ConnectionError('100X_PROTOCOL_ERROR','授权响应无效。');
          p.token=result.access_token; await this.persist();
        }
        this.state={status:'saving'};
        await this.save({url:p.url,token:p.token},this.env,this.protection);
        await this.call(p.url,'ack',{body:{saved:true},token:p.token});
        this.state={status:'connected'}; this.pending=null; await this.persist();
      } catch(error) {
        if(!this.pending && ['expired','denied','connected'].includes(this.state?.status)) return;
        const code=error.code || '100X_SAVE_FAILED';
        if(['expired_token','access_denied','100X_AUTH_FAILED'].includes(code)) { this.pending=null; this.state={status:'expired',message:'授权已失效，请重新连接。'}; await this.persist(); }
        else if(code==='slow_down') this.delay=Math.min(15000,(this.delay || 3100)+3000);
        else this.state={status:['100X_SAVE_FAILED','100X_LOCAL_BLOCKED'].includes(code)?'save_error':'offline',message:error instanceof ConnectionError?error.message:'本机保存未完成，请重试（原因：'+reasonOf(error)+'）。'};
      } finally { if(p) this.lastPoll=Date.now(); this.schedule(); }
    })().finally(()=>this.advancing=null);
    return this.advancing;
  }
  async waitForDecision(deadline) {
    while(this.pending && Date.now()<deadline) {
      const due=this.lastPoll+(this.delay || 3100)-Date.now();
      if(due>0) { await sleep(Math.min(due,250,deadline-Date.now())); continue; }
      await this.advance();
    }
  }
  async status({wait=0}={}) {
    await this.load();
    if(this.pending && wait>0) {
      await Promise.race([this.waitForDecision(Date.now()+wait),sleep(wait)]);
      if(!this.pending && this.state?.status==='connected') return this.publicState();
    }
    if(this.pending) { this.schedule(); return this.publicState(); }
    if(['denied','expired'].includes(this.state?.status)) return this.publicState();
    const saved=await readConnection(this.env,this.protection);
    if(new URL(saved.url).pathname==='/mcp') { await request(saved,{jsonrpc:'2.0',id:'connection-check',method:'tools/call',params:{name:'100x_get_balance',arguments:{}}}); return {status:'connected',configured:true,connection_checked:true}; }
    const result=await this.call(saved.url,'connection',{token:saved.token});
    return {...result,configured:true,connection_checked:true};
  }
}
