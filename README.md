<div align="center">
  <img src="public/icon-192.png" alt="NekoRef Icon" width="108" height="108" style="border-radius: 24px;" />
  <h1>NekoRef</h1>
  <p><strong>类 PureRef 跨平台画画参考板与四合一素材库（Windows 桌面端 + 安卓原生 APK）</strong></p>
  <p>
    <img alt="Platform" src="https://img.shields.io/badge/Platform-Windows%20%7C%20Android-38bdf8?style=flat-square" />
    <img alt="Stack" src="https://img.shields.io/badge/Stack-React%2019%20%7C%20Electron%20%7C%20Capacitor%207-f59e0b?style=flat-square" />
    <img alt="License" src="https://img.shields.io/badge/License-MIT-10b981?style=flat-square" />
  </p>
  <p>
    <a href="https://github.com/Sanaxi/NekoRef/releases/latest"><strong>下载最新版安装包（Windows .exe / Android .apk）</strong></a>
  </p>
</div>

---

## 项目简介

**NekoRef** 是一款专为插画师与绘画爱好者打造的轻量级跨平台参考板工具：结合了 **PureRef 级无限画布**、**四合一绘画参考图库索引**、**Windows 窗口置顶悬浮**、**安卓平板/手机 Procreate 手势触控**、**本机可选离线图库包** 以及 **局域网 + Google Drive 跨设备双向同步**。

> 本仓库仅包含 NekoRef 应用源码、同步脚本与 CI 打包配置，**不包含** 1.5 GB 第三方图库图片文件（`library-data/`）。开箱支持在线模式浏览，也可按需挂载离线图库或下载手机精简离线包。

---

## 核心功能

### 1. PureRef 级无限画布 & 画手辅助工具
- **无限画布**：滚轮 / 双指捏合以光标或手指为中心缩放，中键 / 右键 / `Space`+拖动 / 触屏单指背景拖动平移
- **镜像与明暗检查**：单图/全局**水平镜像翻转 (`H`)**、**垂直翻转 (`V`)**、**灰度去色 (`G` / `Alt+G`)**
- **构图辅助网格**：一键切换三分法 / 4×4 / 8×8 / 对角线辅助线
- **无损裁剪**：双击图片进入/退出裁剪模式，随时还原
- **吸管取色 (`I`) & 色卡提取**：实时预览 HEX 并自动复制入色卡栏；一键提取任意图片 5 色主色调（角色卡自带官方 5 色色卡）
- **姿势双视图**：画布内一键切换 **素体白模 ↔ Depth 深度图**
- **排布与多画板**：自动整齐排布 (`Ctrl+P`)、横向对齐、等高、便利贴笔记 (`N`)、锁定、层级、撤销/重做 (`Ctrl+Z` / `Ctrl+Y`)、多画板管理、导出/导入 `.refboard.json` 与拼图 **PNG**
- **自由添图**：支持剪贴板直接 **`Ctrl+V` 粘贴截图**、系统文件夹拖入图片、手机相册多图导入

