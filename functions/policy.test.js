const assert=require('node:assert/strict')
const {validate,authorize,transition,validateInk,mail,roles}=require('./policy')
const settings={basics:[{active:true}],revision:2}
const c={center:{code:'111',name:'A',positions:[{id:'111-0',title:'A',active:true}]},stage:'Draft',round:0,courses:[],contacts:{}}
for(const r of roles){c.contacts[r+'Name']=r;c.contacts[r+'Email']=r.toLowerCase()+'@airasia.com'}
const signer=i=>c.contacts[roles[i]+'Email']
const owner='manager@airasia.com',can=()=>true
const ink=[[[10,10],[20,20],[5,5]]]
validateInk(ink)
assert.throws(()=>validateInk([]))
assert.equal(mail('example@airasia.com.invalid'),false)
validate(c,'111')
assert.throws(()=>authorize(c,c,()=>false,false))
assert.throws(()=>transition(c,'route',owner,()=>false,settings,{}))
transition(c,'route',owner,can,settings,{})
assert.throws(()=>authorize(c,c,can,true))
const sign=i=>transition(c,'sign',signer(i),can,settings,{ink})
assert.throws(()=>sign(1))
assert.throws(()=>transition(c,'sign',owner,can,settings,{ink}))
sign(0);assert.throws(()=>sign(0));sign(1);sign(2)
assert.equal(c.stage,'Complete')
assert.throws(()=>sign(2))
assert.equal(Object.keys(c.signatures).length,3)
transition(c,'reopen',owner,can,settings,{reason:'revise'})
assert.deepEqual(c.signatures,{})
transition(c,'route',owner,can,settings,{})
sign(0)
transition(c,'return',signer(1),()=>false,settings,{reason:'change'})
assert.equal(c.stage,'Draft')
console.log('Approval order, signer identity, edit lock, return and reopen passed')
