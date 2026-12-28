(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const KNOWN_MEMBER_KEY = 'my_godsaeng_known_member_v1';

  let currentBanInfo = null;
  let unsubscribeMembership = null;
  let membershipSubscribedUid = null;
  let authResolved = false;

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
    return !authResolved;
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

  function initAuthListener() {
    const Firebase = window.ExamLog.Firebase;
    const Store = window.ExamLog.Store;
    if (!Firebase || !Firebase.isReady()) {
      authResolved = true;
      return;
    }

    // Safety fallback so initial auth check never hangs if network/SDK stalls
    const authCheckFallback = setTimeout(() => {
      if (!authResolved) {
        authResolved = true;
        if (window.ExamLog.LandingView) window.ExamLog.LandingView.render();
      }
    }, 2500);

    Firebase.resolveRedirectResult().then((res) => {
      if (res && !res.ok && res.error && window.ExamLog.App) {
        const errEl = document.getElementById('landingAuthError');
        if (errEl) {
          errEl.textContent = res.error;
          errEl.style.display = 'block';
        } else {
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
          // Always re-notify listeners once Firebase currentUser is ready (syncs admin & cloud status)
          Store.save(true);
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
    if (!Firebase || !Firebase.isReady()) {
      return { ok: false, error: 'Firebase 연결을 초기화하지 못했습니다. 페이지를 새로고침해 주세요.' };
    }

    const res = await Firebase.signInWithGooglePopup(options);
    if (!res.ok) return res;

    const ban = await Firebase.checkUserBanStatus(res.user.uid, res.user.email);
    if (ban) {
      currentBanInfo = ban;
      renderBannedScreen(ban);
      return { ok: false, error: `회원 자격이 박탈된 계정입니다. (${ban.reason || '운영 정책 위반'})` };
    }

    window.ExamLog.Store.setAuthUser({
      provider: 'google',
      uid: res.user.uid,
      email: res.user.email,
      name: res.user.name,
      photoURL: res.user.photoURL,
      isReturningUser: Boolean(res.user.isReturningUser)
    });
    const finalNick = window.ExamLog.Store.getState().profile.nickname;
    if (finalNick && window.ExamLog.Store.getState().profile.onboarded && Firebase.updateDisplayName) {
      Firebase.updateDisplayName(finalNick);
    }
    saveKnownMember({ ...res.user, nickname: finalNick });
    return { ok: true, user: res.user };
  }

  async function signInWithApple() {
    const Firebase = window.ExamLog.Firebase;
    if (!Firebase || !Firebase.isReady()) {
      return { ok: false, error: 'Firebase 연결을 초기화하지 못했습니다. 페이지를 새로고침해 주세요.' };
    }

    const res = await Firebase.signInWithApplePopup();
    if (!res.ok) return res;

    const ban = await Firebase.checkUserBanStatus(res.user.uid, res.user.email);
    if (ban) {
      currentBanInfo = ban;
      renderBannedScreen(ban);
      return { ok: false, error: `회원 자격이 박탈된 계정입니다. (${ban.reason || '운영 정책 위반'})` };
    }

    window.ExamLog.Store.setAuthUser({
      provider: 'apple',
      uid: res.user.uid,
      email: res.user.email,
      name: res.user.name,
      photoURL: res.user.photoURL,
      isReturningUser: Boolean(res.user.isReturningUser)
    });
    const finalNick = window.ExamLog.Store.getState().profile.nickname;
    if (finalNick && window.ExamLog.Store.getState().profile.onboarded && Firebase.updateDisplayName) {
      Firebase.updateDisplayName(finalNick);
    }
    saveKnownMember({ ...res.user, nickname: finalNick });
    return { ok: true, user: res.user };
  }

  async function signOut() {
    stopMembershipListener();
    if (window.ExamLog.Store.getState().activeTimer) {
      window.ExamLog.TimerEngine.stop();
    }
    if (window.ExamLog.Firebase && window.ExamLog.Firebase.isReady()) {
      await window.ExamLog.Firebase.signOut();
    }
    window.ExamLog.Store.setMembershipTier('free');
    window.ExamLog.Store.clearAuthUser();
  }

  window.ExamLog.Auth = {
    initAuthListener,
    isAuthChecking,
    saveKnownMember,
    getKnownMember,
    signInWithGoogle,
    signInWithApple,
    signOut
  };
})();