### 2. 四合一绘画参考图库（在线 / 局域网 / 离线三引擎）
完整对接开源项目 [`anhao/ai-pose-gallery-zh`](https://github.com/anhao/ai-pose-gallery-zh) 的数据结构与标签体系，**默认开启 SFW 安全模式**隐藏 18+ 内容：

| 图库 | 规模 | 核心筛选与特性 |
| :--- | :---: | :--- |
| **原创角色卡** | 1,000 张 | 13 大分类、画风（写实/二次元）、性别筛选；正/侧/背三视图 + 隐形人台拆解 + 官方 5 色色卡 |
| **姿势参考库** | 1,439 张 | 5 视角（正面/斜前/侧面/背面/俯视）、按组/逐张浏览、**素体白模 ↔ Depth 深度图一键切换** |
| **服装参考库** | 3,224 套 | ギア写实 / Shisei 中国历代（多视角）/ ギア动漫 / CharaDB 二次元 |
| **人像参考库** | 1,499 位 | 正脸参考/造型氛围、4 种发长、51 种细分发型、精选/热门筛选 |
| **收藏与本地** | 无上限 | 星标收藏、设备本地导入图片、Windows 挂载的个人参考文件夹 |

内置 **「抽练习组」** 功能：一键随机抽取「姿势 + 服装 + 人像」放到画布，方便日常速写与人体练习。

### 3. Windows 桌面端专属（Electron）
- **无边框深色悬浮窗**：支持 **窗口置顶 (Pin)**、**不透明度滑块 (25%–100%)**、**`Tab` 极简悬浮模式**（隐藏全部 UI，只留参考图悬浮在画图软件上方）
- **个人参考文件夹挂载**：直接把你电脑里的画集/草稿文件夹挂载到侧边栏
- **内置本地代理与局域网服务（端口 `4789`）**：
  - `/online-proxy/` 白名单同源代理（解决在线图库 JSON/图片 CORS，自动跟随系统代理，吸管取色无跨域报错）
  - `/gallery-assets/` 自动识别同级或上级目录的 `library-data/` 离线图库（含便携版 `PORTABLE_EXECUTABLE_DIR`）
  - `/api/status` & QR 二维码：自动优先真实局域网 IP，方便安卓手机/平板扫码直连

### 4. 安卓原生 App 专属（Capacitor 7）
- **Procreate 手感触控**：
  - 双指捏合缩放/平移画布
  - **双指轻点撤销 / 三指轻点重做**
  - 双击空白处适应全部参考图
  - 放大版透明触控缩放/旋转角标 + 手指防遮挡吸管放大镜
- **底部拇指 Dock 栏**：一键打开素材库 / 相册添图 / 便签 / 吸色 / 画布菜单
- **84vh 底部抽屉素材库 + 「连选」批量添加**：勾选多张参考图后一键排布到画布
- **可选本机离线图库包（不爆浏览器缓存）**：通过 `@capacitor/filesystem` 独立存储在 App 数据目录，可按 **6 个子库**（角色卡 / 姿势白模 / 姿势 Depth / 写实服装 / 历代服装 / 人像）自由勾选下载，支持 **精简模式（仅缩略图，单库约 8–35 MB）** 与 **高清原图模式**、断点续传、局域网高速拉取与按包清理
- **原生系统体验**：深色沉浸状态栏、系统返回键逐级返回/防误退

### 5. 上传素材、收藏与画板跨设备双向同步
- **局域网双向同步（在家 Wi-Fi 秒传，不限大小）**：
  - 手机/平板和电脑在同一 Wi-Fi 下，打开「设置 → 安卓平板/手机局域网直连」，点击 **「一键局域网双向同步（素材+收藏+画板）」**
  - 自动增量上传/拉取双方新增的上传图片、截图、收藏夹和画板
- **Google Drive 谷歌云盘跨网同步（出门也能同步 · 零 OAuth 折腾）**：
  1. 打开 https://script.google.com/ 新建项目，清空默认代码并粘贴 [`scripts/google-drive-sync.gs`](scripts/google-drive-sync.gs)（设置页内支持**一键复制**），修改顶部的 `TOKEN` 口令。
  2. 点击右上角 **「部署 → 新建部署」** → 类型选 **「网页应用 (Web app)」** → 执行身份选 **「我」** → 谁可以访问选 **「所有人」**。
  3. 完成 Google 授权后，把生成的 `https://script.google.com/macros/s/.../exec` 链接和口令填入 Windows 与安卓的 NekoRef 设置即可跨网双向同步。所有图片会以真实文件保存在你云盘的 `NekoRef/uploads/` 文件夹。

---

## 快速下载与使用

前往 **[Releases](https://github.com/Sanaxi/NekoRef/releases/latest)** 下载：
- **Windows**：`NekoRef-1.0.0-Windows-Portable.exe`（便携版，双击即用）
  - **在线使用**：打开后点右上角「设置 → 在线图库」即可免下载直接使用。
  - **离线使用（可选）**：克隆离线图库到 `.exe` 同级或上一级目录即可自动识别，也可在「设置 → 选择目录」手动指定：
    ```bash
    git clone --depth 1 https://github.com/anhao/ai-pose-gallery-zh.git library-data
    ```
- **Android**：`NekoRef-1.0.0-Android.apk`（直接安装，覆盖更新不丢数据）
  - 建议首次安装后点右上角硬碟图标进入 **「离线图库管理」** 按需下载精简包，或在同一 Wi-Fi 下连接电脑端局域网地址高速拉取。

---

## 快捷键与触控手势

| 操作 | Windows 快捷键 / 鼠标 | Android / 触屏手势 |
| :--- | :--- | :--- |
| 缩放画布 | 鼠标滚轮 | 双指捏合 |
| 平移画布 | 中键 / 右键 / `Space` + 拖动 | 单指拖动空白处 / 双指拖动 |
| 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Y` | **双指轻点 / 三指轻点** |
| 适应全部内容 | `F` | 双击空白处 |
| 镜像翻转 | `H`（水平）/ `V`（垂直） | 选中后点底部「翻转」 |
| 灰度去色 | `G`（单图）/ `Alt+G`（全局） | 顶栏/底部「灰度」按钮 |
| 吸管取色 | `I` | 底部 Dock「吸色」 |
| 添加便利贴 | `N` | 底部 Dock「便签」 |
| 无损裁剪 | 双击图片 | 双击图片 / 底部「裁剪」 |
| 自动整齐排布 | `Ctrl+P` | 底部「画布 → 自动整齐排布」 |
| 极简悬浮模式 | `Tab` | 底部「画布 → 极简看图模式」 |
| 解除鼠标穿透 | `Ctrl+Shift+T` | — |

---

## 本地开发与构建

需要 **Node.js 20+** 与 **npm**：

```bash
# 安装依赖
npm install

# 启动开发服务器（自动挂载本地 library-data 与代理中间件）
npm run dev

# 类型检查 & 前端生产构建
npm run typecheck
npm run build

# 打包 Windows 便携版 exe（输出到 release/）
npm run build:win
```

**安卓 APK 云端自动构建**：仓库内置 [`.github/workflows/build-android-apk.yml`](.github/workflows/build-android-apk.yml)，Fork 后推送代码到 `main` 分支（或手动触发 Actions），即可在 GitHub Actions 自动编译并下载 `NekoRef-Android-Debug-APK`。

---

## 技术栈

- **前端**：React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + lucide-react + qrcode
- **Windows 桌面**：Electron 36 + electron-builder + 内置 Node HTTP 局域网/代理服务
- **Android 原生**：Capacitor 7（`@capacitor/android`、`@capacitor/filesystem`、`@capacitor/status-bar`、`@capacitor/app`）
- **本地存储**：IndexedDB（画板/收藏/上传原图/离线元数据）+ Capacitor Native Filesystem / Cache API
- **云同步**：Google Apps Script Web App（私有部署至用户个人 Google Drive）

---

## 致谢、版权与免责声明

- 参考图库索引与数据结构源自开源项目 [`anhao/ai-pose-gallery-zh`](https://github.com/anhao/ai-pose-gallery-zh)，原始图库素材著作权归各自原作者（ギア、たき AI、wquguru、Anhao 等）所有。
- 本仓库 **不含** 任何第三方图库图片资产；图库素材仅供个人学习、人体结构与绘画参考使用，请勿再分发或商用。
- 软件默认开启 **SFW 安全模式**，未成年人严禁关闭安全模式访问 18+ 内容。
- NekoRef 源码以 [MIT License](LICENSE) 开源。
