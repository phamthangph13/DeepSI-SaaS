import {
  getAgentPolicy,
  getStoredConnectionWithTokens,
  listAgentRoles,
  recordSocialAutomationEvent,
  updateScheduledTask,
  type SocialAutomationEvent,
} from '@/lib/cmsStore';
import {
  computeNextRunAt,
  detectPlatformFamily,
  type AgentScheduledTask,
} from '@/lib/governance';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import {
  generateFacebookPostDraft,
  generateScheduledTaskOutput,
  type AIGuardrailContext,
} from '@/lib/aiEngine';
import { updateUser, type SaaSUser } from '@/lib/saasStore';

function intersectDocIds(
  aMode: 'all-active' | 'selected' | undefined,
  aIds: string[] | undefined,
  bMode: 'all-active' | 'selected' | undefined,
  bIds: string[] | undefined
): string[] | null {
  const aSelected = aMode === 'selected' ? aIds || [] : null;
  const bSelected = bMode === 'selected' ? bIds || [] : null;
  if (aSelected && bSelected) {
    const setB = new Set(bSelected);
    return aSelected.filter((id) => setB.has(id));
  }
  return aSelected ?? bSelected ?? null;
}

export async function executeScheduledTask(
  task: AgentScheduledTask,
  user: SaaSUser
): Promise<{
  ok: boolean;
  status: 'success' | 'draft_pending' | 'failed';
  output: string;
  event: SocialAutomationEvent;
  updatedTask: AgentScheduledTask | null;
}> {
  const roles = await listAgentRoles();
  const agent = roles.find((r) => r.id === task.agentId);
  const agentTitle = agent?.title || task.agentId;

  const policy = agent ? await getAgentPolicy(user.id, agent) : null;
  const conn = task.connectionId
    ? await getStoredConnectionWithTokens({ userId: user.id, connectionId: task.connectionId })
    : null;

  const channelName = conn ? `${conn.accountLabel} (${conn.platformName})` : 'Nội bộ Workspace';

  const guardrails: AIGuardrailContext = {
    allowedDocIds: intersectDocIds(
      policy?.docAccessMode,
      policy?.allowedDocIds,
      conn?.dataPolicy?.docAccessMode,
      conn?.dataPolicy?.allowedDocIds
    ),
    allowedActions: policy?.allowedActions.filter((a) => a.enabled).map((a) => a.label),
    forbiddenRules: policy?.forbiddenRules.filter((r) => r.enabled).map((r) => r.label),
    customPersonaNote: policy?.customPersonaNote,
  };

  // Enforce Free plan monthly token limit (1B tokens/month)
  if (user.monthlyTokenLimit !== null && user.tokensUsedThisMonth >= user.monthlyTokenLimit) {
    const msg =
      'Tài khoản Free đã chạm hạn mức 1B token tháng này — tác vụ hẹn giờ tạm hoãn. Nâng cấp Mythos để chạy không giới hạn.';
    const event = await recordSocialAutomationEvent({
      userId: user.id,
      connectionId: conn?.id || 'internal',
      agentId: task.agentId,
      platformName: conn?.accountLabel || `Nội bộ · ${agentTitle}`,
      kind: 'scheduled_task',
      incomingText: `[Lịch hẹn] ${task.title}`,
      outputText: msg,
      provider: 'quota-guard',
      status: 'skipped_by_policy',
    });
    const updatedTask = await updateScheduledTask(user.id, task.id, {
      lastRunAt: new Date().toISOString(),
      lastStatus: 'failed',
      lastOutput: msg,
      nextRunAt: task.scheduleType === 'once' ? undefined : computeNextRunAt(task),
      enabled: task.scheduleType === 'once' ? false : task.enabled,
    });
    return { ok: false, status: 'failed', output: msg, event, updatedTask };
  }

  // Block if target channel is paused
  if (conn?.isPaused) {
    const msg = `Kênh "${conn.accountLabel}" đang ở trạng thái Tạm dừng nên tác vụ hẹn giờ đã được giữ lại.`;
    const event = await recordSocialAutomationEvent({
      userId: user.id,
      connectionId: conn.id,
      agentId: task.agentId,
      platformName: conn.accountLabel,
      kind: 'scheduled_task',
      incomingText: task.title,
      outputText: msg,
      provider: 'policy-guard',
      status: 'skipped_by_policy',
    });
    const updatedTask = await updateScheduledTask(user.id, task.id, {
      lastRunAt: new Date().toISOString(),
      lastStatus: 'draft_pending',
      lastOutput: msg,
      runCount: task.runCount + 1,
      nextRunAt: task.scheduleType === 'once' ? undefined : computeNextRunAt(task),
      enabled: task.scheduleType === 'once' ? false : task.enabled,
    });
    return { ok: true, status: 'draft_pending', output: msg, event, updatedTask };
  }

  const isFacebookPost =
    task.taskType === 'auto_post' &&
    conn &&
    conn.status === 'connected' &&
    detectPlatformFamily(conn.platformName || conn.platformId) === 'facebook';

  const generated = isFacebookPost
    ? await generateFacebookPostDraft({
        user,
        topic: `${task.title} — ${task.prompt}`,
        guardrails,
      })
    : await generateScheduledTaskOutput({
        user,
        agentTitle,
        taskTitle: task.title,
        taskPrompt: task.prompt,
        channelName,
        guardrails,
      });

  await updateUser(user.id, (u) => ({
    ...u,
    tokensUsedThisMonth: u.tokensUsedThisMonth + generated.tokensEstimated,
  }));

  const mustDraft =
    task.requireApproval ||
    policy?.autonomyMode === 'draft-only' ||
    conn?.approvalMode === 'draft-approval';

  let finalStatus: 'success' | 'draft_pending' | 'failed' = mustDraft ? 'draft_pending' : 'success';
  let externalId: string | undefined;
  let errorMessage: string | undefined;

  // Live publish to Facebook Fanpage when allowed and not draft-only
  if (isFacebookPost && conn && !mustDraft) {
    const canPost = conn.channelPermissions?.auto_post_feed !== false;
    const tokens = decryptTokenPayload(conn.encryptedTokens);
    const pageId =
      (typeof tokens?.pageId === 'string' && tokens.pageId) || conn.providerAccountId || '';
    const pageAccessToken =
      typeof tokens?.pageAccessToken === 'string' ? tokens.pageAccessToken : '';

    if (!canPost) {
      finalStatus = 'draft_pending';
      errorMessage = 'Quyền "Đăng bài trực tiếp lên Fanpage" đang tắt trên kênh này — lưu dạng nháp.';
    } else if (pageId && pageAccessToken) {
      const fbRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            message: generated.text,
            access_token: pageAccessToken,
          }),
        }
      );
      const fbJson = await fbRes.json().catch(() => ({}));
      if (fbRes.ok && fbJson?.id) {
        externalId = String(fbJson.id);
        finalStatus = 'success';
      } else {
        finalStatus = 'failed';
        errorMessage = fbJson?.error?.message || 'Meta từ chối đăng bài theo lịch.';
      }
    } else {
      finalStatus = 'draft_pending';
      errorMessage = 'Chưa có Page Access Token chính thức từ Meta — đã lưu bài dạng nháp.';
    }
  }

  const event = await recordSocialAutomationEvent({
    userId: user.id,
    connectionId: conn?.id || 'internal',
    agentId: task.agentId,
    platformName: conn?.accountLabel || `Nội bộ · ${agentTitle}`,
    kind: isFacebookPost ? 'auto_post' : 'scheduled_task',
    incomingText: `[Lịch hẹn] ${task.title}`,
    outputText: generated.text,
    externalId,
    provider: generated.provider,
    status: finalStatus,
    errorMessage,
  });

  const now = new Date();
  const updatedTask = await updateScheduledTask(user.id, task.id, {
    lastRunAt: now.toISOString(),
    lastStatus: finalStatus,
    lastOutput: generated.text,
    runCount: task.runCount + 1,
    enabled: task.scheduleType === 'once' ? false : task.enabled,
    nextRunAt: task.scheduleType === 'once' ? undefined : computeNextRunAt(task, now),
  });

  return {
    ok: finalStatus !== 'failed',
    status: finalStatus,
    output: generated.text,
    event,
    updatedTask,
  };
}
