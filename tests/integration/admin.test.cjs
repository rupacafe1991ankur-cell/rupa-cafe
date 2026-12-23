// In-memory admin test data. Never contact the cafe database or email provider.
Object.assign(process.env, {
  VERCEL:"1", SUPABASE_URL:"https://example.invalid", SUPABASE_SERVICE_ROLE_KEY:"dummy",
  ADMIN_USERNAME:"demo", ADMIN_PASSWORD:"local-demo", ADMIN_KEY:"fixture-only",
  BREVO_SMTP_LOGIN:"test@example.invalid", BREVO_SMTP_KEY:"dummy", SENDER_EMAIL:"sender@example.invalid",
  CLOUDINARY_API_KEY:"dummy", CLOUDINARY_API_SECRET:"dummy",
  CLOUDINARY_CLOUD_NAME:"dummy"
});
const db = require("../../database/config/supabase");
const orderId = Date.now();
const rows = {
  orders:[{id:orderId,customer:"Sample",phone:"0000000000",order_type:"delivery",delivery_charge:20,
    total:100,payment_method:"cod",payment_status:"Pending",status:"Pending",items:[{name:"Tea",qty:2,price:40}]},
    {id:orderId-1,order_type:"dinein",table_number:"7",total:40,status:"Cancelled",payment_status:"Paid"}],
  menu:[{id:1,name:"Tea",category:"Drinks",price:40,available:true}],
  points:[{phone:"0000000000",points:500}], coupons:[], users:[], notifications:[],
  reviews:[{id:3,name:"Guest",review:"Nice",approved:false}],
  site_settings:[{id:1,data:{name:"Sample Cafe",adminName:"Sample Admin",storeClosed:false,deliveryEnabled:true}}],
  hero_slides:[{id:1,title:"Visible",active:true,sort_order:3},{id:2,title:"Hidden",active:false,sort_order:5}]
};

db.from = table => {
  const filters = [];
  let patch, remove, sort, max;
  const query = {
    select() {return this;},
    in(k,values) {filters.push(r=>values.includes(r[k]));return this;},
    eq(k,v) {filters.push(r=>String(r[k])===String(v)); return this;},
    neq(k,v) {filters.push(r=>String(r[k])!==String(v)); return this;},
    order(k,{ascending=true}={}) {sort=(a,b)=>(a[k]-b[k])*(ascending?1:-1); return this;},
    limit(n) {max=n; return this;},
    insert(input) {
      for (const row of [input].flat()) rows[table].push({id:rows[table].length+1,...row});
      return this;
    },
    update(values) {patch=values;return this;},
    delete() {remove=true;return this;},
    single() {this.one=true;return this;},
    maybeSingle() {this.optional=true;return this;},
    then(resolve) {
      let data=rows[table].filter(row=>filters.every(fn=>fn(row)));
      if (sort) data.sort(sort);
      if (max) data=data.slice(0,max);
      if (patch) data.forEach(row=>Object.assign(row,patch));
      if (remove) rows[table]=rows[table].filter(row=>!data.includes(row));
      if (this.one && data.length!==1) return resolve({error:{message:"No matching row"}});
      resolve({data:this.one || this.optional ? data[0] || null : data});
    }
  };
  return query;
};
const app = require("../../backend/app");
const test = require("node:test");
const assert = require("node:assert/strict");
const Excel = require("exceljs");

