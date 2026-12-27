'use strict';
{
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg=d=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const CHECK=svg('M5 12.500l4.500 4.500L19 7.500');
const PEN=svg('M5 19l1-4L16 5l3 3L9 18zM14 7l3 3'),X=svg('M6 6l12 12M18 6L6 18'),PLUS=svg('M12 5v14M5 12h14'),MINUS=svg('M5 12h14');
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);

/* ---------- dates (always local) ---------- */
const key=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const day=k=>{const[y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)};
const shift=(k,n)=>{const d=day(k);d.setDate(d.getDate()+n);return key(d)};
const say=(k,o)=>day(k).toLocaleDateString('en-GB',o);
const LONG={weekday:'long',day:'numeric',month:'long',year:'numeric'},SHORT={...LONG,weekday:'short'};
const monthName=m=>new Date(2024,m,1).toLocaleDateString('en-GB',{month:'long'});
const clock=t=>{if(!t)return'';const[h,m]=t.split(':').map(Number);return`${h%12||12}:${String(m).padStart(2,'0')} ${h<12?'am':'pm'}`};

const DEF={me:{}};                     // everyone starts blank; the welcome screen fills this in
const MOODS=[['5','Joyful','M14 27q8 9 16 0'],['4','Good','M15 28q7 5 14 0'],['3','Okay','M15 29h14'],['2','Low','M15 31q7-5 14 0'],['1','Rough','M14 32q8-9 16 0']];

/* ---------- store: server copy + unsent patches. A null patch means delete. ----------
   ids: me{name,words:{year:word},photo,started}, goal-x, habit-x, day-YYYY-MM-DD, todo-x, plan-x, money, cash-x, idea-x, pic-x, reset-YYYY-MM */
const server=new Map(),pend=new Map(),fly=new Map(),timers=new Map(),fails=new Map();
let col=null,ready=false,local=false;
let STASH='climb-unsent';const LOCAL='climb-local';
const ls={get(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}};
const merge=(a,b)=>{const o={...a};for(const k in b)o[k]=b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k])?merge(o[k]||{},b[k]):b[k];return o};
const lay=(base,p)=>p===undefined?base:p===null?undefined:merge(base||{},p);
const get=id=>lay(lay(server.get(id)??DEF[id],fly.get(id)),pend.get(id));
const ids=pre=>[...new Set([...server.keys(),...fly.keys(),...pend.keys()])].filter(i=>i.startsWith(pre));
const list=pre=>ids(pre).map(id=>({id,...get(id)})).filter(x=>x.t!==undefined);
const stash=()=>{const o={};for(const m of[fly,pend])for(const[id,p]of m)o[id]=p===null||!o[id]?p:merge(o[id],p);ls.set(STASH,o)};

function save(id,patch,wait=0){
  if(!ready)return;
  const old=pend.get(id);
  pend.set(id,patch===null?null:old?merge(old,patch):old===null?{...patch}:patch);
  if(!local)stash();
  clearTimeout(timers.get(id));
  timers.set(id,setTimeout(()=>flush(id),wait));
  status();render();
}
async function flush(id){
  clearTimeout(timers.get(id));timers.delete(id);
  if(!pend.has(id)||fly.has(id))return;
  const patch=pend.get(id);
  if(local){
    const v=get(id);pend.delete(id);
    v===undefined?server.delete(id):server.set(id,v);
    if(!ls.set(LOCAL,Object.fromEntries(server)))note('This browser is not letting the planner save. Anything you add now will be lost when you close it.');
    status();return;
  }
  const full=lay(server.get(id)??DEF[id],patch);
  fly.set(id,patch);pend.delete(id);
  let bad=null;
  try{
    const ref=col.doc(id);
    if(patch===null)await ref.delete();
    else if(server.has(id))try{await ref.update(patch)}catch(e){if(e?.code!=='invalid_argument')throw e;await ref.set(full)}
    else await ref.set(full);
  }catch(e){bad=e||{}}
  fly.delete(id);
  if(!bad){
    full===undefined?server.delete(id):server.set(id,full);
    fails.delete(id);if(!fails.size)note('');
  }else{
    // put the edit back underneath anything typed since, and try again later
    const later=pend.get(id);
    pend.set(id,later===undefined?patch:later===null||patch===null?later:merge(patch,later));
    const n=(fails.get(id)||0)+1;fails.set(id,n);
    note(bad.code==='unavailable'?'You seem to be offline. Your changes are kept on this device and will be saved when you’re back.':bad.code==='quota_exceeded'?'Your planner is full, so new entries can’t be saved. Remove some old plans or to-dos.':'Your latest changes aren’t saved yet. Keep this page open and it will keep trying.');
    if(n<30&&!timers.has(id))timers.set(id,setTimeout(()=>flush(id),Math.min(60000,1500*2**Math.min(n,6))));
  }
  stash();
  if(!bad&&pend.has(id)&&!timers.has(id))flush(id);
  status();render();
}
const flushAll=()=>{for(const id of[...pend.keys()])flush(id)};
addEventListener('pagehide',flushAll);
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushAll()});
addEventListener('online',flushAll);
const note=t=>{$('note').hidden=!t;$('note').textContent=t};
const status=()=>{$('saved').textContent=!ready?'':pend.size||fly.size?'Saving…':local?'Saved in this browser':'All changes saved'};
function open(){ready=true;$('main').inert=false;note('');status();render();if(isNew())welcome()}

/* ---------- the account: Supabase signs people in and its rules keep each planner private ---------- */
const CFG=window.CLIMB||{};
let sb=null,account=null;
const oops=e=>({code:e.message==='planner_full'?'quota_exceeded':e.code||(e.status>=400?'upstream_error':'unavailable')});
function online(uid){
  let writes=0,last=0;
  const put=async f=>{writes++;try{const{error}=await f();if(error)throw oops(error)}finally{writes++}};
  const write=(id,p)=>put(()=>sb.rpc('save_doc',{p_id:id,p_patch:p}));     // merges on the server, so two devices don't undo each other
  const bucket=()=>sb.storage.from('photos'),path=a=>`${uid}/${a}`;
  const all=async()=>{const out=[];for(;;){const{data,error}=await sb.from('docs').select('id,body').order('id').range(out.length,out.length+999);if(error)throw oops(error);out.push(...data);if(data.length<1000)return out}};
  return{
    docs:{
      doc:id=>({set:p=>write(id,p),update:p=>write(id,p),delete:()=>put(()=>sb.from('docs').delete().eq('id',id))}),
      onSnapshot(next){
        const pull=async()=>{const w=writes;last=Date.now();try{const rows=await all();if(w!==writes)return ready||pull();next(rows)}catch{if(!ready)setTimeout(pull,3000)}};
        pull();
        const again=()=>{if(ready&&!document.hidden&&Date.now()-last>30000)pull()};   // changes made on another device
        addEventListener('focus',again);document.addEventListener('visibilitychange',again);
      }},
    photos:{
      upload:async b=>{const id=crypto.randomUUID();const{error}=await bucket().upload(path(id),b,{contentType:b.type,cacheControl:'31536000'});if(error)throw{code:/row-level|policy/i.test(error.message)?'quota_or_state':'upstream_error'};return{id}},
      get:async a=>{const{data,error}=await bucket().download(path(a));if(error)throw oops(error);return data},
      delete:async a=>{await bucket().remove([path(a)])},
      clear:async()=>{for(;;){const{data,error}=await bucket().list(uid,{limit:100});if(error)throw oops(error);if(!data.length)return;const x=await bucket().remove(data.map(f=>path(f.name)));if(x.error||!x.data.length)throw{code:'upstream_error'}}}
    }};
}
function openCloud(user){
  account=user;STASH='climb-unsent-'+user.id;closeGate();
  $('main').inert=true;note('Opening your planner…');
  const slow=setTimeout(()=>note('Still connecting. Check your connection; your planner will open by itself.'),10000);
  const c=online(user.id);assets=c.photos;col=c.docs;$('feedback').hidden=false;
  col.onSnapshot(rows=>{
    const seen=new Set();
    for(const{id,body}of rows){seen.add(id);if(!fly.has(id))server.set(id,body)}
    for(const id of[...server.keys()])if(!seen.has(id)&&!fly.has(id))server.delete(id);
    if(ready)return render();
    clearTimeout(slow);
    for(const[id,p]of Object.entries(ls.get(STASH)||{}))pend.set(id,p);   // edits a closed tab never sent
    open();flushAll();seenToday();
  });
}
let seenOn='';
const seenToday=()=>{if(!account||seenOn===now)return;const k=now;sb.rpc('open_day',{p_day:k}).then(({error})=>{if(!error)seenOn=k})};
async function boot(){
  if(!CFG.url||!CFG.key||!window.supabase){       // no account service set up: keep everything in this browser
    local=true;for(const[k,v]of Object.entries(ls.get(LOCAL)||{}))server.set(k,v);
    return open();
  }
  $('main').inert=true;
  const hash=new URLSearchParams(location.hash.slice(1)),reset=hash.get('type')==='recovery',stale=hash.get('error_code');
  sb=supabase.createClient(CFG.url,CFG.key,{global:{fetch:(u,o={})=>fetch(u,{...o,keepalive:typeof o.body==='string'&&o.body.length<6e4})}});
  sb.auth.onAuthStateChange(e=>{if(e==='SIGNED_OUT'&&account)location.reload()});
  const{data}=await sb.auth.getSession().catch(()=>({data:{}}));
  if(stale){history.replaceState(null,'',location.pathname);return gate('forgot','That link has expired. Ask for a new one.')}
  if(data?.session)return reset?gate('newpass'):openCloud(data.session.user);
  if(!navigator.onLine){addEventListener('online',()=>location.reload());return note('You’re offline. Your planner will open when you’re back.')}
  gate(new URLSearchParams(location.search).has('invite')?'signup':'signin');
}

/* ---------- sign in, sign up, forgotten password ---------- */
const closeGate=()=>{document.body.classList.remove('gated');$('gate').hidden=true;$('gate').innerHTML=''};
const showGate=html=>{document.body.classList.add('gated');$('gate').hidden=false;$('gate').innerHTML=`<div class="brand"><h1>${esc(CFG.name||'Climb')}</h1><p>Your year, one step at a time.</p></div><div class="panel">${html}</div>`;scrollTo(0,0);$('gate').querySelector('input')?.focus({preventScroll:true})};
const SAYS={invalid_credentials:'That email and password don’t match. Check both and try again.',user_already_exists:'There’s already an account with that email. Sign in instead.',email_exists:'There’s already an account with that email. Sign in instead.',weak_password:'Choose a longer password, with at least 8 characters.',same_password:'Choose a password you haven’t used here before.',email_not_confirmed:'Open the link we emailed you first, then sign in.',email_address_invalid:'Check the email address.',email_address_not_authorized:'We can’t send emails yet. Message the person who invited you.',over_email_send_rate_limit:'Too many emails sent just now. Try again in an hour.',over_request_rate_limit:'Too many tries. Wait a few minutes and try again.'};
const GATES={
  signin:{h:'Sign in',go:'Sign in',alt:[['signup','Create an account'],['forgot','Forgot password?']]},
  signup:{h:'Create your planner',go:'Create account',alt:[['signin','I have an account']]},
  forgot:{h:'Reset your password',go:'Email me a link',alt:[['signin','Back to sign in']]},
  newpass:{h:'Choose a new password',go:'Save password',alt:[]}};
