# 会计小当家

> 零基础会计入门教学 App —— 用趣味闯关的方式，帮你从 0 开始学会计。

[![Gitee](https://gitee.com/dzy11650/accounting-game-app/badge/star.svg)](https://gitee.com/dzy11650/accounting-game-app)

一个面向初学者的会计教学应用，通过情景化关卡（记账、凭证、报表、成本等）把枯燥的会计知识变成可互动的小游戏。

## 在线体验

- GitHub Pages：https://dzy11650.github.io/accounting-game-app/
- Cloudflare Pages：https://accounting-game-597.pages.dev/

## 特性

- 🎮 **闯关式学习**：把会计知识点拆成有趣的小关卡，边玩边学
- 📱 **移动端优先**：针对手机屏幕优化，支持安全区（刘海屏 / 手势条）适配
- 💡 **零基础友好**：无需任何会计背景，从最基础的概念讲起
- 🧩 **模块化内容**：会计基础、记账、凭证、报表等模块逐步解锁
- 📲 **离线可用（PWA）**：支持添加到主屏幕与离线打开，无网络也能继续学习（新版本缓存需关闭所有页面后重新打开生效）
- 📜 **月度经营契约**：持续经营章节每月月初发放经营契约，月末按实际经营结果自动判定，达成后发放局外成长奖励
- 🏆 **多结局称号**：每局结算根据经营结果、现金、合规与契约表现评定 11 种结局称号
- 📖 **错题复盘**：自动收集记错的分录与正确分录对照、复盘提示，形成可跨局保存的错题本

## 玩法说明

### 月度经营契约

仅第七章「持续经营」的月循环生效。每月月初从 5 类契约中随机发放 1 张：销售收入增量、净利润增量、现金安全线、零差错合规、营收环比增长；目标值按公司经营参数、规模与难度系数缩放。月末结账后按本月实际增量自动判定：达成发放金币 / 经验 / 局外经验奖励（只进入局外成长，不写入公司账簿，不影响资产 = 负债 + 权益勾稽），未达成仅记录、不扣容错不罚款。

### 多结局称号

结算时根据利润、现金、合规度、错账数、契约完成情况与难度等条件评定唯一结局称号，共 11 种（破产清算、零差错大师、诚信楷模、契约大师、资本大鳄、现金为王、合规标兵、稳健掌柜、冒险先锋、逆风翻盘、初级会计学徒），结算页展示称号并收录到「我的」页图鉴。

### 错题复盘

从一局凭证中提取 `correct === false` 的错账，映射为包含业务描述、你的分录、正确分录与复盘提示的错题条目；结算页与「我的」页可查看错题本。错题本持久化在用户档案（v3，旧档自动迁移），按去重键合并并保留最近 100 条，支持确认后清空。

## 技术栈

- **前端**：React 19 + Vite 8 + React Router 7（HashRouter）；支持 PWA 离线缓存
- **状态管理**：Zustand
- **样式**：纯 CSS（`src/styles`）
- **桌面端**：Electron（窗口 420×780 竖屏）
- **安卓端**：Capacitor 8 包装为原生 App（`com.accounting.game`）

## 目录结构

```
src/               React 前端源码（页面、组件、状态、样式）
electron/          Electron 桌面版封装
android/           Capacitor 安卓原生工程（由 cap sync 生成）
dist/              vite build 产物（Capacitor 会拷贝进 android 资源）
capacitor.config.json  Capacitor 配置
```

## 快速开始

```bash
# 环境要求：Node.js >= 22.13（见 .nvmrc）

# 安装依赖
npm install

# 本地开发（Web）
npm run dev

# 测试 / 代码检查 / 覆盖率基线
npm test            # 当前 198 项单元测试全部通过
npm run lint
npm run test:coverage   # 覆盖率门槛：lines 75 / branches 65 / functions 65；实测 84.62% / 80.87% / 74.03%

# 同步多端版本号（package.json / package-lock.json / android/app/build.gradle）
npm run sync-version -- 3.2.0
npm run sync-version -- --check   # 只校验一致性（CI / Release 门禁）
```

## 构建各平台

### Web

```bash
npm run build      # 产物输出到 dist/
npm run preview    # 本地预览构建结果
```

### 桌面端（Electron）

```bash
npm run electron:dev     # 开发模式启动桌面窗口
npm run electron:build   # 打包桌面安装包
```

### 安卓端（Capacitor）

安卓工程已生成在 `android/`（Capacitor 8 模板，compileSdk 36 / minSdk 24），CI 使用 JDK 21 + Android SDK 36，本地构建需要 JDK 21。当前 `android/app/build.gradle` 未启用 `signingConfigs`，`assembleRelease` 产出未签名 APK；CI 与 Release Draft 仅构建 debug APK（`app-debug.apk`）供内测验证，不用于正式分发。

```bash
# 1. 更新 Web 内容并同步到安卓工程
npm run android:build        # = vite build + cap sync android

# 2. 构建 APK（当前签名配置未启用，产物为未签名包）
cd android
.\gradlew.bat assembleRelease
```

产物：`android/app/build/outputs/apk/release/app-release-unsigned.apk`（未签名）。如需签名发布，请自行配置 keystore 与 `signingConfig` 并通过环境变量注入密钥，勿把密码或 keystore 提交进仓库。

> 完整安卓环境配置与签名说明见 [ANDROID.md](./ANDROID.md)。
> Gradle 分发已替换为腾讯云镜像以避免下载超时。

## 环境变量（安卓构建）

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `JAVA_HOME` | JDK 21 路径 | 按本机环境设置（CI 由 setup-java 提供） |
| `ANDROID_HOME` | Android SDK 路径 | 按本机环境设置（CI 由 setup-android 提供） |
| `ANDROID_KEYSTORE_PATH` | 签名 keystore 路径（启用 signingConfig 后使用） | 无（不设置则不签名） |
| `ANDROID_KEYSTORE_PASSWORD` | keystore 密码（启用 signingConfig 后使用） | 无（由环境变量 / CI secret 注入） |
| `ANDROID_KEY_ALIAS` | 密钥别名（启用 signingConfig 后使用） | 无 |
| `ANDROID_KEY_PASSWORD` | 密钥密码（启用 signingConfig 后使用） | 无（由环境变量 / CI secret 注入） |

> 当前 `android/app/build.gradle` 未启用 `signingConfigs`，上述 keystore 变量暂不会被构建读取。

## 版本说明

| 项目 | 版本来源 | 说明 |
| --- | --- | --- |
| Web / npm 包 | `package.json` 的 `version` | 当前 `3.2.0`；推送到 master 后 Pages 自动部署最新提交，可能领先于安装包版本 |
| Gitee 安装包 | 下方下载表 | 最新 `2.0.4`（2.0.5 起仅 Web 端与工程更新，未重打安装包） |
| Android 版本 | `android/app/build.gradle` | 通过 `npm run sync-version` 与 `package.json` 保持同步（`versionName` / `versionCode`） |

## 下载安装包

已打包好的各平台安装包可在 Gitee Releases 下载（无需自行构建）：

| 平台 | 文件 | 大小 | 说明 |
| --- | --- | --- | --- |
| 🤖 安卓 | [app-release.apk](https://gitee.com/dzy11650/accounting-game-app/releases/download/v2.0.4/app-release.apk) | 3.2 MB | 已签名，可直接安装到安卓手机 |
| 🪟 Windows（Electron 便携版） | [kjxdj-electron-2.0.4-portable.exe](https://gitee.com/dzy11650/accounting-game-app/releases/download/v2.0.4/kjxdj-electron-2.0.4-portable.exe) | 81 MB | 双击即用，免安装 |

> 上述安装包均已包含 v2.0.4 全部 bug 修复（非科技公司税务卡死、邪道·不发工资 `evilSalary` 崩溃等），直接下载即为最新正确版本，无需再区分「修复版」。

> 说明：**v2.0.5 起为 Web 端与工程配置更新**（前端加固、PWA、CI/部署修复、脚本与依赖维护），未重新构建桌面端 / 安卓安装包；上表安装包仍为 v2.0.4，可正常使用。

## 存档系统

游戏进度通过 `localStorage` 自动存档（键名 `accounting_game_save_v1`），每次关键决策后写入。存档结构带版本号字段（`SAVE_VERSION = 1`），后续若升级存档字段，由 `migrate()` 方法做向后兼容补齐——旧档读入时缺失字段自动补默认值，老档不报错、不丢状态。

存档位置：Web 版为浏览器 `localStorage`，Capacitor 原生 App 与 Electron 桌面版同样落在本地存储；清除浏览器缓存或卸载应用会同步清除存档。

## 游戏截图

将各界面的运行截图放入 `docs/screenshots/` 目录后，按以下格式引用即可：

```markdown
![主菜单](docs/screenshots/main-menu.png)
![经营沙盘](docs/screenshots/sandbox.png)
![财务报表](docs/screenshots/reports.png)
```

> 所有安装包发布于 Release **[v2.0.4](https://gitee.com/dzy11650/accounting-game-app/releases/tag/v2.0.4)**。

> v2.0.5 起为 Web 端与工程更新，未在 Gitee 发布新安装包；安装包最新仍为 v2.0.4。
> Tauri 桌面端工程与相关脚本/依赖已移除（历史 v2.0.4 Tauri 安装包仍可在 Gitee 下载）。
>
> ⚠️ Windows 安装包暂未做代码签名，首次运行若遇 SmartScreen 提示「请在打开前确保信任」，请点击「更多信息」→「仍要运行」即可正常启动（并非病毒，详见 Release 说明）。

### v3.2.0 更新内容（Roguelike 经营 Build + 公司估值）
- 🌀 **经营 Build 乘区系统**：新增月度/季度三选一策略卡（13 张：量/价/周转三乘区各 4 张 + 1 张核心牌「增长飞轮」），同区加算软递减、跨区乘算，飞轮层数季度复利（上限 5），可叠出数十倍营收放大；核心牌明确标注「模型简化」并附真实会计准则说明。
- 📋 **季度经营决策面板**：月度契约与三选一策略卡同屏决策；状态栏实时显示三乘区倍率与牌组进度；结算页展示公司估值、形态、Build 摘要。
- 🏦 **公司估值结算**：按高成长/高盈利/重资产三形态模板平滑加权估值（净利×倍数，支持万/亿），星级按估值阈值重标定，不再被 ROA 封顶抹平。
- 🧮 **会计正确性与平衡**：乘数只作用于业务参数（订单金额、毛利率、订单张数、赊销账期），报表仍由真实平衡分录生成；6 公司×多难度带 Build 结账不变量测试全过。
- 🧪 **灰盒模拟与测试**：新增 1000 局随机 Draft 模拟脚本 `node scripts/sim-build.mjs`（中位估值 334 万、p95 1867 万、无单一卡胜率 >60%、无爆盘）；3 星占比约 3.6%（刻意保持三星稀缺：Build 提供稳定升星与高爆发上限，而非保底三星）；新增 15 项 Build/估值测试，全量 213 项测试通过，覆盖率 86.26/79.59/76.86。
- ♿ **无障碍**：修复财务侦探分录行可访问名称，7 路由 axe 0 违规。

### v3.1.0 更新内容（会计正确性修复 + 游戏性 + 工程加固）
- 🧮 **会计规则修正（行为变化）**：修复预付房租重复入账、合同负债重复计入、利润表漏计营业外收支/信用减值、现金流与总资产漏项；小规模免税同步清销项、一般纳税人留抵跨月结转、小微优惠需显式选择、研发加计扣除基数修正、分红冲减利润并设累计上限与个税；修正教学剧情中分红分录方向。
  - ⚠️ 说明：以上为规则修正，旧存档中的历史账目不会重算；新开始或后续月份按新规则记账。
- 🎯 **月度经营契约**：每月生成经营目标（营收/利润/现金等），游戏内展示达成进度并计入存档。
- 🏆 **多结局称号 + 错题复盘**：新增 11 个结局称号与优先级判定；结算页展示结局、本局错题复盘与契约达成；「我的」页新增称号图鉴与错题本（支持清空与空状态引导）。
- 💾 **存档 v3**：用户档案版本化迁移兼容旧档，新增结局称号与错题本字段；游戏存档兼容契约字段。
- 🧪 **测试与门禁**：修复假通过断言、全量测试固定随机种子消除 flaky；新增会计不变量与游戏性回归测试（179 项）；覆盖率排除测试文件并设 75/65/65 阈值，CI 改用覆盖率门禁；部署 workflow 同 job 先跑测试/lint/build。
- ♿ **无障碍补强**：可点击 div 改为键盘可达控件、Toast 增加 aria-live/关闭按钮、表单补 label、首页对比度修复、减少动效与安全区适配、补 apple-touch-icon。
- 🔁 **发布与清理**：versionCode 公式改为 major*10000+minor*100+patch（修复 3.0.10 与 3.1.0 碰撞），`sync-version` 新增 `--check` 校验模式；清理 Tauri 残留与入库的 Vite 临时文件。

### v3.0.0 更新内容（大版本依赖升级）
- ⚛️ **React 18 → 19、react-dom 19、react-router-dom 6 → 7**：保持 HashRouter；全部路由渲染冒烟、7 路由 axe 无障碍审计 0 违规、双路径 PWA 离线回归均通过。
- ⚡ **Vite 5 → 8、@vitejs/plugin-react 4 → 6**：构建产物正常，PWA 预缓存 11 项（约 466 KiB）。
- 🧹 **ESLint 8 → 9（flat config）**：迁移到 `eslint.config.js`（@eslint/js 9 + eslint-plugin-react 7.37.5），保持 0 error 0 warning；升级同时暴露并修复 `startRdProject` 未导入的真实 bug，以及 22 条历史未用变量 / 空 catch 警告。
- 🧪 **修复测试随机失败**：`injectError` 支持 `forcedType`，detective 测试不再随机空转（连续 10 次全绿）。
- 🖥️ **Electron 33 → 45、electron-builder 25 → 26**：移除已废弃的 `win.sign` / `win.icon` 配置，electron-builder 配置校验通过。
- 🧹 **清理未使用工程**：Tauri 桌面端（`src-tauri/`、`tauri` 脚本与 `@tauri-apps/cli`）无发布流水线且版本已漂移，已移除；同时删除残留的 `electron-builder-win.json` 与 4 个被追踪的 `vite.config.js.timestamp-*.mjs`。
- 📱 **Capacitor 6 → 8（8.7.2）**：`capacitor.config.ts` 改为 `capacitor.config.json`（Capacitor 8 需安装 TypeScript 才能加载 `.ts`）；Android 模板迁移到 Capacitor 8（compileSdk/targetSdk 36、minSdk 24、AGP 8.13、Gradle 8.14.3、Java 21、configChanges 补齐），CI 安卓构建改用 JDK 21 + SDK 36。
- 🔁 **版本与工具链**：`sync-version` 扩展同步 `android/app/build.gradle`（versionName 3.0.0 / versionCode 30000，公式 `major*10000+minor*100+patch`）；`engines.node >=22.13.0`、`.nvmrc` 改为 22，所有 workflow 升级到 Node 22。
- ℹ️ **版本边界说明**：ESLint 保持 9.39.5（eslint-plugin-react 7.37.5 的 peer 上限为 9.7，暂不能升 ESLint 10）；Capacitor 保持 8.7.2（9.x 要求 Node >=24）。

### v2.1.0 更新内容（PWA 离线 + 无障碍 + 覆盖率基线）
- 📲 **PWA 离线支持**：接入 `vite-plugin-pwa`，新增 manifest、192/512/maskable 图标与 service worker 预缓存；同时兼容 GitHub Pages 子路径与 Cloudflare Pages 根路径，已验证断网后可正常打开。
- ♿ **无障碍修复**：用 axe-core 审计 7 个主要路由并修复至 0 违规——补齐 `<header>/<h1>/<main>/<nav>` 地标与主标题、提高文字/按钮色彩对比度、移除禁止缩放的 viewport 限制、增加键盘 `:focus-visible` 焦点样式。
- 🧪 **测试覆盖率基线**：新增 `npm run test:coverage`；当前行覆盖率 84.42% / 分支 77.40% / 函数 78.28%（123 项测试全部通过）。

### v2.0.6 更新内容（工程维护与体验完善）
- ✅ **测试范围补齐**：`src/lib/detective.test.js` 纳入 `npm test` 与 CI（新增 12 项用例）；新增 `npm run test:coverage` 覆盖率基线命令。
- 🧰 **README 与脚本对齐**：新增 `electron:dev`、`electron:build` 别名；`android:build` 现在会先执行 `vite build` 再 `cap sync android`。
- 🔁 **多端版本同步**：新增 `scripts/sync-version.mjs`，同步 `package.json`、`package-lock.json`、`src-tauri/tauri.conf.json`（Tauri 版本 2.0.4 → 2.0.6）。
- 🚀 **CI 与发版**：补齐各 workflow 的 paths 过滤；新增 Dependabot 与 tag 触发的 Release Draft 工作流（创建草稿 Release 并附加 Web/APK/Windows 便携产物）。
- 🧹 **ESLint 清零**：11 条 unused-vars warning 全部清理，现为 0 error 0 warning。
- ⬆️ **小版本依赖更新**：`@capacitor/*` 6.2.4、`react-router-dom` 6.30.6、`@tauri-apps/cli` 2.13.1；`package.json` 声明 Node `>=20` 并新增 `.nvmrc`。
- 📖 **README 完善**：新增在线体验入口与版本对应关系说明。

### v2.0.5 更新内容（Web 端修复与部署加固）
- 🐛 修复 Cloudflare Pages 根路径部署下 JS/CSS/favicon 404：Vite `base` 改为 `'./'`，同时兼容 GitHub Pages 子路径。
- 🧰 补齐 `package-lock.json`，CI 恢复 `npm ci`；移除与 ESLint 8 冲突的 `@eslint/js`。
- 🔒 启动错误兜底改为安全 DOM 渲染（`textContent`），不再用 `innerHTML` 拼接错误信息；忽略资源加载错误，且不覆盖已挂载界面。
- 🧹 调试面板与路由日志仅在开发环境启用。
- ✅ 单元测试 111 项全部通过，lint 0 error，CI 与两条 Pages 部署流水线均通过。

### v2.0.4 更新内容
- 🔁 **销售可多次成交**：持续经营「卖货收款」不再点一次就跳下一步，改为可反复卖货 / 接单累计笔数，点「完成本月销售」才进入下一步。工厂、科技等重资产公司靠多接单稳定盈利，利润曲线不再「越做越亏」。
- 🧾 **一般纳税人抵扣进项（主动选择）**：小规模纳税人经营中可主动申请「转为一般纳税人」，弹出进项抵扣利弊对比确认框（13% 税率但进项可抵销项、可开专票、通常不可转回），确认后生效，之后进货进项税自动抵扣。
- 📈 **难度曲线可调**：新增经济难度系数——简单模式固定费用打 6.5 折、毛利不缩、随机事件更温和（利润稳定好看）；困难模式费用原价、毛利 9 折；硬核模式费用 1.25 倍、毛利 8 折、事件更频繁。三档利润梯度明显。
- 🎯 **研发加计扣除仅限科技类企业**：联塑零售等非科技型公司不再能选「研发」相关筹划，选了会提示「无符合条件的研发活动」，避免设定脱戏。
- 📊 **决策即时财务诊断**：每个分支选择、每笔分录、每月结账后，即时弹出结构化财务分析与诊断卡片（影响科目、关注点、合规提示、关键指标快照）。
- 📑 **新增现金流量表（第三张主表）**：报表区补齐间接法现金流量表，与资产负债表、利润表三表勾稽，现金净增加额 ≡ 期末货币资金。
- 🐛 修复：利润表 / 资产负债表亏损金额负号被吞（负数正确显示并标红）。
- 🐛 修复：利润表月中 / 月末数据失真（损益累计改为实时追踪，不再依赖月末清零）。
- 🐛 修复：选择「邪道·不发工资」(`evilSalary`) 时 `ReferenceError: evilSalary is not defined` 崩溃（漏导入，已补 `import { evilSalary }`）。Electron 与 Tauri 两版均已重建并上传修复版（fix2）。
- 🐛 修复：赊购账期（应付账款）未入账导致偿还时现金被错误扣减的问题。
- 🐛 修复：报税后企业所得税未结转至本年利润导致报表不平的问题。
- 🐛 修复：`trackChoice` 未返回新 state 导致部分交互状态不刷新。
- 🐛 修复：非科技公司（如联塑零售、奶茶店）点击「依法纳税 + 用足合法优惠（正道·合理避税）」推荐项时，因带「研发加计扣除」被误拦截、无法进入下一步的卡死问题（现改为自动剔除不适用项并继续缴税推进）。

### v2.0.3 更新内容
- 🃏 **邪道玩法 2.0**：工资不满度系统升级为「罢工三选一」分支，玩家需在补偿、谈判、硬扛之间权衡，后果实时反映在现金流与员工士气上。
- 🧾 **税务调账分线**：拖欠税款与主动筹划分线处理，稽查、滞纳金、信用影响各自独立演算，玩法更真实。
- 🐛 修复：税务稽查后清零累计调账虚减额，避免跨月重复补税导致税负失真。

### v2.0.2 更新内容
- 🏢 **选公司后再选经营项目**：进入游戏先选公司类型，再据此动态呈现可经营项目（如科技类开放研发线），不同公司类型的可选项不再混在一起，玩法更贴合企业实际。

### v2.0.1 修复内容
- 🐛 **修复 Tauri 桌面启动运行时 `moodFactor is not defined` 报错**：旧 v2.0.0 Tauri 包内含陈旧 dist 资源导致选择业务时崩溃，已重新构建并上传 2.0.1。
- 🐛 **修复选择邪道玩法「欠薪」时 `eco is not defined` 报错**：`evilSalary` 分支漏声明 `eco` 变量，导致第七章不发工资选项点击崩溃，已补 `const eco = s.co.economics`。
- 🐛 修复：赊购账期（应付账款）未入账导致偿还时现金被错误扣减的问题。

### v2.0.0 更新内容（游戏性大升级）
- 📥 **主动接单系统**：持续经营章节改为「接订单」模式，每月出现多张订单（金额/毛利率/账期不同），玩家可挑着接、可赊销，把被动经营变主动决策。
- 🎲 **随机事件**：原料涨价、网红爆单、突击检查、房东免租等事件不定期触发，让每个月都有期待。
- 💳 **应付账款账期**：赊购不再永久挂账，3 个月后自动从现金扣还，制造真实现金流博弈。
- 🏆 **经营能力雷达图 + 成就**：结算页用「盈利/现金流/低风险/合规」四维雷达图评价，并解锁里程碑成就。
- 🔎 **决策后果回放 + 平行对照**：结算时量化展示你的选择带来的差异（如"小规模纳税人比一般人少缴增值税 X 万"），引导换策略再开一局对比。
- 📊 **本地排行榜 + 多公司对比**：在「我的」页记录每局成绩并排行，支持不同公司类型最佳成绩横向对比。
- 🐛 修复：月末结转损益未清零损益科目导致报表重复累计的问题。
- 🐛 修复：赊购账期（应付账款）未入账导致偿还时现金被错误扣减的问题（务必下载最新 v2.0.0 安装包，旧版账期功能不可用）。
- 🐛 修复：报税后企业所得税未结转至本年利润导致报表不平的问题。

### v1.0.2 更新内容
- 新增「股东分红」玩法：股东会可决议分红 30% / 50% / 暂不分红，自动代扣 20% 股息红利个税。
- 新增「合法税务筹划」：第七章提供小型微利优惠、研发加计扣除、小规模纳税人免税三种合规方案（与偷逃税严格区分）。
- 简单模式会计分录演示**默认自动展开**，无需手动点击播放。
- 修复：选择业务时 `moodFactor is not defined` 报错导致交互中断的问题。

## 赞助

如果这个项目对你有帮助，欢迎请作者喝杯奶茶 ☕：

<div align="center">
  <img src="public/wechat-pay.jpg" width="220" alt="微信收款码" />
  <img src="public/alipay-pay.jpg" width="220" alt="支付宝收款码" />
  <p><sub>扫码即可赞助，支持微信 / 支付宝（信用卡、花呗可用）。</sub></p>
</div>

## 许可证

本项目仅供学习交流使用。
