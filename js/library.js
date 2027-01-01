// 精灵库的数据一侧：名称和数值、技能卡、精灵数据文件、下载入口、打开一只精灵、进化链、截图和缩略图
/* ---------- UI ---------- */
const library = new Map();   // kind:id → 条目
// 用户拖入的名称表（JSON），存在 localStorage，优先于内置数据
// 精灵和技能的 ID 段有重叠，所以分两组；也接受不分组的写法（同时当作精灵名和技能名）
const names = { pets: {}, moves: {} };
function addNames(m) {
  if (!m || typeof m !== 'object') return 0;
  let n = 0; const put = (to, from) => { for (const k in from) if (typeof from[k] === 'string') { to[k] = from[k]; n++; } };
  if (m.pets || m.moves) { put(names.pets, m.pets); put(names.moves, m.moves); } else { put(names.pets, m); put(names.moves, m); }
  return n;
}
try { addNames(JSON.parse(localStorage.getItem('seer-names'))); } catch (e) {}
// 内置数据（由 tools/config.js 从游戏配置表生成）：导入的精灵按 ID 自动匹配名称、属性、种族值和技能。
// data.js 是列表要用的，随页面加载；技能相关的（技能表、先制、效果、每只精灵会哪些技能）在 data-moves.js 里，页面画出来以后才到，到之前这几项是空的
const DATA = window.SEER_DATA || { pets: {}, skins: {}, types: {}, rel: {} };
for (const k of ['moves', 'pri', 'fx', 'learn', 'soul', 'tags']) DATA[k] ||= {};
function useMoves() {   // data-moves.js 到了：并进来（用户自己导入的技能名留着），再把已经画出来、用到技能的地方补一遍
  const m = window.SEER_MOVES; if (!m || DATA.learn === m.learn) return;
  Object.assign(DATA, { moves: { ...DATA.moves, ...m.moves }, pri: m.pri, fx: m.fx, learn: m.learn, soul: m.soul || {}, tags: m.tags || {} });
  if (state.mode === 'battle') { battle.teams.flat().forEach(s => s.skills = buildSkills(s.p, s.item.id)); battle.ui(); }
  else if (state.cur && state.player) { const seq = state.seq; open(state.cur).then(() => state.player && seq < state.player.seqs.length && pickSeq(seq)); }
  if (state.peek) peek(state.peek);
}
const CAT = ['物理', '特殊', '属性'];
function petInfo(id) {   // 皮肤沿用原精灵的数值和技能
  const sk = DATA.skins[id], key = sk ? sk[1] : id, p = DATA.pets[key], l = DATA.learn[key] || [];
  return p && { name: sk ? sk[0] : p[0], type: p[1], hp: p[2], atk: p[3], def: p[4], spa: p[5], spd: p[6], spe: p[7], moves: l[0] || [], hidden: l[1] || [] };
}
const moveInfo = id => { const m = DATA.moves[id]; return m && { id: +id, name: names.moves[id] || m[0], cat: m[1], power: m[2], pp: m[3], type: m[4], acc: m[5], fx: m[6] || [], args: m[7] || [], pri: DATA.pri?.[id] || 0 }; };
const priText = m => m.pri ? `先制 ${m.pri > 0 ? '+' : ''}${m.pri}` : '';
// 技能效果说明：把技能自带的参数填进说明模板。说明文字在 text.js 里（七百多 KB），打开技能面板或进入对战时才加载，加载前只有词条
let TEXT = { fx: {}, status: {} }, textLoad;
const loadText = () => textLoad ??= new Promise(ok => document.head.appendChild(Object.assign(document.createElement('script'), {
  src: 'text.js', onload: () => { TEXT = window.SEER_TEXT || TEXT; ok(true); }, onerror: () => ok(false) })));
