# Liquid Butterfly · 液态金属蝶群

基于原生 **WebGL2 GLSL Raymarching（SDF 有向距离场）**、三层 Canvas 视觉合成与纯 Node.js 程序化音频引擎打造的 **1080×1920 竖屏 12 秒无缝循环**交互式视觉艺术与短视频离线渲染作品。

零外部 3D 模型与引擎依赖，所有蝴蝶的躯干、触角、前后翅轮廓、柔性拍翅形变、液态流动与薄膜干涉虹彩均在单个片元着色器中实时计算生成，并支持一键导出电影级 4× SSAA 高清 MP4 短视频。

---

## 核心特性

- **纯 Shader 液态金属蝶群（1–12 只）**
  - 使用 3D SDF 实时雕刻蝴蝶头部、胸腹、贝塞尔曲面触角与前后翅结构，模拟大开大合拍翅、翼尖柔性滞后及高频微颤。
  - 支持在 **纯白液态水银（`0.0`）** 与 **薄膜干涉彩色棱镜金属（`1.0`）** 之间无级过渡，结合液态流场波动呈现流动金属质感。
- **三层画布合成与 6 套视觉模板**
  - 采用 `bgCanvas`（背景版式）+ `glCanvas`（WebGL2 透明通道 / 程序化背景）+ `fgCanvas`（前景排版与视觉元素）三层结构。
  - 内置 6 种短视频风格模板，支持浅色 / 深色双主题切换与自定义主副标题文案：
    - **雷达档案（`radar`）**：纸白底 / 暗黑底
    - **热敏小票（`receipt`）**：纸白底 / 暗黑底
    - **透明工牌（`idcard`）**：纸白底 / 暗黑底
    - **摩音寺（`moyin`）**：冷雾墨绿 / 烟雨雾白（程序化氛围背景）
    - **晕染（`bloom`）**：迷幻霓虹 / 宣纸水墨（程序化氛围背景）
    - **纯净原版（`none`）**：纯黑背景下的液态蝶群
- **交互式调参 & 一键复制导出命令**
  - 支持鼠标拖拽 360° 环绕观察蝶群、双击重置镜头、时间轴精准拖动。
  - 实时调节蝴蝶数量、动态分布、液态波动、对比强度、纯白↔彩色、高频微颤 6 项参数。
  - 支持直接导出 1080×1920 PNG 单帧截图，以及一键复制当前画面对应的终端视频渲染命令。
- **5 套 12.000s 严格无缝循环程序化配乐**
  - 内置纯数学 DSP 合成脚本，周期量化频率与环绕混响确保首尾 100% 无缝衔接，随模板自动切换专属音轨。
- **确定性离线渲染管线**
  - 基于 `puppeteer-core` 驱动无头 Chrome / Edge，通过 `window.__renderFrame(timeSec, opts)` 逐帧开启电影级 **4× SSAA** 渲染，管道直传 `ffmpeg-static` 编码为 BT.709 H.264（CRF 15）+ AAC 192k 竖屏 MP4。

---

## 项目结构

```text
.
├── index.html                  # 主应用：WebGL2 SDF 蝶群着色器 + 6 套模板 + 交互控制台
├── package.json                # 项目配置与 npm 脚本
├── scripts/
│   ├── generate-audio.mjs      # 5 套 12s 无缝循环立体声配乐合成器（WAV + MP3）
│   └── render-video.mjs        # 无头浏览器逐帧离线渲染与 FFmpeg 封装脚本
├── assets/                     # 预生成的 192k MP3 配乐（供浏览器预览直接播放）
│   ├── bgm.mp3
│   ├── bgm_original.mp3
│   ├── bgm_moyin.mp3
│   ├── bgm_bloom.mp3
│   ├── bgm_minimal.mp3
│   └── bgm_receipt.mp3
└── image/                      # 材质与视觉参考素材
    ├── Material.jpg
    ├── prospect.jpg
    └── error.gif
```

---

## 快速开始

### 1. 浏览器实时交互预览

由于页面需要加载 `./assets/*.mp3` 配乐资源，建议使用任意本地静态服务器打开 `index.html`：

```bash
# 示例：使用 npx serve 或 Python 启动本地服务
npx serve .
# 或
python -m http.server 8080
```

在支持 **WebGL2** 的现代浏览器中访问对应地址即可体验：
- **左键拖拽**：360° 环绕调整视角（双击恢复默认镜头）
- **底部控制栏**：切换模板、主题、文案、配乐，调节 6 项参数
- **保存单帧**：导出当前时刻的 1080×1920 高清 PNG
- **复制导出命令**：复制当前参数对应的离线视频渲染命令

### 2. 安装离线渲染依赖

如需在本地生成音轨或渲染 MP4 视频，请先安装 Node.js 依赖：

```bash
npm install
```

### 3. 生成无损音频（离线渲染前置步骤）

