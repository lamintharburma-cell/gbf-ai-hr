# G.B.F. Enterprise HR & AI Management System — Skill Sync SSOT (`SKILL_SYNC.md`)

> **Purpose:** Concise, authoritative Single Source of Truth for external AI assistants and the `gbf-hr-management` skill. Derived directly from `src/` production code. Do not drift from `src/` — keep synchronized via [`.gemini/rules/hr-skill-sync.md`](.gemini/rules/hr-skill-sync.md).

---

## 1. Current Version & Modular Architecture Overview

- **Active Version:** `v9.6.7 Production LTS` (Live GAS Deployment `@59`)
- **Platform & Runtime (`src/appsscript.json`):** Google Apps Script **V8**, Timezone `Asia/Yangon` (`GMT+6:30`), Stackdriver exception logging, Web App `executeAs: USER_DEPLOYING`, `access: ANYONE_ANONYMOUS`, Enabled Advanced Services: **Drive v3**, **Sheets v4**.
- **Production Identifiers (`src/Config.gs`):**
  - Spreadsheet ID: `1J13zp0CF3Pogq3ijRMWPl0fJNFliNjzzHsXUU_6VEyw`
  - Apps Script ID: `1yp2S7zYgTB-bUfBVX9RwSC4HGs9ZKLoaSwjXn2ZTv5fpruUm-g9n49hl`
  - Web App `/exec`: `https://script.google.com/macros/s/AKfycbyRMUJDUbPJidoXDNrYycqS-WU_AS5Mech41ul7fO88VJYoqKg62SzNmPWkUg0G-kHx/exec`
  - Telegram Bot: `@GBF_HRMS_Bot` (Credentials strictly in `ScriptProperties`: `BOT_TOKEN`, `GEMINI_API_KEY`, `TG_LINK_SECRET`, `WEB_SESSION_SECRET`, optional `PAYSLIP_FOLDER_ID`)

### Modular File Map (`src/`)

| File | Lines | Responsibility |
| :--- | ---: | :--- |
| `src/appsscript.json` | 23 | GAS V8 runtime manifest, `Asia/Yangon` timezone, Drive v3 & Sheets v4 services, Web App access policy. |
| `src/Config.gs` | 445 | `GBF_CONFIG` constants, `GBF_DB_SCHEMA` (11 tables), `ScriptProperties` credential getters, 5-min cached `getSettings()`, workday calendar resolver, Haversine GPS distance, Markdown-to-Telegram-HTML converter, duration math, and `logToAudit()`. |
| `src/Database.gs` | 533 | Non-destructive 11-table migration (`migrateAndNormalizeGBFDatabase`), fresh DB bootstrap (`setupFreshGBFDatabase`), `ATT-<epoch_ms>` timestamp recovery (`recoverAttendanceTimesFromAttId`), `System_Settings` merger, and enterprise sheet formatting/validations. |
| `src/Code.gs` | 1,352 | HTTP entry points (`doGet`, `doPost`), `google.script.run` bridge (`handleClientApiRequest`), unified `dispatchApiAction_()`, zero-trust actor resolution (`resolveAuthenticatedActor_`), RBAC (`assertAuthorizedRole_`), two-tier idempotency (`CacheService` + `System_Audit_Logs`), `getInitialData()`, `getFullSystemState()`, and all Web App mutations (attendance, leave, advance, team, voice, reward settings). |
| `src/PayrollEngine.gs` | 668 | Pure gamified KPI/Radar/Rank/Payroll calculator (`computeEmployeeKpiAndPayroll_`), `O(1)` monthly batch context loader (`loadMonthlyBatchContext_`), AI burnout predictor (`runAIPredictionsForMonth`), batch payroll ledger upsert (`generateMonthlyPayroll`), 13-rule `KPI_Formula_Registry` sync, printable HTML payslip (`getPayrollSlipHtml`), and Drive PDF export (`savePayslipPdfToDrive`). |
| `src/TelegramIdentity.gs` | 520 | HMAC-SHA256 signed Mini App URLs (`TG_LINK_SECRET`), constant-time verifier, HMAC-SHA256 Web Session Tokens (`WEB_SESSION_SECRET`, Mon–Sat workweek TTL), `CacheService` PIN brute-force lockout, conflict-safe Chat ID binding (`HR_Employees!A`), `/link <PIN>`, and personal bottom-left Menu Button (`📱 HR ဖွင့်ရန်`). |
| `src/TelegramBot.gs` | 2,256 | Webhook setup & 4-scope Burmese slash menus (`syncBotCommands_`), 2-tier position layer & approver routing (`resolveApproversForRequester`, `sendToTierApprovers`), callback ACL (`authorizeApproverCallback_`), multi-approver in-place card sync, live Group Attendance Board (`LIVE_EDIT`), chronological Field Teams cards, zero-clutter Group anti-spam (`deleteTelegramMessage_`, DM-first redirect, single-slot notice, `@OtherBot` guard), Burmese permanent Reply Keyboard + shortcuts, performer receipts, and 09:20 AM / 06:15 PM Group digests. |
| `src/GeminiAI.gs` | 181 | 2026 Gemini 3.8 Flash Interactions API client (`/v1beta/interactions`, `x-goog-api-key`), Leave & Advance risk evaluators, HR Voice JSON sentiment + Burmese auto-reply analyzer, conversational bot assistant, and deterministic offline fallbacks. |
| `src/Index.html` | 6,392 | Mobile-first Telegram Mini App SPA (MLBB Astral HUD, Dark/Light themes, 4-ring KPI header, 3-slide Home carousel, 5-axis Radar chart, collapsible 500m GPS Check-In/Out bar, Squad A/B/C drawers, Leave/Advance/Voice forms, dynamic In-App HR Policy Modal `#hr-policy-modal`, Admin AI/Payroll/Reward settings, `BackendBridge` watchdog, `GBFOfflineStore` IndexedDB outbox, `safeLocalGet/Set/Remove`, and `tgSupports` guards). |

