/* Firestore adapter. Access is enforced by firestore.rules. */
function sparkApi(f,db,auth){
 const ref=(...p)=>f.doc(db,...p)
 const list=async path=>(await f.getDocsFromServer(f.collection(db,path))).docs
 const get=async r=>(await f.getDocFromServer(r)).data()
 const check=(ok,msg)=>{if(!ok)throw Error(msg)}
 const fresh=(a,b)=>check(a===b,'This version has changed. Reload before continuing.')
 const pack=JSON.stringify
 const lower=v=>String(v||'').trim().toLowerCase()
 const config=ref('tmSystem','settings')
 const centerRef=id=>ref('tmCenters',id)
 const roles=['Prepared','Reviewed','Approved']
 function decode(s){
  const x=s.data(),id=s.id
  const positions=JSON.parse(x.positions),courses=JSON.parse(x.courses)
  const ids=new Set()
  for(const item of [...positions,...courses]){
   check(typeof item.id==='string'&&/^[a-zA-Z0-9-]+$/.test(item.id)&&!ids.has(item.id),'Invalid record ID in '+id)
   ids.add(item.id)
  }
  for(const c of courses){
   check(c.cc===id&&typeof c.name==='string'&&Number.isFinite(c.duration)&&
    (c.interval===''||Number.isInteger(c.interval))&&!c.central,'Invalid course in '+id)
   delete c.readonly;delete c.existing
  }
  const signatures={}
  for(const [role,sig] of Object.entries(x.signatures)){
   signatures[role]=sig.method==="external"?{...sig,at:sig.at.toDate().toISOString()}:{email:sig.email,at:sig.at.toDate().toISOString(),ink:JSON.parse(sig.ink)}
  }
  return {...x,center:{code:id,name:x.name,positions},courses,imports:JSON.parse(x.imports)||undefined,signatures,
   basics:x.stage==='Draft'?undefined:JSON.parse(x.basics),revision:x.stage==='Draft'?undefined:x.revision}
 }
 async function read(email,uid){
  const profile=await get(ref('tmUsers',email))
  check(!profile||profile.active,'Account disabled.')
  const admin=profile?.role==='Super Admin'
  const assigned=admin?[]:(profile?.centers||[])
  const link=new URLSearchParams(location.search).get('cc')
  const ids=new Set(assigned)
  if(link&&/^\d{3,6}$/.test(link))ids.add(link)
  if(!admin&&!ids.size)return {employee:true,user:{email,role:'Viewer',assigned:[],centers:[],permissions:[]}}
  const settings=admin||assigned.length?await get(config):null
  const docs=admin?await list('tmCenters'):await Promise.all([...ids].map(id=>f.getDocFromServer(centerRef(id))))
  const centers=docs.filter(d=>d.exists()).map(decode).sort((a,b)=>a.center.code.localeCompare(b.center.code))
  const users=admin?(await list('tmUsers')).map(s=>s.data()):[]
  const logs=admin?(await f.getDocsFromServer(f.query(f.collection(db,'tmEvents'),f.orderBy('at','desc'),f.limit(150)))).docs:[]
  const ink=await get(ref('tmInk',uid))
  return {centers,users,user:{...(profile||{email,role:'Reviewer',active:true,permissions:[]}),assigned,centers:centers.map(d=>d.center.code)},
   audit:logs.map(s=>{const e=s.data();return {actor:e.actor,cc:e.code,at:e.at.toDate().toISOString(),action:e.before===e.after?'Update':e.before+' → '+e.after,details:'v'+e.version+(e.method==='external'?' · External approval · '+e.approver+' · '+e.reason:'')}}),
   version:settings?.version||0,revision:settings?.revision||0,basics:JSON.parse(settings?.basics||'[]'),ink:ink?JSON.parse(ink.ink):null}
 }
 return async ({op,code,version,revision,payload})=>{
  const who=auth.currentUser,email=lower(who?.email)
  check(who?.emailVerified&&validContactEmail(email),'Use a verified @airasia.com Google account.')
  if(op==='versions')return (await list('tmCenters/'+code+'/versions')).map(s=>{
   const v=s.data();return {...v,at:v.at.toDate().toISOString(),original:decode({id:code,data:()=>v.original})}
  }).sort((a,b)=>b.version-a.version)
  if(op==='portal')return (await list('tmPortal')).map(s=>({...s.data(),code:s.id}))
  if(op==='load')return read(email,who.uid)
  const event=f.doc(f.collection(db,'tmEvents'))
  return f.runTransaction(db,async tx=>{
   if(['center','bulk','users','basics','initialize'].includes(op)){
    const prev=(await tx.get(config)).data()||{version:0,revision:0,basics:'[]'}
    fresh(prev.version,version)
    if(op==='center'){
     const r=centerRef(code),current=(await tx.get(r)).data()
     const name=payload.name.trim()
     check(/^\d{3,6}$/.test(code)&&name&&name.length<=120,'Check code and name.')
     if(payload.create){
      check(!current,'Cost Center already exists.')
      const positions=payload.titles.map((title,i)=>({id:code+'-'+i,title,active:true}))
      tx.set(r,{name,positions:pack(positions),courses:'[]',imports:'null',contacts:{},stage:'Draft',version:0,round:0,reason:'',signatures:{},revision:0,basics:'[]',event:event.id})
     }else{
      check(current?.stage==='Draft','Only draft centers can be renamed.')
      fresh(current.version,payload.version)
      tx.update(r,{name,version:current.version+1,event:event.id})
     }
     tx.set(event,{at:f.serverTimestamp(),actor:email,code,version:current?current.version+1:0,before:current?.name||'New center',after:name})
     tx.update(config,{version:version+1})
     return version+1
    }else if(op==='initialize'){
     check(!prev.initialized&&payload.length>0&&payload.length<=200,'Check registry or refresh.')
     for(const c of payload){
      check(/^\d{3,6}$/.test(c.code)&&c.positions.length,'Invalid registry.')
      const positions=c.positions.map((title,i)=>({id:c.code+'-'+i,title,active:true}))
      tx.set(centerRef(c.code),{name:c.name,positions:pack(positions),courses:'[]',imports:'null',contacts:{},stage:'Draft',version:0,round:0,reason:'',signatures:{},revision:0,basics:'[]',event:''})
     }
     prev.initialized=true
    }else if(op==='users'||op==='bulk'){
     if(op==='bulk'){
      check(payload.length&&payload.length<=400,'Import up to 400 changes at a time.')
      const previous=await Promise.all(payload.map(u=>tx.get(ref('tmUsers',u.email))))
      check(payload.every((u,i)=>u.email!==email&&u.role!=='Super Admin'&&previous[i].data()?.role!=='Super Admin'),'Manage Super Admins individually.')
     }
     for(const u of payload){
      if(u.email===email)continue
      check(validContactEmail(u.email)&&(u.role==='Super Admin'?u.centers.length===1&&u.centers[0]==='*':u.centers.length>0&&u.centers.every(c=>/^\d{3,6}$/.test(c))&&u.permissions.includes('View Training Need')),'Check email, permissions and centers.')
      tx.set(ref('tmUsers',u.email),u)
     }
    }else{prev.basics=pack(payload);prev.revision++}
    tx.set(config,{...prev,version:version+1})
    tx.set(event,{at:f.serverTimestamp(),actor:email,code:'system',version:version+1,before:'Settings',after:op==='bulk'?'Import '+payload.length+' users':op})
    return version+1
   }
   const r=centerRef(code),d=(await tx.get(r)).data()
   fresh(d.version,version)
   const delta={version:version+1,event:event.id}
   if(op==='save'){
    validateContacts(payload.contacts)
    const contacts={...payload.contacts}
    for(const role of roles)if(contacts[role+'Email'])contacts[role+'Email']=lower(contacts[role+'Email'])
    if(canFor(code,'Edit draft'))Object.assign(delta,{courses:pack(payload.courses),contacts})
    if(canFor(code,'Manage positions'))delta.positions=pack(payload.center.positions)
    if(user.role==='Super Admin'||(user.role==='Department Admin'&&canFor(code,'Edit draft')))delta.imports=pack(payload.imports||null)
   }else if(op==='route'){
    const s=(await tx.get(config)).data()
    fresh(s.revision,revision)
    validateRoute(decode({id:code,data:()=>d}),JSON.parse(s.basics))
    Object.assign(delta,{stage:'Prepared',round:d.round+1,reason:'',basics:s.basics,revision:s.revision})
   }else if(op==='force'||op==='amend'){
    check(payload.reason?.trim().length>=5,'Enter a reason for this revision.')
    if(op==='force'){
     check(d.stage!=='Complete','This matrix is already complete.')
     if(d.stage==='Draft'){
      const s=(await tx.get(config)).data()
      fresh(s.revision,revision)
      Object.assign(delta,{basics:s.basics,revision:s.revision,round:d.round+1,reason:''})
     }
     const remaining=roles.filter(r=>!d.signatures[r]&&!d.exception?.[r])
     const steps=payload.single?[d.stage]:remaining
     check(steps.every(r=>remaining.includes(r))&&steps.length,'Check the current step.')
     delta.exception={...d.exception}
     for(const step of steps){
      const image=payload.images?.[step]||''
      check(!image||(/^data:image\/jpeg;base64,/.test(image)&&image.length<=135000),'Invalid attachment.')
      delta.exception[step]={image,at:f.serverTimestamp()}
     }
     delta.stage=payload.single?roles[roles.indexOf(d.stage)+1]||'Complete':'Complete'
    }else{
     check(d.stage==='Complete','Only completed matrices can be revised.')
     const items=JSON.parse(d.courses),course=items.find(c=>c.id===payload.id)
     check(course,'Select a department course.')
     const {name,duration,interval,recurrence,remark,positions}=payload
     check(name.trim()&&duration>0&&Number.isFinite(duration)&&['Periodic','One-time','Event-based'].includes(recurrence),'Check course details.')
     Object.assign(course,{name:name.trim(),duration,interval,recurrence,remark,positions})
     Object.assign(delta,{stage:'Complete',courses:pack(items),signedVersion:d.signedVersion||d.version})
     check(delta.courses!==d.courses,'No changes to save.')
    }
    const updated={...d,...delta}
    check(new TextEncoder().encode(pack(updated)).length<970000,'Reduce attachment size.')
    validateRoute(decode({id:code,data:()=>updated}),JSON.parse(updated.basics),true)
   }else if(op==='sign'||op==='external'){
    const external=op==='external'
    if(external)check(d.stage==='Approved'&&payload.reason?.trim().length>=5&&payload.image?.startsWith('data:image/jpeg;base64,'),'Check approval evidence and reference.')
    const ink=external?null:pack(payload.ink)
    check(external||ink.length<50000,'Please draw a shorter signature.')
    const signature={email,uid:who.uid,at:f.serverTimestamp(),...(external?{
     method:'external',approver:d.contacts.ApprovedEmail,reason:payload.reason.trim(),round:d.round,image:payload.image
    }:{ink})}
    if(external)check(new TextEncoder().encode(pack([d,signature])).length<990000,'Document too large. Use a smaller image.')
    delta.signatures={...d.signatures,[d.stage]:signature}
    delta.stage=roles[roles.indexOf(d.stage)+1]||'Complete'
    if(!external&&payload.remember)tx.set(ref('tmInk',who.uid),{ink})
   }else if(op==='return'||op==='reopen'){
    if(d.stage==='Complete')tx.delete(ref('tmPortal',code))
    tx.set(ref('tmCenters',code,'history',event.id),d)
    Object.assign(delta,{stage:'Draft',signatures:{},exception:{},signedVersion:0,reason:payload.reason.trim(),revision:0,basics:'[]'})
   }else throw Error('Unknown operation.')
    if(delta.stage==='Complete'){
     const current={...d,...delta}
     const publication=current.signedVersion?'Revised':Object.keys(current.exception||{}).length?'Completed':'Approved'
     const positions=JSON.parse(current.positions).filter(p=>p.active).map(({id,title})=>({id,title}))
     const courses=[]
     function publish(c,basic){
      const required=positions.filter(p=>basic||c.positions[p.id]==='Required').map(p=>p.id)
      if(required.length)courses.push({name:String(c.name),category:basic?'Company basic requirements':String(c.category),
       phase:String(c.phase||''),duration:String(c.duration||''),unit:String(c.unit||''),delivery:String(c.delivery||''),
       interval:String(c.interval||''),required})
     }
     JSON.parse(current.basics).filter(c=>c.active).forEach(c=>publish(c,true))
     JSON.parse(current.courses).forEach(c=>publish(c,false))
     tx.set(ref('tmPortal',code),{version:delta.version,name:d.name,positions,courses,publication})
    }
   tx.update(r,delta)
   if(op==='force'||op==='amend'){
    tx.set(ref('tmCenters',code,'versions',event.id),{actor:email,at:f.serverTimestamp(),operation:op,version:delta.version,reason:payload.reason.trim(),original:d})
   }else tx.set(event,{actor:email,at:f.serverTimestamp(),code,version:delta.version,before:d.stage,after:delta.stage||d.stage,
    ...(op==='external'?{method:'external',approver:d.contacts.ApprovedEmail,reason:payload.reason.trim()}:{} )})
   return delta.version
  })
 }
 function canFor(code,p){return user.role==='Super Admin'||user.assigned.includes(code)&&user.permissions.includes(p)}
 function validateRoute(d,basics,skipContacts=false){
  const contacts=d.contacts
  if(!skipContacts)check(roles.every(r=>contacts[r+'Name']?.trim()&&validContactEmail(contacts[r+'Email']))&&new Set(roles.map(r=>lower(contacts[r+'Email']))).size===3,'Set three distinct company emails and names in Edit Matrix.')
  for(const c of basics.filter(x=>x.active))check(c.recurrence==='Periodic'?Number.isInteger(c.interval)&&c.interval>0:!c.interval&&(c.recurrence!=='Event-based'||c.remark?.trim()),'Check company requirement: '+c.name)
  const positions=d.center.positions.filter(p=>p.active)
  check(positions.length&&(d.courses.length||basics.some(c=>c.active)),'Add courses and positions first.')
  for(const c of d.courses)check(![c.category,c.phase,c.recurrence,c.test,c.delivery,c.unit].includes('Pending')&&positions.every(p=>['Required','Not required'].includes(c.positions[p.id]))&&(c.recurrence==='Periodic'?c.interval>0:!c.interval)&&(c.recurrence!=='Event-based'||c.remark?.trim()),'Check assignments and conditions for '+c.name)
 }
}
if(typeof module!=='undefined')module.exports=sparkApi
