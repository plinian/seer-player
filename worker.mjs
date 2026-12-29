// 资源包转发，只在线上（Cloudflare）跑；本地双击打开、别处托管时没有这一层，页面试一次拿到 404 就退回官方的下载链接。
// 官方资源地址不允许别的网页用脚本读取，所以由本站代取：/pkg/<32 位十六进制的文件名> → 官方精灵动画目录下的同名文件。
// 只做这一件事：目录写死、只收 GET、只给本站自己的页面用（不开跨域，别的网站用不了），同一个 IP 每分钟 30 个。
// 文件名就是内容的 hash，内容不会变，可以一直缓存；官方出了新版本就是新的文件名
const UP = 'https://newseer.61.com/Assets/WebGL/PetAnimPackage/', DAY = 86400;
const no = (status, headers) => new Response(null, { status, headers });
// 官方的限额（PKG_LIMIT）线上实测不拦：同一个 IP 一分钟 150 个都放行，所以这里自己先数一遍
// shortcut: 每个运行实例各数各的，实例多时实际上限是 30 × 实例数；真被刷了再换成 Cloudflare 后台的限流规则或 Durable Object
const seen = new Map(), over = ip => { const now = Date.now(), h = seen.get(ip); if (!h || now - h.t >= 60000) { if (seen.size > 5000) seen.clear(); seen.set(ip, { t: now, n: 1 }); return false; } return ++h.n > 30; };
export default {
  async fetch(req, env) {
    const m = new URL(req.url).pathname.match(/^\/pkg\/([0-9a-f]{32})$/);
    if (!m) return no(404);
    if (req.method !== 'GET') return no(405, { allow: 'GET' });
    if (req.headers.get('sec-fetch-site') !== 'same-origin') return no(403);   // 浏览器自己带的，别的网站的页面和链接过不来
    const ip = req.headers.get('cf-connecting-ip') || '';
    if (over(ip) || !(await env.PKG_LIMIT.limit({ key: ip })).success) return no(429, { 'retry-after': '60' });   // 没配上限额就报错不转发，不会变成不限量
    const r = await fetch(UP + m[1], { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 30 * DAY, '300-599': 0 } } }).catch(() => null);
    if (!r?.ok) return no(502);   // 官方连不上或没有这个文件；不用 404，页面拿 404 当「这里没有转发」
    return new Response(r.body, { headers: { 'content-type': 'application/octet-stream', 'cache-control': `public, max-age=${365 * DAY}, immutable`, 'cross-origin-resource-policy': 'same-origin', 'x-content-type-options': 'nosniff', 'x-dbg': `${seen.get(ip)?.n};${seen.size};${ip.length};${ip.includes(':') ? 6 : 4}` } });
  },
};
