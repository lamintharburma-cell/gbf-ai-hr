import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');

const GS_FILES = [
  'Config.gs',
  'Database.gs',
  'GeminiAI.gs',
  'TelegramBot.gs',
  'TelegramIdentity.gs',
  'PayrollEngine.gs',
  'Code.gs'
];

test('Test 1: All 7 GAS files parse cleanly with zero syntax errors and zero duplicate function declarations', () => {
  const seenFunctions = new Map();

  for (const file of GS_FILES) {
    const filePath = path.join(SRC_DIR, file);
    assert.ok(fs.existsSync(filePath), `Missing GAS file: ${file}`);
    const code = fs.readFileSync(filePath, 'utf8');

    // Parse syntax via V8 vm.Script
    assert.doesNotThrow(() => {
      new vm.Script(code, { filename: file });
    }, `Syntax error in ${file}`);

    // Ensure no accidental duplicate top-level function definitions across GAS global namespace
    const fnMatches = [...code.matchAll(/^function\s+([A-Za-z0-9_$]+)\s*\(/gm)];
    for (const m of fnMatches) {
      const fnName = m[1];
      assert.ok(
        !seenFunctions.has(fnName),
        `Duplicate global GAS function "${fnName}" in ${file} (already defined in ${seenFunctions.get(fnName)})`
      );
      seenFunctions.set(fnName, file);
    }
    // Reject accidentally hardcoded production credentials anywhere in src/
    assert.equal(
      /\b\d{8,12}:[A-Za-z0-9_-]{30,}\b/.test(code),
      false,
      `Hardcoded Telegram BOT_TOKEN pattern found in ${file}`
    );
    assert.equal(
      /\b(?:AIza[A-Za-z0-9_-]{25,}|AQ\.Ab[A-Za-z0-9_-]{20,})\b/.test(code),
      false,
      `Hardcoded Google/Gemini API key pattern found in ${file}`
    );
  }
});

test('Test 2: src/Index.html DOM, CSS, Accessibility & Offline/URI Hardening integrity', () => {
  const htmlPath = path.join(SRC_DIR, 'Index.html');
  assert.ok(fs.existsSync(htmlPath), 'Missing src/Index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  // 1. Validate inline <script> blocks parse with vm.Script
  const scriptBlocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(m => m[1])
    .filter(src => src.trim().length > 0);
  assert.ok(scriptBlocks.length >= 2, 'Expected Tailwind config script and Application script');

  scriptBlocks.forEach((scriptBody, idx) => {
    assert.doesNotThrow(() => {
      new vm.Script(scriptBody, { filename: `Index.html#script-${idx}` });
    }, `JavaScript syntax error in Index.html script block #${idx}`);
    assert.equal(
      /(?<!\\)\/\//.test(scriptBody),
      false,
      `Unescaped '//' found inside Index.html script block #${idx} (risks GAS Caja ES5 // truncation on backtick template literals)`
    );
  });

  // 2. Validate every static getElementById(...) and inline on* handler in HTML markup
  const appScript = scriptBlocks[scriptBlocks.length - 1];
  const htmlMarkupOnly = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

  const inlineHandlerRe = /\bon(click|change|input|submit|keydown|keyup|focus|blur|load|error)=(?:"([^"]*)"|'([^']*)')/gi;
  let handlerMatch;
  let inlineCount = 0;
  while ((handlerMatch = inlineHandlerRe.exec(htmlMarkupOnly)) !== null) {
    inlineCount++;
    const expr = (handlerMatch[2] !== undefined ? handlerMatch[2] : handlerMatch[3])
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    const lineNo = htmlMarkupOnly.slice(0, handlerMatch.index).split(/\r?\n/).length;
    assert.doesNotThrow(() => {
      new vm.Script(`(function(event){ ${expr} })`, { filename: `Index.html#inline-L${lineNo}` });
    }, `Inline event handler syntax error at line ${lineNo}: ${handlerMatch[0]}`);
  }
  assert.ok(inlineCount >= 50, `Expected >=50 inline HTML handlers checked, found ${inlineCount}`);
  const declaredIds = new Set([...htmlMarkupOnly.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));

  const staticIdRefs = new Set(
    [...appScript.matchAll(/getElementById\(\s*['"]([A-Za-z0-9_-]+)['"]\s*\)/g)].map(m => m[1])
  );
  assert.ok(staticIdRefs.size >= 40, `Expected >=40 static DOM references, found ${staticIdRefs.size}`);

  const missingIds = [...staticIdRefs].filter(id => !declaredIds.has(id));
  assert.deepEqual(missingIds, [], `Missing DOM IDs referenced in JS: ${missingIds.join(', ')}`);

  // Validate dynamic template IDs referenced in JS
  const expectedDynamicIds = [
    'pin-dot-0', 'pin-dot-1', 'pin-dot-2', 'pin-dot-3',
    'btn-chk-in', 'btn-chk-leave', 'btn-chk-pending',
    'home-dot-0', 'home-dot-1', 'home-dot-2',
    'home-daily-streak-row', 'home-daily-streak-badge', 'home-history-log-list', 'team-inline-member-drawer',
    'home-seg-0', 'home-seg-1', 'home-seg-2',
    'home-ring-present', 'home-ring-workdays', 'home-ring-winrate', 'home-ring-mvp',
    'home-strip-mvp', 'home-strip-ontime', 'home-strip-late', 'home-strip-afk',
    'kpi-flt-all', 'kpi-flt-mvp', 'kpi-flt-ontime', 'kpi-flt-late', 'kpi-flt-afk',
    'cal-mode-weekly', 'cal-mode-daily', 'cal-mode-monthly',
    'dnav-home', 'dnav-logs', 'dnav-wallet', 'dnav-voice', 'dnav-ai',
    'nav-home', 'nav-logs', 'nav-wallet', 'nav-voice', 'nav-ai',
    'tab-home', 'tab-kpi-detail', 'tab-logs', 'tab-wallet', 'tab-leave', 'tab-advance', 'tab-voice', 'tab-team', 'tab-ai'
  ];
  for (const dynId of expectedDynamicIds) {
    assert.ok(declaredIds.has(dynId), `Missing expected dynamic DOM ID: ${dynId}`);
  }

  // 3. CSS & Accessibility assertions
  assert.ok(html.includes('.tab-content.active > *'), 'Fixed CSS selector .tab-content.active > * missing');
  assert.ok(!html.includes('.tab-content.active> {') && !html.includes('.tab-content.active>,'), 'Corrupted CSS selector still present');
  assert.ok(html.includes('viewport-fit=cover'), 'Missing viewport-fit=cover');
  assert.ok(!html.includes('user-scalable=no'), 'WCAG violation: user-scalable=no must not be present');
  assert.ok(!html.includes('<\\/'), 'Escaped GAS closing tags (<\\/) must not exist in source Index.html');
  const withoutValidScriptlets = html.replace(/<\?[\s\S]*?\?>/g, '');
  assert.ok(!withoutValidScriptlets.includes('<?') && !withoutValidScriptlets.includes('?>'), 'Unclosed or stray GAS scriptlet marker found in Index.html');

  // 4. Enterprise UX & Hardening assertions
  assert.ok(html.includes('GBFOfflineStore'), 'Missing GBFOfflineStore IndexedDB engine');
  assert.ok(html.includes('ExternalUriDispatcher'), 'Missing ExternalUriDispatcher');
  assert.ok(html.includes('idempotencyKey'), 'Missing client idempotencyKey');
  assert.ok(html.includes('tabular-nums'), 'Missing tabular-nums');
  assert.ok(html.includes('line-height: 1.65'), 'Missing Myanmar line-height: 1.65');
  assert.ok(html.includes('gbf-tg-chat-id'), 'Missing gbf-tg-chat-id meta tag');
  assert.ok(html.includes('gbf-tg-chat-sig'), 'Missing gbf-tg-chat-sig meta tag');
  assert.ok(!/T00:00:00["']\s*\)/.test(appScript), 'Non-UTC T00:00:00 date parsing shifts dates by -1 day in Yangon UTC+6:30; use T00:00:00Z + UTC Date methods');
  assert.ok(html.includes('resolveSignedTelegramIdentity'), 'Missing resolveSignedTelegramIdentity');
  assert.ok(html.includes('chat_sig'), 'Missing chat_sig client payload propagation');
  assert.ok(html.includes('adv-form-progress-bar') && html.includes('selectAdvanceChip'), 'Missing Advance 50% progress bar or quick chips');
  assert.ok(declaredIds.has('month-picker-btn') && declaredIds.has('month-picker-menu'), 'Missing compact month picker popover DOM IDs');
  assert.ok(declaredIds.has('gps-arena-card') && declaredIds.has('gps-arena-header-row') && declaredIds.has('gps-arena-collapsible') && declaredIds.has('btn-gps-collapse'), 'Missing collapsible GPS Arena DOM IDs');
  assert.ok(appScript.includes('toggleMonthMenu') && appScript.includes('selectMonthOption') && appScript.includes('renderMonthPickerUI'), 'Missing month picker JS helpers');
  assert.ok(appScript.includes('toggleGpsArenaDetails') && appScript.includes('renderGpsArenaCard') && appScript.includes('computeClientRewardsSummary'), 'Missing GPS collapse & reward summary helpers');
  assert.ok(appScript.includes('getSquadEmblemLetter') && appScript.includes('gbfBrandRankSvg') && appScript.includes('gbfSquadShieldSvg') && appScript.includes('gbfSquadCountSvg') && appScript.includes('sortTeamsChronologically') && appScript.includes('resolveTeamSortAndTimeClient') && appScript.includes('renderStreakSlotsHtml') && appScript.includes('buildAssignedTeamMemberSet') && appScript.includes('selectHomeTeamTab') && appScript.includes('selectHomeHistoryFilter'), 'Missing v9.5/v9.5.2 unified Reward/Squad SVG, chronological team sort, streak, deduplication, or history helpers');
  assert.ok(html.includes('gbfOnTimeStarGrad') && html.includes('.ring-cyan') && html.includes('.ring-coral') && declaredIds.has('home-ring-absent') && declaredIds.has('home-today-reward-badge') && declaredIds.has('home-det-kpi'), 'Missing v9.5.2 unified On-Time emerald star gradient, 4th Absent Hero ring, today reward banner, or Astral detail card IDs');
  assert.ok(!appScript.includes('အဖွဲ့ (Team A/B/C) အတွင်း ပါဝင်ပြီး') && !appScript.includes('အဖွဲ့ (Team A/B/C) စာရင်းအတွင်း ပါဝင်ပြီး'), 'Removed Company Attendance filler note must stay absent');
  assert.ok(appScript.includes('gbfPrefersReducedMotion') && appScript.includes('openOverlayAnimated') && appScript.includes('closeOverlayAnimated') && appScript.includes('setScaleXBarProgress') && appScript.includes('initQuickSheetSwipeGesture') && appScript.includes('rubberband') && appScript.includes('getElementTranslateY') && appScript.includes('gbfOverlayRafs') && appScript.includes('gbfCounterRafs') && appScript.includes('lostpointercapture'), 'Missing v9.5.1 compositor, overlay rAF/DOMMatrix hardening, counter cancellation, or swipe capture leak guards');
  assert.ok(html.includes('--ease-in-out') && html.includes('prefers-reduced-transparency') && html.includes('prefers-contrast') && html.includes('gbf-scale-bar') && html.includes('gbf-check-draw') && htmlMarkupOnly.includes('aria-modal="true"'), 'Missing v9.5.1 motion tokens, accessibility media queries, ARIA modal attributes, scaleX bars, or SVG draw animation');
  assert.ok(!/transition\s*:\s*all\b/i.test(html) && !/\btransition-all\b/.test(html) && !/@keyframes\s+toast(?:In|Out)\b/.test(html), 'Forbidden transition:all, Tailwind transition-all, or legacy toast keyframe animations found');
  assert.ok(declaredIds.has('quick-action-sheet-panel') && declaredIds.has('reward-settings-dialog') && declaredIds.has('quick-sheet-drag-handle'), 'Missing v9.5.1 overlay panel/dialog/drag-handle IDs');
  assert.ok(html.includes('mvp-crown-anim') && !declaredIds.has('home-today-squad-chip') && !declaredIds.has('today-checkin-avatars'), 'Removed home-today-squad-chip and avatar circles must stay absent, with animated MVP star CSS present');
  assert.ok(/<svg\b[^>]*width="0"[^>]*>\s*<defs>/.test(htmlMarkupOnly) && !/<svg\b[^>]*class="[^"]*\bhidden\b[^"]*"[^>]*>\s*<defs>/.test(htmlMarkupOnly), 'Shared SVG sprite <defs> must remain in render tree (never display:none/hidden)');
  assert.ok(appScript.includes('leaveMap') && !appScript.includes('fallbackState = cached || buildRosterStateByPin'), 'Team drawer must surface leaveMap states and live GAS auth fallback must not bypass server verification with static roster');
  assert.ok(!html.includes('OFFICIAL_GBF_ROSTER'), 'OFFICIAL_GBF_ROSTER must be removed from Index.html to avoid exposing production salaries/IDs');
  assert.ok(appScript.includes('DEMO_SANDBOX_FIXTURE') && appScript.includes('currentSessionToken') && appScript.includes('gbf_sess_tok') && appScript.includes('auth_required') && appScript.includes('sess_tok'), 'Missing v9.6.0 session token or demo sandbox fixture wiring in Index.html');
  assert.ok(appScript.includes('safeLocalGet') && appScript.includes('tgSupports') && declaredIds.has('home-progress-absent') && declaredIds.has('home-slide2-breakdown') && declaredIds.has('home-slide3-breakdown'), 'Missing v9.6.1 safeStorage, tgSupports, 4th AFK progress segment, or Slide 2/3 breakdown IDs');
  assert.ok(declaredIds.has('hr-policy-modal') && declaredIds.has('hr-policy-dialog') && declaredIds.has('hr-policy-content') && appScript.includes('openHrPolicyModal') && appScript.includes('closeHrPolicyModal') && appScript.includes('renderHrPolicyContent'), 'Missing v9.6.2 in-app HR Policy modal DOM IDs or JS helpers');
  const rawLocalStorageMatches = [...appScript.matchAll(/\blocalStorage\.(getItem|setItem|removeItem)\b/g)];
  assert.equal(rawLocalStorageMatches.length, 3, `All localStorage access must flow through safeLocalGet/Set/Remove (expected 3 inside helpers, found ${rawLocalStorageMatches.length})`);
  const openDivs = (htmlMarkupOnly.match(/<div\b/gi) || []).length;
  const closeDivs = (htmlMarkupOnly.match(/<\/div>/gi) || []).length;
  assert.equal(openDivs, closeDivs, `Unbalanced <div> count in Index.html: open=${openDivs} vs close=${closeDivs}`);
  assert.ok(!declaredIds.has('today-teams-detail-panel') && !declaredIds.has('team-cards-wrapper'), 'Duplicate squad card wrapper must stay removed');
  assert.ok(!htmlMarkupOnly.includes('fa-broadcast-tower'), 'Broken FA6 fa-broadcast-tower icon must not be present');
  assert.ok(appScript.includes('endMs < startMs') && appScript.includes('a > rem'), 'Missing client-side inverted leave date & 50% advance guards');

  // 5. WCAG 2.1/2.2 Contrast, Focus-Visible, Label & Reduced-Motion guards
  const htmlLines = html.split(/\r?\n/);
  assert.equal(htmlLines.some(l => /\btext-error\b/.test(l) && !/dark:text-/.test(l)), false, 'text-error without dark:text- override fails dark mode contrast');
  assert.equal(htmlLines.some(l => /hover:bg-canvas-mint/.test(l) && !/dark:hover:/.test(l)), false, 'hover:bg-canvas-mint without dark:hover: override causes white-on-mint contrast bug');
  assert.equal(/(?<![a-zA-Z0-9:-])outline-none/.test(html), false, 'Bare outline-none without focus: prefix removes keyboard focus indicator');
  assert.ok(html.includes('button:focus-visible') && html.includes('prefers-reduced-motion: reduce') && html.includes('.ambient-orb-1'), 'Missing accessible focus-visible or reduced-motion orb suppression');
  assert.ok(html.includes('id="toast-container" aria-live="polite"'), 'Missing aria-live polite on toast-container');
  assert.equal([...htmlMarkupOnly.matchAll(/<label\b(?![^>]*\bfor=)[^>]*>/gi)].length, 0, 'All static HTML form labels must explicitly bind for="..."');
});

test('Test 3: Gemini 3.8 Flash Interactions API compliance (zero deprecated models/endpoints)', () => {
  const configCode = fs.readFileSync(path.join(SRC_DIR, 'Config.gs'), 'utf8');
  const geminiCode = fs.readFileSync(path.join(SRC_DIR, 'GeminiAI.gs'), 'utf8');
  const combined = configCode + '\n' + geminiCode;

  assert.ok(combined.includes('gemini-3.8-flash'), 'Must enforce gemini-3.8-flash');
  assert.ok(combined.includes('/v1beta/interactions'), 'Must call Interactions API endpoint /v1beta/interactions');
  assert.ok(combined.includes('x-goog-api-key'), 'Must pass x-goog-api-key header');
  assert.ok(combined.includes('thinking_level'), 'Must configure thinking_level');

  assert.ok(!combined.includes('gemini-2.5-'), 'Must NOT contain deprecated gemini-2.5-* model');
  assert.ok(!combined.includes('gemini-2.0-'), 'Must NOT contain deprecated gemini-2.0-* model');
  assert.ok(!combined.includes('gemini-1.5-'), 'Must NOT contain deprecated gemini-1.5-* model');
  assert.ok(!combined.includes(':generateContent'), 'Must NOT call legacy :generateContent endpoint');
});

test('Test 4: Gamified Payroll, KPI & 3-AFK Forfeiture Policy unit tests', () => {
  const configCode = fs.readFileSync(path.join(SRC_DIR, 'Config.gs'), 'utf8');
  const payrollCode = fs.readFileSync(path.join(SRC_DIR, 'PayrollEngine.gs'), 'utf8');

  const context = vm.createContext({
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    JSON,
    parseInt,
    parseFloat,
    isNaN,
    Utilities: { formatDate: () => '2026-11-19' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => '' }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => null }
  });

  vm.runInContext(configCode, context);
  vm.runInContext(payrollCode, context);

  const rewardConfig = {
    mvp_per_day: 1000,
    weekly_mvp_target: 5,
    weekly_mvp_bonus: 10000,
    attendance_bonus: 50000,
    mythic_rank_bonus: 30000,
    legend_rank_bonus: 15000
  };

  // Case A: MYTHIC (0 AFK, 0 Late, 10 MVP, weekly streak unlocked)
  const attRowsMythic = [
    { date: '2026-11-02', kpi: 'MVP' },
    { date: '2026-11-03', kpi: 'MVP' },
    { date: '2026-11-04', kpi: 'MVP' },
    { date: '2026-11-05', kpi: 'MVP' },
    { date: '2026-11-06', kpi: 'MVP' },
    { date: '2026-11-09', kpi: 'MVP' },
    { date: '2026-11-10', kpi: 'MVP' },
    { date: '2026-11-11', kpi: 'MVP' },
    { date: '2026-11-12', kpi: 'MVP' },
    { date: '2026-11-13', kpi: 'MVP' }
  ];
  const streakMythic = context.countWeeklyMvpStreaks_(attRowsMythic, '2026-11', 5);
  assert.equal(streakMythic.unlocked, true);
  assert.equal(streakMythic.achievedWeeks, 2);

  const singleWeekStreak = { achievedWeeks: 1, maxWeekMvp: 5, unlocked: true };
  const mythicRes = context.computeEmployeeKpiAndPayroll_(
    { present: 26, mvp: 10, ontime: 16, late: 0, unexcused_absent: 0, advance: 100000 },
    500000,
    rewardConfig,
    singleWeekStreak,
    0
  );
  assert.equal(mythicRes.rank, 'MYTHIC');
  assert.equal(mythicRes.attendanceBonus, 50000);
  assert.equal(mythicRes.dailyMvpBonus, 10000);
  assert.equal(mythicRes.weeklyStreakBonus, 10000);
  assert.equal(mythicRes.rankBonus, 30000);
  assert.equal(mythicRes.totalBonuses, 100000);
  assert.equal(mythicRes.latePenalty, 0);
  assert.equal(mythicRes.absenceDeduction, 0);
  assert.equal(mythicRes.netPayable, 500000 + 100000 - 100000);

  // Case B: 3+ AFK forfeits ALL bonuses and applies exact absenceDeduction
  const afk3Res = context.computeEmployeeKpiAndPayroll_(
    { present: 20, mvp: 10, ontime: 10, late: 0, unexcused_absent: 3, advance: 0 },
    520000,
    rewardConfig,
    singleWeekStreak,
    0
  );
  assert.equal(afk3Res.monthlyBonusesForfeited, true);
  assert.equal(afk3Res.attendanceBonus, 0);
  assert.equal(afk3Res.rankBonus, 0);
  assert.equal(afk3Res.weeklyStreakBonus, 0);
  assert.equal(afk3Res.dailyMvpBonus, 0);
  assert.equal(afk3Res.totalBonuses, 0);
  assert.equal(afk3Res.dailyRate, 20000);
  assert.equal(afk3Res.absenceDeduction, 60000);
  assert.equal(afk3Res.netPayable, 520000 - 60000);

  // Case C: Late arrival grace period (3 free, 4th+ = 2,000 MMK each)
  const late3Res = context.computeEmployeeKpiAndPayroll_(
    { present: 20, mvp: 0, ontime: 17, late: 3, unexcused_absent: 0, advance: 0 },
    400000,
    rewardConfig,
    { achievedWeeks: 0, unlocked: false },
    0
  );
  assert.equal(late3Res.latePenalty, 0);

  const late5Res = context.computeEmployeeKpiAndPayroll_(
    { present: 20, mvp: 0, ontime: 15, late: 5, unexcused_absent: 0, advance: 0 },
    400000,
    rewardConfig,
    { achievedWeeks: 0, unlocked: false },
    0
  );
  assert.equal(late5Res.latePenalty, 4000);
  assert.equal(
    late5Res.netPayable,
    Math.max(0, (400000 + late5Res.totalBonuses) - (late5Res.advanceDeduction + late5Res.absenceDeduction + late5Res.latePenalty))
  );

  // Case D: Elapsed workdays check for 2026-11 up to Nov 19 (excludes Nov 1, 8, 15 Sundays -> 16 days)
  const elapsedNov19 = context.countElapsedWorkDays_('2026-11', new Date(Date.UTC(2026, 10, 19, 3, 0, 0)));
  assert.equal(elapsedNov19, 16);

  // Case E: v9.4 Monthly Working Days Settings, WinRate AFK Gate, MVP/Present, Op vs Non-Op Team Spirit & Formula Registry
  assert.equal(context.resolveMonthWorkingDays_('2026-11', { WORKING_DAYS_2026_11: '24' }), 24);
  assert.equal(context.resolveMonthWorkingDays_('2026-11', {}), 25);
  assert.equal(context.resolveMonthWorkingDays_('2026-10', {}), 27);
  assert.equal(context.isOperationDepartment_('Field Operations', 'Senior Tech'), true);
  assert.equal(context.isOperationDepartment_('Project Management', 'Executive Operations Manager'), false);

  const opEmpCalc = context.computeEmployeeKpiAndPayroll_(
    { present: 10, mvp: 10, ontime: 0, late: 0, unexcused_absent: 0, advance: 0, working_days: 25, team_days: 8, is_operation_dept: true },
    500000,
    rewardConfig,
    singleWeekStreak,
    0,
    25
  );
  assert.equal(opEmpCalc.winRate, 100);
  assert.equal(opEmpCalc.dailyRate, 20000);
  assert.equal(opEmpCalc.radarValues[2], 100); // MVP: 10 / 10 = 100%
  assert.equal(opEmpCalc.radarValues[4], 80);  // Field Ops Team Spirit: 8 squad days / 10 present = 80%

  const hqEmpCalc = context.computeEmployeeKpiAndPayroll_(
    { present: 10, mvp: 5, ontime: 5, late: 0, unexcused_absent: 2, advance: 0, working_days: 25, team_days: 0, is_operation_dept: false },
    500000,
    rewardConfig,
    { achievedWeeks: 0, unlocked: false },
    0,
    25
  );
  assert.equal(hqEmpCalc.winRate, Math.round((10 / 12) * 100)); // AFK included in WinRate denominator
  assert.equal(hqEmpCalc.radarValues[2], 50); // MVP: 5 / 10 = 50%
  assert.equal(hqEmpCalc.radarValues[4], Math.round((10 / 12) * 100)); // Non-Op uses Check-In Presence rate

  const regRows = context.getOfficialKpiFormulaRegistryRows_({ WORKING_DAYS_2026_11: '25' }, 'v9.4.0');
  assert.equal(regRows.length, 13);
  assert.ok(regRows.some(r => r[0] === 'KPI-04') && regRows.some(r => r[0] === 'KPI-09') && regRows.some(r => r[0] === 'PAY-01'));
  assert.equal(context.hasSquadMemberName_('Ko Myo Thant Zaw (JT), Ko Tin Tun Aung (JT)', 'Ko Myo'), false, 'Substring Ko Myo must NOT match Ko Myo Thant Zaw');
  assert.equal(context.hasSquadMemberName_('Ko Myo (TL), Ko Khant Ko Ko Latt (ST)', 'Ko Myo'), true);
});

test('Test 5: ATT-<epoch_ms> Check-In Time Recovery produces exact hh:mm a string', () => {
  const dbCode = fs.readFileSync(path.join(SRC_DIR, 'Database.gs'), 'utf8');
  const context = vm.createContext({ Date, Number, String, isNaN });
  vm.runInContext(dbCode, context);

  const recovered = context.formatTimeFromAttId_('ATT-1793586515788');
  assert.match(recovered, /^\d{2}:\d{2} (AM|PM)$/);
  assert.equal(recovered, '08:58 AM');
  assert.ok(!recovered.includes('1899-12-30'));
});

test('Test 6: TelegramIdentity HMAC verification & Chat ID conflict/binding guards', () => {
  const tgIdCode = fs.readFileSync(path.join(SRC_DIR, 'TelegramIdentity.gs'), 'utf8');
  const propStore = { TG_LINK_SECRET: 'unit-test-hmac-secret-key' };
  const auditLogs = [];
  const rows = [
    ['Telegram_Chat_ID', 'Official_Emp_ID', 'Employee_Name', 'Role', 'Phone', 'Joined', 'Base', 'Status', 'PIN'],
    ['6062798917', '1001', 'Ko La Min Thar', 'CEO / TM', '', '', 800000, 'Active', '1001'],
    ['', '8888', 'AI-TL', 'TM', '', '', 1000000, 'Active', '8888']
  ];
  let flushCount = 0;
  const mockSheet = {
    getRange(r, c) {
      return { setValue(val) { rows[r - 1][c - 1] = val; } };
    }
  };

  const context = vm.createContext({
    String, Number, Array, Boolean, encodeURIComponent, parseInt,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => propStore[k] || null,
        setProperty: (k, v) => { propStore[k] = v; }
      })
    },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    SpreadsheetApp: { flush: () => { flushCount++; } },
    Utilities: {
      getUuid: () => '0000-0000',
      computeHmacSha256Signature: (msg, secret) => [...crypto.createHmac('sha256', secret).update(msg).digest()],
      base64EncodeWebSafe: bytes => Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
    },
    getActiveWebAppUrl_: () => 'https://example.test/exec',
    getBotToken: () => '',
    getSettings: () => ({ HR_ADMIN_CHAT_ID: '' }),
    escapeHtmlText_: s => String(s),
    logToAudit: (action, empId, empName, details) => auditLogs.push({ action, empId, empName, details }),
    Logger: { log: () => {} }
  });
  vm.runInContext(tgIdCode, context);

  // Signed link verification & tamper rejection
  const signedUrl = context.buildSignedMiniAppUrl_('999888777');
  assert.ok(signedUrl.includes('tg_id=999888777&tg_sig='));
  const sig = context.signTelegramChatId_('999888777');
  assert.equal(context.resolveTrustedChatId_('999888777', sig), '999888777');
  assert.equal(context.resolveTrustedChatId_('999888777', 'forged-sig'), '');
  assert.equal(context.resolveTrustedChatId_('6062798917', sig), '');

  // Conflict guard: cannot bind Emp 1001's already-used Chat ID onto Emp 8888
  const conflictRes = context.bindTelegramChatIdToRow_(mockSheet, rows, 3, '6062798917', 'TEST');
  assert.equal(conflictRes.bound, false);
  assert.equal(conflictRes.reason, 'CHAT_USED_BY_OTHER');
  assert.equal(rows[2][0], '');
  assert.equal(auditLogs[0].action, 'CHAT_ID_BIND_CONFLICT');

  // Empty cell binds cleanly + flushes + logs CHAT_ID_BOUND
  const okRes = context.bindTelegramChatIdToRow_(mockSheet, rows, 3, '999888777', 'TEST');
  assert.equal(okRes.bound, true);
  assert.equal(okRes.reason, 'BOUND');
  assert.equal(rows[2][0], '999888777');
  assert.equal(flushCount, 1);
  assert.equal(auditLogs[1].action, 'CHAT_ID_BOUND');

  // Cannot overwrite already-bound row with another Telegram account
  const overwriteRes = context.bindTelegramChatIdToRow_(mockSheet, rows, 3, '111222333', 'TEST');
  assert.equal(overwriteRes.bound, false);
  assert.equal(overwriteRes.reason, 'ROW_HAS_OTHER_CHAT');
  assert.equal(rows[2][0], '999888777');
});

test('Test 7: Bot Option B Commands, CMD_* Inline Callbacks & Performer Receipts (Attendance/Leave/Advance/Team/Voice)', () => {
  const filesToLoad = ['Config.gs', 'Database.gs', 'TelegramIdentity.gs', 'PayrollEngine.gs', 'TelegramBot.gs', 'Code.gs'];
  const sentMessages = [];
  const callbackAnswers = [];
  const menuButtons = [];
  const auditLogs = [];

  const empRows = [
    ['Telegram_Chat_ID', 'Official_Emp_ID', 'Employee_Name', 'Role', 'Phone', 'Joined', 'Base', 'Status', 'PIN', 'Strike'],
    ['6062798917', '1001', 'La Min Thar', 'CEO / TM', '09111', '2024-01-01', 800000, 'Active', '1001', 0],
    ['777888999', '1002', 'Ko Aung', 'TL', '09222', '2024-01-01', 600000, 'Active', '1002', 0],
    ['555666777', '1004', 'Boss Thwin', 'TM', '09444', '2024-01-01', 800000, 'Active', '1004', 0]
  ];
  const lvRows = [
    ['Leave_ID', 'Official_Emp_ID', 'Emp_Name', 'Leave_Type', 'Start_Date', 'End_Date', 'Total_Days', 'Reason', 'Pattern', 'HR_Status'],
    ['LV-1', '1001', 'La Min Thar', 'Casual', '23.11.2026', '24.11.2026', '2', 'Family', 'Standard_Day', 'Pending']
  ];
  const advRows = [
    ['Req_ID', 'Emp_ID', 'Emp_Name', 'Requested_Amount', 'Requested_Date', 'Reason', 'HR_Status', 'AI_Risk'],
    ['ADV-1', '1001', 'La Min Thar', '100000', '23.11.2026', 'Medical', 'Pending', 'Low']
  ];

  function makeMockSheet(rowsRef) {
    return {
      getLastRow: () => rowsRef.length,
      getLastColumn: () => rowsRef[0].length,
      getDataRange: () => ({ getValues: () => rowsRef, getDisplayValues: () => rowsRef.map(r => r.map(String)) }),
      getRange(r, c, numR, numC) {
        const rr = numR || 1;
        const cc = numC || 1;
        return {
          getValue: () => (rowsRef[r - 1] ? rowsRef[r - 1][c - 1] : ''),
          setValue: v => {
            while (rowsRef.length < r) rowsRef.push([]);
            rowsRef[r - 1][c - 1] = v;
          },
          getValues: () => rowsRef.slice(r - 1, r - 1 + rr).map(row => row.slice(c - 1, c - 1 + cc)),
          getDisplayValues: () => rowsRef.slice(r - 1, r - 1 + rr).map(row => row.slice(c - 1, c - 1 + cc).map(v => String(v ?? ''))),
          setValues: vals => {
            vals.forEach((rowVals, ri) => {
              while (rowsRef.length < r + ri) rowsRef.push([]);
              rowVals.forEach((v, ci) => { rowsRef[r - 1 + ri][c - 1 + ci] = v; });
            });
          },
          setNumberFormat: () => {}
        };
      }
    };
  }

  const sheets = {
    HR_Employees: makeMockSheet(empRows),
    Leave_Management: makeMockSheet(lvRows),
    Advance_Salary: makeMockSheet(advRows),
    System_Settings: makeMockSheet([['Setting_Key', 'Setting_Value', 'Description']]),
    System_Audit_Logs: makeMockSheet([['Timestamp', 'Action', 'Official_Emp_ID', 'Employee_Name', 'Details']]),
    Daily_Attendance: makeMockSheet([['Att_ID', 'Date', 'Official_Emp_ID', 'In', 'GPS', 'Out', 'OutGPS', 'Dist', 'Loc', 'KPI', 'Name']])
  };

  const propStore = {
    BOT_TOKEN: '12345:TEST_TOKEN',
    TG_LINK_SECRET: 'smoke-test-secret',
    WEB_APP_URL: 'https://script.google.com/macros/s/TEST/exec'
  };

  const context = vm.createContext({
    console, Date, Math, Number, String, Array, Object, Set, JSON, encodeURIComponent, parseInt, parseFloat, isNaN,
    Utilities: {
      getUuid: () => '1111-2222',
      formatDate: () => '2026-11-23',
      computeHmacSha256Signature: (msg, secret) => [...crypto.createHmac('sha256', secret).update(msg).digest()],
      base64EncodeWebSafe: bytes => Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => propStore[k] || null,
        setProperty: (k, v) => { propStore[k] = v; },
        setProperties: obj => Object.assign(propStore, obj)
      })
    },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null }),
      flush: () => {}
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        const body = opts && opts.payload ? JSON.parse(opts.payload) : {};
        if (url.endsWith('/sendMessage')) sentMessages.push(body);
        if (url.endsWith('/answerCallbackQuery')) callbackAnswers.push(body);
        if (url.endsWith('/setChatMenuButton')) menuButtons.push(body);
        return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"result":{"message_id":99}}' };
      }
    },
    Logger: { log: () => {} }
  });

  for (const f of filesToLoad) {
    vm.runInContext(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'), context);
  }
  context.logToAudit = (action, empId, empName, details) => auditLogs.push({ action, empId, empName, details });

  const aiQueries = [];
  context.handleConversationalAIMessage = (chatId, firstName, q) => aiQueries.push({ chatId, firstName, q });

  // 1. GBF_BOT_COMMANDS covers expected live menu
  const cmdNames = [...vm.runInContext('GBF_BOT_COMMANDS', context)].map(c => c.command);
  for (const expected of ['start', 'checkin', 'mykpi', 'wallet', 'payslip', 'askai', 'link', 'id']) {
    assert.ok(cmdNames.includes(expected), `Missing command in GBF_BOT_COMMANDS: ${expected}`);
  }

  // 2. /start sets Menu button + quick inline buttons
  context.handleBotCommand_('6062798917', true, 'La Min Thar', '/start');
  assert.equal(menuButtons.length, 1);
  assert.ok(sentMessages.at(-1).reply_markup.inline_keyboard.flat().some(b => b.callback_data === 'CMD_MYKPI'));
  assert.ok(sentMessages.at(-1).text.includes('1001'));

  // 3. /askai empty guides user; /askai@Bot question invokes Gemini AI
  context.handleBotCommand_('6062798917', true, 'La Min Thar', '/askai');
  assert.ok(sentMessages.at(-1).text.includes('GBF HR-AI Assistant'));
  context.handleBotCommand_('6062798917', true, 'La Min Thar', '/askai@GBF_HRMS_Bot နောက်ကျရင် ဘယ်လိုဖြတ်လဲ');
  assert.equal(aiQueries.length, 1);
  assert.equal(aiQueries[0].q, 'နောက်ကျရင် ဘယ်လိုဖြတ်လဲ');

  // 4. /checkin, /mykpi, /wallet, /payslip & CMD_MYKPI callback return cards with inline buttons
  for (const cmd of ['/checkin', '/mykpi', '/wallet', '/payslip', '/unknown_xyz']) {
    const before = sentMessages.length;
    context.handleBotCommand_('6062798917', true, 'La Min Thar', cmd);
    assert.equal(sentMessages.length, before + 1, `No reply for ${cmd}`);
    assert.ok(sentMessages.at(-1).reply_markup.inline_keyboard[0][0].web_app.url.includes('tg_id=6062798917'));
  }

  context.handleCallbackQuery({ id: 'cb1', data: 'CMD_PAYSLIP', from: { id: 6062798917 }, message: { chat: { id: 6062798917, type: 'private' } } });
  assert.equal(callbackAnswers.at(-1).callback_query_id, 'cb1');
  assert.ok(sentMessages.at(-1).text.includes('NET PAYABLE'));

  // 5. Performer confirmation receipts with inline buttons (Attendance, Leave, Advance, Team, Voice + Approver decision)
  const beforeReceipts = sentMessages.length;
  context.notifyPerformerAttendance_(
    { emp_id: '1001', emp_name: 'La Min Thar', type: 'Check In', lat: 16.8046, lng: 96.1771 },
    'MVP', 50, 'Normal', '08:55 AM',
    { system: { today_checked_in_list: [{ id: '1001', order: 1 }] } },
    { OFFICE_LAT: 16.804683, OFFICE_LNG: 96.177149, MAX_RADIUS: 500 },
    ''
  );
  assert.equal(sentMessages.at(-1).chat_id, '6062798917');
  assert.ok(sentMessages.at(-1).reply_markup.inline_keyboard[0][0].url.includes('google.com/maps'));

  context.notifyPerformerAdvanceSubmitted_(
    { emp_id: '1001', emp_name: 'La Min Thar' },
    100000, 300000, '🟢 Low Risk', { approverTierLabel: 'TM (Top Management)' }, ''
  );
  assert.ok(sentMessages.at(-1).text.includes('100,000 MMK'));
  assert.ok(sentMessages.at(-1).reply_markup.inline_keyboard.flat().some(b => b.callback_data === 'CMD_WALLET'));

  context.notifyPerformerLeaveSubmitted_(
    { emp_id: '1001', emp_name: 'La Min Thar', total_days: 2 },
    'Casual', '23.11.2026', '24.11.2026', '🟢 Low Risk', { approverTierLabel: 'TM' }, ''
  );
  assert.ok(sentMessages.at(-1).text.includes('⏳ PENDING') && sentMessages.at(-1).text.includes('<blockquote>'));

  // Anonymous voice without verified chat_id must NOT look up emp_id or leak identity
  const countBeforeAnonVoice = sentMessages.length;
  context.notifyPerformerVoiceSubmitted_({ emp_id: '1001' }, 'VOC-1123', { sentiment: '🟡 Neutral', reply: 'OK' }, true, '');
  assert.equal(sentMessages.length, countBeforeAnonVoice);

  // Team receipt deduplicates overlapping creator + member
  const countBeforeTeam = sentMessages.length;
  context.notifyPerformerAndMembersTeam_(
    { emp_id: '1001', team_name: 'Team 1 (Alpha)', project: 'YTP' },
    [{ name: 'La Min Thar', role: 'Leader' }, { name: 'Ko Aung', role: 'Member' }],
    '2026-11-23', ''
  );
  assert.equal(sentMessages.length, countBeforeTeam + 2);

  // Unauthorized / self / wrong-row callback attempts MUST NOT modify Advance_Salary or Leave_Management
  context.handleCallbackQuery({ id: 'cb-bad-noid', data: 'ADV_APP_2_1001', from: {}, message: { chat: { id: 999, type: 'private' }, message_id: 50, text: 'Req' } });
  assert.equal(advRows[1][6], 'Pending', 'Missing cb.from.id must be rejected');
  context.handleCallbackQuery({ id: 'cb-bad-unlinked', data: 'ADV_APP_2_1001', from: { id: 999999, first_name: 'Hacker' }, message: { chat: { id: 999, type: 'private' }, message_id: 50, text: 'Req' } });
  assert.equal(advRows[1][6], 'Pending', 'Unlinked Telegram ID must be rejected');
  context.handleCallbackQuery({ id: 'cb-bad-tier', data: 'ADV_APP_2_1001', from: { id: 777888999, first_name: 'TL' }, message: { chat: { id: 777888999, type: 'private' }, message_id: 50, text: 'Req' } });
  assert.equal(advRows[1][6], 'Pending', 'TL must not approve TM request');
  context.handleCallbackQuery({ id: 'cb-bad-self', data: 'ADV_APP_2_1001', from: { id: 6062798917, first_name: 'Self' }, message: { chat: { id: 6062798917, type: 'private' }, message_id: 50, text: 'Req' } });
  assert.equal(advRows[1][6], 'Pending', 'Requester self-approval must be blocked');
  context.handleCallbackQuery({ id: 'cb-bad-rowtarget', data: 'ADV_APP_2_9999', from: { id: 555666777, first_name: 'Boss' }, message: { chat: { id: 555666777, type: 'private' }, message_id: 50, text: 'Req' } });
  assert.equal(advRows[1][6], 'Pending', 'Mismatched row targetEmpId must be rejected');
  assert.ok(auditLogs.filter(a => a.action === 'CALLBACK_ACL_DENIED').length >= 5, 'Expected CALLBACK_ACL_DENIED audit entries');

  // Approver decision notification includes Advance amount, verified approver sheet name & inline buttons
  context.handleCallbackQuery({ id: 'cb2', data: 'ADV_APP_2_1001', from: { id: 555666777, first_name: 'FakeDisplay' }, message: { chat: { id: 555666777, type: 'private' }, message_id: 50, text: 'Req' } });
  const advNotify = sentMessages.find(m => m.chat_id === '6062798917' && m.text.includes('ခွင့်ပြုလိုက်ပါပြီ'));
  assert.ok(advNotify, 'Expected enriched Advance approval receipt for performer');
  assert.ok(advNotify.text.includes('100,000 MMK'));
  assert.ok(advNotify.text.includes('Boss Thwin (#1004)') && !advNotify.text.includes('FakeDisplay'));
  assert.ok(advNotify.text.includes('<blockquote>'));
  assert.ok(advNotify.reply_markup.inline_keyboard.flat().some(b => b.callback_data === 'CMD_WALLET'));
  assert.ok(sentMessages.length > beforeReceipts + 4);
});

