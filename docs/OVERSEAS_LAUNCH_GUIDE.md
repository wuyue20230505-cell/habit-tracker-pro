# PaperHabit 出海部署与商业化指南（Vercel PWA + Gumroad + CC0 音频扩容 + Google Play）

本指南对应仓库的双语架构（单代码库同时产出中文版「打卡番茄钟」与英文海外版 **PaperHabit**），帮助你以 **零硬件/零商店年费** 的路径先跑通 **Vercel 免费英文 Web PWA + 英文 Android APK + Gumroad 买断制售卖**，并在验证出单后平滑衔接 **$25 Google Play 上架**。

---

## 1. 品牌配置与双版本差异速览

品牌名称与版本默认值集中在 `src/config/app.ts`（单点维护，未来随时可一键改名）：

| 维度 | 中文版 (`VITE_EDITION=cn`) | 英文海外版 (`VITE_EDITION=en`) |
| --- | --- | --- |
| 默认品牌名 | `打卡番茄钟` | `PaperHabit`（可通过 `VITE_APP_NAME` 一键覆写） |
| 默认语言 | `zh-CN` | `en`（用户可在 Settings 实时切换中/英） |
| 默认周起始日 | 周一（Monday） | 周日（Sunday，用户手动改过后按偏好记忆） |
| 农历 / 中国法定节假日 | 显示 | 默认隐藏（仅显示公历与 `Skip Weekends` 工作日统计） |
| 微信 / 小程序备份提示 | 显示 | 隐藏（改为云盘/邮件/本地 `.json` 引导） |
| 蒲公英 (Pgyer) 下载外链 | 保留（见 `CLAUDE.md` TODO） | 彻底隐藏（改为 PWA 添加桌面引导 + 原生分享） |
| 内置音频曲库 | 保留全部 **15 首** MP3 | 仅打包 **7 首真实自然白噪音 MP3**（8 首非自然曲目在 Vite 构建期自动从 `dist/` 与 `sw.js` 剔除） |
| Android `applicationId` | `com.habitracker.app` | `com.paperhabit.app` |

### 如何一键改名
1. **临时/环境级改名**：部署或打包时设置环境变量 `VITE_APP_NAME="YourNewName"`（同时影响 HTML `<title>`、PWA `manifest.webmanifest`、页面内文案、Android App 桌面名）。
2. **代码永久改名**：修改 `src/config/app.ts` 中的 `BRAND_NAMES.en` 与 `vite.config.ts` / `capacitor.config.ts` / `android/app/build.gradle` 中的默认兜底 `'PaperHabit'`。

---

## 2. 零成本部署英文 Web PWA（Vercel）

推荐使用同一个 Git 仓库，在 Vercel 上新建一个**独立的英文版 Project**，与中文版部署完全隔离、互不影响。

