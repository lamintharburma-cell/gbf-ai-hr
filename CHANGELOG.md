# Changelog — G.B.F. Enterprise HR & AI Management System

All notable architectural, security, policy, UI/UX, and Telegram Bot upgrades are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) with GAS deployment revisions (`@N`).

---

## Architecture Comparison: Monolithic Legacy (`v10.0` / Single-Script Setup) vs. Modular Production (`v9.6.4 LTS`)

| Capability Area | Monolithic `v10.0` Setup | Modular `v9.6.4 Production LTS` (`src/`) |
| :--- | :--- | :--- |
| **Code Organization** | Single monolithic `.gs` file mixing DB, Payroll, AI, Bot, and WebApp logic. | **7 specialized `.gs` modules + `Index.html` + `appsscript.json`** (`Config`, `Database`, `Code`, `PayrollEngine`, `TelegramIdentity`, `TelegramBot`, `GeminiAI`) with zero global collisions and automated Node `vm` smoke tests (`10/10`). |
| **Credentials & Secrets** | Hardcoded Bot tokens / API keys / static employee rosters in source or client HTML. | Zero secrets in `src/`; isolated `ScriptProperties` (`BOT_TOKEN`, `GEMINI_API_KEY`, `TG_LINK_SECRET`, `WEB_SESSION_SECRET`); static roster stripped from `Index.html`. |
| **Auth & Session Security** | Unsigned `emp_id` / `chat_id` trust, direct payslip query access, no PIN rate-limiting. | **Zero-trust HMAC-SHA256** signed Telegram Mini App URLs + Web Session Tokens (`Mon–Sat` Yangon TTL, 12h floor), server-side `resolveAuthenticatedActor_()`, `401` payslip guard, `CacheService` PIN brute-force lockout (`8/15m` + `24/5m`), and `authorizeApproverCallback_()` ACL. |
| **Database & Schema** | Ad-hoc tabs, `1899-12-30` corrupted attendance times, manual formula tracking. | **11 normalized tables** (`GBF_DB_SCHEMA`), non-destructive migration (`Database.gs`), `ATT-<epoch_ms>` timestamp recovery, 5-min cached `System_Settings`, zero-safe `parseNonNegativeSetting_()`, and auditable 13-rule `KPI_Formula_Registry`. |
| **Payroll & KPI Engine** | Fixed 26-day denominator, linear per-row reads, static bonuses. | **O(1) batch loader**, calendar-aware `WORKING_DAYS_YYYY_MM` (Mon–Sat), 5-axis MLBB KPI Radar (Op vs Non-Op Team Spirit), 4 configurable monthly bonuses, 3x Late Grace (`-2,000 MMK`), **3+ AFK Forfeiture & Rank cap**, AI Burnout Predictor, and Drive PDF Payslips. |
| **Gemini AI Integration** | Legacy `gemini-1.5/2.0/2.5` + `:generateContent` endpoints. | **2026 Gemini 3.8 Flash Interactions API** (`/v1beta/interactions`, `x-goog-api-key`, `thinking_level: "low"`, `store: false`) with deterministic Burmese fallbacks. |
| **Telegram Bot & Group UX** | Unscoped English `/` menus, Group `/start` spam, single-recipient alerts, plain text. | **4-scope Burmese menus**, permanent Burmese Reply Keyboard + keyword shortcuts, zero-clutter Group auto-delete + DM-first redirect + `@OtherBot` guard, `LIVE_EDIT` Group Attendance Board, 2-Tier multi-approver in-place sync, and 09:20 / 18:15 digests. |
| **Mini App Frontend & Offline** | Basic web form, blocking calls, Edge storage crashes, TG v6.0 console warnings. | **MLBB Astral HUD** (Dark/Light WCAG AA, compositor motion, swipe sheets), dynamic In-App HR Policy Modal (`#hr-policy-modal`), `BackendBridge` watchdogs (`8.5s`/`25s`), `GBFOfflineStore` IndexedDB outbox + UUID idempotency, `safeLocalGet/Set/Remove`, and `tgSupports('6.1')`. |

---

