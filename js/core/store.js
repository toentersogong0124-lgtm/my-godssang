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

  function saveProfileSnapshot(uid, email, snap) {
    const map = loadProfileMap();
    const cleanUid = String(uid || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const payload = {
      nickname: snap.nickname || '열공수험생',
      nicknameUpdatedAt: typeof snap.nicknameUpdatedAt === 'number' ? snap.nicknameUpdatedAt : null,
      trackId: snap.trackId || 'cpa',
      activeExamStage: snap.activeExamStage || '1st',
      avatarUrl: snap.avatarUrl || '',
      onboarded: Boolean(snap.onboarded),
      updatedAt: Date.now()
    };
    if (cleanUid) map[`uid:${cleanUid}`] = payload;
    if (cleanEmail) map[`email:${cleanEmail}`] = payload;
    saveProfileMap(map);
    return payload;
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

  function save(notify = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors gracefully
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

  /**
   * Returns active subjects for a given track and stage (e.g. '1st' | '2nd' | 'arts' | 'sci' | 'med' | 'all').
   */
  function getSubjects(trackId, stage) {
    const Tracks = window.ExamLog.Tracks;
    const track = Tracks.getTrack(trackId);
    const bucket = Tracks.resolveStage(trackId, stage);

    const presets = (track.subjects[bucket] || [])
      .filter((s) => !state.hiddenSubjectIds.includes(s.id))
      .map((s) => ({
        ...s,
        name: state.renamedSubjects[s.id] || s.name,
        isPreset: true
      }));

    const customBucket = (state.customSubjects[trackId] && state.customSubjects[trackId][bucket]) || [];
    const customs = customBucket.map((s) => ({ ...s, isPreset: false }));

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
    save(true);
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
    const updatedAt = (snap && typeof snap.nicknameUpdatedAt === 'number')
      ? snap.nicknameUpdatedAt
      : (typeof state.profile.nicknameUpdatedAt === 'number' ? state.profile.nicknameUpdatedAt : null);

    if (!updatedAt) {
      return {
        canChange: true,
        remainingDays: 0,
        nextAllowedDateStr: '',
        lastChangedAt: null
      };
    }

    const nextAllowedAt = updatedAt + NICKNAME_COOLDOWN_MS;
    const diffMs = nextAllowedAt - Date.now();
    if (diffMs <= 0) {
      return {
        canChange: true,
        remainingDays: 0,
        nextAllowedDateStr: formatDateDot(nextAllowedAt),
        lastChangedAt: updatedAt
      };
    }

    const remainingDays = Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
    return {
      canChange: false,
      remainingDays,
      nextAllowedDateStr: formatDateDot(nextAllowedAt),
      lastChangedAt: updatedAt
    };
  }

  function changeNicknameFromLogin({ uid, email, newNickname }) {
    const clean = String(newNickname || '').trim().slice(0, 16);
    if (!clean) {
      return { ok: false, error: '새 닉네임을 입력해 주세요.' };
    }
    const status = getNicknameChangeStatus(uid, email);
    if (!status.canChange) {
      return {
        ok: false,
        error: `닉네임은 2개월(60일)에 1회만 변경할 수 있습니다. (다음 변경 가능일: ${status.nextAllowedDateStr} · ${status.remainingDays}일 남음)`
      };
    }

    const now = Date.now();
    const prev = getProfileSnapshot(uid, email) || state.profile;
    saveProfileSnapshot(uid, email, {
      ...prev,
      nickname: clean,
      nicknameUpdatedAt: now,
      onboarded: true
    });

    state.profile.nickname = clean;
    state.profile.nicknameUpdatedAt = now;
    if (uid) state.profile.ownerUid = uid;
    save(false);
    return { ok: true, nickname: clean, nextAllowedDateStr: formatDateDot(now + NICKNAME_COOLDOWN_MS) };
  }

  function setAuthUser({ provider, uid, email, name, photoURL, isReturningUser }) {
    state.auth = {
      signedIn: true,
      provider: provider || 'google',
      uid: uid || '',
      email: email || '',
      name: name || '',
      photoURL: photoURL || '',
      signedInAt: Date.now()
    };

    const snap = getProfileSnapshot(uid, email);
    if (snap && snap.onboarded) {
      // Restore exact saved profile for this account -> skip onboarding & preserve locked nickname
      state.profile.ownerUid = uid || state.profile.ownerUid;
      state.profile.nickname = snap.nickname || state.profile.nickname || name || '열공수험생';
      state.profile.nicknameUpdatedAt = typeof snap.nicknameUpdatedAt === 'number'
        ? snap.nicknameUpdatedAt
        : (state.profile.nicknameUpdatedAt || Date.now());
      state.profile.trackId = snap.trackId || state.profile.trackId || 'cpa';
      state.profile.activeExamStage = snap.activeExamStage || state.profile.activeExamStage || '1st';
      if (snap.avatarUrl) state.profile.avatarUrl = snap.avatarUrl;
      else if (photoURL && !state.profile.avatarUrl) state.profile.avatarUrl = photoURL;
      state.profile.onboarded = true;
      saveProfileSnapshot(uid, email, state.profile);
    } else if (state.profile.onboarded && (!state.profile.ownerUid || state.profile.ownerUid === uid)) {
      // Existing local onboarded profile belongs to this user -> bind & persist snapshot
      state.profile.ownerUid = uid || '';
      if (!state.profile.nicknameUpdatedAt) state.profile.nicknameUpdatedAt = Date.now();
      if (photoURL && !state.profile.avatarUrl) state.profile.avatarUrl = photoURL;
      saveProfileSnapshot(uid, email, state.profile);
    } else if (isReturningUser) {
      // Returning user logging in on a new browser/device -> restore Firebase displayName & skip onboarding
      state.profile.ownerUid = uid || '';
      state.profile.nickname = (name && name.trim()) || state.profile.nickname || '열공수험생';
      if (!state.profile.nicknameUpdatedAt) state.profile.nicknameUpdatedAt = Date.now();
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

    save(true);
  }

  function clearAuthUser() {
    saveProfileSnapshotForCurrentUser();
    state.auth = {
      signedIn: false,
      provider: null,
      uid: '',
      email: '',
      name: '',
      photoURL: '',
      signedInAt: null
    };
    save(true);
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
    }
  };

  window.ExamLog.Store = {
    getState,
    save,
    subscribe,
    replaceState,
    getDayRecord,
    getWeeklySlots,
    getMonthlySlots,
    getWeeklyTimetable,
    getSubjects,
    getAllSubjectsForTrack,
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
