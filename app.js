/* ROHBLOX application client — public browser code only. Never put service-role keys here. */
const SUPABASE_URL = "https://xmmtmgubxxsvmrgjkgef.supabase.co";
const SUPABASE_KEY = "sb_publishable_KNjX5T0YjVRKraRcpLMFlg_SBghRQ9Q";
if (!window.supabase) {
  document.body.innerHTML = '<main style="padding:24px;font-family:sans-serif">ROHBLOX could not load its connection library. Refresh the page or check your connection.</main>';
  throw new Error("Supabase client library did not load.");
}
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const state = {
  user:null, profile:null, roles:[], isAdmin:false, isStaff:false, canModerate:false,
  games:[], items:[], listings:[], profiles:[], announcements:[],
  favorites:[], listingFavorites:[], notifications:[], offers:[],
  middlemanApps:[], reviews:[], transactions:[], tickets:[],
  giveaways:[], chatRooms:[], conversations:[], sanctions:[],
  moderationActions:[], reports:[], appeals:[], roleAudit:[], staffApps:[],
  calcOffer:[], calcWant:[], adminTab:"catalogue", selectedRoom:null,
  selectedConversation:null, selectedDMUser:null, selectedTicket:null,
  chatChannel:null, dmChannel:null
};

function esc(value="") {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function money(value) { return Number(value||0).toLocaleString("en-US",{maximumFractionDigits:2}); }
function date(value) { return value ? new Date(value).toLocaleString() : "—"; }
function shortDate(value) { return value ? new Date(value).toLocaleDateString() : "—"; }
function toast(text,type="") {
  const root=$("toastRoot"); if(!root)return;
  const el=document.createElement("div"); el.className="toast "+type; el.textContent=text;
  root.appendChild(el); setTimeout(()=>el.remove(),4200);
}
function empty(text) { return `<div class="empty">${esc(text)}</div>`; }
function notice(text,type="") { return `<div class="notice ${type}">${esc(text)}</div>`; }
function profileById(id) { return state.profiles.find(p=>p.id===id); }
function itemById(id) { return state.items.find(i=>String(i.id)===String(id)); }
function gameName(id) { return state.games.find(g=>String(g.id)===String(id))?.name || "Other game"; }
function isCross(post) { return post.post_type==="cross" || post.type==="cross"; }
function postStatus(post) { return post.status || "active"; }
function itemList(post,field) {
  const raw=post?.[field]; if(Array.isArray(raw))return raw;
  if(typeof raw==="string"&&raw.trim()){try{return JSON.parse(raw);}catch{return [];}}
  return [];
}
function avatar(profile) {
  if(profile?.avatar_url)return `<img class="mini-avatar" src="${esc(profile.avatar_url)}" alt="">`;
  return `<span class="mini-avatar">${esc((profile?.username||"?").slice(0,1).toUpperCase())}</span>`;
}
function roleLabel() {
  const priority=["owner","administrator","head_moderator","moderator","support_staff","middleman","verified","member"];
  const role=priority.find(r=>state.roles.includes(r))||"member";
  return role.replaceAll("_"," ");
}
async function rows(query,label="data") {
  const {data,error}=await query;
  if(error){console.warn("ROHBLOX "+label+":",error.message);return [];}
  return data||[];
}
async function api(action,payload={}) {
  const {data,error}=await db.functions.invoke("rohblox-api",{body:{action,...payload}});
  if(error){
    let message=error.message||"The server action failed.";
    try{const body=await error.context.json();if(body?.error)message=body.error;}catch{}
    throw new Error(message);
  }
  if(data?.error)throw new Error(data.error);
  return data||{};
}
function showAuth(which="login") {
  $("authScreen").classList.remove("hidden"); $("app").classList.add("hidden");
  ["loginForm","signupForm","resetPasswordForm"].forEach(id=>$ (id).classList.toggle("hidden",id!==which+"Form"));
}
function showPage(name) {
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+name));
  document.querySelectorAll(".nav-btn[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
  if(name==="offers")renderOffers();
  if(name==="favorites")renderFavorites();
  if(name==="chats")renderChatRooms();
  if(name==="messages")renderDMUsers();
  if(name==="middlemen")renderMiddlemen();
  if(name==="leaderboards")renderLeaderboards();
  if(name==="giveaways")renderGiveaways();
  if(name==="support")renderTickets();
  if(name==="notifications")renderNotifications();
  if(name==="admin"&&state.isStaff)renderAdmin();
}
function openModal(title,content) {
  $("modalRoot").innerHTML=`<div class="modal" id="modalBackdrop"><section class="modal-box"><div class="modal-head"><h2>${esc(title)}</h2><button class="btn" data-action="close-modal">Close</button></div>${content}</section></div>`;
  $("modalBackdrop").addEventListener("click",e=>{if(e.target.id==="modalBackdrop")closeModal();});
}
function closeModal(){ $("modalRoot").innerHTML=""; }
function setMessage(id,text,type="") { const target=$(id);if(target)target.innerHTML=text?notice(text,type):""; }

async function ensureProfile(user) {
  const {data,error}=await db.from("profiles").select("*").eq("id",user.id).maybeSingle();
  if(data)return data;
  if(error&&error.code!=="PGRST116")console.warn("Profile lookup:",error.message);
  const username=(user.user_metadata?.username||user.email?.split("@")[0]||"Player").slice(0,24);
  const {data:created,error:createError}=await db.from("profiles").insert({id:user.id,username}).select("*").single();
  if(created)return created;
  if(createError)console.warn("Profile creation:",createError.message);
  return {id:user.id,username,bio:"",roblox_username:""};
}
let sessionPromise=null,readyUserId=null;
async function startSession(session) {
  const user=session?.user;
  if(!user){
    state.user=null;state.profile=null;state.roles=[];state.isAdmin=false;state.isStaff=false;state.canModerate=false;readyUserId=null;
    if(state.chatChannel)db.removeChannel(state.chatChannel);
    if(state.dmChannel)db.removeChannel(state.dmChannel);
    showAuth("login");return;
  }
  if(readyUserId===user.id&&!$("app").classList.contains("hidden"))return;
  if(sessionPromise)return sessionPromise;
  sessionPromise=(async()=>{
    state.user=user;
    state.profile=await ensureProfile(user);
    state.roles=(await rows(db.from("user_roles").select("role").eq("user_id",user.id),"roles")).map(x=>x.role);
    state.isAdmin=state.roles.some(r=>["owner","administrator"].includes(r));
    state.isStaff=state.roles.some(r=>["owner","administrator","head_moderator","moderator","support_staff"].includes(r));
    state.canModerate=state.roles.some(r=>["owner","administrator","head_moderator","moderator"].includes(r));
    await loadAll();
    readyUserId=user.id;
  })();
  try{await sessionPromise;}catch(e){console.error(e);toast("Signed in, but some community data could not load.","error");}
  finally{sessionPromise=null;}
}

