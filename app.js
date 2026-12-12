
const SUPABASE_URL = "https://xmmtmgubxxsvmrgjkgef.supabase.co";
const SUPABASE_KEY = "sb_publishable_KNjX5T0YjVRKraRcpLMFlg_SBghRQ9A";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = id => document.getElementById(id);
const state = {
  user:null, profile:null, isAdmin:false,
  games:[], items:[], listings:[], profiles:[],
  announcements:[], middlemen:[], notifications:[],
  favorites:[], listingFavorites:[],
  offerIds:[], wantIds:[], adminTab:"games"
};

function esc(value=""){
  return String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}
function money(value){
  return Number(value||0).toLocaleString("en-US",{maximumFractionDigits:2});
}
function message(target,text,type=""){
  if(!target)return;
  target.innerHTML = text ? `<div class="notice ${type}">${esc(text)}</div>` : "";
}
function empty(text){
  return `<div class="empty">${esc(text)}</div>`;
}
function gameName(id){
  return state.games.find(g=>String(g.id)===String(id))?.name || "Other game";
}
function itemById(id){
  return state.items.find(i=>String(i.id)===String(id));
}
function profileById(id){
  return state.profiles.find(p=>p.id===id);
}
function isCross(post){
  return post.post_type==="cross" || post.type==="cross";
}
function postStatus(post){
  return post.status || "active";
}
function itemList(post,field){
  const raw = post[field];
  if(Array.isArray(raw))return raw;
  if(typeof raw==="string" && raw.trim()){
    try{return JSON.parse(raw)}catch{return []}
  }
  return [];
}
function itemNames(list){
  return list.map(x=>x.name || itemById(x.id)?.name || "Item").join(", ");
}
function showPage(name){
  document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));
  $("page-"+name)?.classList.add("active");
  document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
  if(name==="favorites")renderFavorites();
  if(name==="middlemen")loadMiddlemen();
  if(name==="admin" && state.isAdmin)renderAdmin();
}
function openModal(title,content){
  $("modalRoot").innerHTML=`
    <div class="modal" id="modalBackdrop">
      <div class="modal-box">
        <div class="modal-head"><h2>${esc(title)}</h2>
          <button class="btn small-btn" id="closeModal">Close</button>
        </div>${content}
      </div>
    </div>`;
  $("closeModal").onclick=closeModal;
  $("modalBackdrop").addEventListener("click",e=>{
    if(e.target.id==="modalBackdrop")closeModal();
  });
}
function closeModal(){$("modalRoot").innerHTML="";}

