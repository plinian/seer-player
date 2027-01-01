// 冒烟测试：用无头 Chrome 把页面真的跑一遍 —— 导入两只精灵，过一遍预览、导出、筛选、对战和各个玩法，有一项不对就以非零状态退出。
// 用法：node tools/smoke.js [只跑名字里含这段文字的检查]      需要 Node 22+ 和 Chrome（路径可以用环境变量 CHROME 指定）
// 精灵资源包本地 downloads/pets/ 里有就用，没有则按 hashes.js 从官方地址下载到系统临时目录，官方连不上时改从线上的转发取（仓库不带素材）
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), PETS = [70, 3437], BASE = 'https://newseer.61.com/Assets/WebGL/', only = process.argv[2] || '';
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 取一个官方的包。官方地址从 GitHub 的机器上时常连不上：试三次，还不行就改从线上的转发取（同一份文件，带上页面请求自带的那个头）
const net = fetch, get = async (url, headers) => { const r = await net(url, { headers }); if (!r.ok) throw new Error(`下载失败 ${r.status}：${url}`); return Buffer.from(await r.arrayBuffer()); };
const retry = async (fn, n = 3) => { for (let i = 1; ; i++) try { return await fn(); } catch (e) { if (i >= n) throw e; await sleep(5000 * i); } };
const download = (pkg, hash) => retry(() => get(`${BASE}${pkg}/${hash}`)).catch(() => get(`https://seer.erupt.xyz/pkg/${pkg === 'DefaultPackage' ? 'head/' : ''}${hash}`, { 'sec-fetch-site': 'same-origin' }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

// 下面这个函数在页面里执行。check(名称, 是否通过, 说明) 记一条结果；页面里的顶层变量（state、library、battle…）可以直接用
async function inPage(petIds, only) {
  const out = [], sleep = ms => new Promise(r => setTimeout(r, ms)), $ = id => document.getElementById(id);
  const check = (name, ok, detail = '') => out.push({ name, ok: !!ok, detail: String(detail) });
  const until = async (fn, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (fn()) return true; return false; };
  const saved = [], create = URL.createObjectURL; URL.createObjectURL = b => { saved.push(b); return create.call(URL, b); };   // 截住「保存文件」
  const decode = async blob => { const d = new ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type }); await d.tracks.ready; const f = await d.decode({ frameIndex: 0 }), c = new OffscreenCanvas(f.image.displayWidth, f.image.displayHeight), g = c.getContext('2d'); g.drawImage(f.image, 0, 0); return { frames: d.tracks.selectedTrack.frameCount, px: g.getImageData(0, 0, c.width, c.height).data, corner: [...g.getImageData(2, 2, 1, 1).data] }; };
  const pixels = (cv, x = 0, y = 0, w = cv.width, h = cv.height) => { const c = new OffscreenCanvas(cv.width, cv.height), g = c.getContext('2d'); g.drawImage(cv, 0, 0); return g.getImageData(x, y, w, h).data; };
  const count = (d, f) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (f(d[i], d[i + 1], d[i + 2], d[i + 3])) n++; return n; };
  const avg = d => { const s = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; } return s.map(v => Math.round(v / (n || 1))); };
  const fun = k => document.querySelector(`#funbtn + div [data-k=${k}]`).click(), ui = () => [...$('showui').children], btn = t => ui().find(b => b.textContent === t);
  const tests = {
    async 导入() {
      const files = await Promise.all(petIds.map(async id => new File([await (await fetch('/__pet/' + id)).blob()], 'pet' + id)));
      check('技能数据在后台加载到位', await until(() => Object.keys(DATA.learn).length > 1000 && Object.keys(DATA.moves).length > 10000), `${Object.keys(DATA.learn).length} 只 / ${Object.keys(DATA.moves).length} 个技能`);
      await addFiles(files); await sleep(300);
      check('导入两只精灵', petIds.every(id => library.has('pet:' + id)), [...library.keys()]);
    },
    async 预览() {
      const x = library.get('pet:' + petIds[1]); await open(x); await until(() => state.player && state.cur === x);
      setPlaying(false); state.frame = 0; render();
      check('预览画出了精灵', count(pixels($('gl')), (r, g, b, a) => a > 200) > 2000);
      check('标题是精灵名', $('title').textContent.includes(petName(x.id)), $('title').textContent);
      check('技能面板有内容', petInfo(x.id).moves.length > 3 && /技能 \d+/.test($('petinfo').textContent), $('petinfo').textContent.slice(-12));
      check('技能卡上有词条', document.querySelectorAll('#moves .skill .tags i').length > 0, document.querySelector('#moves .skill .tags')?.textContent);
      const so = soulOf(x.id); check('有魂印的精灵列出魂印', !so || document.querySelector('#moves .soul .tags').children.length === so.tags.length && /魂印/.test($('petinfo').textContent), so ? so.tags : '这只没有魂印');
      pickSeq(state.player.seqs.indexOf('attack'));
      const marks = [...document.querySelectorAll('#marks i')];
      check('攻击动作有命中标记', marks.length >= 1 && marks[0].title.includes('命中'), marks.map(m => m.title));
      marks[0]?.click(); check('点标记跳到命中帧', state.player.labels(state.seq, state.frame).includes('action_hit'), state.frame);
      pickSeq(state.player.seqs.indexOf('standby')); state.frame = 0; render();
    },
    async 技能数据晚到() {   // 模拟「精灵先打开、技能数据后到」：先清空再打开，然后让它到
      const keep = { moves: DATA.moves, pri: DATA.pri, fx: DATA.fx, learn: DATA.learn }, x = state.cur;
      Object.assign(DATA, { moves: {}, pri: {}, fx: {}, learn: {} }); await open(x); await until(() => state.player && !/解析中/.test($('info').textContent)); await sleep(200);
      const before = /技能 \d+/.test($('petinfo').textContent); pickSeq(state.player.seqs.indexOf('sa'));
      window.SEER_MOVES = keep; useMoves(); await until(() => /技能 \d+/.test($('petinfo').textContent), 4000); await sleep(200);
      check('技能数据晚到也能补上', !before && /技能 \d+/.test($('petinfo').textContent) && state.player.seqs[state.seq] === 'sa', `之前有技能按钮=${before}，现在=${$('petinfo').textContent.slice(-10)}，动作=${state.player.seqs[state.seq]}`);
      setPlaying(false); pickSeq(state.player.seqs.indexOf('standby')); state.frame = 0; render();
    },
    async 换色和背景() {
      const a0 = avg(pixels($('gl'))); $('hue').value = 140; $('hue').oninput({ target: $('hue') }); const a1 = avg(pixels($('gl')));
      check('换色后颜色变了', Math.abs(a0[0] - a1[0]) + Math.abs(a0[2] - a1[2]) > 20, `${a0} → ${a1}`);
      $('hue').value = 360; $('hue').oninput({ target: $('hue') }); check('转满 360 度回到原色', avg(pixels($('gl'))).every((v, i) => Math.abs(v - a0[i]) <= 2));
      $('hue0').click(); check('还原', state.hue === 0);
      document.querySelector('#bgbox [data-bg="#00b140"]').click();
      check('绿幕画进了画布', String([...pixels($('gl'), 3, 3, 1, 1)]) === '0,177,64,255', [...pixels($('gl'), 3, 3, 1, 1)]);
      document.querySelector('#bgbox [data-bg=""]').click(); check('默认背景是透明的', pixels($('gl'), 3, 3, 1, 1)[3] === 0);
    },
    async 参考线和沉浸() {
      $('guideon').checked = true; $('guideon').onchange({ target: $('guideon') });
      const G = $('guide'); check('参考线显示出来', !G.hidden && parseInt(G.children[0].style.width) > 50 && G.children[3].textContent.includes('整段'), G.children[3].textContent);
      $('guideon').checked = false; $('guideon').onchange({ target: $('guideon') });
      document.body.classList.add('zen'); check('沉浸时藏起侧栏和顶栏', getComputedStyle(document.querySelector('aside')).display === 'none' && getComputedStyle(document.querySelector('.top')).display === 'none'); document.body.classList.remove('zen');
    },
    async 导出() {
      pickSeq(state.player.seqs.indexOf('hited')); const n = state.player.len(state.seq);
      for (const kind of ['gif', 'webp']) {
        saved.length = 0; await exportAnim(kind, 120); const f = saved[0] && await decode(saved[0]);
        check(`导出 ${kind} 能解码`, f && f.frames === n && count(f.px, (r, g, b, a) => a > 200) > 300, f ? `${f.frames} 帧 / 应为 ${n}` : '没有文件');
      }
      saved.length = 0; await exportAnim('png'); check('导出 PNG 序列（zip）', saved[0]?.type === 'application/zip' && saved[0].size > 1000, saved[0]?.size);
      pickSeq(0); state.frame = 0; render();
    },
    async 海报和资料卡() {
      for (const v of ['poster', 'card', 'compare']) { document.querySelector(`#views [data-v=${v}]`).click(); await sleep(900); check(`${VIEW_NAME[v]}画出来了`, count(pixels($('poster'), 800, 200, 600, 500), (r, g, b) => Math.max(r, g, b) > 150) > 2000); }
      document.querySelector('#views [data-v=anim]').click(); await sleep(100);
    },
    async 筛选() {
      const rows = () => document.querySelectorAll('#list .item').length, pick = v => { $('fcat').value = v; $('fcat').onchange({ target: $('fcat') }); return [...document.querySelectorAll('#list h3')].map(h => h.textContent).join('|'); };
      for (const [v, name] of [['fee', '年费'], ['month', '包月'], ['peak', '巅峰圣战'], ['stage', '专属关卡'], ['boss', 'Boss'], ['female', '雌'], ['2026', '2026 年']]) { const h = pick(v); check(`分类「${name}」筛得出东西`, rows() > 0 && $('fcat').value === v, h); }
      const news = HASH?.news?.[0]; if (news) { pick(news.version); check('最近更新筛得出东西', rows() > 0); }
      check('顶栏有 GitHub 入口', $('gh').href === 'https://github.com/plinian/seer-player' && $('gh').target === '_blank' && $('gh').getBoundingClientRect().width > 20 && $('gh').firstChild.getBoundingClientRect().width < 24, $('gh').href);
      pick(''); $('q').value = '雷伊'; renderList(); check('搜索「雷伊」', [...document.querySelectorAll('#list .item b:first-child')].some(b => b.textContent === '雷伊')); $('q').value = ''; renderList();
    },
    async 能力值() {
      const base = calcStats(70); check('没配置时按原来的算法', base.atk === petInfo(70).atk * 2 + 99 && base.hp === petInfo(70).hp * 2 + 204, JSON.stringify(base));
      const st = calcStats(70, { n: NATURES.findIndex(n => n[0] === '固执'), iv: 31, ev: [0, 255, 0, 0, 0, 255] });
      check('固执 + 攻击 255 的雷伊', st.atk === Math.floor((petInfo(70).atk * 2 + 31 + 63 + 5) * 1.1) && st.spa === Math.floor((petInfo(70).spa * 2 + 31 + 5) * .9), JSON.stringify(st));
    },
    async 克制表() {
      openChart(); const N = TYPES1.length, G = $('chartgrid'), cell = (a, d) => G.children[(TYPES1.findIndex(t => t[0] === a) + 1) * (N + 1) + TYPES1.findIndex(t => t[0] === d) + 1];
      check('克制表：火打草是克制', cell('火', '草').classList.contains('x2')); check('克制表：电打地面无效', cell('电', '地面').classList.contains('x0'));
      check('克制表行列对齐', G.children.length === (N + 1) * (N + 1), G.children.length); $('chart').hidden = true;
    },
    async 每日一猜() {   // 不用导入精灵；固定在第 1 期，免得每天跑出来的不一样
      const hash = location.hash, now = Date.now, D = $('daily'), keep = localStorage.getItem(DAILY_KEY), at = no => Date.now = () => (DAILY_DAY1 + no - 1) * 864e5 + 4 * 36e5, type = v => { $('dq').value = v; $('dq').oninput(); };
      at(1); Object.assign(daily, { no: 0, tries: [], win: 0, streak: 0 }); dailyBar(); setTab('list'); $('dailybar').click();
      const ans = dailyId(1), wrong = dailyPool.filter(k => k !== ans), pick = id => { type(id); [...$('dlist').children].find(b => b.querySelector('small')?.textContent.startsWith('#' + id + ' '))?.click(); };
      check('每日一猜：点开压一格历史，题库一轮之内不重复', !D.hidden && location.hash === '#daily' && history.state?.daily === 1 && new Set(dailyPool.map((_, i) => dailyId(i + 1))).size === dailyPool.length, dailyPool.length);
      type('没有这只精灵'); check('每日一猜：搜不到时说明题库范围', !$('dlist').querySelector('button') && /1500/.test($('dlist').textContent));
      check('每日一猜：没猜过时给三只可以直接点', [...$('dhint').querySelectorAll('button')].map(b => b.textContent).join() === '雷伊,盖亚,谱尼', $('dhint').textContent);
      const found = ['布布种子', '伊优', '小火猴', '皮皮'].map(q => { type(q); return $('dlist').querySelectorAll('button').length; }); type('小火猴');
      check('每日一猜：搜还能进化的精灵，给出它的最终形态', found.every(n => n > 0) && $('dlist').textContent.includes('烈焰猩猩'), `${found} ${$('dlist').textContent}`);
      check('每日一猜：提示在弹窗之上', +getComputedStyle($('toast')).zIndex > +getComputedStyle(D).zIndex, getComputedStyle($('toast')).zIndex);
      pick(wrong[0]); const m = dailyMarks(wrong[0]), d = +ans - wrong[0];
      check('每日一猜：猜错给出六列提示，箭头指向答案', daily.tries.length === 1 && document.querySelectorAll('#drows > div:not(.h) > i').length === 6 && m[1][2] === (d > 0 ? '↑' : '↓') && dailyMarks(ans).every(x => x[1] === 'hit' && !x[2]), JSON.stringify(m));
      type(wrong[0]); check('每日一猜：猜过的不再列出来', ![...$('dlist').querySelectorAll('small')].some(e => e.textContent.startsWith('#' + wrong[0] + ' ')));
      for (const id of wrong.slice(1, 4)) pick(id);
      check('每日一猜：错四次出模糊的头像', await until(() => $('dhint').querySelector('img')?.naturalWidth === 200, 30000) && getComputedStyle($('dhint').querySelector('img')).filter === 'blur(11px)', $('dhint').innerHTML.slice(0, 80));
      pick(wrong[4]); pick(wrong[5]); check('每日一猜：错六次给第一个字', $('dhint').textContent.includes(`「${petName(ans)[0]}」`), $('dhint').textContent);
      pick(ans); check('每日一猜：猜中，记进度，战绩里没有答案', dailyWon() && $('dq').hidden && $('dhint').textContent.includes('第 7 次猜中') && JSON.parse(localStorage.getItem(DAILY_KEY)).streak === 1 && dailyText().split('\n').length === 9 && !dailyText().includes(petName(ans)), dailyText());
      at(2); dailyBar(); check('每日一猜：第二天换题，连续天数还在', daily.no === 2 && !daily.tries.length && $('dailybar').textContent.includes('连续 1 天') && dailyId(2) !== ans, $('dailybar').textContent);
      dailyGuess(dailyId(2)); check('每日一猜：第二天又猜中，连续 2 天', daily.streak === 2 && $('dhint').textContent.includes('连续 2 天'), $('dhint').textContent);
      at(4); dailyBar(); check('每日一猜：断了一天，连续清零', !$('dailybar').textContent.includes('连续'), $('dailybar').textContent);
      for (const id of dailyPool.filter(k => k !== dailyId(4)).slice(0, 8)) dailyGuess(id); check('每日一猜：八次用完给出答案', dailyOver() && !dailyWon() && $('dhint').textContent.includes(petName(dailyId(4))) && dailyText().includes('X/8'), $('dhint').textContent);
      $('dhint').querySelector('.pri').click(); const peeked = D.hidden && state.peek === dailyId(4); history.back(); await until(() => !D.hidden);
      check('每日一猜：看答案的资料，后退回到结果', peeked && !D.hidden && !state.peek && location.hash === '#daily', `${peeked} ${location.hash}`);
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await until(() => location.hash !== '#daily'); await sleep(100);
      check('每日一猜：关掉后地址还原，回到精灵库', D.hidden && location.hash === hash && document.body.classList.contains('tab-list'), location.hash);
      history.replaceState(null, '', '#daily'); await followLink(); const direct = !D.hidden; $('dailyx').click(); check('每日一猜：从链接直接进来也能关掉，留在站内', direct && D.hidden && location.hash !== '#daily', location.hash);
      Date.now = now; keep ? localStorage.setItem(DAILY_KEY, keep) : localStorage.removeItem(DAILY_KEY); history.replaceState(null, '', hash || location.pathname);
    },
    async 图鉴() {   // 没导入的也在里面：头像只取看得见的，点开看资料，后退回到原来的位置
      const G = $('gallery'), hash = location.hash, real = headOf, asked = [], cards = () => [...document.querySelectorAll('.gcard')], sort = v => { $('gsort').value = v; $('gsort').onchange({ target: $('gsort') }); };
      headOf = async id => { asked.push(id); return BLANK + '#' + id; };
      const was = $('gsort').value; showGallery(true); sort('new');
      const all = parseInt($('gcount').textContent), fresh = cards().find(c => !c._item);
      check('图鉴：没导入的精灵也列出来，已导入的另外报数', all > 4000 && !!fresh && $('gcount').textContent.includes(`已导入 ${petIds.length} 只`), $('gcount').textContent);
      await until(() => asked.length); await sleep(300);
      check('图鉴：头像只取看得见的那几张', asked.length > 0 && asked.length < cards().length && fresh.firstChild.src.endsWith('#' + fresh._id), `${asked.length} / ${cards().length}`);
      sort('total'); const v = cards().map(c => statOf(c._id, 'total'));
      check('图鉴：按种族值排从高到低，没导入的皮肤不重复占位', v.every((x, i) => !i || v[i - 1] >= x) && !cards().some(c => !c._item && DATA.skins[c._id]), v.slice(0, 5));
      G.scrollTop = 3000; await sleep(300); const top = G.scrollTop, c = cards().find(c => !c._item && c.offsetTop > top); c.click();
      const shown = state.peek === c._id && !state.gallery; history.back(); await until(() => state.gallery && !state.peek);
      check('图鉴：点没导入的看资料，后退回到图鉴原来的位置', shown && top > 1000 && G.scrollTop === top && location.hash === '#gallery', `${top} → ${G.scrollTop} ${location.hash}`);
      cards()[0].click(); document.querySelector('#peek .x').click(); await until(() => state.gallery);
      check('图鉴：资料点 × 也回到图鉴', state.gallery && !state.peek && $('title').textContent === '图鉴', $('title').textContent);
      const star = cards().find(c => !c._item); star.querySelector('.gfav').click(); $('ffav').checked = true; $('ffav').onchange({ target: $('ffav') });
      check('没导入的也能收藏，按收藏筛得出来', cards().some(c => c._id === star._id) && [...document.querySelectorAll('#list a.item.get')].some(a => a.href === petUrl(star._id)), $('gcount').textContent);
      toggleFav({ kind: 'pet', id: star._id });
      const none = !$('gempty').hidden && $('gsearch').textContent === '筛选中'; $('gclear').click();
      check('图鉴：一只都没有时能一键清空筛选', none && $('gempty').hidden && !filt.fav && !$('ffav').checked && $('gsearch').textContent === '搜索', `${none} ${$('gcount').textContent}`);
      showGallery(false); history.replaceState(null, '', hash || location.pathname); setTab('play'); let pushed = 0; history.pushState = function (...a) { pushed++; return History.prototype.pushState.apply(this, a); }; document.querySelector('.mode [data-m=gallery]').click(); delete history.pushState;
      const inDex = state.gallery && pushed === 1; history.back(); await until(() => !state.gallery);
      check('图鉴：打开后按后退，留在站内，回到打开之前', inDex && !state.gallery && location.hash === hash && !document.body.classList.contains('tab-list'), `${inDex} ${location.hash}`);
      headOf = real; sort(was); showGallery(false); history.replaceState(null, '', hash || location.pathname);
    },
    async 资料面板() {   // 没导入的精灵：点行看资料，点「下载」才下载
      const cur = state.cur, hash = location.hash, id = Object.keys(HASH.pets).find(k => !library.has('pet:' + k) && petInfo(k)?.hp && movesOf(petInfo(k)).length > 3 && (soulOf(k) || !Object.keys(DATA.soul).length)), P = $('peek');   // 整套跑时前面的「技能数据晚到」会把魂印词条清掉，那时不挑有魂印的
      $('q').value = petName(id); renderList(); let row; while (!(row = [...document.querySelectorAll('#list a.item.get')].find(a => a.href === petUrl(id))) && listMore) listMore();   // 列表是分批画的，没画到就接着画
      if (!row) { $('q').value = ''; renderList(); return check('列表里有没导入的那一行', false, `${id} ${petName(id)} mine=${filt.mine} fav=${filt.fav} 行数=${document.querySelectorAll('#list a.item.get').length}`); }
      const click = el => { let pv; document.addEventListener('click', e => { pv = e.defaultPrevented; e.preventDefault(); }, { once: true }); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return pv; };   // 记下页面有没有拦住默认动作，再拦掉，免得真去下载
      setTab('list');
      check('点没导入的精灵：不下载，出资料面板', click(row.children[1]) === true && !P.hidden && P.querySelector('h2').textContent === petName(id), id + ' ' + P.querySelector('h2')?.textContent);
      check('资料面板：种族值、挨打倍率、魂印、技能都有', P.querySelectorAll('.stats div').length === 6 && P.querySelectorAll('.weak b').length > 0 && !!P.querySelector('.soul') === !!soulOf(id) && P.querySelectorAll('.moves .skill').length === movesOf(petInfo(id)).length, `${P.querySelectorAll('.stats div').length} / ${P.querySelectorAll('.weak b').length} / ${P.querySelectorAll('.moves .skill').length}`);
      check('资料面板：有下载入口，地址带上这只', P.querySelector('.get a')?.href === petUrl(id) && location.hash === '#' + id && $('title').textContent.includes(petName(id)), location.hash);
      check('资料面板：技能卡只是看的，点不了', [...P.querySelectorAll('.moves .skill')].every(b => b.disabled) && getComputedStyle(P.querySelector('.moves .skill')).opacity === '1');
      check('资料面板：名字旁边是官方头像（经本站转发取回）', await until(() => P.querySelector('header .hd')?.naturalWidth === 200, 30000), P.querySelector('header')?.innerHTML.slice(0, 120));
      { const has = await headIndex, bare = Object.keys(HASH.pets).find(k => !has[k] && petInfo(k)); check('没有头像的精灵：取不到就不显示', bare && await headOf(bare) === null && await headOf(id) === P.querySelector('header .hd').src, bare); }
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); check('Esc 关掉资料面板，标题还原', P.hidden && !state.peek && $('title').textContent === state.title, $('title').textContent);
      await until(() => location.hash === hash); check('关掉资料面板：地址回到打开之前，回到精灵库页签', location.hash === hash && P.hidden && document.body.classList.contains('tab-list'), location.hash);
      setTab('list'); click(row.children[1]); const depth = history.state?.peek; history.back(); await until(() => P.hidden);
      check('浏览器后退：收起资料面板，留在站内并回到精灵库页签', depth === 1 && P.hidden && !state.peek && location.hash === hash && document.body.classList.contains('tab-list'), depth + ' ' + location.hash);
      await followLink({ kind: 'pet', id, key: 'pet:' + id }); check('地址指向没导入的精灵：直接出资料', !P.hidden && state.peek === id);
      link = null; grabbing.set(id, 50); peek(id); const held = link === null; grabbing.delete(id); peek(id); check('取回途中资料重画：不会又记成「导入后自动打开」', held && link?.id === id, `${held} ${link?.id}`);
      render(); check('资料开着：底下的动画不把标题改回去，标题旁的动作按钮收起，焦点在资料上（空格、方向键能滚）', $('title').textContent.startsWith('资料 ' + id) && getComputedStyle($('seqs')).visibility === 'hidden' && document.activeElement === P, `${$('title').textContent} ${getComputedStyle($('seqs')).visibility} ${document.activeElement?.id}`);
      { const z = state.zoom, pan = String(state.pan), ev = t => { const e = new t.constructor(t.type, t); return !P.querySelector('h2').dispatchEvent(e); };   // 底下正放着别的精灵时，资料面板上的滚轮、拖动、空格都归面板
        const wheel = ev(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })); P.querySelector('h2').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: 600, clientY: 300, bubbles: true })); $('stage').dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 640, clientY: 340, bubbles: true })); $('stage').dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, bubbles: true }));
        { const r = P.getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect(), t = document.querySelector('.top').getBoundingClientRect(), at = e => { const b = e.getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); };   // 面板是独立的一层：进度条、播放按钮都被它盖住，从哪起手都滚的是它
          check('资料面板独立于播放器：从标题栏下沿盖到底，进度条和播放按钮都在它下面', !$('stage').contains(P) && Math.abs(r.top - t.bottom) < 1 && Math.abs(r.bottom - m.bottom) < 1 && P.contains(at($('play'))) && P.contains(at($('frame'))), `${Math.round(r.top)}/${Math.round(t.bottom)} ${Math.round(r.bottom)}/${Math.round(m.bottom)} ${at($('play'))?.id} ${at($('frame'))?.id}`); }
        const playing = state.playing, key = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }); document.body.dispatchEvent(key);
        check('资料面板上滚轮、拖动、空格：滚的是面板，不缩放、不拖动、不暂停底下的动画', !!state.player && !wheel && state.zoom === z && String(state.pan) === pan && !key.defaultPrevented && state.playing === playing, `有动画=${!!state.player} 滚轮被拦=${wheel} 缩放 ${z}→${state.zoom} 平移 ${pan}→${state.pan} 空格被拦=${key.defaultPrevented}`); }
      document.querySelector('.mode [data-m=gallery]').click(); check('开着资料点图鉴：资料收起', P.hidden && !state.peek && state.gallery && $('title').textContent === '图鉴', $('title').textContent);
      history.back(); await until(() => !state.gallery); check('再按后退：图鉴也退出，画面和地址对得上', !state.gallery && $('gallery').hidden && location.hash === hash, location.hash);
      link = null; await open(cur); await until(() => state.player && state.cur === cur); check('打开已导入的精灵时资料面板收起', P.hidden);
      { const info = () => [...$('petinfo').querySelectorAll('button')].find(e => e.textContent === '资料'), pl = state.player, at = location.hash, same = () => P.hidden && state.cur === cur && state.player === pl && location.hash === at && !history.state?.peek && !document.body.classList.contains('tab-list');   // 已导入的精灵也能回资料页，再回到原来的动画
        info()?.click(); const g = P.querySelector('.get button'), shown = !P.hidden && state.peek === String(cur.id) && location.hash === at && history.state?.peek === 1 && link === null && /看动画/.test(g?.textContent) && !/取回|下载/.test(P.querySelector('.get').textContent);
        g?.click(); await until(() => !history.state?.peek); check('已导入的精灵：动画页点「资料」出它的资料页，点「看动画」回到原来的动画', shown && same(), `${shown} ${P.hidden} ${location.hash} ${g?.textContent}`);
        info()?.click(); const open2 = !P.hidden; history.back(); await until(() => !history.state?.peek && P.hidden); check('已导入的精灵：资料页按后退也回到原来的动画', open2 && same(), `${open2} ${P.hidden} ${location.hash}`); }
      $('q').value = ''; renderList(); history.replaceState(null, '', hash);
    },
    async 转发() {   // 没导入的精灵点「播放」：经本站的 /pkg/ 取回官方资源包并打开；取不到给下载链接；没有转发这一层时照旧只给下载
      const id = String(petIds[0]), other = Object.keys(HASH.pets).find(k => !library.has('pet:' + k) && petInfo(k)), real = fetch;
      const rowOf = k => { $('q').value = k; renderList(); return [...document.querySelectorAll('#list a.item.get')].find(a => a.href === petUrl(k)); };
      const click = el => { let pv; document.addEventListener('click', e => { pv = e.defaultPrevented; e.preventDefault(); }, { once: true }); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return pv; };
      removeItem(library.get('pet:' + id)); await until(() => state.cur && state.player && location.hash.startsWith('#' + state.cur.id)); $('toast').hidden = true; let row = rowOf(id);
      check('没导入的行上是「播放」', relay && row?.lastChild.textContent === '播放' && document.body.classList.contains('relay'), row?.lastChild.textContent);
      check('「播放」旁边留着下载：点了照常下载并提示下一步', click(row.querySelector('u')) === false && !$('toast').hidden && !library.has('pet:' + id), $('toast').textContent); $('toast').hidden = true;
      setTab('list'); const prev = location.hash, pv = click(row.lastChild), got = await until(() => library.has('pet:' + id) && state.cur?.id === id && state.player && location.hash === '#' + id, 15000);
      check('点「播放」：取回、导入并打开，不走浏览器下载', pv === true && got && $('toast').hidden && !grabbing.size && library.get('pet:' + id).file.name === HASH.pets[id][0] && !document.body.classList.contains('tab-list'), `拦住=${pv} 导入=${library.has('pet:' + id)} ${$('toast').textContent}`);
      history.back(); await until(() => document.body.classList.contains('tab-list') && location.hash === prev); await sleep(300);
      check('看完按后退：留在站内，回到精灵库，搜索词还在，地址和画面对得上', document.body.classList.contains('tab-list') && $('q').value === id && location.hash === prev && prev.startsWith('#' + state.cur?.id), `${prev} → ${location.hash} 画面=${state.cur?.id} q=${$('q').value}`);
      // 什么都没在放时（第一次来的访客）：同样打开一次、后退留在站内，地址跟上画面
      { const keep = state.cur, hold = state.player; removeItem(library.get('pet:' + id)); state.cur = state.player = null; history.replaceState(null, '', location.pathname); $('toast').hidden = true; setTab('list'); click(rowOf(id).lastChild);
        const ok = await until(() => state.cur?.id === id && state.player && location.hash === '#' + id, 15000); history.back(); await until(() => document.body.classList.contains('tab-list')); await sleep(300);
        check('什么都没在放时点「播放」再后退：留在站内回到精灵库，动画留着，地址跟上它', ok && document.body.classList.contains('tab-list') && state.cur?.id === id && location.hash === '#' + id && !!state.player, `${ok} ${location.hash} ${state.cur?.id}`); }
      // 取回途中去看别的：取完不打断，只提示；点「打开」才过去
      { const x = library.get('pet:' + id), real = fetch; let go; window.fetch = async (...a) => { await new Promise(r => go = r); return real(...a); };
        removeItem(x); $('toast').hidden = true; row = rowOf(id); click(row.lastChild); await until(() => go); const busy = row.lastChild.textContent, icon = getComputedStyle(row.lastChild.firstChild).display;
        peek(other); go(); window.fetch = real; await until(() => library.has('pet:' + id) && !grabbing.size && !$('toast').hidden);
        check('取回中的按钮写「取回中」、不带播放图标', busy === '取回中 0%' && icon === 'none', busy + ' ' + icon);
        check('取回途中去看别的：取完只提示，不打断', state.peek === other && !$('peek').hidden && state.cur?.id !== id && /取好了/.test($('toast').textContent), `${state.peek} ${$('toast').textContent}`);
        $('toast').querySelector('.act').click(); await until(() => state.cur?.id === id && state.player);
        check('点提示里的「打开」才过去', state.cur?.id === id && !state.peek && $('toast').hidden); }
      // 连接卡住：一段时间没有新数据就中断，给下载链接
      { const real = fetch, idle = GRAB_IDLE; GRAB_IDLE = 300; window.fetch = (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('', 'AbortError'))));
        $('toast').hidden = true; row = rowOf(other); click(row.lastChild); const cut = await until(() => !$('toast').hidden && !grabbing.size, 3000); window.fetch = real; GRAB_IDLE = idle;
        check('连接卡住：中断并给下载链接，按钮还原，转发照常留着', cut && relay && /下载/.test($('toast').textContent) && rowOf(other).lastChild.textContent === '播放', $('toast').textContent); $('toast').hidden = true; }
      { const real = fetch; window.fetch = async () => new Response(null, { status: 403 }); row = rowOf(other); click(row.lastChild); await until(() => !$('toast').hidden && !grabbing.size); window.fetch = real;
        check('浏览器带不上转发要认的请求头（403）：之后只给下载', !relay && rowOf(other).lastChild.textContent === '下载', rowOf(other).lastChild.textContent); relay = true; $('toast').hidden = true; }
      row = rowOf(other); click(row.lastChild); const fell = await until(() => !$('toast').hidden && !grabbing.size);
      check('官方取不到：给下载链接，转发照常留着', fell && relay && /下载/.test($('toast').textContent) && !library.has('pet:' + other) && row.lastChild.textContent === '播放', $('toast').textContent);
      window.fetch = async () => new Response(null, { status: 404 }); $('toast').hidden = true; click(row.lastChild); await until(() => !$('toast').hidden && !grabbing.size); window.fetch = real;
      row = rowOf(other); $('toast').hidden = true;
      check('没有转发这一层（404）：行上变回「下载」，点了照常下载并提示下一步', !relay && row?.lastChild.textContent === '下载' && click(row.lastChild) === false && !$('toast').hidden && !document.body.classList.contains('relay'), row?.lastChild.textContent + ' ' + $('toast').textContent);
      relay = true; $('toast').hidden = true; $('q').value = ''; renderList();
    },
    async 对战() {
      await setMode('battle'); for (const [id, i] of petIds.map((id, i) => [id, i])) { const x = library.get('pet:' + id); await prepare(x); battle.assign(x, i); }
      await until(() => battle.sides.every(s => s.p) && !battle.busy, 12000);
      check('双方上场', battle.sides.every(s => s.p && s.hp === s.max && s.skills.length), battle.sides.map(s => `${s.hp}/${s.max} 技能 ${s.skills.length}`));
      check('血条和技能卡', document.querySelectorAll('.hp b')[0].textContent.includes(petName(petIds[0])) && document.querySelectorAll('.skills .skill').length >= 2, document.querySelectorAll('.skills .skill').length);
      const k = battle.sides[0].skills.findIndex(s => s.cat !== 2 && s.power); $('free').checked = true; $('free').onchange({ target: $('free') });
      battle.cast(0, Math.max(0, k)); const hit = await until(() => battle.sides[1].hp < battle.sides[1].max, 15000);
      check('出招后对方掉血', hit, `${battle.sides[1].hp}/${battle.sides[1].max}`);
      await until(() => !battle.busy, 15000);
      const pick = () => Math.max(0, battle.sides[0].skills.findIndex(s => s.cat !== 2 && s.power && s.left > 0)), set = (id, v) => { $(id).checked = v; $(id).onchange({ target: $(id) }); };
      set('nodmg', true); const hp0 = battle.sides[1].hp, d0 = battle.sides[0].st.dmg; battle.cast(0, pick()); await until(() => battle.sides[0].st.dmg > d0 || battle.sides[0].st.moves > 1 && !battle.busy, 15000); await until(() => !battle.busy, 15000);
      check('不扣血：有伤害数字但体力不变', battle.sides[1].hp === hp0 && battle.sides[0].st.dmg > d0, `${hp0} → ${battle.sides[1].hp}，累计伤害 ${battle.sides[0].st.dmg}`);
      set('nodmg', false); let over = false; for (let n = 0; n < 6 && !over; n++) { battle.sides[1].hp = Math.min(battle.sides[1].hp, 1); battle.cast(0, pick()); over = await until(() => battle.over || !battle.busy && battle.sides[1].hp > 1, 15000) && !!battle.over; }
      check('击败后出结算', over && !$('result').hidden && $('result').querySelector('h2').textContent === '胜利' && $('rsides').children.length === 2, $('result').textContent.slice(0, 120));
      check('结算期间不能出招', battle.busy);
      $('again').click(); await sleep(200); check('再来一局', !battle.over && $('result').hidden && battle.sides.every(s => s.hp === s.max && s.st.dmg === 0));
      // 配置：换属性、换技能、改色相，关掉弹窗后对战里生效；恢复默认能还原
      { battle.active = 0; const s0 = battle.sides[0], was = { type: s0.info.type, ids: s0.skills.map(k => k.id) }; $('bcfg').click();
        const fire = Object.entries(DATA.types).find(([, v]) => v[1] === 'fire' && v.length === 2)[0]; $('btype').value = fire; $('btype').dispatchEvent(new Event('change'));
        const off = $('bmoves').querySelector('.chip:not(.five) input:checked'), dropped = +off.value; off.checked = false; off.dispatchEvent(new Event('change', { bubbles: true }));
        $('bhue').value = 120; $('bhue').dispatchEvent(new Event('input')); $('buildx').click();
        check('配置：属性、技能、色相生效', s0.info.type == fire && !s0.skills.some(k => k.id === dropped) && s0.skills.length === was.ids.length - 1 && s0.hue === 120 && battle.sides[1].hue === 0, `属性 ${was.type} → ${s0.info.type}，技能 ${was.ids.length} → ${s0.skills.length}`);
        // 技能编辑：改名字、威力，加一个必中的麻痹，点了「确认」才生效；别的技能不动
        $('bcfg').click(); const mid = +$('bmsel').value, other = s0.skills.find(k => k.id !== mid); $('bmname').value = '测试技'; $('bmpower').value = 9999; $('bmacc').value = 100; $('bmpower').dispatchEvent(new Event('change', { bubbles: true })); $('buildx').click();
        check('配置：技能编辑不点确认不生效', !s0.skills.some(k => k.name === '测试技'));
        $('bcfg').click(); $('bmname').value = '测试技'; $('bmpower').value = 9999; $('bmacc').value = 100; $('bmfx').replaceChildren(); $('bmadd').click(); $('bmok').click(); const closed = $('build').hidden;
        const em = s0.skills.find(k => k.id === mid), o2 = s0.skills.find(k => k.id === other.id);
        check('配置：技能编辑点确认后关闭并生效', closed && em?.name === '测试技' && em.power === 999 && o2.name === other.name && o2.power === other.power && [...document.querySelectorAll('.skills .skill')].some(b => b.textContent.includes('测试技')), `${em?.name} 威力 ${em?.power}`);
        set('nodmg', true); await until(() => !battle.busy, 15000); battle.cast(0, s0.skills.indexOf(em)); const para = await until(() => battle.sides[1].status?.name === '麻痹', 15000); await until(() => !battle.busy, 15000); set('nodmg', false);
        check('配置：加的异常状态在对战里结算', para && em.fx.join() === '10' && em.args.join() === '100', JSON.stringify([em.fx, em.args, battle.sides[1].status]));
        $('bcfg').click(); $('breset').click(); $('buildx').click();
        check('配置：恢复默认', s0.info.type === was.type && s0.skills.map(k => k.id).join() === was.ids.join() && !s0.skills.some(k => k.name === '测试技')); }
      // 借别的精灵的技能、新建技能：先腾两个格子，借一个、建一个，新建的用技能编辑改成特攻
      { battle.active = 0; const s0 = battle.sides[0], f0 = petInfo(s0.item.id), own = new Set([...f0.moves, ...f0.hidden]), can = m => m && !own.has(m.id) && !s0.p.seqs.includes('moves_' + m.id) && moveSeq(s0.p.seqs, m) >= 0;
        const lend = petInfo(battle.sides[1].item.id).moves.map(moveInfo).find(can) || Object.keys(DATA.moves).slice(0, 500).map(moveInfo).find(can);
        const drop = () => { const off = $('bmoves').querySelector('.chip:not(.five) input:checked'); off.checked = false; off.dispatchEvent(new Event('change', { bubbles: true })); };
        $('bcfg').click(); drop(); drop(); $('bmq').value = `${lend.name} #${lend.id}`; $('bmborrow').click(); $('bmnew').click();
        const nid = +$('bmsel').value; $('bmname').value = '自创技'; $('bmpower').value = 150; $('bmcat').value = 1; $('bmpower').dispatchEvent(new Event('change', { bubbles: true })); $('bmok').click();
        const nw = s0.skills.find(k => k.id === nid);
        check('配置：借别的精灵的技能', s0.skills.some(k => k.id === lend.id), lend.name);
        check('配置：新建技能', nid < 0 && nw?.name === '自创技' && nw.power === 150 && nw.cat === 1 && s0.p.seqs[nw.seq] === 'sa', JSON.stringify(nw));
        $('bcfg').click(); $('breset').click(); $('buildx').click();
        check('配置：恢复默认后借的和新建的都没了', !s0.skills.some(k => k.id === lend.id || k.id < 0) && !customs[petKey(s0.item.id)]); }
      // 伤害计算和自动选招
      { await until(() => !battle.busy, 15000); const [a, t] = battle.sides, atk = a.skills.filter(k => k.cat !== 2), sk = atk.find(k => damage(a, t, k) > 0), exp = k => damage(a, t, k, .92) * (k.acc > 0 && k.acc < 100 ? k.acc / 100 : 1);
        $('dmgbtn').click(); const rows = [...$('dmgout').querySelectorAll('section:first-child tr')].slice(1), row = rows[atk.indexOf(sk)];
        check('伤害计算：列出每个攻击技能', !$('dmg').hidden && rows.length === atk.length && row.children[2].textContent === `${damage(a, t, sk, .85)} ~ ${damage(a, t, sk, 1)}` && damage(a, t, sk, 1, true) > damage(a, t, sk, 1) && $('dmgout').children.length === 2, row?.textContent);
        $('dmgx').click();
        t.hp = 1; const p1 = Array.from({ length: 20 }, () => a.skills[battle.choose(0)]); t.hp = t.max;
        check('自动选招：能打倒时直接打', p1.every(k => k && k.cat !== 2 && damage(a, t, k) > 0), [...new Set(p1.map(k => k?.name))]);
        const best = Math.max(...atk.map(exp)), p2 = Array.from({ length: 20 }, () => a.skills[battle.choose(0)]);
        check('自动选招：攻击技能里不挑明显弱的', p2.every(k => k.cat === 2 || exp(k) >= best * .8), [...new Set(p2.map(k => `${k.name} ${Math.round(exp(k))}`))] + ` 最高 ${Math.round(best)}`); }
      // 魂印：从说明里认句式，认出来的在对战里结算
      { const [s0, s1] = battle.sides, keep = s0.soul, sk = s0.skills.find(k => k.cat !== 2 && damage(s0, s1, k) > 0), base = damage(s0, s1, sk);
        const P = parseSoul('常驻效果：\n自身造成的攻击伤害提升100%，受到的攻击伤害减少15%，战斗阶段结束时恢复自身100点体力\n\n攻击技能额外效果：\n自身攻击命中后50%令对手麻痹，未触发则附加200点固定伤害\n\n回合开始效果：\n回合开始时：\n若自身体力低于对手则所有技能先制+1\n\n黯天之尘：\n造成的攻击伤害提升80%\n\n限定效果（每场战斗限1次）：\n免疫所有异常状态');
        const got = P.map(e => e.k + '@' + e.when + (e.els ? '!' : '') + (e.cond ? '?' : '')).join();
        check('魂印：认出固定句式，带名字的状态和限定效果不算', got === 'up@always,down@always,heal@end,ail@atk,hurt@atk!,pri@start?', got);
        s0.soul = P; const up = damage(s0, s1, sk); s0.hp = 1; const low = soulSum(s0, s1, 'pri'); battle.soul(0, 'end'); const healed = s0.hp; s0.hp = s0.max; s1.hp = 1; const high = soulSum(s0, s1, 'pri'); s1.hp = s1.max; s0.soul = keep;
        check('魂印：增伤、行动后回复、带条件的先制', Math.abs(up / base - 2) < .05 && healed === 101 && low === 1 && high === 0, `伤害 ${base} → ${up}，体力 1 → ${healed}，先制 ${low} / ${high}`);
        const n = Object.keys(TEXT.soul || {}).filter(k => parseSoul(TEXT.soul[k]).length).length;
        check('魂印：真实数据里认得出一批', n > 150, `${n} / ${Object.keys(TEXT.soul || {}).length} 只`); }
      // 组队：加人、换人占回合、倒下换下一只、全队倒下才结算、我方自己挑替补、地址带整队
      { set('free', false); await until(() => !battle.busy, 15000); const [x0, x1] = petIds.map(id => library.get('pet:' + id)), plus = () => document.querySelector('.hp .team .plus').click();
        plus(); await open(x1); plus(); battle.join(x0, 1);
        check('组队：加进后排，地址记下整队', battle.teams.map(t => t.length).join() === '2,2' && battle.sides[0].item === x0 && !battle.add && location.hash === `#vs/${x0.id},${x1.id}/${x1.id},${x0.id}` && document.querySelectorAll('.team button:not(.plus)').length === 4, location.hash);
        const m0 = battle.sides[1].st.moves, t0 = battle.turn; document.querySelectorAll('.hp .team button')[1].click(); await until(() => !battle.busy && battle.sides[1].st.moves > m0, 20000);
        check('组队：换人占一回合，对方照常出招', battle.sides[0] === battle.teams[0][1] && battle.sides[1].st.moves === m0 + 1 && battle.turn === t0 + 1, `场上 ${battle.sides[0].item.id}，对方出招 ${battle.sides[1].st.moves - m0} 次，回合 ${t0} → ${battle.turn}`);
        set('free', true); const foe = battle.sides[1];
        for (let n = 0; n < 6 && battle.sides[1] === foe; n++) { foe.hp = 1; battle.cast(0, pick()); await until(() => !battle.busy, 20000); }
        check('组队：倒下一只换下一只，不结算', battle.sides[1] === battle.teams[1][1] && !battle.over && battle.sides[1].hp === battle.sides[1].max && !foe.hp, `${battle.sides[1].item.id} ${battle.sides[1].hp}`);
        for (let n = 0; n < 6 && !battle.over; n++) { battle.sides[1].hp = 1; battle.cast(0, pick()); await until(() => battle.over || !battle.busy, 20000); }
        check('组队：全队倒下才结算，数据按整队合计', battle.over?.winner === 0 && /剩余精灵0 \/ 2/.test($('rsides').textContent), $('rsides').textContent.slice(-60));
        $('again').click(); await sleep(200); set('free', false);
        const extra = mkSide(); battle.load(extra, x1); battle.teams[0].push(extra);   // 凑第三只（正常加不了重复的）：我方倒下时还剩两只，才会让自己挑
        battle.sides[0].hp = 0; battle.fall(); const waiting = battle.need === 0 && battle.busy; battle.ui(); document.querySelectorAll('.hp .team button')[2].click();
        check('组队：我方倒下后自己挑下一只', waiting && battle.need < 0 && battle.sides[0] === extra, `need ${battle.need}`);
        await until(() => !battle.busy, 15000); await followLink({ vs: [[String(x1.id), String(x0.id)], [String(x0.id)]] });
        check('组队：按地址摆出整队', battle.teams.map(t => t.map(m => m.item.id).join()).join('/') === `${x1.id},${x0.id}/${x0.id}` && battle.sides[0].item === x1, battle.teams.map(t => t.map(m => m.item.id).join()).join('/'));
        await until(() => !battle.busy, 15000); set('free', true); }
      { const hash = location.hash, other = Object.keys(HASH.pets).find(k => !library.has('pet:' + k) && petInfo(k)); link = null; peek(other);   // 对战时看没导入的精灵：地址还是双方的队伍，后退只是收起资料
        const ok = !$('peek').hidden && location.hash === hash && link === null && history.state?.peek === 1; history.back(); await until(() => $('peek').hidden);
        check('对战里看资料：不改对战地址、不记成待打开，后退收起后还在对战', ok && $('peek').hidden && state.mode === 'battle' && location.hash === hash, `${ok} ${location.hash}`); }
      { const t = battle.sides[1]; t.shield = 120; drawDmg(); const h = $('dmgout').querySelector('h5 small').textContent; t.shield = 0; check('伤害计算：标题写出对方的护盾', h.includes('护盾 120'), h); }
      $('bzen').click(); check('对战里全屏', document.body.classList.contains('zen') && $('bzen').classList.contains('on')); $('bzen').click();
      await until(() => !battle.busy, 15000); $('free').checked = false; $('free').onchange({ target: $('free') }); await setMode('view');
    },
    async 玩法() {
      await open(library.get('pet:' + petIds[1])); await until(() => state.player);
      fun('quiz'); await until(() => ui().length >= 5 && quiz.p);
      await sleep(200); check('猜精灵：剪影', count(pixels($('reel'), 340, 160, 600, 440), (r, g, b) => r < 20 && g < 25 && b < 40) > 2000);
      btn(petName(quiz.item.id))?.click(); await sleep(200); check('猜精灵：答对', quiz.streak === 1 && !!btn('下一题'));
      $('showx').click(); check('× 退出玩法', !state.show && $('show').hidden);
      fun('ult'); await until(() => state.show?.i === 0 && !state.show.busy); await sleep(400);
      check('大招连播在放', state.show?.list[0].title && count(pixels($('reel'), 200, 100, 880, 420), (r, g, b) => Math.max(r, g, b) > 150) > 1000, state.show?.list[0].title);
      saved.length = 0; state.show.record(); await sleep(1500); state.show.record(); await until(() => saved.length, 4000);
      check('连播录成视频', saved[0]?.size > 2000, saved[0]?.size);
      fun('pair'); await until(() => state.show?.ps); await sleep(300);
      check('并排对比两边都有', [60, 700].every(x => count(pixels($('reel'), x, 120, 520, 460), (r, g, b) => Math.max(r, g, b) > 150) > 500));
      if (navigator.mediaDevices?.getUserMedia) {
        fun('ar'); const ok = await until(() => state.show?.p && $('reel').width > 0 && ui().length > 4, 8000); await sleep(400);
        check('合影相机', ok && count(pixels($('reel')), (r, g, b, a) => a > 0) > 0, ok ? `${$('reel').width}×${$('reel').height}` : '摄像头没打开');
      }
      closeShow(); check('退出后画布还原', $('reel').width === 1280);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    },
  };
  for (const [name, fn] of Object.entries(tests)) {
    if (only && name !== '导入' && !name.includes(only)) continue;
    try { await fn(); } catch (e) { check(name + ' 抛了异常', false, e.stack); }
  }
  return out;
}

