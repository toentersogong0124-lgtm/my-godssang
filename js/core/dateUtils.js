(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function toDateKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function todayKey() {
    return toDateKey(new Date());
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(key, delta) {
    const d = parseDateKey(key);
    d.setDate(d.getDate() + delta);
    return toDateKey(d);
  }

  function formatDateDisplay(key) {
    const d = parseDateKey(key);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}.${m}.${day} (${WEEKDAYS[d.getDay()]})`;
  }

  function formatShortMD(key) {
    const d = parseDateKey(key);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${m}.${day}(${WEEKDAYS[d.getDay()]})`;
  }

  /**
   * Returns Monday YYYY-MM-DD for the week containing dateKey.
   */
  function getWeekStartKey(dateKey) {
    const d = parseDateKey(dateKey || todayKey());
    const dow = d.getDay(); // 0=Sun..6=Sat
    const diffToMonday = dow === 0 ? -6 : 1 - dow;
    d.setDate(d.getDate() + diffToMonday);
    return toDateKey(d);
  }

  function getWeekKeys(weekStartKey) {
    const keys = [];
    for (let i = 0; i < 7; i++) {
      keys.push(addDays(weekStartKey, i));
    }
    return keys;
  }

  function getWeekRangeLabel(weekStartKey) {
    const endKey = addDays(weekStartKey, 6);
    return `${formatShortMD(weekStartKey)} ~ ${formatShortMD(endKey)}`;
  }

  function formatHMS(totalSec) {
    const safe = Math.max(0, Math.floor(totalSec || 0));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatHMFromSec(totalSec) {
    const safe = Math.max(0, Math.floor(totalSec || 0));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    if (h === 0) return `${m}m`;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
  }

  function formatHMFromMin(totalMin) {
    const safe = Math.max(0, Math.round(totalMin || 0));
    const h = Math.floor(safe / 60);
    const m = safe % 60;
    if (h === 0 && m === 0) return '미설정';
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }

  function formatRelativeTime(timestamp) {
    const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (diffSec < 60) return '방금 전';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}분 전`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour}시간 전`;
    const diffDay = Math.floor(diffHour / 24);
    if (diffDay === 1) return '어제';
    if (diffDay < 7) return `${diffDay}일 전`;
    const d = new Date(timestamp);
    return `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function getDdayInfo(targetDateKey) {
    if (!targetDateKey) return { badge: 'D-?', diffDays: null, urgent: false, formatted: '' };
    const today = parseDateKey(todayKey());
    const target = parseDateKey(targetDateKey);
    const diffDays = Math.round((target - today) / 86400000);
    let badge = 'D-DAY';
    if (diffDays > 0) badge = `D-${diffDays}`;
    else if (diffDays < 0) badge = `D+${Math.abs(diffDays)}`;
    return {
      badge,
      diffDays,
      urgent: diffDays >= 0 && diffDays <= 14,
      formatted: targetDateKey.replace(/-/g, '.')
    };
  }

  window.ExamLog.DateUtils = {
    WEEKDAYS,
    toDateKey,
    todayKey,
    parseDateKey,
    addDays,
    formatDateDisplay,
    formatShortMD,
    getWeekStartKey,
    getWeekKeys,
    getWeekRangeLabel,
    formatHMS,
    formatHMFromSec,
    formatHMFromMin,
    formatRelativeTime,
    getDdayInfo,
    escapeHtml,
    uid
  };
})();