function gate(mode,say='',email=''){
  const g=GATES[mode],code=new URLSearchParams(location.search).get('invite')||'';
  showGate(`<form id="gateForm" novalidate><h2>${g.h}</h2>
  ${mode==='signup'?`<label class="f">Invite code<input id="g-code" type="text" value="${esc(code)}" autocomplete="off" autocapitalize="characters" maxlength="60"></label>`:''}
  ${mode==='newpass'?'':`<label class="f">Email<input id="g-email" type="email" value="${esc(email)}" autocomplete="email" maxlength="200"></label>`}
  ${mode==='forgot'?'':`<label class="f">${mode==='signin'?'Password':'Password (8 characters or more)'}<input id="g-pass" type="password" autocomplete="${mode==='signin'?'current':'new'}-password" maxlength="72"></label>`}
  ${mode==='signup'?'<label class="tick"><input type="checkbox" id="g-ok"><span>I’m 18 or over and I’ve read the <a href="privacy.html" target="_blank" rel="noopener">privacy notice</a></span></label>':''}
  <p class="err" id="gateErr" role="alert"${say?'':' hidden'}>${esc(say)}</p><p class="say" id="gateSay" role="status" hidden></p>
  <button class="btn go">${g.go}</button><div class="row">${g.alt.map(([k,t])=>`<button type="button" class="link" data-gate="${k}">${t}</button>`).join('')}</div></form>`);
  $('gateForm').onsubmit=async e=>{
    e.preventDefault();const v=i=>$('g-'+i)?.value.trim()||'',mail=v('email'),pass=$('g-pass')?.value||'',btn=e.target.querySelector('.go');
    const bad=(t,i)=>{$('gateErr').textContent=t;$('gateErr').hidden=false;btn.disabled=false;if(i)$('g-'+i).focus()};
    $('gateErr').hidden=true;
    if(mode==='signup'&&!v('code'))return bad('Enter the invite code you were sent.','code');
    if(mode!=='newpass'&&!(mail&&$('g-email').validity.valid))return bad('Enter your email address.','email');
    if(mode!=='forgot'&&pass.length<(mode==='signin'?1:8))return bad(mode==='signin'?'Enter your password.':SAYS.weak_password,'pass');
    if(mode==='signup'&&!$('g-ok').checked)return bad('Tick the box to carry on.','ok');
    btn.disabled=true;
    const back=location.origin+location.pathname;
    try{
      let r;
      if(mode==='signin')r=await sb.auth.signInWithPassword({email:mail,password:pass});
      else if(mode==='forgot')r=await sb.auth.resetPasswordForEmail(mail,{redirectTo:back});
      else if(mode==='newpass')r=await sb.auth.updateUser({password:pass});
      else{
        const c=await sb.rpc('check_invite',{p_code:v('code')});if(c.error)throw c.error;
        if(!c.data)return bad('That invite code isn’t working. Check it, or ask for a new one.','code');
        r=await sb.auth.signUp({email:mail,password:pass,options:{data:{invite:v('code')},emailRedirectTo:back}});
      }
      if(r.error)throw r.error;
      if(mode==='forgot'||mode==='signup'&&!r.data.session){$('gateSay').textContent=mode==='forgot'?'If there’s an account for that email, a link is on its way.':'Check your email and open the link to finish.';$('gateSay').hidden=false;return btn.disabled=false}
      if(location.search||mode==='newpass')history.replaceState(null,'',location.pathname);
      openCloud(r.data.user);
    }catch(x){bad(SAYS[x?.code]||(navigator.onLine?'Something went wrong. Try again in a moment.':'You’re offline. Connect and try again.'))}
  };
}
$('gate').addEventListener('click',e=>{const b=e.target.closest('[data-gate]');if(b)gate(b.dataset.gate,'',$('g-email')?.value||'')});
$('signOut').onclick=async()=>{
  flushAll();for(let i=0;i<20&&(pend.size||fly.size);i++)await new Promise(r=>setTimeout(r,150));
  const leave=async()=>{pend.clear();fly.clear();localStorage.removeItem(STASH);await sb.auth.signOut({scope:'local'});location.replace(location.pathname)};
  if(pend.size||fly.size)return ask({title:'Some changes aren’t saved yet',fields:[],extra:'<p>If you sign out now, they’ll be lost. Connect to the internet to save them first.</p>',okLabel:'Sign out anyway',go:leave});
  leave();
};
$('dropAccount').onclick=()=>ask({title:'Delete your account?',extra:'<p>This removes your planner, photos and account for good. It can’t be undone. Save a backup first if you want to keep a copy.</p>',okLabel:'Delete for good',fields:[{id:'sure',label:'Type DELETE to confirm',v:'',attr:'pattern="DELETE" autocapitalize="characters"',need:'Type DELETE in capitals.'}],go:async()=>{
  $('main').inert=true;ready=false;for(const t of timers.values())clearTimeout(t);timers.clear();pend.clear();note('Deleting your account…');
  try{await assets.clear();const{error}=await sb.rpc('delete_me');if(error)throw error;localStorage.removeItem(STASH);account=null;await sb.auth.signOut({scope:'local'}).catch(()=>{});location.replace(location.pathname)}
  catch{ready=true;$('main').inert=false;note('Your account wasn’t fully deleted. Check your connection and try again.')}
}});
$('feedback').onclick=()=>ask({title:'Send feedback',okLabel:'Send',fields:[{id:'t',label:'What’s working, what’s annoying, what’s missing?',v:'',area:1,max:4000,need:'Write a line first.'}],go:async v=>{
  const{error}=await sb.from('feedback').insert({body:v.t});note(error?'That didn’t send. Try again in a moment.':'Thank you. Your feedback was sent.');setTimeout(()=>note(''),6000)}});

/* ---------- toast with undo ---------- */
let tt;
function toast(text,undo){
  const t=$('toast');t.firstElementChild.textContent=text;t.hidden=false;
  t.lastElementChild.onclick=()=>{t.hidden=true;undo()};
  clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,8000);
}
const remove=(id,what)=>{const was=get(id);if(!was)return;save(id,null);toast(`${what} removed`,()=>save(id,was))};

/* ---------- one dialog for every edit ---------- */
let after=null;
function ask({title,fields,go,drop,dropLabel,extra='',okLabel='Save'}){
  const f=$('dlgForm');
  const one=x=>x.pick?`<fieldset><legend>${x.label}</legend><div class="picks">${x.pick.map(([v,html,cls])=>`<label><input type="radio" name="f-${x.id}" value="${esc(v)}"${String(v)===String(x.v)?' checked':''} aria-label="${esc(cls?.name||html)}"><span class="${cls?.c||''}">${html}</span></label>`).join('')}</div></fieldset>`
    :`<label>${x.label}${x.area?`<textarea id="f-${x.id}" style="min-height:92px" maxlength="${x.max||300}">${esc(x.v)}</textarea>`:`<input id="f-${x.id}" type="${x.type||'text'}" value="${esc(x.v)}" maxlength="300" autocomplete="off" ${x.attr||''}>`}</label>`;
  const main=fields.filter(x=>!x.pair),pair=fields.filter(x=>x.pair);
  f.innerHTML=`<h2 id="dlgTitle">${esc(title)}</h2>${extra}${main.map(one).join('')}${pair.length?`<div class="pair">${pair.map(one).join('')}</div>`:''}
  <p class="err" id="dlgErr" role="alert" hidden></p>
  <div class="row">${drop?`<button type="button" class="btn no" id="dlgDrop">${dropLabel}</button>`:''}<button type="button" class="btn" id="dlgClose">Cancel</button><button class="btn go">${okLabel}</button></div>`;
  after=()=>{
    const v={};for(const x of fields){
      if(x.pick){v[x.id]=f.querySelector(`[name="f-${x.id}"]:checked`)?.value??x.v;continue}
      const e=$('f-'+x.id);v[x.id]=e.value.trim();
      if(x.need&&!v[x.id]||!e.validity.valid){$('dlgErr').textContent=x.need||'Check this field.';$('dlgErr').hidden=false;e.focus();return}}
    $('dlg').close();go(v);
  };
  $('dlgClose').onclick=()=>$('dlg').close();
  if(drop)$('dlgDrop').onclick=()=>{$('dlg').close();drop()};
  if(!$('dlg').open)$('dlg').showModal();
  fields.length&&$('f-'+fields[0].id)?.focus();
}
$('dlgForm').addEventListener('submit',e=>{e.preventDefault();after?.()});
$('dlg').addEventListener('click',e=>{const b=e.target.closest('[data-plan]');if(b)editPlan(b.dataset.plan)});

