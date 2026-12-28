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
  const commentOpenState = new Map();

  // Firestore real-time state
  let unsubscribeFirestore = null;
  let subscribedTrackId = null;
  let cloudPosts = null; // null = not connected/error, Array = live Firestore posts
  let cloudStatus = 'connecting'; // 'live' | 'fallback' | 'connecting'
  let lastContainer = null;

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
    const isPromoFree = Store.isCommunityFreePromoActive();
    const canWrite = Store.canWriteCommunity();
    if (!viewingTrackId || lastProfileTrackId !== state.profile.trackId) {
      viewingTrackId = state.profile.trackId;
      lastProfileTrackId = state.profile.trackId;
    }

    ensureCloudSubscription(viewingTrackId);

    const track = Tracks.getTrack(viewingTrackId);
    const allTracks = Tracks.getTrackList();
    const isCloudLive = cloudStatus === 'live' && Array.isArray(cloudPosts);

    // Combine real Firestore posts (top) with local seed posts only if no cloud posts exist yet
    const localPosts = Store.CommunityAPI.getPosts(viewingTrackId);
    const allPosts = isCloudLive
      ? (cloudPosts.length > 0 ? cloudPosts : localPosts)
      : localPosts;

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
          ${isAdmin ? '<span class="badge badge-indigo">🛡️ 관리자 권한 활성</span>' : ''}
          <span class="badge ${isCloudLive ? 'badge-emerald' : 'badge-slate'}">
            ${isCloudLive ? '● 실시간 DB 연동' : '로컬 라운지'}
          </span>
        </div>
      </div>

      <div class="community-layout">
        <!-- TRACK LOUNGE SWITCHER -->
        <div class="chip-bar" id="communityTrackChips" aria-label="분류별 커뮤니티 전환">
          ${allTracks.map((t) => `
            <button type="button" class="chip ${t.id === viewingTrackId ? 'active' : ''}" data-comm-track="${t.id}">
              <span>${escapeHtml(t.name)}</span>
              ${t.id === state.profile.trackId ? '<span style="font-size:10px; opacity:0.85;">(내 트랙)</span>' : ''}
            </button>
          `).join('')}
        </div>

        <!-- POST COMPOSER (ADMIN / PRO / 3-MONTH LAUNCH FREE PROMO) -->
        ${canWrite ? `
          ${!isPro && !isAdmin && isPromoFree ? `
            <div class="guard-notice-box" style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
              <span>🎉 <strong>오픈 기념 3개월 무료 개방 (~${Store.COMMUNITY_FREE_PROMO_END.replace(/-/g, '.')})</strong> · 모든 회원이 자유롭게 글쓰기와 댓글을 남길 수 있습니다!</span>
              <span class="badge badge-indigo">무료 이벤트 중</span>
            </div>
          ` : ''}
          <form class="card community-composer" id="communityPostForm">
            <div class="composer-top">
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span class="post-avatar">${state.profile.avatarUrl ? `<img src="${escapeHtml(state.profile.avatarUrl)}" alt="내 프로필" />` : escapeHtml((state.profile.nickname || '나').slice(0, 1))}</span>
                <strong style="font-size:13.5px;">${escapeHtml(state.profile.nickname || '열공수험생')}</strong>
                ${isAdmin
                  ? '<span class="badge badge-indigo">🛡️ 관리자</span>'
                  : (isLifetime
                      ? '<span class="badge badge-gold">👑 평생 회원</span>'
                      : (isPro ? '<span class="badge badge-indigo">연간 패스</span>' : '<span class="badge badge-slate">오픈 무료 참여</span>'))}
                <span style="font-size:12px; color:var(--text-muted);">· ${escapeHtml(track.name)} 라운지</span>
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
              placeholder="${escapeHtml(track.name)} 수험생들과 나누고 싶은 이야기를 남겨보세요..."
              maxlength="500"
              required
            ></textarea>

            <div class="composer-bottom">
              <label class="attach-study-label">
                <input type="checkbox" id="attachStudyBadgeChk" ${composerCategory === 'study_log' ? 'checked' : ''} />
                <span>내 오늘 공부시간 배지 첨부 <strong class="mono" style="color:var(--accent);">(${todayBadgeText})</strong></span>
              </label>
              <button type="submit" class="btn btn-primary" id="communitySubmitBtn">글 남기기</button>
            </div>
          </form>
        ` : `
          <div class="pro-lock-box">
            <div>
              <div style="font-weight:700; font-size:14px; color:var(--text-primary);">📖 무료 회원은 커뮤니티 열람(읽기)이 가능합니다</div>
              <div style="font-size:12.5px; color:var(--text-secondary); margin-top:2px;">
                질문·공부인증·후기 글쓰기 및 댓글 권한은 <strong>연간 패스(8,000원/년) · 평생 패스(30,000원)</strong>에서 개방됩니다.
              </div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="commOpenPricingBtn">글쓰기 권한 열기</button>
          </div>
        `}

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
            const comments = post.comments || [];
            const isOpen = commentOpenState.has(post.id)
              ? commentOpenState.get(post.id)
              : comments.length > 0;
            const isSeedPost = String(post.id).startsWith('seed_');
            return `
              <article class="card post-card" data-post-id="${post.id}">
                <div class="post-head">
                  <div class="post-author-row">
                    <span class="post-avatar">${post.authorPhoto ? `<img src="${escapeHtml(post.authorPhoto)}" alt="프로필" />` : escapeHtml((post.author || '?').slice(0, 1))}</span>
                    <span class="post-author">${escapeHtml(post.author)}</span>
                    ${post.isAdminAuthor ? '<span class="badge badge-indigo">🛡️ 관리자</span>' : ''}
                    ${post.authorTier === 'lifetime' ? '<span class="badge badge-gold">👑 평생 회원</span>' : ''}
                    <span class="badge ${catMeta.badgeClass}">${catMeta.label}</span>
                    ${post.studyBadge ? `<span class="badge badge-emerald mono">⏱ ${escapeHtml(post.studyBadge)}</span>` : ''}
                  </div>
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="post-time">${DateUtils.formatRelativeTime(post.createdAt)}</span>
                    ${isAdmin && !post.isMine ? `<button type="button" class="btn btn-danger btn-sm" data-ban-user-uid="${escapeHtml(post.authorUid || '')}" data-ban-user-email="${escapeHtml(post.authorEmail || '')}" data-ban-user-name="${escapeHtml(post.author || '')}" style="padding:2px 8px; font-size:11.5px;">자격 박탈</button>` : ''}
                    ${(post.isMine || isAdmin) ? `<button type="button" class="btn btn-secondary btn-sm" data-del-post="${post.id}" data-is-seed="${isSeedPost ? '1' : '0'}" style="padding:2px 8px; color:var(--danger-text);">${!post.isMine && isAdmin ? '관리자 삭제' : '삭제'}</button>` : ''}
                  </div>
                </div>

                <div class="post-content">${escapeHtml(post.content)}</div>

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
                    ${comments.map((c) => `
                      <div class="comment-item">
                        <div>
                          <span class="comment-author">${escapeHtml(c.author)}</span>
                          ${c.isAdminAuthor ? '<span class="badge badge-indigo" style="margin-right:5px; font-size:10px;">🛡️ 관리자</span>' : ''}
                          ${c.authorTier === 'lifetime' ? '<span class="badge badge-gold" style="margin-right:5px; font-size:10px;">👑 평생</span>' : ''}
                          <span class="comment-text">${escapeHtml(c.text)}</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                          <span class="post-time">${DateUtils.formatRelativeTime(c.createdAt)}</span>
                          ${isAdmin && !c.isMine ? `<button type="button" class="post-act-btn" data-ban-user-uid="${escapeHtml(c.authorUid || '')}" data-ban-user-email="${escapeHtml(c.authorEmail || '')}" data-ban-user-name="${escapeHtml(c.author || '')}" style="padding:1px 6px; font-size:11px; color:var(--danger-text);" title="회원 자격 박탈">박탈</button>` : ''}
                          ${(c.isMine || isAdmin) ? `<button type="button" class="post-act-btn" data-del-comment="${c.id}" data-parent-post="${post.id}" data-is-seed="${isSeedPost ? '1' : '0'}" style="padding:1px 6px; color:var(--danger-text);" title="댓글 삭제">×</button>` : ''}
                        </div>
                      </div>
                    `).join('')}

                    ${canWrite ? `
                      <form class="comment-form" data-comment-form="${post.id}" data-is-seed="${isSeedPost ? '1' : '0'}">
                        <input type="text" class="input" placeholder="댓글을 입력하고 Enter..." maxlength="200" required style="padding:7px 10px; font-size:13px;" />
                        <button type="submit" class="btn btn-secondary btn-sm">등록</button>
                      </form>
                    ` : `
                      <div style="font-size:12px; color:var(--text-muted); display:flex; align-items:center; justify-content:space-between; gap:8px;">
                        <span>🔒 댓글 작성은 연간/평생 패스 회원에게 개방됩니다.</span>
                        <button type="button" data-comm-upgrade="1" style="color:var(--accent); font-weight:700;">패스 보기</button>
                      </div>
                    `}
                  </div>
                ` : ''}
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    // Track switcher
    container.querySelector('#communityTrackChips').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-comm-track]');
      if (!chip) return;
      viewingTrackId = chip.dataset.commTrack;
      activeCategory = 'all';
      render(container);
    });

    const commPricingBtn = container.querySelector('#commOpenPricingBtn');
    if (commPricingBtn) {
      commPricingBtn.addEventListener('click', () => window.ExamLog.App.openPricingModal());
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

    const postForm = container.querySelector('#communityPostForm');
    if (postForm) {
      postForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const textarea = container.querySelector('#communityPostInput');
        const submitBtn = container.querySelector('#communitySubmitBtn');
        const content = textarea.value.trim();
        if (!content) return;
        const attach = container.querySelector('#attachStudyBadgeChk').checked;

        if (isCloudLive && Firebase && Firebase.getCurrentUser()) {
          submitBtn.disabled = true;
          try {
            const newId = await Firebase.addCommunityPost(viewingTrackId, {
              author: state.profile.nickname || '수험생',
              authorPhoto: state.profile.avatarUrl || '',
              authorTier: Store.getTier(),
              category: composerCategory,
              content,
              studyBadge: attach ? todayBadgeText : ''
            });
            commentOpenState.set(newId, true);
            textarea.value = '';
            window.ExamLog.App.showToast('실시간 커뮤니티에 게시글이 등록되었습니다!');
          } catch (err) {
            window.ExamLog.App.showToast('Firestore 저장 실패: 보안 규칙을 확인해 주세요.');
          } finally {
            submitBtn.disabled = false;
          }
          return;
        }

        const created = Store.CommunityAPI.addPost(viewingTrackId, {
          category: composerCategory,
          content,
          studyBadge: attach ? todayBadgeText : ''
        });
        commentOpenState.set(created.id, true);
        window.ExamLog.App.showToast('게시글이 등록되었습니다.');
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

      const delPostBtn = e.target.closest('[data-del-post]');
      if (delPostBtn) {
        if (!confirm('이 글을 삭제할까요?')) return;
        const pid = delPostBtn.dataset.delPost;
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
        if (!confirm('이 댓글을 삭제할까요?')) return;
        const pid = delCmtBtn.dataset.parentPost;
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
      commentOpenState.set(postId, true);

      if (isCloudLive && !isSeed && Firebase && Firebase.getCurrentUser()) {
        try {
          await Firebase.addCommunityComment(postId, {
            author: state.profile.nickname || '수험생',
            authorPhoto: state.profile.avatarUrl || '',
            authorTier: Store.getTier(),
            text
          });
          input.value = '';
        } catch {
          window.ExamLog.App.showToast('댓글 저장에 실패했습니다.');
        }
        return;
      }

      Store.CommunityAPI.addComment(viewingTrackId, postId, text);
    });
  }

  window.ExamLog.CommunityView = {
    render
  };
})();