async function loadAll() {
  const uid=state.user.id;
  state.roles=(await rows(db.from("user_roles").select("role").eq("user_id",uid),"roles refresh")).map(x=>x.role);
  state.isAdmin=state.roles.some(r=>["owner","administrator"].includes(r));
  state.isStaff=state.roles.some(r=>["owner","administrator","head_moderator","moderator","support_staff"].includes(r));
  state.canModerate=state.roles.some(r=>["owner","administrator","head_moderator","moderator"].includes(r));
  const tasks=[
    rows(db.from("games").select("*").order("name"),"games"),
    rows(db.from("items").select("*").order("name"),"items"),
    rows(db.from("listings").select("*").order("created_at",{ascending:false}),"listings"),
    rows(db.from("announcements").select("*").order("created_at",{ascending:false}),"announcements"),
    rows(db.from("profiles").select("*"),"profiles"),
    rows(db.from("favorites").select("*").eq("user_id",uid),"favorites"),
    rows(db.from("listing_favorites").select("*").eq("user_id",uid),"listing favorites"),
    rows(db.from("notifications").select("*").eq("user_id",uid).order("created_at",{ascending:false}),"notifications"),
    rows(db.from("trade_offers").select("*").or(`sender_id.eq.${uid},receiver_id.eq.${uid}`).order("created_at",{ascending:false}),"offers"),
    rows(db.from("middleman_applications").select("*").order("created_at",{ascending:false}),"middleman applications"),
    rows(db.from("middleman_reviews").select("*"),"middleman reviews"),
    rows((state.canModerate?db.from("middleman_transactions").select("*"):db.from("middleman_transactions").select("*").or(`requester_id.eq.${uid},other_party_id.eq.${uid},middleman_id.eq.${uid}`)).order("created_at",{ascending:false}),"transactions"),
    rows(db.from("support_tickets").select("*").order("updated_at",{ascending:false}),"tickets"),
    rows(db.from("giveaways").select("*").order("created_at",{ascending:false}),"giveaways"),
    rows(db.from("chat_rooms").select("*").order("created_at"),"chat rooms"),
    rows(db.from("private_conversations").select("*").or(`member_a.eq.${uid},member_b.eq.${uid}`).order("created_at",{ascending:false}),"conversations"),
    rows(db.from("user_sanctions").select("*").order("issued_at",{ascending:false}),"sanctions"),
    rows(db.from("moderation_actions").select("*").order("created_at",{ascending:false}),"moderation actions"),
    rows(db.from("moderation_reports").select("*").order("created_at",{ascending:false}),"reports"),
    rows(db.from("moderation_appeals").select("*").order("created_at",{ascending:false}),"appeals"),
    rows(db.from("role_audit_log").select("*").order("created_at",{ascending:false}),"role audit"),
    rows(db.from("staff_applications").select("*").order("created_at",{ascending:false}),"staff applications")
  ];
  const values=await Promise.all(tasks);
  [state.games,state.items,state.listings,state.announcements,state.profiles,state.favorites,state.listingFavorites,state.notifications,state.offers,state.middlemanApps,state.reviews,state.transactions,state.tickets,state.giveaways,state.chatRooms,state.conversations,state.sanctions,state.moderationActions,state.reports,state.appeals,state.roleAudit,state.staffApps]=values;
  state.profile=state.profiles.find(p=>p.id===uid)||state.profile;
  renderApp();
}
async function refresh(){await loadAll();}
function renderApp() {
  $("authScreen").classList.add("hidden");$("app").classList.remove("hidden");
  $("topUsername").textContent=state.profile?.username||state.user.email||"Member";
  $("topRole").textContent=roleLabel();
  $("adminNavGroup").classList.toggle("hidden",!state.isStaff);
  $("statGames").textContent=state.games.length;
  $("statItems").textContent=state.items.length;
  $("statPosts").textContent=state.listings.filter(p=>postStatus(p)==="active").length;
  $("statMembers").textContent=state.profiles.length;
  $("notificationCount").textContent=state.notifications.filter(n=>!n.read).length||"";
  renderHome();renderValues();renderPosts("trading");renderPosts("cross");renderCalculator();renderAnnouncements();renderProfile();
  if($("page-offers").classList.contains("active"))renderOffers();
  if($("page-favorites").classList.contains("active"))renderFavorites();
  if($("page-middlemen").classList.contains("active"))renderMiddlemen();
  if($("page-leaderboards").classList.contains("active"))renderLeaderboards();
  if($("page-giveaways").classList.contains("active"))renderGiveaways();
  if($("page-support").classList.contains("active"))renderTickets();
  if($("page-notifications").classList.contains("active"))renderNotifications();
  if($("page-admin").classList.contains("active")&&state.isStaff)renderAdmin();
}
function renderHome() {
  const announcements=state.announcements.slice(0,3);
  $("homeAnnouncements").innerHTML=announcements.length?announcements.map(a=>`<div class="post-card"><strong>${esc(a.title)}</strong><p>${esc(a.body||"")}</p><span class="post-meta">${date(a.created_at)}</span></div>`).join(""):empty("No announcements have been published yet.");
  const posts=state.listings.filter(p=>postStatus(p)==="active").slice(0,4);
  $("homePosts").innerHTML=posts.length?posts.map(renderPostCard).join(""):empty("No active trading posts yet.");
}
function renderValues() {
  const oldGame=$("gameFilter").value,oldTrade=$("tradeGameFilter").value;
  const opts=state.games.map(g=>`<option value="${g.id}">${esc(g.name)}</option>`).join("");
  $("gameFilter").innerHTML='<option value="">All games</option>'+opts;$("gameFilter").value=oldGame;
  $("tradeGameFilter").innerHTML='<option value="">All games</option>'+opts;$("tradeGameFilter").value=oldTrade;
  const rarities=[...new Set(state.items.map(i=>i.rarity).filter(Boolean))].sort();
  const oldR=$("rarityFilter").value;$("rarityFilter").innerHTML='<option value="">All rarities</option>'+rarities.map(r=>`<option value="${esc(r)}">${esc(r)}</option>`).join("");$("rarityFilter").value=oldR;
  const q=$("itemSearch").value.toLowerCase().trim(),game=$("gameFilter").value,rarity=$("rarityFilter").value,sort=$("itemSort").value;
  let list=state.items.filter(i=>(!q||i.name.toLowerCase().includes(q))&&(!game||String(i.game_id)===game)&&(!rarity||i.rarity===rarity));
  if(sort==="high")list.sort((a,b)=>Number(b.value)-Number(a.value));else if(sort==="low")list.sort((a,b)=>Number(a.value)-Number(b.value));else list.sort((a,b)=>a.name.localeCompare(b.name));
  $("itemsContainer").innerHTML=list.length?list.map(i=>`<article class="item-card">${i.image_url?`<img class="item-image" src="${esc(i.image_url)}" alt="${esc(i.name)}" loading="lazy">`:''}<div class="item-name">${esc(i.name)}</div><div class="muted small">${esc(gameName(i.game_id))}</div><div class="item-value">${money(i.value)} value</div><div class="muted small">${esc(i.rarity||"Rarity not set")}${i.demand?" · "+esc(i.demand):""}</div><div class="btn-row"><button class="btn small-btn" data-action="item-details" data-id="${i.id}">Details</button><button class="btn small-btn" data-action="item-favorite" data-id="${i.id}">${state.favorites.some(f=>String(f.item_id)===String(i.id))?"Saved":"Save"}</button></div></article>`).join(""):empty("The catalogue is empty. Games and items will appear after an administrator adds them.");
}
function renderTradeItems(items,fallback) {
  if(!items.length)return `<div class="muted small">${esc(fallback||"Not specified")}</div>`;
  return `<div class="trade-item-grid">${items.map(x=>{const item=itemById(x.id);const name=x.name||item?.name||"Item";const image=x.image_url||item?.image_url||"";const value=x.value??item?.value??0;return `<div class="trade-item-card"><div class="trade-item-image">${image?`<img src="${esc(image)}" alt="${esc(name)}" loading="lazy">`:`<span class="muted small">No image</span>`}</div><div class="trade-item-name">${esc(name)}</div><div class="trade-item-value">${money(value)} value</div></div>`;}).join("")}</div>`;
}
function renderPostCard(post) {
  const owner=profileById(post.user_id),mine=post.user_id===state.user.id;
  const offered=itemList(post,"offering_items"),wanted=itemList(post,"wanted_catalog_items");
    const closed=postStatus(post)!=="active";
  return `<article class="post-card"><div class="post-top"><div class="user-line">${avatar(owner)}<div><button class="text-btn post-title" data-action="view-user" data-id="${esc(post.user_id)}">${esc(owner?.username||"Community member")}</button><div class="post-meta">${esc(gameName(post.game_id))} · ${date(post.created_at)}${isCross(post)?" · Cross-trade":""}</div></div></div><span class="pill ${closed?"":"green"}">${esc(postStatus(post))}</span></div>${post.description?`<p>${esc(post.description)}</p>`:""}${post.external_game?`<p class="muted small">Other game / platform: ${esc(post.external_game)}</p>`:""}<div class="trade-section-label">OFFERING</div>${renderTradeItems(offered,post.offered_items||post.offering)}<div class="trade-section-label">LOOKING FOR</div>${renderTradeItems(wanted,post.wanted_items||post.wanting)}${post.contact?`<p class="muted small">Contact preference: ${esc(post.contact)}</p>`:""}<div class="btn-row"><button class="btn small-btn" data-action="post-favorite" data-id="${post.id}">${saved?"Saved":"Save post"}</button>${!mine&&!closed?`<button class="btn small-btn primary" data-action="make-offer" data-id="${post.id}">Make an offer</button>`:""}${mine?`<button class="btn small-btn" data-action="edit-post" data-id="${post.id}">Edit</button><button class="btn small-btn danger" data-action="delete-post" data-id="${post.id}">Delete</button>${!closed?`<button class="btn small-btn success" data-action="close-post" data-id="${post.id}">Mark completed</button>`:""}`:""}<button class="btn small-btn ghost" data-action="report-listing" data-id="${post.id}">Report</button></div></article>`;
}
function renderPosts(kind) {
  const cross=kind==="cross",target=$(cross?"crossPosts":"tradingPosts");
  if(!target)return;
  const q=$(cross?"crossSearch":"tradeSearch").value.toLowerCase().trim();
  const game=cross?"":$("tradeGameFilter").value,status=cross?"":$("tradeStatusFilter").value;
  let list=state.listings.filter(p=>isCross(p)===cross);
  if(status)list=list.filter(p=>postStatus(p)===status);
  if(game)list=list.filter(p=>String(p.game_id)===game);
  if(q)list=list.filter(p=>[p.description,p.external_game,p.contact,p.offered_items,p.wanted_items,p.offering,p.wanting].some(v=>String(v||"").toLowerCase().includes(q)));
  target.innerHTML=list.length?list.map(renderPostCard).join(""):empty(cross?"No cross-trading posts yet.":"No trading posts match those filters.");
}
function renderAnnouncements() {
  $("announcementsList").innerHTML=state.announcements.length?state.announcements.map(a=>`<article class="post-card"><h2>${esc(a.title)}</h2><p>${esc(a.body||"")}</p><span class="post-meta">${date(a.created_at)}</span></article>`).join(""):empty("No announcements yet.");
}
function renderCalculator() {
  const make=(side,id)=>{const q=$(id).value.toLowerCase().trim(),selected=side==="offer"?state.calcOffer:state.calcWant;return state.items.filter(i=>!q||i.name.toLowerCase().includes(q)).map(i=>`<label class="check-option"><input type="checkbox" data-calc="${side}" value="${i.id}" ${selected.includes(String(i.id))?"checked":""}><span>${esc(i.name)} <span class="muted">(${money(i.value)})</span></span></label>`).join("")||'<span class="muted small">No matching items.</span>';};
  $("calcOfferOptions").innerHTML=make("offer","calcOfferSearch");$("calcWantOptions").innerHTML=make("want","calcWantSearch");
  const total=ids=>ids.reduce((s,id)=>s+Number(itemById(id)?.value||0),0),a=total(state.calcOffer),b=total(state.calcWant);
  $("offerTotal").textContent=money(a);$("wantTotal").textContent=money(b);
  $("calcResult").textContent=a||b?`Difference: ${money(Math.abs(a-b))}. ${a>b?"Your offer side has the higher listed value.":b>a?"The wanted side has the higher listed value.":"Both sides have equal listed values."}`:"Select items on both sides to compare.";
}
function openPostForm(post=null,cross=false) {
  const editing=!!post,offered=itemList(post||{},"offering_items"),wanted=itemList(post||{},"wanted_catalog_items");
  const games=state.games.map(g=>`<option value="${g.id}" ${String(post?.game_id)===String(g.id)?"selected":""}>${esc(g.name)}</option>`).join("");
  const picker=(id,label,selected)=>`<div class="field"><label>${label}</label><input data-picker-search="${id}" placeholder="Search catalogue items..."><div class="catalog-item-list">${state.items.map(i=>`<label class="check-option"><input type="checkbox" data-pick="${id}" value="${i.id}" ${selected.some(x=>String(x.id)===String(i.id))?"checked":""}><span>${i.image_url?`<img src="${esc(i.image_url)}" alt="" style="width:34px;height:34px;object-fit:contain;vertical-align:middle;margin-right:5px">`:""}${esc(i.name)} <span class="muted">(${money(i.value)})</span></span></label>`).join("")||'<p class="muted small">No catalogue items yet.</p>'}</div></div>`;
  openModal(editing?"Edit trading post":cross?"Create cross-trading post":"Create trading post",`<form id="postForm"><label>Game<select id="postGame" required><option value="">Select a game</option>${games}</select></label>${cross?`<label>Other game / platform<input id="postExternal" maxlength="100" value="${esc(post?.external_game||"")}" required placeholder="Other game or platform"></label>`:""}<label>Description<textarea id="postDescription" maxlength="1000" placeholder="Add useful details">${esc(post?.description||"")}</textarea></label>${picker("offered","Items you're offering",offered)}${picker("wanted","Items you want",wanted)}<label>Contact preference (optional)<input id="postContact" maxlength="120" value="${esc(post?.contact||"")}" placeholder="How should another member contact you?"></label><p class="fine-print">Keep cross-trading separate from regular posts and check each game's trading rules. Never share passwords or account cookies.</p><button class="btn primary full" type="submit">${editing?"Save changes":"Publish post"}</button><div id="postMessage"></div></form>`);
    document.querySelectorAll("[data-picker-search]").forEach(input=>input.addEventListener("input",()=>{const key=input.dataset.pickerSearch,q=input.value.toLowerCase();document.querySelectorAll(`[data-pick="${key}"]`).forEach(c=>c.closest("label").hidden=!c.closest("label").textContent.toLowerCase().includes(q));}));
  $("postForm").onsubmit=async e=>{e.preventDefault();const selected=id=>[...document.querySelectorAll(`[data-pick="${id}"]:checked`)].map(c=>{const i=itemById(c.value);return i?{id:i.id,name:i.name,game_id:i.game_id,value:Number(i.value||0),image_url:i.image_url||null}:null;}).filter(Boolean);const offer=selected("offered"),want=selected("wanted");if(!offer.length&&!$("postDescription").value.trim())return setMessage("postMessage","Add an offered item or a description.","error");if(!want.length)return setMessage("postMessage","Select at least one item you want.","error");const payload={user_id:state.user.id,game_id:Number($("postGame").value),item_name:offer[0]?.name||null,description:$("postDescription").value.trim(),status:post?.status||"active",post_type:cross?"cross":"trade",type:cross?"cross":"trade",external_game:cross?$("postExternal").value.trim():null,contact:$("postContact").value.trim()||null,offering_items:offer,wanted_catalog_items:want};const result=editing?await db.from("listings").update(payload).eq("id",post.id).eq("user_id",state.user.id):await db.from("listings").insert(payload);if(result.error)return setMessage("postMessage",result.error.message,"error");closeModal();toast(editing?"Post updated.":"Post published.","success");await refresh();};
}
async function openOfferForm(post) {
  const items=state.items;
  const picker=items.map(i=>`<label class="check-option"><input type="checkbox" data-offer-item="${i.id}"><span>${esc(i.name)} (${money(i.value)})</span></label>`).join("")||'<p class="muted">No catalogue items are available yet.</p>';
  openModal("Make an offer",`<p class="muted small">Your offer will be sent to ${esc(profileById(post.user_id)?.username||"the listing owner")}.</p><div class="trade-section-label">SELECT ITEMS YOU ARE OFFERING</div><div class="check-list">${picker}</div><label>Message (optional)<textarea id="offerMessage" maxlength="1000" placeholder="Add a short note"></textarea></label><div class="trade-section-label">ITEMS FROM THE LISTING</div>${renderTradeItems(itemList(post,"offering_items"),"No catalogue items listed; discuss the details in your message.")}<button class="btn primary full" id="sendOfferBtn">Send offer</button>`);
  $("sendOfferBtn").onclick=async()=>{const offered=[...document.querySelectorAll("[data-offer-item]:checked")].map(c=>{const i=itemById(c.dataset.offerItem);return i?{id:i.id,name:i.name,game_id:i.game_id,value:Number(i.value||0),image_url:i.image_url||null}:null;}).filter(Boolean);if(!offered.length)return toast("Select at least one item to offer.","error");const {error}=await db.from("trade_offers").insert({listing_id:post.id,sender_id:state.user.id,receiver_id:post.user_id,offered_items:offered,requested_items:itemList(post,"offering_items"),message:$("offerMessage").value.trim()||null});if(error)return toast(error.message,"error");closeModal();toast("Your offer was sent.","success");await refresh();};
}
function renderOfferCard(o,received) {
  const other=profileById(received?o.sender_id:o.receiver_id),listing=state.listings.find(p=>String(p.id)===String(o.listing_id));
  return `<article class="post-card"><div class="post-top"><div><strong>${received?"Offer from ":"Offer to "}${esc(other?.username||"Member")}</strong><div class="post-meta">${date(o.created_at)} · ${listing?esc(gameName(listing.game_id)):"Listing removed"}</div></div><span class="pill ${o.status==="accepted"?"green":""}">${esc(o.status)}</span></div><div class="trade-section-label">THEIR OFFER</div>${renderTradeItems(o.offered_items,"No items attached")}<div class="trade-section-label">REQUESTED ITEMS</div>${renderTradeItems(o.requested_items,"Not specified")}<p>${esc(o.message||"")}</p>${o.status==="pending"?`<div class="btn-row">${received?`<button class="btn small-btn success" data-action="offer-accept" data-id="${o.id}">Accept</button><button class="btn small-btn danger" data-action="offer-decline" data-id="${o.id}">Decline</button>`:`<button class="btn small-btn danger" data-action="offer-cancel" data-id="${o.id}">Cancel offer</button>`}</div>`:""}</article>`;
}
function renderOffers() {
  const received=state.offers.filter(o=>o.receiver_id===state.user.id),sent=state.offers.filter(o=>o.sender_id===state.user.id);
  $("receivedOffers").innerHTML=received.length?received.map(o=>renderOfferCard(o,true)).join(""):empty("No offers received yet.");
  $("sentOffers").innerHTML=sent.length?sent.map(o=>renderOfferCard(o,false)).join(""):empty("You have not sent any offers.");
}
async function offerAction(id,command) { try{await api("offer_action",{offer_id:id,command});toast("Offer updated.","success");await refresh();}catch(e){toast(e.message,"error");} }
async function toggleFavorite(table,id,column) {
  const list=table==="favorites"?state.favorites:state.listingFavorites;
  const existing=list.find(x=>String(x[column])===String(id));
  const result=existing?await db.from(table).delete().eq("user_id",state.user.id).eq(column,id):await db.from(table).insert({user_id:state.user.id,[column]:id});
  if(result.error)return toast(result.error.message,"error");await refresh();
}
function renderFavorites() {
  const itemIds=state.favorites.map(f=>itemById(f.item_id)).filter(Boolean);
  const postIds=state.listingFavorites.map(f=>state.listings.find(p=>String(p.id)===String(f.listing_id))).filter(Boolean);
  $("favoriteItems").innerHTML=itemIds.length?itemIds.map(i=>`<div class="item-card"><div class="item-name">${esc(i.name)}</div><div class="item-value">${money(i.value)}</div><button class="btn small-btn" data-action="item-favorite" data-id="${i.id}">Remove</button></div>`).join(""):empty("No saved items.");
  $("favoritePosts").innerHTML=postIds.length?postIds.map(renderPostCard).join(""):empty("No saved posts.");
}
async function showItemDetails(id) {
  const item=itemById(id);if(!item)return;
  const history=await rows(db.from("value_history").select("*").eq("item_id",id).order("created_at",{ascending:false}).limit(10),"value history");
  openModal(item.name,`${item.image_url?`<img src="${esc(item.image_url)}" style="width:100%;height:180px;object-fit:contain;background:#f7f7fb;border-radius:12px">`:""}<p><strong>${money(item.value)} value</strong> · ${esc(gameName(item.game_id))}</p><p class="muted small">${esc(item.rarity||"Rarity not set")} ${item.demand?"· "+esc(item.demand):""}</p><p>${esc(item.description||"No description available.")}</p><h3>Value history</h3>${history.length?history.map(h=>`<div class="leader-row"><span>${money(h.old_value)} → ${money(h.new_value)}</span><span class="post-meta">${date(h.created_at)}</span></div>`).join(""):empty("No value changes recorded yet.")}`);
}
function renderChatRooms() {
  const rooms=state.chatRooms;
  $("chatRoomList").innerHTML=rooms.length?rooms.map(r=>`<button class="chat-room-btn ${String(state.selectedRoom)===String(r.id)?"active":""}" data-action="open-room" data-id="${r.id}">${r.room_type==="general"?"# ":"▦ "}${esc(r.title)}${r.archived_at?" · Archived":""}</button>`).join(""):empty("No chat rooms yet.");
  if(!state.selectedRoom&&rooms.length){const general=rooms.find(r=>r.room_type==="general");if(general)openChatRoom(general.id);}
}
async function openChatRoom(id) {
  state.selectedRoom=String(id);const room=state.chatRooms.find(r=>String(r.id)===String(id));
  $("chatRoomTitle").textContent=room?.title||"Community Chat";
  $("chatRoomSub").textContent=room?.archived_at?"Archived channel · history is read-only":"Messages are visible to signed-in members";
  $("chatInput").disabled=!!room?.archived_at;$("chatComposer").querySelector("button").disabled=!!room?.archived_at;
  renderChatRooms();
  if(state.chatChannel){await db.removeChannel(state.chatChannel);state.chatChannel=null;}
  await loadChatMessages();
  state.chatChannel=db.channel("room-"+id).on("postgres_changes",{event:"*",schema:"public",table:"chat_messages",filter:"room_id=eq."+id},()=>loadChatMessages()).subscribe();
}
async function loadChatMessages() {
  if(!state.selectedRoom)return;
  const list=await rows(db.from("chat_messages").select("*").eq("room_id",state.selectedRoom).is("deleted_at",null).order("created_at",{ascending:true}).limit(120),"chat messages");
  $("chatMessages").innerHTML=list.length?list.map(m=>{const p=profileById(m.user_id);return `<div class="message ${m.user_id===state.user.id?"mine":""}"><strong>${esc(p?.username||"Member")}</strong><p>${esc(m.body)}</p><time>${date(m.created_at)}</time><button class="text-btn" data-action="report-message" data-id="${m.id}" data-kind="chat_message">Report</button></div>`;}).join(""):empty("No messages here yet. Start the conversation.");
  $("chatMessages").scrollTop=$("chatMessages").scrollHeight;
}
async function sendChat(e) {
  e.preventDefault();const body=$("chatInput").value.trim();if(!body||!state.selectedRoom)return;
  const {error}=await db.from("chat_messages").insert({room_id:Number(state.selectedRoom),user_id:state.user.id,body});
  if(error)return toast(error.message,"error");$("chatInput").value="";await loadChatMessages();
}
function renderDMUsers() {
  const q=$("dmSearch").value.toLowerCase().trim();
  const matches=state.profiles.filter(p=>p.id!==state.user.id&&(!q||String(p.username||"").toLowerCase().includes(q))).slice(0,20);
  $("dmUserResults").innerHTML=matches.length?matches.map(p=>`<button class="dm-user-btn" data-action="open-dm-user" data-id="${esc(p.id)}">${esc(p.username||"Member")}</button>`).join(""):empty(q?"No members found.":"Search for a member to start a conversation.");
  const convs=state.conversations;
  $("dmConversationList").innerHTML=convs.length?convs.map(c=>{const other=c.member_a===state.user.id?c.member_b:c.member_a;return `<button class="conversation-btn ${state.selectedConversation===c.id?"active":""}" data-action="open-conversation" data-id="${c.id}">${esc(profileById(other)?.username||"Member")}</button>`;}).join(""):empty("No conversations yet.");
}
async function openDMUser(userId) {
  try{const result=await api("conversation_open",{user_id:userId});state.selectedDMUser=userId;state.selectedConversation=result.conversation_id;await refresh();await openConversation(result.conversation_id);}catch(e){toast(e.message,"error");}
}
async function openConversation(id) {
  state.selectedConversation=id;
  const conv=state.conversations.find(c=>c.id===id);const other=conv?(conv.member_a===state.user.id?conv.member_b:conv.member_a):state.selectedDMUser;
  $("dmTitle").textContent=profileById(other)?.username||"Private conversation";
  $("dmInput").disabled=false;$("dmSend").disabled=false;renderDMUsers();
  if(state.dmChannel){await db.removeChannel(state.dmChannel);state.dmChannel=null;}
  await loadDMMessages();
  state.dmChannel=db.channel("dm-"+id).on("postgres_changes",{event:"*",schema:"public",table:"private_messages",filter:"conversation_id=eq."+id},()=>loadDMMessages()).subscribe();
}
async function loadDMMessages() {
  if(!state.selectedConversation)return;
  const list=await rows(db.from("private_messages").select("*").eq("conversation_id",state.selectedConversation).order("created_at",{ascending:true}).limit(120),"private messages");
  $("dmMessages").innerHTML=list.length?list.map(m=>`<div class="message ${m.sender_id===state.user.id?"mine":""}"><strong>${esc(profileById(m.sender_id)?.username||"Member")}</strong><p>${esc(m.body)}</p><time>${date(m.created_at)}</time><button class="text-btn" data-action="report-message" data-id="${m.id}" data-kind="private_message">Report</button></div>`).join(""):empty("No messages yet. Say hello.");
  $("dmMessages").scrollTop=$("dmMessages").scrollHeight;
}
async function sendDM(e) {
  e.preventDefault();const body=$("dmInput").value.trim();if(!body||!state.selectedConversation)return;
  const {error}=await db.from("private_messages").insert({conversation_id:state.selectedConversation,sender_id:state.user.id,body});
  if(error)return toast(error.message,"error");$("dmInput").value="";await loadDMMessages();
}
async function renderMiddlemen() {
  const approved=state.middlemanApps.filter(a=>a.status==="approved");
  const mmStats=await rows(db.from("middleman_public_stats").select("*"),"Middleman stats");
  const stats=new Map();state.reviews.forEach(r=>{const x=stats.get(r.middleman_id)||{sum:0,count:0};x.sum+=Number(r.rating);x.count++;stats.set(r.middleman_id,x);});
  $("middlemenList").innerHTML=approved.length?approved.map(a=>{const p=profileById(a.user_id),s=stats.get(a.user_id)||{sum:0,count:0},rank=mmStats.find(x=>x.middleman_id===a.user_id);return `<article class="middleman-card"><div class="user-line">${avatar(p)}<div><strong>${esc(p?.username||a.display_name)}</strong><div class="post-meta">Approved Middleman</div></div></div><p class="rating">${s.count?(s.sum/s.count).toFixed(2)+" / 5 · "+s.count+" reviews":"No reviews yet"}</p><p class="muted small">${rank?.successful_transactions||0} completed · ${rank?.disputed_transactions||0} disputes</p><p class="muted small">${esc(p?.bio||a.experience||"Community Middleman")}</p>${state.reviews.filter(r=>r.middleman_id===a.user_id).sort((x,y)=>new Date(y.created_at)-new Date(x.created_at)).slice(0,2).map(r=>`<div class="review-snippet"><strong>${esc(profileById(r.reviewer_id)?.username||"Member")} · ${r.rating}/5</strong><p>${esc(r.review)}</p><button class="text-btn" data-action="report-review" data-id="${r.id}">Report review</button></div>`).join("")}<button class="btn small-btn" data-action="request-middleman" data-id="${esc(a.user_id)}">Request Middleman</button><button class="btn small-btn" data-action="view-user" data-id="${esc(a.user_id)}">View profile</button></article>`;}).join(""):empty("There are no approved Middlemen yet.");
  const mine=state.middlemanApps.find(a=>a.user_id===state.user.id);
  $("myApplication").innerHTML=mine?`<span class="pill ${mine.status==="approved"?"green":""}">${esc(mine.status)}</span><p class="muted small">Submitted ${date(mine.created_at)}</p>${mine.reason?`<p>${esc(mine.reason)}</p>`:""}`:empty("You have not applied to become a Middleman.");
}
  const tx=state.transactions;
  $("mmTransactions").innerHTML=tx.length?tx.map(t=>{const other=t.middleman_id===state.user.id?(t.requester_id===state.user.id?t.other_party_id:t.requester_id):(t.middleman_id);return `<article class="post-card"><div class="post-top"><strong>Transaction with ${esc(profileById(other)?.username||"Member")}</strong><span class="pill ${t.status==="completed"?"green":""}">${esc(t.status)}</span></div><p class="muted small">Middleman: ${esc(profileById(t.middleman_id)?.username||"Member")} · ${date(t.created_at)}</p>${t.middleman_id===state.user.id&&t.status==="requested"?`<div class="btn-row"><button class="btn small-btn success" data-action="mm-accept" data-id="${t.id}">Accept</button><button class="btn small-btn danger" data-action="mm-decline" data-id="${t.id}">Decline</button></div>`:""}${[t.requester_id,t.other_party_id].includes(state.user.id)&&["accepted","in_progress","awaiting_confirmation"].includes(t.status)?`<button class="btn small-btn success" data-action="mm-confirm" data-id="${t.id}">Confirm completion</button>`:""}${t.status==="completed"&&[t.requester_id,t.other_party_id].includes(state.user.id)&&!state.reviews.some(r=>r.transaction_id===t.id&&r.reviewer_id===state.user.id)?`<button class="btn small-btn" data-action="mm-review" data-id="${t.id}">Rate Middleman</button>`:""}${[t.requester_id,t.other_party_id].includes(state.user.id)&&["accepted","in_progress","awaiting_confirmation"].includes(t.status)?`<button class="btn small-btn danger" data-action="mm-dispute" data-id="${t.id}">Report a dispute</button>`:""}</article>`;}).join(""):empty("No Middleman transactions yet.");
}
function openApplyMiddleman() {
  openModal("Apply to become a Middleman",`<form id="mmApplyForm"><label>Display name<input id="mmDisplayName" maxlength="50" required value="${esc(state.profile?.username||"")}"></label><label>Roblox username<input id="mmRoblox" maxlength="40" required value="${esc(state.profile?.roblox_username||"")}"></label><label>Experience<textarea id="mmExperience" maxlength="1500" placeholder="Describe your experience helping with trades."></textarea></label><button class="btn primary full">Submit application</button></form>`);
  $("mmApplyForm").onsubmit=async e=>{e.preventDefault();const {error}=await db.from("middleman_applications").insert({user_id:state.user.id,display_name:$("mmDisplayName").value.trim(),roblox_username:$("mmRoblox").value.trim(),experience:$("mmExperience").value.trim()||null});if(error)return toast(error.message,"error");closeModal();toast("Application submitted.","success");await refresh();};
}
async function openMMRequest(middlemanId) {
  const choices=state.profiles.filter(p=>p.id!==state.user.id&&p.id!==middlemanId).map(p=>`<option value="${esc(p.id)}">${esc(p.username||"Member")}</option>`).join("");
  openModal("Request a Middleman",`<p class="muted small">Choose the other person involved in this transaction.</p><form id="mmRequestForm"><label>Other participant<select id="mmOtherParty" required><option value="">Select member</option>${choices}</select></label><label>Transaction details<textarea id="mmDetails" maxlength="1200" placeholder="Describe the trade and what needs to be verified."></textarea></label><button class="btn primary full">Send request</button></form>`);
  $("mmRequestForm").onsubmit=async e=>{e.preventDefault();const {error}=await db.from("middleman_transactions").insert({requester_id:state.user.id,other_party_id:$("mmOtherParty").value,middleman_id:middlemanId,details:$("mmDetails").value.trim()||null});if(error)return toast(error.message,"error");closeModal();toast("Middleman request sent.","success");await refresh();};
}
function openDisputeForm(id) {
  openModal("Report a Middleman transaction dispute",`<form id="middlemanDisputeForm"><p class="muted small">Explain the issue so the Middleman and staff can review it.</p><label>Dispute details<textarea id="middlemanDisputeReason" minlength="5" maxlength="1000" required placeholder="Describe the problem..."></textarea></label><button class="btn danger full">Submit dispute</button></form>`);
  $("middlemanDisputeForm").onsubmit=async e=>{e.preventDefault();try{await api("middleman_dispute",{transaction_id:id,reason:$("middlemanDisputeReason").value.trim()});closeModal();toast("Dispute submitted.","success");await refresh();}catch(err){toast(err.message,"error");}};
}
async function confirmMiddleman(id) { try{const r=await api("middleman_confirm",{transaction_id:id});toast(r.completed?"Both participants confirmed. Transaction completed.":"Your confirmation was recorded.","success");await refresh();}catch(e){toast(e.message,"error");} }
async function decideMiddleman(id,command) { try{await api("middleman_decide",{transaction_id:id,command});toast("Transaction request updated.","success");await refresh();}catch(e){toast(e.message,"error");} }
function openMMReview(id) {
  const tx=state.transactions.find(t=>t.id===id);if(!tx)return;
  openModal("Rate this Middleman",`<form id="mmReviewForm"><label>Rating<select id="mmRating"><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Okay</option><option value="2">2 — Poor</option><option value="1">1 — Very poor</option></select></label><label>Written review<textarea id="mmReviewText" minlength="5" maxlength="1200" required placeholder="Describe your experience."></textarea></label><button class="btn primary full">Submit review</button></form>`);
  $("mmReviewForm").onsubmit=async e=>{e.preventDefault();const {error}=await db.from("middleman_reviews").insert({transaction_id:id,reviewer_id:state.user.id,middleman_id:tx.middleman_id,rating:Number($("mmRating").value),review:$("mmReviewText").value.trim()});if(error)return toast(error.message,"error");closeModal();toast("Review submitted.","success");await refresh();};
}
async function renderLeaderboards() {
  const counts=new Map();state.listings.forEach(p=>{if(postStatus(p)==="active")counts.set(p.user_id,(counts.get(p.user_id)||0)+1);});
  const traders=[...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10);
  $("traderLeaderboard").innerHTML=traders.length?traders.map(([id,n],i)=>`<div class="leader-row"><div class="leader-left"><span class="leader-rank">${i+1}</span>${avatar(profileById(id))}<strong>${esc(profileById(id)?.username||"Member")}</strong></div><span class="pill">${n} active posts</span></div>`).join(""):empty("No active trader stats yet.");
  const mm=await rows(db.from("middleman_public_stats").select("*").order("average_rating",{ascending:false}).order("successful_transactions",{ascending:false}),"Middleman leaderboard");
  $("middlemanLeaderboard").innerHTML=mm.length?mm.slice(0,10).map((m,i)=>`<div class="leader-row"><div class="leader-left"><span class="leader-rank">${i+1}</span><strong>${esc(profileById(m.middleman_id)?.username||"Middleman")}</strong></div><span class="rating">${Number(m.average_rating).toFixed(2)} ★</span><span class="post-meta">${m.successful_transactions} completed · ${m.review_count} reviews · ${m.disputed_transactions||0} disputes</span></div>`).join(""):empty("No Middleman ratings yet.");
}
async function renderGiveaways() {
  const [counts,ownEntries]=await Promise.all([rows(db.from("giveaway_public_counts").select("*"),"giveaway entry counts"),rows(db.from("giveaway_entries").select("giveaway_id").eq("user_id",state.user.id),"my giveaway entries")]);
  $("giveawayList").innerHTML=state.giveaways.length?state.giveaways.map(g=>{const entry=counts.find(e=>e.giveaway_id===g.id),count=entry?.entry_count||0,entered=ownEntries.some(e=>e.giveaway_id===g.id);const winner=profileById(g.winner_id);return `<article class="giveaway-card"><span class="pill ${g.status==="active"?"green":""}">${esc(g.status)}</span><h2>${esc(g.title)}</h2><p>${esc(g.description||"")}</p><p><strong>Prize:</strong> ${esc(g.prize)}</p><p class="muted small">Ends ${date(g.ends_at)} · ${count} entries</p>${g.winner_id?`<p class="rating">Winner: ${esc(winner?.username||"Member")}</p>`:g.status==="active"&&new Date(g.ends_at)>new Date()?`<button class="btn ${entered?"":"primary"}" data-action="giveaway-enter" data-id="${g.id}" ${entered?"disabled":""}>${entered?"Entered":"Enter giveaway"}</button>`:""}<p class="fine-print">Free to enter. No payment is required.</p></article>`;}).join(""):empty("No giveaways are running right now.");
}
async function enterGiveaway(id) { const {error}=await db.from("giveaway_entries").insert({giveaway_id:id,user_id:state.user.id});if(error)return toast(error.message,"error");toast("You have entered the giveaway.","success");await renderGiveaways(); 
}
async function submitStaffApplication(e) {
  e.preventDefault();const requested_role=$("staffRequestedRole").value,experience=$("staffExperience").value.trim();if(experience.length<10)return toast("Please add more detail about your experience.","error");
  const {error}=await db.from("staff_applications").insert({user_id:state.user.id,requested_role,experience});if(error)return toast(error.message,"error");$("staffApplicationForm").reset();toast("Staff application submitted.","success");await refresh();
}
async function adminStaffApplication(id,status) {
  try{await api("staff_application",{application_id:Number(id),status});toast("Staff application updated.","success");await refresh();renderAdmin();}catch(e){toast(e.message,"error");}
}
async function resolveMiddlemanDispute(id) {
  openModal("Resolve transaction dispute",`<form id="resolveDisputeForm"><label>Resolution note<textarea id="resolveDisputeReason" minlength="5" maxlength="1000" required placeholder="Record the staff decision and next steps."></textarea></label><button class="btn primary full">Close dispute</button></form>`);
  $("resolveDisputeForm").onsubmit=async e=>{e.preventDefault();try{await api("middleman_resolve",{transaction_id:id,reason:$("resolveDisputeReason").value.trim()});closeModal();toast("Dispute closed and participants notified.","success");await refresh();renderAdmin();}catch(err){toast(err.message,"error");}};
}
async function renderTickets() {
  $("ticketList").innerHTML=state.tickets.length?state.tickets.map(t=>`<button class="conversation-btn ${state.selectedTicket===t.id?"active":""}" data-action="open-ticket" data-id="${t.id}"><strong>${esc(t.subject)}</strong><br><span class="post-meta">${esc(t.status)} · ${date(t.updated_at)}</span></button>`).join(""):empty("You have no support tickets.");
  const active=state.sanctions.filter(s=>!s.revoked_at&&(!s.expires_at||new Date(s.expires_at)>new Date())&&["mute","ban","suspend","block"].includes(s.action));
  const ownActive=active.filter(s=>s.user_id===state.user.id);
  $("appealSanction").innerHTML='<option value="">Select an active action</option>'+ownActive.map(s=>`<option value="${s.id}">${esc(s.action)} · ${esc(s.reason.slice(0,80))}</option>`).join("");
  const ownAppeals=state.appeals.filter(a=>a.user_id===state.user.id);
  $("myAppeals").innerHTML=ownAppeals.length?'<h3>Your appeals</h3>'+ownAppeals.map(a=>`<div class="leader-row"><span>${esc(a.appeal_text.slice(0,100))}</span><span class="pill">${esc(a.status)}</span></div>`).join(""):'';
  $("myStaffApplications").innerHTML=state.staffApps.filter(a=>a.user_id===state.user.id).map(a=>`<div class="leader-row"><span>${esc(a.requested_role.replaceAll("_"," "))}</span><span class="pill">${esc(a.status)}</span></div>`).join("");
  if(state.selectedTicket)await loadTicketMessages();
    }