async function getAdminStatus(userId){
  const {data,error}=await db.from("admin_users").select("user_id").eq("user_id",userId).maybeSingle();
  if(error){console.warn("Admin check:",error.message);return false;}
  return !!data;
}
async function ensureProfile(user){
  const username=(user.user_metadata?.username || user.email?.split("@")[0] || "Player").slice(0,24);
  const fallback={id:user.id,username,roblox_username:"",bio:""};
  const {data,error}=await db.from("profiles").select("*").eq("id",user.id).maybeSingle();
  if(error){console.warn("Profile lookup:",error.message);return fallback;}
  if(data)return data;
  const {data:created,error:createError}=await db.from("profiles").insert({id:user.id,username}).select("*").single();
  if(created)return created;
  if(createError?.code==="23505"){
    const retry=await db.from("profiles").select("*").eq("id",user.id).maybeSingle();
    if(retry.data)return retry.data;
  }
  if(createError)console.warn("Profile creation:",createError.message);
  return fallback;
}
async function loadAll(){
  const results=await Promise.all([
    db.from("games").select("*").order("name"),
    db.from("items").select("*").order("name"),
    db.from("listings").select("*").order("created_at",{ascending:false}),
    db.from("announcements").select("*").order("created_at",{ascending:false}),
    db.from("profiles").select("*"),
    db.from("favorites").select("*").eq("user_id",state.user.id),
    db.from("listing_favorites").select("*").eq("user_id",state.user.id),
    db.from("notifications").select("*").eq("user_id",state.user.id).order("created_at",{ascending:false})
  ]);
  const names=["games","items","listings","announcements","profiles","favorites","listingFavorites","notifications"];
  results.forEach((r,i)=>{
    if(r.error)console.warn("Loading "+names[i]+":",r.error.message);
    state[names[i]]=r.data||[];
  });
  state.profile=state.profiles.find(p=>p.id===state.user.id)||state.profile;
  updateApp();
}
function updateApp(){
  $("authScreen").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("topUsername").textContent=state.profile?.username || state.user.email;
  document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",!state.isAdmin));
  $("statGames").textContent=state.games.length;
  $("statItems").textContent=state.items.length;
  $("statPosts").textContent=state.listings.filter(p=>postStatus(p)==="active").length;
  $("notificationCount").textContent=state.notifications.filter(n=>!n.read).length || "";
  renderHome();
  renderValues();
  renderPosts("trading");
  renderPosts("cross");
  renderAnnouncements();
  renderProfile();
  renderCalculator();
}
function renderHome(){
  const latest=state.announcements.slice(0,3);
  $("homeAnnouncements").innerHTML=latest.length?latest.map(a=>`
    <div class="post"><strong>${esc(a.title)}</strong>
    <p>${esc(a.body)}</p><span class="muted small">${new Date(a.created_at).toLocaleString()}</span></div>`).join(""):empty("No announcements yet.");
  const posts=state.listings.filter(p=>postStatus(p)==="active").slice(0,4);
  $("homePosts").innerHTML=posts.length?posts.map(renderPostCard).join(""):empty("No trading posts yet.");
}
function renderValues(){
  const gameOptions=state.games.map(g=>`<option value="${g.id}">${esc(g.name)}</option>`).join("");
  $("gameFilter").innerHTML='<option value="">All games</option>'+gameOptions;
  $("tradeGameFilter").innerHTML='<option value="">All games</option>'+gameOptions;
  const rarities=[...new Set(state.items.map(i=>i.rarity).filter(Boolean))].sort();
  $("rarityFilter").innerHTML='<option value="">All rarities</option>'+rarities.map(r=>`<option>${esc(r)}</option>`).join("");
  const q=($("itemSearch").value||"").toLowerCase();
  const game=$("gameFilter").value, rarity=$("rarityFilter").value, sort=$("itemSort").value;
  let items=state.items.filter(i=>
    (!q||i.name.toLowerCase().includes(q)) &&
    (!game||String(i.game_id)===game) &&
    (!rarity||i.rarity===rarity)
  );
  if(sort==="high")items.sort((a,b)=>Number(b.value)-Number(a.value));
  else if(sort==="low")items.sort((a,b)=>Number(a.value)-Number(b.value));
  else items.sort((a,b)=>a.name.localeCompare(b.name));
  $("itemsContainer").innerHTML=items.length?items.map(i=>`
    <div class="item-card">
      ${i.image_url?`<img class="item-image" src="${esc(i.image_url)}" alt="" onerror="this.style.display='none'">`:""}
      <div class="item-name">${esc(i.name)}</div>
      <div class="muted small">${esc(gameName(i.game_id))}</div>
      <div class="item-value">${money(i.value)} value</div>
      <div class="muted small">${esc(i.rarity||"Unspecified rarity")} ${i.demand?"· "+esc(i.demand):""}</div>
      <button class="btn small-btn" style="margin-top:10px" onclick="toggleItemFavorite(${Number(i.id)})">
        ${state.favorites.some(f=>String(f.item_id)===String(i.id))?"♥ Saved":"♡ Save"}
      </button>
    </div>`).join(""):empty("No items found. The catalogue will appear when an admin adds games and items.");
}
function renderPostCard(post){
  const owner=profileById(post.user_id);
  const offered=itemList(post,"offering_items");
  const wanted=itemList(post,"wanted_catalog_items");
  const mine=post.user_id===state.user.id;
  const saved=state.listingFavorites.some(f=>String(f.listing_id)===String(post.id));
  return `<article class="post">
    <div class="post-top">
      <div><strong>${esc(owner?.username||"Community member")}</strong>
        <div class="muted small">${esc(gameName(post.game_id))} · ${new Date(post.created_at).toLocaleString()}</div>
      </div>
      <span class="pill ${postStatus(post)==="active"?"green":""}">${esc(postStatus(post))}</span>
    </div>
    ${post.description?`<p style="margin-top:12px">${esc(post.description)}</p>`:""}
    ${post.external_game?`<p class="muted small">Other game: ${esc(post.external_game)}</p>`:""}
    <div class="small muted" style="margin-top:12px">OFFERING</div>
    <div class="post-items">${offered.length?offered.map(x=>`<span class="post-item">${esc(x.name)} · ${money(x.value)}</span>`).join(""):esc(post.offered_items||post.offering||"Not specified")}</div>
    <div class="small muted">LOOKING FOR</div>
    <div class="post-items">${wanted.length?wanted.map(x=>`<span class="post-item">${esc(x.name)} · ${money(x.value)}</span>`).join(""):esc(post.wanted_items||post.wanting||"Not specified")}</div>
    ${post.contact?`<p class="muted small">Contact: ${esc(post.contact)}</p>`:""}
    <div class="btn-row" style="margin-top:12px">
      <button class="btn small-btn" onclick="togglePostFavorite(${Number(post.id)})">${saved?"♥ Saved":"♡ Save post"}</button>
      ${mine?`<button class="btn small-btn" onclick="editPost(${Number(post.id)})">Edit</button>
      <button class="btn small-btn danger" onclick="deletePost(${Number(post.id)})">Delete</button>`:""}
      ${mine&&postStatus(post)==="active"?`<button class="btn small-btn success" onclick="completePost(${Number(post.id)})">Mark completed</button>`:""}
    </div>
  </article>`;
}
function renderPosts(kind){
  const cross=kind==="cross";
  const target=$(cross?"crossPosts":"tradingPosts");
  const search=$(cross?"crossSearch":"tradeSearch")?.value?.toLowerCase()||"";
  const game=$(cross?"":"tradeGameFilter")?.value||"";
  const status=$(cross?"":"tradeStatusFilter")?.value;
  let posts=state.listings.filter(p=>isCross(p)===cross);
  if(!cross&&status)posts=posts.filter(p=>postStatus(p)===status);
  if(!cross&&game)posts=posts.filter(p=>String(p.game_id)===game);
  if(search)posts=posts.filter(p=>
    [p.description,p.offered_items,p.wanted_items,p.external_game,p.offering,p.wanting]
    .some(v=>String(v||"").toLowerCase().includes(search))
  );
  target.innerHTML=posts.length?posts.map(renderPostCard).join(""):empty(cross?"No cross-trading posts yet.":"No trading posts found.");
}
function renderAnnouncements(){
  $("announcementsList").innerHTML=state.announcements.length?state.announcements.map(a=>`
    <div class="post"><h3>${esc(a.title)}</h3><p>${esc(a.body)}</p>
    <span class="muted small">${new Date(a.created_at).toLocaleString()}</span></div>`).join(""):empty("No announcements have been posted.");
}
function renderProfile(){
  if(!state.profile)return;
  $("profileUsername").value=state.profile.username||"";
  $("profileRoblox").value=state.profile.roblox_username||"";
  $("profileBio").value=state.profile.bio||"";
  $("profileEmail").textContent="Email: "+(state.user.email||"");
  $("profileJoined").textContent="Account created: "+new Date(state.user.created_at).toLocaleDateString();
}
function renderCalculator(){
  const makeOptions=(side,searchId)=>{
    const q=$(searchId).value.toLowerCase();
    return state.items.filter(i=>!q||i.name.toLowerCase().includes(q)).map(i=>`
      <label class="check-option">
        <input type="checkbox" data-calc="${side}" value="${i.id}"
        ${(side==="offer"?state.offerIds:state.wantIds).includes(String(i.id))?"checked":""}>
        <span>${esc(i.name)} <span class="muted">(${money(i.value)})</span></span>
      </label>`).join("");
  };
  $("calcOfferOptions").innerHTML=makeOptions("offer","calcOfferSearch")||'<span class="muted small">No matching items.</span>';
  $("calcWantOptions").innerHTML=makeOptions("want","calcWantSearch")||'<span class="muted small">No matching items.</span>';
  const total=ids=>ids.reduce((sum,id)=>sum+Number(itemById(id)?.value||0),0);
  const a=total(state.offerIds),b=total(state.wantIds);
  $("offerTotal").textContent=money(a);
  $("wantTotal").textContent=money(b);
  $("calcResult").textContent=a||b?`Difference: ${money(Math.abs(a-b))} · ${a>b?"Your offer is higher by value.":b>a?"The wanted side is higher by value.":"Both sides have equal listed value."}`:"Select items on both sides to compare.";
}
  async function refresh(){await loadAll();}

async function toggleItemFavorite(id){
  const exists=state.favorites.find(f=>String(f.item_id)===String(id));
  const result=exists
    ?await db.from("favorites").delete().eq("user_id",state.user.id).eq("item_id",id)
    :await db.from("favorites").insert({user_id:state.user.id,item_id:id,type:"item"});
  if(result.error)return alert(result.error.message);
  await refresh();
}
async function togglePostFavorite(id){
  const exists=state.listingFavorites.find(f=>String(f.listing_id)===String(id));
  const result=exists
    ?await db.from("listing_favorites").delete().eq("user_id",state.user.id).eq("listing_id",id)
    :await db.from("listing_favorites").insert({user_id:state.user.id,listing_id:id});
  if(result.error)return alert(result.error.message);
  await refresh();
}
function renderFavorites(){
  const items=state.favorites.map(f=>itemById(f.item_id)).filter(Boolean);
  $("favoriteItems").innerHTML=items.length?items.map(i=>`
    <div class="item-card">
      ${i.image_url?`<img class="item-image" src="${esc(i.image_url)}" alt="">`:""}
      <div class="item-name">${esc(i.name)}</div>
      <div class="muted small">${esc(gameName(i.game_id))}</div>
      <div class="item-value">${money(i.value)}</div>
      <button class="btn small-btn" onclick="toggleItemFavorite(${Number(i.id)})">Remove</button>
    </div>`).join(""):empty("You have not saved any items.");
  const posts=state.listingFavorites.map(f=>state.listings.find(p=>String(p.id)===String(f.listing_id))).filter(Boolean);
  $("favoritePosts").innerHTML=posts.length?posts.map(renderPostCard).join(""):empty("You have not saved any trading posts.");
}

