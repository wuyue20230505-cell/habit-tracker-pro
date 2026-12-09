# 习惯追踪打卡APP (Habit Tracker Pro)

React 19 + TS + Vite 8 + Tailwind 4 + Capacitor + Supabase

## 命令
```bash
npm run dev              # 中文版开发 localhost:5173
npm run dev:en           # 英文版 PaperHabit 开发 localhost:5173
npx vitest run           # 单元测试
npx tsc -b --noEmit      # 类型检查
npm run lint             # Oxlint 静态检查
npm run build:cn         # 中文版生产构建（保留全部 15 首音频）
npm run build:en         # 英文版 PaperHabit 生产构建（仅 7 首自然白噪音）
npm run build:android:cn # 中文版构建并同步到 Android 工程（com.habitracker.app）
npm run build:android:en # 英文版构建并同步到 Android 工程（com.paperhabit.app）
npx vercel --prod        # 部署公网
```

## 路由
`/` 首页 `/checkin` 打卡 `/habits` 习惯CRUD `/habits/:id` 习惯详情与365天热力图 `/goals` 目标 `/countdowns` 倒数日 `/stats` 统计 `/settings` 设置中心 `/backup` 数据备份与迁移 `/leaderboard` 排行榜 `/pomodoro` 自由番茄钟与正计时 `/pomodoro-timer` 专注计时 `/auth` 登录 `/feedback` 反馈 `/privacy` 隐私政策

## 架构
`PrivacyGate → AuthContext → BrowserRouter → AppContext`（已移除 Pro 付费墙/限制），持久化同步写入 `localStorage("habit-{uid}")`，云端采用 Supabase 6 表全量同步（`user_habits`、`user_checkins`、`user_pomodoro`、`user_goals`、`user_countdowns`、`user_settings`）。

## 关键逻辑（已修复的坑）
- **隐私门禁零偷跑**：`src/lib/supabase.ts` 采用惰性 `getSupabase()`，在 `PrivacyGate` 放行前绝不初始化客户端或触发外部请求。
- **JWT 瘦身与自定义头像**：自定义上传头像压缩到 96×96 (< 8KB) 存于 `user_settings.avatar_data` 与本地缓存，`auth.users.user_metadata.avatar` 仅存短标记 `'custom'` / Emoji / DiceBear URL；登录时自动将旧账号残留的 Base64 头像迁出并刷新瘦身 JWT，避免 431 与消耗免费版 5GB 月流量。
- **全量云同步（先 Pull 后合并再 Push）**：
  - `App.tsx` 等待 `AuthContext.loading === false` 后挂载 `<AppProvider key={uid} uid={uid}>`，彻底消灭首帧 `habit-local` 抢跑污染。
  - 登录时若检测到未登录的 `habit-local` 离线数据，弹 `LocalMigrationModal` 引导一键合并上云或仅用云端数据。
  - `cloudSync.ts` 在断网/未登录/会话失效时一律抛带分类的 `CloudSyncError`，绝不假成功；采用 `updatedAt` 最新胜出 + 四类墓碑并集过滤；若远端尚未执行 `supabase/migrations/004_full_cloud_sync.sql`，核心三表仍照常同步并给出清晰迁移告警。
  - 切后台 / `pagehide` / Capacitor `appStateChange` 前立即 flush 防抖推送队列；切回前台与 `online` 事件自动自愈重试。
- **时间与夏令时（DST）**：全仓日期差计算统一使用 `src/utils/date.ts` 的 UTC 午夜整数差 `diffDays` 与 `shiftDate`，免疫欧美 DST 23h/25h 偏移。
- **限额戒除目标 0 次**：`migration.ts` 的 `normalizeGoal` 对 `quit-quota` 允许 `targetValue === 0`，且详情页进行中不再误判“目标达成”。
- **Android 原生导出**：`BackupPage.tsx` 原生环境通过 `@capacitor/filesystem` + `@capacitor/share` 写入缓存并调起系统分享。
- **习惯打卡口径**：`isCheckedIn` daily 检查当日次数≥dailyGoal；weekly/monthly 把「当天次数≥dailyGoal」的日期算作有效天，有效天数≥count 即达标（对齐小程序）。
- **农历转换与节假日**：农历使用 `lunar-javascript`；法定节假日/调休维护在 `src/utils/holidays.ts`（2026 按国办发明电〔2025〕7号）。

