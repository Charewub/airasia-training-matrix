const roles=['Prepared','Reviewed','Approved']
const mail=s=>typeof s==='string'&&/^[a-z0-9._%+\-]+@airasia\.com$/i.test(s)
function check(ok,msg){if(!ok)throw Object.assign(Error(msg),{safe:msg})}
function validate(d,code){
 const ids=new Set(),titles=new Set()
 check(d.center.code===code&&typeof d.center.name==='string','Invalid center.')
 for(const p of [...d.center.positions,...d.courses]){
  check(typeof p.id==='string'&&/^[a-zA-Z0-9-]+$/.test(p.id)&&!ids.has(p.id),'Invalid ID.')
  ids.add(p.id)
 }
 for(const p of d.center.positions){
  const key=p.title.trim().replace(/\s+/g,' ').toLowerCase()
  check(key&&!titles.has(key)&&typeof p.active==='boolean','Duplicate position.');titles.add(key)
 }
 for(const c of d.courses)check(c.cc===code&&!c.central&&typeof c.name==='string'&&c.name.trim()&&['Mandatory by Function','Non-Mandatory','Pending'].includes(c.category)&&Number.isFinite(c.duration)&&c.duration>0&&(!c.interval||Number.isInteger(c.interval)&&c.interval>0)&&Object.values(c.positions).every(v=>['Required','Not required','Pending'].includes(v)),'Invalid course.')
 for(const r of roles)check(!d.contacts[r+'Email']||mail(d.contacts[r+'Email']),'Use @airasia.com for all contacts.')
}
function authorize(d,p,can,admin){
 check(d.stage==='Draft'&&(can('Edit draft')||can('Manage positions')),'Draft editing denied.')
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
 check(p.center.name===d.center.name&&(can('Manage positions')||same(d.center,p.center)),'Position access denied.')
 if(!can('Edit draft')){
  const copy=structuredClone(d.courses)
  for(const pos of p.center.positions)if(pos.active&&!d.center.positions.some(old=>old.id===pos.id&&old.active))for(const c of copy)c.positions[pos.id]='Pending'
  check(same(copy,p.courses)&&same(d.contacts,p.contacts),'Course access denied.')
 }
 check(admin||same(d.imports,p.imports),'Import access denied.')
}
function validateInk(ink){
 check(Array.isArray(ink)&&ink.length>0&&JSON.stringify(ink).length<50000&&ink.every(line=>Array.isArray(line)&&line.length&&line.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(n=>Number.isInteger(n)&&n>=0&&n<=600)))&&ink.some(l=>l.length>2),'Draw a signature.')
}
function transition(d,op,email,can,settings,p){
 const i=['Prepared','Reviewed','Approved'].indexOf(d.stage)
 if(op==='route'){
  check(can('Submit to TMC')&&d.stage==='Draft','Cannot initiate approval.')
  check(roles.every(r=>mail(d.contacts[r+'Email'])&&d.contacts[r+'Name']?.trim()),'Complete all three contacts.')
  check(new Set(roles.map(r=>d.contacts[r+'Email'].toLowerCase())).size===3,'Choose three different signers.')
  const active=d.center.positions.filter(p=>p.active)
  check(active.length&&(d.courses.length||settings.basics.some(b=>b.active)),'Add courses and positions.')
  for(const c of d.courses)check(['Initial','Recurrent','Refresher','Conversion','OJT','Other'].includes(c.phase)&&['Mandatory by Function','Non-Mandatory'].includes(c.category)&&['Hours','Days','Sectors'].includes(c.unit)&&['Yes','No'].includes(c.test)&&['On-site','eLearning','CBT','Blended','Flight','Other'].includes(c.delivery)&&['One-time','Periodic','Event-based'].includes(c.recurrence)&&active.every(x=>['Required','Not required'].includes(c.positions[x.id]))&&(c.recurrence==='Periodic'?c.interval>0:!c.interval)&&(c.recurrence!=='Event-based'||c.remark?.trim()),'Resolve incomplete courses before approval.')
  d.round++;d.stage=roles[0];d.signatures={};d.reason='';d.basics=settings.basics;d.revision=settings.revision
 }else if(op==='reopen'||op==='return'){
  check(op==='reopen'?can('Edit draft')&&d.stage!=='Draft':i>=0&&d.contacts[roles[i]+'Email'].toLowerCase()===email,'Cannot reopen.')
  check(p.reason?.trim(),'Enter a reason.')
  d.stage='Draft';d.reason=p.reason.trim();d.signatures={};delete d.basics;delete d.revision
 }else{
  check(op==='sign'&&i>=0&&d.contacts[roles[i]+'Email'].toLowerCase()===email,'Only the assigned signer can sign this step.')
  d.signatures[roles[i]]={email,at:new Date().toISOString(),ink:p.ink}
  d.stage=roles[i+1]||'Complete'
 }
}
module.exports={check,roles,mail,validate,authorize,validateInk,transition}
