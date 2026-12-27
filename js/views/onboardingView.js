(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  let selectedTrackId = 'cpa';

  function renderOnboarding() {
    const overlay = document.getElementById('onboardingOverlay');
    const state = window.ExamLog.Store.getState();
    const Tracks = window.ExamLog.Tracks;
    const { escapeHtml } = window.ExamLog.DateUtils;

    if (!state.auth || !state.auth.signedIn || state.profile.onboarded) {
      overlay.classList.remove('open');
      return;
    }

    selectedTrackId = state.profile.trackId || 'cpa';
    const trackList = Tracks.getTrackList();

    overlay.innerHTML = `
      <div class="onboarding-box">
        <div class="onboarding-head">
          <div class="brand-btn" style="cursor:default;">
            <span class="brand-dot"></span>
            <span>나의 GOD生</span>
          </div>
          <h1>준비 중인 시험 · 트랙을 선택하세요</h1>
          <p>선택한 분류에 맞춰 1차/2차 기본 과목과 전용 커뮤니티가 자동으로 세팅됩니다. 설정에서 언제든 변경할 수 있어요.</p>
        </div>

        <div class="track-grid" id="onboardingTrackGrid">
          ${trackList.map((t) => `
            <button type="button" class="track-option-card ${t.id === selectedTrackId ? 'selected' : ''}" data-track-id="${t.id}">
              <div class="track-option-name">
                <span>${escapeHtml(t.name)}</span>
                <span class="badge ${t.hasStages ? 'badge-slate' : 'badge-indigo'}">${escapeHtml(t.badgeLabel || (t.hasStages ? '1·2차' : '자유과목'))}</span>
              </div>
              <div class="track-option-desc">${escapeHtml(t.description)}</div>
            </button>
          `).join('')}
          <button type="button" class="track-option-card" id="onboardingCreateCustomTrackBtn" style="border-style:dashed; border-color:var(--accent-border); background:var(--accent-soft);">
            <div class="track-option-name" style="color:var(--accent);">
              <span>+ 나만의 커리큘럼 만들기</span>
            </div>
            <div class="track-option-desc">세무사·공무원·수능 등 나만의 과목표 직접 생성</div>
          </button>
        </div>

        <form class="onboarding-footer" id="onboardingForm">
          <div class="field-group onboarding-nick">
            <label class="field-label" for="onboardingNickname">닉네임 (주간 랭킹 · 커뮤니티 표시)</label>
            <input
              type="text"
              class="input"
              id="onboardingNickname"
              value="${escapeHtml(state.profile.nickname || '')}"
              placeholder="예: 동차합격가자"
              maxlength="16"
              required
            />
          </div>
          <button type="submit" class="btn btn-primary" style="height:40px; padding:0 22px;">시작하기</button>
        </form>
      </div>
    `;

    overlay.classList.add('open');

    overlay.querySelector('#onboardingTrackGrid').addEventListener('click', (e) => {
      if (e.target.closest('#onboardingCreateCustomTrackBtn')) {
        window.ExamLog.App.openCustomTrackModal();
        return;
      }
      const card = e.target.closest('[data-track-id]');
      if (!card) return;
      selectedTrackId = card.dataset.trackId;
      overlay.querySelectorAll('[data-track-id]').forEach((el) => {
        el.classList.toggle('selected', el.dataset.trackId === selectedTrackId);
      });
    });

    overlay.querySelector('#onboardingForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const nick = overlay.querySelector('#onboardingNickname').value.trim() || '열공수험생';
      const st = window.ExamLog.Store.getState();
      st.profile.trackId = selectedTrackId;
      st.profile.nickname = nick;
      st.profile.activeExamStage = Tracks.resolveStage(selectedTrackId, null);
      st.profile.onboarded = true;
      window.ExamLog.Store.save(true);
      overlay.classList.remove('open');
      window.ExamLog.App.showToast(`${Tracks.getTrack(selectedTrackId).name} 트랙으로 시작합니다.`);
    });
  }

  function renderSettingsModal() {
    const body = document.getElementById('settingsModalBody');
    const Store = window.ExamLog.Store;
    const Tracks = window.ExamLog.Tracks;
    const { escapeHtml } = window.ExamLog.DateUtils;
    const state = Store.getState();
    const currentTrack = Tracks.getTrack(state.profile.trackId);
    const stages = Tracks.getStages(currentTrack.id);
    const manageStage = Tracks.resolveStage(currentTrack.id, state.profile.activeExamStage);
    const activeStageObj = stages.find((s) => s.id === manageStage);
    const subjects = Store.getSubjects(currentTrack.id, manageStage);

    body.innerHTML = `
      ${state.auth && state.auth.signedIn ? `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:11px 13px; border-radius:var(--radius-sm); background:var(--bg-elevated); border:1px solid var(--border); flex-wrap:wrap;">
          <div style="display:flex; align-items:center; gap:9px; min-width:0;">
            ${state.auth.provider === 'apple' ? window.ExamLog.LandingView.APPLE_SVG : window.ExamLog.LandingView.GOOGLE_G_SVG}
            <div style="min-width:0;">
              <div style="font-size:12px; color:var(--text-muted);">연결된 ${state.auth.provider === 'apple' ? 'Apple' : 'Google'} 계정</div>
              <div style="font-size:13.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(state.auth.email)}</div>
            </div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="settingsSignOutBtn">로그아웃 · 첫 화면</button>
        </div>
      ` : ''}

      <div class="field-group">
        <label class="field-label" for="settingsNickInput">닉네임</label>
        <div style="display:flex; gap:8px;">
          <input type="text" class="input" id="settingsNickInput" value="${escapeHtml(state.profile.nickname)}" maxlength="16" />
          <button type="button" class="btn btn-secondary" id="saveNickBtn">변경</button>
        </div>
      </div>

      <div class="field-group">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <label class="field-label" style="margin:0;">트랙 &amp; 나만의 커리큘럼 ${Store.isPro() ? '(자유 전환 가능)' : '(무료: 1개 기본 · 나만의 커리큘럼 직접 생성 가능)'}</label>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn btn-primary btn-sm" id="settingsCreateCustomTrackBtn">+ 나만의 커리큘럼 만들기</button>
            ${!Store.isPro() ? '<button type="button" class="btn btn-secondary btn-sm" id="settingsUpgradeTrackBtn">패스 보기</button>' : ''}
          </div>
        </div>
        <div class="track-grid" id="settingsTrackGrid">
          ${Tracks.getTrackList().map((t) => `
            <div class="track-option-card ${t.id === currentTrack.id ? 'selected' : ''}" data-set-track="${t.id}" role="button" tabindex="0" style="padding:11px 12px; cursor:pointer;">
              <div class="track-option-name" style="font-size:13.5px;">
                <span>${escapeHtml(t.name)}</span>
                <div style="display:flex; align-items:center; gap:4px;">
                  ${t.isCustomTrack ? `<span class="badge badge-indigo" style="font-size:10px;">직접생성</span><button type="button" class="btn btn-danger btn-sm" data-del-custom-track="${t.id}" style="padding:1px 6px; font-size:11px;" title="커리큘럼 삭제">×</button>` : ''}
                  ${!t.isCustomTrack && !Store.isPro() && t.id !== currentTrack.id ? '<span style="font-size:11px; color:var(--text-muted);">🔒</span>' : ''}
                </div>
              </div>
              <div class="track-option-desc" style="font-size:11.5px;">${escapeHtml(t.description)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="field-group" style="border-top:1px solid var(--border); padding-top:14px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <label class="field-label" style="margin:0;">
            ${escapeHtml(currentTrack.name)} 과목 관리
            ${activeStageObj ? `(${escapeHtml(activeStageObj.label)})` : ''}
          </label>
          <div style="display:flex; gap:6px; align-items:center;">
            ${stages.length > 0 ? `
              <div class="seg-control" id="settingsStageTabs" style="padding:2px;">
                ${stages.map((st) => `
                  <button type="button" class="seg-btn ${manageStage === st.id ? 'active' : ''}" data-stage="${st.id}" style="padding:4px 10px; font-size:12px;">${escapeHtml(st.shortLabel || st.label)}</button>
                `).join('')}
              </div>
            ` : ''}
            <button type="button" class="btn btn-secondary btn-sm" id="restorePresetBtn">기본 복원</button>
          </div>
        </div>

        <form id="addSubjectForm" style="display:flex; gap:8px; margin-top:4px;">
          <input type="text" class="input" id="newSubjectName" placeholder="새 과목명 입력 (예: 경영조직론, 알고리즘)" maxlength="30" required />
          <button type="submit" class="btn btn-primary">과목 추가</button>
        </form>

        <div class="subject-manage-list" id="subjectManageList">
          ${subjects.length === 0 ? '<div class="empty-state" style="padding:18px;">등록된 과목이 없습니다. 위에서 과목을 추가해 주세요.</div>' : subjects.map((s) => `
            <div class="subject-manage-row" data-sub-id="${s.id}">
              <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                <span class="subject-color-bar" style="background:${s.color}; height:14px;"></span>
                <span style="font-weight:600; font-size:13.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(s.name)}</span>
              </div>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-secondary btn-sm" data-rename-sub="${s.id}">이름 변경</button>
                <button type="button" class="btn btn-danger btn-sm" data-delete-sub="${s.id}">삭제</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    // Bind settings events
    const signOutBtn = body.querySelector('#settingsSignOutBtn');
    if (signOutBtn) {
      signOutBtn.addEventListener('click', () => {
        window.ExamLog.Auth.signOut();
        document.getElementById('settingsModal').classList.remove('open');
        window.ExamLog.LandingView.render();
        window.ExamLog.App.showToast('로그아웃되었습니다.');
      });
    }

    body.querySelector('#saveNickBtn').addEventListener('click', () => {
      const val = body.querySelector('#settingsNickInput').value.trim();
      if (!val) return;
      state.profile.nickname = val;
      Store.save(true);
      window.ExamLog.App.showToast('닉네임을 변경했습니다.');
    });

    body.querySelector('#settingsCreateCustomTrackBtn').addEventListener('click', () => {
      document.getElementById('settingsModal').classList.remove('open');
      window.ExamLog.App.openCustomTrackModal();
    });

    const upgradeTrackBtn = body.querySelector('#settingsUpgradeTrackBtn');
    if (upgradeTrackBtn) {
      upgradeTrackBtn.addEventListener('click', () => {
        document.getElementById('settingsModal').classList.remove('open');
        window.ExamLog.App.openPricingModal();
      });
    }

    body.querySelector('#settingsTrackGrid').addEventListener('click', (e) => {
      const delCustomBtn = e.target.closest('[data-del-custom-track]');
      if (delCustomBtn) {
        e.stopPropagation();
        if (!confirm('직접 만든 커리큘럼을 삭제할까요?')) return;
        Store.deleteCustomTrack(delCustomBtn.dataset.delCustomTrack);
        renderSettingsModal();
        window.ExamLog.App.showToast('커리큘럼을 삭제했습니다.');
        return;
      }

      const btn = e.target.closest('[data-set-track]');
      if (!btn) return;
      const nextTrack = btn.dataset.setTrack;
      if (nextTrack === state.profile.trackId) return;

      const targetObj = Tracks.getTrack(nextTrack);
      if (!Store.isPro() && !targetObj.isCustomTrack) {
        document.getElementById('settingsModal').classList.remove('open');
        window.ExamLog.App.openPricingModal();
        window.ExamLog.App.showToast('멀티 트랙 전환은 연간/평생 패스에서 지원됩니다.');
        return;
      }

      // Save & stop active timer before switching tracks
      if (state.activeTimer) {
        window.ExamLog.TimerEngine.stop();
      }
      state.profile.trackId = nextTrack;
      state.profile.activeExamStage = Tracks.resolveStage(nextTrack, null);
      Store.save(true);
      renderSettingsModal();
      window.ExamLog.App.showToast(`${targetObj.name} 트랙으로 변경되었습니다.`);
    });

    const stageTabs = body.querySelector('#settingsStageTabs');
    if (stageTabs) {
      stageTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-stage]');
        if (!btn) return;
        state.profile.activeExamStage = btn.dataset.stage;
        Store.save(true);
        renderSettingsModal();
      });
    }

    body.querySelector('#restorePresetBtn').addEventListener('click', () => {
      Store.restorePresetSubjects(currentTrack.id);
      renderSettingsModal();
      window.ExamLog.App.showToast('기본 과목 목록을 복원했습니다.');
    });

    body.querySelector('#addSubjectForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = body.querySelector('#newSubjectName');
      const name = input.value.trim();
      if (!name) return;
      Store.addCustomSubject(currentTrack.id, manageStage, name);
      input.value = '';
      renderSettingsModal();
      window.ExamLog.App.showToast(`'${name}' 과목이 추가되었습니다.`);
    });

    body.querySelector('#subjectManageList').addEventListener('click', (e) => {
      const renameBtn = e.target.closest('[data-rename-sub]');
      if (renameBtn) {
        const subId = renameBtn.dataset.renameSub;
        const current = subjects.find((s) => s.id === subId);
        const nextName = prompt('새 과목명을 입력하세요:', current ? current.name : '');
        if (nextName && nextName.trim()) {
          Store.renameSubject(currentTrack.id, manageStage, subId, nextName);
          renderSettingsModal();
          window.ExamLog.App.showToast('과목명을 변경했습니다.');
        }
        return;
      }

      const delBtn = e.target.closest('[data-delete-sub]');
      if (delBtn) {
        const subId = delBtn.dataset.deleteSub;
        if (state.activeTimer && state.activeTimer.subjectId === subId) {
          window.ExamLog.TimerEngine.stop();
        }
        Store.deleteSubject(currentTrack.id, manageStage, subId);
        renderSettingsModal();
        window.ExamLog.App.showToast('과목을 삭제했습니다.');
      }
    });
  }

  window.ExamLog.OnboardingView = {
    renderOnboarding,
    renderSettingsModal
  };
})();
