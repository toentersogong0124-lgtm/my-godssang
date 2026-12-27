(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  let activeSubTab = 'daily'; // 'monthly' | 'weekly' | 'daily'
  let dailyDateKey = null;
  let weeklyStartKey = null;
  let monthlyYear = null;
  let monthlyMonth = null; // 0-indexed
  let selectedCalendarKey = null;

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

  function render(container) {
    ensureInitialized();

    container.innerHTML = `
      <div class="planner-top">
        <div>
          <h1 class="section-title">플래너</h1>
          <p class="section-subtitle">월간 흐름부터 주간 핵심 목표, 오늘의 과목별 공부시간까지 한 곳에서 관리하세요.</p>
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
    const track = Tracks.getTrack(state.profile.trackId);
    const stages = Tracks.getStages(track.id);
    const stage = Tracks.resolveStage(track.id, state.profile.activeExamStage);
    const subjects = Store.getSubjects(track.id, stage);
    const rec = Store.getDayRecord(dailyDateKey);
    const isToday = dailyDateKey === DateUtils.todayKey();

    const doneTodos = rec.todos.filter((t) => t.done).length;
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

    bodyEl.innerHTML = `
      <div class="section-head" style="margin-bottom:14px;">
        <div class="date-nav-bar">
          <button type="button" class="icon-btn" id="dailyPrevBtn" aria-label="이전 날짜">‹</button>
          <span class="date-nav-label mono">${DateUtils.formatDateDisplay(dailyDateKey)}</span>
          <button type="button" class="icon-btn" id="dailyNextBtn" aria-label="다음 날짜">›</button>
          ${!isToday ? '<button type="button" class="btn btn-secondary btn-sm" id="dailyTodayBtn">오늘</button>' : '<span class="badge badge-indigo">TODAY</span>'}
        </div>
        <div style="font-size:13px; color:var(--text-secondary);">
          오늘 총 계획 <strong class="mono" style="color:var(--text-primary);">${DateUtils.formatHMFromMin(totalPlannedMin)}</strong>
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

      <div class="daily-grid">
        <!-- LEFT: DAILY TODO CHECKLIST -->
        <section class="card planner-card">
          <div class="planner-card-head">
            <h2 class="planner-card-title">오늘의 할 일</h2>
            <div style="display:flex; align-items:center; gap:6px;">
              ${yesterdayUndone.length > 0 ? (Store.isPro()
                ? `<button type="button" class="btn btn-secondary btn-sm" id="carryoverTodosBtn">어제 미완료 ${yesterdayUndone.length}개 이월</button>`
                : `<button type="button" class="btn btn-secondary btn-sm" id="lockedCarryoverBtn">🔒 어제 미완료 이월</button>`) : ''}
              <span class="badge badge-slate mono">${doneTodos}/${rec.todos.length}</span>
            </div>
          </div>

          <form class="todo-form" id="dailyTodoForm">
            <input type="text" class="input" id="dailyTodoInput" placeholder="오늘 끝낼 할 일을 입력하고 Enter..." maxlength="100" autocomplete="off" required />
            <button type="submit" class="btn btn-primary">추가</button>
          </form>

          <div class="todo-list" id="dailyTodoList">
            ${rec.todos.length === 0 ? `
              <div class="empty-state" style="padding:28px 12px;">
                <strong>등록된 할 일이 없습니다</strong>
                오늘 꼭 끝낼 공부 항목을 적어보세요.
              </div>
            ` : rec.todos.map((todo) => `
              <div class="todo-item ${todo.done ? 'done' : ''}" data-todo-id="${todo.id}">
                <button type="button" class="todo-check" data-todo-toggle="${todo.id}" aria-label="완료 토글">${todo.done ? '✓' : ''}</button>
                <span class="todo-text">${escapeHtml(todo.text)}</span>
                <button type="button" class="btn btn-secondary btn-sm" data-todo-del="${todo.id}" aria-label="삭제" style="padding:3px 8px;">×</button>
              </div>
            `).join('')}
          </div>
        </section>

        <!-- RIGHT: SUBJECT PLANNED STUDY TIME -->
        <section class="card planner-card">
          <div class="planner-card-head">
            <h2 class="planner-card-title">과목별 목표 공부시간</h2>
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
    `;

    // Date nav events
    const pricingBtn = bodyEl.querySelector('#plannerOpenPricingBtn');
    if (pricingBtn) {
      pricingBtn.addEventListener('click', () => window.ExamLog.App.openPricingModal());
    }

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
          rec.todos.push({ id: DateUtils.uid('todo'), text: t.text, done: false });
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
      rec.todos.push({ id: DateUtils.uid('todo'), text, done: false });
      Store.save(true);
    });

    // Todo toggle/delete
    bodyEl.querySelector('#dailyTodoList').addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-todo-toggle]');
      if (toggleBtn) {
        const todo = rec.todos.find((t) => t.id === toggleBtn.dataset.todoToggle);
        if (todo) {
          todo.done = !todo.done;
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

    // Subject plan stepper & direct modal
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
  }

  // ================= WEEKLY PLANNER (5 CLEAN SLOTS) =================
  function renderWeekly(bodyEl, rootContainer) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const { escapeHtml } = DateUtils;

    const slots = Store.getWeeklySlots(weeklyStartKey);
    const currentWeekKey = DateUtils.getWeekStartKey(DateUtils.todayKey());
    const isThisWeek = weeklyStartKey === currentWeekKey;
    const filledCount = slots.filter((s) => s.text.trim().length > 0).length;
    const doneCount = slots.filter((s) => s.done && s.text.trim().length > 0).length;

    bodyEl.innerHTML = `
      <div class="section-head" style="margin-bottom:14px;">
        <div class="date-nav-bar">
          <button type="button" class="icon-btn" id="weeklyPrevBtn" aria-label="이전 주">‹</button>
          <span class="date-nav-label mono" style="min-width:190px;">${DateUtils.getWeekRangeLabel(weeklyStartKey)}</span>
          <button type="button" class="icon-btn" id="weeklyNextBtn" aria-label="다음 주">›</button>
          ${!isThisWeek ? '<button type="button" class="btn btn-secondary btn-sm" id="weeklyNowBtn">이번 주</button>' : '<span class="badge badge-indigo">THIS WEEK</span>'}
        </div>
        <span class="badge badge-slate mono">완료 ${doneCount} / ${filledCount || 5}</span>
      </div>

      <section class="card weekly-card">
        <div class="planner-card-head">
          <div>
            <h2 class="planner-card-title">이번 주 큰 목표 5가지</h2>
            <p class="section-subtitle">복잡한 시간표 대신, 이번 주에 반드시 끝낼 핵심 목표 5칸에만 집중해 보세요.</p>
          </div>
        </div>

        <div class="weekly-slots" id="weeklySlotsList">
          ${slots.map((slot, idx) => `
            <div class="weekly-slot ${slot.done ? 'done' : ''}" data-slot-idx="${idx}">
              <span class="weekly-slot-num mono">0${idx + 1}</span>
              <button type="button" class="todo-check" data-slot-toggle="${idx}" aria-label="목표 ${idx + 1} 완료 토글">${slot.done ? '✓' : ''}</button>
              <input
                type="text"
                class="weekly-slot-input"
                data-slot-input="${idx}"
                value="${escapeHtml(slot.text)}"
                placeholder="핵심 목표 ${idx + 1} 입력..."
                maxlength="120"
              />
            </div>
          `).join('')}
        </div>
      </section>
    `;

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

    const listEl = bodyEl.querySelector('#weeklySlotsList');
    listEl.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-slot-toggle]');
      if (!toggleBtn) return;
      const idx = Number(toggleBtn.dataset.slotToggle);
      slots[idx].done = !slots[idx].done;
      Store.save(true);
    });

    listEl.addEventListener('input', (e) => {
      const input = e.target.closest('[data-slot-input]');
      if (!input) return;
      const idx = Number(input.dataset.slotInput);
      slots[idx].text = input.value;
      Store.save(false); // Save silently while typing so focus is preserved
    });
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
    const startDow = firstDay.getDay(); // 0=Sun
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
      // Update calendar preview cell live without re-rendering textarea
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
