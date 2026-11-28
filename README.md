# seer-player

纯前端的赛尔号（Unity 版）动画播放器：把游戏的 AssetBundle 资源包拖进浏览器，直接解包并播放精灵技能动画和装扮骨骼动画。

A pure front-end viewer for Seer (赛尔号) Unity AssetBundles. Drop the raw bundles into the browser to parse and play pet skill animations and DragonBones outfits — no backend, no build step, no dependencies.

> 本仓库只包含代码，不包含任何游戏资源。资源版权归游戏官方所有，请仅用于个人学习研究。

## 功能

- **浏览器内解包**：UnityFS 容器、LZ4 解压、SerializedFile 类型树、DXT1/DXT5 贴图解码，全部用原生 JS 实现
- **精灵技能动画**：SWF 烘焙的逐帧网格，WebGL 渲染，支持 stencil 遮罩和叠加混合
- **装扮动画**：DragonBones 5.5 骨骼动画，Canvas 2D 渲染
- **对战模式**：两只精灵左右对站，点技能出招，命中帧触发受击、扣血和伤害数字，可自动对战
- **背景音乐**：WebAudio 实时合成，也可以拖入自己的音频文件

## 使用

在线使用：<https://plinian.github.io/seer-player/>，把资源包文件或整个文件夹拖进页面即可。文件只在浏览器本地解析，不会上传。

本地运行：

```bash
python3 -m http.server 8765
```

然后打开 <http://localhost:8765>。

快捷键：`空格` 播放 / 暂停，`←` `→` 逐帧。

## 目录

| 文件 | 说明 |
|---|---|
| `index.html` | 播放器：界面、渲染、对战、音乐 |
| `unity.js` | Unity AssetBundle 解析器，浏览器和 Node 通用 |
| `tools/unpack.js` | 把资源包拆成 PNG / JSON 文件，便于查看内容 |

```bash
node tools/unpack.js <资源包目录> <输出目录>
```

## 已知限制

- 只支持内嵌类型树、LZ4 压缩的资源包（Unity 2022.3 验证过），不支持 LZMA
- 精灵的材质到渲染方式（普通 / 叠加 / 遮罩）的映射是按共享材质包的 ID 写死的，未知材质按普通方式渲染
- DragonBones 只实现了位移、缩放、显示切换等基础特性，没有补间、网格变形和 IK
- 资源包里没有技能名称和数值，对战中的伤害是随机的