function catalogSelectionHtml(id,selected=[]){
  const chosen=selected.map(x=>String(x.id));
  return `<div class="field"><label>${esc(id)}</label>
    <input class="catalog-search" data-search="${id}" placeholder="Search catalogue items...">
    <div class="check-list" id="${id}Options">
      ${state.items.map(i=>`
        <label class="check-option">
          <input type="checkbox" data-pick="${id}" value="${i.id}" ${chosen.includes(String(i.id))?"checked":""}>
          <span>${esc(i.name)} <span class="muted">(${money(i.value)})</span></span>
        </label>`).join("")}
    </div>
  </div>`;
}
function selectedCatalog(id){
  return [...document.querySelectorAll(`[data-pick="${id}"]:checked`)].map(c=>{
    const i=itemById(c.value);
    return i?{id:i.id,name:i.name,game_id:i.game_id,value:Number(i.value||0)}:null;
  }).filter(Boolean);
}
function openPostForm(post=null,cross=false){
  const editing=!!post;
  const offered=itemList(post||{},"offering_items");
  const wanted=itemList(post||{},"wanted_catalog_items");
  const gameOpts=state.games.map(g=>`<option value="${g.id}" ${String(post?.game_id)===String(g.id)?"selected":""}>${esc(g.name)}</option>`).join("");
  openModal(editing?"Edit trading post":cross?"New cross-trading post":"New trading post",`
    <form id="postForm">
      <div class="field"><label>Game</label>
        <select id="postGame"><option value="">Select a game</option>${gameOpts}</select>
      </div>
      ${cross?`<div class="field"><label>Other game / platform</label><input id="postExternal" value="${esc(post?.external_game||"")}" placeholder="Name the other game"></div>`:""}
      <div class="field"><label>Description</label><textarea id="postDescription" maxlength="1000" placeholder="Add details about your trade">${esc(post?.description||"")}</textarea></div>
      ${catalogSelectionHtml("offered",offered)}
      ${catalogSelectionHtml("wanted",wanted)}
      <div class="field"><label>Contact (optional)</label><input id="postContact" maxlength="120" value="${esc(post?.contact||"")}" placeholder="Your preferred contact method"></div>
      <div class="notice small">Only select items that are part of your offer or request. Cross-trading posts are kept separate from regular trading posts.</div>
      <button class="btn primary" style="width:100%" type="submit">${editing?"Save changes":"Publish post"}</button>
      <div id="postMessage" style="margin-top:10px"></div>
    </form>`);
  document.querySelectorAll(".catalog-search").forEach(input=>{
    input.addEventListener("input",()=>{
      const q=input.value.toLowerCase();
      document.querySelectorAll(`[data-pick="${input.dataset.search}"]`).forEach(c=>{
        c.closest("label").style.display=c.parentElement.textContent.toLowerCase().includes(q)?"flex":"none";
      });
    });
  });
  $("postForm").onsubmit=async e=>{
    e.preventDefault();
    const gameId=$("postGame").value;
    const offer=selectedCatalog("offered");
    const want=selectedCatalog("wanted");
    if(!offer.length&&!$("postDescription").value.trim()){
      message($("postMessage"),"Add at least one offered item or a description.","error");return;
    }
    if(!want.length){
      message($("postMessage"),"Select at least one wanted item.","error");return;
    }
    const payload={
      game_id:gameId?Number(gameId):null,
      item_name:offer[0]?.name||null,
      description:$("postDescription").value.trim(),
      status:post?.status||"active",
      post_type:cross?"cross":"trade",
      type:cross?"cross":"trade",
      external_game:cross?$("postExternal").value.trim():null,
      offered_items:offer.map(x=>x.name).join(", "),
      wanted_items:want.map(x=>x.name).join(", "),
      offering:offer.map(x=>x.name).join(", "),
      wanting:want.map(x=>x.name).join(", "),
      offering_items:offer,
      wanted_catalog_items:want,
      contact:$("postContact").value.trim(),
      updated_at:new Date().toISOString()
    };
    let result;
    if(editing){
      result=await db.from("listings").update(payload).eq("id",post.id).eq("user_id",state.user.id);
    }else{
      result=await db.from("listings").insert({...payload,user_id:state.user.id});
    }
    if(result.error){
      message($("postMessage"),result.error.message,"error");return;
    }
    closeModal();await refresh();showPage(cross?"cross":"trading");
  };
}
function editPost(id){
  const post=state.listings.find(p=>String(p.id)===String(id));
  if(!post||post.user_id!==state.user.id)return;
  openPostForm(post,isCross(post));
}
async function deletePost(id){
  if(!confirm("Delete this trading post?"))return;
  const {error}=await db.from("listings").delete().eq("id",id).eq("user_id",state.user.id);
  if(error)return alert(error.message);
  await refresh();
}
async function completePost(id){
  const {error}=await db.from("listings").update({status:"completed",updated_at:new Date().toISOString()})
    .eq("id",id).eq("user_id",state.user.id);
  if(error)return alert(error.message);
  await refresh();
}

async function saveProfile(){
  const username=$("profileUsername").value.trim();
  if(!username)return message($("profileMessage"),"Username cannot be empty.","error");
  const updates={
    username,
    roblox_username:$("profileRoblox").value.trim(),
    bio:$("profileBio").value.trim()
  };
  const {data,error}=await db.from("profiles").update(updates)
    .eq("id",state.user.id).select("*").single();
  if(error)return message($("profileMessage"),error.message,"error");
  state.profile=data;
  message($("profileMessage"),"Profile saved.","success");
  $("topUsername").textContent=data.username;
}

async function loadMiddlemen(){
  const {data,error}=await db.from("middleman_applications").select("*").eq("status","approved").order("created_at",{ascending:false});
  if(error){
    $("middlemenList").innerHTML=empty("Could not load approved middlemen.");
    console.warn(error.message);return;
  }
  state.middlemen=data||[];
  $("middlemenList").innerHTML=state.middlemen.length?state.middlemen.map(m=>`
    <div class="post"><strong>${esc(m.display_name||"Middleman")}</strong>
    <span class="pill green">Approved</span>
    <p class="muted small">Roblox username: ${esc(m.roblox_username||"Not provided")}</p>
    <p>${esc(m.experience||"")}</p></div>`).join(""):empty("No approved middlemen yet.");
  const {data:mine}=await db.from("middleman_applications").select("*").eq("user_id",state.user.id).order("created_at",{ascending:false}).limit(1);
  $("myApplication").innerHTML=mine?.length?`<div class="card"><h3>Your application</h3><span class="pill">${esc(mine[0].status)}</span><p class="muted small">${esc(mine[0].reason||"")}</p></div>`:"";
}
function openMiddlemanApplication(){
  openModal("Middleman application",`
    <form id="middlemanForm">
      <div class="field"><label>Display name</label><input id="mmName" required maxlength="50"></div>
      <div class="field"><label>Roblox username</label><input id="mmRoblox" required maxlength="40"></div>
      <div class="field"><label>Experience</label><textarea id="mmExperience" required maxlength="1000" placeholder="Describe your experience helping with trades"></textarea></div>
      <div class="field"><label>Reason for applying</label><textarea id="mmReason" required maxlength="1000"></textarea></div>
      <button class="btn primary" style="width:100%">Submit application</button>
            <div id="mmMessage" style="margin-top:10px"></div>
    </form>`);
  $("middlemanForm").onsubmit=async e=>{
    e.preventDefault();
    const {error}=await db.from("middleman_applications").insert({
      user_id:state.user.id,
      display_name:$("mmName").value.trim(),
      roblox_username:$("mmRoblox").value.trim(),
      experience:$("mmExperience").value.trim(),
      reason:$("mmReason").value.trim(),
      status:"pending"
    });
    if(error)return message($("mmMessage"),error.message,"error");
    closeModal();await loadMiddlemen();
    alert("Application submitted for review.");
  };
}