---

## 2. Complete Google Sheets Database Schema (11 Tables)

Defined authoritatively in `GBF_DB_SCHEMA` (`src/Config.gs`) and normalized by `src/Database.gs`.

| # | Sheet Name | Cols | Exact Column Headers (1-Indexed Order) |
| :-: | :--- | :-: | :--- |
| 1 | `HR_Employees` | 12 | `Telegram_Chat_ID`, `Official_Emp_ID`, `Employee_Name`, `Role`, `Phone`, `Joined_Date`, `Base_Salary`, `Status`, `PIN`, `Strike_Count`, `Department`, `Staff_Code` |
| 2 | `Daily_Attendance` | 11 | `Att_ID`, `Date`, `Official_Emp_ID`, `Check_In_Time`, `Check_In_GPS`, `Check_Out_Time`, `Check_Out_GPS`, `Distance_Meter`, `Location_Status`, `KPI_Status`, `Employee_Name` |
| 3 | `Leave_Management` | 10 | `Leave_ID`, `Official_Emp_ID`, `Emp_Name`, `Leave_Type`, `Start_Date`, `End_Date`, `Total_Days`, `Reason`, `Leave_Pattern_Day`, `HR_Status` |
| 4 | `Advance_Salary` | 8 | `Req_ID`, `Emp_ID`, `Emp_Name`, `Requested_Amount`, `Requested_Date`, `Reason`, `HR_Status`, `AI_Risk_Score` |
| 5 | `Daily_Teams` | 6 | `Team_ID`, `Date`, `Team_Name`, `Project`, `Members`, `Members_JSON` |
| 6 | `HR_Voice_Feedback` | 9 | `Ticket_ID`, `Timestamp`, `Official_Emp_ID`, `Employee_Name`, `Category`, `Employee_Message`, `AI_Sentiment`, `AI_Auto_Reply`, `Escalation_Status` |
| 7 | `AI_Predictive_Analytics` | 10 | `Record_ID`, `Target_Month`, `Official_Emp_ID`, `Employee_Name`, `Department_Role`, `Historical_WinRate`, `Mon_Fri_Leave_Ratio`, `Burnout_Risk_Score`, `Predicted_Leave_Days`, `Action_Recommendation` |
| 8 | `Payroll_Prep_Ledger` | 15 | `Payroll_ID`, `Month`, `Official_Emp_ID`, `Employee_Name`, `Role`, `Base_Salary`, `Attendance_Bonus`, `SLA_Bonus`, `Team_Shared_Bonus`, `Installation_Bonus`, `Advance_Deduction`, `Absence_Deduction`, `Late_Penalty`, `Net_Payable`, `Payslip_Status` |
| 9 | `System_Settings` | 3 | `Setting_Key`, `Setting_Value`, `Description` |
| 10 | `System_Audit_Logs` | 5 | `Timestamp`, `Action`, `Official_Emp_ID`, `Employee_Name`, `Details` |
| 11 | `KPI_Formula_Registry` | 9 | `Formula_ID`, `Rule_Category`, `Metric_Name_MM`, `Formula_Expression`, `Inputs_And_Settings_Source`, `Dept_Rule_Scope`, `Worked_Example`, `Version_Status`, `Last_Updated` |

