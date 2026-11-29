---
description: Mandatory synchronization rule requiring agents to keep SKILL_SYNC.md and CHANGELOG.md updated whenever GBF HR schemas, payroll formulas, roles/approvers, API contracts, AI prompts, or src/ modules change.
---

# Mandatory HR Skill-Sync & Changelog Governance Rule

Whenever you modify **any** of the following inside `c:\v9.1_GBF_AI_HR`:

1. **Database Schema & Settings** — any sheet tab name, column header, column order, status enum, or `System_Settings` key/default in `src/Config.gs` (`GBF_DB_SCHEMA`, `getSettings`) or `src/Database.gs`.
2. **Payroll, KPI & Bonus Logic** — any attendance cutoff, workday denominator rule, KPI/Radar axis formula, Rank tier threshold, 3+ AFK forfeiture rule, late grace/penalty rate, 50% advance limit, burnout score weight, or payslip column mapping in `src/PayrollEngine.gs`, `src/Code.gs`, or client parity helpers in `src/Index.html`.
3. **Auth, Security, Roles & Approver Matrix** — any HMAC signing rule, session TTL, PIN lockout threshold, position layer (`TT`/`JT`/`ST`/`TL`/`MM`/`TM`), RBAC allowed-layer list, 2-Tier approver routing, callback ACL, or Telegram Bot command/menu/anti-clutter behavior in `src/TelegramIdentity.gs`, `src/TelegramBot.gs`, or `src/Code.gs`.
4. **Gemini AI Integration** — any model ID, Interactions API endpoint/config, prompt contract, or fallback logic in `src/GeminiAI.gs`.
5. **API Contracts & Module Structure** — any `doGet`/`doPost`/`dispatchApiAction_` action name, request/response JSON payload field, transport bridge behavior, or file added/removed/renamed in `src/` (including `src/appsscript.json`).

## Required Actions Before Finishing or Deploying

You **MUST** complete all 3 steps before presenting your final response, committing, or running `clasp deploy`:

1. **Update [`SKILL_SYNC.md`](../../SKILL_SYNC.md):** Update the exact affected section(s) (version header, module map, schema table, formula/threshold, Telegram auth/approver/command spec, Gemini prompt table, or API payload contract) so `SKILL_SYNC.md` remains a 100% accurate Single Source of Truth for the `gbf-hr-management` skill.
2. **Append to [`CHANGELOG.md`](../../CHANGELOG.md):** Add a dated entry under the new/current version section (with GAS `@revision` once deployed) summarizing Added / Changed / Fixed / Security impacts.
3. **Run Verification Gate:** Execute `node --test tests/smoke.test.mjs` and confirm all tests pass with zero failures after the final edit.

**Exception:** Pure cosmetic copy/styling tweaks inside `src/Index.html` that do not alter schemas, formulas, security/RBAC, API contracts, or module structure do not require a `SKILL_SYNC.md` edit, but feature releases must still be logged in `CHANGELOG.md`.
