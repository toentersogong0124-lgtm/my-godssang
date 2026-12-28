(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  let selectedSubjectId = null;
  let cachedBucketKey = null;
  let cachedCloudScores = null;

  function render(container) {
    const Store = window.ExamLog.Store;
    const Tracks = window.ExamLog.Tracks;
    const DateUtils = window.ExamLog.DateUtils;
    const TimerEngine = window.ExamLog.TimerEngine;
    const MockRankings = window.ExamLog.MockRankings;
    const { escapeHtml } = DateUtils;

    const state = Store.getState();
    const isPro = Store.isPro();
    const track = Tracks.getTrack(state.profile.trackId);
    const stages = Tracks.getStages(track.id);
    const stage = Tracks.resolveStage(track.id, state.profile.activeExamStage);
    const subjects = Store.getSubjects(track.id, stage);
    const weekStartKey = DateUtils.getWeekStartKey(DateUtils.todayKey());

    // Free plan: allow viewing 1 primary subject (first subject) + own rank
    if (!isPro) {
      selectedSubjectId = subjects[0] ? subjects[0].id : null;
    } else if (!subjects.some((s) => s.id === selectedSubjectId)) {
      selectedSubjectId = subjects[0] ? subjects[0].id : null;
    }

    const activeSubject = subjects.find((s) => s.id === selectedSubjectId);

    // Build combined ranking list (10 mock competitors + user's actual weekly subject time)
    let top10 = [];
    let myRank = null;
    let mySeconds = 0;
    let tenthSeconds = 0;

    if (activeSubject) {
      mySeconds = TimerEngine.getWeeklySubjectSeconds(weekStartKey, activeSubject.id);
      const bucketKey = `${weekStartKey}__${activeSubject.id}`;

      if (cachedBucketKey !== bucketKey) {
        cachedBucketKey = bucketKey;
        cachedCloudScores = null;
        if (window.ExamLog.Firebase && window.ExamLog.Firebase.isReady()) {
          window.ExamLog.Firebase.fetchWeeklyScores(weekStartKey, activeSubject.id).then((rows) => {
            if (cachedBucketKey === bucketKey && Array.isArray(rows) && rows.length > 0) {
              cachedCloudScores = rows;
              if (document.body.contains(container)) render(container);
            }
          });
        }
      }

      const meUid = state.auth && state.auth.uid ? state.auth.uid : '';
      const realOthers = Array.isArray(cachedCloudScores)
        ? cachedCloudScores.filter((r) => !meUid || r.uid !== meUid).map((r) => ({ ...r, isMe: false }))
        : [];

      const mockCompetitors = MockRankings.getCompetitors(track.id, activeSubject.id, weekStartKey);
      // Prefer real Firestore users first, fill up to 10 with sample entries for early launch
      const competitors = realOthers.length >= 10
        ? realOthers
        : [...realOthers, ...mockCompetitors.slice(0, Math.max(0, 10 - realOthers.length))];

      const combined = [
        ...competitors,
        {
          id: '__me__',
          nickname: state.profile.nickname || '나',
          seconds: mySeconds,
          isMe: true
        }
      ].sort((a, b) => b.seconds - a.seconds || (a.isMe ? -1 : 1));

      myRank = combined.findIndex((item) => item.isMe) + 1;
      top10 = combined.slice(0, 10);
      tenthSeconds = top10[top10.length - 1] ? top10[top10.length - 1].seconds : 0;
    }

    const maxSeconds = top10[0] && top10[0].seconds > 0 ? top10[0].seconds : 1;
    const gapToTop10 = myRank > 10 ? Math.max(60, tenthSeconds - mySeconds) : 0;
    const excellentInfo = Store.getWeeklyExcellentProgress(weekStartKey);

    container.innerHTML = `
      <div class="section-head">
        <div>
          <h1 class="section-title">주간 과목별 Top 10</h1>
          <p class="section-subtitle">${escapeHtml(track.name)} · ${DateUtils.getWeekRangeLabel(weekStartKey)} 기준 상위 10명만 공개됩니다.</p>
        </div>

        ${stages.length > 0 ? `
          <div class="seg-control" id="rankingStageControl">
            ${stages.map((st) => `
              <button type="button" class="seg-btn ${stage === st.id ? 'active' : ''}" data-stage="${st.id}">${escapeHtml(st.label)}</button>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <!-- EXCELLENT MEMBER (40H/WEEK) CRITERIA & PROGRESS -->
      <div class="excellent-banner" style="margin-bottom:16px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; width:100%;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="badge badge-excellent">${excellentInfo.achieved ? '🏅 우수회원 달성!' : '🏅 우수회원 기준'}</span>
            <span style="font-size:13px; font-weight:600; color:var(--text-primary);">
              주간(월~일) 총 공부시간 <strong>40시간 이상</strong> 달성 시 <strong>우수회원</strong> 자동 부여
            </span>
          </div>
          <span class="mono" style="font-size:12.5px; font-weight:700; color:${excellentInfo.achieved ? 'var(--success-text)' : 'var(--accent)'};">
            ${DateUtils.formatHMFromSec(excellentInfo.seconds)} / 40시간 (${excellentInfo.pct}%)
          </span>
        </div>
        <div class="mini-progress-track" style="width:100%; height:7px; margin-top:6px;">
          <div class="mini-progress-fill ${excellentInfo.achieved ? 'done' : ''}" style="width:${excellentInfo.pct}%; background:${excellentInfo.achieved ? 'var(--success)' : 'linear-gradient(90deg, #f59e0b, #10b981)'};"></div>
        </div>
        <div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">
          ${excellentInfo.achieved
            ? '🎉 이번 주 40시간 이상을 달성해 커뮤니티·랭킹·프로필에 🏅 우수회원 배지가 표시됩니다!'
            : `우수회원 달성까지 앞으로 ${DateUtils.formatHMFromSec(excellentInfo.remainingSec)} 남았습니다. (모든 과목 주간 누적 합산 기준)`}
        </div>
      </div>

      <div class="ranking-controls">
        <div class="chip-bar" id="rankingSubjectChips">
          ${subjects.map((sub, idx) => {
            const locked = !isPro && idx > 0;
            return `
              <button type="button" class="chip ${sub.id === selectedSubjectId ? 'active' : ''} ${locked ? 'locked' : ''}" data-rank-sub="${sub.id}" data-rank-locked="${locked ? '1' : '0'}">
                <span style="width:7px; height:7px; border-radius:50%; background:${sub.color};"></span>
                <span>${escapeHtml(sub.name)}</span>
                ${locked ? '<span style="font-size:11px;">🔒</span>' : ''}
              </button>
            `;
          }).join('')}
        </div>
        ${!isPro && subjects.length > 1 ? `
          <div style="font-size:12px; color:var(--text-muted);">
            무료 플랜은 대표 1개 과목 Top 10 열람을 지원합니다. <button type="button" id="rankUpgradeInlineBtn" style="color:var(--accent); font-weight:700; text-decoration:underline;">연간/평생 패스</button>에서 전 과목 Top 10 &amp; 상위권 패턴 비교를 확인하세요.
          </div>
        ` : ''}
      </div>

      ${!activeSubject ? `
        <div class="card empty-state">
          <strong>비교할 과목이 없습니다</strong>
          설정에서 과목을 추가하면 주간 과목별 Top 10 랭킹이 표시됩니다.
        </div>
      ` : `
        <div class="ranking-my-summary">
          <div class="my-rank-left">
            <div class="my-rank-badge mono">${myRank <= 10 ? `${myRank}위` : 'TOP 10 도전'}</div>
            <div>
              <div style="font-size:15px; font-weight:800; color:#ffffff;">
                ${escapeHtml(state.profile.nickname || '나')}님의 <strong>${escapeHtml(activeSubject.name)}</strong> 주간 누적
              </div>
              <div style="font-size:12.5px; color:#d1d5db; margin-top:3px;">
                ${myRank <= 10
                  ? `✦ 현재 Top 10 랭킹권에서 선두를 달리고 있습니다!`
                  : `Top 10 진입까지 약 <strong class="mono" style="color:#fda4af;">${DateUtils.formatHMFromSec(gapToTop10)}</strong> 남았습니다.`}
              </div>
            </div>
          </div>

          <div style="text-align:right;">
            <div style="font-size:11.5px; color:#d6d3d1;">이번 주 누적 시간</div>
            <div class="mono" style="font-size:24px; font-weight:900; color:#ffffff;">${DateUtils.formatHMS(mySeconds)}</div>
          </div>
        </div>

        <div class="card ranking-board">
          ${top10.map((entry, idx) => {
            const rank = idx + 1;
            const barPct = Math.max(4, Math.round((entry.seconds / maxSeconds) * 100));
            return `
              <div class="ranking-row ${entry.isMe ? 'is-me' : ''}">
                <div>
                  <span class="rank-num mono ${rank <= 3 ? `rank-${rank}` : ''}">${rank}</span>
                </div>
                <div class="rank-user">
                  ${entry.isMe && state.profile.avatarUrl ? `<span class="post-avatar" style="width:24px; height:24px; flex-shrink:0;"><img src="${escapeHtml(state.profile.avatarUrl)}" alt="내 프로필" /></span>` : ''}
                  <span class="rank-name">${escapeHtml(entry.nickname)}</span>
                  ${entry.isMe ? '<span class="badge badge-indigo">나</span>' : ''}
                  ${((entry.isMe && excellentInfo.achieved) || (!entry.isMe && entry.seconds >= 40 * 3600)) ? '<span class="badge badge-excellent">🏅 우수회원</span>' : ''}
                </div>
                <div class="rank-bar-track">
                  <div class="rank-bar-fill" style="width:${barPct}%; background:${entry.isMe ? 'var(--accent-light)' : activeSubject.color};"></div>
                </div>
                <div class="rank-time mono">${DateUtils.formatHMFromSec(entry.seconds)}</div>
              </div>
            `;
          }).join('')}
        </div>

        <p style="margin-top:12px; font-size:12px; color:var(--text-muted);">
          * 초기 MVP 버전은 UI 확인을 위한 과목별 주간 샘플(더미) 랭킹 10명과 내 실제 주간 누적 공부시간을 합산해 보여줍니다.
        </p>

        ${isPro ? `
          <div class="pro-insight-card">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="badge badge-indigo">상위권 익명 패턴 비교</span>
                <strong style="font-size:14px;">${escapeHtml(activeSubject.name)} Top 3 평균 vs 나</strong>
              </div>
              <span class="mono" style="font-size:12.5px; color:var(--accent); font-weight:700;">
                Top 3 일 평균 ${DateUtils.formatHMFromSec(Math.round(((top10[0]?.seconds || 0) + (top10[1]?.seconds || 0) + (top10[2]?.seconds || 0)) / 21))}
              </span>
            </div>
            <p style="font-size:13px; color:var(--text-secondary);">
              상위권 수험생은 주간 <strong>5.8일</strong> 이상 꾸준히 이 과목을 누적하며, 오전(09~12시) 블록 집중 비중이 높습니다.
              내 현재 주간 일 평균은 <strong class="mono" style="color:var(--text-primary);">${DateUtils.formatHMFromSec(Math.round(mySeconds / 7))}</strong>입니다.
            </p>
          </div>
        ` : '<div id="adSlotRanking" style="display:none;"></div>'}
      `}
    `;

    const stageCtrl = container.querySelector('#rankingStageControl');
    if (stageCtrl) {
      stageCtrl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-stage]');
        if (!btn) return;
        state.profile.activeExamStage = btn.dataset.stage;
        selectedSubjectId = null;
        Store.save(true);
      });
    }

    const chipBar = container.querySelector('#rankingSubjectChips');
    if (chipBar) {
      chipBar.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-rank-sub]');
        if (!chip) return;
        if (chip.dataset.rankLocked === '1') {
          window.ExamLog.App.openPricingModal();
          window.ExamLog.App.showToast('전 과목 Top 10은 연간/평생 패스에서 열람 가능합니다.');
          return;
        }
        selectedSubjectId = chip.dataset.rankSub;
        render(container);
      });
    }

    const upBtn = container.querySelector('#rankUpgradeInlineBtn');
    if (upBtn) upBtn.addEventListener('click', () => window.ExamLog.App.openPricingModal());
  }

  window.ExamLog.RankingView = {
    render
  };
})();