### Key Schema Conventions & Data Validations
- **ID Formats:** `ATT-<epoch_ms>`, `LV-<epoch_ms>`, `ADV-<epoch_ms>`, `TEAM-<epoch_ms>`, `VOC-MMdd-HHmm`, `AIP-YYYYMM-<empId>`, `PAY-YYYYMM-<empId>`.
- **Status Enums:** `HR_Employees.Status` (`Active`, `Inactive`), `Leave_Management.HR_Status` & `Advance_Salary.HR_Status` (`Pending`, `Approved`, `Rejected`), `HR_Voice_Feedback.Escalation_Status` (`Pending_Review`, `Acknowledged by ...`, `Meeting Set by ...`).
- **Payroll Ledger Bonus Column Mapping (`PayrollEngine.gs`):**
  - `Attendance_Bonus` (Col G) = Zero-AFK Monthly Attendance Bonus
  - `SLA_Bonus` (Col H) = `Daily MVP Bonus + Weekly MVP Streak Bonus` (`mvpAndStreakBonus`)
  - `Team_Shared_Bonus` (Col I) = Season Rank Bonus (`MYTHIC` / `LEGEND`)
  - `Installation_Bonus` (Col J) = Reserved (`0` default; folded into `rank_bonus` on payslip read if non-zero)
- **`System_Settings` Keys (`Config.gs` defaults):** `TIME_EARLY` (`09:00`), `TIME_LATE` (`09:15`), `OFFICE_LAT` (`16.804683`), `OFFICE_LNG` (`96.177149`), `MAX_RADIUS` (`500`), `HR_ADMIN_CHAT_ID`, `TELEGRAM_GROUP_CHAT_ID`, `TELEGRAM_GROUP_THREAD_ID`, `WEB_APP_URL`, `POS_LAYER_TL_TARGETS` (`TT,JT,ST`), `APPROVER_TL_EMP_IDS`, `TL_ROUTE_BY_DAILY_TEAM` (`YES`), `POS_LAYER_TM_TARGETS` (`TL,MM`), `APPROVER_TM_EMP_IDS`, `APPROVER_HR_WATCH_IDS`, `REWARD_MVP_PER_DAY` (`1000`), `REWARD_WEEKLY_MVP_TARGET` (`5`), `REWARD_WEEKLY_MVP_BONUS` (`10000`), `REWARD_ATTENDANCE_BONUS` (`50000`), `REWARD_MYTHIC_BONUS` (`30000`), `REWARD_LEGEND_BONUS` (`15000`), `WORKING_DAYS_DEFAULT` (`26`), `WORKING_DAYS_YYYY_MM` (e.g. `2026_11=25`, `2026_12=27`), `MONTH_WORKING_DAYS_OVERRIDES`, `GROUP_ATTENDANCE_BROADCAST` (`YES`), `GROUP_ATTENDANCE_MODE` (`LIVE_EDIT`), `GROUP_DIGEST_ENABLED` (`YES`), `MORNING_REMINDER_ENABLED` (`YES`), `AUTO_ASSIST_CHECKIN_EMP_IDS` (`1001`), `EVENING_CHECKOUT_REMINDER_ENABLED` (`YES`). All numeric reward keys use `parseNonNegativeSetting_()` so explicit `0` is preserved.

---

## 3. Payroll, Bonus, KPI, SLA, Advance & Deduction Engine (`PayrollEngine.gs`)

