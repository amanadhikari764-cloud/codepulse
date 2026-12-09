// Smoke test: run `npm start` in one terminal, then `npm test` in another.
// It registers a throwaway teacher account and exercises the whole flow.
const B=(process.env.BASE_URL||'http://localhost:3000')+'/api';
const call=async(m,u,b,t)=>{const r=await fetch(B+u,{method:m,headers:{'content-type':'application/json',...(t?{authorization:'Bearer '+t}:{})},body:b?JSON.stringify(b):undefined});return{s:r.status,j:await r.json().catch(()=>({}))}};
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
(async()=>{try{
 let r=await call('POST','/auth/register',{email:'smoke'+Date.now()+'@test.dev',password:'password1'});ok(r.s==200&&r.j.token,'register');const T=r.j.token;
 r=await call('POST','/auth/login',{email:'smoke'+Date.now()+'@test.dev',password:'bad'});ok(r.s==401,'bad login rejected');
 const text='Binary search is an algorithm that finds the position of a target value within a sorted array. It compares the target with the middle element and discards half of the remaining elements each step. The time complexity of binary search is logarithmic, which makes it far faster than linear search on large inputs. A hash table stores key and value pairs and uses a hash function to compute an index into an array of buckets. Collisions occur when two different keys produce the same index, and they are usually resolved with chaining or open addressing.';
 r=await call('POST','/generate',{text,n:4},T);ok(r.s==400,'rejects n<5');
 r=await call('POST','/generate',{text,n:41},T);ok(r.s==400,'rejects n>40');
 r=await call('POST','/generate',{text,n:6},T);ok(r.s==200&&r.j.questions.length>=4&&['ai','rules'].includes(r.j.source),'generate ('+r.j.source+') '+r.j.questions?.length+' qs');
 ok(r.j.limits&&r.j.limits.genRemaining===9&&r.j.limits.freeAiRemaining===(r.j.source=='ai'?2:3),'limits decremented: ai='+r.j.limits?.freeAiRemaining+' gen='+r.j.limits?.genRemaining);
 const rShort=await call('POST','/generate',{text:'Python loops and functions',n:5},T);ok(rShort.s==200&&rShort.j.questions.length>=4,'generate from short normal text ('+rShort.j.source+')');
 const qs=r.j.questions;r=await call('POST','/sessions',{title:'T',questions:qs,dur:10},T);ok(r.s==200&&/^\d{6}$/.test(r.j.code),'publish '+r.j.code);const code=r.j.code;
 r=await call('POST','/join',{code,name:'Ravi'});ok(r.s==200,'join');const d=r.j,id=d.sub.id;
 ok(!JSON.stringify(d.session).includes('"ans"')&&!JSON.stringify(d.session).includes('"kw"')&&!JSON.stringify(d.session).includes('tests'),'answers not leaked to student');
 const q=d.session.questions;const code_q=q.find(x=>x.type=='code');
 const answers={};for(const x of qs){if(x.type=='mcq')answers[x.id]=x.opts[x.ans];else if(x.type=='blank')answers[x.id]=x.ans;else if(x.type=='short')answers[x.id]=(x.kw||[]).join(' ');else answers[x.id]='function '+x.fn+'('+x.sig+'){ let lo=0,hi=arr.length-1;while(lo<=hi){const m=(lo+hi)>>1;if(arr[m]===target)return m;arr[m]<target?lo=m+1:hi=m-1}return -1}'}
 r=await call('PUT','/subs/'+id,{answers,qi:1});ok(r.s==200,'save answers');
 r=await call('POST','/subs/'+id+'/event',{k:'tab'});ok(r.s==200,'log event');
 if(code_q){r=await call('POST','/subs/'+id+'/run',{qid:code_q.id,code:answers[code_q.id]});ok(r.s==200&&r.j.results.every(Boolean),'run tests '+JSON.stringify(r.j.results))}
 r=await call('POST','/subs/'+id+'/submit');ok(r.s==200&&r.j.sub.status=='done'&&r.j.sub.pct>=99,'submit graded pct='+r.j.sub?.pct);
 r=await call('POST','/join',{code,name:'ravi'});ok(r.j.sub.status=='done'&&r.j.sub.review.length==qs.length,'rejoin returns finished result');
 r=await call('POST','/join',{code,name:'Mia'});const id2=r.j.sub.id;
 r=await call('PUT','/subs/'+id2,{answers:{},qi:0});r=await call('POST','/subs/'+id2+'/submit');ok(r.j.sub.pct==0,'empty submit scores 0');
 r=await call('POST','/subs/'+id2+'/practice');ok(r.s==200&&r.j.sub.practice&&r.j.session.questions.length==qs.length,'practice of missed');
 r=await call('GET','/sessions/'+code+'/subs',null,T);ok(r.j.subs.length==2&&r.j.subs.find(s=>s.name=='Ravi').events.length==1,'teacher sees 2 subs + events');
 r=await call('GET','/sessions/'+code+'/subs');ok(r.s==401,'student cannot read teacher data');
 r=await call('PATCH','/sessions/'+code,{open:false},T);r=await call('POST','/join',{code,name:'Late'});ok(r.s==403,'closed session blocks new joins');
 r=await call('GET','/history?ids='+[id,id2].join(','));ok(r.j.items.length==2,'history');
 r=await call('POST','/sessions',{title:'x',questions:[{type:'code',q:'x',fn:'a;process.exit()',sig:'',tests:[{in:[],out:1}]}]},T);ok(r.s==400,'malicious fn name rejected');
}catch(e){console.error('ERR',e);process.exitCode=1}process.exit()})();