async function loadTicketMessages() {
  const ticket=state.tickets.find(t=>t.id===state.selectedTicket);if(!ticket)return;
  $("ticketDetailTitle").textContent=ticket.subject;
  const list=await rows(db.from("support_messages").select("*").eq("ticket_id",ticket.id).order("created_at",{ascending:true}),"ticket messages");
  $("ticketMessages").innerHTML=list.length?list.map(m=>`<div class="message ${m.author_id===state.user.id?"mine":""}"><strong>${esc(profileById(m.author_id)?.username||"Support staff")}</strong><p>${esc(m.body)}</p><time>${date(m.created_at)}</time></div>`).join(""):empty("No replies yet.");
  $("ticketReply").disabled=false;$("ticketReplyBtn").disabled=false;
}
async function createTicket(e) {
  e.preventDefault();const payload={creator_id:state.user.id,category:$("ticketCategory").value,subject:$("ticketSubject").value.trim()};
  const {data,error}=await db.from("support_tickets").insert(payload).select("id").single();if(error)return toast(error.message,"error");
  const body=$("ticketBody").value.trim();const reply=await db.from("support_messages").insert({ticket_id:data.id,author_id:state.user.id,body});if(reply.error)toast("Ticket opened, but the first message could not be sent: "+reply.error.message,"error");
  $("ticketForm").reset();toast("Support ticket created.","success");await refresh();state.selectedTicket=data.id;await renderTickets();
}
async function submitAppeal(e) {
  e.preventDefault();const sanctionId=Number($("appealSanction").value),text=$("appealText").value.trim();if(!sanctionId||text.length<10)return toast("Choose an active action and explain your appeal.","error");
  const {error}=await db.from("moderation_appeals").insert({sanction_id:sanctionId,user_id:state.user.id,appeal_text:text});if(error)return toast(error.message,"error");$("appealForm").reset();toast("Appeal submitted for review.","success");await refresh();
}
async function sendTicketReply(e) {
  e.preventDefault();const body=$("ticketReply").value.trim();if(!body||!state.selectedTicket)return;
  const {error}=await db.from("support_messages").insert({ticket_id:state.selectedTicket,author_id:state.user.id,body});if(error)return toast(error.message,"error");$("ticketReply").value="";await loadTicketMessages();
}
function renderNotifications() {
  $("notificationsList").innerHTML=state.notifications.length?state.notifications.map(n=>`<article class="post-card"><div class="post-top"><strong>${esc(n.title)}</strong>${n.read?'<span class="pill">Read</span>':'<span class="pill green">New</span>'}</div><p>${esc(n.body||"")}</p><div class="post-meta">${date(n.created_at)}</div>${!n.read?`<button class="btn small-btn" data-action="notification-read" data-id="${n.id}">Mark as read</button>`:""}</article>`).join(""):empty("You have no notifications.");
}
async function markNotification(id) { const {error}=await db.from("notifications").update({read:true}).eq("id",id).eq("user_id",state.user.id);if(error)return toast(error.message,"error");await refresh(); }
async function markAllNotifications() { const {error}=await db.from("notifications").update({read:true}).eq("user_id",state.user.id).eq("read",false);if(error)return toast(error.message,"error");await refresh(); }