### Attendance Cutoffs & Workday Denominator
- **Timezone:** `Asia/Yangon` (`GMT+6:30`), Sunday = off day (Mon–Sat workweek).
- **Check-In Tagging (`Code.gs`):** `HH:mm <= TIME_EARLY (09:00)` → `MVP`; `<= TIME_LATE (09:15)` → `On-Time`; `> 09:15` → `Late`.
- **GPS Zone:** `haversineDistance <= MAX_RADIUS (500m)` → `Normal` (`HQ_Zone`); `> 500m` → `Out_of_Range` (`Field_Site`).
- **Month Workdays (`targetDays`):** Resolution order: `System_Settings[WORKING_DAYS_YYYY_MM]` → `WORKING_DAYS_YYYY-MM` → `MONTH_WORKING_DAYS_OVERRIDES` → dynamic UTC Mon–Sat calendar count (`countMonthTotalWorkDays_`) → `WORKING_DAYS_DEFAULT (26)`.
- **Unexcused Absent (`AFK`):** `present > 0 ? max(0, min(monthWorkDays, elapsedMonSatDays) - (present + approvedLeaveDays)) : 0`.

### 5-Axis MLBB KPI Radar & Season Rank
- `totalChecks = mvp + ontime + late`; `medals = mvp + ontime`.
- **Win Rate %:** `round((medals / (totalChecks + afk)) * 100)` (Approved Leave excluded from denominator).
- **Axis 1 — Punctuality:** `round((medals / totalChecks) * 100)`.
- **Axis 2 — Reliability:** `clamp(0..100, round(((targetDays - afk) / targetDays) * 100))` (when `present > 0`).
- **Axis 3 — MVP Rate:** `min(100, round((mvp / present) * 100))`.
- **Axis 4 — Discipline:** `clamp(0..100, round((Punctuality * 0.5 + Reliability * 0.5) - (strikes * 15)))`.
- **Axis 5 — Team Spirit:**
  - Field Operations (`isOperationDepartment_`): `min(100, round((distinctSquadDays / present) * 100))`
  - Non-Operations (HQ/Admin/Support): `min(100, round((present / max(1, present + afk)) * 100))`
- **Composite KPI Score (`0..100`):**
  - `reliabilityScore = min(40, (max(0, targetDays - afk) / targetDays) * 40)`
  - `punctualityScore = totalChecks > 0 ? (medals / totalChecks) * 40 : 0`
  - `behaviorScore = max(0, 20 - (late * 3) - (afk * 10) - (strikes * 2))`
  - `kpiScore = present > 0 ? clamp(0..100, round(reliabilityScore + punctualityScore + behaviorScore)) : 0`
- **Season Rank Tiers:** `MYTHIC` (`>= 90`, 5★), `LEGEND` (`>= 80`, 4★), `EPIC` (`>= 60`, 3★), `ELITE` (`>= 40`, 2★), `WARRIOR` (`< 40` or `present === 0`, 1★).
- **3+ AFK Forfeiture Rule:** If `afk >= 3`, `monthlyBonusesForfeited = true`: Rank is capped at `ELITE` (2★) and **all 4 monthly bonuses become `0`**.

### Bonuses, Advance Limit, Deductions & Net Pay
- **Zero-AFK Attendance Bonus:** `(present > 0 && afk === 0) ? REWARD_ATTENDANCE_BONUS (50,000)` else `0`.
- **Daily MVP Bonus:** `forfeited ? 0 : mvp * REWARD_MVP_PER_DAY (1,000)`.
- **Weekly MVP Streak Bonus (`SLA_Bonus` bucket with Daily MVP):** Each ISO week (Mon–Sun) with `>= REWARD_WEEKLY_MVP_TARGET (5)` distinct MVP dates yields `+REWARD_WEEKLY_MVP_BONUS (10,000)` if `!forfeited && present > 0`.
- **Season Rank Bonus (`Team_Shared_Bonus` bucket):** If `present > 0 && !forfeited`: `MYTHIC = +30,000`, `LEGEND = +15,000`, else `0`.
- **50% Salary Advance Wallet:** `max_advance_limit = round(baseSalary * 0.5)`; `remaining_advance = max(0, max_advance_limit - (approvedAdvance + pendingAdvance))`. Server blocks requests exceeding `remaining_advance`.
- **Deductions:**
  - `dailyRate = round(baseSalary / targetDays)`
  - `absenceDeduction = afk * dailyRate`
  - `latePenalty = late > 3 ? (late - 3) * 2000 : 0` (3 free late graces/month)
