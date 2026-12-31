import { metric } from '@vercel/functions';
import { callAiJson } from './_aiClient.mjs';

function buildFallbackEvaluation(payload) {
  const todos = Array.isArray(payload.todos) ? payload.todos : [];
  const subjects = Array.isArray(payload.subjectStats) ? payload.subjectStats : [];
  const blocks = Array.isArray(payload.timetableBlocks) ? payload.timetableBlocks : [];

  const totalTodos = todos.length;
  const doneTodos = todos.filter((t) => t.done).length;
  const avgPct = totalTodos > 0
    ? Math.round(todos.reduce((s, t) => s + (Number(t.percent) || 0), 0) / totalTodos)
    : 0;

  const totalPlanMin = subjects.reduce((s, x) => s + (Number(x.plannedMin) || 0), 0);
  const totalActualMin = subjects.reduce((s, x) => s + (Number(x.actualMin) || 0), 0);
  const timeRate = totalPlanMin > 0 ? Math.min(100, Math.round((totalActualMin / totalPlanMin) * 100)) : 0;

  let score = 45;
  if (totalTodos >= 3) score += 12;
  if (totalTodos > 0) score += Math.round(avgPct * 0.25);
  if (blocks.length >= 2) score += 10;
  if (totalPlanMin > 0) score += Math.round(timeRate * 0.12);
  score = Math.max(25, Math.min(98, score));

  const grade = score >= 90 ? 'S' : (score >= 80 ? 'A' : (score >= 65 ? 'B' : 'C'));
  const strengths = [];
  const improvements = [];
  const nextActions = [];

  if (totalTodos >= 3) {
    strengths.push(`${totalTodos}개의 구체적인 학습 계획이 등록되어 목표 방향이 분명합니다.`);
  } else {
    improvements.push('핵심 과제를 3~5개 단위로 더 구체적으로 쪼개어 적으면 실천력이 크게 올라갑니다.');
    nextActions.push({ text: '오늘 최우선 핵심 단원 1개 1시간 집중 끝내기', suggestedMin: 60 });
  }

  if (avgPct >= 70) {
    strengths.push(`평균 계획 달성률이 ${avgPct}%로 실행력이 안정적입니다.`);
  } else if (totalTodos > 0) {
    improvements.push(`현재 평균 달성률이 ${avgPct}%입니다. 남은 미완료 항목 중 가장 부담 적은 1개부터 먼저 완료해 보세요.`);
    const undone = todos.find((t) => !t.done);
    if (undone) {
      nextActions.push({ text: `미완료 과제 마무리: ${String(undone.text).slice(0, 26)}`, suggestedMin: 40 });
    }
  }

  if (blocks.length >= 2) {
    strengths.push(`24시간 시간표에 ${blocks.length}개 블록을 배치해 시간 낭비를 줄이고 있습니다.`);
  } else {
    improvements.push('24시간 시간표에 오전·오후 핵심 공부 블록을 미리 배치하면 착수 지연을 막을 수 있습니다.');
    nextActions.push({ text: '오전 골든타임 2시간 핵심 과목 블록 배치', suggestedMin: 120 });
  }

  const zeroSubjects = subjects.filter((s) => (Number(s.plannedMin) || 0) > 0 && (Number(s.actualMin) || 0) === 0);
  if (zeroSubjects.length > 0) {
    improvements.push(`'${zeroSubjects[0].name}' 과목이 목표 시간만 잡혀 있고 아직 타이머 기록이 없습니다.`);
    nextActions.push({ text: `${zeroSubjects[0].name} 30분 스타터 타이머 켜기`, suggestedMin: 30 });
  } else if (nextActions.length < 2) {
    nextActions.push({ text: '오늘 공부한 내용 20분 백지 복습 · 오답 정리', suggestedMin: 20 });
  }

  return {
    score,
    grade,
    headline: `${payload.trackName || '수험'} ${payload.scope === 'weekly' ? '주간' : '일간'} 계획 점검: 현재 실행 지수 ${score}점(${grade}등급)입니다.`,
    strengths: strengths.length > 0 ? strengths : ['플래너를 활용해 학습 흐름을 기록하기 시작한 점이 좋습니다.'],
    improvements: improvements.length > 0 ? improvements : ['현재 페이스를 유지하면서 취침 전 15분 복습 루틴만 추가해 보세요.'],
    nextActions: nextActions.slice(0, 3)
  };
}