async function showNotifications(){
  openModal("Notifications",state.notifications.length?state.notifications.map(n=>`
    <div class="post"><strong>${esc(n.title)}</strong>
    <p>${esc(n.body)}</p><span class="muted small">${new Date(n.created_at).toLocaleString()}</span>
    ${!n.read?`<button class="btn small-btn" onclick="markNotificationRead(${Number(n.id)})">Mark read</button>`:""}
    </div>`).join(""):empty("No notifications yet."));
}
async function markNotificationRead(id){
  const {error}=await db.from("notifications").update({read:true}).eq("id",id).eq("user_id",state.user.id);
  if(error)return alert(error.message);
  await refresh();showNotifications();
}

const SUPABASE_URL = "https://xmmtmgubxxsvmrgjkgef.supabase.co";
const SUPABASE_KEY = "sb_publishable_KNjX5T0YjVRKraRcpLMFlg_SBghRQ9A";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = id => document.getElementById(id);
const state = {
  user:null, profile:null, isAdmin:false,
  games:[], items:[], listings:[], profiles:[],
  announcements:[], middlemen:[], notifications:[],
  favorites:[], listingFavorites:[],
  offerIds:[], wantIds:[], adminTab:"games"
};

function esc(value=""){
  return String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}
function money(value){
  return Number(value||0).toLocaleString("en-US",{maximumFractionDigits:2});
}
function message(target,text,type=""){
  if(!target)return;
  target.innerHTML = text ? `<div class="notice ${type}">${esc(text)}</div>` : "";
}
function empty(text){
  return `<div class="empty">${esc(text)}</div>`;
}
function gameName(id){
  return state.games.find(g=>String(g.id)===String(id))?.name || "Other game";
}
function itemById(id){
  return state.items.find(i=>String(i.id)===String(id));
}
function profileById(id){
  return state.profiles.find(p=>p.id===id);
}
function isCross(post){
  return post.post_type==="cross" || post.type==="cross";
}
function postStatus(post){
  return post.status || "active";
}
function itemList(post,field){
  const raw = post[field];
  if(Array.isArray(raw))return raw;
  if(typeof raw==="string" && raw.trim()){
    try{return JSON.parse(raw)}catch{return []}
  }
  return [];
}
function itemNames(list){
  return list.map(x=>x.name || itemById(x.id)?.name || "Item").join(", ");
}
function showPage(name){
  document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));
  $("page-"+name)?.classList.add("active");
  document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
  if(name==="favorites")renderFavorites();
  if(name==="middlemen")loadMiddlemen();
  if(name==="admin" && state.isAdmin)renderAdmin();
}
function openModal(title,content){
  $("modalRoot").innerHTML=`
    <div class="modal" id="modalBackdrop">
      <div class="modal-box">
        <div class="modal-head"><h2>${esc(title)}</h2>
          <button class="btn small-btn" id="closeModal">Close</button>
        </div>${content}
      </div>
    </div>`;
  $("closeModal").onclick=closeModal;
  $("modalBackdrop").addEventListener("click",e=>{
    if(e.target.id==="modalBackdrop")closeModal();
  });
}
function closeModal(){$("modalRoot").innerHTML="";}