- **Net Payable:** `max(0, (baseSalary + totalBonuses) - (approvedAdvance + absenceDeduction + latePenalty))`.

### AI Burnout Prediction Formula (`runAIPredictionsForMonth`)
- `bridgeRatio = round((bridgeLeaveRequests / totalLeaveRequests) * 100)` (`Monday_Bridge` / `Friday_Bridge`).
- `burnoutScore = clamp(5..100, 15 + (winRate < 80 ? 25 : 0) + (afk * 12) + (bridgeRatio >= 50 ? 15 : 0) + (strikeCount * 10))`.
- `predictedLeaves`: `>= 70` → `3`, `>= 45` → `2`, else `1`.
- Risk Tiers: `>= 60` 🔴 High Burnout, `>= 40` 🟡 Moderate Watch, `< 40` 🟢 Stable.

---

## 4. Telegram Auth / Silent SSO, Role/Approver Matrix & Bot Architecture

### Zero-Trust Identity & Session Hardening (`TelegramIdentity.gs` + `Code.gs`)
1. **Signed Mini App Deep Links:** Because GAS serves `Index.html` inside a nested cross-origin iframe, the bot signs every URL as `?tg_id=<chatId>&tg_sig=<HMAC-SHA256("tg:"+chatId, TG_LINK_SECRET)>`. `doGet()` & `dispatchApiAction_()` reject unsigned/tampered `chat_id` via constant-time compare.
2. **Conflict-Safe Chat ID Binding:** Written to `HR_Employees!A` only after verified PIN match (Mini App login or Private `/link <PIN>`, rate-limited 5 failures/hour), only into an empty cell, and blocked if already bound to another active employee (`CHAT_ID_BIND_CONFLICT` audit log).
3. **Web Session Tokens (`WEB_SESSION_SECRET`):** `base64url({ sub, layer, cid, iat, exp }).HMAC("sess:"+payload)`.
   - **Mon–Sat Workweek TTL:** Expires Saturday `23:59:59 Asia/Yangon` with a minimum `12h` (`43,200s`) floor.
   - All 11 protected API mutations and `doGet?action=get_payslip_html&sess_tok=...` enforce `resolveAuthenticatedActor_()` (re-verifies token + active `HR_Employees` row and overwrites client-supplied `emp_id`/`emp_name` server-side).
   - Unauthenticated `get_initial_data` returns `employees: []`; `__GROUP_VIEWER__` is blocked on `login_sync`.
4. **PIN Brute-Force Lockout (`CacheService`):** `8` failures / `15 min` per target PIN, client nonce, or Chat ID + `24` failures / `5 min` global unverified web spray guard (never blocks verified Telegram SSO users).

