// 对战、能力值、属性克制表，以及预览 / 对战 / 图鉴之间的切换
/* ---------- 对战：我方在左朝右，对方在右镜像；技能命中特效落在 x≈6 处。镜头固定用 render.js 里的游戏镜头 CAM，放全屏技能时也不动 ---------- */
const D = CAM.x * 2;
// 属性克制：技能属性对防守方属性的倍率。双属性防守方：都克制 ×4，有一项无效取 (a+b)/4，其余取平均
function effect(moveType, petType) {
  const atk = DATA.types[moveType]?.slice(1), def = DATA.types[petType]?.slice(1);
  if (!atk?.length || !def?.length) return 1;
  const one = a => { const m = def.map(d => DATA.rel[a]?.[d] ?? 1); return m.length < 2 ? m[0] : m[0] === 2 && m[1] === 2 ? 4 : m.includes(0) ? (m[0] + m[1]) / 4 : (m[0] + m[1]) / 2; };
  return atk.reduce((s, a) => s + one(a), 0) / atk.length;
}
// 给一只精灵配技能：有专属动画的技能、第五技能，再加上它最后学会的几个技能，凑满对战栏的 8 格（第五技能的按钮占两格）；
// 配置表里查不到的精灵，退回到按动作序列生成
function buildSkills(p, id, mine = customOf(id).moves) {   // mine：自己挑的技能（编号）；传 null 就按默认的配法
  const info = petInfo(id), seqs = p.seqs, out = [];
  const add = (m, seq, hidden) => { if (m && seq >= 0 && !out.some(x => x.id === m.id)) { m = { ...m, ...editOf(id, m) }; out.push({ ...m, seq, hidden, left: m.pp || 5 }); } };   // 动作按原技能找，编辑过的数值后盖上去
  const hid = info?.hidden || [];
  if (mine) { for (const mid of mine) { const m = moveOf(id, mid); if (m) add(m, moveSeq(seqs, m.id < 0 ? { ...m, ...editOf(id, m) } : m), hid.includes(+mid)); } if (out.length) return out; }   // 新建的技能没有自己的动作，按改过的类别找
  for (const n of seqs) if (n.startsWith('moves_')) add(moveInfo(n.slice(6)), seqs.indexOf(n), hid.includes(+n.slice(6)));   // 专属动画
  for (const mid of hid) { const m = moveInfo(mid); if (m) add(m, moveSeq(seqs, m), true); }                                  // 第五技能
  for (const mid of (info?.moves || []).slice().reverse()) { if (out.reduce((n, x) => n + (x.hidden ? 2 : 1), 0) >= 8) break; const m = moveInfo(mid); if (m) add(m, moveSeq(seqs, m), false); }
  if (!out.length) seqs.forEach((n, k) => {
    if (/^(standby|hited|appear)/.test(n)) return;
    const cat = n.startsWith('attack') ? 0 : n.startsWith('cp') ? 2 : 1;
    add({ id: n, name: { attack: '物攻', sa: '特攻', cp: '属性' }[n] || seqName(n), cat, power: [70, 90, 0][cat], pp: 10, type: 0, fx: [], args: [] }, k, false);
  });
  return out;
}
/* ---------- 能力值：性格 + 学习力 + 个体，按 100 级算。每只精灵的配置（皮肤跟原精灵共用）存在 localStorage，对战也按它算 ---------- */
const STATK = Object.keys(GSTAT).slice(1), EV_MAX = 255, EV_SUM = 510, IV_MAX = 31, NATURES = DATA.natures || [];
let builds = {}; try { builds = JSON.parse(localStorage.getItem('seer-build')) || {}; } catch (e) {}
const buildOf = id => builds[petKey(id)], newBuild = () => ({ n: Math.max(0, NATURES.findIndex(x => !x[1])), iv: IV_MAX, ev: STATK.map(() => 0) });
// 体力 = 种族值 × 2 + 个体 + 学习力 ÷ 4 + 110；其余 = (种族值 × 2 + 个体 + 学习力 ÷ 4 + 5) × 性格倍率（1.1 / 0.9）。
// 没配过的沿用原来的算法：每项都按满个体、学习力 252、性格不增不减；查不到数据的精灵按种族值 100 算
function calcStats(id, b = buildOf(id)) {
  const f = petInfo(id) || {}, n = NATURES[b?.n] || [];
  return Object.fromEntries(STATK.map((k, i) => { const v = (f[k] || 100) * 2 + (b ? b.iv + (b.ev[i] >> 2) : 94); return [k, i ? Math.floor((v + 5) * (10 + (n[1] === i) - (n[2] === i)) / 10) : v + 110]; }));
}
// 属性和对战技能的自定义：和能力值分开存，免得只改了属性就被当成「配过学习力」。{ type: 属性编号, moves: [技能编号] }，没改的那项不存。
// moves 里可以有借来的（别的精灵的技能编号）和新建的（编号是负数，news 里记着有哪几个；数值都从 NEW_MOVE 起，改过的照常存在 edits）
let customs = {}; try { customs = JSON.parse(localStorage.getItem('seer-custom')) || {}; } catch (e) {}
const customOf = id => customs[petKey(id)] || {}, typeOf = id => customOf(id).type || petInfo(id)?.type || 0, SLOTS = 8, slot = m => m.hidden ? 2 : 1;
const NEW_MOVE = { name: '新技能', cat: 0, power: 80, pp: 10, acc: 100, pri: 0, fx: [], args: [] };
const moveOf = (id, mid) => mid < 0 ? customOf(id).news?.[mid] && { ...NEW_MOVE, type: petInfo(id)?.type || 0, id: +mid } : moveInfo(mid);
// 技能编辑：改这只精灵带的某个技能的名称、属性、类别、威力、次数、命中、先制和附加效果，只在对战里生效；动画不变。存 { edits: { 技能编号: { 改过的项 } } }，效果存成和配置表一样的 fx（效果编号）+ args（参数连着排）
const EDIT = { name: v => String(v).trim().slice(0, 12), type: v => DATA.types[v] ? +v : 0, cat: v => clampInt(v, 2), power: v => clampInt(v, 999), pp: v => Math.max(1, clampInt(v, 99)), acc: v => clampInt(v, 100), pri: v => Math.max(-8, Math.min(8, Math.round(+v) || 0)) };
const nums = v => Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : [];
const editOf = (id, m) => { const e = customOf(id).edits?.[m.id] || {}; return { ...Object.fromEntries(Object.entries(e).filter(([k, v]) => EDIT[k] && v !== '').map(([k, v]) => [k, EDIT[k](v)])), ...(e.fx ? { fx: nums(e.fx), args: nums(e.args) } : null) }; };   // 读出来再过一遍范围，存的东西坏了也不出错
let buildPet = null, buildDirty = false, buildP = null, buildSide = -1, buildMove = 0, buildDraft = false;   // buildMove：技能编辑里选中的技能；buildDraft：改了还没点「确认」   // buildP：这只精灵的动画（挑技能要看它有哪些动作）；buildSide：对战里配的是哪一方，不在对战里是 -1
for (const [id, v] of Object.entries(DATA.types)) { $('btype').add(new Option(v[0], id)); $('bmtype').add(new Option(v[0], id)); }
CAT.forEach((c, i) => $('bmcat').add(new Option(c, i)));
const natureText = ([name, up, down]) => name + (up ? `（${GSTAT[STATK[up]]}↑ ${GSTAT[STATK[down]]}↓）` : '（不增不减）');
NATURES.forEach((n, i) => $('bnature').add(new Option(natureText(n), i)));
$('brows').innerHTML = STATK.map(k => `<label><span>${GSTAT[k]}</span><i title="种族值"></i><input type="range" min="0" max="${EV_MAX}"><input type="number" min="0" max="${EV_MAX}" title="学习力"><b></b></label>`).join('');
function drawBuild(skip) {   // skip：正在输入的那个框不回填，免得打字时被改
  const id = buildPet.id, saved = buildOf(id), b = saved || newBuild(), f = petInfo(id), st = calcStats(id, b), n = NATURES[b.n] || [];
  $('bnature').value = b.n; if (skip !== $('biv')) $('biv').value = b.iv;
  [...$('brows').children].forEach((row, i) => { const [, base, range, num, out] = row.children; base.textContent = f[STATK[i]]; range.value = b.ev[i]; if (skip !== num) num.value = b.ev[i]; out.textContent = st[STATK[i]]; out.className = n[1] === i ? 'up' : n[2] === i ? 'down' : ''; });
  $('bleft').textContent = EV_SUM - b.ev.reduce((a, v) => a + v, 0); $('bnote').textContent = saved ? '' : '　还没配置，对战里按每项学习力 252 算'; $('breset').hidden = !saved && !customs[petKey(id)];
  $('btype').options[0].textContent = `默认（${typeName(f.type) || '无'}）`; $('btype').value = customOf(id).type || '';
  $('bhuebox').hidden = buildSide < 0; if (buildSide >= 0) $('bhue').value = battle.sides[buildSide].hue;
  // 可选的技能：默认配上的那几个排前面，后面是第五技能和学得会的（新的在前）；这只精灵放不了的（没有对应动作）不列
  const cur = buildP ? buildSkills(buildP, id) : [], on = new Set(cur.map(m => m.id)), used = cur.reduce((n, m) => n + slot(m), 0), pool = new Map();
  if (buildP) for (const mid of [...buildSkills(buildP, id, null).map(m => m.id), ...f.hidden, ...f.moves.slice().reverse(), ...(customOf(id).moves || [])]) { const m = moveOf(id, mid); if (m && !pool.has(m.id) && moveSeq(buildP.seqs, m) >= 0) pool.set(m.id, { ...m, ...editOf(id, m), hidden: f.hidden.includes(m.id), ext: m.id < 0 ? '新建的' : !f.hidden.includes(m.id) && !f.moves.includes(m.id) && !buildP.seqs.includes('moves_' + m.id) && '借来的' }); }
  $('bmhead').hidden = $('bmoves').hidden = $('bmmore').hidden = !pool.size; $('bslots').textContent = `${used} / ${SLOTS}`;
  $('bmoves').replaceChildren(...[...pool.values()].map(m => { const l = Object.assign(document.createElement('label'), { className: m.hidden ? 'chip five' : 'chip', title: (m.hidden ? '第五技能 · ' : m.ext ? m.ext + ' · ' : '') + moveMeta(m) }), box = Object.assign(document.createElement('input'), { type: 'checkbox', value: m.id, checked: on.has(m.id) });
    box.disabled = !box.checked && used + slot(m) > SLOTS; l.append(box, m.name); return l; }));
  if (!on.has(buildMove)) { buildMove = cur[0]?.id; buildDraft = false; }
  const em = pool.size && cur.find(m => m.id === buildMove); $('bmedit').hidden = !em;
  if (em) $('bmsel').replaceChildren(...cur.map(m => new Option(m.name, m.id, false, m.id === buildMove)));
  if (em && !buildDraft) { for (const k in EDIT) $('bm' + k).value = em[k] ?? ''; $('bmfx').replaceChildren(...parseFx(em).map(f => fxRow(f.id, f.args))); $('bmundo').hidden = !customOf(id).edits?.[em.id]; }   // 改到一半的不回填
}
function editCustom(fn) { const k = petKey(buildPet.id), c = customs[k] || {}; fn(c); if (Object.keys(c).length) customs[k] = c; else delete customs[k]; buildDirty = true; try { localStorage.setItem('seer-custom', JSON.stringify(customs)); } catch (e) {} drawBuild(); }
$('btype').onchange = e => editCustom(c => { if (e.target.value) c.type = +e.target.value; else delete c.type; });
$('bmoves').onchange = () => editCustom(c => {   // 一个都不勾 = 回到默认的配法；去掉的新建技能连同它的修改一起删
  const ids = [...$('bmoves').querySelectorAll('input:checked')].map(e => +e.value); if (ids.length) c.moves = ids; else delete c.moves;
  for (const k in c.news || {}) if (!ids.includes(+k)) { delete c.news[k]; delete c.edits?.[k]; }
  for (const k of ['news', 'edits']) if (c[k] && !Object.keys(c[k]).length) delete c[k];
});
// 借技能 / 新建技能：加进这只精灵带的技能里。它得有这一类的动作（物攻 / 特攻 / 属性），格子也得够
function takeMove(m, isNew) {
  const id = buildPet.id, cur = buildSkills(buildP, id);
  if (cur.some(x => x.id === m.id)) return toast('已经带着这个技能了');
  if (moveSeq(buildP.seqs, m) < 0) return toast(`这只精灵没有${CAT[m.cat]}的动作，放不了这个技能`);
  if (cur.reduce((n, x) => n + slot(x), 0) >= SLOTS) return toast('格子满了，先去掉一个技能');
  buildMove = m.id; buildDraft = false; editCustom(c => { if (isNew) (c.news ||= {})[m.id] = 1; c.moves = [...cur.map(x => x.id), m.id]; }); return true;
}
$('bmq').oninput = e => { const q = e.target.value.trim(); $('bmlist').replaceChildren(...(q ? Object.keys(DATA.moves).filter(k => k.startsWith(q) || DATA.moves[k][0].includes(q)).slice(0, 30) : []).map(k => new Option(moveMeta(moveInfo(k)), `${DATA.moves[k][0]} #${k}`))); };
$('bmborrow').onclick = () => {
  const q = $('bmq').value.trim(), mid = q.match(/#(\d+)$/)?.[1] || (DATA.moves[q] ? q : Object.keys(DATA.moves).find(k => DATA.moves[k][0] === q)), m = mid && moveInfo(mid);
  if (!m) return toast('没找到这个技能：输入名称或编号，再从下拉里选一个');
  if (takeMove(m)) $('bmq').value = '';
};
$('bmq').onkeydown = e => { if (e.key === 'Enter') $('bmborrow').click(); };
$('bmnew').onclick = () => takeMove({ ...NEW_MOVE, id: Math.min(0, ...Object.keys(customOf(buildPet.id).news || {}).map(Number)) - 1 }, true);
const editMove = fn => editCustom(c => { c.edits ||= {}; fn(c.edits); if (!Object.keys(c.edits).length) delete c.edits; });
const draft = () => { buildDraft = true; };
$('bmedit').oninput = draft;
$('bmedit').onchange = e => {
  if (e.target === $('bmsel')) { buildMove = +e.target.value; buildDraft = false; return drawBuild(); }   // 换一个技能编辑，没确认的就丢掉
  if (e.target.className === 'fxid') e.target.parentNode.replaceWith(fxRow(+e.target.value));           // 换了效果，参数换成这种效果的
  draft();
};
$('bmfx').onclick = e => { if (e.target.className === 'fxdel') { e.target.parentNode.remove(); draft(); } };
$('bmadd').onclick = () => { if ($('bmfx').children.length >= FX_MAX) return toast(`一个技能最多 ${FX_MAX} 个效果`); $('bmfx').append(fxRow(FXEDIT.keys().next().value)); draft(); };
$('bmok').onclick = () => {   // 点了「确认」才存，存完关掉弹窗（对战里随即生效）；和原技能一样的项不存
  if (!buildDraft) return closeBuild();
  const o = moveOf(buildPet.id, buildMove), d = {}, f = readFx(), flat = m => JSON.stringify(parseFx(m).map(x => [x.id, ...x.args]));
  for (const k in EDIT) { const v = EDIT[k]($('bm' + k).value); if (v !== '' && v !== (o[k] ?? 0)) d[k] = v; }
  if (flat(f) !== flat(o)) Object.assign(d, f);
  buildDraft = false; editMove(ed => { if (Object.keys(d).length) ed[buildMove] = d; else delete ed[buildMove]; }); closeBuild();
};
$('bmundo').onclick = () => { buildDraft = false; editMove(ed => delete ed[buildMove]); };
$('bhue').oninput = e => { if (buildSide >= 0) battle.sides[buildSide].hue = +e.target.value; };
function editBuild(fn, skip) { const k = petKey(buildPet.id), b = builds[k] || newBuild(); fn(b); builds[k] = b; buildDirty = true; try { localStorage.setItem('seer-build', JSON.stringify(builds)); } catch (e) {} drawBuild(skip); }
const clampInt = (v, max) => Math.min(max, Math.max(0, Math.round(+v) || 0));
$('bnature').onchange = e => editBuild(b => b.n = +e.target.value);
$('biv').oninput = e => editBuild(b => b.iv = clampInt(e.target.value, IV_MAX), e.target);
$('brows').oninput = e => { const i = [...$('brows').children].indexOf(e.target.closest('label')); editBuild(b => { const rest = EV_SUM - b.ev.reduce((a, v, j) => a + (j === i ? 0 : v), 0); b.ev[i] = clampInt(e.target.value, Math.min(EV_MAX, rest)); }, e.target.type === 'number' ? e.target : null); };
$('brows').onchange = $('biv').onchange = () => drawBuild();   // 输入完再把超出范围的数字改回来
$('breset').onclick = () => { delete builds[petKey(buildPet.id)]; delete customs[petKey(buildPet.id)]; buildDirty = true; try { localStorage.setItem('seer-build', JSON.stringify(builds)); localStorage.setItem('seer-custom', JSON.stringify(customs)); } catch (e) {} drawBuild(); };
function openBuild() {
  const x = state.mode === 'battle' ? battle.sides[battle.active]?.item : state.cur;
  if (x?.kind !== 'pet' || !petInfo(x.id)) return toast('先选一只精灵（要有种族值数据），再配属性、能力值和技能');
  const inBattle = state.mode === 'battle';
  buildPet = x; buildDirty = buildDraft = false; buildSide = inBattle ? battle.active : -1; buildP = inBattle ? battle.sides[battle.active].p : state.player;
  $('bname').textContent = [inBattle && ['我方 ·', '对方 ·'][buildSide], petName(x.id) || x.id, sexMark(x.id), '· 配置'].filter(Boolean).join(' '); drawBuild(); $('build').hidden = false;
}
function closeBuild() {   // 对战里队伍中的精灵改过配置，就重开一局
  if ($('build').hidden) return; $('build').hidden = true;
  if (buildDirty) syncView();   // 资料卡上有能力值
  if (buildDirty && state.mode === 'battle') battle.reload(petKey(buildPet.id));   // 正放着技能也照样重开，不然改了不生效
}
$('buildbtn').onclick = $('bcfg').onclick = openBuild; $('buildx').onclick = closeBuild; $('build').onclick = e => e.target === $('build') && closeBuild();
addEventListener('keydown', e => { if (e.key === 'Escape') closeBuild(); });
$('buildbtn').hidden = !NATURES.length;

const newStat = () => ({ dmg: 0, max: 0, maxName: '', moves: 0, crit: 0, heal: 0 });   // 一方这一局的数据，结算时用
const mkSide = () => ({ st: newStat(), item: null, p: null, seq: 0, frame: 0, acc: 0, hp: 0, max: 0, flash: 0, alpha: 1, hue: 0, info: null, skills: [], cur: null, stage: [0, 0, 0, 0, 0, 0], miss: false, status: null, buffs: newBuffs(), soul: [], shield: 0 });
/* 对战里结算的技能效果（按出现次数挑的最常见的几种，其余只显示说明）：
   4 / 5：一定概率改变自己 / 对手某项能力的等级；585：直接改变自己六项能力的等级；3：解除自己的能力下降；33：消除对手的能力提升；
   1：造成伤害的一半回复给自己；2：对手体力不到一半时威力翻倍。
   能力等级 −6 ~ +6，对应的倍率是 (2 + n) / 2 或 2 / (2 − n)，顺序同 STAT：攻击、防御、特攻、特防、速度、命中 */
const SIM = new Set([1, 2, 3, 4, 5, 33, 585, 10, 11, 12, 14, 15, 16, 20, 22, 47, 48, 57, 58, 191, 843]), STAT_S = ['攻击', '防御', '特攻', '特防', '速度', '命中'];
/* 异常状态和回合类效果（第二批）：
   10 / 11 / 12 / 14 / 15 / 16：一定概率让对手麻痹、中毒、烧伤、冻伤、害怕、睡眠；22 / 20：让对手 / 自己疲惫若干回合
   麻痹、害怕、睡眠、疲惫是控制类，这回合不能行动（睡眠被打到会醒）；中毒、烧伤、冻伤每到对手行动时掉最大体力的 1/8，烧伤还让攻击威力减半
   游戏的说明里没有写持续几回合，这里统一按控制类 2 回合、其余 3 回合算；同一时间只带一种异常
   843：之后 N 回合自己的技能先制 +M；48 / 191：N 回合内免疫异常（191 还会反弹给对方）；47：N 回合内免疫能力下降；58：之后 N 回合必定暴击；57：N 回合内每回合回复最大体力的 1/M */
const AILMENT = { 10: '麻痹', 11: '中毒', 12: '烧伤', 14: '冻伤', 15: '害怕', 16: '睡眠' }, CTL = new Set(['麻痹', '害怕', '睡眠', '疲惫']), DOT = new Set(['中毒', '烧伤', '冻伤']);
const newBuffs = () => ({ pri: 0, priLv: 0, immune: 0, reflect: false, noDown: 0, crit: 0, regen: 0, regenDiv: 8 });   // 各项是剩余回合数
const resetSide = x => Object.assign(x, { stage: [0, 0, 0, 0, 0, 0], miss: false, status: null, buffs: newBuffs(), shield: 0 });
const stageMul = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
/* 技能编辑里能加的效果：就是上面对战里会结算的那些，异常状态排前面。每项是 效果编号 → [名称, 各个参数…]，参数的个数和顺序同配置表；
   参数写成 [说明, 默认值, 最小, 最大]，'stat' 是选一项能力 */
const FX_P = ['概率 %', 100, 0, 100], FX_T = ['回合', 2, 1, 9], FX_MAX = 6;
const FXEDIT = new Map([
  [10, ['麻痹', FX_P]], [11, ['中毒', FX_P]], [12, ['烧伤', FX_P]], [14, ['冻伤', FX_P]], [15, ['害怕', FX_P]], [16, ['睡眠', FX_P]], [22, ['对手疲惫', FX_P, FX_T]], [20, ['自己疲惫', FX_P, FX_T]],
  [4, ['自己的能力等级', 'stat', FX_P, ['等级', 1, -6, 6]]], [5, ['对手的能力等级', 'stat', FX_P, ['等级', -1, -6, 6]]], [585, ['自己六项能力的等级', ...STAT_S.map(n => [n, 0, -6, 6])]],
  [3, ['解除自己的能力下降']], [33, ['消除对手的能力提升']], [1, ['伤害的一半回复给自己']], [2, ['对手体力不到一半时威力翻倍']],
  [843, ['之后几回合先制', FX_T, ['先制 +', 1, 1, 8]]], [48, ['免疫异常', FX_T]], [191, ['免疫并反弹异常', FX_T]], [47, ['免疫能力下降', FX_T]], [58, ['必定暴击', FX_T]], [57, ['每回合回复体力', FX_T, ['最大体力的 1 /', 8, 1, 16]]],
]);
/* ---------- 魂印：配置表里魂印只有一段说明，没有结构化的数据。这里把说明拆成短句，只认写法固定的那些条件和效果，
   认不出的句子不生效（血条下的「魂印」上会列出模拟了哪几句）。效果分两类：常驻的（增伤、减伤、吸血、暴击率、先制、免疫）出手时按当时的局面算；
   其余的到时机才结算：enter 登场、start 自己行动前、end 自己行动后、use 用了技能、atk 攻击打中 ---------- */
const SOUL_WHEN = [[/^(?:每回合|回合)开始时/, 'start'], [/^(?:战斗阶段结束时|(?:每回合|回合)结束[时后])/, 'end'], [/^(?:自身)?(?:每次)?(?:登场时|出战时)|^战斗开始时/, 'enter'], [/^(?:自身)?(?:攻击时|使用攻击技能[时后]|攻击(?:技能)?命中[时后]|攻击后)/, 'atk'], [/^(?:自身)?使用技能[时后]/, 'use']];
// 小标题定时机，只认这几种；别的（「被击败效果」「限定效果（每场战斗限1次）」、带名字的状态……）下面的内容都不算
const SOUL_HEAD = [[/^(?:常驻|触发)效果$/, 'always'], [/^回合开始(?:效果|时)$/, 'start'], [/^(?:战阶结束效果|回合结束效果|战斗阶段结束时|回合结束[时后])$/, 'end'], [/^(?:登场效果|出战效果|战斗开始效果|(?:自身)?(?:每次)?登场时)$/, 'enter'], [/^(?:攻击技能额外效果|自身使用攻击技能[时后]|自身攻击技能命中[时后])$/, 'atk'], [/^(?:技能额外效果|自身使用技能[时后])$/, 'use']];
const WHO = '(自身|对手)?', hpOf = (x, f) => x.hp / x.max - f;
const SOUL_IF = [   // 认得的条件：返回 (自己, 对手) => 是否成立
  [`${WHO}体力(低于|高于)(?:自身|其)?最大体力的(\\d+)/(\\d+)`, m => (a, o) => (m[2] === '低于' ? -1 : 1) * hpOf(m[1] === '对手' ? o : a, m[3] / m[4]) > 0],
  [`${WHO}体力(低于|高于)(?:对手|自身)`, m => (a, o) => (m[2] === '低于' ? -1 : 1) * (m[1] === '对手' ? -1 : 1) * (a.hp - o.hp) > 0],
  [`${WHO}(不)?处于(能力提升|能力下降|异常)状态`, m => (a, o) => { const x = m[1] === '对手' ? o : a; return !m[2] === (m[3] === '异常' ? !!x.status : x.stage.some(v => m[3] === '能力提升' ? v > 0 : v < 0)); }],
].map(([re, fn]) => [new RegExp(`^[若当]?(?:${re})时?$`), fn]);
const ME = '(?:令|使)?(?:自身)?(?:当回合)?', PCT = '(\\d+)%', FRAC = '(?:(\\d+)/(\\d+)|(\\d+)%)', frac = (m, i) => m[i + 2] ? m[i + 2] / 100 : m[i] / m[i + 1];
const SOUL_FX = [
  [`${ME}造成的(?:攻击)?伤害(?:额外)?(?:提升|增加)${PCT}`, m => ({ k: 'up', v: +m[1] })],
  [`${ME}造成的(?:攻击)?伤害翻倍`, () => ({ k: 'up', v: 100 })],
  [`${ME}受到的(?:攻击)?伤害(?:额外)?(?:减少|降低)${PCT}`, m => ({ k: 'down', v: +m[1] })],
  [`${ME}造成的攻击伤害${PCT}额外恢复至自身体力`, m => ({ k: 'leech', v: +m[1] })],
  [`${ME}(?:使用)?(?:攻击(?:技能)?)?${PCT}打出致命一击`, m => ({ k: 'crit', v: +m[1] })],
  [`${ME}(?:攻击(?:技能)?)?必定(?:打出)?致命一击`, () => ({ k: 'crit', v: 100 })],
  [`${ME}(?:所有技能|攻击技能)?先制\\+(\\d+)`, m => ({ k: 'pri', v: +m[1] })],
  [`${ME}(?:天生)?免疫(?:受到的)?(?:所有)?异常状态和能力下降(?:状态)?`, () => ({ k: 'immune', noDown: 1 })],
  [`${ME}(?:天生)?免疫(反弹)?(?:受到的)?(?:所有)?异常状态`, m => ({ k: 'immune', reflect: !!m[1] })],
  [`${ME}(?:天生)?免疫(?:受到的)?(?:所有)?能力下降(?:状态)?`, () => ({ k: 'noDown' })],
  [`${ME}(?:恢复|回复)(?:自身)?(\\d+)(?:-(\\d+))?点体力`, m => ({ k: 'heal', n: +m[1], n2: +m[2] || 0 })],
  [`${ME}(?:恢复|回复)(?:自身)?最大体力的${FRAC}`, m => ({ k: 'heal', f: frac(m, 1) })],
  [`${ME}(?:恢复|回复)(?:自身)?${PCT}的最大体力`, m => ({ k: 'heal', f: m[1] / 100 })],
  [`${ME}(?:恢复|回复)(?:自身)?已损失体力的${FRAC}`, m => ({ k: 'heal', lost: frac(m, 1) })],
  [`吸取对手(\\d+)点体力`, m => ({ k: 'drain', n: +m[1] })],
  [`吸取对手最大体力的${FRAC}`, m => ({ k: 'drain', f: frac(m, 1) })],
  [`(?:给对手)?附加(?:给对手)?(\\d+)(?:-(\\d+))?点(?:固定|真实)伤害`, m => ({ k: 'hurt', n: +m[1], n2: +m[2] || 0 })],
  [`附加(对手|自身)最大体力的?${FRAC}的百分比伤害`, m => ({ k: 'hurt', f: frac(m, 2), mine: m[1] === '自身' })],
  [`${ME}全属性\\+(\\d+)`, m => ({ k: 'stage', v: +m[1] })],
  [`${ME}(${STAT_S.join('|')})(?:等级)?\\+(\\d+)`, m => ({ k: 'stage', st: STAT_S.indexOf(m[1]), v: +m[2] })],
  [`令?对手全属性-(\\d+)`, m => ({ k: 'stage', foe: 1, v: -m[1] })],
  [`令?对手(${STAT_S.join('|')})(?:等级)?-(\\d+)`, m => ({ k: 'stage', foe: 1, st: STAT_S.indexOf(m[1]), v: -m[2] })],
  [`令对手([^\\d、和与]{2,4})`, m => { const d = TEXT.status[m[1]] || '', ctl = CTL.has(m[1]) || /^控制类/.test(d), dot = DOT.has(m[1]) || /扣除最大体力的1\/8/.test(d); if (ctl) CTL.add(m[1]); else if (dot) DOT.add(m[1]); return (ctl || dot) && { k: 'ail', name: m[1] }; }],
  [`(?:为自身附加|自身获得|获得|附加)(\\d+)点护盾`, m => ({ k: 'shield', n: +m[1] })],
  [`消除对手(?:的)?能力提升(?:状态)?`, () => ({ k: 'clear' })],
  [`解除自身(?:所处的)?(?:异常状态|能力下降状态)`, m => ({ k: 'cure' })],
].map(([re, fn]) => [new RegExp(`^(?:${re})$`), fn]);
const SOUL_PASSIVE = new Set(['up', 'down', 'leech', 'crit', 'pri', 'immune', 'noDown']);
// 魂印没有结构化的数据，只有一段说明：按行拆成短句，认得的条件和效果才算；碰到认不出的，这一行剩下的都不要（多半是跟着它的条件）
function parseSoul(text) {
  const out = []; let sect = null, sawIf = false, line = 0;
  for (const raw of String(text || '').replace(/免疫并反弹/g, '免疫反弹').split('\n')) {
    const t = raw.trim(); line++; if (!t) continue;
    if (/[：:]$/.test(t)) { sect = SOUL_HEAD.find(([re]) => re.test(t.slice(0, -1)))?.[1]; sawIf = false; continue; }
    if (!sect) continue;
    const lead = /^[^，,；;。]*若/.test(t); if (sawIf && !lead) continue;   // 前面几行是「若…则…」，这一行又不带条件：分不清它算不算在条件里，不要
    sawIf ||= lead;
    let when = sect, cond = [], prev = null, els = null;
    for (let c of t.split(/[，,；;。则且并]/)) {
      c = c.trim(); const w = SOUL_WHEN.find(([re]) => re.test(c)); if (w) { when = w[1]; c = c.replace(w[0], ''); }
      if (!c) continue;
      if (c === '未触发') { if (!prev || !prev.p) break; els = prev; continue; }
      const q = SOUL_IF.map(([re, fn]) => [c.match(re), fn]).find(x => x[0]); if (q) { cond = c[0] === '若' ? [q[1](q[0])] : [...cond, q[1](q[0])]; continue; }
      const p = c.match(/^(\d+)%(?:的?(?:概率|几率))?(?=令|附加|吸取|恢复|消除|使|自身|对手|全属性)/), body = p ? c.slice(p[0].length) : c;
      let e; for (const [re, fn] of SOUL_FX) { const m = body.match(re); if (m) { e = fn(m); break; } }
      const passive = e && SOUL_PASSIVE.has(e.k);
      if (!e || !passive && when === 'always' || els && (passive || when !== els.when)) break;
      out.push(prev = { ...e, when, line, src: c, ...(p && { p: +p[1] }), ...(cond.length && { cond }), ...(els && { els: 1 }) });
    }
  }
  return out;
}
const soulFx = id => { const k = petKey(id), t = TEXT.soul?.[k]; return t ? soulCache[k] ||= parseSoul(t) : []; }, soulCache = {};
const soulOn = (e, a, o) => !e.cond || e.cond.every(f => f(a, o));
const soulSum = (a, o, k, atk = true) => a.soul.reduce((n, e) => e.k === k && (atk || e.when !== 'atk') && soulOn(e, a, o) ? n + (e.v ?? 1) : n, 0);   // 常驻的一种效果现在合计多少；atk：这次用的是不是攻击技能
const SOUL_AT = { enter: '登场时', start: '行动前', end: '行动后', use: '用技能时', atk: '攻击命中时' };
const soulNote = e => '· ' + (SOUL_AT[e.when] || '') + (e.els ? '（上一句没触发时）' : e.cond ? '（条件成立时）' : '') + e.src;
// 一次攻击打出多少：roll 是 0.85 ~ 1 的浮动。真正结算、伤害计算和自动选招都用它
function damage(a, t, sk, roll = 1, crit = false) {
  const eff = sk.cat === 2 ? 0 : effect(sk.type, t.info.type); if (!eff) return 0;
  const sp = sk.cat === 1, A = (sp ? a.info.spa : a.info.atk) * stageMul(a.stage[sp ? 2 : 0]), Df = (sp ? t.info.spd : t.info.def) * stageMul(t.stage[sp ? 3 : 1]);
  const power = (sk.power || 60) * (sk.fx.includes(2) && t.hp < t.max / 2 ? 2 : 1) * (a.status?.name === '烧伤' ? .5 : 1);
  const soul = (1 + soulSum(a, t, 'up') / 100) * Math.max(.1, 1 - soulSum(t, a, 'down') / 100);
  return Math.max(1, Math.round((42 * power * A / Df / 50 + 2) * (sk.type && sk.type === a.info.type ? 1.5 : 1) * eff * (crit ? 1.5 : 1) * roll * soul));
}
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
// 效果编辑里的一行：选哪种效果 + 它的参数 + 删除。对战里不结算的原有效果也列出来（参数原样留着），可以换掉或删掉
function fxRow(id, args = []) {
  const spec = FXEDIT.get(id), sel = el('select', { className: 'fxid', title: '效果' }, ...[...FXEDIT].map(([k, v]) => new Option(v[0], k)));
  if (!spec) sel.add(new Option(`${DATA.fx[id]?.[1] || '其他效果'}（对战里不结算）`, id)); sel.value = id;
  const row = el('div', { className: 'fxrow' }, sel, ...(spec || []).slice(1).map((a, k) => a === 'stat'
    ? el('select', { title: '哪一项能力' }, ...STAT_S.map((n, i) => new Option(n, i, false, i === (args[k] ?? 0))))
    : el('label', {}, a[0], el('input', { type: 'number', min: a[2], max: a[3], value: args[k] ?? a[1] }))), el('button', { className: 'fxdel', title: '去掉这个效果', textContent: '×' }));
  if (!spec) row.dataset.args = JSON.stringify(args);
  return row;
}
const readFx = () => {   // 把编辑里的几行读成 { fx, args }，数字按各自的范围收一下
  const fx = [], args = [];
  for (const row of $('bmfx').children) {
    const id = +row.querySelector('.fxid').value, spec = FXEDIT.get(id); fx.push(id);
    args.push(...(spec ? [...row.querySelectorAll('label input, select:not(.fxid)')].map((e, k) => { const a = spec[k + 1]; return a === 'stat' ? clampInt(e.value, 5) : Math.max(a[2], Math.min(a[3], Math.round(+e.value) || 0)); }) : nums(JSON.parse(row.dataset.args || '[]'))));
  }
  return { fx, args };
};
const parseFx = m => { let i = 0; return (m.fx || []).map(id => { const n = DATA.fx[id]?.[0] || 0, args = (m.args || []).slice(i, i + n); i += n; return { id, args }; }); };
const TEAM_MAX = 6, BUFF_FX = { 843: 'pri', 48: 'immune', 191: 'immune', 47: 'noDown', 58: 'crit' };
/* 一方的队伍最多 6 只：teams[i] 是整队，sides[i] 指着其中正在场上的那一只（每只各记各的体力、PP 和这一局的数据）；空着的一方 sides[i] 是个空位、teams[i] 是空的。
   倒下一只换下一只，全队倒下才结算；能力等级、异常和持续效果下场就清掉 */
const battle = {
  sides: [mkSide(), mkSide()], teams: [[], []], active: 0, add: false, need: -1, turn: 1, attacker: -1, auto: false, next: 0, wait: 0, ko: false, free: false, queue: [], pending: 0, skipT: 0, skipSide: 0,
  get ready() { return this.sides.every(s => s.p); },
  get busy() { return !this.ready || !!this.over || this.attacker >= 0 || this.queue.length > 0 || this.pending > 0 || this.skipT > 0 || this.need >= 0; },   // need：我方有精灵倒下，等着挑下一只
  fresh() { this.over = null; this.teams.flat().forEach(s => s.st = newStat()); $('result').hidden = true; },   // 新的一局：清掉上一局的结算和数据
  idx: (s, name) => Math.max(0, s.p.seqs.indexOf(name)),
  // 上场：有 appear 动作就播，没有则从白色剪影淡入；能力等级、异常和持续效果清掉，再结算魂印的登场效果
  enter(i) {
    const s = this.sides[i], a = s.p.seqs.indexOf('appear');
    resetSide(s); Object.assign(s, { frame: 0, acc: 0, alpha: 0, cur: null, seq: a >= 0 ? a : this.idx(s, 'standby'), flash: a >= 0 ? 0 : 1.6 });
    this.soul(i, 'enter');
  },
  // 把一只精灵装进一个位置：动画、100 级能力值（配过性格和学习力的按配置算，属性可以在「配置」里改）、技能、魂印。调用方已 prepare
  load(s, item) {
    Object.assign(s, { item, p: ensurePlayer(item) }); item.thumb ||= makeThumb(item);
    const st = calcStats(item.id);
    s.info = { ...st, type: typeOf(item.id) }; s.max = s.hp = st.hp; s.skills = buildSkills(s.p, item.id); s.soul = soulFx(item.id);
  },
  // 开一局：双方全队回满，各自的第一只上场
  restart() {
    this.fresh(); Object.assign(this, { turn: 1, ko: false, next: 0, wait: .6, queue: [], pending: 0, skipT: 0, need: -1, attacker: -1 });
    this.teams.forEach((t, i) => { t.forEach(m => { resetSide(m); m.hp = m.max; m.skills.forEach(k => k.left = k.pp || 5); }); if (t[0]) this.sides[i] = t[0]; });
    this.sides.forEach((s, i) => s.p && this.enter(i)); this.ui();
  },
  // 从列表里点了一只：换掉第 i 方场上的那只（排到队首），重开一局；开着「编队」时改成加进队伍
  assign(item, i = this.active) {
    if (item.kind !== 'pet') return void ($('info').textContent = '对战模式只能选择精灵');
    if (this.attacker >= 0) return;
    if (this.add && this.teams[i].length) return this.join(item, i);
    const s = this.sides[i];
    if (s.item !== item) s.hue = 0;   // 换了一只，色相还原
    try { this.load(s, item); } catch (e) { return void ($('info').textContent = `${item.id} 解析失败：${e.message}`); }
    this.teams[i] = [s, ...this.teams[i].filter(m => m !== s && m.item !== item)];
    if (!this.sides[1 - i].p) this.active = 1 - i;
    $('info').textContent = ''; this.restart(); renderList(); writeLink();
  },
  join(item, i = this.active) {   // 加进第 i 方队伍的后排，场上不动
    const t = this.teams[i], m = mkSide();
    if (!t.length) return this.assign(item, i);
    if (t.some(x => x.item === item)) return toast('这只已经在队伍里了');
    if (t.length >= TEAM_MAX) return toast(`一队最多 ${TEAM_MAX} 只`);
    try { this.load(m, item); } catch (e) { return void ($('info').textContent = `${item.id} 解析失败：${e.message}`); }
    t.push(m); this.ui(); renderList(); writeLink();
  },
  kick(i, k) { if (this.teams[i][k] !== this.sides[i]) { this.teams[i].splice(k, 1); this.ui(); renderList(); writeLink(); } },   // 把后排的一只移出队伍
  forget(x) {   // 这只精灵被移出了列表：队伍里的也撤掉，重开一局
    if (!this.teams.flat().some(m => m.item === x)) return;
    this.teams.forEach((t, i) => { this.teams[i] = t.filter(m => m.item !== x); if (this.sides[i].item === x) this.sides[i] = this.teams[i][0] || mkSide(); });
    this.restart();
  },
  reload(key) {   // 这只精灵的配置改了：队伍里是它的都重新装一遍，重开一局
    const ms = this.teams.flat().filter(m => petKey(m.item.id) == key);
    if (ms.length) { ms.forEach(m => this.load(m, m.item)); this.restart(); }
  },
  async fill() {   // 随机组队：双方都用已导入的精灵补满
    const pets = [...library.values()].filter(x => x.kind === 'pet');
    if (this.attacker >= 0 || pets.length < 2) return toast('至少要导入两只精灵');
    this.add = false;
    for (const i of [0, 1]) for (const x of pets.filter(x => !this.teams[i].some(m => m.item === x)).sort(() => Math.random() - .5).slice(0, TEAM_MAX - this.teams[i].length)) {
      try { await prepare(x); this.join(x, i); } catch (e) {}   // 解析不了的跳过
    }
    this.restart();
  },
  // 自动选招：能打倒就打（先制高的优先），否则挑估出来伤害最高的；属性技能看它的效果现在有没有用，体力低了才想着回复。没有能用的技能返回 -1
  choose(i) {
    const a = this.sides[i], t = this.sides[1 - i];
    const worth = sk => {
      if (sk.cat !== 2) { const n = damage(a, t, sk, .92); return (n >= t.hp + t.shield ? t.max * (2 + (sk.pri || 0) / 10) : n) * (sk.acc > 0 && sk.acc < 100 ? sk.acc / 100 : 1); }
      let v = 0, known = false;
      for (const { id, args: g } of parseFx(sk)) {
        if (!SIM.has(id)) continue; known = true;
        if (AILMENT[id] || id === 22) v += t.status || t.buffs.immune > 0 || soulSum(t, a, 'immune') ? 0 : t.max * (CTL.has(AILMENT[id] || '疲惫') ? .35 : .2) * g[0] / 100;
        else if (id === 4) v += g[2] > 0 && a.stage[g[0]] < 2 ? t.max * .12 * g[2] * g[1] / 100 : 0;
        else if (id === 5) v += g[2] < 0 && t.stage[g[0]] > -2 ? t.max * -.08 * g[2] * g[1] / 100 : 0;
        else if (id === 585) v += t.max * .08 * g.reduce((n, lv, st) => n + (lv > 0 && a.stage[st] < 2 ? lv : 0), 0);
        else if (id === 3) v += a.stage.some(x => x < 0) ? t.max * .15 : 0;
        else if (id === 33) v += t.stage.some(x => x > 0) ? t.max * .2 : 0;
        else if (id === 57) v += a.buffs.regen > 0 || a.hp > a.max * .6 ? 0 : a.max * .3;
        else if (BUFF_FX[id] && !(a.buffs[BUFF_FX[id]] > 0)) v += t.max * .1;
      }
      return known ? v : a.hp < a.max / 2 ? a.max * .17 : 0;   // 不认识的属性技能在对战里是回一点体力
    };
    return a.skills.map((sk, k) => [sk.left > 0 ? worth(sk) * (.9 + Math.random() * .2) : -1, k]).filter(x => x[0] >= 0).sort((x, y) => y[0] - x[0])[0]?.[1] ?? -1;
  },
  // 点了第 i 方的第 k 个技能。回合制下另一方自己选一个（choose），先比先制等级，再比速度；「自由出招」时点哪个放哪个
  cast(i, k) {
    const s = this.sides[i], sk = s.skills[k];
    if (this.busy || !sk || sk.left <= 0) return;
    if (this.free) return this.act(i, k);
    const pick = this.choose(1 - i), spd = j => this.sides[j].info.spe * stageMul(this.sides[j].stage[4]);
    const prio = ([j, n]) => { const x = this.sides[j], m = x.skills[n]; return (m.pri || 0) + (x.buffs.pri > 0 ? x.buffs.priLv : 0) + soulSum(x, this.sides[1 - j], 'pri', m.cat !== 2); };
    const mine = [i, k], theirs = pick < 0 ? null : [1 - i, pick];
    const first = !theirs || (prio(mine) !== prio(theirs) ? prio(mine) > prio(theirs) : spd(i) !== spd(1 - i) ? spd(i) > spd(1 - i) : Math.random() < .5);
    this.queue = !theirs ? [mine] : first ? [mine, theirs] : [theirs, mine];
    this.advance();
  },
  // 点了第 i 方队伍里的第 k 只：换它上场。回合制下换人占这一回合的行动，对方照常出招；自己那只倒下后挑替补不占回合
  swap(i, k) {
    const m = this.teams[i][k];
    if (!m || m === this.sides[i] || !m.hp) return;
    if (this.need === i) { this.need = -1; $('toast').hidden = true; return this.bring(i, k); }
    if (this.busy) return;
    if (this.free) return this.bring(i, k);
    const pick = this.choose(1 - i);
    this.queue = pick < 0 ? [[i, k, true]] : [[i, k, true], [1 - i, pick]]; this.advance();
  },
  bring(i, k) {   // 第 k 只上场；出场动作播完（没有就停一下）算这次行动结束
    this.sides[i] = this.teams[i][k]; this.enter(i);
    if (this.sides[i].p.seqs.includes('appear')) { this.attacker = i; this.ui(); } else this.idle(i);
    renderList();
  },
  // 有精灵倒下：队伍里还有能上的就换一只（我方自己挑；对方、自动对战和自由出招时挑打得最疼的），全倒了才结算
  fall() {
    const l = this.sides.findIndex(x => x.p && !x.hp), t = this.teams[l], o = this.sides[1 - l], rest = t.map((_, k) => k).filter(k => t[k].hp > 0);
    if (!rest.length) return this.end(l);
    if (l === 0 && !this.auto && !this.free && rest.length > 1) { this.need = 0; this.active = 0; return toast('我方倒下了：点血条下面的头像，挑下一只上场'); }
    const v = m => Math.max(0, ...m.skills.map(sk => damage(m, o, sk, .92)));
    this.bring(l, rest.reduce((b, k) => v(t[k]) > v(t[b]) ? k : b));
  },
  advance() { const a = this.queue.shift(); if (a) a[2] ? this.bring(a[0], a[1]) : this.act(a[0], a[1]); },
  act(i, k) {
    const s = this.sides[i], o = this.sides[1 - i], sk = s.skills[k];
    if (o.status && DOT.has(o.status.name)) {   // 对手身上的持续伤害，在我方行动开始时结算
      const n = Math.min(o.hp, Math.round(o.max / 8)); if (!this.demo) o.hp -= n; s.st.dmg += n; this.float(1 - i, `${o.status.name} -${n}`);
      if (!o.hp) { this.ko = true; sfx.play('ko'); return this.idle(i); }
    }
    if (this.soul(i, 'start')) return this.idle(i);   // 魂印把对手打倒了
    if (s.status && CTL.has(s.status.name)) { this.float(i, `${s.status.name}，无法行动`); return this.idle(i); }   // 控制类异常：这回合动不了
    if (s.buffs.regen > 0) { const n = Math.min(s.max - s.hp, Math.round(s.max / s.buffs.regenDiv)); if (n > 0) { s.hp += n; this.float(i, `+${n}`, true); } }
    sk.left--; s.st.moves++; s.cur = sk; Object.assign(s, { seq: sk.seq, frame: 0, acc: 0 }); this.attacker = i;
    s.miss = sk.cat !== 2 && sk.acc > 0 && sk.acc < 100 && Math.random() * 100 >= sk.acc * stageMul(s.stage[5]);   // 命中率在出手时就定下来
    this.banner(i, sk.name); this.ui();
  },
  idle(i) { this.skipSide = i; this.skipT = .9; this.ui(); },   // 这回合没有出招动画：停一下再往下走
  finish(i) {   // 第 i 方的行动结束：自己的异常和各种持续效果过掉一回合，再决定接下来轮到谁
    const s = this.sides[i];
    this.attacker = -1; this.wait = .5; this.soul(i, 'end');
    if (s.status && --s.status.turns <= 0) { this.float(i, `${s.status.name}解除`, true); s.status = null; }
    for (const k of ['pri', 'immune', 'noDown', 'crit', 'regen']) if (s.buffs[k] > 0) s.buffs[k]--;
    if (this.ko) { this.ko = false; this.queue = []; this.fall(); }   // 有精灵倒下：换下一只，或者出结算
    else if (this.queue.length) this.pending = .45;   // 这一回合另一方还没出手，稍等一下接着来
    else { this.turn++; this.next = 1 - i; }          // 双方都出过手（或自由出招）：回合 +1
    if (!s.skills.some(k => k.left > 0)) s.skills.forEach(k => k.left = k.pp || 5);   // PP 全部用完就回满
    this.ui();
  },
  // 出招方 i 的动画走到 action_hit 帧：先算伤害，再结算附加效果
  hit(i) {
    const a = this.sides[i], sk = a.cur, self = sk.cat === 2, t = this.sides[1 - i], fx = parseFx(sk);
    if (a.miss) { a.miss = false; this.float(1 - i, '未命中'); return this.ui(); }
    const notes = [[], []]; let eff = 1, known = false, n = 0;   // notes：每一方头上要依次飘的字
    if (!self) {
      eff = effect(sk.type, t.info.type);
      const crit = a.buffs.crit > 0 || Math.random() < Math.max(1 / 16, soulSum(a, t, 'crit') / 100);
      n = damage(a, t, sk, .85 + Math.random() * .15, crit);
      if (!this.demo) { const ab = Math.min(t.shield, n); t.shield -= ab; t.hp = Math.max(0, t.hp - n + ab); if (ab) notes[1 - i].push([`护盾挡下 ${ab}`, true]); }   // 「不扣血」时只飘数字
      Object.assign(a.st, { dmg: a.st.dmg + n, crit: a.st.crit + (crit && n ? 1 : 0) }, n > a.st.max ? { max: n, maxName: sk.name } : null);
      if (n) {
        const h = t.p.seqs.indexOf('hited');
        if (h >= 0) Object.assign(t, { seq: h, frame: 0, acc: 0 });
        t.flash = 1; this.shake(sk.cat ? 13 : 7);   // 受击闪白 + 震屏
        if (!t.hp) this.ko = true;
        else if (t.status?.name === '睡眠') { t.status = null; notes[1 - i].push(['睡眠解除', true]); }   // 被打醒
        const back = Math.min(a.max - a.hp, Math.round(n * ((fx.some(f => f.id === 1) ? 50 : 0) + soulSum(a, t, 'leech')) / 100));   // 技能自带的吸血加上魂印的
        if (back > 0) { a.hp += back; a.st.heal += back; setTimeout(() => this.float(i, `+${back}`, true), 260); }
      }
      if (!t.hp) sfx.play('ko');
      this.float(1 - i, !t.hp ? '击败！' : !eff ? '无效' : (crit ? '暴击 ' : '') + (eff > 1 ? '克制 ' : eff < 1 ? '微弱 ' : '') + `-${n}`);
    }
    // 附加效果。属性免疫（打出「无效」）时，针对对手的效果也不生效
    const roll = pct => Math.random() * 100 < pct, bump = (j, st, lv) => this.bump(j, st, lv, notes), afflict = (j, name, turns) => this.afflict(j, name, turns, notes, i);
    for (const f of fx) {
      if (!SIM.has(f.id)) continue;
      known = true; const g = f.args;
      if (f.id === 4 || f.id === 5) { const j = f.id === 4 ? i : 1 - i; if (g[0] >= 0 && g[0] < 6 && g[2] && (j === i || eff) && roll(g[1])) bump(j, g[0], g[2]); }
      else if (f.id === 585) g.forEach((lv, st) => { if (lv && st < 6) bump(i, st, lv); });
      else if (f.id === 3 && a.stage.some(v => v < 0)) { a.stage = a.stage.map(v => Math.max(0, v)); notes[i].push(['解除弱化', true]); }
      else if (f.id === 33 && eff && t.stage.some(v => v > 0)) { t.stage = t.stage.map(v => Math.min(0, v)); notes[1 - i].push(['强化被消除', false]); }
      else if (AILMENT[f.id]) { if (eff && roll(g[0])) afflict(1 - i, AILMENT[f.id], CTL.has(AILMENT[f.id]) ? 2 : 3); }
      else if (f.id === 22) { if (eff && roll(g[0])) afflict(1 - i, '疲惫', g[1] || 1); }
      else if (f.id === 20) { if (roll(g[0])) afflict(i, '疲惫', g[1] || 1); }
      // 下面几种是「之后 N 回合」的持续效果。每方行动结束时回合数减一，施放的这一回合也算一次，所以多记一回合
      else if (f.id === 843) { a.buffs.pri = g[0] + 1; a.buffs.priLv = g[1] || 1; notes[i].push([`先制 +${a.buffs.priLv}`, true]); }
      else if (f.id === 48 || f.id === 191) { a.buffs.immune = g[0] + 1; a.buffs.reflect = f.id === 191; notes[i].push([f.id === 191 ? '免疫并反弹异常' : '免疫异常', true]); }
      else if (f.id === 47) { a.buffs.noDown = g[0] + 1; notes[i].push(['免疫弱化', true]); }
      else if (f.id === 58) { a.buffs.crit = g[0] + 1; notes[i].push(['必定暴击', true]); }
      else if (f.id === 57) { a.buffs.regen = g[0] + 1; a.buffs.regenDiv = g[1] || 8; notes[i].push(['持续回复', true]); }
    }
    if (self) {   // 属性技能：有认识的效果就按效果来，否则沿用老办法回一点体力
      if (!known) { const n = Math.min(a.max - a.hp, Math.round(a.max * (.12 + Math.random() * .1))); a.hp += n; this.float(i, `+${n}`, true); }
      sfx.play('heal');
    }
    this.soul(i, 'use', notes); if (n) this.soul(i, 'atk', notes);
    this.flush(notes, 320); this.ui();
  },
  flush(notes, base = 0) { notes.forEach((ns, j) => ns.forEach(([tx, good], n) => setTimeout(() => this.float(j, tx, good), base + 300 * n))); },   // 一条一条飘，不叠在一起
  bump(j, st, lv, notes) {   // 第 j 方的一项能力等级升降；免疫能力下降的（技能给的，或者魂印带的）挡掉
    const sd = this.sides[j], was = sd.stage[st];
    if (lv < 0 && (sd.buffs.noDown > 0 || sd.soul.some(e => (e.k === 'noDown' || e.noDown) && soulOn(e, sd, this.sides[1 - j])))) return void (notes[j].at(-1)?.[0] !== '免疫弱化' && notes[j].push(['免疫弱化', true]));
    sd.stage[st] = Math.max(-6, Math.min(6, was + lv)); if (sd.stage[st] !== was) notes[j].push([`${STAT_S[st]} ${lv > 0 ? '+' : ''}${lv}`, lv > 0]);
  },
  afflict(j, name, turns, notes, from) {   // 给第 j 方上异常（from 是谁出的手）：免疫的挡掉，带反弹的还给对方；已经有异常的不叠加
    const sd = this.sides[j], me = this.sides[from], soulImm = sd.soul.filter(e => e.k === 'immune' && soulOn(e, sd, this.sides[1 - j]));
    if (sd.buffs.immune > 0 || soulImm.length) {
      notes[j].push(['免疫异常', true]);
      if ((sd.buffs.immune > 0 && sd.buffs.reflect || soulImm.some(e => e.reflect)) && j !== from && !me.status && !(me.buffs.immune > 0)) { me.status = { name, turns }; notes[from].push([`${name}（被反弹）`, false]); }
      return;
    }
    if (sd.status || !sd.hp) return;
    sd.status = { name, turns }; notes[j].push([name, false]);
  },
  // 魂印里到时机才结算的效果（when：enter / start / end / use / atk）。notes 传进来就把要飘的字记进去，不传就自己飘。返回有没有精灵倒下
  soul(i, when, notes) {
    const a = this.sides[i], o = this.sides[1 - i], own = !notes; notes ||= [[], []];
    if (!o.p || !a.hp) return false;
    const say = (j, tx, good) => notes[j].push(['魂印 ' + tx, good]), amt = (e, x) => e.f ? x.max * e.f : e.n2 ? e.n + Math.random() * (e.n2 - e.n) : e.n, ALL = e => e.st == null ? [0, 1, 2, 3, 4, 5] : [e.st];
    const gain = n => { n = Math.min(a.max - a.hp, Math.round(n)); if (n > 0) { a.hp += n; a.st.heal += n; say(i, `+${n}`, true); } };
    const lose = n => { n = Math.min(o.hp, Math.round(n)); if (n > 0) { if (!this.demo) o.hp -= n; a.st.dmg += n; say(1 - i, `-${n}`); } return n; };
    let line = 0, last = true;   // last：同一行里上一句触发了没有，「未触发则…」要看它
    for (const e of a.soul) {
      if (e.when !== when || SOUL_PASSIVE.has(e.k)) continue;
      if (e.line !== line) { line = e.line; last = true; }
      if (e.els ? last || !soulOn(e, a, o) : !(last = soulOn(e, a, o) && Math.random() * 100 < (e.p ?? 100))) continue;
      if (e.k === 'heal') gain(e.lost ? (a.max - a.hp) * e.lost : amt(e, a));
      else if (e.k === 'shield') { a.shield += e.n; say(i, `护盾 +${e.n}`, true); }
      else if (e.k === 'cure') { if (a.status) { a.status = null; say(i, '解除异常', true); } }
      else if (e.k === 'stage' && !e.foe) ALL(e).forEach(st => this.bump(i, st, e.v, notes));
      else if (!o.hp) continue;   // 下面都是冲着对手去的，对手已经倒下就不用了
      else if (e.k === 'stage') ALL(e).forEach(st => this.bump(1 - i, st, e.v, notes));
      else if (e.k === 'drain') gain(lose(amt(e, o)));
      else if (e.k === 'hurt') lose(amt(e, e.mine ? a : o));
      else if (e.k === 'ail') this.afflict(1 - i, e.name, CTL.has(e.name) ? 2 : 3, notes, i);
      else if (e.k === 'clear' && o.stage.some(v => v > 0)) { o.stage = o.stage.map(v => Math.min(0, v)); say(1 - i, '强化被消除'); }
    }
    if (!o.hp && !this.ko) { this.ko = true; sfx.play('ko'); }
    if (own) this.flush(notes);
    return this.ko;
  },
  shake(px) {
    const r = () => (Math.random() * 2 - 1) * px;
    $('gl').animate([...Array.from({ length: 6 }, () => ({ transform: `translate(${r()}px,${r()}px)` })), { transform: 'none' }], { duration: 320 });
  },
  float(i, text, heal) {
    const st = $('stage'), [cx, cy, k] = this.view(st.clientWidth, st.clientHeight), e = document.createElement('div');
    e.className = heal ? 'dmg heal' : 'dmg'; e.textContent = text;
    e.style.left = st.clientWidth / 2 + ((i ? D : 0) - cx) * k + 'px'; e.style.top = st.clientHeight / 2 - (1.8 - cy) * k + 'px';
    e.onanimationend = () => e.remove(); st.appendChild(e);
  },
  banner(i, text) {   // 喊招横幅
    const e = document.createElement('div'); e.className = i ? 'banner r' : 'banner'; e.innerHTML = '<small></small><b></b>';
    e.firstChild.textContent = (i ? '对方 ' : '我方 ') + label(this.sides[i].item); e.lastChild.textContent = text;
    e.onanimationend = () => e.remove(); $('stage').appendChild(e);
  },
  step(dt) {
    if (!this.sides.some(s => s.p)) return;
    this.sides.forEach((s, i) => {
      if (!s.p) return;
      s.flash = Math.max(0, s.flash - dt * 4);
      s.alpha = Math.min(1, s.alpha + dt * 3);   // 上场淡入
      for (s.acc += dt * s.p.fps; s.acc >= 1; s.acc--) {
        if (++s.frame < s.p.len(s.seq)) { if (i === this.attacker && s.cur && s.p.labels(s.seq, s.frame).includes('action_hit')) this.hit(i); continue; }   // 换人上场的出场动作（cur 是空的）不算出招
        s.seq = this.idx(s, 'standby'); s.frame = 0;   // 任何动作播完都回到待机
        if (i !== this.attacker) continue;
        this.finish(i);
      }
    });
    if (this.skipT > 0 && (this.skipT -= dt) <= 0) { this.skipT = 0; this.finish(this.skipSide); }
    if (this.pending > 0 && this.attacker < 0 && (this.pending -= dt) <= 0) { this.pending = 0; this.advance(); }
    if (this.need >= 0 && (this.auto || this.free)) { this.need = -1; this.fall(); }   // 正等着我方挑替补时开了自动对战或自由出招：替它挑
    if (this.auto && this.ready && !this.busy && (this.wait -= dt) <= 0) {
      const k = this.choose(this.next); if (k >= 0) this.cast(this.next, k);
    }
    this.draw();
  },
  // 镜头：[中心 x, 中心 y, 一个单位占多少像素]，坐标按我方的朝向算（对方的要左右对调）。固定用游戏镜头，放全屏技能时也不缩放
  view(W, H) { return [CAM.x, CAM.y, camScale(W, H)]; },
  draw() {
    const [W, H] = glBegin();
    const [cx, cy, u] = this.view(W, H), k = 2 * u;
    for (const i of this.attacker === 0 ? [1, 0] : [0, 1]) {   // 出招方画在上层
      const s = this.sides[i];
      if (s.p && s.alpha > 0) s.p.paint(s.seq, s.frame, [i ? D - cx : cx, cy, (i ? -k : k) / W, k / H], s.flash * .9, s.alpha, 0, s.hue);
    }
  },
  ui() {
    if (!window.SEER_TEXT && this.sides.some(s => s.p)) loadText().then(ok => ok && state.mode === 'battle' && this.ui());   // 技能浮层和魂印要用说明文字，取到后重画
    document.querySelectorAll('.hp').forEach((el, i) => {
      const s = this.sides[i], ava = el.querySelector('.ava'), src = s.item?.thumb;
      el.classList.toggle('sel', i === this.active); el.classList.toggle('low', s.p && s.hp <= s.max * .3);
      if (src && src.length > 100) { if (ava.getAttribute('src') !== src) ava.src = src; } else ava.removeAttribute('src');
      const nm = el.querySelector('b'); nm.textContent = s.item ? petName(s.item.id) || s.item.id : i ? '对方' : '我方';
      if (s.p && s.info.type) nm.appendChild(Object.assign(document.createElement('em'), { textContent: typeName(s.info.type) }));
      el.querySelector('s').style.width = (s.p ? s.hp / s.max * 100 : 0) + '%';
      let stg = el.querySelector('.stg'); if (!stg) el.querySelector('div').appendChild(stg = Object.assign(document.createElement('p'), { className: 'stg' }));   // 能力等级
      stg.innerHTML = ''; s.stage.forEach((v, k) => { if (v) stg.appendChild(Object.assign(document.createElement('span'), { className: v > 0 ? '' : 'down', textContent: `${STAT_S[k]}${v > 0 ? '+' : ''}${v}` })); });
      const chip = (cls, tx) => stg.appendChild(Object.assign(document.createElement('span'), { className: cls, textContent: tx })), B = s.buffs;   // 异常和持续效果，后面的数字是剩余回合
      const soul = s.item && soulOf(s.item.id); if (soul) chip('soul', s.soul.length ? `魂印 ${s.soul.length}` : window.SEER_TEXT ? '魂印' : '魂印不生效').title = [soul.tags.join(' · '), soul.text, s.soul.length ? `对战里模拟了这 ${s.soul.length} 句，其余的不生效：\n${s.soul.map(soulNote).join('\n')}` : soul.text ? '（这只的魂印没有能在对战里模拟的句子）' : '（没有说明文字，魂印在对战里不生效）'].filter(Boolean).join('\n');
      if (s.shield) chip('', `护盾 ${s.shield}`);
      if (s.status) chip('down', `${s.status.name} ${s.status.turns}`);
      [[B.pri, `先制+${B.priLv}`], [B.immune, B.reflect ? '免疫反弹' : '免疫异常'], [B.noDown, '免疫弱化'], [B.crit, '必暴'], [B.regen, '回复']].forEach(([n, name]) => n > 0 && chip('', `${name} ${n}`));
      el.querySelector('small').textContent = s.p ? `${s.hp} / ${s.max}` : '点这里选精灵';
      // 队伍：一排头像，底下一条是剩余体力。点后排的换它上场；「编队」开着时点列表是加人、点后排是移出
      let tm = el.querySelector('.team'); if (!tm) el.querySelector('div').appendChild(tm = Object.assign(document.createElement('p'), { className: 'team' }));
      const t = this.teams[i], editing = this.add && this.active === i;
      tm.classList.toggle('edit', editing); tm.classList.toggle('need', this.need === i);
      tm.replaceChildren(...t.map((m, k) => {
        const b = Object.assign(document.createElement('button'), { className: (m === s ? 'on' : '') + (m.hp ? '' : ' out'), title: `${petName(m.item.id) || m.item.id}　${m.hp} / ${m.max}` + (m === s ? '（场上）' : editing ? '\n点一下移出队伍' : m.hp ? '\n点一下换它上场' : '') });
        if (m.item.thumb?.length > 100) b.appendChild(Object.assign(document.createElement('img'), { src: m.item.thumb, alt: '' }));
        b.style.setProperty('--hp', m.hp / m.max); b.onclick = ev => { ev.stopPropagation(); editing ? this.kick(i, k) : this.swap(i, k); }; return b;
      }), ...(t.length ? [Object.assign(document.createElement('button'), { className: 'plus', textContent: editing ? '完成' : `编队 ${t.length}/${TEAM_MAX}`, title: '编队：开着的时候，点左侧列表里的精灵是加进这一队（最多 6 只），点后排的头像是移出', onclick: ev => { ev.stopPropagation(); this.add = !editing; this.active = i; this.ui(); renderList(); if (this.add && mobile.matches) setTab('list'); } })] : []));
    });
    if (!$('dmg').hidden) drawDmg();
    // 中间：回合数，上面两边是各自的属性打对方的倍率（双属性取高的那个）
    const [effL, , effR, turnEl] = $('turn').children; turnEl.textContent = `第 ${this.turn} 回合`;
    [effL, effR].forEach((el, i) => {
      const a = this.sides[i], d = this.sides[1 - i], keys = a.p && d.p && d.info.type ? (DATA.types[a.info.type] || []).slice(1) : [];
      el.textContent = ''; el.className = ''; if (!keys.length) return;
      const m = Math.max(...keys.map(k => effect(TID[k], d.info.type)));
      el.className = m > 1 ? 'up' : m < 1 ? 'down' : ''; el.append(m > 1 ? '克制' : !m ? '无效' : m < 1 ? '微弱' : '普通', Object.assign(document.createElement('em'), { textContent: m.toFixed(m % 1 ? 2 : 1).replace(/(\.\d)0$/, '$1') }));
    });
    clearTimeout(tipTimer); $('tip').hidden = true;
    document.querySelectorAll('.side').forEach((box, i) => {
      const s = this.sides[i], el = box.querySelector('.skills');
      document.querySelectorAll('.bhead h4 b')[i].textContent = s.item ? petName(s.item.id) || s.item.id : '';
      box.querySelector('p')?.remove(); el.innerHTML = ''; el.hidden = !s.skills.length;
      if (!s.skills.length) box.appendChild(Object.assign(document.createElement('p'), { textContent: '点上方的血条，再从左侧列表选一只精灵' }));
      el.classList.toggle('has5', s.skills.some(k => k.hidden));
      const node = (tag, props) => Object.assign(document.createElement(tag), props), row = (name, v) => { const r = node('span'); r.append(node('em', { textContent: name }), String(v)); return r; };
      s.skills.forEach((sk, k) => {   // 沿用 skillCard 的悬停说明，内容换成对战用的排法
        const b = skillCard(sk);
        b.replaceChildren(node('b', { textContent: sk.name }), node('i', { className: 'orb', textContent: (typeName(sk.type) || CAT[sk.cat] || '')[0] || '' }), row('次数', `${sk.left}/${sk.pp || 5}`), row(CAT[sk.cat], sk.cat === 2 ? '—' : sk.power || '—'));
        b.disabled = this.busy || sk.left <= 0; b.classList.toggle('out', sk.left <= 0); b.classList.toggle('big', !!sk.hidden); b.onclick = () => this.cast(i, k); el.appendChild(b);
      });
    });
  },
  // 结算：l 是倒下的一方。自动对战开着就停几秒自己开下一局
  end(l) {
    const w = 1 - l, name = s => petName(s.item.id) || String(s.item.id), R = $('result'), node = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
    this.over = { winner: w, turns: this.turn };
    R.className = w ? 'lose' : ''; R.querySelector('h2').textContent = w ? '战败' : '胜利';
    R.querySelector('p').textContent = `${name(this.sides[w])} 击败了 ${name(this.sides[l])} · 第 ${this.turn} 回合`;
    $('rsides').replaceChildren(...this.sides.map((s, i) => {   // 数据按整队合计
      const t = this.teams[i], sum = k => t.reduce((n, m) => n + m.st[k], 0), top = t.reduce((b, m) => m.st.max > b.st.max ? m : b).st;
      const rows = [['造成伤害', sum('dmg')], ['最高一击', top.max ? `${top.maxName} ${top.max}` : '—'], ['出招', sum('moves') + ' 次'], ['暴击', sum('crit') + ' 次'], ['回复', sum('heal')], t.length > 1 ? ['剩余精灵', `${t.filter(m => m.hp > 0).length} / ${t.length}`] : ['剩余体力', `${s.hp} / ${s.max}`]];
      const img = node('img', { alt: '' }); if (s.item.thumb?.length > 100) img.src = s.item.thumb;
      return node('section', { className: i === w ? 'win' : '' }, node('h5', {}, img, node('span', { textContent: name(s) }), node('u', { textContent: (i ? '对方 · ' : '我方 · ') + (i === w ? '胜' : '负') })), node('dl', {}, ...rows.flatMap(([k, v]) => [node('dt', { textContent: k }), node('dd', { textContent: v, title: v })])));
    }));
    R.hidden = false; this.ui();
    if (this.auto) setTimeout(() => this.over && this.auto && this.rematch(), 3500);
  },
  rematch() { if (this.attacker < 0) this.restart(); },   // 重新开始：双方回满重新上场
};
document.querySelectorAll('.hp').forEach((el, i) => el.onclick = () => { battle.active = i; battle.add = false; battle.ui(); renderList(); if (mobile.matches) setTab('list'); });   // 手机上点血条直接去精灵库挑
// 手机上对战栏一次只显示一方的技能
const showSide = i => { document.querySelectorAll('.bhead h4').forEach((h, k) => h.classList.toggle('cur', k === i)); document.querySelectorAll('.side').forEach((x, k) => x.classList.toggle('cur', k === i)); };
document.querySelectorAll('.bhead h4').forEach((h, i) => h.onclick = () => showSide(i)); showSide(0);
$('auto').onchange = e => { battle.auto = e.target.checked; battle.wait = 0; };
$('rematch').onclick = $('again').onclick = () => battle.rematch();
$('resultx').onclick = () => $('result').hidden = true;   // 收起结算看战场；之后点「重新开始」再开一局
$('nodmg').onchange = e => battle.demo = e.target.checked;
$('fillbtn').onclick = () => battle.fill();
/* 伤害计算：场上两只互相打，每个攻击技能能打多少，按双方现在的配置、能力等级、体力和魂印算。和真正结算用同一个 damage() */
function drawDmg() {
  const td = (tx, cls = '') => el('td', { textContent: tx, className: cls }), name = s => petName(s.item.id) || s.item.id;
  $('dmgout').replaceChildren(...battle.sides.map((a, i) => {
    const t = battle.sides[1 - i], hits = n => Math.max(1, Math.ceil((t.hp + t.shield) / n)), pct = n => Math.round(n / t.max * 100) + '%';
    const rows = a.skills.filter(sk => sk.cat !== 2).map(sk => {
      const lo = damage(a, t, sk, .85), hi = damage(a, t, sk, 1), eff = effect(sk.type, t.info.type);
      return el('tr', { className: lo >= t.hp + t.shield && lo ? 'ko' : '' }, td(sk.name), td('×' + eff, eff > 1 ? 'up' : eff < 1 ? 'down' : ''), td(`${lo} ~ ${hi}`), td(`${pct(lo)} ~ ${pct(hi)}`), td(`${damage(a, t, sk, .85, true)} ~ ${damage(a, t, sk, 1, true)}`), td(!hi ? '打不动' : hits(hi) === hits(lo) ? `${hits(lo)} 下` : `${hits(hi)} ~ ${hits(lo)} 下`));
    });
    return el('section', { className: i ? 'r' : '' }, el('h5', {}, `${i ? '对方' : '我方'} ${name(a)} 打 ${name(t)}`, el('small', { textContent: `体力 ${t.hp} / ${t.max}` + (t.shield ? ` · 护盾 ${t.shield}` : '') })),
      el('table', {}, el('tr', {}, ...['技能', '克制', '伤害', '占体力上限', '暴击时', '打倒还要'].map(h => el('th', { textContent: h }))), ...rows));
  }));
}
$('dmgbtn').onclick = () => { if (!battle.ready) return toast('先让双方都上场'); if (window.SEER_TEXT) $('dmg').querySelector('small').textContent = '按双方现在的配置、能力等级、体力和魂印算，不含未命中'; drawDmg(); $('dmg').hidden = false; };
$('dmgx').onclick = () => $('dmg').hidden = true; $('dmg').onclick = e => { if (e.target === $('dmg')) $('dmg').hidden = true; };
addEventListener('keydown', e => { if (e.key === 'Escape') $('dmg').hidden = true; });
/* 属性克制表 */
const TYPES1 = Object.values(DATA.types).filter(v => v.length === 2);   // 单属性：[中文名, 英文名]
const mulKeys = (a, defs) => { const m = defs.map(d => DATA.rel[a]?.[d] ?? 1); return m.length < 2 ? m[0] : m[0] === 2 && m[1] === 2 ? 4 : m.includes(0) ? (m[0] + m[1]) / 4 : (m[0] + m[1]) / 2; };   // 和 effect() 同一套双属性算法
function chartCalc() { const defs = [...new Set([$('cdef1').value, $('cdef2').value].filter(Boolean))]; if (defs.length) weakRows(defs, $('calcout')); else $('calcout').textContent = ''; }
function weakRows(defs, out) {   // 各属性打这组防守属性是几倍，按倍率分组；克制表下面的计算和资料面板共用
  const groups = {}; out.textContent = '';
  for (const [cn, k] of TYPES1) { const m = mulKeys(k, defs); if (m !== 1) (groups[m] ??= []).push([cn, k]); }
  for (const m of Object.keys(groups).map(Number).sort((x, y) => y - x)) { const d = document.createElement('div'); d.appendChild(Object.assign(document.createElement('b'), { textContent: '×' + m, className: m > 1 ? '' : m ? 'lo' : 'no' })); for (const [cn, k] of groups[m]) { const sp = Object.assign(document.createElement('span'), { textContent: cn }); sp.style.setProperty('--c', TYPE_COLOR[k] || '#5b6a8a'); d.appendChild(sp); } out.appendChild(d); }
  if (!out.children.length) out.textContent = '所有属性打它都是 1 倍';
}
function openChart() {
  const G = $('chartgrid');
  if (!G.children.length) {   // 第一次打开才把表画出来
    const N = TYPES1.length, WORD = m => m > 1 ? '克制' : !m ? '无效' : m < 1 ? '微弱' : '普通';
    // 表头：一个属性色的圆点加名字；点一下把它填进上面的「防守方」
    const tag = ([cn, k], cls) => { const d = Object.assign(document.createElement('div'), { className: 'h ' + cls, title: `看「${cn}」挨打是几倍`, onclick: () => { $('cdef1').value = k; $('cdef2').value = ''; chartCalc(); } }), i = document.createElement('i'); i.style.setProperty('--c', TYPE_COLOR[k] || '#5b6a8a'); d.append(i, Object.assign(document.createElement('span'), { textContent: cn })); return d; };
    G.style.gridTemplateColumns = `auto repeat(${N}, 23px)`; G.appendChild(Object.assign(document.createElement('div'), { className: 'h col corner' }));
    for (const t of TYPES1) G.appendChild(tag(t, 'col'));
    TYPES1.forEach((a, r) => { G.appendChild(tag(a, '')); TYPES1.forEach((d, c) => { const m = DATA.rel[a[1]]?.[d[1]] ?? 1, e = document.createElement('div'); e.className = (m > 1 ? 'x2' : m === 0 ? 'x0' : m < 1 ? 'xh' : '') + (r === c ? ' me' : ''); e._rc = [r, c, m]; G.appendChild(e); }); });
    // 鼠标所在的行、列提亮，说明栏写出这一格的意思
    const cell = (r, c) => G.children[(r + 1) * (N + 1) + c + 1], mark = (rc, on) => { if (!rc) return; const [r, c] = rc; for (let i = -1; i < N; i++) { cell(r, i).classList.toggle('hl', on); cell(i, c).classList.toggle('hl', on); } cell(r, c).classList.toggle('at', on); };
    let cur = null;
    G.onpointerover = e => { const rc = e.target._rc; if (rc === cur) return; mark(cur, false); mark(cur = rc || null, true); $('chartread').textContent = rc ? `${TYPES1[rc[0]][0]} 打 ${TYPES1[rc[1]][0]}　${WORD(rc[2])} ×${rc[2]}` : ''; };
    G.onpointerleave = () => { mark(cur, false); cur = null; $('chartread').textContent = ''; };
    for (const sel of [$('cdef1'), $('cdef2')]) { sel.add(new Option(sel.id === 'cdef1' ? '选一个属性' : '（单属性）', '')); for (const [cn, k] of TYPES1) sel.add(new Option(cn, k)); sel.onchange = chartCalc; }
  }
  const mine = state.cur?.kind === 'pet' ? (DATA.types[petInfo(state.cur.id)?.type] || []).slice(1) : [];   // 默认算当前这只精灵
  $('cdef1').value = mine[0] || ''; $('cdef2').value = mine[1] || ''; chartCalc(); $('chart').hidden = false;
}
$('chartbtn').onclick = openChart; $('chartx').onclick = () => $('chart').hidden = true;
$('chart').onclick = e => { if (e.target === $('chart')) $('chart').hidden = true; };
addEventListener('keydown', e => { if (e.key === 'Escape') $('chart').hidden = true; });
$('free').onchange = e => battle.free = e.target.checked;
async function setMode(m) {
  closePeek(); state.mode = m; document.body.classList.toggle('battle', m === 'battle');
  document.querySelectorAll('.mode button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('info').textContent = '';
  if (m === 'battle') {
    $('title').textContent = '对战模式';
    await loadText();   // 魂印要从说明文字里认，先取到再上场
    if (!battle.sides.some(s => s.p)) {   // 首次进入：当前精灵上左边，右边随机来一只
      const pets = [...library.values()].filter(x => x.kind === 'pet'), a = state.cur?.kind === 'pet' ? state.cur : pets[0], rest = pets.filter(x => x !== a);
      const b = rest[Math.random() * rest.length | 0];
      try { for (const x of [a, b]) if (x) await prepare(x); } catch (e) { $('info').textContent = `解析失败：${e.message}`; }
      if (a?.data) battle.assign(a, 0);
      if (b?.data) battle.assign(b, 1);
    }
    battle.ui();
  } else {
    glBegin(); $('title').textContent = '未选择动画'; render();
    if (!state.player) { const x = battle.sides.find(s => s.item)?.item; if (x) open(x); }   // 刷新后直接进的对战，回预览时接着看我方那只
  }
  renderList(); writeLink(); syncView();
}
document.querySelectorAll('.mode button').forEach(b => b.onclick = () => { if (b.dataset.m === 'gallery') return openGallery(); showGallery(false); setMode(b.dataset.m); });