## [v9.6.7 Production LTS] — 2026-12-01 (`@59`)
### Added
- **6:00 PM Private Check-Out Reminder (`runEveningCheckOutReminders` in `TelegramBot.gs`):** Runs once per workday (`18:00–18:14` Yangon, Mon–Sat, before the `18:15` Evening Group Digest) via the existing 5-minute `runMorningReminderAndAssistTick` dispatcher, sending a Burmese Rich HTML reminder with 1-tap Check-Out button exclusively to active bound employees who checked in today and have not checked out yet, guarded by `EVENING_CHECKOUT_REMINDER_ENABLED` (`YES`) and daily idempotency (`EVENING_CO_REMIND_YYYY-MM-DD`).
- **Defense-in-Depth Team Name Collision Guard (`processWebAppTeam` in `Code.gs` + `syncTeamFormGuard` in `Index.html`):** Auto-selects the next unused squad (`Team 1 (Alpha)`–`Team 4 (Delta)`), labels already-claimed squads with today's leader, shows a Burmese inline warning banner, and blocks accidental cross-leader overwrites on the same date (`duplicate_team: true`) while allowing the original leader to update their own squad.

### Operational Fixes (Live Go-Live Day 1 — `2026-12-01`)
- Fixed duplicate `Team 1 (Alpha)` collision in `Daily_Teams` (`TEAM-1796097201640` / Ko Myo → `Team 2 (Beta)`).
- Deactivated test account `8888: AI-TL` (`HR_Employees!H18` → `Inactive`) so production roster headcount (`17`) and December payroll remain clean.

---

## [v9.6.6 Production LTS] — 2026-11-29 (`@58`)
### Added
- **6× Individual Morning Check-In Reminders (`runMorningCheckInReminders` in `TelegramBot.gs`):** Sends 100% Burmese Private Bot reminders with 1-tap Check-In button every 30 minutes (`07:00`, `07:30`, `08:00`, `08:30`, `09:00`, `09:30` Yangon, Mon–Sat) exclusively to bound active employees who have not yet checked in or taken Approved Leave, with per-slot deduplication (`MORNING_REMIND_SLOT_YYYY-MM-DD_N`).
- **Executive MVP Assistant Auto Check-In (`runAssistantCheckInCheck` in `TelegramBot.gs`):** Between `08:54–09:00 AM` (Mon–Sat), automatically checks in Emp IDs configured in `System_Settings!AUTO_ASSIST_CHECKIN_EMP_IDS` (default `1001`) at HQ Office (`0 m`, `MVP`) if not already checked in or on Approved Leave, with idempotency (`ASSIST_IN_YYYY-MM-DD_<id>`), `ATTENDANCE_ASSIST_IN` audit logging, Group Live Board sync, and private confirmation receipt.
- **5-Minute Lightweight Morning Dispatcher (`runMorningReminderAndAssistTick`)** wired into `installGroupDigestTriggers()` (exits in ~15ms outside `06:58–09:44` or on Sundays) + TM-only `install_triggers` API action in `Code.gs`.
- New toggleable `System_Settings` keys (`MORNING_REMINDER_ENABLED=YES`, `AUTO_ASSIST_CHECKIN_EMP_IDS=1001`) in `Config.gs`, `Database.gs`, and `Code.gs`.

---

## [v9.6.5 Production LTS] — 2026-11-29 (`@57`)
### Changed
- **Executive Option B Group HTML Cards (`TelegramBot.gs`):** Standardized all 5 Telegram Group cards (`G.B.F. ENTERPRISE ATTENDANCE`, `G.B.F. PENDING & LEAVE STATUS`, `G.B.F. FIELD TEAMS ROSTER`, `G.B.F. MORNING ROLL-CALL`, `G.B.F. END-OF-DAY SUMMARY`) with airy 2-line rows, rich native Telegram HTML typography (`<b><u>`, `<i>`, `<code>`, `<blockquote>`), minimalist font-height micro-marks (`GBF_GRP_MARKS`: `★`, `●`, `○`, `✓`, `◷`, `▪`), hyperlinked `<a href="...">11.80 km (Map ↗)</a>` distance links, Myanmar weekday headers (`formatMyanmarWeekday_`), and Burmese leave-type translations (`formatLeaveTypeMm_`).
- Localized the final remaining English inline buttons in `notifyPerformerAndMembersTeam_` (`📍 ယနေ့ရုံးတက်`, `🏆 အမှတ် & ဆုကြေး`).

