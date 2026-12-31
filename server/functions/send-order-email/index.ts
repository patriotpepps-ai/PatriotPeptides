// PST_EDGE_FUNCTION_PATCH_V7_EMAIL_BRAND_REFRESH
// v71 (Dec 30, 2026, Patriot): every new order email says thank you and asks for a review, with the $10 store credit when the customer can earn it.
// v70 (Dec 24, 2026, Patriot): "custom_payment" email for the owner's custom orders: every payment method that is switched on, with the amount and pay buttons.
// v69 (Dec 22, 2026, Patriot): locked. Only the owner or a database hook can choose what is sent and to whom. Customers get their own order confirmation and
//   welcome email, once each, to their login email, with the contents read from the database (server/sql/99ae_order_email_lock.sql).
// v68 (Dec 22, 2026, Patriot): the "You earned $10 store credit" referral email is back; v67 was started from a copy without it.
// v67 (Dec 21, 2026, Patriot): one follow block (the owner promo with the Patriot logo, Facebook + Instagram buttons; promos get an optional second link) instead of two.
// v66 (Dec 21, 2026, Patriot): "What's in your package" email (package_contents) with an "Already sent earlier" card.
// v65 (Dec 20, 2026, Patriot): Follow on Facebook / Instagram band above the footer of every order email.
// v64 (Nov 17, 2026, Patriot): "How did we do?" rating box on Delivered emails when the sender passes rate:true (owner app) or a Patriot rateUrl.
// v63 (Oct 31, 2026, Patriot): merch photos in order emails; partner-portal lines show no vial picture; optional shippingLabel ("Billed later") for partner orders.
// v62 (Oct 27, 2026, Patriot): "Other method" payment for customers the owner turns it on for: no pay instructions, "a team member will contact you".
// v61 (Oct 27, 2026, Patriot): branded look: navy header with the eagle, vial photos per item, dot progress, navy footer.
// v60 (Oct 27, 2026, Patriot): short phone-first emails (status, progress bar, only the needed action, one button); hard-coded SMS gateway removed.
// v52 (owner app 5.8): adds the owner's "Promos in emails" block (pst_email_promos) above the footer of customer emails.
// Everything else is unchanged from v51. A promo problem never stops an email: on any error the block is left out.
// On the staging project (STAGING below) it never emails or texts anyone; on the live project STAGING is false.
import { serviceKey } from "../_shared/keys.ts";
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const FROM_EMAIL = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY_TO_EMAIL = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com";
const SITE_URL = Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com";
const ASSET_URL = (Deno.env.get("ASSET_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, ""); // email images live with the site build; this host keeps working before and after the domain switch
const LOGO_URL = `${ASSET_URL}/img/email/emblem-96.png`;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_SERVICE_ROLE_KEY = serviceKey();
const ADMIN_ALERT_EMAILS = Deno.env.get("ADMIN_ALERT_EMAILS") || "";
const STAGING = (Deno.env.get("STAGING") ?? "") === "1";

const NAVY = "#12266E";
const NAVY_DEEP = "#0A1020";
const GOLD = "#C8102E";
const GOLD_SOFT = "#C7CCD4";
const INK = "#24303b";
const MUTED = "#66717d";
const LINE = "#e8e3da";
const SOFT = "#faf9f6";
const SUCCESS = "#0f8a3b";
const WARNING = "#b7791f";
const DANGER = "#bd0000";
const BODY_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const HEADING_FONT = "Georgia,'Times New Roman',serif";

const corsHeaders = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};

type Rec = Record<string, any>;
function esc(v:any){return String(v ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\"/g,"&quot;").replace(/'/g,"&#39;");}
function money(v:any){const n=Number(v||0); return `$${n.toFixed(2)}`;}
function first(...vals:any[]){for(const v of vals){const s=String(v ?? "").trim(); if(s) return s;} return "";}
function num(v:any){if(typeof v==="number") return Number.isFinite(v)?v:0; const n=Number(String(v??"").replace(/[^0-9.-]/g,"")); return Number.isFinite(n)?n:0;}
function cleanName(v:any){const s=String(v??"").trim().replace(/\s+/g," "); if(!s||s.includes("@")) return ""; if(["customer","guest","unknown","n/a","na","none","null","undefined"].includes(s.toLowerCase())) return ""; return s;}
function joined(...vals:any[]){return cleanName(vals.map(v=>String(v??"").trim()).filter(Boolean).join(" "));}
function customerName(payload:Rec, order:Rec, profile:Rec={}){const vals=[payload.customer_name,payload.customerName,payload.name,order.customer_name,order.customerName,order.name,profile.full_name,profile.name,joined(payload.first_name,payload.last_name),joined(payload.firstName,payload.lastName),joined(order.first_name,order.last_name),joined(profile.first_name,profile.last_name)]; for(const v of vals){const n=cleanName(v); if(n) return n;} return "Customer";}
async function profileFor(email:string,payload:Rec,order:Rec){if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY) return {}; const uid=first(payload.user_id,payload.userId,payload.customer_id,payload.customerId,payload.profile_id,payload.profileId,order.user_id,order.userId,order.customer_id,order.customerId,order.profile_id,order.profileId); const headers={apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`}; async function get(url:string){const r=await fetch(url,{headers}); if(!r.ok) return {}; const rows=await r.json().catch(()=>[]); return Array.isArray(rows)&&rows[0]?rows[0]:{};} try{if(uid){const row=await get(`${SUPABASE_URL}/rest/v1/customer_profiles?select=*&user_id=eq.${encodeURIComponent(uid)}&limit=1`); if(Object.keys(row).length) return row;} if(email){const row=await get(`${SUPABASE_URL}/rest/v1/customer_profiles?select=*&email=eq.${encodeURIComponent(email.toLowerCase())}&limit=1`); if(Object.keys(row).length) return row;}}catch(_){} return {};}
function items(payload:Rec){const raw=payload.items||payload.order_items||payload.orderItems||payload.lineItems||[]; return Array.isArray(raw)?raw:[];}
function itemName(i:Rec){return first(i.display_name,i.product_name,i.productName,i.name,i.displayName,i.label,i.sku,i.product_key,"Product");}
async function enrichEmailItems(raw:Rec[]):Promise<Rec[]>{
  if(!raw.length||!SUPABASE_SERVICE_ROLE_KEY)return raw;
  const ids=[...new Set(raw.map(i=>first(i.product_id,i.productId)).filter(Boolean))];
  const keys=[...new Set(raw.map(i=>first(i.product_key,i.productKey)).filter(Boolean))];
  const headers={apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`};
  const catalog:Rec[]=[];
  for(const [field,values] of [["id",ids],["product_key",keys]] as [string,string[]][]){
    if(!values.length)continue;
    const query=values.map(v=>'"'+v.replace(/"/g,"")+'"').join(",");
    const url=`${SUPABASE_URL}/rest/v1/product_catalog?select=id,product_key,display_name,sort_name,strength&${field}=in.(${encodeURIComponent(query)})`;
    const res=await fetch(url,{headers});if(res.ok){const records=await res.json();if(Array.isArray(records))catalog.push(...records);}
  }
  return raw.map(i=>{
    const product=catalog.find(p=>(i.product_id||i.productId)&&String(p.id)===String(i.product_id||i.productId))||
      catalog.find(p=>first(i.product_key,i.productKey)&&String(p.product_key)===first(i.product_key,i.productKey));
    if(!product)return i;
    return {...i,display_name:first(product.display_name,i.display_name,i.product_name),sort_name:first(product.sort_name,i.sort_name),strength:first(product.strength,i.product_strength,i.strength),product_key:first(product.product_key,i.product_key)};
  });
}
function itemQty(i:Rec){return Number(i.quantity ?? i.qty ?? i.count ?? 1)||1;}
function itemPrice(i:Rec){return Number(i.unit_price ?? i.unitPrice ?? i.price ?? i.sale_price ?? 0)||0;}
function itemTotal(i:Rec){const n=Number(i.line_total ?? i.lineTotal ?? i.total ?? NaN); return Number.isNaN(n)?itemQty(i)*itemPrice(i):n;}
function stripQrText(v:any){return String(v??"").split(/\r?\n/).map(s=>s.trim()).filter(line=>{if(!line)return false; const l=line.toLowerCase(); const has=/https?:\/\/|data:image\//i.test(line); const qr=l.includes("qr")||l.includes("image"); if(has&&qr) return false; if(/^data:image\//i.test(line)) return false; return true;}).join("\n");}
function payment(payload:Rec){const p=payload.payment||payload.payment_method_details||payload.paymentDetails||{}; const method=first(payload.payment_method,payload.paymentMethod,payload.selected_payment_method,payload.selectedPaymentMethod,p.method,p.display_name,p.displayName,p.name); const status=first(payload.payment_status,payload.paymentStatus,p.status,"Pending"); const accountLabel=first(payload.payment_account_label,payload.paymentAccountLabel,p.account_label,p.accountLabel,"Send payment to"); const accountValue=first(payload.payment_account,payload.paymentAccount,p.payment_destination,p.destination,p.account,p.accountValue,p.handle,p.wallet,p.email,p.phone); const qrCodeUrl=first(payload.payment_qr_url,payload.paymentQrUrl,p.qr_url,p.qrCodeUrl,p.qr_image_url); const instructions=stripQrText(first(payload.payment_instructions,payload.paymentInstructions,p.instructions,p.customerInstructions,payload.statusNote)); return {method,status,accountLabel,accountValue,qrCodeUrl,instructions,show:Boolean(method||accountValue||qrCodeUrl||instructions)};}
function trackingUrl(carrier:string,num:string,given=""){if(given) return given; if(!num) return ""; const n=encodeURIComponent(num); const c=String(carrier||"").toLowerCase(); if(c.includes("usps")) return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`; if(c.includes("ups")) return `https://www.ups.com/track?tracknum=${n}`; if(c.includes("fedex")) return `https://www.fedex.com/fedextrack/?trknbr=${n}`; return "";}

// ---- v52: partner / sale promos at the bottom of customer emails (owner app → More → Promos in emails) ----
const PROMO_TYPES_DEFAULT=["order_received","order_placed","payment_accepted","order_packed","order_shipped","shipment_update","order_delivered","shipment_delivered"];
function promoLink(u:string,type:string){try{const x=new URL(u); if(!/^https?:$/.test(x.protocol))return ""; if(!x.searchParams.has("utm_source")){x.searchParams.set("utm_source","patriotpeptides");x.searchParams.set("utm_medium","email");x.searchParams.set("utm_campaign",type||"order_email");} return x.toString();}catch(_){return "";}}
async function loadPromos(type:string, override:any){
  try{
    let rows:any[]=[];
    if(Array.isArray(override)) rows=override;
    else{
      if(!SUPABASE_SERVICE_ROLE_KEY) return [];
      const r=await fetch(`${SUPABASE_URL}/rest/v1/pst_email_promos?select=*&enabled=eq.true&order=sort.asc,created_at.asc&limit=10`,{headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`}});
      if(!r.ok) return []; rows=await r.json().catch(()=>[]); if(!Array.isArray(rows)) return [];
    }
    const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/Los_Angeles"});
    return rows.filter(p=>p&&p.enabled!==false&&String(p.headline||"").trim()
      &&(!p.starts_on||String(p.starts_on)<=today)&&(!p.ends_on||String(p.ends_on)>=today)
      &&(Array.isArray(p.show_on)&&p.show_on.length?p.show_on:PROMO_TYPES_DEFAULT).includes(type)).slice(0,2);
  }catch(_){return [];}
}
function promoHtml(list:any[],type:string){
  if(!list.length) return "";
  return list.map(p=>{const link=promoLink(String(p.link_url||""),type), logo=String(p.logo_url||"").trim(); const kick=p.kind==="sale"?"From Patriot Peptides USA":"From our partner";
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;margin:22px 0 0;background:#f6f8fb;border:1px solid #e3e8ef;border-radius:12px"><tr>${/^https:\/\//i.test(logo)?`<td width="68" style="width:68px;padding:16px 0 16px 16px;vertical-align:top">${link?`<a href="${esc(link)}" style="text-decoration:none">`:""}<img src="${esc(logo)}" alt="${esc(p.name||"")}" width="52" height="52" style="display:block;width:52px;height:52px;border-radius:12px;border:0">${link?"</a>":""}</td>`:""}<td style="padding:16px;vertical-align:top;font-family:${BODY_FONT};color:${INK}"><p style="margin:0 0 4px;color:#C8102E;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase">${esc(kick)}</p><p style="margin:0 0 6px;font-size:17px;line-height:1.3;font-weight:700;color:${NAVY_DEEP}">${link?`<a href="${esc(link)}" style="color:${NAVY_DEEP};text-decoration:none">${esc(p.headline)}</a>`:esc(p.headline)}</p>${p.body?`<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#4a5563">${esc(p.body)}</p>`:""}${link?`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:8px;background:${NAVY_DEEP}" bgcolor="${NAVY_DEEP}"><a href="${esc(link)}" style="display:inline-block;padding:10px 18px;color:#fff;font-weight:700;font-size:14px;text-decoration:none;border-radius:8px">${esc(p.link_text||"Learn more")} &rarr;</a></td>${promoLink(String(p.link2_url||""),type)?`<td width="8" style="width:8px"></td><td style="border-radius:8px;background:#B22234" bgcolor="#B22234"><a href="${esc(promoLink(String(p.link2_url||""),type))}" style="display:inline-block;padding:10px 18px;color:#fff;font-weight:700;font-size:14px;text-decoration:none;border-radius:8px">${esc(p.link2_text||"Learn more")} &rarr;</a></td>`:""}</tr></table>`:""}</td></tr></table>`;}).join("");
}
function promoText(list:any[],type:string){return list.map(p=>[p.headline,p.body,promoLink(String(p.link_url||""),type),promoLink(String(p.link2_url||""),type)].filter(Boolean).join(" · ")).join("\n");}
async function configuredPaymentMethods(){
  if(!SUPABASE_SERVICE_ROLE_KEY) throw new Error("Payment configuration is unavailable.");
  const response=await fetch(`${SUPABASE_URL}/rest/v1/site_payment_options?select=payment_methods&id=eq.1&limit=1`,{headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`}});
  if(!response.ok)throw new Error("Unable to load payment methods.");
  const rows=await response.json();const value=rows?.[0]?.payment_methods;
  const methods=Array.isArray(value)?value:(typeof value==="string"?JSON.parse(value):[]);
  return methods.filter((method:any)=>method.enabled===true||String(method.enabled).toLowerCase()==="true");
}
function emailList(v:any){return [...new Set(String(v??"").split(/[;,\n]/).map(e=>e.trim().toLowerCase()).filter(e=>e&&e.includes("@")))];}
async function adminEmails(){const manual=emailList(ADMIN_ALERT_EMAILS); if(manual.length)return manual; if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY)return []; try{const r=await fetch(`${SUPABASE_URL}/rest/v1/admin_users?select=*`,{headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`}}); if(!r.ok)return []; const rows=await r.json().catch(()=>[]); return [...new Set((Array.isArray(rows)?rows:[]).filter(x=>x?.email&&(x.is_active===true||x.active===true||x.is_admin===true)).map(x=>String(x.email).trim().toLowerCase()).filter(x=>x.includes("@")))];}catch(_){return [];}}
async function sendMail(to:string[],subject:string,html:string,text:string){if(STAGING){console.log("STAGING email (not sent):",subject);return {ok:true,status:200,data:{id:null,staging:true}};}const recipients=[...new Set(to.map(e=>String(e||"").trim()).filter(Boolean))]; if(!recipients.length)return {ok:true,status:200,data:{skipped:true},skipped:true}; const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${RESEND_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({from:FROM_EMAIL,to:recipients,reply_to:REPLY_TO_EMAIL,subject,html,text})}); const data=await r.json().catch(()=>({})); return {ok:r.ok,status:r.status,data};}

// ---- v61 (Oct 27, 2026): branded, phone-first customer emails. Navy header with the eagle, one status line,
// a dot progress bar, only the action that matters (pay / track / fix), vial photos where items help, navy footer.
const RED = "#C8102E", BLUE = "#12266E", PAGE = "#eef1f5";
const STEPS = ["Placed", "Paid", "Shipped", "Delivered"];
function cfg(type:string, orderNo:string){
  const o=orderNo?` · ${orderNo}`:"";
  // label, heading, subject, intro, tone, showTracking, showPayment, step (0-4, -1 none), items ("full"|"list"|"none"), preheader
  const c:any={
    account_created:["Account created","Welcome aboard","Welcome to Patriot Peptides USA","Your account is ready. Sign in any time to order and track your orders.",BLUE,false,false,-1,"none","Your account is ready."],
    inquiry_received:["Request received","We got your request",`We got your request${o}`,"Thanks. We'll look it over and get back to you shortly.",BLUE,false,false,-1,"full","We'll get back to you shortly."],
    order_placed:["Order placed","Thanks for your order",`Order received${o}`,"We've got it. Send payment below and we'll get it moving.",BLUE,false,true,1,"full","Send payment to get it moving."],
    order_received:["Order received","Thanks for your order",`Order received${o}`,"We've got it. Send payment below and we'll get it moving.",BLUE,false,true,1,"full","Send payment to get it moving."],
    awaiting_payment:["Payment needed","Payment needed",`Payment needed${o}`,"Your order is waiting on payment. It only takes a minute.",WARNING,false,true,1,"full","Your order is waiting on payment."],
    hand_requested:["Approval needed","We got your order",`Approval needed${o}`,"We've got it. Please don't pay yet. Jeff has to approve orders from his stock first, and we'll email you how to pay once he does. If it has to be shipped, he'll add shipping to your total.",BLUE,false,false,1,"full","Please don't pay yet. Your order needs approval."],
    hand_approved:["Approved","Your order is approved",`Order approved, ready to pay${o}`,"Jeff approved your order, with no shipping charge. Send payment below and we'll get it moving.",SUCCESS,false,true,1,"full","Send payment to get it moving."],
    shipping_added:["Shipping added","Your order is approved, with shipping",`Order approved with shipping, ready to pay${o}`,"Jeff approved your order. It has to be shipped, so shipping was added. Your new total is below. Send payment and we'll get it moving.",BLUE,false,true,1,"full","Your new total is ready to pay."],
    custom_payment:["Payment needed","Here's your order",`Your order${o}`,"Here's your order. Pick how you'd like to pay below.",BLUE,false,true,1,"full","Pick how you'd like to pay."],
    payment_accepted:["Payment received","Payment received",`Payment received${o}`,"Thank you. Your order is in line to be packed.",SUCCESS,false,false,2,"list","Your order is in line to be packed."],
    payment_declined:["Payment declined","We couldn't accept that payment",`Payment declined${o}`,"Reply to this email and we'll help you sort it out.",DANGER,false,false,1,"none","Reply and we'll help sort it out."],
    payment_issue:["Payment question","Quick question about your payment",`Quick payment question${o}`,"Reply to this email and we'll get it squared away.",WARNING,false,false,1,"none","We need to check one thing on your payment."],
    order_processing:["Processing","We're getting it ready",`Getting your order ready${o}`,"Your order is being prepared now.",BLUE,false,false,2,"list","Your order is being prepared."],
    order_packed:["Packed","Packed and ready to ship",`Packed${o}`,"Your order is packed and goes out with the next carrier pickup.",BLUE,false,false,2,"list","It goes out with the next pickup."],
    order_shipped:["Shipped","Your order shipped",`Shipped${o}`,"It's on the way.",SUCCESS,true,false,3,"list","It's on the way."],
    shipment_update:["Shipped","Part of your order shipped",`Part of your order shipped${o}`,"This box is on the way. Anything still pending ships separately.",SUCCESS,true,false,3,"list","This box is on the way."],
    order_delivered:["Delivered","Delivered",`Delivered${o}`,"Your order arrived. Thanks for choosing Patriot Peptides USA.",SUCCESS,false,false,4,"none","Your order arrived."],
    shipment_delivered:["Delivered","Delivered",`Delivered${o}`,"This shipment arrived. Anything else on the order is tracked separately.",SUCCESS,true,false,4,"list","This shipment arrived."],
    partial_shipment_delivered:["Partly delivered","Part of your order arrived",`Part of your order arrived${o}`,"The rest is on backorder and ships as soon as it's in.",SUCCESS,false,false,3,"list","The rest ships as soon as it's in."],
    package_contents:["Package contents","What's in your package",`What's in your package${o}`,"Here's exactly what's in this box, what we sent you earlier, and what's still to come.",BLUE,false,false,3,"list","Here's what's in your package."],
    order_rejected:["Not accepted","We couldn't complete this order",`We couldn't complete your order${o}`,"Reply to this email if you have any questions.",DANGER,false,false,-1,"none","Reply with any questions."],
    order_cancelled:["Cancelled","Order cancelled",`Order cancelled${o}`,"Your order has been cancelled. Reply to this email if that's a surprise.",DANGER,false,false,-1,"none","Your order has been cancelled."]};
  const x=c[type]||c.order_received;
  return {label:x[0],heading:x[1],subject:x[2],intro:x[3],tone:x[4],showTracking:x[5],showPayment:x[6],step:x[7],items:x[8],pre:x[9]};
}
// Dec 20 2026 (Jeff): every email asks people to follow, like and share
const FOLLOW_FB = "https://www.facebook.com/share/1ESatDqV3b/", FOLLOW_IG = "https://www.instagram.com/inkfreak_69/";
const FOLLOW_ROW = `<tr><td bgcolor="#f4f6fa" style="background:#f4f6fa;padding:18px 20px;text-align:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;border-top:1px solid #e3e7ef"><p style="margin:0 0 4px;font-size:15px;font-weight:800;color:#12266E">Follow, like &amp; share Patriot Peptides USA</p><p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#4a5568">Restocks, new lab reports and giveaways go up there first.</p><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td style="border-radius:8px;background:#1877F2" bgcolor="#1877F2"><a href="${FOLLOW_FB}" style="display:inline-block;padding:10px 18px;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;border-radius:8px">Follow on Facebook</a></td><td width="10" style="width:10px"></td><td style="border-radius:8px;background:#B22234" bgcolor="#B22234"><a href="${FOLLOW_IG}" style="display:inline-block;padding:10px 18px;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;border-radius:8px">Follow on Instagram</a></td></tr></table></td></tr>`;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
function shell(inner:string, pre:string){return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"></head><body style="margin:0;padding:0;background:${PAGE};-webkit-text-size-adjust:100%"><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAGE}">${esc(pre)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAGE}"><tr><td align="center" style="padding:18px 10px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;font-family:${FONT};color:${INK};box-shadow:0 1px 3px rgba(10,16,32,.08)">
<tr><td bgcolor="${NAVY_DEEP}" style="background:${NAVY_DEEP};padding:18px 20px" align="center"><a href="${esc(SITE_URL)}" style="text-decoration:none"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding-right:10px;vertical-align:middle"><img src="${esc(LOGO_URL)}" alt="" width="40" height="40" style="display:block;width:40px;height:40px;border:0"></td><td style="vertical-align:middle;font-family:${FONT};font-size:19px;font-weight:800;letter-spacing:.08em;color:#ffffff;white-space:nowrap">PATRIOT <span style="color:#ffffff">PEPTIDES</span></td></tr></table></a></td></tr>
<tr><td style="padding:0;font-size:0;line-height:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="33%" height="4" bgcolor="${RED}" style="height:4px;background:${RED}"></td><td width="34%" height="4" bgcolor="#ffffff" style="height:4px;background:#ffffff"></td><td width="33%" height="4" bgcolor="${BLUE}" style="height:4px;background:${BLUE}"></td></tr></table></td></tr>
${inner}
<tr><td bgcolor="${NAVY_DEEP}" style="background:${NAVY_DEEP};padding:20px;text-align:center;font-family:${FONT}"><p style="margin:0 0 10px;font-size:13px"><a href="${esc(SITE_URL)}/catalog.html" style="color:#ffffff;text-decoration:none;font-weight:600">Shop</a><span style="color:#55607a">&nbsp;&nbsp;·&nbsp;&nbsp;</span><a href="${esc(SITE_URL)}/account.html#orders" style="color:#ffffff;text-decoration:none;font-weight:600">My orders</a><span style="color:#55607a">&nbsp;&nbsp;·&nbsp;&nbsp;</span><a href="${esc(SITE_URL)}/contact.html" style="color:#ffffff;text-decoration:none;font-weight:600">Contact</a></p><p style="margin:0;font-size:12px;line-height:1.55;color:#a9b3c7">Questions? Just reply to this email.<br>For research use only. Not for human consumption.</p></td></tr>
</table></td></tr></table></body></html>`;}
function btn(href:string,label:string,bg=RED){return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:20px auto 4px"><tr><td style="border-radius:10px;background:${bg}" bgcolor="${bg}"><a href="${esc(href)}" style="display:inline-block;padding:14px 30px;color:#ffffff;font-family:${FONT};font-weight:700;font-size:15px;letter-spacing:.02em;text-decoration:none;border-radius:10px">${esc(label)}</a></td></tr></table>`;}
function progress(step:number){if(step<0)return "";
  const dot=(i:number)=>{const done=i<step, cur=i===step-1; return `<td width="25%" style="width:25%;text-align:center;vertical-align:top;padding:0"><div style="margin:0 auto;width:${cur?18:14}px;height:${cur?18:14}px;line-height:${cur?18:14}px;border-radius:50%;background:${done?BLUE:"#d9dee6"};${cur?`box-shadow:0 0 0 4px rgba(18,38,110,.15);`:""}font-size:10px;color:#fff;font-weight:700">${done?"&#10003;":"&nbsp;"}</div><div style="margin-top:7px;font-size:11px;letter-spacing:.04em;color:${done?BLUE:"#8a94a6"};font-weight:${cur?"700":"500"}">${STEPS[i]}</div></td>`;};
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 6px;table-layout:fixed;"><tr>${STEPS.map((_,i)=>dot(i)).join("")}</tr></table>`;}
function lineName(i:Rec){const s=first(i.strength,i.product_strength,i.productStrength); const n=itemName(i); return s&&!n.toLowerCase().includes(s.toLowerCase())?`${n} ${s}`:n;}
const isMerchKey=(k:string)=>/^PPM\d+$/i.test(k);
// v63: merch lines use the owner's photo (merch-photos/email/<key>.jpg); partner-sheet lines (PTR-…) have no picture.
function vialSrc(i:Rec){const k=first(i.product_key,i.productKey); if(!k||/^PTR-/i.test(k))return ""; if(isMerchKey(k))return SUPABASE_URL?`${SUPABASE_URL}/storage/v1/object/public/merch-photos/email/${encodeURIComponent(k)}.jpg`:""; return `${ASSET_URL}/img/email/vials/${encodeURIComponent(k)}.png`;}
function itemList(rows:Rec[], prices:boolean){if(!rows.length)return ""; return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;border-top:1px solid ${LINE}">${rows.map(i=>{const img=vialSrc(i); return `<tr><td width="40" style="width:40px;padding:10px 12px 10px 0;border-bottom:1px solid ${LINE};vertical-align:middle">${img?(isMerchKey(first(i.product_key,i.productKey))?`<img src="${esc(img)}" alt="" width="40" height="40" style="display:block;width:40px;height:40px;border:0;border-radius:6px">`:`<img src="${esc(img)}" alt="" width="28" height="64" style="display:block;width:28px;height:64px;border:0">`):""}</td><td style="padding:10px 0;border-bottom:1px solid ${LINE};vertical-align:middle;font-size:15px;line-height:1.35;color:${INK}"><b style="font-weight:700">${esc(lineName(i))}</b><br><span style="font-size:13px;color:#6b7385">Qty ${esc(itemQty(i))}</span></td>${prices?`<td align="right" style="padding:10px 0 10px 8px;border-bottom:1px solid ${LINE};vertical-align:middle;font-size:15px;font-weight:600;white-space:nowrap">${money(itemTotal(i))}</td>`:""}</tr>`;}).join("")}</table>`;}
function totalRows(a:any){const r=(l:string,v:string,st="")=>`<tr><td style="padding:4px 0;font-size:14px;color:#6b7385;${st}">${l}</td><td align="right" style="padding:4px 0;font-size:14px;white-space:nowrap;${st}">${v}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 0">${r("Subtotal",money(a.subtotal))}${a.discount?r(a.discountLabel?esc(a.discountLabel):"Kit savings","&minus;"+money(a.discount),`color:${SUCCESS}`):""}${r("Shipping",a.shippingLabel?esc(a.shippingLabel):a.shipping?money(a.shipping):"Free")}${a.tax?r("Tax",money(a.tax)):""}<tr><td style="padding:10px 0 0;border-top:1px solid ${LINE};font-size:17px;font-weight:800;color:${NAVY_DEEP}">Total</td><td align="right" style="padding:10px 0 0;border-top:1px solid ${LINE};font-size:17px;font-weight:800;color:${NAVY_DEEP};white-space:nowrap">${money(a.total)}</td></tr></table>`;}
function card(inner:string,bg="#f6f8fb",bd="#e3e8ef"){return `<div style="margin:20px 0 0;padding:18px;border-radius:12px;background:${bg};border:1px solid ${bd}">${inner}</div>`;}
// "Other method": the owner turned it on for this customer. No pay instructions; the team reaches out.
const isOtherPay=(m:any)=>/^other( method)?$/i.test(String(m||"").trim());
const OTHER_NOTE="A Patriot Peptides USA team member will contact you to arrange payment.";
function payCard(p:any, orderNo:string, total:number){if(!p.show)return "";
  if(isOtherPay(p.method))return card(`<p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${NAVY_DEEP}">Payment</p><p style="margin:0 0 6px;font-size:16px;line-height:1.5;color:${INK}"><b>${money(total)}</b> · Other method</p><p style="margin:0;font-size:14px;line-height:1.55;color:#4a5563">${OTHER_NOTE} There's nothing you need to send right now.</p>`,"#f4f6fb","#d9deea");
  const to=p.accountValue?`<p style="margin:0 0 4px;font-size:15px;color:${INK}">Send <b>${money(total)}</b> by <b>${esc(p.method||"your payment app")}</b> to</p><p style="margin:0 0 12px;font-size:22px;font-weight:800;color:${NAVY_DEEP};word-break:break-all">${esc(p.accountValue)}</p>`:`<p style="margin:0 0 12px;font-size:15px">Send <b>${money(total)}</b>${p.method?` by <b>${esc(p.method)}</b>`:""}.</p>`;
  return card(`<p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${RED}">How to pay</p>${to}<p style="margin:0;font-size:14px;line-height:1.5;color:#4a5563">In the payment note, put only <b style="color:${INK}">${esc(orderNo||"your order number")}</b>. Please don't list any product names.</p>${p.instructions&&!/order (number|#)|PP-O/i.test(p.instructions)?`<p style="margin:8px 0 0;font-size:13px;line-height:1.45;color:#6b7385;white-space:pre-line">${esc(p.instructions)}</p>`:""}${p.qrCodeUrl?`<p style="margin:14px 0 0;text-align:center"><img src="${esc(p.qrCodeUrl)}" alt="Scan to pay" width="160" style="width:160px;max-width:60%;height:auto;border-radius:8px;border:1px solid ${LINE};background:#fff;padding:6px"></p>`:""}`,"#fff7f8","#f6d3d9");}
// custom orders: every method the owner has switched on. The price is final, so a method's own "% off" line is left out.
const methodNote=(m:any)=>stripQrText(m.instructions).split(/(?<=[.!?])\s+/).filter(x=>!/%\s*off/i.test(x)&&!/order (number|#)|PP-O/i.test(x)).join(" ").trim();
const methodAccount=(m:any)=>first(m.account,m.handle,m.wallet);
function payLink(m:any,orderNo:string,total:number){const id=`${m.id||""} ${m.label||""}`.toLowerCase(), a=methodAccount(m);
  if(!a)return ""; if(id.includes("venmo"))return `https://venmo.com/${encodeURIComponent(a.replace(/^@/,""))}?txn=pay&amount=${total.toFixed(2)}&note=${encodeURIComponent(orderNo)}`;
  if(/cash ?app/.test(id))return `https://cash.app/$${encodeURIComponent(a.replace(/^\$/,""))}/${total.toFixed(2)}`; return "";}
function payChoices(methods:any[], orderNo:string, total:number){const ms=methods.filter(m=>first(m.label)&&methodAccount(m)); if(!ms.length)return "";
  return card(`<p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${RED}">How to pay</p><p style="margin:0 0 6px;font-size:15px;color:${INK}">Send <b>${money(total)}</b> one of these ways:</p>${ms.map(m=>{const u=payLink(m,orderNo,total), n=methodNote(m), qr=first(m.qrUrl,m.qr_url); return `<div style="margin:12px 0 0;padding:14px;border-radius:10px;background:#ffffff;border:1px solid ${LINE}"><p style="margin:0 0 4px;font-size:16px;font-weight:800;color:${NAVY_DEEP}">${esc(m.label)}</p><p style="margin:0;font-size:13px;color:#6b7385">${esc(first(m.accountLabel,"Send to"))}</p><p style="margin:2px 0 0;font-size:17px;font-weight:700;color:${INK};word-break:break-all">${esc(methodAccount(m))}</p>${n?`<p style="margin:8px 0 0;font-size:13px;line-height:1.45;color:#6b7385">${esc(n)}</p>`:""}${/^https:\/\//.test(qr)?`<p style="margin:12px 0 0;text-align:center"><img src="${esc(qr)}" alt="Scan to pay" width="160" style="width:160px;height:auto"></p>`:""}${u?btn(u,`Pay ${money(total)} with ${m.label}`,NAVY_DEEP):""}</div>`;}).join("")}<p style="margin:14px 0 0;font-size:14px;line-height:1.5;color:#4a5563">In the payment note, put only <b style="color:${INK}">${esc(orderNo||"your order number")}</b>. Please don't list any product names.</p>`,"#fff7f8","#f6d3d9");}
function trackCard(a:any){if(!(a.trackingNumber||a.trackingUrl))return ""; return card(`<p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${SUCCESS}">Tracking${a.carrier?` · ${esc(a.carrier)}`:""}</p>${a.trackingNumber?`<p style="margin:0;font-size:16px;font-weight:700;letter-spacing:.02em;color:${INK};word-break:break-all">${esc(a.trackingNumber)}</p>`:""}${a.trackingUrl?btn(a.trackingUrl,"Track package",SUCCESS):""}`,"#f1faf4","#cfe9d8");}
// Dec 30 2026 (Jeff): every new order email asks for a review. A review opens once the order ships, so it says "when your order arrives".
// Vendors, Partners and Business Partners don't earn the credit (server/sql/99bc_review_credit.sql), so they get the ask without it.
const NEW_ORDER=["order_received","order_placed","hand_requested","custom_payment"];
const reviewAsk=(credit:boolean)=>credit?"When your order arrives, please leave a review. You'll get $10 store credit to use on your next purchase.":"When your order arrives, please leave a review.";
const NO_WHOLESALE="Percent-off codes don't apply to wholesale kits."; // a friend's $10 REF code and FREESHIP still do (Jeff)
async function earnsReviewCredit(email:string,prof:Rec){ // unsure = no promise
  if(!prof?.user_id)return false;
  try{const off=await sbRpc("ppu_review_credit_off",{p_emails:[...new Set([email,first(prof.email,email)].map(e=>e.toLowerCase()))]}); return Array.isArray(off)&&!off.length;}catch(_){return false;}
}
function customerEmail(args:any){
  const c=cfg(args.type,args.orderNo), account=args.type==="account_created", inquiry=args.type==="inquiry_received", custom=args.type==="custom_payment", choices=custom&&Array.isArray(args.payMethods)?args.payMethods:[];
  if(c.showPayment&&isOtherPay(args.payment?.method)){c.intro=args.type==="awaiting_payment"?"Your order is ready to go. We'll be in touch shortly about payment.":"We've got it. We'll be in touch shortly about payment.";c.pre="A team member will contact you about payment.";}
  const items=Array.isArray(args.items)?args.items:[], rest=Array.isArray(args.remainingItems)?args.remainingItems:[];
  const pill=`<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${c.tone}1a;color:${c.tone};font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase">${esc(c.label)}</span>`;
  const meta=args.orderNo?`<p style="margin:10px 0 0;font-size:13px;color:#6b7385">${inquiry?"Request":"Order"} <b style="color:${INK}">${esc(args.orderNo)}</b>${args.total&&!account?` &nbsp;·&nbsp; ${money(args.total)}`:""}</p>`:"";
  const note=args.rejectionReason?card(`<p style="margin:0;font-size:14px;line-height:1.55;color:${INK}">${esc(args.rejectionReason)}</p>`,"#fff8e6","#f0dcae"):"";
  const list=c.items==="full"?itemList(items,true)+totalRows(args):c.items==="list"?itemList(items,false):"";
  // v66 (Dec 21 2026): package check emails also list what went out in earlier boxes
  const earlier=Array.isArray(args.earlierItems)&&args.earlierItems.length?card(`<p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#6b7385">Already sent to you earlier</p>${args.earlierItems.map((i:Rec)=>`<p style="margin:3px 0;font-size:14px">${esc(itemQty(i))}× ${esc(lineName(i))}</p>`).join("")}`,"#f2fbf4","#cfe9d6"):"";
  const pending=rest.length?card(`<p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#6b7385">Still to come</p>${rest.map((i:Rec)=>`<p style="margin:3px 0;font-size:14px">${esc(itemQty(i))}× ${esc(lineName(i))}</p>`).join("")}`):"";
  const cta=account?btn(`${SITE_URL}/login.html`,"Start shopping"):inquiry||custom?"":btn(`${SITE_URL}/account.html#orders`,"View your order",NAVY_DEEP);
  const hi=args.name?`Hi ${esc(args.name)}, ${esc(c.intro.charAt(0).toLowerCase()+c.intro.slice(1))}`:esc(c.intro);
  // v64 (Nov 17 2026): "Rate your order" box on Delivered emails, only when the sender asks for it (payload.rate / rateUrl), so it can be tried on the test site first.
  const rateHref=args.rateUrl&&args.orderNo&&/delivered/.test(String(args.type))?`${args.rateUrl}?order=${encodeURIComponent(args.orderNo)}`:"";
  const rate=rateHref?card(`<p style="margin:0;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#6b7385">How did we do?</p><p style="margin:6px 0 2px;font-size:30px;line-height:1;letter-spacing:4px"><a href="${esc(rateHref)}" style="color:#E8B23A;text-decoration:none">&#9733;&#9733;&#9733;&#9733;</a></p><p style="margin:6px 0 12px;font-size:14px;line-height:1.5;color:#3a4356">Rate this order on accuracy, shipping speed, packaging and communication. Four taps, about 20 seconds.</p>${btn(rateHref,"Rate your order",NAVY_DEEP)}`,"#fffaf0","#f1e2bd"):"";
  const ask=NEW_ORDER.includes(String(args.type))?reviewAsk(args.reviewCredit===true):"";
  const thanks=ask?card(`<p style="margin:0 0 6px;font-size:17px;font-weight:800;color:${NAVY_DEEP}">Thank you for your purchase.</p><p style="margin:0;font-size:15px;line-height:1.55;color:${INK}">${esc(ask)}</p>${args.reviewCredit===true&&!custom?`<p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#6b7385">${esc(NO_WHOLESALE)}</p>`:""}`,"#f4f6fb","#d9deea"):"";
  const inner=`<tr><td style="padding:26px 22px 8px;font-family:${FONT}">${pill}<h1 style="margin:12px 0 0;font-size:25px;line-height:1.2;font-weight:800;color:${NAVY_DEEP}">${esc(c.heading)}</h1><p style="margin:8px 0 0;font-size:16px;line-height:1.5;color:#3a4356">${hi}</p>${meta}${progress(c.step)}${custom&&args.message?card(`<p style="margin:0;font-size:15px;line-height:1.55;color:${INK};white-space:pre-line">${esc(args.message)}</p>`):""}${custom?payChoices(choices,args.orderNo,args.total):c.showPayment?payCard(args.payment,args.orderNo,args.total):""}${c.showTracking?trackCard(args):""}${note}${rate}${list}${earlier}${pending}${thanks}${cta}${args.promoHtml||""}<div style="height:16px;line-height:16px">&nbsp;</div></td></tr>`;
  const t=[c.heading+(args.orderNo?` · ${args.orderNo}`:""),"",args.name?`Hi ${args.name}, ${c.intro.charAt(0).toLowerCase()+c.intro.slice(1)}`:c.intro];
  if(custom)t.push(...(args.message?["",String(args.message)]:[]),"",`Send ${money(args.total)} one of these ways:`,...choices.filter((m:any)=>first(m.label)&&methodAccount(m)).map((m:any)=>[`${m.label}: ${methodAccount(m)}`,methodNote(m),payLink(m,args.orderNo,args.total)].filter(Boolean).join("\n")),`Put only ${args.orderNo||"your order number"} in the payment note.`);
  else if(c.showPayment&&isOtherPay(args.payment?.method))t.push("",`Payment: ${money(args.total)} by other method. ${OTHER_NOTE}`);
  else if(c.showPayment&&args.payment?.show)t.push("",`Send ${money(args.total)}${args.payment.method?` by ${args.payment.method}`:""}${args.payment.accountValue?` to ${args.payment.accountValue}`:""}.`,`Put only ${args.orderNo||"your order number"} in the payment note.`);
  if(c.showTracking&&args.trackingNumber)t.push("",`Tracking${args.carrier?` (${args.carrier})`:""}: ${args.trackingNumber}`,args.trackingUrl||"");
  if(args.rejectionReason)t.push("",args.rejectionReason);
  if(rateHref)t.push("","How did we do? Rate this order (about 20 seconds):",rateHref);
  if(c.items!=="none"&&items.length)t.push("",...items.map((i:Rec)=>`${itemQty(i)}x ${lineName(i)}${c.items==="full"?` ${money(itemTotal(i))}`:""}`));
  if(c.items==="full")t.push(...(custom?[`Shipping: ${args.shippingLabel||(args.shipping?money(args.shipping):"Free")}`,...(args.discount?[`Discount: -${money(args.discount)}`]:[])]:[]),`Total: ${money(args.total)}`);
  if(Array.isArray(args.earlierItems)&&args.earlierItems.length)t.push("","Already sent to you earlier:",...args.earlierItems.map((i:Rec)=>`${itemQty(i)}x ${lineName(i)}`));
  if(rest.length)t.push("","Still to come:",...rest.map((i:Rec)=>`${itemQty(i)}x ${lineName(i)}`));
  if(ask)t.push("",`Thank you for your purchase. ${ask}`,...(args.reviewCredit===true&&!custom?[NO_WHOLESALE]:[]));
  if(!inquiry&&!custom)t.push("",account?`${SITE_URL}/login.html`:`View your order: ${SITE_URL}/account.html#orders`);
  if(args.promoText)t.push("",args.promoText);
  t.push("","Questions? Just reply to this email.");
  return {subject:c.subject,html:shell(inner,c.pre),text:t.filter((x,i,a)=>x!==""||a[i-1]!=="").join("\n"),label:c.label};
}
function adminHtml(a:any){
  const inquiry=a.inquiry===true;
  const inner=`<tr><td style="padding:26px 22px 8px;font-family:${FONT}"><span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${RED}1a;color:${RED};font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase">${inquiry?"New request":"New order"}</span><h1 style="margin:12px 0 0;font-size:25px;line-height:1.2;font-weight:800;color:${NAVY_DEEP}">${esc(a.orderNo||"")}${!inquiry?` · ${money(a.total)}`:""}</h1><p style="margin:8px 0 0;font-size:16px;color:#3a4356">${esc(a.name||"Customer")} · <a href="mailto:${esc(a.email)}" style="color:${BLUE}">${esc(a.email)}</a></p>${!inquiry&&a.payment?.method?`<p style="margin:6px 0 0;font-size:14px;color:#6b7385">${isOtherPay(a.payment.method)?`<b style="color:${INK}">Other method</b> · contact the customer to arrange payment`:`Paying by ${esc(a.payment.method)} · ${esc(a.payment.status||"Pending")}`}</p>`:""}${a.waitOk?card(`<p style="margin:0;font-size:15px;line-height:1.5;color:${INK}"><b>This is from your stock, with no shipping charged.</b><br>They can't pay until you open the order and approve it or add shipping.</p>`,"#fff7f8","#f6d3d9"):""}${itemList(a.items||[],!inquiry)}${!inquiry?totalRows(a):""}${btn(`${SITE_URL}/owner.html#orders`,"Open in the owner app",NAVY_DEEP)}<div style="height:16px;line-height:16px">&nbsp;</div></td></tr>`;
  return shell(inner, inquiry?"New request in your owner app.":`New order ${a.orderNo||""} · ${money(a.total)}`);
}

async function sbGet(path:string){
  if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY) return [];
  const r=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`}});
  if(!r.ok) return [];
  const rows=await r.json().catch(()=>[]);
  return Array.isArray(rows)?rows:[];
}
async function sbPost(path:string, body:Rec){
  if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY) return false;
  const r=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{method:"POST",headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify(body)});
  return r.ok;
}
async function sendReferralCredit(payload:Rec){
  const orderId=first(payload.order_id,payload.orderId,payload.id,payload.order?.id);
  if(!orderId) return {ok:false,error:"Missing order id for referral credit email."};
  const orders=await sbGet(`orders?select=id,order_number,ppu_code,payment_status,customer_email,shipping_name&id=eq.${encodeURIComponent(orderId)}&limit=1`);
  const order=orders[0]||{};
  const code=String(order.ppu_code||payload.ppu_code||payload.code||"").trim().toUpperCase();
  if(!/^REF/.test(code)) return {ok:true,skipped:true,reason:"not a referral order"};
  if(!["paid","completed","confirmed"].includes(String(order.payment_status||"").toLowerCase())) return {ok:true,skipped:true,reason:"order not paid"};
  const already=await sbGet(`ppu_referral_credit_emails?select=order_id&order_id=eq.${encodeURIComponent(orderId)}&limit=1`);
  if(already[0]) return {ok:true,skipped:true,reason:"already sent"};
  let referrerId="", referrerEmail="", referrerName="";
  const refs=await sbGet(`ppu_customer_referrals?select=*&code=eq.${encodeURIComponent(code)}&limit=1`);
  const ref=refs[0]||{};
  referrerId=first(ref.customer_id,ref.referrer_id,ref.user_id);
  if(referrerId){
    const prof=await sbGet(`customer_profiles?select=email,first_name,last_name&user_id=eq.${encodeURIComponent(referrerId)}&limit=1`);
    referrerEmail=first(prof[0]?.email);
    referrerName=first(prof[0]?.first_name,joined(prof[0]?.first_name,prof[0]?.last_name));
  }
  if(!referrerEmail){
    const codes=await sbGet(`discount_codes?select=assigned_email,code&code=eq.${encodeURIComponent(code)}&limit=1`);
    referrerEmail=first(codes[0]?.assigned_email);
  }
  if(!referrerEmail) return {ok:true,skipped:true,reason:"referrer email not found"};
  const rewards=`${SITE_URL}/account.html#refer`;
  const hi=referrerName?`Hi ${esc(referrerName)},`:"Hi,";
  const friend=first(order.shipping_name,"A friend");
  const orderNo=first(order.order_number,orderId);
  const subject="You earned $10 store credit";
  const html=shell(`<tr><td style="padding:26px 22px 8px;font-family:${BODY_FONT}"><span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${SUCCESS}1a;color:${SUCCESS};font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase">Referral credit</span><h1 style="margin:12px 0 0;font-size:25px;line-height:1.2;font-weight:800;color:${NAVY_DEEP}">You earned $10 store credit</h1><p style="margin:8px 0 0;font-size:16px;line-height:1.5;color:#3a4356">${hi} ${esc(friend)} paid for their first order with your referral code. $10 store credit is now on your account.</p>${btn(rewards,"See my Rewards",NAVY_DEEP)}<p style="margin:14px 0 0;font-size:14px;color:#6b7385">Order ${esc(orderNo)} · code ${esc(code)}</p><div style="height:16px;line-height:16px">&nbsp;</div></td></tr>`,"Your $10 referral credit is ready.");
  const text=[subject,"",referrerName?`Hi ${referrerName},`:"Hi,",`${friend} paid for their first order with your referral code. $10 store credit is now on your account.`,"",`See your Rewards: ${rewards}`,"",`Order ${orderNo}`].join("\n");
  if(!STAGING&&!RESEND_API_KEY) return {ok:false,error:"Missing RESEND_API_KEY environment variable."};
  const result=await sendMail([referrerEmail],subject,html,text);
  if(!result.ok) return {ok:false,error:result.data?.message||result.data?.error||"Referral credit email failed."};
  await sbPost("ppu_referral_credit_emails",{order_id:orderId,referrer_id:referrerId||null,referrer_email:referrerEmail});
  return {ok:true,type:"referral_credit",email_id:result.data?.id||null,to:referrerEmail};
}

// Who is asking: the owner (signed in), our own database (x-hook-key), or a signed-in customer.
async function whoIs(req:Request):Promise<{trusted:boolean,uid:string}>{
  const hk=req.headers.get("x-hook-key")||"";
  if(hk){const r=await sbGet("pst_app_secrets?select=value&key=eq.hook_key"); if(r[0]?.value&&r[0].value===hk) return {trusted:true,uid:""};}
  const a=req.headers.get("Authorization")||"", tok=a.replace(/^Bearer /i,"");
  if(tok.split(".").length!==3) return {trusted:false,uid:""}; // the public site key isn't a login
  const r=await fetch(`${SUPABASE_URL}/auth/v1/user`,{headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${tok}`}}); const u=await r.json().catch(()=>null);
  if(!r.ok||!/^[0-9a-f-]{36}$/i.test(String(u?.id||""))) return {trusted:false,uid:""};
  const adm=await sbGet(`admin_users?select=user_id&user_id=eq.${u.id}&is_active=eq.true&limit=1`);
  return {trusted:!!adm[0],uid:u.id};
}
async function sbRpc(fn:string,args:Rec){const r=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`,{method:"POST",headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,"Content-Type":"application/json"},body:JSON.stringify(args)}); const t=await r.text(); if(!r.ok)throw new Error(`${fn}: ${r.status}`); return t?JSON.parse(t):null;}

serve(async(req)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
  let claim:{kind:string,id:string}|null=null;
  try{
    let payload:Rec=await req.json().catch(()=>({}));
    if(payload.action==="payment_options"){
      const configured=await configuredPaymentMethods();
      return new Response(JSON.stringify({ok:true,methods:configured.map((m:any)=>({id:m.id,label:m.label})).filter((m:any)=>m.id&&m.label)}),{headers:{...corsHeaders,"Content-Type":"application/json"}});
    }
    const no=(error:string,status:number)=>new Response(JSON.stringify({ok:false,error}),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
    const who=await whoIs(req);
    if(!who.trusted){
      const asked=String(payload.type||""), kind=asked==="account_created"?"welcome":["order_received","order_placed"].includes(asked)?"order":"";
      if(!kind||payload.preview_only||payload.previewOnly||payload.mode==="preview") return no("Not allowed.",403);
      if(kind==="order"&&!who.uid) return no("Please log in.",401);
      const got=await sbRpc("ppu_email_gate",{p_kind:kind,p_user:who.uid||null,p_ref:String((kind==="welcome"?first(payload.to,payload.customer_email):first(payload.orderNumber,payload.order_number,payload.order_id))||"").slice(0,200)});
      if(!got) return no("Nothing to send.",404);
      claim={kind,id:got.claim}; payload=got.payload; // from here on nothing the browser sent is used
    }
    // Dec 20 2026: tell the referrer their $10 store credit landed after a friend's order is paid.
    if(payload.type==="referral_credit"||payload.action==="referral_credit"||payload.email_type==="referral_credit"){
      const sent=await sendReferralCredit(payload);
      return new Response(JSON.stringify(sent),{status:sent.ok?200:400,headers:{...corsHeaders,"Content-Type":"application/json"}});
    }

    const order=payload.order||payload.orderData||payload.savedOrder||payload;
    let type=first(payload.type,payload.email_type,payload.emailType,"order_received");
    const preview=payload.preview_only===true||payload.previewOnly===true||payload.mode==="preview";
    if(!preview&&!STAGING&&!RESEND_API_KEY)throw new Error("Missing RESEND_API_KEY environment variable.");
    const email=first(payload.to,payload.email,payload.customer_email,payload.customerEmail,order.customer_email,order.customerEmail,order.email,order.shipping_email,order.contact_email,order.billing_email);
    if(!email)throw new Error("Missing customer email for order email.");
    const orderNo=first(payload.order_number,payload.orderNumber,payload.order_id,payload.orderId,payload.id,order.order_number,order.orderNumber,order.order_id,order.id);
    // Dec 24 2026 (Jeff): a partner's order from his stock waits for his OK. Until then no email says how to pay (server/sql/99av_hand_delivery_approval.sql).
    const asks=["order_received","order_placed","awaiting_payment"].includes(String(type)), placedNow=asks&&type!=="awaiting_payment";
    const waitOk=asks&&/^[\w-]{1,60}$/.test(String(orderNo))&&/^Delivery: HAND DELIVERY.*APPROVAL NEEDED/m.test(String((await sbGet(`orders?select=customer_notes&order_number=eq.${encodeURIComponent(String(orderNo))}&limit=1`))[0]?.customer_notes||""));
    if(waitOk)type="hand_requested";
    const prof=await profileFor(email,payload,order);
    const name=customerName(payload,order,prof);
    const customerNumberRaw=first(payload.customerNumber,payload.customer_number,order.customerNumber,order.customer_number,prof.customer_number);
    const customerNumber=customerNumberRaw?String(customerNumberRaw).startsWith("PP-C")?String(customerNumberRaw):`PP-C${customerNumberRaw}`:"";
    const its=payload.custom===true?items(payload):await enrichEmailItems(items(payload)); // custom orders keep the names the owner typed
    const subtotal=num(first(payload.subtotal,order.subtotal,payload.order_subtotal,order.order_subtotal,"0"));
    const discount=num(first(payload.discount_total,payload.discountTotal,payload.discount,order.discount_total,"0"));
    const shipping=num(first(payload.shipping_total,payload.shippingTotal,payload.shipping,order.shipping_total,order.shipping,"0"));
    const tax=num(first(payload.tax_total,payload.taxTotal,payload.tax,order.tax_total,order.tax,"0"));
    const total=num(first(payload.total,payload.order_total,payload.orderTotal,order.total,order.order_total,"0"));
    const carrier=first(payload.carrier,payload.tracking_carrier,payload.trackingCarrier,order.carrier,order.tracking_carrier);
    const trackingNumber=first(payload.trackingNumber,payload.tracking_number,payload.tracking,order.tracking_number,order.tracking);
    const turl=trackingUrl(carrier,trackingNumber,first(payload.trackingUrl,payload.tracking_url,order.tracking_url));
    let selectedMethod:any=null;
    const selectedPaymentLabel=first(payload.paymentMethod,payload.payment_method,order.payment_method);
    if(type==="order_received"&&selectedPaymentLabel){
      const configured=await configuredPaymentMethods();
      selectedMethod=configured.find((m:any)=>String(m.label).toLowerCase()===selectedPaymentLabel.toLowerCase()||String(m.id).toLowerCase()===selectedPaymentLabel.toLowerCase());
      if(!selectedMethod&&!isOtherPay(selectedPaymentLabel))throw new Error("The selected payment method is no longer available.");
    }
    const pay=payment({...order,...payload,...(selectedMethod?{
      paymentMethod:selectedMethod.label,
      paymentInstructions:selectedMethod.instructions||"",
      paymentQrUrl:selectedMethod.qrUrl||selectedMethod.qr_url||"",
      paymentAccount:selectedMethod.account||selectedMethod.handle||selectedMethod.wallet||"",
      paymentAccountLabel:selectedMethod.accountLabel||"Send payment to"
    }:{})});
    const payMethods=type==="custom_payment"?await configuredPaymentMethods():[];
    if(type==="custom_payment"&&!payMethods.some((m:any)=>methodAccount(m)))throw new Error("No payment methods are switched on.");
    const promos=type==="custom_payment"?[]:await loadPromos(String(type),preview&&Array.isArray(payload.promos_override)?payload.promos_override:null);
    const shippingLabel=waitOk&&!shipping?"No charge":first(payload.shippingLabel,payload.shipping_label);
    const rateUrl=payload.rateUrl&&/^https:\/\/www\.patriotpeptides-usa\.com\/(staging\/)?rate\.html$/.test(String(payload.rateUrl))?String(payload.rateUrl):payload.rate===true?`${SITE_URL}/rate.html`:"";
    const reviewCredit=NEW_ORDER.includes(String(type))&&await earnsReviewCredit(email,prof);
    const built=customerEmail({reviewCredit,rateUrl,shippingLabel,payMethods,message:first(payload.customMessage),discountLabel:payload.custom===true?"Discount":"",promoHtml:promoHtml(promos,String(type)),promoText:promoText(promos,String(type)),type,name,email,customerNumber,orderNo,items:its,subtotal,discount,shipping,tax,total,payment:pay,carrier,trackingNumber,trackingUrl:turl,remainingItems:Array.isArray(payload.remainingItems)?payload.remainingItems:[],earlierItems:Array.isArray(payload.earlierItems)?payload.earlierItems:[],rejectionReason:first(payload.rejectionReason,payload.rejection_reason,order.rejection_reason)});
    if(preview)return new Response(JSON.stringify({ok:true,preview_only:true,preview:{type,label:built.label,to:email,subject:built.subject,html:built.html,text:built.text}}),{status:200,headers:{...corsHeaders,"Content-Type":"application/json"}});
    const result=await sendMail([email],built.subject,built.html,built.text);
    if(!result.ok&&claim){await sbRpc("ppu_email_release",{p_kind:claim.kind,p_claim:claim.id}).catch(()=>{}); claim=null;}
    if(result.ok)claim=null;
    if(!result.ok)return new Response(JSON.stringify({ok:false,error:result.data?.message||result.data?.error||"Customer email failed.",resend:result.data}),{status:result.status,headers:{...corsHeaders,"Content-Type":"application/json"}});
    let admin:any={ok:true,skipped:true,data:{}};
    let recipients:string[]=[];
    if(placedNow||["order_received","order_placed","inquiry_received"].includes(String(type))){
      recipients=await adminEmails();
      if(recipients.length){
        const inquiry=String(type)==="inquiry_received";
        const html=adminHtml({waitOk,shippingLabel,orderNo,name,email,items:its,subtotal,discount,shipping,tax,total,payment:pay,inquiry});
        const subject=inquiry?`New request${orderNo?` · ${orderNo}`:""}`:`${waitOk?"Needs your OK: stock order":"New order"}${orderNo?` · ${orderNo}`:""} · ${money(total)} · ${name||email}`;
        const textParts=[subject,`Customer: ${name}`,`Email: ${email}`];
        if(!inquiry)textParts.push(`Total: ${money(total)}`);
        if(!inquiry&&isOtherPay(pay.method))textParts.push("Other method: contact the customer to arrange payment.");
        if(waitOk)textParts.push("This is from your stock, with no shipping charged. They can't pay until you approve it or add shipping.");
        textParts.push(`Owner app: ${SITE_URL}/owner.html#orders`);
        admin=await sendMail(recipients,subject,html,textParts.join("\n"));
      }
    }
    // v60: the hard-coded email-to-text gateway (a PST phone number) is removed. Jeff gets new-order alerts as app push notifications (pst-push).
    const sms:any={ok:true,skipped:true};
    return new Response(JSON.stringify({ok:true,type,email_id:result.data?.id||null,sms_alert:{ok:sms.ok,skipped:sms.skipped===true,email_id:sms.data?.id||null,error:sms.ok?null:(sms.data?.message||sms.data?.error||sms.error||'SMS gateway submission failed.')},admin_alert:{ok:admin.ok,skipped:admin.skipped===true,...(who.trusted?{recipients}:{}),email_id:admin.data?.id||null,error:admin.ok?null:(admin.data?.message||admin.data?.error||"Admin alert email failed.")}}),{status:200,headers:{...corsHeaders,"Content-Type":"application/json"}});
  }catch(err){
    if(claim)await sbRpc("ppu_email_release",{p_kind:claim.kind,p_claim:claim.id}).catch(()=>{}); // so it can be sent again
    return new Response(JSON.stringify({ok:false,error:err?.message||String(err)}),{status:500,headers:{...corsHeaders,"Content-Type":"application/json"}});
  }
});
