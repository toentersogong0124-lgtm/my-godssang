(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const NICKNAME_POOLS = {
    appraiser: ['실무100점가자', '감평동차합격', '이론단권화', '보상법규마스터', '강남독서실러', '36기예비감평', '새벽기상러', '목차암기장인', '계산기연타', '부동산분석가', '열품타탈출', '주말도풀공부'],
    cpa: ['동차합격기원', '재무회계장인', '세법말문제', '회계감사러', '종로자습실', 'CPA유예생', '원가마스터', '새벽6시출첵', '기출10회독', '재무관리왕', '기업법암기', '공부벌레99'],
    labor: ['노동법판례왕', '행쟁고득점', '인사노무정리', '신림동고시생', '노무동차러', '경조단권화', '사보법만점', 'GS2기완주', '답안지16장', '열공모드ON', '판례키워드', '꾸준함이답'],
    actuary: ['보험수리마스터', '계리모형러', '연금수리완주', '리스크분석가', '금융공학도', '보험수학만점', '여의도수험생', '부분합격가자', '수식정리왕', '계리합격존버', '통계고수', '매일5시간'],
    patent: ['특허법1타', '상표판례마스터', '민소법완벽정리', '역삼동수험생', '산재법고득점', '변리동차합격', '자연과학만점', '조문암기러', '기출무한회독', '선택과목A+', '청구항분석', '새벽특허러'],
    engineer: ['전기기술사합격', '현장퇴근후공부', '건축시공기술사', '소방기술사도전', '전기기사실기왕', '안전기술사러', '기술사서브노트', '플랜트엔지니어', '새벽5시공부', '배전설계마스터', '주말도열공', '기계기술사준비'],
    transfer: ['서성한편입합격', '미적분학만점', '의대편입합격', '어휘200개매일', '선형대수장인', '일반생물마스터', '연고대논술러', '공수마스터', '약대편입가자', '유기화학1타', '기출10개년완주', '메디컬갓생'],
    univ: ['학점4.5가자', '중도지박령', '전공A+노린다', '장학금도전자', '취준열공러', '카공족대표', '오전수업극복', '토익950목표', '졸프마감전', '야작탈출기', '도서관1열', '꾸준한대학생']
  };

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createRng(seed) {
    let s = seed || 1;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Generates deterministic weekly dummy leaderboard entries (10 competitors)
   * per track + subject + weekStartKey so UI looks realistic and stable.
   */
  function getCompetitors(trackId, subjectId, weekStartKey) {
    const pool = NICKNAME_POOLS[trackId] || NICKNAME_POOLS.univ;
    const rng = createRng(hashString(`${trackId}:${subjectId}:${weekStartKey}`));

    // Pick 10 distinct nicknames deterministically
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    // Realistic weekly single-subject hours: roughly 4h ~ 22h for pro exams, 2.5h ~ 14h for univ
    const isUniv = trackId === 'univ';
    const maxSec = (isUniv ? 14 : 21) * 3600;
    const minSec = (isUniv ? 2.5 : 4.5) * 3600;

    const entries = [];
    for (let i = 0; i < 10; i++) {
      const ratio = 1 - (i / 10) * 0.78 - rng() * 0.08;
      const clamped = Math.max(0.08, Math.min(1, ratio));
      const seconds = Math.round((minSec + (maxSec - minSec) * clamped) / 60) * 60;
      entries.push({
        id: `mock_${subjectId}_${i}`,
        nickname: shuffled[i],
        seconds,
        isMe: false
      });
    }

    return entries.sort((a, b) => b.seconds - a.seconds);
  }

  window.ExamLog.MockRankings = {
    getCompetitors
  };
})();