### Fixed
- **Sunday Group Digest Trigger Bug (`TelegramBot.gs`):** Changed `if (!ignoreSunday && isSundayInYangon_(now))` to strict `if (ignoreSunday !== true && isSundayInYangon_(now))` in `runMorningAttendanceDigest` and `runEveningAttendanceDigest` so Apps Script's time-trigger event object no longer bypasses Sunday suppression.

---

## [v9.6.4 Production LTS] — 2026-11-28 (`@56`, `deac19c`)
### Added
- **Permanent 100% Burmese Reply Keyboard (`buildBurmeseReplyKeyboard_`)** in Private Bot Chat (`📱 GBF HR App ဖွင့်ရန်` Web App button + 6 Burmese quick action keys) so junior technicians never need to read English slash commands.
- **Emoji-tolerant Burmese keyword shortcuts** (`resolveBurmeseBotShortcut_`) in `TelegramBot.gs` & `Code.gs` mapping Burmese words/buttons (`ရုံးတက်`, `ဆုကြေး`, `ကြိုငွေ`, `လစာ`, `ပင်မ`, `အကူအညီ`) directly to Bot portal cards while passing full questions to Gemini 3.8 Flash.
- **`all_chat_administrators` command scope sync** in `syncBotCommands_()` alongside `default`, `all_private_chats`, and `all_group_chats`.

### Changed
- Localized personal bottom-left Telegram Menu Button (`setPersonalMenuButton_` in `TelegramIdentity.gs`) from `GBF HR App` to `📱 HR ဖွင့်ရန်`.
- Translated all remaining inline buttons across Payslip, Check-In, Wallet, KPI, Leave/Advance approval notifications, and performer receipts to natural Burmese.

---

## [v9.6.3 Production LTS] — 2026-11-28 (`@55`, `56cb00a`)
### Added
- **Zero-Clutter Group Anti-Spam Engine** in `TelegramBot.gs` & `Code.gs`:
  - `deleteTelegramMessage_()` and `replaceSingleSlotGroupMessage_()` auto-delete private commands typed in groups (immediately erasing accidental public `/link <PIN>` messages).
  - DM-first silent delivery for linked staff; single-slot auto-replacing group redirect notice for unstarted users.
  - `@OtherBot` mention guard (`mentionedBot !== botUsername`) so commands addressed to other bots in shared groups are never intercepted or deleted.
- Burmese-first descriptions on all `GBF_BOT_COMMANDS` and `GBF_GROUP_BOT_COMMANDS`, plus Burmese Group inline buttons (`🔄 စာရင်းပြန်စစ်`, `🕒 မဝင်သေး`, `🛡️ ကွင်းဆင်းအဖွဲ့`, `📱 ကိုယ်ပိုင် HR App ဖွင့်ရန်`).

### Changed
- Slimmed `GBF_GROUP_BOT_COMMANDS` down to `/board` and `/teams` only (removed `/checkin` and `/id` from Group `/` menus).
- Updated live `System_Settings` Approver Matrix (`APPROVER_TL_EMP_IDS=1001,1004,1002,2006,2007`, `APPROVER_TM_EMP_IDS=1001,1003`, `APPROVER_HR_WATCH_IDS=1003,1001`) and removed test account `8888` from approver routing.

---

## [v9.6.2 Production LTS] — 2026-11-27 (`@54`, `39b07fd`)
### Added
- **In-App Gamified HR Policy & Rewards Guide Modal (`#hr-policy-modal`)** in `src/Index.html`, accessible from the Quick Action Sheet (`+`), Home Slide 3, and Profile Card, with 4 WCAG AA section tabs (`အားလုံး`, `ရုံးတက်`, `ဆုကြေး`, `ခွင့် & AI`) dynamically hydrated from live `rewardConfig` and `office_gps.max_radius` (`500m`).
- Zero-preserving numeric setting parsers (`parseNonNegativeSetting_` in `Config.gs`, `parseRewardNum` in `Index.html`) across `Code.gs`, `PayrollEngine.gs`, and `Index.html` so saving `0 MMK` never silently reverts to defaults.