### 步骤一：新建 Vercel 项目
1. 登录 [Vercel Dashboard](https://vercel.com/new)，导入本仓库。
2. Project Name 建议填 `paperhabit`（将获得免费 HTTPS 域名 `https://paperhabit.vercel.app`，支持 PWA 安装与离线缓存）。
3. **Build & Development Settings**：
   - Framework Preset: `Vite`
   - Build Command: `npm run build:en`
   - Output Directory: `dist`
4. **Environment Variables**（Production & Preview 均勾选）：
   ```env
   VITE_EDITION=en
   VITE_DEFAULT_LANG=en
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   # 可选：自定义品牌名与支持邮箱
   VITE_APP_NAME=PaperHabit
   VITE_SUPPORT_EMAIL=support@paperhabit.app
   ```
5. 点击 **Deploy**。`vercel.json` 已内置 SPA `rewrites` 规则与 `sw.js` / `manifest.webmanifest` 的 `no-cache` 头，刷新 `/habits/:id`、`/settings`、`/privacy` 等任意深层路由均不会 404。

### 步骤二：配置 Supabase 认证与数据库
1. 确认已在 Supabase SQL Editor 执行过 `supabase/migrations/004_full_cloud_sync.sql`（开启 6 表全量云同步 + 复合主键）。
2. 在 Supabase Dashboard → **Authentication → URL Configuration**：
   - 将你的英文域名（如 `https://paperhabit.vercel.app`）加入 **Redirect URLs** 白名单。
3. 如开启邮箱注册验证，建议在 **Authentication → Email Templates** 检查英文模板是否自然清晰；或保持免邮箱验证以降低新用户注册流失。
4. 确认 `.github/workflows/supabase-keepalive.yml` 所需 Secrets (`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`) 已在 GitHub 仓库配置，防止 Supabase 免费实例 7 天休眠。

### 步骤三：上线前 PWA 验收清单
- 访问 `https://your-domain/manifest.webmanifest`：确认 `"name": "PaperHabit"`、`"lang": "en"`。
- 刷新 `/settings` 与 `/privacy`：确认直接打开不 404，且全页面零中文残留。
- 手机 Chrome（Android）访问 → 菜单「Install app / 添加到主屏幕」；Safari（iOS）→ 分享 →「Add to Home Screen」。
- 断网后打开：确认离线打卡正常，恢复网络后自动云同步。

---

## 3. 构建英文版 Android APK（供 Gumroad 交付）

英文版采用独立包名 `com.paperhabit.app`，可与中文版 `com.habitracker.app` 在同一台测试机上共存。

```bash
# 1. 构建英文版前端产物（自动剔除 8 首非自然音频）并同步到 Android 工程
npm run build:android:en

# 2. 检查 Android 资源目录中只有 7 首自然音频
find android/app/src/main/assets/public -name "*.mp3" | sort

# 3. 打包正式签名 Release APK（需先在 android/keystore.properties 配置签名密钥）
# build.gradle 会自动读取上一步 cap sync 写入的 capacitor.config.json，直接执行或在 Android Studio 点 Build 均会自动使用 com.paperhabit.app / PaperHabit
cd android
./gradlew assembleRelease -Pedition=en
# 或直接执行 ./gradlew assembleRelease（自动继承 cap sync 的英文配置）
```

生成的 APK 位于：
`android/app/build/outputs/apk/release/app-release.apk`

> **签名提示**：如果你计划后续上架 Google Play，请妥善离线备份 `keystore` 文件及密码；丢失 keystore 将无法更新已发布应用。打包完英文版后，如需切回中文版开发，执行 `npm run build:android:cn` 即可无缝恢复。

---

## 4. Gumroad 零成本出海售卖包（首单验证模板）

在花 $25 买 Google Play 账号并花 14 天凑齐 12 名内测人员之前，先在 **Gumroad** 上架卖「**一次买断（One-Time Purchase）**」，是最快验证海外付费意愿的路径。

### 4.1 定价建议
- **Launch / Early Bird Price**：`$7` 或 `$9`（主打「一杯咖啡价买断，告别 $40/年的订阅焦虑」）
- **Standard Price**：`$12` – `$15`（买断终身使用 + 未来小版本更新）
- **锚点对比**：Habitify ($35/yr)、Streaks ($5.99 iOS-only)、Forest ($3.99 + IAP)、Notion 复杂模板（无原生番茄钟与离线提醒）。

### 4.2 交付内容打包（ZIP 上传到 Gumroad）
1. `PaperHabit-v1.2-Android.apk`（英文版签名 APK）
2. `START-HERE.txt` / `Quick-Start-Guide.pdf`：
   - **Web / iOS / Desktop PWA 链接**：`https://paperhabit.vercel.app`（教 iOS & 桌面端一键「Add to Home Screen」）
   - **Android APK 安装步骤**：开启「Install unknown apps」→ 安装 → 开启通知与精确闹钟权限
   - **云同步与数据导出说明**：免费注册账号即可跨设备 6 表全量同步，也可随时导出 JSON / CSV 本地备份（你的数据 100% 属于你）

### 4.3 可直接复制的 Gumroad 英文商品页文案

**Title:**
> **PaperHabit — Minimalist Paper-Style Habit Tracker, Focus Timer & Goals (One-Time Purchase)**

**Subtitle:**
> Ditch $40/year subscriptions. Build lasting habits with warm paper aesthetics, 365-day heatmaps, streak-safe days off, Pomodoro + Stopwatch focus, and optional cloud sync.

**Description:**
```markdown
Tired of bloated habit apps locking basic features behind $5/month paywalls?

**PaperHabit** brings the calm tactility of a paper journal to your phone and browser — with zero subscriptions, zero ads, and full offline-first ownership of your data.

### What's Included (One-Time Payment, Forever Yours)
- **Android Native App (.apk)** — Offline-first with local reminders, gentle haptics, and system share backup.
- **Cross-Platform Web PWA (iOS, macOS, Windows, Linux)** — Install directly to your Home Screen or desktop in 5 seconds.
- **Free Optional Cloud Sync** — Sign in with email to sync habits, check-ins, focus logs, goals, countdowns, and themes across all your devices.

### Features You'll Actually Use Every Day
- **Warm Paper Themes**: Switch between Warm Cream, Sage Leaf, Soft Apricot, and Morning Mist — each crafted for both Light and Dark mode.
- **365-Day Contribution Heatmap & Daily Notes**: Tap any square on a habit's year-long heatmap to inspect or journal notes for that day.
- **Real-Life Scheduling & Streak Protection**: Schedule habits for specific weekdays (e.g. Mon/Wed/Fri), organize Today by Morning / Afternoon / Evening, and mark Sick / Vacation **Days Off** without breaking your streak.
- **Pomodoro Countdown + Free Stopwatch**: Focus on a habit, a goal, or anything ad-hoc with Keep-Screen-On support and 7 calming natural soundscapes (rain, ocean waves, crackling fire, birdsong) — plus import up to 6 of your own MP3s locally.
- **Build & Quit-Limit Goals + Countdowns**: Track reading/saving milestones or cap bad habits (even zero-tolerance limits), plus customizable countdown cards with workday-only mode.
- **Data Freedom**: One-tap full JSON backup/restore and CSV spreadsheet export anytime.

### Privacy-First Promise
No ads. No tracking SDKs. No device ID collection. Your data stays on your device by default, and cloud sync uses encrypted TLS + row-level security with one-tap permanent account deletion.
```

### 4.4 零成本冷启动推广渠道
- **Reddit**（遵守版规、先分享故事/截图与免订阅痛点，再放链接）：`r/productivity`、`r/getdisciplined`、`r/androidapps`、`r/SideProject`、`r/indiehackers`
- **Product Hunt / BetaList / Hacker News (Show HN)**：主打「Paper-textured offline-first habit tracker without subscription fatigue」
- **Pinterest / X (Twitter)**：上传 4 套纸感主题 + 365 天热力图 + 番茄钟的高清 Mockup 竖图

---

## 5. 无版权 / CC0 商用音频扩容指南

### 5.1 英文版现有 7 首真实自然白噪音（已自动打包）
英文版 (`VITE_EDITION=en`) 严格遵循「**只用真实录音、绝不用 Web Audio 代码合成音**」原则，当前默认内置以下 7 首自然白噪音：

| Track ID | 文件路径 | 英文显示名 |
| --- | --- | --- |
| `weapp-bird` | `public/weapp-music/bird.mp3` | Birdsong（默认休息自动曲目） |
| `weapp-rain` | `public/weapp-music/rain.mp3` | Soft Rain |
| `weapp-ocean` | `public/weapp-music/ocean.mp3` | Ocean |
| `weapp-fire` | `public/weapp-music/fire.mp3` | Campfire |
| `fire` | `public/rain.mp3` | Light Rain |
| `rain2` | `public/rain2.mp3` | Raindrops |
| `ocean` | `public/ocean.mp3` | Deep Sea |

> 中文版原有 6 首名曲（`canon.mp3`、`fate.mp3`、`fivehundred.mp3`、`hometown.mp3`、`mariage.mp3`、`pipa.mp3`）以及 `weapp-music/peaceful.mp3`、`weapp-music/symphony.mp3` 会在 `npm run build:en` 时自动从 `dist/` 与 `sw.js` 剔除，同时中文版 `npm run build:cn` 保持全部 15 首原样不动。

### 5.2 推荐的免费可商用（CC0 / Royalty-Free）轻音乐与自然音效来源
当你需要为英文版扩充 lo-fi、轻钢琴、咖啡馆白噪音等曲目时，优先从以下来源挑选并**保存每首音频的来源链接与授权截图作为版权凭证**：

1. **[Kaino.dev](https://kaino.dev/)** — 面向独立开发者的现代感免版税 Lo-Fi / Ambient 背景音乐，适合番茄钟专注场景（下载前核对单曲许可说明）。
2. **[StockTune](https://stocktune.com/)** — 大量 AI 生成的 Public Domain / 免版税 Lo-Fi、轻钢琴、冥想环境音，明确可免费商用无需署名（仍建议下载后本地留存页面截图）。
3. **[Chosic](https://www.chosic.com/free-music/all/)** — 使用筛选器仅勾选 **Public Domain / CC0**（若用 CC-BY 必须在应用 About/Credits 页按要求署名，商业 App 强烈建议只选 CC0）。
4. **[Freesound.org](https://freesound.org/)** — 顶级真实自然录音库（森林风声、壁炉、咖啡馆、溪流、雷雨），搜索时左侧 License 务必只勾选 **Creative Commons 0 (CC0 1.0)**。
5. **[Itch.io Audio Assets (CC0)](https://itch.io/game-assets/free/tag-music/tag-cc0)** — 许多独立音乐人发布的免费 CC0 环境音乐/钢琴曲包，下载页直接附带 `LICENSE.txt`。

> **合规红线**：切勿在英文版中放入知名流行曲/影视配乐/古典现代录音室翻弹版本（即便乐谱公版，现代演奏录音依然受邻接权保护，容易触发 Google Play 或支付渠道下架）。

### 5.3 音频压缩与一键接入步骤（放进 `public/en-music/`）
1. **统一压缩体积**（建议 96–128 kbps、单首 < 1.5MB，无缝循环剪辑）：
   ```bash
   mkdir -p public/en-music
   ffmpeg -i raw-lofi.wav -codec:a libmp3lame -b:a 112k -ac 2 public/en-music/lofi-paper.mp3
   ```
2. **注册音轨元数据**：打开 `src/utils/audio.ts`：
   - 在 `SoundscapeType` 联合类型中新增 ID（例如 `'en-lofi-paper'`）。
   - 在 `ALL_BUILTIN_TRACKS` 中新增一条记录：
     ```ts
     {
       type: 'en-lofi-paper',
       src: '/en-music/lofi-paper.mp3',
       icon: '🎹',
       labelKey: 'music.track.en-lofi-paper',
       category: 'music',
       editions: ['en'], // 若中文版也想共享，改为 ['cn', 'en']
       showInPicker: true,
     },
     ```
3. **补充双语曲名**：在 `src/i18n/zh.ts` 与 `src/i18n/en.ts` 中分别添加 `'music.track.en-lofi-paper'`（TypeScript 会强制校验两端 key 完整一致）。
4. **若仅给英文版使用**：如需避免中文版打包 `en-music/`，可在 `vite.config.ts` 的 `createEditionPlugin` 中对 `!isEn` 顺带清理 `dist/en-music`。
5. **运行验收**：执行 `npx vitest run && npm run build:en`，确认新音轨出现在英文版 `MusicPicker` 中且 `dist/en-music/lofi-paper.mp3` 存在。

---

## 6. 未来上架 Google Play（$25）与 12 人 × 14 天内测清单

当 Gumroad / PWA 跑出首批正向反馈与付费意愿后，再投入 $25 上架 Google Play：

### 6.1 开发者账号与合规准备
- [ ] 注册 Google Play Console 个人开发者账号（一次性费用 **$25 USD**，准备护照/身份证 + 国际信用卡 + 个人地址核验）。
- [ ] 使用独立包名 `com.paperhabit.app`（`android/app/build.gradle` 在 `VITE_EDITION=en` / `-Pedition=en` 时已自动切换）。
- [ ] 生成 Android App Bundle（`.aab`，Google Play 强制要求而非 `.apk`）：
  ```bash
  npm run build:android:en
  cd android && ./gradlew bundleRelease -Pedition=en
  # 产物：android/app/build/outputs/bundle/release/app-release.aab
  ```
- [ ] 启用 **Play App Signing**，并离线备份上传密钥（Upload Keystore）。

### 6.2 12 名测试者 × 连续 14 天封闭测试（个人新号强制门槛）
Google Play 对 2023 年底后注册的个人开发者账号要求**先通过封闭测试才能申请正式版发布**：
- [ ] 在 Play Console 创建 **Closed Testing** 轨道并上传 `.aab`。
- [ ] 招募至少 **15–20 名**真实 Android 测试者（留出余量防中途退出，确保至少 **12 人持续保持 Opt-in 状态满连续 14 天**）。
  - 常见招募渠道：Reddit `r/AndroidClosedTesting`（互测社区）、好友/群友、前期 Gumroad 买家。
- [ ] 要求测试者在 14 天内多次打开 App、实际打卡与提交反馈，并在期间至少发布 1 个小迭代更新（修复测试期收集的体验细节），提高审核一次通过率。
- [ ] 满 14 天后如实填写「Apply for production access」问卷（说明测试反馈来源、修复了哪些问题、如何判断已就绪）。

### 6.3 商店素材与政策申报清单
- [ ] **应用图标**：512 × 512 px PNG（32-bit，无透明黑边）
- [ ] **置顶大图 (Feature Graphic)**：1024 × 500 px PNG/JPEG
- [ ] **英文截图**：至少 4–6 张手机端英文界面截图（首页纸感打卡、365 天热力图详情、自由番茄钟、目标/倒数日、4 套纸感主题设置）
- [ ] **Privacy Policy URL**：填写你的公开英文隐私页地址（推荐 `https://paperhabit.vercel.app/privacy?lang=en`，已免首次弹窗拦截且零提前外部请求；仓库根目录亦保留独立的静态双语文件 `privacy/index.html` 供其他静态托管使用）
- [ ] **Account Deletion 合规**：Google Play 强制要求可注册账号的 App 提供应用内与网页端删号说明——本应用已在 `ProfileModal` 内置一键永久删号功能，并在隐私政策第 4 条明示。
- [ ] **Data Safety 表单**：如实声明仅在用户选择登录时收集 Email（用于账号认证与云同步）与用户主动创建的习惯/打卡内容，数据经 TLS 加密传输，支持用户请求删除，不共享给第三方广告商。
- [ ] **精确闹钟权限 (`SCHEDULE_EXACT_ALARM`) 声明**：在 Play Console「App Content → Alarms & reminders」如实说明本应用核心功能包含用户主动设置的每日习惯打卡提醒与倒数日到期提醒，且用户在应用内主动开启提醒时才触发系统授权。
- [ ] **付费模式选择**：可在 Google Play 设置为**付费下载 App**（如 `$4.99`–`$9.99` 一次性买断，无需接入 Google Play Billing 订阅 SDK，零额外代码改造成本）。