视频渲染脚本会读取缓存目录中的 48kHz 16-bit 无损 WAV 音轨，首次渲染视频前请先执行：

```bash
npm run audio
```

该命令会在 `.cache/` 中生成 5 套 `bgm_*_12s.wav` 并在 `assets/` 中更新对应的 192k MP3 文件。

### 4. 渲染预览帧与高清 MP4 视频

```bash
# 使用默认参数（雷达档案 · 纸白底 · 7 只蝴蝶）渲染 12 秒 1080x1920@30fps MP4
npm run render

# 仅输出关键时间点预览图（保存至 image/_preview/）
node scripts/render-video.mjs --preview --template=bloom --theme=dark

# 自定义时间点预览（单位：秒，逗号分隔）
node scripts/render-video.mjs --preview --template=moyin --times=0,4.2,8.6

# 自定义风格、数量、色彩与文案导出完整视频
node scripts/render-video.mjs \
  --template=bloom \
  --theme=dark \
  --count=5 \
  --spread=1.20 \
  --liquid=1.30 \
  --color=1.00 \
  --flutter=0.80 \
  --fps=30
```

---

## 离线渲染 CLI 参数

`scripts/render-video.mjs` 支持与页面控制台一一对应的命令行参数：

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `--template` | `radar` | 视觉模板：`radar` \| `receipt` \| `idcard` \| `moyin` \| `bloom` \| `none` |
| `--theme` | `moyin`/`bloom` 默认 `dark`，其余默认 `light` | 主题配色：`light` \| `dark` |
| `--audio` | 随模板自动匹配 | 音轨选择：`original` \| `moyin` \| `bloom` \| `minimal` \| `receipt` |
| `--count` | `7` | 蝴蝶数量（`1`–`12`） |
| `--spread` | `1.0` | 蝶群空间动态分布范围（推荐 `0.4`–`1.6`） |
| `--liquid` | `1.0` | 液态波动幅度（推荐 `0.0`–`1.6`） |
| `--contrast` | `1.0` | 金属光影对比强度（推荐 `0.4`–`2.0`） |
| `--color` | `1.0` | 材质色彩：`0.0` 纯白液态水银 ↔ `1.0` 彩色薄膜干涉棱镜 |
| `--flutter` | `1.0` | 翅膀高频微颤强度（`0.0`–`2.0`） |
| `--orbitX` | `0.0` | 相机水平环绕角（弧度） |
| `--orbitY` | `1.02` | 相机俯仰角（弧度） |
| `--title` | 模板默认 | 自定义主标题文案 |
| `--subtitle` | 模板默认 | 自定义副标题文案 |
| `--fps` | `30` | 输出帧率（12 秒总帧数 = `12 × fps`） |
| `--out` | 自动按参数命名 | 自定义输出 `.mp4` 文件路径 |
| `--preview` | `false` | 仅渲染若干静态 PNG 预览帧至 `image/_preview/` |
| `--times` | `0.0,4.2,8.6` | 配合 `--preview` 指定采样时间点（秒） |

---

## 内置无缝循环音轨

`scripts/generate-audio.mjs` 通过纯 JS DSP 合成 5 套 12.000s 无缝循环立体声配乐（48kHz / 16-bit WAV & 192k MP3）：

| 音轨 ID | 速度 / 调式 | 风格描述 | 默认关联模板 |
| --- | --- | --- | --- |
| `original` | 120 BPM · F# Phrygian | 迷幻电子原版（Acid + FM 琶音 + Glitch） | `none` |
| `moyin` | 80 BPM · D Pentatonic | 摩音寺东方禅电（颂钵铜磬 + 冷雾洞箫 + 木鱼 + 古筝泛音） | `moyin` |
| `bloom` | 100 BPM · Eb Lydian | 晕染液态迷幻（宽体梦幻 Pad + 水滴马林巴 + 暖 Sub） | `bloom` |
| `minimal` | 120 BPM · A Min9 | 极简脉冲点击 + 冷调玻璃电钢 + 雷达定位音 | `radar` / `idcard` |
| `receipt` | 120 BPM · Thermal Lab | 步进马达咔哒 + 弹性底鼓 + 酸贝斯 + 终端双音 | `receipt` |

---

## 环境要求与注意事项

- **Node.js**：建议使用 Node.js 18+（项目启用 ESM `"type": "module"`）。
- **浏览器**：离线渲染脚本依赖本地已安装的 **Google Chrome** 或 **Microsoft Edge**，并通过 WebGL2 硬件加速（ANGLE / D3D11）渲染。
- **路径配置**：`scripts/render-video.mjs` 与 `scripts/generate-audio.mjs` 中的 `ROOT_DIR` / `CACHE_DIR` / `MP3_DIR` 当前默认指向作者本地路径，如果在其他目录或系统上运行离线脚本，请先按实际目录路径进行调整。