### Fixed
- Restored `targetSlots` in `renderRewardPassSystem()` return payload so Home Slide 3 renders dynamic `{N}-Day MVP Streak` accurately.
- Added `max-h-[88dvh] overflow-y-auto` scroll containment on `#quick-action-sheet-panel`, ARIA `role="tabpanel"` / `aria-controls` linkage, focus restoration, and Light-mode sticky header contrast fixes.

---

## [v9.6.1 Production LTS] — 2026-11-26 (`@52`, `f9ad9f7`)
### Added
- Home Slide 2 coral 4th AFK progress segment (`#home-progress-absent`) & detailed Late Grace / Penalty / AFK / Leave / Remaining Workdays breakdown (`#home-slide2-breakdown`).
- Home Slide 3 dynamic coral `3+ AFK Forfeited` status badge & 4-row bonus breakdown (`#home-slide3-breakdown`).
- `safeLocalGet/Set/Remove` memory-backed storage wrappers and `GBFOfflineStore.open()` `try/catch` guards for Edge Tracking Prevention.
- `tgSupports('6.1')` feature guards eliminating Telegram WebApp v6.0 console warnings.

### Fixed
- Added `pb-24 lg:pb-8` clearance on `#main-content` above `#bottom-nav` and crisp pending clock SVG in `gbfBrandRankSvg()`.

---

## [v9.6.0 Production LTS] — 2026-11-26 (`@51`, `cc26535`)
### Security
- Implemented HMAC-SHA256 `WEB_SESSION_SECRET` session tokens with `Mon–Sat` Asia/Yangon workweek TTL (`12h` minimum floor).
- Enforced server-side `resolveAuthenticatedActor_()` across all 11 protected API mutations and zero-trust `401 Unauthorized` guard on `doGet?action=get_payslip_html`.
- Added `CacheService` PIN brute-force lockout (`8/15m` + `24/5m` global web spray guard) and blocked `__GROUP_VIEWER__` on `login_sync`.
- Stripped hardcoded `OFFICIAL_GBF_ROSTER` from `Index.html` (replaced with `DEMO_SANDBOX_FIXTURE`) and emptied pre-auth `getInitialData.employees`.
- Added strict Telegram `authorizeApproverCallback_()` ACL preventing self-approval, unlinked clicks, tier escalation, and row tampering.

### Changed
- Unified `GBF_TG_ICONS` (`👑`, `❇️`, `⚪️`, `☑️`, `🚩`, `🕒`, `🏢`, `📡`) across all Telegram Bot cards to match the Mini App 1:1.

---

## [v9.5.0 – v9.5.2] — 2026-11-26 (`@50`)
- Unified Brand SVG rank/status icons (`gbfBrandRankSvg`), Team A/B/C shield crests, 4-ring KPI Hero HUD, chronological `TEAM-<epoch_ms>` squad sorting, 1-row post-check-in GPS bar, and compositor-only motion tokens + swipe-to-dismiss sheets + WCAG 2.2 `prefers-reduced-motion` / `prefers-reduced-transparency` / `prefers-contrast` parity.

---

## [v9.4.0 – v9.4.3] — 2026-11-24 (`@44` – `@47`)
- Introduced MLBB Astral HUD, 5-axis KPI Radar (Operation vs Non-Operation Team Spirit), calendar-aware monthly `WORKING_DAYS_YYYY_MM`, auditable `KPI_Formula_Registry` 13-rule sheet, unified Command + collapsible 500m GPS card, and History Day Snapshot viewer.

---

## [v9.2.0 – v9.3.1] — 2026-11-23 (`@43`)
- Refactored monolithic legacy GAS codebase into 7 modular `.gs` files + `Index.html`, migrated AI to Gemini 3.8 Flash Interactions API (`/v1beta/interactions`), added HMAC-signed Telegram SSO (`TelegramIdentity.gs`), `LIVE_EDIT` Group Attendance Board, Topic thread support, Multi-Approver in-place card sync, `ATT-<epoch_ms>` recovery, `GBFOfflineStore` IndexedDB outbox, and 10-suite `tests/smoke.test.mjs`.
