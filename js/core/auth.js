(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const KNOWN_MEMBER_KEY = 'my_godsaeng_known_member_v1';

  let currentBanInfo = null;
  let unsubscribeMembership = null;
  let membershipSubscribedUid = null;
  let authResolved = false;
  let interactiveAuthInProgress = false;
  let kakaoAuthInProgress = Boolean(typeof window !== 'undefined' && window.location && String(window.location.hash || '').startsWith('#kakao_auth='));

  function saveKnownMember(user) {
    if (!user || !user.email) return;
    try {
      const prev = getKnownMember() || {};
      const Store = window.ExamLog.Store;
      const snap = Store && typeof Store.getProfileSnapshot === 'function'
        ? Store.getProfileSnapshot(user.uid || prev.uid, user.email)
        : null;
      const resolvedNick = (snap && snap.nickname)
        || user.nickname
        || (Store && Store.getState().profile && Store.getState().profile.onboarded ? Store.getState().profile.nickname : '')
        || user.name
        || prev.nickname
        || '';
      localStorage.setItem(KNOWN_MEMBER_KEY, JSON.stringify({
        provider: user.provider || prev.provider || 'google',
        uid: user.uid || prev.uid || '',
        email: user.email,
        name: user.name || prev.name || '',
        nickname: resolvedNick
      }));
    } catch {
      // ignore storage errors
    }
  }

  function getKnownMember() {
    try {
      const raw = localStorage.getItem(KNOWN_MEMBER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.email ? parsed : null;
    } catch {
      return null;
    }
  }

  function isAuthChecking() {
    return !authResolved || kakaoAuthInProgress;
  }

  function isAuthBusy() {
    return kakaoAuthInProgress || interactiveAuthInProgress;
  }

  function stopMembershipListener() {
    if (unsubscribeMembership) {
      unsubscribeMembership();
      unsubscribeMembership = null;
    }
    membershipSubscribedUid = null;
  }

  function startMembershipListener(uid) {
    const Firebase = window.ExamLog.Firebase;
    const Store = window.ExamLog.Store;
    if (!Firebase || !Firebase.subscribeMembership || !uid) return;
    if (membershipSubscribedUid === uid && unsubscribeMembership) return;
    stopMembershipListener();
    membershipSubscribedUid = uid;
    unsubscribeMembership = Firebase.subscribeMembership(uid, (info) => {
      if (!info) return;
      if (info.exists) {
        if (Store.getTier() !== info.tier) {
          Store.setMembershipTier(info.tier);
        }
      }
    });
  }

  function renderBannedScreen(banInfo) {
    const overlay = document.getElementById('bannedOverlay');
    if (!overlay) return;
    if (!banInfo) {
      overlay.classList.remove('open');
      return;
    }
    const { escapeHtml } = window.ExamLog.DateUtils;
    overlay.innerHTML = `
      <div class="onboarding-box" style="max-width:460px; text-align:center; gap:16px;">
        <div style="font-size:36px;">⛔</div>
        <h1 style="font-size:20px; font-weight:800;">회원 자격이 정지(박탈)된 계정입니다</h1>
        <p style="font-size:13.5px; color:var(--text-secondary); line-height:1.6;">
          관리자에 의해 서비스 이용 권한이 제한되었습니다.<br />
          <strong style="color:var(--danger-text);">사유: ${escapeHtml(banInfo.reason || '운영 정책 위반')}</strong>
        </p>
        <button type="button" class="btn btn-primary" id="bannedSignOutBtn">로그아웃하고 첫 화면으로</button>
      </div>
    `;
    overlay.classList.add('open');
    overlay.querySelector('#bannedSignOutBtn').addEventListener('click', async () => {
      currentBanInfo = null;
      overlay.classList.remove('open');
      await signOut();
    });
  }

  let pendingKakaoError = '';

  function getKakaoErrorMessage(code) {
    if (code === 'not_configured') {
      return '카카오 로그인 API 키(KAKAO_REST_API_KEY)가 아직 Vercel 환경변수에 설정되지 않았습니다.';
    }
    if (code === 'cancelled') {
      return '카카오 로그인이 취소되었습니다. 다시 눌러 진행해 주세요.';
    }
    if (code === 'invalid_state') {
      return '로그인 보안 검증이 만료되었습니다. 카카오 로그인을 다시 시도해 주세요.';
    }
    if (code === 'token_failed' || code === 'profile_failed') {
      return '카카오 인증 정보를 불러오지 못했습니다. 카카오 개발자센터의 Redirect URI 설정을 확인해 주세요.';
    }
    return '카카오 로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  }

  function consumePendingKakaoError() {
    const msg = pendingKakaoError;
    pendingKakaoError = '';
    return msg;
  }

  async function processKakaoCallbackInUrl(explicitUrl) {
    const Firebase = window.ExamLog.Firebase;
    const Store = window.ExamLog.Store;
    const isDeepLink = Boolean(explicitUrl);
    const targetHref = explicitUrl || window.location.href;

    // 1. Check query string error (?kakao_error=...)
    let hash = '';
    try {
      const url = new URL(targetHref);
      const errCode = url.searchParams.get('kakao_error');
      hash = url.hash || '';
      if (errCode) {
        pendingKakaoError = getKakaoErrorMessage(errCode);
        if (!isDeepLink) {
          url.searchParams.delete('kakao_error');
          window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
        }
      }
    } catch {
      const hashIdx = String(targetHref).indexOf('#');
      if (hashIdx !== -1) hash = String(targetHref).slice(hashIdx);
    }

    // 2. Check hash fragment (#kakao_auth=...)
    if (!hash.startsWith('#kakao_auth=')) return false;

    const encoded = hash.slice('#kakao_auth='.length);
    let payload = null;
    try {
      payload = JSON.parse(decodeURIComponent(encoded));
    } catch {
      pendingKakaoError = '카카오 로그인 응답을 해석하지 못했습니다. 다시 시도해 주세요.';
      if (!isDeepLink) {
        try {
          window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
        } catch {}
      }
      return false;
    }

    if (!payload || !payload.token || !Firebase || !Firebase.isReady()) {
      pendingKakaoError = '카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.';
      if (!isDeepLink) {
        try {
          window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
        } catch {}
      }
      return false;
    }

    const res = await Firebase.signInWithKakaoCustomToken(payload);
    if (!isDeepLink) {
      try {
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      } catch {
        // ignore
      }
    }
    if (!res.ok) {
      pendingKakaoError = res.error || '카카오 로그인에 실패했습니다.';
      return false;
    }

    const ban = await Firebase.checkUserBanStatus(res.user.uid, res.user.email);
    if (ban) {
      currentBanInfo = ban;
      renderBannedScreen(ban);
      return true;
    }

    Store.setAuthUser({
      provider: 'kakao',
      uid: res.user.uid,
      email: res.user.email,
      name: res.user.name,
      photoURL: res.user.photoURL,
      isReturningUser: Boolean(res.user.isReturningUser)
    });
    if (typeof Store.syncFromCloud === 'function') {
      await Store.syncFromCloud(res.user.uid);
    }
    const finalNick = Store.getState().profile.nickname;
    if (finalNick && Store.getState().profile.onboarded && Firebase.updateDisplayName) {
      Firebase.updateDisplayName(finalNick);
    }
    saveKnownMember({ ...res.user, nickname: finalNick });
    if (window.ExamLog.App) {
      window.ExamLog.App.showToast(`${finalNick || res.user.name}님, 카카오 계정으로 로그인되었습니다!`);
    }
    return true;
  }

  async function handleNativeDeepLink(url) {
    if (!url) return false;
    kakaoAuthInProgress = true;
    interactiveAuthInProgress = true;
    try {
      const ok = await processKakaoCallbackInUrl(url);
      return ok;
    } finally {
      kakaoAuthInProgress = false;
      interactiveAuthInProgress = false;
      if (window.ExamLog.LandingView) {
        window.ExamLog.LandingView.render();
      }
    }
  }

  function initAuthListener() {
    const Firebase = window.ExamLog.Firebase;
    const Store = window.ExamLog.Store;
    if (!Firebase || !Firebase.isReady()) {
      authResolved = true;
      return;
    }

    // Complete Kakao OAuth callback immediately if returning from /api/kakao-callback
    processKakaoCallbackInUrl().finally(() => {
      kakaoAuthInProgress = false;
      if (window.ExamLog.LandingView) {
        window.ExamLog.LandingView.render();
      }
    });

    // Safety fallback so initial auth check never hangs if network/SDK stalls
    const authCheckFallback = setTimeout(() => {
      if (!authResolved) {
        authResolved = true;
        if (window.ExamLog.LandingView) window.ExamLog.LandingView.render();
      }
    }, 2500);

    Firebase.resolveRedirectResult().then((res) => {
      if (res && !res.ok && res.error) {
        pendingKakaoError = res.error;
        if (window.ExamLog.LandingView) {
          window.ExamLog.LandingView.render();
        } else if (window.ExamLog.App) {
          window.ExamLog.App.showToast(res.error);
        }
      }
    });

    Firebase.onAuthStateChanged(async (user) => {
      const wasChecking = !authResolved;
      authResolved = true;
      clearTimeout(authCheckFallback);

      const state = Store.getState();
      if (user) {
        saveKnownMember(user);
        const ban = await Firebase.checkUserBanStatus(user.uid, user.email);
        if (ban) {
          currentBanInfo = ban;
          renderBannedScreen(ban);
          return;
        }
        currentBanInfo = null;
        renderBannedScreen(null);

        if (!state.auth.signedIn || state.auth.uid !== user.uid || state.auth.email !== user.email) {
          Store.setAuthUser({
            provider: user.provider || 'google',
            uid: user.uid,
            email: user.email,
            name: user.name,
            photoURL: user.photoURL,
            isReturningUser: Boolean(user.isReturningUser)
          });
        } else {
          // Re-notify listeners without bumping user updatedAt before cloud sync
          Store.save(true, { skipCloud: true, skipTimestamp: true });
        }

        // Sync tracks, subjects, settings, and accumulated study time from/to cloud
        if (typeof Store.syncFromCloud === 'function') {
          await Store.syncFromCloud(user.uid);
        }

        const syncedNick = Store.getState().profile && Store.getState().profile.nickname;
        if (syncedNick && Store.getState().profile.onboarded && Firebase.updateDisplayName) {
          Firebase.updateDisplayName(syncedNick);
        }
        saveKnownMember({ ...user, nickname: syncedNick });
        startMembershipListener(user.uid);
        if (window.ExamLog.App && typeof window.ExamLog.App.checkPaymentReturn === 'function') {
          window.ExamLog.App.checkPaymentReturn();
        }
      } else {
        if (state.auth && state.auth.signedIn && state.auth.uid) {
          stopMembershipListener();
          currentBanInfo = null;
          renderBannedScreen(null);
          Store.setMembershipTier('free');
          Store.clearAuthUser();
        } else if (wasChecking && window.ExamLog.LandingView) {
          window.ExamLog.LandingView.render();
        }
      }
    });
  }

  async function signInWithGoogle(options) {
    const Firebase = window.ExamLog.Firebase;
    const Store = window.ExamLog.Store;
    const Native = window.ExamLog.Native;
    if (Native && Native.isNative()) {
      return {
        ok: false,
        error: '모바일 앱에서는 현재 카카오 로그인을 바로 이용하실 수 있습니다. (구글 로그인은 Firebase 네이티브 SDK 설정 연동 후 지원됩니다.)'
      };
    }
    if (!Firebase || !Firebase.isReady()) {
      return { ok: false, error: 'Firebase 연결을 초기화하지 못했습니다. 페이지를 새로고침해 주세요.' };
    }

    interactiveAuthInProgress = true;
    try {
      const res = await Firebase.signInWithGooglePopup(options);
      if (!res.ok) return res;

      const ban = await Firebase.checkUserBanStatus(res.user.uid, res.user.email);
      if (ban) {
        currentBanInfo = ban;
        renderBannedScreen(ban);
        return { ok: false, error: `회원 자격이 박탈된 계정입니다. (${ban.reason || '운영 정책 위반'})` };
      }

      Store.setAuthUser({
        provider: 'google',
        uid: res.user.uid,
        email: res.user.email,
        name: res.user.name,
        photoURL: res.user.photoURL,
        isReturningUser: Boolean(res.user.isReturningUser)
      });
      if (typeof Store.syncFromCloud === 'function') {
        await Store.syncFromCloud(res.user.uid);
      }
      const finalNick = Store.getState().profile.nickname;
      if (finalNick && Store.getState().profile.onboarded && Firebase.updateDisplayName) {
        Firebase.updateDisplayName(finalNick);
      }
      saveKnownMember({ ...res.user, nickname: finalNick });
      return { ok: true, user: res.user };
    } finally {
      interactiveAuthInProgress = false;
    }
  }

  function signInWithKakao(options) {
    const opts = options || {};
    const Native = window.ExamLog.Native;
    interactiveAuthInProgress = true;
    if (Native && Native.isNative()) {
      const nativePath = opts.forceLogin ? '/api/kakao-login?app=1&prompt=login' : '/api/kakao-login?app=1';
      Native.openExternalUrl(Native.apiUrl(nativePath));
      return { ok: true, redirecting: true };
    }
    const url = opts.forceLogin ? '/api/kakao-login?prompt=login' : '/api/kakao-login';
    window.location.href = url;
    return { ok: true, redirecting: true };
  }

  async function signOut() {
    const Store = window.ExamLog.Store;
    stopMembershipListener();
    if (Store.getState().activeTimer) {
      window.ExamLog.TimerEngine.stop();
    }
    if (typeof Store.flushCloudPush === 'function') {
      await Store.flushCloudPush();
    }
    if (window.ExamLog.Firebase && window.ExamLog.Firebase.isReady()) {
      await window.ExamLog.Firebase.signOut();
    }
    Store.setMembershipTier('free');
    Store.clearAuthUser();
  }

  window.ExamLog.Auth = {
    initAuthListener,
    handleNativeDeepLink,
    isAuthChecking,
    isAuthBusy,
    saveKnownMember,
    getKnownMember,
    consumePendingKakaoError,
    signInWithGoogle,
    signInWithKakao,
    signOut
  };
})();