test("admin panel", async t => {
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await require("node:events").once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port;
  let key;
  const cookies=new Map();
  function fixtureCustomer(phone) {
    const res=Object.create(app.response);
    res.req={secret:require("../../backend/middleware/session").digest("cookies")};
    res.append=(_,value)=>storeCookie(value);
    require("../../backend/middleware/session").issue(res,"customer",phone,60);
  }
  function storeCookie(value) {
    const pair=value.split(";")[0];
    const name=pair.split("=")[0];
    if (!name.endsWith("-admin")) cookies.set(name,pair);
  }
  const request=async(path,method="GET",body)=>{
    const response=await fetch(base+"/api/"+path,{
      method,headers:{"Content-Type":"application/json",cookie:[key,...cookies.values()].filter(Boolean).join("; ")},
      body:JSON.stringify(body)
    });
    for(const value of response.headers.getSetCookie()) storeCookie(value);
    return response;
  };
  const json=async (...args)=>(await request(...args)).json();
  async function adminLogin(){
    const r=await request("admin-login","POST",{username:"demo",password:"local-demo"});
    assert.deepEqual(await r.json(),{success:true});
    const cookie=r.headers.get("set-cookie");
    assert.match(cookie,/HttpOnly; Secure; SameSite=Lax/);
    return cookie.split(";")[0];
  }
  const save=async (...args)=>assert.equal((await json(...args)).success,true,args[0]);
  await t.test("login and restricted pages",async()=>{
    for (const page of ["login","orders","dashboard","menu","loyalty","reviews","coupons","site","hero"]) {
      const res=await fetch(base+"/admin/"+page+".html");
      assert.equal(res.status,200);
      const html=await res.text();
      for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Function(m[1]);
      for (const m of html.matchAll(/getElementById\("([^"]+)"\)/g)) assert.ok(html.includes('id="'+m[1]+'"'),page+" missing "+m[1]);
    }
    assert.equal((await request("orders")).status,401);
    assert.equal((await json("hero-slides")).data.length,1);
    key=await adminLogin();
    assert.ok(key);
  });
  await t.test("private routes require a valid role and matching account",async()=>{
    const old=await fetch(base+"/api/orders",{headers:{"x-admin-key":process.env.ADMIN_KEY}});
    assert.equal(old.status,401);
    assert.equal((await fetch(base+"/api/orders",{headers:{cookie:key+"x"}})).status,401);
    assert.equal((await fetch(base+"/api/admin-logout",{method:"POST",headers:{origin:"https://example.invalid",cookie:key}})).status,403);
    const admin=key;
    key=undefined;
    for (const path of ["my-orders/0000000000","notifications/0000000000","points/0000000000","favorites/0000000000","order/"+orderId,"invoice/"+orderId,"loyalty-leaderboard"]) assert.equal((await request(path)).status,401,path);
    fixtureCustomer("0000000099");
    assert.equal((await request("order/"+orderId+"/cancel","PUT")).status,404);
    assert.equal((await request("invoice/"+orderId)).status,404);
    assert.equal((await request("my-orders/0000000000")).status,403);
    assert.equal((await request("order","POST",{phone:"0000000000"})).status,403);
    assert.equal((await request("orders")).status,401);
    assert.equal((await request("customer-logout","POST")).status,200);
    assert.equal((await request("points/0000000099")).status,401);
    key=admin;
  });
  await t.test("image upload, validation and cleanup",async t=>{
    const cloud=require("cloudinary").v2;
    const {Writable}=require("node:stream");
    const image="https://example.invalid/test.png";
    const removed=[];
    t.mock.method(cloud.uploader,"upload_stream",(options,callback)=>new Writable({
      write(chunk,encoding,done){done();},
      final(done){
        callback(null,{public_id:"rupa-cafe/test",secure_url:image,bytes:68});
        done();
      }
    }));
    t.mock.method(cloud.uploader,"destroy",async id=>{removed.push(id);});
    function upload(type="image/png",price="40"){
      const form=new FormData();
      form.append("name","Sample");
      form.append("category","Drinks");
      form.append("price",price);
      form.append("available","true");
      form.append("image",new Blob([Buffer.from("89504e470d0a1a0a","hex")],{type}),"sample.png");
      return {method:"POST",headers:{cookie:key},body:form};
    }
    assert.equal((await fetch(base+"/api/upload-hero",upload("image/jpeg"))).status,415);
    const hero=await fetch(base+"/api/upload-hero",upload());
    assert.equal((await hero.json()).url,image);
    assert.equal((await fetch(base+"/api/upload-hero",upload("text/plain"))).status,415);
    assert.equal((await request("upload-hero","POST",{})).status,400);
    const update=await fetch(base+"/api/menu/1",{...upload(),method:"PUT"});
    assert.ok((await update.json()).success);
    assert.equal(rows.menu[0].image,image);
    assert.equal((await fetch(base+"/api/menu",upload("image/png","-1"))).status,400);
    assert.deepEqual(removed,["rupa-cafe/test"]);
  });
  await t.test("menu create, edit and delete",async()=>{
    const food={name:"Cake",category:"Sweet",price:60,available:true,popular:true,bestSeller:true,image:"/images/no-image.svg"};
    await save("menu","POST",food);
    const item=(await json("menu")).find(x=>x.name==="Cake");
    assert.ok(item.available && item.bestSeller && item.popular);
    assert.equal(item.image,food.image);
    await save("menu/"+item.id,"PUT",{...food,popular:false,image:"/test.png"});
    const edited=rows.menu.find(x=>x.id===item.id);
    assert.equal(edited.image,"/test.png");
    assert.ok(!edited.popular && edited.available && edited.best_seller);
    await save("menu/"+item.id,"DELETE");
    assert.equal(rows.menu.length,1);
  });
  await t.test("menu cleans missing descriptions without changing the stored photo",async()=>{
    const dish=rows.menu[0];
    const previous=dish.description;
    try {
      for(const [value,expected] of [[null,""],[" undefined ",""],["NULL",""],["  Masala tea  ","Masala tea"]]){
        dish.description=value;
        const [item]=await json("menu");
        assert.equal(item.desc,expected);
        assert.equal(item.description,expected);
        assert.equal(item.image,dish.image);
      }
    } finally {
      dish.description=previous;
    }
  });
  await t.test("orders, payment, status and loyalty",async()=>{
    const [o,second]=await json("orders");
    assert.equal(o.deliveryCharge,20);
    assert.equal(o.orderType,"delivery");
    assert.equal(second.tableNumber,"7");
    await save("orders/"+o.id+"/status","PUT",{status:"Preparing"});
    await save("orders/"+o.id+"/payment","PUT");
    assert.equal(rows.orders[0].payment_status,"Paid");
    assert.equal(rows.orders[0].status,"Preparing");
    assert.equal((await json("all-points"))[0].points,500);
  });
  await t.test("coupon analytics distinguishes a failed query from zero uses",async t=>{
    const from = db.from;
    t.mock.method(db, "from", table => table === "orders" ? {
      select: () => ({ neq: async () => ({data:null, error:{message:"offline"}}) })
    } : from(table));
    const response = await request("coupon-analytics");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).success, false);
  });

  await t.test("manual points changes require admin access and whole non-negative points",async()=>{
    fixtureCustomer("0000000000");
    const path = "points/0000000000";
    const initial = (await json(path)).points;
    const anonymous = await fetch(base+"/api/"+path, {
      method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify({points:7})
    });
    assert.equal(anonymous.status,401);
    for (const points of [-1, 0.5, null, "bad"]) {
      assert.equal((await request(path,"PUT",{points})).status,400);
    }
    assert.equal((await json(path)).points,initial);
    await save(path,"PUT",{points:0});
    assert.equal((await json(path)).points,0);
    await save(path,"PUT",{points:initial});
    const phone="0000000098";
    const target="points/"+phone;
    assert.equal((await request(target,"PUT",{points:100})).status,404);
    rows.users.push({phone});
    try {
      await save(target,"PUT",{points:100});
      assert.equal(rows.points.find(r=>r.phone===phone)?.points,100);
      await save(target,"PUT",{points:0});
      assert.deepEqual(rows.points.filter(r=>r.phone===phone),[{id:rows.points.length,phone,points:0}]);
    } finally {
      rows.users.pop();
      rows.points=rows.points.filter(r=>r.phone!==phone);
    }
  });

  await t.test("reviews and coupons",async()=>{
    const admin=key;
    key=undefined;
    assert.deepEqual(await json("reviews"),[]);
    assert.equal((await request("reviews","POST",{name:"Test",review:"  "})).status,400);
    key=admin;
    await save("reviews/3/approve","PUT");
    key=undefined;
    assert.equal((await json("reviews"))[0].id,3);
    key=admin;
    assert.equal((await json("reviews"))[0].approved,true);
    await save("reviews/3","DELETE");
    assert.equal(rows.reviews.length,0);
    const coupon={code:"tea",discount:10,minOrder:50,active:true};
    assert.equal((await request("coupons","POST",{...coupon,discount:110})).status,400);
    await save("coupons","POST",coupon);
    assert.equal((await json("coupons"))[0].minOrder,50);
    await save("coupons/TEA","DELETE");
    assert.equal(rows.coupons.length,0);
  });
  await t.test("slides and settings",async()=>{
    assert.equal((await json("hero-slides")).data.length,2);
    await save("hero-slides","POST",{title:"New"});
    assert.equal(rows.hero_slides.at(-1).sort_order,6);
    await save("hero-slides/reorder","PUT",{slides:[{id:2,sort_order:1}]});
    assert.equal((await json("hero-slides")).data[0].id,2);
    await save("hero-slides/2","PUT",{title:"Returned",active:true});
    await save("hero-slides/3","DELETE");
    await save("site","PUT",{storeClosed:true});
    await save("site","PUT",{deliveryEnabled:false});
    const site=await json("site");
    assert.ok(site.storeClosed && !site.deliveryEnabled && site.name==="Sample Cafe");
  });
  await t.test("report ranges and workbook data",async()=>{
    assert.equal((await request("download-report?period=custom&from=2026-01-02&to=2026-01-01")).status,400);
    for(const period of ["today","weekly","monthly","all","custom&from=2000-01-01&to=2099-12-31"]){
      const response=await request("download-report?period="+period);
      assert.equal(response.status,200);
      const book=new Excel.Workbook();
      await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
      assert.equal(book.worksheets.length,4);
      assert.equal(book.getWorksheet("Coupons").rowCount,1);
      assert.equal(book.worksheets[1].rowCount,3);
    }
  });
  await t.test("customer login, order, status changes, paid invoice and history",async t=>{
    const mail = require("nodemailer");
    const messages = [];
    let smtpUnavailable = false;
    t.mock.method(mail, "createTransport", options => {
      assert.equal(options.host,"smtp-relay.brevo.com");
      assert.equal(options.secure,true);
      assert.equal(options.port,465);
      assert.equal(options.auth.user,process.env.BREVO_SMTP_LOGIN);
      return {sendMail:async message => {
        if (smtpUnavailable) throw new Error("Test SMTP offline");
        return messages.push(message);
      }};
    });
    const admin = key;
    await save("site","PUT",{storeClosed:false});
    key = undefined;
    const customer = {name:"Sample", phone:"0000000001", email:"order@example.invalid", password:"test-only"};
    await save("register","POST",{...customer,phone:"0"+customer.phone});
    assert.equal(rows.users.at(-1).phone,customer.phone);
    assert.equal((await json("register","POST",{...customer,email:"duplicate@example.invalid"})).success,false);
    assert.equal((await json("register","POST",{...customer,phone:"0000000091"})).success,false);
    assert.equal((await request("register","POST",{...customer,phone:"12"})).status,400);
    const {user} = await json("login","POST",{phone:"0"+customer.phone,password:customer.password});
    assert.equal(user.phone,customer.phone);
    assert.equal((await request("login","POST",{email:customer.email,password:customer.password})).status,400);
    assert.equal((await request("login","POST",{phone:customer.phone})).status,400);
    assert.equal((await json("register","POST",{...customer,email:"repeat@example.invalid",phone:"0"+customer.phone})).success,false);
    const legacy = {name:"Legacy",phone:"09876543210",email:"legacy@example.invalid",password:rows.users.find(u=>u.phone===customer.phone).password};
    rows.users.push(legacy);
    try {
      for(const phone of ["9876543210",legacy.phone]){
        const signed=await json("login","POST",{phone,password:customer.password});
        assert.equal(signed.user.phone,legacy.phone);
        assert.equal((await request("points/9876543210")).status,200);
        assert.equal((await request("points/9876543211")).status,403);
      }
    } finally {rows.users.pop();}
    await save("login","POST",{phone:customer.phone,password:customer.password});
    assert.ok(!user.password);
    const {order} = await json("order","POST",{
      customer:user.name,phone:"0"+user.phone,items:[{id:1,qty:2}],
      orderType:"dinein",paymentMethod:"counter",tableNumber:"2",total:80
    });
    assert.equal(order.status,"Pending");
    key = admin;
    const path = "orders/"+order.id;
    assert.ok((await json("orders")).some(row=>row.id===order.id && row.tableNumber==="2"));
    assert.equal((await request(path+"/status","PUT",{status:"Out For Delivery"})).status,400);
    for (const status of ["Accepted","Preparing","Ready","Delivered"]) {
      await save(path+"/status","PUT",{status});
      key = undefined;
      const tracked=(await json("order/"+order.id)).order;
      assert.equal(tracked.status,status);
      assert.equal(tracked.table_number,"2");
      assert.equal(tracked.delivery_charge,0);
      key = admin;
    }
    const sent = messages.length;
    const notices = rows.notifications.length;
    await save(path+"/status","PUT",{status:"Delivered"});
    assert.equal(messages.length,sent);
    assert.equal(rows.notifications.length,notices);
    await save(path+"/payment","PUT");
    key = undefined;
    const history = await json("my-orders/"+user.phone);
    assert.equal(history.length,1);
    assert.equal(history[0].table_number,"2");
    assert.equal(history[0].payment_status,"Paid");
    assert.equal(history[0].status,"Delivered");
    assert.equal((await json("notifications/"+user.phone)).length,4);
    assert.equal((await json("points/"+user.phone)).points,8);
    const invoiceText = t.mock.method(require("pdfkit").prototype,"text");
    const pdf = await request("invoice/"+order.id);
    assert.equal(pdf.status,200);
    assert.equal(pdf.headers.get("content-type"),"application/pdf");
    assert.equal(pdf.headers.get("content-disposition"),"attachment; filename=invoice-"+order.id+".pdf");
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,4).toString(),"%PDF");
    assert.ok(invoiceText.mock.calls.some(call=>call.arguments[0]==="Order Type : Dine In · Table 2"));
    invoiceText.mock.restore();
    assert.equal(messages.length,5);
    assert.ok(messages.every(m=>m.html.includes("Dine In · Table 2")));
    assert.ok(messages.slice(1).every(m=>m.text.includes("Dine In · Table 2")));
    assert.deepEqual(messages.slice(1).map(m=>m.subject),
      ["Accepted","Preparing","Ready","Delivered"].map(status=>"Order #"+order.id+" · "+status));
    assert.ok(messages.slice(1).every(m=>m.text.includes(m.subject) && m.html.includes(String(order.id))));
    await save("send-otp","POST",{email:user.email});
    assert.equal(messages.length,6);
    assert.ok(messages.every(m=>m.to.address===user.email && m.from.address===process.env.SENDER_EMAIL));
    assert.match(messages[0].subject,/Confirmed/);
    assert.match(messages[4].subject,/Delivered/);
    assert.match(messages[5].subject,/Password Reset OTP/);
    const otp = messages[5].html.match(/\b\d{6}\b/)[0];
    await save("verify-otp","POST",{email:user.email,otp});
    const isolated=await fetch(base+"/api/reset-password",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:user.email,password:"other-password"})});
    assert.equal((await isolated.json()).success,false);
    await save("reset-password","POST",{email:user.email,password:"updated-test-password"});
    await save("login","POST",{phone:user.phone,password:"updated-test-password"});
    key = admin;
    await t.test("a mail outage reports a warning without undoing the saved status", async t=>{
      const sample = {id:order.id+9000,phone:user.phone,status:"Pending",order_type:"delivery"};
      const notices = rows.notifications.length;
      rows.orders.push(sample);
      smtpUnavailable=true;
      const logged=t.mock.method(console,"error",()=>{});
      try {
        const result=await json("orders/"+sample.id+"/status","PUT",{status:"Accepted"});
        assert.equal(result.success,true);
        assert.equal(result.emailStatus,"failed");
        assert.equal(sample.status,"Accepted");
        assert.equal(rows.notifications.length,notices+1);
        assert.equal(logged.mock.callCount(),1);
      } finally {
        smtpUnavailable=false;
        rows.orders.pop();
        rows.notifications.length=notices;
      }
    });
    const scenarios = [
      {type:"delivery",payment:"Pending",steps:[
        ["Accepted",/accepted your order/],["Preparing",/preparing your order/],
        ["Ready",/ready for dispatch/],["Out For Delivery",/on its way/],
        ["Delivered",/has been delivered/]
      ]},
      {type:"takeaway",payment:"Paid",steps:[
        ["Ready",/pickup at the counter/],["Cancelled",/confirm your refund/]
      ]},
      {type:"takeaway",payment:"Pending",customerCancel:true,steps:[
        ["Cancelled",/No payment is due/]
      ]}
    ];
    for (const [index,scenario] of scenarios.entries()) {
      await t.test(scenario.type+" "+scenario.payment+" sends matching HTML and text exactly once per update", async () => {
        const sample = {id:order.id+10000+index,phone:user.phone,total:0,status:"Pending",
          order_type:scenario.type,payment_status:scenario.payment};
        const notices = rows.notifications.length;
        rows.orders.push(sample);
        try {
          for (const [status,expected] of scenario.steps) {
            const update = scenario.customerCancel
              ? () => json("order/"+sample.id+"/cancel","PUT")
              : () => json("orders/"+sample.id+"/status","PUT",{status});
            const count = messages.length;
            assert.equal((await update()).emailStatus,"accepted");
            const retry = await update();
            assert.ok(status==="Cancelled" ? retry.alreadyCancelled : retry.unchanged);
            assert.equal(messages.length,count+1);
            const sent = messages.at(-1);
            assert.equal(sent.to.address,user.email);
            assert.equal(sent.from.address,process.env.SENDER_EMAIL);
            assert.equal(sent.subject,"Order #"+sample.id+" · "+status);
            assert.ok(sent.text.includes(sent.subject));
            assert.ok(sent.html.includes("Order #"+sample.id) && sent.html.includes(status));
            assert.match(sent.text,expected);
            assert.match(sent.html,expected);
          }
          const endpoint = "orders/"+sample.id+"/cancellation-email";
          const snapshot = JSON.stringify(rows);
          assert.equal((await fetch(base+"/api/"+endpoint,{method:"POST"})).status,401);
          if (scenario.steps.at(-1)[0] === "Cancelled") {
            assert.equal((await json(endpoint,"POST",{})).emailStatus,"accepted");
            assert.match(messages.at(-1).subject, /Cancelled/);
          } else {
            assert.equal((await request(endpoint,"POST",{})).status,409);
          }
          assert.equal(JSON.stringify(rows), snapshot);
          assert.equal(rows.notifications.length,notices+scenario.steps.length);
        } finally {
          rows.orders.pop();
          rows.notifications.length=notices;
        }
      });
    }
  });
  await t.test("delivery availability, distance, COD and customer tracking",async()=>{
    const admin = key;
    fixtureCustomer("0000000002");
    const body={customer:"Sample",phone:"0000000002",items:[{id:1,qty:2}],orderType:"delivery",
      paymentMethod:"cod",latitude:29.685183,longitude:77.6743935,total:100};
    await save("site","PUT",{storeClosed:false,deliveryEnabled:false});
    key=undefined;
    const settings=rows.site_settings;
    try {
      rows.site_settings=[];
      assert.equal((await request("order","POST",body)).status,503);
    } finally {
      rows.site_settings=settings;
    }
    assert.match((await json("order","POST",body)).message,/unavailable/);
    key=admin;
    await save("site","PUT",{deliveryEnabled:true});
    key=undefined;
    assert.match((await json("order","POST",{...body,latitude:30})).message,/2 km/);
    const longerTrip=await json("order","POST",{...body,latitude:29.697183,total:110});
    assert.equal(longerTrip.order.deliveryCharge,30);
    assert.equal(longerTrip.order.total,110);
    const {order}=await json("order","POST",body);
    assert.equal(order.deliveryCharge,20);
    for(const status of ["Accepted","Preparing","Ready","Out For Delivery","Delivered"]){
      key=admin;
      await save("orders/"+order.id+"/status","PUT",{status});
      key=undefined;
      assert.equal((await json("order/"+order.id)).order.status,status);
    }
    key=admin;
    await save("orders/"+order.id+"/payment","PUT");
    key=undefined;
    assert.equal((await json("order/"+order.id)).order.payment_status,"Paid");
  });
  await t.test("takeaway ignores stale delivery details and supports counter pickup only",async()=>{
    const phone="0000000003";
    fixtureCustomer(phone);
    const {order}=await json("order","POST",{
      customer:"Pickup",phone,items:[{id:1,qty:1}],orderType:"takeaway",paymentMethod:"counter",
      tableNumber:"4",address:"old",landmark:"old",latitude:29.7,longitude:77.67,deliveryCharge:30,total:40
    });
    assert.equal(order.total,40);
    assert.equal(order.deliveryCharge,0);
    for(const field of ["address","landmark","latitude","longitude","tableNumber"]) assert.equal(order[field],"");
    const path="orders/"+order.id;
    key=await adminLogin();
    for(const status of ["Accepted","Preparing","Ready"]) await save(path+"/status","PUT",{status});
    assert.equal((await request(path+"/status","PUT",{status:"Out For Delivery"})).status,400);
    const ready=(await json("order/"+order.id)).order;
    assert.equal(ready.status,"Ready");
    assert.equal(ready.payment_status,"Pay At Counter");
    await save(path+"/payment","PUT");
    await save(path+"/status","PUT",{status:"Delivered"});
    key=undefined;
    const [history]=await json("my-orders/"+phone);
    assert.equal(history.order_type,"takeaway");
    assert.equal(history.status,"Delivered");
    assert.equal(history.payment_status,"Paid");
    const notices=await json("notifications/"+phone);
    assert.equal(notices.length,4);
    assert.ok(notices.some(n=>n.message.includes("ready for pickup")));
  });
  await t.test("customer and admin cancellation reverse points once and exclude cancelled sales",async()=>{
    const phone="0000000004";
    fixtureCustomer(phone);
    rows.points.push({phone,points:100});
    const admin=await adminLogin();
    key=admin;
    const initial=(await json("dashboard-stats")).totalRevenue;
    for(const byAdmin of [false,true]){
      key=undefined;
      const {order}=await json("order","POST",{phone,customer:"Cancellation",orderType:"takeaway",
        paymentMethod:"counter",items:[{id:1,qty:1}],loyaltyDiscount:byAdmin?10:0});
      assert.equal((await json("points/"+phone)).points,byAdmin?3:104);
      const path="orders/"+order.id+"/status";
      const customerPath="order/"+order.id+"/cancel";
      if(byAdmin){
        key=admin;
        await save(path,"PUT",{status:"Accepted"});
        await save("orders/"+order.id+"/payment","PUT");
        key=undefined;
        assert.equal((await request(customerPath,"PUT")).status,409);
        key=admin;
      }
      const cancel=()=>byAdmin?json(path,"PUT",{status:"Cancelled"}):json(customerPath,"PUT");
      assert.ok((await cancel()).success);
      assert.ok((await cancel()).alreadyCancelled);
      key=undefined;
      assert.equal((await json("points/"+phone)).points,100);
      assert.equal((await json("order/"+order.id)).order.status,"Cancelled");
      key=admin;
      assert.equal((await request(path,"PUT",{status:"Ready"})).status,409);
      assert.equal((await request("orders/"+order.id+"/payment","PUT")).status,409);
      assert.equal((await json("dashboard-stats")).totalRevenue,initial);
    }
    const book=new Excel.Workbook();
    await book.xlsx.load(Buffer.from(await (await request("download-report?period=all")).arrayBuffer()));
    assert.equal(book.getWorksheet("Summary").getCell("B8").value,initial);
    assert.equal(book.getWorksheet("Summary").getCell("B6").value,rows.orders.filter(o=>o.status==="Cancelled").length);
    const cancelledRows = book.getWorksheet("Orders").getSheetValues().filter(r => r[3] === phone);
    assert.deepEqual(cancelledRows.map(r => r[10]).sort(), ["Cancelled", "Paid - Check refund"]);
    assert.ok(cancelledRows.every(r => r[14] === 0 && r[15] === 0));
    assert.equal((await json("notifications/"+phone)).filter(n=>n.message.includes("cancelled")).length,2);
  });
  await t.test("coupon and points stack, reconcile in reports and reverse on cancellation",async t=>{
    const phone="0000000005";
    fixtureCustomer(phone);
    const admin=await adminLogin();
    key=admin;
    const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"}).format(new Date());
    await save("coupons","POST",{code:"combo",discount:15,minOrder:100,active:true,expiry:today});
    await save("coupons","POST",{code:"old",discount:15,minOrder:100,active:true,expiry:"2000-01-01"});
    const offers=await json("coupons");
    assert.equal(offers.find(c=>c.code==="COMBO").active,true);
    assert.equal(offers.find(c=>c.code==="OLD").active,false);
    rows.points.push({phone,points:200});
    async function summary(expectedUse=0){
      const book=new Excel.Workbook();
      await book.xlsx.load(Buffer.from(await (await request("download-report?period=all")).arrayBuffer()));
      const usage=book.getWorksheet("Coupons").getSheetValues().slice(2).find(r=>r[1]==="COMBO");
      assert.equal(usage[4],expectedUse);
      const lines=book.getWorksheet("Orders").getSheetValues().slice(2);
      const totals=[8,9,10,11,12,13,14].map(i=>book.getWorksheet("Summary").getCell("B"+i).value);
      for(const [column,index] of [[15,0],[12,3],[13,4],[14,5]]){
        assert.equal(lines.reduce((sum,row)=>sum+row[column],0),totals[index]);
      }
      for(const row of lines.filter(r=>r[3]===phone)){
        assert.equal(row[6],82);
        assert.deepEqual(row.slice(12,16),row[8]==="Cancelled"?[0,0,0,0]:[18,20,200,82]);
      }
      return totals;
    }
    const base=await summary();
    key=undefined;
    const body={phone,customer:"Combo",orderType:"takeaway",paymentMethod:"counter",items:[{id:1,qty:3}],
      total:82,coupon:"combo",loyaltyDiscount:20};
    assert.equal((await request("order","POST",{...body,coupon:"old"})).status,409);
    assert.equal((await request("order","POST",{...body,items:[{id:1,qty:2}],total:60})).status,409);
    assert.equal((await json("points/"+phone)).points,200);
    const {order}=await json("order","POST",body);
    assert.equal(order.couponDiscount,18);
    assert.equal(order.total,82);
    assert.equal((await json("points/"+phone)).points,8);
    key=admin;
    await save("orders/"+order.id+"/payment","PUT");
    assert.equal((await json("coupon-analytics")).COMBO,1);
    assert.deepEqual((await summary(1)).map((v,i)=>v-base[i]),[82,82,0,18,20,200,1]);
    await save("orders/"+order.id+"/status","PUT",{status:"Cancelled"});
    assert.deepEqual(await summary(),base);
    const pdfText = t.mock.method(require("pdfkit").prototype,"text");
    const cancelledInvoice = await request("invoice/"+order.id);
    assert.equal(Buffer.from(await cancelledInvoice.arrayBuffer()).subarray(0,4).toString(),"%PDF");
    const lines = pdfText.mock.calls.map(call=>call.arguments[0]);
    pdfText.mock.restore();
    for (const line of ["ORDER CANCELLED","PAID","Coupon COMBO: -Rs 18","Original total: Rs 82",
      "Points returned: 200","Earned points reversed: 8","Amount due: Rs 0"]) {
      assert.ok(lines.includes(line),line);
    }
    assert.ok(lines.some(line=>line.includes("confirm the refund")));
    assert.equal((await json("points/"+phone)).points,200);
    assert.equal((await json("coupon-analytics")).COMBO,undefined);
    key=undefined;
    const pending=(await json("order","POST",body)).order;
    assert.equal((await json("points/"+phone)).points,8);
    await save("order/"+pending.id+"/cancel","PUT");
    assert.ok((await json("order/"+pending.id+"/cancel","PUT")).alreadyCancelled);
    assert.equal((await json("points/"+phone)).points,200);
    key=admin;
    assert.deepEqual(await summary(),base);
    assert.equal((await json("coupon-analytics")).COMBO,undefined);
    await t.test("account reorder uses current menu and only the new sale counts",async()=>{
      key=undefined;
      const history=await json("my-orders/"+phone);
      const original=history.find(o=>o.id===pending.id);
      assert.equal(original.status,"Cancelled");
      original.items[0].price=35;
      const storage=new Map();
      const context={
        window:{location:{}}, localStorage:{getItem:()=>null},
        confirm:message=>{assert.match(message,/₹35 → ₹40/);return true;},
        sessionStorage:{setItem:(k,v)=>storage.set(k,v)},
        fetch:path=>request(path.slice("/api/".length)), history
      };
      const source=require("node:fs").readFileSync(require.resolve("../../frontend/customer/js/account.js"),"utf8");
      require("node:vm").runInNewContext(source+"\ncustomerOrders=history;",context);
      await context.reorder(original.id);
      assert.equal(context.window.location.href,"/#cartSection");
      const restored=JSON.parse(storage.get("reorderCheckout"));
      assert.equal(restored.type,"takeaway");
      assert.equal(restored.cart[0].price,40);
      assert.equal(restored.cart[0].qty,3);
      assert.equal(restored.coupon,undefined);
      assert.equal(restored.loyaltyDiscount,undefined);
      const fresh=(await json("order","POST",{...body,items:restored.cart,orderType:restored.type})).order;
      assert.notEqual(fresh.id,original.id);
      assert.equal(fresh.total,82);
      assert.equal((await json("points/"+phone)).points,8);
      key=admin;
      await save("orders/"+fresh.id+"/payment","PUT");
      await save("orders/"+fresh.id+"/status","PUT",{status:"Delivered"});
      assert.equal((await json("order/"+original.id)).order.status,"Cancelled");
      assert.equal((await json("coupon-analytics")).COMBO,1);
      assert.deepEqual((await summary(1)).map((v,i)=>v-base[i]),[82,82,0,18,20,200,1]);
    });
  });
  await t.test("Delivered reorder checks changed prices, unavailable items and stale checkout",async()=>{
    const history=[{id:77,status:"Delivered",order_type:"takeaway",items:[
      {id:1,name:"Tea",price:35,qty:2},{id:2,name:"Toast",price:30,qty:1}
    ]}];
    const menu=[{id:1,name:"Tea",price:40,available:true},{id:2,name:"Toast",price:30,available:true}];
    let checkout, message, accept=false;
    const context={history,window:{location:{}},localStorage:{getItem:()=>null},
      sessionStorage:{setItem:(k,v)=>{checkout=JSON.parse(v);}},
      fetch:async()=>({ok:true,json:async()=>menu}),
      alert:m=>{message=m;},confirm:m=>{message=m;return accept;}
    };
    const source=require("node:fs").readFileSync(require.resolve("../../frontend/customer/js/account.js"),"utf8");
    require("node:vm").runInNewContext(source+"\ncustomerOrders=history;",context);
    await context.reorder(77);
    assert.match(message,/₹35 → ₹40/);
    assert.match(message,/₹110/);
    assert.equal(checkout,undefined);
    accept=true;
    menu[1].available=false;
    await context.reorder(77);
    assert.match(message,/Toast is unavailable/);
    assert.match(message,/₹80/);
    assert.equal(checkout.cart.length,1);
    assert.equal(checkout.cart[0].qty,2);
    checkout=undefined;
    menu[0].available=false;
    await context.reorder(77);
    assert.match(message,/No items available/);
    assert.equal(checkout,undefined);
    assert.equal(history[0].items[0].price,35);
    fixtureCustomer("0000000005");
    const stale={phone:"0000000005",orderType:"takeaway",paymentMethod:"counter",items:[history[0].items[0]]};
    assert.equal((await request("order","POST",stale)).status,409);
    assert.equal((await request("order","POST",{...stale,items:[history[0].items[1]]})).status,400);
  });
  await t.test("reorder uses the new price for coupon eligibility and preserves both sales",async()=>{
    const phone="0000000006";
    fixtureCustomer(phone);
    rows.points.push({phone,points:200});
    const admin=await adminLogin();
    key=admin;
    const before=(await json("dashboard-stats")).totalRevenue;
    await save("coupons","POST",{code:"PRICE15",discount:15,minOrder:100,active:true});
    const complete=async id=>{
      key=admin;
      await save("orders/"+id+"/payment","PUT");
      await save("orders/"+id+"/status","PUT",{status:"Delivered"});
    };
    key=undefined;
    const body={phone,customer:"Price test",orderType:"takeaway",paymentMethod:"counter",
      items:[{id:1,price:40,qty:2}],total:80};
    assert.equal((await request("order","POST",{...body,coupon:"PRICE15"})).status,409);
    const first=(await json("order","POST",body)).order;
    await complete(first.id);
    assert.equal((await json("points/"+phone)).points,208);
    rows.menu[0].price=55;
    try {
      key=undefined;
      const reorder={...body,coupon:"PRICE15",loyaltyDiscount:20,total:73};
      assert.equal((await request("order","POST",reorder)).status,409);
      assert.equal((await json("points/"+phone)).points,208);
      const second=(await json("order","POST",{...reorder,items:[{id:1,price:55,qty:2}]})).order;
      assert.equal(second.couponDiscount,17);
      assert.equal(second.total,73);
      await complete(second.id);
      assert.equal((await json("points/"+phone)).points,15);
      assert.equal((await json("coupon-analytics")).PRICE15,1);
      assert.equal((await json("dashboard-stats")).totalRevenue-before,153);
      const book=new Excel.Workbook();
      await book.xlsx.load(Buffer.from(await (await request("download-report?period=today")).arrayBuffer()));
      const lines=book.getWorksheet("Orders").getSheetValues().slice(2).filter(r=>r[3]===phone);
      assert.equal(lines.length,2);
      assert.deepEqual(lines.find(r=>r[1]===first.id).slice(12,18),[0,0,0,80,80,0]);
      assert.deepEqual(lines.find(r=>r[1]===second.id).slice(12,18),[17,20,200,73,110,0]);
    } finally {
      rows.menu[0].price=40;
    }
  });
  await t.test("partial reorder checks coupon minimum before points and updates on quantity changes",async()=>{
    const phone="0000000007";
    fixtureCustomer(phone);
    rows.points.push({phone,points:212});
    const admin=await adminLogin();
    key=admin;
    await save("coupons","POST",{code:"PARTIAL",discount:15,minOrder:100,active:true});
    key=undefined;
    const food={id:71,name:"Sandwich",available:true,price:50,qty:1};
    const missing={id:72,name:"Shake",available:false,price:70,qty:1};
    rows.menu.push(food,missing);
    const body={phone,customer:"Partial",orderType:"takeaway",paymentMethod:"counter",
      coupon:"PARTIAL",loyaltyDiscount:20};
    assert.equal((await request("order","POST",{...body,items:[food,missing],total:82})).status,400);
    assert.equal((await request("order","POST",{...body,items:[food],total:30})).status,409);
    assert.equal((await json("points/"+phone)).points,212);
    const elements={};
    const getElementById=id=>elements[id]??={style:{},value:""};
    getElementById("couponCode").value="partial";
    let message;
    const context={cart:[{...food}],document:{getElementById},availablePoints:212,
      pointsDiscount:0,discount:0,currentCoupon:null,appliedCoupon:"",subtotal:0,
      fetch:path=>request(path.slice(5)),alert:m=>{message=m;}};
    const source=require("node:fs").readFileSync(require.resolve("../../frontend/customer/js/app.js"),"utf8");
    require("node:vm").runInNewContext(source.slice(source.indexOf("function renderCart()"),source.indexOf("function getLocation()")),context);
    await context.applyCoupon();
    assert.match(message,/Add ₹50 more/);
    context.cart[0].qty=2;
    await context.applyCoupon();
    context.pointsDiscount=20;
    context.renderCart();
    assert.equal(elements.total.innerText,65);
    context.cart[0].qty=1;
    context.renderCart();
    assert.equal(context.appliedCoupon,"");
    assert.match(elements.discountText.innerText,/Add ₹50 more/);
    assert.equal(elements.total.innerText,30);
    context.cart[0].qty=2;
    context.renderCart();
    assert.equal(context.appliedCoupon,"PARTIAL");
    const {order}=await json("order","POST",{...body,items:context.cart,total:elements.total.innerText});
    assert.equal(order.couponDiscount,15);
    assert.equal(order.total,65);
    assert.equal((await json("points/"+phone)).points,18);
  });
  await t.test("review draft survives a failed submission and clears on success",async()=>{
    const source=require("node:fs").readFileSync(require.resolve("../../frontend/customer/js/app.js"),"utf8");
    const fields={reviewName:{value:"Guest"},reviewTextBox:{value:"Good tea"},reviewRating:{value:"⭐⭐⭐⭐"},reviewSubmit:{},reviewFeedback:{}};
    const ctx={document:{getElementById:k=>fields[k]},fetch:async()=>{throw Error("offline");}};
    require("node:vm").runInNewContext(source.slice(source.indexOf("async function submitReview()"),source.indexOf("async function loadReviews()")),ctx);
    await ctx.submitReview();
    assert.equal(fields.reviewTextBox.value,"Good tea");
    assert.equal(fields.reviewSubmit.disabled,false);
    ctx.fetch=async()=>({ok:true,json:async()=>({success:true})});
    await ctx.submitReview();
    assert.equal(fields.reviewTextBox.value,"");
    assert.match(fields.reviewFeedback.textContent,/approval/);
  });
  await t.test("delivery-off storefront uses the visible hero image and skips delivery promotions",async()=>{
    const source=require("node:fs").readFileSync(require.resolve("../../frontend/customer/js/app.js"),"utf8");
    const fields={heroSlideImg:{},sliderTitle:{},sliderText:{}};
    const ctx={window:{deliveryEnabled:false},heroSlides:[],heroIndex:0,heroInterval:null,setInterval:()=>1,
      document:{getElementById:k=>fields[k],querySelector:()=>null},
      fetch:async()=>({json:async()=>({success:true,data:[{title:"Fast Delivery",image:"delivery.jpg"},{title:"Coffee",image:"coffee.jpg"}]})})};
    require("node:vm").runInNewContext(source.slice(source.indexOf("async function loadHeroSlides()"),source.indexOf("function applyAvailability")),ctx);
    await ctx.loadHeroSlides();
    assert.equal(fields.heroSlideImg.src,"coffee.jpg");
    assert.equal(ctx.heroSlides.length,1);
  });
  await t.test("sitemap pages resolve locally",async()=>{
    const xml=await (await fetch(base+"/sitemap.xml")).text();
    const links=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)];
    assert.ok(links.length);
    for(const [,url] of links) assert.equal((await fetch(base+new URL(url).pathname)).status,200);
  });
});
