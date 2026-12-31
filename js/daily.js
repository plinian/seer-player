// 每日一猜：每天一只精灵，所有人同一题，猜错按数值给提示。只用内置数据，不用先导入精灵
const DAILY_KEY = 'seer-daily', DAILY_MAX = 8, DAILY_DAY1 = Date.UTC(2026, 11, 31) / 864e5;   // 第 1 期是 2026-12-31
const dailyNo = () => Math.floor((Date.now() + 8 * 36e5) / 864e5) - DAILY_DAY1 + 1;   // 按北京时间 0 点换题，各地的人同一天是同一题
const dailyPool = Object.keys(DATA.pets).filter(id => +id <= 1500 && !DATA.evo?.[id] && DATA.pets[id][2] > 0);   // 只出早期精灵的最终形态，老玩家认得；编号靠后的多数人没见过
const dailyId = no => dailyPool[(no * 7919 + 1009) % dailyPool.length];   // 7919 是质数：走完整个题库之前不重复，相邻两天也不挨着
const DAILY_FIRST = ['70', '261', '300'].filter(id => dailyPool.includes(id));   // 雷伊、盖亚、谱尼：第一次来的人不知道从哪猜起
const dailyTotal = p => p.hp + p.atk + p.def + p.spa + p.spd + p.spe;
// 每一列：表头、取值、差多少以内算「接近」
const DAILY_COLS = [['编号', (p, id) => +id, 50], ['种族总和', dailyTotal, 30], ['攻击', p => p.atk, 10], ['特攻', p => p.spa, 10], ['速度', p => p.spe, 10]];
// 进度：no 是哪一期，tries 是猜过的编号，win 是最近猜中的那一期，streak 是到那一期为止连续猜中几天
let daily = { no: 0, tries: [], win: 0, streak: 0 };
try { const s = JSON.parse(localStorage.getItem(DAILY_KEY)); if (s && Array.isArray(s.tries)) daily = { no: +s.no || 0, tries: s.tries.map(String).filter(id => dailyPool.includes(id)), win: +s.win || 0, streak: +s.streak || 0 }; } catch (e) {}
function dailySync() { const no = dailyNo(); if (daily.no !== no) { Object.assign(daily, { no, tries: [] }); return true; } }
const dailyWon = () => daily.tries.at(-1) === dailyId(daily.no), dailyOver = () => dailyWon() || daily.tries.length >= DAILY_MAX;
const dailyStreak = () => daily.win >= daily.no - 1 && !(dailyOver() && !dailyWon()) ? daily.streak : 0;
// 一次猜测和答案逐列比：hit 一样，near 接近（属性是有一个相同），miss 差得远；数字后面的箭头指向答案的方向
function dailyMarks(id) {
  const ans = dailyId(daily.no), g = petInfo(id), a = petInfo(ans), tg = (DATA.types[g.type] || []).slice(1), ta = (DATA.types[a.type] || []).slice(1);
  return [[typeName(g.type), g.type === a.type ? 'hit' : tg.some(t => ta.includes(t)) ? 'near' : 'miss', ''],
    ...DAILY_COLS.map(([, get, close]) => { const v = get(g, id), d = get(a, ans) - v; return [v, !d ? 'hit' : Math.abs(d) <= close ? 'near' : 'miss', !d ? '' : d > 0 ? '↑' : '↓']; })];
}
function dailyBar() {
  dailySync(); const n = daily.tries.length, s = dailyStreak();
  $('dailybar').querySelector('small').textContent = [`第 ${daily.no} 期`, dailyWon() ? '今天猜中了' : dailyOver() ? '明天再来' : n ? `还剩 ${DAILY_MAX - n} 次` : '今天还没猜', s > 0 && `连续 ${s} 天`].filter(Boolean).join(' · ');
  $('dailybar').classList.toggle('done', dailyOver());
}
function dailyGuess(id) {
  if (dailySync()) { toast('过了 0 点，换成新的一题了'); return dailyRender(); }
  if (dailyOver() || daily.tries.includes(id)) return;
  daily.tries.push(id);
  if (dailyWon()) { daily.streak = daily.win === daily.no - 1 ? daily.streak + 1 : 1; daily.win = daily.no; }
  try { localStorage.setItem(DAILY_KEY, JSON.stringify(daily)); } catch (e) {}
  dailyRender();
}
const dailyText = () => [`赛尔号每日一猜 第 ${daily.no} 期 ${dailyWon() ? daily.tries.length : 'X'}/${DAILY_MAX}`, ...daily.tries.map(id => dailyMarks(id).map(m => ({ hit: '🟩', near: '🟨', miss: '⬛' })[m[1]]).join('')), location.origin + location.pathname + '#daily'].join('\n');
function dailyRender() {
  const el = (tag, className = '', textContent = '') => Object.assign(document.createElement(tag), { className, textContent });
  const n = daily.tries.length, over = dailyOver(), ans = dailyId(daily.no), no = daily.no, hint = $('dhint'), rows = $('drows');
  dailyBar(); $('dailyno').textContent = `第 ${no} 期 · ${over ? '每天 0 点换题' : `还能猜 ${DAILY_MAX - n} 次`}`;
  $('dq').value = ''; $('dq').hidden = over; $('dlist').replaceChildren(); hint.replaceChildren(); hint.className = over ? 'over' : '';
  const face = () => { const img = Object.assign(el('img'), { alt: '', src: BLANK }); headOf(ans).then(src => src ? img.src = src : img.remove()); return img; };
  if (over) {
    const box = el('div'), act = el('p'), s = dailyStreak();
    const see = Object.assign(el('button', 'pri', '看它的资料和动画'), { onclick: () => { $('daily').hidden = true; peek(ans); } });
    const copy = Object.assign(el('button', '', '复制战绩'), { onclick: () => navigator.clipboard?.writeText(dailyText()).then(() => toast('战绩复制好了，发给朋友比一比（里面没有答案）'), () => toast('浏览器不让复制')) ?? toast('浏览器不让复制') });
    act.append(see, copy); box.append(el('b', '', petName(ans)), el('span', '', dailyWon() ? `第 ${n} 次猜中` + (s > 1 ? `，已经连续 ${s} 天` : '') : `没猜中，答案是 #${ans}`), act); hint.append(relay ? face() : '', box);
  } else if (n >= 4) {   // 猜错四次给模糊的头像，每错一次清楚一点，六次再给第一个字；没有转发就没有头像，直接给字。头像是满幅带背景的，做不了剪影
    const img = relay && face(); if (img) { img.style.filter = `blur(${[11, 8, 5, 3][n - 4]}px)`; hint.append(img); }
    hint.append(el('span', '', !relay || n >= 6 ? `名字 ${petName(ans).length} 个字，第一个字是「${petName(ans)[0]}」` : '这是它的头像，每错一次清楚一点。错满六次，再告诉你名字的第一个字'));
  } else {
    const box = el('div'); box.append(el('span', '', n ? '绿色是一样，黄色是接近，箭头指向答案的方向。不认识也没关系，可以直接打编号' : '每天一只早期精灵的最终形态。随便猜一只开始，按提示往答案靠'));
    if (!n) { const first = el('p'); for (const id of DAILY_FIRST) first.append(Object.assign(el('button', '', petName(id)), { onclick: () => dailyGuess(id) })); box.append(first); }
    hint.append(box);
  }
  rows.replaceChildren(); if (n) { const h = el('div', 'h'); for (const t of ['属性', ...DAILY_COLS.map(c => c[0])]) h.append(el('i', '', t)); rows.append(h); }
  for (const id of [...daily.tries].reverse()) {   // 最近一次在最上面
    const r = el('div'); r.append(el('b', '', petName(id)));
    for (const [v, k, arrow] of dailyMarks(id)) { const c = el('i', k, v); c.title = { hit: '一样', near: '接近', miss: '差得远' }[k]; if (arrow) c.append(Object.assign(el('u', '', arrow), { ariaLabel: arrow === '↑' ? '答案更大' : '答案更小' })); r.append(c); }
    rows.append(r);
  }
}
// 打开时压一格历史：手机上按后退是收起它，不是离开网站
function showDaily(push) {
  if (push && location.hash !== '#daily') { history.replaceState({ ...history.state, tab: tabNow() }, ''); history.pushState({ daily: 1 }, '', '#daily'); }
  closeShow(); closePeek(); dailySync(); dailyRender(); $('daily').hidden = false; if (!mobile.matches && !dailyOver()) $('dq').focus();
}
function shutDaily() {
  if ($('daily').hidden) return; $('daily').hidden = true;
  if (history.state?.daily) history.back(); else if (location.hash === '#daily') { history.replaceState(null, '', location.pathname + location.search); writeLink(); }
}
$('dailybar').onclick = () => showDaily(true); $('dailyx').onclick = shutDaily;
$('daily').onclick = e => { if (e.target === $('daily')) shutDaily(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing) shutDaily(); });
$('dq').oninput = () => {
  const q = $('dq').value.trim(), hit = matcher(q), 
    list = q ? [...new Set(Object.keys(DATA.pets).filter(id => hit(id)).map(id => String(evoChain(id).at(-1))))].filter(id => dailyPool.includes(id) && !daily.tries.includes(id)).slice(0, 8) : [];   // 搜小火猴给出烈焰猩猩
  $('dlist').replaceChildren(...list.map(id => { const b = document.createElement('button'); rowText(b, id); b.onclick = () => { dailyGuess(id); if (!mobile.matches && !dailyOver()) $('dq').focus(); }; return b; }));
  if (q && !list.length) $('dlist').append(Object.assign(document.createElement('small'), { textContent: '题库里没有：只收编号 1500 以内、不能再进化的精灵' }));
};
$('dq').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) $('dlist').querySelector('button')?.click(); };
document.addEventListener('visibilitychange', () => document.hidden || dailyBar());   // 页面隔天还开着：回来时换成今天的
dailyBar();
