const {onCall,HttpsError}=require('firebase-functions/v2/https')
const {initializeApp}=require('firebase-admin/app')
const {getFirestore}=require('firebase-admin/firestore')
initializeApp()
const db=getFirestore()
const {check,roles,validate,authorize,transition,mail,validateInk}=require('./policy')
const {defineString}=require('firebase-functions/params')
const ownerParam=defineString('TRAINING_OWNER')

const config=db.doc('training2027/settings')
const centers=config.collection('centers')
const audit=config.collection('events')
const decode=s=>s.exists?JSON.parse(s.get('json')):null
const encode=o=>{
 const json=JSON.stringify(o)
 check(Buffer.byteLength(json)<900000,'Document too large. Reduce the number of rows.')
 return {json}
}
exports.training=onCall({region:'asia-southeast1',maxInstances:5},async req=>{
 try{
 const owner=ownerParam.value().trim().toLowerCase()
 check(mail(owner),'Set TRAINING_OWNER.')
 const root={email:owner,role:'Super Admin',active:true,centers:['*'],permissions:[]}
 const t=req.auth?.token,email=t?.email?.toLowerCase()
 if(!mail(email)||!t.email_verified||t.firebase?.sign_in_provider!=='google.com')throw new HttpsError('permission-denied','Use a verified @airasia.com Google account.')
 const {op,code,version,payload,revision}=req.data
 const pen=db.doc('trainingSignatures/'+req.auth.uid)
 return await db.runTransaction(async tx=>{
 const settings=decode(await tx.get(config))||{version:0,revision:0,basics:[],users:[root],codes:[]}
 settings.users=[root,...settings.users.filter(u=>u.role!=='Super Admin'&&u.email!==owner)]
 const actor=settings.users.find(u=>u.email===email)
 check(!actor||actor.active,'Account disabled.')
 const admin=email===owner
 const event=(action,details='')=>tx.create(audit.doc(),{at:new Date().toISOString(),cc:code||'',actor:email,action,details})
 if(op==='load'){
  const assigned=admin?settings.codes:settings.codes.filter(c=>actor?.centers.includes(c))
  const query=admin?null:await tx.get(centers.where('signers','array-contains',email))
  const ids=[...new Set([...assigned,...(query?.docs||[]).map(d=>d.id)])]
  check(admin||ids.length,'No assigned Cost Center or approval request.')
  const docs=ids.length?await tx.getAll(...ids.map(c=>centers.doc(c))):[]
  const logs=admin?(await tx.get(audit.orderBy('at','desc').limit(150))).docs.map(d=>d.data()):[]
  return {centers:docs.map(decode),users:admin?settings.users:[],user:{...(actor||{email,role:'Reviewer',permissions:[],active:true}),centers:ids,assigned},revision:settings.revision,version:settings.version,basics:settings.basics,audit:logs,ink:decode(await tx.get(pen))}
 }
 if(op==='initialize'||op==='users'||op==='basics'){
  check(admin&&settings.version===version,'Access denied or stale settings. Refresh.')
  if(op==='initialize'){
   check(!settings.codes.length&&Array.isArray(payload)&&payload.length>0&&payload.length<=200,'Registry already exists or invalid.')
   for(const {code:id,name,positions} of payload){
    check(typeof id==='string'&&/^\d{3,6}$/.test(id)&&!settings.codes.includes(id)&&typeof name==='string'&&name.trim()&&positions.length,'Invalid center.')
    const center={code:id,name,positions:positions.map((title,i)=>({title,id:id+'-'+i,active:true}))}
    const doc={center,courses:[],contacts:{},version:0,stage:'Draft',round:0}
    validate(doc,id)
    tx.create(centers.doc(id),{...encode(doc),signers:[]})
    settings.codes.push(id)
   }
  }else if(op==='users'){
   const list=payload.filter(u=>u.email!==owner)
   check(new Set(list.map(u=>u.email)).size===list.length,'Duplicate email.')
   for(const u of list)check(mail(u.email)&&u.email===u.email.toLowerCase()&&['Department Admin','Reviewer','Viewer'].includes(u.role)&&u.centers.every(c=>settings.codes.includes(c))&&Array.isArray(u.permissions)&&typeof u.active==='boolean','Invalid user or access scope.')
   settings.users=[root,...list]
  }else{
   for(const b of payload)check(/^[\w-]+$/.test(b.id)&&typeof b.name==='string'&&Number.isFinite(b.duration)&&b.duration>0&&(!b.interval||Number.isInteger(b.interval)),'Invalid central course.')
   settings.basics=payload;settings.revision++
  }
  settings.version++;tx.set(config,encode(settings));event(op);return settings.version
 }
 check(typeof code==='string'&&settings.codes.includes(code),'Unknown Cost Center.')
 const ref=centers.doc(code),doc=decode(await tx.get(ref))
 check(doc.version===version&&revision===settings.revision,'Matrix changed. Reload before continuing.')
 const allowed=p=>admin||actor?.centers.includes(code)&&actor.permissions.includes(p)
 if(op==='save'){
  authorize(doc,payload,allowed,admin)
  validate(payload,code)
  const {center,courses,contacts,imports}=payload
  Object.assign(doc,{center,courses,contacts,imports})
 }else{
  if(op==='sign'){
   validateInk(payload.ink)
   if(payload.remember)tx.set(pen,encode(payload.ink))
  }
  transition(doc,op,email,allowed,settings,payload)
 }
 doc.version++
 const record=encode(doc)
 tx.set(ref,{...record,signers:doc.stage==='Draft'?[]:roles.map(r=>doc.contacts[r+'Email'].toLowerCase())})
 if(op==='sign')tx.create(ref.collection('history').doc(),record)
 event(op,doc.stage+' · v'+doc.version+(op==='return'?' · '+doc.reason:''))
 return doc.version
 })
 }catch(err){if(err instanceof HttpsError)throw err;throw new HttpsError('failed-precondition',err.safe||'Could not process request. Check configuration or data.')}
})
