(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBPOKtlr8FDR_qd69w689mo7lqfwDoDFFA',
    authDomain: 'god-life-ec5b2.firebaseapp.com',
    projectId: 'god-life-ec5b2',
    storageBucket: 'god-life-ec5b2.firebasestorage.app',
    messagingSenderId: '355727898124',
    appId: '1:355727898124:web:318655205848804a672029',
    measurementId: 'G-3HG3XPQGG6'
  };

  const ADMIN_EMAILS = ['toentersogong0124@gmail.com'];

  let app = null;
  let auth = null;
  let db = null;
  let initialized = false;

  function getUserEmail(user) {
    if (!user) return '';
    if (user.email) return String(user.email).trim();
    const pd = Array.isArray(user.providerData) ? user.providerData : [];
    for (const p of pd) {
      if (p && p.email) return String(p.email).trim();
    }
    return '';
  }

  function isReturningFirebaseUser(user) {
    if (!user || !user.metadata) return false;
    const created = user.metadata.creationTime ? Date.parse(user.metadata.creationTime) : 0;
    const lastIn = user.metadata.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : 0;
    return Boolean(created && lastIn && (lastIn - created) > 60 * 1000);
  }

  async function updateDisplayName(nickname) {
    const u = getCurrentUser();
    const clean = String(nickname || '').trim();
    if (!u || !clean) return;
    try {
      if (u.displayName !== clean) {
        await u.updateProfile({ displayName: clean });
      }
    } catch {
      // ignore quietly
    }
  }

  function isAdminEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    return ADMIN_EMAILS.includes(clean);
  }

  function isCurrentUserAdmin() {
    const u = getCurrentUser();
    return Boolean(u && isAdminEmail(getUserEmail(u)));
  }

  function init() {
    if (initialized) return true;
    if (typeof window.firebase === 'undefined') {
      return false;
    }
    try {
      app = window.firebase.apps && window.firebase.apps.length > 0
        ? window.firebase.app()
        : window.firebase.initializeApp(FIREBASE_CONFIG);
      auth = window.firebase.auth();
      if (window.firebase.auth && window.firebase.auth.Auth && window.firebase.auth.Auth.Persistence) {
        auth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
      }
      db = window.firebase.firestore();
      initialized = true;
      return true;
    } catch (err) {
      console.error('Firebase init failed:', err);
      return false;
    }
  }

  function isReady() {
    return initialized || init();
  }

  function getAuth() {
    if (!isReady()) return null;
    return auth;
  }

  function getDb() {
    if (!isReady()) return null;
    return db;
  }

  function getCurrentUser() {
    const a = getAuth();
    return a ? a.currentUser : null;
  }

  const GOOGLE_REDIRECT_PENDING_KEY = 'my_godsaeng_google_redirect_pending_v1';

  function isInAppBrowser() {
    const ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|Twitter|whale\/.*Mobile/i.test(ua);
  }

  function mapAuthError(err, providerLabel) {
    const code = err && err.code ? err.code : '';
    const label = providerLabel || '소셜';
    if (code === 'auth/operation-not-allowed') {
      return `Firebase 콘솔 → Authentication → Sign-in method에서 '${label}' 로그인을 활성화해 주세요.`;
    }
    if (code === 'auth/unauthorized-domain') {
      return `현재 주소("${location.hostname}")가 Firebase 승인 도메인에 등록되지 않았습니다. 공식 주소(https://mygodssang.cloud)에서 로그인해 주세요.`;
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return `${label} 로그인 창이 닫혔습니다. 다시 눌러 진행해 주세요.`;
    }
    if (code === 'auth/popup-blocked') {
      return '브라우저에서 로그인 팝업이 차단되었습니다. 팝업 차단을 해제한 뒤 다시 시도하거나, 아래 "카카오로 바로 로그인"을 이용해 주세요.';
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return '이미 다른 소셜 로그인으로 가입된 이메일입니다.';
    }
    if (code === 'auth/network-request-failed') {
      return '네트워크 연결이 불안정합니다. 인터넷 연결 확인 후 다시 시도해 주세요.';
    }
    if (code === 'auth/web-storage-unsupported') {
      return '브라우저 쿠키/저장소 설정이 차단되어 로그인할 수 없습니다. 시크릿 모드 제한이나 쿠키 차단을 해제해 주세요.';
    }
    if (label === 'Google' && isInAppBrowser()) {
      return '인앱 브라우저에서는 Google 로그인이 차단될 수 있습니다. Chrome/Safari로 열거나 "카카오로 바로 로그인"을 이용해 주세요.';
    }
    return `${label} 로그인 오류: ${(err && err.message) || '다시 시도해 주세요.'}`;
  }

  function detectProvider(user) {
    if (!user) return 'google';
    if (String(user.uid || '').startsWith('kakao_')) return 'kakao';
    const pid = (user.providerData && user.providerData[0] && user.providerData[0].providerId) || '';
    if (pid.includes('google')) return 'google';
    return 'google';
  }

  async function signInWithGooglePopup(options) {
    const opts = options || {};
    const a = getAuth();
    if (!a) {
      return { ok: false, error: 'Firebase SDK를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.' };
    }
    if (isInAppBrowser()) {
      return {
        ok: false,
        error: '카카오톡·인스타그램 등 인앱 브라우저에서는 Google 정책상 로그인이 차단됩니다. 우측 상단 메뉴에서 Safari/Chrome으로 열거나 "카카오로 바로 로그인"을 이용해 주세요.'
      };
    }

    // IMPORTANT: Do NOT await setPersistence() before signInWithPopup()!
    // Awaiting any promise before window.open() breaks Safari/mobile user-gesture activation
    // and causes auth/popup-blocked. Persistence.LOCAL is already set during init().
    const provider = new window.firebase.auth.GoogleAuthProvider();
    const customParams = {};
    if (opts.forceSelectAccount) {
      customParams.prompt = 'select_account';
    } else if (opts.loginHint) {
      customParams.login_hint = opts.loginHint;
    } else if (!opts.quickLogin) {
      customParams.prompt = 'select_account';
    }
    if (Object.keys(customParams).length > 0) {
      provider.setCustomParameters(customParams);
    }

    try {
      const result = await a.signInWithPopup(provider);
      const user = result.user;
      const resolvedEmail = getUserEmail(user);
      return {
        ok: true,
        user: {
          provider: 'google',
          uid: user.uid,
          email: resolvedEmail,
          name: user.displayName || (resolvedEmail ? resolvedEmail.split('@')[0] : '갓생러'),
          photoURL: user.photoURL || '',
          isReturningUser: isReturningFirebaseUser(user)
        }
      };
    } catch (err) {
      const code = err && err.code ? err.code : '';
      // Avoid falling back to signInWithRedirect on auth/popup-blocked because cross-origin
      // redirect from custom domains (mygodssang.cloud -> firebaseapp.com) is dropped by ITP/3P storage rules.
      if (code === 'auth/operation-not-supported-in-this-environment') {
        try {
          try { sessionStorage.setItem(GOOGLE_REDIRECT_PENDING_KEY, '1'); } catch {}
          await a.signInWithRedirect(provider);
          return { ok: false, redirecting: true, error: 'Google 로그인 페이지로 이동 중입니다...' };
        } catch (redirErr) {
          try { sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY); } catch {}
          return { ok: false, error: mapAuthError(redirErr, 'Google'), code: redirErr && redirErr.code };
        }
      }
      return { ok: false, error: mapAuthError(err, 'Google'), code };
    }
  }

  async function signInWithKakaoCustomToken({ token, name, email, photoURL }) {
    const a = getAuth();
    if (!a) {
      return { ok: false, error: 'Firebase SDK를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.' };
    }
    try {
      if (window.firebase.auth && window.firebase.auth.Auth && window.firebase.auth.Auth.Persistence) {
        await a.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL);
      }
    } catch {
      // ignore persistence fallback
    }
    try {
      const result = await a.signInWithCustomToken(token);
      const user = result.user;
      const returning = isReturningFirebaseUser(user);
      const cleanName = (name || '').trim();
      const cleanPhoto = (photoURL || '').trim();

      if (!returning && cleanName && !user.displayName) {
        try {
          await user.updateProfile({
            displayName: cleanName,
            ...(cleanPhoto ? { photoURL: cleanPhoto } : {})
          });
        } catch {
          // ignore
        }
      }

      const resolvedEmail = getUserEmail(user) || (email || '').trim() || '';
      return {
        ok: true,
        user: {
          provider: 'kakao',
          uid: user.uid,
          email: resolvedEmail || `kakao_${user.uid.replace(/^kakao_/, '')}@kakao.local`,
          displayEmail: resolvedEmail || '카카오 계정',
          name: user.displayName || cleanName || '카카오회원',
          photoURL: user.photoURL || cleanPhoto || '',
          isReturningUser: returning
        }
      };
    } catch (err) {
      return { ok: false, error: mapAuthError(err, '카카오'), code: err && err.code };
    }
  }

  async function resolveRedirectResult() {
    const a = getAuth();
    if (!a) return null;
    let wasRedirectPending = false;
    try {
      wasRedirectPending = sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY) === '1';
      if (wasRedirectPending) sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
    } catch {
      // ignore
    }
    try {
      const res = await a.getRedirectResult();
      if (res && res.user) {
        return { ok: true, user: res.user };
      }
      if (wasRedirectPending && !a.currentUser) {
        return {
          ok: false,
          error: '브라우저의 서드파티 쿠키 차단 설정으로 Google 리다이렉트 로그인이 완료되지 않았습니다. 팝업 허용 후 다시 시도하거나 "카카오로 바로 로그인"을 이용해 주세요.'
        };
      }
      return null;
    } catch (err) {
      return { ok: false, error: mapAuthError(err, 'Google') };
    }
  }

  async function signOut() {
    const a = getAuth();
    if (!a) return;
    try {
      await a.signOut();
    } catch {
      // ignore
    }
  }

  function onAuthStateChanged(callback) {
    const a = getAuth();
    if (!a) return () => {};
    return a.onAuthStateChanged((user) => {
      if (user) {
        const provider = detectProvider(user);
        const resolvedEmail = getUserEmail(user);
        const fallbackKakaoEmail = provider === 'kakao'
          ? `kakao_${String(user.uid || '').replace(/^kakao_/, '')}@kakao.local`
          : '';
        callback({
          provider,
          uid: user.uid,
          email: resolvedEmail || fallbackKakaoEmail,
          name: user.displayName || (resolvedEmail ? resolvedEmail.split('@')[0] : (provider === 'kakao' ? '카카오회원' : '갓생러')),
          photoURL: user.photoURL || '',
          isReturningUser: isReturningFirebaseUser(user)
        });
      } else {
        callback(null);
      }
    });
  }

  // ================= FIRESTORE: REAL-TIME COMMUNITY =================
  function subscribeCommunity(trackId, onData, onError) {
    const firestore = getDb();
    if (!firestore) return () => {};

    return firestore
      .collection('community_posts')
      .where('trackId', '==', trackId)
      .onSnapshot(
        (snap) => {
          const list = [];
          snap.forEach((doc) => {
            const data = doc.data() || {};
            const me = getCurrentUser();
            const storedAuth = window.ExamLog.Store && window.ExamLog.Store.getState().auth;
            const uid = (me && me.uid) || (storedAuth && storedAuth.uid) || null;
            const myEmail = ((me && me.email) || (storedAuth && storedAuth.email) || '').trim().toLowerCase();
            const likedBy = Array.isArray(data.likedBy) ? data.likedBy : [];
            const comments = Array.isArray(data.comments)
              ? data.comments.map((c) => {
                  const cEmail = String(c.authorEmail || '').trim().toLowerCase();
                  const isCmtMine = Boolean((uid && c.authorUid === uid) || (myEmail && cEmail && cEmail === myEmail));
                  return {
                    ...c,
                    isAdminAuthor: Boolean(c.isAdminAuthor || isAdminEmail(c.authorEmail)),
                    isExcellentAuthor: Boolean(c.isExcellentAuthor),
                    moderationStatus: c.moderationStatus || 'approved',
                    moderationCategory: c.moderationCategory || '',
                    moderationReason: c.moderationReason || '',
                    isMine: isCmtMine
                  };
                })
              : [];

            const postEmail = String(data.authorEmail || '').trim().toLowerCase();
            const isPostMine = Boolean((uid && data.authorUid === uid) || (myEmail && postEmail && postEmail === myEmail));

            list.push({
              id: doc.id,
              trackId: data.trackId,
              author: data.author || '수험생',
              authorPhoto: data.authorPhoto || '',
              authorUid: data.authorUid || '',
              authorEmail: data.authorEmail || '',
              authorTier: data.authorTier || 'free',
              isAdminAuthor: Boolean(data.isAdminAuthor || isAdminEmail(data.authorEmail)),
              isExcellentAuthor: Boolean(data.isExcellentAuthor),
              category: data.category || 'free',
              content: data.content || '',
              studyBadge: data.studyBadge || '',
              imageUrl: data.imageUrl || '',
              imageVerifiedLabel: data.imageVerifiedLabel || '',
              moderationStatus: data.moderationStatus || 'approved',
              moderationCategory: data.moderationCategory || '',
              moderationReason: data.moderationReason || '',
              likes: likedBy.length,
              likedBy,
              likedByMe: Boolean(uid && likedBy.includes(uid)),
              isMine: isPostMine,
              createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
              comments
            });
          });
          list.sort((a, b) => b.createdAt - a.createdAt);
          onData(list);
        },
        (err) => {
          if (onError) onError(err);
        }
      );
  }

  async function addCommunityPost(trackId, { author, authorPhoto, authorTier, isExcellentAuthor, category, content, studyBadge, imageUrl, imageVerifiedLabel, moderationStatus, moderationCategory, moderationReason }) {
    const firestore = getDb();
    const me = getCurrentUser();
    if (!firestore || !me) throw new Error('로그인이 필요합니다.');

    const meEmail = getUserEmail(me);
    const isAdminUser = isAdminEmail(meEmail);
    const docRef = await firestore.collection('community_posts').add({
      trackId,
      author: isAdminUser ? '관리자' : (author || me.displayName || '수험생'),
      authorPhoto: isAdminUser ? '' : (authorPhoto || ''),
      authorUid: me.uid,
      authorEmail: meEmail,
      authorTier: authorTier || 'free',
      isAdminAuthor: isAdminUser,
      isExcellentAuthor: Boolean(isExcellentAuthor),
      category: category || 'free',
      content: content.trim(),
      studyBadge: studyBadge || '',
      imageUrl: imageUrl || '',
      imageVerifiedLabel: imageVerifiedLabel || '',
      moderationStatus: moderationStatus || 'approved',
      moderationCategory: moderationCategory || '',
      moderationReason: moderationReason || '',
      likedBy: [],
      comments: [],
      createdAt: Date.now()
    });
    return docRef.id;
  }

  async function approveCommunityPost(postId) {
    const firestore = getDb();
    const me = getCurrentUser();
    if (!firestore || !me || !isAdminEmail(me.email)) throw new Error('관리자 권한이 필요합니다.');
    await firestore.collection('community_posts').doc(postId).update({
      moderationStatus: 'approved',
      moderationCategory: '',
      moderationReason: ''
    });
  }

  async function deleteCommunityPost(postId) {
    const firestore = getDb();
    if (!firestore) return;
    await firestore.collection('community_posts').doc(postId).delete();
  }

  async function toggleCommunityLike(postId) {
    const firestore = getDb();
    const me = getCurrentUser();
    if (!firestore || !me) throw new Error('로그인이 필요합니다.');

    const ref = firestore.collection('community_posts').doc(postId);
    await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const data = snap.data() || {};
      const likedBy = Array.isArray(data.likedBy) ? [...data.likedBy] : [];
      const idx = likedBy.indexOf(me.uid);
      if (idx >= 0) likedBy.splice(idx, 1);
      else likedBy.push(me.uid);
      tx.update(ref, { likedBy });
    });
  }

  async function addCommunityComment(postId, { author, authorPhoto, authorTier, isExcellentAuthor, text, moderationStatus, moderationCategory, moderationReason }) {
    const firestore = getDb();
    const me = getCurrentUser();
    if (!firestore || !me) throw new Error('로그인이 필요합니다.');

    const meEmail = getUserEmail(me);
    const isAdminUser = isAdminEmail(meEmail);
    const ref = firestore.collection('community_posts').doc(postId);
    const commentObj = {
      id: window.ExamLog.DateUtils.uid('cmt'),
      author: isAdminUser ? '관리자' : (author || me.displayName || '수험생'),
      authorPhoto: isAdminUser ? '' : (authorPhoto || ''),
      authorUid: me.uid,
      authorEmail: meEmail,
      authorTier: authorTier || 'free',
      isAdminAuthor: isAdminUser,
      isExcellentAuthor: Boolean(isExcellentAuthor),
      moderationStatus: moderationStatus || 'approved',
      moderationCategory: moderationCategory || '',
      moderationReason: moderationReason || '',
      text: text.trim(),
      createdAt: Date.now()
    };

    await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const data = snap.data() || {};
      const comments = Array.isArray(data.comments) ? [...data.comments] : [];
      comments.push(commentObj);
      tx.update(ref, { comments });
    });
  }

  async function approveCommunityComment(postId, commentId) {
    const firestore = getDb();
    const me = getCurrentUser();
    if (!firestore || !me || !isAdminEmail(me.email)) throw new Error('관리자 권한이 필요합니다.');

    const ref = firestore.collection('community_posts').doc(postId);
    await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const data = snap.data() || {};
      const comments = (Array.isArray(data.comments) ? data.comments : []).map((c) =>
        c.id === commentId
          ? { ...c, moderationStatus: 'approved', moderationCategory: '', moderationReason: '' }
          : c
      );
      tx.update(ref, { comments });
    });
  }

  async function deleteCommunityComment(postId, commentId) {
    const firestore = getDb();
    const me = getCurrentUser();
    if (!firestore || !me) return;

    const admin = isAdminEmail(getUserEmail(me));
    const ref = firestore.collection('community_posts').doc(postId);
    await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const data = snap.data() || {};
      const comments = (Array.isArray(data.comments) ? data.comments : []).filter(
        (c) => !(c.id === commentId && (admin || c.authorUid === me.uid))
      );
      tx.update(ref, { comments });
    });
  }

  async function fetchMyComments(uid, email) {
    const firestore = getDb();
    if (!firestore) return null;
    const me = getCurrentUser();
    const cleanUid = String(uid || (me && me.uid) || '').trim();
    const cleanEmail = String(email || (me && getUserEmail(me)) || '').trim().toLowerCase();
    if (!cleanUid && !cleanEmail) return [];

    try {
      const snap = await firestore.collection('community_posts').get();
      const mine = [];
      snap.forEach((doc) => {
        const data = doc.data() || {};
        const comments = Array.isArray(data.comments) ? data.comments : [];
        comments.forEach((c) => {
          if (!c) return;
          const cUid = String(c.authorUid || '').trim();
          const cEmail = String(c.authorEmail || '').trim().toLowerCase();
          const matched = Boolean(
            (cleanUid && cUid && cUid === cleanUid) ||
            (cleanEmail && cEmail && cEmail === cleanEmail)
          );
          if (matched) {
            mine.push({
              id: c.id || `${doc.id}_${c.createdAt || 0}`,
              postId: doc.id,
              trackId: data.trackId || 'cpa',
              postAuthor: data.author || '수험생',
              postContent: String(data.content || '').trim(),
              commentCount: comments.length,
              author: c.author || '',
              text: String(c.text || '').trim(),
              moderationStatus: c.moderationStatus || 'approved',
              createdAt: typeof c.createdAt === 'number' ? c.createdAt : (typeof data.createdAt === 'number' ? data.createdAt : 0),
              source: 'cloud'
            });
          }
        });
      });
      mine.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return mine;
    } catch {
      return null;
    }
  }

  // ================= FIRESTORE: ADMIN BAN / MEMBERSHIP REVOCATION =================
  async function banUser({ uid, email, nickname, reason }) {
    const firestore = getDb();
    const me = getCurrentUser();
    if (!firestore || !me || !isAdminEmail(me.email)) {
      throw new Error('관리자 권한이 필요합니다.');
    }
    const docId = (uid && String(uid).trim()) || `name_${String(nickname || email || Date.now()).trim()}`;
    await firestore.collection('banned_users').doc(docId).set({
      id: docId,
      uid: uid || '',
      email: email || '',
      nickname: nickname || '회원',
      reason: String(reason || '').trim() || '운영 정책 위반으로 회원 자격이 박탈되었습니다.',
      bannedBy: me.email || '',
      bannedAt: Date.now()
    });
    return docId;
  }

  async function unbanUser(docId) {
    const firestore = getDb();
    const me = getCurrentUser();
    if (!firestore || !me || !isAdminEmail(me.email)) {
      throw new Error('관리자 권한이 필요합니다.');
    }
    await firestore.collection('banned_users').doc(docId).delete();
  }

  async function checkUserBanStatus(uid, email) {
    const firestore = getDb();
    if (!firestore) return null;
    if (isAdminEmail(email)) return null;
    try {
      if (uid) {
        const snap = await firestore.collection('banned_users').doc(uid).get();
        if (snap.exists) return snap.data();
      }
      if (email) {
        const qSnap = await firestore.collection('banned_users').where('email', '==', email).limit(1).get();
        if (!qSnap.empty) return qSnap.docs[0].data();
      }
      return null;
    } catch {
      return null;
    }
  }

  async function fetchBannedUsers() {
    const firestore = getDb();
    if (!firestore) return null;
    try {
      const snap = await firestore.collection('banned_users').get();
      const rows = [];
      snap.forEach((doc) => rows.push({ id: doc.id, ...(doc.data() || {}) }));
      rows.sort((a, b) => (b.bannedAt || 0) - (a.bannedAt || 0));
      return rows;
    } catch {
      return null;
    }
  }

  // ================= FIRESTORE: REAL-TIME MEMBERSHIP SYNC (CREEM) =================
  function subscribeMembership(uid, onData) {
    const firestore = getDb();
    if (!firestore || !uid) return () => {};
    return firestore
      .collection('memberships')
      .doc(uid)
      .onSnapshot(
        (snap) => {
          if (snap.exists) {
            const d = snap.data() || {};
            const tier = d.status === 'active' && (d.tier === 'annual' || d.tier === 'lifetime')
              ? d.tier
              : 'free';
            onData({ exists: true, tier, status: d.status || 'inactive', raw: d });
          } else {
            onData({ exists: false, tier: 'free', status: 'free' });
          }
        },
        () => {
          // Ignore quietly if memberships read rule is not yet published
        }
      );
  }

  // ================= FIRESTORE: REAL WEEKLY RANKING =================
  async function syncWeeklyScore({ weekStartKey, trackId, subjectId, nickname, seconds }) {
    const firestore = getDb();
    const me = getCurrentUser();
    if (!firestore || !me || !subjectId) return;

    const bucketKey = `${weekStartKey}__${subjectId}`;
    const docId = `${bucketKey}__${me.uid}`;
    try {
      await firestore.collection('weekly_scores').doc(docId).set({
        bucketKey,
        weekStartKey,
        trackId,
        subjectId,
        uid: me.uid,
        nickname: nickname || me.displayName || '수험생',
        seconds: Math.max(0, Math.floor(seconds || 0)),
        updatedAt: Date.now()
      }, { merge: true });
    } catch {
      // Ignore quietly if Firestore rules are not yet opened
    }
  }

  async function fetchWeeklyScores(weekStartKey, subjectId) {
    const firestore = getDb();
    if (!firestore) return null;
    try {
      const bucketKey = `${weekStartKey}__${subjectId}`;
      const snap = await firestore
        .collection('weekly_scores')
        .where('bucketKey', '==', bucketKey)
        .get();
      const rows = [];
      snap.forEach((doc) => {
        const d = doc.data() || {};
        if (d.seconds > 0) {
          rows.push({
            id: d.uid || doc.id,
            uid: d.uid || '',
            nickname: d.nickname || '수험생',
            seconds: d.seconds || 0,
            isReal: true
          });
        }
      });
      return rows;
    } catch {
      return null;
    }
  }

  let cachedIdToken = '';
  let cachedIdTokenUid = '';
  let cachedIdTokenAt = 0;

  async function getIdToken(forceRefresh = false) {
    const me = getCurrentUser();
    if (!me || typeof me.getIdToken !== 'function') {
      cachedIdToken = '';
      cachedIdTokenUid = '';
      cachedIdTokenAt = 0;
      return '';
    }
    try {
      const token = await me.getIdToken(Boolean(forceRefresh));
      if (token) {
        cachedIdToken = token;
        cachedIdTokenUid = me.uid || '';
        cachedIdTokenAt = Date.now();
      }
      return token || '';
    } catch {
      return '';
    }
  }

  function getCachedIdToken(expectedUid) {
    if (!cachedIdToken) return '';
    if (expectedUid && cachedIdTokenUid && cachedIdTokenUid !== expectedUid) return '';
    // Firebase ID tokens expire in 1 hour; avoid stale tokens > 50 min old
    if (Date.now() - cachedIdTokenAt > 50 * 60 * 1000) return '';
    return cachedIdToken;
  }

  function getUserStateEndpoint() {
    return (window.ExamLog.Native && typeof window.ExamLog.Native.apiUrl === 'function')
      ? window.ExamLog.Native.apiUrl('/api/user-state')
      : '/api/user-state';
  }

  async function fetchCloudUserState() {
    const token = await getIdToken(false);
    if (!token) return { ok: false, error: 'not_signed_in' };
    const endpoint = getUserStateEndpoint();
    try {
      let res = await fetch(endpoint, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store'
      });
      if (res.status === 401) {
        const refreshed = await getIdToken(true);
        if (!refreshed) return { ok: false, error: 'unauthorized' };
        res = await fetch(endpoint, {
          method: 'GET',
          headers: { Authorization: `Bearer ${refreshed}` },
          cache: 'no-store'
        });
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.ok) {
        return { ok: false, error: (data && data.error) || `HTTP ${res.status}` };
      }
      return {
        ok: true,
        exists: Boolean(data.exists),
        state: data.state || null,
        updatedAt: Number(data.updatedAt) || 0
      };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'network_error' };
    }
  }

  async function saveCloudUserState(statePayload, updatedAt, options) {
    const opts = options || {};
    const me = getCurrentUser();
    const uid = me ? me.uid : '';
    if (!uid || !statePayload) return { ok: false, error: 'not_signed_in' };
    const endpoint = getUserStateEndpoint();

    if (opts.keepalive) {
      const token = getCachedIdToken(uid);
      if (!token) return { ok: false, error: 'no_cached_token' };
      try {
        fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ state: statePayload, updatedAt: updatedAt || Date.now() }),
          keepalive: true
        }).catch(() => {});
        return { ok: true, queued: true };
      } catch {
        return { ok: false, error: 'keepalive_failed' };
      }
    }

    const token = await getIdToken(false);
    if (!token) return { ok: false, error: 'not_signed_in' };
    try {
      let res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ state: statePayload, updatedAt: updatedAt || Date.now() })
      });
      if (res.status === 401) {
        const refreshed = await getIdToken(true);
        if (!refreshed) return { ok: false, error: 'unauthorized' };
        res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${refreshed}`
          },
          body: JSON.stringify({ state: statePayload, updatedAt: updatedAt || Date.now() })
        });
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.ok) {
        return { ok: false, error: (data && data.error) || `HTTP ${res.status}` };
      }
      return { ok: true, updatedAt: Number(data.updatedAt) || updatedAt || Date.now() };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'network_error' };
    }
  }

  window.ExamLog.Firebase = {
    ADMIN_EMAILS,
    init,
    isReady,
    isAdminEmail,
    isCurrentUserAdmin,
    getCurrentUser,
    getIdToken,
    fetchCloudUserState,
    saveCloudUserState,
    signInWithGooglePopup,
    signInWithKakaoCustomToken,
    resolveRedirectResult,
    signOut,
    updateDisplayName,
    onAuthStateChanged,
    subscribeCommunity,
    addCommunityPost,
    approveCommunityPost,
    deleteCommunityPost,
    toggleCommunityLike,
    addCommunityComment,
    approveCommunityComment,
    deleteCommunityComment,
    fetchMyComments,
    banUser,
    unbanUser,
    checkUserBanStatus,
    fetchBannedUsers,
    subscribeMembership,
    syncWeeklyScore,
    fetchWeeklyScores
  };
})();