async function getAdminStatus(userId){
  const {data,error}=await db.from("admin_users").select("user_id").eq("user_id",userId).maybeSingle();
  if(error){console.warn("Admin check:",error.message);return false;}
  return !!data;
}
async function ensureProfile(user){
  const username=(user.user_metadata?.username || user.email?.split("@")[0] || "Player").slice(0,24);
  const fallback={id:user.id,username,roblox_username:"",bio:""};
  const {data,error}=await db.from("profiles").select("*").eq("id",user.id).maybeSingle();
  if(error){console.warn("Profile lookup:",error.message);return fallback;}
  if(data)return data;
  const {data:created,error:createError}=await db.from("profiles").insert({id:user.id,username}).select("*").single();
  if(created)return created;
  if(createError?.code==="23505"){
    const retry=await db.from("profiles").select("*").eq("id",user.id).maybeSingle();
    if(retry.data)return retry.data;
  }
  if(createError)console.warn("Profile creation:",createError.message);
  return fallback;
}
async function loadAll(){
  const results=await Promise.all([
    db.from("games").select("*").order("name"),
    db.from("items").select("*").order("name"),
    db.from("listings").select("*").order("created_at",{ascending:false}),
    db.from("announcements").select("*").order("created_at",{ascending:false}),
    db.from("profiles").select("*"),
    db.from("favorites").select("*").eq("user_id",state.user.id),
    db.from("listing_favorites").select("*").eq("user_id",state.user.id),
    db.from("notifications").select("*").eq("user_id",state.user.id).order("created_at",{ascending:false})
  ]);
  const names=["games","items","listings","announcements","profiles","favorites","listingFavorites","notifications"];
  results.forEach((r,i)=>{
    if(r.error)console.warn("Loading "+names[i]+":",r.error.message);
    state[names[i]]=r.data||[];
  });
  state.profile=state.profiles.find(p=>p.id===state.user.id)||state.profile;
  updateApp();
}
function updateApp(){
  $("authScreen").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("topUsername").textContent=state.profile?.username || state.user.email;
  document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",!state.isAdmin));
  $("statGames").textContent=state.games.length;
  $("statItems").textContent=state.items.length;
  $("statPosts").textContent=state.listings.filter(p=>postStatus(p)==="active").length;
  $("notificationCount").textContent=state.notifications.filter(n=>!n.read).length || "";
  renderHome();
  renderValues();
  renderPosts("trading");
  renderPosts("cross");
  renderAnnouncements();
  renderProfile();
  renderCalculator();
}
function renderHome(){
  const latest=state.announcements.slice(0,3);
  $("homeAnnouncements").innerHTML=latest.length?latest.map(a=>`
    <div class="post"><strong>${esc(a.title)}</strong>
    <p>${esc(a.body)}</p><span class="muted small">${new Date(a.created_at).toLocaleString()}</span></div>`).join(""):empty("No announcements yet.");
  const posts=state.listings.filter(p=>postStatus(p)==="active").slice(0,4);
  $("homePosts").innerHTML=posts.length?posts.map(renderPostCard).join(""):empty("No trading posts yet.");
}
function renderValues(){
  const gameOptions=state.games.map(g=>`<option value="${g.id}">${esc(g.name)}</option>`).join("");
  $("gameFilter").innerHTML='<option value="">All games</option>'+gameOptions;
  $("tradeGameFilter").innerHTML='<option value="">All games</option>'+gameOptions;
  const rarities=[...new Set(state.items.map(i=>i.rarity).filter(Boolean))].sort();
  $("rarityFilter").innerHTML='<option value="">All rarities</option>'+rarities.map(r=>`<option>${esc(r)}</option>`).join("");
  const q=($("itemSearch").value||"").toLowerCase();
  const game=$("gameFilter").value, rarity=$("rarityFilter").value, sort=$("itemSort").value;
  let items=state.items.filter(i=>
    (!q||i.name.toLowerCase().includes(q)) &&
    (!game||String(i.game_id)===game) &&
    (!rarity||i.rarity===rarity)
  );
  if(sort==="high")items.sort((a,b)=>Number(b.value)-Number(a.value));
  else if(sort==="low")items.sort((a,b)=>Number(a.value)-Number(b.value));
  else items.sort((a,b)=>a.name.localeCompare(b.name));
  $("itemsContainer").innerHTML=items.length?items.map(i=>`
    <div class="item-card">
      ${i.image_url?`<img class="item-image" src="${esc(i.image_url)}" alt="" onerror="this.style.display='none'">`:""}
      <div class="item-name">${esc(i.name)}</div>
      <div class="muted small">${esc(gameName(i.game_id))}</div>
      <div class="item-value">${money(i.value)} value</div>
      <div class="muted small">${esc(i.rarity||"Unspecified rarity")} ${i.demand?"· "+esc(i.demand):""}</div>
      <button class="btn small-btn" style="margin-top:10px" onclick="toggleItemFavorite(${Number(i.id)})">
        ${state.favorites.some(f=>String(f.item_id)===String(i.id))?"♥ Saved":"♡ Save"}
      </button>
    </div>`).join(""):empty("No items found. The catalogue will appear when an admin adds games and items.");
}
function renderPostCard(post){
  const owner=profileById(post.user_id);
  const offered=itemList(post,"offering_items");
  const wanted=itemList(post,"wanted_catalog_items");
  const mine=post.user_id===state.user.id;
  const saved=state.listingFavorites.some(f=>String(f.listing_id)===String(post.id));
  return `<article class="post">
    <div class="post-top">
      <div><strong>${esc(owner?.username||"Community member")}</strong>
        <div class="muted small">${esc(gameName(post.game_id))} · ${new Date(post.created_at).toLocaleString()}</div>
      </div>
      <span class="pill ${postStatus(post)==="active"?"green":""}">${esc(postStatus(post))}</span>
    </div>
    ${post.description?`<p style="margin-top:12px">${esc(post.description)}</p>`:""}
    ${post.external_game?`<p class="muted small">Other game: ${esc(post.external_game)}</p>`:""}
    <div class="small muted" style="margin-top:12px">OFFERING</div>
    <div class="post-items">${offered.length?offered.map(x=>`<span class="post-item">${esc(x.name)} · ${money(x.value)}</span>`).join(""):esc(post.offered_items||post.offering||"Not specified")}</div>
    <div class="small muted">LOOKING FOR</div>
    <div class="post-items">${wanted.length?wanted.map(x=>`<span class="post-item">${esc(x.name)} · ${money(x.value)}</span>`).join(""):esc(post.wanted_items||post.wanting||"Not specified")}</div>
    ${post.contact?`<p class="muted small">Contact: ${esc(post.contact)}</p>`:""}
    <div class="btn-row" style="margin-top:12px">
      <button class="btn small-btn" onclick="togglePostFavorite(${Number(post.id)})">${saved?"♥ Saved":"♡ Save post"}</button>
      ${mine?`<button class="btn small-btn" onclick="editPost(${Number(post.id)})">Edit</button>
      <button class="btn small-btn danger" onclick="deletePost(${Number(post.id)})">Delete</button>`:""}
      ${mine&&postStatus(post)==="active"?`<button class="btn small-btn success" onclick="completePost(${Number(post.id)})">Mark completed</button>`:""}
    </div>
  </article>`;
}
function renderPosts(kind){
  const cross=kind==="cross";
  
  const target=$(cross?"crossPosts":"tradingPosts");
  const search=$(cross?"crossSearch":"tradeSearch")?.value?.toLowerCase()||"";
  const game=$(cross?"":"tradeGameFilter")?.value||"";
  const status=$(cross?"":"tradeStatusFilter")?.value;
  let posts=state.listings.filter(p=>isCross(p)===cross);
  if(!cross&&status)posts=posts.filter(p=>postStatus(p)===status);
  if(!cross&&game)posts=posts.filter(p=>String(p.game_id)===game);
  if(search)posts=posts.filter(p=>
    [p.description,p.offered_items,p.wanted_items,p.external_game,p.offering,p.wanting]
    .some(v=>String(v||"").toLowerCase().includes(search))
  );
  target.innerHTML=posts.length?posts.map(renderPostCard).join(""):empty(cross?"No cross-trading posts yet.":"No trading posts found.");
}
function renderAnnouncements(){
  $("announcementsList").innerHTML=state.announcements.length?state.announcements.map(a=>`
    <div class="post"><h3>${esc(a.title)}</h3><p>${esc(a.body)}</p>
    <span class="muted small">${new Date(a.created_at).toLocaleString()}</span></div>`).join(""):empty("No announcements have been posted.");
}
function renderProfile(){
  if(!state.profile)return;
  $("profileUsername").value=state.profile.username||"";
  $("profileRoblox").value=state.profile.roblox_username||"";
  $("profileBio").value=state.profile.bio||"";
  $("profileEmail").textContent="Email: "+(state.user.email||"");
  $("profileJoined").textContent="Account created: "+new Date(state.user.created_at).toLocaleDateString();
}
function renderCalculator(){
  const makeOptions=(side,searchId)=>{
    const q=$(searchId).value.toLowerCase();
    return state.items.filter(i=>!q||i.name.toLowerCase().includes(q)).map(i=>`
      <label class="check-option">
        <input type="checkbox" data-calc="${side}" value="${i.id}"
        ${(side==="offer"?state.offerIds:state.wantIds).includes(String(i.id))?"checked":""}>
        <span>${esc(i.name)} <span class="muted">(${money(i.value)})</span></span>
      </label>`).join("");
  };
  $("calcOfferOptions").innerHTML=makeOptions("offer","calcOfferSearch")||'<span class="muted small">No matching items.</span>';
  $("calcWantOptions").innerHTML=makeOptions("want","calcWantSearch")||'<span class="muted small">No matching items.</span>';
  const total=ids=>ids.reduce((sum,id)=>sum+Number(itemById(id)?.value||0),0);
  const a=total(state.offerIds),b=total(state.wantIds);
  $("offerTotal").textContent=money(a);
  $("wantTotal").textContent=money(b);
  $("calcResult").textContent=a||b?`Difference: ${money(Math.abs(a-b))} · ${a>b?"Your offer is higher by value.":b>a?"The wanted side is higher by value.":"Both sides have equal listed value."}`:"Select items on both sides to compare.";
}
  async function refresh(){await loadAll();}

async function toggleItemFavorite(id){
  const exists=state.favorites.find(f=>String(f.item_id)===String(id));
  const result=exists
    ?await db.from("favorites").delete().eq("user_id",state.user.id).eq("item_id",id)
    :await db.from("favorites").insert({user_id:state.user.id,item_id:id,type:"item"});
  if(result.error)return alert(result.error.message);
  await refresh();
}
async function togglePostFavorite(id){
  const exists=state.listingFavorites.find(f=>String(f.listing_id)===String(id));
  const result=exists
    ?await db.from("listing_favorites").delete().eq("user_id",state.user.id).eq("listing_id",id)
    :await db.from("listing_favorites").insert({user_id:state.user.id,listing_id:id});
  if(result.error)return alert(result.error.message);
  await refresh();
}
function renderFavorites(){
  const items=state.favorites.map(f=>itemById(f.item_id)).filter(Boolean);
  $("favoriteItems").innerHTML=items.length?items.map(i=>`
    <div class="item-card">
      ${i.image_url?`<img class="item-image" src="${esc(i.image_url)}" alt="">`:""}
      <div class="item-name">${esc(i.name)}</div>
      <div class="muted small">${esc(gameName(i.game_id))}</div>
      <div class="item-value">${money(i.value)}</div>
      <button class="btn small-btn" onclick="toggleItemFavorite(${Number(i.id)})">Remove</button>
    </div>`).join(""):empty("You have not saved any items.");
  const posts=state.listingFavorites.map(f=>state.listings.find(p=>String(p.id)===String(f.listing_id))).filter(Boolean);
  $("favoritePosts").innerHTML=posts.length?posts.map(renderPostCard).join(""):empty("You have not saved any trading posts.");
}