const STAT = ['攻击', '防御', '特攻', '特防', '速度', '命中'];
function moveDesc(m) {
  const out = []; let i = 0;
  for (const id of m.fx || []) {
    const f = DATA.fx[id], n = f ? f[0] : 0, a = m.args.slice(i, i + n), tpl = TEXT.fx[id]; i += n;
    if (!tpl) continue;
    const lv = tpl.match(/\{(\d+)\}等级\{(\d+)\}/);   // “改变 X 等级 N”：X 是能力序号，N 带正负号
    out.push(tpl.replace(/\{(\d+)\}/g, (_, k) => lv && k === lv[1] ? STAT[a[k]] ?? a[k] : lv && k === lv[2] && a[k] > 0 ? '+' + a[k] : a[k] ?? '?'));
  }
  return [...new Set(out)];
}
// 词条：技能的取自它每个效果的分类标签；魂印的是按说明归纳出来的。魂印的说明文字同样只在本地的 text.js 里
const moveTags = m => [...new Set((m.fx || []).map(id => DATA.fx[id]?.[1]).filter(Boolean))];
const soulOf = id => { const k = petKey(id), t = DATA.soul[k]; return t && { tags: t.map(x => DATA.tags[x]).filter(Boolean), text: TEXT.soul?.[k] || '' }; };
const chips = list => { const p = Object.assign(document.createElement('p'), { className: 'tags' }); for (const t of list) p.appendChild(Object.assign(document.createElement('i'), { textContent: t })); return p; };
// 属性配色：按第一个元素取色，双属性用渐变
const TYPE_COLOR = { grass: '#5bbf5b', water: '#4a9bf0', fire: '#f0703c', flying: '#8fb7ff', electric: '#f2c531', steel: '#9aa5b5', ground: '#c79a5a', normal: '#a9a9a9', ice: '#7fd6e8', psychic: '#e86aa8', fight: '#d9603a', light: '#f0d75a', dark: '#6b5a8a', myth: '#b07ae8', dragon: '#6a7be8', saint: '#e8c98a', dimension: '#7a5ae8', ancient: '#b08a5a', demon: '#b03a5a', nature: '#7ac96a', king: '#e8b03a', chaos: '#8a4ac0', deity: '#e6cf8f', samsara: '#4ac0b0', insect: '#9ac04a', void: '#5a6a8a' };
const typeColor = t => { const c = (DATA.types[t] || []).slice(1).map(e => TYPE_COLOR[e]).filter(Boolean); return c.length > 1 ? `linear-gradient(${c[0]} 50%, ${c[1]} 50%)` : c[0] || ''; };
const moveMeta = m => [typeName(m.type), CAT[m.cat], m.cat === 2 ? '' : `威力 ${m.power || '—'}`].filter(Boolean).join(' · ');
// 技能卡片；detail 为真时把效果说明直接写在卡片里（预览列表），否则悬停时显示浮层（对战面板）
let tipTimer = 0;
function skillCard(m, { detail = false, sub = '', pp = '' } = {}) {
  const b = document.createElement('button'); b.className = 'skill'; b.style.setProperty('--tc', typeColor(m.type));
  b.innerHTML = '<b></b><span></span>'; b.firstChild.textContent = m.name;
  if (m.hidden) b.firstChild.appendChild(Object.assign(document.createElement('u'), { textContent: '第五' }));
  b.lastChild.textContent = sub || moveMeta(m);
  if (pp) { b.lastChild.textContent = ''; b.lastChild.append(Object.assign(document.createElement('em'), { textContent: sub || moveMeta(m) }), Object.assign(document.createElement('i'), { textContent: pp })); }   // 对战里右侧显示剩余 PP；位置不够时省略的是左边的类别和威力，PP 始终完整
  const lines = moveDesc(m), tags = moveTags(m);
  if (detail && tags.length) b.appendChild(chips(tags));
  if (detail) for (const t of lines) b.appendChild(Object.assign(document.createElement('p'), { textContent: t }));
  else {   // 悬停片刻才出浮层；点下去出招时立刻收起，出招动画期间也不再弹出，免得挡住战斗
    const hide = () => { clearTimeout(tipTimer); $('tip').hidden = true; };
    b.onmouseenter = b.onfocus = () => { clearTimeout(tipTimer); tipTimer = setTimeout(() => { if (b.isConnected && !b.disabled && battle.attacker < 0) showTip(b, m, lines); }, 350); };
    b.onmouseleave = b.onblur = hide; b.addEventListener('pointerdown', hide);
  }
  return b;
}
function showTip(el, m, lines) {
  const tip = $('tip'); tip.innerHTML = '<h4></h4><div class="meta"></div>'; tip.firstChild.textContent = m.name;
  if (m.hidden) tip.firstChild.appendChild(Object.assign(document.createElement('u'), { textContent: '第五技能' }));
  tip.children[1].textContent = [moveMeta(m), m.acc ? `命中 ${m.acc}` : '', m.pp ? `PP ${m.pp}` : '', priText(m)].filter(Boolean).join(' · ');
  const tags = moveTags(m); if (tags.length) tip.appendChild(chips(tags));
  for (const t of lines) tip.appendChild(Object.assign(document.createElement('p'), { textContent: t }));
  if (m.fx?.length) tip.appendChild(Object.assign(document.createElement('p'), { className: 'g', textContent: m.fx.every(id => SIM.has(id)) ? '对战里会按这些效果结算' : m.fx.some(id => SIM.has(id)) ? '对战里只结算其中一部分效果' : '对战里只算伤害，附加效果没有模拟' }));
  if (!lines.length) tip.appendChild(Object.assign(document.createElement('p'), { className: 'g', textContent: m.fx?.length ? '有附加效果（暂无说明文字）' : '没有附加效果' }));
  const all = lines.join(''), terms = Object.keys(TEXT.status).filter(k => k.length > 1 && all.includes(k)).slice(0, 3);   // 说明里提到的异常状态，附上解释
  for (const k of terms) { const p = document.createElement('p'); p.className = 'g'; p.innerHTML = '<b></b>'; p.firstChild.textContent = k + '：'; p.append(TEXT.status[k]); tip.appendChild(p); }
  tip.hidden = false;
  const r = el.getBoundingClientRect(), h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(innerWidth - 288, r.left + r.width / 2 - 140)) + 'px';
  tip.style.top = (r.top - h - 8 > 8 ? r.top - h - 8 : r.bottom + 8) + 'px';
}
// 技能用哪段动画：有专属动画（moves_ID）用专属的，否则按类别对应 attack / sa / cp
const moveSeq = (seqs, m) => { const k = seqs.indexOf('moves_' + m.id); return k >= 0 ? k : seqs.indexOf(['attack', 'sa', 'cp'][m.cat]); };
// 预览里的技能列表：最上面是魂印（词条，本地有说明文字时带上说明），然后第五技能在前，其余按学会顺序从新到旧；点一下播放对应动画
const movesOf = info => (info ? [...info.hidden, ...info.moves.slice().reverse().filter(id => !info.hidden.includes(id))] : []).map(id => { const m = moveInfo(id); return m && { ...m, hidden: info.hidden.includes(id) }; }).filter(Boolean);
const moveSub = m => [moveMeta(m), m.acc ? `命中 ${m.acc}` : '', `PP ${m.pp}`, priText(m)].filter(Boolean).join(' · ');
const soulBox = soul => { const s = Object.assign(document.createElement('section'), { className: 'soul' }); s.append(Object.assign(document.createElement('b'), { textContent: '魂印' }), chips(soul.tags), Object.assign(document.createElement('p'), { textContent: soul.text || '暂无魂印的说明文字，只列出词条' })); return s; };
function renderMoves(info, soul) {
  const box = $('moves'), list = box.lastChild, ms = movesOf(info); list.innerHTML = '';
  box.querySelector('small').textContent = ms.length ? `${ms.length} 个，点击播放动画` : '';
  if (soul && ms.length) list.appendChild(soulBox(soul));
  for (const m of ms) {
    const k = moveSeq(state.player.seqs, m), b = skillCard(m, { detail: true, sub: moveSub(m) });
    b.disabled = k < 0; b.onclick = () => { pickSeq(k); setPlaying(true); }; list.appendChild(b);
  }
  if (!ms.length) box.hidden = true;
  return ms.length;
}
const typeName = t => DATA.types[t]?.[0] || '';
const petName = id => names.pets[id] || petInfo(id)?.name;   // 用户拖入的名称表优先
// 搜索：按名称或 ID 匹配，不区分大小写，忽略空格和间隔号；空格分开的多个关键词要同时命中
const norm = s => String(s || '').toLowerCase().replace(/[\s·・.]/g, '');
// 皮肤连同原精灵的名字一起匹配，搜原精灵时它的皮肤也会出来；plain 为真时只按 ID（装扮的编号和精灵重叠，不能套精灵名）
// 每只精灵的可搜文本算一次存起来，几千只逐字搜索时才不卡（手机上尤其明显）；名称表变了就清掉重算
const searchText = new Map();
const textOf = id => { let t = searchText.get(id); if (t === undefined) searchText.set(id, t = norm(id + (petName(id) || '') + (DATA.pets[DATA.skins[id]?.[1]]?.[0] || ''))); return t; };
const matcher = q => { const ks = q.split(/\s+/).map(norm).filter(Boolean); return (id, plain) => { const t = plain ? norm(id) : textOf(id); return ks.every(k => t.includes(k)); }; };
// 可下载精灵的索引：排序和筛选要用的东西都预先算好。清单或名称表变了才重建
let petIndex = null, petIndexOf = null;
function downloadIndex() {
  if (petIndex && petIndexOf === HASH) return petIndex;
  petIndexOf = HASH;
  return petIndex = Object.keys(HASH.pets).map(id => { const sk = DATA.skins[id], key = +(sk ? sk[1] : id); return { id, n: +id, key, skin: sk ? 1 : 0, main: key < 5000 && petName(key) ? 1 : 0, types: (DATA.types[petInfo(id)?.type] || []).slice(1) }; });
}
const petKey = id => DATA.skins[id]?.[1] ?? id;   // 皮肤归到原精灵名下
const typeHas = (id, key) => (DATA.types[petInfo(id)?.type] || []).slice(1).includes(key);
// 列表里的一行：上面名字，下面「#编号 · 大小 · 属性 · 性别 · 分类」；皮肤不写编号，写「皮肤」
const rowText = (el, id, extra, plain) => { const n = !plain && petName(id), sk = !plain && DATA.skins[id]; el.innerHTML = '<b></b><small></small>'; el.firstChild.textContent = n || id; el.lastChild.textContent = [sk ? '皮肤' : n && '#' + id, extra, plain ? '' : typeName(petInfo(id)?.type), ...(plain ? [] : petMarks(id))].filter(Boolean).join(' · '); };
const label = x => x.kind !== 'cloth' && petName(x.id) ? `${x.id} ${petName(x.id)}` : x.id;
const SEQ = { standby: '待机', appear: '出场', attack: '物攻', sa: '特攻', cp: '属性', hited: '受击' };   // 通用动作的中文名，原名在按钮的悬停提示里
const seqName = n => { const id = n.replace(/^moves_/, ''); return names.moves[id] || DATA.moves[id]?.[0] || SEQ[n] || n; };
// 资源包存进 IndexedDB，下次打开自动恢复
const db = new Promise((ok, no) => { const r = indexedDB.open('seer-player', 2); r.onupgradeneeded = () => { for (const n of ['files', 'kv']) r.result.objectStoreNames.contains(n) || r.result.createObjectStore(n); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
db.catch(() => {});
const store = (mode, fn, name = 'files') => db.then(d => new Promise((ok, no) => { const tx = d.transaction(name, mode), rq = fn(tx.objectStore(name)); tx.oncomplete = () => ok(rq?.result); tx.onerror = () => no(tx.error); }));
/* ---------- 精灵数据文件（.seerpet）：把播放器里已有的精灵存成一个文件，下载到本地后可以重新导入。
   内容是 gzip 压缩的 JSON：名称、属性、种族值、技能，图集（PNG），以及每一帧的四边形（8 个顶点坐标 + UV、乘色、加色各 2 个打包值） ---------- */
const pipe = (blob, Stream) => new Response(blob.stream().pipeThrough(new Stream('gzip'))).blob();
async function packPet(item) {
  const d = await prepare(item), t = d.tex, w = t.m_Width, h = t.m_Height, info = petInfo(item.id) || {};
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(Unity.decodeTexture(t).buffer), w, h), 0, 0);   // 行序原样保存，导入时原样读回
  const pack = {
    format: 'seerpet', version: 1, id: +item.id, name: petName(item.id) || String(item.id), type: info.type || 0,
    stats: [info.hp, info.atk, info.def, info.spa, info.spd, info.spe].map(v => v || 100),
    moves: [...new Set([...(info.moves || []), ...(info.hidden || [])])].map(moveInfo).filter(Boolean).map(m => ({ id: m.id, name: m.name, cat: m.cat, power: m.power, pp: m.pp, type: m.type, acc: m.acc })),
    fps: d.fps, width: w, height: h, atlas: c.toDataURL('image/png'),
    seqs: d.seqs.map(s => ({ name: s.name, frames: s.frames.map(f => ({ g: f.g, l: f.l, q: Array.from({ length: f.v.length / 4 }, (_, i) => [...f.v.slice(i * 4, i * 4 + 4).flatMap(p => [p.x, p.y]), f.uv[i * 2], f.uv[i * 2 + 1], f.mc[i * 2], f.mc[i * 2 + 1], f.ac[i * 2], f.ac[i * 2 + 1]]).flat() })) })),
  };
  const blob = new Blob([JSON.stringify(pack)], { type: 'application/json' });
  return window.CompressionStream ? pipe(blob, CompressionStream) : blob;
}
async function readSeerpet(file) {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const p = JSON.parse(await (head[0] === 0x1f && head[1] === 0x8b ? await pipe(file, DecompressionStream) : file).text());
  if (p?.format !== 'seerpet' || !Number.isFinite(+p.id) || !Array.isArray(p.seqs) || !/^data:image\/png;base64,/.test(p.atlas || '')) throw new Error('不是有效的精灵数据文件');
  return p;
}
// 把文件里的名称、属性、种族值和技能登记进数据，之后和其他精灵一样参与显示和对战
function registerPet(p) {
  const moves = (p.moves || []).filter(m => Number.isFinite(+m.id));
  DATA.pets[p.id] = [String(p.name || p.id), +p.type || 0, ...Array.from({ length: 6 }, (_, i) => +p.stats?.[i] || 100), moves.map(m => +m.id)];
  for (const m of moves) DATA.moves[m.id] ||= [String(m.name), +m.cat || 0, +m.power || 0, +m.pp || 5, +m.type || 0, +m.acc || 100];
}
async function unpackPet(p) {
  const img = new Image(); img.src = p.atlas; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
  const tex = { m_Width: c.width, m_Height: c.height, m_TextureFormat: 4, 'image data': new Uint8Array(ctx.getImageData(0, 0, c.width, c.height).data.buffer) };
  const seqs = p.seqs.map(s => ({ name: String(s.name), frames: s.frames.map(f => {
    const o = { g: f.g, l: f.l || [], v: [], uv: [], mc: [], ac: [] }, q = f.q;
    for (let i = 0; i < q.length; i += 14) { for (let k = 0; k < 8; k += 2) o.v.push({ x: q[i + k], y: q[i + k + 1] }); o.uv.push(q[i + 8], q[i + 9]); o.mc.push(q[i + 10], q[i + 11]); o.ac.push(q[i + 12], q[i + 13]); }
    return o;
  }) }));
  return { fps: +p.fps || 24, tex, seqs };
}
// 下载到本地：导入的资源包原样存回（.seer）；没有源文件的打包成 .seerpet
async function downloadItem(item) {
  if (!item) return;
  const nm = petName(item.id), base = nm ? `${nm.replace(/[\\/:*?"<>|]/g, '')}_${item.id}` : `${item.kind}_${item.id}`;   // 文件名：精灵名字_编号
  try {
    if (item.file) return save(new Blob([item.file], { type: 'application/octet-stream' }), base + (item.seerpet ? '.seerpet' : '.seer'));   // 不带扩展名和类型时浏览器会当成文本存成 .txt
    $('info').textContent = '打包中…'; await new Promise(r => setTimeout(r, 20));
    save(await packPet(item), base + '.seerpet'); $('info').textContent = '';
  } catch (e) { $('info').textContent = `下载失败：${e.message}`; }
}

/* ---------- 下载入口：按「官方资源地址 + 文件 hash」拼出链接，点一下由浏览器直接下载这一只的资源包，下载后拖进来即可查看。
   游戏服务器不允许别的网页用脚本读取它的文件，所以页面本身拿不到数据，只能给出链接。
   hash 对照表来自资源清单：默认用仓库里定时更新的 hashes.js，也可以把清单文件（PackageManifest_PetAnimPackage_*.bytes）拖进页面 ---------- */
const BASE = 'https://newseer.61.com/Assets/WebGL/';
let HASH = window.SEER_HASH || null;
try { HASH ||= JSON.parse(localStorage.getItem('seer-hash')); } catch (e) {}
function parseManifest(u8) {   // YooAsset 1.5.x 清单，和 tools/manifest.js 同一套读法
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), td = new TextDecoder(); let p = 4;
  const u8_ = () => u8[p++], u16 = () => (p += 2, dv.getUint16(p - 2, true)), i32 = () => (p += 4, dv.getInt32(p - 4, true)), str = () => { const n = u16(); p += n; return td.decode(u8.subarray(p - n, p)); };
  if (dv.getUint32(0, true) !== 0x594f4f) throw new Error('不是资源清单文件');
  str(); const addr = u8_(); u8_(); const guid = u8_(); i32();
  const name = str(), version = str(), pets = {};
  for (let i = 0, n = i32(); i < n; i++) { if (addr) str(); str(); if (guid) str(); i32(); const k = u16(); p += k * 4; }
  for (let i = 0, n = i32(); i < n; i++) { const b = str(); p += 4; const hash = str(); str(); const size = Number(dv.getBigInt64(p, true)); p += 10; const k = u16(); p += k * 4; if (/^ppets_\d+$/.test(b)) pets[b.slice(6)] = [hash, size]; }
  return { name, version, pets };
}
const petUrl = id => HASH?.pets[id] && `${BASE}${HASH.name}/${HASH.pets[id][0]}`;
// 转发：线上另有一层 /pkg/<文件名>（worker.mjs）替页面把官方资源包取回来，点一下就能播放，不用下载再拖进来。
// 本地双击打开、别处托管时没有这一层：试一次拿到 404 就记下，之后照旧只给下载链接
let relay = location.protocol !== 'file:';
const grabbing = new Map();   // 正在取回的精灵：编号 → 进度
const PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10-6.5z"/></svg>';

