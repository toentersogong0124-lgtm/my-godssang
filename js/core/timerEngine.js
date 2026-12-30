(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const tickListeners = new Set();
  const awayListeners = new Set();
  let intervalId = null;
  let hiddenAtMs = null;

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

  function getActiveElapsedForDate(dateKey, subjectId) {
    const state = window.ExamLog.Store.getState();
    const active = state.activeTimer;
    if (!active || active.subjectId !== subjectId) return 0;

    const now = Date.now();
    const startMs = active.startedAt;
    if (now <= startMs) return 0;

    const targetStart = window.ExamLog.DateUtils.parseDateKey(dateKey).getTime();
    const targetEnd = targetStart + 86400000;

    const overlapStart = Math.max(startMs, targetStart);
    const overlapEnd = Math.min(now, targetEnd);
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

  let lastCheckpointMs = 0;
  const CHECKPOINT_INTERVAL_MS = 30 * 1000;

  /**
   * Flushes elapsed seconds of the currently running timer into dailyRecords
   * without stopping the timer, so study progress survives crashes, reloads, and device switches.
   */
  function checkpointActiveTimer(options) {
    const opts = options || {};
    const Store = window.ExamLog.Store;
    const state = Store.getState();
    if (!state.activeTimer) return false;

    const now = Date.now();
    const elapsedMs = now - state.activeTimer.startedAt;
    if (elapsedMs < 1000) return false;

    // Move full seconds into dailyRecords and advance startedAt cleanly
    const commitMs = Math.floor(elapsedMs / 1000) * 1000;
    const commitEnd = state.activeTimer.startedAt + commitMs;
    allocateAcrossDays(state.activeTimer.startedAt, commitEnd, state.activeTimer.subjectId);
    state.activeTimer.startedAt = commitEnd;
    lastCheckpointMs = now;
    Store.save(false, opts.keepalive ? { keepalive: true } : undefined);
    return true;
  }

  function commitActiveTimer(notify = false) {
    const Store = window.ExamLog.Store;
    const state = Store.getState();
    if (!state.activeTimer) return null;

    const prev = state.activeTimer;
    const now = Date.now();
    allocateAcrossDays(prev.startedAt, now, prev.subjectId);
    state.activeTimer = null;
    lastCheckpointMs = 0;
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
    state.activeTimer = {
      subjectId,
      trackId: state.profile.trackId,
      startedAt: now
    };
    lastCheckpointMs = now;
    Store.save(true);
    ensureLoop();
    updateDocumentTitle();
    return { action: switchedFrom ? 'switched' : 'started', subjectId, switchedFrom };
  }

  function stop() {
    const prev = commitActiveTimer(true);
    ensureLoop();
    return prev;
  }

  function getActiveSessionElapsedSec() {
    const active = window.ExamLog.Store.getState().activeTimer;
    if (!active) return 0;
    return Math.max(0, Math.floor((Date.now() - active.startedAt) / 1000));
  }

  function updateDocumentTitle() {
    const state = window.ExamLog.Store.getState();
    if (!state.activeTimer) {
      document.title = '나의 GOD生 — 전문직·대학생 공부시간 타이머 & 플래너';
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
    const active = window.ExamLog.Store.getState().activeTimer;
    if (active && !intervalId) {
      if (!lastCheckpointMs) lastCheckpointMs = Date.now();
      intervalId = setInterval(() => {
        const now = Date.now();
        if (now - lastCheckpointMs >= CHECKPOINT_INTERVAL_MS) {
          checkpointActiveTimer();
        }
        updateDocumentTitle();
        tickListeners.forEach((fn) => {
          try { fn(); } catch (e) { console.error(e); }
        });
      }, 1000);
    } else if (!active && intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  function onTick(fn) {
    tickListeners.add(fn);
    return () => tickListeners.delete(fn);
  }

  function init() {
    ensureLoop();
    updateDocumentTitle();

    const flushBeforeExit = () => {
      checkpointActiveTimer({ keepalive: true });
      if (window.ExamLog.Store && typeof window.ExamLog.Store.flushCloudPush === 'function') {
        window.ExamLog.Store.flushCloudPush({ keepalive: true });
      }
    };
    window.addEventListener('pagehide', flushBeforeExit);
    window.addEventListener('beforeunload', flushBeforeExit);

    window.addEventListener('visibilitychange', () => {
      const Store = window.ExamLog.Store;
      const state = Store.getState();

      // Always enforced on web: cannot be disabled by users
      if (document.hidden) {
        if (state.activeTimer) {
          checkpointActiveTimer({ keepalive: true });
          hiddenAtMs = Date.now();
        } else if (typeof Store.flushCloudPush === 'function') {
          Store.flushCloudPush({ keepalive: true });
        }
        return;
      }

      // Returned to app
      updateDocumentTitle();
      tickListeners.forEach((fn) => {
        try { fn(); } catch {}
      });

      if (hiddenAtMs && state.activeTimer) {
        const awaySec = Math.floor((Date.now() - hiddenAtMs) / 1000);
        hiddenAtMs = null;

        if (awaySec >= 2) {
          deductFromActiveSession(awaySec);
          Store.recordAwayLog({
            durationSec: awaySec,
            status: 'blocked',
            subjectId: state.activeTimer.subjectId
          });
          awayListeners.forEach((fn) => {
            try {
              fn({
                awaySec,
                subjectId: state.activeTimer.subjectId
              });
            } catch (e) {
              console.error(e);
            }
          });
        }
      } else {
        hiddenAtMs = null;
      }
    });
  }

  window.ExamLog.TimerEngine = {
    init,
    startSubject,
    stop,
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