function catalogSelectionHtml(id,selected=[]){
  const chosen=selected.map(x=>String(x.id));
  return `<div class="field"><label>${esc(id)}</label>
    <input class="catalog-search" data-search="${id}" placeholder="Search catalogue items...">
    <div class="check-list" id="${id}Options">
      ${state.items.map(i=>`
        <label class="check-option">
          <input type="checkbox" data-pick="${id}" value="${i.id}" ${chosen.includes(String(i.id))?"checked":""}>
          <span>${esc(i.name)} <span class="muted">(${money(i.value)})</span></span>
        </label>`).join("")}
    </div>
  </div>`;
}
function selectedCatalog(id){
  return [...document.querySelectorAll(`[data-pick="${id}"]:checked`)].map(c=>{
    const i=itemById(c.value);
    return i?{id:i.id,name:i.name,game_id:i.game_id,value:Number(i.value||0)}:null;
  }).filter(Boolean);
}
function openPostForm(post=null,cross=false){
  const editing=!!post;
  const offered=itemList(post||{},"offering_items");
  const wanted=itemList(post||{},"wanted_catalog_items");
  const gameOpts=state.games.map(g=>`<option value="${g.id}" ${String(post?.game_id)===String(g.id)?"selected":""}>${esc(g.name)}</option>`).join("");
  openModal(editing?"Edit trading post":cross?"New cross-trading post":"New trading post",`
    <form id="postForm">
      <div class="field"><label>Game</label>
        <select id="postGame"><option value="">Select a game</option>${gameOpts}</select>
      </div>
      ${cross?`<div class="field"><label>Other game / platform</label><input id="postExternal" value="${esc(post?.external_game||"")}" placeholder="Name the other game"></div>`:""}
      <div class="field"><label>Description</label><textarea id="postDescription" maxlength="1000" placeholder="Add details about your trade">${esc(post?.description||"")}</textarea></div>
      ${catalogSelectionHtml("offered",offered)}
      ${catalogSelectionHtml("wanted",wanted)}
      <div class="field"><label>Contact (optional)</label><input id="postContact" maxlength="120" value="${esc(post?.contact||"")}" placeholder="Your preferred contact method"></div>
      <div class="notice small">Only select items that are part of your offer or request. Cross-trading posts are kept separate from regular trading posts.</div>
      <button class="btn primary" style="width:100%" type="submit">${editing?"Save changes":"Publish post"}</button>
      <div id="postMessage" style="margin-top:10px"></div>
    </form>`);
  document.querySelectorAll(".catalog-search").forEach(input=>{
    input.addEventListener("input",()=>{
      const q=input.value.toLowerCase();
      document.querySelectorAll(`[data-pick="${input.dataset.search}"]`).forEach(c=>{
        c.closest("label").style.display=c.parentElement.textContent.toLowerCase().includes(q)?"flex":"none";
      });
    });
  });
  $("postForm").onsubmit=async e=>{
    e.preventDefault();
    const gameId=$("postGame").value;
    const offer=selectedCatalog("offered");
    const want=selectedCatalog("wanted");
    if(!offer.length&&!$("postDescription").value.trim()){
      message($("postMessage"),"Add at least one offered item or a description.","error");return;
    }
    if(!want.length){
      message($("postMessage"),"Select at least one wanted item.","error");return;
    }
    const payload={
      game_id:gameId?Number(gameId):null,
      item_name:offer[0]?.name||null,
      description:$("postDescription").value.trim(),
      status:post?.status||"active",
      post_type:cross?"cross":"trade",
      type:cross?"cross":"trade",
      external_game:cross?$("postExternal").value.trim():null,
      offered_items:offer.map(x=>x.name).join(", "),
      wanted_items:want.map(x=>x.name).join(", "),
      offering:offer.map(x=>x.name).join(", "),
      wanting:want.map(x=>x.name).join(", "),
      offering_items:offer,
      wanted_catalog_items:want,
      contact:$("postContact").value.trim(),
      updated_at:new Date().toISOString()
    };
    let result;
    if(editing){
      result=await db.from("listings").update(payload).eq("id",post.id).eq("user_id",state.user.id);
    }else{
      result=await db.from("listings").insert({...payload,user_id:state.user.id});
    }
    if(result.error){
      message($("postMessage"),result.error.message,"error");return;
    }
    closeModal();await refresh();showPage(cross?"cross":"trading");
  };
}
function editPost(id){
  const post=state.listings.find(p=>String(p.id)===String(id));
  if(!post||post.user_id!==state.user.id)return;
  openPostForm(post,isCross(post));
}
async function deletePost(id){
  if(!confirm("Delete this trading post?"))return;
  const {error}=await db.from("listings").delete().eq("id",id).eq("user_id",state.user.id);
  if(error)return alert(error.message);
  await refresh();
}
async function completePost(id){
  const {error}=await db.from("listings").update({status:"completed",updated_at:new Date().toISOString()})
    .eq("id",id).eq("user_id",state.user.id);
  if(error)return alert(error.message);
  await refresh();
}

async function saveProfile(){
  const username=$("profileUsername").value.trim();
  if(!username)return message($("profileMessage"),"Username cannot be empty.","error");
  const updates={
    username,
    roblox_username:$("profileRoblox").value.trim(),
    bio:$("profileBio").value.trim()
  };
  const {data,error}=await db.from("profiles").update(updates)
    .eq("id",state.user.id).select("*").single();
  if(error)return message($("profileMessage"),error.message,"error");
  state.profile=data;
  message($("profileMessage"),"Profile saved.","success");
  $("topUsername").textContent=data.username;
}

async function loadMiddlemen(){
  const {data,error}=await db.from("middleman_applications").select("*").eq("status","approved").order("created_at",{ascending:false});
  if(error){
    $("middlemenList").innerHTML=empty("Could not load approved middlemen.");
    
    console.warn(error.message);return;
  }
  state.middlemen=data||[];
  $("middlemenList").innerHTML=state.middlemen.length?state.middlemen.map(m=>`
    <div class="post"><strong>${esc(m.display_name||"Middleman")}</strong>
    <span class="pill green">Approved</span>
    <p class="muted small">Roblox username: ${esc(m.roblox_username||"Not provided")}</p>
    <p>${esc(m.experience||"")}</p></div>`).join(""):empty("No approved middlemen yet.");
  const {data:mine}=await db.from("middleman_applications").select("*").eq("user_id",state.user.id).order("created_at",{ascending:false}).limit(1);
  $("myApplication").innerHTML=mine?.length?`<div class="card"><h3>Your application</h3><span class="pill">${esc(mine[0].status)}</span><p class="muted small">${esc(mine[0].reason||"")}</p></div>`:"";
}
function openMiddlemanApplication(){
  openModal("Middleman application",`
    <form id="middlemanForm">
      <div class="field"><label>Display name</label><input id="mmName" required maxlength="50"></div>
      <div class="field"><label>Roblox username</label><input id="mmRoblox" required maxlength="40"></div>
      <div class="field"><label>Experience</label><textarea id="mmExperience" required maxlength="1000" placeholder="Describe your experience helping with trades"></textarea></div>
      <div class="field"><label>Reason for applying</label><textarea id="mmReason" required maxlength="1000"></textarea></div>
      <button class="btn primary" style="width:100%">Submit application</button>
      <div id="mmMessage" style="margin-top:10px"></div>
    </form>`);
  $("middlemanForm").onsubmit=async e=>{
    e.preventDefault();
    const {error}=await db.from("middleman_applications").insert({
      user_id:state.user.id,
      display_name:$("mmName").value.trim(),
      roblox_username:$("mmRoblox").value.trim(),
      experience:$("mmExperience").value.trim(),
      reason:$("mmReason").value.trim(),
      status:"pending"
    });
    if(error)return message($("mmMessage"),error.message,"error");
    closeModal();await loadMiddlemen();
    alert("Application submitted for review.");
  };
}

