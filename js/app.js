(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  let activeTab = 'timer'; // 'timer' | 'ranking' | 'planner' | 'community'
  let planEditTargetDate = null;
  let toastTimeout = null;
  let wakeLockSentinel = null;
  let lastBlackoutTapAt = 0;

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
  }

  function openSettingsModal(tab) {
    const targetTab = (typeof tab === 'string' && tab) ? tab : 'profile';
    window.ExamLog.OnboardingView.renderSettingsModal(targetTab);
    openModal('settingsModal');
  }

  function updateBlackoutDigits() {
    const overlay = document.getElementById('blackoutFocusOverlay');
    if (!overlay || !overlay.classList.contains('open')) return;
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const TimerEngine = window.ExamLog.TimerEngine;
    const state = Store.getState();
    const active = state.activeTimer;
    const subEl = document.getElementById('blackoutSubjectLabel');
    const clkEl = document.getElementById('blackoutClockLabel');
    if (!active) {
      if (subEl) subEl.textContent = '실행 중인 과목 없음';
      if (clkEl) clkEl.textContent = '00:00:00';
      return;
    }
    const sub = Store.findSubjectById(active.subjectId);
    if (subEl) subEl.textContent = sub ? `${sub.name} 집중 중` : '집중 공부 중';
    if (clkEl) clkEl.textContent = DateUtils.formatHMS(TimerEngine.getSubjectSecondsOnDate(DateUtils.todayKey(), active.subjectId));
  }

  async function requestScreenWakeLock() {
    if (!('wakeLock' in navigator) || !navigator.wakeLock) return;
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
    } catch {
      // Browser declined wake lock; blackout overlay still functions cleanly
    }
  }

  function releaseScreenWakeLock() {
    if (wakeLockSentinel) {
      wakeLockSentinel.release().catch(() => {});
      wakeLockSentinel = null;
    }
  }

  let blackoutDriftInterval = null;

  async function openBlackoutMode() {
    const state = window.ExamLog.Store.getState();
    if (!state.activeTimer) {
      showToast('먼저 공부할 과목 타이머를 켜고 화면 끄기를 눌러주세요.');
      return;
    }
    const overlay = document.getElementById('blackoutFocusOverlay');
    if (!overlay) return;
    overlay.classList.add('open');
    updateBlackoutDigits();
    await requestScreenWakeLock();

    if (window.ExamLog.TimerEngine && typeof window.ExamLog.TimerEngine.setPowerSaveMode === 'function') {
      window.ExamLog.TimerEngine.setPowerSaveMode(true);
    }

    // Subtle OLED burn-in prevention pixel drift every 45 seconds (like Yeolpumta)
    clearInterval(blackoutDriftInterval);
    const inner = overlay.querySelector('.blackout-focus-inner');
    let driftStep = 0;
    const offsets = [[0, 0], [8, -10], [-10, 8], [6, 12], [-8, -6]];
    blackoutDriftInterval = setInterval(() => {
      if (!overlay.classList.contains('open') || !inner) {
        clearInterval(blackoutDriftInterval);
        blackoutDriftInterval = null;
        return;
      }
      driftStep = (driftStep + 1) % offsets.length;
      const [dx, dy] = offsets[driftStep];
      inner.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }, 45000);

    const isNativeIos = Boolean(window.ExamLog.Native && window.ExamLog.Native.isNative() && window.ExamLog.Native.getPlatform() === 'ios');
    showToast(isNativeIos
      ? '🌙 절전 집중 모드 ON — 밝기 최소화 & 자동 잠금 방지 중 (다른 앱 이동 시 시간 차단)'
      : '절전 집중 모드 ON — 전원 버튼 대신 이 상태로 두면 시간이 계속 기록됩니다.');
  }

  function closeBlackoutMode() {
    const overlay = document.getElementById('blackoutFocusOverlay');
    if (overlay) {
      overlay.classList.remove('open');
      const inner = overlay.querySelector('.blackout-focus-inner');
      if (inner) inner.style.transform = '';
    }
    clearInterval(blackoutDriftInterval);
    blackoutDriftInterval = null;
    if (window.ExamLog.TimerEngine && typeof window.ExamLog.TimerEngine.setPowerSaveMode === 'function') {
      window.ExamLog.TimerEngine.setPowerSaveMode(false);
    }
    releaseScreenWakeLock();
  }

  function renderSubjectHierarchyModal(subjectId) {
    const Store = window.ExamLog.Store;
    const { escapeHtml } = window.ExamLog.DateUtils;
    const body = document.getElementById('subjectHierarchyBody');
    const titleEl = document.getElementById('subjectHierarchyTitle');
    if (!body) return;

    const sub = Store.findSubjectById(subjectId);
    const subName = sub ? sub.name : '과목';
    const items = Store.getSubjectHierarchy(subjectId);
    const maxSub = Store.MAX_SUB_SUBJECTS;
    const maxChap = Store.MAX_SUB_CHAPTERS;

    titleEl.textContent = `${subName} — 세부과목 · 소목차 관리`;

    body.innerHTML = `
      <div class="guard-notice-box" style="margin-bottom:0;">
        <strong>유료 패스 전용 계층 학습 관리</strong><br />
        과목 하나당 <strong>세부과목 최대 ${maxSub}개</strong>(예: 중급회계 · 고급회계 · 원가회계), 각 세부과목당 <strong>소목차 최대 ${maxChap}개</strong>(예: 재고자산, 유형자산, 리스회계 등)를 등록하고 완료 진도를 체크할 수 있습니다.
      </div>

      <form id="addSubSubjectForm" style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        <input
          type="text"
          class="input"
          id="newSubSubjectInput"
          placeholder="세부과목 입력 (예: 중급회계, 고급회계, 세법총론)"
          maxlength="28"
          style="flex:1; min-width:200px;"
          ${items.length >= maxSub ? 'disabled' : 'required'}
        />
        <button type="submit" class="btn btn-primary" ${items.length >= maxSub ? 'disabled' : ''}>
          + 세부과목 추가 (${items.length}/${maxSub})
        </button>
      </form>

      ${items.length === 0 ? `
        <div class="empty-state" style="padding:26px 14px; border:1px dashed var(--border-strong); border-radius:var(--radius-md);">
          <strong>아직 등록된 세부과목이 없습니다</strong>
          위 입력창에 세부과목(최대 ${maxSub}개)을 추가한 뒤, 각 세부과목 아래에 소목차(최대 ${maxChap}개)를 구성해 보세요.
        </div>
      ` : `
        <div class="hierarchy-list" id="hierarchyList">
          ${items.map((ss, idx) => {
            const chaps = Array.isArray(ss.chapters) ? ss.chapters : [];
            const doneCount = chaps.filter((c) => c.done).length;
            return `
              <div class="hierarchy-card" data-ssub-id="${ss.id}">
                <div class="hierarchy-card-head">
                  <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                    <span class="badge badge-indigo mono">세부 ${idx + 1}</span>
                    <strong style="font-size:14.5px; color:var(--text-primary);">${escapeHtml(ss.name)}</strong>
                    <span class="badge badge-slate mono">소목차 ${doneCount}/${chaps.length} 완료</span>
                  </div>
                  <div style="display:flex; gap:5px;">
                    <button type="button" class="btn btn-secondary btn-sm" data-rename-ssub="${ss.id}">이름 수정</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-ssub="${ss.id}">삭제</button>
                  </div>
                </div>

                <div class="hierarchy-chapters">
                  ${chaps.length === 0 ? '<div style="font-size:12px; color:var(--text-muted); padding:4px 2px;">등록된 소목차가 없습니다. 아래에서 추가해 보세요 (최대 5개).</div>' : chaps.map((ch, cIdx) => `
                    <div class="hierarchy-chapter-row ${ch.done ? 'is-done' : ''}">
                      <label class="hierarchy-chapter-check">
                        <input type="checkbox" data-toggle-chap="${ch.id}" data-parent-ssub="${ss.id}" ${ch.done ? 'checked' : ''} />
                        <span class="mono" style="font-size:11.5px; color:var(--text-muted);">${cIdx + 1}.</span>
                        <span class="hierarchy-chapter-name">${escapeHtml(ch.name)}</span>
                      </label>
                      <button type="button" class="btn btn-secondary btn-sm" data-del-chap="${ch.id}" data-parent-ssub="${ss.id}" style="padding:1px 7px; color:var(--danger-text);">×</button>
                    </div>
                  `).join('')}
                </div>

                <form class="hierarchy-chap-form" data-add-chap-form="${ss.id}">
                  <input
                    type="text"
                    class="input"
                    placeholder="소목차 입력 (예: 1장 재고자산, 2장 유형자산...)"
                    maxlength="36"
                    style="padding:7px 10px; font-size:12.5px;"
                    ${chaps.length >= maxChap ? 'disabled' : 'required'}
                  />
                  <button type="submit" class="btn btn-secondary btn-sm" ${chaps.length >= maxChap ? 'disabled' : ''}>
                    + 소목차 (${chaps.length}/${maxChap})
                  </button>
                </form>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;

    body.querySelector('#addSubSubjectForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = body.querySelector('#newSubSubjectInput');
      const res = Store.addSubSubject(subjectId, input.value);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      renderSubjectHierarchyModal(subjectId);
      showToast(`'${res.item.name}' 세부과목을 추가했습니다.`);
    });

    const listEl = body.querySelector('#hierarchyList');
    if (listEl) {
      listEl.addEventListener('click', (e) => {
        const renameBtn = e.target.closest('[data-rename-ssub]');
        if (renameBtn) {
          const id = renameBtn.dataset.renameSsub;
          const target = items.find((s) => s.id === id);
          const next = prompt('세부과목 이름을 수정하세요:', target ? target.name : '');
          if (next && next.trim()) {
            Store.renameSubSubject(subjectId, id, next);
            renderSubjectHierarchyModal(subjectId);
            showToast('세부과목 이름을 수정했습니다.');
          }
          return;
        }

        const delSubBtn = e.target.closest('[data-del-ssub]');
        if (delSubBtn) {
          if (!confirm('이 세부과목과 하위 소목차를 모두 삭제할까요?')) return;
          Store.deleteSubSubject(subjectId, delSubBtn.dataset.delSsub);
          renderSubjectHierarchyModal(subjectId);
          showToast('세부과목을 삭제했습니다.');
          return;
        }

        const delChapBtn = e.target.closest('[data-del-chap]');
        if (delChapBtn) {
          Store.deleteSubChapter(subjectId, delChapBtn.dataset.parentSsub, delChapBtn.dataset.delChap);
          renderSubjectHierarchyModal(subjectId);
        }
      });

      listEl.addEventListener('change', (e) => {
        const chk = e.target.closest('[data-toggle-chap]');
        if (!chk) return;
        Store.toggleSubChapter(subjectId, chk.dataset.parentSsub, chk.dataset.toggleChap);
        renderSubjectHierarchyModal(subjectId);
      });

      listEl.addEventListener('submit', (e) => {
        const form = e.target.closest('[data-add-chap-form]');
        if (!form) return;
        e.preventDefault();
        const input = form.querySelector('input');
        const res = Store.addSubChapter(subjectId, form.dataset.addChapForm, input.value);
        if (!res.ok) {
          showToast(res.error);
          return;
        }
        renderSubjectHierarchyModal(subjectId);
        showToast('소목차를 추가했습니다.');
      });
    }
  }

  function openSubjectHierarchyModal(subjectId) {
    const Store = window.ExamLog.Store;
    if (!Store.isPro()) {
      openPricingModal();
      showToast('과목별 세부과목(3개)·소목차(5개) 설정은 유료 패스 전용입니다.');
      return;
    }
    renderSubjectHierarchyModal(subjectId);
    openModal('subjectHierarchyModal');
  }

  function renderLegalModal(tab) {
    const active = tab === 'terms' ? 'terms' : (tab === 'refund' ? 'refund' : 'privacy');
    const body = document.getElementById('legalModalBody');
    const titleEl = document.getElementById('legalModalTitle');
    if (!body) return;

    titleEl.textContent = active === 'terms'
      ? '서비스 이용약관'
      : (active === 'refund' ? '결제 및 환불 정책' : '개인정보 처리방침');

    body.innerHTML = `
      <div class="seg-control" id="legalTabControl" style="align-self:flex-start;">
        <button type="button" class="seg-btn ${active === 'terms' ? 'active' : ''}" data-legal-tab="terms">서비스 이용약관</button>
        <button type="button" class="seg-btn ${active === 'refund' ? 'active' : ''}" data-legal-tab="refund">결제·환불 정책</button>
        <button type="button" class="seg-btn ${active === 'privacy' ? 'active' : ''}" data-legal-tab="privacy">개인정보 처리방침</button>
      </div>

      ${active === 'terms' ? `
        <div class="legal-doc-body">
          <h3>제1조 (목적)</h3>
          <p>본 약관은 「나의 GOD生」(이하 "서비스")이 제공하는 공부시간 누적 타이머, 플래너, 주간 랭킹 및 커뮤니티 서비스의 이용 조건과 이용자·운영자 간 권리·의무를 규정합니다.</p>

          <h3>제2조 (회원가입 및 계정 관리)</h3>
          <p>이용자는 Google 또는 카카오 공식 소셜 로그인을 통해 가입할 수 있으며, 본 약관과 개인정보 처리방침에 동의한 시점부터 서비스를 이용할 수 있습니다. 서비스는 회원의 소셜 계정 비밀번호를 절대 수집하거나 저장하지 않습니다.</p>

          <h3>제3조 (커뮤니티 운영 원칙)</h3>
          <ul>
            <li>커뮤니티는 서로의 학습을 응원하고 수험 정보를 나누는 공간입니다.</li>
            <li>댓글이 <strong>3개 이상</strong> 달린 게시글·댓글은 답변·토론 보호를 위해 작성자 포함 일반 회원이 삭제할 수 없으며, <strong>관리자만 삭제</strong>할 수 있습니다.</li>
            <li>욕설·비방·정치적 선동·도배·음란물·광고 스팸·타인 권리 침해 게시물은 비공개 대기 후 삭제되거나 회원 자격이 제한될 수 있습니다.</li>
          </ul>

          <h3>제4조 (유료 서비스 결제 및 환불)</h3>
          <ul>
            <li>유료 패스(연간 패스·평생 패스)는 글로벌 결제 플랫폼 Creem(크림)을 통해 결제되며, 결제 완료 즉시 유료 기능이 계정에 적용됩니다.</li>
            <li><strong>결제일로부터 7일 이내 환불:</strong> 회원은 「전자상거래 등에서의 소비자보호에 관한 법률」에 따라 결제일로부터 <strong>7일 이내</strong>에 환불(청약철회)을 요청할 수 있으며, 요청 확인 시 결제 금액 전액을 환불합니다.</li>
            <li><strong>7일 경과 후 환불 제한:</strong> 결제일로부터 7일이 경과한 경우에는 즉시 개방되는 디지털 유료 서비스의 특성상 단순 변심에 의한 환불이 제한됩니다. 다만 서비스의 중대한 장애·오류 등 운영자 귀책사유가 있거나 관련 법령상 환불 사유에 해당하는 경우에는 예외적으로 환불을 진행합니다.</li>
            <li><strong>환불 신청 및 처리:</strong> 결제 계정 이메일과 주문 정보를 기재해 <strong>toentersogong0124@gmail.com</strong> 으로 요청하시면 확인 후 영업일 기준 3~5일 이내에 원 결제수단(Creem)으로 환불되며, 환불 완료 시 유료 패스 권한은 무료 플랜으로 전환됩니다.</li>
          </ul>

          <h3>제5조 (서비스 변경 및 면책)</h3>
          <p>운영자는 더 나은 학습 경험을 위해 기능을 개선·변경할 수 있으며, 안정적인 학습 기록 보관과 서비스 운영을 위해 지속적으로 관리합니다.</p>

          <h3>제6조 (문의처)</h3>
          <p>서비스 이용 관련 문의·오류 제보·건의사항은 언제든 <strong>toentersogong0124@gmail.com</strong> 으로 메일 보내주세요.</p>
        </div>
      ` : (active === 'refund' ? `
        <div class="legal-doc-body">
          <div class="guard-notice-box" style="margin-bottom:4px;">
            <strong>💳 핵심 환불 약정 — 결제일로부터 7일 이내 전액 환불</strong><br />
            「나의 GOD生」 유료 패스(연간 패스·평생 패스)는 <strong>결제일로부터 7일 이내</strong> 환불 요청 시 결제 금액 전액을 환불해 드립니다.
          </div>

          <h3>1. 적용 대상</h3>
          <ul>
            <li><strong>연간 패스 (8,000원 / 년)</strong> 및 <strong>평생 패스 (30,000원 / 1회)</strong></li>
            <li>글로벌 결제 플랫폼 Creem(크림)을 통해 정상 결제된 모든 유료 패스 주문에 동일하게 적용됩니다.</li>
          </ul>

          <h3>2. 환불 가능 기간 (결제일로부터 7일 이내)</h3>
          <ul>
            <li>결제 완료일을 기준으로 <strong>7일 이내</strong>에 환불을 신청하시면 별도 위약금 없이 <strong>전액 환불</strong>해 드립니다.</li>
            <li>본 정책은 국내 「전자상거래 등에서의 소비자보호에 관한 법률」 제17조의 청약철회 기준(7일)을 준수합니다.</li>
          </ul>

          <h3>3. 결제일로부터 7일 경과 후 환불 기준</h3>
          <ul>
            <li>결제일로부터 <strong>7일이 경과한 이후</strong>에는 결제 즉시 전체 기능이 개방되는 디지털 서비스 특성상 단순 변심에 의한 환불이 제한됩니다.</li>
            <li>단, 중복 결제·결제 오류·서비스의 중대한 장애 등 운영자 귀책사유가 있거나 관련 법령에 따라 환불이 필요한 경우에는 7일 경과 후에도 사실 확인 후 환불을 지원합니다.</li>
          </ul>

          <h3>4. 환불 신청 방법 및 처리 절차</h3>
          <ul>
            <li><strong>신청 접수:</strong> <strong>toentersogong0124@gmail.com</strong> 으로 아래 정보를 보내주세요.<br />
              ① 가입/결제 계정 이메일 &nbsp;② 결제 상품(연간/평생 패스) 및 결제일(또는 Creem 주문번호) &nbsp;③ 환불 요청 사유(선택)</li>
            <li><strong>처리 기간:</strong> 접수 확인 후 <strong>영업일 기준 3~5일 이내</strong>에 결제 시 사용한 원 결제수단(Creem)을 통해 환불 처리됩니다. (카드사·결제사 사정에 따라 실제 승인 취소 반영까지 추가 영업일이 소요될 수 있습니다.)</li>
            <li><strong>권한 변경:</strong> 환불 처리가 완료되면 해당 계정의 유료 패스 권한은 자동으로 무료 플랜으로 전환됩니다.</li>
          </ul>
        </div>
      ` : `
        <div class="legal-doc-body">
          <div class="guard-notice-box" style="margin-bottom:4px;">
            <strong>🔒 핵심 약속 — 개인정보 무단 열람·남용 절대 금지</strong><br />
            「나의 GOD生」 운영자는 법령상 의무나 커뮤니티 신고·운영 정책 위반 처리 등 꼭 필요한 경우를 제외하고, <strong>회원의 개인정보 및 개인 공부 기록을 함부로 열람·수집·이용하거나 제3자에게 제공하지 않습니다.</strong>
          </div>

          <h3>1. 수집하는 최소한의 개인정보 항목</h3>
          <ul>
            <li><strong>소셜 로그인 시</strong>: Google / 카카오 공식 OAuth 인증을 통해 전달되는 식별자(UID), 이메일 주소(동의 시), 기본 표시 이름·프로필 사진 (비밀번호는 일절 수집·저장하지 않음)</li>
            <li><strong>서비스 이용 과정</strong>: 사용자가 직접 설정한 닉네임·프로필 사진·트랙, 커뮤니티에 직접 공개 작성한 게시글·댓글, 주간 랭킹 표시용 과목별 공부시간</li>
            <li><strong>개인 플래너·일일 공부 기록</strong>: 기본적으로 사용자 본인의 브라우저(localStorage)에 저장되어 외부에서 임의로 열람할 수 없습니다.</li>
          </ul>

          <h3>2. 개인정보의 이용 목적</h3>
          <ul>
            <li>회원 식별, 로그인 유지, 닉네임·프로필 표시</li>
            <li>과목별 주간 Top 10 랭킹 집계 및 트랙별 커뮤니티 운영</li>
            <li>부정 이용 방지 및 커뮤니티 안전 관리(신고·스팸 차단)</li>
          </ul>

          <h3>3. 제3자 제공 금지 및 보관 기간</h3>
          <p>운영자는 법령에 근거가 있는 경우를 제외하고 회원의 개인정보를 외부 제3자에게 판매하거나 제공하지 않습니다. 회원이 탈퇴 또는 데이터 삭제를 요청하면 지체 없이 파기합니다.</p>

          <h3>4. 개인정보 보호 및 삭제 요청 문의</h3>
          <p>개인정보 열람·정정·삭제 및 회원 탈퇴 요청은 <strong>toentersogong0124@gmail.com</strong> 으로 메일 보내주시면 신속히 처리해 드립니다.</p>
        </div>
      `)}
    `;

    body.querySelector('#legalTabControl').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-legal-tab]');
      if (btn) renderLegalModal(btn.dataset.legalTab);
    });
  }

  function openLegalModal(tab) {
    renderLegalModal(tab);
    openModal('legalModal');
  }

  let paymentReturnHandled = false;

  async function startCreemCheckout(tier, triggerBtn) {
    const Store = window.ExamLog.Store;
    const Firebase = window.ExamLog.Firebase;
    const state = Store.getState();
    const fbUser = Firebase && Firebase.getCurrentUser ? Firebase.getCurrentUser() : null;
    const uid = (fbUser && fbUser.uid) || (state.auth && state.auth.uid) || '';
    const email = (fbUser && fbUser.email) || (state.auth && state.auth.email) || '';
    const name = (state.profile && state.profile.nickname) || (state.auth && state.auth.name) || '';

    if (!uid) {
      showToast('결제를 진행하려면 먼저 Google 또는 카카오 계정으로 로그인해 주세요.');
      return;
    }

    const originalText = triggerBtn ? triggerBtn.textContent : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = 'Creem 결제창으로 이동 중...';
    }

    try {
      const Native = window.ExamLog.Native;
      const checkoutApi = (Native && typeof Native.apiUrl === 'function') ? Native.apiUrl('/api/creem-checkout') : '/api/creem-checkout';
      const res = await fetch(checkoutApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, uid, email, name })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.checkoutUrl) {
        throw new Error(data.error || `결제 세션 생성에 실패했습니다 (${res.status}).`);
      }
      if (Native && Native.isNative()) {
        Native.openExternalUrl(data.checkoutUrl);
      } else {
        window.location.href = data.checkoutUrl;
      }
    } catch (err) {
      showToast(err.message || 'Creem 결제창을 열지 못했습니다.');
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = originalText;
      }
    }
  }

  async function checkPaymentReturn() {
    if (paymentReturnHandled) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment') !== 'success') return;

    const checkoutId = params.get('checkout_id') || '';
    const Store = window.ExamLog.Store;
    const Firebase = window.ExamLog.Firebase;
    const state = Store.getState();
    const fbUser = Firebase && Firebase.getCurrentUser ? Firebase.getCurrentUser() : null;
    const uid = (fbUser && fbUser.uid) || (state.auth && state.auth.uid) || '';
    const email = (fbUser && fbUser.email) || (state.auth && state.auth.email) || '';

    if (!uid) return; // Wait until Firebase auth restores user
    paymentReturnHandled = true;

    const cleanUrl = () => {
      try {
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch {}
    };

    if (!checkoutId) {
      cleanUrl();
      showToast('결제가 접수되었습니다. 잠시 후 유료 패스가 자동 반영됩니다.');
      return;
    }

    showToast('Creem 결제 완료 내역을 확인하는 중...');
    try {
      const Native = window.ExamLog.Native;
      const verifyApi = (Native && typeof Native.apiUrl === 'function') ? Native.apiUrl('/api/creem-verify') : '/api/creem-verify';
      const res = await fetch(verifyApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkoutId, uid, email })
      });
      const data = await res.json().catch(() => ({}));
      cleanUrl();
      if (res.ok && data.ok && data.verified) {
        Store.setMembershipTier(data.tier === 'lifetime' ? 'lifetime' : 'annual');
        showToast(
          data.tier === 'lifetime'
            ? '🎉 👑 평생 패스 결제가 완료되었습니다! 모든 기능이 즉시 개방되었습니다.'
            : '🎉 연간 패스 결제가 완료되었습니다! 모든 기능이 즉시 개방되었습니다.'
        );
      } else {
        showToast('결제 확인 중입니다. 완료 시 자동으로 유료 패스가 적용됩니다.');
      }
    } catch {
      cleanUrl();
      showToast('결제 확인 중 일시적 오류가 발생했습니다. 잠시 후 새로고침해 주세요.');
    }
  }

  function renderPricingModal() {
    const body = document.getElementById('pricingModalBody');
    const Store = window.ExamLog.Store;
    const tier = Store.getTier();
    const isAdmin = Store.isAdmin();

    body.innerHTML = `
      ${isAdmin ? `
        <div class="guard-notice-box" style="margin-bottom:2px; border-color:var(--accent-border); background:var(--accent-soft); color:var(--text-primary);">
          <strong>🛡️ 최고 관리자 계정 자동 개방 중</strong><br />
          관리자 계정은 결제 없이 <strong>커뮤니티 글·댓글 작성·삭제, 회원 관리, 무제한 커스텀 트랙, 다크모드, 전체 통계</strong> 등 모든 기능을 무료로 바로 사용할 수 있습니다.
        </div>
      ` : ''}
      <div class="pricing-grid">
        <div class="pricing-card ${tier === 'free' ? 'is-current' : ''}">
          <div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <strong>무료 (Free)</strong>
              ${tier === 'free' ? '<span class="badge badge-emerald">이용 중</span>' : ''}
            </div>
            <div class="pricing-price mono">0원</div>
            <p style="font-size:12px; color:var(--text-secondary); margin-top:6px;">
              타이머 무제한 · 커뮤니티 글·댓글 전면 무료 · 기본 트랙 자유 변경 · 기본 테마 2종 · 커스텀 1개 · 7일 통계
            </p>
          </div>
          <button type="button" class="btn btn-secondary" disabled>
            ${tier === 'free' ? '현재 기본 플랜' : '기본 제공 포함'}
          </button>
        </div>

        <div class="pricing-card featured ${tier === 'annual' ? 'is-current' : ''}">
          <div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <strong style="color:var(--accent);">연간 패스</strong>
              ${tier === 'annual' ? '<span class="badge badge-emerald">이용 중</span>' : '<span class="badge badge-indigo">추천</span>'}
            </div>
            <div class="pricing-price mono">8,000원 <span>/ 년</span></div>
            <p style="font-size:12px; color:var(--text-secondary); margin-top:6px;">
              광고 전면 제거 · <strong>AI 공부계획 실시간 평가</strong> · <strong>과목별 세부과목 3개 &amp; 소목차 5개</strong> · 커스텀 트랙 무제한 · 다크모드/뱃지 · 월간/연간 통계 · CSV 리포트
            </p>
          </div>
          <button type="button" class="btn btn-primary" data-creem-buy="annual" ${tier === 'annual' || tier === 'lifetime' ? 'disabled' : ''}>
            ${tier === 'annual' ? '현재 이용 중' : (tier === 'lifetime' ? '평생 패스 포함' : 'Creem으로 연간 패스 결제')}
          </button>
        </div>

        <div class="pricing-card ${tier === 'lifetime' ? 'is-current' : ''}">
          <div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <strong>평생 패스</strong>
              ${tier === 'lifetime' ? '<span class="badge badge-emerald">이용 중</span>' : '<span class="badge badge-gold">👑 영구 소장</span>'}
            </div>
            <div class="pricing-price mono">30,000원 <span>/ 1회</span></div>
            <p style="font-size:12px; color:var(--text-secondary); margin-top:6px;">
              유료 전체 기능 영구 소장 + <strong>👑 평생 회원 전용 배지</strong>
            </p>
          </div>
          <button type="button" class="btn ${tier === 'lifetime' ? 'btn-secondary' : 'btn-primary'}" data-creem-buy="lifetime" ${tier === 'lifetime' ? 'disabled' : ''}>
            ${tier === 'lifetime' ? '현재 영구 소장 중' : 'Creem으로 평생 패스 결제'}
          </button>
        </div>
      </div>

      <div style="overflow-x:auto; border:1px solid var(--border); border-radius:var(--radius-md);">
        <table class="pricing-table">
          <thead>
            <tr>
              <th>구분</th>
              <th>무료 유저 (유입·활성화용)</th>
              <th>유료 유저 (연간 8,000원 / 평생 30,000원)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>핵심 기능</td>
              <td>· 공부 기록·타이머 무제한<br />· <strong>커뮤니티 글·댓글 작성 전면 무료</strong><br />· 기본 커리큘럼(트랙) 이용 · 월(7칸)/주(5칸)/일 플래너</td>
              <td>무료 기능 전체 포함 +<br />· <strong>앱 내 광고 전면 제거</strong> (가장 기본)<br />· <strong>미완료 계획 자동 이월 (일간·월간)</strong></td>
            </tr>
            <tr>
              <td>커스터마이징 · 세부 목차</td>
              <td>· 기본 테마 2종<br />· 커스텀 트랙(나만의 커리큘럼) 1개 생성 (수정·삭제 자유)<br />· 기본 과목 단위 타이머</td>
              <td>· <strong>과목별 세부과목 최대 3개 &amp; 소목차 최대 5개 계층 설정</strong><br />&nbsp;&nbsp;<span style="font-size:11.5px; color:var(--text-muted);">(예: 회계학 → 중급회계·고급회계·원가회계 → 단원별 소목차 5개 진도 체크)</span><br />· <strong>커스텀 트랙 무제한 생성</strong><br />· 프리미엄 테마 / 다크모드 / 닉네임 꾸미기 뱃지</td>
            </tr>
            <tr>
              <td>통계·AI 분석</td>
              <td>· 오늘 / 최근 7일 공부 통계만 열람</td>
              <td>· <strong>AI 공부계획 실시간 평가 &amp; 추천 계획 바로 추가 (일간/주간)</strong><br />· <strong>월간·연간 전체 누적 통계 &amp; 과목별 집중도 분석</strong><br />· 공부 기록 CSV 리포트 내보내기</td>
            </tr>
            <tr>
              <td>소셜·편의</td>
              <td>· 기본 스터디 그룹 1개 참여</td>
              <td>· <strong>비공개 / 소수 정예 스터디 방 생성</strong><br />· 실시간 알림 / D-Day 위젯 커스텀</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div style="margin-top:4px; padding:12px 14px; border-radius:var(--radius-md); background:var(--bg-base); border:1px solid var(--border); font-size:12.5px; line-height:1.6; color:var(--text-secondary);">
        <div style="font-weight:800; color:var(--text-primary); margin-bottom:4px;">💳 결제 및 환불 약정 안내</div>
        <ul style="padding-left:18px; margin:0; display:flex; flex-direction:column; gap:3px;">
          <li><strong>결제일로부터 7일 이내</strong> 환불 요청 시 결제 금액 전액을 환불해 드립니다. (신청: <a href="mailto:toentersogong0124@gmail.com" style="color:var(--accent); font-weight:700;">toentersogong0124@gmail.com</a> · 확인 후 영업일 3~5일 이내 원 결제수단 환불)</li>
          <li>결제일로부터 <strong>7일이 경과한 이후</strong>에는 즉시 개방되는 디지털 유료 서비스 특성상 단순 변심 환불이 제한됩니다. (운영자 귀책 또는 법령상 사유 제외)</li>
          <li>결제 진행 시 <button type="button" data-open-legal="terms" style="color:var(--accent); font-weight:700; text-decoration:underline; padding:0; background:none; border:none; cursor:pointer; font:inherit;">서비스 이용약관</button> 및 <button type="button" data-open-legal="refund" style="color:var(--accent); font-weight:700; text-decoration:underline; padding:0; background:none; border:none; cursor:pointer; font:inherit;">결제·환불 정책</button>에 동의한 것으로 간주됩니다.</li>
        </ul>
      </div>
    `;

    body.querySelectorAll('[data-creem-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTier = btn.dataset.creemBuy;
        startCreemCheckout(targetTier, btn);
      });
    });

    body.querySelectorAll('[data-open-legal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openLegalModal(btn.dataset.openLegal);
      });
    });
  }

  function openPricingModal() {
    renderPricingModal();
    openModal('pricingModal');
  }

  function renderDdayModal() {
    const body = document.getElementById('ddayModalBody');
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    const { escapeHtml } = DateUtils;
    const state = Store.getState();
    const ddays = state.ddays || [];

    body.innerHTML = `
      <div class="dday-list" id="ddayModalList">
        ${ddays.length === 0 ? '<div class="empty-state" style="padding:18px;">등록된 D-Day가 없습니다. 아래에서 목표 시험일을 추가해 보세요.</div>' : ddays.map((d) => {
          const info = DateUtils.getDdayInfo(d.targetDate);
          const isActive = d.id === state.activeDdayId;
          return `
            <div class="dday-item-row ${isActive ? 'active' : ''}" data-select-dday="${d.id}">
              <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                <span class="dday-header-badge mono ${info.urgent ? 'urgent' : ''}">${info.badge}</span>
                <div style="min-width:0;">
                  <div style="font-size:13.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(d.title)}</div>
                  <div class="mono" style="font-size:11.5px; color:var(--text-muted);">${info.formatted}</div>
                </div>
              </div>
              <button type="button" class="btn btn-danger btn-sm" data-del-dday="${d.id}" style="padding:3px 8px;">×</button>
            </div>
          `;
        }).join('')}
      </div>

      <form id="addDdayForm" style="display:flex; flex-direction:column; gap:10px; border-top:1px solid var(--border); padding-top:14px;">
        <div class="field-label">새 시험 D-Day 추가</div>
        <input type="text" class="input" id="newDdayTitleInput" placeholder="예: 1차 시험일, 전기기술사 필기, 편입 본고사" maxlength="40" required />
        <div style="display:grid; grid-template-columns:1fr auto; gap:8px;">
          <input type="date" class="input" id="newDdayDateInput" value="${DateUtils.addDays(DateUtils.todayKey(), 60)}" required />
          <button type="submit" class="btn btn-primary">추가 &amp; 대표 설정</button>
        </div>
      </form>
    `;

    body.querySelector('#ddayModalList').addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-del-dday]');
      if (delBtn) {
        e.stopPropagation();
        Store.deleteDday(delBtn.dataset.delDday);
        renderDdayModal();
        showToast('D-Day를 삭제했습니다.');
        return;
      }
      const row = e.target.closest('[data-select-dday]');
      if (row) {
        Store.selectDday(row.dataset.selectDday);
        renderDdayModal();
        showToast('대표 D-Day를 변경했습니다.');
      }
    });

    body.querySelector('#addDdayForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const titleInput = body.querySelector('#newDdayTitleInput');
      const dateInput = body.querySelector('#newDdayDateInput');
      if (!titleInput.value.trim() || !dateInput.value) return;
      Store.addDday(titleInput.value, dateInput.value);
      titleInput.value = '';
      renderDdayModal();
      showToast('새 시험 D-Day가 등록되었습니다.');
    });
  }

  function openDdayModal() {
    renderDdayModal();
    openModal('ddayModal');
  }

  function openCustomTrackModal(editTrackId) {
    const Store = window.ExamLog.Store;
    const existing = editTrackId
      ? Store.getCustomTracks().find((t) => t.id === editTrackId)
      : null;

    const titleEl = document.getElementById('customTrackModalTitle');
    const helperEl = document.getElementById('ctHelperNotice');
    const editIdEl = document.getElementById('ctEditIdInput');
    const nameEl = document.getElementById('ctNameInput');
    const subsEl = document.getElementById('ctSubjectsInput');
    const stagesEl = document.getElementById('ctStagesInput');
    const descEl = document.getElementById('ctDescInput');
    const delBtn = document.getElementById('ctDeleteBtn');
    const submitBtn = document.getElementById('ctSubmitBtn');

    if (existing) {
      const stageList = Array.isArray(existing.stages) ? existing.stages : [];
      const firstBucket = existing.hasStages && stageList[0] ? stageList[0].id : 'all';
      const subNames = ((existing.subjects && existing.subjects[firstBucket]) || []).map((s) => s.name);

      titleEl.textContent = '내 커리큘럼 수정 · 변경';
      helperEl.innerHTML = Store.isPro()
        ? '커리큘럼 이름, 과목 목록, 세부 분류를 자유롭게 수정하거나 삭제할 수 있습니다.'
        : '무료 회원은 나만의 커리큘럼을 <strong>1개</strong> 운영할 수 있으며, 잘못 만들었거나 바꾸고 싶을 때 여기서 <strong>이름·과목·분류를 언제든 무료로 수정하거나 삭제</strong>할 수 있습니다.';
      editIdEl.value = existing.id;
      nameEl.value = existing.name || '';
      subsEl.value = subNames.join(', ');
      stagesEl.value = stageList.map((st) => st.label).join(', ');
      descEl.value = existing.description || '';
      delBtn.style.display = 'inline-flex';
      submitBtn.textContent = '변경 사항 저장';
    } else {
      titleEl.textContent = '나만의 커리큘럼 만들기';
      helperEl.textContent = '기본 제공 트랙 외에 내가 준비하는 시험·자격증·프로젝트 커리큘럼을 직접 만들어 타이머·플래너·랭킹·커뮤니티를 바로 사용할 수 있습니다.';
      editIdEl.value = '';
      nameEl.value = '';
      subsEl.value = '';
      stagesEl.value = '';
      descEl.value = '';
      delBtn.style.display = 'none';
      submitBtn.textContent = '커리큘럼 생성 & 시작';
    }

    openModal('customTrackModal');
    setTimeout(() => nameEl.focus(), 40);
  }

  let ttSelectedColor = 'crimson';
  let ttSelectedDays = new Set([0]);
  let ttColorManuallyPicked = false;

  function populateTimeSelects() {
    const startSel = document.getElementById('ttStartSelect');
    const endSel = document.getElementById('ttEndSelect');
    if (!startSel || !endSel || startSel.options.length > 0) return;

    for (let m = 0; m < 24 * 60; m += 30) {
      const label = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      startSel.add(new Option(label, String(m)));
    }
    for (let m = 30; m <= 24 * 60; m += 30) {
      const label = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      endSel.add(new Option(label, String(m)));
    }
  }

  function syncTimetableModalChips() {
    const subIdInput = document.getElementById('ttSubjectIdInput');
    const activeSubId = (subIdInput && subIdInput.value) || '';
    document.querySelectorAll('#ttSubjectChips [data-tt-sub-id]').forEach((btn) => {
      btn.classList.toggle('active', Boolean(activeSubId) && btn.dataset.ttSubId === activeSubId);
    });
    document.querySelectorAll('#ttDayChips [data-tt-day]').forEach((btn) => {
      btn.classList.toggle('active', ttSelectedDays.has(Number(btn.dataset.ttDay)));
    });
    document.querySelectorAll('#ttColorPicker [data-tt-color]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ttColor === ttSelectedColor);
    });
  }

  function openTimetableModal({ scope, targetKey, dayIndex = 0, startMin = 9 * 60, endMin = 10 * 60, block = null }) {
    populateTimeSelects();
    const Store = window.ExamLog.Store;
    const { escapeHtml } = window.ExamLog.DateUtils;
    const state = Store.getState();
    const isEdit = Boolean(block);

    document.getElementById('timetableModalTitle').textContent = isEdit
      ? (scope === 'weekly' ? '주간 시간표 블록 수정' : '일간 시간표 블록 수정')
      : (scope === 'weekly' ? '주간 24시간 시간표 블록 추가' : '일간 24시간 시간표 블록 추가');

    document.getElementById('ttScopeInput').value = scope;
    document.getElementById('ttTargetKeyInput').value = targetKey;
    document.getElementById('ttBlockIdInput').value = isEdit ? block.id : '';
    document.getElementById('ttTitleInput').value = isEdit ? block.title : '';
    document.getElementById('ttMemoInput').value = isEdit ? (block.memo || '') : '';
    document.getElementById('ttStartSelect').value = String(isEdit ? block.startMin : startMin);
    document.getElementById('ttEndSelect').value = String(isEdit ? block.endMin : Math.max(startMin + 30, endMin));

    const subChipsGroup = document.getElementById('ttSubjectChipsGroup');
    const subChipsEl = document.getElementById('ttSubjectChips');
    const stageSubs = Store.getSubjects(state.profile.trackId, state.profile.activeExamStage);
    const allTrackSubs = Store.getAllSubjectsForTrack(state.profile.trackId);
    const seenChipIds = new Set();
    const mergedTrackSubs = [];
    [...stageSubs, ...allTrackSubs].forEach((sub) => {
      if (sub && !seenChipIds.has(sub.id)) {
        seenChipIds.add(sub.id);
        mergedTrackSubs.push(sub);
      }
    });
    const chipSubjects = (mergedTrackSubs.length > 0 && mergedTrackSubs.length <= 12)
      ? mergedTrackSubs
      : (stageSubs.length > 0 ? stageSubs : mergedTrackSubs);
    if (subChipsGroup && subChipsEl) {
      if (chipSubjects.length > 0) {
        subChipsGroup.style.display = 'flex';
        subChipsEl.innerHTML = chipSubjects.map((sub) => {
          const colorKey = Store.getSubjectColorKey(sub);
          const hex = (Store.TIMETABLE_COLOR_HEX && Store.TIMETABLE_COLOR_HEX[colorKey]) || sub.color || '#e11d48';
          return `<button type="button" class="chip" data-tt-sub-id="${escapeHtml(sub.id)}" data-tt-sub-name="${escapeHtml(sub.name)}" data-tt-sub-color="${escapeHtml(colorKey)}"><span class="tt-sub-dot" style="background:${hex};"></span>${escapeHtml(sub.name)}</button>`;
        }).join('');
      } else {
        subChipsGroup.style.display = 'none';
        subChipsEl.innerHTML = '';
      }
    }

    const matchedSub = isEdit ? Store.matchSubjectForTimetable(block.title, block.subjectId) : null;
    const subIdInput = document.getElementById('ttSubjectIdInput');
    if (subIdInput) {
      subIdInput.value = isEdit ? ((matchedSub && matchedSub.id) || block.subjectId || '') : '';
    }

    const daysGroup = document.getElementById('ttDaysGroup');
    if (scope === 'weekly') {
      daysGroup.style.display = 'flex';
      ttSelectedDays = new Set([isEdit ? block.dayIndex : dayIndex]);
    } else {
      daysGroup.style.display = 'none';
      ttSelectedDays = new Set([0]);
    }

    const doneWrap = document.getElementById('ttDoneWrap');
    if (scope === 'daily') {
      doneWrap.style.display = 'flex';
      document.getElementById('ttDoneInput').checked = isEdit ? Boolean(block.done) : false;
    } else {
      doneWrap.style.display = 'none';
    }

    ttSelectedColor = isEdit ? Store.getUnifiedTimetableColor(block) : 'crimson';
    ttColorManuallyPicked = false;
    syncTimetableModalChips();

    document.getElementById('ttDeleteBtn').style.display = isEdit ? 'inline-flex' : 'none';
    openModal('timetableModal');
    setTimeout(() => document.getElementById('ttTitleInput').focus(), 40);
  }

  function handleAwayReturn({ awaySec }) {
    const DateUtils = window.ExamLog.DateUtils;
    showToast(`다른 화면 이동(${DateUtils.formatHMS(awaySec)}) — 공부시간에서 자동 제외되었습니다.`);
  }

  function openPlanEditModal(subjectId, dateKey) {
    const Store = window.ExamLog.Store;
    const DateUtils = window.ExamLog.DateUtils;
    planEditTargetDate = dateKey || DateUtils.todayKey();

    const sub = Store.findSubjectById(subjectId);
    const rec = Store.getDayRecord(planEditTargetDate);
    const curMin = rec.subjectPlannedMin[subjectId] || 0;

    document.getElementById('planEditSubjectId').value = subjectId;
    document.getElementById('planEditSubjectName').textContent = `${sub ? sub.name : '과목'} (${DateUtils.formatDateDisplay(planEditTargetDate)})`;
    document.getElementById('planEditHours').value = Math.floor(curMin / 60);
    document.getElementById('planEditMins').value = curMin % 60;
    openModal('planEditModal');
  }

  function renderHeader() {
    const Store = window.ExamLog.Store;
    const state = Store.getState();
    const track = window.ExamLog.Tracks.getTrack(state.profile.trackId);
    const tier = Store.getTier();

    const label = document.getElementById('headerTrackLabel');
    if (label) {
      label.textContent = track.name;
    }

    const avatarMount = document.getElementById('headerAvatarMount');
    if (avatarMount) {
      const { escapeHtml } = window.ExamLog.DateUtils;
      if (state.profile.avatarUrl) {
        avatarMount.innerHTML = `<img src="${escapeHtml(state.profile.avatarUrl)}" alt="프로필" />`;
      } else {
        avatarMount.textContent = (state.profile.nickname || '갓').slice(0, 1);
      }
    }

    const planBtn = document.getElementById('headerPlanBtn');
    if (planBtn) {
      if (Store.isAdmin()) {
        planBtn.className = 'plan-pill tier-annual';
        planBtn.textContent = '🛡️ 관리자';
      } else {
        planBtn.className = `plan-pill tier-${tier}`;
        planBtn.textContent = tier === 'lifetime' ? '👑 평생 패스' : (tier === 'annual' ? '연간 패스' : '무료 · 업그레이드');
      }
    }

    const activeDday = Store.getActiveDday();
    const ddayBadge = document.getElementById('headerDdayBadge');
    const ddayTitle = document.getElementById('headerDdayTitle');
    if (ddayBadge && ddayTitle) {
      if (activeDday) {
        const info = window.ExamLog.DateUtils.getDdayInfo(activeDday.targetDate);
        ddayBadge.textContent = info.badge;
        ddayBadge.classList.toggle('urgent', info.urgent);
        ddayTitle.textContent = activeDday.title;
      } else {
        ddayBadge.textContent = 'D-?';
        ddayBadge.classList.remove('urgent');
        ddayTitle.textContent = 'D-Day 설정';
      }
    }

    document.querySelectorAll('#topNav [data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });
    document.querySelectorAll('#mobileNav [data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });
  }

  function renderMain() {
    const mainEl = document.getElementById('mainView');
    if (!mainEl) return;

    renderHeader();

    if (activeTab === 'timer') {
      window.ExamLog.TimerView.render(mainEl);
    } else if (activeTab === 'ranking') {
      window.ExamLog.RankingView.render(mainEl);
    } else if (activeTab === 'planner') {
      window.ExamLog.PlannerView.render(mainEl);
    } else if (activeTab === 'community') {
      window.ExamLog.CommunityView.render(mainEl);
    }
  }

  function switchTab(tab) {
    if (!['timer', 'ranking', 'planner', 'community'].includes(tab)) return;
    activeTab = tab;
    renderMain();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function bindGlobalEvents() {
    document.getElementById('brandHomeBtn').addEventListener('click', () => switchTab('timer'));

    document.getElementById('topNav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (btn) switchTab(btn.dataset.tab);
    });

    document.getElementById('mobileNav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (btn) switchTab(btn.dataset.tab);
    });

    document.getElementById('headerDdayBtn').addEventListener('click', openDdayModal);
    document.getElementById('headerPlanBtn').addEventListener('click', openPricingModal);
    document.getElementById('headerTrackBtn').addEventListener('click', () => openSettingsModal('tracks'));
    document.getElementById('openSettingsBtn').addEventListener('click', () => openSettingsModal('profile'));

    const footerTermsBtn = document.getElementById('footerTermsBtn');
    if (footerTermsBtn) footerTermsBtn.addEventListener('click', () => openLegalModal('terms'));
    const footerRefundBtn = document.getElementById('footerRefundBtn');
    if (footerRefundBtn) footerRefundBtn.addEventListener('click', () => openLegalModal('refund'));
    const footerPrivacyBtn = document.getElementById('footerPrivacyBtn');
    if (footerPrivacyBtn) footerPrivacyBtn.addEventListener('click', () => openLegalModal('privacy'));

    const blackoutOverlay = document.getElementById('blackoutFocusOverlay');
    if (blackoutOverlay) {
      blackoutOverlay.addEventListener('click', (e) => {
        if (e.target.closest('#closeBlackoutBtn')) {
          closeBlackoutMode();
          return;
        }
        const now = Date.now();
        if (now - lastBlackoutTapAt < 400) {
          closeBlackoutMode();
        }
        lastBlackoutTapAt = now;
      });
    }

    document.addEventListener('visibilitychange', () => {
      const overlay = document.getElementById('blackoutFocusOverlay');
      if (!document.hidden && overlay && overlay.classList.contains('open')) {
        requestScreenWakeLock();
      }
    });

    // Custom curriculum creator / editor form
    document.getElementById('customTrackForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const editId = document.getElementById('ctEditIdInput').value.trim();
      const name = document.getElementById('ctNameInput').value.trim();
      if (!name) return;

      const payload = {
        name,
        subjectNames: document.getElementById('ctSubjectsInput').value,
        stageNames: document.getElementById('ctStagesInput').value,
        description: document.getElementById('ctDescInput').value
      };

      if (editId) {
        const updated = window.ExamLog.Store.updateCustomTrack(editId, payload);
        if (updated) {
          closeModal('customTrackModal');
          if (document.getElementById('settingsModal').classList.contains('open')) {
            window.ExamLog.OnboardingView.renderSettingsModal();
          }
          showToast(`'${updated.name}' 커리큘럼을 수정했습니다!`);
        }
        return;
      }

      const created = window.ExamLog.Store.createCustomTrack(payload);
      if (created) {
        closeModal('customTrackModal');
        document.getElementById('onboardingOverlay').classList.remove('open');
        if (document.getElementById('settingsModal').classList.contains('open')) {
          window.ExamLog.OnboardingView.renderSettingsModal();
        }
        showToast(`'${created.name}' 나만의 커리큘럼이 생성되었습니다!`);
      }
    });

    document.getElementById('ctDeleteBtn').addEventListener('click', () => {
      const editId = document.getElementById('ctEditIdInput').value.trim();
      if (!editId) return;
      if (!confirm('이 나만의 커리큘럼을 삭제할까요? 삭제 후 새 커리큘럼을 다시 만들 수 있습니다.')) return;
      window.ExamLog.Store.deleteCustomTrack(editId);
      closeModal('customTrackModal');
      if (document.getElementById('settingsModal').classList.contains('open')) {
        window.ExamLog.OnboardingView.renderSettingsModal();
      }
      showToast('커리큘럼을 삭제했습니다. 새 커리큘럼을 만들 수 있습니다.');
    });

    // Quick plan edit modal
    document.getElementById('planQuickPresets').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mins]');
      if (!btn) return;
      const mins = Number(btn.dataset.mins);
      document.getElementById('planEditHours').value = Math.floor(mins / 60);
      document.getElementById('planEditMins').value = mins % 60;
    });

    document.getElementById('planEditForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const subId = document.getElementById('planEditSubjectId').value;
      const h = Math.max(0, Number(document.getElementById('planEditHours').value) || 0);
      const m = Math.max(0, Number(document.getElementById('planEditMins').value) || 0);
      window.ExamLog.Store.setSubjectPlannedMin(planEditTargetDate, subId, h * 60 + m);
      closeModal('planEditModal');
      showToast('계획 시간을 저장했습니다.');
    });

    // 24h Timetable modal events
    const ttSubChips = document.getElementById('ttSubjectChips');
    if (ttSubChips) {
      ttSubChips.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tt-sub-id]');
        if (!btn) return;
        const subId = btn.dataset.ttSubId || '';
        const subName = btn.dataset.ttSubName || '';
        const subColor = btn.dataset.ttSubColor || 'crimson';
        document.getElementById('ttTitleInput').value = subName;
        const subIdInput = document.getElementById('ttSubjectIdInput');
        if (subIdInput) subIdInput.value = subId;
        ttSelectedColor = subColor;
        ttColorManuallyPicked = false;
        syncTimetableModalChips();
      });
    }

    const ttTitleInput = document.getElementById('ttTitleInput');
    if (ttTitleInput) {
      ttTitleInput.addEventListener('input', () => {
        const Store = window.ExamLog.Store;
        const val = ttTitleInput.value.trim();
        const matched = Store.matchSubjectForTimetable(val);
        const subIdInput = document.getElementById('ttSubjectIdInput');
        if (subIdInput) subIdInput.value = matched ? matched.id : '';
        if (!ttColorManuallyPicked) {
          const unified = Store.getUnifiedTimetableColor(val, matched ? matched.id : '');
          if (unified) ttSelectedColor = unified;
        }
        syncTimetableModalChips();
      });
    }

    document.getElementById('ttDayChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tt-day]');
      if (!btn) return;
      const d = Number(btn.dataset.ttDay);
      const isEdit = Boolean(document.getElementById('ttBlockIdInput').value);
      if (isEdit) {
        ttSelectedDays = new Set([d]);
      } else {
        if (ttSelectedDays.has(d) && ttSelectedDays.size > 1) ttSelectedDays.delete(d);
        else ttSelectedDays.add(d);
      }
      syncTimetableModalChips();
    });

    document.getElementById('ttColorPicker').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tt-color]');
      if (!btn) return;
      ttSelectedColor = btn.dataset.ttColor;
      ttColorManuallyPicked = true;
      syncTimetableModalChips();
    });

    document.getElementById('timetableForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const Store = window.ExamLog.Store;
      const DateUtils = window.ExamLog.DateUtils;
      const scope = document.getElementById('ttScopeInput').value;
      const targetKey = document.getElementById('ttTargetKeyInput').value;
      const blockId = document.getElementById('ttBlockIdInput').value;
      const title = document.getElementById('ttTitleInput').value.trim();
      const memo = document.getElementById('ttMemoInput').value.trim();
      const startMin = Number(document.getElementById('ttStartSelect').value);
      const endMin = Number(document.getElementById('ttEndSelect').value);
      const done = document.getElementById('ttDoneInput').checked;

      if (!title) return;
      if (endMin <= startMin) {
        showToast('종료 시각은 시작 시각보다 뒤여야 합니다.');
        return;
      }

      const subIdInput = document.getElementById('ttSubjectIdInput');
      const subIdVal = (subIdInput && subIdInput.value) || '';
      const matchedSub = Store.matchSubjectForTimetable(title, subIdVal);
      const resolvedSubjectId = (matchedSub && matchedSub.id) || '';
      const finalColor = ttColorManuallyPicked
        ? ttSelectedColor
        : Store.getUnifiedTimetableColor(title, resolvedSubjectId);

      if (scope === 'daily') {
        const rec = Store.getDayRecord(targetKey);
        if (blockId) {
          const idx = rec.timetableBlocks.findIndex((b) => b.id === blockId);
          if (idx !== -1) {
            rec.timetableBlocks[idx] = {
              ...rec.timetableBlocks[idx],
              title,
              subjectId: resolvedSubjectId,
              startMin,
              endMin,
              color: finalColor,
              memo,
              done
            };
          }
        } else {
          rec.timetableBlocks.push({
            id: DateUtils.uid('dtt'),
            title,
            subjectId: resolvedSubjectId,
            startMin,
            endMin,
            color: finalColor,
            memo,
            done
          });
        }
      } else {
        const list = Store.getWeeklyTimetable(targetKey);
        if (blockId) {
          const idx = list.findIndex((b) => b.id === blockId);
          const dayIndex = Array.from(ttSelectedDays)[0] ?? 0;
          if (idx !== -1) {
            list[idx] = {
              ...list[idx],
              dayIndex,
              title,
              subjectId: resolvedSubjectId,
              startMin,
              endMin,
              color: finalColor,
              memo
            };
          }
        } else {
          Array.from(ttSelectedDays).forEach((dayIndex) => {
            list.push({
              id: DateUtils.uid('wtt'),
              dayIndex,
              title,
              subjectId: resolvedSubjectId,
              startMin,
              endMin,
              color: finalColor,
              memo
            });
          });
        }
      }

      Store.setSubjectTimetableColor(title, resolvedSubjectId, finalColor);
      Store.save(true);
      closeModal('timetableModal');
      showToast(blockId ? '시간표 블록을 수정했습니다. (과목 색상 통일 적용)' : '시간표에 블록을 추가했습니다.');
    });

    document.getElementById('ttDeleteBtn').addEventListener('click', () => {
      const Store = window.ExamLog.Store;
      const scope = document.getElementById('ttScopeInput').value;
      const targetKey = document.getElementById('ttTargetKeyInput').value;
      const blockId = document.getElementById('ttBlockIdInput').value;
      if (!blockId) return;

      if (scope === 'daily') {
        const rec = Store.getDayRecord(targetKey);
        rec.timetableBlocks = rec.timetableBlocks.filter((b) => b.id !== blockId);
      } else {
        const state = Store.getState();
        state.weeklyTimetables[targetKey] = Store.getWeeklyTimetable(targetKey).filter((b) => b.id !== blockId);
      }
      Store.save(true);
      closeModal('timetableModal');
      showToast('시간표 블록을 삭제했습니다.');
    });

    // Modal closing
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllModals();
    });
  }

  function bootstrap() {
    window.ExamLog.App = {
      showToast,
      switchTab,
      openSettingsModal,
      openBlackoutMode,
      openSubjectHierarchyModal,
      openLegalModal,
      openPricingModal,
      openDdayModal,
      openCustomTrackModal,
      openTimetableModal,
      openPlanEditModal,
      checkPaymentReturn
    };

    const isNativeApp = Boolean(window.ExamLog.Native && window.ExamLog.Native.isNative());
    if (!isNativeApp && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      let swRefreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (swRefreshing) return;
        const hash = String(window.location.hash || '');
        const authBusy = window.ExamLog.Auth && typeof window.ExamLog.Auth.isAuthBusy === 'function' && window.ExamLog.Auth.isAuthBusy();
        if (hash.startsWith('#kakao_auth=') || authBusy) return;
        swRefreshing = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('./sw.js?v=20261231b').then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }

    if (window.ExamLog.Firebase) {
      window.ExamLog.Firebase.init();
    }
    const savedTheme = (window.ExamLog.Store.getState().profile && window.ExamLog.Store.getState().profile.theme) || 'crimson';
    document.documentElement.setAttribute('data-theme', savedTheme);
    if (window.ExamLog.Native && typeof window.ExamLog.Native.applyStatusBarTheme === 'function') {
      window.ExamLog.Native.applyStatusBarTheme(savedTheme);
    }
    if (window.ExamLog.Auth) {
      window.ExamLog.Auth.initAuthListener();
    }

    bindGlobalEvents();
    window.ExamLog.TimerEngine.init();
    window.ExamLog.TimerEngine.onAwayReturn(handleAwayReturn);

    if (window.ExamLog.Native && typeof window.ExamLog.Native.init === 'function') {
      window.ExamLog.Native.init({
        onFocusStateChange(ev) {
          if (window.ExamLog.TimerEngine && typeof window.ExamLog.TimerEngine.handleNativeFocusStateChange === 'function') {
            window.ExamLog.TimerEngine.handleNativeFocusStateChange(ev);
          }
        },
        onAppStateChange(isActive) {
          if (window.ExamLog.TimerEngine && typeof window.ExamLog.TimerEngine.handleNativeAppStateChange === 'function') {
            window.ExamLog.TimerEngine.handleNativeAppStateChange(isActive);
          }
        },
        onDeepLink(url) {
          if (window.ExamLog.Auth && typeof window.ExamLog.Auth.handleNativeDeepLink === 'function') {
            window.ExamLog.Auth.handleNativeDeepLink(url);
          }
        },
        onBackButton() {
          const blackout = document.getElementById('blackoutFocusOverlay');
          if (blackout && blackout.classList.contains('open')) {
            closeBlackoutMode();
            return true;
          }
          const openModals = document.querySelectorAll('.modal-backdrop.open');
          if (openModals.length > 0) {
            closeAllModals();
            return true;
          }
          if (activeTab !== 'timer') {
            switchTab('timer');
            return true;
          }
          return false;
        }
      });
    }

    // Re-render active view when store updates
    window.ExamLog.Store.subscribe(() => {
      const curTheme = (window.ExamLog.Store.getState().profile && window.ExamLog.Store.getState().profile.theme) || 'crimson';
      if (window.ExamLog.Native && typeof window.ExamLog.Native.applyStatusBarTheme === 'function') {
        window.ExamLog.Native.applyStatusBarTheme(curTheme);
      }
      window.ExamLog.LandingView.render();
      window.ExamLog.OnboardingView.renderOnboarding();
      renderMain();
    });

    // Lightweight 1-sec live clock update on Timer view & Blackout screen
    window.ExamLog.TimerEngine.onTick(() => {
      updateBlackoutDigits();
      if (activeTab === 'timer') {
        const mainEl = document.getElementById('mainView');
        if (mainEl) window.ExamLog.TimerView.updateLiveDigits(mainEl);
      }
    });

    window.ExamLog.LandingView.render();
    window.ExamLog.OnboardingView.renderOnboarding();
    renderMain();
    checkPaymentReturn();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
