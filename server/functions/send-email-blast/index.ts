import { linkKey, serviceKey } from "../_shared/keys.ts";
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import {
  boolFlag,
  buildBrandedEmail,
  esc,
  firstName,
  safeUrl,
  type Rec,
} from "../_shared/ppu-email.ts";

const SUPABASE_URL=Deno.env.get("SUPABASE_URL")||"";
const SUPABASE_ANON_KEY=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
const SUPABASE_SERVICE_ROLE_KEY=serviceKey();
const RESEND_API_KEY=Deno.env.get("RESEND_API_KEY")||"";
const FROM_EMAIL=Deno.env.get("FROM_EMAIL")||"Patriot Peptides USA <onboarding@resend.dev>";
const REPLY_TO_EMAIL=Deno.env.get("REPLY_TO_EMAIL")||"info@patriotpeptides-usa.com";
const SITE_URL=Deno.env.get("SITE_URL")||"https://www.patriotpeptides-usa.com";
const LOGO_URL=Deno.env.get("LOGO_URL")||`${SITE_URL}/img/patriot-lockup.png`;
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};

function json(body:Rec,status=200){return new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}})}
function email(v:any){const value=String(v??"").trim().toLowerCase();return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)?value:""}
function hex(bytes:ArrayBuffer){return [...new Uint8Array(bytes)].map(byte=>byte.toString(16).padStart(2,"0")).join("")}
async function unsubscribeToken(address:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(await linkKey()),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return hex(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(address)))}
function equalToken(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}
function serviceHeaders(){return{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,"Content-Type":"application/json"}}
async function rest(path:string,options:RequestInit={}){const response=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{...options,headers:{...serviceHeaders(),...(options.headers||{})}});const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(data?.message||data?.error||`Database request failed (${response.status}).`);return data}
// Links in emails sent before Dec 23 2026 were signed with the old service key. Their signatures are kept in ppu_old_unsub_links so they still work.
async function savedLinkOk(address:string,token:string){const rows=await rest(`ppu_old_unsub_links?select=token&email=eq.${encodeURIComponent(address)}`);return !!rows?.[0]?.token&&equalToken(token,String(rows[0].token))}
async function saveOldLinks(req:Request){
  const sent=req.headers.get("x-hook-key")||"";const hook=(await rest("pst_app_secrets?select=value&key=eq.hook_key"))?.[0]?.value||"";
  if(!sent||!hook||!equalToken(sent,hook))return json({ok:false,error:"Not allowed."},401);
  const old=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";if(!old)return json({ok:false,error:"No old key."},400);
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(old),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const people=[...await rest("customer_profiles?select=email&email=not.is.null&limit=5000"),...await rest("manual_customers?select=email&email=not.is.null&limit=5000")];
  const rows=[];for(const address of new Set(people.map((p:Rec)=>email(p.email)).filter(Boolean)))rows.push({email:address,token:hex(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(address as string)))});
  await rest("ppu_old_unsub_links?on_conflict=email",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},body:JSON.stringify(rows)});
  return json({ok:true,saved:rows.length});
}
async function unsubscribePage(req:Request,url:URL){
  const address=email(url.searchParams.get("email"));const token=String(url.searchParams.get("token")||"");
  if(!address||!token||!(equalToken(token,await unsubscribeToken(address))||await savedLinkOk(address,token)))return new Response("Invalid unsubscribe link.",{status:400,headers:{...cors,"Content-Type":"text/plain; charset=utf-8"}});
  await rest(`customer_profiles?email=ilike.${encodeURIComponent(address)}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({marketing_opt_in:false,marketing_opt_out:true,marketing_opt_out_at:new Date().toISOString(),marketing_source:"email_unsubscribe"})});
  await rest(`manual_customers?email=ilike.${encodeURIComponent(address)}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({marketing_opt_in:false,marketing_opt_out:true,marketing_opt_out_at:new Date().toISOString(),marketing_source:"email_unsubscribe"})});
  const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>Email Preferences</title></head><body style="margin:0;background:#f4f2ed;font-family:Arial,Helvetica,sans-serif;color:#24303b"><main style="max-width:620px;margin:60px auto;background:#fff;border:1px solid #C7CCD4;padding:34px;text-align:center"><img src="${esc(LOGO_URL)}" alt="Patriot Peptides USA" style="max-width:245px;width:70%;height:auto;margin:0 auto 25px"><h1 style="font-family:Georgia,'Times New Roman',serif;color:#12266E;font-weight:500">You have been unsubscribed</h1><p>${esc(address)} will no longer receive Patriot Peptides USA email blasts.</p><p style="margin-top:22px"><a href="${esc(SITE_URL)}/account.html" style="color:#12266E;font-weight:700">Manage account preferences</a></p></main></body></html>`;
  return new Response(html,{status:200,headers:{...cors,"Content-Type":"text/html; charset=utf-8"}});
}
async function requireAdmin(req:Request){
  const authorization=req.headers.get("Authorization")||"";if(!authorization.startsWith("Bearer "))throw new Error("Admin sign-in required.");
  const userResponse=await fetch(`${SUPABASE_URL}/auth/v1/user`,{headers:{apikey:SUPABASE_ANON_KEY,Authorization:authorization}});const user=await userResponse.json().catch(()=>null);if(!userResponse.ok||!user?.id)throw new Error("Admin session is invalid or expired.");
  const query=new URLSearchParams({select:"user_id,email,is_active",is_active:"eq.true",limit:"1",user_id: `eq.${user.id}`});
  const admins=await rest(`admin_users?${query.toString()}`);if(!Array.isArray(admins)||!admins.length)throw new Error("Admin access denied.");return user;
}
async function uploadBlastImage(payload:Rec){
 const mime=String(payload.image_type||"").toLowerCase();
 if(!["image/png","image/jpeg","image/webp","image/gif"].includes(mime))throw new Error("Invalid image format.");
 const base64=String(payload.image_base64||"");
 if(!base64||base64.length>7100000)throw new Error("Image must be less than 5 MB.");
 const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
 if(bytes.length>5242880)throw new Error("Image must be less than 5 MB.");
 const ext={"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif"}[mime];
 const key=crypto.randomUUID()+"."+ext;
 const response=await fetch(SUPABASE_URL+"/storage/v1/object/email-blast-images/"+key,{method:"POST",headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:"Bearer "+SUPABASE_SERVICE_ROLE_KEY,"Content-Type":mime,"x-upsert":"false"},body:bytes});
 if(!response.ok)throw new Error("Image upload failed.");
 return json({ok:true,image_url:SUPABASE_URL+"/storage/v1/object/public/email-blast-images/"+key});
}
function cleanPerks(raw:any){
  if(!Array.isArray(raw))return [];
  return raw.slice(0,8).map((p:Rec)=>({
    title:String(p?.title||"").trim().slice(0,120),
    body:String(p?.body||"").trim().slice(0,600),
    link_text:String(p?.link_text||"").trim().slice(0,60),
    link_url:safeUrl(p?.link_url),
    accent:String(p?.accent||"").trim().slice(0,20),
  })).filter((p:Rec)=>p.title||p.body);
}
function cleanContent(payload:Rec){
  const promo=String(payload.promo_code||payload.coupon_code||payload.discount_code||"").trim().slice(0,40);
  const content={
    subject:String(payload.subject||"").trim().slice(0,140),
    category:String(payload.category||"Patriot Peptides USA Update").trim().slice(0,80),
    headline:String(payload.headline||"").trim().slice(0,140),
    message:String(payload.message||"").trim().slice(0,3000),
    featureLabel:String(payload.feature_label||payload.promo_label||"").trim().slice(0,80),
    featureTitle:String(payload.feature_title||payload.promo_headline||"").trim().slice(0,160),
    featureBody:String(payload.feature_body||payload.promo_subtext||"").trim().slice(0,3000),
    buttonText:String(payload.button_text||"").trim().slice(0,60),
    buttonUrl:safeUrl(payload.button_url),
    finalNote:String(payload.final_note||"").trim().slice(0,1200),
    imageUrl:safeUrl(payload.image_url),
    promoCode:promo,
    promoLabel:String(payload.promo_label||"").trim().slice(0,80),
    promoHeadline:String(payload.promo_headline||"").trim().slice(0,160),
    promoSubtext:String(payload.promo_subtext||"").trim().slice(0,600),
    showHero:boolFlag(payload.show_hero,true),
    showVials:boolFlag(payload.show_vials,true),
    perks:cleanPerks(payload.perks),
    signoff:String(payload.signoff||"").trim().slice(0,400),
    preheader:String(payload.preheader||"").trim().slice(0,180),
  };
  if(!content.subject||!content.headline||!content.message)throw new Error("Subject, headline, and opening message are required.");
  if(Boolean(content.buttonText)!==Boolean(content.buttonUrl))throw new Error("Button text and button link must be provided together.");
  return content;
}
function buildEmail(content:Rec,profile:Rec,unsubscribeUrl:string){
  const name=firstName(profile.first_name);
  return buildBrandedEmail({
    first_name:name,
    category:content.category,
    headline:content.headline,
    message:content.message,
    feature_label:content.featureLabel||content.promoLabel,
    feature_title:content.featureTitle||content.promoHeadline,
    feature_body:content.featureBody||content.promoSubtext,
    promo_code:content.promoCode,
    promo_label:content.promoLabel,
    promo_headline:content.promoHeadline,
    promo_subtext:content.promoSubtext,
    button_text:content.buttonText,
    button_url:content.buttonUrl,
    final_note:content.finalNote,
    image_url:content.imageUrl,
    show_hero:content.showHero,
    show_vials:content.showVials,
    perks:content.perks,
    signoff:content.signoff,
    preheader:content.preheader||content.subject,
    unsubscribe_url:unsubscribeUrl,
    site_url:SITE_URL,
    logo_url:LOGO_URL,
    reply_to:REPLY_TO_EMAIL,
  });
}
async function eligibleProfiles(requested:string[]){
  const [rows,manual]=await Promise.all([rest("customer_profiles?select=email,first_name,last_name,marketing_opt_in,marketing_opt_out"),rest("manual_customers?select=email,first_name,last_name,marketing_opt_in,marketing_opt_out")]);
  const primary=(Array.isArray(rows)?rows:[]),additional=(Array.isArray(manual)?manual:[]);
  const byEmail=new Map([...additional,...primary].filter(row=>row.marketing_opt_in===true&&row.marketing_opt_out!==true&&email(row.email)).map(row=>[email(row.email),row]));
  const blocked=new Set([...primary,...additional].filter(row=>row.marketing_opt_out===true&&email(row.email)).map(row=>email(row.email)));
  return requested.filter(address=>!blocked.has(address)).map(address=>byEmail.get(address)).filter(Boolean);
}
async function sendBatches(messages:Rec[]){const ids:Rec[]=[];for(let index=0;index<messages.length;index+=100){const response=await fetch("https://api.resend.com/emails/batch",{method:"POST",headers:{Authorization:`Bearer ${RESEND_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify(messages.slice(index,index+100))});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data?.message||data?.error||`Email provider rejected a batch (${response.status}).`);ids.push(...(Array.isArray(data?.data)?data.data:[]))}return ids}

