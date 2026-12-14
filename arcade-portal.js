
(() => {
 "use strict";
 const API_BASE="https://hockey-multiplayer.onrender.com";
 const USERNAME_KEY="homeUsername",LEGACY_USERNAME_KEY="playspaceUsername";
 const app=document.getElementById("arcadeRoot");
 if(!app)return;
 let username="",accountToken="",accountData=null,authMode="login",activeGameSessions={},activeGameScores={},currentTrackedGameId="",weeklyData=null,selectedGenre="",selectedGame=null,devPasswordInMemory="",devRefreshTimer=null,devServerWarmup=null,devServerWarm=false,devServerWarmAt=0,currentPlayingGame="",presenceHeartbeat=null,presenceSessionId="",externalGamePending=false,externalGameWentHidden=false,externalGameStartPromise=null,pendingExternalGame=null,externalLaunchTimer=null;
 const gameIdByTitle={
  "Drift Arena":"drift-arena","Open World Drive":"open-world-drive","Tank Arena":"tank-arena-3d","Neon Runner":"neon-runner",
  "F1 Simulator":"f1-simulator",
  "APEX Formula Racing":"apex-formula-racing","Gravel Rally Stage":"gravel-rally-stage",
  "FPV Drone Simulator":"fpv-drone-simulator",
  "Flight Sim":"flight-sim",
  "8 Ball Pool":"pool-8-ball","Tennis Rally":"tennis-rally","Hockey":"hockey","Footy":"football-2d",
  "Reaction Game":"reaction-game","Click Test":"click-test","Neon Breaker":"neon-breaker",
  "Flappy Bird":"flappy-bird","Neon Snake":"neon-snake","Space Defender":"space-defender",
  "Open world":"open-world","Memory Match":"memory-match","Moto X3M":"moto-x3m",
  "Learn to Fly":"learn-to-fly","Garden Gnomes":"garden-gnomes",
  "Sumiro":"sumiro",
  "Cube Engine":"cube-engine","Mini Golf 3D":"mini-golf-3d","Eaglercraft Singleplayer":"eaglercraft-singleplayer",
 };
 const photos={
  "drift-arena":"assets/drift-track-1.webp",
  "open-world-drive":"assets/drift-track-2.webp",
  "apex-formula-racing":"assets/drift-car-reference.webp",
  "gravel-rally-stage":"assets/drift-track-2.webp",
  "fpv-drone-simulator":"assets/drift-track-1.webp",
  "mini-golf-3d":"https://images.unsplash.com/photo-1657085716783-c0afbdabf96e?auto=format&fit=crop&w=1400&q=85",
 };
 const genreFor=(title,isExternal)=>{
  if(isExternal)return "External Games";
  if(title==="F1 Simulator")return "Racing";
  if(["Drift Arena","Open World Drive","APEX Formula Racing","Gravel Rally Stage","F1 Simulator"].includes(title))return "Racing";
  if(["Tennis Rally","Hockey","Footy","8 Ball Pool","Mini Golf 3D"].includes(title))return "Sports";
  if(["Tank Arena","FPV Drone Simulator","Flight Sim","Cube Engine","Open world"].includes(title))return "Simulation";
  if(title==="Memory Match")return "Puzzle";
  return "Arcade";
 };
 const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
 const portalMarkup=[
 '<div class="portal-shell" id="portalShell">',
  '<aside class="portal-sidebar" id="portalSidebar">',
   '<div class="portal-brand"><div class="portal-brand-mark">H</div><div class="portal-brand-copy"><strong>HOME</strong><small>YOUR GAME LIBRARY</small></div></div>',
   '<button class="portal-collapse" id="portalCollapse" type="button" aria-label="Collapse sidebar">‹</button>',
   '<nav class="portal-nav" aria-label="Main navigation">',
    '<div class="portal-nav-label">LIBRARY</div>',
    '<button class="portal-nav-item active" data-view="games"><span class="portal-nav-icon">▦</span><span class="portal-nav-label-text">Games</span><span class="portal-nav-count" id="gameCountBadge">21</span></button>',
    '<div class="portal-nav-label">PERSONAL</div>',
    '<button class="portal-nav-item" data-view="settings"><span class="portal-nav-icon">⚙</span><span class="portal-nav-label-text">Settings</span></button>',
    '<button class="portal-nav-item" data-view="music"><span class="portal-nav-icon">♫</span><span class="portal-nav-label-text">Music</span></button>',
    '<button class="portal-nav-item" data-view="profile"><span class="portal-nav-icon">◉</span><span class="portal-nav-label-text">Profile</span></button><button class="portal-nav-item" data-view="leaderboards"><span class="portal-nav-icon">♜</span><span class="portal-nav-label-text">Leaderboards</span></button><button class="portal-nav-item" data-view="shop"><span class="portal-nav-icon">▣</span><span class="portal-nav-label-text">Shop</span><span class="portal-nav-count">COINS</span></button><button class="portal-nav-item" data-view="challenges"><span class="portal-nav-icon">✓</span><span class="portal-nav-label-text">Challenges</span></button><button class="portal-nav-item" data-view="achievements"><span class="portal-nav-icon">✦</span><span class="portal-nav-label-text">Achievements</span></button>',
    '<button class="portal-nav-item" data-view="friends"><span class="portal-nav-icon">♧</span><span class="portal-nav-label-text">Friends</span><span class="portal-nav-count" id="friendCountBadge">0</span></button>',
    '<div class="portal-nav-label">TOOLS</div>',
    '<button class="portal-nav-item" data-view="dev"><span class="portal-nav-icon">▣</span><span class="portal-nav-label-text">Restricted</span><span class="portal-nav-count">LOCKED</span></button>',
   '</nav>',
   '<div class="portal-sidebar-foot"><button class="portal-profile-chip" id="sidebarProfile"><span class="portal-avatar" id="sidebarAvatar">?</span><span class="portal-profile-copy"><b id="sidebarName">Player</b><small id="sidebarStatus">Your username</small></span><span aria-hidden="true">›</span></button></div>',
  '</aside>',
  '<section class="portal-content">',
   '<header class="portal-topbar"><div><div class="portal-page-kicker" id="portalPageKicker">PLAYER LIBRARY</div><div class="portal-page-title" id="portalPageTitle">Games</div></div>',
    '<label class="portal-search"><span>⌕</span><input id="portalSearch" type="search" placeholder="Search games..." aria-label="Search games"></label>',
    '<button class="portal-top-action" id="portalQuickSignIn">Sign in</button>',
    '<button class="portal-account-button" id="portalAccountButton"><span class="portal-avatar" id="topAvatar">?</span><span id="topAccountName">Guest</span></button>',
   '</header>',
   '<div class="portal-views" id="portalViews">',
    '<section class="portal-view active" id="portalGamesView" data-page="games">',
     '<div class="portal-welcome"><div><div class="portal-eyebrow">HOME LIBRARY</div><h1>Browse games</h1><p>Choose a category to explore its games.</p></div></div><div class="portal-dashboard" id="portalDashboardShelf" aria-live="polite"></div>',
     '<div class="portal-weekly-shelf" id="portalWeeklyShelf"><div class="portal-section-panel"><div class="portal-eyebrow">THIS WEEK</div><h2>Loading game highlights…</h2></div></div>',
     '<div class="portal-category-tabs" id="portalFilterRow" role="tablist" aria-label="Game categories"></div>',
     '<div id="portalCategoryView" hidden><div class="portal-category-toolbar"><button class="portal-secondary" id="portalBackToCategories" type="button">← All categories</button><div><div class="portal-eyebrow">GAME CATEGORY</div><h2 id="portalCategoryTitle"></h2></div></div><div class="portal-discovery-controls"><label for="portalGameSort">Sort games <select id="portalGameSort" class="portal-control"><option value="recommended">Recommended</option><option value="popular">Most played this week</option><option value="liked">Most liked this week</option><option value="playtime">Most playtime</option><option value="recent">Recently played</option><option value="az">A–Z</option></select></label><span id="portalDiscoveryCount"></span></div><div id="portalGameGroups"></div></div>',
    '</section>',
    '<section class="portal-view" id="portalSettingsView" data-page="settings">',
     '<div class="portal-welcome"><div><div class="portal-eyebrow">MAKE IT YOURS</div><h1>Settings</h1><p>Personalise the library, your themes, layout, audio and motion. These preferences are saved in this browser.</p></div></div>',
     '<div id="portalSettingsContent"></div>',
    '</section>',
    '<section class="portal-view portal-music-page" id="portalMusicView" data-page="music">',
     '<div class="portal-welcome"><div><div class="portal-eyebrow">YOUR SOUNDTRACK</div><h1>Music</h1><p>Use the built-in player, your playlists and music files saved in this browser.</p></div></div>',
     '<div class="portal-section-panel"><div id="portalMusicHost"></div></div>',
    '</section>',
    '<section class="portal-view" id="portalLeaderboardsView" data-page="leaderboards"><div class="portal-welcome"><div><div class="portal-eyebrow">FRIENDLY COMPETITION</div><h1>Leaderboards</h1><p>Compare platform progression, achievements and F1 racing records. Only players who opt in are listed; simulator-reported results are labelled.</p></div></div><div id="portalLeaderboardsContent"></div></section>',
    '<section class="portal-view" id="portalAchievementsView" data-page="achievements"><div class="portal-welcome"><div><div class="portal-eyebrow">MILESTONES · REWARDS · PROGRESS</div><h1>Achievements</h1><p>Track the milestones you have earned across the gaming platform and see what to work towards next.</p></div></div><div id="portalAchievementsContent"></div></section>',
    '<section class="portal-view" id="portalChallengesView" data-page="challenges"><div class="portal-welcome"><div><div class="portal-eyebrow">PLAY · PROGRESS · REWARD</div><h1>Challenges</h1><p>Complete daily and weekly goals across Home games to earn XP and Home Coins.</p></div></div><div id="portalChallengesContent"></div></section>',
    '<section class="portal-view" id="portalShopView" data-page="shop"><div class="portal-welcome"><div><div class="portal-eyebrow">EARN · UNLOCK · CUSTOMISE</div><h1>Shop</h1><p>Spend Home Coins earned through play on profile cosmetics. Reach higher levels to unlock more collections.</p></div></div><div id="portalShopContent"></div></section>',
    '<section class="portal-view" id="portalProfileView" data-page="profile">',
     '<div class="portal-welcome"><div><div class="portal-eyebrow">PLAYER</div><h1>Your profile</h1><p>Your player card, progress, trophies, career and saved game stats.</p></div></div>',
     '<div id="portalProfileContent"></div>',
    '</section>',
    '<section class="portal-view" id="portalFriendsView" data-page="friends">',
     '<div class="portal-welcome"><div><div class="portal-eyebrow">YOUR PEOPLE</div><h1>Friends</h1><p>Add players by username, accept requests and manage your friends list.</p></div></div>',
     '<div id="portalFriendsContent"></div>',
    '</section>',
    '<section class="portal-view" id="portalDevView" data-page="dev">',
     '<div class="portal-section-panel portal-dev-unlock" id="portalDevGate"><h2>Restricted</h2><form id="portalDevForm" class="portal-profile-form"><div class="portal-field"><label for="portalDevPassword">Password</label><input id="portalDevPassword" type="password" inputmode="numeric" autocomplete="off" maxlength="64" required></div><button class="portal-primary" type="submit">Unlock</button><div class="portal-status" id="portalDevStatus" aria-live="polite"></div></form></div>',
     '<div class="portal-dev-metrics" id="portalDevMetrics"></div>',
    '</section>',
   '</div>',
  '</section>',
 '</div>',
 '<div class="portal-detail-backdrop" id="portalGameDetail" role="dialog" aria-modal="true" aria-label="Game details"><article class="portal-detail-card"><div class="portal-detail-cover" id="portalDetailCover"><button class="portal-modal-close" type="button" id="portalDetailClose" aria-label="Close">✕</button><div class="portal-cover-art" id="portalDetailArt"></div></div><div class="portal-detail-body"><div class="portal-detail-heading"><div><div class="portal-eyebrow" id="portalDetailGenre"></div><h2 id="portalDetailTitle">Game title</h2><p id="portalDetailDescription"></p></div></div><div class="portal-detail-actions" id="portalDetailPlay"></div><div class="portal-vote-row" id="portalDetailSocial"></div><div id="portalDetailProgress"></div></div></article></div>',
 '<div class="portal-toast" id="portalToast" role="status" aria-live="polite"></div>'
 ].join("");
 app.innerHTML=portalMarkup;
 const portalShell=document.getElementById("portalShell");
 const $p=id=>document.getElementById(id);
 function setSiteAccessLock(locked){
  portalShell.inert=locked;
  for(const node of document.body.children)if(node!==app)node.inert=locked;
  document.body.style.overflow=locked?"hidden":"";
 }
 const ACCESS_SESSION_KEY="homeSiteAccess",LEGACY_ACCESS_SESSION_KEY="playspaceSiteAccess";
 const ACCESS_PASSWORD="710";
 let siteAccessGranted=false;
 try{siteAccessGranted=sessionStorage.getItem(ACCESS_SESSION_KEY)==="1"||sessionStorage.getItem(LEGACY_ACCESS_SESSION_KEY)==="1";if(siteAccessGranted){sessionStorage.setItem(ACCESS_SESSION_KEY,"1");sessionStorage.removeItem(LEGACY_ACCESS_SESSION_KEY);}}catch(error){}
 try{username=(localStorage.getItem(USERNAME_KEY)||localStorage.getItem(LEGACY_USERNAME_KEY)||"").trim().slice(0,20);accountToken=sessionStorage.getItem("homeAccountToken")||sessionStorage.getItem("playspaceAccountToken")||"";if(username){localStorage.setItem(USERNAME_KEY,username);localStorage.removeItem(LEGACY_USERNAME_KEY);}if(accountToken){sessionStorage.setItem("homeAccountToken",accountToken);sessionStorage.removeItem("playspaceAccountToken");}}catch(error){}
 const presenceSessionKey="homePresenceSession",legacyPresenceSessionKey="playspacePresenceSession";
 try{
  presenceSessionId=sessionStorage.getItem(presenceSessionKey)||sessionStorage.getItem(legacyPresenceSessionKey)||"";sessionStorage.setItem(presenceSessionKey,presenceSessionId);sessionStorage.removeItem(legacyPresenceSessionKey);
  if(!/^[a-zA-Z0-9_-]{16,80}$/.test(presenceSessionId)){
   presenceSessionId=(window.crypto&&typeof window.crypto.randomUUID==="function")?window.crypto.randomUUID():("home-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
   sessionStorage.setItem(presenceSessionKey,presenceSessionId);
  }
 }catch(error){presenceSessionId="home-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);}
 app.insertAdjacentHTML("beforeend",'<div class="portal-auth-backdrop portal-access-gate" id="portalAccessModal" role="dialog" aria-modal="true" aria-label="Enter site password"><section class="portal-auth-card"><div class="portal-auth-head"><div class="portal-brand-mark">H</div><div><h2>Welcome to Home</h2><p>Enter the site password to continue.</p></div></div><form class="portal-auth-form" id="portalAccessForm"><div class="portal-field"><label for="portalAccessPassword">Site password</label><input id="portalAccessPassword" type="password" inputmode="numeric" maxlength="3" autocomplete="off" required placeholder="Enter password"></div><button class="portal-primary" type="submit">Continue</button><div class="portal-status" id="portalAccessStatus" aria-live="polite"></div></form></section></div>');
 app.insertAdjacentHTML("beforeend",'<div class="portal-auth-backdrop" id="portalAuthModal" role="dialog" aria-modal="true" aria-label="Player sign in"><section class="portal-auth-card"><div class="portal-auth-head"><div class="portal-brand-mark">H</div><div><h2>Welcome to Home</h2><p>Create a player profile or sign in to sync your progress.</p></div></div><div class="portal-auth-tabs"><button type="button" class="active" data-auth-mode="login">SIGN IN</button><button type="button" data-auth-mode="register">CREATE PROFILE</button></div><form class="portal-auth-form" id="portalAuthForm"><div class="portal-field"><label for="portalAuthUsername">Username</label><input id="portalAuthUsername" type="text" maxlength="20" autocomplete="username" minlength="3" required placeholder="3–20 letters, numbers or underscores"></div><div class="portal-field"><label for="portalAuthPassword">Password</label><input id="portalAuthPassword" type="password" maxlength="128" autocomplete="current-password" minlength="8" required placeholder="At least 8 characters"></div><div class="portal-field" id="portalAuthAvatarField" hidden><label for="portalAuthAvatar">Choose an avatar</label><select id="portalAuthAvatar" class="portal-control"><option value="0">🏎️ Racing</option><option value="1">🎮 Gamer</option><option value="2">🏁 Speed</option><option value="3">🐱 Cat</option><option value="4">🐼 Panda</option><option value="5">🦊 Fox</option><option value="6">🐸 Frog</option><option value="7">🐯 Tiger</option><option value="8">🦄 Unicorn</option><option value="9">🤖 Robot</option><option value="10">👾 Alien</option><option value="11">🦈 Shark</option><option value="12">🐲 Dragon</option><option value="13">⭐ Star</option></select></div><button class="portal-primary" id="portalAuthSubmit" type="submit">SIGN IN</button><div class="portal-status" id="portalAuthStatus" aria-live="polite"></div></form><div class="portal-auth-foot">Passwords are protected by the site server. Do not reuse a password from another account.</div><button class="portal-secondary" id="portalGuestContinue" type="button" style="width:100%;margin-top:10px">Continue as guest</button></section></div>');
 const AVATAR_EMOJI=["🏎️","🎮","🏁","🐱","🐼","🦊","🐸","🐯","🦄","🤖","👾","🦈","🐲","⭐"];
 function currentAvatar(){const skin=Number(accountData?.profile?.avatar??accountData?.profile?.skin)||0;return AVATAR_EMOJI[Math.max(0,Math.min(13,skin))];}
 function updateUsernameDisplay(){
  const name=username||"Guest",initial=currentAvatar();
  $p("sidebarName").textContent=name;$p("sidebarStatus").textContent=accountData?"Level "+(accountData.profile?.level||1)+" · "+Number(accountData.profile?.coins||0).toLocaleString()+" coins":"Guest player";
  $p("sidebarAvatar").textContent=initial;$p("topAvatar").textContent=initial;$p("topAccountName").textContent=name;
  $p("portalQuickSignIn").textContent=accountData?"Account":"Sign in";
  $p("friendCountBadge").textContent=String(accountData?.profile?.friendCount||0);
 }
 function setAccountMode(mode){
  authMode=mode==="register"?"register":"login";
  $p("portalAuthModal").querySelectorAll("[data-auth-mode]").forEach(button=>button.classList.toggle("active",button.dataset.authMode===authMode));
  $p("portalAuthSubmit").textContent=authMode==="register"?"CREATE PROFILE":"SIGN IN";
  $p("portalAuthAvatarField").hidden=authMode!=="register";
  $p("portalAuthPassword").autocomplete=authMode==="register"?"new-password":"current-password";
  $p("portalAuthStatus").textContent="";
  $p("portalAuthStatus").className="portal-status";
 }
 function showAccountPrompt(mode="login"){
  $p("portalAuthUsername").value=username||"";
  $p("portalAuthPassword").value="";
  setAccountMode(mode);
  $p("portalAuthModal").classList.add("open");
  setTimeout(()=>$p("portalAuthUsername").focus(),30);
 }
 function acceptAccount(data){
  accountToken=data.token||accountToken;accountData=data;
  try{if(accountToken)sessionStorage.setItem("homeAccountToken",accountToken);localStorage.setItem(USERNAME_KEY,data.profile.username||data.profile.name);}catch(error){}
  username=data.profile.username||data.profile.name||"Player";
  updateUsernameDisplay();$p("portalAuthModal").classList.remove("open");renderDashboard();
  beginPresence();loadFriends().catch(()=>{});loadWeeklyHighlights().catch(()=>{});
  if(selectedGenre==="Favorites")renderGameList();
  if(document.querySelector("#portalProfileView.active"))renderProfile();
 }
 async function submitAccountAuth(event){
  event.preventDefault();
  const entered=$p("portalAuthUsername").value.trim(),password=$p("portalAuthPassword").value;
  const status=$p("portalAuthStatus");
  if(!/^[A-Za-z0-9_]{3,20}$/.test(entered)){status.textContent="Use 3–20 letters, numbers or underscores for your username.";status.className="portal-status error";return;}
  if(password.length<8||password.length>128){status.textContent="Use a password between 8 and 128 characters.";status.className="portal-status error";return;}
  status.textContent=authMode==="register"?"Creating your profile…":"Signing in…";status.className="portal-status";
  try{
   const data=await apiRequest(authMode==="register"?"/account/register":"/account/login",{method:"POST",body:{username:entered,password,avatar:Number($p("portalAuthAvatar").value)||0}});
   acceptAccount(data);toast(authMode==="register"?"Player profile created.":"Welcome back, "+username+".");
  }catch(error){
   status.textContent=error.status===503?error.message:(error.message||"Could not sign in. Please try again.");
   status.className="portal-status error";
  }
 }
 $p("portalAuthForm").addEventListener("submit",submitAccountAuth);
 $p("portalAuthModal").querySelectorAll("[data-auth-mode]").forEach(button=>button.addEventListener("click",()=>setAccountMode(button.dataset.authMode)));
 $p("portalGuestContinue").addEventListener("click",()=>{
  $p("portalAuthModal").classList.remove("open");
  if(!username)username="Guest";updateUsernameDisplay();beginPresence();
 });
 async function continueAfterSiteAccess(){
  setSiteAccessLock(false);
  if(accountToken){
   try{const data=await apiRequest("/account/me");acceptAccount({...data,token:accountToken});return;}
   catch(error){if(error.status===401){accountToken="";accountData=null;try{sessionStorage.removeItem("homeAccountToken");sessionStorage.removeItem("playspaceAccountToken");}catch(_){}}}
  }
  showAccountPrompt("login");
 }
 function showAccessPrompt(){
  if(siteAccessGranted){continueAfterSiteAccess();return;}
  setSiteAccessLock(true);
  $p("portalAccessPassword").value="";$p("portalAccessStatus").textContent="";$p("portalAccessStatus").className="portal-status";
  $p("portalAccessModal").classList.add("open");setTimeout(()=>$p("portalAccessPassword").focus(),30);
 }
 $p("portalAccessForm").addEventListener("submit",event=>{
  event.preventDefault();const entered=$p("portalAccessPassword").value,status=$p("portalAccessStatus");
  if(entered!==ACCESS_PASSWORD){status.textContent="That password is not correct. Please try again.";status.className="portal-status error";$p("portalAccessPassword").value="";$p("portalAccessPassword").focus();return;}
  siteAccessGranted=true;try{sessionStorage.setItem(ACCESS_SESSION_KEY,"1");}catch(error){}
  $p("portalAccessModal").classList.remove("open");$p("portalAccessPassword").value="";continueAfterSiteAccess();
 });
 if(siteAccessGranted)continueAfterSiteAccess();else showAccessPrompt();
 const games=[];
 const sourceCards=[...document.querySelectorAll("main .grid > .card")];
 const coverPhotoById=photos;
 const gameTitles=Object.keys(gameIdByTitle);
 for(const source of sourceCards){
  const title=(source.querySelector("h2")?.textContent||"").trim();
  if(!title)continue;
  const id=gameIdByTitle[title]||"";
  const rawOnclick=(source.querySelector(".play-card button")?.getAttribute("onclick")||"");
  const external=rawOnclick.includes("openExternal(")||rawOnclick.includes("openPasswordProtectedGame(");
  const genre=genreFor(title,external);
  const paragraph=source.querySelector("p");
  const icon=source.querySelector(".art-icon,.icon");
  const buttons=[...source.querySelectorAll(".play-card button")];
  games.push({
   id,title,genre,external,
   description:paragraph?.textContent?.trim()||"Open the game to explore its modes and options.",
   accent:(source.getAttribute("style")||"").match(/--accent:\s*([^;]+)/)?.[1]||"#7d7bff",
   art:icon?.innerHTML||"<span>🎮</span>",
   buttons,source
  });
 }
 $p("gameCountBadge").textContent=String(games.length);
 if(games.length)$p("portalGameGroups").dataset.ready="1";
 const categoryOrder=["Racing","Sports","Simulation","Arcade","Puzzle","External Games"];

 const CLOUD_SAVE_GAMES=[
  {id:"f1-simulator",title:"F1 Simulator"},{id:"apex-formula-racing",title:"APEX Formula Racing"},
  {id:"gravel-rally-stage",title:"Gravel Rally Stage"},{id:"tank-arena-3d",title:"Tank Arena"},
  {id:"open-world-drive",title:"Open World Drive"},{id:"drift-arena",title:"Drift Arena"},
  {id:"mini-golf-3d",title:"Mini Golf 3D"}
 ];
 function isAllowedCloudSaveKey(gameId,key){
  const name=String(key||"");
  if(!name||name.length>120||/(token|password|auth|session|user(name)?|profile|account|music|volume|setting|theme|cookie|presence|upload)/i.test(name))return false;
  switch(gameId){
   case "mini-golf-3d":return name==="homeMiniGolf3D_v2"||name==="playspaceMiniGolf3D_v2";
   case "apex-formula-racing":return name==="apexFormulaWorldTourV1"||/^apexFormulaTimeTrialV1:/i.test(name);
   case "f1-simulator":return /^(?=.*(?:f1|formula|championship|career|progress|save|record|time.?trial))(?!.+setting).+$/i.test(name);
   case "gravel-rally-stage":return /^gravel-(?:best-|career-|tournament-)/i.test(name);
   case "tank-arena-3d":return name==="tankArenaMapEditor.v1";
   case "open-world-drive":return name==="homeOpenWorldDriveSaveV1"||name==="playspaceOpenWorldDriveSaveV1";
   case "drift-arena":return name==="homeDriftArenaV1"||name==="playspaceDriftArenaV1";
   default:return false;
  }
 }
 function dashboardTile(game,meta,detail){
  return '<button type="button" class="portal-dashboard-game" data-dashboard-game="'+esc(game.id)+'"><span class="portal-dashboard-art">'+game.art+'</span><span class="portal-dashboard-game-copy"><small>'+esc(meta)+'</small><b>'+esc(game.title)+'</b><em>'+esc(detail)+'</em></span><span class="portal-dashboard-arrow">↗</span></button>';
 }
 function renderDashboard(){
  const host=$p("portalDashboardShelf");if(!host)return;
  if(!accountData){
   const picks=[getGame(weeklyData?.featured?.gameId),getGame(weeklyData?.mostPlayed?.gameId),getGame(weeklyData?.mostLiked?.gameId)].filter((g,i,a)=>g&&a.findIndex(x=>x.id===g.id)===i).slice(0,3);
   host.innerHTML='<section class="portal-dashboard-panel portal-dashboard-guest"><div><div class="portal-eyebrow">YOUR ARCADE STARTS HERE</div><h2>Welcome to Home</h2><p>Browse as a guest, or sign in to save your favourites, gaming history, XP and supported cloud saves.</p><div class="portal-dashboard-actions"><button class="portal-primary" id="portalDashboardSignIn" type="button">SIGN IN / CREATE PROFILE</button><button class="portal-secondary" id="portalDashboardBrowse" type="button">BROWSE GAMES</button></div></div><div class="portal-dashboard-guest-games">'+(picks.length?picks.map(g=>dashboardTile(g,"WEEKLY PICK",g.genre)).join(""):'<span class="portal-muted">Weekly picks will appear here when available.</span>')+'</div></section>';
   $p("portalDashboardSignIn")?.addEventListener("click",()=>showAccountPrompt("login"));
   $p("portalDashboardBrowse")?.addEventListener("click",showCategoryChooser);
   return;
  }
  const profile=accountData.profile||{},stats=accountData.stats||{};
  const records=Object.entries(stats.games||{}).map(([id,r])=>({game:getGame(id),record:r||{}})).filter(x=>x.game&&Number(x.record.lastPlayedAt)>0).sort((a,b)=>(Number(b.record.lastPlayedAt)||0)-(Number(a.record.lastPlayedAt)||0));
  const favorites=(profile.favoriteGames||[]).map(getGame).filter(Boolean),recent=records.slice(0,4);
  const genreWeights={};favorites.forEach(g=>genreWeights[g.genre]=(genreWeights[g.genre]||0)+3);recent.forEach(x=>genreWeights[x.game.genre]=(genreWeights[x.game.genre]||0)+1);
  const recommendations=games.filter(g=>g.id&&!records.some(x=>x.game.id===g.id)).sort((a,b)=>{
   const score=g=>(genreWeights[g.genre]||0)*10+(Number(weeklyData?.likes?.[g.id])||0)*2+(Number(weeklyData?.plays?.[g.id])||0);
   return score(b)-score(a)||a.title.localeCompare(b.title);
  }).slice(0,3);
  const week=Date.now()-7*86400000;
  const weekSessions=Object.values(stats.games||{}).reduce((n,r)=>n+(Array.isArray(r.plays)?r.plays.filter(t=>Number(t)>=week&&Number(t)<=Date.now()).length:0),0);
  const trophies=(accountData.achievements||[]).slice().sort((a,b)=>(Number(b.unlockedAt)||0)-(Number(a.unlockedAt)||0)).slice(0,3);
  const latest=recent[0],xp=Number(profile.xp)||0,progress=Math.max(0,Math.min(100,Number(profile.levelProgress)||0));
  const resume=latest?'<section class="portal-dashboard-panel portal-dashboard-continue"><div><div class="portal-eyebrow">CONTINUE YOUR JOURNEY</div><h2>Pick up where you left off</h2><p>'+esc(latest.game.title)+' · '+esc(new Date(latest.record.lastPlayedAt).toLocaleDateString())+'</p><button type="button" class="portal-primary" data-dashboard-game="'+esc(latest.game.id)+'">OPEN GAME DETAILS</button></div><div class="portal-dashboard-continue-art">'+latest.game.art+'</div></section>':'<section class="portal-dashboard-panel"><div class="portal-eyebrow">READY TO PLAY?</div><h2>Your first session starts here</h2><p>Choose a game and Home will start building your play history.</p></section>';

  const f1Stats=accountData.f1Stats||{},f1Results=accountData.f1RecentResults||[],f1Game=getGame("f1-simulator"),f1Latest=f1Results[0];
  const f1Panel='<section class="portal-dashboard-panel portal-f1-career-panel"><div class="portal-dashboard-section-head"><div><div class="portal-eyebrow">F1 SIMULATOR CAREER</div><h2>'+(Number(f1Stats.races)>0?"Your racing record":"Start your racing career")+'</h2></div><span>'+(Number(f1Stats.races)>0?Number(f1Stats.races)+" races":"Ready when you are")+'</span></div>'+(Number(f1Stats.races)>0?'<div class="portal-f1-career-stats"><div><small>WINS</small><b>'+Number(f1Stats.wins||0)+'</b></div><div><small>PODIUMS</small><b>'+Number(f1Stats.podiums||0)+'</b></div><div><small>POINTS</small><b>'+Number(f1Stats.points||0)+'</b></div><div><small>BEST FINISH</small><b>'+(f1Stats.bestFinish?("P"+Number(f1Stats.bestFinish)):"—")+'</b></div></div>'+(f1Latest?'<p class="portal-f1-last-result">Latest: '+esc(f1Latest.circuit||"F1 race")+' · '+(f1Latest.finished?"P"+esc(f1Latest.position):"DNF")+' · '+esc(new Date(f1Latest.createdAt).toLocaleDateString())+'</p>':''):'<p class="portal-muted">Connect your Home account in the F1 Simulator driver profile to save results across the platform.</p>')+'<div class="portal-dashboard-actions"><button type="button" class="portal-primary" data-open-f1>OPEN F1 SIMULATOR</button></div></section>';
  host.innerHTML=resume+
   '<div class="portal-dashboard-metrics"><article class="portal-dashboard-metric"><small>PLAYER LEVEL</small><b>LEVEL '+esc(profile.level||1)+'</b><span>'+xp.toLocaleString()+' XP · '+progress+'% to next level</span><div class="portal-xp-track"><span style="width:'+progress+'%"></span></div></article><article class="portal-dashboard-metric"><small>HOME COINS</small><b>◈ '+Number(profile.coins||0).toLocaleString()+'</b><span>Earn coins through play and challenges</span><button type="button" class="portal-secondary" data-open-shop>VISIT SHOP</button></article><article class="portal-dashboard-metric"><small>LAST 7 DAYS</small><b>'+weekSessions+' sessions</b><span>Completed tracked sessions</span></article><article class="portal-dashboard-metric"><small>ALL-TIME PLAYTIME</small><b>'+esc(formatDuration(stats.timePlayedSeconds||0))+'</b><span>'+esc(stats.gamesPlayed||0)+' sessions recorded</span></article></div>'+
   f1Panel+
   '<div class="portal-dashboard-grid">'+
   '<section class="portal-dashboard-panel"><div class="portal-dashboard-section-head"><div><div class="portal-eyebrow">RECENTLY PLAYED</div><h2>Your recent games</h2></div><span>'+records.length+' tracked</span></div>'+(recent.length?recent.map(x=>dashboardTile(x.game,"LAST PLAYED "+new Date(x.record.lastPlayedAt).toLocaleDateString(),x.record.played+" sessions · "+formatDuration(x.record.seconds||0))).join(""):'<p class="portal-muted">Completed sessions will appear here.</p>')+'</section>'+
   '<section class="portal-dashboard-panel"><div class="portal-dashboard-section-head"><div><div class="portal-eyebrow">FAVOURITES</div><h2>Your games</h2></div></div>'+(favorites.length?favorites.slice(0,4).map(g=>dashboardTile(g,"FAVOURITE",g.genre)).join(""):'<p class="portal-muted">Favourite a game to add it here.</p>')+'</section>'+
   '<section class="portal-dashboard-panel"><div class="portal-dashboard-section-head"><div><div class="portal-eyebrow">DISCOVER</div><h2>Recommended for you</h2></div></div>'+(recommendations.length?recommendations.map(g=>dashboardTile(g,"BASED ON YOUR PLAY",g.genre)).join(""):'<p class="portal-muted">Play more games to build recommendations.</p>')+'</section>'+
   '<section class="portal-dashboard-panel"><div class="portal-dashboard-section-head"><div><div class="portal-eyebrow">RECENT TROPHIES</div><h2>Latest unlocks</h2></div></div>'+(trophies.length?trophies.map(t=>'<div class="portal-dashboard-trophy"><span>'+({bronze:"🥉",silver:"🥈",gold:"🥇"}[t.tier]||"🏆")+'</span><div><b>'+esc(t.title)+'</b><small>'+esc(t.gameId?getGame(t.gameId)?.title||"Home":"Home")+' · '+esc(t.unlockedAt?new Date(t.unlockedAt).toLocaleDateString():"Unlocked")+'</small></div></div>').join(""):'<p class="portal-muted">Your trophy unlocks will appear here.</p>')+'</section></div>';
  host.querySelectorAll("[data-dashboard-game]").forEach(b=>b.addEventListener("click",()=>{const g=getGame(b.dataset.dashboardGame);if(g)openGameDetail(g);}));
   host.querySelector("[data-open-shop]")?.addEventListener("click",()=>showView("shop"));
  host.querySelector("[data-open-f1]")?.addEventListener("click",()=>{if(f1Game)openGameDetail(f1Game);});
 }
 function downloadCloudBackup(filename,data){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"})),a=document.createElement("a");
  a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
 }
 async function renderCloudSaveManager(){
  const host=$p("portalCloudSaveManager");if(!host)return;
  if(!accountData){host.innerHTML='<p class="portal-muted">Sign in to view private cloud saves.</p>';return;}
  host.innerHTML='<p class="portal-muted">Loading saved games…</p>';
  const results=await Promise.all(CLOUD_SAVE_GAMES.map(async g=>{try{return {game:g,data:await apiRequest("/account/saves/"+encodeURIComponent(g.id))};}catch(error){return {game:g,error};}}));
  host.innerHTML=results.map(({game,data,error})=>{
   if(error)return '<article class="portal-cloud-save-card"><b>'+esc(game.title)+'</b><p>'+esc(error.message)+'</p></article>';
   if(!data.save)return '<article class="portal-cloud-save-card"><b>'+esc(game.title)+'</b><p>No cloud save stored yet.</p></article>';
   const keys=data.save.items&&typeof data.save.items==="object"?Object.keys(data.save.items).filter(k=>isAllowedCloudSaveKey(game.id,k)):[],bytes=new Blob([JSON.stringify(data.save)]).size;
   return '<article class="portal-cloud-save-card"><div><b>'+esc(game.title)+'</b><p>'+keys.length+' saved item(s) · '+(bytes/1024).toFixed(1)+' KB</p><p>Last sync: '+esc(data.updatedAt?new Date(data.updatedAt).toLocaleString():"unknown")+'</p></div><div class="portal-cloud-save-actions"><button type="button" data-save-export="'+esc(game.id)+'">DOWNLOAD</button><button type="button" data-save-restore="'+esc(game.id)+'" '+(data.save.version===1&&keys.length?"":"disabled")+'>RESTORE</button></div></article>';
  }).join("")+'<p class="portal-cloud-save-note">Restore only affects approved save keys. Home downloads the current local save first if it would be replaced. Import and automatic conflict merging are not enabled.</p>';
  const byId=Object.fromEntries(results.filter(x=>x.data?.save).map(x=>[x.game.id,x]));
  host.querySelectorAll("[data-save-export]").forEach(b=>b.addEventListener("click",()=>{const item=byId[b.dataset.saveExport];if(item)downloadCloudBackup("home-"+item.game.id+"-cloud-save.json",{gameId:item.game.id,updatedAt:item.data.updatedAt,save:item.data.save});}));
  host.querySelectorAll("[data-save-restore]").forEach(b=>b.addEventListener("click",()=>{
   const item=byId[b.dataset.saveRestore],save=item?.data?.save;if(!save||save.version!==1||save.gameId!==item.game.id||!save.items||typeof save.items!=="object"||Array.isArray(save.items)){toast("This backup is not a supported Home save.");return;}
   const entries=Object.entries(save.items).filter(([k,v])=>isAllowedCloudSaveKey(item.game.id,k)&&typeof v==="string");
   if(!entries.length){toast("No approved save keys were found.");return;}
   const current={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(isAllowedCloudSaveKey(item.game.id,k)){const v=localStorage.getItem(k);if(v!==null)current[k]=v;}}
   if(!confirm("Restore "+item.game.title+"? This replaces "+entries.length+" local game-save key(s). A backup of the current local save will be downloaded first when present."))return;
   if(Object.keys(current).length)downloadCloudBackup("home-"+item.game.id+"-local-before-restore.json",{gameId:item.game.id,items:current,exportedAt:Date.now()});
   try{entries.forEach(([k,v])=>localStorage.setItem(k,v));localStorage.setItem("__home_cloud_stamp_"+item.game.id,String(Number(item.data.updatedAt)||Date.now()));toast(item.game.title+" restored. Open the game to continue.");}
   catch(error){toast("Could not restore this save: "+error.message);}
  }));
 }

 function cardMarkup(game){
  const photo=coverPhotoById[game.id]||"";
  const record=accountData?.stats?.games?.[game.id]||{};
  const played=Math.max(0,Number(record.played)||0),seconds=Math.max(0,Number(record.seconds)||0);
  const lastPlayed=Number(record.lastPlayedAt)||0;
  const lastLabel=lastPlayed?new Date(lastPlayed).toLocaleDateString(undefined,{month:"short",day:"numeric"}):"Not played yet";
  const description=String(game.description||"").trim();
  const isFeatured=game.id==="f1-simulator";
  return '<article class="portal-game-card" role="button" tabindex="0" data-game-card="'+esc(game.id)+'" style="--game-accent:'+esc(game.accent)+';--game-photo:'+(photo?'url(&quot;'+esc(photo)+'&quot;)':'none')+'" data-photo="'+(photo?"yes":"none")+'">'+
   '<div class="portal-game-cover"><span class="portal-cover-badge">'+esc(game.genre)+'</span>'+(isFeatured?'<span class="portal-cover-featured">FEATURED</span>':"")+'<div class="portal-cover-art">'+game.art+'</div></div>'+
   '<div class="portal-game-info"><div class="portal-game-name">'+esc(game.title)+'</div>'+(description?'<p class="portal-game-description">'+esc(description)+'</p>':"")+'<div class="portal-game-meta"><span class="genre">'+esc(game.genre)+'</span><span>·</span><span>'+(game.external?"External game":"In library")+'</span><span class="portal-card-arrow" style="margin-left:auto">↗</span></div>'+
   '<div class="portal-game-card-stats"><span>'+played+' '+(played===1?"session":"sessions")+'</span><span>'+esc(formatDuration(seconds))+' played</span><span>'+esc(lastLabel)+'</span></div></div></article>';
 }
 function renderCategories(){
  const query=($p("portalSearch").value||"").trim().toLowerCase();
  const favoriteIds=accountData?.profile?.favoriteGames||[];
  const categories=["All Games","Favorites",...categoryOrder];
  const counts=Object.fromEntries(categoryOrder.map(category=>[category,games.filter(game=>game.genre===category).length]));
  const visible=categories.filter(category=>{
   if(category==="All Games")return games.some(game=>!query||(game.title+" "+game.genre).toLowerCase().includes(query));
   if(category==="Favorites")return favoriteIds.some(id=>games.some(game=>game.id===id&&(!query||game.title.toLowerCase().includes(query))));
   return counts[category]>0&&(!query||category.toLowerCase().includes(query)||games.some(game=>game.genre===category&&game.title.toLowerCase().includes(query)));
  });
  $p("portalFilterRow").innerHTML=visible.map(category=>{
   const count=category==="All Games"?games.filter(game=>!query||(game.title+" "+game.genre).toLowerCase().includes(query)).length:category==="Favorites"?favoriteIds.length:games.filter(game=>game.genre===category&&(!query||game.title.toLowerCase().includes(query))).length;
   return '<button class="portal-category-tab" type="button" role="tab" data-category-tab="'+esc(category)+'"><span>'+esc(category)+'</span><small>'+count+' games</small><span class="portal-card-arrow">↗</span></button>';
  }).join("");
  $p("portalFilterRow").querySelectorAll("[data-category-tab]").forEach(button=>button.addEventListener("click",()=>openCategory(button.dataset.categoryTab)));
  $p("portalFilterRow").hidden=false;
  $p("portalCategoryView").hidden=true;
 }
 function showCategoryChooser(){
  selectedGenre="";
  $p("portalFilterRow").hidden=false;
  $p("portalCategoryView").hidden=true;
  renderCategories();
 }
 function openCategory(category){
  selectedGenre=category;
  $p("portalFilterRow").hidden=true;
  $p("portalCategoryView").hidden=false;
  $p("portalCategoryTitle").textContent=category;
  renderGameList();
 }
 function renderGameList(){
  if(!selectedGenre){renderCategories();return;}
  const query=($p("portalSearch").value||"").trim().toLowerCase();
  const favoriteIds=accountData?.profile?.favoriteGames||[];
  const filtered=games.filter(game=>(selectedGenre==="All Games"?true:selectedGenre==="Favorites"?favoriteIds.includes(game.id):game.genre===selectedGenre)&&(!query||(game.title+" "+game.genre+" "+game.description).toLowerCase().includes(query)));
  const sortMode=$p("portalGameSort")?.value||"recommended";
  const score=g=>(favoriteIds.includes(g.id)?100:0)+(Number(weeklyData?.likes?.[g.id])||0)*2+(Number(weeklyData?.plays?.[g.id])||0);
  filtered.sort((a,b)=>{
   const stat=(g,k)=>Number(accountData?.stats?.games?.[g.id]?.[k])||0;
   if(sortMode==="az")return a.title.localeCompare(b.title);
   if(sortMode==="popular")return (Number(weeklyData?.plays?.[b.id])||0)-(Number(weeklyData?.plays?.[a.id])||0);
   if(sortMode==="liked")return (Number(weeklyData?.likes?.[b.id])||0)-(Number(weeklyData?.likes?.[a.id])||0);
   if(sortMode==="playtime")return stat(b,"seconds")-stat(a,"seconds");
   if(sortMode==="recent")return stat(b,"lastPlayedAt")-stat(a,"lastPlayedAt");
   return score(b)-score(a)||a.title.localeCompare(b.title);
  });
  $p("portalDiscoveryCount").textContent=filtered.length+" games";
  const host=$p("portalGameGroups");host.innerHTML="";
  if(!filtered.length){host.innerHTML='<div class="portal-empty">No games match that search.</div>';return;}
  if(selectedGenre==="All Games"){
   for(const category of categoryOrder){
    const items=filtered.filter(game=>game.genre===category);
    if(!items.length)continue;
    const section=document.createElement("section");section.className="portal-genre-group";
    section.innerHTML='<div class="portal-genre-head"><h2>'+esc(category)+'</h2><span>'+items.length+' games</span></div><div class="portal-game-grid">'+items.map(cardMarkup).join("")+'</div>';
    host.appendChild(section);
   }
  }else{
   host.innerHTML='<div class="portal-game-grid">'+filtered.map(cardMarkup).join("")+'</div>';
  }
 }
 function showView(view){
  document.querySelectorAll(".portal-view").forEach(el=>el.classList.toggle("active",el.dataset.page===view));
  document.querySelectorAll(".portal-nav-item[data-view]").forEach(el=>el.classList.toggle("active",el.dataset.view===view));
  const meta={games:["PLAYER LIBRARY","Games"],settings:["PERSONAL SPACE","Settings"],music:["YOUR SOUNDTRACK","Music"],shop:["EARN · UNLOCK · CUSTOMISE","Shop"],challenges:["PLAY · PROGRESS · REWARD","Challenges"],achievements:["MILESTONES · REWARDS · PROGRESS","Achievements"],profile:["PLAYER SETTINGS","Profile"],leaderboards:["FRIENDLY COMPETITION","Leaderboards"],friends:["YOUR PEOPLE","Friends"],dev:["ACCESS CONTROL","Restricted"]}[view]||["HOME","Games"];
  $p("portalPageKicker").textContent=meta[0];$p("portalPageTitle").textContent=meta[1];
  if(view==="shop")renderShop();
   if(view==="challenges")renderChallenges();
   if(view==="achievements")renderAchievements();
   if(view==="profile")renderProfile();
  if(view==="leaderboards")renderLeaderboards();
  if(view==="friends")renderFriends();
  if(view==="settings")renderSettings();
  if(view==="music")mountMusicPanel();
  if(view==="dev")renderDevView();
  if(view==="games"){showCategoryChooser();renderDashboard();loadWeeklyHighlights();}
 }
 document.querySelectorAll(".portal-nav-item[data-view]").forEach(el=>el.addEventListener("click",()=>showView(el.dataset.view)));
 $p("portalBackToCategories").addEventListener("click",showCategoryChooser);
 $p("portalGameSort").addEventListener("change",renderGameList);
 $p("portalSearch").addEventListener("input",()=>{
  if(selectedGenre)renderGameList();else renderCategories();
 });
 $p("portalCollapse").addEventListener("click",()=>{
  const collapsed=portalShell.classList.toggle("collapsed");
  portalSettings.sidebarExpanded=!collapsed;savePortalSettings();
 });
 $p("sidebarProfile").addEventListener("click",()=>showView("profile"));
 $p("portalQuickSignIn").addEventListener("click",()=>accountData?showView("profile"):showAccountPrompt("login"));
 $p("portalAccountButton").addEventListener("click",()=>accountData?showView("profile"):showAccountPrompt("login"));
 $p("portalGameGroups").addEventListener("click",event=>{
  const card=event.target.closest("[data-game-card]");if(!card)return;
  const game=games.find(g=>g.id===card.dataset.gameCard);if(game)openGameDetail(game);
 });
 $p("portalGameGroups").addEventListener("keydown",event=>{
  if(event.key!=="Enter"&&event.key!==" ")return;
  const card=event.target.closest("[data-game-card]");if(!card)return;
  event.preventDefault();const game=games.find(g=>g.id===card.dataset.gameCard);if(game)openGameDetail(game);
 });
 function openGameDetail(game){
  selectedGame=game;
  const cover=$p("portalDetailCover");
  cover.style.setProperty("--game-accent",game.accent);
  const photo=coverPhotoById[game.id]||"";
  cover.style.setProperty("--game-photo",photo?'url("'+photo+'")':"none");
  $p("portalDetailArt").innerHTML=game.art;
  $p("portalDetailGenre").textContent=(game.external?"EXTERNAL GAME · ":"")+game.genre.toUpperCase();
  $p("portalDetailTitle").textContent=game.title;
  $p("portalDetailDescription").textContent=game.description;
  const actions=$p("portalDetailPlay");actions.innerHTML="";
  game.buttons.forEach(button=>{
   const clone=button.cloneNode(true);
   clone.className="portal-primary";
   clone.removeAttribute("style");
   clone.removeAttribute("onclick");
   clone.addEventListener("click",event=>{
    event.preventDefault();
    if(!button){return;}
    setCurrentGame(game.title);
    button.click();
    closeGameDetail();
   });
   actions.appendChild(clone);
  });
  if(!game.buttons.length){
   const placeholder=document.createElement("span");placeholder.className="portal-muted";placeholder.textContent="Play option unavailable";actions.appendChild(placeholder);
  }
  renderGameSocial(game);
  const directF1=game.title==="F1 Simulator";
  if(directF1){
   const fallback=document.createElement("button");fallback.type="button";fallback.className="portal-secondary portal-f1-fallback";fallback.textContent="OPEN ORIGINAL F1 SITE IN A NEW TAB ↗";
   fallback.addEventListener("click",()=>{window.openExternal("https://googledrive-home.github.io/F1/");closeGameDetail();});
   actions.appendChild(fallback);
  }
  $p("portalGameDetail").classList.add("open");
 }

 function renderGameSocial(game){
  const liked=(accountData?.likedGames||[]).includes(game.id),favorite=(accountData?.profile?.favoriteGames||[]).includes(game.id),likes=Number(weeklyData?.likes?.[game.id]||0);
  const progress=careerProgressFor(game,accountData?.career?.[game.id],accountData?.stats?.games?.[game.id]);
  $p("portalDetailSocial").innerHTML='<button type="button" id="portalLikeGame">'+(liked?"♥ Liked":"♡ Like")+' · '+likes+'</button><button type="button" id="portalFavoriteGame">'+(favorite?"★ Favorited":"☆ Favorite")+'</button>';
  const statsPanel=accountData?'<div class="portal-detail-stats"><div class="portal-detail-stat"><small>Sessions played</small><b>'+esc(accountData.stats?.games?.[game.id]?.played||0)+'</b></div><div class="portal-detail-stat"><small>Personal best</small><b>'+esc(accountData.stats?.games?.[game.id]?.bestScore||0)+'</b></div><div class="portal-detail-stat"><small>Career chapter</small><b>'+progress.chapter+'/6</b></div></div>':'<p class="portal-auth-foot">Sign in to save favourites, likes and game progress.</p>';
  const careerName=accountData?progress.rank:"Sign in to track your career";
  const careerMessage=!accountData?"Create a profile to save career ranks and session progress.":progress.complete?"You have completed every career rank for this game.":progress.remaining+" more session"+(progress.remaining===1?"":"s")+" to reach "+progress.nextRank+".";
  const careerAction=accountData?(progress.sessions?"CONTINUE PLAYING":"PLAY TO PROGRESS"):"SIGN IN TO SAVE PROGRESS";
  const capability='<section class="portal-integration-panel"><div><small>PLAYER STATS</small><b>'+(game.id?"Home account tracking":"Not connected")+'</b></div><div><small>CLOUD SAVES</small><b>'+(CLOUD_SAVE_GAMES.some(x=>x.id===game.id)?"Supported bridge":"Not integrated")+'</b></div><div><small>LAUNCH</small><b>'+(game.external?"External site":"Home game frame")+'</b></div></section>';
  $p("portalDetailProgress").innerHTML=statsPanel+capability+'<section class="portal-career-panel"><div class="portal-career-panel-head"><div><div class="portal-eyebrow">CAREER TRACK</div><strong>'+esc(careerName)+'</strong></div><span>'+(accountData?"RANK "+(progress.stage+1)+" / 6":"PROFILE REQUIRED")+'</span></div><div class="portal-xp-track"><span style="width:'+(accountData?progress.percent:0)+'%"></span></div><p>'+esc(careerMessage)+'</p><button type="button" class="portal-career-launch" id="portalCareerLaunch">'+careerAction+'</button></section>';
  $p("portalLikeGame").addEventListener("click",()=>toggleGameLike(game));$p("portalFavoriteGame").addEventListener("click",()=>toggleGameFavorite(game));
  $p("portalCareerLaunch").addEventListener("click",()=>{
   if(!accountData){showAccountPrompt("login");return;}
   const launch=game.buttons?.[0];
   if(!launch){toast("A career start is not available for this game.");return;}
   setCurrentGame(game.title);launch.click();closeGameDetail();
  });
 }
 async function toggleGameLike(game){
  if(!accountData){showAccountPrompt("login");return;}
  try{const result=await apiRequest("/account/games/"+encodeURIComponent(game.id)+"/like",{method:"POST",body:{}});const liked=new Set(accountData.likedGames||[]);if(result.liked)liked.add(game.id);else liked.delete(game.id);accountData.likedGames=[...liked];if(weeklyData){weeklyData.likes[game.id]=result.likes;renderWeeklyHighlights();}renderGameSocial(game);toast(result.liked?"Game liked.":"Like removed.");}
  catch(error){toast(error.message||"Could not save your like.");}
 }
 async function toggleGameFavorite(game){
  if(!accountData){showAccountPrompt("login");return;}
  try{const result=await apiRequest("/account/favorites",{method:"POST",body:{gameId:game.id}});accountData.profile.favoriteGames=result.favoriteGames||[];renderGameSocial(game);renderCategories();toast(result.favorite?"Added to favourites.":"Removed from favourites.");}
  catch(error){toast(error.message||"Could not update favourites.");}
 }

 function closeGameDetail(){$p("portalGameDetail").classList.remove("open");}
 $p("portalDetailClose").addEventListener("click",closeGameDetail);
 $p("portalGameDetail").addEventListener("click",e=>{if(e.target===$p("portalGameDetail"))closeGameDetail();});
 document.addEventListener("keydown",e=>{if(e.key==="Escape")closeGameDetail();});
 function apiRequest(path,options){
  const config={method:options?.method||"GET",headers:{"Content-Type":"application/json"},cache:"no-store"};
  if(accountToken)config.headers.Authorization="Bearer "+accountToken;
  if(options?.body!==undefined)config.body=JSON.stringify(options.body);
  return fetch(API_BASE+path,config).then(async response=>{
   const data=await response.json().catch(()=>({}));
   if(!response.ok){const error=new Error(data.error||("Request failed ("+response.status+")."));error.status=response.status;throw error;}
   return data;
  });
 }
 async function loadWeeklyHighlights(){
  try{weeklyData=await apiRequest("/portal/games/weekly");renderWeeklyHighlights();renderDashboard();return weeklyData;}
  catch(error){$p("portalWeeklyShelf").innerHTML='<div class="portal-section-panel"><div class="portal-eyebrow">THIS WEEK</div><h2>Weekly highlights unavailable</h2><p>Rankings will appear when the stats service is available.</p></div>';return null;}
 }
 function getGame(gameId){return games.find(game=>game.id===gameId)||null;}
 const CAREER_STEPS=[{from:0,to:1},{from:1,to:5},{from:5,to:10},{from:10,to:25},{from:25,to:50},{from:50,to:50}];
 const CAREER_RANKS={
  "Racing":["Rookie Driver","Club Racer","Semi-Pro Driver","Pro Driver","Elite Driver","Racing Legend"],
  "Sports":["Rookie","Team Player","All-Star","Pro Athlete","Elite Champion","Hall of Fame"],
  "Simulation":["Trainee","Operator","Specialist","Expert","Master","Simulation Legend"],
  "Arcade":["Newcomer","Regular Player","Challenger","Veteran","Arcade Champion","Arcade Legend"],
  "Puzzle":["Beginner","Solver","Strategist","Mastermind","Grandmaster","Puzzle Legend"],
  "Sandbox":["Explorer","Builder","Creator","Pioneer","World Maker","Sandbox Legend"],
  "External Games":["Newcomer","Regular","Skilled Player","Expert","Veteran","Legend"],
  "default":["Newcomer","Regular","Skilled Player","Expert","Veteran","Legend"]
 };
 function careerProgressFor(game,careerItem,gameStats){
  const sessions=Math.max(0,Math.floor(Math.max(Number(careerItem?.sessions)||0,Number(gameStats?.played)||0)));
  const stage=sessions>=50?5:sessions>=25?4:sessions>=10?3:sessions>=5?2:sessions>=1?1:0;
  const step=CAREER_STEPS[stage],ranks=CAREER_RANKS[game?.genre]||CAREER_RANKS.default,complete=sessions>=50;
  const percent=complete?100:Math.max(0,Math.min(100,Math.round((sessions-step.from)/Math.max(1,step.to-step.from)*100)));
  return {sessions,stage,chapter:stage+1,rank:ranks[stage]||"Newcomer",nextRank:complete?"":(ranks[stage+1]||"next rank"),nextGoal:complete?50:step.to,remaining:complete?0:Math.max(0,step.to-sessions),percent,complete};
 }
 function weeklyGameTile(label,gameId,count,emptyText){
  const game=getGame(gameId);
  return '<article class="portal-weekly-card"><small>'+esc(label)+'</small><b>'+esc(game?.title||"No results yet")+'</b><span>'+(count>0?esc(count+" recorded"):esc(emptyText))+'</span></article>';
 }
 function renderWeeklyHighlights(){
  const host=$p("portalWeeklyShelf");if(!host||!weeklyData)return;
  const featured=getGame(weeklyData.featured?.gameId),played=weeklyData.mostPlayed||{},liked=weeklyData.mostLiked||{};
  host.innerHTML='<div class="portal-weekly-head"><div><div class="portal-eyebrow">HOME WEEKLY</div><h2>Community highlights</h2></div><span class="portal-week-tag">Week of '+esc(weeklyData.weekStartsAt||"This week")+'</span></div><div class="portal-weekly-grid">'+
   '<article class="portal-weekly-feature"><small>FEATURED GAME OF THE WEEK</small><b>'+(featured?esc(featured.title):"Coming soon")+'</b><span>'+(featured?esc(featured.genre+" · Try it this week"):"Featured games rotate weekly")+'</span>'+(featured?'<button type="button" class="portal-week-link" data-week-game="'+esc(featured.id)+'">VIEW GAME →</button>':'')+'</article>'+
   weeklyGameTile("MOST PLAYED THIS WEEK",played.gameId,played.count,"No sessions recorded yet")+weeklyGameTile("MOST LIKED THIS WEEK",liked.gameId,liked.count,"No likes recorded yet")+'</div>';
  host.querySelector("[data-week-game]")?.addEventListener("click",()=>{const game=getGame(featured.id);if(game)openGameDetail(game);});
 }
 function syncPresence(){
  if(!username||!presenceSessionId)return;
  apiRequest("/portal/presence",{method:"POST",body:{sessionId:presenceSessionId,username,game:currentPlayingGame||"Browsing library"}}).catch(()=>{});
 }
 function setCurrentGame(title){
  currentPlayingGame=String(title||"").replace(/[<>\u0000-\u001f\u007f]/g,"").trim().slice(0,60);
  syncPresence();
 }
 function beginPresence(){
  syncPresence();
  if(presenceHeartbeat)clearInterval(presenceHeartbeat);
  presenceHeartbeat=setInterval(syncPresence,15000);
 }
 async function finishExternalSessionOnReturn(){
  if(document.hidden||!externalGamePending||!externalGameWentHidden)return;
  externalGamePending=false;
  try{
   await externalGameStartPromise;
   if(Object.keys(activeGameSessions).length)await finishTrackedGame();
  }finally{
   externalGameStartPromise=null;
   externalGameWentHidden=false;
   setCurrentGame("");
  }
 }
 document.addEventListener("visibilitychange",()=>{
  if(document.hidden){
   if(pendingExternalGame&&!externalGamePending){
    const game=pendingExternalGame;pendingExternalGame=null;
    clearTimeout(externalLaunchTimer);externalLaunchTimer=null;
    externalGamePending=true;externalGameWentHidden=true;
    setCurrentGame(game.title);
    externalGameStartPromise=startTrackedGame(game.title);
   }else if(externalGamePending)externalGameWentHidden=true;
   return;
  }
  syncPresence();finishExternalSessionOnReturn();
 });
 window.addEventListener("focus",finishExternalSessionOnReturn);
 
 async function renderLeaderboards(){
  const host=$p("portalLeaderboardsContent");if(!host)return;
  const options=games.filter(g=>g.id);
  const categories=[
   ["xp","Total XP"],["level","Player level"],["achievements","Achievements"],["gamesPlayed","Games played"],
   ["f1Wins","F1 race wins"],["f1Podiums","F1 podiums"],["f1Points","F1 points"],["f1BestLap","F1 best lap"],["f1BestRace","F1 fastest Grand Prix"],["coinsEarned","Home Coins earned"],["game","Game personal bests"]
  ];
  const metricLabels=Object.fromEntries(categories);
  const formatF1Lap=ms=>{const seconds=Math.max(0,Number(ms)||0)/1000;return Math.floor(seconds/60)+":"+((seconds%60).toFixed(3)).padStart(6,"0");};
  host.innerHTML='<div class="portal-section-panel"><div class="portal-leaderboard-toolbar"><label for="portalLeaderboardCategory">Leaderboard</label><select id="portalLeaderboardCategory" class="portal-control">'+categories.map(([id,label])=>'<option value="'+id+'">'+esc(label)+'</option>').join("")+'</select><label for="portalLeaderboardGame" id="portalLeaderboardGameLabel" hidden>Game</label><select id="portalLeaderboardGame" class="portal-control" hidden>'+options.map(g=>'<option value="'+esc(g.id)+'">'+esc(g.title)+'</option>').join("")+'</select></div><p id="portalLeaderboardWarning" class="portal-leaderboard-warning">Only players who enable public leaderboard sharing in their profile are listed. XP, level and achievement totals are calculated by the platform.</p><div id="portalLeaderboardStatus" class="portal-muted" role="status" aria-live="polite">Loading leaderboard…</div><div id="portalLeaderboardRows"></div></div>';
  const category=$p("portalLeaderboardCategory"),game=$p("portalLeaderboardGame"),gameLabel=$p("portalLeaderboardGameLabel"),warning=$p("portalLeaderboardWarning"),status=$p("portalLeaderboardStatus"),rows=$p("portalLeaderboardRows");
  async function load(){
   const global=category.value!=="game";
   game.hidden=!(!global);gameLabel.hidden=!(!global);
   status.textContent="Loading "+(global?metricLabels[category.value]:options.find(g=>g.id===game.value)?.title||"game")+"…";rows.innerHTML="";
   try{
    let data;
    if(global)data=await apiRequest("/portal/leaderboard?category="+encodeURIComponent(category.value));
    else data=await apiRequest("/portal/games/"+encodeURIComponent(game.value)+"/leaderboard");
    const entries=Array.isArray(data.entries)?data.entries:[];
    warning.textContent=global
     ? data.verified===false?"F1 race totals are reported by the simulator and are not independently verified. Only players who enable public leaderboard sharing are listed.":"Only players who enable public leaderboard sharing are listed. These platform totals are calculated and stored by the server."
     :"Game personal-best scores are submitted by game clients and have not been independently validated by the server. Only players who enable public leaderboard sharing are listed.";
    const playerRank=data.currentPlayerRank?'<div class="portal-muted portal-leaderboard-self">Your current position: #'+esc(data.currentPlayerRank)+'</div>':"";
    if(!entries.length){status.textContent="No opted-in players have a recorded score for this category yet.";return;}
    status.textContent=entries.length+" opt-in player"+(entries.length===1?"":"s")+(global&&data.totalPlayers>entries.length?" · top "+entries.length+" shown":"")+(data.verified===false?" · not verified":"");
    if(global){
     const valueLabel=metricLabels[category.value];
     rows.innerHTML=playerRank+'<div class="portal-leaderboard-table-wrap"><table class="portal-leaderboard-table"><thead><tr><th>Rank</th><th>Player</th><th>Level</th><th>'+esc(valueLabel)+'</th><th>Total XP</th></tr></thead><tbody>'+entries.map(item=>'<tr><td>#'+esc(item.rank)+'</td><td><span class="portal-leaderboard-player">'+AVATAR_EMOJI[Math.max(0,Math.min(13,Number(item.avatar)||0))]+' '+esc(item.username)+'</span></td><td>'+esc(item.level)+'</td><td>'+esc((category.value==="f1BestLap"||category.value==="f1BestRace")?formatF1Lap(item.value):Number(item.value).toLocaleString())+'</td><td>'+esc(Number(item.xp).toLocaleString())+'</td></tr>').join("")+'</tbody></table></div>';
    }else{
     rows.innerHTML='<div class="portal-leaderboard-table-wrap"><table class="portal-leaderboard-table"><thead><tr><th>Rank</th><th>Player</th><th>Level</th><th>Best score</th><th>Sessions</th></tr></thead><tbody>'+entries.map(item=>'<tr><td>#'+esc(item.rank)+'</td><td><span class="portal-leaderboard-player">'+AVATAR_EMOJI[Math.max(0,Math.min(13,Number(item.avatar)||0))]+' '+esc(item.username)+'</span></td><td>'+esc(item.level)+'</td><td>'+esc(Number(item.bestScore).toLocaleString())+'</td><td>'+esc(item.sessions)+'</td></tr>').join("")+'</tbody></table></div>';
    }
   }catch(error){status.textContent=error.message||"Leaderboards are unavailable right now.";}
  }
  category.addEventListener("change",load);game.addEventListener("change",load);await load();
 }
 function renderAchievements(){
  const host=$p("portalAchievementsContent");if(!host)return;
  if(!accountData){
   host.innerHTML='<div class="portal-section-panel"><h2>Sign in to track achievements</h2><p>Your unlocked milestones are saved to your player account.</p><button class="portal-primary" id="achievementSignIn" type="button">SIGN IN / CREATE PROFILE</button></div>';
   $p("achievementSignIn").addEventListener("click",()=>showAccountPrompt("login"));return;
  }
  const earned=Array.isArray(accountData.achievements)?accountData.achievements:[];
  const earnedIds=new Set(earned.map(item=>item.id));
  const stats=accountData.stats||{},f1=accountData.f1Stats||{};
  const milestones=[
   {id:"first-game",title:"Welcome to Home",description:"Complete your first game session.",current:stats.gamesPlayed||0,target:1,tier:"bronze"},
   {id:"play-25",title:"Play Regular",description:"Complete 25 game sessions across Home.",current:stats.gamesPlayed||0,target:25,tier:"silver"},
   {id:"play-100",title:"Home Champion",description:"Complete 100 game sessions across Home.",current:stats.gamesPlayed||0,target:100,tier:"gold"},
   {id:"f1-first-race",title:"First Grand Prix",description:"Complete your first F1 Simulator race.",current:f1.races||0,target:1,tier:"bronze"},
   {id:"f1-first-win",title:"First Victory",description:"Win your first F1 Simulator race.",current:f1.wins||0,target:1,tier:"silver"},
   {id:"f1-ten-podiums",title:"Podium Regular",description:"Achieve ten F1 Simulator podiums.",current:f1.podiums||0,target:10,tier:"gold"}
  ];
  const locked=milestones.filter(item=>!earnedIds.has(item.id));
  const unlockedCards=earned.map(item=>{
   const tier=String(item.tier||"bronze").toLowerCase(),when=item.unlockedAt?new Date(item.unlockedAt).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}):"Unlocked";
   return '<article class="portal-achievement-card earned"><div class="portal-achievement-icon">✦</div><div class="portal-achievement-copy"><span class="portal-achievement-tier '+esc(tier)+'">'+esc(tier)+'</span><h3>'+esc(item.title||"Achievement")+'</h3><p>'+esc(item.description||"A platform achievement.")+'</p><small>'+esc(when)+'</small></div><span class="portal-achievement-state">UNLOCKED</span></article>';
  }).join("");
  const lockedCards=locked.map(item=>{
   const progress=Math.min(item.target,Math.max(0,Number(item.current)||0)),percent=Math.round(progress/item.target*100);
   return '<article class="portal-achievement-card locked"><div class="portal-achievement-icon">🔒</div><div class="portal-achievement-copy"><span class="portal-achievement-tier '+esc(item.tier)+'">'+esc(item.tier)+'</span><h3>'+esc(item.title)+'</h3><p>'+esc(item.description)+'</p><div class="portal-challenge-progress-label"><span>'+progress+' / '+item.target+'</span><b>'+percent+'%</b></div><div class="portal-xp-track"><span style="width:'+percent+'%"></span></div></div><span class="portal-achievement-state">LOCKED</span></article>';
  }).join("");
  host.innerHTML='<section class="portal-achievement-summary"><div><div class="portal-eyebrow">YOUR COLLECTION</div><strong>'+earned.length+' unlocked achievements</strong><small>Progress is shared across the Home platform and connected games.</small></div><div><b>'+earned.length+'</b><span>UNLOCKED</span></div></section>'+
   '<section class="portal-section-panel"><div class="portal-shop-section-head"><div><div class="portal-eyebrow">YOUR TROPHIES</div><h2>Unlocked</h2></div><span>'+earned.length+' achievements</span></div>'+(unlockedCards?'<div class="portal-achievement-grid">'+unlockedCards+'</div>':'<p class="portal-muted">Complete a game or racing milestone to unlock your first achievement.</p>')+'</section>'+
   '<section class="portal-section-panel"><div class="portal-shop-section-head"><div><div class="portal-eyebrow">NEXT TARGETS</div><h2>Still to unlock</h2></div><span>'+locked.length+' milestones</span></div>'+(lockedCards?'<div class="portal-achievement-grid">'+lockedCards+'</div>':'<p class="portal-muted">You have completed all currently listed milestones.</p>')+'</section>';
 }
 async function renderChallenges(){
   const host=$p("portalChallengesContent");if(!host)return;
   if(!accountData){
    host.innerHTML='<div class="portal-section-panel"><h2>Sign in to track challenges</h2><p>Your daily and weekly challenge progress is connected to your player account.</p><button class="portal-primary" id="challengeSignIn" type="button">SIGN IN / CREATE PROFILE</button></div>';
    $p("challengeSignIn").addEventListener("click",()=>showAccountPrompt("login"));return;
   }
   host.innerHTML='<div class="portal-section-panel"><p class="portal-muted">Loading challenges…</p></div>';
   try{
    const data=await apiRequest("/account/challenges");
    const cards=(items)=>items.map(challenge=>{
     const progress=Math.max(0,Math.min(challenge.target,challenge.progress||0)),percent=Math.round(progress/challenge.target*100);
     const action=challenge.claimed?'<button class="portal-secondary" disabled>CLAIMED</button>':challenge.completed?'<button class="portal-primary" data-challenge-claim="'+esc(challenge.period)+'|'+esc(challenge.id)+'">CLAIM REWARD</button>':'<button class="portal-secondary" disabled>IN PROGRESS</button>';
     return '<article class="portal-challenge-card '+(challenge.claimed?"claimed":challenge.completed?"completed":"")+'"><div class="portal-challenge-copy"><div class="portal-challenge-type">'+(challenge.period==="daily"?"DAILY CHALLENGE":"WEEKLY CHALLENGE")+'</div><h3>'+esc(challenge.title)+'</h3><p>'+esc(challenge.description)+'</p><div class="portal-challenge-progress-label"><span>'+progress+' / '+challenge.target+'</span><b>'+percent+'%</b></div><div class="portal-xp-track"><span style="width:'+percent+'%"></span></div><small>Reward: '+challenge.xp+' XP · '+challenge.coins+' Home Coins</small></div><div class="portal-challenge-action">'+action+'</div></article>';
    }).join("");
    const dailyDone=data.daily.filter(item=>item.claimed).length,weeklyDone=data.weekly.filter(item=>item.claimed).length;
    host.innerHTML='<section class="portal-challenge-summary"><div><div class="portal-eyebrow">YOUR PROGRESS</div><strong>Home challenges</strong><small>Daily goals use the server UTC date · weekly goals reset Monday</small></div><div class="portal-challenge-summary-counts"><span>'+dailyDone+' / '+data.daily.length+' daily claimed</span><span>'+weeklyDone+' / '+data.weekly.length+' weekly claimed</span></div></section>'+
     '<section class="portal-section-panel"><div class="portal-shop-section-head"><div><div class="portal-eyebrow">RESET EACH DAY</div><h2>Daily challenges</h2></div><span>'+data.day+'</span></div><div class="portal-challenge-grid">'+cards(data.daily)+'</div></section>'+
     '<section class="portal-section-panel"><div class="portal-shop-section-head"><div><div class="portal-eyebrow">RESET EACH WEEK</div><h2>Weekly challenges</h2></div><span>Week of '+data.week+'</span></div><div class="portal-challenge-grid">'+cards(data.weekly)+'</div></section>';
    host.querySelectorAll("[data-challenge-claim]").forEach(button=>button.addEventListener("click",()=>{
     const [period,id]=button.dataset.challengeClaim.split("|");claimChallenge(period,id,button);
    }));
   }catch(error){
    host.innerHTML='<div class="portal-section-panel"><h2>Challenges unavailable</h2><p>'+esc(error.message||"Could not load your challenges.")+'</p><button class="portal-secondary" id="challengeRetry" type="button">TRY AGAIN</button></div>';
    $p("challengeRetry")?.addEventListener("click",renderChallenges);
   }
  }
  async function claimChallenge(period,challengeId,button){
   if(button)button.disabled=true;
   try{
    const result=await apiRequest("/account/challenges/claim",{method:"POST",body:{period,challengeId}});
    const latest=await apiRequest("/account/me");accountData={...latest,token:accountToken};
    updateUsernameDisplay();toast("Challenge reward: +"+result.xpEarned+" XP · +"+result.coinEarned+" Home Coins.");renderChallenges();renderDashboard();
   }catch(error){if(button)button.disabled=false;toast(error.message||"Could not claim challenge reward.");}
  }
  async function renderShop(){
   const host=$p("portalShopContent");if(!host)return;
   if(!accountData){
    host.innerHTML='<div class="portal-section-panel"><h2>Sign in to visit the shop</h2><p>Your Home Coins and purchased items are saved to your player account.</p><button class="portal-primary" id="shopSignIn" type="button">SIGN IN / CREATE PROFILE</button></div>';
    $p("shopSignIn").addEventListener("click",()=>showAccountPrompt("login"));return;
   }
   host.innerHTML='<div class="portal-section-panel"><p class="portal-muted">Loading your shop…</p></div>';
   try{
    const data=await apiRequest("/account/shop");
    accountData.profile={...accountData.profile,coins:data.balance};
    const tierCards=data.tiers.map(tier=>'<article class="portal-shop-tier '+(tier.unlocked?"unlocked":"locked")+'"><div class="portal-shop-tier-top"><b>'+esc(tier.name)+' tier</b><span>'+(tier.unlocked?"UNLOCKED":"LEVEL "+esc(tier.minLevel))+'</span></div><p>'+esc(tier.description)+'</p><small>'+(tier.unlocked?"Available in the shop":"Reach level "+esc(tier.minLevel)+" to unlock")+'</small></article>').join("");
    const cards=data.items.map(item=>{
     const isEquipped=data.equippedItems?.[item.slot]===item.id;
     let action="";
     if(item.owned)action='<button type="button" class="portal-secondary" data-shop-equip="'+esc(item.id)+'" data-equipped="'+(isEquipped?"1":"0")+'">'+(isEquipped?"UNEQUIP":"EQUIP")+'</button>';
     else if(!item.unlocked)action='<button type="button" class="portal-secondary" disabled>LEVEL '+esc(item.level)+' REQUIRED</button>';
     else if(Number(data.balance)<Number(item.price))action='<button type="button" class="portal-secondary" disabled>NEED '+(Number(item.price)-Number(data.balance)).toLocaleString()+' MORE</button>';
     else action='<button type="button" class="portal-primary" data-shop-buy="'+esc(item.id)+'">BUY · '+Number(item.price).toLocaleString()+'</button>';
     return '<article class="portal-shop-item '+(!item.unlocked?"locked":"")+'"><div class="portal-shop-item-icon" aria-hidden="true">'+esc(item.icon)+'</div><div class="portal-shop-item-copy"><div class="portal-shop-item-meta">'+esc(item.tierName)+' · '+esc(item.category)+'</div><h3>'+esc(item.name)+'</h3><p>'+esc(item.description)+'</p><small>Level '+esc(item.level)+' · '+Number(item.price).toLocaleString()+' Home Coins</small></div><div class="portal-shop-item-action">'+(item.owned?'<span class="portal-shop-owned">OWNED</span>':"")+action+'</div></article>';
    }).join("");
    const owned=data.items.filter(item=>item.owned);
    const transactions=(accountData.currency?.transactions||[]).slice(0,6);
    host.innerHTML='<section class="portal-shop-wallet"><div><div class="portal-eyebrow">YOUR BALANCE</div><strong>◈ '+Number(data.balance).toLocaleString()+'</strong><small>Home Coins · earned through gameplay</small></div><div class="portal-shop-wallet-actions"><span>LEVEL '+esc(data.level)+'</span><button type="button" class="portal-secondary" id="shopRefresh">REFRESH</button></div></section>'+
     '<section class="portal-section-panel portal-shop-intro"><div><div class="portal-eyebrow">PROGRESSION</div><h2>Unlock higher collections</h2><p>Player levels unlock new shop tiers. Home Coins are used to buy cosmetics. Currency cannot be used to buy XP or levels.</p></div><div class="portal-shop-tier-grid">'+tierCards+'</div></section>'+
     '<section class="portal-section-panel"><div class="portal-shop-section-head"><div><div class="portal-eyebrow">THE COLLECTION</div><h2>Available items</h2></div><span>'+owned.length+' owned · '+data.items.length+' items</span></div><div class="portal-shop-item-grid">'+cards+'</div></section>'+
     '<section class="portal-section-panel portal-shop-owned-panel"><div class="portal-shop-section-head"><div><div class="portal-eyebrow">YOUR INVENTORY</div><h2>Owned and equipped</h2></div><span>'+owned.length+' items</span></div>'+(owned.length?'<div class="portal-shop-inventory-list">'+owned.map(item=>'<div><span>'+esc(item.icon)+'</span><b>'+esc(item.name)+'</b><small>'+(data.equippedItems?.[item.slot]===item.id?"Equipped":"In inventory")+'</small></div>').join("")+'</div>':'<p class="portal-muted">Items you purchase will appear here. Equip them to customise your player profile.</p>')+'</section>'+
     '<section class="portal-section-panel"><div class="portal-eyebrow">RECENT ACTIVITY</div><h2>Coin history</h2>'+(transactions.length?'<div class="portal-shop-transactions">'+transactions.map(tx=>'<div><span>'+esc(tx.reason||"Account activity")+'</span><b class="'+(tx.type==="earn"?"earned":"spent")+'">'+(tx.type==="earn"?"+":"−")+Number(tx.amount||0).toLocaleString()+'</b></div>').join("")+'</div>':'<p class="portal-muted">Your earning and purchase history will appear here.</p>')+'</section>';
    $p("shopRefresh").addEventListener("click",renderShop);
    host.querySelectorAll("[data-shop-buy]").forEach(button=>button.addEventListener("click",()=>purchaseShopItem(button.dataset.shopBuy,button)));
    host.querySelectorAll("[data-shop-equip]").forEach(button=>button.addEventListener("click",()=>equipShopItem(button.dataset.shopEquip,button.dataset.equipped!=="1")));
   }catch(error){
    host.innerHTML='<div class="portal-section-panel"><h2>Shop unavailable</h2><p>'+esc(error.message||"Could not load the shop.")+'</p><button class="portal-secondary" id="shopRetry" type="button">TRY AGAIN</button></div>';
    $p("shopRetry")?.addEventListener("click",renderShop);
   }
  }
  async function purchaseShopItem(itemId,button){
   if(!accountData)return;
   if(button)button.disabled=true;
   try{
    const result=await apiRequest("/account/shop/purchase",{method:"POST",body:{itemId}});
    const latest=await apiRequest("/account/me");accountData={...latest,token:accountToken};
    updateUsernameDisplay();toast("Purchased "+result.item.name+". Added to your inventory.");renderShop();
   }catch(error){if(button)button.disabled=false;toast(error.message||"Purchase failed.");}
  }
  async function equipShopItem(itemId,equip){
   try{
    const result=await apiRequest("/account/inventory/equip",{method:"POST",body:{itemId,equip}});
    const latest=await apiRequest("/account/me");accountData={...latest,token:accountToken};
    updateUsernameDisplay();toast(equip?"Item equipped.":"Item unequipped.");renderShop();
   }catch(error){toast(error.message||"Could not update your inventory.");}
  }
  function renderProfile(){
  const host=$p("portalProfileContent");
  if(!accountData){host.innerHTML='<div class="portal-section-panel"><h2>Sign in to your player profile</h2><p>Your username, XP, trophies, favourites and statistics are saved to your account when persistent storage is connected.</p><button class="portal-primary" id="profileSignIn">SIGN IN / CREATE PROFILE</button></div>';$p("profileSignIn").addEventListener("click",()=>showAccountPrompt("login"));return;}
  const profile=accountData.profile||{},stats=accountData.stats||{},skin=Number(profile.avatar??profile.skin)||0,avatar=AVATAR_EMOJI[Math.max(0,Math.min(13,skin))],equipped=accountData.equippedCosmetics||{};
  const played=Number(stats.gamesPlayed)||Object.values(stats.games||{}).reduce((sum,item)=>sum+(Number(item.played)||0),0),favorites=(profile.favoriteGames||[]).map(getGame).filter(Boolean),unlocked=accountData.achievements||[],unlockedIds=new Set(unlocked.map(item=>item.id));
  const trophyDefs=games.filter(game=>game.id).flatMap(game=>[{id:"first-"+game.id,title:"First Session",game:game.title,tier:"bronze",target:"1 session"},{id:"regular-"+game.id,title:"Regular Player",game:game.title,tier:"silver",target:"10 sessions"},{id:"dedicated-"+game.id,title:"Dedicated Player",game:game.title,tier:"gold",target:"50 sessions"},{id:"record-"+game.id,title:"Personal Best",game:game.title,tier:"silver",target:"Set a new best score"}]);
  const trophies=[...unlocked.map(item=>({...item,unlocked:true})),...trophyDefs.filter(item=>!unlockedIds.has(item.id)).map(item=>({...item,unlocked:false}))];
  const career=accountData.career||{},careerCards=games.filter(game=>game.id).map(game=>{
   const progress=careerProgressFor(game,career[game.id],stats.games?.[game.id]);
   return '<button type="button" class="portal-career-card" data-career-open="'+esc(game.id)+'"><span class="portal-career-meta">'+esc(game.genre)+'</span><strong>'+esc(game.title)+'</strong><span class="portal-career-rank">'+esc(progress.rank)+' · Rank '+progress.chapter+'/6</span><span class="portal-xp-track"><span style="width:'+progress.percent+'%"></span></span><small>'+(progress.complete?"CAREER COMPLETE":esc(progress.sessions+' / '+progress.nextGoal+' sessions'))+'</small></button>';
  }).join("");
  host.innerHTML='<div class="portal-profile-layout"><div class="portal-profile-hero '+(equipped.banner?"has-shop-banner":"")+'">'+(equipped.banner?'<div class="portal-profile-banner"><span>'+esc(equipped.banner.icon)+'</span>'+esc(equipped.banner.name)+'</div>':"")+'<div class="portal-avatar '+(equipped.frame?"has-shop-frame":"")+'">'+avatar+'</div>'+(equipped.badge?'<span class="portal-equipped-badge">'+esc(equipped.badge.icon)+'</span>':"")+'<div class="portal-eyebrow">PLAYER PROFILE</div><h2 class="'+(equipped.nameplate?"has-shop-nameplate":"")+'">'+esc(profile.username||username)+'</h2><div class="portal-level-pill">LEVEL '+esc(profile.level||1)+' · '+esc(profile.xp||0)+' XP</div><div class="portal-xp-track"><span style="width:'+Math.max(0,Math.min(100,Number(profile.levelProgress)||0))+'%"></span></div><small class="portal-muted">'+esc(profile.xpIntoLevel||0)+' / '+esc(profile.xpForNextLevel||100)+' XP to next level</small><form id="portalEditProfile" class="portal-profile-form"><div class="portal-field"><label for="portalEditUsername">Username</label><input id="portalEditUsername" maxlength="20" minlength="3" pattern="[A-Za-z0-9_]{3,20}" value="'+esc(profile.username||username)+'" required></div><div class="portal-field"><label for="portalEditAvatar">Avatar</label><select id="portalEditAvatar" class="portal-control">'+AVATAR_EMOJI.map((emoji,i)=>'<option value="'+i+'" '+(i===skin?"selected":"")+'>'+emoji+' Avatar '+(i+1)+'</option>').join("")+'</select></div><div class="portal-field portal-privacy-toggle"><label for="portalLeaderboardOptIn"><input id="portalLeaderboardOptIn" type="checkbox" '+(profile.leaderboardOptIn?"checked":"")+' /> Show my username, avatar and best scores on public leaderboards</label><small>Off by default. You can change this any time.</small></div><button class="portal-primary" type="submit">SAVE PROFILE</button><div class="portal-status" id="portalEditStatus"></div></form><button class="portal-secondary portal-danger" id="portalSignOut" type="button">SIGN OUT</button></div>'+
   '<div><div class="portal-stat-grid"><div class="portal-stat-tile"><small>Total XP</small><strong>'+esc(profile.xp||0)+'</strong></div><div class="portal-stat-tile"><small>Home Coins</small><strong>◈ '+Number(profile.coins||0).toLocaleString()+'</strong></div><div class="portal-stat-tile"><small>Games played</small><strong>'+esc(played)+'</strong></div><div class="portal-stat-tile"><small>Play time</small><strong>'+esc(formatDuration(stats.timePlayedSeconds||0))+'</strong></div><div class="portal-stat-tile"><small>Trophies</small><strong>'+unlocked.length+'</strong></div><div class="portal-stat-tile"><small>Hockey wins</small><strong>'+esc(stats.wins||0)+'</strong></div><div class="portal-stat-tile"><small>F1 wins</small><strong>'+esc(accountData.f1Stats?.wins||0)+'</strong></div><div class="portal-stat-tile"><small>F1 podiums</small><strong>'+esc(accountData.f1Stats?.podiums||0)+'</strong></div><div class="portal-stat-tile"><small>F1 points</small><strong>'+esc(accountData.f1Stats?.points||0)+'</strong></div><div class="portal-stat-tile"><small>Win rate</small><strong>'+esc(stats.winRate||0)+'%</strong></div></div>'+
   '<div class="portal-section-panel" style="margin-top:14px"><div class="portal-eyebrow">FAVOURITE GAMES</div><div class="portal-chip-list">'+(favorites.length?favorites.map(game=>'<button type="button" class="portal-secondary" data-favorite-open="'+esc(game.id)+'">'+esc(game.title)+'</button>').join(""):'<span class="portal-muted">No favourites yet. Open a game and press Favorite.</span>')+'</div></div>'+
   '<div class="portal-section-panel" style="margin-top:14px"><div class="portal-eyebrow">CAREER PROGRESS</div><h2>Game careers</h2>'+'<div class="portal-career-grid">'+careerCards+'</div>'+'</div></div></div>'+
   '<div class="portal-section-panel" style="margin-top:15px"><div class="portal-eyebrow">TROPHY CABINET</div><h2>'+unlocked.length+' trophies unlocked</h2><div class="portal-trophy-grid">'+trophies.map(item=>'<div class="portal-trophy-card '+(item.unlocked?"unlocked":"locked")+'"><span>'+({bronze:"🥉",silver:"🥈",gold:"🥇"}[item.tier]||"🏆")+'</span><b>'+esc(item.title)+'</b><small>'+esc(item.game||item.description||"Home")+'</small><em>'+(item.unlocked?"UNLOCKED":esc(item.target||"LOCKED"))+'</em></div>').join("")+'</div></div>';
  const history=Object.entries(stats.games||{}).map(([id,r])=>({game:getGame(id),record:r||{}})).filter(x=>x.game&&Number(x.record.lastPlayedAt)>0).sort((a,b)=>Number(b.record.lastPlayedAt)-Number(a.record.lastPlayedAt)).slice(0,8);
  host.insertAdjacentHTML("beforeend",'<div class="portal-section-panel" style="margin-top:14px"><div class="portal-eyebrow">RECENT HISTORY</div><h2>Recently played</h2>'+(history.length?'<div class="portal-history-list">'+history.map(x=>'<button type="button" data-history-open="'+esc(x.game.id)+'"><span><b>'+esc(x.game.title)+'</b><small>'+esc(new Date(x.record.lastPlayedAt).toLocaleString())+'</small></span><em>'+esc(x.record.played||0)+' sessions · '+esc(formatDuration(x.record.seconds||0))+'</em></button>').join("")+'</div>':'<p class="portal-muted">Completed game sessions will appear here.</p>')+'</div><div class="portal-section-panel" style="margin-top:14px"><div class="portal-eyebrow">CLOUD SAVES</div><h2>Manage your supported backups</h2><p class="portal-muted">View, download and restore saves for games with a Home save bridge.</p><button type="button" class="portal-secondary" id="portalCloudSaveRefresh">LOAD CLOUD SAVES</button><div id="portalCloudSaveManager"></div></div>');
  $p("portalCloudSaveRefresh").addEventListener("click",renderCloudSaveManager);
  host.querySelectorAll("[data-history-open]").forEach(b=>b.addEventListener("click",()=>{const g=getGame(b.dataset.historyOpen);if(g)openGameDetail(g);}));
  $p("portalEditProfile").addEventListener("submit",async event=>{event.preventDefault();const status=$p("portalEditStatus");status.textContent="Saving…";status.className="portal-status";try{const result=await apiRequest("/account/profile",{method:"POST",body:{username:$p("portalEditUsername").value,avatar:Number($p("portalEditAvatar").value),leaderboardOptIn:$p("portalLeaderboardOptIn").checked}});accountData={...accountData,...result};username=result.profile.username;updateUsernameDisplay();renderProfile();toast("Profile saved.");}catch(error){status.textContent=error.message||"Could not save profile.";status.className="portal-status error";}});
  $p("portalSignOut").addEventListener("click",async()=>{try{await apiRequest("/account/logout",{method:"POST",body:{}});}catch(error){}accountToken="";accountData=null;try{sessionStorage.removeItem("homeAccountToken");sessionStorage.removeItem("playspaceAccountToken");}catch(error){}username="Guest";updateUsernameDisplay();renderProfile();showAccountPrompt("login");});
  host.querySelectorAll("[data-favorite-open]").forEach(button=>button.addEventListener("click",()=>{const game=getGame(button.dataset.favoriteOpen);if(game)openGameDetail(game);}));
  host.querySelectorAll("[data-career-open]").forEach(button=>button.addEventListener("click",()=>{const game=getGame(button.dataset.careerOpen);if(game)openGameDetail(game);}));
 }
 let friendsData={friends:[],incoming:[],outgoing:[]};
 async function loadFriends(){if(!accountToken)return null;const data=await apiRequest("/account/friends");friendsData=data;return data;}
 async function renderFriends(){
  const host=$p("portalFriendsContent");
  if(!accountData){host.innerHTML='<div class="portal-section-panel"><h2>Sign in to use friends</h2><p>Friend requests and your list are connected to your player account.</p><button class="portal-primary" id="friendsSignIn">SIGN IN</button></div>';$p("friendsSignIn").addEventListener("click",()=>showAccountPrompt("login"));return;}
  host.innerHTML='<div class="portal-section-panel"><h2>Add a friend</h2><p>Send a request using their exact username. Requests must be accepted before a player appears in your friends list.</p><form class="portal-friend-add" id="portalFriendAdd"><input id="portalFriendUsername" class="portal-control" placeholder="Username" minlength="3" maxlength="20" required><button class="portal-primary" type="submit">SEND REQUEST</button></form><div class="portal-status" id="portalFriendStatus"></div></div><div class="portal-friend-columns"><section class="portal-section-panel"><div class="portal-eyebrow">INCOMING REQUESTS</div><div id="portalIncomingFriends">Loading…</div></section><section class="portal-section-panel"><div class="portal-eyebrow">YOUR FRIENDS</div><div id="portalFriendsList">Loading…</div></section></div>';
  try{
   const data=await loadFriends(),incoming=$p("portalIncomingFriends"),list=$p("portalFriendsList");
   incoming.innerHTML=data.incoming.length?data.incoming.map(friend=>'<div class="portal-friend-row"><span class="portal-avatar">'+AVATAR_EMOJI[friend.avatar||0]+'</span><div><b>'+esc(friend.username)+'</b><small>Level '+esc(friend.level)+'</small></div><button class="portal-secondary" data-friend-accept="'+esc(friend.username)+'">ACCEPT</button><button class="portal-secondary portal-danger" data-friend-decline="'+esc(friend.username)+'">DECLINE</button></div>').join(""):'<p class="portal-muted">No incoming requests.</p>';
   list.innerHTML=data.friends.length?data.friends.map(friend=>'<div class="portal-friend-row"><span class="portal-avatar">'+AVATAR_EMOJI[friend.avatar||0]+'</span><div><b>'+esc(friend.username)+'</b><small>Level '+esc(friend.level)+'</small></div><button class="portal-secondary" data-friend-remove="'+esc(friend.username)+'">REMOVE</button><button class="portal-secondary portal-danger" data-friend-block="'+esc(friend.username)+'">BLOCK</button></div>').join(""):'<p class="portal-muted">No friends yet. Add a player by username.</p>';
   host.querySelectorAll("[data-friend-accept]").forEach(button=>button.addEventListener("click",()=>respondFriend(button.dataset.friendAccept,true)));
   host.querySelectorAll("[data-friend-decline]").forEach(button=>button.addEventListener("click",()=>respondFriend(button.dataset.friendDecline,false)));
   host.querySelectorAll("[data-friend-remove]").forEach(button=>button.addEventListener("click",()=>mutateFriend("/account/friends/remove",button.dataset.friendRemove)));
   host.querySelectorAll("[data-friend-block]").forEach(button=>button.addEventListener("click",()=>mutateFriend("/account/friends/block",button.dataset.friendBlock)));
  }catch(error){$p("portalIncomingFriends").textContent=error.message;$p("portalFriendsList").textContent="";}
  $p("portalFriendAdd").addEventListener("submit",async event=>{event.preventDefault();const status=$p("portalFriendStatus");status.textContent="Sending…";status.className="portal-status";try{await apiRequest("/account/friends/request",{method:"POST",body:{username:$p("portalFriendUsername").value}});$p("portalFriendUsername").value="";status.textContent="Friend request sent.";status.className="portal-status success";await renderFriends();}catch(error){status.textContent=error.message;status.className="portal-status error";}});
 }
 async function respondFriend(name,accept){try{await apiRequest("/account/friends/respond",{method:"POST",body:{username:name,accept}});await renderFriends();}catch(error){toast(error.message);}}
 async function mutateFriend(endpoint,name){try{await apiRequest(endpoint,{method:"POST",body:{username:name}});await renderFriends();}catch(error){toast(error.message);}}
 function formatDuration(value){
  const total=Math.max(0,Math.floor(Number(value)||0)),hours=Math.floor(total/3600),minutes=Math.floor((total%3600)/60);
  return hours?hours+"h "+minutes+"m":minutes+"m";
 }
 function toast(message){
  const el=$p("portalToast");el.textContent=message;el.classList.add("show");
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),3600);
 }

 const gameTitleByType={tennis:"Tennis Rally",hockey:"Hockey",reaction:"Reaction Game",click:"Click Test",breaker:"Neon Breaker",skydash:"Flappy Bird",snake:"Neon Snake",defender:"Space Defender",runner:"Neon Runner",memory:"Memory Match",vehicle:"Tank Arena"};
 async function startTrackedGame(title){
  const gameId=gameIdByTitle[String(title||"")];if(!accountToken||!gameId)return null;
  if(Object.keys(activeGameSessions).length||currentTrackedGameId)return null;
  currentTrackedGameId=gameId;activeGameScores[gameId]=0;
  try{const started=await apiRequest("/account/game/start",{method:"POST",body:{gameId}});activeGameSessions[gameId]=started.sessionId;return started;}
  catch(error){currentTrackedGameId="";delete activeGameScores[gameId];console.warn("Could not start account game session:",error.message);return null;}
 }
 function reportTrackedGameScore(gameId,score){
  const id=String(gameId||""),value=Number(score);
  if(!id||id!==currentTrackedGameId||!Number.isFinite(value))return false;
  const safe=Math.max(0,Math.min(100000000,Math.floor(value)));
  activeGameScores[id]=Math.max(Number(activeGameScores[id])||0,safe);
  return true;
 }
 async function finishTrackedGame(){
  const gameId=Object.keys(activeGameSessions)[0];if(!gameId||!accountToken)return null;
  const sessionId=activeGameSessions[gameId],score=Number(activeGameScores[gameId])||0;
  try{
   const frame=document.getElementById("standaloneGameFrame");
   await (frame?.contentWindow?.HomeGameBridge||frame?.contentWindow?.PlaySpaceGameBridge)?.sync?.();
  }catch(error){}
  delete activeGameSessions[gameId];currentTrackedGameId="";delete activeGameScores[gameId];
  try{
   const result=await apiRequest("/account/game/complete",{method:"POST",body:{sessionId,score}});
   const latest=await apiRequest("/account/me");accountData={...latest,token:accountToken};updateUsernameDisplay();
   if(document.querySelector("#portalProfileView.active"))renderProfile();
   loadWeeklyHighlights().catch(()=>{});
   toast("+"+result.xpEarned+" XP · "+(result.achievements?.length||0)+" new trophies");
   return result;
  }catch(error){
   // A short or interrupted game must not leave the server-side account session locked.
   try{await apiRequest("/account/game/cancel",{method:"POST",body:{sessionId}});}catch(cancelError){}
   console.warn("Could not save game session:",error.message);return null;
  }
 }
 const homeAccountApi={
  isSignedIn:()=>!!accountToken,
  getProfile:()=>accountData?.profile||null,
  reportScore:(gameId,score)=>reportTrackedGameScore(gameId,score),
  request:(endpoint,options)=>apiRequest(endpoint,options),
  save:(gameId,save)=>apiRequest("/account/saves/"+encodeURIComponent(gameId),{method:"POST",body:{save}}),
  load:(gameId)=>apiRequest("/account/saves/"+encodeURIComponent(gameId)),
  startGame:startTrackedGame,
  completeGame:finishTrackedGame
 };
 window.HomeAccount=homeAccountApi;
 window.PlaySpaceAccount=homeAccountApi; // Backward compatibility for already-open game frames.
 const originalPortalOpenGame=window.openGame;
 if(typeof originalPortalOpenGame==="function"){
  window.openGame=async function(type){
   const title=gameTitleByType[String(type)]||String(type||"Game");
   setCurrentGame(title);startTrackedGame(title);
   return originalPortalOpenGame.apply(this,arguments);
  };
 }
 const originalPortalOpenStandaloneGame=window.openStandaloneGame;
 if(typeof originalPortalOpenStandaloneGame==="function"){
  window.openStandaloneGame=function(file,title){
   const gameTitle=String(title||"Game");
   const gameId=gameIdByTitle[gameTitle]||"";
   const frame=document.getElementById("standaloneGameFrame");
   if(frame&&gameId){
    frame.addEventListener("load",()=>{
     try{
      const doc=frame.contentDocument;
      if(!doc?.head||doc.querySelector("[data-home-bridge],[data-playspace-bridge]"))return;
      const bridge=document.createElement("script");
      bridge.src=new URL("./home-game-bridge.js",window.location.href).href;
      bridge.dataset.homeBridge="1";
      bridge.dataset.gameId=gameId;
      doc.head.appendChild(bridge);
     }catch(error){console.warn("Could not attach cloud saves to "+gameTitle,error);}
    });
   }
   setCurrentGame(gameTitle);startTrackedGame(gameTitle);
   return originalPortalOpenStandaloneGame.apply(this,arguments);
  };
 }
 const originalPortalOpenExternal=window.openExternal;
 if(typeof originalPortalOpenExternal==="function"){
  window.openExternal=function(){
   const targetUrl=String(arguments[0]||"");
   const isF1Game=targetUrl.replace(/\/+$/,"")==="https://googledrive-home.github.io/F1";
   const externalGame=selectedGame?.external?selectedGame:(isF1Game?{title:"F1 Simulator"}:null);
   const opened=originalPortalOpenExternal.apply(this,arguments);
   if(externalGame){
    pendingExternalGame=externalGame;
    setCurrentGame(externalGame.title);
    clearTimeout(externalLaunchTimer);
    externalLaunchTimer=setTimeout(()=>{
     pendingExternalGame=null;
     if(!externalGamePending)setCurrentGame("");
    },30000);
   }
   return opened;
  };
 }
 const originalPortalCloseGame=window.closeGame;
 if(typeof originalPortalCloseGame==="function"){
  window.closeGame=async function(){
   try{return await originalPortalCloseGame.apply(this,arguments);}
   finally{await finishTrackedGame();setCurrentGame("");}
  };
 }
 const originalPortalCloseStandaloneGame=window.closeStandaloneGame;
 if(typeof originalPortalCloseStandaloneGame==="function"){
  window.closeStandaloneGame=async function(){
   await finishTrackedGame();
   const result=originalPortalCloseStandaloneGame.apply(this,arguments);
   setCurrentGame("");
   return result;
  };
 }
 const originalEnterGameFS=window.enterGameFS;
 if(typeof originalEnterGameFS==="function"){
  window.enterGameFS=async function(){
   if(!portalSettings.openGameFullscreen)return;
   return originalEnterGameFS.apply(this,arguments);
  };
 }
 /* Settings: 12 visual themes plus detailed audio, layout and motion preferences. */
 const themeDefs=[
  ["playstation","PlayStation","#3d77ff","#75baff","#091b4a"],
  ["xbox","Xbox","#21bb63","#8bea9b","#103d28"],
  ["steam","Steam","#4c9de8","#7dceff","#193f65"],
  ["neon","Neon arcade","#ed4dcc","#4ce9ff","#5b286e"],
  ["aurora","Aurora","#8d7bff","#58e0be","#24384d"],
  ["sunset","Sunset","#ff8b65","#ffcf78","#713c50"],
  ["retro","Retro amber","#e8b84b","#94cf70","#59431f"],
  ["light","Light","#5b68dc","#3088bd","#d9e7ff"],
  ["forest","Forest","#65b77a","#b0dc83","#254c36"],
  ["crimson","Crimson","#e24d69","#f69b81","#632941"],
  ["ocean","Ocean","#25a5b7","#7be1d0","#153e54"],
  ["graphite","Graphite","#a0a9ba","#d2d9e1","#3a414d"]
 ];
 const settingDefaults={theme:"playstation",columns:4,cardSize:"normal",motion:true,reduceMotion:false,highContrast:false,textSize:"normal",backgroundGlow:true,hoverEffects:true,sound:true,soundVolume:70,musicEnabled:true,musicVolume:48,autoMusic:false,sidebarExpanded:true,compactDetails:false,reduceTransparency:false,rememberSearch:true,openGameFullscreen:true,confirmExternal:true};
 let portalSettings={...settingDefaults};
 try{portalSettings={...portalSettings,...JSON.parse(localStorage.getItem("arcadePortalSettings")||"{}")};}catch(error){}
 function savePortalSettings(){try{localStorage.setItem("arcadePortalSettings",JSON.stringify(portalSettings));}catch(error){}}
 function applyPortalSettings(){
  document.body.dataset.portalTheme=themeDefs.some(t=>t[0]===portalSettings.theme)?portalSettings.theme:"playstation";
  document.documentElement.style.setProperty("--portal-columns",String(Math.max(2,Math.min(6,Number(portalSettings.columns)||4))));
  document.documentElement.style.setProperty("--portal-card-radius",portalSettings.cardSize==="square"?"8px":portalSettings.cardSize==="round"?"26px":"18px");
  portalShell.classList.toggle("collapsed",!portalSettings.sidebarExpanded);
  document.body.classList.toggle("portal-motion-off",!portalSettings.motion);
  document.body.classList.toggle("portal-glow-off",!portalSettings.backgroundGlow);
  document.body.classList.toggle("portal-compact",portalSettings.cardSize==="compact");
  document.body.classList.toggle("portal-hover-off",!portalSettings.hoverEffects);
  document.body.classList.toggle("portal-solid-panels",!!portalSettings.reduceTransparency);
  document.body.classList.toggle("portal-high-contrast",!!portalSettings.highContrast);
  document.body.classList.toggle("portal-reduced-motion",!!portalSettings.reduceMotion||!portalSettings.motion);
  document.body.dataset.portalTextSize=["small","normal","large","xlarge"].includes(portalSettings.textSize)?portalSettings.textSize:"normal";
  if(typeof siteSettings!=="undefined"){
   siteSettings.sfx=!!portalSettings.sound;
   siteSettings.sfxVolume=Math.max(0,Math.min(1,Number(portalSettings.soundVolume)/100));
   siteSettings.music=!!portalSettings.musicEnabled;
   siteSettings.musicVolume=Math.max(0,Math.min(1,Number(portalSettings.musicVolume)/100));
   if(typeof applySiteSettings==="function")applySiteSettings();
   if(typeof syncThemeMusic==="function")syncThemeMusic();
  }
  if($p("portalSearch"))$p("portalSearch").placeholder=portalSettings.rememberSearch?"Search games...":"Search this visit...";
 }
 function renderSettings(){
  const host=$p("portalSettingsContent");
  const swatches=themeDefs.map(t=>'<button class="portal-theme-swatch '+(portalSettings.theme===t[0]?"active":"")+'" data-theme-choice="'+t[0]+'"><div class="portal-theme-preview" style="--swatch-a:'+t[2]+';--swatch-b:'+t[3]+';--swatch-c:'+t[4]+'"></div><b>'+t[1]+'</b></button>').join("");
  host.innerHTML='<div class="portal-section-panel"><h2>Choose your theme</h2><p>Console-inspired looks, soft colours and high-contrast arcade styles.</p><div class="portal-theme-grid">'+swatches+'</div></div>'+
   '<div class="portal-settings-grid">'+
    '<section class="portal-setting-group"><h3>Layout and navigation</h3>'+settingSelect("columns","Games per row",[[2,"2 columns"],[3,"3 columns"],[4,"4 columns"],[5,"5 columns"],[6,"6 columns"]],portalSettings.columns)+settingSelect("cardSize","Card shape", [["compact","Compact"],["normal","Rounded"],["round","Extra rounded"],["square","Square"]],portalSettings.cardSize)+settingCheck("sidebarExpanded","Keep sidebar expanded",portalSettings.sidebarExpanded)+settingCheck("rememberSearch","Remember search text",portalSettings.rememberSearch)+'</section>'+
    '<section class="portal-setting-group"><h3>Motion and appearance</h3>'+settingCheck("motion","Smooth animations",portalSettings.motion)+settingCheck("backgroundGlow","Animated ambient glow",portalSettings.backgroundGlow)+settingCheck("hoverEffects","Animated game-card hover",portalSettings.hoverEffects)+settingCheck("reduceTransparency","Use stronger solid panels",portalSettings.reduceTransparency)+settingCheck("compactDetails","Compact game detail screen",portalSettings.compactDetails)+'</section>'+
    '<section class="portal-setting-group"><h3>Accessibility</h3>'+settingSelect("textSize","Text size",[["small","Small"],["normal","Normal"],["large","Large"],["xlarge","Extra large"]],portalSettings.textSize)+settingCheck("highContrast","High contrast",portalSettings.highContrast)+settingCheck("reduceMotion","Reduce animation and motion",portalSettings.reduceMotion)+'</section>'+
    '<section class="portal-setting-group"><h3>Sound and music</h3>'+settingCheck("sound","Interface sound effects",portalSettings.sound)+settingRange("soundVolume","Sound volume",portalSettings.soundVolume,0,100)+settingCheck("musicEnabled","Music player enabled",portalSettings.musicEnabled)+settingRange("musicVolume","Music volume",portalSettings.musicVolume,0,100)+settingCheck("autoMusic","Start music when opening library",portalSettings.autoMusic)+'</section>'+
    '<section class="portal-setting-group"><h3>Game launch and privacy</h3>'+settingCheck("openGameFullscreen","Open supported games in fullscreen",portalSettings.openGameFullscreen)+settingCheck("confirmExternal","Confirm external game links",portalSettings.confirmExternal)+'</section>'+
   '</div><div class="portal-settings-actions" style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px"><button class="portal-secondary" id="portalResetSettings">Reset settings</button><button class="portal-primary" id="portalSaveSettings">Save settings</button></div><div class="portal-status" id="portalSettingsStatus"></div>';
  host.querySelectorAll("[data-theme-choice]").forEach(button=>button.addEventListener("click",()=>{
   portalSettings.theme=button.dataset.themeChoice;applyPortalSettings();savePortalSettings();playThemeIntro();renderSettings();
  }));
  host.querySelectorAll("[data-setting-key]").forEach(control=>control.addEventListener("change",()=>{
   const key=control.dataset.settingKey;
   portalSettings[key]=control.type==="checkbox"?control.checked:control.type==="range"?Number(control.value):control.value;
   applyPortalSettings();savePortalSettings();
  }));
  $p("portalSaveSettings").addEventListener("click",()=>{savePortalSettings();$p("portalSettingsStatus").textContent="Settings saved in this browser.";});
  $p("portalResetSettings").addEventListener("click",()=>{portalSettings={...settingDefaults};applyPortalSettings();savePortalSettings();renderSettings();});
 }
 function settingSelect(key,label,options,value){
  return '<div class="portal-setting-row"><label>'+label+'</label><select class="portal-control" data-setting-key="'+key+'">'+options.map(o=>'<option value="'+o[0]+'" '+(String(o[0])===String(value)?"selected":"")+'>'+o[1]+'</option>').join("")+'</select></div>';
 }
 function settingCheck(key,label,value){
  return '<div class="portal-setting-row"><label>'+label+'</label><input class="portal-control" type="checkbox" data-setting-key="'+key+'" '+(value?"checked":"")+'></div>';
 }
 function settingRange(key,label,value,min,max){
  return '<div class="portal-setting-row"><label>'+label+'<small>'+value+'%</small></label><input class="portal-control" type="range" min="'+min+'" max="'+max+'" value="'+value+'" data-setting-key="'+key+'"></div>';
 }
 function mountMusicPanel(){
  const panel=document.getElementById("musicPanel"),host=$p("portalMusicHost");
  if(panel&&host&&panel.parentElement!==host){host.appendChild(panel);panel.classList.add("open");}
 }
 async function warmDevServer(){
  if(devServerWarm&&Date.now()-devServerWarmAt<10*60*1000)return true;
  devServerWarm=false;
  if(devServerWarmup)return devServerWarmup;
  devServerWarmup=(async()=>{
   const deadline=Date.now()+75000;
   while(Date.now()<deadline){
    try{
     const response=await fetch(API_BASE+"/health",{method:"GET",cache:"no-store"});
     if(response.ok){
      const result=await response.json().catch(()=>null);
      if(result&&result.ok){devServerWarm=true;devServerWarmAt=Date.now();return true;}
     }
    }catch(error){}
    await new Promise(resolve=>setTimeout(resolve,2200));
   }
   return false;
  })().finally(()=>{devServerWarmup=null;});
  return devServerWarmup;
 }
 function renderDevView(){
  if(devPasswordInMemory)refreshDevMetrics();
  else{
   $p("portalDevMetrics").classList.remove("open");
   warmDevServer();
  }
 }
 $p("portalDevForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const input=$p("portalDevPassword"),status=$p("portalDevStatus"),entered=input.value;
  if(!entered)return;
  status.textContent="Connecting…";status.className="portal-status";
  const ready=devServerWarm?true:await warmDevServer();
  if(!ready){
   status.textContent="Connection unavailable. Please try again.";
   status.className="portal-status error";
   return;
  }
  status.textContent="Checking…";
  try{
   const metrics=await apiRequest("/portal/admin/metrics",{method:"POST",body:{password:entered}});
   devPasswordInMemory=entered;input.value="";status.textContent="";
   $p("portalDevGate").style.display="none";renderDevMetrics(metrics);
   if(devRefreshTimer)clearInterval(devRefreshTimer);
   devRefreshTimer=setInterval(refreshDevMetrics,15000);
  }catch(error){
   status.textContent=error.status===401?"Access denied.":error.status===429?"Too many attempts. Try again later.":"Connection unavailable. Please try again.";
   status.className="portal-status error";
  }
 });
 async function refreshDevMetrics(){
  if(!devPasswordInMemory)return;
  try{
   const metrics=await apiRequest("/portal/admin/metrics",{method:"POST",body:{password:devPasswordInMemory}});
   renderDevMetrics(metrics);
  }catch(error){
   if(error.status!==401&&error.status!==429)devServerWarm=false;
   if(devRefreshTimer)clearInterval(devRefreshTimer);devRefreshTimer=null;devPasswordInMemory="";
   $p("portalDevGate").style.display="block";$p("portalDevMetrics").classList.remove("open");
   $p("portalDevStatus").textContent=error.status===401?"Access denied.":"Connection lost. Please unlock again.";
   $p("portalDevStatus").className="portal-status error";
  }
 }
 function renderDevMetrics(data){
  const host=$p("portalDevMetrics");host.classList.add("open");
  const players=Array.isArray(data.players)?data.players:[],accounts=Array.isArray(data.accounts)?data.accounts:[];
  const rows=players.length?players.map(player=>'<tr><td>'+esc(player.name)+'</td><td>'+esc(player.game)+'</td></tr>').join(""):'<tr><td colspan="2" class="portal-muted">No one is online right now.</td></tr>';
  const accountRows=accounts.length?accounts.map(account=>'<tr><td>'+esc(account.username)+'</td><td>'+esc(account.level)+'</td><td>'+esc(account.xp)+'</td><td>'+esc(account.gamesPlayed)+'</td><td>'+esc(formatDuration(account.timePlayedSeconds))+'</td><td>'+esc(account.achievements)+'</td></tr>').join(""):'<tr><td colspan="6" class="portal-muted">No saved player accounts yet.</td></tr>';
  host.innerHTML='<div class="portal-section-panel"><div class="portal-eyebrow">LIVE ACTIVITY</div><h2 style="margin-top:5px">Who&#39;s online</h2><table class="portal-table"><thead><tr><th>Username</th><th>Playing</th></tr></thead><tbody>'+rows+'</tbody></table><div class="portal-eyebrow" style="margin-top:20px">PLAYER DATABASE</div><h2 style="margin-top:5px">Saved player statistics</h2><div class="portal-online-table-wrap"><table class="portal-table"><thead><tr><th>Username</th><th>Level</th><th>XP</th><th>Games</th><th>Play time</th><th>Trophies</th></tr></thead><tbody>'+accountRows+'</tbody></table></div><div class="portal-muted" style="font-size:8px;margin-top:10px">Updated '+new Date(data.updatedAt||Date.now()).toLocaleTimeString()+'</div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="portal-secondary" id="portalDevRefresh">Refresh now</button><button class="portal-secondary" id="portalDevLock">Lock Dev Mode</button></div></div>';
  $p("portalDevRefresh").addEventListener("click",refreshDevMetrics);
  $p("portalDevLock").addEventListener("click",()=>{
   if(devRefreshTimer)clearInterval(devRefreshTimer);devRefreshTimer=null;devPasswordInMemory="";
   $p("portalDevMetrics").classList.remove("open");$p("portalDevGate").style.display="block";
   $p("portalDevPassword").value="";$p("portalDevStatus").textContent="Dev Mode locked.";
  });
 }

 let arcadeAudioContext=null,themeMusicTimer=null,themeMusicStep=0;
 const themeSoundProfiles={
 playstation:{notes:[440,660,880],wave:"triangle",scale:[220,330,440,660,523,392,494,587]},
 xbox:{notes:[523,784,1047],wave:"sine",scale:[196,247,294,392,330,294,247,220]},
 steam:{notes:[330,494,660],wave:"square",scale:[147,196,247,294,330,247,196,165]},
 neon:{notes:[659,880,1175],wave:"sawtooth",scale:[220,277,330,440,392,330,277,247]},
 aurora:{notes:[392,523,784],wave:"sine",scale:[174,220,261,349,311,261,220,196]},
 sunset:{notes:[349,440,587],wave:"triangle",scale:[175,220,262,330,294,262,220,196]},
 retro:{notes:[262,392,523],wave:"square",scale:[131,165,196,262,220,196,165,147]},
 light:{notes:[523,659,784],wave:"sine",scale:[262,330,392,523,440,392,330,294]},
 forest:{notes:[294,392,587],wave:"sine",scale:[147,185,220,294,262,220,185,165]},
 crimson:{notes:[392,494,740],wave:"triangle",scale:[196,247,294,370,330,294,247,220]},
 ocean:{notes:[330,440,660],wave:"sine",scale:[165,220,262,330,294,262,220,196]},
 graphite:{notes:[220,330,440],wave:"triangle",scale:[110,147,165,220,196,165,147,131]}
 };
 function getArcadeAudio(){if(!arcadeAudioContext)arcadeAudioContext=new(window.AudioContext||window.webkitAudioContext)();if(arcadeAudioContext.state==="suspended")arcadeAudioContext.resume();return arcadeAudioContext;}
 function arcadeTone(freq,duration,wave,gain,volume){try{const ac=getArcadeAudio(),o=ac.createOscillator(),g=ac.createGain();o.type=wave||"sine";o.frequency.setValueAtTime(freq,ac.currentTime);g.gain.setValueAtTime(Math.max(.0001,gain*volume),ac.currentTime);g.gain.exponentialRampToValueAtTime(.0001,ac.currentTime+duration);o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+duration);}catch(e){}}
 function playThemeIntro(){if(!portalSettings.sound)return;const p=themeSoundProfiles[portalSettings.theme]||themeSoundProfiles.playstation,v=Math.max(0,Math.min(1,Number(portalSettings.soundVolume)/100));p.notes.forEach((note,i)=>setTimeout(()=>arcadeTone(note,.14,p.wave,.035,v),i*95));}
 function syncThemeMusic(){if(themeMusicTimer){clearInterval(themeMusicTimer);themeMusicTimer=null;}if(!portalSettings.musicEnabled||!portalSettings.autoMusic)return;const p=themeSoundProfiles[portalSettings.theme]||themeSoundProfiles.playstation;themeMusicStep=0;themeMusicTimer=setInterval(()=>{if(document.hidden)return;const v=Math.max(0,Math.min(1,Number(portalSettings.musicVolume)/100)),f=p.scale[themeMusicStep%p.scale.length];arcadeTone(f,.36,"sine",.013,v);if(themeMusicStep%4===0)arcadeTone(f*2,.20,"triangle",.008,v);themeMusicStep++;},430);}
 document.addEventListener("click",event=>{if(!event.target.closest("#arcadeRoot"))return;const target=event.target.closest("button,.portal-game-card,.portal-category-tab");if(!target||!portalSettings.sound)return;const p=themeSoundProfiles[portalSettings.theme]||themeSoundProfiles.playstation;arcadeTone(p.notes[0],.055,p.wave,.018,Math.max(0,Math.min(1,Number(portalSettings.soundVolume)/100)));},true);

 applyPortalSettings();
 renderProfile();
 updateUsernameDisplay();
 if(siteAccessGranted&&username)beginPresence();
 showView("games");
})();
