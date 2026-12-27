(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const GOOGLE_G_SVG = `
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
  `;

  function render() {
    const overlay = document.getElementById('landingOverlay');
    if (!overlay) return;

    const state = window.ExamLog.Store.getState();
    if (state.auth && state.auth.signedIn) {
      overlay.classList.remove('open');
      return;
    }

    overlay.innerHTML = `
      <div class="landing-hero">
        <div class="landing-bg-img" aria-hidden="true"></div>
        <div class="landing-vignette" aria-hidden="true"></div>

        <div class="landing-center-wrap">
          <div class="landing-title-frame">
            <div class="landing-title-kicker">나의</div>
            <h1 class="landing-title-main">GOD<span>生</span></h1>
            <p class="landing-tagline">변화 속에서도 계속 걷는다. 함께</p>
          </div>

          <div class="landing-actions">
            <button type="button" class="google-signin-btn" id="openGoogleAuthBtn">
              ${GOOGLE_G_SVG}
              <span>Google 아이디로 회원가입 · 시작하기</span>
            </button>

            <div class="landing-tracks-line">
              감정평가사 · 회계사 · 노무사 · 계리사 · 변리사 · 기술 엔지니어 · 편입 · 대학생
            </div>
          </div>
        </div>
      </div>

      <!-- GOOGLE SIGN-UP / SIGN-IN MODAL -->
      <div class="modal-backdrop" id="googleAuthModal" role="dialog" aria-modal="true" aria-labelledby="googleAuthModalTitle">
        <div class="modal-card" style="max-width:420px;">
          <div class="modal-header">
            <div style="display:flex; align-items:center; gap:9px;">
              ${GOOGLE_G_SVG}
              <h2 class="modal-title" id="googleAuthModalTitle">Google 계정으로 시작하기</h2>
            </div>
            <button type="button" class="icon-btn" id="closeGoogleAuthBtn" aria-label="닫기">×</button>
          </div>

          <form id="googleAuthForm">
            <div class="modal-body">
              <p style="font-size:12.5px; color:var(--text-secondary); line-height:1.5;">
                Google 이메일로 간편하게 회원가입하고 공부시간, 플래너, 커뮤니티 기록을 시작하세요.
              </p>

              <div class="field-group">
                <label class="field-label" for="googleEmailInput">Google 이메일</label>
                <input
                  type="email"
                  class="input"
                  id="googleEmailInput"
                  placeholder="example@gmail.com"
                  autocomplete="email"
                  required
                />
              </div>

              <div class="field-group">
                <label class="field-label" for="googleNameInput">닉네임 (랭킹 · 커뮤니티 표시)</label>
                <input
                  type="text"
                  class="input"
                  id="googleNameInput"
                  placeholder="예: 갓생수험생"
                  maxlength="16"
                />
              </div>

              <div id="googleAuthError" style="display:none; font-size:12px; color:#fda4af;"></div>

              <div style="font-size:11.5px; color:var(--text-muted); padding:9px 11px; border-radius:var(--radius-sm); background:var(--bg-elevated); border:1px solid var(--border);">
                * 로컬 MVP 모드에서는 입력하신 Google 이메일을 브라우저에 안전하게 저장해 즉시 가입·로그인됩니다.
              </div>
            </div>

            <div class="modal-footer" style="justify-content:space-between;">
              <button type="button" class="btn btn-secondary btn-sm" id="quickDemoGoogleBtn">테스트 계정으로 체험</button>
              <button type="submit" class="btn btn-primary">가입 및 접속</button>
            </div>
          </form>
        </div>
      </div>
    `;

    overlay.classList.add('open');

    const authModal = overlay.querySelector('#googleAuthModal');
    const emailInput = overlay.querySelector('#googleEmailInput');
    const nameInput = overlay.querySelector('#googleNameInput');
    const errEl = overlay.querySelector('#googleAuthError');

    overlay.querySelector('#openGoogleAuthBtn').addEventListener('click', () => {
      errEl.style.display = 'none';
      authModal.classList.add('open');
      setTimeout(() => emailInput.focus(), 40);
    });

    overlay.querySelector('#closeGoogleAuthBtn').addEventListener('click', () => {
      authModal.classList.remove('open');
    });

    authModal.addEventListener('click', (e) => {
      if (e.target === authModal) authModal.classList.remove('open');
    });

    overlay.querySelector('#quickDemoGoogleBtn').addEventListener('click', () => {
      emailInput.value = 'godsaeng.study@gmail.com';
      if (!nameInput.value.trim()) nameInput.value = '갓생러';
      overlay.querySelector('#googleAuthForm').requestSubmit();
    });

    overlay.querySelector('#googleAuthForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const res = window.ExamLog.Auth.signInWithGoogle({
        email: emailInput.value,
        name: nameInput.value
      });
      if (!res.ok) {
        errEl.textContent = res.error;
        errEl.style.display = 'block';
        return;
      }
      authModal.classList.remove('open');
      overlay.classList.remove('open');
      window.ExamLog.OnboardingView.renderOnboarding();
      window.ExamLog.App.showToast('Google 계정으로 로그인되었습니다.');
    });
  }

  window.ExamLog.LandingView = {
    render,
    GOOGLE_G_SVG
  };
})();
