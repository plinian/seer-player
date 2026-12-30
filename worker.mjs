// 资源包转发，只在线上（Cloudflare）跑；本地双击打开、别处托管时没有这一层，页面试一次拿到 404 就退回官方的下载链接。
// 官方资源地址不允许别的网页用脚本读取，所以由本站代取：/pkg/<32 位十六进制的文件名> → 官方精灵动画目录下的同名文件。
// 只做这一件事：目录写死、只收 GET、只给本站自己的页面用（不开跨域，别的网站用不了），同一个 IP 每分钟 30 个。
// 文件名就是内容的 hash，内容不会变，可以一直缓存；官方出了新版本就是新的文件名
// 头像同理：/pkg/head/<文件名> → 官方另一个目录（也放在 /pkg/ 下面，Cloudflare 后台按这个前缀配的限流规则一并管到）。那个目录里还有游戏别的所有资源，所以只放行 heads.json 里列出的头像包
import HEADS from './heads.json' with { type: 'json' };
const UP = 'https://newseer.61.com/Assets/WebGL/', DAY = 86400;
const no = (status, headers) => new Response(null, { status, headers });
export default {
  async fetch(req, env) {
    const m = new URL(req.url).pathname.match(/^\/pkg\/(head\/)?([0-9a-f]{32})$/);
    if (!m || (m[1] && !Object.hasOwn(HEADS.heads, m[2]))) return no(404);
    if (req.method !== 'GET') return no(405, { allow: 'GET' });
    if (req.headers.get('sec-fetch-site') !== 'same-origin') return no(403);   // 浏览器自己带的，别的网站的页面和链接过不来
    if (!(await env.PKG_LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || '' })).success) return no(429, { 'retry-after': '60' });   // 没配上限额就报错不转发，不会变成不限量
    const r = await fetch(UP + (m[1] ? 'DefaultPackage/' : 'PetAnimPackage/') + m[2], { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 30 * DAY, '300-599': 0 } } }).catch(() => null);
    if (!r?.ok) return no(502);   // 官方连不上或没有这个文件；不用 404，页面拿 404 当「这里没有转发」
    return new Response(r.body, { headers: { 'content-type': 'application/octet-stream', 'cache-control': `public, max-age=${365 * DAY}, immutable`, 'cross-origin-resource-policy': 'same-origin', 'x-content-type-options': 'nosniff' } });
  },
};
