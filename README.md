# seer-player

纯前端的赛尔号（Unity 版）动画播放器：把游戏的 AssetBundle 资源包拖进浏览器，直接解包并播放精灵技能动画和装扮骨骼动画。

A pure front-end viewer for Seer (赛尔号) Unity AssetBundles. Drop the raw bundles into the browser to parse and play pet skill animations and DragonBones outfits — no backend, no build step, no dependencies.

> 本仓库不包含游戏的图片、动画和音频资源，只附带一份从配置表整理出的数据（`data.js`：精灵和技能的名称、属性、种族值、可学技能、隐藏技能、技能效果的编号和克制关系）。技能效果的说明文字是游戏文案，不在仓库里，需要用 `tools/config.js` 在本地生成。游戏内容的版权归官方所有，请仅用于个人学习研究。

## 功能

- **浏览器内解包**：UnityFS 容器、LZ4 解压、SerializedFile 类型树、DXT1/DXT5 贴图解码，全部用原生 JS 实现
- **精灵技能动画**：SWF 烘焙的逐帧网格，WebGL 渲染，支持 stencil 遮罩和叠加混合
- **装扮动画**：DragonBones 5.5 骨骼动画，Canvas 2D 渲染
- **对战模式**：两只精灵左右对站，带出场动画和喊招横幅；技能、威力、PP、属性克制和能力值都取自游戏数据；命中帧触发受击、闪白、震屏、音效、扣血和伤害数字，可自动对战
- **背景音乐**：本地有 `downloads/audio/FightBg_Sound.m4a`（游戏的对战音乐，需自行准备，不随仓库分发）时用它，没有则用 WebAudio 实时合成；也可以拖入自己的音频文件
- **缩略图**：列表里每个动画带预览小图，滚动到可见时才生成
- **导出**：把当前动作导出成 WebM 视频或透明背景的 PNG 序列（zip）
- **下载入口**：在搜索框输入名称或 ID，就能看到还没导入的精灵和它在官方资源地址上的下载链接；点击由浏览器直接下载这一只，下载后把文件拖进页面即可查看。对照表是仓库里的 `hashes.js`，由 GitHub Actions 在每周官方更新后（北京时间周四 20:09，另有每天一次兜底）从官方清单重新生成（官方资源没有开跨域，页面无法直接读取清单）；也可以直接把清单文件拖进页面
- **下载已有的精灵**：列表里每一项都可以下载到本地，导入的资源包原样存回，之后可以重新导入
- **技能列表**：预览精灵时可以打开技能面板，查看它的全部技能和隐藏技能，点击播放对应动画；本地有 `downloads/config/text.js` 时还会显示技能效果说明
- **记住资源**：拖入的资源包保存在浏览器本地（IndexedDB），下次打开自动恢复
- **自动匹配数据**：内置精灵、皮肤和技能的数据，导入资源包后按 ID 自动显示中文名、属性和种族值；也可以拖入 JSON（`{"pets": {"4801": "精灵名"}, "moves": {"38046": "技能名"}}`）覆盖名称
- **音频资源包**：拖入含 AudioClip 的资源包（比如游戏的对战音乐），会直接用作背景音乐

## 使用

在线使用：<https://plinian.github.io/seer-player/>，把资源包文件或整个文件夹拖进页面即可。文件只在浏览器本地解析，不会上传。

本地使用：下载仓库后直接用浏览器打开 `index.html`，不需要启动任何服务。

快捷键：`空格` 播放 / 暂停，`←` `→` 逐帧，`+` `-` 缩放，`0` 还原。预览时也可以用滚轮缩放、拖动平移、双击还原。

## 目录

| 文件 | 说明 |
|---|---|
| `index.html` | 播放器：界面、渲染、对战、音乐 |
| `unity.js` | Unity AssetBundle 解析器，浏览器和 Node 通用 |
| `data.js` | 内置的精灵和技能数据，由 `tools/config.js` 生成 |
| `tools/unpack.js` | 把资源包拆成 PNG / JSON 文件，便于查看内容 |
| `hashes.js` | 精灵 ID → 资源包 hash 的对照表，由 `.github/workflows/manifest.yml` 定时生成，不要手改 |
| `tools/manifest.js` | 解析 YooAsset 资源清单，输出「包名 ↔ 文件 hash」列表 |
| `tools/config.js` | 从游戏配置包提取精灵、皮肤、技能、技能效果、属性和克制关系，生成 `data.js` 和只在本地用的 `text.js` |

```bash
node tools/unpack.js <资源包目录> <输出目录>
node tools/manifest.js <清单.bytes> [输出.tsv 或 hashes.js]
node tools/config.js <配置资源包> <输出目录>
```

## 已知限制

- 只支持内嵌类型树、LZ4 压缩的资源包（Unity 2022.3 验证过），不支持 LZMA
- 精灵的材质到渲染方式（普通 / 叠加 / 遮罩）的映射是按共享材质包的 ID 写死的，未知材质按普通方式渲染
- DragonBones 只实现了位移、缩放、显示切换等基础特性，没有补间、网格变形和 IK
- 配置表是按规律提取的，约 15% 的精灵没有取到属性和完整种族值，对战时按默认值计算；技能的附加效果（强化、异常状态等）没有实现，属性技能统一按回复体力处理
