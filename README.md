# 绿茵十一人 · Pitch Eleven 3D (`jysoccer`)

基于 **Three.js 3D WebGL** 打造的浏览器端 11v11 足球比赛网页游戏，支持转播视角、日/夜场球场光影、双段骨骼球员动画、实时阴影、传球预瞄环、蓄力瞄准箭头及程序化 Web Audio 音效，无需构建即可直接静态托管。

## 在线游玩
- GitHub Pages：https://jyjimmy.github.io/jysoccer/

## 本地运行
```bash
node server.js
```
然后在浏览器打开 `http://127.0.0.1:4173`。

## 操作说明
| 按键 | 有球 | 无球 / 全局 |
| :--- | :--- | :--- |
| `↑ ↓ ← →` | 移动 / 瞄准 | 移动 |
| `X` / `J` | 短传 | 逼抢 |
| `A` / `K` | 射门（长按蓄力，50%–84% 黄金区间更准更猛） | 上抢断球 |
| `C + A` | 弧线搓射 | — |
| `Q + A` | 挑射 | — |
| `D` / `L` | 长传 / 边路传中 | 滑铲 |
| `W` / `I` | 直塞身后 | 门将出击 |
| `E` / `Shift` | 加速冲刺 | 加速冲刺 |
| `Q` / `Tab` | — | 切换控制球员 |
| `Z` | 切换攻防等级（防守/平衡/进攻） | 切换攻防等级 |
| `V` | 切换镜头（转播 / 近景 / 远景） | 切换镜头 |
| `Space` / `Esc` | 暂停 | 暂停 |
| `M` / `F` | 静音 / 全屏 | 静音 / 全屏 |

## 项目结构
- `index.html` — 页面结构与 Three.js importmap
- `css/style.css` — 毛玻璃界面、转播比分牌与 HUD 样式
- `js/engine.js` — 11v11 比赛物理、AI、定位球与裁判逻辑
- `js/renderer3d.js` — Three.js 球场、看台、灯光、大屏、粒子与智能前场镜头
- `js/playerModel.js` — 双段骨骼球员模型、环绕球衣纹理与程序化足球动作
- `js/teams.js` — 8 支俱乐部阵容与 4 套阵型
- `js/input.js` — 键盘蓄力与可选手柄输入
- `js/audio.js` — Web Audio 合成音效
- `vendor/` — 本地打包的 Three.js ES Modules（零 CDN 依赖）
- `server.js` — 零依赖本地静态服务器
