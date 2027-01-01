// 左侧列表和图鉴：缩略图队列、筛选和分类、收藏、导入、绑定文件夹、地址里的状态
const thumbQ = []; let thumbBusy = false;
function thumbPump() {
  if (thumbBusy) return;
  const el = thumbQ.shift(); if (!el) return;
  const x = el._item;
  if (x.thumb || !el.isConnected) { if (x.thumb) el.firstChild.src = x.thumb; return thumbPump(); }
  thumbBusy = true;
  setTimeout(async () => {   // 缩略图用的数据画完就丢，不占内存
    try { x.thumb = makeThumb(x, x.data || await loadData(x)); if (el.isConnected) el.firstChild.src = x.thumb; store('readwrite', st => st.put(x.thumb, thumbKey(x)), 'kv').catch(() => {}); } catch (e) { x.thumb = 'data:,'; }
    thumbBusy = false; thumbPump();
  }, 30);
}
store('readonly', st => { const r = st.openCursor(IDBKeyRange.bound('t:', 't:\uffff')); r.onsuccess = () => { const c = r.result; if (c) { thumbCache.set(c.key, c.value); c.continue(); } }; }, 'kv').catch(() => {});
const thumbIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { thumbIO.unobserve(e.target); thumbQ.push(e.target); thumbPump(); } }), { root: $('list'), rootMargin: '120px' });
let listMore = null;   // 列表还有没画出来的行时，调用它再追加一批
$('list').onscroll = e => { const L = e.currentTarget; if (listMore && L.scrollTop + L.clientHeight > L.scrollHeight - 300) listMore(); };
// 筛选：属性（双属性的精灵含其中之一即可）、分类和「只看已导入」
const filt = { type: '', cat: '', mine: false, fav: false };
// 分类：数据在 DATA.cat 里，年费和包月是「精灵 ID → 年份」，其余是 ID 列表；Boss 另外算上编号 5000–99999 的关卡形态，无性别是既不在雄也不在雌里的。皮肤跟原精灵走
const SEX_GROUP = '性别', PCAT = { fee: { name: '年费' }, month: { name: '包月' }, peak: { name: '巅峰圣战', tag: '巅峰' }, stage: { name: '专属关卡 · 主打', tag: '专属关卡' }, boss: { name: 'Boss', also: n => n >= 5000 && n < 1e5 },
  male: { name: '雄', group: SEX_GROUP }, female: { name: '雌', group: SEX_GROUP }, nosex: { name: '无性别', group: SEX_GROUP, also: n => !!DATA.pets[n] && !cats.male.has(String(n)) && !cats.female.has(String(n)) } };
