import assert from 'assert';
import {handle} from './api/admin.js';
import {handleCreate,handleList} from './api/order.js';
const db={ 'user:0100':JSON.stringify({phone:'0100',lab:'TEST Lab',name:'N',status:'approved',partnerId:5}), 'user:0200':JSON.stringify({phone:'0200',lab:'NoLink',name:'M',status:'approved'}) };
const sets={}; const lists={};
const rd=async(c)=>{ const [op,k,v]=c;
 if(op==='GET') return db[k]??null; if(op==='SET'){db[k]=v;return 'OK';}
 if(op==='INCR'){db[k]=(Number(db[k])||0)+1;return db[k];}
 if(op==='SADD'){(sets[k]??=new Set()).add(v);return 1;} if(op==='SREM'){sets[k]?.delete(v);return 1;} if(op==='SMEMBERS') return [...(sets[k]||[])];
 if(op==='LPUSH'){(lists[k]??=[]).unshift(v);return 1;} if(op==='LRANGE') return lists[k]||[];
 return 1; };
let drafts=0;
const odoo={ createDraft:async(a)=>({id:9,name:'S9',discounted:true,before:1250,after:1212.5}), orderStatuses:async()=>({9:{name:'S9',state:'sale',invoices:[]}}), reconcile:async(a)=>({numberGaps:[],appMissing:[]}), findPartners:async()=>[], getUid:async()=>1 };
const u1={phone:'0100',lab:'TEST Lab',name:'N'}, u2={phone:'0200',lab:'NoLink',name:'M'};
let [c,o]=await handleCreate({lines:[{id:1,name:'p',qty:2}]},u1,{redis:rd}); assert.equal(o.order.status,'received');
[c,o]=await handleCreate({lines:[]},u1,{redis:rd}); assert.equal(c,400);
await handleCreate({lines:[{id:2,qty:1}]},u2,{redis:rd});
[c,o]=await handle({action:'list_orders'},rd,()=>odoo); assert.equal(o.orders.length,2);
[c,o]=await handle({action:'accept_order',phone:'0200',id:1},rd,()=>odoo); assert.equal(o.error,'link_partner_first');
[c,o]=await handle({action:'accept_order',phone:'0100',id:1},rd,()=>odoo); assert.equal(c,200); assert.equal(o.odooName,'S9');
[c,o]=await handle({action:'accept_order',phone:'0100',id:1},rd,()=>odoo); assert.equal(c,409);
[c,o]=await handle({action:'decline_order',phone:'0200',id:1},rd,()=>odoo); assert.equal(c,200);
[c,o]=await handle({action:'list_orders'},rd,()=>odoo); assert.equal(o.orders.length,0);
[c,o]=await handleList(u1,{redis:rd,odoo}); assert.equal(o.orders[0].status,'confirmed');
[c,o]=await handleList(u2,{redis:rd,odoo}); assert.equal(o.orders[0].status,'declined');
[c,o]=await handle({action:'reconcile'},rd,()=>odoo); assert.equal(c,200);
console.log('order ok');
