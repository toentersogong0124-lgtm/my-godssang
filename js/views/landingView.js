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

  const APPLE_SVG = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/>
    </svg>
  `;

  const CONSENT_STORAGE_KEY = 'my_godsaeng_terms_agreed_v1';
  const REENTRY_SPLASH_MS = 1400; // 1.4s brief intro splash on every revisit (ready for future brand/fashion campaign slot)

  let splashPhase = 'pending'; // 'pending' | 'showing' | 'done'
  let splashTimerId = null;

  function dismissSplash(overlay) {
    if (splashTimerId) {
      clearTimeout(splashTimerId);
      splashTimerId = null;
    }
    splashPhase = 'done';
    overlay.classList.add('is-fading');
    setTimeout(() => {
      overlay.classList.remove('open', 'is-fading', 'is-splash-mode');
    }, 320);
  }

  function renderReentrySplash(overlay, state) {
    if (splashPhase === 'done' || splashPhase === 'showing') return;
    splashPhase = 'showing';

    const { escapeHtml } = window.ExamLog.DateUtils;
    const nick = (state.profile && state.profile.nickname) || (state.auth && state.auth.name) || '';

    overlay.innerHTML = `
      <div class="landing-hero" id="reentrySplashTap">
        <div class="landing-bg-img" aria-hidden="true"></div>
        <div class="landing-vignette" aria-hidden="true"></div>

        <div class="landing-center-wrap">
          <div class="landing-title-frame">
            <div class="landing-title-kicker">나의</div>
            <h1 class="landing-title-main">GOD<span>生</span></h1>
            <p class="landing-tagline">변화 속에서도 계속 걷는다. 함께</p>
          </div>

          <div class="landing-actions">
            <!-- Future campaign/fashion sponsor visual slot can be mounted cleanly here -->
            <div class="splash-enter-pill">
              <span>${nick ? `${escapeHtml(nick)}님, 오늘도 함께 걷습니다` : '나의 GOD生 입장 중'}</span>
              <div class="splash-progress-track">
                <div class="splash-progress-fill"></div>
              </div>
            </div>

            <footer class="landing-footer-note">
              <span>문의 시 <a href="mailto:toentersogong0124@gmail.com">toentersogong0124@gmail.com</a> 으로 메일 보내주세요.</span>
            </footer>
          </div>
        </div>
      </div>
    `;

    overlay.classList.remove('is-fading');
    overlay.classList.add('open', 'is-splash-mode');

    splashTimerId = setTimeout(() => {
      dismissSplash(overlay);
    }, REENTRY_SPLASH_MS);
  }

  function render() {
    const overlay = document.getElementById('landingOverlay');
    if (!overlay) return;

    const state = window.ExamLog.Store.getState();
    if (state.auth && state.auth.signedIn) {
      if (splashPhase === 'pending') {
        renderReentrySplash(overlay, state);
      } else if (splashPhase === 'done') {
        overlay.classList.remove('open', 'is-fading', 'is-splash-mode');
      }
      return;
    }

    // Signed out -> show full landing login screen
    if (splashTimerId) {
      clearTimeout(splashTimerId);
      splashTimerId = null;
    }
    splashPhase = 'done'; // After signing in fresh from landing, enter directly without repeating splash
    overlay.classList.remove('is-fading', 'is-splash-mode');

    const prevAgreed = localStorage.getItem(CONSENT_STORAGE_KEY) === '1';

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
            <!-- REQUIRED TERMS & PRIVACY CONSENT BEFORE SIGN-UP -->
            <div class="landing-consent-card" id="landingConsentCard">
              <label class="consent-all-row">
                <input type="checkbox" id="consentAllChk" ${prevAgreed ? 'checked' : ''} />
                <span><strong>필수 약관 전체 동의</strong></span>
              </label>

              <div class="consent-divider"></div>

              <div class="consent-item-row">
                <label class="consent-item-label">
                  <input type="checkbox" id="consentTermsChk" ${prevAgreed ? 'checked' : ''} />
                  <span><strong style="color:var(--accent);">[필수]</strong> 서비스 이용약관 동의</span>
                </label>
                <button type="button" class="consent-view-btn" data-open-legal="terms">전문 보기</button>
              </div>

              <div class="consent-item-row">
                <label class="consent-item-label">
                  <input type="checkbox" id="consentPrivacyChk" ${prevAgreed ? 'checked' : ''} />
                  <span><strong style="color:var(--accent);">[필수]</strong> 개인정보 처리방침 동의</span>
                </label>
                <button type="button" class="consent-view-btn" data-open-legal="privacy">전문 보기</button>
              </div>

              <div class="consent-promise">
                🔒 로그인에 필요한 최소 정보만 사용하며, 운영자는 회원의 개인정보 및 개인 공부 기록을 함부로 열람하거나 제3자에게 제공하지 않습니다.
              </div>
            </div>

            <button type="button" class="google-signin-btn ${prevAgreed ? '' : 'is-pending-consent'}" id="googleSignInPopupBtn">
              ${GOOGLE_G_SVG}
              <span id="googleSignInBtnText">Google 아이디로 회원가입 · 시작하기</span>
            </button>

            <button type="button" class="apple-signin-btn ${prevAgreed ? '' : 'is-pending-consent'}" id="appleSignInPopupBtn">
              ${APPLE_SVG}
              <span id="appleSignInBtnText">Apple 아이디로 회원가입 · 시작하기</span>
            </button>

            <div id="landingAuthError" style="display:none; max-width:380px; width:100%; padding:10px 14px; border-radius:10px; background:rgba(255,241,242,0.96); border:1px solid #fecdd3; color:#be123c; font-size:12.5px; font-weight:600; line-height:1.45;"></div>

            <div class="landing-tracks-line">
              감정평가사 · 회계사 · 노무사 · 계리사 · 변리사 · 기술 엔지니어 · 편입 · 대학생
            </div>

            <footer class="landing-footer-note">
              <span>문의 시 <a href="mailto:toentersogong0124@gmail.com">toentersogong0124@gmail.com</a> 으로 메일 보내주세요.</span>
            </footer>
          </div>
        </div>
      </div>
    `;

    overlay.classList.add('open');

    const consentCard = overlay.querySelector('#landingConsentCard');
    const allChk = overlay.querySelector('#consentAllChk');
    const termsChk = overlay.querySelector('#consentTermsChk');
    const privacyChk = overlay.querySelector('#consentPrivacyChk');
    const googleBtn = overlay.querySelector('#googleSignInPopupBtn');
    const googleText = overlay.querySelector('#googleSignInBtnText');
    const appleBtn = overlay.querySelector('#appleSignInPopupBtn');
    const appleText = overlay.querySelector('#appleSignInBtnText');
    const errEl = overlay.querySelector('#landingAuthError');

    function syncConsentUI() {
      const both = termsChk.checked && privacyChk.checked;
      allChk.checked = both;
      googleBtn.classList.toggle('is-pending-consent', !both);
      appleBtn.classList.toggle('is-pending-consent', !both);
      if (both) {
        consentCard.classList.remove('needs-consent');
        localStorage.setItem(CONSENT_STORAGE_KEY, '1');
      } else {
        localStorage.removeItem(CONSENT_STORAGE_KEY);
      }
    }

    allChk.addEventListener('change', () => {
      termsChk.checked = allChk.checked;
      privacyChk.checked = allChk.checked;
      syncConsentUI();
      if (allChk.checked) errEl.style.display = 'none';
    });

    termsChk.addEventListener('change', () => {
      syncConsentUI();
      if (termsChk.checked && privacyChk.checked) errEl.style.display = 'none';
    });

    privacyChk.addEventListener('change', () => {
      syncConsentUI();
      if (termsChk.checked && privacyChk.checked) errEl.style.display = 'none';
    });

    overlay.querySelectorAll('[data-open-legal]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        window.ExamLog.App.openLegalModal(btn.dataset.openLegal);
      });
    });

    async function handleSocialAuth(provider) {
      if (!termsChk.checked || !privacyChk.checked) {
        consentCard.classList.add('needs-consent');
        errEl.textContent = '회원가입 및 시작 전에 [필수] 서비스 이용약관과 개인정보 처리방침에 모두 동의해 주세요.';
        errEl.style.display = 'block';
        consentCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      errEl.style.display = 'none';
      googleBtn.disabled = true;
      appleBtn.disabled = true;

      if (provider === 'google') googleText.textContent = 'Google 계정 연결 중...';
      else appleText.textContent = 'Apple 계정 연결 중...';

      const res = provider === 'google'
        ? await window.ExamLog.Auth.signInWithGoogle()
        : await window.ExamLog.Auth.signInWithApple();

      googleBtn.disabled = false;
      appleBtn.disabled = false;
      googleText.textContent = 'Google 아이디로 회원가입 · 시작하기';
      appleText.textContent = 'Apple 아이디로 회원가입 · 시작하기';

      if (!res.ok) {
        errEl.textContent = res.error;
        errEl.style.display = 'block';
        return;
      }

      overlay.classList.remove('open');
      window.ExamLog.OnboardingView.renderOnboarding();
      window.ExamLog.App.showToast(`${res.user.name}님, ${provider === 'apple' ? 'Apple' : 'Google'} 계정으로 로그인되었습니다!`);
    }

    googleBtn.addEventListener('click', () => handleSocialAuth('google'));
    appleBtn.addEventListener('click', () => handleSocialAuth('apple'));
  }

  window.ExamLog.LandingView = {
    render,
    GOOGLE_G_SVG,
    APPLE_SVG
  };
})();