const cats = Object.fromEntries(Object.keys(PCAT).map(k => { const v = DATA.cat?.[k] || {}; return [k, new Map(Array.isArray(v) ? v.map(id => [String(id), 0]) : Object.entries(v))]; }));
// 最近更新：对照表里记着最近几次官方更新各多出了哪些精灵（HASH.news，新的在前），也做成一组选项，值是那一版的版本号
const newsDate = v => `${+v.slice(4, 6)} 月 ${+v.slice(6, 8)} 日`, NEWS_KEY = 14;   // 版本号是 14 位的时间
const catHas = (id, key) => { if (key.length === NEWS_KEY) return !!HASH?.news?.find(n => n.version === key)?.ids.includes(+id); const k = String(petKey(id)), y = +key; return y ? cats.fee.get(k) === y || cats.month.get(k) === y : cats[key].has(k) || !!PCAT[key].also?.(+k); };   // 选项的值是分类名或年份
// 显示用的标签：性别符号，加上所属的分类（年费、包月带年份）
const SEX_MARK = { male: '♂', female: '♀' }, sexMark = id => Object.keys(SEX_MARK).filter(s => cats[s].has(String(petKey(id)))).map(s => SEX_MARK[s]).join('');
const petTags = id => Object.keys(PCAT).filter(k => !PCAT[k].group && catHas(id, k)).map(k => [cats[k].get(String(petKey(id))) || '', PCAT[k].tag || PCAT[k].name].filter(Boolean).join(' '));
const petMarks = id => [sexMark(id), ...petTags(id)].filter(Boolean);
if (DATA.cat) {
  const group = label => $('fcat').querySelector(`optgroup[label="${label}"]`) || $('fcat').appendChild(Object.assign(document.createElement('optgroup'), { label }));
  for (const k in PCAT) (PCAT[k].group ? group(PCAT[k].group) : $('fcat')).appendChild(new Option(PCAT[k].name, k));
  for (const n of HASH?.news || []) group('最近更新').appendChild(new Option(`${newsDate(n.version)}　新增 ${n.ids.length} 只`, n.version));
  const g = group('年费 · 包月');
  for (const y of [...new Set([...cats.fee.values(), ...cats.month.values()])].sort((a, b) => b - a)) g.appendChild(new Option(y + ' 年', y));
} else $('fcat').hidden = true;
$('fcat').onchange = e => { filt.cat = e.target.value; $('list').scrollTop = 0; renderList(); };
// 收藏和最近查看：只记编号，存在 localStorage
const keyOf = x => x.kind + ':' + x.id, loadKeys = k => { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v.filter(t => typeof t === 'string') : []; } catch (e) { return []; } }, saveKeys = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const favs = new Set(loadKeys('seer-fav')); let viewed = loadKeys('seer-viewed');
const toggleFav = x => { const k = keyOf(x); favs.has(k) ? favs.delete(k) : favs.add(k); saveKeys('seer-fav', [...favs]); renderList(); };
const markViewed = x => { const k = keyOf(x); viewed = [k, ...viewed.filter(y => y !== k)].slice(0, 12); saveKeys('seer-viewed', viewed); };
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"/></svg>';
$('ffav').onchange = e => { filt.fav = e.target.checked; $('list').scrollTop = 0; renderList(); };
for (const v of Object.values(DATA.types)) if (v.length === 2) $('ftype').add(new Option(v[0], v[1]));
$('ftype').onchange = e => { filt.type = e.target.value; $('list').scrollTop = 0; renderList(); };
$('fmine').onchange = e => { filt.mine = e.target.checked; $('list').scrollTop = 0; renderList(); };
const DL = '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14"/></svg>';
function libRow(x) {   // 已导入的一行
  const vs = state.mode === 'battle', me = vs && battle.teams[0].some(m => m.item === x), foe = vs && battle.teams[1].some(m => m.item === x);
  const e = document.createElement('div'); e.className = 'item' + (vs ? (me ? ' on me' : '') + (foe ? ' on foe' : '') : x === state.cur ? ' on' : '');
  e.innerHTML = `<img class="th" alt=""><span></span>${me || foe ? `<em>${me && foe ? '双方' : me ? '我方' : '对方'}</em>` : ''}<button class="dl fav${favs.has(keyOf(x)) ? ' on' : ''}" title="收藏 / 取消收藏">${STAR}</button><button class="dl save" title="下载到本地（之后可以重新导入）">${DL}</button><button class="dl rm" title="从列表里移除（不会删除你电脑上的文件）"><svg viewBox="0 0 24 24"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg></button>`;
  rowText(e.children[1], x.id, '', x.kind === 'cloth'); e.title = `${label(x)}\n本地文件：${fileLabel(x)}`;
  e.querySelector('.fav').onclick = ev => { ev.stopPropagation(); toggleFav(x); };
  e.querySelector('.save').onclick = ev => { ev.stopPropagation(); downloadItem(x); }; e.lastChild.onclick = ev => { ev.stopPropagation(); removeItem(x); };
  e._item = x; if (useThumb(x)) e.firstChild.src = x.thumb; else thumbIO.observe(e); e.onclick = () => {   // 用户自己选了别的，就不再等地址里那只
    link = null;
    if (state.mode === 'view' && state.view === 'compare' && state.player && x.kind === 'pet' && state.cur && x !== state.cur) { state.cmp = x; setTab('play'); return syncView(); }   // 对比视图里点列表是换对比对象
    open(x);
  };
  return e;
}
// 移除一个已导入的动画：从列表和浏览器存储里去掉，正在看或正在对战的也一并撤下。不动用户磁盘上的文件
function removeItem(x) {
  const els = [...$('list').querySelectorAll('.item')].filter(e => e._item), i = els.findIndex(e => e._item === x), near = (els[i + 1] || els[i - 1])?._item;
  library.delete(x.kind + ':' + x.id);
  const r = recent.indexOf(x); if (r >= 0) recent.splice(r, 1);
  if (![...library.values()].some(y => y.file === x.file)) store('readwrite', st => st.delete(x.file.name)).catch(() => {});   // 一个资源包里可能有多个动画，都移除了才删存储
  battle.forget(x);
  const wasCur = state.cur === x;
  if (wasCur) { state.cur = state.player = null; }
  x.player?.dispose?.(); x.player = x.data = null;
  if (wasCur && state.mode === 'view') {
    if (near) open(near);
    else {   // 一只都不剩：回到空状态
      glBegin(); const c = $('c2d'); c.getContext('2d').clearRect(0, 0, c.width, c.height);
      $('title').textContent = '未选择动画'; $('seqs').innerHTML = ''; $('petinfo').textContent = ''; $('moves').hidden = true; $('frame').value = 0; $('count').textContent = '0 / 0';
      history.replaceState(null, '', location.pathname + location.search);
    }
  }
  syncEmpty(); syncView(); if (state.mode === 'battle') { battle.ui(); writeLink(); }
  renderList(); $('clear').hidden = !library.size && !watch.dir; $('hint').style.display = library.size ? 'none' : '';
  // 告诉用户它对应哪个本地文件，方便去删；绑定文件夹里的可以直接替他删（要再点一次确认，删了找不回来）
  const fname = x.file.name, shared = [...library.values()].some(y => y.file === x.file), acts = [{ label: '复制文件名', ghost: true, fn: b => navigator.clipboard?.writeText(fname).then(() => b.textContent = '已复制', () => b.textContent = '复制失败') }];
  const dir = watch.dir;
  if (inWatch(x) && !shared) acts.push({ label: '删除本地文件', danger: true, fn: async b => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '确认删除？删了找不回'; return; }
    try { if (await dir.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('没有拿到写入这个文件夹的权限'); await (x.file._parent || dir).removeEntry(fname); toast(`已删除本地文件 ${dir.name}/${x.file._rel || fname}`); }
    catch (e) { toast(`删除失败：${e.message}`); }
  } });
  toast(`已从列表移除「${x.kind !== 'cloth' && petName(x.id) || x.id}」。本地文件：${fileLabel(x)}` + (inWatch(x) ? shared ? '（这个文件里还有别的动画，没有一起删）' : '，不删的话刷新后会重新出现' : '。浏览器不知道它在哪个文件夹，可以按文件名在访达 / 资源管理器里搜'), acts);
}
function getRow(id) {   // 还没导入的一行：官方地址的下载链接
  const mb = (HASH.pets[id][1] / 1048576).toFixed(1) + ' MB', a = document.createElement('a'); a.className = 'item get'; a.href = petUrl(id); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.download = '';
  a.title = `${petName(id) || id}\n点这一行看资料；` + (relay ? `点「播放」从官方取回这一只的动画（${mb}）并打开，旁边的箭头是下载资源包` : `点「下载」从官方地址下载这一只的资源包（${mb}），文件名是 ${HASH.pets[id][0]}`);
  a.innerHTML = `<i></i><span></span>${relay ? `<u title="下载这一只的资源包（${mb}）">${DL}</u>` : ''}<b>${relay ? PLAY : DL}</b>`; a.lastChild.append(relay ? '' : '下载'); if (relay) { a.lastChild.dataset.grab = id; grabShow(a.lastChild, id); }   // 能转发时「播放」旁边留着下载：转发被官方拦了也还有路
  a.firstChild.style.background = typeColor(petInfo(id)?.type) || ''; rowText(a.children[1], id, mb);
  a.addEventListener('click', ev => {
    if (ev.target.closest('u') || !relay && a.lastChild.contains(ev.target)) return askPick(id);   // 点「下载」不拦，浏览器照常下载，只顺手提示下一步
    if (!a.lastChild.contains(ev.target)) { ev.preventDefault(); return peek(id); }   // 点行上别处先看资料
    ev.preventDefault(); grab(id);
  });
  return a;
}
function renderList() {
  const L = $('list'), top = L.scrollTop, q = $('q').value.trim(), hit = matcher(q), on = id => hit(id) && (!filt.type || typeHas(id, filt.type)) && (!filt.cat || catHas(id, filt.cat));
  L.innerHTML = ''; document.body.classList.toggle('nohash', !HASH); document.body.classList.toggle('relay', relay);
  const rows = []; let count = 0;   // 先排好要画的行，再分批画：几千行一次全画出来会卡
  const head = t => rows.push(() => Object.assign(document.createElement('h3'), { textContent: t }));
  // 皮肤排在原精灵后面，原精灵也在这一组里时缩进显示
  const order = (ids, cmp) => ids.sort((x, y) => cmp(petKey(x), petKey(y)) || !!DATA.skins[x] - !!DATA.skins[y] || x - y);
  const group = (ids, make) => { let shown; for (const id of ids) { const sk = DATA.skins[id], sub = !!sk && shown === String(sk[1]); if (!sk) shown = String(id); count++; rows.push(() => { const e = make(id); if (sub) e.classList.add('sub'); return e; }); } };
  if (state.mode === 'battle' && [...library.values()].some(x => x.kind === 'pet')) {   // 对战时说明点列表会换哪一方
    const foe = battle.active === 1;
    rows.push(() => Object.assign(document.createElement('div'), { className: foe ? 'hint foe' : 'hint', innerHTML: battle.add ? `点一只精灵，加进 <b>${foe ? '对方' : '我方'}</b> 的队伍（最多 6 只）。加完点血条下的「完成」。` : `点一只精灵，换上 <b>${foe ? '对方' : '我方'}</b>。要换另一方，先点舞台上它的血条；要组队，点血条下的「编队」。` }));
  }
  if (!q && !filt.type && !filt.cat && !filt.fav && state.mode === 'view') {   // 最近查看的几只，方便来回切
    const xs = viewed.map(k => library.get(k)).filter(Boolean).slice(0, 6);
    if (xs.length > 1) { head('最近查看'); rows.push(() => { const box = Object.assign(document.createElement('div'), { className: 'recents' }); for (const x of xs) { const b = document.createElement('button'); b.className = x === state.cur ? 'on' : ''; b.innerHTML = '<img class="th" alt="">'; b.title = label(x); b._item = x; if (useThumb(x)) b.firstChild.src = x.thumb; else thumbIO.observe(b); b.onclick = () => { link = null; open(x); }; box.appendChild(b); } return box; }); }
  }
  for (const [kind, title] of [['pet', '已导入 · 精灵'], ['cloth', '已导入 · 装扮']]) {
    const pet = kind === 'pet', by = new Map([...library.values()].filter(x => x.kind === kind && (!filt.fav || favs.has(keyOf(x))) && (pet ? on(x.id) : hit(x.id, true) && !filt.type && !filt.cat)).map(x => [x.id, x]));
    if (!by.size) continue;
    head(`${title}（${by.size}）`);
    if (pet) group(order([...by.keys()], (a, b) => a - b), id => libRow(by.get(id)));
    else for (const id of [...by.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) { count++; rows.push(() => libRow(by.get(id))); }
  }
  if (HASH && !filt.mine) {   // 还没导入、但清单里有的精灵。不搜索时正式精灵按编号从新到旧排前面，没有名字的和大编号的变体排后面
    const plain = !q && !filt.type;
    const found = downloadIndex().filter(e => !library.has('pet:' + e.id) && hit(e.id) && (!filt.type || e.types.includes(filt.type)) && (!filt.cat || catHas(e.id, filt.cat)) && (!filt.fav || favs.has('pet:' + e.id)))
      .sort(plain ? (a, b) => b.main - a.main || b.key - a.key || a.skin - b.skin || a.n - b.n : (a, b) => a.key - b.key || a.skin - b.skin || a.n - b.n).map(e => e.id);
    if (found.length || !filt.fav) head(`${relay ? '未导入' : '可下载'}（${found.length}）${plain ? ' · 新的在前' : ''}`);
    const news = HASH.news?.[0];   // 最近一次更新多了哪些，点一下筛出来
    if (plain && !filt.cat && !filt.fav && news && !$('fcat').hidden) rows.push(() => Object.assign(document.createElement('div'), { className: 'hint go', innerHTML: `${newsDate(news.version)}更新，新增 <b>${news.ids.length}</b> 只精灵和皮肤　<b>查看 ›</b>`, onclick: () => { $('fcat').value = news.version; $('fcat').onchange({ target: $('fcat') }); } }));
    if (plain && !filt.fav && !library.size) rows.push(() => Object.assign(document.createElement('div'), { className: 'hint go m', innerHTML: '全部精灵的大图　<b>打开图鉴 ›</b>', onclick: openGallery }));   // 手机先到精灵库，看不见首屏上的「打开图鉴」
    if (plain && !filt.fav && !library.size) rows.push(() => Object.assign(document.createElement('div'), { className: 'hint', innerHTML: '点精灵先看资料（属性、种族值、技能、魂印）。看动画：' + (relay ? '点 <b>播放</b>，从官方取回这一只的资源包并打开。' : '点 <b>下载</b> 从官方地址取回资源包，再<span class="d">把下载到的文件拖进页面</span><span class="m">点底部弹出的「选择文件」选中它</span>。') }));
    group(found, getRow);
  }
  const tail = Object.assign(document.createElement('div'), { className: 'empty' }); L.appendChild(tail);
  let n = 0;
  const grow = () => {
    const f = document.createDocumentFragment(); for (const r of rows.slice(n, n += 80)) f.appendChild(r());
    L.insertBefore(f, tail);
    const left = rows.length - n; tail.textContent = count ? left > 0 ? '继续下滑加载更多' : '' : '没有匹配的精灵'; tail.hidden = count > 0 && left <= 0;
    listMore = left > 0 ? grow : null;
  };
  grow();
  while (listMore && L.scrollHeight < top + L.clientHeight) grow();   // 重画后回到原来的滚动位置
  L.scrollTop = top;
  renderGallery();
}

/* ---------- 图鉴：全部精灵排成大图网格，按编号或种族值排序；搜索和筛选沿用左侧的。已导入的点开看动画，没导入的用官方头像，点开看资料 ---------- */
const GSTAT = { total: '总和', hp: '体力', atk: '攻击', def: '防御', spa: '特攻', spd: '特防', spe: '速度' };
const statOf = (id, k) => { const f = petInfo(id); return !f ? -1 : k === 'total' ? f.hp + f.atk + f.def + f.spa + f.spd + f.spe : f[k] ?? -1; };
const galleryIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { galleryIO.unobserve(e.target); thumbQ.push(e.target); thumbPump(); } }), { root: $('gallery'), rootMargin: '300px' });
// 没导入的卡片用官方头像。一包十只，取一包算一次转发（同一 IP 每分钟有上限，「播放」也要用），所以只取正看着的：前 20 包最多 4 包同时取（够铺满第一屏），之后每 3 秒一包
const headWant = new Set(); let headBusy = false;
async function headPump() {
  if (headBusy) return; headBusy = true; const flying = new Set();
  for (let e; [e] = headWant, e;) {
    headWant.delete(e); if (!e.isConnected) continue;
    const el = e, n = headPack.size, got = headOf(el._id).then(src => { if (src) { el.firstChild.src = src; headIO.unobserve(el); } });
    await headIndex; if (headPack.size === n) continue;   // 排在 headOf 里同一个等待后面：到这里它已经决定了要不要开新的一包
    flying.add(got); got.then(() => flying.delete(got));
    if (headPack.size >= 20) await sleep(3000); else if (flying.size >= 4) await Promise.race(flying);
  }
  headBusy = false;
}
const headIO = new IntersectionObserver(es => { for (const e of es) headWant[e.isIntersecting ? 'add' : 'delete'](e.target); headPump(); }, { root: $('gallery') });
let galleryMore = null, galleryTop = 0, galleryOf = '';   // 收起时的滚动位置（藏起来浏览器就忘了）；上次是按什么条件画的，条件没变就回到原来的位置
$('gallery').onscroll = e => { const G = e.currentTarget; if (galleryMore && G.scrollTop + G.clientHeight > G.scrollHeight - 500) galleryMore(); };
try { const v = localStorage.getItem('seer-gsort'); if (v && [...$('gsort').options].some(o => o.value === v)) $('gsort').value = v; } catch (e) {}
$('gsort').onchange = e => { try { localStorage.setItem('seer-gsort', e.target.value); } catch (err) {} renderGallery(); };
function galleryCard(id, key) {
  const x = library.get('pet:' + id), it = x || { kind: 'pet', id }, e = document.createElement('button'), byStat = key in GSTAT, v = statOf(id, byStat ? key : 'total');
  e.className = x && x === state.cur ? 'gcard on' : 'gcard'; e.style.setProperty('--tc', typeColor(petInfo(id)?.type) || '');
  e.innerHTML = `<img alt="" src="${BLANK}"><b></b><small></small><span class="gfav${favs.has(keyOf(it)) ? ' on' : ''}" title="收藏 / 取消收藏">${STAR}</span>` + (v >= 0 ? '<i></i>' : '');
  e.querySelector('.gfav').onclick = ev => { ev.stopPropagation(); toggleFav(it); };
  e.children[1].textContent = petName(id) || id; e.children[2].textContent = [DATA.skins[id] ? '皮肤' : '#' + id, typeName(petInfo(id)?.type), ...petMarks(id)].filter(Boolean).join(' · ');
  if (v >= 0) e.lastChild.textContent = (byStat && key !== 'total' ? GSTAT[key] + ' ' : '') + v;   // 右上角：按哪项排序就显示哪项，否则显示总和
  e.title = label(it); e._id = id;
  if (!x) { if (relay) headIO.observe(e); e.onclick = () => peek(id); return e; }
  e._item = x; if (useThumb(x)) e.firstChild.src = x.thumb; else galleryIO.observe(e);
  e.onclick = async () => { showGallery(false); if (state.mode !== 'view') await setMode('view'); link = null; open(x); };
  return e;
}
function renderGallery() {
  if (!state.gallery) return;
  const G = $('ggrid'), box = $('gallery'), q = $('q').value.trim(), hit = matcher(q), key = $('gsort').value, of = JSON.stringify([q, key, filt]), top = of === galleryOf ? box.scrollTop || galleryTop : 0;
  const mine = [...library.values()].filter(x => x.kind === 'pet').map(x => x.id);
  // 没导入的：平时只列有名字的正式精灵，搜索、看收藏或选了分类才带上关卡形态；按种族值排时不列皮肤，数值和原精灵一样
  const rest = !HASH || filt.mine ? [] : downloadIndex().filter(e => !library.has('pet:' + e.id) && (q || filt.fav || (e.main || filt.cat) && !(e.skin && key in GSTAT))).map(e => e.id);
  const items = [...mine, ...rest].filter(id => hit(id) && (!filt.type || typeHas(id, filt.type)) && (!filt.cat || catHas(id, filt.cat)) && (!filt.fav || favs.has('pet:' + id)));
  const byId = (a, b) => petKey(a) - petKey(b) || !!DATA.skins[a] - !!DATA.skins[b] || a - b;   // 皮肤跟在原精灵后面
  items.sort(key === 'id' ? byId : key === 'new' ? (a, b) => petKey(b) - petKey(a) || byId(a, b) : (a, b) => statOf(b, key) - statOf(a, key) || byId(a, b));
  headIO.disconnect(); headWant.clear(); G.innerHTML = ''; $('gcount').textContent = `${items.length} 只` + (mine.length ? ` · 已导入 ${mine.length} 只` : '');
  $('gempty').hidden = items.length > 0;
  const on = !!(q || filt.type || filt.cat || filt.mine || filt.fav); $('gsearch').textContent = on ? '筛选中' : '搜索'; $('gsearch').classList.toggle('on', on);   // 手机上图鉴和搜索框不在同一页，在这里告诉人正筛着
  let n = 0;
  const grow = () => { const f = document.createDocumentFragment(); for (const id of items.slice(n, n += 90)) f.appendChild(galleryCard(id, key)); G.appendChild(f); galleryMore = n < items.length ? grow : null; };
  grow(); while (galleryMore && box.scrollHeight < top + box.clientHeight) grow();
  galleryOf = of; box.scrollTop = top; galleryTop = 0;
}
const idleTitle = () => $('title').textContent = state.mode === 'battle' ? '对战模式' : state.player ? state.title : '未选择动画';   // 图鉴、资料面板关掉后，标题回到原来的
function showGallery(v) {
  if (v === !!state.gallery && !v) return;
  if (!v) galleryTop = $('gallery').scrollTop;
  state.gallery = v; document.body.classList.toggle('gallery', v); $('gallery').hidden = !v;
  document.querySelectorAll('.mode button').forEach(b => b.classList.toggle('on', b.dataset.m === (v ? 'gallery' : state.mode)));
  if (v) { closePeek(); under($('gallery')); setTab('play'); $('tip').hidden = true; $('title').textContent = '图鉴'; renderGallery(); }
  else idleTitle();
  writeLink();
}
// 点按钮进图鉴：先压一格历史，后退是回到进来之前（连同当时的页签），而不是离开网站。开着资料时它已经压过一格
function openGallery() {
  if (!state.gallery && !state.peek) { history.replaceState({ ...history.state, tab: tabNow() }, ''); history.pushState(null, ''); }
  showGallery(true);
}
addEventListener('resize', () => { if (state.gallery) under($('gallery')); if (state.peek) under($('peek')); placeMoves(); });
// 空状态里的引导：把焦点带到搜索框并闪一下，告诉用户下载入口在哪
function focusSearch(v) { const q = $('q'); setTab('list'); if (v != null) { q.value = v; $('list').scrollTop = 0; renderList(); } q.focus(); q.classList.remove('flash'); void q.offsetWidth; q.classList.add('flash'); }
$('gosearch').onclick = () => focusSearch(); $('gogallery').onclick = openGallery; $('gsearch').onclick = () => focusSearch();
$('gclear').onclick = () => {
  $('q').value = $('ftype').value = $('fcat').value = ''; $('fmine').checked = $('ffav').checked = false; Object.assign(filt, { type: '', cat: '', mine: false, fav: false });
  $('q').dispatchEvent(new Event('input')); renderList();   // input：让搜索框的防抖也知道词清空了，不然再粘贴同一个词会被当成没变
};
document.querySelectorAll('#hint .eg').forEach(b => b.onclick = () => focusSearch(b.textContent));
// 点了下载之后的提示条：页面拿不到下载的文件，得让用户选回来；手机上没有拖拽，这一步尤其需要指路
function askPick(id) {
  toast(`「${petName(id) || id}」下载好后，${mobile.matches ? '点右边选中它' : '把它拖进页面，或点右边选中它'}`, [{ label: '选择文件', fn: () => $('files').click() }]);
}
// 「播放」：经本站转发取回官方资源包，当作刚导入的文件存进浏览器。取不到就给官方的下载链接，和没有转发时一样
let GRAB_IDLE = 15000;   // 这么久没收到新数据就当连接卡死，中断并给下载链接。按「没有新数据」算而不是总时长，慢网不受影响
const grabShow = (e, id) => { const t = grabbing.get(id); e.classList.toggle('busy', t != null); e.lastChild.textContent = t != null ? `取回中 ${t}%` : '播放'; return e; };   // 行里和资料面板里的按钮共用，取回时一起显示进度
const grabSay = (id, t) => { t == null ? grabbing.delete(id) : grabbing.set(id, t); document.querySelectorAll(`[data-grab="${id}"]`).forEach(e => grabShow(e, id)); };
// 打开刚取回的这只。预览时先压一格历史：浏览器后退是回到点「播放」之前（手机上回到当时的页签，记在退回去的那一格上），而不是离开网站。资料面板开着时它已经压过一格
const tabNow = () => document.body.classList.contains('tab-list') ? 'list' : 'play';
const openGrabbed = (x, tab = tabNow()) => { if (state.mode === 'view' && !state.peek) { history.replaceState({ ...history.state, tab }, ''); history.pushState(null, ''); } showGallery(false); link = null; if (state.mode !== 'view' || state.cur !== x) open(x); };   // 导入时已经顺手打开了（之前什么都没在放）就不再开一遍
async function grab(id) {
  if (grabbing.has(id)) return;
  const [hash, size] = HASH.pets[id], name = petName(id) || id, ac = new AbortController(); let status = 0, idle;
  const where = () => [state.peek, state.cur && keyOf(state.cur), state.mode, !!state.gallery, !!state.show].join(), at = where(), tab = tabNow(), alive = () => { clearTimeout(idle); idle = setTimeout(() => ac.abort(), GRAB_IDLE); };
  grabSay(id, 0); alive(); $('toast').hidden = true;   // 上一次失败的提示先收掉
  try {
    const r = await fetch('pkg/' + hash, { signal: ac.signal }); status = r.status; if (!r.ok) throw new Error(status);
    const parts = []; let n = 0;
    for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; alive(); parts.push(value); grabSay(id, Math.min(99, (n += value.length) / size * 100 | 0)); }
    clearTimeout(idle); if (link?.key === 'pet:' + id) link = null;   // 打不打开由下面决定，不走「地址里那只导入后自动打开」
    const stay = where() === at; await addFiles([new File(parts, hash)], false, false, [], false);
    const x = library.get('pet:' + id); if (!x) throw new Error('取回的不是资源包');
    if (stay) openGrabbed(x, tab);   // 还停在点「播放」的地方：直接打开。取回期间去看别的了：只存好，说一声，不打断
    else toast(`「${name}」取好了`, [{ label: '打开', fn: () => { $('toast').hidden = true; openGrabbed(x); } }]);
  } catch (e) {
    if ([403, 404, 405].includes(status)) relay = false;   // 这里没有转发这一层，或者这个浏览器带不上转发要认的请求头（403）：之后照旧只给下载
    toast(status === 429 ? `取得太快了，过一分钟再点「播放」；也可以直接下载「${name}」的资源包` : `没能直接取回「${name}」的动画，可以从官方地址下载它的资源包`, [{ label: '下载', fn: () => { Object.assign(document.createElement('a'), { href: petUrl(id), target: '_blank', rel: 'noopener noreferrer', download: '' }).click(); askPick(id); } }]);
  }
  clearTimeout(idle); grabSay(id); if (!relay) { renderList(); if (state.peek) peek(state.peek); }
}
// 页面底部的提示条：一句话加几个按钮
function toast(text, acts = []) {
  const t = $('toast'); t.innerHTML = '<span></span>'; t.firstChild.textContent = text;
  for (const a of acts) { const b = document.createElement('button'); b.textContent = a.label; b.className = a.ghost ? 'ghost' : a.danger ? 'act danger' : 'act'; b.onclick = () => a.fn(b); t.appendChild(b); }
  t.appendChild(Object.assign(document.createElement('button'), { id: 'tclose', textContent: '×', title: '关闭', onclick: () => t.hidden = true }));
  t.hidden = false;
}
// 一个已导入的动画对应磁盘上的哪个文件。浏览器不会告诉网页完整路径，只知道文件名；绑定文件夹里的还知道文件夹名
const inWatch = x => !!watch.dir && watch.files.has(x.file);
const fileLabel = x => inWatch(x) ? `${watch.dir.name}/${x.file._rel || x.file.name}` : x.file.webkitRelativePath || x.file._rel || x.file.name;
// 绑定的文件夹连同子文件夹一起找（最多往下 4 层），带出每个文件的相对路径和它所在的文件夹
async function* walkDir(dir, prefix = '', depth = 0) {
  for await (const h of dir.values()) {
    if (h.kind === 'file') yield { h, parent: dir, rel: prefix + h.name };
    else if (depth < 4 && !h.name.startsWith('.')) yield* walkDir(h, prefix + h.name + '/', depth + 1);
  }
}
// linked：来自绑定的文件夹，不往浏览器里再存一份；pre：调用前已经登记进列表的条目；select：导入后自动选中新来的第一只
async function addFiles(files, restored = false, linked = false, pre = [], select = true) {
  const errs = [], before = library.size - pre.length, keep = [], had = new Set(library.keys());
  let named = 0, skipped = 0, manifest = 0;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (i % 25 === 24) { $('info').textContent = `识别中 ${i + 1} / ${files.length}`; await new Promise(r => setTimeout(r)); }   // 让出主线程，界面不卡
    if (/\.(part|crdownload|download|tmp)$/i.test(f.name)) { skipped++; continue; }   // 还没下载完的临时文件
    if (f.type.startsWith('audio/') || /\.(mp3|ogg|wav|m4a|aac|flac)$/i.test(f.name)) { music.useFile(f); continue; }
    if (/\.json$/i.test(f.name)) {
      try { named += addNames(JSON.parse(await f.text())); }
      catch (e) { errs.push(`${f.name}：不是有效的 JSON`); }
      continue;
    }
    try {   // 任何一个文件读不了（比如正在被下载器改写）都只跳过它，不中断整批导入
      if (/^PackageManifest_.*\.bytes$/i.test(f.name)) {   // 资源清单：更新下载入口用的 hash 对照表
        HASH = parseManifest(new Uint8Array(await f.arrayBuffer())); manifest = Object.keys(HASH.pets).length;
        try { localStorage.setItem('seer-hash', JSON.stringify(HASH)); } catch (e) {}
        continue;
      }
      if (/\.seerpet$/i.test(f.name)) {   // 播放器自己导出的精灵数据文件
        const p = await readSeerpet(f); registerPet(p);
        library.set('pet:' + p.id, { kind: 'pet', id: String(p.id), file: f, seerpet: true }); keep.push(f); continue;
      }
      if (new TextDecoder().decode(await f.slice(0, 7).arrayBuffer()) !== 'UnityFS') continue;   // 跳过非资源包
      let items = await Unity.peek(f);   // 只读识别所需的一小段
      if (!items || items.some(it => it.kind === 'audio')) items = Unity.load(new Uint8Array(await f.arrayBuffer()));   // 音频包或特殊布局：完整解析
      for (const it of items) it.kind === 'audio' ? music.useFile(new File([it.data], it.id, { type: it.mime }), !restored) : library.set(it.kind + ':' + it.id, { kind: it.kind, id: it.id, file: f });
      if (items.length) keep.push(f);
    }
    catch (e) { errs.push(`${f.name}：${e.message}`); }
  }
  if (named) { searchText.clear(); petIndex = null; syncView(); try { localStorage.setItem('seer-names', JSON.stringify(names)); } catch (e) {} if (state.mode === 'battle') battle.ui(); else if (state.cur) { state.title = (state.cur.kind === 'pet' ? '精灵 ' : '装扮 ') + label(state.cur); pickSeq(state.seq); } }
  // 存进浏览器以便下次自动恢复；一次导入超过 200 MB 就不存了（写入很慢，还会占满浏览器存储）
  const size = keep.reduce((a, f) => a + f.size, 0), saved = !restored && !linked && keep.length && size <= 200 * 1048576;
  if (saved) { store('readwrite', s => { keep.forEach(f => s.put(f, f.name)); }).catch(() => {}); navigator.storage?.persist?.().catch(() => {}); }   // 申请持久存储，免得浏览器（尤其手机）过几天把存下的精灵清掉
  if (library.size > before && !restored) $('toast').hidden = true;
  const linkHit = link && linkReady(link);   // 地址指向的动画刚好导入齐了
  renderList(); $('clear').hidden = !library.size && !watch.dir;
  $('hint').style.display = library.size ? 'none' : '';
  $('info').textContent = errs.length ? `新增 ${library.size - before} 个动画，${errs.length} 个文件读取或解析失败：${errs.slice(0, 3).join('；')}${errs.length > 3 ? ' 等' : ''}` : manifest ? `已载入资源清单，${manifest} 只精灵可下载，在搜索框输入名称或 ID` : named ? `已载入 ${named} 个名称` : `${restored ? '已恢复' : '新增'} ${library.size - before} 个动画` + (!restored && !linked && keep.length && !saved ? `（共 ${(size / 1048576).toFixed(0)} MB，体积较大，未保存到浏览器，刷新后需要重新导入）` : '') + (skipped ? `，跳过 ${skipped} 个未下载完的文件` : '');
  const fresh = !restored && select && (pre[0] || [...library].find(([k]) => !had.has(k))?.[1]);   // 刚导入的第一只
  if (linkHit) followLink(link);
  else if (fresh) { link = null; open(fresh).then(() => [...$('list').querySelectorAll('.item')].find(e => e._item === fresh)?.scrollIntoView({ block: 'nearest' })); }   // 导入完直接看；对战时换到当前选中的一方
  else if (state.mode === 'view' && !state.player && !state.peek) { const e = [...$('list').querySelectorAll('.item')].find(e => e._item); if (e) open(e._item); }   // 什么都没在放就先放第一只；正开着一只的资料时不抢
}