// 导入时只识别不解析；真正用到某个动画时才把整个资源包读进来解析
async function loadData(item) {
  if (item.seerpet) return unpackPet(await readSeerpet(item.file));
  const found = Unity.load(new Uint8Array(await item.file.arrayBuffer())).find(x => x.kind === item.kind && x.id === item.id);
  if (!found) throw new Error('资源包里找不到这个动画');
  return found.load();
}
// 只保留最近用过的 6 个动画，其余释放解析数据和显存贴图，长时间浏览不会把内存撑爆
const recent = [];
function touch(item) {
  const i = recent.indexOf(item); if (i >= 0) recent.splice(i, 1); recent.push(item);
  const inUse = x => x === state.cur || battle.teams.flat().some(s => s.item === x) || !!state.show?.pins?.includes(x) || x === deskItem;
  for (let k = 0; recent.length > 6 && k < recent.length;) {
    const x = recent[k]; if (x === item || inUse(x)) { k++; continue; }   // 刚解析的这只也留着：对战组队时在用的不止 6 只，轮到它时它还没进队
    x.player?.dispose?.(); x.player = x.data = null; recent.splice(k, 1);
  }
}
const prepare = async item => { item.data ||= await loadData(item); touch(item); return item.data; };
const ensurePlayer = item => item.player ||= (item.kind === 'pet' ? petPlayer : clothPlayer)(item.data);   // 调用前要先 prepare
const placeMoves = () => { const b = $('petinfo'); $('moves').style.top = mobile.matches && b.offsetHeight ? b.offsetTop + b.offsetHeight + 6 + 'px' : ''; };   // 手机上技能面板和属性那一栏一样宽，从它下面开始，不挡住里面的「资料」和进化、皮肤
async function open(item, el) {
  closeShow(); closePeek();   // 正开着玩法或资料面板时在列表里点了一只：退出再看它
  setTab('play');   // 手机上选完精灵直接切到播放页
  if (state.mode === 'battle') {
    try { await prepare(item); } catch (e) { return void ($('info').textContent = `${item.id} 解析失败：${e.message}`); }
    return battle.assign(item);
  }
  if (state.cur !== item && state.hue) setHue(0);
  state.cur = item; markViewed(item);
  document.querySelectorAll('.item, .recents button').forEach(e => e.classList.toggle('on', e._item === item));
  $('info').textContent = '解析中…';
  await new Promise(r => setTimeout(r, 20));
  if (state.mode !== 'view') return;   // 等待期间切到了对战
  try {
    await prepare(item);
    if (state.cur !== item || state.mode !== 'view') return;   // 解析期间又点了别的
    state.player = ensurePlayer(item); syncEmpty();
    state.zoom = 1; state.pan = [0, 0]; $('zoomv').textContent = '100%';
    const pi = item.kind === 'pet' && petInfo(item.id), box = $('petinfo'); box.textContent = '';
    if (pi) {   // 属性和种族值
      if (pi.type) box.appendChild(Object.assign(document.createElement('b'), { textContent: typeName(pi.type) }));
      for (const [k, v] of [['体力', pi.hp], ['攻击', pi.atk], ['防御', pi.def], ['特攻', pi.spa], ['特防', pi.spd], ['速度', pi.spe]]) {
        const e = document.createElement('span'); e.innerHTML = '<i></i>'; e.firstChild.textContent = k; e.append(v); box.appendChild(e);
      }
    }
    const soul = pi && soulOf(item.id), count = renderMoves(pi || null, soul);
    // 面板打开时才去取说明文字，取到后把列表重画一遍（期间切到了别的精灵就不画）
    const withText = () => state.movesOpen && !window.SEER_TEXT && loadText().then(ok => ok && state.cur === item && renderMoves(pi, soulOf(item.id)));
    if (count) { const b = Object.assign(document.createElement('button'), { textContent: (soul ? '魂印 · ' : '') + `技能 ${count}` }); b.onclick = () => { $('moves').hidden = !$('moves').hidden; state.movesOpen = !$('moves').hidden; placeMoves(); withText(); }; box.appendChild(b); $('moves').hidden = !state.movesOpen; withText(); }
    if (pi) box.appendChild(Object.assign(document.createElement('button'), { textContent: '资料', title: '种族值、克制、魂印、全部技能', onclick: () => peek(item.id) }));
    renderLinks(item, box); placeMoves();
    state.title = (item.kind === 'pet' ? '精灵 ' : '装扮 ') + label(item);
    pickSeq(0); syncView();
  } catch (e) { $('info').textContent = `${item.id} 解析失败：${e.message}`; }
}
// 进化链和皮肤：从数据里把同一条进化线、同一只精灵的各个皮肤串起来
const SKINS_OF = {}, EVO_FROM = {};
for (const [sid, v] of Object.entries(DATA.skins)) (SKINS_OF[v[1]] ??= []).push(sid);
for (const [id, v] of Object.entries(DATA.evo || {})) EVO_FROM[v[0]] ??= id;
function evoChain(id) {
  let root = String(id), g = 0; while (EVO_FROM[root] && g++ < 10) root = String(EVO_FROM[root]);
  const out = [root]; g = 0; while (DATA.evo?.[out.at(-1)] && g++ < 10) out.push(String(DATA.evo[out.at(-1)][0]));
  return out;
}
function renderLinks(item, box) {
  if (item.kind !== 'pet') return;
  const base = String(petKey(item.id)), chain = evoChain(base), skins = SKINS_OF[base] || [];
  const btn = (id, text) => {   // 已导入的直接切过去；没导入的去左侧把它搜出来
    const x = library.get('pet:' + id), b = Object.assign(document.createElement('button'), { className: 'lnk' + (String(id) === item.id ? ' cur' : '') + (x ? '' : ' off'), textContent: text });
    b.title = x ? '点击查看' : petInfo(id) ? '还没导入，点击看它的资料' : '还没导入';
    b.onclick = () => { if (x) { link = null; open(x); } else if (petInfo(id)) peek(id); else focusSearch(String(id)); };
    return b;
  };
  const row = (label, nodes) => { const d = Object.assign(document.createElement('div'), { className: 'links' }); d.append(Object.assign(document.createElement('i'), { textContent: label }), ...nodes); box.appendChild(d); };
  if (chain.length > 1) row('进化', chain.flatMap((id, k) => [...(k ? [Object.assign(document.createElement('em'), { textContent: `Lv.${DATA.evo[chain[k - 1]][1]} →` })] : []), btn(id, petName(id) || id)]));
  if (skins.length) row('皮肤', [btn(base, '原版'), ...skins.map(sid => btn(sid, DATA.skins[sid][0]))]);
}
/* ---------- 头像：官方把 200×200 的头像十只左右打成一包，和动画一样经本站转发取回（pkg/head/<文件名>，没有转发的地方就没有头像）。
   一包取一次，里面每只的都留着；对照表 heads.json 第一次看资料时才取 ---------- */
