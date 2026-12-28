(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  let activeTab = 'timer'; // 'timer' | 'ranking' | 'planner' | 'community'
  let planEditTargetDate = null;
  let toastTimeout = null;

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
  }

  function openSettingsModal() {
    window.ExamLog.OnboardingView.renderSettingsModal();
    openModal('settingsModal');
  }

  function renderAllowedAppsModal() {
    const body = document.getElementById('allowedAppsModalBody');
    const Store = window.ExamLog.Store;
    const { escapeHtml } = window.ExamLog.DateUtils;
    const state = Store.getState();
    const guard = state.focusGuard;

    body.innerHTML = `
      <div class="guard-notice-box">
        <strong>원칙: 공부 중 다른 핸드폰 앱 사용 차단</strong><br />
        아래에서 사용자가 직접 허락한 <strong>공부 관련 앱</strong>만 화이트리스트로 인정됩니다.
        타이머 화면에서 허용 앱을 선택하고 이동하면 공부시간이 그대로 유지되며, 미허용 이탈 시 복귀할 때 차감 여부를 확인합니다.
        <div style="margin-top:4px; opacity:0.8; font-size:11.5px;">
          * 웹 브라우저 MVP에서는 화면 이탈 감지·시간 검증으로 동작하며, 추후 모바일 앱 패키징 시 OS 앱 잠금 API와 그대로 연동됩니다.
        </div>
      </div>

      <div style="display:flex; align-items:center; justify-content:space-between; padding:10px 12px; border-radius:var(--radius-sm); background:var(--bg-elevated); border:1px solid var(--border);">
        <div>
          <div style="font-weight:700; font-size:13.5px;">타 앱 차단 집중 잠금 모드</div>
          <div style="font-size:12px; color:var(--text-secondary);">공부 타이머 작동 중 허용되지 않은 이탈을 감지합니다.</div>
        </div>
        <button type="button" class="btn ${guard.enabled ? 'btn-primary' : 'btn-secondary'} btn-sm" id="toggleFocusGuardBtn">
          ${guard.enabled ? '🔒 잠금 ON' : '🔓 잠금 OFF'}
        </button>
      </div>

      <form id="addAllowedAppForm" style="display:flex; gap:8px; flex-wrap:wrap;">
        <input type="text" class="input" id="newAllowedAppName" placeholder="허용할 공부 앱 이름 (예: 메가스터디, 안키, 스캔앱)" maxlength="24" style="flex:1; min-width:180px;" required />
        <select class="select" id="newAllowedAppCat" style="width:110px;">
          <option value="필기">필기</option>
          <option value="강의">강의</option>
          <option value="사전">사전</option>
          <option value="교재">교재</option>
          <option value="도구">도구</option>
        </select>
        <button type="submit" class="btn btn-primary">허용 앱 추가</button>
      </form>

      <div class="field-group">
        <div class="field-label">허용 앱 목록 (클릭하여 공부 관련 앱으로 허락/해제)</div>
        <div class="allowed-app-grid" id="allowedAppGrid">
          ${guard.allowedApps.map((app) => `
            <div class="allowed-app-row ${app.enabled ? 'enabled' : ''}" data-toggle-app="${app.id}">
              <div class="allowed-app-left">
                <span class="todo-check" style="${app.enabled ? 'background:var(--success); border-color:var(--success); color:#fff;' : ''}">${app.enabled ? '✓' : ''}</span>
                <div style="min-width:0;">
                  <div class="allowed-app-name">${escapeHtml(app.name)}</div>
                  <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(app.category)} · ${app.enabled ? '허용됨' : '차단됨'}</div>
                </div>
              </div>
              ${!app.isPreset ? `<button type="button" class="btn btn-danger btn-sm" data-del-app="${app.id}" style="padding:2px 7px;">×</button>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    `;

    body.querySelector('#toggleFocusGuardBtn').addEventListener('click', () => {
      Store.setFocusGuardEnabled(!guard.enabled);
      renderAllowedAppsModal();
      showToast(Store.getState().focusGuard.enabled ? '타 앱 차단 원칙을 켰습니다.' : '집중 잠금 모드를 껐습니다.');
    });

    body.querySelector('#addAllowedAppForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = body.querySelector('#newAllowedAppName');
      const catSelect = body.querySelector('#newAllowedAppCat');
      const name = nameInput.value.trim();
      if (!name) return;
      Store.addAllowedApp(name, catSelect.value);
      nameInput.value = '';
      renderAllowedAppsModal();
      showToast(`'${name}' 앱을 공부 허용 앱으로 등록했습니다.`);
    });

    body.querySelector('#allowedAppGrid').addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-del-app]');
      if (delBtn) {
        e.stopPropagation();
        Store.deleteAllowedApp(delBtn.dataset.delApp);
        renderAllowedAppsModal();
        showToast('허용 앱을 삭제했습니다.');
        return;
      }
      const row = e.target.closest('[data-toggle-app]');
      if (row) {
        Store.toggleAllowedApp(row.dataset.toggleApp);
        renderAllowedAppsModal();
      }
    });
  }

  function openAllowedAppsModal() {
    renderAllowedAppsModal();
    openModal('allowedAppsModal');
  }

  function renderPricingModal() {
    const body = document.getElementById('pricingModalBody');
    const Store = window.ExamLog.Store;
    const tier = Store.getTier();
    const isAdmin = Store.isAdmin();

    body.innerHTML = `
      ${isAdmin ? `
        <div class="guard-notice-box" style="margin-bottom:2px; border-color:var(--accent-border); background:var(--accent-soft); color:var(--text-primary);">
          <strong>🛡️ 최고 관리자 계정 자동 개방 중</strong><br />
          관리자 계정은 결제 없이 <strong>커뮤니티 글·댓글 작성·삭제, 회원 관리, 무제한 커스텀 트랙, 다크모드, 전체 통계</strong> 등 모든 기능을 무료로 바로 사용할 수 있습니다.
        </div>
      ` : ''}
      <div class="pricing-grid">
        <div class="pricing-card ${tier === 'free' ? 'is-current' : ''}">
          <div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <strong>무료 (Free)</strong>
              ${tier === 'free' ? '<span class="badge badge-emerald">이용 중</span>' : ''}
            </div>
            <div class="pricing-price mono">0원</div>
            <p style="font-size:12px; color:var(--text-secondary); margin-top:6px;">
              타이머 무제한 · 커뮤니티 글·댓글 전면 무료 · 기본 트랙 자유 변경 · 기본 테마 2종 · 커스텀 1개 · 7일 통계
            </p>
          </div>
          <button type="button" class="btn btn-secondary" data-select-tier="free" ${tier === 'free' ? 'disabled' : ''}>
            ${tier === 'free' ? '현재 플랜' : '무료 플랜으로 전환'}
          </button>
        </div>

        <div class="pricing-card featured ${tier === 'annual' ? 'is-current' : ''}">
          <div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <strong style="color:var(--accent);">연간 패스</strong>
              ${tier === 'annual' ? '<span class="badge badge-emerald">이용 중</span>' : '<span class="badge badge-indigo">추천</span>'}
            </div>
            <div class="pricing-price mono">8,000원 <span>/ 년</span></div>
            <p style="font-size:12px; color:var(--text-secondary); margin-top:6px;">
              광고 전면 제거 · 커스텀 트랙 무제한 · 다크모드/뱃지 · 월간/연간 통계 · CSV 리포트 · 비공개 스터디 방
            </p>
          </div>
          <button type="button" class="btn btn-primary" data-select-tier="annual" ${tier === 'annual' ? 'disabled' : ''}>
            ${tier === 'annual' ? '현재 플랜' : '연간 패스 시작하기'}
          </button>
        </div>

        <div class="pricing-card ${tier === 'lifetime' ? 'is-current' : ''}">
          <div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <strong>평생 패스</strong>
              ${tier === 'lifetime' ? '<span class="badge badge-emerald">이용 중</span>' : '<span class="badge badge-gold">👑 영구 소장</span>'}
            </div>
            <div class="pricing-price mono">30,000원 <span>/ 1회</span></div>
            <p style="font-size:12px; color:var(--text-secondary); margin-top:6px;">
              유료 전체 기능 영구 소장 + <strong>👑 평생 회원 전용 배지</strong>
            </p>
          </div>
          <button type="button" class="btn ${tier === 'lifetime' ? 'btn-secondary' : 'btn-primary'}" data-select-tier="lifetime" ${tier === 'lifetime' ? 'disabled' : ''}>
            ${tier === 'lifetime' ? '현재 플랜' : '평생 패스 소장하기'}
          </button>
        </div>
      </div>

      <div style="overflow-x:auto; border:1px solid var(--border); border-radius:var(--radius-md);">
        <table class="pricing-table">
          <thead>
            <tr>
              <th>구분</th>
              <th>무료 유저 (유입·활성화용)</th>
              <th>유료 유저 (연간 8,000원 / 평생 30,000원)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>핵심 기능</td>
              <td>· 공부 기록·타이머 무제한<br />· <strong>커뮤니티 글·댓글 작성 전면 무료</strong><br />· 기본 커리큘럼(트랙) 이용</td>
              <td>무료 기능 전체 포함 +<br />· <strong>앱 내 광고 전면 제거</strong> (가장 기본)</td>
            </tr>
            <tr>
              <td>커스터마이징</td>
              <td>· 기본 테마 2종<br />· 커스텀 트랙(나만의 커리큘럼) 1개 생성 (수정·삭제 자유)</td>
              <td>· <strong>커스텀 트랙 무제한 생성</strong><br />· 프리미엄 테마 / 다크모드 / 닉네임 꾸미기 뱃지</td>
            </tr>
            <tr>
              <td>통계·데이터</td>
              <td>· 오늘 / 최근 7일 공부 통계만 열람</td>
              <td>· <strong>월간·연간 전체 누적 통계 &amp; 과목별 집중도 분석</strong><br />· 공부 기록 CSV 리포트 내보내기</td>
            </tr>
            <tr>
              <td>소셜·편의</td>
              <td>· 기본 스터디 그룹 1개 참여</td>
              <td>· <strong>비공개 / 소수 정예 스터디 방 생성</strong><br />· 실시간 알림 / D-Day 위젯 커스텀</td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    body.querySelectorAll('[data-select-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTier = btn.dataset.selectTier;
        Store.setMembershipTier(nextTier);
        renderPricingModal();
        const names = { free: '무료 플랜', annual: '연간 패스', lifetime: '👑 평생 패스' };
        showToast(`${names[nextTier]} 권한이 적용되었습니다.`);
      });
    });
  }

  function openPricingModal() {
    renderPricingModal();
    openModal('pricingModal');
  }

  function renderDdayModal() {
    const body = document.getElementById('ddayModalBody');
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const { escapeHtml } = DateUtils;
    const state = Store.getState();
    const ddays = state.ddays || [];

    body.innerHTML = `
      <div class="dday-list" id="ddayModalList">
        ${ddays.length === 0 ? '<div class="empty-state" style="padding:18px;">등록된 D-Day가 없습니다. 아래에서 목표 시험일을 추가해 보세요.</div>' : ddays.map((d) => {
          const info = DateUtils.getDdayInfo(d.targetDate);
          const isActive = d.id === state.activeDdayId;
          return `
            <div class="dday-item-row ${isActive ? 'active' : ''}" data-select-dday="${d.id}">
              <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                <span class="dday-header-badge mono ${info.urgent ? 'urgent' : ''}">${info.badge}</span>
                <div style="min-width:0;">
                  <div style="font-size:13.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(d.title)}</div>
                  <div class="mono" style="font-size:11.5px; color:var(--text-muted);">${info.formatted}</div>
                </div>
              </div>
              <button type="button" class="btn btn-danger btn-sm" data-del-dday="${d.id}" style="padding:3px 8px;">×</button>
            </div>
          `;
        }).join('')}
      </div>

      <form id="addDdayForm" style="display:flex; flex-direction:column; gap:10px; border-top:1px solid var(--border); padding-top:14px;">
        <div class="field-label">새 시험 D-Day 추가</div>
        <input type="text" class="input" id="newDdayTitleInput" placeholder="예: 1차 시험일, 전기기술사 필기, 편입 본고사" maxlength="40" required />
        <div style="display:grid; grid-template-columns:1fr auto; gap:8px;">
          <input type="date" class="input" id="newDdayDateInput" value="${DateUtils.addDays(DateUtils.todayKey(), 60)}" required />
          <button type="submit" class="btn btn-primary">추가 &amp; 대표 설정</button>
        </div>
      </form>
    `;

    body.querySelector('#ddayModalList').addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-del-dday]');
      if (delBtn) {
        e.stopPropagation();
        Store.deleteDday(delBtn.dataset.delDday);
        renderDdayModal();
        showToast('D-Day를 삭제했습니다.');
        return;
      }
      const row = e.target.closest('[data-select-dday]');
      if (row) {
        Store.selectDday(row.dataset.selectDday);
        renderDdayModal();
        showToast('대표 D-Day를 변경했습니다.');
      }
    });

    body.querySelector('#addDdayForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const titleInput = body.querySelector('#newDdayTitleInput');
      const dateInput = body.querySelector('#newDdayDateInput');
      if (!titleInput.value.trim() || !dateInput.value) return;
      Store.addDday(titleInput.value, dateInput.value);
      titleInput.value = '';
      renderDdayModal();
      showToast('새 시험 D-Day가 등록되었습니다.');
    });
  }

  function openDdayModal() {
    renderDdayModal();
    openModal('ddayModal');
  }

  function openCustomTrackModal(editTrackId) {
    const Store = window.ExamLog.Store;
    const existing = editTrackId
      ? Store.getCustomTracks().find((t) => t.id === editTrackId)
      : null;

    const titleEl = document.getElementById('customTrackModalTitle');
    const helperEl = document.getElementById('ctHelperNotice');
    const editIdEl = document.getElementById('ctEditIdInput');
    const nameEl = document.getElementById('ctNameInput');
    const subsEl = document.getElementById('ctSubjectsInput');
    const stagesEl = document.getElementById('ctStagesInput');
    const descEl = document.getElementById('ctDescInput');
    const delBtn = document.getElementById('ctDeleteBtn');
    const submitBtn = document.getElementById('ctSubmitBtn');

    if (existing) {
      const stageList = Array.isArray(existing.stages) ? existing.stages : [];
      const firstBucket = existing.hasStages && stageList[0] ? stageList[0].id : 'all';
      const subNames = ((existing.subjects && existing.subjects[firstBucket]) || []).map((s) => s.name);

      titleEl.textContent = '내 커리큘럼 수정 · 변경';
      helperEl.innerHTML = Store.isPro()
        ? '커리큘럼 이름, 과목 목록, 세부 분류를 자유롭게 수정하거나 삭제할 수 있습니다.'
        : '무료 회원은 나만의 커리큘럼을 <strong>1개</strong> 운영할 수 있으며, 잘못 만들었거나 바꾸고 싶을 때 여기서 <strong>이름·과목·분류를 언제든 무료로 수정하거나 삭제</strong>할 수 있습니다.';
      editIdEl.value = existing.id;
      nameEl.value = existing.name || '';
      subsEl.value = subNames.join(', ');
      stagesEl.value = stageList.map((st) => st.label).join(', ');
      descEl.value = existing.description || '';
      delBtn.style.display = 'inline-flex';
      submitBtn.textContent = '변경 사항 저장';
    } else {
      titleEl.textContent = '나만의 커리큘럼 만들기';
      helperEl.textContent = '기본 제공 트랙 외에 내가 준비하는 시험·자격증·프로젝트 커리큘럼을 직접 만들어 타이머·플래너·랭킹·커뮤니티를 바로 사용할 수 있습니다.';
      editIdEl.value = '';
      nameEl.value = '';
      subsEl.value = '';
      stagesEl.value = '';
      descEl.value = '';
      delBtn.style.display = 'none';
      submitBtn.textContent = '커리큘럼 생성 & 시작';
    }

    openModal('customTrackModal');
    setTimeout(() => nameEl.focus(), 40);
  }

  let ttSelectedColor = 'crimson';
  let ttSelectedDays = new Set([0]);

  function populateTimeSelects() {
    const startSel = document.getElementById('ttStartSelect');
    const endSel = document.getElementById('ttEndSelect');
    if (!startSel || !endSel || startSel.options.length > 0) return;

    for (let m = 0; m < 24 * 60; m += 30) {
      const label = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      startSel.add(new Option(label, String(m)));
    }
    for (let m = 30; m <= 24 * 60; m += 30) {
      const label = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      endSel.add(new Option(label, String(m)));
    }
  }

  function syncTimetableModalChips() {
    document.querySelectorAll('#ttDayChips [data-tt-day]').forEach((btn) => {
      btn.classList.toggle('active', ttSelectedDays.has(Number(btn.dataset.ttDay)));
    });
    document.querySelectorAll('#ttColorPicker [data-tt-color]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ttColor === ttSelectedColor);
    });
  }

  function openTimetableModal({ scope, targetKey, dayIndex = 0, startMin = 9 * 60, endMin = 10 * 60, block = null }) {
    populateTimeSelects();
    const isEdit = Boolean(block);

    document.getElementById('timetableModalTitle').textContent = isEdit
      ? (scope === 'weekly' ? '주간 시간표 블록 수정' : '일간 시간표 블록 수정')
      : (scope === 'weekly' ? '주간 24시간 시간표 블록 추가' : '일간 24시간 시간표 블록 추가');

    document.getElementById('ttScopeInput').value = scope;
    document.getElementById('ttTargetKeyInput').value = targetKey;
    document.getElementById('ttBlockIdInput').value = isEdit ? block.id : '';
    document.getElementById('ttTitleInput').value = isEdit ? block.title : '';
    document.getElementById('ttMemoInput').value = isEdit ? (block.memo || '') : '';
    document.getElementById('ttStartSelect').value = String(isEdit ? block.startMin : startMin);
    document.getElementById('ttEndSelect').value = String(isEdit ? block.endMin : Math.max(startMin + 30, endMin));

    const daysGroup = document.getElementById('ttDaysGroup');
    if (scope === 'weekly') {
      daysGroup.style.display = 'flex';
      ttSelectedDays = new Set([isEdit ? block.dayIndex : dayIndex]);
    } else {
      daysGroup.style.display = 'none';
      ttSelectedDays = new Set([0]);
    }

    const doneWrap = document.getElementById('ttDoneWrap');
    if (scope === 'daily') {
      doneWrap.style.display = 'flex';
      document.getElementById('ttDoneInput').checked = isEdit ? Boolean(block.done) : false;
    } else {
      doneWrap.style.display = 'none';
    }

    ttSelectedColor = isEdit ? (block.color || 'crimson') : 'crimson';
    syncTimetableModalChips();

    document.getElementById('ttDeleteBtn').style.display = isEdit ? 'inline-flex' : 'none';
    openModal('timetableModal');
    setTimeout(() => document.getElementById('ttTitleInput').focus(), 40);
  }

  function handleAwayReturn({ awaySec, subjectId, usedAllowedAppId }) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const { escapeHtml } = DateUtils;
    const state = Store.getState();

    // If user had explicitly toggled an allowed study app before leaving -> auto-approve!
    if (usedAllowedAppId) {
      const allowedApp = state.focusGuard.allowedApps.find((a) => a.id === usedAllowedAppId && a.enabled);
      if (allowedApp) {
        Store.recordAwayLog({
          durationSec: awaySec,
          status: 'allowed',
          appName: allowedApp.name,
          subjectId
        });
        showToast(`'${allowedApp.name}' 사용(${DateUtils.formatHMS(awaySec)}) — 공부시간 인정됨`);
        return;
      }
    }

    // Otherwise show Unapproved Away Guard Modal
    const body = document.getElementById('awayGuardBody');
    const enabledApps = Store.getEnabledAllowedApps();
    const sub = Store.findSubjectById(subjectId);

    body.innerHTML = `
      <div class="away-warning-banner">
        <strong>${escapeHtml(sub ? sub.name : '공부')}</strong> 측정 중 허용 앱 선택 없이
        <strong class="mono">${DateUtils.formatHMS(awaySec)}</strong> 동안 화면을 이탈했습니다.<br />
        원칙상 공부 외 타 앱 사용 시간은 제외됩니다.
      </div>

      ${enabledApps.length > 0 ? `
        <div class="field-group">
          <div class="field-label">허용된 공부 앱 사용이었다면 선택해서 공부시간 인정받기</div>
          <div class="chip-bar" id="awayApproveChips">
            ${enabledApps.map((app) => `
              <button type="button" class="chip" data-approve-app="${app.id}">
                ✓ ${escapeHtml(app.name)} 사용이었음
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div style="display:flex; gap:8px; justify-content:space-between; flex-wrap:wrap; border-top:1px solid var(--border); padding-top:12px;">
        <button type="button" class="btn btn-secondary btn-sm" id="awayManageAppsBtn">허용 앱 설정</button>
        <button type="button" class="btn btn-danger" id="awayExcludeTimeBtn">이탈 시간(${DateUtils.formatHMS(awaySec)}) 제외하고 복귀</button>
      </div>
    `;

    openModal('awayGuardModal');

    const chips = body.querySelector('#awayApproveChips');
    if (chips) {
      chips.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-approve-app]');
        if (!btn) return;
        const app = enabledApps.find((a) => a.id === btn.dataset.approveApp);
        Store.recordAwayLog({
          durationSec: awaySec,
          status: 'allowed',
          appName: app ? app.name : '공부 앱',
          subjectId
        });
        closeModal('awayGuardModal');
        showToast(`'${app ? app.name : '공부 앱'}' 사용으로 인정되어 공부시간이 유지됩니다.`);
      });
    }

    body.querySelector('#awayManageAppsBtn').addEventListener('click', () => {
      closeModal('awayGuardModal');
      openAllowedAppsModal();
    });

    body.querySelector('#awayExcludeTimeBtn').addEventListener('click', () => {
      window.ExamLog.TimerEngine.deductFromActiveSession(awaySec);
      Store.recordAwayLog({
        durationSec: awaySec,
        status: 'excluded',
        appName: '미허용 이탈',
        subjectId
      });
      closeModal('awayGuardModal');
      showToast(`미허용 이탈 ${DateUtils.formatHMS(awaySec)}을 공부시간에서 제외했습니다.`);
    });
  }

  function openPlanEditModal(subjectId, dateKey) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    planEditTargetDate = dateKey || DateUtils.todayKey();

    const sub = Store.findSubjectById(subjectId);
    const rec = Store.getDayRecord(planEditTargetDate);
    const curMin = rec.subjectPlannedMin[subjectId] || 0;

    document.getElementById('planEditSubjectId').value = subjectId;
    document.getElementById('planEditSubjectName').textContent = `${sub ? sub.name : '과목'} (${DateUtils.formatDateDisplay(planEditTargetDate)})`;
    document.getElementById('planEditHours').value = Math.floor(curMin / 60);
    document.getElementById('planEditMins').value = curMin % 60;
    openModal('planEditModal');
  }

  function renderHeader() {
    const Store = window.ExamLog.Store;
    const state = Store.getState();
    const track = window.ExamLog.Tracks.getTrack(state.profile.trackId);
    const tier = Store.getTier();

    const label = document.getElementById('headerTrackLabel');
    if (label) {
      label.textContent = track.name;
    }

    const avatarMount = document.getElementById('headerAvatarMount');
    if (avatarMount) {
      const { escapeHtml } = window.ExamLog.DateUtils;
      if (state.profile.avatarUrl) {
        avatarMount.innerHTML = `<img src="${escapeHtml(state.profile.avatarUrl)}" alt="프로필" />`;
      } else {
        avatarMount.textContent = (state.profile.nickname || '갓').slice(0, 1);
      }
    }

    const planBtn = document.getElementById('headerPlanBtn');
    if (planBtn) {
      if (Store.isAdmin()) {
        planBtn.className = 'plan-pill tier-annual';
        planBtn.textContent = '🛡️ 관리자';
      } else {
        planBtn.className = `plan-pill tier-${tier}`;
        planBtn.textContent = tier === 'lifetime' ? '👑 평생 패스' : (tier === 'annual' ? '연간 패스' : '무료 · 업그레이드');
      }
    }

    const activeDday = Store.getActiveDday();
    const ddayBadge = document.getElementById('headerDdayBadge');
    const ddayTitle = document.getElementById('headerDdayTitle');
    if (ddayBadge && ddayTitle) {
      if (activeDday) {
        const info = window.ExamLog.DateUtils.getDdayInfo(activeDday.targetDate);
        ddayBadge.textContent = info.badge;
        ddayBadge.classList.toggle('urgent', info.urgent);
        ddayTitle.textContent = activeDday.title;
      } else {
        ddayBadge.textContent = 'D-?';
        ddayBadge.classList.remove('urgent');
        ddayTitle.textContent = 'D-Day 설정';
      }
    }

    document.querySelectorAll('#topNav [data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });
    document.querySelectorAll('#mobileNav [data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });
  }

  function renderMain() {
    const mainEl = document.getElementById('mainView');
    if (!mainEl) return;

    renderHeader();

    if (activeTab === 'timer') {
      window.ExamLog.TimerView.render(mainEl);
    } else if (activeTab === 'ranking') {
      window.ExamLog.RankingView.render(mainEl);
    } else if (activeTab === 'planner') {
      window.ExamLog.PlannerView.render(mainEl);
    } else if (activeTab === 'community') {
      window.ExamLog.CommunityView.render(mainEl);
    }
  }

  function switchTab(tab) {
    if (!['timer', 'ranking', 'planner', 'community'].includes(tab)) return;
    activeTab = tab;
    renderMain();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function bindGlobalEvents() {
    document.getElementById('brandHomeBtn').addEventListener('click', () => switchTab('timer'));

    document.getElementById('topNav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (btn) switchTab(btn.dataset.tab);
    });

    document.getElementById('mobileNav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (btn) switchTab(btn.dataset.tab);
    });

    document.getElementById('headerDdayBtn').addEventListener('click', openDdayModal);
    document.getElementById('headerPlanBtn').addEventListener('click', openPricingModal);
    document.getElementById('headerTrackBtn').addEventListener('click', openSettingsModal);
    document.getElementById('openSettingsBtn').addEventListener('click', openSettingsModal);

    // Custom curriculum creator / editor form
    document.getElementById('customTrackForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const editId = document.getElementById('ctEditIdInput').value.trim();
      const name = document.getElementById('ctNameInput').value.trim();
      if (!name) return;

      const payload = {
        name,
        subjectNames: document.getElementById('ctSubjectsInput').value,
        stageNames: document.getElementById('ctStagesInput').value,
        description: document.getElementById('ctDescInput').value
      };

      if (editId) {
        const updated = window.ExamLog.Store.updateCustomTrack(editId, payload);
        if (updated) {
          closeModal('customTrackModal');
          if (document.getElementById('settingsModal').classList.contains('open')) {
            window.ExamLog.OnboardingView.renderSettingsModal();
          }
          showToast(`'${updated.name}' 커리큘럼을 수정했습니다!`);
        }
        return;
      }

      const created = window.ExamLog.Store.createCustomTrack(payload);
      if (created) {
        closeModal('customTrackModal');
        document.getElementById('onboardingOverlay').classList.remove('open');
        if (document.getElementById('settingsModal').classList.contains('open')) {
          window.ExamLog.OnboardingView.renderSettingsModal();
        }
        showToast(`'${created.name}' 나만의 커리큘럼이 생성되었습니다!`);
      }
    });

    document.getElementById('ctDeleteBtn').addEventListener('click', () => {
      const editId = document.getElementById('ctEditIdInput').value.trim();
      if (!editId) return;
      if (!confirm('이 나만의 커리큘럼을 삭제할까요? 삭제 후 새 커리큘럼을 다시 만들 수 있습니다.')) return;
      window.ExamLog.Store.deleteCustomTrack(editId);
      closeModal('customTrackModal');
      if (document.getElementById('settingsModal').classList.contains('open')) {
        window.ExamLog.OnboardingView.renderSettingsModal();
      }
      showToast('커리큘럼을 삭제했습니다. 새 커리큘럼을 만들 수 있습니다.');
    });

    // Quick plan edit modal
    document.getElementById('planQuickPresets').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mins]');
      if (!btn) return;
      const mins = Number(btn.dataset.mins);
      document.getElementById('planEditHours').value = Math.floor(mins / 60);
      document.getElementById('planEditMins').value = mins % 60;
    });

    document.getElementById('planEditForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const subId = document.getElementById('planEditSubjectId').value;
      const h = Math.max(0, Number(document.getElementById('planEditHours').value) || 0);
      const m = Math.max(0, Number(document.getElementById('planEditMins').value) || 0);
      window.ExamLog.Store.setSubjectPlannedMin(planEditTargetDate, subId, h * 60 + m);
      closeModal('planEditModal');
      showToast('계획 시간을 저장했습니다.');
    });

    // 24h Timetable modal events
    document.getElementById('ttDayChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tt-day]');
      if (!btn) return;
      const d = Number(btn.dataset.ttDay);
      const isEdit = Boolean(document.getElementById('ttBlockIdInput').value);
      if (isEdit) {
        ttSelectedDays = new Set([d]);
      } else {
        if (ttSelectedDays.has(d) && ttSelectedDays.size > 1) ttSelectedDays.delete(d);
        else ttSelectedDays.add(d);
      }
      syncTimetableModalChips();
    });

    document.getElementById('ttColorPicker').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tt-color]');
      if (!btn) return;
      ttSelectedColor = btn.dataset.ttColor;
      syncTimetableModalChips();
    });

    document.getElementById('timetableForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const Store = window.ExamLog.Store;
      const DateUtils = window.ExamLog.DateUtils;
      const scope = document.getElementById('ttScopeInput').value;
      const targetKey = document.getElementById('ttTargetKeyInput').value;
      const blockId = document.getElementById('ttBlockIdInput').value;
      const title = document.getElementById('ttTitleInput').value.trim();
      const memo = document.getElementById('ttMemoInput').value.trim();
      const startMin = Number(document.getElementById('ttStartSelect').value);
      const endMin = Number(document.getElementById('ttEndSelect').value);
      const done = document.getElementById('ttDoneInput').checked;

      if (!title) return;
      if (endMin <= startMin) {
        showToast('종료 시각은 시작 시각보다 뒤여야 합니다.');
        return;
      }

      if (scope === 'daily') {
        const rec = Store.getDayRecord(targetKey);
        if (blockId) {
          const idx = rec.timetableBlocks.findIndex((b) => b.id === blockId);
          if (idx !== -1) {
            rec.timetableBlocks[idx] = { ...rec.timetableBlocks[idx], title, startMin, endMin, color: ttSelectedColor, memo, done };
          }
        } else {
          rec.timetableBlocks.push({
            id: DateUtils.uid('dtt'),
            title,
            startMin,
            endMin,
            color: ttSelectedColor,
            memo,
            done
          });
        }
      } else {
        const list = Store.getWeeklyTimetable(targetKey);
        if (blockId) {
          const idx = list.findIndex((b) => b.id === blockId);
          const dayIndex = Array.from(ttSelectedDays)[0] ?? 0;
          if (idx !== -1) {
            list[idx] = { ...list[idx], dayIndex, title, startMin, endMin, color: ttSelectedColor, memo };
          }
        } else {
          Array.from(ttSelectedDays).forEach((dayIndex) => {
            list.push({
              id: DateUtils.uid('wtt'),
              dayIndex,
              title,
              startMin,
              endMin,
              color: ttSelectedColor,
              memo
            });
          });
        }
      }

      Store.save(true);
      closeModal('timetableModal');
      showToast(blockId ? '시간표 블록을 수정했습니다.' : '시간표에 블록을 추가했습니다.');
    });

    document.getElementById('ttDeleteBtn').addEventListener('click', () => {
      const Store = window.ExamLog.Store;
      const scope = document.getElementById('ttScopeInput').value;
      const targetKey = document.getElementById('ttTargetKeyInput').value;
      const blockId = document.getElementById('ttBlockIdInput').value;
      if (!blockId) return;

      if (scope === 'daily') {
        const rec = Store.getDayRecord(targetKey);
        rec.timetableBlocks = rec.timetableBlocks.filter((b) => b.id !== blockId);
      } else {
        const state = Store.getState();
        state.weeklyTimetables[targetKey] = Store.getWeeklyTimetable(targetKey).filter((b) => b.id !== blockId);
      }
      Store.save(true);
      closeModal('timetableModal');
      showToast('시간표 블록을 삭제했습니다.');
    });

    // Export / Import JSON backup
    document.getElementById('exportDataBtn').addEventListener('click', () => {
      const state = window.ExamLog.Store.getState();
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `my-godsaeng-backup-${window.ExamLog.DateUtils.todayKey()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('백업 파일을 다운로드했습니다.');
    });

    document.getElementById('importDataBtn').addEventListener('click', () => {
      document.getElementById('importFileInput').click();
    });

    document.getElementById('importFileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
            throw new Error('Invalid format');
          }
          window.ExamLog.Store.replaceState(parsed);
          window.ExamLog.OnboardingView.renderSettingsModal();
          showToast('백업 데이터를 복원했습니다.');
        } catch {
          showToast('올바른 나의 GOD生 백업 파일이 아닙니다.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Modal closing
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllModals();
    });
  }

  function bootstrap() {
    window.ExamLog.App = {
      showToast,
      switchTab,
      openSettingsModal,
      openAllowedAppsModal,
      openPricingModal,
      openDdayModal,
      openCustomTrackModal,
      openTimetableModal,
      openPlanEditModal
    };

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      let swRefreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (swRefreshing) return;
        swRefreshing = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('./sw.js?v=20261228c').then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }

    if (window.ExamLog.Firebase) {
      window.ExamLog.Firebase.init();
    }
    const savedTheme = (window.ExamLog.Store.getState().profile && window.ExamLog.Store.getState().profile.theme) || 'crimson';
    document.documentElement.setAttribute('data-theme', savedTheme);
    if (window.ExamLog.Auth) {
      window.ExamLog.Auth.initAuthListener();
    }

    bindGlobalEvents();
    window.ExamLog.TimerEngine.init();
    window.ExamLog.TimerEngine.onAwayReturn(handleAwayReturn);

    // Re-render active view when store updates
    window.ExamLog.Store.subscribe(() => {
      window.ExamLog.LandingView.render();
      window.ExamLog.OnboardingView.renderOnboarding();
      renderMain();
    });

    // Lightweight 1-sec live clock update on Timer view
    window.ExamLog.TimerEngine.onTick(() => {
      if (activeTab === 'timer') {
        const mainEl = document.getElementById('mainView');
        if (mainEl) window.ExamLog.TimerView.updateLiveDigits(mainEl);
      }
    });

    window.ExamLog.LandingView.render();
    window.ExamLog.OnboardingView.renderOnboarding();
    renderMain();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