serve(async req=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  const url=new URL(req.url);
  try{
    if(url.searchParams.has("email")&&url.searchParams.has("token"))return await unsubscribePage(req,url);
    if(req.method!=="POST")return json({ok:false,error:"Method not allowed."},405);
    if(url.searchParams.get("save_old_links")==="1")return await saveOldLinks(req);
    const admin=await requireAdmin(req);const payload=await req.json().catch(()=>({}));if(payload.action==="upload_image")return await uploadBlastImage(payload);const content=cleanContent(payload);
    if(payload.preview_only===true){const previewAddress=email(admin.email)||"preview@example.com";const token=await unsubscribeToken(previewAddress);const unsubscribeUrl=`${SUPABASE_URL}/functions/v1/send-email-blast?email=${encodeURIComponent(previewAddress)}&token=${token}`;return json({ok:true,preview:{subject:content.subject,...buildEmail(content,{first_name:payload.preview_first_name||"Preview"},unsubscribeUrl)}})}
    if(!RESEND_API_KEY)throw new Error("Email provider is not configured.");
    const requested=[...new Set((Array.isArray(payload.recipients)?payload.recipients:[]).map(email).filter(Boolean))];if(!requested.length)throw new Error("Select at least one recipient.");if(requested.length>500)throw new Error("A single blast is limited to 500 selected recipients.");
    const profiles=await eligibleProfiles(requested);if(!profiles.length)throw new Error("None of the selected recipients are currently subscribed.");
    const messages=[];for(const profile of profiles){const address=email(profile.email);const token=await unsubscribeToken(address);const unsubscribeUrl=`${SUPABASE_URL}/functions/v1/send-email-blast?email=${encodeURIComponent(address)}&token=${token}`;const built=buildEmail(content,profile,unsubscribeUrl);messages.push({from:FROM_EMAIL,to:[address],reply_to:REPLY_TO_EMAIL,subject:content.subject,html:built.html,text:built.text,headers:{"List-Unsubscribe":`<${unsubscribeUrl}>`,"List-Unsubscribe-Post":"List-Unsubscribe=One-Click"},tags:[{name:"message_type",value:"email_blast"}]})}
    const ids=await sendBatches(messages);return json({ok:true,sent_count:profiles.length,excluded_count:requested.length-profiles.length,email_ids:ids.map(item=>item?.id).filter(Boolean)});
  }catch(error){return json({ok:false,error:error instanceof Error?error.message:String(error)},error instanceof Error&&/required|select|provided|limited|subscribed/i.test(error.message)?400:500)}
});
