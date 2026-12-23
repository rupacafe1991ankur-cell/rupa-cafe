const {test} = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const {OAuth2Client} = require("google-auth-library");
const {replacePassword, readCredentials} = require("../../backend/services/customer-credentials");
Object.assign(process.env, {
  SUPABASE_URL:"https://example.invalid", SUPABASE_SERVICE_ROLE_KEY:"dummy", GOOGLE_CLIENT_ID:"", VERCEL:"1"
});
const db = require("../../database");
const app = require("../../backend/app");
const clientId = "12345-test.apps.googleusercontent.com";
const origin = "https://rupa-cafe.vercel.app";
const nonce = "abcd".repeat(12);

test("customer Google sign-in with isolated accounts and simulated Google tokens", async t => {
  const users = [{id:1,email:"Old_User@gmail.com",phone:"0000000001",name:"Existing",password:await bcrypt.hash("pass",4)}];
  const claims = {sub:"sub-one", email:"old_user@gmail.com", email_verified:true, nonce};
  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async ({idToken,audience}) => {
    assert.equal(audience,clientId);
    if (idToken !== "valid") throw Error("invalid");
    return {getPayload:()=>claims};
  });
  t.mock.method(db, "from", table => {
    assert.equal(table,"users");
    let list = users.slice(), change;
    return {
      select(){ return this; },
      in(k,values){list=list.filter(u=>values.includes(u[k]));return this;},
      eq(k,v){ list=list.filter(u=>u[k]===v); return this; },
      not(k,op,v){ assert.equal(op,"like"); list=list.filter(u=>!u[k].startsWith(v.slice(0,-1))); return this; },
      ilike(k,v){ list=list.filter(u=>u[k].toLowerCase()===v.replace(/\\_/g,"_")); return this; },
      limit(n){ return Promise.resolve({data:list.slice(0,n)}); },
      update(patch){ change=patch; return this; },
      maybeSingle(){ list.forEach(u=>Object.assign(u,change)); return Promise.resolve({data:list[0]}); },
      single(){ return Promise.resolve({data:list[0] && {...list[0]}}); },
      insert(row){users.push({...row,id:users.length+1});return Promise.resolve({error:null});}
    };
  });
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await require("node:events").once(server,"listening");
  const api="http://127.0.0.1:"+server.address().port+"/api/";
  const config=()=>fetch(api+"auth/google/config").then(r=>r.json());
  const post=async(data={},from=origin,path="auth/google")=>{
    const r=await fetch(api+path,{method:"POST",body:JSON.stringify({credential:"valid",nonce,...data}),
      headers:{origin:from,"Content-Type":"application/json"}});
    return {...await r.json(),status:r.status};
  };
  assert.deepEqual(await config(),{enabled:false});
  process.env.GOOGLE_CLIENT_ID=clientId;
  assert.deepEqual(await config(),{enabled:true,clientId});
  assert.equal((await post()).step,"link");
  assert.equal((await post({action:"link",password:"wrong"})).status,401);
  assert.equal((await post({action:"link",password:"pass"})).user.phone,"0000000001");
  assert.equal((await post()).user.email,users[0].email);
  const existing=await post({phone:users[0].phone,password:"pass"},origin,"login");
  assert.equal(existing.success,true);
  assert.ok(!("password" in existing.user));
  claims.sub="sub-two";
  assert.equal((await post()).status,409);
  claims.email="new@gmail.com";
  assert.equal((await post()).step,"register");
  assert.equal((await post({action:"register",phone:users[0].phone})).status,409);
  const result=await post({action:"register",phone:"0000000002",email:"forged@example.invalid"});
  assert.equal(result.user.email,claims.email);
  assert.equal(users.length,2);
  assert.deepEqual((await post()).user,result.user);
  assert.equal(readCredentials(users[1].password).hash,"");
  assert.equal(readCredentials(replacePassword(users[1].password,"hash")).sub,"sub-two");
});

test("disabled or invalid Google requests do not access the database", async t=>{
  const express=require("express");
  require("../../backend/middleware/auth").loginLimiter.resetKey("127.0.0.1");
  const service=express();
  service.use(express.json(),require("../../backend/routes/google"));
  const server=service.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await require("node:events").once(server,"listening");
  const endpoint="http://127.0.0.1:"+server.address().port+"/api/auth/google";
  const send=(credential,from=origin)=>fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json",origin:from},body:JSON.stringify({credential,nonce})});
  t.mock.method(OAuth2Client.prototype,"verifyIdToken",async({idToken})=>{
    if(idToken==="bad")throw Error("invalid token");
    return {getPayload:()=>({email:"u@gmail.com",sub:"123",email_verified:idToken!=="unverified",nonce:idToken==="replay"?"wrong":nonce})};
  });
  process.env.GOOGLE_CLIENT_ID="";
  assert.equal((await send("bad")).status,503);
  process.env.GOOGLE_CLIENT_ID=clientId;
  assert.equal((await send("bad","https://example.invalid")).status,403);
  for(const token of ["bad","unverified","replay"]) assert.equal((await send(token)).status,401);
});