test('Test 8: Telegram HTML formatter, /askai 4 Quick Buttons & Check-Out duration hours', () => {
  const filesToLoad = ['Config.gs', 'Database.gs', 'TelegramIdentity.gs', 'PayrollEngine.gs', 'TelegramBot.gs', 'GeminiAI.gs', 'Code.gs'];
  const sentMessages = [];
  const empRows = [
    ['Telegram_Chat_ID', 'Official_Emp_ID', 'Employee_Name', 'Role', 'Phone', 'Joined', 'Base', 'Status', 'PIN', 'Strike'],
    ['6062798917', '1001', 'Ko La Min Thar', 'CEO / TM', '09111', '2024-01-01', 800000, 'Active', '1001', 0]
  ];
  const sheets = {
    HR_Employees: { getLastRow: () => empRows.length, getLastColumn: () => 10, getDataRange: () => ({ getValues: () => empRows }) },
    System_Settings: { getLastRow: () => 1, getLastColumn: () => 3, getDataRange: () => ({ getValues: () => [['K', 'V', 'D']] }) },
    Daily_Teams: {
      getLastRow: () => 2,
      getLastColumn: () => 5,
      getRange: () => ({ getDisplayValues: () => [['TEAM-1', '2026-11-24', 'Team 1 (Alpha)', 'YTP', 'Ko La Min Thar (Leader), Ko Aung (Tech)']] })
    },
    Daily_Attendance: { getLastRow: () => 1, getLastColumn: () => 11, getRange: () => ({ getDisplayValues: () => [] }) },
    Leave_Management: { getLastRow: () => 1, getLastColumn: () => 10, getRange: () => ({ getDisplayValues: () => [] }) },
    Advance_Salary: { getLastRow: () => 1, getLastColumn: () => 8, getRange: () => ({ getDisplayValues: () => [] }) },
    HR_Voice_Feedback: { getLastRow: () => 1, getLastColumn: () => 9, getRange: () => ({ getDisplayValues: () => [] }) }
  };
  const propStore = { BOT_TOKEN: '12345:TEST', TG_LINK_SECRET: 'sec', WEB_APP_URL: 'https://example.test/exec' };
  const context = vm.createContext({
    console, Date, Math, Number, String, Array, Object, Set, JSON, encodeURIComponent, parseInt, parseFloat, isNaN,
    Utilities: {
      getUuid: () => 'uuid-1',
      formatDate: () => '2026-11-24',
      computeHmacSha256Signature: (m, s) => [...crypto.createHmac('sha256', s).update(m).digest()],
      base64EncodeWebSafe: b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => propStore[k] || null, setProperty: (k, v) => { propStore[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null }), flush: () => {} },
    UrlFetchApp: {
      fetch: (url, opts) => {
        if (url.endsWith('/sendMessage') && opts?.payload) sentMessages.push(JSON.parse(opts.payload));
        return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"result":{"message_id":1}}' };
      }
    },
    Logger: { log: () => {} }
  });
  for (const f of filesToLoad) vm.runInContext(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'), context);

  // 1. formatAiToTelegramHtml converts Markdown bold/italic/code/bullets safely without crossing HTML tags
  const htmlOut = context.formatAiToTelegramHtml('မင်္ဂလာပါ **ကိုလမင်းသာ** `2 ရက်`\n* item <tag>');
  assert.ok(!htmlOut.includes('**'), 'Markdown ** must be converted');
  assert.ok(htmlOut.includes('<b>ကိုလမင်းသာ</b>'));
  assert.ok(htmlOut.includes('<code>2 ရက်</code>'));
  assert.ok(htmlOut.includes('• item &lt;tag&gt;'));

  const crossing = context.formatAiToTelegramHtml('`a **b` c** and __x *y__ z* and ```code **inside**```');
  assert.ok(!crossing.includes('<code>a <b>'), 'Code spans must stay opaque to bold markers');
  assert.ok(!crossing.includes('<b>x <i>'), 'Bold spans must stay opaque to italic markers');
  assert.ok(crossing.includes('<pre>code **inside**</pre>'), 'Pre blocks must stay untouched');

  // 2. Conversational AI removes raw ** via formatAiToTelegramHtml
  context.callGeminiApi_ = () => '**ရုံးတက်ရက်** ၂ ရက်၊ ခန့်မှန်း `50,000 MMK`';
  context.handleConversationalAIMessage('6062798917', 'La Min Thar', 'ဒီလ ဘယ်လောက်ရပြီလဲ');
  assert.ok(sentMessages.at(-1).text.includes('<b>ရုံးတက်ရက်</b>'));
  assert.ok(!sentMessages.at(-1).text.includes('**'));

  // 3. /askai removes Gemini 3.8 Flash label & exposes 4 Quick Question Inline Buttons
  context.handleBotCommand_('6062798917', true, 'La Min Thar', '/askai');
  const askMsg = sentMessages.at(-1);
  assert.ok(!askMsg.text.includes('3.8 Flash'), 'Must not expose internal model version in /askai');
  const askCbs = askMsg.reply_markup.inline_keyboard.flat().map(b => b.callback_data).filter(Boolean);
  for (const k of ['CMD_ASKQ_EARN', 'CMD_WALLET', 'CMD_ASKQ_LATE', 'CMD_MYKPI']) {
    assert.ok(askCbs.includes(k), `Missing quick button callback ${k}`);
  }

  // 4. CMD_ASKQ_EARN and CMD_ASKQ_LATE callbacks respond cleanly with <blockquote>
  context.handleCallbackQuery({ id: 'cb-earn', data: 'CMD_ASKQ_EARN', message: { chat: { id: 6062798917, type: 'private' } } });
  assert.ok(sentMessages.at(-1).text.includes('<blockquote>'));
  context.handleCallbackQuery({ id: 'cb-late', data: 'CMD_ASKQ_LATE', message: { chat: { id: 6062798917, type: 'private' } } });
  assert.ok(sentMessages.at(-1).text.includes('2,000 MMK'));

  // 5. Check-In MVP EARLY (+1,000 MMK) & Check-Out duration hours calculation
  assert.equal(context.computeWorkedDurationText_('08:30 AM', '05:15 PM'), '8 နာရီ 45 မိနစ် (8h 45m)');
  context.notifyPerformerAttendance_(
    { emp_id: '1001', emp_name: 'Ko La Min Thar', type: 'Check In', lat: 16.8046, lng: 96.1771 },
    'MVP', 42, 'Normal', '08:40 AM', { system: { today_checked_in_list: [{ id: '1001', order: 1, time: '08:40 AM' }] } },
    { OFFICE_LAT: 16.804683, OFFICE_LNG: 96.177149, MAX_RADIUS: 500, REWARD_MVP_PER_DAY: 1000 }, ''
  );
  assert.ok(sentMessages.at(-1).text.includes('👑 MVP (+1,000 MMK)'));

  context.notifyPerformerAttendance_(
    { emp_id: '1001', emp_name: 'Ko La Min Thar', type: 'Check Out', lat: 16.8046, lng: 96.1771 },
    'MVP', 42, 'Normal', '05:25 PM', { system: { today_checked_in_list: [{ id: '1001', order: 1, time: '08:40 AM' }] }, today_state: { time_in: '08:40 AM' } },
    { OFFICE_LAT: 16.804683, OFFICE_LNG: 96.177149, MAX_RADIUS: 500 }, ''
  );
  assert.ok(sentMessages.at(-1).text.includes('8 နာရီ 45 မိနစ် (8h 45m)'));

  // 6. Consolidated Daily Team Rollout formatting (v9.5.2 unified icons, no [Active] clutter)
  const teamHtml = context.buildConsolidatedTeamsGroupMessage_(sheets.Daily_Teams, '2026-11-24', '', '', []);
  assert.ok(teamHtml.includes('Team 1 (Alpha)') && teamHtml.includes('(Lead)') && teamHtml.includes('Ko Aung') && !teamHtml.includes('[<code>Active</code>]'));
});