async function showNotifications(){
  openModal("Notifications",state.notifications.length?state.notifications.map(n=>`
    <div class="post"><strong>${esc(n.title)}</strong>
    <p>${esc(n.body)}</p><span class="muted small">${new Date(n.created_at).toLocaleString()}</span>
    ${!n.read?`<button class="btn small-btn" onclick="markNotificationRead(${Number(n.id)})">Mark read</button>`:""}
    </div>`).join(""):empty("No notifications yet."));
}
async function markNotificationRead(id){
  const {error}=await db.from("notifications").update({read:true}).eq("id",id).eq("user_id",state.user.id);
  if(error)return alert(error.message);
  await refresh();showNotifications();
}

async function renderAdmin(){
  if(!state.isAdmin)return;
  const root=$("adminContent");
  if(state.adminTab==="games"){
    root.innerHTML=`
      <div class="card"><h2>Add a game</h2>
      <form id="addGameForm">
        <div class="field"><label>Game name</label><input id="newGameName" required maxlength="80"></div>
        <div class="field"><label>Description</label><textarea id="newGameDescription"></textarea></div>
        <div class="field"><label>Image URL (optional)</label><input id="newGameImage" placeholder="https://..."></div>
        <button class="btn primary">Add game</button>
      </form></div>
      <div class="card" style="margin-top:14px"><h2>Games (${state.games.length})</h2>
      ${state.games.map(g=>`<div class="post"><strong>${esc(g.name)}</strong><p class="muted small">${esc(g.description||"")}</p>
      <button class="btn small-btn danger" onclick="adminDeleteGame(${Number(g.id)})">Delete game</button></div>`).join("")||empty("No games added yet.")}</div>`;
    $("addGameForm").onsubmit=adminAddGame;
  }else if(state.adminTab==="items"){
    root.innerHTML=`
      <div class="card"><h2>Add catalogue item</h2>
      <form id="addItemForm">
        <div class="field"><label>Game</label><select id="newItemGame" required><option value="">Select game</option>${state.games.map(g=>`<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select></div>
        <div class="field"><label>Item name</label><input id="newItemName" required maxlength="100"></div>
        <div class="form-grid">
          <div class="field"><label>Value</label><input id="newItemValue" type="number" min="0" step="any" required></div>
          <div class="field"><label>Rarity</label><input id="newItemRarity" placeholder="Common, Rare, etc."></div>
        </div>
        <div class="form-grid">
          <div class="field"><label>Demand</label><input id="newItemDemand"></div>
          <div class="field"><label>Image URL</label><input id="newItemImage" placeholder="https://..."></div>
        </div>
        <div class="field"><label>Description</label><textarea id="newItemDescription"></textarea></div>
        <button class="btn primary">Add item</button>
      </form></div>
      <div class="card" style="margin-top:14px"><h2>Catalogue items (${state.items.length})</h2>
      <div class="table-wrap"><table><thead><tr><th>Item</th><th>Game</th><th>Value</th><th>Action</th></tr></thead><tbody>
      ${state.items.map(i=>`<tr><td>${esc(i.name)}</td><td>${esc(gameName(i.game_id))}</td><td>${money(i.value)}</td><td><button class="btn small-btn" onclick="adminEditItem(${Number(i.id)})">Edit</button> <button class="btn small-btn danger" onclick="adminDeleteItem(${Number(i.id)})">Delete</button></td></tr>`).join("")}
      </tbody></table></div></div>`;
    $("addItemForm").onsubmit=adminAddItem;
  }else if(state.adminTab==="announcements"){
    root.innerHTML=`
      <div class="card"><h2>Publish announcement</h2>
      <form id="addAnnouncementForm">
        <div class="field"><label>Title</label><input id="announcementTitle" required maxlength="120"></div>
        <div class="field"><label>Message</label><textarea id="announcementBody" required maxlength="5000"></textarea></div>
        <button class="btn primary">Publish</button>
      </form></div>
      <div class="card" style="margin-top:14px"><h2>Published announcements</h2>
      ${state.announcements.map(a=>`<div class="post"><strong>${esc(a.title)}</strong><p>${esc(a.body)}</p><button class="btn small-btn danger" onclick="adminDeleteAnnouncement(${Number(a.id)})">Delete</button></div>`).join("")||empty("No announcements.")}</div>`;
    $("addAnnouncementForm").onsubmit=adminAddAnnouncement;
  }else if(state.adminTab==="posts"){
    root.innerHTML=`<div class="card"><h2>All listings (${state.listings.length})</h2>
      ${state.listings.map(p=>`<div class="post"><strong>${esc(p.item_name||"Trading post")}</strong>
      <span class="pill">${esc(p.status)}</span><p class="muted small">${esc(p.description||"")}</p>
      <button class="btn small-btn danger" onclick="adminDeleteListing(${Number(p.id)})">Remove listing</button></div>`).join("")||empty("No listings.")}</div>`;
  }else{
    const {data:apps,error}=await db.from("middleman_applications").select("*").order("created_at",{ascending:false});
    root.innerHTML=error?empty(error.message):(apps||[]).map(a=>`
      <div class="post"><strong>${esc(a.display_name)}</strong><span class="pill">${esc(a.status)}</span>
      <p class="muted small">Roblox: ${esc(a.roblox_username)}</p>
      <p>${esc(a.experience||"")}</p><p>${esc(a.reason||"")}</p>
      <div class="btn-row">
        <button class="btn small-btn success" onclick="adminSetMiddleman(${Number(a.id)},'approved')">Approve</button>
        <button class="btn small-btn danger" onclick="adminSetMiddleman(${Number(a.id)},'rejected')">Reject</button>
      </div></div>`).join("")||empty("No applications.");
  }
}
async function adminAddGame(e){
  e.preventDefault();
  const {error}=await db.from("games").insert({
    name:$("newGameName").value.trim(),
    description:$("newGameDescription").value.trim(),
    image_url:$("newGameImage").value.trim()||null
  });
  if(error)return alert(error.message);
  await refresh();renderAdmin();
}
async function adminDeleteGame(id){
  if(!confirm("Delete this game? Items linked to it may prevent deletion."))return;
  const {error}=await db.from("games").delete().eq("id",id);
  if(error)return alert(error.message);
  await refresh();renderAdmin();
}
async function adminAddItem(e){
  e.preventDefault();
  const {error}=await db.from("items").insert({
    game_id:Number($("newItemGame").value),
    name:$("newItemName").value.trim(),
    value:Number($("newItemValue").value),
    rarity:$("newItemRarity").value.trim()||null,
    demand:$("newItemDemand").value.trim()||null,
    image_url:$("newItemImage").value.trim()||null,
    description:$("newItemDescription").value.trim()||null
  });
  if(error)return alert(error.message);
  await refresh();renderAdmin();
}
async function adminEditItem(id){
  const item=itemById(id);if(!item)return;
  const name=prompt("Item name:",item.name);if(name===null)return;
  const value=prompt("Item value:",item.value);if(value===null)return;
  if(!name.trim()||!Number.isFinite(Number(value))||Number(value)<0)return alert("Enter a valid name and value.");
  const {error}=await db.from("items").update({name:name.trim(),value:Number(value)}).eq("id",id);
  if(error)return alert(error.message);
  await refresh();renderAdmin();
}
async function adminDeleteItem(id){
  if(!confirm("Delete this catalogue item?"))return;
  const {error}=await db.from("items").delete().eq("id",id);
  if(error)return alert(error.message);
  await refresh();renderAdmin();
}
async function adminAddAnnouncement(e){
  e.preventDefault();
  const {error}=await db.from("announcements").insert({
    title:$("announcementTitle").value.trim(),
    body:$("announcementBody").value.trim(),
    author_id:state.user.id
  });
  if(error)return alert(error.message);
  await refresh();renderAdmin();
}
async function adminDeleteAnnouncement(id){
  if(!confirm("Delete this announcement?"))return;
  const {error}=await db.from("announcements").delete().eq("id",id);
  if(error)return alert(error.message);
  await refresh();renderAdmin();
}
async function adminDeleteListing(id){
  if(!confirm("Remove this listing?"))return;
  const {error}=await db.from("listings").delete().eq("id",id);
  if(error)return alert(error.message);
  await refresh();renderAdmin();
}
async function adminSetMiddleman(id,status){
  const {error}=await db.from("middleman_applications").update({status}).eq("id",id);
  if(error)return alert(error.message);
  renderAdmin();
    }
  
      function authMessage(text,type="error"){
  message($("authMessage"),text,type);
}
  
function showAuthForm(which,clearMessage=true){
  $("loginForm").classList.toggle("hidden",which!=="login");
  $("signupForm").classList.toggle("hidden",which!=="signup");
  if(clearMessage)authMessage("");
}
async function login(){
  const email=$("loginEmail").value.trim();
  const password=$("loginPassword").value;
  if(!email||!password)return authMessage("Enter your email and password.");
  const button=$("loginBtn");button.disabled=true;button.textContent="Logging in...";
  try{
    const {data,error}=await db.auth.signInWithPassword({email,password});
    if(error){authMessage(error.message||"Login failed.");return;}
    if(data.session)await startSession(data.session);
    else authMessage("No login session was returned. Please try again.");
  }catch(error){
    console.error("Login error:",error);
    authMessage(error.message||"Could not connect. Check your internet connection and try again.");
  }finally{button.disabled=false;button.textContent="Log in";}
}
async function signup(){
  const username=$("signupUsername").value.trim();
  const email=$("signupEmail").value.trim();
  const password=$("signupPassword").value;
  if(!username)return authMessage("Choose a username.");
  if(!email||!email.includes("@"))return authMessage("Enter a valid email address.");
  if(password.length<6)return authMessage("Your password must be at least 6 characters.");
  const button=$("signupBtn");button.disabled=true;button.textContent="Creating account...";
  try{
    const {data,error}=await db.auth.signUp({email,password,options:{data:{username}}});
    if(error){authMessage(error.message||"Account creation failed.");return;}
    if(data.session){
      authMessage("Your account was created. Signing you in...","success");
      await startSession(data.session);
    }else{
      showAuthForm("login",false);
      authMessage("Account created. Check your email and confirm your account before logging in.","success");
      $("loginEmail").value=email;$("loginPassword").value="";
    }
  }catch(error){
    console.error("Signup error:",error);
    authMessage(error.message||"Could not connect. Check your internet connection and try again.");
  }finally{button.disabled=false;button.textContent="Create account";}
}
let sessionStartUserId=null,sessionStartPromise=null,sessionReadyUserId=null;
async function startSession(session){
  const user=session?.user;
  if(!user){
    state.user=null;state.profile=null;state.isAdmin=false;
    sessionStartUserId=null;sessionStartPromise=null;sessionReadyUserId=null;
    $("app").classList.add("hidden");$("authScreen").classList.remove("hidden");return;
  }
  if(sessionReadyUserId===user.id && !$("app").classList.contains("hidden"))return;
  if(sessionStartUserId===user.id && sessionStartPromise)return sessionStartPromise;
  sessionStartUserId=user.id;
  sessionStartPromise=(async()=>{
    state.user=user;
    try{
      state.profile=await ensureProfile(user);
      state.isAdmin=await getAdminStatus(user.id);
      await loadAll();sessionReadyUserId=user.id;
    }catch(error){
      console.error("Session setup error:",error);
      state.profile=state.profile||{id:user.id,username:user.user_metadata?.username||user.email||"Player"};
      state.isAdmin=false;updateApp();
      console.warn("Signed in, but some profile data could not be loaded:",error.message);
    }
  })();
  try{return await sessionStartPromise;}
  finally{sessionStartPromise=null;sessionStartUserId=null;}
}
document.addEventListener("click",e=>{
  const nav=e.target.closest("[data-page]");
  if(nav)showPage(nav.dataset.page);
  const go=e.target.closest("[data-go]");
  if(go)showPage(go.dataset.go);
  const tab=e.target.closest("[data-admin-tab]");
  if(tab){
    state.adminTab=tab.dataset.adminTab;
    renderAdmin();
  }
});
$("showSignup").onclick=e=>{
  e.preventDefault();
  showAuthForm("signup");
};
$("showLogin").onclick=e=>{
  e.preventDefault();
  showAuthForm("login");
};
$("loginBtn").onclick=login;
$("signupBtn").onclick=signup;
$("logoutBtn").onclick=async()=>{
  const {error}=await db.auth.signOut();
  if(error)alert(error.message);
};
$("newTradeBtn").onclick=()=>openPostForm(null,false);
$("newCrossBtn").onclick=()=>openPostForm(null,true);
$("applyMiddlemanBtn").onclick=openMiddlemanApplication;
$("saveProfileBtn").onclick=saveProfile;
$("notificationsBtn").onclick=showNotifications;

$("itemSearch").oninput=renderValues;
$("gameFilter").onchange=renderValues;
$("rarityFilter").onchange=renderValues;
$("itemSort").onchange=renderValues;

$("tradeSearch").oninput=()=>renderPosts("trading");
$("tradeGameFilter").onchange=()=>renderPosts("trading");
$("tradeStatusFilter").onchange=()=>renderPosts("trading");
$("crossSearch").oninput=()=>renderPosts("cross");

$("calcOfferSearch").oninput=renderCalculator;
$("calcWantSearch").oninput=renderCalculator;
$("clearCalculator").onclick=()=>{
  state.offerIds=[];
  state.wantIds=[];
  renderCalculator();
};

document.addEventListener("change",e=>{
  if(e.target.matches("[data-calc]")){
    const side=e.target.dataset.calc;
    const list=side==="offer"?state.offerIds:state.wantIds;
    if(e.target.checked){
      if(!list.includes(e.target.value))list.push(e.target.value);
    }else{
      const index=list.indexOf(e.target.value);
      if(index>=0)list.splice(index,1);
    }
    renderCalculator();
  }
});

// Restore the current session after page refresh.
// Defer auth-state work to avoid Supabase auth-lock deadlocks.
db.auth.onAuthStateChange((event,session)=>{
  setTimeout(()=>startSession(session),0);
});

db.auth.getSession().then(({data,error})=>{
  if(error){
    authMessage(error.message);
    return;
  }
  startSession(data.session);
}).catch(error=>{
  authMessage(error.message||"Unable to check your login session.");
});
  
