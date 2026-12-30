(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  let selectedTrackId = 'cpa';
  let draftAvatarUrl = '';

  function resizeAvatarFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('올바른 이미지 파일이 아닙니다.'));
        img.onload = () => {
          const size = 160;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  function renderAvatarInner(url, nick) {
    const { escapeHtml } = window.ExamLog.DateUtils;
    if (url) {
      return `<img src="${escapeHtml(url)}" alt="프로필 사진" />`;
    }
    return escapeHtml((nick || '갓').slice(0, 1));
  }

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
    draftAvatarUrl = state.profile.avatarUrl || (state.auth && state.auth.photoURL) || '';
    const trackList = Tracks.getTrackList();

    overlay.innerHTML = `
      <div class="onboarding-box">
        <div class="onboarding-head">
          <div class="brand-btn" style="cursor:default;">
            <span class="brand-dot"></span>
            <span>나의 GOD<span style="color:var(--accent);">生</span></span>
          </div>
          <h1>프로필 &amp; 준비 중인 트랙을 설정하세요</h1>
          <p>앱에서 사용할 프로필 사진과 닉네임, 그리고 내 시험 트랙을 선택하면 바로 시작됩니다.</p>
        </div>

        <div class="profile-setup-row">
          <div class="avatar-preview-lg" id="onboardingAvatarPreview">${renderAvatarInner(draftAvatarUrl, state.profile.nickname)}</div>
          <div style="flex:1; min-width:180px;">
            <div style="font-size:13.5px; font-weight:700; color:var(--text-primary);">앱 프로필 사진</div>
            <div style="font-size:12px; color:var(--text-secondary); margin-top:2px;">커뮤니티, 주간 랭킹, 상단 프로필에 표시됩니다.</div>
            <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="onboardingPickPhotoBtn">사진 선택</button>
              <button type="button" class="btn btn-secondary btn-sm" id="onboardingClearPhotoBtn">기본 이니셜</button>
              <input type="file" id="onboardingPhotoInput" accept="image/*" style="display:none;" />
            </div>
          </div>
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

        <div style="text-align:center; font-size:12px; color:var(--text-muted); border-top:1px solid var(--border); padding-top:12px;">
          문의·오류 제보: <a href="mailto:toentersogong0124@gmail.com" style="color:var(--accent); font-weight:700;">toentersogong0124@gmail.com</a> 으로 메일 보내주세요.
        </div>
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

    const photoInput = overlay.querySelector('#onboardingPhotoInput');
    const avatarPreview = overlay.querySelector('#onboardingAvatarPreview');
    const nickInputEl = overlay.querySelector('#onboardingNickname');

    overlay.querySelector('#onboardingPickPhotoBtn').addEventListener('click', () => photoInput.click());
    overlay.querySelector('#onboardingClearPhotoBtn').addEventListener('click', () => {
      draftAvatarUrl = '';
      avatarPreview.innerHTML = renderAvatarInner('', nickInputEl.value);
    });
    photoInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        draftAvatarUrl = await resizeAvatarFile(file);
        avatarPreview.innerHTML = renderAvatarInner(draftAvatarUrl, nickInputEl.value);
      } catch (err) {
        window.ExamLog.App.showToast(err.message || '사진을 불러오지 못했습니다.');
      }
      e.target.value = '';
    });
    nickInputEl.addEventListener('input', () => {
      if (!draftAvatarUrl) {
        avatarPreview.innerHTML = renderAvatarInner('', nickInputEl.value);
      }
    });

    overlay.querySelector('#onboardingForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const nick = nickInputEl.value.trim() || '열공수험생';
      const st = window.ExamLog.Store.getState();
      st.profile.trackId = selectedTrackId;
      st.profile.nickname = nick;
      st.profile.nicknameUpdatedAt = Date.now();
      st.profile.ownerUid = (st.auth && st.auth.uid) || '';
      st.profile.avatarUrl = draftAvatarUrl;
      st.profile.activeExamStage = Tracks.resolveStage(selectedTrackId, null);
      st.profile.onboarded = true;
      window.ExamLog.Store.saveProfileSnapshotForCurrentUser();
      if (window.ExamLog.Firebase && typeof window.ExamLog.Firebase.updateDisplayName === 'function') {
        window.ExamLog.Firebase.updateDisplayName(nick);
      }
      if (window.ExamLog.Auth && typeof window.ExamLog.Auth.saveKnownMember === 'function' && st.auth && st.auth.email) {
        window.ExamLog.Auth.saveKnownMember({
          provider: st.auth.provider,
          uid: st.auth.uid,
          email: st.auth.email,
          name: st.auth.name,
          nickname: nick
        });
      }
      window.ExamLog.Store.save(true);
      overlay.classList.remove('open');
      window.ExamLog.App.showToast(`${Tracks.getTrack(selectedTrackId).name} 트랙으로 시작합니다.`);
    });
  }

  let activeSettingsTab = 'profile'; // 'profile' | 'tracks' | 'comments'

  function formatCommentTimestamp(ts) {
    if (!ts || !Number.isFinite(ts)) return '';
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}.${m}.${day} ${hh}:${mm}`;
  }

  function resolveBoardLabel(trackId) {
    const Store = window.ExamLog.Store;
    const Tracks = window.ExamLog.Tracks;
    if (!trackId) return '커뮤니티';
    const rooms = Store.getPrivateRooms ? Store.getPrivateRooms() : [];
    const room = rooms.find((r) => r.id === trackId);
    if (room) return `🔒 ${room.name}`;
    const track = Tracks && Tracks.getTrack ? Tracks.getTrack(trackId) : null;
    return (track && track.name) || trackId;
  }

  function renderSettingsModal(requestedTab) {
    if (requestedTab && ['profile', 'tracks', 'comments'].includes(requestedTab)) {
      activeSettingsTab = requestedTab;
    }
    const body = document.getElementById('settingsModalBody');
    const titleEl = document.getElementById('settingsModalTitle');
    const Store = window.ExamLog.Store;
    const Tracks = window.ExamLog.Tracks;
    const { escapeHtml } = window.ExamLog.DateUtils;
    const state = Store.getState();
    const currentTrack = Tracks.getTrack(state.profile.trackId);
    const stages = Tracks.getStages(currentTrack.id);
    const manageStage = Tracks.resolveStage(currentTrack.id, state.profile.activeExamStage);
    const activeStageObj = stages.find((s) => s.id === manageStage);
    const subjects = Store.getSubjects(currentTrack.id, manageStage);

    if (titleEl) {
      titleEl.textContent = activeSettingsTab === 'tracks'
        ? '내 설정 · 트랙 & 과목 관리'
        : (activeSettingsTab === 'comments' ? '내 설정 · 내가 쓴 댓글' : '내 설정');
    }

    const nickStatus = Store.getNicknameChangeStatus
      ? Store.getNicknameChangeStatus(state.auth && state.auth.uid, state.auth && state.auth.email)
      : { canChange: true, remainingDays: 0, lastChangedDateStr: '', nextAllowedDateStr: '' };

    body.innerHTML = `
      <div class="seg-control" id="settingsMainTabs" style="align-self:flex-start; flex-wrap:wrap; margin-bottom:2px;">
        <button type="button" class="seg-btn ${activeSettingsTab === 'profile' ? 'active' : ''}" data-settings-tab="profile">👤 내 프로필 · 설정</button>
        <button type="button" class="seg-btn ${activeSettingsTab === 'tracks' ? 'active' : ''}" data-settings-tab="tracks">📚 트랙 · 과목 관리</button>
        <button type="button" class="seg-btn ${activeSettingsTab === 'comments' ? 'active' : ''}" data-settings-tab="comments">💬 내가 쓴 댓글</button>
      </div>

      ${activeSettingsTab === 'profile' ? `
        ${state.auth && state.auth.signedIn ? `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:11px 13px; border-radius:var(--radius-sm); background:var(--bg-elevated); border:1px solid var(--border); flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:9px; min-width:0;">
              ${state.auth.provider === 'kakao' ? `<span style="display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:6px; background:#FEE500; color:#191919;">${window.ExamLog.LandingView.KAKAO_SVG}</span>` : window.ExamLog.LandingView.GOOGLE_G_SVG}
              <div style="min-width:0;">
                <div style="font-size:12px; color:var(--text-muted); display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <span>연결된 ${state.auth.provider === 'kakao' ? '카카오' : 'Google'} 계정</span>
                  ${Store.isAdmin() ? '<span class="badge badge-admin">🛡️ 최고 관리자</span>' : ''}
                  ${Store.isExcellentMember() ? '<span class="badge badge-excellent">🏅 우수회원 (주 40h+)</span>' : ''}
                </div>
                <div style="font-size:13.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(state.auth.email && !state.auth.email.endsWith('.local') ? state.auth.email : (state.profile.nickname || '카카오 회원'))}</div>
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="settingsSignOutBtn">로그아웃 · 첫 화면</button>
          </div>
        ` : ''}

        <div class="profile-setup-row" style="align-items:flex-start;">
          <div class="avatar-preview-lg" id="settingsAvatarPreview">${renderAvatarInner(state.profile.avatarUrl, state.profile.nickname)}</div>
          <div style="flex:1; min-width:210px; display:flex; flex-direction:column; gap:8px;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong style="font-size:15.5px; color:var(--text-primary);">${escapeHtml(state.profile.nickname)}</strong>
              ${nickStatus.canChange
                ? '<span class="badge badge-emerald">✓ 닉네임 변경 가능 (2개월 1회)</span>'
                : `<span class="badge badge-slate">🔒 ${nickStatus.remainingDays}일 뒤 변경 가능</span>`}
            </div>

            <form id="settingsNicknameForm" style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
              <input
                type="text"
                class="input"
                id="settingsNicknameInput"
                value="${escapeHtml(state.profile.nickname || '')}"
                placeholder="앱에서 사용할 닉네임 (최대 16자)"
                maxlength="16"
                style="flex:1; min-width:150px; padding:7px 10px; font-size:13px;"
                ${nickStatus.canChange ? 'required' : 'disabled'}
              />
              <button type="submit" class="btn btn-primary btn-sm" ${nickStatus.canChange ? '' : 'disabled'}>
                ${nickStatus.canChange ? '닉네임 변경' : '변경 제한 중'}
              </button>
            </form>

            <div style="font-size:11.5px; color:var(--text-secondary); line-height:1.5;">
              ${nickStatus.canChange
                ? '우리 앱(커뮤니티·주간 랭킹)에서 사용할 닉네임은 <strong>2개월(60일)에 1회</strong> 변경할 수 있습니다. 변경 즉시 클라우드에 저장되며 향후 60일간 재변경이 제한됩니다.'
                : `닉네임은 <strong>2개월(60일)에 1회</strong>만 변경할 수 있습니다.${nickStatus.lastChangedDateStr ? ` (최근 변경일: ${escapeHtml(nickStatus.lastChangedDateStr)} · ` : ' ('}다음 변경 가능일: <strong>${escapeHtml(nickStatus.nextAllowedDateStr)}</strong> · ${nickStatus.remainingDays}일 남음)`}
            </div>

            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="settingsPickPhotoBtn">프로필 사진 변경</button>
              ${state.profile.avatarUrl ? '<button type="button" class="btn btn-secondary btn-sm" id="settingsClearPhotoBtn">사진 삭제</button>' : ''}
              <input type="file" id="settingsPhotoInput" accept="image/*" style="display:none;" />
            </div>
          </div>
        </div>

        <div class="field-group">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <label class="field-label" style="margin:0;">테마 &amp; 닉네임 꾸미기 뱃지 ${Store.isPro() ? '(프리미엄 전체 개방)' : '(기본 테마 2종 무료 · 다크/뱃지 유료)'}</label>
          </div>
          <div class="chip-bar" id="settingsThemeChips">
            <button type="button" class="chip ${(state.profile.theme || 'crimson') === 'crimson' ? 'active' : ''}" data-pick-theme="crimson">화이트 크림슨</button>
            <button type="button" class="chip ${state.profile.theme === 'paper' ? 'active' : ''}" data-pick-theme="paper">아이보리 페이퍼</button>
            <button type="button" class="chip ${state.profile.theme === 'dark' ? 'active' : ''} ${!Store.isPro() ? 'locked' : ''}" data-pick-theme="dark" data-pro-only="1">🌙 다크모드${Store.isPro() ? '' : ' 🔒'}</button>
            <button type="button" class="chip ${state.profile.theme === 'midnight' ? 'active' : ''} ${!Store.isPro() ? 'locked' : ''}" data-pick-theme="midnight" data-pro-only="1">🌌 딥 미드나잇${Store.isPro() ? '' : ' 🔒'}</button>
          </div>
          <div class="chip-bar" id="settingsBadgeChips" style="margin-top:4px;">
            <span style="font-size:11.5px; color:var(--text-muted);">꾸미기 뱃지:</span>
            ${['', '⚡ 합격예정', '🔥 갓생마스터', '💎 집중장인', '👑 평생회원'].map((b) => `
              <button type="button" class="chip ${(state.profile.customBadge || '') === b ? 'active' : ''} ${b && !Store.isPro() ? 'locked' : ''}" data-pick-badge="${escapeHtml(b)}" data-pro-only="${b ? '1' : '0'}" style="padding:4px 10px; font-size:11.5px;">
                ${b ? `${escapeHtml(b)}${Store.isPro() ? '' : ' 🔒'}` : '없음'}
              </button>
            `).join('')}
          </div>
        </div>

        ${Store.isAdmin() ? `
          <div class="field-group" style="padding:14px; border-radius:var(--radius-md); background:var(--accent-soft); border:1px solid var(--accent-border);">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <label class="field-label" style="margin:0; color:var(--accent);">🛡️ 관리자 패널 — 회원 자격 박탈(차단) 관리</label>
              <button type="button" class="btn btn-secondary btn-sm" id="refreshBansBtn">목록 새로고침</button>
            </div>
            <p style="font-size:12px; color:var(--text-secondary);">
              커뮤니티에서 모든 게시글·댓글을 삭제하거나 작성자 자격을 박탈할 수 있으며, 아래에서 차단 회원을 직접 추가·복구할 수 있습니다.
            </p>
            <form id="manualBanForm" style="display:grid; grid-template-columns:1fr 1fr auto; gap:6px;">
              <input type="email" class="input" id="manualBanEmail" placeholder="차단할 이메일 (예: bad@gmail.com)" required style="font-size:12.5px; padding:7px 9px;" />
              <input type="text" class="input" id="manualBanReason" placeholder="사유 (예: 도배/욕설)" style="font-size:12.5px; padding:7px 9px;" />
              <button type="submit" class="btn btn-danger btn-sm">자격 박탈</button>
            </form>
            <div id="adminBannedListMount" class="subject-manage-list" style="margin-top:4px;"></div>
          </div>
        ` : ''}
      ` : (activeSettingsTab === 'tracks' ? `
        <div class="field-group">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <label class="field-label" style="margin:0;">트랙 변경 &amp; 나만의 커리큘럼 (${Store.isPro() ? '기본 트랙 자유 변경 · 커스텀 무제한' : `기본 트랙 자유 변경 · 내 커리큘럼 ${Store.getCustomTracks().length}/${Store.FREE_CUSTOM_TRACK_LIMIT}개 (수정·삭제 자유)`})</label>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-primary btn-sm" id="settingsCreateCustomTrackBtn">${!Store.canCreateMoreCustomTracks() ? '✎ 내 커리큘럼 수정·변경' : '+ 나만의 커리큘럼 만들기'}</button>
            </div>
          </div>
          <div class="track-grid" id="settingsTrackGrid">
            ${Tracks.getTrackList().map((t) => `
              <div class="track-option-card ${t.id === currentTrack.id ? 'selected' : ''}" data-set-track="${t.id}" role="button" tabindex="0" style="padding:11px 12px; cursor:pointer;">
                <div class="track-option-name" style="font-size:13.5px;">
                  <span>${escapeHtml(t.name)}</span>
                  <div style="display:flex; align-items:center; gap:4px;">
                    ${t.isCustomTrack ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-custom-track="${t.id}" style="padding:1px 6px; font-size:11px;" title="커리큘럼 이름 수정">수정</button><button type="button" class="btn btn-danger btn-sm" data-del-custom-track="${t.id}" style="padding:1px 6px; font-size:11px;" title="커리큘럼 삭제">×</button>` : ''}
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
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  <button type="button" class="btn btn-secondary btn-sm" data-hier-sub="${s.id}">${Store.isPro() ? '세부목차' : '🔒 세부목차'}</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-rename-sub="${s.id}">이름 변경</button>
                  <button type="button" class="btn btn-danger btn-sm" data-delete-sub="${s.id}">삭제</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : `
        <div class="field-group">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <label class="field-label" style="margin:0;">💬 내가 쓴 댓글 모아보기</label>
              <span class="badge badge-indigo mono" id="myCommentsCountBadge">조회 중...</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="refreshMyCommentsBtn">새로고침</button>
          </div>
          <p style="font-size:12px; color:var(--text-secondary); margin:0;">
            모든 트랙·커뮤니티 게시판에 내가 작성한 댓글을 최신순으로 모아 보여줍니다. 원글을 눌러 해당 게시판으로 바로 이동할 수 있습니다.
          </p>
          <div id="myCommentsListMount" style="display:flex; flex-direction:column; gap:8px; margin-top:4px;"></div>
        </div>
      `)}
    `;

    // Main settings tab switch
    const mainTabs = body.querySelector('#settingsMainTabs');
    if (mainTabs) {
      mainTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-settings-tab]');
        if (!btn) return;
        const nextTab = btn.dataset.settingsTab;
        if (nextTab && nextTab !== activeSettingsTab) {
          renderSettingsModal(nextTab);
        }
      });
    }

    // ================= TAB 1: PROFILE / NICKNAME / THEME / ADMIN =================
    if (activeSettingsTab === 'profile') {
      const signOutBtn = body.querySelector('#settingsSignOutBtn');
      if (signOutBtn) {
        signOutBtn.addEventListener('click', () => {
          window.ExamLog.Auth.signOut();
          document.getElementById('settingsModal').classList.remove('open');
          window.ExamLog.LandingView.render();
          window.ExamLog.App.showToast('로그아웃되었습니다.');
        });
      }

      const nickForm = body.querySelector('#settingsNicknameForm');
      if (nickForm) {
        nickForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const input = body.querySelector('#settingsNicknameInput');
          const nextNick = input ? input.value.trim() : '';
          if (!nextNick) return;
          const res = Store.changeNickname({
            uid: state.auth && state.auth.uid,
            email: state.auth && state.auth.email,
            newNickname: nextNick
          });
          if (!res.ok) {
            window.ExamLog.App.showToast(res.error);
            return;
          }
          if (window.ExamLog.Firebase && typeof window.ExamLog.Firebase.updateDisplayName === 'function') {
            window.ExamLog.Firebase.updateDisplayName(res.nickname);
          }
          if (window.ExamLog.Auth && typeof window.ExamLog.Auth.saveKnownMember === 'function' && state.auth && state.auth.email) {
            window.ExamLog.Auth.saveKnownMember({
              provider: state.auth.provider,
              uid: state.auth.uid,
              email: state.auth.email,
              name: state.auth.name,
              nickname: res.nickname
            });
          }
          renderSettingsModal('profile');
          window.ExamLog.App.showToast(`닉네임이 '${res.nickname}'(으)로 변경되었습니다. (다음 변경 가능일: ${res.nextAllowedDateStr})`);
        });
      }

      const settingsPhotoInput = body.querySelector('#settingsPhotoInput');
      const pickPhotoBtn = body.querySelector('#settingsPickPhotoBtn');
      if (pickPhotoBtn && settingsPhotoInput) {
        pickPhotoBtn.addEventListener('click', () => settingsPhotoInput.click());
        settingsPhotoInput.addEventListener('change', async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          try {
            state.profile.avatarUrl = await resizeAvatarFile(file);
            Store.saveProfileSnapshotForCurrentUser();
            Store.save(true);
            renderSettingsModal('profile');
            window.ExamLog.App.showToast('프로필 사진을 변경했습니다.');
          } catch (err) {
            window.ExamLog.App.showToast(err.message || '사진 변경에 실패했습니다.');
          }
          e.target.value = '';
        });
      }

      const settingsClearPhotoBtn = body.querySelector('#settingsClearPhotoBtn');
      if (settingsClearPhotoBtn) {
        settingsClearPhotoBtn.addEventListener('click', () => {
          state.profile.avatarUrl = '';
          Store.saveProfileSnapshotForCurrentUser();
          Store.save(true);
          renderSettingsModal('profile');
          window.ExamLog.App.showToast('기본 이니셜 프로필로 변경했습니다.');
        });
      }

      const themeChips = body.querySelector('#settingsThemeChips');
      if (themeChips) {
        themeChips.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-pick-theme]');
          if (!btn) return;
          if (btn.dataset.proOnly === '1' && !Store.isPro()) {
            document.getElementById('settingsModal').classList.remove('open');
            window.ExamLog.App.openPricingModal();
            window.ExamLog.App.showToast('프리미엄 테마·다크모드는 유료 패스 전용입니다.');
            return;
          }
          Store.setTheme(btn.dataset.pickTheme);
          renderSettingsModal('profile');
          window.ExamLog.App.showToast('테마가 적용되었습니다.');
        });
      }

      const badgeChips = body.querySelector('#settingsBadgeChips');
      if (badgeChips) {
        badgeChips.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-pick-badge]');
          if (!btn) return;
          if (btn.dataset.proOnly === '1' && !Store.isPro()) {
            document.getElementById('settingsModal').classList.remove('open');
            window.ExamLog.App.openPricingModal();
            window.ExamLog.App.showToast('닉네임 꾸미기 뱃지는 유료 패스 전용입니다.');
            return;
          }
          Store.setCustomBadge(btn.dataset.pickBadge);
          renderSettingsModal('profile');
          window.ExamLog.App.showToast('닉네임 꾸미기 뱃지가 반영되었습니다.');
        });
      }

      if (Store.isAdmin()) {
        const mount = body.querySelector('#adminBannedListMount');
        const loadBannedList = async () => {
          if (!mount) return;
          mount.innerHTML = '<div style="font-size:12px; color:var(--text-muted); padding:6px;">불러오는 중...</div>';
          let rows = null;
          if (window.ExamLog.Firebase && window.ExamLog.Firebase.isReady()) {
            rows = await window.ExamLog.Firebase.fetchBannedUsers();
          }
          const list = Array.isArray(rows) ? rows : Store.getLocalBans();
          if (list.length === 0) {
            mount.innerHTML = '<div style="font-size:12px; color:var(--text-muted); padding:6px;">현재 자격 박탈된 회원이 없습니다.</div>';
            return;
          }
          mount.innerHTML = list.map((b) => `
            <div class="subject-manage-row" style="background:var(--bg-surface);">
              <div style="min-width:0;">
                <div style="font-size:12.5px; font-weight:700;">${escapeHtml(b.nickname || b.email || b.id)} ${b.email ? `<span style="font-weight:500; color:var(--text-muted);">(${escapeHtml(b.email)})</span>` : ''}</div>
                <div style="font-size:11.5px; color:var(--danger-text);">사유: ${escapeHtml(b.reason || '운영 정책 위반')}</div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-unban-id="${escapeHtml(b.id)}">자격 복구</button>
            </div>
          `).join('');
        };

        loadBannedList();

        const refreshBtn = body.querySelector('#refreshBansBtn');
        if (refreshBtn) refreshBtn.addEventListener('click', loadBannedList);

        const manualBanForm = body.querySelector('#manualBanForm');
        if (manualBanForm) {
          manualBanForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = body.querySelector('#manualBanEmail').value.trim().toLowerCase();
            const reason = body.querySelector('#manualBanReason').value.trim() || '운영 정책 위반';
            if (!email) return;
            if (window.ExamLog.Firebase && window.ExamLog.Firebase.isAdminEmail(email)) {
              window.ExamLog.App.showToast('관리자 계정은 차단할 수 없습니다.');
              return;
            }
            try {
              let docId = `email_${email}`;
              if (window.ExamLog.Firebase && window.ExamLog.Firebase.isCurrentUserAdmin()) {
                docId = await window.ExamLog.Firebase.banUser({ uid: '', email, nickname: email.split('@')[0], reason });
              }
              Store.addLocalBan({ id: docId, uid: '', email, nickname: email.split('@')[0], reason });
              body.querySelector('#manualBanEmail').value = '';
              body.querySelector('#manualBanReason').value = '';
              loadBannedList();
              window.ExamLog.App.showToast(`${email} 회원 자격을 박탈했습니다.`);
            } catch (err) {
              window.ExamLog.App.showToast(`차단 실패: ${err.message || 'Firestore 규칙을 확인해 주세요.'}`);
            }
          });
        }

        if (mount) {
          mount.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-unban-id]');
            if (!btn) return;
            const id = btn.dataset.unbanId;
            try {
              if (window.ExamLog.Firebase && window.ExamLog.Firebase.isCurrentUserAdmin()) {
                await window.ExamLog.Firebase.unbanUser(id);
              }
              Store.removeLocalBan(id);
              loadBannedList();
              window.ExamLog.App.showToast('회원 자격을 복구(차단 해제)했습니다.');
            } catch (err) {
              window.ExamLog.App.showToast(`복구 실패: ${err.message}`);
            }
          });
        }
      }
      return;
    }

    // ================= TAB 2: TRACKS & SUBJECTS =================
    if (activeSettingsTab === 'tracks') {
      body.querySelector('#settingsCreateCustomTrackBtn').addEventListener('click', () => {
        if (!Store.canCreateMoreCustomTracks()) {
          const existing = Store.getCustomTracks()[0];
          if (existing) {
            window.ExamLog.App.openCustomTrackModal(existing.id);
            window.ExamLog.App.showToast('기존 커리큘럼을 수정하거나 삭제 후 새로 만들 수 있습니다.');
            return;
          }
        }
        document.getElementById('settingsModal').classList.remove('open');
        window.ExamLog.App.openCustomTrackModal();
      });

      body.querySelector('#settingsTrackGrid').addEventListener('click', (e) => {
        const editCustomBtn = e.target.closest('[data-edit-custom-track]');
        if (editCustomBtn) {
          e.stopPropagation();
          const cid = editCustomBtn.dataset.editCustomTrack;
          window.ExamLog.App.openCustomTrackModal(cid);
          return;
        }

        const delCustomBtn = e.target.closest('[data-del-custom-track]');
        if (delCustomBtn) {
          e.stopPropagation();
          if (!confirm('직접 만든 커리큘럼을 삭제할까요?')) return;
          Store.deleteCustomTrack(delCustomBtn.dataset.delCustomTrack);
          renderSettingsModal('tracks');
          window.ExamLog.App.showToast('커리큘럼을 삭제했습니다.');
          return;
        }

        const btn = e.target.closest('[data-set-track]');
        if (!btn) return;
        const nextTrack = btn.dataset.setTrack;
        if (nextTrack === state.profile.trackId) return;

        const targetObj = Tracks.getTrack(nextTrack);
        if (state.activeTimer) {
          window.ExamLog.TimerEngine.stop();
        }
        state.profile.trackId = nextTrack;
        state.profile.activeExamStage = Tracks.resolveStage(nextTrack, null);
        Store.saveProfileSnapshotForCurrentUser();
        Store.save(true);
        renderSettingsModal('tracks');
        window.ExamLog.App.showToast(`${targetObj.name} 트랙으로 변경되었습니다.`);
      });

      const stageTabs = body.querySelector('#settingsStageTabs');
      if (stageTabs) {
        stageTabs.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-stage]');
          if (!btn) return;
          state.profile.activeExamStage = btn.dataset.stage;
          Store.saveProfileSnapshotForCurrentUser();
          Store.save(true);
          renderSettingsModal('tracks');
        });
      }

      body.querySelector('#restorePresetBtn').addEventListener('click', () => {
        Store.restorePresetSubjects(currentTrack.id);
        renderSettingsModal('tracks');
        window.ExamLog.App.showToast('기본 과목 목록을 복원했습니다.');
      });

      body.querySelector('#addSubjectForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const input = body.querySelector('#newSubjectName');
        const name = input.value.trim();
        if (!name) return;
        Store.addCustomSubject(currentTrack.id, manageStage, name);
        input.value = '';
        renderSettingsModal('tracks');
        window.ExamLog.App.showToast(`'${name}' 과목이 추가되었습니다.`);
      });

      body.querySelector('#subjectManageList').addEventListener('click', (e) => {
        const hierBtn = e.target.closest('[data-hier-sub]');
        if (hierBtn) {
          window.ExamLog.App.openSubjectHierarchyModal(hierBtn.dataset.hierSub);
          return;
        }

        const renameBtn = e.target.closest('[data-rename-sub]');
        if (renameBtn) {
          const subId = renameBtn.dataset.renameSub;
          const current = subjects.find((s) => s.id === subId);
          const nextName = prompt('새 과목명을 입력하세요:', current ? current.name : '');
          if (nextName && nextName.trim()) {
            Store.renameSubject(currentTrack.id, manageStage, subId, nextName);
            renderSettingsModal('tracks');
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
          renderSettingsModal('tracks');
          window.ExamLog.App.showToast('과목을 삭제했습니다.');
        }
      });
      return;
    }

    // ================= TAB 3: MY COMMENTS =================
    if (activeSettingsTab === 'comments') {
      const mount = body.querySelector('#myCommentsListMount');
      const countBadge = body.querySelector('#myCommentsCountBadge');
      const refreshBtn = body.querySelector('#refreshMyCommentsBtn');

      const loadMyComments = async () => {
        if (!mount) return;
        mount.innerHTML = '<div class="empty-state" style="padding:20px;">내가 작성한 댓글을 불러오는 중입니다...</div>';
        if (countBadge) countBadge.textContent = '조회 중...';

        const Firebase = window.ExamLog.Firebase;
        const fbUser = Firebase && Firebase.getCurrentUser ? Firebase.getCurrentUser() : null;
        const myUid = (fbUser && fbUser.uid) || (state.auth && state.auth.uid) || '';
        const myEmail = (fbUser && fbUser.email) || (state.auth && state.auth.email) || '';

        let cloudComments = null;
        if (Firebase && typeof Firebase.fetchMyComments === 'function' && Firebase.isReady()) {
          cloudComments = await Firebase.fetchMyComments(myUid, myEmail);
        }
        const localComments = Store.CommunityAPI && typeof Store.CommunityAPI.getMyComments === 'function'
          ? Store.CommunityAPI.getMyComments(myUid, myEmail)
          : [];

        const seenKeys = new Set();
        const combined = [];
        const addItems = (items) => {
          (items || []).forEach((item) => {
            const key = `${item.postId}::${item.id}`;
            if (seenKeys.has(key)) return;
            seenKeys.add(key);
            combined.push(item);
          });
        };
        if (Array.isArray(cloudComments)) addItems(cloudComments);
        addItems(localComments);
        combined.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        if (countBadge) countBadge.textContent = `${combined.length}개`;

        if (combined.length === 0) {
          mount.innerHTML = `
            <div class="empty-state" style="padding:26px 16px; display:flex; flex-direction:column; align-items:center; gap:10px;">
              <div>아직 작성한 댓글이 없습니다.</div>
              <button type="button" class="btn btn-primary btn-sm" id="myCommentsGoCommunityBtn">커뮤니티 둘러보기</button>
            </div>
          `;
          const goBtn = mount.querySelector('#myCommentsGoCommunityBtn');
          if (goBtn) {
            goBtn.addEventListener('click', () => {
              document.getElementById('settingsModal').classList.remove('open');
              window.ExamLog.App.switchTab('community');
            });
          }
          return;
        }

        mount.innerHTML = combined.map((c) => {
          const boardLabel = resolveBoardLabel(c.trackId);
          const snippet = c.postContent.length > 72 ? `${c.postContent.slice(0, 72)}...` : (c.postContent || '(원글 내용 없음)');
          return `
            <div style="padding:12px 14px; border-radius:var(--radius-md); background:var(--bg-base); border:1px solid var(--border); display:flex; flex-direction:column; gap:7px;">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <span class="badge badge-slate">${escapeHtml(boardLabel)}</span>
                  ${c.moderationStatus === 'pending' ? '<span class="badge badge-amber">⏳ 검토 대기</span>' : ''}
                  ${c.commentCount >= 3 ? '<span class="badge badge-slate" title="댓글 3개 이상 달려 토론 보호 상태입니다">🔒 보호됨</span>' : ''}
                </div>
                <span class="mono" style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(formatCommentTimestamp(c.createdAt))}</span>
              </div>

              <div style="font-size:13.5px; font-weight:600; color:var(--text-primary); line-height:1.5; white-space:pre-wrap; word-break:break-word;">${escapeHtml(c.text)}</div>

              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding-top:6px; border-top:1px dashed var(--border); flex-wrap:wrap;">
                <div style="font-size:11.5px; color:var(--text-muted); flex:1; min-width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                  원글 (${escapeHtml(c.postAuthor)}): ${escapeHtml(snippet)}
                </div>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  data-jump-comment-track="${escapeHtml(c.trackId)}"
                  data-jump-comment-post="${escapeHtml(c.postId)}"
                  style="padding:3px 10px; font-size:11.5px;"
                >
                  원글 보러가기 →
                </button>
              </div>
            </div>
          `;
        }).join('');
      };

      loadMyComments();

      if (refreshBtn) refreshBtn.addEventListener('click', loadMyComments);
      if (mount) {
        mount.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-jump-comment-track]');
          if (!btn) return;
          const tId = btn.dataset.jumpCommentTrack;
          const pId = btn.dataset.jumpCommentPost;
          document.getElementById('settingsModal').classList.remove('open');
          if (window.ExamLog.CommunityView && typeof window.ExamLog.CommunityView.openPostBoard === 'function') {
            window.ExamLog.CommunityView.openPostBoard(tId, pId);
          } else {
            window.ExamLog.App.switchTab('community');
          }
        });
      }
    }
  }

  window.ExamLog.OnboardingView = {
    renderOnboarding,
    renderSettingsModal
  };
})();