- **双语化与版本分包**：轻量零依赖 i18n（`src/i18n/` + `AppSettings.language` 实时切换并云同步），品牌名集中于 `src/config/app.ts`（中文 `打卡番茄钟` / 英文 `PaperHabit`，支持 `VITE_APP_NAME` 覆盖）；`GoalCategory` 迁移至英文稳定键并兼容旧中文历史数据与小程序双向导入导出；英文版 (`VITE_EDITION=en`) 仅打包 7 首自然白噪音（Vite 构建期自动剔除 8 首非自然 MP3 并忽略其 Workbox precache），且默认周日起始、隐藏农历/中国法定节假日/微信提示与蒲公英外链。出海指南见 `docs/OVERSEAS_LAUNCH_GUIDE.md`。

## 数据库迁移提醒
- 新部署或从旧库升级时，请在 Supabase Dashboard → **SQL Editor** 执行幂等脚本：`supabase/migrations/004_full_cloud_sync.sql`（升级复合主键 `(user_id, id)`、补齐 `updated_at` 并创建 `user_goals`、`user_countdowns`、`user_settings`）。
- `.github/workflows/supabase-keepalive.yml` 每 5 天自动保活，需在 GitHub 仓库 Secrets 配置 `VITE_SUPABASE_URL` 与 `VITE_SUPABASE_ANON_KEY`。

## 工程稳态与熔断红线（2026-12-08 起强制执行）
- **合并前强制双交付**：凡涉及 **Supabase 云同步、JSON 备份、UTC/`weekStartsOn` 跨时区、与 `habit-weapp` 双端对齐、或账号/资金** 的改动（含当前分支既有未提交改动），合并或发版前必须输出：
  1. **≤ 15 行人话版核心数据流说明**（说明数据从哪来、经哪落盘/上云、冲突怎么裁决，防止理解债）；
  2. **最小回归自检结果**：新增习惯 → 跳过打卡 → 目标 `+1` 带笔记 → 云同步 → JSON 导出/导入（含双端互通验证）。
- **本轮发版纪律（截止 2026-12-15）**：仅聚焦清完高优项（番茄钟切歌、UTC/`weekStartsOn` 排行榜对齐、通知序列化、`GoalEvent.delta` 双端对齐）并完成稳态发版，**严禁擅自新增非核心功能**。

## TODO 待办
- [ ] **商业防外流外链清理**：[ShareModal.tsx](src/components/ShareModal.tsx) 与 [DownloadModal.tsx](src/components/DownloadModal.tsx) 中的蒲公英（Pgyer）下载外链按用户决策暂保留不动，未来如需防止闲鱼付费买家外流传播免费下载页，再统一清理或替换。
- [x] Phase 2：习惯详情页 + 全年 365 天热力图 + 打卡笔记、指定星期几 + 早中晚分组 + 请假护连击、设置中心（4 套纸感主题/深浅模式/音效震动/防熄屏/周起始日/语言偏好云同步）、自由番茄钟正计时与入口露出。
- [x] Phase 3：中英双语化（`zh-CN` / `en`，英文品牌 `PaperHabit`）、英文版 7 首无版权自然白噪音曲库分包、双版本 Vite/PWA/Capacitor/Android 构建脚本、`vercel.json` SPA 路由与 `docs/OVERSEAS_LAUNCH_GUIDE.md` 出海交付文档。

## 换电脑部署
```bash
git clone <repo-url> && cd habit-tracker-pro && npm install
cp .env.example .env   # 填入 VITE_SUPABASE_URL 和 VITE_SUPABASE_ANON_KEY
npm run dev
```
Supabase: `VITE_SUPABASE_URL=https://glkimrioysdowwygpliq.supabase.co`