/* ---------- 绑定文件夹：选一次，里面的资源包自动导入，之后新放进去的也会自动出现；文件留在原处，不往浏览器里存。
   只有 Chrome 系浏览器支持。浏览器不允许直接选「下载」「桌面」这类系统文件夹本身，要选里面的子文件夹 ---------- */
const watch = { dir: null, ask: null, seen: new Set(), busy: false, files: new WeakSet() };   // files：从绑定文件夹里读到的文件
const watchUI = () => {
  const b = $('watch'), d = watch.dir, a = watch.ask, im = $('import');
  b.className = im.className = d ? 'on' : a ? 'ask' : '';
  im.querySelector('span').textContent = a ? '重新连接' : '导入';   // 绑定后也叫「导入」，文件夹名在悬停提示和菜单里
  im.title = d ? `已绑定文件夹「${d.name}」，里面的资源包自动导入` : a ? `上次绑定了「${a.name}」，点开重新授权` : '导入本地的资源包';
  b.innerHTML = '<b></b><small></small>';
  b.firstChild.textContent = d ? `已绑定「${d.name}」· 点击解除` : a ? `重新连接「${a.name}」` : '绑定文件夹';
  b.lastChild.textContent = d ? '里面的资源包自动导入，新放进去的也会自动出现' : a ? '上次绑定的文件夹，点一下重新授权读取' : '选一次，里面的资源包自动导入，之后新放进去的也会自动出现。不能选「下载」文件夹本身，可以选它里面的子文件夹';
};
async function watchScan() {
  const d = watch.dir; if (!d || watch.busy || document.hidden) return;
  watch.busy = true;
  try {
    const byHash = HASH ? Object.fromEntries(Object.entries(HASH.pets).map(([id, [h, size]]) => [h, [id, size]])) : {}, rest = [], pre = []; let n = 0;
    for await (const { h, parent, rel } of walkDir(d)) {
      if (watch.seen.has(rel) || /\.(part|crdownload|download|tmp)$/i.test(h.name)) continue;
      const f = await h.getFile(), known = byHash[h.name]; watch.files.add(f); f._rel = rel; f._parent = parent;
      if (++n % 200 === 0) $('info').textContent = `读取文件夹 ${n}…`;
      if (Date.now() - f.lastModified < 1500) continue;   // 可能还在写入，下一轮再看
      watch.seen.add(rel);
      // 官方的文件名就是 hash，对得上清单就直接登记，不用打开文件；其余的只收资源包和播放器自己导出的文件，文件夹里别的东西一概不碰
      if (known && known[1] === f.size) { if (!library.has('pet:' + known[0])) { const x = { kind: 'pet', id: known[0], file: f }; library.set('pet:' + known[0], x); pre.push(x); } }
      else if (/\.seerpet$/i.test(f.name) || new TextDecoder().decode(await f.slice(0, 7).arrayBuffer()) === 'UnityFS') rest.push(f);
    }
    if (watch.dir === d && (pre.length || rest.length)) await addFiles(rest, false, true, pre, !watch.first);   // 刚绑定或刷新后的第一遍是把整个文件夹读进来，不抢当前选中的；之后新放进来的才自动选中
    watch.first = false;
  } catch (e) { if (watch.dir === d) { watch.ask = d; watch.dir = null; watchUI(); } }   // 文件夹被移走或权限被收回
  watch.busy = false;
}
async function watchUse(dir) {
  watch.dir = dir; watch.ask = null; watch.seen.clear(); watch.first = true; watchUI(); $('clear').hidden = false;
  store('readwrite', s => s.put(dir, 'watch'), 'kv').catch(() => {});
  await watchScan();
}
$('watch').onclick = $('gowatch').onclick = async () => {
  try {
    if (watch.dir) {   // 解除绑定：已经导入的留着，刷新后不再自动恢复
      watch.dir = null; watchUI(); store('readwrite', s => s.delete('watch'), 'kv').catch(() => {});
      $('info').textContent = '已解除绑定，刷新页面后这个文件夹里的动画不再自动载入';
    } else if (watch.ask) { if (await watch.ask.requestPermission({ mode: 'read' }) === 'granted') await watchUse(watch.ask); }
    else await watchUse(await showDirectoryPicker({ id: 'seer', mode: 'read' }));
  } catch (e) { if (e.name !== 'AbortError') $('info').textContent = `绑定失败：${e.message}`; }
};
if (!window.showDirectoryPicker) document.body.classList.add('nowatch');
else store('readonly', s => s.get('watch'), 'kv').then(async d => { if (!d) return; if (await d.queryPermission({ mode: 'read' }) === 'granted') await watchUse(d); else { watch.ask = d; watchUI(); } }).catch(() => {});
watchUI(); setInterval(watchScan, 4000);