test('Test 9: Telegram Group Live Board, Topic Thread, Scoped Menus, In-Place Private Edit, Multi-Approver Sync & Digests', () => {
  const filesToLoad = ['Config.gs', 'Database.gs', 'TelegramIdentity.gs', 'PayrollEngine.gs', 'TelegramBot.gs', 'GeminiAI.gs', 'Code.gs'];
  const sentMessages = [];
  const editedMessages = [];
  const deletedMessages = [];
  const syncedCommandCalls = [];
  let nextMsgId = 700;

  const empRows = [
    ['Telegram_Chat_ID', 'Official_Emp_ID', 'Employee_Name', 'Role', 'Phone', 'Joined', 'Base', 'Status', 'PIN', 'Strike'],
    ['6062798917', '1001', 'Ko La Min Thar', 'CEO / TM', '09111', '2024-01-01', 800000, 'Active', '1001', 0],
    ['888000222', '1003', 'Ma Hsu Lae Nandar', 'MM / HR', '09222', '2024-01-01', 700000, 'Active', '1003', 0],
    ['777000111', '3013', 'Ko Myo Thant Zaw', 'JT', '09333', '2025-03-01', 400000, 'Active', '3013', 0],
    ['', '3015', 'Staff Four', 'JT', '', '', 400000, 'Active', '3015', 0],
    ['', '3016', 'Staff Five', 'JT', '', '', 400000, 'Active', '3016', 0],
    ['', '3017', 'Staff Six', 'JT', '', '', 400000, 'Active', '3017', 0],
    ['', '3018', 'Staff Seven', 'JT', '', '', 400000, 'Active', '3018', 0],
    ['', '3019', 'Staff Eight', 'JT', '', '', 400000, 'Active', '3019', 0],
    ['', '3020', 'Staff Nine', 'JT', '', '', 400000, 'Active', '3020', 0]
  ];
  const lvRows = [
    ['Leave_ID', 'Official_Emp_ID', 'Emp_Name', 'Leave_Type', 'Start_Date', 'End_Date', 'Total_Days', 'Reason', 'Pattern', 'HR_Status'],
    ['LV-9', '3013', 'Ko Myo Thant Zaw', 'Medical', '24.11.2026', '25.11.2026', '2', 'Fever', 'Standard_Day', 'Pending']
  ];
  const attRows = [
    ['Att_ID', 'Date', 'Official_Emp_ID', 'In', 'GPS', 'Out', 'OutGPS', 'Dist', 'Loc', 'KPI', 'Name'],
    ['ATT-1', '2026-11-24', '1001', '08:42 AM', '16.8,96.1', '', '', '40', 'Normal', 'MVP', 'Ko La Min Thar']
  ];
  const teamRows = [
    ['Team_ID', 'Date', 'Team_Name', 'Project', 'Members'],
    ['TEAM-1', '2026-11-24', 'Team 1 (Alpha)', 'YTP', 'Ko La Min Thar (Leader), Ko Myo Thant Zaw (JT), Staff Four (JT)']
  ];
  const settingRows = [
    ['Setting_Key', 'Setting_Value', 'Description'],
    ['TELEGRAM_GROUP_CHAT_ID', '-1003886390064', 'Group'],
    ['TELEGRAM_GROUP_THREAD_ID', '42', 'Topic'],
    ['APPROVER_TM_EMP_IDS', '1001', 'TM'],
    ['APPROVER_TL_EMP_IDS', '1001', 'TL'],
    ['APPROVER_HR_WATCH_IDS', '1003', 'HR']
  ];

  function makeSheet(rowsRef) {
    return {
      getLastRow: () => rowsRef.length,
      getLastColumn: () => rowsRef[0].length,
      appendRow: r => rowsRef.push(r),
      getDataRange: () => ({ getValues: () => rowsRef, getDisplayValues: () => rowsRef.map(r => r.map(String)) }),
      getRange: (r, c, nr, nc) => {
        const rr = nr || 1, cc = nc || 1;
        return {
          getValue: () => (rowsRef[r - 1] ? rowsRef[r - 1][c - 1] : ''),
          setValue: v => {
            while (rowsRef.length < r) rowsRef.push([]);
            rowsRef[r - 1][c - 1] = v;
          },
          getValues: () => rowsRef.slice(r - 1, r - 1 + rr).map(row => row.slice(c - 1, c - 1 + cc)),
          getDisplayValues: () => rowsRef.slice(r - 1, r - 1 + rr).map(row => row.slice(c - 1, c - 1 + cc).map(v => String(v ?? ''))),
          setValues: vals => {
            vals.forEach((rowVals, ri) => {
              while (rowsRef.length < r + ri) rowsRef.push([]);
              rowVals.forEach((v, ci) => { rowsRef[r - 1 + ri][c - 1 + ci] = v; });
            });
          },
          setNumberFormat: () => {}
        };
      }
    };
  }

  const sheets = {
    HR_Employees: makeSheet(empRows),
    Leave_Management: makeSheet(lvRows),
    Daily_Attendance: makeSheet(attRows),
    Daily_Teams: makeSheet(teamRows),
    System_Settings: makeSheet(settingRows),
    Advance_Salary: makeSheet([['Req_ID', 'Emp_ID', 'Name', 'Amount', 'Date', 'Reason', 'Status', 'AI']]),
    HR_Voice_Feedback: makeSheet([['T', 'TS', 'ID', 'Name', 'Cat', 'Msg', 'Sent', 'Rep', 'Stat']]),
    System_Audit_Logs: makeSheet([['Timestamp', 'Action', 'ID', 'Name', 'Details']])
  };

  const propStore = { BOT_TOKEN: '12345:TEST', TG_LINK_SECRET: 'hmac-sec', WEB_APP_URL: 'https://example.test/exec' };
  const cacheStore = {};

  const context = vm.createContext({
    console, Date, Math, Number, String, Array, Object, Set, JSON, encodeURIComponent, parseInt, parseFloat, isNaN,
    Utilities: {
      getUuid: () => 'uuid-9',
      formatDate: (d, tz, fmt) => {
        if (fmt === 'u') return '2';
        if (fmt === 'hh:mm a') {
          const dt = new Date(new Date(d).getTime() + (6 * 60 + 30) * 60000);
          const h24 = dt.getUTCHours();
          const min = String(dt.getUTCMinutes()).padStart(2, '0');
          const ampm = h24 >= 12 ? 'PM' : 'AM';
          const h12 = String(h24 % 12 || 12).padStart(2, '0');
          return `${h12}:${min} ${ampm}`;
        }
        return '2026-11-24';
      },
      computeHmacSha256Signature: (m, s) => [...crypto.createHmac('sha256', s).update(m).digest()],
      base64EncodeWebSafe: b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => propStore[k] || null,
        setProperty: (k, v) => { propStore[k] = v; }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => cacheStore[k] || null,
        put: (k, v) => { cacheStore[k] = v; },
        remove: k => { delete cacheStore[k]; }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null }), flush: () => {} },
    UrlFetchApp: {
      fetch: (url, opts) => {
        const body = opts && opts.payload ? JSON.parse(opts.payload) : {};
        if (url.endsWith('/getMe')) {
          return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"result":{"username":"GBF_HRMS_Bot"}}' };
        }
        if (url.endsWith('/setMyCommands')) syncedCommandCalls.push(body);
        if (url.endsWith('/deleteMessage')) {
          deletedMessages.push(body);
          return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"result":true}' };
        }
        if (url.endsWith('/sendMessage')) {
          if (String(body.chat_id) === '403000403') {
            return { getResponseCode: () => 403, getContentText: () => '{"ok":false,"error_code":403,"description":"Forbidden: bot cannot initiate conversation"}' };
          }
          nextMsgId++;
          sentMessages.push(body);
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, result: { message_id: nextMsgId } }) };
        }
        if (url.endsWith('/editMessageText')) {
          editedMessages.push(body);
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, result: { message_id: body.message_id } }) };
        }
        return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"result":{}}' };
      }
    },
    Logger: { log: () => {} }
  });

  for (const f of filesToLoad) vm.runInContext(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'), context);
  context.logToAudit = () => {};

  // 1. Scoped Slash Menus synced for default, all_private_chats, all_group_chats (slim 2-cmd Group menu)
  const syncRes = context.syncBotCommands_();
  assert.equal(syncRes.ok, true);
  const grpScopeCall = syncedCommandCalls.find(c => c.scope.type === 'all_group_chats');
  assert.ok(grpScopeCall && grpScopeCall.commands.length === 2 && grpScopeCall.commands.some(x => x.command === 'board') && grpScopeCall.commands.some(x => x.command === 'teams'), 'Group menu must stay slim (/board and /teams only)');
  assert.ok(syncedCommandCalls.some(c => c.scope.type === 'all_private_chats' && c.commands.some(x => x.command === 'payslip')));

  // 2. Group Attendance defaults to LIVE_EDIT + supports message_thread_id + edits in place on 2nd event
  const st = context.getFullSystemState('1001', 'Ko La Min Thar', null, '2026-11');
  const settings = context.getSettings();
  assert.equal(settings.GROUP_ATTENDANCE_MODE, 'LIVE_EDIT');

  context.broadcastAttendanceToTelegramGroup_(
    { emp_id: '1001', emp_name: 'Ko La Min Thar', type: 'Check In', lat: 16.8046, lng: 96.1771 },
    'MVP', 40, 'Normal', '08:42 AM', st, settings
  );
  assert.equal(sentMessages.at(-1).message_thread_id, 42);
  assert.ok(sentMessages.at(-1).reply_markup.inline_keyboard.flat().some(b => b.callback_data === 'CMD_GRP_PENDING'));
  assert.ok(!sentMessages.at(-1).text.includes('800,000'), 'Group board MUST NOT expose private salary');

  const editsBefore = editedMessages.length;
  context.broadcastAttendanceToTelegramGroup_(
    { emp_id: '1001', emp_name: 'Ko La Min Thar', type: 'Check Out', lat: 16.8046, lng: 96.1771 },
    'MVP', 40, 'Normal', '05:30 PM', st, settings
  );
  assert.equal(editedMessages.length, editsBefore + 1, 'Second broadcast in LIVE_EDIT mode must edit existing message in-place');

  // 3. Group inline callbacks show full Pending list (no 5-item cap) and Team readiness tags
  context.handleCallbackQuery({ id: 'cb-grp-p', data: 'CMD_GRP_PENDING', message: { chat: { id: -1003886390064, type: 'supergroup' }, message_id: 701 } });
  assert.ok(editedMessages.at(-1).text.includes('Staff Nine'), 'Pending tab must display all pending staff beyond 5');

  context.handleCallbackQuery({ id: 'cb-grp-t', data: 'CMD_GRP_TEAMS', message: { chat: { id: -1003886390064, type: 'supergroup' }, message_id: 701 } });
  const grpTeamText = editedMessages.at(-1).text;
  assert.ok(
    grpTeamText.includes('G.B.F. FIELD TEAMS ROSTER') &&
    grpTeamText.includes('<u><b>Team 1 (Alpha)</b></u>') &&
    !grpTeamText.includes('[<code>Active</code>]') &&
    grpTeamText.includes('★ <b>Ko La Min Thar</b> <i>(Lead)</i>') &&
    grpTeamText.includes('✓ Ko Myo Thant Zaw') &&
    grpTeamText.includes('◷ Staff Four') &&
    (grpTeamText.match(/<blockquote>/g) || []).length === (grpTeamText.match(/<\/blockquote>/g) || []).length
  );

  // 4. Group /checkin provides deep-link to Private Bot; Private /start checkin deep-links directly
  const sentBeforeGrpCmd = sentMessages.length;
  context.handleBotCommand_('-1003886390064', false, 'Member', '/checkin@GBF_HRMS_Bot');
  assert.equal(sentMessages.length, sentBeforeGrpCmd + 1);
  assert.ok(sentMessages.at(-1).reply_markup.inline_keyboard.flat().some(b => b.url && b.url.includes('t.me/GBF_HRMS_Bot?start=checkin')));

  context.handleBotCommand_('6062798917', true, 'Ko La Min Thar', '/start checkin');
  assert.ok(sentMessages.at(-1).text.includes('Smart Attendance') && sentMessages.at(-1).text.includes('<blockquote>'));
  assert.ok(!sentMessages.at(-1).text.includes('━━━━'), 'Unified Private Bot cards must use <blockquote> instead of ASCII lines');

  // 5. Private CMD_* callback edits message in-place with Main Menu + Refresh buttons
  const sentBeforePrivateEdit = sentMessages.length;
  const editsBeforePrivateEdit = editedMessages.length;
  context.handleCallbackQuery({ id: 'cb-priv-w', data: 'CMD_WALLET', from: { id: 6062798917, first_name: 'La' }, message: { chat: { id: 6062798917, type: 'private' }, message_id: 500 } });
  assert.equal(sentMessages.length, sentBeforePrivateEdit, 'Private callback with message_id should edit in place instead of spamming');
  assert.equal(editedMessages.length, editsBeforePrivateEdit + 1);
  assert.ok(editedMessages.at(-1).reply_markup.inline_keyboard.flat().some(b => b.callback_data === 'CMD_MAIN_MENU'));

  // 6. Multi-Approver Sync edits ALL sibling approver messages simultaneously, enforces ACL & uses verified sheet approver name
  const leaveHtml = '📅 <b>Leave Request</b>  [<code>⏳ PENDING</code>]\n<blockquote>👤 Ko Myo Thant Zaw</blockquote>';
  const kbLv = context.buildApprovalInlineKeyboard('LV_APP_2_3013', 'LV_REJ_2_3013');
  context.sendToTierApprovers('3013', 'Ko Myo Thant Zaw', 'JT', leaveHtml, kbLv);
  const firstDispatchedMsgId = nextMsgId - 1;

  // Junior requester self-approval attempt MUST be denied before modifying sheet
  context.handleCallbackQuery({ id: 'cb-lv-self', data: 'LV_APP_2_3013', from: { id: 777000111, first_name: 'Self' }, message: { chat: { id: 777000111, type: 'private' }, message_id: 9999 } });
  assert.equal(lvRows[1][9], 'Pending', 'Junior self-approval must be blocked by ACL');

  const editsBeforeSync = editedMessages.length;
  context.handleCallbackQuery({ id: 'cb-lv-app', data: 'LV_APP_2_3013', from: { id: 6062798917, first_name: 'SpoofedBoss' }, message: { chat: { id: 6062798917, type: 'private' }, message_id: firstDispatchedMsgId } });
  const syncedCount = editedMessages.length - editsBeforeSync;
  assert.equal(syncedCount, 2, 'Expected BOTH TM and HR Watch sibling approver messages to be synced and cleared');
  assert.ok(editedMessages.at(-1).text.includes('<b>Leave Request</b>') && editedMessages.at(-1).text.includes('APPROVED ✅') && editedMessages.at(-1).text.includes('Ko La Min Thar (#1001)'));
  assert.ok(!editedMessages.at(-1).text.includes('SpoofedBoss'));
  assert.deepEqual(editedMessages.at(-1).reply_markup, { inline_keyboard: [] });

  // 7. Scheduled Morning & Evening Group Digests post with thread_id, Executive HTML & skip Sunday even when GAS passes trigger event object
  const am = context.runMorningAttendanceDigest(true);
  assert.equal(am.ok, true);
  assert.ok(sentMessages.at(-1).text.includes('G.B.F. MORNING ROLL-CALL (09:20 AM)') && sentMessages.at(-1).message_thread_id === 42);
  const pm = context.runEveningAttendanceDigest(true);
  assert.equal(pm.ok, true);
  assert.ok(sentMessages.at(-1).text.includes('G.B.F. END-OF-DAY SUMMARY (06:15 PM)') && sentMessages.at(-1).message_thread_id === 42);

  // Simulate Sunday (u === '7') with Apps Script trigger event object `{ year: 2026 }` — MUST skip!
  const origFmt = context.Utilities.formatDate;
  context.Utilities.formatDate = (d, tz, fmt) => (fmt === 'u' ? '7' : origFmt(d, tz, fmt));
  assert.equal(context.runMorningAttendanceDigest({ year: 2026, month: 11 }).skipped, 'sunday');
  assert.equal(context.runEveningAttendanceDigest({ year: 2026, month: 11 }).skipped, 'sunday');
  context.Utilities.formatDate = origFmt;

  // 8. Hardening checks (Auth gate, __GROUP_VIEWER__, initApproverSettings SSOT, 4096-char budget, stale click non-clobbering)
  const viewerState = context.getFullSystemState('__GROUP_VIEWER__', 'GroupViewer', null, '2026-11');
  assert.equal(viewerState.user.role, 'Viewer');
  assert.equal(viewerState.user.base_salary, 0);

  context.initApproverSettings();
  const modeSettingRow = settingRows.find(r => r[0] === 'GROUP_ATTENDANCE_MODE');
  assert.equal(modeSettingRow && modeSettingRow[1], 'LIVE_EDIT', 'initApproverSettings must canonicalize LIVE_EDIT from mergeSystemSettings_');

  const sentBeforeUnauth = sentMessages.length;
  context.handleBotCommand_('-1009999999', false, 'Outsider', '/board');
  assert.equal(sentMessages.length, sentBeforeUnauth + 1);
  assert.ok(!sentMessages.at(-1).text.includes('Staff Nine'), 'Unauthorized group /board must not expose employee names');

  context.handleBotCommand_('999999', true, 'UnlinkedUser', '/board');
  assert.ok(!sentMessages.at(-1).text.includes('Staff Nine'), 'Unlinked DM /board must not expose employee names');

  const editsBeforeUnauthCb = editedMessages.length;
  context.handleCallbackQuery({ id: 'cb-unauth-grp', data: 'CMD_GRP_BOARD', message: { chat: { id: -1009999999, type: 'supergroup' }, message_id: 888 } });
  assert.equal(editedMessages.length, editsBeforeUnauthCb, 'Unauthorized group CMD_GRP_BOARD callback must be rejected');

  // Pending card with 250 staff must stay <= 4096 chars with balanced <blockquote> tags
  const massiveState = JSON.parse(JSON.stringify(st));
  massiveState.system.today_pending_list = Array.from({ length: 250 }, (_, idx) => ({ id: String(4000 + idx), name: `Technician Long Name Number ${idx + 1}` }));
  const massiveCard = context.buildGroupBoardCard_('pending', massiveState, settings, null);
  assert.ok(massiveCard.text.length <= 4096, `Expected <= 4096 chars, got ${massiveCard.text.length}`);
  assert.equal((massiveCard.text.match(/<blockquote>/g) || []).length, (massiveCard.text.match(/<\/blockquote>/g) || []).length, 'Balanced blockquotes required');

  // Durable Properties backup sync when cache expires + stale click must NOT overwrite sibling card
  lvRows.push(['LV-10', '3013', 'Ko Myo Thant Zaw', 'Casual', '25.11.2026', '25.11.2026', '1', 'Errand', 'Standard_Day', 'Pending']);
  const kbLv10 = context.buildApprovalInlineKeyboard('LV_APP_3_3013', 'LV_REJ_3_3013');
  context.sendToTierApprovers('3013', 'Ko Myo Thant Zaw', 'JT', '📅 <b>Leave 10</b>  [<code>⏳ PENDING</code>]\n<blockquote>👤 Ko Myo</blockquote>', kbLv10);
  const firstMsgLv10 = nextMsgId - 1;
  const secondMsgLv10 = nextMsgId;
  // Simulate cache expiry before click, leaving only ScriptProperties PENDING_APPROVAL_TARGETS
  delete cacheStore['APPROVAL_TARGETS_LV_3'];
  delete cacheStore['APPROVAL_HTML_LV_3'];
  const editsBeforeDurable = editedMessages.length;
  context.handleCallbackQuery({ id: 'cb-lv10-app', data: 'LV_APP_3_3013', from: { id: 6062798917, first_name: 'PrimaryBoss' }, message: { chat: { id: 6062798917, type: 'private' }, message_id: firstMsgLv10 } });
  assert.equal(editedMessages.length - editsBeforeDurable, 2, 'Durable ScriptProperties fallback must sync both sibling approver messages');
  assert.ok(editedMessages.at(-1).text.includes('Ko La Min Thar (#1001)') && editedMessages.at(-1).text.includes('<blockquote>'), 'Fallback sheet card rebuild must keep HTML blockquote');

  const editsBeforeStale = editedMessages.length;
  context.handleCallbackQuery({ id: 'cb-lv10-stale', data: 'LV_REJ_3_3013', from: { id: 888000222, first_name: 'SecondApprover' }, message: { chat: { id: 888000222, type: 'private' }, message_id: secondMsgLv10 } });
  assert.equal(editedMessages.length - editsBeforeStale, 1, 'Stale second click must edit ONLY the clicked stale message without clobbering sibling copy');
  assert.equal(editedMessages.at(-1).chat_id, '888000222');

  // 9. v9.5.2 Chronological creation-time Team sorting & created_time formatting from TEAM-<epoch_ms>
  const lateEpoch = Date.UTC(2026, 10, 24, 2, 20, 0);   // 08:50 AM Yangon
  const earlyEpoch = Date.UTC(2026, 10, 24, 1, 55, 0);  // 08:25 AM Yangon
  teamRows.push([`TEAM-${lateEpoch}`, '2026-11-24', 'Alpha Late Squad', 'Proj-L', 'Staff Five (JT), Staff Six (JT)']);
  teamRows.push([`TEAM-${earlyEpoch}`, '2026-11-24', 'Zulu Early Squad', 'Proj-E', 'Staff Seven (JT), Staff Eight (JT), Staff Nine (JT)']);
  teamRows.push([`TEAM-1`, '2026-11-24', 'Legacy Undated Squad', 'Proj-X', 'Staff Ten (JT)']);
  const sortedState = context.getFullSystemState('1001', 'Ko La Min Thar', null, '2026-11', true);
  const nov24Teams = sortedState.month_daily_snapshots['2026-11-24'].teams;
  const earlyIdx = nov24Teams.findIndex(t => t.name === 'Zulu Early Squad');
  const lateIdx = nov24Teams.findIndex(t => t.name === 'Alpha Late Squad');
  const legacyIdx = nov24Teams.findIndex(t => t.name === 'Legacy Undated Squad');
  assert.ok(earlyIdx >= 0 && lateIdx > earlyIdx && legacyIdx > lateIdx, 'Teams must sort chronologically by TEAM-<epoch_ms> with legacy IDs after timestamped squads');
  assert.equal(nov24Teams[earlyIdx].created_time, '08:25 AM');
  assert.equal(nov24Teams[lateIdx].created_time, '08:50 AM');

  const tgTeamsCard = context.buildConsolidatedTeamsGroupMessage_(sheets.Daily_Teams, '2026-11-24', '', '', [], sortedState);
  assert.ok(
    tgTeamsCard.indexOf('Zulu Early Squad') < tgTeamsCard.indexOf('Alpha Late Squad') &&
    tgTeamsCard.includes('08:25 AM') &&
    tgTeamsCard.includes('08:50 AM') &&
    (tgTeamsCard.match(/<blockquote>/g) || []).length === (tgTeamsCard.match(/<\/blockquote>/g) || []).length
  );

  // 10. v9.6.3 Zero-Clutter Group Anti-Spam: auto-delete private commands in Group, DM-first silent reply, single-slot fallback
  const delBefore = deletedMessages.length;
  const sentBeforeDm = sentMessages.length;
  context.handleBotCommand_('-1003886390064', false, 'La Min', '/start', { message_id: 901, from_user_id: '6062798917' });
  assert.ok(deletedMessages.some(d => Number(d.message_id) === 901), 'Group /start command must be auto-deleted');
  assert.equal(sentMessages.length, sentBeforeDm + 1);
  assert.equal(String(sentMessages.at(-1).chat_id), '6062798917', 'Reachable user /start in Group must reply silently in Private DM with zero Group clutter');

  // Brand-new user whose DM returns 403 -> deletes /start and replaces ONE single-slot group notice on repeat
  context.handleBotCommand_('-1003886390064', false, 'Marco', '/start', { message_id: 902, from_user_id: '403000403' });
  const firstNoticeId = nextMsgId;
  context.handleBotCommand_('-1003886390064', false, 'Wai Lin', '/link 3016', { message_id: 903, from_user_id: '403000403' });
  assert.ok(deletedMessages.some(d => Number(d.message_id) === 902), 'First /start must be deleted');
  assert.ok(deletedMessages.some(d => Number(d.message_id) === 903), 'Public /link PIN in Group must be immediately deleted');
  assert.ok(deletedMessages.some(d => Number(d.message_id) === firstNoticeId), 'Second group redirect notice must delete previous notice (single-slot anti-clutter)');
  assert.ok(deletedMessages.length >= delBefore + 4);
  assert.equal(context.resolveBurmeseBotShortcut_('ရုံးတက်'), '/checkin');
  assert.equal(context.resolveBurmeseBotShortcut_('📍 ယနေ့ရုံးတက်'), '/checkin');
  assert.equal(context.resolveBurmeseBotShortcut_('🏆 အမှတ် & ဆုကြေး'), '/mykpi');
  assert.equal(context.resolveBurmeseBotShortcut_('💳 လစာကြိုထုတ်ခွင့်'), '/wallet');
  assert.equal(context.resolveBurmeseBotShortcut_('🧾 ယခုလ လစာစလစ်'), '/payslip');
  assert.equal(context.resolveBurmeseBotShortcut_('🤖 HR-AI ကို မေးရန်'), '/askai');
  assert.equal(context.resolveBurmeseBotShortcut_('🏠 ပင်မစာမျက်နှာ'), '/start');
  assert.equal(context.resolveBurmeseBotShortcut_('လစာ'), '/payslip');
  assert.equal(context.resolveBurmeseBotShortcut_('ဆုကြေး'), '/mykpi');
  assert.equal(context.resolveBurmeseBotShortcut_('ကြိုငွေ'), '/wallet');
  assert.equal(context.resolveBurmeseBotShortcut_('ဒီနေ့ ခွင့်တိုင်ချင်လို့ ဘယ်လိုလုပ်ရမလဲ'), null);
  const delBeforeOther = deletedMessages.length;
  const sentBeforeOther = sentMessages.length;
  assert.equal(context.handleBotCommand_('-1003886390064', false, 'User', '/start@OtherBot', { message_id: 909, from_user_id: '6062798917' }), false);
  assert.equal(deletedMessages.length, delBeforeOther, 'Must NEVER delete commands addressed to another bot');
  assert.equal(sentMessages.length, sentBeforeOther, 'Must NEVER reply to commands addressed to another bot');

  // 11. v9.6.6 6x Morning Check-In Reminders (07:00–09:30) + 08:55–09:00 MVP Assistant Check-In (1001)
  // Tuesday 2026-11-24 07:05 AM Yangon = 2026-11-24T00:35:00Z
  const mon0705 = new Date('2026-11-24T00:35:00Z');
  const sentBeforeRem = sentMessages.length;
  const rem1 = context.runMorningCheckInReminders(false, mon0705);
  assert.equal(rem1.ok, true);
  assert.equal(rem1.slot, 1);
  // Emp 1001 already checked in, 3013 has Approved Leave (from step 6 above) -> ONLY bound pending staff 1003 reminded!
  assert.equal(rem1.sent, 1, 'Expected reminder ONLY to bound pending staff (1003), skipping checked-in 1001 and Approved-Leave 3013');
  assert.equal(sentMessages.length, sentBeforeRem + 1);
  assert.equal(String(sentMessages.at(-1).chat_id), '888000222');
  // Same 30-min slot must deduplicate cleanly
  assert.equal(context.runMorningCheckInReminders(false, new Date('2026-11-24T00:50:00Z')).skipped, 'already_sent_slot');
  // Next 30-min slot (07:35 AM Yangon = 01:05Z) sends slot #2
  const rem2 = context.runMorningCheckInReminders(false, new Date('2026-11-24T01:05:00Z'));
  assert.equal(rem2.ok, true);
  assert.equal(rem2.slot, 2);
  // Outside window (10:05 AM Yangon = 03:35Z) skips
  assert.equal(context.runMorningCheckInReminders(false, new Date('2026-11-24T03:35:00Z')).skipped, 'outside_window');
  // Sunday 2026-11-29 07:05 AM Yangon skips
  assert.equal(context.runMorningCheckInReminders(false, new Date('2026-11-29T00:35:00Z')).skipped, 'sunday');

  // Assistant Check-In at 08:56 AM Yangon (02:26Z) skips 1001 if already checked in; when attRows cleared, records MVP 0m for 1001 once
  const tue0856 = new Date('2026-11-24T02:26:00Z');
  const assistAlready = context.runAssistantCheckInCheck(false, tue0856);
  assert.equal(assistAlready.ok, true);
  assert.equal(assistAlready.checkedInIds.length, 0, 'Must NOT duplicate check-in when 1001 already checked in');

  // Remove 1001's attendance row and verify Assistant Check-In records MVP + HQ 0m once and deduplicates on 2nd call
  attRows.splice(1, 1);
  const assistNew = context.runAssistantCheckInCheck(false, tue0856);
  assert.equal(assistNew.ok, true);
  assert.equal(assistNew.checkedInIds.length, 1);
  assert.equal(assistNew.checkedInIds[0], '1001');
  assert.equal(attRows.at(-1)[2], '1001');
  assert.equal(attRows.at(-1)[9], 'MVP');
  assert.equal(attRows.at(-1)[7], '0');
  const assistDup = context.runAssistantCheckInCheck(false, tue0856);
  assert.equal(assistDup.checkedInIds.length, 0, 'Idempotency must prevent duplicate Assistant Check-In');
  // Sunday Assistant Check-In MUST skip
  assert.equal(context.runAssistantCheckInCheck(false, new Date('2026-11-29T02:26:00Z')).skipped, 'sunday');
});

