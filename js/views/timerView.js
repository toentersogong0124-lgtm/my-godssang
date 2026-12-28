(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  let statsPeriod = 'today'; // 'today' | 'week7' | 'month' | 'year'

  function getPeriodSubjectSeconds(period, todayKey, subjectId) {
    const DateUtils = window.ExamLog.DateUtils;
    const TimerEngine = window.ExamLog.TimerEngine;
    const Store = window.ExamLog.Store;

    if (period === 'today') {
      return TimerEngine.getSubjectSecondsOnDate(todayKey, subjectId);
    }
    if (period === 'week7') {
      let sum = 0;
      for (let i = 0; i < 7; i++) {
        sum += TimerEngine.getSubjectSecondsOnDate(DateUtils.addDays(todayKey, -i), subjectId);
      }
      return sum;
    }

    // Monthly / Yearly full cumulative stats across dailyRecords
    const prefix = period === 'month' ? todayKey.slice(0, 7) : todayKey.slice(0, 4);
    const records = Store.getState().dailyRecords || {};
    let sum = 0;
    const seenToday = new Set();
    Object.keys(records).forEach((dKey) => {
      if (dKey.startsWith(prefix)) {
        seenToday.add(dKey);
        sum += TimerEngine.getSubjectSecondsOnDate(dKey, subjectId);
      }
    });
    if (!seenToday.has(todayKey) && todayKey.startsWith(prefix)) {
      sum += TimerEngine.getSubjectSecondsOnDate(todayKey, subjectId);
    }
    return sum;
  }

  function exportStudyCsv(track, allTrackSubjects) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const records = Store.getState().dailyRecords || {};
    const subMap = new Map(allTrackSubjects.map((s) => [s.id, s.name]));
    const rows = [['날짜', '트랙', '과목', '누적공부시간(분)', '목표시간(분)']];

    Object.keys(records).sort().forEach((dKey) => {
      const rec = records[dKey] || {};
      const studied = rec.subjectStudiedSec || {};
      const planned = rec.subjectPlannedMin || {};
      const ids = new Set([...Object.keys(studied), ...Object.keys(planned)]);
      ids.forEach((subId) => {
        if (!subMap.has(subId)) return;
        const mins = Math.round((studied[subId] || 0) / 60);
        const plan = planned[subId] || 0;
        if (mins > 0 || plan > 0) {
          rows.push([dKey, track.name, subMap.get(subId), String(mins), String(plan)]);
        }
      });
    });

    const csvText = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my-godsaeng-report-${DateUtils.todayKey()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function render(container) {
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
    const today = DateUtils.todayKey();
    const dayRec = Store.getDayRecord(today);

    const activeTimer = state.activeTimer;
    const activeSubject = activeTimer ? Store.findSubjectById(activeTimer.subjectId) : null;

    const totalTodaySec = TimerEngine.getTotalSecondsOnDate(today, track.id);
    const allTrackSubjects = Store.getAllSubjectsForTrack(track.id);
    const totalPlannedMin = allTrackSubjects.reduce((sum, s) => sum + (dayRec.subjectPlannedMin[s.id] || 0), 0);
    const overallPct = totalPlannedMin > 0 ? Math.min(100, Math.round((totalTodaySec / (totalPlannedMin * 60)) * 100)) : 0;

    const guard = state.focusGuard || { enabled: true, allowedApps: [], activeAllowedAppId: null };
    const enabledApps = Store.getEnabledAllowedApps();
    const activeAllowedApp = enabledApps.find((a) => a.id === guard.activeAllowedAppId) || null;

    const MOTIVATION_QUOTES = [
      '변화 속에서도 계속 걷는다. 함께.',
      '오늘 쌓은 1시간이 내일의 합격증을 바꾼다.',
      '흔들려도 멈추지 않는 사람이 결국 이긴다.',
      '지금 켜는 타이머 하나가 나의 갓생을 증명한다.'
    ];
    const dayIdx = DateUtils.parseDateKey(today).getDate() % MOTIVATION_QUOTES.length;
    const dailyQuote = MOTIVATION_QUOTES[dayIdx];
    const activeDday = Store.getActiveDday();
    const ddayInfo = activeDday ? DateUtils.getDdayInfo(activeDday.targetDate) : null;

    container.innerHTML = `
      <div class="today-hero-card ${activeTimer ? 'is-running' : ''}" id="timerHeroCard">
        <div style="position:relative; z-index:1;">
          <div class="hero-top-pills">
            <button type="button" class="hero-dday-chip" id="heroDdayBtn" title="클릭하여 시험 D-Day 관리">
              <span class="mono">${ddayInfo ? ddayInfo.badge : 'D-DAY 설정'}</span>
              ${activeDday ? `<span style="font-weight:600; opacity:0.92;">· ${escapeHtml(activeDday.title)}</span>` : ''}
            </button>
            <div class="hero-quote-pill" style="margin-bottom:0;">✦ ${escapeHtml(dailyQuote)}</div>
          </div>
          <div class="hero-main-label">${DateUtils.formatDateDisplay(today)} · ${escapeHtml(track.name)} 오늘 총 공부시간</div>
          <div class="hero-metrics">
            <div class="hero-total-time mono" id="heroTotalTime">${DateUtils.formatHMS(totalTodaySec)}</div>
            <div class="hero-sub-stat">
              오늘 계획 <strong class="mono">${DateUtils.formatHMFromMin(totalPlannedMin)}</strong>
              ${totalPlannedMin > 0 ? ` · 달성 <strong class="mono" id="heroOverallPct">${overallPct}%</strong>` : ''}
            </div>
          </div>
        </div>

        <div class="live-banner ${activeTimer ? 'active' : ''}" id="liveBanner">
          <span class="pulse-dot"></span>
          <div class="live-info">
            <span class="live-subject" id="liveSubjectName">${activeSubject ? `⚡ ${escapeHtml(activeSubject.name)}` : '준비 완료 · 스타트!'}</span>
            <span class="live-elapsed mono" id="liveSessionElapsed">
              ${activeTimer ? `집중 +${DateUtils.formatHMS(TimerEngine.getActiveSessionElapsedSec())}` : '과목 카드 클릭 시 즉시 측정'}
            </span>
          </div>
          ${activeTimer ? '<button type="button" class="btn btn-primary btn-sm" id="heroStopBtn">정지</button>' : ''}
        </div>
      </div>

      <!-- FOCUS GUARD & ALLOWED STUDY APPS BAR -->
      <div class="focus-guard-bar ${guard.enabled ? 'is-enforced' : ''}" id="focusGuardBar">
        <div class="focus-guard-top">
          <div class="focus-guard-status">
            <span class="badge ${guard.enabled ? 'badge-indigo' : 'badge-slate'}">${guard.enabled ? '🔒 타 앱 차단 원칙 ON' : '🔓 타 앱 차단 OFF'}</span>
            <span style="font-size:12.5px; color:var(--text-secondary); font-weight:500;">
              ${guard.enabled
                ? (activeAllowedApp
                    ? `현재 <strong style="color:var(--success-text);">${escapeHtml(activeAllowedApp.name)}</strong> 사용 허용 중 (공부시간 인정)`
                    : `공부 중 타 앱은 원칙 차단 · 아래 허용 앱 선택 시 공부시간 인정`)
                : '집중 잠금이 꺼져 있어 모든 이탈 시간이 그대로 누적됩니다.'}
            </span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="openAllowedAppsBtn">허용 앱 관리 (${enabledApps.length})</button>
        </div>

        ${guard.enabled ? `
          <div class="focus-guard-apps" id="quickAllowedAppsBar">
            <span style="font-size:11.5px; color:var(--text-muted); margin-right:2px;">허용된 공부 앱:</span>
            ${enabledApps.length === 0
              ? '<span style="font-size:12px; color:var(--text-muted);">허용된 앱 없음 (모든 타 앱 차단)</span>'
              : enabledApps.map((app) => {
                  const isUsing = guard.activeAllowedAppId === app.id;
                  return `
                    <button type="button" class="allowed-app-chip ${isUsing ? 'is-using' : ''}" data-use-allowed-app="${app.id}" title="클릭 후 해당 공부 앱을 사용하면 공부시간으로 인정됩니다">
                      <span>${isUsing ? '✓ ' : ''}${escapeHtml(app.name)}</span>
                      <span style="font-size:10.5px; opacity:0.75;">${escapeHtml(app.category)}</span>
                    </button>
                  `;
                }).join('')}
          </div>
        ` : ''}
      </div>

      ${track.noFixedSubjects && track.notice ? `
        <div class="guard-notice-box" style="margin-top:12px;">
          <strong>${escapeHtml(track.name)} 안내</strong><br />
          ${escapeHtml(track.notice)}
        </div>
      ` : ''}

      <div class="timer-toolbar" style="margin-top:18px;">
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          ${stages.length > 0 ? `
            <div class="seg-control" id="examStageControl" role="tablist" aria-label="세부 분류 전환">
              ${stages.map((st) => `
                <button type="button" class="seg-btn ${stage === st.id ? 'active' : ''}" data-stage="${st.id}">${escapeHtml(st.label)}</button>
              `).join('')}
            </div>
          ` : `
            <div style="font-size:15px; font-weight:700; color:var(--text-primary);">${track.noFixedSubjects ? '공부시간 타이머 (과목 미지정)' : `내 과목 (${subjects.length})`}</div>
          `}
        </div>

        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="timerSwitchTrackBtn">⇄ 트랙 변경</button>
          <button type="button" class="btn btn-secondary btn-sm" id="timerCreateCurriculumBtn">${!Store.canCreateMoreCustomTracks() ? '✎ 내 커리큘럼 변경' : '+ 나만의 커리큘럼'}</button>
          <button type="button" class="btn btn-secondary btn-sm" id="timerManageSubjectsBtn">${track.noFixedSubjects ? '+ 선택 과목 추가' : '+ 과목 추가 / 편집'}</button>
        </div>
      </div>

      ${subjects.length === 0 ? `
        <div class="card empty-state">
          <strong>표시할 과목이 없습니다</strong>
          우측 상단의 [+ 과목 추가 / 편집] 버튼을 눌러 공부할 과목을 추가해 보세요.
        </div>
      ` : `
        <div class="subject-grid" id="subjectGrid">
          ${subjects.map((sub) => {
            const isActive = activeTimer && activeTimer.subjectId === sub.id;
            const studiedSec = TimerEngine.getSubjectSecondsOnDate(today, sub.id);
            const plannedMin = dayRec.subjectPlannedMin[sub.id] || 0;
            const pct = plannedMin > 0 ? Math.min(100, Math.round((studiedSec / (plannedMin * 60)) * 100)) : 0;

            return `
              <div class="subject-card ${isActive ? 'is-active' : ''}" data-subject-id="${sub.id}" role="button" tabindex="0" aria-pressed="${isActive ? 'true' : 'false'}">
                <div class="subject-card-top">
                  <div class="subject-name-wrap">
                    <span class="subject-color-bar" style="background:${sub.color};"></span>
                    <span class="subject-name">${escapeHtml(sub.name)}</span>
                  </div>
                  <span class="subject-state-pill">${isActive ? '● LIVE' : '▶ 시작'}</span>
                </div>

                <div class="subject-time-display mono" data-subject-clock="${sub.id}">
                  ${DateUtils.formatHMS(studiedSec)}
                </div>

                <div class="subject-meta-row">
                  <button type="button" class="subject-plan-btn" data-edit-plan="${sub.id}" title="오늘 계획 시간 설정">
                    오늘 계획 <strong class="mono">${DateUtils.formatHMFromMin(plannedMin)}</strong>
                  </button>
                  <span class="mono" data-subject-pct="${sub.id}">${plannedMin > 0 ? `${pct}%` : '목표 없음'}</span>
                </div>

                <div class="mini-progress-track">
                  <div class="mini-progress-fill ${pct >= 100 ? 'done' : ''}" data-subject-bar="${sub.id}" style="width:${pct}%; background:${pct >= 100 ? 'var(--success)' : sub.color};"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}

      <div class="timer-hint-note">
        <span>과목 카드를 한 번 누르면 즉시 측정이 시작되며, 다른 과목을 누르면 이전 과목 시간이 자동 저장된 뒤 바로 전환됩니다.</span>
        <span>${Store.isPro() ? '✨ 무제한 기록 · 클라우드 동기화 대비 모드' : '무료 플랜: 최근 30일 기록 · 단일 기기 저장'}</span>
      </div>

      ${renderSubjectStatsChart(track, allTrackSubjects, today)}

      ${renderAnalysisSection(track, subjects)}
    `;

    // Bind events
    const heroDdayBtn = container.querySelector('#heroDdayBtn');
    if (heroDdayBtn) {
      heroDdayBtn.addEventListener('click', () => window.ExamLog.App.openDdayModal());
    }

    const statsPeriodCtrl = container.querySelector('#statsPeriodControl');
    if (statsPeriodCtrl) {
      statsPeriodCtrl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-stats-period]');
        if (!btn) return;
        const p = btn.dataset.statsPeriod;
        if ((p === 'month' || p === 'year') && !Store.isPro()) {
          window.ExamLog.App.openPricingModal();
          window.ExamLog.App.showToast('월간·연간 전체 누적 통계는 유료 패스 전용입니다.');
          return;
        }
        statsPeriod = p;
        render(container);
      });
    }

    const csvBtn = container.querySelector('#exportCsvReportBtn');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => {
        if (!Store.isPro()) {
          window.ExamLog.App.openPricingModal();
          window.ExamLog.App.showToast('CSV 리포트 내보내기는 유료 패스 전용입니다.');
          return;
        }
        exportStudyCsv(track, allTrackSubjects);
        window.ExamLog.App.showToast('공부 기록 CSV 리포트를 다운로드했습니다.');
      });
    }

    const stopBtn = container.querySelector('#heroStopBtn');
    if (stopBtn) {
      stopBtn.addEventListener('click', () => {
        TimerEngine.stop();
        window.ExamLog.App.showToast('타이머를 정지하고 공부시간을 누적했습니다.');
      });
    }

    const stageCtrl = container.querySelector('#examStageControl');
    if (stageCtrl) {
      stageCtrl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-stage]');
        if (!btn) return;
        state.profile.activeExamStage = btn.dataset.stage;
        Store.save(true);
      });
    }

    const switchTrackBtn = container.querySelector('#timerSwitchTrackBtn');
    if (switchTrackBtn) {
      switchTrackBtn.addEventListener('click', () => {
        window.ExamLog.App.openSettingsModal();
      });
    }

    const createCurBtn = container.querySelector('#timerCreateCurriculumBtn');
    if (createCurBtn) {
      createCurBtn.addEventListener('click', () => {
        if (!Store.canCreateMoreCustomTracks()) {
          const existing = Store.getCustomTracks()[0];
          if (existing) {
            window.ExamLog.App.openCustomTrackModal(existing.id);
            window.ExamLog.App.showToast('무료 회원은 1개의 커리큘럼을 수정·삭제 후 변경할 수 있습니다.');
            return;
          }
        }
        window.ExamLog.App.openCustomTrackModal();
      });
    }

    const manageBtn = container.querySelector('#timerManageSubjectsBtn');
    if (manageBtn) {
      manageBtn.addEventListener('click', () => {
        window.ExamLog.App.openSettingsModal();
      });
    }

    const allowedAppsBtn = container.querySelector('#openAllowedAppsBtn');
    if (allowedAppsBtn) {
      allowedAppsBtn.addEventListener('click', () => {
        window.ExamLog.App.openAllowedAppsModal();
      });
    }

    const quickAppsBar = container.querySelector('#quickAllowedAppsBar');
    if (quickAppsBar) {
      quickAppsBar.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-use-allowed-app]');
        if (!chip) return;
        const appId = chip.dataset.useAllowedApp;
        const wasActive = state.focusGuard.activeAllowedAppId === appId;
        Store.setActiveAllowedApp(appId);
        const appObj = state.focusGuard.allowedApps.find((a) => a.id === appId);
        if (!wasActive && appObj) {
          window.ExamLog.App.showToast(`'${appObj.name}' 사용 허용 모드 ON (화면 이동 시 공부시간 인정)`);
        } else {
          window.ExamLog.App.showToast('허용 앱 사용 모드를 해제했습니다.');
        }
      });
    }

    const grid = container.querySelector('#subjectGrid');
    if (grid) {
      grid.addEventListener('click', (e) => {
        const planBtn = e.target.closest('[data-edit-plan]');
        if (planBtn) {
          e.stopPropagation();
          window.ExamLog.App.openPlanEditModal(planBtn.dataset.editPlan);
          return;
        }
        const card = e.target.closest('[data-subject-id]');
        if (!card) return;
        handleCardToggle(card.dataset.subjectId);
      });

      grid.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const card = e.target.closest('[data-subject-id]');
        if (!card || e.target.closest('[data-edit-plan]')) return;
        e.preventDefault();
        handleCardToggle(card.dataset.subjectId);
      });
    }

    const openPricingBtn = container.querySelector('#timerOpenPricingBtn');
    if (openPricingBtn) {
      openPricingBtn.addEventListener('click', () => window.ExamLog.App.openPricingModal());
    }
  }

  function renderSubjectStatsChart(track, allTrackSubjects, todayKey) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const TimerEngine = window.ExamLog.TimerEngine;
    const { escapeHtml } = DateUtils;
    const isPro = Store.isPro();

    if (!isPro && (statsPeriod === 'month' || statsPeriod === 'year')) {
      statsPeriod = 'today';
    }

    const items = allTrackSubjects.map((sub) => {
      const sec = getPeriodSubjectSeconds(statsPeriod, todayKey, sub.id);
      return { ...sub, sec };
    });

    const periodLabels = {
      today: '오늘 합계',
      week7: '최근 7일 합계',
      month: '이번 달 합계',
      year: '올해 누적 합계'
    };

    const totalSec = items.reduce((sum, i) => sum + i.sec, 0);
    const ranked = [...items].sort((a, b) => b.sec - a.sec);
    const activeSlices = ranked.filter((i) => i.sec > 0);

    // SVG Donut segments
    const r = 64;
    const C = 2 * Math.PI * r;
    let offsetAcc = 0;
    const donutSegments = activeSlices.map((item) => {
      const frac = item.sec / totalSec;
      const segLen = Math.max(2, frac * C);
      const seg = `
        <circle
          cx="88" cy="88" r="${r}"
          fill="none"
          stroke="${item.color}"
          stroke-width="20"
          stroke-dasharray="${segLen.toFixed(2)} ${C.toFixed(2)}"
          stroke-dashoffset="${(-offsetAcc).toFixed(2)}"
        />
      `;
      offsetAcc += segLen;
      return seg;
    }).join('');

    // Last 7 days bar chart
    const last7 = [];
    for (let i = 6; i >= 0; i--) {
      const dKey = DateUtils.addDays(todayKey, -i);
      const sec = TimerEngine.getTotalSecondsOnDate(dKey, track.id);
      const dow = DateUtils.WEEKDAYS[DateUtils.parseDateKey(dKey).getDay()];
      last7.push({ key: dKey, dow, sec, isToday: dKey === todayKey });
    }
    const maxDaySec = Math.max(60, ...last7.map((d) => d.sec));

    return `
      <section class="card stats-card" aria-label="과목별 공부시간 통계">
        <div class="planner-card-head" style="flex-wrap:wrap; gap:10px;">
          <div>
            <h2 class="planner-card-title">과목별 공부시간 통계</h2>
            <p class="section-subtitle">${escapeHtml(track.name)} 과목 비중과 최근 7일 누적 추이를 확인하세요.</p>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <div class="seg-control" id="statsPeriodControl" style="padding:2px;">
              <button type="button" class="seg-btn ${statsPeriod === 'today' ? 'active' : ''}" data-stats-period="today" style="padding:5px 10px; font-size:12px;">오늘</button>
              <button type="button" class="seg-btn ${statsPeriod === 'week7' ? 'active' : ''}" data-stats-period="week7" style="padding:5px 10px; font-size:12px;">최근 7일</button>
              <button type="button" class="seg-btn ${statsPeriod === 'month' ? 'active' : ''}" data-stats-period="month" style="padding:5px 10px; font-size:12px;">월간${isPro ? '' : ' 🔒'}</button>
              <button type="button" class="seg-btn ${statsPeriod === 'year' ? 'active' : ''}" data-stats-period="year" style="padding:5px 10px; font-size:12px;">연간${isPro ? '' : ' 🔒'}</button>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="exportCsvReportBtn">${isPro ? 'CSV 리포트' : '🔒 CSV 리포트'}</button>
          </div>
        </div>

        <div class="stats-grid">
          <div class="donut-wrap">
            <svg class="donut-svg" viewBox="0 0 176 176">
              <circle cx="88" cy="88" r="${r}" fill="none" stroke="var(--bg-elevated)" stroke-width="20" />
              ${donutSegments}
            </svg>
            <div class="donut-center">
              <span class="donut-center-label">${periodLabels[statsPeriod] || '합계'}</span>
              <span class="donut-center-val mono">${DateUtils.formatHMFromSec(totalSec)}</span>
            </div>
          </div>

          <div class="stats-bars">
            ${ranked.slice(0, 6).map((item) => {
              const pct = totalSec > 0 ? Math.round((item.sec / totalSec) * 100) : 0;
              return `
                <div class="stat-bar-row">
                  <div class="stat-bar-head">
                    <span class="stat-bar-name">
                      <span style="width:8px; height:8px; border-radius:50%; background:${item.color}; flex-shrink:0;"></span>
                      <span>${escapeHtml(item.name)}</span>
                    </span>
                    <span class="stat-bar-nums mono">${DateUtils.formatHMFromSec(item.sec)} (${pct}%)</span>
                  </div>
                  <div class="stat-bar-track">
                    <div class="stat-bar-fill" style="width:${pct}%; background:${item.color};"></div>
                  </div>
                </div>
              `;
            }).join('')}
            ${totalSec === 0 ? '<div style="font-size:12px; color:var(--text-muted);">과목 타이머를 켜면 과목별 비중 차트가 실시간으로 채워집니다.</div>' : ''}
          </div>

          <div class="weekly-mini-chart">
            <div style="display:flex; align-items:center; justify-content:space-between; font-size:12px;">
              <strong style="color:var(--text-primary);">최근 7일 추이</strong>
              <span class="mono" style="color:var(--text-muted);">최고 ${DateUtils.formatHMFromSec(Math.max(...last7.map((d) => d.sec)))}</span>
            </div>
            <div class="weekly-bars-grid">
              ${last7.map((d) => {
                const hPct = d.sec > 0 ? Math.max(10, Math.round((d.sec / maxDaySec) * 100)) : 5;
                return `
                  <div class="day-col" title="${d.key}: ${DateUtils.formatHMFromSec(d.sec)}">
                    <div class="day-bar-wrap">
                      <div class="day-bar ${d.sec > 0 ? 'has-data' : ''} ${d.isToday ? 'is-today' : ''}" style="height:${hPct}%;"></div>
                    </div>
                    <span class="day-col-label ${d.isToday ? 'is-today' : ''}">${d.dow}</span>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderAnalysisSection(track, subjects) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const TimerEngine = window.ExamLog.TimerEngine;
    const { escapeHtml } = DateUtils;

    if (!Store.isPro()) {
      return `
        <div class="pro-lock-box" style="margin-top:16px;">
          <div>
            <div style="font-weight:700; font-size:14px; color:var(--text-primary);">🔒 과목별 편식 · AI 학습 분석</div>
            <div style="font-size:12.5px; color:var(--text-secondary); margin-top:2px;">
              연간 패스(8,000원/년) · 평생 패스(30,000원)에서 무제한 기록, 클라우드 동기화, 과목 편식 진단을 이용할 수 있습니다.
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="timerOpenPricingBtn">요금제 보기</button>
        </div>
      `;
    }

    const weekStart = DateUtils.getWeekStartKey(DateUtils.todayKey());
    const stats = subjects.map((s) => ({
      name: s.name,
      color: s.color,
      sec: TimerEngine.getWeeklySubjectSeconds(weekStart, s.id)
    }));
    const totalSec = stats.reduce((a, b) => a + b.sec, 0);
    const sortedAsc = [...stats].sort((a, b) => a.sec - b.sec);
    const lowest = sortedAsc[0];
    const highest = sortedAsc[sortedAsc.length - 1];

    let insightText = '이번 주 첫 공부 기록을 쌓으면 과목별 편식 여부를 자동으로 진단해 드립니다.';
    if (totalSec > 0 && lowest && highest) {
      const highPct = Math.round((highest.sec / totalSec) * 100);
      if (stats.length > 1 && highPct >= 55) {
        insightText = `이번 주 <strong>${escapeHtml(highest.name)}</strong> 비중이 ${highPct}%로 높습니다. <strong>${escapeHtml(lowest.name)}</strong> 시간을 30분 이상 보충해 과목 편식을 줄여보세요.`;
      } else {
        insightText = `현재 ${escapeHtml(track.name)} 과목 밸런스가 안정적입니다. 상대적으로 비중이 적은 <strong>${escapeHtml(lowest.name)}</strong>을 가볍게 점검해 보세요.`;
      }
    }

    return `
      <div class="pro-insight-card">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="badge badge-indigo">AI 편식 분석</span>
            <strong style="font-size:14px;">이번 주 과목 밸런스 리포트</strong>
          </div>
          <span class="badge ${Store.isLifetime() ? 'badge-gold' : 'badge-emerald'}">${Store.isLifetime() ? '👑 평생 패스' : '연간 패스'}</span>
        </div>
        <p style="font-size:13px; color:var(--text-secondary); line-height:1.55;">${insightText}</p>
      </div>
    `;
  }

  function handleCardToggle(subjectId) {
    const res = window.ExamLog.TimerEngine.startSubject(subjectId);
    const sub = window.ExamLog.Store.findSubjectById(subjectId);
    const name = sub ? sub.name : '과목';

    if (res.action === 'started') {
      window.ExamLog.App.showToast(`${name} 타이머 시작`);
    } else if (res.action === 'switched') {
      window.ExamLog.App.showToast(`이전 과목 누적 완료 → ${name} 시작`);
    } else if (res.action === 'stopped') {
      window.ExamLog.App.showToast(`${name} 공부시간이 누적되었습니다.`);
    }
  }

  /**
   * Lightweight 1-second DOM update to avoid tearing down active hover/focus states.
   */
  function updateLiveDigits(container) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const TimerEngine = window.ExamLog.TimerEngine;
    const state = Store.getState();
    const active = state.activeTimer;
    if (!active) return;

    const today = DateUtils.todayKey();
    const dayRec = Store.getDayRecord(today);

    const heroTotal = container.querySelector('#heroTotalTime');
    if (heroTotal) {
      const totalSec = TimerEngine.getTotalSecondsOnDate(today, state.profile.trackId);
      heroTotal.textContent = DateUtils.formatHMS(totalSec);

      const heroPct = container.querySelector('#heroOverallPct');
      if (heroPct) {
        const allSubs = Store.getAllSubjectsForTrack(state.profile.trackId);
        const totalPlan = allSubs.reduce((sum, s) => sum + (dayRec.subjectPlannedMin[s.id] || 0), 0);
        if (totalPlan > 0) {
          heroPct.textContent = `${Math.min(100, Math.round((totalSec / (totalPlan * 60)) * 100))}%`;
        }
      }
    }

    const sessionEl = container.querySelector('#liveSessionElapsed');
    if (sessionEl) {
      sessionEl.textContent = `집중 +${DateUtils.formatHMS(TimerEngine.getActiveSessionElapsedSec())}`;
    }

    const subClock = container.querySelector(`[data-subject-clock="${active.subjectId}"]`);
    if (subClock) {
      const subSec = TimerEngine.getSubjectSecondsOnDate(today, active.subjectId);
      subClock.textContent = DateUtils.formatHMS(subSec);

      const plannedMin = dayRec.subjectPlannedMin[active.subjectId] || 0;
      if (plannedMin > 0) {
        const pct = Math.min(100, Math.round((subSec / (plannedMin * 60)) * 100));
        const pctEl = container.querySelector(`[data-subject-pct="${active.subjectId}"]`);
        const barEl = container.querySelector(`[data-subject-bar="${active.subjectId}"]`);
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (barEl) {
          barEl.style.width = `${pct}%`;
          if (pct >= 100) barEl.style.background = 'var(--success)';
        }
      }
    }
  }

  window.ExamLog.TimerView = {
    render,
    updateLiveDigits
  };
})();
