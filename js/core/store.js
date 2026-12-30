(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const STORAGE_KEY = 'exam_log_mvp_v1';
  const PROFILE_MAP_KEY = 'my_godsaeng_profiles_by_uid_v1';
  const NICKNAME_COOLDOWN_DAYS = 60;
  const NICKNAME_COOLDOWN_MS = NICKNAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  const listeners = new Set();

  function loadProfileMap() {
    try {
      const raw = localStorage.getItem(PROFILE_MAP_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveProfileMap(map) {
    try {
      localStorage.setItem(PROFILE_MAP_KEY, JSON.stringify(map));
    } catch {
      // ignore quota errors
    }
  }

  function getProfileSnapshot(uid, email) {
    const map = loadProfileMap();
    const cleanUid = String(uid || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanUid && map[`uid:${cleanUid}`]) return map[`uid:${cleanUid}`];
    if (cleanEmail && map[`email:${cleanEmail}`]) return map[`email:${cleanEmail}`];
    return null;
  }

  const USER_BACKUP_PREFIX = 'my_godsaeng_user_backup_v1_';

  function saveProfileSnapshot(uid, email, snap) {
    const map = loadProfileMap();
    const cleanUid = String(uid || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const payload = {
      nickname: snap.nickname || '열공수험생',
      nicknameUpdatedAt: typeof snap.nicknameUpdatedAt === 'number' ? snap.nicknameUpdatedAt : null,
      nicknameChangedAt: typeof snap.nicknameChangedAt === 'number' ? snap.nicknameChangedAt : null,
      trackId: snap.trackId || 'cpa',
      activeExamStage: snap.activeExamStage || '1st',
      avatarUrl: snap.avatarUrl || '',
      theme: snap.theme || 'crimson',
      customBadge: snap.customBadge || '',
      onboarded: Boolean(snap.onboarded),
      updatedAt: Date.now()
    };
    if (cleanUid) map[`uid:${cleanUid}`] = payload;
    if (cleanEmail) map[`email:${cleanEmail}`] = payload;
    saveProfileMap(map);
    return payload;
  }

  function loadUserLocalBackup(uid) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) return null;
    try {
      const raw = localStorage.getItem(`${USER_BACKUP_PREFIX}${cleanUid}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveUserLocalBackup(uid, payload) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid || !payload) return;
    try {
      localStorage.setItem(`${USER_BACKUP_PREFIX}${cleanUid}`, JSON.stringify(payload));
    } catch {
      // ignore quota errors on backup
    }
  }

  function createDefaultAllowedApps() {
    return [
      { id: 'app_goodnotes', name: '굿노트', category: '필기', enabled: true, isPreset: true },
      { id: 'app_samsung_notes', name: '삼성 노트', category: '필기', enabled: false, isPreset: true },
      { id: 'app_notability', name: '노타빌리티', category: '필기', enabled: false, isPreset: true },
      { id: 'app_dict', name: '네이버 사전 · 파파고', category: '사전', enabled: true, isPreset: true },
      { id: 'app_lecture', name: '인강 앱', category: '강의', enabled: true, isPreset: true },
      { id: 'app_pdf', name: 'PDF 뷰어', category: '교재', enabled: false, isPreset: true },
      { id: 'app_calc', name: '공학 · 재무 계산기', category: '도구', enabled: false, isPreset: true },
      { id: 'app_notion', name: '노션 · 원노트', category: '정리', enabled: false, isPreset: true }
    ];
  }

  function createDefaultState() {
    return {
      version: 4,
      updatedAt: 0,
      auth: {
        signedIn: false,
        provider: null,
        uid: '',
        email: '',
        name: '',
        photoURL: '',
        signedInAt: null
      },
      membership: {
        tier: 'free', // 'free' | 'annual' | 'lifetime'
        upgradedAt: null
      },
      plannerExtras: {
        targetExamDate: '',
        targetCycles: 3,
        totalUnits: 600
      },
      plannerSettings: {
        showDailyTimetable: true,
        showWeeklyTimetable: true,
        timetableRange: '24h' // '24h' (00~24) | 'day' (06~24)
      },
      weeklyTimetables: {}, // { [weekStartKey]: [{ id, dayIndex(0=Mon..6=Sun), title, startMin, endMin, color, memo }] }
      ddays: [
        {
          id: 'dday_default',
          title: '목표 시험일',
          targetDate: window.ExamLog.DateUtils.addDays(window.ExamLog.DateUtils.todayKey(), 60)
        }
      ],
      activeDdayId: 'dday_default',
      profile: {
        onboarded: false,
        ownerUid: '',
        trackId: 'cpa',
        nickname: '열공수험생',
        nicknameUpdatedAt: null,
        nicknameChangedAt: null,
        avatarUrl: '',
        theme: 'crimson', // 'crimson' | 'paper' (free) | 'dark' | 'midnight' (pro)
        customBadge: '',  // Pro decorative nickname badge
        activeExamStage: '1st'
      },
      privateRooms: [], // [{ id, code, name, trackId, createdAt }]
      // Per-track user subject overrides & custom subjects
      // customSubjects[trackId] = { '1st': [...], '2nd': [...] } or { all: [...] }
      customSubjects: {},
      // User-created custom curricula (tracks)
      customTracks: [],
      // Hidden preset subject IDs (for users who delete a preset subject)
      hiddenSubjectIds: [],
      // Renamed preset subject titles { [subjectId]: newName }
      renamedSubjects: {},
      // Pro feature: per-subject hierarchy { [subjectId]: [{ id, name, chapters: [{ id, name, done }] }] }
      subjectHierarchy: {},
      // Unified subject/title timetable colors { 'sub:<id>' | 'title:<norm>': 'crimson'|'blue'|... }
      subjectColorMap: {},
      activeTimer: null, // { subjectId, trackId, startedAt }
      focusGuard: {
        enabled: true,
        allowedApps: createDefaultAllowedApps(),
        activeAllowedAppId: null,
        awayLogs: []
      },
      dailyRecords: {}, // { 'YYYY-MM-DD': { subjectStudiedSec: {}, subjectPlannedMin: {}, todos: [] } }
      weeklyPlans: {},  // { 'YYYY-MM-DD(Mon)': [{ text, done, percent } x 5] }
      monthlyPlans: {}, // { 'YYYY-MM': [{ text, done, percent } x 7] }
      monthlyMemos: {}, // { 'YYYY-MM-DD': string } (shown in Daily Planner date memo)
      community: {
        postsByTrack: window.ExamLog.MockCommunity.buildSeedPosts()
      },
      adminBans: [] // local fallback list of revoked/banned users
    };
  }

  function hasMeaningfulData(st) {
    if (!st || typeof st !== 'object') return false;
    if (typeof st.updatedAt === 'number' && st.updatedAt > 0) return true;
    if (st.profile && st.profile.trackId && st.profile.trackId !== 'cpa') return true;
    if (Array.isArray(st.customTracks) && st.customTracks.length > 0) return true;
    if (st.customSubjects && Object.keys(st.customSubjects).length > 0) return true;
    if (Array.isArray(st.hiddenSubjectIds) && st.hiddenSubjectIds.length > 0) return true;
    if (st.renamedSubjects && Object.keys(st.renamedSubjects).length > 0) return true;
    if (st.subjectHierarchy && Object.keys(st.subjectHierarchy).length > 0) return true;
    if (st.dailyRecords && Object.keys(st.dailyRecords).length > 0) return true;
    if (st.weeklyPlans && Object.keys(st.weeklyPlans).length > 0) return true;
    if (st.monthlyPlans && Object.keys(st.monthlyPlans).length > 0) return true;
    if (st.monthlyMemos && Object.keys(st.monthlyMemos).length > 0) return true;
    if (st.weeklyTimetables && Object.keys(st.weeklyTimetables).length > 0) return true;
    if (Array.isArray(st.ddays) && st.ddays.some((d) => d && d.id !== 'dday_default')) return true;
    return false;
  }

  function normalizeState(raw) {
    const base = createDefaultState();
    if (!raw || typeof raw !== 'object') return base;

    const mergedPostsByTrack = { ...base.community.postsByTrack };
    const savedPosts = (raw.community && raw.community.postsByTrack) || {};
    Object.keys(savedPosts).forEach((tId) => {
      if (Array.isArray(savedPosts[tId]) && savedPosts[tId].length > 0) {
        mergedPostsByTrack[tId] = savedPosts[tId];
      }
    });

    const merged = {
      ...base,
      ...raw,
      updatedAt: (typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)) ? raw.updatedAt : 0,
      auth: { ...base.auth, ...(raw.auth || {}) },
      membership: { ...base.membership, ...(raw.membership || {}) },
      plannerExtras: { ...base.plannerExtras, ...(raw.plannerExtras || {}) },
      plannerSettings: { ...base.plannerSettings, ...(raw.plannerSettings || {}) },
      weeklyTimetables: raw.weeklyTimetables || {},
      ddays: (Array.isArray(raw.ddays) && raw.ddays.length > 0) ? raw.ddays : base.ddays,
      activeDdayId: raw.activeDdayId || (Array.isArray(raw.ddays) && raw.ddays[0] ? raw.ddays[0].id : base.activeDdayId),
      profile: { ...base.profile, ...(raw.profile || {}) },
      privateRooms: Array.isArray(raw.privateRooms) ? raw.privateRooms : [],
      customSubjects: raw.customSubjects || {},
      customTracks: Array.isArray(raw.customTracks) ? raw.customTracks : [],
      hiddenSubjectIds: Array.isArray(raw.hiddenSubjectIds) ? raw.hiddenSubjectIds : [],
      renamedSubjects: raw.renamedSubjects || {},
      subjectHierarchy: (raw.subjectHierarchy && typeof raw.subjectHierarchy === 'object') ? raw.subjectHierarchy : {},
      subjectColorMap: (raw.subjectColorMap && typeof raw.subjectColorMap === 'object') ? raw.subjectColorMap : {},
      focusGuard: {
        enabled: raw.focusGuard && typeof raw.focusGuard.enabled === 'boolean' ? raw.focusGuard.enabled : true,
        allowedApps: (raw.focusGuard && Array.isArray(raw.focusGuard.allowedApps) && raw.focusGuard.allowedApps.length > 0)
          ? raw.focusGuard.allowedApps
          : createDefaultAllowedApps(),
        activeAllowedAppId: (raw.focusGuard && raw.focusGuard.activeAllowedAppId) || null,
        awayLogs: (raw.focusGuard && Array.isArray(raw.focusGuard.awayLogs)) ? raw.focusGuard.awayLogs : []
      },
      dailyRecords: raw.dailyRecords || {},
      weeklyPlans: raw.weeklyPlans || {},
      monthlyPlans: raw.monthlyPlans || {},
      monthlyMemos: raw.monthlyMemos || {},
      community: {
        postsByTrack: mergedPostsByTrack
      },
      adminBans: Array.isArray(raw.adminBans) ? raw.adminBans : []
    };

    // Preserve legacy local data that predates updatedAt tracking
    if (!merged.updatedAt && hasMeaningfulData(merged)) {
      merged.updatedAt = Date.now() - 1000;
    }

    // Migrate old split transfer track IDs cleanly to unified 'transfer' track
    const legacyTransferMap = {
      transfer_arts: 'arts',
      transfer_sci: 'sci',
      transfer_med: 'med'
    };
    if (legacyTransferMap[merged.profile.trackId]) {
      merged.profile.activeExamStage = legacyTransferMap[merged.profile.trackId];
      merged.profile.trackId = 'transfer';
    }

    // Ensure trackId is valid (built-in or user custom track)
    const isBuiltIn = Boolean(window.ExamLog.Tracks.TRACKS[merged.profile.trackId]);
    const isCustom = merged.customTracks.some((t) => t.id === merged.profile.trackId);
    if (!isBuiltIn && !isCustom) {
      merged.profile.trackId = 'cpa';
    }
    return merged;
  }

  function load() {
    try {
      const str = localStorage.getItem(STORAGE_KEY);
      if (!str) return createDefaultState();
      return normalizeState(JSON.parse(str));
    } catch {
      return createDefaultState();
    }
  }

  let state = load();

  // ================= CLOUD SYNC (FIRESTORE VIA /api/user-state) =================
  let cloudSyncedUid = null;
  let cloudSyncInFlightUid = null;
  let cloudSyncPromise = null;
  let cloudPushTimer = null;
  let cloudDirty = false;

  function extractSyncPayload(srcState) {
    const s = srcState || state;
    const rawAvatar = (s.profile && s.profile.avatarUrl) || '';
    // Cap inline data URL avatars for cloud sync so payload always stays compact
    const safeAvatar = rawAvatar.length <= 150000 ? rawAvatar : '';
    return {
      version: 4,
      updatedAt: (typeof s.updatedAt === 'number' && Number.isFinite(s.updatedAt)) ? s.updatedAt : 0,
      profile: {
        onboarded: Boolean(s.profile && s.profile.onboarded),
        ownerUid: (s.profile && s.profile.ownerUid) || (s.auth && s.auth.uid) || '',
        trackId: (s.profile && s.profile.trackId) || 'cpa',
        nickname: (s.profile && s.profile.nickname) || '열공수험생',
        nicknameUpdatedAt: (s.profile && typeof s.profile.nicknameUpdatedAt === 'number') ? s.profile.nicknameUpdatedAt : null,
        nicknameChangedAt: (s.profile && typeof s.profile.nicknameChangedAt === 'number') ? s.profile.nicknameChangedAt : null,
        avatarUrl: safeAvatar,
        theme: (s.profile && s.profile.theme) || 'crimson',
        customBadge: (s.profile && s.profile.customBadge) || '',
        activeExamStage: (s.profile && s.profile.activeExamStage) || '1st'
      },
      customTracks: Array.isArray(s.customTracks) ? s.customTracks : [],
      customSubjects: s.customSubjects || {},
      hiddenSubjectIds: Array.isArray(s.hiddenSubjectIds) ? s.hiddenSubjectIds : [],
      renamedSubjects: s.renamedSubjects || {},
      subjectHierarchy: (s.subjectHierarchy && typeof s.subjectHierarchy === 'object') ? s.subjectHierarchy : {},
      subjectColorMap: (s.subjectColorMap && typeof s.subjectColorMap === 'object') ? s.subjectColorMap : {},
      dailyRecords: s.dailyRecords || {},
      weeklyPlans: s.weeklyPlans || {},
      monthlyPlans: s.monthlyPlans || {},
      monthlyMemos: s.monthlyMemos || {},
      weeklyTimetables: s.weeklyTimetables || {},
      plannerExtras: s.plannerExtras || createDefaultState().plannerExtras,
      plannerSettings: s.plannerSettings || createDefaultState().plannerSettings,
      ddays: Array.isArray(s.ddays) && s.ddays.length > 0 ? s.ddays : createDefaultState().ddays,
      activeDdayId: s.activeDdayId || 'dday_default',
      focusGuard: {
        enabled: s.focusGuard && typeof s.focusGuard.enabled === 'boolean' ? s.focusGuard.enabled : true,
        allowedApps: (s.focusGuard && Array.isArray(s.focusGuard.allowedApps) && s.focusGuard.allowedApps.length > 0)
          ? s.focusGuard.allowedApps
          : createDefaultAllowedApps(),
        awayLogs: (s.focusGuard && Array.isArray(s.focusGuard.awayLogs)) ? s.focusGuard.awayLogs.slice(0, 30) : []
      },
      privateRooms: Array.isArray(s.privateRooms) ? s.privateRooms : []
    };
  }

  function applyPortableState(portable, uid) {
    if (!portable || typeof portable !== 'object') return;
    const base = createDefaultState();
    const nextRaw = {
      ...state,
      ...portable,
      auth: state.auth,
      membership: state.membership,
      activeTimer: state.activeTimer,
      community: state.community,
      adminBans: state.adminBans,
      profile: {
        ...base.profile,
        ...(portable.profile || {}),
        ownerUid: uid || (portable.profile && portable.profile.ownerUid) || (state.auth && state.auth.uid) || ''
      },
      focusGuard: {
        ...base.focusGuard,
        ...(portable.focusGuard || {}),
        activeAllowedAppId: (state.focusGuard && state.focusGuard.activeAllowedAppId) || null
      }
    };
    state = normalizeState(nextRaw);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('data-theme', state.profile.theme || 'crimson');
    }
  }

  function mergeDailyRecords(localDays, cloudDays, cloudIsNewer) {
    const merged = {};
    const allDates = new Set([...Object.keys(localDays || {}), ...Object.keys(cloudDays || {})]);
    allDates.forEach((dateKey) => {
      const lRec = (localDays && localDays[dateKey]) || null;
      const cRec = (cloudDays && cloudDays[dateKey]) || null;
      if (lRec && !cRec) {
        merged[dateKey] = lRec;
        return;
      }
      if (cRec && !lRec) {
        merged[dateKey] = cRec;
        return;
      }

      // Accumulated study seconds NEVER decrease: always take max per (date, subjectId)
      const studied = {};
      const lSec = (lRec && lRec.subjectStudiedSec) || {};
      const cSec = (cRec && cRec.subjectStudiedSec) || {};
      const allSubs = new Set([...Object.keys(lSec), ...Object.keys(cSec)]);
      allSubs.forEach((subId) => {
        const val = Math.max(Number(lSec[subId]) || 0, Number(cSec[subId]) || 0);
        if (val > 0) studied[subId] = val;
      });

      const primary = cloudIsNewer ? cRec : lRec;
      const secondary = cloudIsNewer ? lRec : cRec;

      const planned = {
        ...((secondary && secondary.subjectPlannedMin) || {}),
        ...((primary && primary.subjectPlannedMin) || {})
      };
      const primaryTodos = Array.isArray(primary && primary.todos) ? primary.todos : [];
      const secondaryTodos = Array.isArray(secondary && secondary.todos) ? secondary.todos : [];
      const todos = primaryTodos.length > 0 ? primaryTodos : secondaryTodos;

      const primaryBlocks = Array.isArray(primary && primary.timetableBlocks) ? primary.timetableBlocks : [];
      const secondaryBlocks = Array.isArray(secondary && secondary.timetableBlocks) ? secondary.timetableBlocks : [];
      const timetableBlocks = primaryBlocks.length > 0 ? primaryBlocks : secondaryBlocks;

      merged[dateKey] = {
        subjectStudiedSec: studied,
        subjectPlannedMin: planned,
        todos,
        timetableBlocks
      };
    });
    return merged;
  }

  function mergeKeyedMap(localMap, cloudMap, cloudIsNewer) {
    const primary = cloudIsNewer ? (cloudMap || {}) : (localMap || {});
    const secondary = cloudIsNewer ? (localMap || {}) : (cloudMap || {});
    const out = { ...secondary };
    Object.keys(primary).forEach((k) => {
      const val = primary[k];
      const hasVal = Array.isArray(val)
        ? val.some((item) => item && (typeof item !== 'object' || item.text || item.title))
        : Boolean(val && (typeof val !== 'string' || val.trim()));
      if (hasVal || !(k in out)) {
        out[k] = val;
      }
    });
    return out;
  }

  function mergeCustomTracks(localTracks, cloudTracks, cloudIsNewer) {
    const primary = cloudIsNewer ? (cloudTracks || []) : (localTracks || []);
    const secondary = cloudIsNewer ? (localTracks || []) : (cloudTracks || []);
    const byId = new Map();
    secondary.forEach((t) => { if (t && t.id) byId.set(t.id, t); });
    primary.forEach((t) => { if (t && t.id) byId.set(t.id, t); });
    return Array.from(byId.values());
  }

  function mergePortableStates(localPortable, cloudPortable, cloudUpdatedAt) {
    const lTime = Number(localPortable && localPortable.updatedAt) || 0;
    const cTime = Number(cloudUpdatedAt || (cloudPortable && cloudPortable.updatedAt)) || 0;
    const cloudIsNewer = cTime >= lTime;
    const primary = cloudIsNewer ? cloudPortable : localPortable;
    const secondary = cloudIsNewer ? localPortable : cloudPortable;

    const mergedCustomSubjects = { ...((secondary && secondary.customSubjects) || {}) };
    Object.keys((primary && primary.customSubjects) || {}).forEach((tId) => {
      mergedCustomSubjects[tId] = primary.customSubjects[tId];
    });

    const primaryProfile = (primary && primary.profile) || {};
    const secondaryProfile = (secondary && secondary.profile) || {};
    const latestNickChange = Math.max(
      Number(primaryProfile.nicknameChangedAt) || 0,
      Number(secondaryProfile.nicknameChangedAt) || 0
    ) || null;

    return {
      version: 4,
      updatedAt: Math.max(lTime, cTime, Date.now()),
      profile: {
        ...secondaryProfile,
        ...primaryProfile,
        nicknameChangedAt: latestNickChange,
        onboarded: Boolean(primaryProfile.onboarded || secondaryProfile.onboarded),
        avatarUrl: primaryProfile.avatarUrl || secondaryProfile.avatarUrl || ''
      },
      customTracks: mergeCustomTracks(localPortable.customTracks, cloudPortable.customTracks, cloudIsNewer),
      customSubjects: mergedCustomSubjects,
      hiddenSubjectIds: Array.isArray(primary.hiddenSubjectIds) ? primary.hiddenSubjectIds : (secondary.hiddenSubjectIds || []),
      renamedSubjects: { ...(secondary.renamedSubjects || {}), ...(primary.renamedSubjects || {}) },
      subjectHierarchy: { ...(secondary.subjectHierarchy || {}), ...(primary.subjectHierarchy || {}) },
      subjectColorMap: { ...(secondary.subjectColorMap || {}), ...(primary.subjectColorMap || {}) },
      dailyRecords: mergeDailyRecords(localPortable.dailyRecords, cloudPortable.dailyRecords, cloudIsNewer),
      weeklyPlans: mergeKeyedMap(localPortable.weeklyPlans, cloudPortable.weeklyPlans, cloudIsNewer),
      monthlyPlans: mergeKeyedMap(localPortable.monthlyPlans, cloudPortable.monthlyPlans, cloudIsNewer),
      monthlyMemos: mergeKeyedMap(localPortable.monthlyMemos, cloudPortable.monthlyMemos, cloudIsNewer),
      weeklyTimetables: mergeKeyedMap(localPortable.weeklyTimetables, cloudPortable.weeklyTimetables, cloudIsNewer),
      plannerExtras: primary.plannerExtras || secondary.plannerExtras,
      plannerSettings: primary.plannerSettings || secondary.plannerSettings,
      ddays: (Array.isArray(primary.ddays) && primary.ddays.length > 0) ? primary.ddays : secondary.ddays,
      activeDdayId: primary.activeDdayId || secondary.activeDdayId,
      focusGuard: primary.focusGuard || secondary.focusGuard,
      privateRooms: (Array.isArray(primary.privateRooms) && primary.privateRooms.length > 0)
        ? primary.privateRooms
        : (secondary.privateRooms || [])
    };
  }

  async function pushStateToCloudNow(options) {
    const opts = options || {};
    const Firebase = window.ExamLog.Firebase;
    if (!Firebase || typeof Firebase.saveCloudUserState !== 'function') return { ok: false };
    const uid = (state.auth && state.auth.signedIn && state.auth.uid) || '';
    if (!uid || cloudSyncedUid !== uid) return { ok: false };

    cloudDirty = false;
    if (cloudPushTimer) {
      clearTimeout(cloudPushTimer);
      cloudPushTimer = null;
    }

    const payload = extractSyncPayload(state);
    return Firebase.saveCloudUserState(payload, payload.updatedAt || Date.now(), opts);
  }

  function scheduleCloudPush() {
    const uid = (state.auth && state.auth.signedIn && state.auth.uid) || '';
    if (!uid || cloudSyncedUid !== uid) return;
    cloudDirty = true;
    if (cloudPushTimer) clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(() => {
      cloudPushTimer = null;
      pushStateToCloudNow();
    }, 1200);
  }

  function flushCloudPush(options) {
    const uid = (state.auth && state.auth.signedIn && state.auth.uid) || '';
    if (!uid || cloudSyncedUid !== uid) return Promise.resolve({ ok: false });
    if (!cloudDirty && !cloudPushTimer) return Promise.resolve({ ok: true });
    return pushStateToCloudNow(options);
  }

  function resetCloudSyncState() {
    if (cloudPushTimer) {
      clearTimeout(cloudPushTimer);
      cloudPushTimer = null;
    }
    cloudDirty = false;
    cloudSyncedUid = null;
    cloudSyncInFlightUid = null;
    cloudSyncPromise = null;
  }

  async function syncFromCloud(uid) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) return { ok: false };
    if (cloudSyncedUid === cleanUid) return { ok: true, alreadySynced: true };
    if (cloudSyncInFlightUid === cleanUid && cloudSyncPromise) return cloudSyncPromise;

    const Firebase = window.ExamLog.Firebase;
    if (!Firebase || typeof Firebase.fetchCloudUserState !== 'function') return { ok: false };

    cloudSyncInFlightUid = cleanUid;
    cloudSyncPromise = (async () => {
      try {
        const res = await Firebase.fetchCloudUserState();
        // Make sure user didn't sign out or switch accounts while request was in flight
        if (!state.auth || !state.auth.signedIn || state.auth.uid !== cleanUid) {
          return { ok: false, stale: true };
        }
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || 'fetch_failed' };
        }

        const isSameLocalOwner = !state.profile.ownerUid || state.profile.ownerUid === cleanUid;
        const localBackup = loadUserLocalBackup(cleanUid);
        const localCandidate = isSameLocalOwner
          ? extractSyncPayload(state)
          : (localBackup ? extractSyncPayload(normalizeState(localBackup)) : null);
        const localHasData = Boolean(localCandidate && hasMeaningfulData(localCandidate));

        if (!res.exists || !res.state) {
          // First time syncing this account to cloud
          if (!isSameLocalOwner) {
            if (localBackup) {
              applyPortableState(localBackup, cleanUid);
            } else {
              // Fresh account on a browser that held someone else's local state
              const fresh = createDefaultState();
              applyPortableState({ ...extractSyncPayload(fresh), updatedAt: 0 }, cleanUid);
            }
          }
          cloudSyncedUid = cleanUid;
          save(true, { skipCloud: true, skipTimestamp: true });
          if (hasMeaningfulData(state)) {
            await pushStateToCloudNow();
          }
          return { ok: true, direction: 'uploaded' };
        }

        const cloudState = res.state;
        const cloudUpdatedAt = res.updatedAt || cloudState.updatedAt || 0;

        if (!localHasData) {
          // Fresh device / cleared browser -> restore everything cleanly from cloud!
          applyPortableState({ ...cloudState, updatedAt: cloudUpdatedAt || Date.now() }, cleanUid);
          cloudSyncedUid = cleanUid;
          saveProfileSnapshot(cleanUid, state.auth.email, state.profile);
          save(true, { skipCloud: true, skipTimestamp: true });
          return { ok: true, direction: 'restored' };
        }

        // Both local (same account) and cloud have data -> merge safely without losing study time, planner, or settings
        const mergedPortable = mergePortableStates(localCandidate, cloudState, cloudUpdatedAt);
        applyPortableState(mergedPortable, cleanUid);
        cloudSyncedUid = cleanUid;
        saveProfileSnapshot(cleanUid, state.auth.email, state.profile);
        save(true, { skipCloud: true, skipTimestamp: true });

        // Push merged result back if local had newer edits, extra study seconds, or extra planner entries
        const localHadNewerOrExtra = (localCandidate.updatedAt || 0) > cloudUpdatedAt
          || JSON.stringify(mergedPortable.dailyRecords) !== JSON.stringify(cloudState.dailyRecords || {})
          || JSON.stringify(mergedPortable.weeklyPlans) !== JSON.stringify(cloudState.weeklyPlans || {})
          || JSON.stringify(mergedPortable.monthlyPlans) !== JSON.stringify(cloudState.monthlyPlans || {})
          || JSON.stringify(mergedPortable.monthlyMemos) !== JSON.stringify(cloudState.monthlyMemos || {})
          || JSON.stringify(mergedPortable.weeklyTimetables) !== JSON.stringify(cloudState.weeklyTimetables || {})
          || JSON.stringify(mergedPortable.subjectColorMap) !== JSON.stringify(cloudState.subjectColorMap || {})
          || (mergedPortable.customTracks.length !== (Array.isArray(cloudState.customTracks) ? cloudState.customTracks.length : 0));
        if (localHadNewerOrExtra) {
          await pushStateToCloudNow();
        }
        return { ok: true, direction: 'merged' };
      } catch (err) {
        console.error('[Store.syncFromCloud] Error:', err);
        return { ok: false, error: (err && err.message) || 'sync_error' };
      } finally {
        if (cloudSyncInFlightUid === cleanUid) {
          cloudSyncInFlightUid = null;
          cloudSyncPromise = null;
        }
      }
    })();

    return cloudSyncPromise;
  }

  function writeStateToLocalStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      // QuotaExceededError fallback: strip cached seed/community posts and retry so user study data is never lost
      try {
        const compact = { ...state, community: { postsByTrack: {} } };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
        return true;
      } catch {
        return false;
      }
    }
  }

  function save(notify = true, options) {
    const opts = options || {};
    if (!opts.skipTimestamp) {
      state.updatedAt = Date.now();
    }

    writeStateToLocalStorage();

    if (state.auth && state.auth.signedIn && state.auth.uid) {
      saveProfileSnapshot(state.auth.uid, state.auth.email, state.profile);
      saveUserLocalBackup(state.auth.uid, extractSyncPayload(state));
      if (!opts.skipCloud && cloudSyncedUid === state.auth.uid) {
        if (opts.keepalive) {
          pushStateToCloudNow({ keepalive: true });
        } else {
          scheduleCloudPush();
        }
      }
    }

    if (notify) {
      listeners.forEach((fn) => {
        try { fn(state); } catch (e) { console.error(e); }
      });
    }
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getState() {
    return state;
  }

  function replaceState(nextRaw) {
    state = normalizeState(nextRaw);
    save(true);
  }

  function getDayRecord(dateKey) {
    if (!state.dailyRecords[dateKey]) {
      state.dailyRecords[dateKey] = {
        subjectStudiedSec: {},
        subjectPlannedMin: {},
        todos: [],
        timetableBlocks: []
      };
    }
    const rec = state.dailyRecords[dateKey];
    if (!rec.subjectStudiedSec) rec.subjectStudiedSec = {};
    if (!rec.subjectPlannedMin) rec.subjectPlannedMin = {};
    if (!Array.isArray(rec.todos)) rec.todos = [];
    if (!Array.isArray(rec.timetableBlocks)) rec.timetableBlocks = [];
    rec.todos.forEach((t) => {
      if (typeof t.percent !== 'number') {
        t.percent = t.done ? 100 : 0;
      }
    });
    return rec;
  }

  function getWeeklySlots(weekStartKey) {
    if (!Array.isArray(state.weeklyPlans[weekStartKey])) {
      state.weeklyPlans[weekStartKey] = Array.from({ length: 5 }, () => ({ text: '', done: false, percent: 0 }));
    }
    while (state.weeklyPlans[weekStartKey].length < 5) {
      state.weeklyPlans[weekStartKey].push({ text: '', done: false, percent: 0 });
    }
    state.weeklyPlans[weekStartKey].forEach((s) => {
      if (typeof s.percent !== 'number') {
        s.percent = s.done ? 100 : 0;
      }
    });
    return state.weeklyPlans[weekStartKey];
  }

  function getMonthlySlots(monthKey) {
    if (!state.monthlyPlans || typeof state.monthlyPlans !== 'object') {
      state.monthlyPlans = {};
    }
    if (!Array.isArray(state.monthlyPlans[monthKey])) {
      state.monthlyPlans[monthKey] = Array.from({ length: 7 }, () => ({ text: '', done: false, percent: 0 }));
    }
    while (state.monthlyPlans[monthKey].length < 7) {
      state.monthlyPlans[monthKey].push({ text: '', done: false, percent: 0 });
    }
    state.monthlyPlans[monthKey].forEach((s) => {
      if (typeof s.percent !== 'number') {
        s.percent = s.done ? 100 : 0;
      }
    });
    return state.monthlyPlans[monthKey];
  }

  function getWeeklyTimetable(weekStartKey) {
    if (!state.weeklyTimetables) state.weeklyTimetables = {};
    if (!Array.isArray(state.weeklyTimetables[weekStartKey])) {
      state.weeklyTimetables[weekStartKey] = [];
    }
    return state.weeklyTimetables[weekStartKey];
  }

  const TIMETABLE_COLOR_HEX = {
    crimson: '#e11d48',
    blue: '#2563eb',
    emerald: '#059669',
    amber: '#d97706',
    violet: '#7c3aed',
    teal: '#0d9488',
    pink: '#db2777',
    ink: '#111318'
  };

  const TIMETABLE_COLOR_KEYS = ['crimson', 'blue', 'emerald', 'amber', 'violet', 'teal', 'pink', 'ink'];

  function hexToTimetableColorKey(hex) {
    const clean = String(hex || '').trim().toLowerCase();
    if (clean === '#e11d48' || clean === '#be123c' || clean === '#f43f5e') return 'crimson';
    if (clean === '#0284c7' || clean === '#2563eb' || clean === '#38bdf8' || clean === '#6366f1') return 'blue';
    if (clean === '#059669' || clean === '#10b981') return 'emerald';
    if (clean === '#d97706' || clean === '#f59e0b') return 'amber';
    if (clean === '#7c3aed' || clean === '#a855f7') return 'violet';
    if (clean === '#0d9488' || clean === '#14b8a6') return 'teal';
    if (clean === '#db2777' || clean === '#ec4899') return 'pink';
    if (clean === '#111318') return 'ink';
    return 'crimson';
  }

  function normalizeSubjectLabel(text) {
    return String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function stripParenthetical(text) {
    return normalizeSubjectLabel(String(text || '').replace(/\([^)]*\)/g, ''));
  }

  function compactSubjectLabel(text) {
    return String(text || '')
      .trim()
      .toLowerCase()
      .replace(/[\s·•.,\-_/()[\]]+/g, '');
  }

  function expandExamAbbreviations(compactText) {
    return String(compactText || '')
      .replace(/감평/g, '감정평가')
      .replace(/행쟁/g, '행정쟁송')
      .replace(/민소/g, '민사소송')
      .replace(/형소/g, '형사소송')
      .replace(/재관/g, '재무관리')
      .replace(/부학/g, '부동산학')
      .replace(/경원/g, '경제원론')
      .replace(/세개/g, '세법개론')
      .replace(/재회/g, '재무회계')
      .replace(/원관/g, '원가관리');
  }

  function canonicalTitleKey(text) {
    return expandExamAbbreviations(compactSubjectLabel(text));
  }

  function hashColorIndex(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h) % TIMETABLE_COLOR_KEYS.length;
  }

  /**
   * Returns active subjects for a given track and stage (e.g. '1st' | '2nd' | 'arts' | 'sci' | 'med' | 'all').
   */
  function getSubjects(trackId, stage) {
    const Tracks = window.ExamLog.Tracks;
    const track = Tracks.getTrack(trackId);
    const bucket = Tracks.resolveStage(trackId, stage);
    const colorMap = (state.subjectColorMap && typeof state.subjectColorMap === 'object') ? state.subjectColorMap : {};

    const resolveHex = (sub) => {
      const overrideKey = colorMap[`sub:${sub.id}`];
      return (overrideKey && TIMETABLE_COLOR_HEX[overrideKey]) ? TIMETABLE_COLOR_HEX[overrideKey] : sub.color;
    };

    const presets = (track.subjects[bucket] || [])
      .filter((s) => !state.hiddenSubjectIds.includes(s.id))
      .map((s) => ({
        ...s,
        name: state.renamedSubjects[s.id] || s.name,
        color: resolveHex(s),
        isPreset: true
      }));

    const customBucket = (state.customSubjects[trackId] && state.customSubjects[trackId][bucket]) || [];
    const customs = customBucket.map((s) => ({ ...s, color: resolveHex(s), isPreset: false }));

    return [...presets, ...customs];
  }

  function getAllSubjectsForTrack(trackId) {
    const Tracks = window.ExamLog.Tracks;
    const track = Tracks.getTrack(trackId);
    if (!track.hasStages) return getSubjects(trackId, 'all');
    const all = [];
    Tracks.getStages(trackId).forEach((st) => {
      getSubjects(trackId, st.id).forEach((s) => {
        all.push({ ...s, stage: st.id });
      });
    });
    return all;
  }

  /**
   * Assigns distinct, collision-free timetable color keys across all subjects in a track
   * (active stage first, then remaining stages) while honoring explicit user overrides.
   */
  function buildTrackSubjectColorMap(trackId) {
    const colorMap = (state.subjectColorMap && typeof state.subjectColorMap === 'object') ? state.subjectColorMap : {};
    const activeSubs = getSubjects(trackId, state.profile.activeExamStage);
    const allSubs = getAllSubjectsForTrack(trackId);
    const ordered = [];
    const seen = new Set();
    [...activeSubs, ...allSubs].forEach((sub) => {
      if (sub && !seen.has(sub.id)) {
        seen.add(sub.id);
        ordered.push(sub);
      }
    });

    const assigned = new Map();
    const used = new Set();

    // Pass 1: honor explicit user overrides first
    ordered.forEach((sub) => {
      const ov = colorMap[`sub:${sub.id}`];
      if (ov && TIMETABLE_COLOR_HEX[ov]) {
        assigned.set(sub.id, ov);
        used.add(ov);
      }
    });

    // Pass 2: assign default subject color or next unused color to prevent 1st/2nd stage collisions
    ordered.forEach((sub) => {
      if (assigned.has(sub.id)) return;
      const pref = hexToTimetableColorKey(sub.color);
      if (!used.has(pref)) {
        assigned.set(sub.id, pref);
        used.add(pref);
      } else {
        const free = TIMETABLE_COLOR_KEYS.find((k) => !used.has(k)) || pref;
        assigned.set(sub.id, free);
        used.add(free);
      }
    });

    return assigned;
  }

  function getSubjectColorKey(subject) {
    if (!subject) return 'crimson';
    const colorMap = (state.subjectColorMap && typeof state.subjectColorMap === 'object') ? state.subjectColorMap : {};
    const overrideKey = colorMap[`sub:${subject.id}`];
    if (overrideKey && TIMETABLE_COLOR_HEX[overrideKey]) return overrideKey;
    const trackMap = buildTrackSubjectColorMap(state.profile.trackId);
    if (trackMap.has(subject.id)) return trackMap.get(subject.id);
    return hexToTimetableColorKey(subject.color);
  }

  function matchSubjectForTimetable(title, subjectId) {
    if (subjectId) {
      const byId = findSubjectById(subjectId);
      if (byId) return byId;
    }
    const normTitle = normalizeSubjectLabel(title);
    const compactTitle = canonicalTitleKey(title);
    if (!compactTitle) return null;

    const activeStageSubs = getSubjects(state.profile.trackId, state.profile.activeExamStage);
    const allTrackSubs = getAllSubjectsForTrack(state.profile.trackId);
    const seen = new Set();
    const candidates = [];
    [...activeStageSubs, ...allTrackSubs].forEach((sub) => {
      if (sub && !seen.has(sub.id)) {
        seen.add(sub.id);
        candidates.push(sub);
      }
    });

    // 1) Exact full name or base name match (ignoring spaces & expanding Korean exam abbreviations)
    for (const sub of candidates) {
      const fullC = canonicalTitleKey(sub.name);
      const baseC = canonicalTitleKey(stripParenthetical(sub.name));
      if (compactTitle === fullC || (baseC && compactTitle === baseC)) {
        return sub;
      }
    }

    // 2) Longest subject name / base name contained inside block title (e.g., "회계학 기출" -> "회계학", "감평 실무 모고" -> "감정평가실무")
    const sorted = [...candidates].sort((a, b) => canonicalTitleKey(stripParenthetical(b.name)).length - canonicalTitleKey(stripParenthetical(a.name)).length);
    for (const sub of sorted) {
      const fullC = canonicalTitleKey(sub.name);
      const baseC = canonicalTitleKey(stripParenthetical(sub.name));
      if (fullC && fullC.length >= 2 && compactTitle.includes(fullC)) return sub;
      if (baseC && baseC.length >= 2 && compactTitle.includes(baseC)) return sub;
    }

    // 3) Unambiguous prefix match (e.g., "경제" -> "경제학원론", "경제 기출" -> "경제학원론", "부동산" -> "부동산학원론")
    const activeIds = new Set(activeStageSubs.map((s) => s.id));
    const firstToken = canonicalTitleKey((normTitle.split(/\s+/)[0]) || '');
    const prefixQueries = [];
    if (compactTitle.length >= 2) prefixQueries.push(compactTitle);
    if (firstToken.length >= 2 && firstToken !== compactTitle) prefixQueries.push(firstToken);

    for (const q of prefixQueries) {
      const matches = candidates.filter((sub) => {
        const baseC = canonicalTitleKey(stripParenthetical(sub.name));
        return baseC && baseC.startsWith(q);
      });
      if (matches.length === 1) return matches[0];
      if (matches.length > 1) {
        const activeMatches = matches.filter((m) => activeIds.has(m.id));
        if (activeMatches.length === 1) return activeMatches[0];
      }
    }

    return null;
  }

  function getUnifiedTimetableColor(blockOrTitle, explicitSubjectId) {
    const isObj = blockOrTitle && typeof blockOrTitle === 'object';
    const title = isObj ? blockOrTitle.title : blockOrTitle;
    const subjectId = isObj ? (blockOrTitle.subjectId || explicitSubjectId) : explicitSubjectId;

    const colorMap = (state.subjectColorMap && typeof state.subjectColorMap === 'object') ? state.subjectColorMap : {};
    const trackColorMap = buildTrackSubjectColorMap(state.profile.trackId);

    const matched = matchSubjectForTimetable(title, subjectId);
    if (matched) {
      return trackColorMap.get(matched.id) || getSubjectColorKey(matched);
    }

    const normTitle = normalizeSubjectLabel(title);
    const compact = canonicalTitleKey(title);
    if (!compact) return 'crimson';

    const directOverride = colorMap[`title:${compact}`] || (normTitle ? colorMap[`title:${normTitle}`] : null);
    if (directOverride && TIMETABLE_COLOR_HEX[directOverride]) {
      return directOverride;
    }

    // Auto-assign distinct, unified colors for all non-preset titles (e.g. "중급회계", "원가회계", "헬스")
    // while avoiding colors already used by matched subjects or explicit overrides in the timetable.
    const usedColors = new Set();
    const unmatchedTitles = [];
    const seenTitles = new Set();

    const inspectBlock = (blk) => {
      if (!blk || !blk.title) return;
      const m = matchSubjectForTimetable(blk.title, blk.subjectId);
      if (m) {
        const c = trackColorMap.get(m.id) || getSubjectColorKey(m);
        if (c) usedColors.add(c);
        return;
      }
      const cKey = canonicalTitleKey(blk.title);
      if (!cKey) return;
      const nKey = normalizeSubjectLabel(blk.title);
      const ov = colorMap[`title:${cKey}`] || (nKey ? colorMap[`title:${nKey}`] : null);
      if (ov && TIMETABLE_COLOR_HEX[ov]) {
        usedColors.add(ov);
        return;
      }
      if (!seenTitles.has(cKey)) {
        seenTitles.add(cKey);
        unmatchedTitles.push(cKey);
      }
    };

    Object.keys(state.weeklyTimetables || {}).sort().forEach((wk) => {
      const list = state.weeklyTimetables[wk];
      if (Array.isArray(list)) list.forEach(inspectBlock);
    });
    Object.keys(state.dailyRecords || {}).sort().forEach((dk) => {
      const rec = state.dailyRecords[dk];
      if (rec && Array.isArray(rec.timetableBlocks)) rec.timetableBlocks.forEach(inspectBlock);
    });

    if (!seenTitles.has(compact)) {
      seenTitles.add(compact);
      unmatchedTitles.push(compact);
    }

    const titleAssignments = new Map();
    unmatchedTitles.forEach((tKey) => {
      const startIdx = hashColorIndex(tKey);
      let picked = TIMETABLE_COLOR_KEYS[startIdx];
      for (let offset = 0; offset < TIMETABLE_COLOR_KEYS.length; offset++) {
        const cand = TIMETABLE_COLOR_KEYS[(startIdx + offset) % TIMETABLE_COLOR_KEYS.length];
        if (!usedColors.has(cand)) {
          picked = cand;
          break;
        }
      }
      usedColors.add(picked);
      titleAssignments.set(tKey, picked);
    });

    return titleAssignments.get(compact) || TIMETABLE_COLOR_KEYS[hashColorIndex(compact)];
  }

  function setSubjectTimetableColor(title, subjectId, colorKey) {
    if (!colorKey || !TIMETABLE_COLOR_HEX[colorKey]) return;
    if (!state.subjectColorMap || typeof state.subjectColorMap !== 'object') {
      state.subjectColorMap = {};
    }

    const matched = matchSubjectForTimetable(title, subjectId);
    const compact = canonicalTitleKey(title);
    if (matched) {
      state.subjectColorMap[`sub:${matched.id}`] = colorKey;
    } else if (compact) {
      state.subjectColorMap[`title:${compact}`] = colorKey;
    }

    // Propagate the unified color to all existing weekly & daily timetable blocks of the same subject/title
    const isSameBlockGroup = (blk) => {
      if (!blk) return false;
      if (matched) {
        const blkMatch = matchSubjectForTimetable(blk.title, blk.subjectId);
        return Boolean(blkMatch && blkMatch.id === matched.id);
      }
      return Boolean(compact && canonicalTitleKey(blk.title) === compact);
    };

    Object.keys(state.weeklyTimetables || {}).forEach((wk) => {
      const list = state.weeklyTimetables[wk];
      if (!Array.isArray(list)) return;
      list.forEach((blk) => {
        if (isSameBlockGroup(blk)) {
          blk.color = colorKey;
          if (matched && !blk.subjectId) blk.subjectId = matched.id;
        }
      });
    });

    Object.keys(state.dailyRecords || {}).forEach((dk) => {
      const rec = state.dailyRecords[dk];
      if (!rec || !Array.isArray(rec.timetableBlocks)) return;
      rec.timetableBlocks.forEach((blk) => {
        if (isSameBlockGroup(blk)) {
          blk.color = colorKey;
          if (matched && !blk.subjectId) blk.subjectId = matched.id;
        }
      });
    });
  }

  function getCustomTracks() {
    return Array.isArray(state.customTracks) ? state.customTracks : [];
  }

  function createCustomTrack({ name, description, stageNames, subjectNames }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return null;
    const DateUtils = window.ExamLog.DateUtils;
    const colors = ['#e11d48', '#0284c7', '#059669', '#d97706', '#7c3aed', '#111318', '#0d9488', '#db2777'];

    const parsedStages = String(stageNames || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);

    const parsedSubjects = String(subjectNames || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15);

    const trackId = DateUtils.uid('ctrack');
    const hasStages = parsedStages.length > 0;
    const stages = hasStages
      ? parsedStages.map((label, idx) => ({ id: `st_${idx}`, label, shortLabel: label.slice(0, 8) }))
      : [];

    const subjects = {};
    if (hasStages) {
      stages.forEach((st, stIdx) => {
        subjects[st.id] = stIdx === 0
          ? (parsedSubjects.length > 0
              ? parsedSubjects.map((subName, idx) => ({
                  id: `${trackId}_${st.id}_${idx}`,
                  name: subName,
                  color: colors[idx % colors.length]
                }))
              : [{ id: `${trackId}_${st.id}_0`, name: `${cleanName} 기본 공부`, color: '#e11d48' }])
          : [{ id: `${trackId}_${st.id}_0`, name: `${st.label} 공부`, color: colors[(stIdx + 1) % colors.length] }];
      });
    } else {
      subjects.all = parsedSubjects.length > 0
        ? parsedSubjects.map((subName, idx) => ({
            id: `${trackId}_sub_${idx}`,
            name: subName,
            color: colors[idx % colors.length]
          }))
        : [{ id: `${trackId}_sub_0`, name: `${cleanName} 집중 공부`, color: '#e11d48' }];
    }

    const newTrack = {
      id: trackId,
      name: cleanName,
      shortName: cleanName.slice(0, 8),
      hasStages,
      stages,
      badgeLabel: '내 커리큘럼',
      isCustomTrack: true,
      description: String(description || '').trim() || (parsedSubjects.length > 0 ? parsedSubjects.slice(0, 4).join(' · ') : '직접 만든 나만의 커리큘럼'),
      subjects
    };

    if (!Array.isArray(state.customTracks)) state.customTracks = [];
    state.customTracks.push(newTrack);

    if (state.activeTimer) {
      window.ExamLog.TimerEngine.stop();
    }
    state.profile.trackId = trackId;
    state.profile.activeExamStage = hasStages ? stages[0].id : 'all';
    state.profile.onboarded = true;
    save(true);
    return newTrack;
  }

  function updateCustomTrack(trackId, { name, description, stageNames, subjectNames }) {
    if (!Array.isArray(state.customTracks)) return null;
    const item = state.customTracks.find((t) => t.id === trackId);
    if (!item) return null;

    const colors = ['#e11d48', '#0284c7', '#059669', '#d97706', '#7c3aed', '#111318', '#0d9488', '#db2777'];
    const cleanName = (name && name.trim()) ? name.trim() : item.name;
    item.name = cleanName;
    item.shortName = cleanName.slice(0, 8);

    if (typeof stageNames === 'string' || typeof subjectNames === 'string') {
      // Collect existing subject IDs by name so prior study seconds stay linked
      const existingByName = new Map();
      Object.values(item.subjects || {}).forEach((arr) => {
        if (Array.isArray(arr)) {
          arr.forEach((s) => existingByName.set(s.name, s));
        }
      });

      const parsedStages = typeof stageNames === 'string'
        ? stageNames.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 5)
        : (item.stages || []).map((st) => st.label);

      const parsedSubjects = typeof subjectNames === 'string'
        ? subjectNames.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 15)
        : Array.from(existingByName.keys());

      const hasStages = parsedStages.length > 0;
      const stages = hasStages
        ? parsedStages.map((label, idx) => ({ id: `st_${idx}`, label, shortLabel: label.slice(0, 8) }))
        : [];

      const makeSub = (subName, fallbackId, idx) => {
        const prev = existingByName.get(subName);
        if (prev) return { ...prev, name: subName };
        return { id: fallbackId, name: subName, color: colors[idx % colors.length] };
      };

      const subjects = {};
      if (hasStages) {
        stages.forEach((st, stIdx) => {
          subjects[st.id] = stIdx === 0
            ? (parsedSubjects.length > 0
                ? parsedSubjects.map((subName, idx) => makeSub(subName, `${trackId}_${st.id}_${idx}`, idx))
                : [makeSub(`${cleanName} 기본 공부`, `${trackId}_${st.id}_0`, 0)])
            : [makeSub(`${st.label} 공부`, `${trackId}_${st.id}_0`, stIdx + 1)];
        });
      } else {
        subjects.all = parsedSubjects.length > 0
          ? parsedSubjects.map((subName, idx) => makeSub(subName, `${trackId}_sub_${idx}`, idx))
          : [makeSub(`${cleanName} 집중 공부`, `${trackId}_sub_0`, 0)];
      }

      item.hasStages = hasStages;
      item.stages = stages;
      item.subjects = subjects;

      if (state.profile.trackId === trackId) {
        state.profile.activeExamStage = hasStages ? stages[0].id : 'all';
      }
      if (typeof description === 'string') {
        item.description = description.trim() || (parsedSubjects.length > 0 ? parsedSubjects.slice(0, 4).join(' · ') : '직접 만든 나만의 커리큘럼');
      }
    } else if (typeof description === 'string') {
      item.description = description.trim() || item.description;
    }

    save(true);
    return item;
  }

  function deleteCustomTrack(trackId) {
    if (!Array.isArray(state.customTracks)) return;
    state.customTracks = state.customTracks.filter((t) => t.id !== trackId);
    if (state.profile.trackId === trackId) {
      if (state.activeTimer) window.ExamLog.TimerEngine.stop();
      state.profile.trackId = 'cpa';
      state.profile.activeExamStage = '1st';
    }
    save(true);
  }

  function findSubjectById(subjectId) {
    const allTracks = window.ExamLog.Tracks.getTrackList();
    for (const track of allTracks) {
      const list = getAllSubjectsForTrack(track.id);
      const found = list.find((s) => s.id === subjectId);
      if (found) return { ...found, trackId: track.id };
    }
    return null;
  }

  function addCustomSubject(trackId, stage, name, color) {
    const bucket = window.ExamLog.Tracks.resolveStage(trackId, stage);
    if (!state.customSubjects[trackId]) state.customSubjects[trackId] = {};
    if (!Array.isArray(state.customSubjects[trackId][bucket])) {
      state.customSubjects[trackId][bucket] = [];
    }
    const colors = window.ExamLog.Tracks.SUBJECT_COLORS;
    const pickedColor = color || colors[state.customSubjects[trackId][bucket].length % colors.length];
    const newSub = {
      id: window.ExamLog.DateUtils.uid('sub'),
      name: name.trim(),
      color: pickedColor
    };
    state.customSubjects[trackId][bucket].push(newSub);
    save(true);
    return newSub;
  }

  function renameSubject(trackId, stage, subjectId, newName) {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const bucket = window.ExamLog.Tracks.resolveStage(trackId, stage);
    const customList = (state.customSubjects[trackId] && state.customSubjects[trackId][bucket]) || [];
    const customItem = customList.find((s) => s.id === subjectId);
    if (customItem) {
      customItem.name = trimmed;
    } else {
      state.renamedSubjects[subjectId] = trimmed;
    }
    save(true);
  }

  function deleteSubject(trackId, stage, subjectId) {
    const bucket = window.ExamLog.Tracks.resolveStage(trackId, stage);
    const customList = (state.customSubjects[trackId] && state.customSubjects[trackId][bucket]) || [];
    const idx = customList.findIndex((s) => s.id === subjectId);
    if (idx !== -1) {
      customList.splice(idx, 1);
    } else if (!state.hiddenSubjectIds.includes(subjectId)) {
      state.hiddenSubjectIds.push(subjectId);
    }
    save(true);
  }

  function restorePresetSubjects(trackId) {
    const track = window.ExamLog.Tracks.getTrack(trackId);
    const presetIds = [];
    Object.values(track.subjects).forEach((arr) => arr.forEach((s) => presetIds.push(s.id)));
    state.hiddenSubjectIds = state.hiddenSubjectIds.filter((id) => !presetIds.includes(id));
    presetIds.forEach((id) => delete state.renamedSubjects[id]);
    save(true);
  }

  function addStudiedSeconds(dateKey, subjectId, seconds) {
    const secs = Math.max(0, Math.floor(seconds));
    if (secs <= 0) return;
    const rec = getDayRecord(dateKey);
    rec.subjectStudiedSec[subjectId] = (rec.subjectStudiedSec[subjectId] || 0) + secs;
  }

  const FREE_CUSTOM_TRACK_LIMIT = 1;
  const MAX_SUB_SUBJECTS = 3;
  const MAX_SUB_CHAPTERS = 5;
  const EXCELLENT_MEMBER_HOURS = 40;
  const EXCELLENT_MEMBER_SEC = EXCELLENT_MEMBER_HOURS * 3600;

  function getWeeklyExcellentProgress(weekStartKey) {
    const TimerEngine = window.ExamLog.TimerEngine;
    const seconds = (TimerEngine && typeof TimerEngine.getMyTotalWeeklySeconds === 'function')
      ? TimerEngine.getMyTotalWeeklySeconds(weekStartKey)
      : 0;
    const pct = Math.min(100, Math.round((seconds / EXCELLENT_MEMBER_SEC) * 100));
    const remainingSec = Math.max(0, EXCELLENT_MEMBER_SEC - seconds);
    return {
      seconds,
      targetHours: EXCELLENT_MEMBER_HOURS,
      targetSec: EXCELLENT_MEMBER_SEC,
      remainingSec,
      pct,
      achieved: seconds >= EXCELLENT_MEMBER_SEC
    };
  }

  function isExcellentMember(weekStartKey) {
    return getWeeklyExcellentProgress(weekStartKey).achieved;
  }

  function getSubjectHierarchy(subjectId) {
    if (!state.subjectHierarchy || typeof state.subjectHierarchy !== 'object') {
      state.subjectHierarchy = {};
    }
    if (!Array.isArray(state.subjectHierarchy[subjectId])) {
      return [];
    }
    return state.subjectHierarchy[subjectId];
  }

  function addSubSubject(subjectId, name) {
    const clean = String(name || '').trim();
    if (!clean) return { ok: false, error: '세부과목 이름을 입력해 주세요.' };
    if (!state.subjectHierarchy) state.subjectHierarchy = {};
    if (!Array.isArray(state.subjectHierarchy[subjectId])) state.subjectHierarchy[subjectId] = [];
    const list = state.subjectHierarchy[subjectId];
    if (list.length >= MAX_SUB_SUBJECTS) {
      return { ok: false, error: `세부과목은 과목당 최대 ${MAX_SUB_SUBJECTS}개까지 설정할 수 있습니다.` };
    }
    const item = {
      id: window.ExamLog.DateUtils.uid('ssub'),
      name: clean.slice(0, 28),
      chapters: []
    };
    list.push(item);
    save(true);
    return { ok: true, item };
  }

  function renameSubSubject(subjectId, subSubId, nextName) {
    const clean = String(nextName || '').trim();
    if (!clean) return;
    const list = getSubjectHierarchy(subjectId);
    const target = list.find((s) => s.id === subSubId);
    if (!target) return;
    target.name = clean.slice(0, 28);
    save(true);
  }

  function deleteSubSubject(subjectId, subSubId) {
    if (!state.subjectHierarchy || !Array.isArray(state.subjectHierarchy[subjectId])) return;
    state.subjectHierarchy[subjectId] = state.subjectHierarchy[subjectId].filter((s) => s.id !== subSubId);
    save(true);
  }

  function addSubChapter(subjectId, subSubId, name) {
    const clean = String(name || '').trim();
    if (!clean) return { ok: false, error: '소목차 이름을 입력해 주세요.' };
    const list = getSubjectHierarchy(subjectId);
    const parent = list.find((s) => s.id === subSubId);
    if (!parent) return { ok: false, error: '세부과목을 찾을 수 없습니다.' };
    if (!Array.isArray(parent.chapters)) parent.chapters = [];
    if (parent.chapters.length >= MAX_SUB_CHAPTERS) {
      return { ok: false, error: `소목차는 세부과목당 최대 ${MAX_SUB_CHAPTERS}개까지 설정할 수 있습니다.` };
    }
    const chapter = {
      id: window.ExamLog.DateUtils.uid('chap'),
      name: clean.slice(0, 36),
      done: false
    };
    parent.chapters.push(chapter);
    save(true);
    return { ok: true, chapter };
  }

  function toggleSubChapter(subjectId, subSubId, chapterId) {
    const list = getSubjectHierarchy(subjectId);
    const parent = list.find((s) => s.id === subSubId);
    if (!parent || !Array.isArray(parent.chapters)) return;
    const chap = parent.chapters.find((c) => c.id === chapterId);
    if (!chap) return;
    chap.done = !chap.done;
    save(true);
  }

  function deleteSubChapter(subjectId, subSubId, chapterId) {
    const list = getSubjectHierarchy(subjectId);
    const parent = list.find((s) => s.id === subSubId);
    if (!parent || !Array.isArray(parent.chapters)) return;
    parent.chapters = parent.chapters.filter((c) => c.id !== chapterId);
    save(true);
  }

  function isAdmin() {
    const stateEmail = (state.auth && state.auth.email) || '';
    const fbUser = window.ExamLog.Firebase && typeof window.ExamLog.Firebase.getCurrentUser === 'function'
      ? window.ExamLog.Firebase.getCurrentUser()
      : null;
    const email = stateEmail || (fbUser && fbUser.email) || '';
    if (window.ExamLog.Firebase && typeof window.ExamLog.Firebase.isAdminEmail === 'function') {
      return window.ExamLog.Firebase.isAdminEmail(email);
    }
    return String(email).trim().toLowerCase() === 'toentersogong0124@gmail.com';
  }

  function canWriteCommunity() {
    // New policy: Community posts & comments are 100% FREE for all users!
    return true;
  }

  function canCreateMoreCustomTracks() {
    if (isPro()) return true;
    return getCustomTracks().length < FREE_CUSTOM_TRACK_LIMIT;
  }

  function setTheme(themeId) {
    state.profile.theme = themeId || 'crimson';
    document.documentElement.setAttribute('data-theme', state.profile.theme);
    save(true);
  }

  function setCustomBadge(badgeText) {
    state.profile.customBadge = String(badgeText || '').trim();
    save(true);
  }

  function getPrivateRooms() {
    return Array.isArray(state.privateRooms) ? state.privateRooms : [];
  }

  function createPrivateRoom(name) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    const code = 'GOD-' + String(Math.floor(1000 + Math.random() * 9000));
    const room = {
      id: `room_${code.toLowerCase()}`,
      code,
      name: clean,
      createdAt: Date.now()
    };
    if (!Array.isArray(state.privateRooms)) state.privateRooms = [];
    state.privateRooms.unshift(room);
    save(true);
    return room;
  }

  function joinPrivateRoom(code, displayName) {
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode) return null;
    const id = `room_${cleanCode.toLowerCase()}`;
    if (!Array.isArray(state.privateRooms)) state.privateRooms = [];
    let existing = state.privateRooms.find((r) => r.id === id);
    if (!existing) {
      existing = {
        id,
        code: cleanCode,
        name: String(displayName || '').trim() || `비공개 스터디 (${cleanCode})`,
        createdAt: Date.now()
      };
      state.privateRooms.unshift(existing);
      save(true);
    }
    return existing;
  }

  function leavePrivateRoom(roomId) {
    if (!Array.isArray(state.privateRooms)) return;
    state.privateRooms = state.privateRooms.filter((r) => r.id !== roomId);
    save(true);
  }

  function getTier() {
    return (state.membership && state.membership.tier) || 'free';
  }

  function isPro() {
    if (isAdmin()) return true;
    const t = getTier();
    return t === 'annual' || t === 'lifetime';
  }

  function isLifetime() {
    return getTier() === 'lifetime';
  }

  function addLocalBan({ id, uid, email, nickname, reason }) {
    if (!Array.isArray(state.adminBans)) state.adminBans = [];
    const banId = id || uid || `ban_${Date.now()}`;
    state.adminBans = state.adminBans.filter((b) => b.id !== banId);
    state.adminBans.unshift({
      id: banId,
      uid: uid || '',
      email: email || '',
      nickname: nickname || '회원',
      reason: reason || '운영 정책 위반',
      bannedAt: Date.now()
    });
    save(true);
  }

  function removeLocalBan(banId) {
    if (!Array.isArray(state.adminBans)) return;
    state.adminBans = state.adminBans.filter((b) => b.id !== banId);
    save(true);
  }

  function getLocalBans() {
    return Array.isArray(state.adminBans) ? state.adminBans : [];
  }

  function setMembershipTier(tier) {
    if (!['free', 'annual', 'lifetime'].includes(tier)) return;
    state.membership = {
      tier,
      upgradedAt: tier === 'free' ? null : Date.now()
    };
    save(true, { skipCloud: true, skipTimestamp: true });
  }

  function getActiveDday() {
    if (!Array.isArray(state.ddays) || state.ddays.length === 0) return null;
    return state.ddays.find((d) => d.id === state.activeDdayId) || state.ddays[0];
  }

  function addDday(title, targetDate) {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle || !targetDate) return null;
    const item = {
      id: window.ExamLog.DateUtils.uid('dday'),
      title: cleanTitle,
      targetDate
    };
    if (!Array.isArray(state.ddays)) state.ddays = [];
    state.ddays.unshift(item);
    state.activeDdayId = item.id;
    save(true);
    return item;
  }

  function selectDday(id) {
    state.activeDdayId = id;
    save(true);
  }

  function deleteDday(id) {
    state.ddays = (state.ddays || []).filter((d) => d.id !== id);
    if (state.activeDdayId === id) {
      state.activeDdayId = state.ddays[0] ? state.ddays[0].id : null;
    }
    save(true);
  }

  function formatDateDot(ts) {
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}.${m}.${day}`;
  }

  function saveProfileSnapshotForCurrentUser() {
    const uid = (state.auth && state.auth.uid) || state.profile.ownerUid || '';
    const email = (state.auth && state.auth.email) || '';
    if (!uid && !email) return;
    saveProfileSnapshot(uid, email, state.profile);
  }

  function getNicknameChangeStatus(uid, email) {
    const snap = getProfileSnapshot(uid, email);
    const snapChangedAt = (snap && typeof snap.nicknameChangedAt === 'number') ? snap.nicknameChangedAt : 0;
    const stateChangedAt = (typeof state.profile.nicknameChangedAt === 'number') ? state.profile.nicknameChangedAt : 0;
    const changedAt = Math.max(snapChangedAt, stateChangedAt) || null;

    if (!changedAt) {
      return {
        canChange: true,
        remainingDays: 0,
        lastChangedDateStr: '',
        nextAllowedDateStr: '',
        lastChangedAt: null
      };
    }

    const nextAllowedAt = changedAt + NICKNAME_COOLDOWN_MS;
    const diffMs = nextAllowedAt - Date.now();
    if (diffMs <= 0) {
      return {
        canChange: true,
        remainingDays: 0,
        lastChangedDateStr: formatDateDot(changedAt),
        nextAllowedDateStr: formatDateDot(nextAllowedAt),
        lastChangedAt: changedAt
      };
    }

    const remainingDays = Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
    return {
      canChange: false,
      remainingDays,
      lastChangedDateStr: formatDateDot(changedAt),
      nextAllowedDateStr: formatDateDot(nextAllowedAt),
      lastChangedAt: changedAt
    };
  }

  function changeNickname({ uid, email, newNickname, notify = true }) {
    const targetUid = uid || (state.auth && state.auth.uid) || state.profile.ownerUid || '';
    const targetEmail = email || (state.auth && state.auth.email) || '';
    const clean = String(newNickname || '').trim().slice(0, 16);
    if (!clean) {
      return { ok: false, error: '새 닉네임을 입력해 주세요.' };
    }
    if (clean === state.profile.nickname) {
      return { ok: false, error: '현재 사용 중인 닉네임과 동일합니다.' };
    }
    const status = getNicknameChangeStatus(targetUid, targetEmail);
    if (!status.canChange) {
      return {
        ok: false,
        error: `닉네임은 2개월(60일)에 1회만 변경할 수 있습니다. (다음 변경 가능일: ${status.nextAllowedDateStr} · ${status.remainingDays}일 남음)`
      };
    }

    const now = Date.now();
    const prev = getProfileSnapshot(targetUid, targetEmail) || state.profile;
    saveProfileSnapshot(targetUid, targetEmail, {
      ...prev,
      nickname: clean,
      nicknameUpdatedAt: now,
      nicknameChangedAt: now,
      onboarded: true
    });

    state.profile.nickname = clean;
    state.profile.nicknameUpdatedAt = now;
    state.profile.nicknameChangedAt = now;
    if (targetUid) state.profile.ownerUid = targetUid;
    save(notify);
    if (typeof flushCloudPush === 'function' && state.auth && state.auth.signedIn) {
      flushCloudPush();
    }
    return {
      ok: true,
      nickname: clean,
      lastChangedDateStr: formatDateDot(now),
      nextAllowedDateStr: formatDateDot(now + NICKNAME_COOLDOWN_MS)
    };
  }

  function changeNicknameFromLogin({ uid, email, newNickname }) {
    return changeNickname({ uid, email, newNickname, notify: false });
  }

  function setAuthUser({ provider, uid, email, name, photoURL, isReturningUser }) {
    const prevOwnerUid = (state.profile && state.profile.ownerUid) || '';
    const isAccountSwitch = Boolean(prevOwnerUid && uid && prevOwnerUid !== uid);

    state.auth = {
      signedIn: true,
      provider: provider || 'google',
      uid: uid || '',
      email: email || '',
      name: name || '',
      photoURL: photoURL || '',
      signedInAt: Date.now()
    };

    // If switching between two accounts on the same browser, immediately restore this UID's local backup if present
    if (isAccountSwitch) {
      resetCloudSyncState();
      const backup = loadUserLocalBackup(uid);
      if (backup) {
        applyPortableState(backup, uid);
      }
    }

    const snap = getProfileSnapshot(uid, email);
    if (snap && snap.onboarded) {
      // Restore exact saved profile for this account -> skip onboarding & preserve nickname cooldown
      state.profile.ownerUid = uid || state.profile.ownerUid;
      state.profile.nickname = snap.nickname || state.profile.nickname || name || '열공수험생';
      state.profile.nicknameUpdatedAt = typeof snap.nicknameUpdatedAt === 'number'
        ? snap.nicknameUpdatedAt
        : (state.profile.nicknameUpdatedAt || null);
      state.profile.nicknameChangedAt = Math.max(
        typeof snap.nicknameChangedAt === 'number' ? snap.nicknameChangedAt : 0,
        typeof state.profile.nicknameChangedAt === 'number' ? state.profile.nicknameChangedAt : 0
      ) || null;
      // Only apply snap.trackId if it's still valid (built-in or in customTracks)
      const snapTrack = snap.trackId || '';
      const snapTrackValid = snapTrack && (
        Boolean(window.ExamLog.Tracks.TRACKS[snapTrack]) ||
        (Array.isArray(state.customTracks) && state.customTracks.some((t) => t.id === snapTrack))
      );
      if (snapTrackValid) {
        state.profile.trackId = snapTrack;
        state.profile.activeExamStage = snap.activeExamStage || state.profile.activeExamStage || '1st';
      }
      if (snap.theme) state.profile.theme = snap.theme;
      if (typeof snap.customBadge === 'string') state.profile.customBadge = snap.customBadge;
      if (snap.avatarUrl) state.profile.avatarUrl = snap.avatarUrl;
      else if (photoURL && !state.profile.avatarUrl) state.profile.avatarUrl = photoURL;
      state.profile.onboarded = true;
      saveProfileSnapshot(uid, email, state.profile);
    } else if (state.profile.onboarded && (!state.profile.ownerUid || state.profile.ownerUid === uid)) {
      // Existing local onboarded profile belongs to this user -> bind & persist snapshot
      state.profile.ownerUid = uid || '';
      if (photoURL && !state.profile.avatarUrl) state.profile.avatarUrl = photoURL;
      saveProfileSnapshot(uid, email, state.profile);
    } else if (isReturningUser) {
      // Returning user logging in on a new browser/device -> restore Firebase displayName & skip onboarding
      state.profile.ownerUid = uid || '';
      state.profile.nickname = (name && name.trim()) || state.profile.nickname || '열공수험생';
      if (photoURL && !state.profile.avatarUrl) state.profile.avatarUrl = photoURL;
      state.profile.onboarded = true;
      saveProfileSnapshot(uid, email, state.profile);
    } else {
      // First-time signup -> pre-fill default name & let onboarding run once
      state.profile.ownerUid = uid || '';
      state.profile.onboarded = false;
      if (name && (!state.profile.nickname || state.profile.nickname === '열공수험생')) {
        state.profile.nickname = name;
      }
      if (photoURL && !state.profile.avatarUrl) {
        state.profile.avatarUrl = photoURL;
      }
    }

    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('data-theme', state.profile.theme || 'crimson');
    }

    // Do NOT bump updatedAt or push before syncFromCloud completes
    save(true, { skipCloud: true, skipTimestamp: true });
  }

  function clearAuthUser() {
    saveProfileSnapshotForCurrentUser();
    if (state.auth && state.auth.uid) {
      saveUserLocalBackup(state.auth.uid, extractSyncPayload(state));
    }
    resetCloudSyncState();
    state.auth = {
      signedIn: false,
      provider: null,
      uid: '',
      email: '',
      name: '',
      photoURL: '',
      signedInAt: null
    };
    save(true, { skipCloud: true, skipTimestamp: true });
  }

  function setSubjectPlannedMin(dateKey, subjectId, minutes) {
    const rec = getDayRecord(dateKey);
    rec.subjectPlannedMin[subjectId] = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
    save(true);
  }

  // Focus Guard (타 앱 차단 원칙 & 허용 앱 화이트리스트)
  function setFocusGuardEnabled(enabled) {
    state.focusGuard.enabled = Boolean(enabled);
    if (!state.focusGuard.enabled) {
      state.focusGuard.activeAllowedAppId = null;
    }
    save(true);
  }

  function getEnabledAllowedApps() {
    return (state.focusGuard.allowedApps || []).filter((a) => a.enabled);
  }

  function toggleAllowedApp(appId) {
    const app = state.focusGuard.allowedApps.find((a) => a.id === appId);
    if (!app) return;
    app.enabled = !app.enabled;
    if (!app.enabled && state.focusGuard.activeAllowedAppId === appId) {
      state.focusGuard.activeAllowedAppId = null;
    }
    save(true);
  }

  function addAllowedApp(name, category) {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const item = {
      id: window.ExamLog.DateUtils.uid('app'),
      name: trimmed,
      category: category || '공부도구',
      enabled: true,
      isPreset: false
    };
    state.focusGuard.allowedApps.unshift(item);
    save(true);
    return item;
  }

  function deleteAllowedApp(appId) {
    state.focusGuard.allowedApps = state.focusGuard.allowedApps.filter((a) => a.id !== appId);
    if (state.focusGuard.activeAllowedAppId === appId) {
      state.focusGuard.activeAllowedAppId = null;
    }
    save(true);
  }

  function setActiveAllowedApp(appId) {
    state.focusGuard.activeAllowedAppId = state.focusGuard.activeAllowedAppId === appId ? null : appId;
    save(true);
  }

  function recordAwayLog(entry) {
    state.focusGuard.awayLogs.unshift({
      id: window.ExamLog.DateUtils.uid('away'),
      ...entry,
      at: Date.now()
    });
    if (state.focusGuard.awayLogs.length > 30) {
      state.focusGuard.awayLogs.length = 30;
    }
    save(true);
  }

  /**
   * Community service layer (abstracted for future backend swap)
   */
  const CommunityAPI = {
    getPosts(trackId) {
      const map = state.community.postsByTrack;
      if (!Array.isArray(map[trackId])) map[trackId] = [];
      return map[trackId];
    },
    addPost(trackId, { category, content, studyBadge, imageUrl, imageVerifiedLabel, moderationStatus, moderationCategory, moderationReason }) {
      const posts = this.getPosts(trackId);
      const adminUser = isAdmin();
      const post = {
        id: window.ExamLog.DateUtils.uid('post'),
        author: adminUser ? '관리자' : (state.profile.nickname || '수험생'),
        authorPhoto: adminUser ? '' : (state.profile.avatarUrl || ''),
        authorUid: (state.auth && state.auth.uid) || '',
        authorEmail: (state.auth && state.auth.email) || '',
        authorTier: getTier(),
        isAdminAuthor: adminUser,
        isExcellentAuthor: isExcellentMember(),
        category: category || 'free',
        content: content.trim(),
        studyBadge: studyBadge || '',
        imageUrl: imageUrl || '',
        imageVerifiedLabel: imageVerifiedLabel || '',
        moderationStatus: moderationStatus || 'approved',
        moderationCategory: moderationCategory || '',
        moderationReason: moderationReason || '',
        likes: 0,
        likedByMe: false,
        isMine: true,
        createdAt: Date.now(),
        comments: []
      };
      posts.unshift(post);
      save(true);
      return post;
    },
    approvePost(trackId, postId) {
      const post = this.getPosts(trackId).find((p) => p.id === postId);
      if (!post) return;
      post.moderationStatus = 'approved';
      post.moderationCategory = '';
      post.moderationReason = '';
      save(true);
    },
    deletePost(trackId, postId) {
      const map = state.community.postsByTrack;
      if (!Array.isArray(map[trackId])) return;
      map[trackId] = map[trackId].filter((p) => p.id !== postId);
      save(true);
    },
    toggleLike(trackId, postId) {
      const post = this.getPosts(trackId).find((p) => p.id === postId);
      if (!post) return;
      post.likedByMe = !post.likedByMe;
      post.likes = Math.max(0, (post.likes || 0) + (post.likedByMe ? 1 : -1));
      save(true);
    },
    addComment(trackId, postId, text, moderationMeta) {
      const post = this.getPosts(trackId).find((p) => p.id === postId);
      if (!post) return;
      if (!Array.isArray(post.comments)) post.comments = [];
      const adminUser = isAdmin();
      post.comments.push({
        id: window.ExamLog.DateUtils.uid('cmt'),
        author: adminUser ? '관리자' : (state.profile.nickname || '수험생'),
        authorPhoto: adminUser ? '' : (state.profile.avatarUrl || ''),
        authorUid: (state.auth && state.auth.uid) || '',
        authorEmail: (state.auth && state.auth.email) || '',
        authorTier: getTier(),
        isAdminAuthor: adminUser,
        isExcellentAuthor: isExcellentMember(),
        moderationStatus: (moderationMeta && moderationMeta.moderationStatus) || 'approved',
        moderationCategory: (moderationMeta && moderationMeta.moderationCategory) || '',
        moderationReason: (moderationMeta && moderationMeta.moderationReason) || '',
        text: text.trim(),
        isMine: true,
        createdAt: Date.now()
      });
      save(true);
    },
    approveComment(trackId, postId, commentId) {
      const post = this.getPosts(trackId).find((p) => p.id === postId);
      if (!post || !Array.isArray(post.comments)) return;
      const cmt = post.comments.find((c) => c.id === commentId);
      if (!cmt) return;
      cmt.moderationStatus = 'approved';
      cmt.moderationCategory = '';
      cmt.moderationReason = '';
      save(true);
    },
    deleteComment(trackId, postId, commentId) {
      const post = this.getPosts(trackId).find((p) => p.id === postId);
      if (!post || !Array.isArray(post.comments)) return;
      post.comments = post.comments.filter((c) => c.id !== commentId);
      save(true);
    },
    getMyComments(uid, email) {
      const cleanUid = String(uid || (state.auth && state.auth.uid) || '').trim();
      const cleanEmail = String(email || (state.auth && state.auth.email) || '').trim().toLowerCase();
      const map = (state.community && state.community.postsByTrack) || {};
      const mine = [];
      Object.keys(map).forEach((trackId) => {
        const posts = Array.isArray(map[trackId]) ? map[trackId] : [];
        posts.forEach((post) => {
          const comments = Array.isArray(post && post.comments) ? post.comments : [];
          comments.forEach((c) => {
            if (!c) return;
            const cUid = String(c.authorUid || '').trim();
            const cEmail = String(c.authorEmail || '').trim().toLowerCase();
            const matched = Boolean(
              c.isMine ||
              (cleanUid && cUid && cUid === cleanUid) ||
              (cleanEmail && cEmail && cEmail === cleanEmail)
            );
            if (matched) {
              mine.push({
                id: c.id || `${post.id}_${c.createdAt || 0}`,
                postId: post.id,
                trackId,
                postAuthor: post.author || '수험생',
                postContent: String(post.content || '').trim(),
                commentCount: comments.length,
                author: c.author || '',
                text: String(c.text || '').trim(),
                moderationStatus: c.moderationStatus || 'approved',
                createdAt: typeof c.createdAt === 'number' ? c.createdAt : (typeof post.createdAt === 'number' ? post.createdAt : 0),
                source: 'local'
              });
            }
          });
        });
      });
      mine.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return mine;
    }
  };

  window.ExamLog.Store = {
    getState,
    save,
    subscribe,
    replaceState,
    syncFromCloud,
    flushCloudPush,
    resetCloudSyncState,
    getDayRecord,
    getWeeklySlots,
    getMonthlySlots,
    getWeeklyTimetable,
    getSubjects,
    getAllSubjectsForTrack,
    TIMETABLE_COLOR_HEX,
    matchSubjectForTimetable,
    getSubjectColorKey,
    getUnifiedTimetableColor,
    setSubjectTimetableColor,
    getCustomTracks,
    createCustomTrack,
    updateCustomTrack,
    deleteCustomTrack,
    findSubjectById,
    addCustomSubject,
    renameSubject,
    deleteSubject,
    restorePresetSubjects,
    addStudiedSeconds,
    setSubjectPlannedMin,
    setAuthUser,
    clearAuthUser,
    NICKNAME_COOLDOWN_DAYS,
    getProfileSnapshot,
    saveProfileSnapshotForCurrentUser,
    getNicknameChangeStatus,
    changeNickname,
    changeNicknameFromLogin,
    isAdmin,
    canWriteCommunity,
    canCreateMoreCustomTracks,
    FREE_CUSTOM_TRACK_LIMIT,
    EXCELLENT_MEMBER_HOURS,
    getWeeklyExcellentProgress,
    isExcellentMember,
    MAX_SUB_SUBJECTS,
    MAX_SUB_CHAPTERS,
    getSubjectHierarchy,
    addSubSubject,
    renameSubSubject,
    deleteSubSubject,
    addSubChapter,
    toggleSubChapter,
    deleteSubChapter,
    setTheme,
    setCustomBadge,
    getPrivateRooms,
    createPrivateRoom,
    joinPrivateRoom,
    leavePrivateRoom,
    getTier,
    isPro,
    isLifetime,
    setMembershipTier,
    addLocalBan,
    removeLocalBan,
    getLocalBans,
    getActiveDday,
    addDday,
    selectDday,
    deleteDday,
    setFocusGuardEnabled,
    getEnabledAllowedApps,
    toggleAllowedApp,
    addAllowedApp,
    deleteAllowedApp,
    setActiveAllowedApp,
    recordAwayLog,
    CommunityAPI
  };
})();