### Role Layers, RBAC & 2-Tier Approver Matrix (`TelegramBot.gs`)
- **Position Layer Resolution (`resolvePositionLayer`):** Explicit tokens `TT`, `JT`, `ST`, `TL`, `MM`, `TM` → `APPROVER_TM_EMP_IDS` / `APPROVER_TL_EMP_IDS` membership → keyword fallback (`ceo/director/admin/leader` → `TM`, `team lead` → `TL`, `manager/hr/executive` → `MM`, `senior` → `ST`, `junior` → `JT`, `trainee` → `TT`, default `JT`).
- **Admin/Leader RBAC (`assertAuthorizedRole_`):** `["TM", "MM", "TL"]` required for `update_reward_settings`, `run_ai_predictions`, `generate_monthly_payroll`, and `sync_formula_registry`.
- **2-Tier Approval Routing (`resolveApproversForRequester`):**
  - `TT, JT, ST` → `TL` tier (if `TL_ROUTE_BY_DAILY_TEAM=YES`, routes to today's assigned squad TL in `Daily_Teams` first, else all `APPROVER_TL_EMP_IDS`) + `APPROVER_HR_WATCH_IDS`.
  - `TL, MM, TM` → `TM` tier (`APPROVER_TM_EMP_IDS`) + `APPROVER_HR_WATCH_IDS`.
  - Requester is filtered out from self-approval when `> 1` recipient exists; falls back to `HR_ADMIN_CHAT_ID` if no Chat IDs bound.
  - **Live Production `System_Settings` Matrix (Nov 2026):** `APPROVER_TL_EMP_IDS=1001,1004,1002,2006,2007`, `APPROVER_TM_EMP_IDS=1001,1003`, `APPROVER_HR_WATCH_IDS=1003,1001`.
- **Callback Security & Multi-Approver Sync (`handleCallbackQuery`):**
  - Deduplicates `update_id` & `callback_query.id` (`CacheService` 6h) under `LockService`.
  - `authorizeApproverCallback_()` verifies live `HR_Employees` Chat ID, blocks self-approval, verifies row target `empId`, and enforces tier (`VOC` = `TM/MM/HR` only; `LV/ADV` = `TM/MM/HR` or routed `TL`).
  - On first decision, updates sheet status, edits **all** sibling approver cards in-place (with `ScriptProperties` durable fallback if cache expired) to remove buttons, and sends a Burmese confirmation receipt to the requester.

### Bot Commands, Burmese UX & Zero-Clutter Group Engine (`TelegramBot.gs`)
- **4 Scoped Slash Menus (`syncBotCommands_`):**
  - `default` & `all_private_chats`: `/start`, `/checkin`, `/mykpi`, `/wallet`, `/payslip`, `/askai`, `/link`, `/id` (Burmese descriptions).
  - `all_group_chats` & `all_chat_administrators`: `/board`, `/teams` only (strictly authorized for `TELEGRAM_GROUP_CHAT_ID`).
- **Bottom-Left Menu Button:** `📱 HR ဖွင့်ရန်` (`setPersonalMenuButton_` → signed Mini App URL).
- **Permanent Burmese Reply Keyboard (`buildBurmeseReplyKeyboard_`):** Sent on private `/start` with 1-tap `web_app` button + 6 Burmese shortcut buttons (`📍 ယနေ့ရုံးတက်`, `🏆 အမှတ် & ဆုကြေး`, `💳 လစာကြိုထုတ်ခွင့်`, `🧾 ယခုလ လစာစလစ်`, `🤖 HR-AI ကို မေးရန်`, `🏠 ပင်မစာမျက်နှာ`), parsed by `resolveBurmeseBotShortcut_()`.
- **Zero-Clutter Group Anti-Spam, Morning Reminders & Executive Option B HTML Cards:** Ignores commands addressed to other bots (`/cmd@OtherBot`); auto-deletes private commands in Group (including public `/link PIN`), replies silently via DM-first, and falls back to 1 auto-replacing single-slot notice (`replaceSingleSlotGroupMessage_`). All 5 Group cards (`G.B.F. ENTERPRISE ATTENDANCE`, `PENDING & LEAVE STATUS`, `FIELD TEAMS ROSTER`, `MORNING ROLL-CALL`, `END-OF-DAY SUMMARY`) use rich Telegram HTML (`<b><u>`, `<i>`, `<code>`, `<blockquote>`, clickable `<a href="...">km (Map ↗)</a>`), minimalist font-height micro-marks (`GBF_GRP_MARKS`: `★`, `●`, `○`, `✓`, `◷`, `▪`), Myanmar weekday labels (`formatMyanmarWeekday_`), Burmese leave types (`formatLeaveTypeMm_`), and strict `ignoreSunday !== true` Sunday trigger suppression. `/board` & `/teams` auto-delete trigger messages and replace single-slot cards; Check-In/Out updates one daily `LIVE_EDIT` board. Scheduled triggers (`installGroupDigestTriggers`): `09:20 AM` & `06:15 PM` Mon–Sat digests + `5-min` lightweight tick (`runMorningReminderAndAssistTick`) powering **6× 30-min private Check-In reminders (`07:00, 07:30, 08:00, 08:30, 09:00, 09:30` Mon–Sat)** for pending staff (stops immediately upon Check-In or Approved Leave), **Executive MVP Assistant Check-In (`08:54–09:00 AM`, HQ `0 m`, `ATTENDANCE_ASSIST_IN` audit log)** for `AUTO_ASSIST_CHECKIN_EMP_IDS` (`1001`), and **6:00 PM Private Check-Out Reminder (`18:00–18:14` Mon–Sat, `runEveningCheckOutReminders`, idempotent daily key `EVENING_CO_REMIND_YYYY-MM-DD`, toggled by `EVENING_CHECKOUT_REMINDER_ENABLED`)** exclusively for active checked-in staff who have not yet checked out.
- **Duplicate Team Collision Guard (`processWebAppTeam` in `Code.gs` + `syncTeamFormGuard` in `Index.html`):** Team Form supports `Team 1 (Alpha)`–`Team 4 (Delta)`, labels already-claimed squads today with their leader's name, auto-selects the next available unused squad, warns on cross-leader collision, and rejects accidental cross-leader overwrites server-side (`duplicate_team: true`) while allowing the same leader to update their own squad cleanly.

---

## 5. Gemini AI Features & Prompts (`GeminiAI.gs`)

- **Model & Endpoint:** `gemini-3.8-flash` via `POST https://generativelanguage.googleapis.com/v1beta/interactions` (`x-goog-api-key` header, compatible with both Google Cloud Express `AQ.` and AI Studio `AIza` keys).
- **Default Generation Config:** `store: false`, `thinking_level: "low"`, `temperature: 0.35` (`0.25` for JSON sentiment), `max_output_tokens: 250–450`. Never uses legacy `gemini-2.5/2.0/1.5` or `:generateContent`.

| Function | Trigger | Prompt Contract & Output | Deterministic Offline Fallback |
| :--- | :--- | :--- | :--- |
| `evaluateLeaveRiskWithGemini()` | `processWebAppLeave` | Inputs: employee, leave type, days, dates, `patternDay`, reason, monthly stats (present, late, AFK, used leave, strikes). Output: **1 concise Burmese sentence** starting with `🟢 Low Risk`, `🟡 Medium Risk`, or `🔴 High Risk`. (`250` tokens) | `afk > 0 \|\| strikes > 0` → 🔴 High; bridge day or `usedLeave >= 3` → 🟡 Medium; else 🟢 Low. |
| `evaluateAdvanceRiskWithGemini()` | `processWebAppAdvance` | Inputs: requested MMK, 50% max limit, used, remaining, ratio %, reason, AFK/late/bonus status. Output: **1 concise Burmese sentence** starting with `🟢/🟡/🔴`. (`250` tokens) | `afk > 0` → 🔴 High; `ratioPct >= 85` → 🟡 Medium; else 🟢 Low. |
| `analyzeVoiceFeedbackWithGemini()` | `processWebAppVoice` | Inputs: `category`, `message` (sliced to 600 chars). Output: **strict JSON** `{ "sentiment": "🟢 Positive" \| "🟡 Neutral" \| "🔴 Urgent", "reply": "1-2 empathetic Burmese sentences" }`. (`temp: 0.25`, `300` tokens) | Regex urgent check → 🔴 Urgent / 🟡 Neutral + polite Burmese acknowledgement. |
| `handleConversationalAIMessage()` | Private Bot free-text / `/askai <q>` | Injects live policy summary + verified Telegram SSO employee context (role, month, present, MVP, late, AFK, remaining advance). Output: concise polite Burmese reply formatted via `formatAiToTelegramHtml()`. (`450` tokens) | Burmese acknowledgement directing user to Mini App HR-AI Ticket. |

---

## 6. Frontend-to-Backend API Actions & JSON Contracts (`Code.gs` & `Index.html`)

### Transport & Client Hardening (`Index.html`)
- **Bridge (`BackendBridge`):** Primary `POST` (`text/plain;charset=utf-8` to avoid CORS preflight) to `GAS_URL` with `AbortController` watchdogs (`TIMEOUT_FAST_MS = 8500ms`, `TIMEOUT_HEAVY_MS = 25000ms`), automatic fallback to `google.script.run.handleClientApiRequest(JSON.stringify(payload))`.
- **Automatic Envelope Fields:** `session_token` (stored in `sessionStorage['gbf_sess_tok']`), `idempotencyKey` (UUID v4 for mutations), `client_nonce` (for login rate limiting), `chat_id` + `chat_sig` (from server-rendered `<meta id="gbf-tg-chat-id/sig">`).
- **Offline & Storage Safety:** `GBFOfflineStore` (IndexedDB outbox queue with auto-flush on `online` / `visibilitychange`), `safeLocalGet/Set/Remove` (memory fallback for Edge Tracking Prevention), `tgSupports('6.1')` guards for Telegram WebApp v6.0.

### `doGet` Endpoints
| Query Params | Auth | Output |
| :--- | :--- | :--- |
| `(default)` or `?tg_id=<id>&tg_sig=<sig>` | Optional signed `tg_sig` | Renders `Index.html` (`HtmlService`) with verified `initialChatId`, `initialChatSig`, `webAppUrl`. |
| `?action=get_payslip_html&sess_tok=<tok>&month=YYYY-MM` (or signed `tg_id`+`tg_sig`) | **Mandatory** (`401 Unauthorized` HTML if invalid) | Printable HTML payslip for authenticated actor only (ignores spoofed `emp_id`). |

### `dispatchApiAction_` JSON Actions (`doPost` & `handleClientApiRequest`)

| Action | Auth / RBAC | Request Payload Fields | Key Response Fields |
| :--- | :--- | :--- | :--- |
| `get_initial_data` | Public (SSO only if signed `chat_id`+`chat_sig`) | `chat_id`, `chat_sig`, `selected_month` | `{ success, employees: [], sso_matched, sso_data }` |
| `login_sync` | Session token, signed `chat_id`, or PIN (rate-limited; blocks `__*`) | `pin`, `session_token`, `chat_id`, `chat_sig`, `client_nonce`, `selected_month` | `{ success, data: FullSystemState, session_token, message }` (or `auth_required` / `rate_limited`) |
| `attendance` | Authenticated Actor (idempotent) | `type` (`"Check In"` \| `"Check Out"`), `lat`, `lng`, `selected_month`, `idempotencyKey` | `{ success, message, updated_data, deduplicated? }` |
| `leave_request` | Authenticated Actor (idempotent) | `leave_type`, `start_date`, `end_date`, `total_days`, `reason`, `selected_month`, `idempotencyKey` | `{ success, message, updated_data }` |
| `advance_request` | Authenticated Actor (idempotent, 50% cap) | `requested_amount`, `reason`, `requested_date`, `selected_month`, `idempotencyKey` | `{ success, message, updated_data }` |
| `assign_team` | Authenticated Actor (idempotent) | `team_name`, `project`, `members: [{ name, role }]`, `selected_month`, `idempotencyKey` | `{ success, message, updated_data }` |
| `submit_voice` | Authenticated Actor (idempotent) | `category`, `message`, `is_anonymous`, `selected_month`, `idempotencyKey` | `{ success, ai_reply, sentiment, updated_data }` |
| `get_employee_payslip` | Authenticated Actor (self-scoped) | `target_month` | `{ success, payslip: { payroll_id, month, name, role, base_salary, attendance_bonus, mvp_streak_bonus, rank_bonus, total_bonuses, advance_deduction, absence_deduction, late_penalty, net_payable, status } }` |
| `save_payslip_to_drive` | Authenticated Actor (self-scoped) | `target_month` | `{ success, file_url, message }` |
| `update_reward_settings` | Leader RBAC (`TM`/`MM`/`TL`) | `reward_config: { mvp_per_day, weekly_mvp_target, weekly_mvp_bonus, attendance_bonus, mythic_rank_bonus, legend_rank_bonus, working_days, working_days_month }`, `selected_month` | `{ success, message, updated_data }` |
| `run_ai_predictions` | Leader RBAC (`TM`/`MM`/`TL`) | `target_month` | `{ success, total_analyzed, predictions: [...] }` |
| `generate_monthly_payroll` | Leader RBAC (`TM`/`MM`/`TL`) | `target_month` | `{ success, total_records, payroll: [...] }` |
| `sync_formula_registry` | Leader RBAC (`TM`/`MM`/`TL`) | `(none)` | `{ success, total_rules, message }` |
| `install_triggers` | Top Management (`TM` only) | `(none)` | `{ success, triggers: [...] }` |

> **Canonical `FullSystemState` Top-Level Keys:** `selected_month`, `available_months`, `user`, `wallet`, `reward_config`, `weekly_streak`, `system` (`today_active`, `total_emp`, `office_gps`, `today_checked_in_list`, `today_leaves_list`, `today_pending_list`, `today_teams`, `eligible_members`), `totals`, `today_state`, `month_daily_snapshots`, `history` (`attendance`, `leave`, `advance`, `teams`, `voice`), `session_token`.
