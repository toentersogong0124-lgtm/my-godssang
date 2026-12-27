(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  // 실제 배포 시 Google Cloud Console에서 발급받은 OAuth 2.0 Web Client ID를 입력하면
  // Google Identity Services(GIS) 실인증으로 확장할 수 있습니다.
  const GOOGLE_CLIENT_ID = '';

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
  }

  function signInWithGoogle({ email, name }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || '').trim();

    if (!isValidEmail(cleanEmail)) {
      return { ok: false, error: '올바른 Google 이메일 주소를 입력해 주세요.' };
    }

    const fallbackNick = cleanName || cleanEmail.split('@')[0].slice(0, 14) || '갓생러';
    window.ExamLog.Store.setAuthUser({
      provider: 'google',
      email: cleanEmail,
      name: fallbackNick
    });

    return { ok: true };
  }

  function signOut() {
    if (window.ExamLog.Store.getState().activeTimer) {
      window.ExamLog.TimerEngine.stop();
    }
    window.ExamLog.Store.clearAuthUser();
  }

  window.ExamLog.Auth = {
    GOOGLE_CLIENT_ID,
    isValidEmail,
    signInWithGoogle,
    signOut
  };
})();
