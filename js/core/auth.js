(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  function initAuthListener() {
    const Firebase = window.ExamLog.Firebase;
    const Store = window.ExamLog.Store;
    if (!Firebase || !Firebase.isReady()) return;

    Firebase.onAuthStateChanged((user) => {
      const state = Store.getState();
      if (user) {
        if (!state.auth.signedIn || state.auth.uid !== user.uid || state.auth.email !== user.email) {
          Store.setAuthUser({
            provider: user.provider || 'google',
            uid: user.uid,
            email: user.email,
            name: user.name,
            photoURL: user.photoURL
          });
        }
      } else if (state.auth && state.auth.signedIn && state.auth.uid) {
        // Signed out from Firebase session
        Store.clearAuthUser();
      }
    });
  }

  async function signInWithGoogle() {
    const Firebase = window.ExamLog.Firebase;
    if (!Firebase || !Firebase.isReady()) {
      return { ok: false, error: 'Firebase 연결을 초기화하지 못했습니다. 페이지를 새로고침해 주세요.' };
    }

    const res = await Firebase.signInWithGooglePopup();
    if (!res.ok) return res;

    window.ExamLog.Store.setAuthUser({
      provider: 'google',
      uid: res.user.uid,
      email: res.user.email,
      name: res.user.name,
      photoURL: res.user.photoURL
    });
    return { ok: true, user: res.user };
  }

  async function signInWithApple() {
    const Firebase = window.ExamLog.Firebase;
    if (!Firebase || !Firebase.isReady()) {
      return { ok: false, error: 'Firebase 연결을 초기화하지 못했습니다. 페이지를 새로고침해 주세요.' };
    }

    const res = await Firebase.signInWithApplePopup();
    if (!res.ok) return res;

    window.ExamLog.Store.setAuthUser({
      provider: 'apple',
      uid: res.user.uid,
      email: res.user.email,
      name: res.user.name,
      photoURL: res.user.photoURL
    });
    return { ok: true, user: res.user };
  }

  async function signOut() {
    if (window.ExamLog.Store.getState().activeTimer) {
      window.ExamLog.TimerEngine.stop();
    }
    if (window.ExamLog.Firebase && window.ExamLog.Firebase.isReady()) {
      await window.ExamLog.Firebase.signOut();
    }
    window.ExamLog.Store.clearAuthUser();
  }

  window.ExamLog.Auth = {
    initAuthListener,
    signInWithGoogle,
    signInWithApple,
    signOut
  };
})();