function renderProfile() {
  if(!state.profile)return;
  $("profileUsername").value=state.profile.username||"";$("profileRoblox").value=state.profile.roblox_username||"";$("profileRoblox").disabled=!!state.profile.roblox_verified_at;$("profileBio").value=state.profile.bio||"";
  $("profileEmail").textContent="Email: "+(state.user.email||"");$("profileJoined").textContent="Joined: "+shortDate(state.user.created_at);
  $("profileAvatarPreview").src=state.profile.avatar_url||"data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="100%" height="100%" rx="60" fill="#f0edff"/><text x="50%" y="56%" text-anchor="middle" font-size="42" fill="#6d55d9" font-family="Arial">'+esc((state.profile.username||"?").slice(0,1).toUpperCase())+'</text></svg>');
  $("profileBannerPreview").src=state.profile.banner_url||"data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="120"><rect width="100%" height="100%" fill="#f0edff"/><text x="50%" y="55%" text-anchor="middle" font-size="22" fill="#6d55d9" font-family="Arial">ROHBLOX</text></svg>');
  $("robloxVerifiedStatus").textContent=state.profile.roblox_verified_at?"Verified Roblox account: "+(state.profile.roblox_username||"")+" · "+shortDate(state.profile.roblox_verified_at):"Roblox account is not verified.";
}
async function saveProfile(e) {
  e.preventDefault();const username=$("profileUsername").value.trim();if(username.length<3)return setMessage("profileMessage","Username must contain at least 3 characters.","error");
  const {data,error}=await db.from("profiles").update({username,roblox_username:$("profileRoblox").value.trim()||null,bio:$("profileBio").value.trim()||null}).eq("id",state.user.id).select("*").single();
  if(error)return setMessage("profileMessage",error.message,"error");state.profile=data;setMessage("profileMessage","Profile saved.","success");await refresh();
}
async function uploadProfileImage(file,kind) {
  if(!file)return;if(!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type))return toast("Choose a PNG, JPG, WEBP or GIF image.","error");
  if(file.size>5*1024*1024)return toast("Image must be 5 MB or smaller.","error");
  const ext=file.type.split("/")[1].replace("jpeg","jpg");const path=`profiles/${state.user.id}/${kind}-${Date.now()}.${ext}`;
  const {error}=await db.storage.from("rohblox-assets").upload(path,file,{upsert:true,contentType:file.type});if(error)return toast(error.message,"error");
  const {data}=db.storage.from("rohblox-assets").getPublicUrl(path);const field=kind==="avatar"?"avatar_url":"banner_url";
  const result=await db.from("profiles").update({[field]:data.publicUrl}).eq("id",state.user.id);if(result.error)return toast(result.error.message,"error");
  toast("Image uploaded.","success");await refresh();
}
let activeRobloxChallenge=false;
async function startRobloxVerification() {
  try{const result=await api("roblox_start",{username:$("verifyRobloxUsername").value.trim()});activeRobloxChallenge=true;$("robloxVerifyResult").innerHTML=`<strong>Temporary code</strong><p><code>${esc(result.code)}</code></p><p>Open your Roblox profile settings and add this exact code to your public About section. Return here and verify within ${result.expires_in_minutes} minutes.</p>`;$("finishRobloxVerify").classList.remove("hidden");}catch(e){toast(e.message,"error");}
}
async function finishRobloxVerification() {
  if(!activeRobloxChallenge)return;try{const result=await api("roblox_verify");activeRobloxChallenge=false;$("finishRobloxVerify").classList.add("hidden");$("robloxVerifyResult").textContent="Verified Roblox account: "+result.username;toast("Roblox account verified.","success");await refresh();}catch(e){toast(e.message,"error");}
}
async function changePassword(e) {
  e.preventDefault();const a=$("settingsPassword").value,b=$("settingsPasswordConfirm").value;if(a.length<6)return toast("Password must be at least 6 characters.","error");if(a!==b)return toast("Passwords do not match.","error");
  const {error}=await db.auth.updateUser({password:a});if(error)return setMessage("settingsMessage",error.message,"error");$("passwordForm").reset();setMessage("settingsMessage","Password updated successfully.","success");
}
async function openUserProfile(id) {
  const p=profileById(id);if(!p)return;
  const isBlocked=await rows(db.from("user_blocks").select("blocked_id").eq("blocker_id",state.user.id).eq("blocked_id",id),"block status");
  const activePosts=state.listings.filter(x=>x.user_id===id&&postStatus(x)==="active").length;
  const isMM=state.middlemanApps.some(x=>x.user_id===id&&x.status==="approved");
  const mmReviews=state.reviews.filter(r=>r.middleman_id===id).sort((x,y)=>new Date(y.created_at)-new Date(x.created_at)).slice(0,5);
  const reviewAverage=mmReviews.length?state.reviews.filter(r=>r.middleman_id===id).reduce((sum,r)=>sum+Number(r.rating),0)/state.reviews.filter(r=>r.middleman_id===id).length:0;
  openModal("Member profile",`${p.banner_url?`<img src="${esc(p.banner_url)}" style="width:100%;height:100px;object-fit:cover;border-radius:10px">`:""}<div class="user-line" style="margin:14px 0">${avatar(p)}<div><h3>${esc(p.username||"Member")}</h3><span class="post-meta">${p.roblox_verified_at?"Verified Roblox account":"Roblox not verified"}</span></div></div><p>${esc(p.bio||"No bio added.")}</p><p class="muted small">Roblox: ${esc(p.roblox_username||"Not provided")}</p><p class="muted small">Member since ${shortDate(p.created_at)} · ${activePosts} active posts</p><div class="btn-row"><span class="pill">Member</span>${p.roblox_verified_at?'<span class="pill green">Verified</span>':''}${isMM?'<span class="pill green">Middleman</span>':''}</div>${isMM?`<h3 style="margin-top:15px">Middleman reputation · ${reviewAverage.toFixed(2)}/5</h3>${mmReviews.map(r=>`<div class="review-snippet"><strong>${esc(profileById(r.reviewer_id)?.username||"Member")} · ${r.rating}/5</strong><p>${esc(r.review)}</p><span class="post-meta">${shortDate(r.created_at)}</span><button class="text-btn" data-action="report-review" data-id="${r.id}">Report review</button></div>`).join("")||empty("No reviews yet.")}`:""}<div class="btn-row"><button class="btn primary" data-action="start-dm" data-id="${esc(id)}">Message</button><button class="btn" data-action="block-user" data-id="${esc(id)}">${isBlocked.length?"Unblock member":"Block member"}</button><button class="btn danger" data-action="report-user" data-id="${esc(id)}">Report member</button></div>`);
}
async function blockUser(id) {
  const existing=await rows(db.from("user_blocks").select("blocked_id").eq("blocker_id",state.user.id).eq("blocked_id",id),"block status");
  if(existing.length){const {error}=await db.from("user_blocks").delete().eq("blocker_id",state.user.id).eq("blocked_id",id);if(error)return toast(error.message,"error");closeModal();toast("Member unblocked.","success");return;}
  if(!confirm("Block this member? You will not be able to start or continue a private conversation while the block is active."))return;
  const {error}=await db.from("user_blocks").insert({blocker_id:state.user.id,blocked_id:id});if(error&&error.code!=="23505")return toast(error.message,"error");closeModal();toast("Member blocked.","success");
}
function openReportForm(kind,id) {
  openModal("Report content",`<form id="reportForm"><p class="muted small">Reports are reviewed by the moderation team. Include a clear reason.</p><label>Reason<textarea id="reportReason" minlength="5" maxlength="1200" required placeholder="Explain what happened..."></textarea></label><button class="btn danger full">Submit report</button></form>`);
  $("reportForm").onsubmit=async e=>{e.preventDefault();const {error}=await db.from("moderation_reports").insert({reporter_id:state.user.id,target_type:kind,target_id:String(id),reason:$("reportReason").value.trim()});if(error)return toast(error.message,"error");closeModal();toast("Report submitted for review.","success");};
}
async function renderAdmin() {
  if(!state.isStaff)return;
  const root=$("adminContent");
  const adminOnlyTabs=["catalogue","roles","middlemen","staffApplications","giveaways","announcements"];
  if(!state.isAdmin&&adminOnlyTabs.includes(state.adminTab))state.adminTab=state.canModerate?"moderation":"reports";
  if(!state.canModerate&&state.adminTab==="moderation")state.adminTab="reports";
  document.querySelectorAll("[data-admin-tab]").forEach(b=>{b.classList.toggle("active",b.dataset.adminTab===state.adminTab);b.classList.toggle("hidden",(adminOnlyTabs.includes(b.dataset.adminTab)&&!state.isAdmin)||(b.dataset.adminTab==="moderation"&&!state.canModerate));});
  if(state.adminTab==="catalogue") {
    root.innerHTML=`<div class="admin-grid"><article class="panel"><h2>Add game</h2><form id="adminGameForm"><label>Game name<input id="adminGameName" maxlength="80" required></label><label>Description<input id="adminGameDescription" maxlength="300"></label><label>Image URL (optional)<input id="adminGameImage" type="url" placeholder="https://..."></label><button class="btn primary">Add game</button></form></article><article class="panel"><h2>Add catalogue item</h2><form id="adminItemForm"><label>Game<select id="adminItemGame" required><option value="">Select game</option>${state.games.map(g=>`<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select></label><label>Item name<input id="adminItemName" maxlength="100" required></label><div class="field-grid"><label>Value<input id="adminItemValue" type="number" min="0" step="any" required></label><label>Rarity<input id="adminItemRarity" maxlength="40"></label></div><div class="field-grid"><label>Demand<input id="adminItemDemand" maxlength="40"></label><label>Image URL<input id="adminItemImage" type="url" placeholder="https://..."></label></div><label>Description<textarea id="adminItemDescription" maxlength="1000"></textarea></label><button class="btn primary">Add item</button></form></article></div><article class="panel section-gap"><h2>Games (${state.games.length})</h2>${state.games.length?state.games.map(g=>`<div class="leader-row"><strong>${esc(g.name)}</strong><span class="inline-actions"><span class="pill green">${g.is_approved===false?"Pending":"Approved"}</span><button class="btn small-btn danger" data-action="admin-delete-game" data-id="${g.id}">Delete</button></span></div>`).join(""):empty("No games. Add the first game above.")}</article><article class="panel section-gap"><h2>Items (${state.items.length})</h2>${state.items.length?`<div class="table-wrap"><table><thead><tr><th>Item</th><th>Game</th><th>Value</th><th>Actions</th></tr></thead><tbody>${state.items.map(i=>`<tr><td>${esc(i.name)}</td><td>${esc(gameName(i.game_id))}</td><td>${money(i.value)}</td><td><button class="btn small-btn" data-action="admin-edit-item" data-id="${i.id}">Edit</button> <button class="btn small-btn danger" data-action="admin-delete-item" data-id="${i.id}">Delete</button></td></tr>`).join("")}</tbody></table></div>`:empty("No items. Add the first item above.")}</article>`;
    $("adminGameForm").onsubmit=adminAddGame;$("adminItemForm").onsubmit=adminAddItem;
  } else if(state.adminTab==="roles") {
    const roleRows=await rows(db.from("user_roles").select("*"),"member roles");
    root.innerHTML=`<article class="panel"><h2>Member role management</h2><p class="muted small">Role changes are saved through the protected backend and recorded in the audit log. The Owner role cannot be assigned or removed here.</p><input id="roleSearch" placeholder="Search members..."><div id="roleMemberList">${renderRoleRows(roleRows)}</div></article><article class="panel section-gap"><h2>Recent role changes</h2>${state.roleAudit.length?state.roleAudit.slice(0,20).map(a=>`<div class="leader-row"><span>${esc(profileById(a.target_user_id)?.username||"Member")} · ${esc(a.new_role)}</span><span class="post-meta">${date(a.created_at)}</span></div>`).join(""):empty("No role changes recorded.")}</article>`;
    $("roleSearch").oninput=()=>{$("roleMemberList").innerHTML=renderRoleRows(roleRows,$("roleSearch").value);};
      } else if(state.adminTab==="moderation") {
    root.innerHTML=`<div class="admin-grid"><article class="panel"><h2>Apply moderation action</h2><form id="moderationForm"><label>Member<select id="modUser" required><option value="">Select member</option>${state.profiles.filter(p=>p.id!==state.user.id).map(p=>`<option value="${p.id}">${esc(p.username||p.id)}</option>`).join("")}</select></label><label>Action<select id="modCommand"><option>warn</option><option>mute</option><option>unmute</option><option>ban</option><option>unban</option><option>suspend</option><option>unsuspend</option><option>block</option><option>unblock</option></select></label><label>Reason<textarea id="modReason" minlength="3" maxlength="1000" required></textarea></label><label>Expiry (optional)<input id="modExpiry" type="datetime-local"></label><button class="btn primary">Apply action</button></form></article><article class="panel"><h2>Active restrictions</h2>${state.sanctions.filter(s=>!s.revoked_at&&(!s.expires_at||new Date(s.expires_at)>new Date())).map(s=>`<div class="leader-row"><div><strong>${esc(profileById(s.user_id)?.username||"Member")}</strong><div class="post-meta">${esc(s.action)} · ${esc(s.reason)}</div></div><span class="post-meta">${s.expires_at?date(s.expires_at):"No expiry"}</span></div>`).join("")||empty("No active restrictions.")}</article></div><article class="panel section-gap"><h2>Moderation history</h2>${state.moderationActions.slice(0,40).map(a=>`<div class="leader-row"><div><strong>${esc(a.action)} · ${esc(profileById(a.target_user_id)?.username||"Member")}</strong><div class="post-meta">${esc(a.reason)}</div></div><span class="post-meta">${date(a.created_at)}</span></div>`).join("")||empty("No moderation actions recorded.")}</article>${state.canModerate?`<article class="panel section-gap"><h2>Middleman disputes</h2>${state.transactions.filter(t=>t.status==="disputed").map(t=>`<div class="post-card"><strong>${esc(profileById(t.requester_id)?.username||"Member")} ↔ ${esc(profileById(t.other_party_id)?.username||"Member")}</strong><p class="post-meta">Middleman: ${esc(profileById(t.middleman_id)?.username||"Member")} · ${date(t.updated_at)}</p><p>${esc(t.details||"No details supplied.")}</p><button class="btn small-btn success" data-action="resolve-middleman-dispute" data-id="${t.id}">Close after review</button></div>`).join("")||empty("No disputed transactions.")}</article>`:""}`;
    $("moderationForm").onsubmit=async e=>{e.preventDefault();const expiry=$("modExpiry").value?new Date($("modExpiry").value).toISOString():null;try{await api("moderate",{user_id:$("modUser").value,command:$("modCommand").value,reason:$("modReason").value.trim(),expires_at:expiry});toast("Moderation action recorded.","success");await refresh();}catch(err){toast(err.message,"error");}};
  } else if(state.adminTab==="reports") {
    root.innerHTML=`<article class="panel"><h2>Community reports</h2>${state.reports.length?state.reports.map(r=>`<div class="post-card"><div class="post-top"><strong>${esc(r.target_type)} · ${esc(r.target_id)}</strong><span class="pill">${esc(r.status)}</span></div><p>${esc(r.reason)}</p><p class="post-meta">Reported by ${esc(profileById(r.reporter_id)?.username||"Member")} · ${date(r.created_at)}</p><div class="btn-row"><button class="btn small-btn" data-action="report-status" data-id="${r.id}" data-status="investigating">Investigating</button><button class="btn small-btn success" data-action="report-status" data-id="${r.id}" data-status="resolved">Resolve</button><button class="btn small-btn danger" data-action="report-status" data-id="${r.id}" data-status="dismissed">Dismiss</button></div></div>`).join(""):empty("No community reports.")}</article><article class="panel section-gap"><h2>Moderation appeals</h2>${state.appeals.length?state.appeals.map(a=>`<div class="post-card"><span class="pill">${esc(a.status)}</span><p>${esc(a.appeal_text)}</p><p class="post-meta">${esc(profileById(a.user_id)?.username||"Member")} · ${date(a.created_at)}</p>${a.status==="pending"?`<div class="btn-row"><button class="btn small-btn success" data-action="appeal-status" data-id="${a.id}" data-status="accepted">Accept appeal</button><button class="btn small-btn danger" data-action="appeal-status" data-id="${a.id}" data-status="rejected">Reject appeal</button></div>`:""}</div>`).join(""):empty("No appeals submitted.")}</article>`;
      } else if(state.adminTab==="middlemen") {
    root.innerHTML=`<article class="panel"><h2>Middleman applications</h2>${state.middlemanApps.length?state.middlemanApps.map(a=>`<div class="post-card"><div class="post-top"><strong>${esc(a.display_name)}</strong><span class="pill ${a.status==="approved"?"green":""}">${esc(a.status)}</span></div><p class="muted small">${esc(a.roblox_username)} · ${esc(profileById(a.user_id)?.username||"Member")}</p><p>${esc(a.experience||"No experience details provided.")}</p>${a.status==="pending"?`<div class="btn-row"><button class="btn small-btn success" data-action="mm-application" data-id="${a.id}" data-status="approved">Approve</button><button class="btn small-btn danger" data-action="mm-application" data-id="${a.id}" data-status="rejected">Reject</button></div>`:""}</div>`).join(""):empty("No applications.")}</article><article class="panel section-gap"><h2>Disputed transactions</h2>${state.transactions.filter(t=>t.status==="disputed").map(t=>`<div class="post-card"><strong>${esc(profileById(t.requester_id)?.username||"Member")} ↔ ${esc(profileById(t.other_party_id)?.username||"Member")}</strong><p class="muted small">Middleman: ${esc(profileById(t.middleman_id)?.username||"Member")} · ${date(t.updated_at)}</p><p>${esc(t.details||"No details supplied.")}</p><button class="btn small-btn success" data-action="resolve-middleman-dispute" data-id="${t.id}">Close after review</button></div>`).join("")||empty("No disputed transactions.")}</article>`;
  } else if(state.adminTab==="staffApplications") {
    root.innerHTML=`<article class="panel"><h2>Staff applications</h2>${state.staffApps.length?state.staffApps.map(a=>`<div class="post-card"><div class="post-top"><strong>${esc(profileById(a.user_id)?.username||"Member")} · ${esc(a.requested_role.replaceAll("_"," "))}</strong><span class="pill ${a.status==="approved"?"green":""}">${esc(a.status)}</span></div><p>${esc(a.experience)}</p><p class="post-meta">${date(a.created_at)}</p>${a.status==="pending"?`<div class="btn-row"><button class="btn small-btn success" data-action="staff-application" data-id="${a.id}" data-status="approved">Approve</button><button class="btn small-btn danger" data-action="staff-application" data-id="${a.id}" data-status="rejected">Reject</button></div>`:""}</div>`).join(""):empty("No staff applications.")}</article>`;
  } else if(state.adminTab==="support") {
    root.innerHTML=`<article class="panel"><h2>Support tickets</h2>${state.tickets.length?state.tickets.map(t=>`<div class="post-card"><div class="post-top"><strong>${esc(t.subject)}</strong><span class="pill">${esc(t.status)}</span></div><p class="post-meta">${esc(t.category)} · ${esc(profileById(t.creator_id)?.username||"Member")} · ${date(t.created_at)}</p><div class="btn-row"><button class="btn small-btn" data-action="ticket-admin-status" data-id="${t.id}" data-status="in_progress">In progress</button><button class="btn small-btn" data-action="ticket-admin-status" data-id="${t.id}" data-status="waiting_user">Waiting user</button><button class="btn small-btn success" data-action="ticket-admin-status" data-id="${t.id}" data-status="resolved">Resolve</button></div></div>`).join(""):empty("No support tickets.")}</article>`;
      } else if(state.adminTab==="giveaways") {
    root.innerHTML=`<article class="panel"><h2>Create giveaway</h2><form id="giveawayForm"><label>Title<input id="giveawayTitle" maxlength="120" required></label><label>Prize description<input id="giveawayPrize" maxlength="250" required></label><label>Details<textarea id="giveawayDescription" maxlength="2000"></textarea></label><label>End date and time<input id="giveawayEnds" type="datetime-local" required></label><button class="btn primary">Publish giveaway</button></form></article><article class="panel section-gap"><h2>Giveaway history</h2>${state.giveaways.map(g=>`<div class="leader-row"><div><strong>${esc(g.title)}</strong><div class="post-meta">${esc(g.status)} · ${esc(g.prize)}</div></div><div class="inline-actions">${g.status!=="ended"&&new Date(g.ends_at)<=new Date()&&!g.winner_id?`<button class="btn small-btn" data-action="giveaway-draw" data-id="${g.id}">Select winner</button>`:""}<span class="post-meta">${date(g.ends_at)}</span></div></div>`).join("")||empty("No giveaways created.")}</article>`;
    $("giveawayForm").onsubmit=async e=>{e.preventDefault();try{await api("giveaway_create",{title:$("giveawayTitle").value.trim(),prize:$("giveawayPrize").value.trim(),description:$("giveawayDescription").value.trim(),ends_at:new Date($("giveawayEnds").value).toISOString()});toast("Giveaway created.","success");await refresh();renderAdmin();}catch(err){toast(err.message,"error");}};
  } else if(state.adminTab==="announcements") {
    root.innerHTML=`<article class="panel"><h2>Publish announcement</h2><form id="announcementForm"><label>Title<input id="announcementTitle" maxlength="120" required></label><label>Message<textarea id="announcementBody" maxlength="5000" required></textarea></label><button class="btn primary">Publish</button></form></article><article class="panel section-gap"><h2>Published announcements</h2>${state.announcements.map(a=>`<div class="leader-row"><div><strong>${esc(a.title)}</strong><div class="post-meta">${date(a.created_at)}</div></div><button class="btn small-btn danger" data-action="announcement-delete" data-id="${a.id}">Delete</button></div>`).join("")||empty("No announcements.")}</article>`;
    $("announcementForm").onsubmit=async e=>{e.preventDefault();try{const result=await api("announcement_publish",{title:$("announcementTitle").value.trim(),message:$("announcementBody").value.trim()});toast(`Announcement published. Notifications sent to ${result.notifications_sent} members.`,"success");await refresh();renderAdmin();}catch(err){toast(err.message,"error");}};
  }
}
function renderRoleRows(roleRows,query="") {
  const q=query.toLowerCase().trim();const members=state.profiles.filter(p=>!q||String(p.username||"").toLowerCase().includes(q));
  return members.map(p=>{const roles=roleRows.filter(r=>r.user_id===p.id).map(r=>r.role);return `<div class="leader-row"><div><strong>${esc(p.username||"Member")}</strong><div class="post-meta">${roles.map(esc).join(" · ")||"member"}</div></div><button class="btn small-btn" data-action="edit-roles" data-id="${esc(p.id)}">Manage roles</button></div>`;}).join("")||empty("No matching members.");
}
async function openRoleEditor(userId) {
  const p=profileById(userId);if(!p)return;const roles=await rows(db.from("user_roles").select("role").eq("user_id",userId),"member roles");
  const options=["administrator","head_moderator","moderator","support_staff","middleman","verified","member"];
  openModal("Manage roles · "+(p.username||"Member"),`<p class="muted small">The Owner role is protected and cannot be changed here.</p>${options.map(r=>`<label class="check-option"><input type="checkbox" data-role-choice="${r}" ${roles.some(x=>x.role===r)?"checked":""}>${esc(r.replaceAll("_"," "))}</label>`).join("")}<label>Reason for audit log<input id="roleReason" maxlength="500" placeholder="Reason for this role change"></label><div class="modal-actions"><button class="btn primary" id="saveRolesBtn">Save roles</button></div>`);
  $("saveRolesBtn").onclick=async()=>{if(!confirm("Save these role changes? This will update the member's permissions."))return;const reason=$("roleReason").value.trim();try{for(const r of options){const checked=document.querySelector(`[data-role-choice="${r}"]`).checked,was=roles.some(x=>x.role===r);if(checked&&!was)await api("role_set",{user_id:userId,role:r,mode:"add",reason});if(!checked&&was)await api("role_set",{user_id:userId,role:r,mode:"remove",reason});}closeModal();toast("Member roles updated.","success");await refresh();renderAdmin();}catch(e){toast(e.message,"error");}};
}
async function adminAddGame(e) {
  e.preventDefault();const name=$("adminGameName").value.trim();if(!name)return;
  const {error}=await db.from("games").insert({name,description:$("adminGameDescription").value.trim()||null,image_url:$("adminGameImage").value.trim()||null,is_approved:true});if(error)return toast(error.message,"error");toast("Game added. Its game chat channel was created automatically.","success");await refresh();renderAdmin();
}
async function adminAddItem(e) {
  e.preventDefault();const payload={game_id:Number($("adminItemGame").value),name:$("adminItemName").value.trim(),value:Number($("adminItemValue").value),rarity:$("adminItemRarity").value.trim()||null,demand:$("adminItemDemand").value.trim()||null,image_url:$("adminItemImage").value.trim()||null,description:$("adminItemDescription").value.trim()||null};
  const {error}=await db.from("items").insert(payload);if(error)return toast(error.message,"error");toast("Catalogue item added.","success");await refresh();renderAdmin();
}
async function adminDeleteGame(id) {
  const related=state.listings.filter(p=>String(p.game_id)===String(id)).length;
  const warning=related?`Delete this game and its ${related} trading post(s)? Their offers will also be removed. The game's chat history will be archived, not erased.`:"Delete this game? Its items will also be removed, and its chat history will be archived, not erased.";
  if(!confirm(warning))return;
  if(related){const posts=await db.from("listings").delete().eq("game_id",id);if(posts.error)return toast(posts.error.message,"error");}
  const {error}=await db.from("games").delete().eq("id",id);if(error)return toast(error.message,"error");
  toast("Game removed; its chat history was preserved.","success");await refresh();renderAdmin();
}
async function adminDeleteItem(id) { if(!confirm("Delete this item from the catalogue?"))return;const {error}=await db.from("items").delete().eq("id",id);if(error)return toast(error.message,"error");await refresh();renderAdmin(); }
async function adminEditItem(id) { const i=itemById(id);if(!i)return;const value=prompt("New item value:",i.value);if(value===null)return;if(!Number.isFinite(Number(value))||Number(value)<0)return toast("Enter a valid value.","error");const name=prompt("Item name:",i.name);if(name===null||!name.trim())return;const {error}=await db.from("items").update({name:name.trim(),value:Number(value)}).eq("id",id);if(error)return toast(error.message,"error");await refresh();renderAdmin(); }
async function adminReportStatus(id,status) { try{await api("report_update",{report_id:Number(id),status});toast("Report updated.","success");await refresh();renderAdmin();}catch(e){toast(e.message,"error");} }
async function adminAppealStatus(id,status) { try{await api("appeal_decide",{appeal_id:Number(id),status});toast("Appeal updated.","success");await refresh();renderAdmin();}catch(e){toast(e.message,"error");} }
async function adminMiddlemanApplication(id,status) { try{await api("middleman_application",{application_id:Number(id),status});toast("Application updated.","success");await refresh();renderAdmin();}catch(e){toast(e.message,"error");} }
async function adminTicketStatus(id,status) { try{await api("ticket_update",{ticket_id:id,status,assigned_to:state.user.id});toast("Ticket updated.","success");await refresh();renderAdmin();}catch(e){toast(e.message,"error");} }
async function adminGiveawayDraw(id) { try{const r=await api("giveaway_draw",{giveaway_id:id});toast("Winner selected and recorded.","success");await refresh();renderAdmin();}catch(e){toast(e.message,"error");} }
async function deleteAnnouncement(id) { if(!confirm("Delete this announcement?"))return;const {error}=await db.from("announcements").delete().eq("id",id);if(error)return toast(error.message,"error");await refresh();renderAdmin(); }

// Event delegation keeps buttons working after dynamic page rendering.
document.addEventListener("click",async e=>{
  const nav=e.target.closest("[data-page]");if(nav){showPage(nav.dataset.page);return;}
  const go=e.target.closest("[data-go]");if(go){showPage(go.dataset.go);return;}
  const tab=e.target.closest("[data-admin-tab]");if(tab){state.adminTab=tab.dataset.adminTab;renderAdmin();return;}
  const b=e.target.closest("[data-action]");if(!b)return;
  const id=b.dataset.id,action=b.dataset.action;
  try{
    if(action==="close-modal")closeModal();
    else if(action==="item-favorite")await toggleFavorite("favorites",Number(id),"item_id");
    else if(action==="post-favorite")await toggleFavorite("listing_favorites",Number(id),"listing_id");
    else if(action==="item-details")await showItemDetails(Number(id));
    else if(action==="make-offer"){const p=state.listings.find(x=>String(x.id)===id);if(p)await openOfferForm(p);}
    else if(action==="edit-post"){const p=state.listings.find(x=>String(x.id)===id);if(p)openPostForm(p,isCross(p));}
    else if(action==="delete-post"){if(confirm("Delete this post?")){const r=await db.from("listings").delete().eq("id",id).eq("user_id",state.user.id);if(r.error)throw r.error;await refresh();}}
    else if(action==="close-post"){const r=await db.from("listings").update({status:"closed",updated_at:new Date().toISOString()}).eq("id",id).eq("user_id",state.user.id);if(r.error)throw r.error;toast("Post marked completed.","success");await refresh();}
    else if(action==="offer-accept")await offerAction(id,"accept");
    else if(action==="offer-decline")await offerAction(id,"decline");
    else if(action==="offer-cancel")await offerAction(id,"cancel");
    else if(action==="open-room")await openChatRoom(id);
    else if(action==="open-dm-user")await openDMUser(id);
    else if(action==="open-conversation")await openConversation(id);
    else if(action==="view-user")await openUserProfile(id);
    else if(action==="start-dm"){closeModal();await openDMUser(id);showPage("messages");}
    else if(action==="block-user")await blockUser(id);
    else if(action==="report-user")openReportForm("user",id);
    else if(action==="report-listing")openReportForm("listing",id);
    else if(action==="report-message")openReportForm(b.dataset.kind,id);
    else if(action==="report-review")openReportForm("review",id);
        else if(action==="mm-accept")await decideMiddleman(id,"accept");
    else if(action==="mm-decline")await decideMiddleman(id,"decline");
    else if(action==="mm-confirm")await confirmMiddleman(id);
    else if(action==="mm-dispute")openDisputeForm(id);
    else if(action==="mm-review")openMMReview(id);
    else if(action==="giveaway-enter")await enterGiveaway(id);
    else if(action==="open-ticket"){state.selectedTicket=id;await renderTickets();}
    else if(action==="notification-read")await markNotification(id);
    else if(action==="edit-roles")await openRoleEditor(id);
    else if(action==="admin-delete-game")await adminDeleteGame(Number(id));
    else if(action==="admin-delete-item")await adminDeleteItem(Number(id));
    else if(action==="admin-edit-item")await adminEditItem(Number(id));
    else if(action==="report-status")await adminReportStatus(id,b.dataset.status);
    else if(action==="appeal-status")await adminAppealStatus(id,b.dataset.status);
    else if(action==="mm-application")await adminMiddlemanApplication(id,b.dataset.status);
    else if(action==="staff-application")await adminStaffApplication(id,b.dataset.status);
    else if(action==="resolve-middleman-dispute")resolveMiddlemanDispute(id);
    else if(action==="ticket-admin-status")await adminTicketStatus(id,b.dataset.status);
    else if(action==="giveaway-draw")await adminGiveawayDraw(id);
    else if(action==="announcement-delete")await deleteAnnouncement(id);
  }catch(err){console.error(err);toast(err.message||"Something went wrong.","error");}
});
// Authentication
$("showSignup").onclick=e=>{e.preventDefault();showAuth("signup");};
$("showLogin").onclick=e=>{e.preventDefault();showAuth("login");};
$("loginForm").onsubmit=async e=>{e.preventDefault();const button=$("loginForm").querySelector("button[type=submit]");button.disabled=true;button.textContent="Logging in...";const {data,error}=await db.auth.signInWithPassword({email:$("loginEmail").value.trim(),password:$("loginPassword").value});button.disabled=false;button.textContent="Log in";if(error)return setMessage("authMessage",error.message,"error");if(data.session)await startSession(data.session);};
$("signupForm").onsubmit=async e=>{e.preventDefault();const button=$("signupForm").querySelector("button[type=submit]");button.disabled=true;button.textContent="Creating account...";const {data,error}=await db.auth.signUp({email:$("signupEmail").value.trim(),password:$("signupPassword").value,options:{data:{username:$("signupUsername").value.trim()},emailRedirectTo:window.location.origin+window.location.pathname}});button.disabled=false;button.textContent="Create account";if(error)return setMessage("authMessage",error.message,"error");if(data.session)await startSession(data.session);else{showAuth("login");setMessage("authMessage","Account created. Check your email and confirm your address before logging in.","success");$("loginEmail").value=$("signupEmail").value.trim();}};
$("forgotPassword").onclick=async e=>{e.preventDefault();const email=$("loginEmail").value.trim();if(!email)return setMessage("authMessage","Enter your email address first.","error");const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+window.location.pathname});if(error)return setMessage("authMessage",error.message,"error");setMessage("authMessage","Password reset instructions have been sent if the account exists.","success");};
$("resetPasswordForm").onsubmit=async e=>{e.preventDefault();const {error}=await db.auth.updateUser({password:$("newPassword").value});if(error)return setMessage("authMessage",error.message,"error");toast("Password updated. Please sign in again.","success");await db.auth.signOut();};
$("logoutBtn").onclick=async()=>{const {error}=await db.auth.signOut();if(error)toast(error.message,"error");};
// Page actions and forms
$("newTradeBtn").onclick=()=>openPostForm(null,false);$("newCrossBtn").onclick=()=>openPostForm(null,true);$("applyMiddlemanBtn").onclick=openApplyMiddleman;
$("itemSearch").oninput=renderValues;$("gameFilter").onchange=renderValues;$("rarityFilter").onchange=renderValues;$("itemSort").onchange=renderValues;
$("tradeSearch").oninput=()=>renderPosts("trading");$("tradeGameFilter").onchange=()=>renderPosts("trading");$("tradeStatusFilter").onchange=()=>renderPosts("trading");$("crossSearch").oninput=()=>renderPosts("cross");
$("calcOfferSearch").oninput=renderCalculator;$("calcWantSearch").oninput=renderCalculator;
document.addEventListener("change",e=>{if(e.target.matches("[data-calc]")){const list=e.target.dataset.calc==="offer"?state.calcOffer:state.calcWant;if(e.target.checked&&!list.includes(e.target.value))list.push(e.target.value);else if(!e.target.checked){const i=list.indexOf(e.target.value);if(i>=0)list.splice(i,1);}renderCalculator();}});
$("clearCalculator").onclick=()=>{state.calcOffer=[];state.calcWant=[];renderCalculator();};
$("chatComposer").onsubmit=sendChat;$("dmComposer").onsubmit=sendDM;$("dmSearch").oninput=renderDMUsers;
$("ticketForm").onsubmit=createTicket;$("ticketComposer").onsubmit=sendTicketReply;$("appealForm").onsubmit=submitAppeal;$("staffApplicationForm").onsubmit=submitStaffApplication;$("markAllReadBtn").onclick=markAllNotifications;
$("profileForm").onsubmit=saveProfile;$("avatarUpload").onchange=e=>uploadProfileImage(e.target.files[0],"avatar");$("bannerUpload").onchange=e=>uploadProfileImage(e.target.files[0],"banner");
$("startRobloxVerify").onclick=startRobloxVerification;$("finishRobloxVerify").onclick=finishRobloxVerification;$("passwordForm").onsubmit=changePassword;

// Restore sessions without doing auth work inside the auth-state callback.
db.auth.onAuthStateChange((event,session)=>{
  if(event==="PASSWORD_RECOVERY"){showAuth("resetPassword");return;}
  setTimeout(()=>startSession(session),0);
});
db.auth.getSession().then(({data,error})=>{if(error){setMessage("authMessage",error.message,"error");return;}startSession(data.session);}).catch(e=>setMessage("authMessage",e.message||"Unable to restore your session.","error"));