/* ---------- 地址记住当前状态：预览是 #4766 或 #4766/sa（装扮写成 #cloth:123），对战是 #vs/我方编号/对方编号（空位写 -；一队有几只就用逗号隔开，最多 6 只）。
   刷新页面或把地址发给别人，打开后回到同一只精灵、同一个模式；目标还没导入时先提示一句，等导入后自动打开 ---------- */
let link = null;   // 地址指向、但还没导入的目标
const readLink = () => {
  if (location.hash === '#gallery') return { gallery: true };
  if (location.hash === '#daily') return { daily: true };
  const h = location.hash.slice(1), v = h.match(/^vs\/((?:\d{1,10},){0,5}\d{1,10}|-)\/((?:\d{1,10},){0,5}\d{1,10}|-)$/), m = h.match(/^(?:(pet|cloth):)?(\d{1,10})(?:\/(\w{1,40}))?$/);
  return v ? { vs: [v[1], v[2]].map(x => x === '-' ? [] : x.split(',')) } : m && { kind: m[1] || 'pet', id: m[2], key: (m[1] || 'pet') + ':' + m[2], seq: m[3] };
};
const linkReady = t => t.gallery || t.daily ? true : t.vs ? t.vs.flat().every(id => library.has('pet:' + id)) : library.has(t.key);
function writeLink() {
  if (state.gallery) return void history.replaceState(null, '', '#gallery');
  let h;
  if (state.mode === 'battle') h = 'vs/' + battle.teams.map(t => t.map(m => m.item.id).join(',') || '-').join('/');
  else { const x = state.cur, p = state.player; if (!x || !p) return; h = (x.kind === 'pet' ? '' : x.kind + ':') + x.id + (state.seq ? '/' + p.seqs[state.seq] : ''); }
  history.replaceState(null, '', '#' + h);
}
async function followLink(t = readLink()) {
  if (!t) return;
  if (t.daily) return showDaily();
  if (t.gallery) { link = null; return showGallery(true); }
  showGallery(false);
  if (!linkReady(t)) {
    link = t; const id = t.vs ? t.vs.flat().find(x => !library.has('pet:' + x)) : t.id, pet = t.vs || t.kind === 'pet';
    if (!t.vs && pet && petInfo(id)) return peek(id);   // 有数据的先给资料看，导入后照样自动打开
    return void ($('info').textContent = `地址里的 ${pet && petName(id) || id} 还没导入` + (pet && HASH?.pets[id] ? '，可以在左侧搜索它并下载，导入后会自动打开' : ''));
  }
  link = null;
  if (t.vs) {   // 对战：两边按地址摆好再进对战模式
    if (state.mode === 'battle' && JSON.stringify(t.vs) === JSON.stringify(battle.teams.map(tm => tm.map(m => String(m.item.id))))) return;
    await loadText(); Object.assign(battle, { add: false, attacker: -1, teams: [[], []], sides: [mkSide(), mkSide()] });
    try { for (const [i, ids] of t.vs.entries()) for (const id of ids) { const x = library.get('pet:' + id); await prepare(x); battle.join(x, i); } }   // 一只一只来：先都解析完再上场的话，早解析的会被当成没在用的释放掉
    catch (e) { return void ($('info').textContent = `解析失败：${e.message}`); }
    if (state.mode !== 'battle') await setMode('battle'); else writeLink();
    return;
  }
  const item = library.get(t.key);
  if (state.mode !== 'view') await setMode('view');
  if (state.cur !== item) await open(item);
  const k = t.seq ? state.player?.seqs.indexOf(t.seq) : 0;
  if (state.cur === item && k > 0 && k !== state.seq) pickSeq(k);
}
// 拖放：支持文件和文件夹（递归）
const walk = entry => new Promise(ok => {
  if (entry.isFile) return entry.file(f => { f._rel = entry.fullPath.replace(/^\//, ''); ok([f]); }, () => ok([]));   // 拖进来的文件夹：记下相对路径，之后好告诉用户它在哪
  const rd = entry.createReader(), all = [];
  const next = () => rd.readEntries(async es => { if (!es.length) return ok((await Promise.all(all.map(walk))).flat()); all.push(...es); next(); });
  next();
});
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
addEventListener('drop', async e => {
  e.preventDefault(); document.body.classList.remove('drag');
  const entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry()).filter(Boolean);
  addFiles((await Promise.all(entries.map(walk))).flat());
});
{ // 搜索：防抖 + 转圈。输入法组字期间不搜（拼音字母搜不到东西，还会让列表闪），组完字再搜；
  // 手机键盘有的不发 input 事件，所以组字结束、按键盘上的「搜索」、点清除、失焦都兜底触发一次
  const q = $('q'), box = q.parentNode; let t, last = q.value, composing = false;
  const run = () => { clearTimeout(t); if (composing || q.value === last) return box.classList.remove('busy'), $('list').classList.remove('busy'); box.classList.add('busy'); $('list').classList.add('busy');
    t = setTimeout(() => { last = q.value; $('list').scrollTop = 0; renderList(); box.classList.remove('busy'); $('list').classList.remove('busy'); }, 180); };   // 只用定时器：页面在后台或被遮住时浏览器不跑动画帧，等它会卡住不出结果
  q.addEventListener('compositionstart', () => composing = true);
  q.addEventListener('compositionend', () => { composing = false; run(); });
  for (const ev of ['input', 'search', 'change', 'keyup', 'blur']) q.addEventListener(ev, run);
  q.addEventListener('keydown', e => { if (e.key === 'Enter') q.blur(); });   // 手机上按「搜索」收起键盘，把结果让出来
}
$('clear').onclick = async () => { await store('readwrite', s => s.clear()).catch(() => {}); await store('readwrite', s => s.clear(), 'kv').catch(() => {}); localStorage.removeItem('seer-names'); location.reload(); };
$('files').onchange = e => addFiles([...e.target.files]);
$('dir').onchange = e => addFiles([...e.target.files]);
