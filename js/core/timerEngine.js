(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const tickListeners = new Set();
  const awayListeners = new Set();
  let intervalId = null;
  let blurCheckTimeout = null;
  let windowFocused = true;
  let lastCheckpointMs = 0;
  let lastHeartbeatSaveMs = 0;

  const CHECKPOINT_INTERVAL_MS = 30 * 1000;
  const HEARTBEAT_SAVE_INTERVAL_MS = 5 * 1000;
  const SLEEP_GAP_MS = 15 * 1000;

  function isPageHidden() {
    return typeof document !== 'undefined' && Boolean(document.hidden);
  }

  function isAwayPaused() {
    const active = window.ExamLog.Store && window.ExamLog.Store.getState().activeTimer;
    return Boolean(active && typeof active.awaySince === 'number' && active.awaySince > 0);
  }

  function notifyTickListeners() {
    tickListeners.forEach((fn) => {
      try { fn(); } catch (e) { console.error(e); }
    });
  }

  function emitAwayNotification(awaySec, subjectId) {
    if (awaySec < 2) return;
    const Store = window.ExamLog.Store;
    Store.recordAwayLog({
      durationSec: awaySec,
      status: 'blocked',
      subjectId
    });
    const fire = () => {
      awayListeners.forEach((fn) => {
        try {
          fn({ awaySec, subjectId });
        } catch (e) {
          console.error(e);
        }
      });
    };
    if (awayListeners.size > 0) {
      fire();
    } else {
      // Allow app.js bootstrap to attach onAwayReturn listener right after init()
      setTimeout(fire, 60);
    }
  }

  function stopLoop() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  /**
   * Splits elapsed duration across midnight boundaries accurately so
   * studying past 00:00 attributes seconds to the exact calendar day.
   */
  function allocateAcrossDays(startMs, endMs, subjectId) {
    if (endMs <= startMs) return;
    const DateUtils = window.ExamLog.DateUtils;
    const Store = window.ExamLog.Store;

    let cursor = startMs;
    while (cursor < endMs) {
      const cursorDate = new Date(cursor);
      const nextMidnight = new Date(
        cursorDate.getFullYear(),
        cursorDate.getMonth(),
        cursorDate.getDate() + 1,
        0, 0, 0, 0
      ).getTime();

      const segmentEnd = Math.min(endMs, nextMidnight);
      const segmentSec = Math.floor((segmentEnd - cursor) / 1000);
      if (segmentSec > 0) {
        Store.addStudiedSeconds(DateUtils.toDateKey(cursorDate), subjectId, segmentSec);
      }
      cursor = segmentEnd;
      if (segmentEnd === endMs) break;
    }
  }

  function getEffectiveNowForActive(active) {
    if (!active) return Date.now();
    // Frozen while away: never count any time past already-committed startedAt
    if (typeof active.awaySince === 'number' && active.awaySince > 0) {
      return active.startedAt;
    }
    const now = Date.now();
    // If OS/browser froze JS execution without firing visibilitychange, cap at last verified heartbeat
    if (typeof active.lastHeartbeatAt === 'number' && active.lastHeartbeatAt > 0 && now - active.lastHeartbeatAt >= SLEEP_GAP_MS) {
      return Math.max(active.startedAt, active.lastHeartbeatAt);
    }
    return now;
  }

  function getActiveElapsedForDate(dateKey, subjectId) {
    const state = window.ExamLog.Store.getState();
    const active = state.activeTimer;
    if (!active || active.subjectId !== subjectId) return 0;

    const effectiveNow = getEffectiveNowForActive(active);
    const startMs = active.startedAt;
    if (effectiveNow <= startMs) return 0;

    const targetStart = window.ExamLog.DateUtils.parseDateKey(dateKey).getTime();
    const targetEnd = targetStart + 86400000;

    const overlapStart = Math.max(startMs, targetStart);
    const overlapEnd = Math.min(effectiveNow, targetEnd);
    if (overlapEnd <= overlapStart) return 0;
    return Math.floor((overlapEnd - overlapStart) / 1000);
  }

  function getSubjectSecondsOnDate(dateKey, subjectId) {
    const rec = window.ExamLog.Store.getDayRecord(dateKey);
    const saved = rec.subjectStudiedSec[subjectId] || 0;
    return saved + getActiveElapsedForDate(dateKey, subjectId);
  }

  function getTotalSecondsOnDate(dateKey, trackId) {
    const Store = window.ExamLog.Store;
    const Tracks = window.ExamLog.Tracks;
    const subjects = Store.getAllSubjectsForTrack(trackId);
    const rec = Store.getDayRecord(dateKey);
    const seen = new Set();
    let total = 0;

    subjects.forEach((s) => {
      seen.add(s.id);
      total += getSubjectSecondsOnDate(dateKey, s.id);
    });

    // Also include seconds from hidden preset subjects or custom-track subjects belonging to this track
    const presetIds = new Set();
    if (Tracks && typeof Tracks.getTrack === 'function') {
      const trackObj = Tracks.getTrack(trackId);
      if (trackObj && trackObj.subjects) {
        Object.values(trackObj.subjects).forEach((arr) => {
          if (Array.isArray(arr)) arr.forEach((s) => presetIds.add(s.id));
        });
      }
    }

    Object.keys(rec.subjectStudiedSec || {}).forEach((subId) => {
      if (!seen.has(subId)) {
        const belongsByPreset = presetIds.has(subId);
        const belongsByPrefix = Boolean(trackId && String(subId).startsWith(`${trackId}_`));
        const sub = (!belongsByPreset && !belongsByPrefix) ? Store.findSubjectById(subId) : null;
        if (belongsByPreset || belongsByPrefix || (sub && sub.trackId === trackId)) {
          total += rec.subjectStudiedSec[subId] || 0;
        }
      }
    });

    return total;
  }

  function getWeeklySubjectSeconds(weekStartKey, subjectId) {
    const keys = window.ExamLog.DateUtils.getWeekKeys(weekStartKey);
    return keys.reduce((sum, key) => sum + getSubjectSecondsOnDate(key, subjectId), 0);
  }

  function getMyTotalWeeklySeconds(weekStartKey) {
    const DateUtils = window.ExamLog.DateUtils;
    const Store = window.ExamLog.Store;
    const wKey = weekStartKey || DateUtils.getWeekStartKey(DateUtils.todayKey());
    const keys = DateUtils.getWeekKeys(wKey);
    const state = Store.getState();
    const active = state.activeTimer;
    let total = 0;

    keys.forEach((dKey) => {
      const rec = state.dailyRecords && state.dailyRecords[dKey];
      const map = (rec && rec.subjectStudiedSec) || {};
      Object.keys(map).forEach((subId) => {
        total += map[subId] || 0;
      });
      if (active) {
        total += getActiveElapsedForDate(dKey, active.subjectId);
      }
    });
    return total;
  }

  /**
   * Freezes the active timer the exact moment the user leaves the web app
   * (tab switch, app switch, screen lock, Split View blur, or page unload).
   * Persists awaySince in localStorage so Safari tab reloads or delayed pagehide
   * events can never leak background time into study records.
   */
  function enterAwayState(reason, options) {
    const opts = options || {};
    const Store = window.ExamLog.Store;
    const state = Store.getState();
    const active = state.activeTimer;

    if (!active) {
      if (opts.keepalive && typeof Store.flushCloudPush === 'function') {
        Store.flushCloudPush({ keepalive: true });
      }
      return false;
    }

    // Already frozen: never re-commit or shift awaySince!
    if (typeof active.awaySince === 'number' && active.awaySince > 0) {
      stopLoop();
      if (opts.keepalive && typeof Store.flushCloudPush === 'function') {
        Store.flushCloudPush({ keepalive: true });
      }
      return false;
    }

    const now = Date.now();
    const maxVerifiedEnd = (typeof active.lastHeartbeatAt === 'number' && active.lastHeartbeatAt > 0)
      ? Math.min(now, active.lastHeartbeatAt + 3000)
      : now;
    const commitEnd = Math.max(active.startedAt, maxVerifiedEnd);
    const commitSec = Math.floor((commitEnd - active.startedAt) / 1000);
    if (commitSec > 0) {
      const exactEnd = active.startedAt + commitSec * 1000;
      allocateAcrossDays(active.startedAt, exactEnd, active.subjectId);
      active.sessionAccumulatedSec = (active.sessionAccumulatedSec || 0) + commitSec;
      active.startedAt = exactEnd;
    }

    active.awaySince = now;
    active.awayReason = reason || 'hidden';
    active.lastHeartbeatAt = now;
    lastCheckpointMs = now;
    stopLoop();

    Store.save(false, opts.keepalive ? { keepalive: true } : undefined);
    if (opts.keepalive && typeof Store.flushCloudPush === 'function') {
      Store.flushCloudPush({ keepalive: true });
    }
    updateDocumentTitle();
    notifyTickListeners();
    return true;
  }

  /**
   * Resumes a frozen timer when the user genuinely returns to the foreground,
   * excluding the entire away duration from study time.
   */
  function exitAwayState() {
    if (isPageHidden()) return false;
    const Store = window.ExamLog.Store;
    const state = Store.getState();
    const active = state.activeTimer;
    if (!active) return false;

    const now = Date.now();
    let awaySec = 0;
    let recovered = false;

    if (typeof active.awaySince === 'number' && active.awaySince > 0) {
      awaySec = Math.max(0, Math.floor((now - active.awaySince) / 1000));
      active.awaySince = null;
      active.awayReason = null;
      active.startedAt = now;
      active.lastHeartbeatAt = now;
      lastCheckpointMs = now;
      lastHeartbeatSaveMs = now;
      recovered = true;
    } else if (typeof active.lastHeartbeatAt === 'number' && active.lastHeartbeatAt > 0 && now - active.lastHeartbeatAt >= SLEEP_GAP_MS) {
      // Recovered after unannounced OS sleep or Safari tab eviction
      const commitSec = Math.floor((active.lastHeartbeatAt - active.startedAt) / 1000);
      if (commitSec > 0) {
        const exactEnd = active.startedAt + commitSec * 1000;
        allocateAcrossDays(active.startedAt, exactEnd, active.subjectId);
        active.sessionAccumulatedSec = (active.sessionAccumulatedSec || 0) + commitSec;
      }
      awaySec = Math.max(0, Math.floor((now - active.lastHeartbeatAt) / 1000));
      active.startedAt = now;
      active.lastHeartbeatAt = now;
      lastCheckpointMs = now;
      lastHeartbeatSaveMs = now;
      recovered = true;
    } else if (!active.lastHeartbeatAt && now - active.startedAt >= SLEEP_GAP_MS) {
      // Legacy activeTimer loaded from storage without heartbeat -> do not trust stale gap
      awaySec = Math.max(0, Math.floor((now - active.startedAt) / 1000));
      active.startedAt = now;
      active.lastHeartbeatAt = now;
      lastCheckpointMs = now;
      lastHeartbeatSaveMs = now;
      recovered = true;
    }

    if (!recovered) {
      ensureLoop();
      return false;
    }

    Store.save(true);
    ensureLoop();
    updateDocumentTitle();
    notifyTickListeners();
    emitAwayNotification(awaySec, active.subjectId);
    return true;
  }

  /**
   * Flushes elapsed foreground seconds of the currently running timer into dailyRecords
   * without stopping the timer, so study progress survives crashes and device switches.
   * Strictly refuses to commit while away, hidden, unfocused, or after a sleep gap.
   */
  function checkpointActiveTimer(options) {
    const opts = options || {};
    const Store = window.ExamLog.Store;
    const state = Store.getState();
    const active = state.activeTimer;
    if (!active) return false;
    if (isPageHidden() || !windowFocused) return false;
    if (typeof active.awaySince === 'number' && active.awaySince > 0) return false;

    const now = Date.now();
    if (typeof active.lastHeartbeatAt === 'number' && active.lastHeartbeatAt > 0 && now - active.lastHeartbeatAt >= SLEEP_GAP_MS) {
      exitAwayState();
      return false;
    }

    const elapsedMs = now - active.startedAt;
    if (elapsedMs < 1000) return false;

    // Move full seconds into dailyRecords and advance startedAt cleanly
    const commitSec = Math.floor(elapsedMs / 1000);
    const commitEnd = active.startedAt + commitSec * 1000;
    allocateAcrossDays(active.startedAt, commitEnd, active.subjectId);
    active.sessionAccumulatedSec = (active.sessionAccumulatedSec || 0) + commitSec;
    active.startedAt = commitEnd;
    active.lastHeartbeatAt = now;
    lastCheckpointMs = now;
    lastHeartbeatSaveMs = now;
    Store.save(false, opts.keepalive ? { keepalive: true } : undefined);
    return true;
  }

  function commitActiveTimer(notify = false) {
    const Store = window.ExamLog.Store;
    const state = Store.getState();
    const prev = state.activeTimer;
    if (!prev) return null;

    const effectiveEnd = getEffectiveNowForActive(prev);
    if (effectiveEnd > prev.startedAt) {
      allocateAcrossDays(prev.startedAt, effectiveEnd, prev.subjectId);
    }
    state.activeTimer = null;
    lastCheckpointMs = 0;
    lastHeartbeatSaveMs = 0;
    stopLoop();
    Store.save(notify);
    updateDocumentTitle();

    // Sync accumulated weekly subject score to Firestore for live ranking
    if (window.ExamLog.Firebase && window.ExamLog.Firebase.getCurrentUser()) {
      const weekStartKey = window.ExamLog.DateUtils.getWeekStartKey(window.ExamLog.DateUtils.todayKey());
      const weeklySec = getWeeklySubjectSeconds(weekStartKey, prev.subjectId);
      window.ExamLog.Firebase.syncWeeklyScore({
        weekStartKey,
        trackId: prev.trackId || state.profile.trackId,
        subjectId: prev.subjectId,
        nickname: state.profile.nickname,
        seconds: weeklySec
      });
    }
    return prev;
  }

  function startSubject(subjectId) {
    const Store = window.ExamLog.Store;
    const state = Store.getState();

    // If same subject already running -> stop & accumulate
    if (state.activeTimer && state.activeTimer.subjectId === subjectId) {
      commitActiveTimer(true);
      ensureLoop();
      return { action: 'stopped', subjectId };
    }

    // If another subject is running -> stop & accumulate previous first
    let switchedFrom = null;
    if (state.activeTimer) {
      switchedFrom = state.activeTimer.subjectId;
      commitActiveTimer(false);
    }

    const now = Date.now();
    windowFocused = true;
    state.activeTimer = {
      subjectId,
      trackId: state.profile.trackId,
      startedAt: now,
      lastHeartbeatAt: now,
      awaySince: null,
      awayReason: null,
      sessionAccumulatedSec: 0
    };
    lastCheckpointMs = now;
    lastHeartbeatSaveMs = now;
    Store.save(true);
    ensureLoop();
    updateDocumentTitle();
    if (window.ExamLog.Native) {
      if (typeof window.ExamLog.Native.hapticImpact === 'function') {
        window.ExamLog.Native.hapticImpact('LIGHT');
      }
      if (typeof window.ExamLog.Native.setKeepScreenAwake === 'function') {
        window.ExamLog.Native.setKeepScreenAwake(true);
      }
    }
    return { action: switchedFrom ? 'switched' : 'started', subjectId, switchedFrom };
  }

  function stop() {
    const prev = commitActiveTimer(true);
    ensureLoop();
    if (window.ExamLog.Native) {
      if (prev && typeof window.ExamLog.Native.hapticImpact === 'function') {
        window.ExamLog.Native.hapticImpact('LIGHT');
      }
      if (typeof window.ExamLog.Native.setKeepScreenAwake === 'function') {
        window.ExamLog.Native.setKeepScreenAwake(false);
      }
    }
    return prev;
  }

  function getActiveSessionElapsedSec() {
    const active = window.ExamLog.Store.getState().activeTimer;
    if (!active) return 0;
    const acc = active.sessionAccumulatedSec || 0;
    const effectiveNow = getEffectiveNowForActive(active);
    const live = Math.max(0, Math.floor((effectiveNow - active.startedAt) / 1000));
    return acc + live;
  }

  function updateDocumentTitle() {
    const state = window.ExamLog.Store.getState();
    if (!state.activeTimer) {
      document.title = '나의 GOD生 — 전문직·대학생 공부시간 타이머 & 플래너';
      return;
    }
    if (isAwayPaused()) {
      document.title = '⏸ 화면 이탈 일시정지 | 나의 GOD生';
      return;
    }
    const sub = window.ExamLog.Store.findSubjectById(state.activeTimer.subjectId);
    const today = window.ExamLog.DateUtils.todayKey();
    const totalSec = getSubjectSecondsOnDate(today, state.activeTimer.subjectId);
    const formatted = window.ExamLog.DateUtils.formatHMS(totalSec);
    document.title = `${formatted} · ${sub ? sub.name : '집중 중'} | 나의 GOD生`;
  }

  function deductFromActiveSession(seconds) {
    const Store = window.ExamLog.Store;
    const state = Store.getState();
    if (!state.activeTimer) return;
    const ms = Math.max(0, Math.floor(seconds) * 1000);
    state.activeTimer.startedAt = Math.min(Date.now(), state.activeTimer.startedAt + ms);
    Store.save(true);
    updateDocumentTitle();
  }

  function onAwayReturn(fn) {
    awayListeners.add(fn);
    return () => awayListeners.delete(fn);
  }

  function ensureLoop() {
    const Store = window.ExamLog.Store;
    const active = Store.getState().activeTimer;
    if (active && !isAwayPaused() && !isPageHidden() && windowFocused) {
      if (!intervalId) {
        if (!lastCheckpointMs) lastCheckpointMs = Date.now();
        if (!lastHeartbeatSaveMs) lastHeartbeatSaveMs = Date.now();
        intervalId = setInterval(() => {
          const st = Store.getState();
          const cur = st.activeTimer;
          if (!cur) {
            stopLoop();
            return;
          }
          if (isPageHidden()) {
            enterAwayState('hidden', { keepalive: true });
            return;
          }
          if (typeof document !== 'undefined' && typeof document.hasFocus === 'function' && !document.hasFocus()) {
            windowFocused = false;
            enterAwayState('blur');
            return;
          }
          if (isAwayPaused()) {
            stopLoop();
            return;
          }

          const now = Date.now();
          // Catch unannounced OS sleep / JS freeze gaps (>= 15s between 1s ticks)
          if (typeof cur.lastHeartbeatAt === 'number' && cur.lastHeartbeatAt > 0 && now - cur.lastHeartbeatAt >= SLEEP_GAP_MS) {
            exitAwayState();
            return;
          }

          cur.lastHeartbeatAt = now;

          if (now - lastCheckpointMs >= CHECKPOINT_INTERVAL_MS) {
            checkpointActiveTimer();
          } else if (now - lastHeartbeatSaveMs >= HEARTBEAT_SAVE_INTERVAL_MS) {
            // Persist fresh foreground heartbeat locally without spamming cloud sync
            lastHeartbeatSaveMs = now;
            Store.save(false, { skipCloud: true, skipTimestamp: true });
          }

          updateDocumentTitle();
          notifyTickListeners();
        }, 1000);
      }
    } else {
      stopLoop();
    }
  }

  function onTick(fn) {
    tickListeners.add(fn);
    return () => tickListeners.delete(fn);
  }

  function init() {
    windowFocused = !isPageHidden();
    const state = window.ExamLog.Store.getState();

    // Reconcile persisted activeTimer immediately on load / Safari tab reload
    if (state.activeTimer) {
      if (isPageHidden()) {
        enterAwayState('hidden');
      } else {
        const recovered = exitAwayState();
        if (!recovered) {
          state.activeTimer.lastHeartbeatAt = Date.now();
          ensureLoop();
        }
      }
    } else {
      ensureLoop();
    }
    updateDocumentTitle();

    const flushBeforeExit = () => {
      enterAwayState('pagehide', { keepalive: true });
    };
    window.addEventListener('pagehide', flushBeforeExit);
    window.addEventListener('beforeunload', flushBeforeExit);
    window.addEventListener('freeze', () => {
      enterAwayState('hidden', { keepalive: true });
    });

    window.addEventListener('pageshow', () => {
      if (!isPageHidden()) {
        windowFocused = true;
        exitAwayState();
      }
    });

    window.addEventListener('visibilitychange', () => {
      if (blurCheckTimeout) {
        clearTimeout(blurCheckTimeout);
        blurCheckTimeout = null;
      }
      if (isPageHidden()) {
        windowFocused = false;
        enterAwayState('hidden', { keepalive: true });
        return;
      }
      // Returned to visible tab/app
      windowFocused = true;
      exitAwayState();
      updateDocumentTitle();
      notifyTickListeners();
    });

    // Detect iPad Split View / Slide Over / Desktop multi-window app switches
    window.addEventListener('blur', () => {
      if (blurCheckTimeout) clearTimeout(blurCheckTimeout);
      blurCheckTimeout = setTimeout(() => {
        blurCheckTimeout = null;
        const stillUnfocused = isPageHidden() || (typeof document !== 'undefined' && typeof document.hasFocus === 'function' && !document.hasFocus());
        if (!stillUnfocused) return;
        windowFocused = false;
        enterAwayState(isPageHidden() ? 'hidden' : 'blur');
      }, 150);
    });

    window.addEventListener('focus', () => {
      if (blurCheckTimeout) {
        clearTimeout(blurCheckTimeout);
        blurCheckTimeout = null;
      }
      if (isPageHidden()) return;
      windowFocused = true;
      exitAwayState();
    });

    // Extra safety for iPad Split View: tapping back inside the page immediately resumes
    const handleUserReturnInteraction = () => {
      if (isPageHidden()) return;
      if (!windowFocused || isAwayPaused()) {
        windowFocused = true;
        exitAwayState();
      }
    };
    window.addEventListener('pointerdown', handleUserReturnInteraction, { passive: true });
    window.addEventListener('keydown', handleUserReturnInteraction, { passive: true });
  }

  let powerSaveModeActive = false;

  function setPowerSaveMode(active) {
    powerSaveModeActive = Boolean(active);
    const Native = window.ExamLog.Native;
    if (Native && typeof Native.enablePowerSave === 'function' && typeof Native.disablePowerSave === 'function') {
      if (powerSaveModeActive) {
        Native.enablePowerSave({ dimBrightness: true, enableProximity: true });
      } else {
        Native.disablePowerSave();
      }
    }
  }

  function isPowerSaveMode() {
    return powerSaveModeActive;
  }

  function handleNativeAppStateChange(isActive) {
    if (blurCheckTimeout) {
      clearTimeout(blurCheckTimeout);
      blurCheckTimeout = null;
    }
    if (!isActive) {
      windowFocused = false;
      enterAwayState('hidden', { keepalive: true });
      return;
    }
    windowFocused = true;
    exitAwayState();
    updateDocumentTitle();
    notifyTickListeners();
  }

  function handleNativeFocusStateChange(ev) {
    const data = ev || {};
    const stateName = data.state || '';
    if (blurCheckTimeout) {
      clearTimeout(blurCheckTimeout);
      blurCheckTimeout = null;
    }

    if (stateName === 'away') {
      windowFocused = false;
      enterAwayState(data.reason || 'hidden', { keepalive: true });
      return;
    }

    if (stateName === 'locked_power_save') {
      // Device entered hardware lock while in Yeolpumta power-save mode; timer remains frozen until direct unlock
      return;
    }

    if (stateName === 'active') {
      windowFocused = true;
      const Store = window.ExamLog.Store;
      const st = Store.getState();
      const active = st.activeTimer;

      // Yeolpumta power-save lock continuity: if iOS confirmed the device stayed passcode-locked
      // (user never opened another app) and returned straight into 나의 GOD生, preserve power-save time!
      if (data.returnedFromPowerSaveLock && powerSaveModeActive && active && typeof active.awaySince === 'number' && active.awaySince > 0) {
        const now = Date.now();
        const lockSec = Math.max(0, Math.floor((now - active.awaySince) / 1000));
        if (lockSec > 0) {
          allocateAcrossDays(active.awaySince, now, active.subjectId);
          active.sessionAccumulatedSec = (active.sessionAccumulatedSec || 0) + lockSec;
        }
        active.awaySince = null;
        active.awayReason = null;
        active.startedAt = now;
        active.lastHeartbeatAt = now;
        lastCheckpointMs = now;
        lastHeartbeatSaveMs = now;
        Store.save(true);
        ensureLoop();
        updateDocumentTitle();
        notifyTickListeners();
        if (lockSec >= 2 && window.ExamLog.App && typeof window.ExamLog.App.showToast === 'function') {
          window.ExamLog.App.showToast(`🌙 절전 집중 유지 (${window.ExamLog.DateUtils.formatHMS(lockSec)}) — 잠금 중 공부시간이 정상 반영되었습니다.`);
        }
        return;
      }

      // Standard return from another app -> strictly exclude away duration
      exitAwayState();
      updateDocumentTitle();
      notifyTickListeners();
    }
  }

  window.ExamLog.TimerEngine = {
    init,
    startSubject,
    stop,
    isAwayPaused,
    setPowerSaveMode,
    isPowerSaveMode,
    handleNativeAppStateChange,
    handleNativeFocusStateChange,
    checkpointActiveTimer,
    onTick,
    onAwayReturn,
    deductFromActiveSession,
    getActiveElapsedForDate,
    getActiveSessionElapsedSec,
    getSubjectSecondsOnDate,
    getTotalSecondsOnDate,
    getWeeklySubjectSeconds,
    getMyTotalWeeklySeconds
  };
})();