export function OPTIONS() {
  return new Response(null, { status: 204 });
}

export async function POST(request) {
  const startedAt = performance.now();
  let outcome = 'error';
  let provider = 'none';

  try {
    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== 'object') {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: '평가할 공부 계획 데이터가 필요합니다.' }, { status: 400 });
    }

    const prompt = [
      '당신은 대한민국 전문직(CPA·감평사·변리사·노무사·계리사)·편입·대학생 수험 전문 AI 학습 코치입니다.',
      '아래 사용자의 공부 계획, 달성률(%), 24시간 시간표, 과목별 목표/실제 공부시간, 세부과목 진도를 분석해 냉정하지만 격려가 되는 실전 피드백을 주세요.',
      '',
      `[분석 데이터]`,
      JSON.stringify({
        scope: payload.scope || 'daily',
        trackName: payload.trackName || '',
        dateLabel: payload.dateLabel || '',
        ddayLabel: payload.ddayLabel || '',
        todos: (payload.todos || []).slice(0, 15),
        subjectStats: (payload.subjectStats || []).slice(0, 12),
        timetableBlocks: (payload.timetableBlocks || []).slice(0, 15)
      }),
      '',
      '반드시 아래 JSON 형식만 출력하세요:',
      '{"score": 0~100 정수, "grade": "S"|"A"|"B"|"C", "headline": "핵심 총평 1문장", "strengths": ["잘하고 있는 점 1", "잘하고 있는 점 2"], "improvements": ["보완할 점 1", "보완할 점 2"], "nextActions": [{"text": "바로 추가할 구체적 추천 계획 1", "suggestedMin": 40}, {"text": "추천 계획 2", "suggestedMin": 60}]}'
    ].join('\n');

    const aiRes = await callAiJson({
      request,
      prompt,
      maxOutputTokens: 520,
      logTag: 'evaluate-study-plan'
    });

    if (aiRes.ok && aiRes.json) {
      const d = aiRes.json;
      provider = aiRes.provider;
      outcome = 'ai_success';
      const score = Math.max(0, Math.min(100, Math.round(Number(d.score) || 75)));
      return Response.json({
        ok: true,
        mode: 'ai',
        provider,
        evaluation: {
          score,
          grade: ['S', 'A', 'B', 'C'].includes(d.grade) ? d.grade : (score >= 90 ? 'S' : score >= 80 ? 'A' : score >= 65 ? 'B' : 'C'),
          headline: String(d.headline || 'AI가 오늘의 공부 계획을 분석했습니다.').slice(0, 140),
          strengths: Array.isArray(d.strengths) ? d.strengths.map((s) => String(s).slice(0, 120)).slice(0, 3) : [],
          improvements: Array.isArray(d.improvements) ? d.improvements.map((s) => String(s).slice(0, 120)).slice(0, 3) : [],
          nextActions: Array.isArray(d.nextActions)
            ? d.nextActions.slice(0, 3).map((a) => ({
                text: String((a && a.text) || a || '').slice(0, 80),
                suggestedMin: Math.max(10, Math.min(240, Number(a && a.suggestedMin) || 30))
              })).filter((a) => a.text)
            : []
        }
      });
    }

    // Seamless smart analysis fallback (no billing/API error noise shown to user)
    provider = 'rule_fallback';
    outcome = 'fallback_success';
    return Response.json({
      ok: true,
      mode: 'fallback',
      provider,
      evaluation: buildFallbackEvaluation(payload)
    });
  } catch (err) {
    console.error('[evaluate-study-plan] Unexpected error:', err);
    return Response.json({ ok: false, error: '공부계획 평가 중 오류가 발생했습니다.' }, { status: 500 });
  } finally {
    metric('study_plan.evaluate', 1, { outcome, provider });
    metric('study_plan.evaluate_ms', Math.round(performance.now() - startedAt), { outcome });
  }
}
