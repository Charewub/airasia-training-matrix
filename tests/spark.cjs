const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing')
const f=require('firebase/firestore'),assert=require('assert/strict'),spark=require('../docs/spark')
const fs=require('fs')
global.location={search:''}
global.validContactEmail=v=>/@airasia\.com$/.test(v)
global.validateContacts=()=>{}
f.setLogLevel('silent')
async function main(){
const env=await initializeTestEnvironment({projectId:'demo-training',firestore:{rules:fs.readFileSync('firestore.rules','utf8'),host:'127.0.0.1',port:8787}})
try{
await env.clearFirestore()
const email=n=>n+'@airasia.com'
const profile={role:'Super Admin',email:email('owner'),permissions:[],active:true,centers:['*']}
await env.withSecurityRulesDisabled(async c=>{
 const db=c.firestore()
 await f.setDoc(f.doc(db,'tmSystem/owner'),{email:profile.email})
 await f.setDoc(f.doc(db,'tmUsers/'+profile.email),profile)
})
const actor=(n,verified=true)=>{
 const db=env.authenticatedContext(n,{email:email(n),email_verified:verified,firebase:{sign_in_provider:'google.com'}}).firestore()
 return {db,api:spark(f,db,{currentUser:{email:email(n),uid:n,emailVerified:true}})}
}
const owner=actor('owner'),admin=actor('dept'),a=actor('a'),b=actor('b'),c=actor('c'),other=actor('other')
const load=u=>u.api({op:'load'})
global.user=(await load(owner)).user
const code='111'
await owner.api({op:'initialize',version:0,payload:[{code,name:'One',positions:['A']},{code:'222',name:'Two',positions:['B']}]})
const access={email:email('dept'),role:'Department Admin',active:true,centers:[code],permissions:['View Training Need','Edit draft','Submit to TMC','Manage positions']}
await owner.api({op:'users',version:1,payload:[access]})
await owner.api({op:'basics',version:2,payload:[{active:true,name:'Orientation'}]})
global.user=(await load(admin)).user
const data=(await load(admin)).centers[0]
assert.equal(data.center.code,code)
const contacts={}
for(const [i,r] of ['Prepared','Reviewed','Approved'].entries()){contacts[r+'Name']=r;contacts[r+'Email']=email('abc'[i])}
const call=(who,op,version,payload={})=>who.api({op,code,version,revision:1,payload}).catch(e=>{e.message=op+' '+version+' '+e.message;throw e})
const writable={center:data.center,courses:[],contacts}
await call(admin,'save',0,writable)
await assert.rejects(call(admin,'save',0,writable))
await assertFails(f.getDoc(f.doc(admin.db,'tmCenters/222')))
await assertFails(f.getDoc(f.doc(actor('dept',false).db,'tmCenters/111')))
await assertFails(f.getDoc(f.doc(env.unauthenticatedContext().firestore(),'tmCenters/111')))
await assertFails(f.setDoc(f.doc(admin.db,'tmUsers/'+email('dept')),profile))
await call(admin,'route',1)
location.search='?cc=111'
await assert.rejects(load(other))
await load(a)
const pen={remember:true,ink:[[[1,2],[3,4],[5,6]]]}
await assert.rejects(call(b,'sign',2,pen))
await assert.rejects(call(admin,'save',2,writable))
await call(a,'sign',2,pen)
assert.deepEqual((await load(a)).ink,pen.ink)
await assertFails(f.getDoc(f.doc(b.db,'tmInk/a')))
await call(b,'sign',3,pen)
await call(c,'sign',4,pen)
assert.equal((await load(admin)).centers[0].stage,'Complete')
location.search=''
assert.equal((await load(other)).employee,true)
await assertFails(f.getDoc(f.doc(other.db,'tmCenters/111')))
await assertFails(f.setDoc(f.doc(other.db,'tmPortal/111'),{version:6}))
const published=async()=>{let doc;await env.withSecurityRulesDisabled(async ctx=>{doc=(await f.getDoc(f.doc(ctx.firestore(),'tmPortal/111'))).data()});return doc}
assert.deepEqual(Object.keys(await published()).sort(),['courses','name','positions','publication','version'])
assert.equal((await published()).courses[0].name,'Orientation')
if(Date.now()>=Date.parse('2027-01-01T00:00:00+07:00'))assert.equal((await other.api({op:'portal'})).length,1)
else await assert.rejects(other.api({op:'portal'}))
location.search='?cc=111'
await call(admin,'reopen',5,{reason:'Revise'})
assert.equal(await published(),undefined)
await assert.rejects(load(a))
await call(admin,'route',6)
await call(a,'return',7,{reason:'Return'})
assert.equal((await load(owner)).audit.length,11)
const imported={...writable,imports:{requests:[],at:'now'}}
global.user=(await load(admin)).user
await call(admin,'save',8,imported)
assert.equal((await load(admin)).centers[0].imports.at,'now')
await assert.rejects(admin.api({op:'save',code:'222',version:0,payload:imported}))
await assertFails(f.setDoc(f.doc(admin.db,'tmUsers/'+access.email),{...profile,email:access.email}))
const backup={...profile,email:email('other')}
await owner.api({op:'users',version:3,payload:[backup]})
assert.equal((await load(other)).centers.length,2)
await assertFails(f.updateDoc(f.doc(other.db,'tmUsers/'+backup.email),{active:false}))
await other.api({op:'users',version:4,payload:[{...profile,active:false}]})
await assert.rejects(load(owner))
await other.api({op:'users',version:5,payload:[{...profile,email:email('next')}]})
assert.equal((await load(actor('next'))).centers.length,2)
const manage=(who,version,payload)=>who.api({op:'center',code:'333',version,payload})
const newCC={create:true,name:'New team',titles:['Coordinator']}
await assert.rejects(manage(admin,6,newCC))
await manage(other,6,newCC)
await assert.rejects(manage(other,7,newCC))
await manage(other,7,{name:'Updated',version:0})
assert.equal((await load(other)).centers.find(x=>x.center.code==='333').center.name,'Updated')
const bulk=(who,payload)=>who.api({op:'bulk',version:8,payload})
const multi={...access,centers:['111','333']}
await assert.rejects(bulk(admin,[multi]))
await assert.rejects(bulk(other,[multi,{...access,email:profile.email}]))
await bulk(other,[multi,{...access,email:email('fresh')}])
assert.equal((await load(admin)).centers.length,2)
assert.equal((await load(actor('fresh'))).centers.length,1)
const proof={reason:'Signed approval reference 123',image:'data:image/jpeg;base64,/9j/'+'A'.repeat(700)}
await assert.rejects(call(other,'external',9,proof))
await call(admin,'route',9)
await assert.rejects(call(other,'external',10,proof))
await call(a,'sign',10,pen)
await assert.rejects(call(other,'external',11,proof))
await call(b,'sign',11,pen)
await assert.rejects(call(admin,'external',12,proof))
await assert.rejects(call(c,'external',12,proof))
await assert.rejects(call(other,'external',12,{...proof,image:'data:image/jpeg;base64,invalid'}))
await call(other,'external',12,proof)
const signed=(await load(other)).centers[0]
assert.equal(signed.stage,'Complete')
assert.equal(signed.signatures.Approved.email,email('other'))
assert.equal(signed.signatures.Approved.approver,email('c'))
assert.equal((await published()).version,13)
assert(!JSON.stringify(await published()).includes(proof.image))
await assert.rejects(call(other,'external',13,proof))
await call(admin,'reopen',13,{reason:'New revision'})
assert.equal(await published(),undefined)
const why={reason:'Emergency coverage'}
const course={id:'train',cc:code,name:'Safety',phase:'Initial',category:'Mandatory by Function',duration:2,unit:'Hours',delivery:'On-site',recurrence:'One-time',interval:'',test:'Yes',remark:'',positions:{'111-0':'Required'}}
global.user=(await load(admin)).user
await call(admin,'save',14,{...writable,courses:[course]})
await assert.rejects(call(admin,'force',15,why))
await call(other,'force',15,why)
assert.equal((await published()).publication,'Completed')
const amendment={...course,...why,duration:5}
await assert.rejects(call(admin,'amend',16,amendment))
await call(other,'amend',16,amendment)
await call(other,'amend',17,{...amendment,duration:6})
assert.equal((await published()).courses[1].duration,'6')
const versions=await other.api({op:'versions',code})
assert.equal(versions[1].original.courses[0].duration,2)
await assert.rejects(admin.api({op:'versions',code}))
await call(admin,'reopen',18,why)
await call(admin,'route',19)
await call(other,'force',20,{...why,single:true})
await call(other,'force',21,{...why,single:true})
await call(c,'sign',22,pen)
assert.equal((await published()).publication,'Completed')
await call(other,'amend',23,{...amendment,duration:7})
const revised=(await load(other)).centers[0]
assert.equal(revised.signedVersion,23)
assert.equal(revised.signatures.Approved.email,email('c'))
assert.equal((await published()).publication,'Revised')
await call(admin,'reopen',24,why)
await call(admin,'save',25,{...writable,contacts:{},courses:[course]})
await call(other,'force',26,{...why,images:{Prepared:proof.image,Reviewed:proof.image,Approved:proof.image}})
assert.equal((await load(other)).centers[0].exception.Prepared.image,proof.image)
assert(!JSON.stringify(await published()).includes(proof.image))
console.log('PASS emergency, corrections and archive')
console.log('PASS external approval')
console.log('PASS centers and bulk')
console.log('PASS backup succession, self protection, department imports')
console.log('PASS access isolation, version conflict, three signers, lock, personal ink, archive, reopen, return, audit')
}finally{await env.cleanup()}
}
main().catch(e=>{console.error(e.message.slice(0,1100));process.exitCode=1})