let headIndex;   // 精灵编号 → 头像包的文件名
const headSrc = new Map(), headPack = new Map(), BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';   // 1×1 透明图：没有地址的图片浏览器会画一圈边，像图片坏了
function headUrl(t) {
  const c = Object.assign(document.createElement('canvas'), { width: t.m_Width, height: t.m_Height }), px = Unity.decodeTexture(t), img = new ImageData(c.width, c.height), row = c.width * 4;
  for (let y = 0; y < c.height; y++) img.data.set(px.subarray((c.height - 1 - y) * row, (c.height - y) * row), y * row);   // 贴图的第一行是底边
  c.getContext('2d').putImageData(img, 0, 0); return c.toDataURL('image/webp', .9);
}
async function headOf(id) {
  if (!relay) return;
  headIndex ||= fetch('heads.json').then(r => r.json()).then(j => Object.fromEntries(Object.entries(j.heads).flatMap(([hash, ids]) => ids.map(i => [i, hash])))).catch(() => ({}));
  const hash = (await headIndex)[id]; if (!hash) return null;   // null：这只没有头像；下面取失败是 undefined
  if (!headPack.has(hash)) headPack.set(hash, fetch('pkg/head/' + hash).then(async r => {
    if (!r.ok) throw new Error(r.status);
    for (const n of Unity.readBundle(new Uint8Array(await r.arrayBuffer()))) { const sf = Unity.readSerialized(n.data); for (const o of sf.objects.values()) if (o.classID === 28) { const t = sf.read(o); headSrc.set(t.m_Name, headUrl(t)); } }
  }).catch(() => void headPack.delete(hash)));   // 没取到：这次不显示，下次打开资料再试
  await headPack.get(hash); return headSrc.get(String(id));
}
/* ---------- 资料面板：还没导入的精灵没有动画，但名称、属性、种族值、技能和魂印是内置的，点开先看资料，不用先下载 ---------- */
let peekFrom = null, shut = false;   // peekFrom：打开资料前在哪个页签（手机上关掉要回去）；shut：正在整个关掉，退到的那一格即使还是资料也不再打开
const under = e => { e.style.top = document.querySelector('.top').offsetHeight + 'px'; };   // 图鉴和资料面板：盖住标题栏以下的整块（舞台连同进度条、对战面板）
function closePeek() { if (!state.peek) return; state.peek = peekFrom = null; $('peek').hidden = true; document.body.classList.remove('peek'); idleTitle(); }
// × 和 Esc：退回打开资料之前的那一格历史，地址里的编号跟着去掉（不然刷新又弹出来），手机上回到原来的页签
function shutPeek() { if (!state.peek) return; const from = peekFrom, n = history.state?.peek; closePeek(); setTab(from); shut = true; if (n) history.go(-n); else onPop(); }
// 浏览器的后退 / 前进、手改地址：先收起资料，再按地址走（上一只的资料、已导入的精灵，或什么都不开）
function onPop() {
  const from = peekFrom, back = history.state?.tab; closePeek(); $('daily').hidden = true; link = null; let t = readLink();
  if (shut && t && !linkReady(t)) { history.replaceState(null, '', location.pathname + location.search); t = null; }
  shut = false;
  if (t) followLink(t); else { showGallery(false); if (state.mode === 'battle') setMode('view'); else writeLink(); }   // 退到的那一格什么都没开：之后才进的图鉴、对战一起退出；正放着的动画留着，地址跟上它。总之画面和地址要对得上
  const tab = from || back || (t ? '' : 'list');   // 回到打开资料前、点「播放」前的页签；什么都没开的那一格回精灵库
  if (state.peek) peekFrom = from || peekFrom; else if (tab) setTab(tab);
}
addEventListener('popstate', onPop);
addEventListener('keydown', e => { if (e.key === 'Escape') shutPeek(); });
function peek(id) {
  id = String(id); const pi = petInfo(id); if (!pi) return focusSearch(id);
  const have = library.get('pet:' + id), keep = state.mode === 'battle' || (have && state.cur === have), was = state.peek;   // keep：地址不动，它已经是对战的队伍，或就是底下正放着的这只
  if (!was) peekFrom = document.body.classList.contains('tab-list') ? 'list' : 'play';
  const dex = state.gallery; closeShow(); showGallery(false); if (dex) history.replaceState(null, '', '#gallery');   // 从图鉴点进来的：后退和 × 都回图鉴
  setTab('play');
  const box = $('peek'), el = (tag, className = '', textContent = '') => Object.assign(document.createElement(tag), { className, textContent });
  const sec = (title, ...nodes) => { const s = el('section'); s.append(el('h3', '', title), ...nodes); box.appendChild(s); return s; };
  if (state.peek !== id) box.scrollTop = 0;
  state.peek = id; box.hidden = false; under(box); box.textContent = ''; document.body.classList.add('peek');
  box.focus({ preventScroll: true });   // 焦点挪到资料上：不然还留在被盖住的按钮上，空格和方向键滚不动它
  $('title').textContent = `资料 ${id} ${petName(id) || ''}`; // 新开一格历史并记下连开了几只：浏览器后退是回上一只或收起资料，而不是离开网站。
  // 对战时地址留给双方的队伍：只在打开时压一格、地址不变，也不把这只记成「导入后自动打开」
  if (keep ? !was : location.hash !== '#' + id) history.pushState({ peek: (history.state?.peek || 0) + 1 }, '', keep ? location.href : '#' + id);
  if (!keep && !grabbing.has(id)) link = readLink();   // 地址带上这只：能分享给别人，导入后也会自动打开。正在取回的除外：打不打开由 grab 决定，说明文字晚到重画时别再设回来
  const sk = DATA.skins[id], tkeys = (DATA.types[pi.type] || []).slice(1), head = el('header'), tags = el('p', 'tags'), x = Object.assign(el('button', 'x', '×'), { title: '关闭（Esc）', onclick: shutPeek });
  (typeName(pi.type) || '').split(' ').filter(Boolean).forEach((t, i) => { const e = el('i', 't', t); e.style.background = TYPE_COLOR[tkeys[i]] || ''; tags.appendChild(e); });
  for (const t of petMarks(id)) tags.appendChild(el('i', '', t));
  head.append(el('small', '', `${sk ? '皮肤 · 原精灵 ' + (DATA.pets[sk[1]]?.[0] || sk[1]) : '精灵'} · No.${id}`), el('h2', '', petName(id) || id), tags);
  if (relay) { const hd = Object.assign(el('img', 'hd'), { alt: '', src: BLANK }); head.prepend(hd); headOf(id).then(src => src ? hd.src = src : src === null && hd.remove()); }   // 头像的位置先占着，免得取到时名字跳一下；这只没有头像才撤掉，一时没取到就留着空位
  const get = el('div', 'get'), url = petUrl(id);
  if (have) {   // 已经在浏览器里了：不再劝取回，给回动画的路
    const b = Object.assign(el('button'), { innerHTML: PLAY, onclick: () => state.cur === have && state.mode === 'view' ? shutPeek() : openGrabbed(have) }); b.append('看动画'); get.append(b, el('span', '', '它的动画已经在你的浏览器里，可以播放、对战、导出动图'));
  } else if (url) {
    const a = Object.assign(el('a'), { href: url, target: '_blank', rel: 'noopener noreferrer', download: '', onclick: () => askPick(id) }), mb = (HASH.pets[id][1] / 1048576).toFixed(1) + ' MB';
    if (relay) {   // 能转发：点一下取回并播放，下载链接退到说明里
      const b = Object.assign(el('button'), { innerHTML: PLAY, onclick: () => grab(id) }), tip = el('span', '', `这一页是内置的资料。点「播放」从官方取回它的动画（${mb}），存在你的浏览器里，之后还能对战、导出动图。也可以`);
      b.dataset.grab = id; b.append(''); grabShow(b, id); a.textContent = '下载资源包'; tip.append(a, '自己导入'); get.append(b, tip);
    } else {
      a.innerHTML = DL; a.append('下载资源包，看它的动画', el('small', '', mb));
      get.append(a, el('span', '', '这一页是内置的资料。动画在官方的资源包里，下载后导入，就能播放、对战、导出动图'));
    }
  } else get.append(el('span', '', '官方清单里暂时没有这只的资源包，只能看资料'));
  box.append(x, head, get);
  const stats = [['体力', pi.hp], ['攻击', pi.atk], ['防御', pi.def], ['特攻', pi.spa], ['特防', pi.spd], ['速度', pi.spe]].filter(s => s[1] > 0);
  if (stats.length) {
    const st = el('div', 'stats');
    for (const [k, v] of stats) { const r = el('div'); r.append(el('span', '', k), el('b', '', v), el('i')); r.lastChild.style.setProperty('--w', Math.min(100, v / 1.8) + '%'); st.appendChild(r); }
    sec('种族值 · 总和 ' + stats.reduce((a, s) => a + s[1], 0), st);
  }
  if (tkeys.length) { const w = el('div', 'weak'); weakRows(tkeys, w); sec('别的属性打它是几倍', w); }
  const rel = el('div'); renderLinks({ kind: 'pet', id }, rel); if (rel.children.length) sec('进化和皮肤', rel);
  const soul = soulOf(id), ms = movesOf(pi);
  if (soul) box.appendChild(soulBox(soul));
  if (ms.length) { const g = el('div', 'moves'); for (const m of ms) g.appendChild(Object.assign(skillCard(m, { detail: true, sub: moveSub(m) }), { disabled: true })); sec(`技能 · ${ms.length} 个`, g); }
  if (!window.SEER_TEXT) loadText().then(ok => ok && state.peek === id && peek(id));   // 技能效果和魂印的说明文字是另一个文件，取到后重画一遍
}
// 缩略图：滚动到可见才生成，排队逐个处理。精灵用待机第一帧，画完立刻释放贴图，避免十几张大图同时占显存
const THUMB = 160;   // 列表里显示得小，图鉴里显示得大，按大的生成
// 一张图里不透明部分的外框
function alphaBox(c) {
  const W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? { x: 0, y: 0, w: W, h: H } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
// 把一个动画的待机第一帧画成 S×S 的透明底图：缩略图用小的，海报用大的。
// tight：动作的范围通常比精灵本身大很多（留给特效），先画一张小的量出精灵实际占的位置，再对准它重画，让精灵撑满画面
function snap(x, data = x.data, S = THUMB, tight = false, hue = 0) {
  if (x.kind === 'cloth') { const c = document.createElement('canvas'); c.width = c.height = S; (x.player || clothPlayer(data)).draw(0, 0, c); return c; }
  const p = x.player || petPlayer(data), si = Math.max(0, p.seqs.indexOf('standby')), [x0, y0, x1, y1] = p.box(si), cv = $('gl');
  const shot = (S, cx, cy, k) => {
    const c = document.createElement('canvas'); c.width = c.height = S;
    if (cv.width < S || cv.height < S) { cv.width = Math.max(cv.width, S); cv.height = Math.max(cv.height, S); }
    gl.viewport(0, 0, S, S); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, S, S); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    p.paint(si, 0, [cx, cy, k, k], 0, 1, 0, hue);
    const px = new Uint8Array(S * S * 4), img = new ImageData(S, S);
    gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.disable(gl.SCISSOR_TEST);
    for (let y = 0; y < S; y++) img.data.set(px.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
    c.getContext('2d').putImageData(img, 0, 0);
    return c;
  };
  let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, k = 1.8 / Math.max(x1 - x0, y1 - y0);
  if (tight) { const T = 256, b = alphaBox(shot(T, cx, cy, k)); cx += ((b.x + b.w / 2) / T * 2 - 1) / k; cy += (1 - (b.y + b.h / 2) / T * 2) / k; k *= 1.84 / (Math.max(b.w, b.h) / T * 2); }
  const c = shot(S, cx, cy, k);
  if (p !== x.player) p.dispose();
  if (state.mode === 'view') state.player ? render() : glBegin();   // 借用了舞台画布的一角，画完还原
  return c;
}
const makeThumb = (x, data) => snap(x, data).toDataURL('image/webp', .85);   // WebP 带透明又小；不支持的浏览器会自动退回 PNG
// 缩略图存一份在浏览器里：生成一张要把整个资源包读进来解析，几千只精灵每次打开都重来太慢
const thumbCache = new Map(), thumbKey = x => `t:${x.kind}:${x.id}:${x.file.size}`, useThumb = x => x.thumb ||= thumbCache.get(thumbKey(x));