test('Test 10: Security Session Hardening (Mon–Sat TTL, Zero-Trust doGet/API, PIN Lockout, Anonymous Voice & Pre-Auth Roster)', () => {
  const filesToLoad = ['Config.gs', 'Database.gs', 'TelegramIdentity.gs', 'PayrollEngine.gs', 'TelegramBot.gs', 'GeminiAI.gs', 'Code.gs'];
  const auditLogs = [];
  const empRows = [
    ['Telegram_Chat_ID', 'Official_Emp_ID', 'Employee_Name', 'Role', 'Phone', 'Joined', 'Base', 'Status', 'PIN', 'Strike', 'Department'],
    ['6062798917', '1001', 'Ko La Min Thar', 'CEO / TM', '09111', '2024-01-01', 800000, 'Active', '1001', 0, 'Management'],
    ['777000111', '3013', 'Ko Myo Thant Zaw', 'JT', '09333', '2025-03-01', 400000, 'Active', '3013', 0, 'Field Operations']
  ];
  const voiceRows = [['Ticket_ID', 'Timestamp', 'Emp_ID', 'Emp_Name', 'Category', 'Message', 'Sentiment', 'Reply', 'Status']];
  const settingRows = [
    ['Setting_Key', 'Setting_Value', 'Description'],
    ['APPROVER_TM_EMP_IDS', '1001', 'TM'],
    ['REWARD_MVP_PER_DAY', '1000', 'MVP']
  ];

  function makeSheet(rowsRef) {
    return {
      getLastRow: () => rowsRef.length,
      getLastColumn: () => rowsRef[0].length,
      appendRow: r => rowsRef.push(r),
      getDataRange: () => ({ getValues: () => rowsRef, getDisplayValues: () => rowsRef.map(r => r.map(String)) }),
      getRange: (r, c, nr, nc) => {
        const rr = nr || 1, cc = nc || 1;
        return {
          getValue: () => (rowsRef[r - 1] ? rowsRef[r - 1][c - 1] : ''),
          setValue: v => { while (rowsRef.length < r) rowsRef.push([]); rowsRef[r - 1][c - 1] = v; },
          getValues: () => rowsRef.slice(r - 1, r - 1 + rr).map(row => row.slice(c - 1, c - 1 + cc)),
          getDisplayValues: () => rowsRef.slice(r - 1, r - 1 + rr).map(row => row.slice(c - 1, c - 1 + cc).map(v => String(v ?? ''))),
          setValues: vals => vals.forEach((rv, ri) => { while (rowsRef.length < r + ri) rowsRef.push([]); rv.forEach((v, ci) => { rowsRef[r - 1 + ri][c - 1 + ci] = v; }); }),
          setNumberFormat: () => {}
        };
      }
    };
  }

  const sheets = {
    HR_Employees: makeSheet(empRows),
    System_Settings: makeSheet(settingRows),
    Daily_Attendance: makeSheet([['Att_ID', 'Date', 'Emp_ID', 'In', 'GPS', 'Out', 'OutGPS', 'Dist', 'Loc', 'KPI', 'Name']]),
    Daily_Teams: makeSheet([['Team_ID', 'Date', 'Team_Name', 'Project', 'Members']]),
    Leave_Management: makeSheet([['Leave_ID', 'Emp_ID', 'Name', 'Type', 'Start', 'End', 'Days', 'Reason', 'Pattern', 'Status']]),
    Advance_Salary: makeSheet([['Req_ID', 'Emp_ID', 'Name', 'Amount', 'Date', 'Reason', 'Status', 'AI']]),
    HR_Voice_Feedback: makeSheet(voiceRows),
    Payroll_Prep_Ledger: makeSheet([['Pay_ID', 'Month', 'Emp_ID', 'Name', 'Role', 'Base', 'AttBonus', 'MvpStreak', 'RankBonus', 'InstBonus', 'AdvDed', 'AbsDed', 'LatePen', 'Net', 'Status']]),
    System_Audit_Logs: makeSheet([['Timestamp', 'Action', 'Emp_ID', 'Name', 'Details']])
  };

  const propStore = { BOT_TOKEN: '', TG_LINK_SECRET: 'link-secret-test', WEB_SESSION_SECRET: 'web-secret-test', WEB_APP_URL: 'https://example.test/exec' };
  const cacheStore = {};

  const context = vm.createContext({
    console, Date, Math, Number, String, Array, Object, Set, JSON, encodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    Utilities: {
      getUuid: () => 'uuid-10',
      formatDate: () => '2026-11-26',
      computeHmacSha256Signature: (m, s) => [...crypto.createHmac('sha256', s).update(m).digest()],
      base64EncodeWebSafe: b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => propStore[k] || null,
        setProperty: (k, v) => { propStore[k] = v; }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => (Object.prototype.hasOwnProperty.call(cacheStore, k) ? cacheStore[k] : null),
        put: (k, v) => { cacheStore[k] = String(v); },
        remove: k => { delete cacheStore[k]; }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null }), flush: () => {} },
    HtmlService: {
      createHtmlOutput: html => ({
        _html: String(html),
        _title: '',
        setTitle(t) { this._title = t; return this; },
        addMetaTag() { return this; },
        getContent() { return this._html; }
      })
    },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{}' }) },
    Logger: { log: () => {} }
  });

  for (const f of filesToLoad) vm.runInContext(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'), context);
  context.logToAudit = (action, empId, empName, details) => auditLogs.push({ action, empId, empName, details });

  // 1. Session token issue / verify, tamper & expiry rejection
  const validTok = context.issueSessionToken_('3013', 'JT', '777000111', 3600);
  const verOk = context.verifySessionToken_(validTok);
  assert.equal(verOk.valid, true);
  assert.equal(verOk.sub, '3013');
  const [pPart, sPart] = validTok.split('.');
  assert.equal(context.verifySessionToken_(`${pPart}.${sPart.slice(0, -2)}AA`).valid, false);
  const expiredTok = context.issueSessionToken_('3013', 'JT', '777000111', -10);
  assert.equal(context.verifySessionToken_(expiredTok).reason, 'EXPIRED');

  // 2. Monday-to-Saturday workweek TTL checks (Asia/Yangon GMT+6:30)
  // Mon 2026-11-23 08:00 YGN -> UTC 2026-11-23 01:30 -> expires Sat 2026-11-28 23:59:59 YGN
  const monYgn = new Date(Date.UTC(2026, 10, 23, 8, 0, 0) - 390 * 60000);
  const monTtl = context.computeWorkweekSessionTtlSec_(monYgn);
  assert.equal(monTtl, 5 * 86400 + 15 * 3600 + 59 * 60 + 59);
  // Late Sat 2026-11-28 18:00 YGN -> enforces 12-hour (43,200s) floor
  const satLateYgn = new Date(Date.UTC(2026, 10, 28, 18, 0, 0) - 390 * 60000);
  assert.equal(context.computeWorkweekSessionTtlSec_(satLateYgn), 43200);
  // Sun 2026-11-29 10:00 YGN -> expires next Sat 2026-12-05 23:59:59 YGN
  const sunYgn = new Date(Date.UTC(2026, 10, 29, 10, 0, 0) - 390 * 60000);
  assert.equal(context.computeWorkweekSessionTtlSec_(sunYgn), 6 * 86400 + 13 * 3600 + 59 * 60 + 59);

  // 3. Pre-auth getInitialData returns empty employees array
  const initUnauth = context.getInitialData('', '2026-11');
  assert.equal(initUnauth.success, true);
  assert.equal(Array.isArray(initUnauth.employees) && initUnauth.employees.length === 0, true);
  assert.equal(initUnauth.sso_matched, false);

  // 4. doGet?action=get_payslip_html rejects forged emp_id without valid sess_tok, and binds to token actor
  const noTokSlip = context.doGet({ parameter: { action: 'get_payslip_html', emp_id: '1001', month: '2026-11' } });
  assert.ok(noTokSlip.getContent().includes('401 Unauthorized'));
  assert.ok(!noTokSlip.getContent().includes('800,000'));

  const validSlip = context.doGet({ parameter: { action: 'get_payslip_html', emp_id: '1001', sess_tok: validTok, month: '2026-11' } });
  assert.ok(validSlip.getContent().includes('Ko Myo Thant Zaw') && validSlip.getContent().includes('400,000'));
  assert.ok(!validSlip.getContent().includes('Ko La Min Thar') && !validSlip.getContent().includes('800,000'));

  // 5. Client emp_id spoofing & missing/expired token in dispatchApiAction_
  const missingAtt = context.dispatchApiAction_({ action: 'attendance', emp_id: '1001', type: 'Check In' });
  assert.equal(missingAtt.success, false);
  assert.equal(missingAtt.auth_required, true);

  const spoofAdmin = context.dispatchApiAction_({
    action: 'update_reward_settings',
    emp_id: '1001',
    session_token: validTok,
    reward_config: { mvp_per_day: 9999 }
  });
  assert.equal(spoofAdmin.success, false);
  assert.ok(spoofAdmin.message.includes('⛔ ခွင့်ပြုချက်မရှိပါ'));

  // 6. Anonymous voice accepts valid session_token but records ANONYMOUS without leaking empId
  context.analyzeVoiceFeedbackWithGemini = () => ({ sentiment: '🟢 Constructive', reply: 'Thanks' });
  const anonVoiceRes = context.dispatchApiAction_({
    action: 'submit_voice',
    session_token: validTok,
    category: 'Workplace',
    message: 'Need helmet',
    is_anonymous: true,
    idempotencyKey: 'idemp-anon-1'
  });
  assert.equal(anonVoiceRes.success, true);
  assert.equal(voiceRows[1][2], 'ANONYMOUS');
  assert.ok(voiceRows[1][3].includes('Anonymous') && !voiceRows[1][3].includes('Ko Myo Thant Zaw'));

  // 7. PIN brute-force lockout (8 failures block guesses, but verified Telegram SSO still works!)
  for (let i = 0; i < 8; i++) {
    const failRes = context.dispatchApiAction_({ action: 'login_sync', pin: '9999', client_nonce: 'attacker-cli', selected_month: '2026-11' });
    assert.equal(failRes.success, false);
  }
  const lockedRes = context.dispatchApiAction_({ action: 'login_sync', pin: '1001', client_nonce: 'attacker-cli', selected_month: '2026-11' });
  assert.equal(lockedRes.success, false);
  assert.equal(lockedRes.rate_limited, true);
  assert.ok(auditLogs.some(a => a.action === 'LOGIN_BRUTE_GUARD'));

  // Verified signed Telegram SSO bypasses client_nonce PIN lockout cleanly and issues session_token
  const ssoSig = context.signTelegramChatId_('6062798917');
  const ssoRes = context.dispatchApiAction_({ action: 'login_sync', chat_id: '6062798917', chat_sig: ssoSig, selected_month: '2026-11' });
  assert.equal(ssoRes.success, true);
  assert.ok(ssoRes.session_token && context.verifySessionToken_(ssoRes.session_token).sub === '1001');

  // 8. Reserved __GROUP_VIEWER__ sentinel MUST NOT bypass login_sync authentication
  const gvBypass1 = context.dispatchApiAction_({ action: 'login_sync', pin: '__GROUP_VIEWER__', selected_month: '2026-11' });
  assert.equal(gvBypass1.success, false);
  assert.equal(gvBypass1.data, undefined);
  const gvBypass2 = context.dispatchApiAction_({ action: 'login_sync', emp_id: '__GROUP_VIEWER__', selected_month: '2026-11' });
  assert.equal(gvBypass2.success, false);
  assert.equal(gvBypass2.data, undefined);

  // 9. Rotating client_nonce PIN spray still triggers global web rate limit
  for (let i = 0; i < 24; i++) {
    context.dispatchApiAction_({ action: 'login_sync', pin: String(5000 + i), client_nonce: `rot-${i}`, selected_month: '2026-11' });
  }
  const sprayLocked = context.dispatchApiAction_({ action: 'login_sync', pin: '1001', client_nonce: 'fresh-nonce', selected_month: '2026-11' });
  assert.equal(sprayLocked.success, false);
  assert.equal(sprayLocked.rate_limited, true);
});

