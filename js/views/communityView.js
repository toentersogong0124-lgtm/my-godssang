(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const CATEGORY_META = {
    all: { label: '전체' },
    free: { label: '자유수다', badgeClass: 'badge-slate' },
    study_log: { label: '공부인증', badgeClass: 'badge-indigo' },
    question: { label: '질문·정보', badgeClass: 'badge-amber' }
  };

  let viewingTrackId = null;
  let lastProfileTrackId = null;
  let activeCategory = 'all';
  let composerCategory = 'free';
  let draftPostText = '';
  const commentOpenState = new Map();
  // Admin AI political/defamation moderation scan results: Map<key, { category, severity, reason, type, postId, commentId, isSeed }>
  let moderationFlags = new Map();
  let isScanningModeration = false;
  let lastModerationSummary = '';

  // AI-verified study photo draft state
  let photoDraft = {
    status: 'idle', // 'idle' | 'verifying' | 'approved' | 'rejected' | 'error'
    dataUrl: '',
    category: '',
    reason: ''
  };

  // Firestore real-time state
  let unsubscribeFirestore = null;
  let subscribedTrackId = null;
  let cloudPosts = null; // null = not connected/error, Array = live Firestore posts
  let cloudStatus = 'connecting'; // 'live' | 'fallback' | 'connecting'
  let lastContainer = null;

  function resetPhotoDraft() {
    photoDraft = { status: 'idle', dataUrl: '', category: '', reason: '' };
  }

  function compressStudyPhoto(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('올바른 이미지 파일이 아닙니다.'));
        img.onload = () => {
          const maxDim = 920;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          let out = canvas.toDataURL('image/jpeg', 0.78);
          if (out.length > 340000) {
            out = canvas.toDataURL('image/jpeg', 0.6);
          }
          resolve(out);
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  async function verifyStudyPhotoWithApi(imageDataUrl) {
    const res = await fetch('/api/verify-study-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl })
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok || !payload.ok) {
      throw new Error(payload.error || `AI 사진 판별 요청에 실패했습니다 (${res.status}).`);
    }
    return payload;
  }

  async function moderateItemsWithApi(items) {
    try {
      const res = await fetch('/api/moderate-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return null;
      return data;
    } catch {
      return null;
    }
  }

  function ensureCloudSubscription(trackId) {
    const Firebase = window.ExamLog.Firebase;
    if (!Firebase || !Firebase.isReady()) {
      cloudPosts = null;
      cloudStatus = 'fallback';
      return;
    }

    if (subscribedTrackId === trackId && unsubscribeFirestore) {
      return;
    }

    if (unsubscribeFirestore) {
      unsubscribeFirestore();
      unsubscribeFirestore = null;
    }

    subscribedTrackId = trackId;
    cloudStatus = 'connecting';
    cloudPosts = null;

    unsubscribeFirestore = Firebase.subscribeCommunity(
      trackId,
      (posts) => {
        cloudPosts = posts;
        cloudStatus = 'live';
        if (lastContainer && document.body.contains(lastContainer)) {
          render(lastContainer);
        }
      },
      () => {
        cloudPosts = null;
        cloudStatus = 'fallback';
        if (lastContainer && document.body.contains(lastContainer)) {
          render(lastContainer);
        }
      }
    );
  }

  function renderPhotoDraftBox(escapeHtml) {
    if (photoDraft.status === 'idle') return '';

    if (photoDraft.status === 'verifying') {
      return `
        <div class="composer-photo-box is-verifying">
          <img class="composer-photo-thumb" src="${escapeHtml(photoDraft.dataUrl)}" alt="검수 중 사진" />
          <div class="composer-photo-info">
            <div style="font-size:13px; font-weight:700; color:var(--text-primary);">🔍 AI가 공부 관련 사진인지 판별 중...</div>
            <div style="font-size:12px; color:var(--text-secondary);">책상 위 교재, 필기·펜, 노트·플래너, 인강 화면 여부를 확인하고 있습니다.</div>
          </div>
        </div>
      `;
    }

    if (photoDraft.status === 'approved') {
      return `
        <div class="composer-photo-box is-approved">
          <img class="composer-photo-thumb" src="${escapeHtml(photoDraft.dataUrl)}" alt="AI 인증 완료 사진" />
          <div class="composer-photo-info">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span class="badge badge-emerald">✓ AI 공부 인증 통과</span>
              ${photoDraft.category ? `<span class="badge badge-slate">${escapeHtml(photoDraft.category)}</span>` : ''}
            </div>
            <div style="font-size:12px; color:var(--text-secondary); margin-top:3px;">${escapeHtml(photoDraft.reason)}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="removeDraftPhotoBtn">사진 제거</button>
        </div>
      `;
    }

    // rejected or error
    return `
      <div class="composer-photo-box is-rejected">
        <div class="composer-photo-info">
          <div style="font-size:13px; font-weight:700; color:var(--danger-text);">
            ${photoDraft.status === 'rejected' ? '⛔ 공부와 무관한 사진은 업로드할 수 없습니다' : '⚠️ AI 공부 사진 판별 불가'}
          </div>
          <div style="font-size:12px; color:var(--text-secondary); margin-top:2px;">${escapeHtml(photoDraft.reason)}</div>
          ${photoDraft.status === 'rejected'
            ? '<div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">허용 예시: 책상 위 펼쳐진 교재·문제집, 펜으로 필기하는 손, 노트·플래너, 독서실 책상, 인강 화면</div>'
            : ''}
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="removeDraftPhotoBtn">닫기</button>
      </div>
    `;
  }

  function render(container) {
    lastContainer = container;
    const Store = window.ExamLog.Store;
    const Tracks = window.ExamLog.Tracks;
    const DateUtils = window.ExamLog.DateUtils;
    const TimerEngine = window.ExamLog.TimerEngine;
    const Firebase = window.ExamLog.Firebase;
    const { escapeHtml } = DateUtils;

    const state = Store.getState();
    const isAdmin = Store.isAdmin();
    const isPro = Store.isPro();
    const isLifetime = Store.isLifetime();
    const excellentInfo = Store.getWeeklyExcellentProgress();
    const isExcellent = excellentInfo.achieved;
    const myUid = (Firebase && Firebase.getCurrentUser() && Firebase.getCurrentUser().uid) || (state.auth && state.auth.uid) || '';
    const myEmail = ((Firebase && Firebase.getCurrentUser() && Firebase.getCurrentUser().email) || (state.auth && state.auth.email) || '').trim().toLowerCase();
    const privateRooms = Store.getPrivateRooms();

    if (!viewingTrackId || (lastProfileTrackId !== state.profile.trackId && !String(viewingTrackId).startsWith('room_'))) {
      viewingTrackId = state.profile.trackId;
      lastProfileTrackId = state.profile.trackId;
    }

    ensureCloudSubscription(viewingTrackId);

    const activePrivateRoom = privateRooms.find((r) => r.id === viewingTrackId) || null;
    const track = activePrivateRoom
      ? { id: activePrivateRoom.id, name: `🔒 ${activePrivateRoom.name}` }
      : Tracks.getTrack(viewingTrackId);
    const allTracks = Tracks.getTrackList();
    const isCloudLive = cloudStatus === 'live' && Array.isArray(cloudPosts);

    const localPosts = Store.CommunityAPI.getPosts(viewingTrackId);
    const rawPosts = isCloudLive
      ? (cloudPosts.length > 0 || activePrivateRoom ? cloudPosts : localPosts)
      : localPosts;

    // Hide pending (quarantined) posts from other regular members; visible ONLY to admin or the author
    const allPosts = rawPosts.filter((p) => p.moderationStatus !== 'pending' || isAdmin || p.isMine);

    let pendingModerationCount = 0;
    if (isAdmin) {
      rawPosts.forEach((p) => {
        if (p.moderationStatus === 'pending') pendingModerationCount += 1;
        (p.comments || []).forEach((c) => {
          if (c.moderationStatus === 'pending') pendingModerationCount += 1;
        });
      });
    }

    const filteredPosts = activeCategory === 'all'
      ? allPosts
      : allPosts.filter((p) => p.category === activeCategory);

    const todaySec = TimerEngine.getTotalSecondsOnDate(DateUtils.todayKey(), state.profile.trackId);
    const todayBadgeText = `오늘 ${DateUtils.formatHMFromSec(todaySec)}`;

    container.innerHTML = `
      <div class="section-head">
        <div>
          <h1 class="section-title">${escapeHtml(track.name)} 커뮤니티</h1>
          <p class="section-subtitle">같은 목표를 준비하는 사람들과 공부 인증, 질문, 수험 정보를 실시간으로 나눠보세요.</p>
        </div>
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          ${isAdmin ? '<span class="badge badge-admin">🛡️ 관리자</span>' : ''}
          ${isExcellent ? '<span class="badge badge-excellent">🏅 우수회원</span>' : ''}
          <span class="badge ${isCloudLive ? 'badge-emerald' : 'badge-slate'}">
            ${isCloudLive ? '● 실시간 DB 연동' : '로컬 라운지'}
          </span>
        </div>
      </div>

      <div class="excellent-banner" style="margin-bottom:14px;">
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span class="badge badge-excellent">🏅 우수회원 제도</span>
          <span style="font-size:12.5px; color:var(--text-secondary);">
            <strong>주간(월~일) 누적 공부시간 40시간 이상</strong> 달성 시 <strong>우수회원</strong> 배지가 자동 부여됩니다.
            (내 이번 주 누적: <strong class="mono" style="color:var(--text-primary);">${DateUtils.formatHMFromSec(excellentInfo.seconds)}</strong> / 40시간${isExcellent ? ' · 🎉 달성!' : ''})
          </span>
        </div>
        <span style="font-size:11.5px; color:var(--text-muted);">※ 댓글이 3개 이상 달린 게시글·댓글은 관리자 외 삭제할 수 없습니다.</span>
      </div>

      <div class="community-layout">
        ${isAdmin ? `
          <div class="admin-mod-bar">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="badge badge-admin">🛡️ 관리자 검수</span>
              ${pendingModerationCount > 0 ? `<span class="badge badge-danger-solid">⏳ 승인 대기 ${pendingModerationCount}건 (타 회원 비공개)</span>` : '<span class="badge badge-emerald">대기 0건</span>'}
              <span style="font-size:12.5px; color:var(--text-secondary);">
                ${lastModerationSummary || '정치·비방 의심 글/댓글은 다른 회원에게 숨겨져 대기 상태로 보관되며, 관리자가 확인 후 공개 승인 또는 삭제합니다.'}
              </span>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="adminScanModerationBtn" ${isScanningModeration ? 'disabled' : ''}>
                ${isScanningModeration ? '🔍 점검 중...' : '🔍 기존 글·댓글 전체 점검'}
              </button>
              ${moderationFlags.size > 0 ? `
                <button type="button" class="btn btn-danger btn-sm" id="adminPurgeFlaggedBtn">
                  🗑️ 감지된 ${moderationFlags.size}건 일괄 삭제
                </button>
              ` : ''}
            </div>
          </div>
        ` : ''}

        <!-- TRACK LOUNGE + PRIVATE STUDY ROOM SWITCHER -->
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <div class="chip-bar" id="communityTrackChips" aria-label="분류별 커뮤니티 전환">
            ${allTracks.map((t) => `
              <button type="button" class="chip ${t.id === viewingTrackId ? 'active' : ''}" data-comm-track="${t.id}">
                <span>${escapeHtml(t.name)}</span>
                ${t.id === state.profile.trackId ? '<span style="font-size:10px; opacity:0.85;">(내 트랙)</span>' : ''}
              </button>
            `).join('')}
            ${privateRooms.map((r) => `
              <button type="button" class="chip ${r.id === viewingTrackId ? 'active' : ''}" data-comm-track="${r.id}" style="border-style:dashed;">
                <span>🔒 ${escapeHtml(r.name)}</span>
              </button>
            `).join('')}
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="joinPrivateRoomBtn">초대코드 입장</button>
            <button type="button" class="btn btn-primary btn-sm" id="createPrivateRoomBtn">${isPro ? '+ 비공개 스터디 방' : '🔒 비공개 스터디 방'}</button>
          </div>
        </div>

        ${activePrivateRoom ? `
          <div class="guard-notice-box" style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
            <span>🔒 <strong>${escapeHtml(activePrivateRoom.name)}</strong> 비공개 소수 정예 스터디 방 · 초대코드: <strong class="mono">${escapeHtml(activePrivateRoom.code)}</strong></span>
            <button type="button" class="btn btn-secondary btn-sm" id="leavePrivateRoomBtn">방 나가기</button>
          </div>
        ` : ''}

        <!-- POST COMPOSER (100% FREE + AI STUDY PHOTO VERIFICATION) -->
        <form class="card community-composer" id="communityPostForm">
          <div class="composer-top">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="post-avatar">${isAdmin ? '🛡️' : (state.profile.avatarUrl ? `<img src="${escapeHtml(state.profile.avatarUrl)}" alt="내 프로필" />` : escapeHtml((state.profile.nickname || '나').slice(0, 1)))}</span>
              ${isAdmin
                ? '<span class="badge badge-admin" style="font-size:12.5px; padding:3px 10px;">🛡️ 관리자</span>'
                : `<strong style="font-size:13.5px;">${escapeHtml(state.profile.nickname || '열공수험생')}</strong>`}
              ${!isAdmin && isExcellent ? '<span class="badge badge-excellent">🏅 우수회원</span>' : ''}
              ${!isAdmin && state.profile.customBadge && isPro ? `<span class="badge badge-gold">${escapeHtml(state.profile.customBadge)}</span>` : (!isAdmin && isLifetime ? '<span class="badge badge-gold">👑 평생 회원</span>' : '')}
              <span style="font-size:12px; color:var(--text-muted);">· ${escapeHtml(track.name)}</span>
            </div>

            <div class="chip-bar" id="composerCatChips">
              <button type="button" class="chip ${composerCategory === 'free' ? 'active' : ''}" data-comp-cat="free" style="padding:4px 10px; font-size:12px;">자유수다</button>
              <button type="button" class="chip ${composerCategory === 'study_log' ? 'active' : ''}" data-comp-cat="study_log" style="padding:4px 10px; font-size:12px;">공부인증</button>
              <button type="button" class="chip ${composerCategory === 'question' ? 'active' : ''}" data-comp-cat="question" style="padding:4px 10px; font-size:12px;">질문·정보</button>
            </div>
          </div>

          <textarea
            class="textarea"
            id="communityPostInput"
            placeholder="${isAdmin ? '관리자 공지나 수험생들과 나누고 싶은 이야기를 자유롭게 남겨보세요...' : `${escapeHtml(track.name)}에서 나누고 싶은 이야기를 자유롭게 남겨보세요...`}"
            maxlength="500"
            required
          >${escapeHtml(draftPostText)}</textarea>

          ${renderPhotoDraftBox(escapeHtml)}

          <div class="composer-bottom">
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="attachStudyPhotoBtn" ${photoDraft.status === 'verifying' ? 'disabled' : ''}>
                📷 공부 사진 첨부 (AI 인증)
              </button>
              <input type="file" id="communityPhotoInput" accept="image/jpeg,image/png,image/webp" style="display:none;" />
              <label class="attach-study-label">
                <input type="checkbox" id="attachStudyBadgeChk" ${composerCategory === 'study_log' ? 'checked' : ''} />
                <span>오늘 공부시간 배지 <strong class="mono" style="color:var(--accent);">(${todayBadgeText})</strong></span>
              </label>
            </div>
            <button type="submit" class="btn btn-primary" id="communitySubmitBtn" ${photoDraft.status === 'verifying' ? 'disabled' : ''}>
              ${photoDraft.status === 'verifying' ? '사진 판별 중...' : '글 남기기'}
            </button>
          </div>
        </form>

        <!-- CATEGORY FILTER -->
        <div class="chip-bar" id="communityCatFilter">
          ${Object.entries(CATEGORY_META).map(([key, meta]) => `
            <button type="button" class="chip ${activeCategory === key ? 'active' : ''}" data-filter-cat="${key}">
              ${meta.label}
            </button>
          `).join('')}
        </div>

        <!-- POST FEED -->
        <div class="post-list" id="communityPostList">
          ${filteredPosts.length === 0 ? `
            <div class="card empty-state">
              <strong>아직 작성된 글이 없습니다</strong>
              첫 번째 글을 남겨 ${escapeHtml(track.name)} 커뮤니티 대화를 시작해 보세요!
            </div>
          ` : filteredPosts.map((post) => {
            const catMeta = CATEGORY_META[post.category] || CATEGORY_META.free;
            const rawComments = post.comments || [];
            // Hide pending (quarantined) comments from other members; visible ONLY to admin or author
            const comments = rawComments.filter((c) => c.moderationStatus !== 'pending' || isAdmin || c.isMine);
            const hasPendingCmtForAdmin = isAdmin && comments.some((c) => c.moderationStatus === 'pending');
            const isOpen = commentOpenState.has(post.id)
              ? commentOpenState.get(post.id)
              : (comments.length > 0 || hasPendingCmtForAdmin);
            const isSeedPost = String(post.id).startsWith('seed_');
            const postEmailLow = String(post.authorEmail || '').trim().toLowerCase();
            const isPostByMe = Boolean(post.isMine || (myUid && post.authorUid && post.authorUid === myUid) || (myEmail && postEmailLow && postEmailLow === myEmail));
            const showPostAdminBadge = Boolean(
              post.isAdminAuthor ||
              (postEmailLow && Firebase && Firebase.isAdminEmail(postEmailLow)) ||
              (isPostByMe && isAdmin)
            );
            const showPostExcellentBadge = Boolean(post.isExcellentAuthor || (isPostByMe && isExcellent));
            const isDeleteLocked = rawComments.length >= 3;
            const canDeletePost = isAdmin || (isPostByMe && !isDeleteLocked);
            const isPendingPost = post.moderationStatus === 'pending';
            const postFlag = isAdmin ? moderationFlags.get(`post:${post.id}`) : null;

            return `
              <article class="card post-card ${(postFlag || isPendingPost) ? 'is-flagged-card' : ''}" data-post-id="${post.id}">
                <div class="post-head">
                  <div class="post-author-row">
                    <span class="post-avatar">${showPostAdminBadge ? '🛡️' : (post.authorPhoto ? `<img src="${escapeHtml(post.authorPhoto)}" alt="프로필" />` : escapeHtml((post.author || '?').slice(0, 1)))}</span>
                    ${showPostAdminBadge
                      ? '<span class="badge badge-admin" style="font-size:12px; padding:3px 9px;">🛡️ 관리자</span>'
                      : `<span class="post-author">${escapeHtml(post.author)}</span>`}
                    ${!showPostAdminBadge && showPostExcellentBadge ? '<span class="badge badge-excellent">🏅 우수회원</span>' : ''}
                    ${!showPostAdminBadge && post.authorTier === 'lifetime' ? '<span class="badge badge-gold">👑 평생 회원</span>' : ''}
                    <span class="badge ${catMeta.badgeClass}">${catMeta.label}</span>
                    ${post.studyBadge ? `<span class="badge badge-emerald mono">⏱ ${escapeHtml(post.studyBadge)}</span>` : ''}
                    ${isDeleteLocked ? '<span class="badge badge-slate" title="댓글이 3개 이상 달린 게시글·댓글은 관리자만 삭제할 수 있습니다">🔒 삭제잠금(댓글3+)</span>' : ''}
                    ${isPendingPost ? `<span class="badge badge-amber">⏳ 비공개 대기 중${post.moderationCategory ? ` · ${escapeHtml(post.moderationCategory)}` : ''}</span>` : ''}
                    ${!isPendingPost && postFlag ? `<span class="badge badge-danger-solid">⚠️ ${escapeHtml(postFlag.category)}</span>` : ''}
                  </div>
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="post-time">${DateUtils.formatRelativeTime(post.createdAt)}</span>
                    ${isAdmin && isPendingPost ? `<button type="button" class="btn btn-primary btn-sm" data-approve-post="${post.id}" data-is-seed="${isSeedPost ? '1' : '0'}" style="padding:2px 9px; font-size:11.5px;">✓ 공개 승인</button>` : ''}
                    ${isAdmin && !isPostByMe ? `<button type="button" class="btn btn-danger btn-sm" data-ban-user-uid="${escapeHtml(post.authorUid || '')}" data-ban-user-email="${escapeHtml(post.authorEmail || '')}" data-ban-user-name="${escapeHtml(post.author || '')}" style="padding:2px 8px; font-size:11.5px;">자격 박탈</button>` : ''}
                    ${canDeletePost
                      ? `<button type="button" class="btn btn-secondary btn-sm" data-del-post="${post.id}" data-is-seed="${isSeedPost ? '1' : '0'}" style="padding:2px 8px; color:var(--danger-text);">${!isPostByMe && isAdmin ? '관리자 삭제' : '삭제'}</button>`
                      : (isPostByMe && isDeleteLocked ? '<button type="button" class="btn btn-secondary btn-sm" data-locked-delete="1" style="padding:2px 8px; opacity:0.65;">🔒 삭제 불가</button>' : '')}
                  </div>
                </div>

                ${isPendingPost ? `
                  <div class="flagged-reason-line">
                    ${isAdmin
                      ? `⏳ <strong>다른 회원에게 비공개 대기 중</strong> · 사유: ${escapeHtml(post.moderationReason || '정치·비방 의심 표현 감지')} — 내용 확인 후 <strong>[✓ 공개 승인]</strong> 또는 <strong>[관리자 삭제]</strong>를 눌러주세요.`
                      : '⏳ 정치·비방 의심 표현이 감지되어 <strong>관리자 검토 대기 중</strong>입니다. 다른 회원에게는 보이지 않으며, 관리자 승인 후 공개됩니다.'}
                  </div>
                ` : (postFlag ? `<div class="flagged-reason-line">⚠️ 감지 사유: ${escapeHtml(postFlag.reason)}</div>` : '')}

                <div class="post-content">${escapeHtml(post.content)}</div>

                ${post.imageUrl ? `
                  <div class="post-study-photo-wrap">
                    <img
                      class="post-study-photo"
                      src="${escapeHtml(post.imageUrl)}"
                      alt="AI 공부 인증 사진"
                      data-zoom-photo="1"
                      data-zoom-title="${escapeHtml(`${post.author}님의 공부 인증${post.imageVerifiedLabel ? ` (${post.imageVerifiedLabel})` : ''}`)}"
                    />
                    <span class="post-photo-badge">✓ AI 공부 인증${post.imageVerifiedLabel ? ` · ${escapeHtml(post.imageVerifiedLabel)}` : ''}</span>
                  </div>
                ` : ''}

                <div class="post-actions">
                  <button type="button" class="post-act-btn ${post.likedByMe ? 'liked' : ''}" data-like-post="${post.id}" data-is-seed="${isSeedPost ? '1' : '0'}">
                    <span>${post.likedByMe ? '♥' : '♡'}</span>
                    <span class="mono">${post.likes || 0}</span>
                  </button>
                  <button type="button" class="post-act-btn" data-toggle-comments="${post.id}">
                    <span>💬 댓글</span>
                    <span class="mono">${comments.length}</span>
                  </button>
                </div>

                ${isOpen ? `
                  <div class="comments-box">
                    ${comments.map((c) => {
                      const cEmailLow = String(c.authorEmail || '').trim().toLowerCase();
                      const isCmtByMe = Boolean(c.isMine || (myUid && c.authorUid && c.authorUid === myUid) || (myEmail && cEmailLow && cEmailLow === myEmail));
                      const showCmtAdminBadge = Boolean(
                        c.isAdminAuthor ||
                        (cEmailLow && Firebase && Firebase.isAdminEmail(cEmailLow)) ||
                        (isCmtByMe && isAdmin)
                      );
                      const showCmtExcellentBadge = Boolean(c.isExcellentAuthor || (isCmtByMe && isExcellent));
                      const canDeleteCmt = isAdmin || (isCmtByMe && !isDeleteLocked);
                      const isPendingCmt = c.moderationStatus === 'pending';
                      const cmtFlag = isAdmin ? moderationFlags.get(`cmt:${post.id}:${c.id}`) : null;
                      return `
                        <div class="comment-item ${(cmtFlag || isPendingCmt) ? 'is-flagged-comment' : ''}">
                          <div>
                            ${showCmtAdminBadge
                              ? '<span class="badge badge-admin" style="margin-right:6px; font-size:11px; padding:2px 8px;">🛡️ 관리자</span>'
                              : `<span class="comment-author">${escapeHtml(c.author)}</span>`}
                            ${!showCmtAdminBadge && showCmtExcellentBadge ? '<span class="badge badge-excellent" style="margin-right:5px; font-size:10px;">🏅 우수회원</span>' : ''}
                            ${!showCmtAdminBadge && c.authorTier === 'lifetime' ? '<span class="badge badge-gold" style="margin-right:5px; font-size:10px;">👑 평생</span>' : ''}
                            ${isPendingCmt ? `<span class="badge badge-amber" style="margin-right:5px; font-size:10px;">⏳ 비공개 대기${c.moderationCategory ? ` · ${escapeHtml(c.moderationCategory)}` : ''}</span>` : ''}
                            ${!isPendingCmt && cmtFlag ? `<span class="badge badge-danger-solid" style="margin-right:5px; font-size:10px;">⚠️ ${escapeHtml(cmtFlag.category)}</span>` : ''}
                            <span class="comment-text">${escapeHtml(c.text)}</span>
                            ${isPendingCmt ? `<div style="font-size:11px; color:var(--danger-text); margin-top:3px;">${isAdmin ? `⏳ 타 회원 비공개 상태 · 사유: ${escapeHtml(c.moderationReason || '정치·비방 의심')} (확인 후 공개 승인 또는 삭제)` : '⏳ 관리자 검토 대기 중 (다른 회원에게는 보이지 않습니다)'}</div>` : (cmtFlag ? `<div style="font-size:11px; color:var(--danger-text); margin-top:2px;">사유: ${escapeHtml(cmtFlag.reason)}</div>` : '')}
                          </div>
                          <div style="display:flex; align-items:center; gap:5px; flex-shrink:0; flex-wrap:wrap;">
                            <span class="post-time">${DateUtils.formatRelativeTime(c.createdAt)}</span>
                            ${isAdmin && isPendingCmt ? `<button type="button" class="btn btn-primary btn-sm" data-approve-comment="${c.id}" data-parent-post="${post.id}" data-is-seed="${isSeedPost ? '1' : '0'}" style="padding:2px 8px; font-size:11px;">✓ 공개 승인</button>` : ''}
                            ${isAdmin && !isCmtByMe ? `<button type="button" class="post-act-btn" data-ban-user-uid="${escapeHtml(c.authorUid || '')}" data-ban-user-email="${escapeHtml(c.authorEmail || '')}" data-ban-user-name="${escapeHtml(c.author || '')}" style="padding:2px 6px; font-size:11px; color:var(--danger-text);" title="회원 자격 박탈">박탈</button>` : ''}
                            ${canDeleteCmt
                              ? `<button type="button" class="post-act-btn" data-del-comment="${c.id}" data-parent-post="${post.id}" data-is-seed="${isSeedPost ? '1' : '0'}" style="padding:2px 7px; font-size:11.5px; color:var(--danger-text); font-weight:700;" title="댓글 삭제">${!isCmtByMe && isAdmin ? '관리자 삭제' : '×'}</button>`
                              : (isCmtByMe && isDeleteLocked ? '<button type="button" class="post-act-btn" data-locked-delete="1" style="padding:2px 6px; font-size:11px; opacity:0.65;" title="댓글 3개 이상 시 관리자만 삭제 가능">🔒</button>' : '')}
                          </div>
                        </div>
                      `;
                    }).join('')}

                    <form class="comment-form" data-comment-form="${post.id}" data-is-seed="${isSeedPost ? '1' : '0'}">
                      <input type="text" class="input" placeholder="${isAdmin ? '🛡️ 관리자 권한으로 댓글을 입력하고 Enter...' : '댓글을 입력하고 Enter...'}" maxlength="200" required style="padding:7px 10px; font-size:13px;" />
                      <button type="submit" class="btn btn-secondary btn-sm">등록</button>
                    </form>
                  </div>
                ` : ''}
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    // Admin AI political/defamation scan & bulk purge
    const scanBtn = container.querySelector('#adminScanModerationBtn');
    if (scanBtn && isAdmin) {
      scanBtn.addEventListener('click', async () => {
        const scanItems = [];
        allPosts.forEach((p) => {
          const isSeed = String(p.id).startsWith('seed_');
          scanItems.push({ id: `post:${p.id}`, text: p.content, meta: { type: 'post', postId: p.id, isSeed } });
          (p.comments || []).forEach((c) => {
            scanItems.push({
              id: `cmt:${p.id}:${c.id}`,
              text: c.text,
              meta: { type: 'comment', postId: p.id, commentId: c.id, isSeed }
            });
          });
        });

        if (scanItems.length === 0) {
          window.ExamLog.App.showToast('점검할 게시글·댓글이 없습니다.');
          return;
        }

        isScanningModeration = true;
        render(container);

        const modRes = await moderateItemsWithApi(scanItems.map(({ id, text }) => ({ id, text })));
        isScanningModeration = false;
        moderationFlags = new Map();

        if (!modRes) {
          lastModerationSummary = '점검 API 호출에 실패했습니다. 잠시 후 다시 시도해 주세요.';
          render(container);
          return;
        }

        const metaById = new Map(scanItems.map((x) => [x.id, x.meta]));
        (modRes.results || []).forEach((r) => {
          if (r.flagged && metaById.has(r.id)) {
            const meta = metaById.get(r.id);
            moderationFlags.set(r.id, { ...r, ...meta });
            if (meta.type === 'comment') commentOpenState.set(meta.postId, true);
          }
        });

        const modeText = modRes.mode === 'ai_hybrid' ? 'AI+규칙 정밀 점검' : '한국어 정치·비방 규칙 점검';
        lastModerationSummary = moderationFlags.size > 0
          ? `[${modeText}] 정치·비방 의심 항목 ${moderationFlags.size}건이 감지되었습니다.`
          : `[${modeText}] 현재 게시판에서 정치·비방 의심 댓글이 발견되지 않았습니다.`;
        window.ExamLog.App.showToast(lastModerationSummary);
        render(container);
      });
    }

    const purgeBtn = container.querySelector('#adminPurgeFlaggedBtn');
    if (purgeBtn && isAdmin) {
      purgeBtn.addEventListener('click', async () => {
        if (moderationFlags.size === 0) return;
        if (!confirm(`감지된 정치·비방 의심 항목 ${moderationFlags.size}건을 관리자 권한으로 모두 즉시 삭제할까요?`)) return;

        let deletedCount = 0;
        const targets = Array.from(moderationFlags.values());
        // Delete comments first, then posts
        const cmtTargets = targets.filter((t) => t.type === 'comment');
        const postTargets = targets.filter((t) => t.type === 'post');

        for (const t of cmtTargets) {
          try {
            if (isCloudLive && !t.isSeed && Firebase) {
              await Firebase.deleteCommunityComment(t.postId, t.commentId);
            } else {
              Store.CommunityAPI.deleteComment(viewingTrackId, t.postId, t.commentId);
            }
            deletedCount += 1;
          } catch {}
        }

        for (const t of postTargets) {
          try {
            if (isCloudLive && !t.isSeed && Firebase) {
              await Firebase.deleteCommunityPost(t.postId);
            } else {
              Store.CommunityAPI.deletePost(viewingTrackId, t.postId);
            }
            deletedCount += 1;
          } catch {}
        }

        moderationFlags = new Map();
        lastModerationSummary = `관리자 권한으로 정치·비방 항목 ${deletedCount}건을 삭제 완료했습니다.`;
        window.ExamLog.App.showToast(lastModerationSummary);
        render(container);
      });
    }

    // Track switcher
    container.querySelector('#communityTrackChips').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-comm-track]');
      if (!chip) return;
      viewingTrackId = chip.dataset.commTrack;
      activeCategory = 'all';
      render(container);
    });

    container.querySelector('#createPrivateRoomBtn').addEventListener('click', () => {
      if (!isPro) {
        window.ExamLog.App.openPricingModal();
        window.ExamLog.App.showToast('비공개 소수 정예 스터디 방 생성은 유료 패스 전용입니다.');
        return;
      }
      const roomName = prompt('새 비공개 스터디 방 이름을 입력하세요 (예: 변리사 6시 기상방):');
      if (!roomName || !roomName.trim()) return;
      const room = Store.createPrivateRoom(roomName);
      if (room) {
        viewingTrackId = room.id;
        window.ExamLog.App.showToast(`비공개 방 생성 완료! 초대코드: ${room.code}`);
      }
    });

    container.querySelector('#joinPrivateRoomBtn').addEventListener('click', () => {
      if (!isPro && privateRooms.length >= 1) {
        window.ExamLog.App.openPricingModal();
        window.ExamLog.App.showToast('무료 회원은 스터디 방 1개까지 참여할 수 있습니다.');
        return;
      }
      const code = prompt('참여할 비공개 스터디 초대코드를 입력하세요 (예: GOD-4821):');
      if (!code || !code.trim()) return;
      const room = Store.joinPrivateRoom(code);
      if (room) {
        viewingTrackId = room.id;
        window.ExamLog.App.showToast(`${room.code} 스터디 방에 입장했습니다.`);
      }
    });

    const leaveBtn = container.querySelector('#leavePrivateRoomBtn');
    if (leaveBtn && activePrivateRoom) {
      leaveBtn.addEventListener('click', () => {
        if (!confirm('이 비공개 스터디 방에서 나갈까요?')) return;
        Store.leavePrivateRoom(activePrivateRoom.id);
        viewingTrackId = state.profile.trackId;
        window.ExamLog.App.showToast('스터디 방에서 나갔습니다.');
      });
    }

    const composerCatChips = container.querySelector('#composerCatChips');
    if (composerCatChips) {
      composerCatChips.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-comp-cat]');
        if (!chip) return;
        composerCategory = chip.dataset.compCat;
        container.querySelectorAll('#composerCatChips .chip').forEach((c) => {
          c.classList.toggle('active', c.dataset.compCat === composerCategory);
        });
        if (composerCategory === 'study_log') {
          container.querySelector('#attachStudyBadgeChk').checked = true;
        }
      });
    }

    const postTextarea = container.querySelector('#communityPostInput');
    if (postTextarea) {
      postTextarea.addEventListener('input', () => {
        draftPostText = postTextarea.value;
      });
    }

    // Study Photo Attachment + AI Vision Verification
    const attachPhotoBtn = container.querySelector('#attachStudyPhotoBtn');
    const photoInput = container.querySelector('#communityPhotoInput');
    if (attachPhotoBtn && photoInput) {
      attachPhotoBtn.addEventListener('click', () => photoInput.click());
      photoInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;

        try {
          const compressed = await compressStudyPhoto(file);
          photoDraft = { status: 'verifying', dataUrl: compressed, category: '', reason: '' };
          render(container);

          const result = await verifyStudyPhotoWithApi(compressed);
          if (result.approved) {
            photoDraft = {
              status: 'approved',
              dataUrl: compressed,
              category: result.category || '공부 인증',
              reason: result.reason || '공부 관련 사진으로 인증되었습니다.'
            };
            composerCategory = 'study_log';
            window.ExamLog.App.showToast(`✓ AI 공부 사진 인증 통과 (${photoDraft.category})`);
          } else {
            photoDraft = {
              status: 'rejected',
              dataUrl: '',
              category: result.category || '공부 무관',
              reason: result.reason || '책상 위 교재나 필기 모습 등 공부 관련 요소가 확인되지 않았습니다.'
            };
            window.ExamLog.App.showToast('⛔ 공부 관련 사진만 첨부할 수 있습니다.');
          }
          render(container);
        } catch (err) {
          photoDraft = {
            status: 'error',
            dataUrl: '',
            category: '',
            reason: (err && err.message) || 'AI 사진 판별 서버와 통신하지 못했습니다.'
          };
          render(container);
          window.ExamLog.App.showToast('AI 사진 판별에 실패했습니다.');
        }
      });
    }

    const removeDraftPhotoBtn = container.querySelector('#removeDraftPhotoBtn');
    if (removeDraftPhotoBtn) {
      removeDraftPhotoBtn.addEventListener('click', () => {
        resetPhotoDraft();
        render(container);
      });
    }

    const postForm = container.querySelector('#communityPostForm');
    if (postForm) {
      postForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (photoDraft.status === 'verifying') {
          window.ExamLog.App.showToast('AI가 공부 사진 여부를 판별하는 중입니다. 잠시만 기다려 주세요.');
          return;
        }
        const textarea = container.querySelector('#communityPostInput');
        const submitBtn = container.querySelector('#communitySubmitBtn');
        const content = textarea.value.trim();
        if (!content) return;

        // Quarantine political/defamation posts into pending approval state (hidden from other users until admin approves)
        let modMeta = { moderationStatus: 'approved', moderationCategory: '', moderationReason: '' };
        if (!isAdmin) {
          submitBtn.disabled = true;
          const modCheck = await moderateItemsWithApi([{ id: 'new_post', text: content }]);
          const hit = modCheck && modCheck.results && modCheck.results[0];
          if (hit && hit.flagged) {
            modMeta = {
              moderationStatus: 'pending',
              moderationCategory: hit.category || '정치·비방 의심',
              moderationReason: hit.reason || '정치적 선동 또는 상대방 비방 의심 표현이 감지되었습니다.'
            };
          }
          submitBtn.disabled = false;
        }

        const attach = container.querySelector('#attachStudyBadgeChk').checked;
        const verifiedImageUrl = photoDraft.status === 'approved' ? photoDraft.dataUrl : '';
        const verifiedLabel = photoDraft.status === 'approved' ? (photoDraft.category || '공부 인증') : '';

        if (isCloudLive && Firebase && Firebase.getCurrentUser()) {
          submitBtn.disabled = true;
          try {
            const newId = await Firebase.addCommunityPost(viewingTrackId, {
              author: isAdmin ? '관리자' : (state.profile.nickname || '수험생'),
              authorPhoto: isAdmin ? '' : (state.profile.avatarUrl || ''),
              authorTier: Store.getTier(),
              isExcellentAuthor: isExcellent,
              category: composerCategory,
              content,
              studyBadge: attach ? todayBadgeText : '',
              imageUrl: verifiedImageUrl,
              imageVerifiedLabel: verifiedLabel,
              ...modMeta
            });
            commentOpenState.set(newId, true);
            draftPostText = '';
            resetPhotoDraft();
            textarea.value = '';
            window.ExamLog.App.showToast(
              modMeta.moderationStatus === 'pending'
                ? '⏳ 정치·비방 의심 표현이 감지되어 비공개 대기 상태로 등록되었습니다. 관리자 확인 후 공개됩니다.'
                : '실시간 커뮤니티에 게시글이 등록되었습니다!'
            );
          } catch (err) {
            window.ExamLog.App.showToast(`Firestore 저장 실패: ${(err && err.message) || '보안 규칙을 확인해 주세요.'}`);
          } finally {
            submitBtn.disabled = false;
          }
          return;
        }

        const created = Store.CommunityAPI.addPost(viewingTrackId, {
          category: composerCategory,
          content,
          studyBadge: attach ? todayBadgeText : '',
          imageUrl: verifiedImageUrl,
          imageVerifiedLabel: verifiedLabel,
          ...modMeta
        });
        commentOpenState.set(created.id, true);
        draftPostText = '';
        resetPhotoDraft();
        window.ExamLog.App.showToast(
          modMeta.moderationStatus === 'pending'
            ? '⏳ 정치·비방 의심 표현이 감지되어 비공개 대기 상태로 등록되었습니다. 관리자 확인 후 공개됩니다.'
            : '게시글이 등록되었습니다.'
        );
      });
    }

    container.querySelector('#communityCatFilter').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-filter-cat]');
      if (!chip) return;
      activeCategory = chip.dataset.filterCat;
      render(container);
    });

    const postList = container.querySelector('#communityPostList');
    postList.addEventListener('click', async (e) => {
      const zoomImg = e.target.closest('[data-zoom-photo]');
      if (zoomImg) {
        window.ExamLog.App.openPhotoLightbox(zoomImg.getAttribute('src'), zoomImg.dataset.zoomTitle);
        return;
      }

      if (e.target.closest('[data-comm-upgrade]')) {
        window.ExamLog.App.openPricingModal();
        return;
      }

      const likeBtn = e.target.closest('[data-like-post]');
      if (likeBtn) {
        const pid = likeBtn.dataset.likePost;
        const isSeed = likeBtn.dataset.isSeed === '1';
        if (isCloudLive && !isSeed && Firebase && Firebase.getCurrentUser()) {
          try { await Firebase.toggleCommunityLike(pid); } catch {}
        } else {
          Store.CommunityAPI.toggleLike(viewingTrackId, pid);
        }
        return;
      }

      const toggleBtn = e.target.closest('[data-toggle-comments]');
      if (toggleBtn) {
        const pid = toggleBtn.dataset.toggleComments;
        const targetPost = allPosts.find((p) => p.id === pid);
        const curOpen = commentOpenState.has(pid)
          ? commentOpenState.get(pid)
          : Boolean(targetPost && targetPost.comments && targetPost.comments.length > 0);
        commentOpenState.set(pid, !curOpen);
        render(container);
        return;
      }

      const banBtn = e.target.closest('[data-ban-user-name]');
      if (banBtn && isAdmin) {
        const targetUid = banBtn.dataset.banUserUid;
        const targetEmail = banBtn.dataset.banUserEmail;
        const targetName = banBtn.dataset.banUserName;
        const reason = prompt(`'${targetName}' 회원의 자격을 박탈(차단)할까요?\n사유를 입력하세요:`, '운영 정책 위반 (부적절한 게시글/댓글)');
        if (reason === null) return;
        try {
          let docId = targetUid || `name_${targetName}`;
          if (Firebase && Firebase.isCurrentUserAdmin()) {
            docId = await Firebase.banUser({
              uid: targetUid,
              email: targetEmail,
              nickname: targetName,
              reason
            });
          }
          Store.addLocalBan({ id: docId, uid: targetUid, email: targetEmail, nickname: targetName, reason });
          window.ExamLog.App.showToast(`'${targetName}' 회원의 자격을 박탈했습니다.`);
        } catch (err) {
          window.ExamLog.App.showToast(`차단 처리 실패: ${err.message || 'Firestore 규칙을 확인해 주세요.'}`);
        }
        return;
      }

      const approvePostBtn = e.target.closest('[data-approve-post]');
      if (approvePostBtn && isAdmin) {
        const pid = approvePostBtn.dataset.approvePost;
        const isSeed = approvePostBtn.dataset.isSeed === '1';
        if (isCloudLive && !isSeed && Firebase) {
          try {
            await Firebase.approveCommunityPost(pid);
            window.ExamLog.App.showToast('✓ 게시글을 전체 회원에게 공개 승인했습니다.');
          } catch {
            window.ExamLog.App.showToast('승인 처리 실패: Firestore 규칙을 확인해 주세요.');
          }
        } else {
          Store.CommunityAPI.approvePost(viewingTrackId, pid);
          window.ExamLog.App.showToast('✓ 게시글을 전체 회원에게 공개 승인했습니다.');
        }
        return;
      }

      const approveCmtBtn = e.target.closest('[data-approve-comment]');
      if (approveCmtBtn && isAdmin) {
        const pid = approveCmtBtn.dataset.parentPost;
        const cid = approveCmtBtn.dataset.approveComment;
        const isSeed = approveCmtBtn.dataset.isSeed === '1';
        if (isCloudLive && !isSeed && Firebase) {
          try {
            await Firebase.approveCommunityComment(pid, cid);
            window.ExamLog.App.showToast('✓ 댓글을 전체 회원에게 공개 승인했습니다.');
          } catch {
            window.ExamLog.App.showToast('승인 처리 실패: Firestore 규칙을 확인해 주세요.');
          }
        } else {
          Store.CommunityAPI.approveComment(viewingTrackId, pid, cid);
          window.ExamLog.App.showToast('✓ 댓글을 전체 회원에게 공개 승인했습니다.');
        }
        return;
      }

      if (e.target.closest('[data-locked-delete]')) {
        window.ExamLog.App.showToast('댓글이 3개 이상 달린 게시글·댓글은 관리자만 삭제할 수 있습니다.');
        return;
      }

      const delPostBtn = e.target.closest('[data-del-post]');
      if (delPostBtn) {
        const pid = delPostBtn.dataset.delPost;
        const targetPost = rawPosts.find((p) => p.id === pid);
        if (!isAdmin && targetPost && (targetPost.comments || []).length >= 3) {
          window.ExamLog.App.showToast('댓글이 3개 이상 달린 게시글은 관리자만 삭제할 수 있습니다.');
          return;
        }
        if (!confirm('이 글을 삭제할까요?')) return;
        const isSeed = delPostBtn.dataset.isSeed === '1';
        if (isCloudLive && !isSeed && Firebase) {
          try {
            await Firebase.deleteCommunityPost(pid);
            window.ExamLog.App.showToast('글을 삭제했습니다.');
          } catch {
            window.ExamLog.App.showToast('삭제 권한 오류: Firestore 규칙을 업데이트해 주세요.');
          }
        } else {
          Store.CommunityAPI.deletePost(viewingTrackId, pid);
          window.ExamLog.App.showToast('글을 삭제했습니다.');
        }
        return;
      }

      const delCmtBtn = e.target.closest('[data-del-comment]');
      if (delCmtBtn) {
        const pid = delCmtBtn.dataset.parentPost;
        const targetPost = rawPosts.find((p) => p.id === pid);
        if (!isAdmin && targetPost && (targetPost.comments || []).length >= 3) {
          window.ExamLog.App.showToast('댓글이 3개 이상 달린 글의 댓글은 관리자만 삭제할 수 있습니다.');
          return;
        }
        if (!confirm('이 댓글을 삭제할까요?')) return;
        const cid = delCmtBtn.dataset.delComment;
        const isSeed = delCmtBtn.dataset.isSeed === '1';
        if (isCloudLive && !isSeed && Firebase) {
          try {
            await Firebase.deleteCommunityComment(pid, cid);
            window.ExamLog.App.showToast('댓글을 삭제했습니다.');
          } catch {
            window.ExamLog.App.showToast('댓글 삭제 실패: Firestore 규칙을 확인해 주세요.');
          }
        } else {
          Store.CommunityAPI.deleteComment(viewingTrackId, pid, cid);
          window.ExamLog.App.showToast('댓글을 삭제했습니다.');
        }
      }
    });

    postList.addEventListener('submit', async (e) => {
      const form = e.target.closest('[data-comment-form]');
      if (!form) return;
      e.preventDefault();
      const postId = form.dataset.commentForm;
      const isSeed = form.dataset.isSeed === '1';
      const input = form.querySelector('input');
      const text = input.value.trim();
      if (!text) return;

      // Quarantine political/defamation comments into pending state (hidden from other users until admin approves)
      let modMeta = { moderationStatus: 'approved', moderationCategory: '', moderationReason: '' };
      if (!isAdmin) {
        const modCheck = await moderateItemsWithApi([{ id: 'new_cmt', text }]);
        const hit = modCheck && modCheck.results && modCheck.results[0];
        if (hit && hit.flagged) {
          modMeta = {
            moderationStatus: 'pending',
            moderationCategory: hit.category || '정치·비방 의심',
            moderationReason: hit.reason || '정치적 선동 또는 상대방 비방 의심 표현이 감지되었습니다.'
          };
        }
      }

      commentOpenState.set(postId, true);

      if (isCloudLive && !isSeed && Firebase && Firebase.getCurrentUser()) {
        try {
          await Firebase.addCommunityComment(postId, {
            author: isAdmin ? '관리자' : (state.profile.nickname || '수험생'),
            authorPhoto: isAdmin ? '' : (state.profile.avatarUrl || ''),
            authorTier: Store.getTier(),
            isExcellentAuthor: isExcellent,
            text,
            ...modMeta
          });
          input.value = '';
          window.ExamLog.App.showToast(
            modMeta.moderationStatus === 'pending'
              ? '⏳ 정치·비방 의심 댓글로 분류되어 비공개 대기 중입니다. 관리자 확인 후 공개됩니다.'
              : '댓글이 등록되었습니다.'
          );
        } catch (err) {
          window.ExamLog.App.showToast(`댓글 저장 실패: ${(err && err.message) || 'Firestore 규칙을 확인해 주세요.'}`);
        }
        return;
      }

      Store.CommunityAPI.addComment(viewingTrackId, postId, text, modMeta);
      window.ExamLog.App.showToast(
        modMeta.moderationStatus === 'pending'
          ? '⏳ 정치·비방 의심 댓글로 분류되어 비공개 대기 중입니다. 관리자 확인 후 공개됩니다.'
          : '댓글이 등록되었습니다.'
      );
    });
  }

  window.ExamLog.CommunityView = {
    render
  };
})();
