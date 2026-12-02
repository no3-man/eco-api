import assert from 'assert';
import {handle} from './api/admin.js';
import {handleCreate} from './api/order.js';
const db={ 'user:0100':JSON.stringify({phone:'0100',lab:'TEST Lab',name:'N',status:'approved'}) };
const rd=async(c)=>{ if(c[0]==='GET') return db[c[1]]??null; if(c[0]==='SET'){db[c[1]]=c[2];return 'OK';} if(c[0]==='INCR'){db[c[1]]=(Number(db[c[1]])||0)+1;return db[c[1]];} return 1; };
const odoo={ findPartners:async()=>[{id:5,name:'x',phoneMatch:true}], createPartner:async()=>({id:77}), createDraft:async(a)=>({id:9,name:'S9',discounted:a.items[0].qty>2}), getUid:async()=>7, checkRights:async()=>({}), sampleProducts:async()=>[{id:1,name:'p',list_price:100}] };
let [c,o]=await handle({action:'create_partner',phone:'0100'},rd,()=>odoo); assert.equal(c,409); // phone exists in odoo
[c,o]=await handle({action:'link_partner',phone:'0100',partnerId:6},rd,()=>odoo); assert.equal(o.error,'not_a_candidate');
[c,o]=await handle({action:'link_partner',phone:'0100',partnerId:5},rd,()=>odoo); assert.equal(c,200);
[c,o]=await handle({action:'test_drafts',phone:'0100'},rd,()=>odoo); assert.equal(c,200); assert.equal(o.high.discounted,true); assert.equal(o.low.discounted,false);
const user={phone:'0100',lab:'TEST Lab',name:'N'};
[c,o]=await handleCreate({lines:[{id:1,qty:2}]},user,{redis:rd,odoo}); assert.equal(o.order.synced,true);
[c,o]=await handleCreate({lines:[{id:1,qty:2}]},user,{redis:rd,odoo:{createDraft:async()=>{throw new Error('boom')}}}); assert.equal(c,200); assert.equal(o.order.synced,false);
[c,o]=await handleCreate({lines:[]},user,{redis:rd}); assert.equal(c,400);
console.log('order ok');