(async () => {
  if (!CHROME) throw new Error('找不到 Chrome，用环境变量 CHROME 指定路径');
  // 精灵资源包
  const dataJs = fs.readFileSync(path.join(ROOT, 'hashes.js'), 'utf8'), hashes = JSON.parse(dataJs.replace(/^[^{]*/, '').replace(/;\s*$/, '')), tmp = path.join(os.tmpdir(), 'seer-smoke'), pets = {};
  fs.mkdirSync(tmp, { recursive: true });
  for (const id of PETS) {
    const [hash, size] = hashes.pets[id], local = path.join(ROOT, 'downloads/pets', hash), cached = path.join(tmp, hash);
    if (fs.existsSync(local)) pets[id] = local;
    else { if (!fs.existsSync(cached) || fs.statSync(cached).size !== size) { fs.writeFileSync(cached, await download(hashes.name, hash)); } pets[id] = cached; }
  }
  // 转发脚本（worker.mjs）：线上由 Cloudflare 跑，这里直接调它，把它去官方取文件的那一步换成读本地的两只。先单独查它的几条限制，再挂到下面的本地服务上给页面用
  const relay = (await import(require('url').pathToFileURL(path.join(ROOT, 'worker.mjs')))).default, real = fetch, asked = [], H = hashes.pets[PETS[0]][0], side = [];
  const heads = JSON.parse(fs.readFileSync(path.join(ROOT, 'heads.json'), 'utf8')).heads, HD = Object.keys(heads)[0];
  // 头像包和精灵资源包一样存在临时目录里（CI 上跟着缓存走），没有才去官方取
  const headFile = async name => { const file = path.join(tmp, name); if (!fs.existsSync(file)) fs.writeFileSync(file, await download('DefaultPackage', name)); return fs.readFileSync(file); };
  await headFile(HD);
  globalThis.fetch = async (url, init) => {
    url = String(url); if (!url.startsWith('https://newseer.61.com/')) return real(url, init); asked.push(url);
    const name = url.split('/').pop(), id = PETS.find(id => name === hashes.pets[id][0]), file = path.join(tmp, name); if (id) return new Response(fs.readFileSync(pets[id]));
    if (url !== `${BASE}DefaultPackage/${name}` || !heads[name]) return new Response(null, { status: 404 });
    return new Response(await headFile(name));   // 头像包：页面用到哪个取哪个
  };
  const ask = (p, { method = 'GET', site = 'same-origin', env = { PKG_LIMIT: { limit: async () => ({ success: true }) } } } = {}) => relay.fetch(new Request('http://x' + p, { method, headers: site ? { 'sec-fetch-site': site } : {} }), env);
  { const tell = (name, ok, detail = '') => side.push({ name: '转发脚本：' + name, ok: !!ok, detail: String(detail) });
    const bad = await Promise.all(['/pkg/' + H.slice(1), '/pkg/' + H + '0', '/pkg/' + H.toUpperCase(), '/pkg/../' + H, '/pkg/' + H + '/x', '/pkg/x/' + H, '/other', '/pkg/' + H.replace(/.$/, '%2f')].map(p => ask(p)));
    tell('文件名不是 32 位十六进制的一律 404，不去官方', bad.every(r => r.status === 404) && !asked.length, bad.map(r => r.status) + ' ' + asked);
    const post = await ask('/pkg/' + H, { method: 'POST' }), cross = await ask('/pkg/' + H, { site: 'cross-site' }), bare = await ask('/pkg/' + H, { site: '' }), limited = await ask('/pkg/' + H, { env: { PKG_LIMIT: { limit: async () => ({ success: false }) } } });
    tell('只收 GET、只给本站页面、超过限额不取，都不去官方', post.status === 405 && cross.status === 403 && bare.status === 403 && limited.status === 429 && !asked.length, [post.status, cross.status, bare.status, limited.status] + ' ' + asked);
    const ok = await ask('/pkg/' + H), body = Buffer.from(await ok.arrayBuffer());
    tell('正常：只去官方精灵动画目录取同名文件，原样转回，带长缓存且不开跨域', ok.status === 200 && asked.join() === `${BASE}PetAnimPackage/${H}` && body.equals(fs.readFileSync(pets[PETS[0]])) && /immutable/.test(ok.headers.get('cache-control')) && !ok.headers.has('access-control-allow-origin') && ok.headers.get('cross-origin-resource-policy') === 'same-origin', `${ok.status} ${asked} ${ok.headers.get('cache-control')}`);
    asked.length = 0; const hd = await ask('/pkg/head/' + HD), stray = await Promise.all(['/pkg/head/' + H, '/pkg/head/' + '0'.repeat(32), '/pkg/head/' + HD + '0', '/head/' + HD, '/pkg/head/head/' + HD].map(p => ask(p)));
    tell('头像：只放行 heads.json 里列出的头像包，去官方的另一个目录取；别的文件名 404，不去官方', hd.status === 200 && (await hd.arrayBuffer()).byteLength > 10000 && stray.every(r => r.status === 404) && asked.join() === `${BASE}DefaultPackage/${HD}`, `${hd.status} ${stray.map(r => r.status)} ${asked}`);
    const miss = await ask('/pkg/' + '0'.repeat(32)); tell('官方没有这个文件：502（404 留给「这里没有转发」）', miss.status === 502, miss.status); }
  // 本地起一个只读的静态服务
  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith('/pkg/')) { const r = await ask(req.url, { method: req.method, site: req.headers['sec-fetch-site'] }); res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer())); }
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname), pet = u.match(/^\/__pet\/(\d+)$/), file = pet ? pets[pet[1]] : path.join(ROOT, u === '/' ? 'index.html' : u);
    if (!file || !file.startsWith(pet ? path.dirname(file) : ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port, profile = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--window-size=1440,860', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const done = code => { chrome.kill(); server.close(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} process.exit(code); };
  try {
    const wsUrl = await new Promise((ok, no) => { let buf = ''; chrome.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) ok(m[1]); }); setTimeout(() => no(new Error('Chrome 没有启动起来')), 60000); });
    const tabs = await (await fetch(`http://${new URL(wsUrl).host}/json`)).json(), ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    let seq = 0; const wait = new Map(), errors = [];
    ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
    const send = (method, params = {}) => new Promise(r => { wait.set(++seq, r); ws.send(JSON.stringify({ id: seq, method, params })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate', { url: `http://127.0.0.1:${port}/` }); await sleep(2500);
    const r = await send('Runtime.evaluate', { expression: `(${inPage})(${JSON.stringify(PETS)}, ${JSON.stringify(only)})`, awaitPromise: true, returnByValue: true });
    const results = r.result?.result?.value && [...side, ...r.result.result.value]; if (!results) throw new Error('页面里的测试没跑起来：' + JSON.stringify(r.result?.exceptionDetails || r).slice(0, 600));
    for (const t of results) console.log(`${t.ok ? '  ✓' : '  ✗'} ${t.name}${t.ok || !t.detail ? '' : '　→ ' + t.detail.slice(0, 300)}`);
    for (const e of errors) console.log('  ✗ 页面报错　→ ' + String(e).slice(0, 300));
    const bad = results.filter(t => !t.ok).length + errors.length; console.log(bad ? `\n${bad} 项没通过` : `\n${results.length} 项全部通过`); done(bad ? 1 : 0);
  } catch (e) { console.error(e); done(1); }
})();
