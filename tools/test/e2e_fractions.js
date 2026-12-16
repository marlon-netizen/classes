// Fractions practice page (math/fractions-practice.html): per-student exercises, checker, saved answers, restore on a 2nd device.
// Run:  bash tools/test/pg.sh; node tools/test/mock.js &  node tools/test/e2e_fractions.js
const { chromium } = require('playwright');
const {execSync}=require('child_process');
const P=(process.env.LIA_PGDIR||'/tmp/lia-pg');
const sql=q=>execSync(`psql -h ${P} -p 54329 -U postgres -At -c "${q.replace(/"/g,'\\"')}"`,{encoding:'utf8'}).trim();
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?'PASS':'FAIL')+' '+m); };
async function fetchMock(r,u){ const q=r.request(); const res=await fetch('http://localhost:54400'+u.pathname+u.search,{method:q.method(),headers:q.headers(),body:['GET','HEAD','OPTIONS'].includes(q.method())?undefined:q.postData()}); const hd={}; res.headers.forEach((v,k)=>hd[k]=v); r.fulfill({status:res.status,headers:hd,body:Buffer.from(await res.arrayBuffer())}); }
async function newCtx(b,w=1100){ const c=await b.newContext({viewport:{width:w,height:900}}); await c.route('https://plctzbzncedwhmwumaaf.supabase.co/**',r=>fetchMock(r,new URL(r.request().url()))); await c.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort()); return c; }
const PAGE=''+(process.env.LIA_SITE||'file:///home/user/classes/')+'math/fractions-practice.html';
async function login(b,code,w){ const c=await newCtx(b,w), p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); await p.goto(PAGE); await p.waitForSelector('#liaGate'); await p.fill('#liaCode',code); await p.click('#liaGate .lia-btn'); await p.waitForSelector('#liaUser .lia-name'); await p.waitForSelector('#problemList .prob',{timeout:8000}); await p.waitForTimeout(500); return {c,p,errs}; }
(async()=>{
  sql("delete from public.progress; delete from public.lesson_access; delete from public.students");
  sql("insert into public.students(area,code,full_name,grade,class_name) values ('math','AAAA1111','Ana Pérez','8','Pre-AP Algebra I'),('math','BBBB2222','Ben Ruiz','8','Pre-AP Algebra I')");
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
  // sign-in gate before anything else
  { const c=await newCtx(b), p=await c.newPage(); await p.goto(PAGE); await p.waitForSelector('#liaGate'); ok((await p.$$('#problemList .prob')).length===0,'signed out: sign-in gate, no exercises shown'); await c.close(); }
  const A=await login(b,'AAAA1111'), B=await login(b,'BBBB2222');
  await A.p.click('[data-theme-set=light]'); ok(await A.p.evaluate(()=>document.documentElement.getAttribute('data-theme')==='light'),'Light button works');
  await A.p.click('[data-theme-set=dark]'); ok(await A.p.evaluate(()=>document.documentElement.getAttribute('data-theme')==='dark'),'Dark button works');
  const qa=await A.p.$$eval('.prob .q',e=>e.map(x=>x.textContent)), qb=await B.p.$$eval('.prob .q',e=>e.map(x=>x.textContent));
  const N=qa.length; ok(N>=40,N+' exercises'); const diff=qa.filter((t,i)=>t!==qb[i]).length; ok(diff>=N-4,'two students: '+diff+' of '+N+' exercises differ');
  // wrong, unreduced, then right
  const ans=await A.p.evaluate(()=>window.LIAPRACTICE.P.map(p=>({t:p.mode==='mixed'?null:p.ans,mode:p.mode,a:p.ans})));
  const T=(a)=>a.d===1?String(a.n):a.n+'/'+a.d, TM=a=>{const x=Math.abs(a.n),w=Math.floor(x/a.d),r=x-w*a.d;return (a.n<0?'-':'')+(w?w+' '+r+'/'+a.d:r+'/'+a.d)};
  await A.p.fill('#in_1',''+(ans[0].a.n+1)+'/'+ans[0].a.d); await A.p.click('#ex1 .acts .btn'); ok(/Not quite/.test(await A.p.$eval('#ex1 .fb',e=>e.textContent)),'wrong answer gets feedback');
  await A.p.fill('#in_1','0.5'); await A.p.click('#ex1 .acts .btn'); ok(/decimal/.test(await A.p.$eval('#ex1 .fb',e=>e.textContent)),'decimal is refused and not counted as a try');
  await A.p.fill('#in_1',(ans[0].a.n*2)+'/'+(ans[0].a.d*2)); await A.p.click('#ex1 .acts .btn'); ok(/simplest form/.test(await A.p.$eval('#ex1 .fb',e=>e.textContent)),'unreduced answer asks to simplify');
  ok(await A.p.$eval('#ex1 .acts .btn.ghost',e=>!e.disabled),'solution unlocked after 2 tries');
  for(let i=0;i<N;i++){ await A.p.fill('#in_'+(i+1),ans[i].mode==='mixed'?TM(ans[i].a):T(ans[i].a)); await A.p.click(`#ex${i+1} .acts .btn`); }
  ok(await A.p.$$eval('.prob.done',e=>e.length)===N,'all '+N+' solved with the model answers');
  ok(await A.p.$eval('#overallText',e=>e.textContent)===`${N} of ${N} practice problems solved`,'overall text (picked up by the dashboard)');
  await A.p.waitForTimeout(1800);
  console.log('DB:',sql("select page_key,solved,total,score,max_score from public.progress"));
  const st=JSON.parse(sql("select p.state::text from public.progress p join public.students s on s.id=p.student_id where s.code='AAAA1111' and p.page_key='fractions-practice'"));
  const resp=JSON.parse(st['resp-math-fractions-practice']);
  ok(resp.q.length===N&&resp.a.length===N&&/Try 1:/.test(resp.a[0])&&/Try 2:/.test(resp.a[0]),'teacher "responses" entry: '+resp.q[0]+' → '+resp.a[0].slice(0,110));
  ok(JSON.parse(st['lia-math-fractions-practice']).seed>0,'seed saved with the work');
  const A2=await login(b,'AAAA1111'); const qa2=await A2.p.$$eval('.prob .q',e=>e.map(x=>x.textContent));
  ok(JSON.stringify(qa2)===JSON.stringify(qa),'same exercises on another device'); ok(await A2.p.$$eval('.prob.done',e=>e.length)===N,'solved state restored on another device');
  // generator sanity over many seeds
  const res=await A.p.evaluate(()=>{ const L=window.LIAPRACTICE, bad=[]; const T=f=>f.d===1?String(f.n):f.n+'/'+f.d; const TM=f=>{const a=Math.abs(f.n),w=Math.floor(a/f.d),r=a-w*f.d;return (f.n<0?'-':'')+(w?w+' '+r+'/'+f.d:r+'/'+f.d)};
    for(let s=1;s<=600;s++){ const set=L.makeSet(s*2654435761>>>0);
      set.forEach(p=>{ const a=p.ans; if(!p.q||/NaN|undefined/.test(p.txt+p.sol.join(''))) bad.push([p.n,'text',p.txt]);
        if(!a||a.n===0||Math.abs(a.n)>300||a.d>200) bad.push([p.n,'size',a&&T(a)]);
        const g=p.mode==='mixed'?TM(a):T(a); if(L.judge(g,p).state!=='ok') bad.push([p.n,'judge',g,p.txt]);
        if(p.mode==='value'&&a.d>1&&Math.abs(a.n)>a.d&&L.judge(TM(a),p).state!=='ok') bad.push([p.n,'mixed form not accepted']);
        if(L.judge((a.n+1)+'/'+a.d,p).state==='ok') bad.push([p.n,'wrong accepted']); }); }
    return bad; });
  ok(res.length===0,'600 seeds × every exercise: sensible sizes, checker accepts the right answer in every form '+JSON.stringify(res.slice(0,4)));
  const M=await login(b,'AAAA1111',390); ok(await M.p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'no horizontal scroll on phone');
  ok(!A.errs.length&&!B.errs.length&&!A2.errs.length,'no page errors '+JSON.stringify([A.errs,B.errs]));
  await A.p.evaluate(()=>window.scrollTo(0,0)); await A.p.screenshot({path:(process.env.LIA_SHOT||'/tmp/frac')+'_1.png'});
  await A.p.evaluate(()=>document.querySelector('#ex36').scrollIntoView()); await A.p.screenshot({path:(process.env.LIA_SHOT||'/tmp/frac')+'_2.png'});
  await b.close(); console.log(fails?fails+' FAILED':'ALL PASSED'); process.exit(fails?1:0);
})();
