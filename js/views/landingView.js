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

  const KAKAO_SVG = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 3C6.48 3 2 6.58 2 11c0 2.83 1.85 5.32 4.64 6.74-.2.74-.74 2.68-.85 3.1-.13.52.19.51.4.37.17-.11 2.64-1.79 3.71-2.51.68.1 1.38.15 2.1.15 5.52 0 10-3.58 10-8s-4.48-8-10-8z"/>
    </svg>
  `;

  const CONSENT_STORAGE_KEY = 'my_godsaeng_terms_agreed_v1';
  const REENTRY_SPLASH_MS = 1400; // 1.4s brief intro splash on every revisit (ready for future brand/fashion campaign slot)

  let splashPhase = 'pending'; // 'pending' | 'showing' | 'done'
  let splashTimerId = null;
  let authMode = null; // 'login' | 'signup' (auto-detected on first signed-out render)
  let showLoginNickEditor = false;
  let lastAuthError = '';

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

  function renderCheckingSplash(overlay) {
    if (overlay.dataset.showingCheckSplash === '1') return;
    overlay.dataset.showingCheckSplash = '1';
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
            <div class="splash-enter-pill">
              <span>로그인 상태 확인 중...</span>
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
  }

  function renderReentrySplash(overlay, state) {
    if (splashPhase === 'done' || splashPhase === 'showing') return;
    splashPhase = 'showing';
    overlay.dataset.showingCheckSplash = '0';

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
    const Auth = window.ExamLog.Auth;
    const { escapeHtml } = window.ExamLog.DateUtils;

    if (state.auth && state.auth.signedIn) {
      authMode = null;
      showLoginNickEditor = false;
      lastAuthError = '';
      if (splashPhase === 'pending') {
        renderReentrySplash(overlay, state);
      } else if (splashPhase === 'done') {
        overlay.classList.remove('open', 'is-fading', 'is-splash-mode');
      }
      return;
    }

    // While Firebase is restoring IndexedDB login session on startup, show splash instead of flashing Sign-Up wall
    if (Auth && typeof Auth.isAuthChecking === 'function' && Auth.isAuthChecking()) {
      renderCheckingSplash(overlay);
      return;
    }

    // Signed out -> show clean returning-login / signup landing screen
    overlay.dataset.showingCheckSplash = '0';
    if (splashTimerId) {
      clearTimeout(splashTimerId);
      splashTimerId = null;
    }
    splashPhase = 'done'; // After signing in fresh from landing, enter directly without repeating splash
    overlay.classList.remove('is-fading', 'is-splash-mode');

    const prevAgreed = localStorage.getItem(CONSENT_STORAGE_KEY) === '1';
    const knownMember = Auth && typeof Auth.getKnownMember === 'function' ? Auth.getKnownMember() : null;
    if (!authMode) {
      authMode = (knownMember || prevAgreed) ? 'login' : 'signup';
    }
    const isLoginMode = authMode === 'login';
    const Store = window.ExamLog.Store;
    const knownSnap = knownMember && Store.getProfileSnapshot
      ? Store.getProfileSnapshot(knownMember.uid, knownMember.email)
      : null;
    const knownNickname = (knownSnap && knownSnap.nickname)
      || (knownMember && (knownMember.nickname || knownMember.name))
      || '';
    const nickCooldown = knownMember && Store.getNicknameChangeStatus
      ? Store.getNicknameChangeStatus(knownMember.uid, knownMember.email)
      : { canChange: true, remainingDays: 0, nextAllowedDateStr: '' };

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
            <!-- MODE SWITCH: EXISTING MEMBER QUICK LOGIN vs NEW SIGN-UP -->
            <div class="landing-mode-tabs" id="landingModeTabs" role="tablist" aria-label="로그인 또는 회원가입 선택">
              <button type="button" class="landing-mode-tab ${isLoginMode ? 'active' : ''}" data-auth-mode="login" role="tab" aria-selected="${isLoginMode}">
                기존 회원 바로 로그인
              </button>
              <button type="button" class="landing-mode-tab ${!isLoginMode ? 'active' : ''}" data-auth-mode="signup" role="tab" aria-selected="${!isLoginMode}">
                신규 회원가입
              </button>
            </div>

            ${isLoginMode ? `
              ${knownMember ? `
                <div class="landing-member-card">
                  <div class="landing-member-head">
                    <div class="landing-member-info">
                      <div class="landing-member-nick">
                        닉네임: <strong>${escapeHtml(knownNickname || '갓생러')}</strong>
                      </div>
                      <div class="landing-member-email">${escapeHtml(knownMember.email && !knownMember.email.endsWith('.local') ? knownMember.email : '카카오 계정')}</div>
                    </div>
                    ${nickCooldown.canChange ? `
                      <button type="button" class="landing-nick-toggle-btn" id="toggleLoginNickBtn">
                        ${showLoginNickEditor ? '닫기' : '닉네임 변경'}
                      </button>
                    ` : `
                      <span class="landing-nick-lock-badge" title="닉네임은 2개월(60일)에 1회만 변경 가능합니다">
                        🔒 ${nickCooldown.remainingDays}일 뒤 변경 가능
                      </span>
                    `}
                  </div>

                  ${!nickCooldown.canChange ? `
                    <div class="landing-nick-cooldown-note">
                      닉네임은 2개월(60일)에 1회만 변경할 수 있습니다. (다음 변경 가능일: <strong>${escapeHtml(nickCooldown.nextAllowedDateStr)}</strong>)
                    </div>
                  ` : (showLoginNickEditor ? `
                    <form id="loginNickChangeForm" class="landing-nick-form">
                      <div class="landing-nick-input-row">
                        <input
                          type="text"
                          class="input"
                          id="loginNewNickInput"
                          value="${escapeHtml(knownNickname)}"
                          placeholder="새 닉네임 입력 (최대 16자)"
                          maxlength="16"
                          required
                          style="padding:7px 10px; font-size:12.5px;"
                        />
                        <button type="submit" class="btn btn-primary btn-sm">변경</button>
                      </div>
                      <div class="landing-nick-cooldown-note">
                        ※ 닉네임을 변경하면 향후 <strong>2개월(60일)</strong> 동안 다시 변경할 수 없으며, 로그인 후 로그아웃할 때까지 동일 닉네임으로 유지됩니다.
                      </div>
                    </form>
                  ` : `
                    <div class="landing-nick-cooldown-note">
                      닉네임 변경은 로그인 화면에서 <strong>2개월에 1회</strong> 가능하며, 로그인 후에는 로그아웃할 때까지 동일 닉네임으로 유지됩니다.
                    </div>
                  `)}
                </div>
              ` : ''}

              <button type="button" class="google-signin-btn" id="googleSignInPopupBtn">
                ${GOOGLE_G_SVG}
                <span id="googleSignInBtnText">Google 아이디로 바로 로그인</span>
              </button>

              <button type="button" class="kakao-signin-btn" id="kakaoSignInBtn">
                ${KAKAO_SVG}
                <span id="kakaoSignInBtnText">카카오로 바로 로그인</span>
              </button>

              ${knownMember ? `
                <button type="button" class="landing-switch-account-btn" id="switchGoogleAccountBtn">
                  다른 Google 계정으로 로그인
                </button>
              ` : ''}

              <div class="landing-autologin-hint">
                ✓ 한 번 로그인하면 로그아웃 전까지 다음 접속부터 자동 로그인됩니다.
              </div>
            ` : `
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

              <button type="button" class="kakao-signin-btn ${prevAgreed ? '' : 'is-pending-consent'}" id="kakaoSignInBtn">
                ${KAKAO_SVG}
                <span id="kakaoSignInBtnText">카카오로 회원가입 · 시작하기</span>
              </button>
            `}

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

    const modeTabs = overlay.querySelector('#landingModeTabs');
    if (modeTabs) {
      modeTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-auth-mode]');
        if (!btn) return;
        const nextMode = btn.dataset.authMode;
        if (nextMode === authMode) return;
        authMode = nextMode;
        lastAuthError = '';
        render();
      });
    }

    const googleBtn = overlay.querySelector('#googleSignInPopupBtn');
    const googleText = overlay.querySelector('#googleSignInBtnText');
    const kakaoBtn = overlay.querySelector('#kakaoSignInBtn');
    const kakaoText = overlay.querySelector('#kakaoSignInBtnText');
    const errEl = overlay.querySelector('#landingAuthError');

    if (Auth && typeof Auth.consumePendingKakaoError === 'function') {
      const kErr = Auth.consumePendingKakaoError();
      if (kErr) lastAuthError = kErr;
    }
    if (lastAuthError && errEl) {
      errEl.textContent = lastAuthError;
      errEl.style.display = 'block';
    }

    const consentCard = overlay.querySelector('#landingConsentCard');
    const allChk = overlay.querySelector('#consentAllChk');
    const termsChk = overlay.querySelector('#consentTermsChk');
    const privacyChk = overlay.querySelector('#consentPrivacyChk');

    if (!isLoginMode && consentCard && allChk && termsChk && privacyChk) {
      const syncConsentUI = () => {
        const both = termsChk.checked && privacyChk.checked;
        allChk.checked = both;
        googleBtn.classList.toggle('is-pending-consent', !both);
        kakaoBtn.classList.toggle('is-pending-consent', !both);
        if (both) {
          consentCard.classList.remove('needs-consent');
          localStorage.setItem(CONSENT_STORAGE_KEY, '1');
        } else {
          localStorage.removeItem(CONSENT_STORAGE_KEY);
        }
      };

      allChk.addEventListener('change', () => {
        termsChk.checked = allChk.checked;
        privacyChk.checked = allChk.checked;
        syncConsentUI();
        if (allChk.checked) {
          lastAuthError = '';
          errEl.style.display = 'none';
        }
      });

      termsChk.addEventListener('change', () => {
        syncConsentUI();
        if (termsChk.checked && privacyChk.checked) {
          lastAuthError = '';
          errEl.style.display = 'none';
        }
      });

      privacyChk.addEventListener('change', () => {
        syncConsentUI();
        if (termsChk.checked && privacyChk.checked) {
          lastAuthError = '';
          errEl.style.display = 'none';
        }
      });

      overlay.querySelectorAll('[data-open-legal]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          window.ExamLog.App.openLegalModal(btn.dataset.openLegal);
        });
      });
    }

    async function handleSocialAuth(provider, extraOpts) {
      if (!isLoginMode && (!termsChk || !privacyChk || !termsChk.checked || !privacyChk.checked)) {
        if (consentCard) {
          consentCard.classList.add('needs-consent');
          consentCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        lastAuthError = '회원가입 및 시작 전에 [필수] 서비스 이용약관과 개인정보 처리방침에 모두 동의해 주세요.';
        errEl.textContent = lastAuthError;
        errEl.style.display = 'block';
        return;
      }

      if (isLoginMode) {
        localStorage.setItem(CONSENT_STORAGE_KEY, '1');
      }

      lastAuthError = '';
      errEl.style.display = 'none';
      googleBtn.disabled = true;
      kakaoBtn.disabled = true;

      const defaultGoogleLabel = isLoginMode ? 'Google 아이디로 바로 로그인' : 'Google 아이디로 회원가입 · 시작하기';
      const defaultKakaoLabel = isLoginMode ? '카카오로 바로 로그인' : '카카오로 회원가입 · 시작하기';

      if (provider === 'kakao') {
        kakaoText.textContent = '카카오 로그인으로 이동 중...';
        window.ExamLog.Auth.signInWithKakao({ forceLogin: Boolean(extraOpts && extraOpts.forceLogin) });
        return;
      }

      googleText.textContent = 'Google 계정 연결 중...';

      const googleOpts = {
        quickLogin: isLoginMode,
        loginHint: (isLoginMode && knownMember && knownMember.provider === 'google' && !(extraOpts && extraOpts.forceSelectAccount))
          ? knownMember.email
          : '',
        forceSelectAccount: Boolean(extraOpts && extraOpts.forceSelectAccount)
      };

      let res = null;
      try {
        res = await window.ExamLog.Auth.signInWithGoogle(googleOpts);
      } catch (err) {
        res = { ok: false, error: `Google 로그인 중 예기치 않은 오류가 발생했습니다. (${(err && err.message) || '다시 시도해 주세요.'})` };
      } finally {
        googleBtn.disabled = false;
        kakaoBtn.disabled = false;
        googleText.textContent = defaultGoogleLabel;
        kakaoText.textContent = defaultKakaoLabel;
      }

      if (!res || !res.ok) {
        lastAuthError = (res && res.error) || 'Google 로그인에 실패했습니다. 다시 시도해 주세요.';
        errEl.textContent = lastAuthError;
        errEl.style.display = 'block';
        return;
      }

      lastAuthError = '';
      overlay.classList.remove('open');
      window.ExamLog.OnboardingView.renderOnboarding();
      window.ExamLog.App.showToast(`${res.user.name}님, Google 계정으로 로그인되었습니다!`);
    }

    googleBtn.addEventListener('click', () => handleSocialAuth('google'));
    kakaoBtn.addEventListener('click', () => handleSocialAuth('kakao'));

    const switchAccBtn = overlay.querySelector('#switchGoogleAccountBtn');
    if (switchAccBtn) {
      switchAccBtn.addEventListener('click', () => handleSocialAuth('google', { forceSelectAccount: true }));
    }

    const toggleLoginNickBtn = overlay.querySelector('#toggleLoginNickBtn');
    if (toggleLoginNickBtn) {
      toggleLoginNickBtn.addEventListener('click', () => {
        showLoginNickEditor = !showLoginNickEditor;
        render();
      });
    }

    const loginNickForm = overlay.querySelector('#loginNickChangeForm');
    if (loginNickForm && knownMember) {
      loginNickForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = overlay.querySelector('#loginNewNickInput');
        const nextNick = input ? input.value.trim() : '';
        if (!nextNick) return;
        if (nextNick === knownNickname) {
          showLoginNickEditor = false;
          render();
          return;
        }
        const res = Store.changeNicknameFromLogin({
          uid: knownMember.uid,
          email: knownMember.email,
          newNickname: nextNick
        });
        if (!res.ok) {
          errEl.textContent = res.error;
          errEl.style.display = 'block';
          return;
        }
        if (Auth && typeof Auth.saveKnownMember === 'function') {
          Auth.saveKnownMember({ ...knownMember, nickname: res.nickname });
        }
        showLoginNickEditor = false;
        errEl.style.display = 'none';
        render();
        window.ExamLog.App.showToast(`닉네임이 '${res.nickname}'(으)로 변경되었습니다. (다음 변경 가능: ${res.nextAllowedDateStr})`);
      });
    }
  }

  window.ExamLog.LandingView = {
    render,
    GOOGLE_G_SVG,
    KAKAO_SVG
  };
})();
