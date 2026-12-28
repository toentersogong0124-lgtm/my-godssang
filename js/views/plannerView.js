(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const HOUR_PX = 44;
  const MON_TO_SUN = ['월', '화', '수', '목', '금', '토', '일'];

  let activeSubTab = 'daily'; // 'monthly' | 'weekly' | 'daily'
  let dailyDateKey = null;
  let weeklyStartKey = null;
  let monthlyYear = null;
  let monthlyMonth = null;
  let selectedCalendarKey = null;

  // Pro AI Study Plan evaluation cache & loading state
  const aiEvalCache = new Map(); // key: 'daily:YYYY-MM-DD' | 'weekly:YYYY-MM-DD'
  let aiEvalLoadingKey = null;

  function renderAiPlanEvaluationCard(evalKey, scope) {
    const Store = window.ExamLog.Store;
    const { escapeHtml } = window.ExamLog.DateUtils;
    const isPro = Store.isPro();
    const isLoading = aiEvalLoadingKey === evalKey;
    const cached = aiEvalCache.get(evalKey);

    if (!isPro) {
      return `
        <div class="pro-lock-box" style="margin-bottom:14px;">
          <div>
            <div style="font-weight:700; font-size:13.5px; color:var(--text-primary);">🔒 AI 공부계획 실시간 평가 &amp; 추천 계획 바로 추가</div>
            <div style="font-size:12px; color:var(--text-secondary); margin-top:2px;">
              연간/평생 패스에서 AI가 내 ${scope === 'weekly' ? '주간' : '일간'} 공부계획·달성률·시간표·과목 밸런스를 평가하고 보완 계획을 체크리스트에 바로 추가해 줍니다.
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-ai-eval-locked="1">유료 혜택 보기</button>
        </div>
      `;
    }

    return `
      <section class="card ai-eval-card" style="margin-bottom:14px;">
        <div class="planner-card-head" style="flex-wrap:wrap; gap:10px;">
          <div>
            <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
              <span class="badge badge-indigo">✦ AI 학습 코치</span>
              <h2 class="planner-card-title">${scope === 'weekly' ? '주간' : '일간'} 공부계획 AI 평가</h2>
              ${cached && cached.mode === 'ai' ? '<span class="badge badge-emerald">Gemini AI 실시간</span>' : ''}
              ${cached && cached.mode === 'fallback' ? '<span class="badge badge-amber">스마트 기본 진단</span>' : ''}
            </div>
            <p class="section-subtitle">작성한 계획·달성률·24시간 시간표·과목별 공부시간을 API로 분석해 점수와 개선 액션을 제안합니다.</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="runAiPlanEvalBtn" data-eval-scope="${scope}" data-eval-key="${evalKey}" ${isLoading ? 'disabled' : ''}>
            ${isLoading ? '🔍 AI 평가 분석 중...' : (cached ? '↻ 다시 AI 평가받기' : '✨ AI 공부계획 평가받기')}
          </button>
        </div>

        ${cached && cached.evaluation ? `
          <div class="ai-eval-result">
            <div class="ai-eval-summary-row">
              <div class="ai-eval-score-box">
                <span class="ai-eval-grade">${escapeHtml(cached.evaluation.grade)}</span>
                <span class="ai-eval-score mono">${cached.evaluation.score}점</span>
              </div>
              <div style="flex:1; min-width:200px;">
                <div style="font-size:14px; font-weight:800; color:var(--text-primary); line-height:1.45;">
                  ${escapeHtml(cached.evaluation.headline)}
                </div>
                ${cached.notice ? `<div style="font-size:11.5px; color:var(--warning-text); margin-top:4px;">※ ${escapeHtml(cached.notice)}</div>` : ''}
              </div>
            </div>

            <div class="ai-eval-cols">
              <div class="ai-eval-col">
                <div class="field-label" style="color:var(--success-text);">👍 잘하고 있는 점</div>
                <ul class="ai-eval-ul">
                  ${(cached.evaluation.strengths || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
                </ul>
              </div>
              <div class="ai-eval-col">
                <div class="field-label" style="color:var(--accent);">🎯 보완하면 좋을 점</div>
                <ul class="ai-eval-ul">
                  ${(cached.evaluation.improvements || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
                </ul>
              </div>
            </div>

            ${Array.isArray(cached.evaluation.nextActions) && cached.evaluation.nextActions.length > 0 ? `
              <div class="ai-actions-box">
                <div class="field-label" style="margin-bottom:6px;">⚡ AI 추천 액션 — 클릭해 내 계획 체크리스트에 바로 추가</div>
                <div class="ai-actions-list">
                  ${cached.evaluation.nextActions.map((act, idx) => `
                    <div class="ai-action-row">
                      <span>${escapeHtml(act.text)} <strong class="mono" style="color:var(--text-muted); font-size:11.5px;">(${act.suggestedMin}분)</strong></span>
                      <button type="button" class="btn btn-secondary btn-sm" data-apply-ai-action="${idx}">+ 계획에 바로 추가</button>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        ` : ''}
      </section>
    `;
  }

  function bindAiPlanEvalEvents(bodyEl, rootContainer, { evalKey, scope, buildPayload, onApplyAction }) {
    const lockedBtn = bodyEl.querySelector('[data-ai-eval-locked]');
    if (lockedBtn) {
      lockedBtn.addEventListener('click', () => {
        window.ExamLog.App.openPricingModal();
        window.ExamLog.App.showToast('AI 공부계획 평가는 유료 패스 전용 기능입니다.');
      });
      return;
    }

    const runBtn = bodyEl.querySelector('#runAiPlanEvalBtn');
    if (runBtn) {
      runBtn.addEventListener('click', async () => {
        if (aiEvalLoadingKey) return;
        aiEvalLoadingKey = evalKey;
        render(rootContainer);
        try {
          const res = await fetch('/api/evaluate-study-plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildPayload())
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) {
            throw new Error(data.error || `AI 평가 요청 실패 (${res.status})`);
          }
          aiEvalCache.set(evalKey, data);
          window.ExamLog.App.showToast(
            data.mode === 'ai'
              ? `✦ Gemini AI 공부계획 평가 완료 (${data.evaluation.score}점)`
              : `공부계획 진단 완료 (${data.evaluation.score}점)`
          );
        } catch (err) {
          window.ExamLog.App.showToast(err.message || 'AI 공부계획 평가에 실패했습니다.');
        } finally {
          aiEvalLoadingKey = null;
          render(rootContainer);
        }
      });
    }

    bodyEl.querySelectorAll('[data-apply-ai-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cached = aiEvalCache.get(evalKey);
        const idx = Number(btn.dataset.applyAiAction);
        const act = cached && cached.evaluation && cached.evaluation.nextActions && cached.evaluation.nextActions[idx];
        if (act && onApplyAction) {
          onApplyAction(act);
        }
      });
    });
  }

  function ensureInitialized() {
    const DateUtils = window.ExamLog.DateUtils;
    const today = DateUtils.todayKey();
    if (!dailyDateKey) dailyDateKey = today;
    if (!weeklyStartKey) weeklyStartKey = DateUtils.getWeekStartKey(today);
    if (monthlyYear === null) {
      const now = new Date();
      monthlyYear = now.getFullYear();
      monthlyMonth = now.getMonth();
    }
    if (!selectedCalendarKey) selectedCalendarKey = today;
  }

  function minsToHHMM(mins) {
    const clamped = Math.max(0, Math.min(1440, mins));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function getMonIndexFromDateKey(dateKey) {
    // JS getDay(): 0=Sun..6=Sat -> 0=Mon..6=Sun
    const dow = window.ExamLog.DateUtils.parseDateKey(dateKey).getDay();
    return dow === 0 ? 6 : dow - 1;
  }

  function clampPct(val) {
    const n = Math.round(Number(val));
    if (Number.isNaN(n)) return 0;
    return Math.max(0, Math.min(100, n));
  }

  function render(container) {
    ensureInitialized();

    container.innerHTML = `
      <div class="planner-top">
        <div>
          <h1 class="section-title">플래너</h1>
          <p class="section-subtitle">계획 달성률(%) 체크부터 에브리타임 스타일 24시간 시간표까지 자유롭게 관리하세요.</p>
        </div>

        <div class="seg-control" id="plannerSubTabs" role="tablist">
          <button type="button" class="seg-btn ${activeSubTab === 'monthly' ? 'active' : ''}" data-subtab="monthly">월간 계획</button>
          <button type="button" class="seg-btn ${activeSubTab === 'weekly' ? 'active' : ''}" data-subtab="weekly">주간 계획</button>
          <button type="button" class="seg-btn ${activeSubTab === 'daily' ? 'active' : ''}" data-subtab="daily">일간 계획</button>
        </div>
      </div>

      <div id="plannerSubBody"></div>
    `;

    container.querySelector('#plannerSubTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-subtab]');
      if (!btn) return;
      activeSubTab = btn.dataset.subtab;
      render(container);
    });

    const bodyEl = container.querySelector('#plannerSubBody');
    if (activeSubTab === 'monthly') renderMonthly(bodyEl, container);
    else if (activeSubTab === 'weekly') renderWeekly(bodyEl, container);
    else renderDaily(bodyEl, container);
  }

  // ================= DAILY PLANNER =================
  function renderDaily(bodyEl, rootContainer) {
    const Store = window.ExamLog.Store;
    const Tracks = window.ExamLog.Tracks;
    const DateUtils = window.ExamLog.DateUtils;
    const TimerEngine = window.ExamLog.TimerEngine;
    const { escapeHtml } = DateUtils;

    const state = Store.getState();
    const settings = state.plannerSettings;
    const track = Tracks.getTrack(state.profile.trackId);
    const stages = Tracks.getStages(track.id);
    const stage = Tracks.resolveStage(track.id, state.profile.activeExamStage);
    const subjects = Store.getSubjects(track.id, stage);
    const rec = Store.getDayRecord(dailyDateKey);
    const isToday = dailyDateKey === DateUtils.todayKey();

    const doneTodos = rec.todos.filter((t) => t.done).length;
    const avgPct = rec.todos.length > 0
      ? Math.round(rec.todos.reduce((sum, t) => sum + clampPct(t.percent), 0) / rec.todos.length)
      : 0;

    const totalPlannedMin = Store.getAllSubjectsForTrack(track.id)
      .reduce((sum, s) => sum + (rec.subjectPlannedMin[s.id] || 0), 0);

    // Check yesterday's incomplete todos for Pro auto-carryover
    const yesterdayKey = DateUtils.addDays(dailyDateKey, -1);
    const yesterdayRec = state.dailyRecords[yesterdayKey];
    const yesterdayUndone = (yesterdayRec && Array.isArray(yesterdayRec.todos))
      ? yesterdayRec.todos.filter((t) => !t.done)
      : [];

    // Cycle Reverse Calculator (회독 역산)
    const extras = state.plannerExtras || { targetExamDate: '', targetCycles: 3, totalUnits: 600 };
    const defaultTargetDate = extras.targetExamDate || DateUtils.addDays(DateUtils.todayKey(), 60);
    const daysLeft = Math.max(1, Math.round((DateUtils.parseDateKey(defaultTargetDate) - DateUtils.parseDateKey(DateUtils.todayKey())) / 86400000));
    const dailyRecommendedUnits = Math.ceil(((extras.totalUnits || 600) * (extras.targetCycles || 3)) / daysLeft);

    const startHour = settings.timetableRange === 'day' ? 6 : 0;
    const totalHours = 24 - startHour;
    const dailyBlocks = rec.timetableBlocks || [];
    const totalTTMin = dailyBlocks.reduce((sum, b) => sum + Math.max(0, b.endMin - b.startMin), 0);

    bodyEl.innerHTML = `
      <div class="section-head" style="margin-bottom:14px;">
        <div class="date-nav-bar">
          <button type="button" class="icon-btn" id="dailyPrevBtn" aria-label="이전 날짜">‹</button>
          <span class="date-nav-label mono">${DateUtils.formatDateDisplay(dailyDateKey)}</span>
          <button type="button" class="icon-btn" id="dailyNextBtn" aria-label="다음 날짜">›</button>
          ${!isToday ? '<button type="button" class="btn btn-secondary btn-sm" id="dailyTodayBtn">오늘</button>' : '<span class="badge badge-indigo">TODAY</span>'}
        </div>

        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <span style="font-size:13px; color:var(--text-secondary);">
            계획 달성률 <strong class="mono" id="dailyAvgPctBadge" style="color:var(--accent);">${avgPct}%</strong>
          </span>
          <button type="button" class="btn ${settings.showDailyTimetable ? 'btn-primary' : 'btn-secondary'} btn-sm" id="toggleDailyTTBtn">
            📅 일간 24시간 시간표 ${settings.showDailyTimetable ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      ${Store.isPro() ? `
        <div class="pro-insight-card" style="margin-top:0; margin-bottom:14px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="badge badge-indigo">회독 역산</span>
              <strong style="font-size:13.5px;">시험 D-${daysLeft} 기준 하루 권장 분량: <span class="mono" style="color:var(--accent);">${dailyRecommendedUnits}p / 일</span></strong>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; font-size:12px;">
              <input type="date" class="input" id="cycleExamDateInput" value="${defaultTargetDate}" style="width:136px; padding:4px 8px; font-size:12px;" title="목표 시험일" />
              <input type="number" class="input mono" id="cycleTotalUnitsInput" value="${extras.totalUnits || 600}" min="10" max="10000" step="10" style="width:76px; padding:4px 7px; font-size:12px;" title="교재 총 페이지" />p ×
              <input type="number" class="input mono" id="cycleCountInput" value="${extras.targetCycles || 3}" min="1" max="20" style="width:52px; padding:4px 7px; font-size:12px;" title="목표 회독수" />회독
            </div>
          </div>
        </div>
      ` : `
        <div class="pro-lock-box" style="margin-bottom:14px; padding:12px 15px;">
          <span style="font-size:12.5px; color:var(--text-secondary);">
            🔒 <strong>미완료 자동 이월 · 회독 역산 계산기</strong>는 연간/평생 패스에서 사용할 수 있습니다.
          </span>
          <button type="button" class="btn btn-secondary btn-sm" id="plannerOpenPricingBtn">요금제 보기</button>
        </div>
      `}

      ${renderAiPlanEvaluationCard(`daily:${dailyDateKey}`, 'daily')}

      <div class="daily-grid">
        <!-- LEFT: DAILY PLANS WITH % & CHECK -->
        <section class="card planner-card">
          <div class="planner-card-head">
            <h2 class="planner-card-title">오늘의 계획 체크리스트</h2>
            <div style="display:flex; align-items:center; gap:6px;">
              ${yesterdayUndone.length > 0 ? (Store.isPro()
                ? `<button type="button" class="btn btn-secondary btn-sm" id="carryoverTodosBtn">어제 미완료 ${yesterdayUndone.length}개 이월</button>`
                : `<button type="button" class="btn btn-secondary btn-sm" id="lockedCarryoverBtn">🔒 어제 미완료 이월</button>`) : ''}
              <span class="badge badge-slate mono">${doneTodos}/${rec.todos.length}</span>
            </div>
          </div>

          <form class="todo-form" id="dailyTodoForm">
            <input type="text" class="input" id="dailyTodoInput" placeholder="오늘의 계획을 입력하고 Enter..." maxlength="100" autocomplete="off" required />
            <button type="submit" class="btn btn-primary">추가</button>
          </form>

          ${rec.todos.length > 0 ? `
            <div class="plan-table-head">
              <span>계획 내용</span>
              <span>달성률</span>
              <span>지킴</span>
              <span></span>
            </div>
          ` : ''}

          <div class="todo-list" id="dailyTodoList">
            ${rec.todos.length === 0 ? `
              <div class="empty-state" style="padding:28px 12px;">
                <strong>등록된 계획이 없습니다</strong>
                오늘 실천할 계획을 적고, 옆 칸에서 달성률(%)과 지켰는지 체크해 보세요.
              </div>
            ` : rec.todos.map((todo) => {
              const pct = clampPct(todo.percent);
              return `
                <div class="todo-item ${todo.done ? 'done' : ''}" data-todo-id="${todo.id}">
                  <span class="todo-text">${escapeHtml(todo.text)}</span>
                  <div class="pct-input-wrap" title="이 계획의 달성률(%) 입력">
                    <input type="number" class="pct-input mono" data-todo-pct="${todo.id}" min="0" max="100" step="5" value="${pct}" aria-label="달성률 퍼센트" />
                    <span class="pct-suffix">%</span>
                  </div>
                  <div class="check-cell">
                    <button type="button" class="todo-check" data-todo-toggle="${todo.id}" aria-label="지킴 여부 체크">${todo.done ? '✓' : ''}</button>
                  </div>
                  <button type="button" class="btn btn-secondary btn-sm" data-todo-del="${todo.id}" aria-label="삭제" style="padding:3px 7px;">×</button>
                  <div class="plan-row-bar">
                    <div class="plan-row-bar-fill ${pct >= 100 ? 'full' : ''}" data-todo-bar="${todo.id}" style="width:${pct}%;"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <!-- RIGHT: SUBJECT PLANNED STUDY TIME -->
        <section class="card planner-card">
          <div class="planner-card-head">
            <div>
              <h2 class="planner-card-title">과목별 목표 공부시간</h2>
              <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">오늘 총 목표 <strong class="mono">${DateUtils.formatHMFromMin(totalPlannedMin)}</strong></div>
            </div>
            ${stages.length > 0 ? `
              <div class="seg-control" id="dailyStageToggle" style="padding:2px;">
                ${stages.map((st) => `
                  <button type="button" class="seg-btn ${stage === st.id ? 'active' : ''}" data-stage="${st.id}" style="padding:4px 10px; font-size:12px;">${escapeHtml(st.shortLabel || st.label)}</button>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <div class="subject-plan-list" id="dailySubjectPlanList">
            ${subjects.length === 0 ? `
              <div class="empty-state" style="padding:28px 12px;">등록된 과목이 없습니다. 설정에서 과목을 추가해 주세요.</div>
            ` : subjects.map((sub) => {
              const plannedMin = rec.subjectPlannedMin[sub.id] || 0;
              const actualSec = TimerEngine.getSubjectSecondsOnDate(dailyDateKey, sub.id);
              return `
                <div class="subject-plan-row" data-plan-sub="${sub.id}">
                  <div class="subject-plan-left">
                    <div class="subject-plan-name">
                      <span class="subject-color-bar" style="background:${sub.color}; height:13px;"></span>
                      <span>${escapeHtml(sub.name)}</span>
                    </div>
                    <div class="subject-plan-actual mono">실제 누적 ${DateUtils.formatHMFromSec(actualSec)}</div>
                  </div>

                  <div class="stepper">
                    <button type="button" class="stepper-btn" data-step-sub="${sub.id}" data-delta="-30" title="30분 감소">−</button>
                    <button type="button" class="stepper-val mono" data-open-plan-modal="${sub.id}" title="직접 입력">${DateUtils.formatHMFromMin(plannedMin)}</button>
                    <button type="button" class="stepper-btn" data-step-sub="${sub.id}" data-delta="30" title="30분 증가">+</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <p style="font-size:12px; color:var(--text-muted);">
            여기서 설정한 과목별 목표 시간은 메인 [타이머] 화면의 '오늘 계획 시간'과 즉시 연동됩니다.
          </p>
        </section>
      </div>

      ${settings.showDailyTimetable ? `
        <section class="card tt-section" aria-label="일간 24시간 시간표">
          <div class="tt-toolbar">
            <div>
              <h2 class="planner-card-title">일간 24시간 시간별 계획표 (에브리타임 스타일)</h2>
              <p class="section-subtitle">빈 시간 칸을 클릭해 일정을 추가하거나 블록을 눌러 수정·완료 체크하세요. (총 배정 <strong class="mono">${(totalTTMin / 60).toFixed(1)}시간</strong>)</p>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <div class="seg-control" id="dailyTTRangeCtrl" style="padding:2px;">
                <button type="button" class="seg-btn ${settings.timetableRange === '24h' ? 'active' : ''}" data-tt-range="24h" style="padding:4px 10px; font-size:12px;">전체 24시</button>
                <button type="button" class="seg-btn ${settings.timetableRange === 'day' ? 'active' : ''}" data-tt-range="day" style="padding:4px 10px; font-size:12px;">06~24시</button>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="copyFromWeeklyTTBtn">주간 시간표 불러오기</button>
              <button type="button" class="btn btn-primary btn-sm" id="addDailyTTBlockBtn">+ 블록 추가</button>
            </div>
          </div>

          <div class="tt-scroll-wrap">
            <div class="tt-grid-daily">
              <div class="tt-corner">시간</div>
              <div class="tt-day-head ${isToday ? 'is-today' : ''}">${DateUtils.formatDateDisplay(dailyDateKey)}</div>

              <div class="tt-gutter">
                ${Array.from({ length: totalHours }, (_, i) => {
                  const h = startHour + i;
                  return `<div class="tt-hour-label mono">${String(h).padStart(2, '0')}:00</div>`;
                }).join('')}
              </div>

              <div class="tt-col" id="dailyTTCol">
                ${Array.from({ length: totalHours }, (_, i) => {
                  const h = startHour + i;
                  return `<div class="tt-cell" data-daily-tt-hour="${h}" title="${String(h).padStart(2, '0')}:00 블록 추가"></div>`;
                }).join('')}
                <div class="tt-blocks-layer">
                  ${renderTimetableBlocksHtml(dailyBlocks, startHour)}
                </div>
              </div>
            </div>
          </div>
        </section>
      ` : ''}
    `;

    // Bind daily events
    bindAiPlanEvalEvents(bodyEl, rootContainer, {
      evalKey: `daily:${dailyDateKey}`,
      scope: 'daily',
      buildPayload: () => {
        const activeDday = Store.getActiveDday();
        const ddayInfo = activeDday ? DateUtils.getDdayInfo(activeDday.targetDate) : null;
        return {
          scope: 'daily',
          trackName: track.name,
          dateLabel: DateUtils.formatDateDisplay(dailyDateKey),
          ddayLabel: activeDday && ddayInfo ? `${ddayInfo.badge} (${activeDday.title})` : '',
          todos: rec.todos.map((t) => ({ text: t.text, percent: clampPct(t.percent), done: Boolean(t.done) })),
          subjectStats: subjects.map((s) => ({
            name: s.name,
            plannedMin: rec.subjectPlannedMin[s.id] || 0,
            actualMin: Math.round(TimerEngine.getSubjectSecondsOnDate(dailyDateKey, s.id) / 60),
            subTopics: Store.getSubjectHierarchy(s.id).map((ss) => {
              const ch = Array.isArray(ss.chapters) ? ss.chapters : [];
              return `${ss.name} (${ch.filter((c) => c.done).length}/${ch.length})`;
            })
          })),
          timetableBlocks: dailyBlocks.map((b) => ({
            title: b.title,
            start: minsToHHMM(b.startMin),
            end: minsToHHMM(b.endMin),
            done: Boolean(b.done)
          }))
        };
      },
      onApplyAction: (act) => {
        rec.todos.push({ id: DateUtils.uid('todo'), text: act.text, done: false, percent: 0 });
        Store.save(true);
        window.ExamLog.App.showToast(`'${act.text}' 계획을 오늘 체크리스트에 추가했습니다!`);
      }
    });

    bodyEl.querySelector('#toggleDailyTTBtn').addEventListener('click', () => {
      settings.showDailyTimetable = !settings.showDailyTimetable;
      Store.save(true);
    });

    const pricingBtn = bodyEl.querySelector('#plannerOpenPricingBtn');
    if (pricingBtn) pricingBtn.addEventListener('click', () => window.ExamLog.App.openPricingModal());

    const lockedCarryBtn = bodyEl.querySelector('#lockedCarryoverBtn');
    if (lockedCarryBtn) {
      lockedCarryBtn.addEventListener('click', () => {
        window.ExamLog.App.openPricingModal();
        window.ExamLog.App.showToast('미완료 자동 이월은 연간/평생 패스 전용입니다.');
      });
    }

    const carryBtn = bodyEl.querySelector('#carryoverTodosBtn');
    if (carryBtn) {
      carryBtn.addEventListener('click', () => {
        yesterdayUndone.forEach((t) => {
          rec.todos.push({ id: DateUtils.uid('todo'), text: t.text, done: false, percent: t.percent || 0 });
        });
        yesterdayRec.todos = yesterdayRec.todos.filter((t) => t.done);
        Store.save(true);
        window.ExamLog.App.showToast(`어제 미완료 ${yesterdayUndone.length}개를 오늘로 이월했습니다.`);
      });
    }

    const cycleDateEl = bodyEl.querySelector('#cycleExamDateInput');
    const cycleUnitsEl = bodyEl.querySelector('#cycleTotalUnitsInput');
    const cycleCountEl = bodyEl.querySelector('#cycleCountInput');
    if (cycleDateEl && cycleUnitsEl && cycleCountEl) {
      const syncCycle = () => {
        state.plannerExtras = {
          targetExamDate: cycleDateEl.value,
          totalUnits: Math.max(10, Number(cycleUnitsEl.value) || 600),
          targetCycles: Math.max(1, Number(cycleCountEl.value) || 3)
        };
        Store.save(true);
      };
      cycleDateEl.addEventListener('change', syncCycle);
      cycleUnitsEl.addEventListener('change', syncCycle);
      cycleCountEl.addEventListener('change', syncCycle);
    }

    bodyEl.querySelector('#dailyPrevBtn').addEventListener('click', () => {
      dailyDateKey = DateUtils.addDays(dailyDateKey, -1);
      render(rootContainer);
    });
    bodyEl.querySelector('#dailyNextBtn').addEventListener('click', () => {
      dailyDateKey = DateUtils.addDays(dailyDateKey, 1);
      render(rootContainer);
    });
    const todayBtn = bodyEl.querySelector('#dailyTodayBtn');
    if (todayBtn) {
      todayBtn.addEventListener('click', () => {
        dailyDateKey = DateUtils.todayKey();
        render(rootContainer);
      });
    }

    // Todo add
    bodyEl.querySelector('#dailyTodoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = bodyEl.querySelector('#dailyTodoInput');
      const text = input.value.trim();
      if (!text) return;
      rec.todos.push({ id: DateUtils.uid('todo'), text, done: false, percent: 0 });
      Store.save(true);
    });

    // Todo toggle / delete / percentage
    const todoListEl = bodyEl.querySelector('#dailyTodoList');
    todoListEl.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-todo-toggle]');
      if (toggleBtn) {
        const todo = rec.todos.find((t) => t.id === toggleBtn.dataset.todoToggle);
        if (todo) {
          todo.done = !todo.done;
          todo.percent = todo.done ? 100 : (todo.percent === 100 ? 0 : todo.percent);
          Store.save(true);
        }
        return;
      }
      const delBtn = e.target.closest('[data-todo-del]');
      if (delBtn) {
        rec.todos = rec.todos.filter((t) => t.id !== delBtn.dataset.todoDel);
        Store.save(true);
      }
    });

    todoListEl.addEventListener('input', (e) => {
      const pctEl = e.target.closest('[data-todo-pct]');
      if (!pctEl) return;
      const todo = rec.todos.find((t) => t.id === pctEl.dataset.todoPct);
      if (!todo) return;
      const pct = clampPct(pctEl.value);
      todo.percent = pct;
      todo.done = pct >= 100;
      Store.save(false);

      const bar = todoListEl.querySelector(`[data-todo-bar="${todo.id}"]`);
      if (bar) {
        bar.style.width = `${pct}%`;
        bar.classList.toggle('full', pct >= 100);
      }
      const row = todoListEl.querySelector(`[data-todo-id="${todo.id}"]`);
      if (row) {
        row.classList.toggle('done', todo.done);
        const chk = row.querySelector(`[data-todo-toggle="${todo.id}"]`);
        if (chk) chk.textContent = todo.done ? '✓' : '';
      }
      const avgBadge = bodyEl.querySelector('#dailyAvgPctBadge');
      if (avgBadge && rec.todos.length > 0) {
        const nextAvg = Math.round(rec.todos.reduce((s, t) => s + clampPct(t.percent), 0) / rec.todos.length);
        avgBadge.textContent = `${nextAvg}%`;
      }
    });

    todoListEl.addEventListener('change', (e) => {
      if (e.target.closest('[data-todo-pct]')) Store.save(true);
    });

    // Stage toggle
    const stageToggle = bodyEl.querySelector('#dailyStageToggle');
    if (stageToggle) {
      stageToggle.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-stage]');
        if (!btn) return;
        state.profile.activeExamStage = btn.dataset.stage;
        Store.save(true);
      });
    }

    // Subject plan stepper & modal
    bodyEl.querySelector('#dailySubjectPlanList').addEventListener('click', (e) => {
      const stepBtn = e.target.closest('[data-step-sub]');
      if (stepBtn) {
        const subId = stepBtn.dataset.stepSub;
        const delta = Number(stepBtn.dataset.delta);
        const cur = rec.subjectPlannedMin[subId] || 0;
        Store.setSubjectPlannedMin(dailyDateKey, subId, Math.max(0, cur + delta));
        return;
      }
      const modalBtn = e.target.closest('[data-open-plan-modal]');
      if (modalBtn) {
        window.ExamLog.App.openPlanEditModal(modalBtn.dataset.openPlanModal, dailyDateKey);
      }
    });

    // Daily 24h Timetable events
    if (settings.showDailyTimetable) {
      bodyEl.querySelector('#dailyTTRangeCtrl').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tt-range]');
        if (!btn) return;
        settings.timetableRange = btn.dataset.ttRange;
        Store.save(true);
      });

      bodyEl.querySelector('#addDailyTTBlockBtn').addEventListener('click', () => {
        window.ExamLog.App.openTimetableModal({
          scope: 'daily',
          targetKey: dailyDateKey,
          startMin: 9 * 60,
          endMin: 11 * 60
        });
      });

      bodyEl.querySelector('#copyFromWeeklyTTBtn').addEventListener('click', () => {
        const wKey = DateUtils.getWeekStartKey(dailyDateKey);
        const dayIdx = getMonIndexFromDateKey(dailyDateKey);
        const wBlocks = Store.getWeeklyTimetable(wKey).filter((b) => b.dayIndex === dayIdx);
        if (wBlocks.length === 0) {
          window.ExamLog.App.showToast(`이번 주 주간 시간표의 ${MON_TO_SUN[dayIdx]}요일에 등록된 블록이 없습니다.`);
          return;
        }
        wBlocks.forEach((wb) => {
          rec.timetableBlocks.push({
            id: DateUtils.uid('dtt'),
            title: wb.title,
            startMin: wb.startMin,
            endMin: wb.endMin,
            color: wb.color,
            memo: wb.memo || '',
            done: false
          });
        });
        Store.save(true);
        window.ExamLog.App.showToast(`주간 시간표(${MON_TO_SUN[dayIdx]}요일)에서 ${wBlocks.length}개 블록을 불러왔습니다.`);
      });

      bodyEl.querySelector('#dailyTTCol').addEventListener('click', (e) => {
        const blockEl = e.target.closest('[data-tt-block-id]');
        if (blockEl) {
          const blk = dailyBlocks.find((b) => b.id === blockEl.dataset.ttBlockId);
          if (blk) {
            window.ExamLog.App.openTimetableModal({
              scope: 'daily',
              targetKey: dailyDateKey,
              block: blk
            });
          }
          return;
        }
        const cell = e.target.closest('[data-daily-tt-hour]');
        if (cell) {
          const h = Number(cell.dataset.dailyTtHour);
          window.ExamLog.App.openTimetableModal({
            scope: 'daily',
            targetKey: dailyDateKey,
            startMin: h * 60,
            endMin: Math.min(24 * 60, (h + 1) * 60)
          });
        }
      });
    }
  }

  // ================= WEEKLY PLANNER (5 SLOTS WITH % & CHECK + 7x24H EVERYTIME TIMETABLE) =================
  function renderWeekly(bodyEl, rootContainer) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const { escapeHtml } = DateUtils;

    const state = Store.getState();
    const settings = state.plannerSettings;
    const slots = Store.getWeeklySlots(weeklyStartKey);
    const currentWeekKey = DateUtils.getWeekStartKey(DateUtils.todayKey());
    const isThisWeek = weeklyStartKey === currentWeekKey;
    const filledSlots = slots.filter((s) => s.text.trim().length > 0);
    const doneCount = filledSlots.filter((s) => s.done).length;
    const avgPct = filledSlots.length > 0
      ? Math.round(filledSlots.reduce((sum, s) => sum + clampPct(s.percent), 0) / filledSlots.length)
      : 0;

    const weekKeys = DateUtils.getWeekKeys(weeklyStartKey);
    const todayStr = DateUtils.todayKey();
    const weeklyBlocks = Store.getWeeklyTimetable(weeklyStartKey);
    const totalWeeklyTTMin = weeklyBlocks.reduce((sum, b) => sum + Math.max(0, b.endMin - b.startMin), 0);
    const startHour = settings.timetableRange === 'day' ? 6 : 0;
    const totalHours = 24 - startHour;

    bodyEl.innerHTML = `
      <div class="section-head" style="margin-bottom:14px;">
        <div class="date-nav-bar">
          <button type="button" class="icon-btn" id="weeklyPrevBtn" aria-label="이전 주">‹</button>
          <span class="date-nav-label mono" style="min-width:190px;">${DateUtils.getWeekRangeLabel(weeklyStartKey)}</span>
          <button type="button" class="icon-btn" id="weeklyNextBtn" aria-label="다음 주">›</button>
          ${!isThisWeek ? '<button type="button" class="btn btn-secondary btn-sm" id="weeklyNowBtn">이번 주</button>' : '<span class="badge badge-indigo">THIS WEEK</span>'}
        </div>

        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <span style="font-size:13px; color:var(--text-secondary);">
            주간 달성률 <strong class="mono" id="weeklyAvgPctBadge" style="color:var(--accent);">${avgPct}%</strong>
            <span class="badge badge-slate mono" style="margin-left:4px;">${doneCount}/${filledSlots.length || 5}</span>
          </span>
          <button type="button" class="btn ${settings.showWeeklyTimetable ? 'btn-primary' : 'btn-secondary'} btn-sm" id="toggleWeeklyTTBtn">
            📅 주간 24시간 시간표 ${settings.showWeeklyTimetable ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      ${renderAiPlanEvaluationCard(`weekly:${weeklyStartKey}`, 'weekly')}

      <section class="card weekly-card">
        <div class="planner-card-head">
          <div>
            <h2 class="planner-card-title">이번 주 핵심 목표 5칸</h2>
            <p class="section-subtitle">목표를 적고 옆 칸에 달성률(%)과 지켰는지 체크해 보세요.</p>
          </div>
        </div>

        <div class="weekly-slots" id="weeklySlotsList">
          <div class="weekly-slot-head">
            <span>#</span>
            <span>계획 내용</span>
            <span>달성률</span>
            <span>지킴</span>
          </div>
          ${slots.map((slot, idx) => {
            const pct = clampPct(slot.percent);
            return `
              <div class="weekly-slot ${slot.done ? 'done' : ''}" data-slot-idx="${idx}">
                <span class="weekly-slot-num mono">0${idx + 1}</span>
                <input
                  type="text"
                  class="weekly-slot-input"
                  data-slot-input="${idx}"
                  value="${escapeHtml(slot.text)}"
                  placeholder="핵심 목표 ${idx + 1} 입력..."
                  maxlength="120"
                />
                <div class="pct-input-wrap" title="달성률(%) 입력">
                  <input type="number" class="pct-input mono" data-slot-pct="${idx}" min="0" max="100" step="5" value="${pct}" aria-label="목표 ${idx + 1} 달성률" />
                  <span class="pct-suffix">%</span>
                </div>
                <div class="check-cell">
                  <button type="button" class="todo-check" data-slot-toggle="${idx}" aria-label="목표 ${idx + 1} 지킴 체크">${slot.done ? '✓' : ''}</button>
                </div>
                <div class="plan-row-bar">
                  <div class="plan-row-bar-fill ${pct >= 100 ? 'full' : ''}" data-slot-bar="${idx}" style="width:${pct}%;"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      ${settings.showWeeklyTimetable ? `
        <section class="card tt-section" aria-label="주간 24시간 시간표">
          <div class="tt-toolbar">
            <div>
              <h2 class="planner-card-title">주간 24시간 시간표 (에브리타임 스타일)</h2>
              <p class="section-subtitle">원하는 요일·시간 칸을 클릭해 24시간 루틴을 채워보세요. (주간 총 배정 <strong class="mono">${(totalWeeklyTTMin / 60).toFixed(1)}시간</strong>)</p>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <div class="seg-control" id="weeklyTTRangeCtrl" style="padding:2px;">
                <button type="button" class="seg-btn ${settings.timetableRange === '24h' ? 'active' : ''}" data-tt-range="24h" style="padding:4px 10px; font-size:12px;">전체 24시</button>
                <button type="button" class="seg-btn ${settings.timetableRange === 'day' ? 'active' : ''}" data-tt-range="day" style="padding:4px 10px; font-size:12px;">06~24시</button>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="copyPrevWeekTTBtn">지난주 시간표 복사</button>
              <button type="button" class="btn btn-primary btn-sm" id="addWeeklyTTBlockBtn">+ 블록 추가</button>
            </div>
          </div>

          <div class="tt-scroll-wrap">
            <div class="tt-grid-weekly" id="weeklyTTGrid">
              <div class="tt-corner">시간</div>
              ${weekKeys.map((dk, idx) => `
                <div class="tt-day-head ${dk === todayStr ? 'is-today' : ''}">
                  ${MON_TO_SUN[idx]} <span class="mono" style="font-size:11px; font-weight:600; opacity:0.75; margin-left:4px;">${dk.slice(5).replace('-', '.')}</span>
                </div>
              `).join('')}

              <div class="tt-gutter">
                ${Array.from({ length: totalHours }, (_, i) => {
                  const h = startHour + i;
                  return `<div class="tt-hour-label mono">${String(h).padStart(2, '0')}:00</div>`;
                }).join('')}
              </div>

              ${Array.from({ length: 7 }, (_, dayIdx) => {
                const dayBlocks = weeklyBlocks.filter((b) => b.dayIndex === dayIdx);
                return `
                  <div class="tt-col" data-weekly-day-col="${dayIdx}">
                    ${Array.from({ length: totalHours }, (_, i) => {
                      const h = startHour + i;
                      return `<div class="tt-cell" data-weekly-day="${dayIdx}" data-weekly-hour="${h}" title="${MON_TO_SUN[dayIdx]} ${String(h).padStart(2, '0')}:00 추가"></div>`;
                    }).join('')}
                    <div class="tt-blocks-layer">
                      ${renderTimetableBlocksHtml(dayBlocks, startHour)}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </section>
      ` : ''}
    `;

    // Bind weekly events
    bodyEl.querySelector('#toggleWeeklyTTBtn').addEventListener('click', () => {
      settings.showWeeklyTimetable = !settings.showWeeklyTimetable;
      Store.save(true);
    });

    bodyEl.querySelector('#weeklyPrevBtn').addEventListener('click', () => {
      weeklyStartKey = DateUtils.addDays(weeklyStartKey, -7);
      render(rootContainer);
    });
    bodyEl.querySelector('#weeklyNextBtn').addEventListener('click', () => {
      weeklyStartKey = DateUtils.addDays(weeklyStartKey, 7);
      render(rootContainer);
    });
    const nowBtn = bodyEl.querySelector('#weeklyNowBtn');
    if (nowBtn) {
      nowBtn.addEventListener('click', () => {
        weeklyStartKey = currentWeekKey;
        render(rootContainer);
      });
    }

    bindAiPlanEvalEvents(bodyEl, rootContainer, {
      evalKey: `weekly:${weeklyStartKey}`,
      scope: 'weekly',
      buildPayload: () => {
        const Tracks = window.ExamLog.Tracks;
        const TimerEngine = window.ExamLog.TimerEngine;
        const track = Tracks.getTrack(state.profile.trackId);
        const allSubs = Store.getAllSubjectsForTrack(track.id);
        const activeDday = Store.getActiveDday();
        const ddayInfo = activeDday ? DateUtils.getDdayInfo(activeDday.targetDate) : null;
        return {
          scope: 'weekly',
          trackName: track.name,
          dateLabel: DateUtils.getWeekRangeLabel(weeklyStartKey),
          ddayLabel: activeDday && ddayInfo ? `${ddayInfo.badge} (${activeDday.title})` : '',
          todos: slots.filter((s) => s.text.trim()).map((s) => ({ text: s.text, percent: clampPct(s.percent), done: Boolean(s.done) })),
          subjectStats: allSubs.map((s) => ({
            name: s.name,
            plannedMin: 0,
            actualMin: Math.round(TimerEngine.getWeeklySubjectSeconds(weeklyStartKey, s.id) / 60),
            subTopics: Store.getSubjectHierarchy(s.id).map((ss) => ss.name)
          })),
          timetableBlocks: weeklyBlocks.map((b) => ({
            day: MON_TO_SUN[b.dayIndex] || '월',
            title: b.title,
            start: minsToHHMM(b.startMin),
            end: minsToHHMM(b.endMin)
          }))
        };
      },
      onApplyAction: (act) => {
        const emptyIdx = slots.findIndex((s) => !s.text.trim());
        if (emptyIdx !== -1) {
          slots[emptyIdx].text = act.text;
          slots[emptyIdx].done = false;
          slots[emptyIdx].percent = 0;
          Store.save(true);
          window.ExamLog.App.showToast(`주간 핵심 목표 ${emptyIdx + 1}번 칸에 추가했습니다!`);
        } else {
          const todayRec = Store.getDayRecord(DateUtils.todayKey());
          todayRec.todos.push({ id: DateUtils.uid('todo'), text: act.text, done: false, percent: 0 });
          Store.save(true);
          window.ExamLog.App.showToast('주간 목표 5칸이 가득 차 오늘 일간 체크리스트에 추가했습니다!');
        }
      }
    });

    const listEl = bodyEl.querySelector('#weeklySlotsList');
    listEl.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-slot-toggle]');
      if (!toggleBtn) return;
      const idx = Number(toggleBtn.dataset.slotToggle);
      slots[idx].done = !slots[idx].done;
      slots[idx].percent = slots[idx].done ? 100 : (slots[idx].percent === 100 ? 0 : slots[idx].percent);
      Store.save(true);
    });

    listEl.addEventListener('input', (e) => {
      const textInput = e.target.closest('[data-slot-input]');
      if (textInput) {
        const idx = Number(textInput.dataset.slotInput);
        slots[idx].text = textInput.value;
        Store.save(false);
        return;
      }

      const pctInput = e.target.closest('[data-slot-pct]');
      if (pctInput) {
        const idx = Number(pctInput.dataset.slotPct);
        const pct = clampPct(pctInput.value);
        slots[idx].percent = pct;
        slots[idx].done = pct >= 100;
        Store.save(false);

        const bar = listEl.querySelector(`[data-slot-bar="${idx}"]`);
        if (bar) {
          bar.style.width = `${pct}%`;
          bar.classList.toggle('full', pct >= 100);
        }
        const row = listEl.querySelector(`[data-slot-idx="${idx}"]`);
        if (row) {
          row.classList.toggle('done', slots[idx].done);
          const chk = row.querySelector(`[data-slot-toggle="${idx}"]`);
          if (chk) chk.textContent = slots[idx].done ? '✓' : '';
        }
        const avgBadge = bodyEl.querySelector('#weeklyAvgPctBadge');
        const filled = slots.filter((s) => s.text.trim().length > 0);
        if (avgBadge) {
          const avg = filled.length > 0
            ? Math.round(filled.reduce((sum, s) => sum + clampPct(s.percent), 0) / filled.length)
            : 0;
          avgBadge.textContent = `${avg}%`;
        }
      }
    });

    listEl.addEventListener('change', (e) => {
      if (e.target.closest('[data-slot-pct]')) Store.save(true);
    });

    // Weekly 24h timetable events
    if (settings.showWeeklyTimetable) {
      bodyEl.querySelector('#weeklyTTRangeCtrl').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tt-range]');
        if (!btn) return;
        settings.timetableRange = btn.dataset.ttRange;
        Store.save(true);
      });

      bodyEl.querySelector('#addWeeklyTTBlockBtn').addEventListener('click', () => {
        window.ExamLog.App.openTimetableModal({
          scope: 'weekly',
          targetKey: weeklyStartKey,
          dayIndex: 0,
          startMin: 9 * 60,
          endMin: 11 * 60
        });
      });

      bodyEl.querySelector('#copyPrevWeekTTBtn').addEventListener('click', () => {
        const prevKey = DateUtils.addDays(weeklyStartKey, -7);
        const prevBlocks = Store.getWeeklyTimetable(prevKey);
        if (prevBlocks.length === 0) {
          window.ExamLog.App.showToast('지난주에 등록된 시간표 블록이 없습니다.');
          return;
        }
        const curBlocks = Store.getWeeklyTimetable(weeklyStartKey);
        prevBlocks.forEach((pb) => {
          curBlocks.push({ ...pb, id: DateUtils.uid('wtt') });
        });
        Store.save(true);
        window.ExamLog.App.showToast(`지난주 시간표 ${prevBlocks.length}개 블록을 복사했습니다.`);
      });

      bodyEl.querySelector('#weeklyTTGrid').addEventListener('click', (e) => {
        const blockEl = e.target.closest('[data-tt-block-id]');
        if (blockEl) {
          const blk = weeklyBlocks.find((b) => b.id === blockEl.dataset.ttBlockId);
          if (blk) {
            window.ExamLog.App.openTimetableModal({
              scope: 'weekly',
              targetKey: weeklyStartKey,
              block: blk
            });
          }
          return;
        }
        const cell = e.target.closest('[data-weekly-day]');
        if (cell) {
          const dayIdx = Number(cell.dataset.weeklyDay);
          const h = Number(cell.dataset.weeklyHour);
          window.ExamLog.App.openTimetableModal({
            scope: 'weekly',
            targetKey: weeklyStartKey,
            dayIndex: dayIdx,
            startMin: h * 60,
            endMin: Math.min(24 * 60, (h + 1) * 60)
          });
        }
      });
    }
  }

  function renderTimetableBlocksHtml(blocks, startHour) {
    const { escapeHtml } = window.ExamLog.DateUtils;
    const minOrigin = startHour * 60;
    const maxMin = 24 * 60;

    return blocks
      .filter((b) => b.endMin > minOrigin && b.startMin < maxMin)
      .map((b) => {
        const s = Math.max(minOrigin, b.startMin);
        const e = Math.min(maxMin, b.endMin);
        const top = ((s - minOrigin) / 60) * HOUR_PX;
        const height = Math.max(22, ((e - s) / 60) * HOUR_PX - 2);
        const colorKey = b.color || 'crimson';
        return `
          <div
            class="tt-block c-${colorKey} ${b.done ? 'is-done' : ''}"
            data-tt-block-id="${b.id}"
            style="top:${top}px; height:${height}px;"
            title="${escapeHtml(b.title)} (${minsToHHMM(b.startMin)}~${minsToHHMM(b.endMin)})"
          >
            <div class="tt-block-title">${b.done ? '✓ ' : ''}${escapeHtml(b.title)}</div>
            ${height >= 36 ? `<div class="tt-block-time mono">${minsToHHMM(b.startMin)}–${minsToHHMM(b.endMin)}</div>` : ''}
            ${height >= 54 && b.memo ? `<div class="tt-block-memo">${escapeHtml(b.memo)}</div>` : ''}
          </div>
        `;
      }).join('');
  }

  // ================= MONTHLY PLANNER =================
  function renderMonthly(bodyEl, rootContainer) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const TimerEngine = window.ExamLog.TimerEngine;
    const { escapeHtml } = DateUtils;

    const state = Store.getState();
    const today = DateUtils.todayKey();
    const firstDay = new Date(monthlyYear, monthlyMonth, 1);
    const startDow = firstDay.getDay();
    const daysInMonth = new Date(monthlyYear, monthlyMonth + 1, 0).getDate();
    const totalCells = Math.ceil((startDow + daysInMonth) / 7) * 7;

    const cells = [];
    for (let i = 0; i < totalCells; i++) {
      const cellDate = new Date(monthlyYear, monthlyMonth, 1 - startDow + i);
      const key = DateUtils.toDateKey(cellDate);
      const isCurrentMonth = cellDate.getMonth() === monthlyMonth;
      const memo = state.monthlyMemos[key] || '';
      const studiedSec = TimerEngine.getTotalSecondsOnDate(key, state.profile.trackId);
      cells.push({
        key,
        dayNum: cellDate.getDate(),
        isCurrentMonth,
        isToday: key === today,
        isSelected: key === selectedCalendarKey,
        memo,
        studiedSec
      });
    }

    const selectedMemo = state.monthlyMemos[selectedCalendarKey] || '';
    const selectedStudied = TimerEngine.getTotalSecondsOnDate(selectedCalendarKey, state.profile.trackId);
    const isCurrentMonthNow = monthlyYear === new Date().getFullYear() && monthlyMonth === new Date().getMonth();

    bodyEl.innerHTML = `
      <div class="section-head" style="margin-bottom:14px;">
        <div class="date-nav-bar">
          <button type="button" class="icon-btn" id="monthPrevBtn" aria-label="이전 달">‹</button>
          <span class="date-nav-label mono">${monthlyYear}년 ${String(monthlyMonth + 1).padStart(2, '0')}월</span>
          <button type="button" class="icon-btn" id="monthNextBtn" aria-label="다음 달">›</button>
          ${!isCurrentMonthNow ? '<button type="button" class="btn btn-secondary btn-sm" id="monthNowBtn">이번 달</button>' : ''}
        </div>
        <span style="font-size:12px; color:var(--text-muted);">● 초록 점: 공부 기록 있는 날 · 날짜 클릭하여 목표 메모 작성</span>
      </div>

      <div class="monthly-layout">
        <section class="card calendar-card">
          <div class="calendar-weekdays">
            <span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span>
          </div>
          <div class="calendar-grid" id="monthlyCalendarGrid">
            ${cells.map((c) => `
              <button type="button" class="cal-cell ${c.isCurrentMonth ? '' : 'other-month'} ${c.isToday ? 'is-today' : ''} ${c.isSelected ? 'is-selected' : ''}" data-cal-key="${c.key}">
                <div class="cal-day-top">
                  <span class="cal-day-num mono">${c.dayNum}</span>
                  ${c.studiedSec > 0 ? '<span class="cal-study-dot" title="공부 기록 있음"></span>' : ''}
                </div>
                <div class="cal-memo-preview">${c.memo ? escapeHtml(c.memo) : ''}</div>
              </button>
            `).join('')}
          </div>
        </section>

        <aside class="card cal-memo-panel">
          <div class="planner-card-head">
            <h2 class="planner-card-title mono">${DateUtils.formatDateDisplay(selectedCalendarKey)}</h2>
          </div>

          <div style="font-size:12.5px; color:var(--text-secondary);">
            해당 날짜 누적 공부시간: <strong class="mono" style="color:var(--text-primary);">${DateUtils.formatHMFromSec(selectedStudied)}</strong>
          </div>

          <div class="field-group">
            <label class="field-label" for="monthlyMemoInput">날짜별 짧은 목표 메모</label>
            <textarea
              class="textarea"
              id="monthlyMemoInput"
              placeholder="예: 모의고사 1회 응시, 민법 총칙 1회독 완료..."
              maxlength="200"
            >${escapeHtml(selectedMemo)}</textarea>
          </div>

          <div style="display:flex; gap:8px; justify-content:space-between;">
            <button type="button" class="btn btn-secondary btn-sm" id="clearMonthMemoBtn">메모 지우기</button>
            <button type="button" class="btn btn-primary btn-sm" id="jumpToDailyBtn">일간 계획 보기 →</button>
          </div>
        </aside>
      </div>
    `;

    bodyEl.querySelector('#monthPrevBtn').addEventListener('click', () => {
      const d = new Date(monthlyYear, monthlyMonth - 1, 1);
      monthlyYear = d.getFullYear();
      monthlyMonth = d.getMonth();
      render(rootContainer);
    });

    bodyEl.querySelector('#monthNextBtn').addEventListener('click', () => {
      const d = new Date(monthlyYear, monthlyMonth + 1, 1);
      monthlyYear = d.getFullYear();
      monthlyMonth = d.getMonth();
      render(rootContainer);
    });

    const nowBtn = bodyEl.querySelector('#monthNowBtn');
    if (nowBtn) {
      nowBtn.addEventListener('click', () => {
        const now = new Date();
        monthlyYear = now.getFullYear();
        monthlyMonth = now.getMonth();
        selectedCalendarKey = today;
        render(rootContainer);
      });
    }

    bodyEl.querySelector('#monthlyCalendarGrid').addEventListener('click', (e) => {
      const cell = e.target.closest('[data-cal-key]');
      if (!cell) return;
      selectedCalendarKey = cell.dataset.calKey;
      const d = DateUtils.parseDateKey(selectedCalendarKey);
      monthlyYear = d.getFullYear();
      monthlyMonth = d.getMonth();
      render(rootContainer);
    });

    const memoInput = bodyEl.querySelector('#monthlyMemoInput');
    memoInput.addEventListener('input', () => {
      const val = memoInput.value;
      if (val.trim()) state.monthlyMemos[selectedCalendarKey] = val;
      else delete state.monthlyMemos[selectedCalendarKey];
      Store.save(false);
      const cellPreview = bodyEl.querySelector(`[data-cal-key="${selectedCalendarKey}"] .cal-memo-preview`);
      if (cellPreview) cellPreview.textContent = val;
    });

    bodyEl.querySelector('#clearMonthMemoBtn').addEventListener('click', () => {
      delete state.monthlyMemos[selectedCalendarKey];
      Store.save(true);
    });

    bodyEl.querySelector('#jumpToDailyBtn').addEventListener('click', () => {
      dailyDateKey = selectedCalendarKey;
      activeSubTab = 'daily';
      render(rootContainer);
    });
  }

  window.ExamLog.PlannerView = {
    render
  };
})();
