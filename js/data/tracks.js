(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const SUBJECT_COLORS = [
    '#6366f1', // indigo
    '#38bdf8', // sky
    '#a855f7', // purple
    '#10b981', // emerald
    '#f59e0b', // amber
    '#f43f5e', // rose
    '#14b8a6', // teal
    '#ec4899'  // pink
  ];

  const PRO_STAGES = [
    { id: '1st', label: '1차 시험', shortLabel: '1차' },
    { id: '2nd', label: '2차 시험', shortLabel: '2차' }
  ];

  const TRACKS = {
    appraiser: {
      id: 'appraiser',
      name: '감정평가사',
      shortName: '감평사',
      hasStages: true,
      stages: PRO_STAGES,
      badgeLabel: '1·2차',
      description: '1차 5과목 · 2차 실무/이론/보상법규 3과목',
      subjects: {
        '1st': [
          { id: 'app_1_civil', name: '민법 (총칙·물권)', color: '#e11d48' },
          { id: 'app_1_econ', name: '경제학원론', color: '#0284c7' },
          { id: 'app_1_real', name: '부동산학원론', color: '#7c3aed' },
          { id: 'app_1_law', name: '감정평가관계법규', color: '#d97706' },
          { id: 'app_1_acc', name: '회계학', color: '#059669' }
        ],
        '2nd': [
          { id: 'app_2_prac', name: '감정평가실무', color: '#e11d48' },
          { id: 'app_2_theo', name: '감정평가이론', color: '#0284c7' },
          { id: 'app_2_law', name: '감정평가 및 보상법규', color: '#7c3aed' }
        ]
      }
    },
    cpa: {
      id: 'cpa',
      name: '공인회계사',
      shortName: '회계사',
      hasStages: true,
      stages: PRO_STAGES,
      badgeLabel: '1·2차',
      description: '1차 5과목 · 2차 6과목 (재무회계Ⅰ·Ⅱ 개편 반영)',
      subjects: {
        '1st': [
          { id: 'cpa_1_biz', name: '경영학', color: '#e11d48' },
          { id: 'cpa_1_econ', name: '경제원론', color: '#0284c7' },
          { id: 'cpa_1_law', name: '기업법', color: '#7c3aed' },
          { id: 'cpa_1_tax', name: '세법개론', color: '#d97706' },
          { id: 'cpa_1_acc', name: '회계학', color: '#059669' }
        ],
        '2nd': [
          { id: 'cpa_2_tax', name: '세법', color: '#d97706' },
          { id: 'cpa_2_fin', name: '재무관리', color: '#0284c7' },
          { id: 'cpa_2_aud', name: '회계감사', color: '#7c3aed' },
          { id: 'cpa_2_cost', name: '원가관리회계', color: '#059669' },
          { id: 'cpa_2_facc1', name: '재무회계Ⅰ (중급)', color: '#e11d48' },
          { id: 'cpa_2_facc2', name: '재무회계Ⅱ (고급)', color: '#111318' }
        ]
      }
    },
    labor: {
      id: 'labor',
      name: '공인노무사',
      shortName: '노무사',
      hasStages: true,
      stages: PRO_STAGES,
      badgeLabel: '1·2차',
      description: '1차 5과목 · 2차 노동/인사/행쟁/선택 4과목',
      subjects: {
        '1st': [
          { id: 'lab_1_lab1', name: '노동법(1)', color: '#e11d48' },
          { id: 'lab_1_lab2', name: '노동법(2)', color: '#be123c' },
          { id: 'lab_1_civil', name: '민법', color: '#0284c7' },
          { id: 'lab_1_ins', name: '사회보험법', color: '#059669' },
          { id: 'lab_1_opt', name: '선택과목 (경제/경영)', color: '#d97706' }
        ],
        '2nd': [
          { id: 'lab_2_lab', name: '노동법', color: '#e11d48' },
          { id: 'lab_2_hr', name: '인사노무관리론', color: '#0284c7' },
          { id: 'lab_2_adm', name: '행정쟁송법', color: '#7c3aed' },
          { id: 'lab_2_opt', name: '선택과목 (경조/노경/민소)', color: '#d97706' }
        ]
      }
    },
    actuary: {
      id: 'actuary',
      name: '보험계리사',
      shortName: '계리사',
      hasStages: true,
      stages: PRO_STAGES,
      badgeLabel: '1·2차',
      description: '1차 4과목 · 2차 계리/수리/연금/모형/금융공학 5과목',
      subjects: {
        '1st': [
          { id: 'act_1_law', name: '보험계약법·업법·퇴직급여법', color: '#e11d48' },
          { id: 'act_1_econ', name: '경제학원론', color: '#0284c7' },
          { id: 'act_1_math', name: '보험수학', color: '#7c3aed' },
          { id: 'act_1_acc', name: '회계원리', color: '#059669' }
        ],
        '2nd': [
          { id: 'act_2_risk', name: '계리리스크관리', color: '#e11d48' },
          { id: 'act_2_ins', name: '보험수리학', color: '#0284c7' },
          { id: 'act_2_pen', name: '연금수리학', color: '#7c3aed' },
          { id: 'act_2_mod', name: '계리모형론', color: '#059669' },
          { id: 'act_2_fin', name: '재무관리 및 금융공학', color: '#d97706' }
        ]
      }
    },
    patent: {
      id: 'patent',
      name: '변리사',
      shortName: '변리사',
      hasStages: true,
      stages: PRO_STAGES,
      badgeLabel: '1·2차',
      description: '1차 산재법/민법/자연과학 · 2차 특허/상표/민소/선택',
      subjects: {
        '1st': [
          { id: 'pat_1_ip', name: '산업재산권법', color: '#e11d48' },
          { id: 'pat_1_civil', name: '민법개론', color: '#0284c7' },
          { id: 'pat_1_sci', name: '자연과학개론', color: '#059669' }
        ],
        '2nd': [
          { id: 'pat_2_pat', name: '특허법 (실용신안 포함)', color: '#e11d48' },
          { id: 'pat_2_tm', name: '상표법 (디자인 포함)', color: '#0284c7' },
          { id: 'pat_2_civp', name: '민사소송법', color: '#7c3aed' },
          { id: 'pat_2_opt', name: '선택과목 (19과목 중 택1)', color: '#d97706' }
        ]
      }
    },
    engineer: {
      id: 'engineer',
      name: '기술 엔지니어 트랙',
      shortName: '기술 엔지니어',
      hasStages: false,
      noFixedSubjects: true,
      badgeLabel: '시간 집중',
      notice: '전기기술사·기사 등 현장직 기술 자격증은 종류와 과목이 워낙 다양해 기본 과목을 지정하지 않았습니다. 과목 고민 없이 아래 타이머로 순수 공부시간을 바로 체크하세요.',
      description: '전기기술사 등 현장직 자격증 · 과목 미지정(공부시간 집중 측정)',
      subjects: {
        all: [
          { id: 'eng_study_total', name: '자격증 공부시간 (과목 미지정)', color: '#4f46e5' }
        ]
      }
    },
    transfer: {
      id: 'transfer',
      name: '편입 트랙',
      shortName: '편입',
      hasStages: true,
      badgeLabel: '문·이·메디컬',
      stages: [
        { id: 'arts', label: '문과 편입', shortLabel: '문과' },
        { id: 'sci', label: '이과 편입', shortLabel: '이과' },
        { id: 'med', label: '의치한약수 편입', shortLabel: '의치한약수' }
      ],
      description: '문과 편입 · 이과 편입(편입수학) · 의치한약수 편입 분류별 체크',
      subjects: {
        arts: [
          { id: 'ta_vocab', name: '편입영어 (어휘·문법)', color: '#e11d48' },
          { id: 'ta_read', name: '편입영어 (독해·논리)', color: '#0284c7' },
          { id: 'ta_math', name: '편입수학 (상경·기초)', color: '#d97706' },
          { id: 'ta_essay', name: '논술 / 전공기초', color: '#9333ea' },
          { id: 'ta_mock', name: '기출 · 모의고사', color: '#059669' }
        ],
        sci: [
          { id: 'ts_math1', name: '편입수학 (미분적분·급수)', color: '#e11d48' },
          { id: 'ts_math2', name: '편입수학 (선형대수·공수)', color: '#111318' },
          { id: 'ts_eng', name: '편입영어', color: '#0284c7' },
          { id: 'ts_mock', name: '전공기초 · 기출', color: '#059669' }
        ],
        med: [
          { id: 'tm_bio', name: '일반생물학', color: '#059669' },
          { id: 'tm_chem', name: '일반화학 · 유기화학', color: '#e11d48' },
          { id: 'tm_math', name: '편입수학 · 일반물리', color: '#d97706' },
          { id: 'tm_eng', name: '편입영어 · 공인영어', color: '#0284c7' },
          { id: 'tm_int', name: '서류 · 면접 대비', color: '#9333ea' }
        ]
      }
    },
    univ: {
      id: 'univ',
      name: '대학생',
      shortName: '대학생',
      hasStages: false,
      badgeLabel: '자유과목',
      description: '전공·교양·어학 등 원하는 과목 자유 구성',
      subjects: {
        all: [
          { id: 'univ_major', name: '전공 공부', color: '#6366f1' },
          { id: 'univ_eng', name: '어학 / 토익', color: '#38bdf8' },
          { id: 'univ_proj', name: '과제 / 프로젝트', color: '#10b981' }
        ]
      }
    }
  };

  const TRACK_ORDER = [
    'appraiser',
    'cpa',
    'labor',
    'actuary',
    'patent',
    'engineer',
    'transfer',
    'univ'
  ];

  function getCustomTrackList() {
    if (window.ExamLog && window.ExamLog.Store && typeof window.ExamLog.Store.getCustomTracks === 'function') {
      return window.ExamLog.Store.getCustomTracks();
    }
    return [];
  }

  function getTrack(trackId) {
    if (TRACKS[trackId]) return TRACKS[trackId];
    const custom = getCustomTrackList().find((t) => t.id === trackId);
    return custom || TRACKS.cpa;
  }

  function hasTrack(trackId) {
    if (TRACKS[trackId]) return true;
    return getCustomTrackList().some((t) => t.id === trackId);
  }

  function getStages(trackId) {
    const track = getTrack(trackId);
    return track.hasStages && Array.isArray(track.stages) ? track.stages : [];
  }

  function resolveStage(trackId, requestedStage) {
    const track = getTrack(trackId);
    if (!track.hasStages) return 'all';
    const stages = getStages(trackId);
    if (stages.some((s) => s.id === requestedStage)) return requestedStage;
    return stages[0] ? stages[0].id : '1st';
  }

  window.ExamLog.Tracks = {
    TRACKS,
    TRACK_ORDER,
    SUBJECT_COLORS,
    getTrack,
    hasTrack,
    getStages,
    resolveStage,
    getTrackList() {
      return [...TRACK_ORDER.map((id) => TRACKS[id]), ...getCustomTrackList()];
    }
  };
})();
