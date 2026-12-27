(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  function buildSeedPosts() {
    const now = Date.now();
    const min = 60 * 1000;
    const hour = 60 * min;

    return {
      appraiser: [
        {
          id: 'seed_app_1',
          author: '실무100점가자',
          category: 'study_log',
          content: '오늘 감정평가실무 기출 2세트 시간 재고 풀었습니다. 보상평가 계산 실수가 많이 줄었네요. 다들 오후도 화이팅입니다!',
          studyBadge: '오늘 04h 35m',
          likes: 7,
          likedByMe: false,
          isMine: false,
          createdAt: now - 42 * min,
          comments: [
            { id: 'c_app_1', author: '이론단권화', text: '실무 2세트면 집중력 엄청나시네요! 저도 저녁에 한 세트 돌려야겠어요.', isMine: false, createdAt: now - 18 * min }
          ]
        },
        {
          id: 'seed_app_2',
          author: '36기예비감평',
          category: 'question',
          content: '1차 감정평가관계법규 암기할 때 국계법이랑 도정법 비중을 어느 정도로 가져가시나요? 조문 정리 팁 있으시면 공유 부탁드립니다.',
          studyBadge: '',
          likes: 4,
          likedByMe: false,
          isMine: false,
          createdAt: now - 4 * hour,
          comments: [
            { id: 'c_app_2', author: '감평동차합격', text: '국계법은 거의 만점 목표로 회독하고, 도정법은 숫자·절차 기출 선지 위주로 반복했습니다.', isMine: false, createdAt: now - 3 * hour }
          ]
        }
      ],
      cpa: [
        {
          id: 'seed_cpa_1',
          author: '재무회계장인',
          category: 'study_log',
          content: '오전에 리스회계랑 금융자산 객관식 싹 돌렸습니다. 타이머 켜두고 과목 바로바로 전환하니까 순공 시간 잡기가 훨씬 편하네요.',
          studyBadge: '오늘 05h 10m',
          likes: 9,
          likedByMe: false,
          isMine: false,
          createdAt: now - 35 * min,
          comments: [
            { id: 'c_cpa_1', author: '세법말문제', text: '오전 5시간 ㄷㄷ 존경합니다. 저도 오후 세법 달립니다!', isMine: false, createdAt: now - 12 * min }
          ]
        },
        {
          id: 'seed_cpa_2',
          author: '동차합격기원',
          category: 'free',
          content: '세법개론 법인세 파트 들어오니 머리가 핑 도네요... 그래도 하루 2시간씩 꾸준히 누적하면 감이 잡히겠죠?',
          studyBadge: '',
          likes: 6,
          likedByMe: false,
          isMine: false,
          createdAt: now - 5 * hour,
          comments: []
        }
      ],
      labor: [
        {
          id: 'seed_lab_1',
          author: '노동법판례왕',
          category: 'study_log',
          content: 'GS 대비 노동법 쟁점 15개 목차 현출 연습 완료! 행정쟁송법까지 채우고 퇴실하겠습니다.',
          studyBadge: '오늘 03h 50m',
          likes: 5,
          likedByMe: false,
          isMine: false,
          createdAt: now - 55 * min,
          comments: [
            { id: 'c_lab_1', author: '행쟁고득점', text: '목차 현출이 진짜 최고 효율이죠. 응원합니다!', isMine: false, createdAt: now - 25 * min }
          ]
        },
        {
          id: 'seed_lab_2',
          author: '노무동차러',
          category: 'question',
          content: '2차 선택과목으로 경영조직론 vs 노동경제학 고민 중인데, 비전공자 입장에서 암기량 대비 안정적인 과목 추천 부탁드려요.',
          studyBadge: '',
          likes: 3,
          likedByMe: false,
          isMine: false,
          createdAt: now - 6 * hour,
          comments: []
        }
      ],
      actuary: [
        {
          id: 'seed_act_1',
          author: '보험수리마스터',
          category: 'study_log',
          content: '생명보험수리 책임준비금 파트 증명 끝냈습니다. 연금수리학으로 넘어가기 전에 잠시 스트레칭!',
          studyBadge: '오늘 04h 05m',
          likes: 6,
          likedByMe: false,
          isMine: false,
          createdAt: now - 70 * min,
          comments: []
        },
        {
          id: 'seed_act_2',
          author: '계리모형러',
          category: 'question',
          content: '계리모형론 신뢰도 이론 쪽 기출 문제 풀 때 추천하시는 보조 교재나 정리 방식이 있을까요?',
          studyBadge: '',
          likes: 4,
          likedByMe: false,
          isMine: false,
          createdAt: now - 7 * hour,
          comments: [
            { id: 'c_act_1', author: '리스크분석가', text: '공식 유도 흐름을 A4 2장으로 압축해두고 매일 아침 15분씩 눈에 익히니 계산 속도가 확 빨라졌어요.', isMine: false, createdAt: now - 5 * hour }
          ]
        }
      ],
      patent: [
        {
          id: 'seed_pat_1',
          author: '특허법1타',
          category: 'study_log',
          content: '산업재산권법 특허·실용신안 조문 비교 정리 끝! 이제 민법개론 채권법 기출 100제 풀러 갑니다.',
          studyBadge: '오늘 04h 20m',
          likes: 8,
          likedByMe: false,
          isMine: false,
          createdAt: now - 28 * min,
          comments: [
            { id: 'c_pat_1', author: '민소법완벽정리', text: '오늘 페이스 정말 좋으시네요! 저도 특허법 사례집 1시간만 더 채워야겠어요.', isMine: false, createdAt: now - 10 * min }
          ]
        },
        {
          id: 'seed_pat_2',
          author: '자연과학만점',
          category: 'question',
          content: '1차 자연과학개론 지구과학/생물 암기 파트 지금 시점에 하루 어느 정도 시간 배분하시는지 궁금합니다.',
          studyBadge: '',
          likes: 5,
          likedByMe: false,
          isMine: false,
          createdAt: now - 4.5 * hour,
          comments: []
        }
      ],
      engineer: [
        {
          id: 'seed_eng_1',
          author: '전기기술사합격',
          category: 'study_log',
          content: '현장 퇴근 후 씻고 바로 책상 앉아서 발송배전 서브노트 3시간 채웠습니다. 과목 구분 없이 순수 공부시간만 딱 찍으니까 직장 병행 수험생한테 너무 편하네요!',
          studyBadge: '오늘 03h 15m',
          likes: 11,
          likedByMe: false,
          isMine: false,
          createdAt: now - 38 * min,
          comments: [
            { id: 'c_eng_1', author: '건축시공기술사', text: '퇴근 후 3시간 대단하십니다! 현장직 병행하시는 분들 모두 존경합니다 화이팅!', isMine: false, createdAt: now - 14 * min }
          ]
        },
        {
          id: 'seed_eng_2',
          author: '소방기술사도전',
          category: 'free',
          content: '기술사 필기 준비하면서 평일 2시간, 주말 8시간 루틴 유지 중입니다. 다들 어떤 기술 자격증 준비 중이신가요?',
          studyBadge: '',
          likes: 6,
          likedByMe: false,
          isMine: false,
          createdAt: now - 4 * hour,
          comments: []
        }
      ],
      transfer: [
        {
          id: 'seed_tr_1',
          author: '서성한편입합격',
          category: 'study_log',
          content: '[문과 편입] 오늘 편입 어휘 200개 회독 + 장문 독해 12지문 시간 재고 풀었습니다. 오답 정리까지 끝내니 뿌듯하네요!',
          studyBadge: '오늘 06h 10m',
          likes: 9,
          likedByMe: false,
          isMine: false,
          createdAt: now - 28 * min,
          comments: [
            { id: 'c_tr_1', author: '미적분학만점', text: '이과 편입 준비 중인데 영어 매일 저만큼 하시는 거 진짜 대단하세요! 화이팅!', isMine: false, createdAt: now - 11 * min }
          ]
        },
        {
          id: 'seed_tr_2',
          author: '일반생물마스터',
          category: 'study_log',
          content: '[의치한약수 편입] 캠벨 분자생물학 단원 정리 + 유기화학 반응 메커니즘 백지복습 완료했습니다. 메디컬 편입 분들 오늘도 화이팅!',
          studyBadge: '오늘 07h 20m',
          likes: 12,
          likedByMe: false,
          isMine: false,
          createdAt: now - 55 * min,
          comments: [
            { id: 'c_tr_2', author: '의대편입합격', text: '유기화학 백지복습 진짜 최고죠! 오늘 7시간 넘게 채우신 거 리스펙입니다.', isMine: false, createdAt: now - 19 * min }
          ]
        },
        {
          id: 'seed_tr_3',
          author: '공대편입가자',
          category: 'question',
          content: '[이과 편입] 선형대수·공학수학이랑 편입영어 시간 배분 비율을 요즘 몇 대 몇으로 가져가시나요? 저는 3:7로 돌리고 있어요.',
          studyBadge: '',
          likes: 5,
          likedByMe: false,
          isMine: false,
          createdAt: now - 4 * hour,
          comments: []
        }
      ],
      univ: [
        {
          id: 'seed_univ_1',
          author: '중도지박령',
          category: 'study_log',
          content: '전공 복습이랑 토익 RC 한 세트 끝냈습니다. 과목 직접 추가해서 타이머 돌리니까 카공할 때도 집중이 잘 되네요!',
          studyBadge: '오늘 02h 45m',
          likes: 6,
          likedByMe: false,
          isMine: false,
          createdAt: now - 50 * min,
          comments: [
            { id: 'c_univ_1', author: '학점4.5가자', text: '전공 + 어학 병행 멋집니다! 오늘 목표 달성 화이팅!', isMine: false, createdAt: now - 22 * min }
          ]
        },
        {
          id: 'seed_univ_2',
          author: '취준열공러',
          category: 'free',
          content: '방학 동안 매일 최소 4시간 순공 루틴 잡으려고 시작했어요. 대학생 분들 오늘 목표 몇 시간 잡으셨나요?',
          studyBadge: '',
          likes: 4,
          likedByMe: false,
          isMine: false,
          createdAt: now - 3.5 * hour,
          comments: []
        }
      ]
    };
  }

  window.ExamLog.MockCommunity = {
    buildSeedPosts
  };
})();