test('Test 11: v9.6.7 Duplicate Team Collision Guard & 6:00 PM Evening Check-Out Reminder', () => {
  const filesToLoad = ['Config.gs', 'Database.gs', 'PayrollEngine.gs', 'TelegramIdentity.gs', 'TelegramBot.gs', 'Code.gs'];
  const empRows = [
    ['Telegram_Chat_ID', 'Official_Emp_ID', 'Employee_Name', 'Role', 'Phone', 'Joined_Date', 'Base_Salary', 'Status'],
    ['6062798917', '1001', 'Ko La Min Thar', 'TM', '', '', 800000, 'Active'],
    ['222000111', '1002', 'Ko Myint Thein Zaw', 'TL', '', '', 500000, 'Active'],
    ['333000111', '2006', 'Ko Myo', 'TL', '', '', 500000, 'Active'],
    ['8631209352', '8888', 'AI-TL', 'TM', '', '', 1000000, 'Inactive']
  ];
  const teamRows = [
    ['Team_ID', 'Date', 'Team_Name', 'Project', 'Members', 'Members_JSON'],
    ['TEAM-1796095931980', '2026-12-01', 'Team 1 (Alpha)', 'YTP', 'Ko Myint Thein Zaw (Leader), Ko Tin Tun Aung (JT)', JSON.stringify([{ name: 'Ko Myint Thein Zaw', role: 'Leader' }, { name: 'Ko Tin Tun Aung', role: 'JT' }])]
  ];
  const settingsRows = [
    ['Key', 'Value', 'Description'],
    ['EVENING_CHECKOUT_REMINDER_ENABLED', 'YES', ''],
    ['MORNING_REMINDER_ENABLED', 'YES', '']
  ];
  const auditRows = [['Timestamp', 'Action', 'Emp_ID', 'Emp_Name', 'Details', 'Idemp']];
  const makeSheet = (rows) => ({
    getLastRow: () => rows.length,
    getLastColumn: () => rows[0].length,
    getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }),
    getRange: (r, c, nr, nc) => ({
      getValues: () => rows.slice(r - 1, r - 1 + (nr || 1)).map(row => row.slice(c - 1, c - 1 + (nc || 1))),
      getDisplayValues: () => rows.slice(r - 1, r - 1 + (nr || 1)).map(row => row.slice(c - 1, c - 1 + (nc || 1)).map(v => String(v === undefined || v === null ? '' : v))),
      setValue: (v) => { rows[r - 1][c - 1] = v; },
      setValues: (vals) => vals.forEach((vRow, idx) => { rows[r - 1 + idx] = vRow; })
    }),
    appendRow: (r) => { rows.push(r); }
  });
  const sheets = {
    HR_Employees: makeSheet(empRows),
    Daily_Teams: makeSheet(teamRows),
    System_Settings: makeSheet(settingsRows),
    System_Audit_Logs: makeSheet(auditRows)
  };
  const propStore = { BOT_TOKEN: 'TEST-TOKEN-11', TG_LINK_SECRET: 'sec-11', WEB_APP_URL: 'https://example.test/exec' };
  const cacheStore = {};
  const sentMessages = [];

  const context = vm.createContext({
    console, Date, Math, Number, String, Array, Object, Set, JSON, encodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    Utilities: {
      getUuid: () => 'uuid-11',
      formatDate: (d, _tz, fmt) => {
        const ygn = new Date(d.getTime() + 390 * 60000);
        const yyyy = ygn.getUTCFullYear();
        const mo = String(ygn.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(ygn.getUTCDate()).padStart(2, '0');
        if (fmt === 'yyyy-MM-dd') return `${yyyy}-${mo}-${dd}`;
        return '06:00 PM';
      },
      computeHmacSha256Signature: (m, s) => [...crypto.createHmac('sha256', s).update(m).digest()],
      base64EncodeWebSafe: b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => propStore[k] || null,
        setProperty: (k, v) => { propStore[k] = v; }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => (Object.prototype.hasOwnProperty.call(cacheStore, k) ? cacheStore[k] : null),
        put: (k, v) => { cacheStore[k] = String(v); },
        remove: k => { delete cacheStore[k]; }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null }), flush: () => {} },
    UrlFetchApp: {
      fetch: (_url, opts) => {
        const payload = opts && opts.payload ? JSON.parse(opts.payload) : {};
        sentMessages.push(payload);
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, result: { message_id: sentMessages.length } }) };
      }
    },
    Logger: { log: () => {} }
  });

  for (const f of filesToLoad) vm.runInContext(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'), context);

  // Stub state for Evening Check-Out tests (1001 & 2006 still checked in, 1002 already checked out, 8888 inactive)
  context.getFullSystemState = () => ({
    system: {
      today_checked_in_list: [
        { id: '1001', name: 'Ko La Min Thar', time: '08:50 AM', out_time: '' },
        { id: '1002', name: 'Ko Myint Thein Zaw', time: '08:39 AM', out_time: '05:45 PM' },
        { id: '2006', name: 'Ko Myo', time: '08:44 AM', out_time: '' },
        { id: '8888', name: 'AI-TL', time: '08:00 AM', out_time: '' }
      ]
    }
  });
  context.notifyPerformerAndMembersTeam_ = () => {};
  context.buildConsolidatedTeamsGroupMessage_ = () => 'TEAM_ROSTER';
  context.upsertGroupBoardMessage_ = () => {};

  // A. Evening Check-Out Reminder gates
  const sunEvening = new Date(Date.UTC(2026, 10, 29, 18, 2, 0) - 390 * 60000); // Sun 2026-11-29 18:02 YGN
  assert.equal(context.runEveningCheckOutReminders(false, sunEvening).skipped, 'sunday');

  const tueAfternoon = new Date(Date.UTC(2026, 11, 1, 14, 0, 0) - 390 * 60000); // Tue 2026-12-01 14:00 YGN
  assert.equal(context.runEveningCheckOutReminders(false, tueAfternoon).skipped, 'outside_window');
  assert.equal(context.runMorningReminderAndAssistTick(tueAfternoon).skipped, 'outside_window');

  // Fires cleanly via 5-min dispatcher at Tue 2026-12-01 18:02 YGN
  const tueEvening = new Date(Date.UTC(2026, 11, 1, 18, 2, 0) - 390 * 60000);
  const tickRes = context.runMorningReminderAndAssistTick(tueEvening);
  assert.equal(tickRes.ok, true);
  assert.equal(tickRes.eveningCheckout.ok, true);
  assert.equal(tickRes.eveningCheckout.pendingOut, 3);
  assert.equal(tickRes.eveningCheckout.sent, 2, 'Should send ONLY to active bound pending-checkout staff (1001, 2006), skipping checked-out 1002 and inactive 8888');
  assert.deepEqual(Array.from(sentMessages.map(m => String(m.chat_id))), ['6062798917', '333000111']);
  assert.ok(sentMessages[0].text.includes('Check-Out') && sentMessages[0].text.includes('08:50 AM'));

  // Idempotency: second tick at 18:07 YGN must NOT re-send
  const tueEvening2 = new Date(Date.UTC(2026, 11, 1, 18, 7, 0) - 390 * 60000);
  const tickRes2 = context.runMorningReminderAndAssistTick(tueEvening2);
  assert.equal(tickRes2.eveningCheckout.skipped, 'already_sent');
  assert.equal(sentMessages.length, 2);

  // B. Cross-leader Duplicate Team Guard in processWebAppTeam
  context.Utilities.formatDate = () => '2026-12-01';
  const dupTeamRes = context.processWebAppTeam({
    emp_id: '2006',
    emp_name: 'Ko Myo',
    team_name: 'Team 1 (Alpha)',
    project: 'YTP',
    members: [{ name: 'Ko Myo', role: 'Leader' }],
    idempotencyKey: 'idemp-team-dup'
  });
  assert.equal(dupTeamRes.success, false);
  assert.equal(dupTeamRes.duplicate_team, true);
  assert.equal(dupTeamRes.existing_leader, 'Ko Myint Thein Zaw');
  assert.equal(teamRows.length, 2, 'Blocked duplicate must NOT append a colliding row');

  // Different unused Team 2 (Beta) succeeds cleanly
  const okTeam2Res = context.processWebAppTeam({
    emp_id: '2006',
    emp_name: 'Ko Myo',
    team_name: 'Team 2 (Beta)',
    project: 'YTP',
    members: [{ name: 'Ko Myo', role: 'Leader' }],
    idempotencyKey: 'idemp-team-ok2'
  });
  assert.equal(okTeam2Res.success, true);
  assert.equal(teamRows.length, 3);

  // Same leader updating their own Team 1 (Alpha) is still allowed
  const ownUpdateRes = context.processWebAppTeam({
    emp_id: '1002',
    emp_name: 'Ko Myint Thein Zaw',
    team_name: 'Team 1 (Alpha)',
    project: 'MPT',
    members: [{ name: 'Ko Myint Thein Zaw', role: 'Leader' }],
    idempotencyKey: 'idemp-team-own'
  });
  assert.equal(ownUpdateRes.success, true);
  assert.equal(teamRows.length, 4);

  // C. Index.html Team Form guard wiring check
  const html = fs.readFileSync(path.join(SRC_DIR, 'Index.html'), 'utf8');
  assert.ok(html.includes('syncTeamFormGuard') && html.includes('tm-duplicate-warning') && html.includes('Team 4 (Delta)'));
});