/* ---------- small settings kept in this browser ---------- */
const PREFS='climb-prefs',prefs={sky:'dusk',sound:true,...ls.get(PREFS)};
const setPref=(k,v)=>{prefs[k]=v;ls.set(PREFS,prefs);render()};
const calm=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ---------- sounds, made on the spot ---------- */
let ac;
function tone(f,at=0,len=.15,vol=.12,type='sine',to=f){
  const t=ac.currentTime+at,o=ac.createOscillator(),g=ac.createGain();
  o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(to,t+len);
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+len);
  o.connect(g).connect(ac.destination);o.start(t);o.stop(t+len+.02);
}
const TUNES={
  tick(){tone(620,0,.12,.13,'triangle');tone(930,.07,.18,.11,'triangle')},
  untick(){tone(480,0,.14,.08,'triangle',330)},
  water(){for(let i=0;i<4;i++)tone(300+i*70,i*.085,.11,.13,'sine',520+i*110)},
  coin(n=1){for(let i=0;i<Math.min(n,8);i++){tone(1950+i%3*170,.55+i*.09,.28,.05,'triangle');tone(2900+i%2*220,.55+i*.09,.34,.035)}},
  page(){tone(392,0,.16,.045,'sine',523)},
  pop(){tone(330,0,.09,.12,'sine',660)},
  win(){[523,659,784,1047,1319].forEach((f,i)=>{tone(f,i*.11,.5,.1,'triangle');tone(f/2,i*.11,.5,.05)})}
};
function snd(k,n){
  if(!prefs.sound)return;
  try{ac??=new(window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume();TUNES[k](n)}catch{}
}

/* ---------- the painted scene ---------- */
const P=(pts,f,o='')=>`<path d="M${pts}Z" fill="${f.startsWith('#')||f.startsWith('url')?f:`var(--${f})`}"${o}/>`;
const tree=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="6" cy="1" rx="26" ry="5" fill="#2a164d" opacity=".2"/><path d="M-3-12h6v13h-6Z" fill="var(--near)"/>${[[0,-10,25,36],[0,-32,20,32],[0,-54,14,28]].map(([a,b,w,h])=>`<path d="M${a} ${b-h}L${a-w} ${b}L${a} ${b+4}Z" fill="var(--tr)"/><path d="M${a} ${b-h}L${a+w} ${b}L${a} ${b+4}Z" fill="var(--trd)"/>`).join('')}</g>`;
const cloud=(x,y,s,o)=>`<g transform="translate(${x} ${y}) scale(${s})" opacity="${o}" fill="var(--cloud)"><path d="M-90 20a24 24 0 0 1 12-46 40 40 0 0 1 72-12 30 30 0 0 1 50 14 22 22 0 0 1 36 44Z" fill="var(--cloud)"/><path d="M-90 20a24 24 0 0 1 6-46c10 26 60 34 164 46Z" fill="#fff" opacity=".18"/></g>`;
let sd=7;const rnd=(a,b)=>{sd=(sd*16807)%2147483647;return a+(sd/2147483647)*(b-a)};
// one low-poly peak: left faces catch the light, right faces fall away from it
const peak=(x,y,l,r,b)=>{const m=x+(r-l)*.06,k=(t,e)=>[x+(e-x)*t,y+(b-y)*t].map(Math.round).join(' ');
  return P(`${x} ${y}L${l} ${b}L${m} ${b}`,'lit')+P(`${x} ${y}L${r} ${b}L${m} ${b}`,'drk')+P(`${k(.45,l)}L${l+(m-l)*.45} ${b}L${l} ${b}`,'lit2')+P(`${k(.4,r)}L${m+(r-m)*.5} ${b}L${r} ${b}`,'drk2')
  +P(`${x} ${y}L${k(.3,l)}L${k(.2,(l+m)/2)}L${k(.33,(l+m*3)/4)}L${k(.24,m)}`,'snow')+P(`${x} ${y}L${k(.24,m)}L${k(.34,(r+m)/2)}L${k(.22,(r*3+m)/4)}L${k(.3,r)}`,'snowd')};
const TRAIL='M716 420L792 398L704 352L812 318L746 268L838 232L800 186L862 112';
$('scene').innerHTML=`<svg viewBox="0 0 1600 700" preserveAspectRatio="xMidYMax slice">
<defs><linearGradient id="sky" x2="0" y2="1"><stop style="stop-color:var(--s1)"/><stop offset=".28" style="stop-color:var(--s2)"/><stop offset=".48" style="stop-color:var(--s3)"/><stop offset=".62" style="stop-color:var(--s4)"/></linearGradient>
<linearGradient id="gr" x2="0" y2="1"><stop style="stop-color:var(--g1)"/><stop offset=".55" style="stop-color:var(--g2)"/><stop offset="1" style="stop-color:var(--p1)"/></linearGradient>
<radialGradient id="halo"><stop style="stop-color:var(--halo)" stop-opacity=".95"/><stop offset="1" style="stop-color:var(--halo)" stop-opacity="0"/></radialGradient>
<radialGradient id="lamp"><stop stop-color="#ffdf8f" stop-opacity=".95"/><stop offset="1" stop-color="#ffbe5c" stop-opacity="0"/></radialGradient>
<linearGradient id="mist" x2="0" y2="1"><stop style="stop-color:var(--s4)" stop-opacity="0"/><stop offset="1" style="stop-color:var(--s4)" stop-opacity=".75"/></linearGradient>
<clipPath id="fc"><circle r="17"/></clipPath><filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter></defs>
<rect y="-200" width="1600" height="201" fill="var(--s1)"/><rect width="1600" height="700" fill="url(#sky)"/>
<g class="stars" fill="#fff">${Array.from({length:70},()=>`<circle cx="${rnd(0,1600)|0}" cy="${rnd(0,290)|0}" r="${rnd(.8,2.3).toFixed(1)}"/>`).join('')}</g>
<g class="sun"><circle cx="560" cy="286" r="150" fill="url(#halo)"/><circle cx="560" cy="286" r="40" fill="var(--orb)"/></g>
<g class="drift">${cloud(1310,96,1.35,.85)}${cloud(640,60,.75,.55)}${cloud(180,170,.9,.5)}</g><g class="drift b">${cloud(1060,60,.8,.55)}${cloud(1490,196,1,.6)}${cloud(400,232,.6,.55)}</g>
<g class="birds" fill="none" stroke="var(--deep)" stroke-width="3" stroke-linecap="round" opacity=".6">${[[0,150],[44,132],[80,162]].map(([x,y])=>`<path class="wing" d="M${x} ${y}q9-10 14 0q5-10 14 0"/>`).join('')}</g>
${P('0 330L90 270L190 322L300 238L400 310L520 262L640 330L760 280L980 330L1100 262L1220 316L1330 236L1450 306L1540 262L1600 300L1600 440L0 440','far')}
${P('0 372L130 318L260 366L420 306L560 372L1000 372L1150 312L1290 360L1420 300L1600 366L1600 440L0 440','far2')}
<rect y="250" width="1600" height="170" fill="url(#mist)"/>
${peak(330,214,130,560,424)}${peak(1330,190,1090,1590,424)}${peak(1130,236,960,1330,424)}${peak(566,250,420,760,424)}
${P('862 104L600 428L880 428','lit')}${P('862 104L1130 428L880 428L900 300L876 220','drk')}
${P('862 104L812 190L846 262L800 330L880 428L900 300L876 220','lit2')}${P('756 236L690 330L730 428L600 428','lit2')}${P('812 190L756 236L790 300L846 262','lit')}
${P('876 220L960 224L1010 330L1130 428L960 428L900 300','drk2')}${P('960 224L1010 330L985 428L930 340','drk')}
${P('862 104L792 192L816 206L834 184L846 226L868 178L880 214','snow')}${P('862 104L880 214L900 190L922 238L934 206L952 214','snowd')}
<path id="trail" d="${TRAIL}" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="0 11"/>
<g transform="translate(716 420)"><path d="M0 0v-34" stroke="var(--near)" stroke-width="3.5"/><path class="wave" d="M1-34l22 7-22 8Z" fill="#f2677f"/></g>
<g transform="translate(866 106)"><path d="M0 0v-36" stroke="var(--near)" stroke-width="3.5"/><path class="wave" d="M1-36l26 8-26 9Z" fill="#f2677f"/></g>
${P('0 424Q200 398 420 416T880 418T1280 410T1600 420L1600 700L0 700','url(#gr)')}
<g opacity=".45" stroke="var(--g1)" stroke-width="2" stroke-linecap="round">${Array.from({length:120},()=>{const x=rnd(0,1600)|0,y=rnd(432,640)|0;return`<path d="M${x} ${y}l${rnd(-3,3)|0}-9"/>`}).join('')}</g>
${Array.from({length:30},(_,i)=>{const x=i*54+rnd(-14,14);return x>640&&x<1010&&i%2?'':tree(x|0,rnd(420,434)|0,rnd(.5,.82).toFixed(2))}).join('')}
<g transform="translate(1130 452)"><ellipse cx="6" cy="6" rx="86" ry="9" fill="#2a164d" opacity=".22"/><path d="M-58-44H-6V4H-58Z" fill="#a4636f"/><path d="M-6-44H62V4H-6Z" fill="#7d4a6b"/><path d="M-32-86L-70-42H-6Z" fill="#a4636f"/><path d="M-32-88L46-88L76-40H-2Z" fill="var(--snowd)"/><path d="M-32-88L-74-38L-66-36L-32-78L-4-38L2-40Z" fill="var(--snow)"/><path d="M34-114h16v34h-16Z" fill="#6b4069"/><path d="M31-117h22v7h-22Z" fill="var(--snow)"/>
<circle cx="-32" cy="-24" r="46" fill="url(#lamp)" opacity=".7"/><circle cx="34" cy="-20" r="42" fill="url(#lamp)" opacity=".7"/><path d="M-46-34h26v22h-26ZM10-32h18v18h-18ZM38-32h16v18h-16Z" fill="#ffe19a"/><path d="M-33-34v22M-46-23h26M19-32v18M10-23h18M46-32v18M38-23h16" stroke="#7d4a6b" stroke-width="2.5"/>
<g class="smoke" fill="#fff"><circle cx="42" cy="-122" r="8"/><circle cx="42" cy="-122" r="8"/><circle cx="42" cy="-122" r="8"/></g></g>
${[[602,470,1.25],[742,486,1.4],[1010,470,1.15],[1235,476,1.3],[1420,482,1.5],[470,484,1.35],[260,476,1.4]].map(([x,y,s])=>tree(x,y,s)).join('')}
${[[770,484],[1034,470],[628,470],[1262,474]].map(([x,y])=>`<circle cx="${x}" cy="${y-6}" r="26" fill="url(#lamp)"/><path d="M${x-4} ${y-12}h8v12h-8Z" fill="#ffe7ad"/>`).join('')}
${[[400,470,1],[905,476,.8],[1330,470,1.1]].map(([x,y,s])=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-24 0L-14-16L6-20L24 0Z" fill="var(--lit)"/><path d="M6-20L24 0H2Z" fill="var(--drk)"/></g>`).join('')}
<g id="climb"><g id="bob"><ellipse cx="0" cy="1" rx="17" ry="4" fill="#2a164d" opacity=".3"/><path d="M-9-24L-11 0h8l3-15 3 15h8L9-24Z" fill="#3b2859"/><path d="M-12-46h24l2 25h-28Z" fill="#8a5bc0"/><path d="M-20-45h10v22h-7q-5 0-5-6Z" fill="#f2677f"/><path d="M12-43l10 14" stroke="#8a5bc0" stroke-width="6" stroke-linecap="round"/><path d="M23-42V1" stroke="#fbe3c2" stroke-width="3" stroke-linecap="round"/>
<g transform="translate(0 -61)"><circle r="20" fill="#fff"/><g clip-path="url(#fc)"><rect x="-18" y="-18" width="36" height="36" fill="#f7b08f"/><path d="M-18-3Q0-13 18-3V-20H-18Z" fill="#f2677f"/><circle cx="-6" cy="4" r="2" fill="#35204f"/><circle cx="6" cy="4" r="2" fill="#35204f"/><path d="M-5 9q5 4 10 0" stroke="#35204f" stroke-width="2" fill="none" stroke-linecap="round"/><image id="climbFace" x="-17" y="-17" width="34" height="34" preserveAspectRatio="xMidYMid slice"/></g></g></g></g>
<g fill="#fff">${[[250,-40,.7],[720,-60,1],[1130,-40,.8]].map(([x,y,s],i)=>`<path class="ray" style="animation-delay:-${i*3}s" d="M${x+190} ${y}h${110*s}L${x-40} 460h-${170*s}Z" opacity=".12"/>`).join('')}</g>
<g filter="url(#soft)">${[[-10,640,5.4],[96,690,3.8],[1610,640,5.8],[1500,700,3.8]].map(([x,y,s])=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M0-86L-14-58H-8L-20-32H-12L-26 0H26L12-32H20L8-58H14Z" fill="var(--near)"/></g>`).join('')}</g>
<g fill="#fff6d8">${Array.from({length:26},(_,i)=>`<circle class="fleck" style="animation-delay:-${(i*1.37%9).toFixed(1)}s;animation-duration:${6+i%5}s" cx="${rnd(30,1570)|0}" cy="${rnd(210,480)|0}" r="${rnd(1.6,3.4).toFixed(1)}"/>`).join('')}</g></svg>`;

// keep the climber clear of the greeting on wide screens, and centred on phones
const frame=()=>{const s=$('scene').firstElementChild;s.setAttribute('preserveAspectRatio',(innerWidth>900?'xMin':'xMid')+'YMax slice');s.setAttribute('viewBox',innerWidth>900?'0 0 1600 700':innerWidth>640?'-228 -60 1600 760':'-90 -110 1600 810')};frame();addEventListener('resize',frame);
let high=null,climbing;
function climbTo(p){
  const t=$('trail'),len=t.getTotalLength(),put=v=>{const q=t.getPointAtLength(len*v);$('climb').setAttribute('transform',`translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})`)};
  if(high===p)return;
  const from=high??p;high=p;cancelAnimationFrame(climbing);
  if(from===p||calm())return put(p);
  let t0;climbing=requestAnimationFrame(function step(n){t0??=n;const k=Math.min(1,(n-t0)/1300),e=k<.5?2*k*k:1-(2-2*k)**2/2;put(from+(p-from)*e);if(k<1)climbing=requestAnimationFrame(step)});
}

/* ---------- photos: private files online, this browser's storage when there is no account ---------- */
let assets=null,idb;
const urls=new Map();
const store=mode=>new Promise((ok,no)=>{
  const run=()=>ok(idb.transaction('pics',mode).objectStore('pics'));if(idb)return run();
  const r=indexedDB.open('climb-photos',1);r.onupgradeneeded=()=>r.result.createObjectStore('pics');r.onsuccess=()=>{idb=r.result;run()};r.onerror=()=>no(r.error)});
const done=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const readPic=async a=>local?done((await store('readonly')).get(a)):assets.get(a);
function picUrl(a){
  if(!a)return'';
  if(!urls.has(a)){urls.set(a,'');readPic(a).then(b=>{if(b){urls.set(a,URL.createObjectURL(b));render()}}).catch(()=>setTimeout(()=>urls.delete(a),15000))}
  return urls.get(a);
}
async function keep(file,max){
  const bmp=await createImageBitmap(file),k=Math.min(1,max/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');
  c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(bmp,0,0,c.width,c.height);
  const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.86));
  return keepBlob(b);
}
async function keepBlob(b){
  if(local){const id='p'+uid();await done((await store('readwrite')).put(b,id));urls.set(id,URL.createObjectURL(b));return id}
  if(!assets)throw{code:'off'};
  const{id}=await assets.upload(b);urls.set(id,URL.createObjectURL(b));return id;
}
const lose=a=>{if(!a)return;if(local)store('readwrite').then(s=>s.delete(a)).catch(()=>{});else assets?.delete(a).catch(()=>{})};
const why=e=>e?.code==='off'?'Photos can’t be added right now. Reload and try again.':e?.code==='quota_or_state'||e?.name==='QuotaExceededError'?'There’s no room for more photos. Remove some and try again.':e?.code==='rate_limited'?'Too many photos at once. Wait a moment and try again.':e?.code?'That photo didn’t upload. Try again.':'That file couldn’t be opened. Try a JPG or PNG.';

/* ---------- state ---------- */
let now=key(new Date()),at=now;
const thisYear=()=>+now.slice(0,4),december=()=>now.slice(5,7)==='12';
let calY=thisYear(),month=new Date().getMonth(),yearAt=calY;
// the word belongs to a year. In December people are already choosing next year's
const wordYear=()=>{const w=get('me').words||{},y=thisYear();return w[y]?y:w[y+1]||december()?y+1:y};
const word=()=>get('me').words?.[wordYear()]||'';
const goals=()=>ids('goal-').sort().map(id=>({id,...get(id)})).filter(g=>g.t);
let show='all',editing=false,resetM=now.slice(0,7);
const PAGES=[
  ['today','Today','M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4'],
  ['calendar','Calendar','M4 8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3ZM4 10h16M9 3v4M15 3v4','Tap a day to plan something'],
  ['health','Health','M12 20C5 15 3 11 4 8c1-4 6-4 8 0 2-4 7-4 8 0 1 3-1 7-8 12M8 12h2l1.500-3 2 5 1-2H17','Water, sleep and mood, week by week'],
  ['goals','Goals','M3 19L10 7l4 6 2-3 5 9ZM10 7V3l4 1.500-4 1.500','One step at a time, all the way up'],
  ['money','Money','M7 7h10M8 4h8v3c2 1 3 3 3 5v5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-5c0-2 1-4 3-5ZM12 11v5M10 12.500h3','Fill the jar, coin by coin'],
  ['content','Content','M4 7h11v10H4ZM15 11l5-3v8l-5-3','From idea to shared'],
  ['vision','Vision board','M4 4h7v9H4ZM13 4h7v5h-7ZM13 11h7v9h-7ZM4 15h7v5H4Z','What you want your year to look like'],
  ['year','Year in dots','M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01','One dot a day, coloured by mood'],
  ['done','Done list','M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2','Every finished task, kept for good'],
  ['reset','Monthly reset','M6 3h12v18H6ZM9 8h6M9 12h6M9 16h3','Look back, let go, begin again'],
  ['setup','Settings','M12 3a9 9 0 1 0 0 18c2 0 2-1 1.500-2-1-2 0-3 2-3H18c2 0 3-2 3-4a9 9 0 0 0-9-9M8 10h.01M12 7h.01M16 10h.01M8 14h.01','Your sky, sounds and account']];
const NAMES=PAGES.map(p=>p[0]);
$('nav').innerHTML=PAGES.map(([id,n,d])=>`<a href="#${id}"><svg class="i" viewBox="0 0 24 24"${id==='year'?' style="stroke-width:3.400"':''}><path d="${d}"/></svg>${n}</a>`).join('');
const SKIES=[['dawn','Dawn','M4 18h16M7 15a5 5 0 0 1 10 0M12 3v4M9.500 5.500L12 3l2.500 2.500M4 11l1.500 1M20 11l-1.500 1'],['day','Day','M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400'],['dusk','Dusk','M4 18h16M7 15a5 5 0 0 1 10 0M12 3v4M9.500 4.500L12 7l2.500-2.500M4 11l1.500 1M20 11l-1.500 1'],['night','Night','M19 14A8 8 0 1 1 10 5a6.500 6.500 0 0 0 9 9Z']];
const page=()=>NAMES.includes(location.hash.slice(1))?location.hash.slice(1):'today';
const plansOn=k=>list('plan-').filter(p=>p.d===k).sort((a,b)=>(a.time||'').localeCompare(b.time||'')||a.id.localeCompare(b.id));
const dayDoc=k=>get('day-'+k)||{};
const habits=()=>ids('habit-').sort().map(id=>({id,...get(id)})).filter(h=>h.t);
const look=(h,i)=>({e:h.e||'✨',c:h.c??[0,1,2,3,4,5,6,7][i%8]});
const run=ok=>{let k=now,n=0;if(!ok(k))k=shift(k,-1);while(ok(k)){n++;k=shift(k,-1)}return n};
const worth=d=>{const yes=o=>Object.values(o||{}).filter(Boolean).length;return yes(d.habits)*10+yes(d.tasks)*5+(d.mood?5:0)+(d.journal?.trim()?10:0)+(+d.water||0)};
const last7=()=>Array.from({length:7},(_,i)=>shift(now,i-6));
const face=(n,s='')=>{const m=MOODS.find(x=>x[0]===n);return`<svg viewBox="0 0 44 44" ${s} aria-hidden="true"><circle cx="22" cy="22" r="20" fill="${m?`var(--m${n})`:'#ffffff80'}"/>${m?`<g fill="none" stroke="${n==='1'?'#fff':'var(--ink)'}" stroke-width="2.6" stroke-linecap="round"><path d="M16 17v1.500M28 17v1.500"/><path d="${m[2]}"/></g>`:''}</svg>`};

/* ---------- drawing ---------- */
function put(id,html){const e=$(id);if(e._h!==html){e.innerHTML=html;e._h=html}}
let shown='',et;
function render(){
  const f=document.activeElement?.id,p=page();
  for(const x of NAMES)$('p-'+x).hidden=x!==p;
  if(shown&&shown!==p){ // panels fade in on a page switch only, not on every redraw
    clearTimeout(et);for(const x of NAMES)$('p-'+x).classList.toggle('enter',x===p);
    et=setTimeout(()=>$('p-'+p).classList.remove('enter'),700);
  }
  if(shown!==p)document.querySelectorAll('#nav a').forEach(a=>{if(a.hash==='#'+p){a.setAttribute('aria-current','page');const n=$('nav');n.scrollLeft=a.offsetLeft-n.clientWidth/2+a.clientWidth/2}else a.removeAttribute('aria-current')});
  shown=p;
  drawTop(p);
  ({today:drawToday,goals:drawGoals,calendar:drawCal,year:drawYear,health:drawHealth,money:drawMoney,content:drawContent,vision:drawVision,reset:drawReset,done:drawDone,setup:drawSetup})[p]();
  if(f&&document.activeElement?.id!==f&&!$('dlg').open)$(f)?.focus({preventScroll:true});
}
function drawTop(p){
  const me=get('me'),t=new Date(),h=t.getHours(),today=p==='today',past=today&&at!==now;
  const sky=prefs.sky==='clock'?h<5||h>=20?'night':h<9?'dawn':h<16?'day':'dusk':prefs.sky;
  document.documentElement.dataset.scene=SKIES.some(s=>s[0]===sky)?sky:'dusk';
  $('sideWord').textContent=word();$('sideYear').textContent=wordYear();
  $('top').className=today||p==='goals'?'tall':'';
  $('dayName').textContent=say(today?at:now,innerWidth<=640?{weekday:'short',day:'numeric',month:'long',year:'numeric'}:LONG);
  $('clock').textContent=t.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  $('prevDay').hidden=$('nextDay').hidden=!today;$('nextDay').disabled=!past;$('backToday').hidden=!past;
  const hi=past?'Looking back':h<5?'Good night':h<12?'Good morning':h<17?'Good afternoon':'Good evening',info=PAGES.find(x=>x[0]===p);
  put('greet',today?esc(hi)+(me.name?`,<br>${esc(me.name)}`:''):info[1]);
  put('word',!today?esc(info[3]):word()?`My word for ${wordYear()} is <em>${esc(word())}</em>`:`Add your word for ${wordYear()}`);
  $('editMe').hidden=!today;
  const hs=habits(),d=dayDoc(today?at:now),n=hs.filter(x=>d.habits?.[x.k]).length;
  $('ringN').textContent=n;$('ringT').textContent=`${n} of ${hs.length} done`;$('arc').style.strokeDashoffset=100.5*(1-(hs.length?n/hs.length:0));$('arc').style.opacity=n?1:0;
  let pts=0;for(const id of ids('day-'))pts+=worth(get(id)||{});
  $('streak').textContent=run(k=>worth(dayDoc(k))>0);$('points').textContent=pts.toLocaleString();$('level').textContent='level '+(1+Math.floor(pts/500));
  put('skies',SKIES.map(([id,n2,path])=>`<button class="ic" id="sky-${id}" data-sky="${id}" aria-label="${n2}" title="${n2}" aria-pressed="${document.documentElement.dataset.scene===id}"><svg class="i" viewBox="0 0 24 24"><path d="${path}"/></svg></button>`).join(''));
  const src=picUrl(me.photo);
  if($('face').getAttribute('src')!==src&&src)$('face').src=src;$('face').hidden=!src;$('noface').hidden=!!src;
  if(src)$('climbFace').setAttribute('href',src);else $('climbFace').removeAttribute('href');
  const gs=goals();
  climbTo(p==='goals'?(gs.length?gs.reduce((s,g)=>s+g.p,0)/gs.length/100:0):hs.length?n/hs.length:0);
}
const planRow=(p,when,pre)=>`<li><button class="plan" id="${pre}${esc(p.id)}" data-plan="${esc(p.id)}"><time>${esc(when)}</time><b>${esc(p.t)}</b></button></li>`;
function drawToday(){
  const d=dayDoc(at),hs=habits(),wk=last7();
  const pl=plansOn(at);$('dayPlans').hidden=!pl.length;
  put('dayPlanList',pl.map(p=>planRow(p,clock(p.time)||'Any time','tp-')).join(''));
  /* habits */
  $('habN').textContent=`${hs.filter(x=>d.habits?.[x.k]).length} of ${hs.length} done`;
  put('tabs',[['all','All'],['todo','To do'],['done','Done']].map(([k,n])=>`<button id="tab-${k}" data-show="${k}" aria-pressed="${show===k}">${n}</button>`).join(''));
  $('editHabits').setAttribute('aria-pressed',editing);$('editHabits').textContent=editing?'Finish editing':'Edit';
  const cards=hs.map((x,i)=>{
    const on=!!d.habits?.[x.k],{e,c}=look(x,i);if(!editing&&(show==='todo'&&on||show==='done'&&!on))return'';
    const n=run(k=>!!dayDoc(k).habits?.[x.k]),inside=`<span class="em" aria-hidden="true">${esc(e)}</span><strong>${esc(x.t)}</strong><small><span>${n?`<span class="flame" aria-hidden="true">🔥</span> ${n} day${n>1?'s':''}`:'Start today'}</span><span class="wk" aria-hidden="true">${wk.map(k=>`<i class="${dayDoc(k).habits?.[x.k]?'on':''}"></i>`).join('')}</span></small>`;
    return editing?`<button class="hab c${+c}" id="e-${esc(x.id)}" data-habit="${esc(x.id)}" aria-label="Edit ${esc(x.t)}">${inside}<span class="edit">${PEN}</span></button>`
      :`<label class="hab c${+c}">${inside}<input type="checkbox" id="c-${esc(x.id)}" data-tick="${esc(x.k)}"${on?' checked':''} aria-label="${esc(x.t)}"></label>`}).join('');
  put('habits',cards+(editing||!hs.length?`<button class="hab new" id="newHabit" data-newhabit="1">${PLUS}Add a habit</button>`:'')||`<p class="empty">${show==='done'?'Nothing ticked yet today.':'All done. You reached the top!'}</p>`);
  document.querySelectorAll('#habits input').forEach(c=>c.checked=!!d.habits?.[c.dataset.tick]);
  /* water: kept on the day it was drunk, so a new day starts empty */
  const w=Math.min(8,+d.water||0);
  $('waterN').textContent=w;$('fill').style.transform=`translateY(${w?178-w*20.5:200}px)`;
  put('drops',Array.from({length:8},(_,i)=>`<i class="${i<w?'on':''}"></i>`).join(''));
  $('waterSay').textContent=w>=8?'Full. That’s your water for the day!':w?`${8-w} to go. Tap the glass for each one.`:'Tap the glass each time you drink one.';
  $('glass').setAttribute('aria-label',`Add a glass of water, ${w} of 8`);$('waterBack').hidden=!w;
  /* to-dos */
  const td=list('todo-').sort((a,b)=>!!a.done-!!b.done||(a.at||0)-(b.at||0));
  $('clearDone').hidden=!td.some(t=>t.done);
  put('todos',td.map(t=>`<li class="item${t.done?' done':''}"><label class="tick"><input type="checkbox" id="c-${esc(t.id)}" data-todo="${esc(t.id)}"${t.done?' checked':''}><span>${esc(t.t)}</span></label><button class="ic" id="e-${esc(t.id)}" data-edit="${esc(t.id)}" aria-label="Edit ${esc(t.t)}">${PEN}</button><button class="ic" id="x-${esc(t.id)}" data-drop="${esc(t.id)}" aria-label="Delete ${esc(t.t)}">${X}</button></li>`).join('')||'<li class="empty">Nothing on your list yet.</li>');
  // innerHTML keeps "checked" only as an attribute, so set the live state too
  document.querySelectorAll('#todos input').forEach(c=>c.checked=!!get(c.dataset.todo)?.done);
  put('moods',MOODS.map(([n,name])=>`<button id="m-${n}" data-mood="${n}" aria-pressed="${d.mood===n}">${face(n)}${name}</button>`).join(''));
  const j=$('journal');if(document.activeElement!==j&&j.value!==(d.journal||''))j.value=d.journal||'';
  $('clearJournal').hidden=!d.journal;
}
function drawGoals(){
  const on=goals();
  put('total',(on.length?Math.round(on.reduce((s,g)=>s+g.p,0)/on.length):0)+'<small>%</small>');
  put('goals',on.map(g=>`<article class="goal"><div class="top"><h2>${esc(g.t)}</h2><button class="ic" id="e-${g.id}" data-goal="${g.id}" aria-label="Edit goal: ${esc(g.t)}">${PEN}</button></div>
  <div class="step"><button id="d-${g.id}" data-step="-5" data-for="${g.id}" aria-label="Take 5% off ${esc(g.t)}"${g.p<=0?' disabled':''}>${MINUS}</button><output>${+g.p}<small>%</small></output><button id="u-${g.id}" data-step="5" data-for="${g.id}" aria-label="Add 5% to ${esc(g.t)}"${g.p>=100?' disabled':''}>${PLUS}</button></div>
  <div class="bar" role="progressbar" aria-label="${esc(g.t)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${+g.p}"><i style="width:${+g.p}%"></i></div></article>`).join('')+(on.length<8?`<button class="hab new" id="n-goal" data-goal="new">${PLUS}Add a goal</button>`:''));
}
function drawCal(){
  const first=new Date(calY,month,1).getDay(),n=new Date(calY,month+1,0).getDate(),pre=`${calY}-${String(month+1).padStart(2,'0')}-`;
  $('monthName').textContent=`${monthName(month)} ${calY}`;$('listName').textContent=`Plans in ${monthName(month)}`;
  put('week',['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>`<span>${x}</span>`).join(''));
  let h='',all=[];
  for(let i=1;i<=n;i++){
    const k=pre+String(i).padStart(2,'0'),ps=plansOn(k);all.push(...ps);
    h+=`<div class="day${k===now?' now':''}"${i===1?` style="grid-column-start:${first+1}"`:''}><button class="hit" id="a-${k}" data-day="${k}" aria-label="${say(k,LONG)}, ${ps.length?ps.length+(ps.length>1?' plans':' plan'):'no plans'}. Add a plan"><span>${i}</span></button><div class="chips">${ps.map(p=>`<button class="chip" id="k-${esc(p.id)}" data-plan="${esc(p.id)}">${esc(p.t)}</button>`).join('')}</div><div class="marks">${ps.slice(0,3).map(()=>'<i></i>').join('')}</div></div>`;
  }
  put('days',h);
  put('plans',all.map(p=>planRow(p,say(p.d,{weekday:'short',day:'numeric'})+(p.time?', '+clock(p.time).replace(' ','\u00a0'):''),'l-')).join('')||'<li class="empty">No plans yet. Tap a day to add one.</li>');
}
function drawYear(){
  const count={},start=`${yearAt}-01-01`,left=Math.round((day(start)-day(now))/864e5);
  $('yearName').textContent=yearAt;$('nextYear').disabled=yearAt>thisYear();
  let h='';
  for(let m=0;m<12;m++){
    h+=`<div><h3>${monthName(m)}</h3><div class="dots">`;
    const n=new Date(yearAt,m+1,0).getDate(),f=new Date(yearAt,m,1).getDay();
    for(let i=1;i<=n;i++){
      const k=`${yearAt}-${String(m+1).padStart(2,'0')}-${String(i).padStart(2,'0')}`,md=MOODS.find(x=>x[0]===get('day-'+k)?.mood);
      if(md)count[md[0]]=(count[md[0]]||0)+1;
      const label=say(k,{day:'numeric',month:'long'})+(md?', '+md[1]:'');
      h+=`<button id="y-${k}" data-dot="${k}" class="${k===now?'now':''}"${i===1?` style="grid-column-start:${f+1}"`:''} title="${label}" aria-label="${label}"><i${md?` style="background:var(--m${md[0]})"`:''}></i></button>`;
    }
    h+='</div></div>';
  }
  put('months',h);
  put('key',MOODS.map(([n,name])=>`<span><i style="background:var(--m${n})"></i>${name}${count[n]?` <b>${count[n]}</b>`:''}</span>`).join(''));
  if(!$('read').textContent)$('read').textContent=left>0?`Your first dot opens in ${left} day${left>1?'s':''}, on 1 January.`:'Tap a dot to open that day.';
}
function drawHealth(){
  const s=dayDoc(now).sleep;
  put('sleep',s?`${+s}<small>h</small>`:'–');$('sleepLess').disabled=!s;$('sleepMore').disabled=s>=14;
  const bars=(id,f,max)=>put(id,last7().map(k=>{const v=+dayDoc(k)[f]||0;return`<div title="${esc(say(k,{weekday:'long'}))}: ${v}"><b>${v||''}</b><span><i style="height:${Math.min(100,v/max*100)}%"></i></span>${say(k,{weekday:'short'})}</div>`}).join(''));
  bars('wBars','water',8);bars('sBars','sleep',10);
  put('faces',last7().map(k=>`<div>${face(dayDoc(k).mood)}${say(k,{weekday:'short'})}<span class="sr">${MOODS.find(m=>m[0]===dayDoc(k).mood)?.[1]||'no mood'}</span></div>`).join(''));
}

/* ---------- money ---------- */
const jar=()=>({name:'Savings jar',goal:0,cur:'₹',...get('money')});
const cashIn=()=>list('cash-').sort((a,b)=>b.at-a.at);
const inJar=()=>Math.round(cashIn().reduce((s,c)=>s+ +c.n,0)*100)/100;
const cash=(n,cur=jar().cur)=>(n<0?'−':'')+cur+Math.abs(n).toLocaleString(cur==='₹'?'en-IN':'en-GB',{maximumFractionDigits:2});
let coinsIn=null;
function drawCoins(n){
  const g=$('coins'),was=coinsIn??0,first=coinsIn===null;
  if(n<g.childElementCount)while(g.childElementCount>n)g.lastChild.remove();
  for(let i=g.childElementCount;i<n;i++){
    const r=Math.floor(i/9)*2+(i%9>4?1:0),c=r%2?i%9-5:i%9,x=(r%2?79:62)+c*34+(i*7%5-2),y=280-r*15.5+(i*3%4-1);
    const e=document.createElementNS('http://www.w3.org/2000/svg','g');
    e.innerHTML=`<path d="M${x-18} ${y}v6a18 8 0 0 0 36 0v-6Z" fill="#c98324"/><ellipse cx="${x}" cy="${y}" rx="18" ry="8" fill="url(#cg)"/><ellipse cx="${x}" cy="${y}" rx="11.500" ry="4.600" fill="none" stroke="#fff3c4" stroke-width="1.500"/>`;
    e.setAttribute('class','coin');e.style.animationDelay=(i-g.childElementCount+0)*0+(i-was)*(first?.022:.09)+'s';g.append(e);
  }
  coinsIn=n;
}
function drawMoney(){
  const j=jar(),all=cashIn(),sum=inJar(),pct=j.goal>0?sum/j.goal:0;
  $('jarName').textContent=j.name;put('saved2',`<small>${esc(j.cur)}</small>${esc(sum.toLocaleString(j.cur==='₹'?'en-IN':'en-GB',{maximumFractionDigits:2}))}`);
  $('jarSay').textContent=j.goal>0?pct>=1?`You did it! Your ${cash(j.goal)} goal is full.`:`${Math.floor(pct*100)}% of ${cash(j.goal)}. ${cash(Math.round((j.goal-sum)*100)/100)} to go.`:'Set a goal and the jar fills towards it.';
  $('editJar').textContent=j.goal>0?'Change goal':'Set a goal';
  drawCoins(sum<=0?0:j.goal>0?Math.max(1,Math.min(63,Math.round(pct*63))):Math.min(63,all.length));
  $('jar').setAttribute('aria-label',`Savings jar, ${cash(sum)} inside`);
  put('cash',all.map(c=>`<li class="item"><div class="tick" style="cursor:default"><span>${esc(c.t||(c.n<0?'Taken out':'Added'))}<br><span class="hint">${esc(say(c.d,{day:'numeric',month:'short',year:'numeric'}))}</span></span><b class="amt">${esc((c.n>0?'+':'')+cash(+c.n))}</b></div><button class="ic" id="x-${esc(c.id)}" data-cash="${esc(c.id)}" aria-label="Remove ${esc(cash(+c.n))}">${X}</button></li>`).join('')||'<li class="empty">No coins yet. Drop the first one in.</li>');
}
$('cashForm').addEventListener('submit',e=>{
  e.preventDefault();if(!ready)return;
  const out=e.submitter?.value==='out',n=Math.round(parseFloat($('cashN').value)*100)/100,sum=inJar(),g=jar().goal;
  const bad=!(n>0)||n>1e12?'Enter an amount above zero.':out&&n>sum?`There’s only ${cash(sum)} in the jar.`:'';
  $('cashErr').textContent=bad;$('cashErr').hidden=!bad;if(bad)return $('cashN').focus();
  const was=coinsIn||0;
  save('cash-'+uid(),{t:$('cashT').value.trim(),n:out?-n:n,d:now,at:Date.now()});
  $('cashN').value=$('cashT').value='';
  if(out)snd('untick');else{snd('coin',Math.max(1,coinsIn-was));if(g>0&&sum<g&&sum+n>=g)setTimeout(()=>{confetti();snd('win')},900)}
});
$('editJar').onclick=()=>{const j=jar();ask({title:j.goal>0?'Change your goal':'Set a savings goal',fields:[{id:'name',label:'Saving for',v:j.name,need:'Give the jar a name.'},{id:'goal',label:'Goal amount',type:'number',v:j.goal||'',attr:'min="1" max="1000000000000" step="any" inputmode="decimal" required',need:'Enter an amount of 1 or more.'},{id:'cur',label:'Currency',v:j.cur,pick:['₹','$','€','£'].map(c=>[c,c])}],go:v=>save('money',{name:v.name,goal:+v.goal,cur:v.cur})})};

/* ---------- content ---------- */
const LANES=[['idea','Ideas','Start making',7],['making','Making','Mark as shared',4],['shared','Shared','',2]];
function drawContent(){
  const all=list('idea-').sort((a,b)=>a.at-b.at);
  put('lanes',LANES.map(([k,n,next,c])=>{const xs=all.filter(x=>x.s===k);return`<div class="lane"><h2>${n}${xs.length?` · ${xs.length}`:''}</h2>${xs.map(x=>`<div class="idea c${c}"><p>${esc(x.t)}</p><div class="row">${next?`<button class="btn" id="g-${esc(x.id)}" data-go="${esc(x.id)}">${next}</button>`:'<span class="hint">Out in the world</span>'}<button class="ic" id="e-${esc(x.id)}" data-idea="${esc(x.id)}" aria-label="Edit ${esc(x.t)}">${PEN}</button></div></div>`).join('')||'<p class="empty">Nothing here yet.</p>'}</div>`}).join(''));
}
$('ideaForm').addEventListener('submit',e=>{e.preventDefault();const t=$('ideaIn').value.trim();if(!t||!ready)return $('ideaIn').focus();$('ideaIn').value='';save('idea-'+uid(),{t,s:'idea',at:Date.now()});snd('pop')});

/* ---------- vision board: x and y run 0 to 1 across the free space, so photos stay on the board at any size ---------- */
const SIZES={s:.15,m:.23,l:.33,xl:.46};
let held=null;
function place(el,p){
  const B=$('board'),w=Math.max(innerWidth<=640?{s:104,m:138,l:182,xl:240}[p.w]||138:110,B.clientWidth*(SIZES[p.w]||.23));
  el.style.width=w+'px';el.style.left=p.x*(B.clientWidth-w)+'px';el.style.top=p.y*Math.max(0,B.clientHeight-el.offsetHeight)+'px';
}
function drawVision(){
  if(held)return;
  const all=list('pic-').sort((a,b)=>a.id.localeCompare(b.id));
  $('noPics').hidden=!!all.length;
  put('pics',all.map(p=>`<figure class="pic" id="p-${esc(p.id)}" data-pic="${esc(p.id)}" tabindex="0" aria-label="Photo${p.t?': '+esc(p.t):''}. Arrow keys move it."><div class="sway"><img src="${esc(picUrl(p.a))}" alt="${esc(p.t)}" draggable="false"><figcaption>${esc(p.t)}</figcaption></div><button class="ic" id="e-${esc(p.id)}" data-pen="${esc(p.id)}" aria-label="Edit photo">${PEN}</button></figure>`).join(''));
  const rank=[...all].sort((a,b)=>(a.z||0)-(b.z||0)).map(p=>p.id);
  for(const p of all){const el=$('p-'+p.id),img=el.querySelector('img');el.style.zIndex=rank.indexOf(p.id)+1;place(el,p);if(!img.complete)img.onload=()=>{const q=get(p.id);if(q&&held?.el!==el)place(el,q)}}
}
const clamp=v=>Math.max(0,Math.min(1,v));
$('board').addEventListener('pointerdown',e=>{
  const el=e.target.closest('.pic');if(!el||e.target.closest('button')||e.button||!ready||held)return;
  held={el,id:el.dataset.pic,dx:e.clientX-el.offsetLeft,dy:e.clientY-el.offsetTop,moved:false,pid:e.pointerId};
  el.setPointerCapture(e.pointerId);el.classList.add('held');el.style.zIndex=9999;
});
$('board').addEventListener('pointermove',e=>{
  if(!held||e.pointerId!==held.pid)return;const B=$('board'),{el}=held;held.moved=true;
  el.style.left=clamp((e.clientX-held.dx)/(B.clientWidth-el.offsetWidth||1))*(B.clientWidth-el.offsetWidth)+'px';
  el.style.top=clamp((e.clientY-held.dy)/(B.clientHeight-el.offsetHeight||1))*Math.max(0,B.clientHeight-el.offsetHeight)+'px';
});
const letGo=e=>{
  if(!held||e.pointerId!==held.pid)return;const B=$('board'),{el,id,moved}=held;held=null;el.classList.remove('held');
  if(moved&&get(id)){save(id,{x:clamp(el.offsetLeft/(B.clientWidth-el.offsetWidth||1)),y:clamp(el.offsetTop/(B.clientHeight-el.offsetHeight||1)),z:Date.now()});snd('pop')}else render();
};
$('board').addEventListener('pointerup',letGo);$('board').addEventListener('pointercancel',letGo);
$('board').addEventListener('keydown',e=>{
  const id=e.target.dataset?.pic,m={ArrowLeft:[-.03,0],ArrowRight:[.03,0],ArrowUp:[0,-.03],ArrowDown:[0,.03]}[e.key];if(!id||!m||!ready)return;
  e.preventDefault();const p=get(id);save(id,{x:clamp(p.x+m[0]),y:clamp(p.y+m[1])},400);
});
async function addPics(files){
  const fs=[...files].filter(f=>f.type.startsWith('image/'));if(!fs.length||!ready)return;
  const say2=$('boardSay'),n0=list('pic-').length;let bad='',ok=0;
  for(const[i,f]of fs.entries()){
    say2.textContent=`Adding photo ${i+1} of ${fs.length}…`;
    try{const a=await keep(f,1400),n=n0+ok++;save('pic-'+uid(),{t:'',a,x:clamp(.08+(n%4)*.27),y:clamp(.06+(Math.floor(n/4)%3)*.4),w:'m',z:Date.now()});snd('pop')}catch(e){bad=why(e)}
  }
  say2.textContent=bad||'Drag photos anywhere. With a keyboard, use the arrow keys.';
}
$('addPics').onclick=()=>$('picFile').click();
$('picFile').onchange=async e=>{const f=[...e.target.files];e.target.value='';await addPics(f)};
for(const t of['dragover','dragleave','drop'])$('board').addEventListener(t,e=>{e.preventDefault();$('board').classList.toggle('over',t==='dragover');if(t==='drop')addPics(e.dataTransfer.files)});
addEventListener('resize',()=>{if(page()==='vision'&&!held)drawVision()});
function editPic(id){
  const p=get(id);if(!p)return;
  ask({title:'Edit photo',fields:[{id:'t',label:'Caption (optional)',v:p.t},{id:'w',label:'Size',v:p.w,pick:[['s','Small'],['m','Medium'],['l','Large'],['xl','Extra large']]}],go:v=>save(id,v),
    drop:()=>{remove(id,'Photo');setTimeout(()=>{if(!get(id))lose(p.a)},9000)},dropLabel:'Remove photo'});
}

/* ---------- monthly reset ---------- */
const CHECKS=[['dots','Look back over the year in dots'],['todos','Clear out finished to-dos'],['jar','Check the savings jar'],['goals','Update goal progress'],['dates','Add next month’s dates to the calendar']];
const moveMonth=n=>{const[y,m]=resetM.split('-').map(Number);resetM=key(new Date(y,m-1+n,1)).slice(0,7);document.activeElement?.blur();render()};
function drawReset(){
  const d=get('reset-'+resetM)||{},ks=ids('day-'+resetM).map(i=>get(i)||{}),hab=ks.reduce((s,x)=>s+Object.values(x.habits||{}).filter(Boolean).length,0),act=ks.filter(x=>worth(x)>0).length;
  $('resetName').textContent=day(resetM+'-01').toLocaleDateString('en-GB',{month:'long',year:'numeric'});
  $('nextReset').disabled=resetM>=now.slice(0,7);
  $('resetSum').textContent=act?`${act} active day${act>1?'s':''} and ${hab} habit${hab===1?'':'s'} ticked this month.`:'Nothing logged this month yet.';
  put('resetList',CHECKS.map(([k,t])=>`<li class="item${d.checks?.[k]?' done':''}"><label class="tick"><input type="checkbox" id="r-c-${k}" data-check="${k}"${d.checks?.[k]?' checked':''}><span>${t}</span></label></li>`).join(''));
  document.querySelectorAll('#resetList input').forEach(c=>c.checked=!!d.checks?.[c.dataset.check]);
  document.querySelectorAll('[data-reset]').forEach(t=>{const v=d[t.dataset.reset]||'';if(document.activeElement!==t&&t.value!==v)t.value=v});
}
$('prevReset').onclick=()=>moveMonth(-1);$('nextReset').onclick=()=>moveMonth(1);
document.querySelectorAll('[data-reset]').forEach(t=>t.addEventListener('input',()=>save('reset-'+resetM,{[t.dataset.reset]:t.value},700)));

/* ---------- settings ---------- */
function drawSetup(){
  $('whereSay').textContent=local?'Only in this browser. Clearing its data removes your planner, so save a backup now and then.':'In your account, so it’s there on any device you sign in on. Nothing is deleted when the year ends.';
  put('skyPick',[...SKIES,['clock','Follow my clock']].map(([id,n])=>`<button class="btn" id="pick-${id}" data-sky="${id}" aria-pressed="${prefs.sky===id}">${n}</button>`).join(''));
  $('mute').textContent=prefs.sound?'Sounds are on':'Sounds are off';$('mute').setAttribute('aria-pressed',prefs.sound);
  const me=get('me');$('meSay').textContent=[me.name,word()].filter(Boolean).join(', ')||'Not set yet';$('dropFace').hidden=!me.photo;
  $('accountBox').hidden=local;$('accountSay').textContent=account?`Signed in as ${account.email}`:'';
}
$('mute').onclick=()=>{setPref('sound',!prefs.sound);snd('tick')};
$('addFace').onclick=()=>$('faceFile').click();
$('faceFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f||!ready)return;const old=get('me').photo;try{const a=await keep(f,320);save('me',{photo:a});lose(old);snd('win')}catch(x){note(why(x));setTimeout(()=>note(''),7000)}};
$('dropFace').onclick=()=>{const a=get('me').photo;save('me',{photo:''});toast('Photo removed',()=>save('me',{photo:a}));setTimeout(()=>{if(get('me').photo!==a)lose(a)},9000)};

/* ---------- the record: a ticked to-do is written onto its day, so clearing the list never loses it ---------- */
const recorded=id=>ids('day-').find(d=>get(d)?.tasks?.[id]);
function keepDone(id){
  const t=get(id);if(!t?.done)return;const d=recorded(id)||'day-'+now;
  if(get(d)?.tasks?.[id]!==t.t)save(d,{tasks:{[id]:t.t}});
}
let more=1;
function drawDone(){
  const find=$('findDone').value.trim().toLowerCase(),name={};
  for(const id of ids('habit-')){const h=get(id);if(h?.k)name[h.k]=h.t||h.was||'Removed habit'}
  let nt=0,nh=0,nd=0;const rows=[],seen=new Set();
  for(const id of ids('day-').sort().reverse()){
    const d=get(id)||{},k=id.slice(4),on=o=>Object.entries(o||{}).filter(x=>x[1]);
    const ts=on(d.tasks).map(([i,t])=>{seen.add(i);return typeof t==='string'?t:get(i)?.t||'A finished to-do'}),hs=on(d.habits).map(([h])=>name[h]||'Removed habit');
    nt+=ts.length;nh+=hs.length;if(worth(d)>0)nd++;
    const hit=x=>!find||x.toLowerCase().includes(find),T=ts.filter(hit),H=hs.filter(hit),J=d.journal?.trim()&&(!find||d.journal.toLowerCase().includes(find));
    const extra=find?[]:[d.water?`${+d.water} glass${+d.water===1?'':'es'} of water`:'',d.sleep?`${+d.sleep} hours of sleep`:''].filter(Boolean);
    if(T.length||H.length||J||extra.length)rows.push([k,T,H,J?d.journal.trim():'',extra]);
  }
  const loose=list('todo-').filter(t=>t.done&&!seen.has(t.id)&&(!find||t.t.toLowerCase().includes(find)));nt+=loose.length;
  put('doneSum',[[nt,'to-do','to-dos'],[nh,'habit ticked','habits ticked'],[nd,'active day','active days']].map(([n,a,b])=>`<p class="num">${n.toLocaleString()}<small>${n===1?a:b}</small></p>`).join(''));
  const li=x=>`<li class="got">${CHECK}<span>${esc(x)}</span></li>`;
  put('doneList',(loose.length?`<div class="past"><h3>Finished before this record began</h3><ul>${loose.map(t=>li(t.t)).join('')}</ul></div>`:'')+rows.slice(0,more*30).map(([k,T,H,J,x])=>`<div class="past"><button class="when" id="w-${esc(k)}" data-open="${esc(k)}">${esc(say(k,LONG))}</button>${T.length?`<ul>${T.map(li).join('')}</ul>`:''}${H.length?`<p class="hint">Habits: ${esc(H.join(', '))}</p>`:''}${x.length?`<p class="hint">${esc(x.join(', '))}</p>`:''}${J?`<p class="quote">${esc(J.length>220?J.slice(0,220)+'…':J)}</p>`:''}</div>`).join('')||(loose.length?'':`<p class="empty">${find?'Nothing matches that search.':'Tick a to-do or a habit and it’s kept here for good.'}</p>`));
  $('moreDone').hidden=rows.length<=more*30;
}
$('findDone').addEventListener('input',()=>{more=1;drawDone()});
$('moreDone').onclick=()=>{more++;render()};

/* ---------- one backup file that opens in any copy of the planner ---------- */
const OK_ID=/^(me|money|(goal|habit|todo|plan|cash|idea|pic)-[\w-]{1,60}|day-\d{4}-\d\d-\d\d|reset-\d{4}-\d\d)$/,obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const tell=(t,ms)=>{$('backSay').textContent=t};
$('saveBack').onclick=async()=>{
  if(!ready)return;tell('Gathering your entries…');
  const docs={},photos={};let missed=0;
  for(const id of ids(''))if(get(id))docs[id]=get(id);
  for(const a of new Set([docs.me?.photo,...list('pic-').map(p=>p.a)].filter(Boolean))){
    try{const b=await readPic(a);
      photos[a]=await new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result);f.onerror=no;f.readAsDataURL(b)})}catch{missed++}
  }
  const data=new Blob([JSON.stringify({app:'climb',v:1,saved:now,docs,photos})],{type:'application/json'}),filename=`planner-backup-${now}.json`;
  try{
    {const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
    tell(missed?`Backup saved, but ${missed} photo${missed>1?'s':''} couldn’t be read.`:'Backup saved. Keep the file somewhere safe.');
  }catch{tell('The backup wasn’t saved. Try again when you’re ready.')}
};
$('openBack').onclick=()=>$('backFile').click();
$('backFile').onchange=async e=>{
  const f=e.target.files[0];if(!f||!ready)return;let b;
  try{b=JSON.parse(await f.text())}catch{}e.target.value='';
  if(!['climb','planner27'].includes(b?.app)||!obj(b.docs))return tell('That isn’t a planner backup file.');
  // the first planner kept a single word, for 2027
  if(obj(b.docs.me)&&typeof b.docs.me.word==='string'){const{word:w,...m}=b.docs.me;b.docs.me={...m,words:{...(w?{2027:w}:{}),...m.words}}}
  const todo=Object.entries(b.docs).filter(([id,d])=>OK_ID.test(id)&&obj(d)&&JSON.stringify(merge(d,get2(id)))!==JSON.stringify(get2(id)));
  if(!todo.length)return tell('Everything in that backup is already here.');
  ask({title:'Bring in this backup?',okLabel:'Bring it in',fields:[],extra:`<p>It adds what’s missing from ${todo.length} saved item${todo.length>1?'s':''}. Where both have an answer, the one already here stays.</p>`,go:async()=>{
    let i=0;
    for(const[id,d0]of todo){
      tell(`Bringing in ${++i} of ${todo.length}…`);const d=merge(d0,get2(id)),k=id==='me'?'photo':id.startsWith('pic-')?'a':'';
      if(k&&d[k]&&!get2(id)[k]){try{const[h,x]=String(b.photos?.[d[k]]).split(','),raw=atob(x);d[k]=await keepBlob(new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:['image/png','image/webp'].find(t=>h.startsWith('data:'+t))||'image/jpeg'}))}catch{if(k==='a')continue;d[k]=''}}
      pend.set(id,d);if(!local)stash();await flush(id);
    }
    render();tell(pend.size?'Some items are still saving. Keep this page open.':'Done. Your entries are all here.');
  }});
};
const get2=id=>server.get(id)||{};

/* ---------- actions ---------- */
function editPlan(id){
  const p=get(id);if(!p)return;
  ask({title:'Change plan',fields:planFields(p),go:v=>{save(id,{t:v.t,d:v.d,time:v.time});calY=+v.d.slice(0,4);month=+v.d.slice(5,7)-1;render()},drop:()=>remove(id,'Plan'),dropLabel:'Remove plan'});
}
const planFields=p=>[{id:'t',label:'Plan',v:p.t,need:'Write what the plan is.'},{id:'d',label:'Day',type:'date',v:p.d,pair:1,attr:'min="2000-01-01" max="2099-12-31" required',need:'Pick a day.'},{id:'time',label:'Time (optional)',type:'time',v:p.time||'',pair:1}];
const FACES=['💻','📈','🛠️','💰','📖','✏️','🌿','💧','🧘','💊','😴','🏃','🎨','🎧','🍎','✨'],TINTS=['Coral','Yellow','Green','Blue','Lilac','Pink','Teal','Peach'];
function editHabit(id){
  const was=id&&get(id),hs=habits(),{e,c}=was?look({id,...was},hs.findIndex(h=>h.id===id)):{e:'✨',c:hs.length%8};
  ask({title:was?'Edit habit':'Add a habit',fields:[{id:'t',label:'Habit',v:was?.t||'',need:'Write your habit.'},{id:'e',label:'Picture',v:e,pick:[...new Set([e,...FACES])].map(x=>[x,esc(x),{c:'em',name:x}])},{id:'c',label:'Colour',v:c,pick:TINTS.map((n,i)=>[i,'',{c:'sw c'+i,name:n}])}],
    go:v=>{const o={t:v.t,e:v.e,c:+v.c};save(id||'habit-'+uid(),was?o:{...o,k:'h'+uid()})},
    drop:was?()=>{save(id,{t:'',was:was.t});toast('Habit removed',()=>save(id,was))}:null,dropLabel:'Remove habit'});
}
function editGoal(id){
  if(id==='new')id='goal-'+uid();const was=get(id)||{};
  ask({title:was.t?'Edit goal':'Add a goal',fields:[{id:'t',label:'Goal',v:was.t,area:1,need:'Write your goal.'}],go:v=>save(id,was.t?{t:v.t}:{t:v.t,p:0}),
    drop:was.t?()=>{save(id,{t:'',p:0});toast('Goal removed',()=>save(id,was))}:null,dropLabel:'Remove goal'});
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.closest('dialog'))return;
  const s=b.dataset;
  if(s.sky){setPref('sky',s.sky);snd('page');return}
  if(!ready)return;
  if(s.plan)editPlan(s.plan);
  else if(s.day){
    const ps=plansOn(s.day);
    ask({title:say(s.day,{weekday:'long',day:'numeric',month:'long'}),extra:ps.length?`<ul>${ps.map(p=>planRow(p,clock(p.time)||'Any time','q-')).join('')}</ul>`:'',
      fields:planFields({t:'',d:s.day}).map(x=>x.id==='t'?{...x,label:'New plan'}:x),go:v=>{save('plan-'+uid(),{t:v.t,d:v.d,time:v.time});calY=+v.d.slice(0,4);month=+v.d.slice(5,7)-1;render();snd('pop')}});
  }
  else if(s.edit){const t=get(s.edit);ask({title:'Edit to-do',fields:[{id:'t',label:'To-do',v:t.t,need:'Write what needs doing.'}],go:v=>{save(s.edit,{t:v.t});if(recorded(s.edit))keepDone(s.edit)},drop:()=>{keepDone(s.edit);remove(s.edit,'To-do')},dropLabel:'Delete to-do'})}
  else if(s.drop){keepDone(s.drop);remove(s.drop,'To-do')}
  else if(s.open){leaveDay();at=s.open;location.hash='today';render();scrollTo(0,0)}
  else if(s.cash)remove(s.cash,'Entry');
  else if(s.show){show=s.show;render()}
  else if(s.habit)editHabit(s.habit);
  else if(s.newhabit)editHabit();
  else if(s.goal)editGoal(s.goal);
  else if(s.pen)editPic(s.pen);
  else if(s.go){const n=get(s.go).s==='idea'?'making':'shared';save(s.go,{s:n});snd(n==='shared'?'win':'tick')}
  else if(s.idea){const x=get(s.idea);ask({title:'Edit idea',fields:[{id:'t',label:'Idea',v:x.t,area:1,need:'Write your idea.'},{id:'s',label:'Stage',v:x.s,pick:LANES.map(l=>[l[0],l[1]])}],go:v=>save(s.idea,v),drop:()=>remove(s.idea,'Idea'),dropLabel:'Remove idea'})}
  else if(s.step){const p=get(s.for).p,n=Math.max(0,Math.min(100,p+ +s.step));save(s.for,{p:n},400);snd(n>p?'tick':'untick');if(n===100&&p<100){confetti();snd('win')}}
  else if(s.mood){save('day-'+at,{mood:dayDoc(at).mood===s.mood?'':s.mood});snd('pop')}
  else if(s.dot){
    if(s.dot>now)$('read').textContent=`${say(s.dot,LONG)} is still to come.`;
    else{leaveDay();at=s.dot;location.hash='today';render();scrollTo(0,0)}
  }
});
$('editHabits').onclick=()=>{editing=!editing;render()};
$('glass').onclick=()=>{if(!ready)return;const w=+dayDoc(at).water||0;if(w>=8)return snd('pop');save('day-'+at,{water:w+1});snd('water');if(w===7)setTimeout(()=>snd('win'),380)};
$('waterBack').onclick=()=>{const w=+dayDoc(at).water||0;if(!w||!ready)return;save('day-'+at,{water:w-1});snd('untick');if(w===1)$('glass').focus()};
$('sleepLess').innerHTML=MINUS;$('sleepMore').innerHTML=PLUS;
const nap=n=>{if(!ready)return;const s=+dayDoc(now).sleep||0;save('day-'+now,{sleep:s?Math.max(0,Math.min(14,s+n)):7},300);snd('pop')};
$('sleepLess').onclick=()=>nap(-.5);$('sleepMore').onclick=()=>nap(.5);
document.addEventListener('change',e=>{
  const s=e.target.dataset,{id,checked}=e.target;
  if(s.todo){const was=recorded(s.todo);save(s.todo,{done:checked});if(checked)save('day-'+now,{tasks:{[s.todo]:get(s.todo).t}});else if(was)save(was,{tasks:{[s.todo]:false}})}
  else if(s.tick)save('day-'+at,{habits:{[s.tick]:checked}});
  else if(s.check)save('reset-'+resetM,{checks:{[s.check]:checked}});
  else return;
  if(!checked)return snd('untick');
  $(id)?.classList.add('pop');                   // saving redraws the list, so find the new box
  const all=s.todo?list('todo-').every(t=>t.done):s.tick?habits().every(h=>dayDoc(at).habits?.[h.k]):CHECKS.every(([k])=>get('reset-'+resetM)?.checks?.[k]);
  if(all){confetti();snd('win')}else snd('tick');
});
document.addEventListener('animationend',e=>e.target.classList.remove('pop'));

/* ---------- confetti: last to-do, the summit, a full jar ---------- */
function confetti(){
  if(calm())return;
  $('confetti')?.remove();
  const c=document.createElement('canvas'),g=c.getContext('2d'),W=innerWidth,H=innerHeight,q=Math.min(2,devicePixelRatio||1);
  c.id='confetti';c.width=W*q;c.height=H*q;c.setAttribute('aria-hidden','true');g.scale(q,q);document.body.append(c);
  const R=(a,b)=>a+Math.random()*(b-a),INK=['#e8637f','#f7cac9','#92a8d1','#7b5cc0','#f8cd77','#bfa6dc','#ffffff'];
  const bits=Array.from({length:Math.min(170,60+W/8)},(_,i)=>({x:R(0,W),y:R(-H*.6,-12),v:R(H*.38,H*.62),sway:R(12,40),w:R(6,11),h:R(9,16),a:R(0,6),s:R(-5,5),f:R(2,5),c:INK[i%INK.length]}));
  const T=3.4;let t0;
  requestAnimationFrame(function step(t){
    t0??=t;const s=(t-t0)/1000;
    if(s>T||!c.isConnected)return c.remove();
    g.clearRect(0,0,W,H);g.globalAlpha=Math.min(1,(T-s)/.7);
    for(const b of bits){
      g.save();g.translate(b.x+Math.sin(s*2+b.a)*b.sway,b.y+b.v*s);g.rotate(b.a+b.s*s);g.scale(1,Math.cos(b.f*s+b.a));
      g.fillStyle=b.c;g.fillRect(-b.w/2,-b.h/2,b.w,b.h);g.restore();
    }
    requestAnimationFrame(step);
  });
}
$('todoForm').addEventListener('submit',e=>{e.preventDefault();const t=$('todoIn').value.trim();if(!t||!ready)return $('todoIn').focus();$('todoIn').value='';save('todo-'+uid(),{t,done:false,at:Date.now()});snd('pop');$('todoIn').focus()});
$('clearDone').onclick=()=>{const gone=list('todo-').filter(t=>t.done);gone.forEach(t=>{keepDone(t.id);save(t.id,null)});toast(`${gone.length} to-do${gone.length>1?'s':''} removed`,()=>gone.forEach(({id,...t})=>save(id,t)))};
$('journal').addEventListener('input',e=>save('day-'+at,{journal:e.target.value},700));
$('clearJournal').onclick=()=>{const k='day-'+at,was=get(k).journal;save(k,{journal:''});toast('Journal entry cleared',()=>save(k,{journal:was}))};
$('editMe').innerHTML=PEN;
$('editMe').onclick=$('editMe2').onclick=()=>{if(!ready)return;const m=get('me'),y0=thisYear(),ys=december()||m.words?.[y0+1]?[y0,y0+1]:[y0];ask({title:'Your name and word',fields:[{id:'name',label:'Name',v:m.name||'',need:'Write your name.'},...ys.map(y=>({id:'w'+y,label:`Word for ${y}`,v:m.words?.[y]||''}))],go:v=>save('me',{name:v.name,words:Object.fromEntries(ys.map(y=>[y,v['w'+y]]))})})};
const leaveDay=()=>$('journal').blur(),go=k=>{leaveDay();at=k;render()};
$('prevDay').onclick=()=>go(shift(at,-1));$('nextDay').onclick=()=>at<now&&go(shift(at,1));$('backToday').onclick=()=>go(now);
const turn=n=>{const d=new Date(calY,month+n,1);if(d.getFullYear()<2000||d.getFullYear()>2099)return;calY=d.getFullYear();month=d.getMonth();render();snd('page')};
$('prevMonth').onclick=()=>turn(-1);$('nextMonth').onclick=()=>turn(1);
const turnYear=n=>{yearAt=Math.max(2000,Math.min(thisYear()+1,yearAt+n));$('read').textContent='';render();snd('page')};
$('prevYear').onclick=()=>turnYear(-1);$('nextYear').onclick=()=>turnYear(1);
addEventListener('hashchange',()=>{render();scrollTo(0,0);snd('page')});
// follow midnight while the page stays open, without pulling someone out of a past day
const roll=()=>{const k=key(new Date());if(k!==now){if(at===now&&document.activeElement!==$('journal'))at=k;if(resetM===now.slice(0,7)&&page()!=='reset')resetM=k.slice(0,7);now=k;$('read').textContent='';seenToday()}if(!$('dlg').open)render()};
const minute=()=>setTimeout(()=>{roll();minute()},60050-Date.now()%60000);minute();addEventListener('focus',roll);

/* ---------- first visit: name and word, goals, habits ---------- */
const isNew=()=>!get('me').started&&!ids('').some(i=>/^(goal|habit|day|todo)-/.test(i));
const IDEAS=[['📖','Read'],['🏃','Exercise'],['✏️','Study'],['💻','Coding'],['🧘','Meditate'],['🌿','Walk outside'],['😴','Sleep on time'],['🎧','Practise a language'],['🎨','Make something'],['🍎','Eat well'],['💰','Track spending'],['💊','Take medicine']];
function welcome(){
  const v={name:'',word:'',goals:['','',''],picked:new Set(),own:[]},y=wordYear();let step=0;
  const keep=()=>{
    if(step===0){v.name=$('w-name').value.trim();v.word=$('w-word').value.trim()}
    if(step===1)v.goals=v.goals.map((_,i)=>$('w-g'+i).value.trim());
    if(step===2)v.picked=new Set([...document.querySelectorAll('[name=w-h]:checked')].map(x=>x.value))};
  const count=()=>document.querySelectorAll('[name=w-h]:checked').length;
  const addOwn=()=>{const t=$('w-own').value.trim();if(!t)return;keep();if(v.picked.size>=8)return fuss('Eight is plenty to start. Untick one first.');if(![...IDEAS,...v.own].some(x=>x[1].toLowerCase()===t.toLowerCase()))v.own.push(['✨',t]);v.picked.add([...IDEAS,...v.own].find(x=>x[1].toLowerCase()===t.toLowerCase())[1]);draw();$('w-own').focus()};
  const fuss=(t,i)=>{$('gateErr').textContent=t;$('gateErr').hidden=false;if(i)$(i).focus()};
  const finish=()=>{
    v.goals.filter(Boolean).forEach((t,i)=>save('goal-'+(i+1),{t,p:0}));
    [...IDEAS,...v.own].filter(x=>v.picked.has(x[1])).forEach(([e,t],i)=>save('habit-'+(i+1),{t,e,c:i%8,k:'h'+(i+1)}));
    save('me',{name:v.name,...(v.word?{words:{[y]:v.word}}:{}),started:now});
    closeGate();location.hash='today';render();scrollTo(0,0);confetti();snd('win')};
  const draw=()=>{
    const s=[
      ()=>`<h2>Welcome. What should we call you?</h2><label class="f">Your name<input id="w-name" type="text" value="${esc(v.name)}" autocomplete="given-name" maxlength="60"></label><label class="f">A word for ${y} (optional)<input id="w-word" type="text" value="${esc(v.word)}" autocomplete="off" maxlength="60"></label><p class="hint">One word or two to steer by, like “steady” or “brave”.</p>`,
      ()=>`<h2>What are you working towards?</h2><p class="hint">Up to three for now. You can change them whenever you like.</p>${v.goals.map((g,i)=>`<label class="f">Goal ${i+1}${i?' (optional)':''}<input id="w-g${i}" type="text" value="${esc(g)}" autocomplete="off" maxlength="200"></label>`).join('')}`,
      ()=>`<h2>Pick a few daily habits</h2><p class="hint">Each one you tick moves you up the mountain. Three or four is a good start.</p><div class="picks">${[...IDEAS,...v.own].map(([e,t])=>`<label><input type="checkbox" name="w-h" value="${esc(t)}"${v.picked.has(t)?' checked':''}><span>${e} ${esc(t)}</span></label>`).join('')}</div><label class="f" for="w-own">Or add your own</label><div class="add"><input id="w-own" type="text" autocomplete="off" maxlength="80"><button type="button" class="btn" id="w-add">Add</button></div>`][step]();
    showGate(`<form id="welcome" novalidate><p class="hint">Step ${step+1} of 3</p>${s}<p class="err" id="gateErr" role="alert" hidden></p><div class="row">${step?'<button type="button" class="btn" id="w-back">Back</button>':'<span></span>'}<button class="btn go">${step<2?'Next':'Start climbing'}</button></div></form>`);
    if($('w-back'))$('w-back').onclick=()=>{keep();step--;draw()};
    if($('w-add')){$('w-add').onclick=addOwn;$('w-own').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addOwn()}};
      document.querySelectorAll('[name=w-h]').forEach(c=>c.onchange=()=>{if(count()>8){c.checked=false;fuss('Eight is plenty to start. You can add more later.')}else snd(c.checked?'tick':'untick')})}
    $('welcome').onsubmit=e=>{e.preventDefault();
      if(step===2&&$('w-own').value.trim()){addOwn();if($('w-own').value.trim())return}
      keep();if(!step&&!v.name)return fuss('Write your name, or a nickname.','w-name');if(step<2){step++;draw();snd('page')}else finish()};
  };
  draw();
}
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});

render();boot();
}
