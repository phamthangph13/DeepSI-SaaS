import {
  findActiveTemplateForConnection,
  getAgentPolicy,
  getStoredConnectionWithTokens,
  listAgentRoles,
  listUserConnections,
  recordSocialAutomationEvent,
  updateScheduledTask,
  type SocialAutomationEvent,
} from '@/lib/cmsStore';
import {
  computeNextRunAt,
  detectPlatformFamily,
  type AgentScheduledTask,
  type WorkflowPlatformNodeConfig,
} from '@/lib/governance';
import type { SaaSUser } from '@/lib/saasStore';
import { runAgenticWorkflow } from '@/lib/agentOrchestrator';
import { executeRealToolAction } from '@/lib/toolExecutor';
import { createPendingApproval } from '@/lib/approvals';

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
  const [roles, allConnections] = await Promise.all([
    listAgentRoles(),
    listUserConnections(user.id),
  ]);
  const agent = roles.find((r) => r.id === task.agentId);
  const agentTitle = agent?.title || task.agentId;

  const policy = agent ? await getAgentPolicy(user.id, agent) : null;
  const conn = task.connectionId
    ? await getStoredConnectionWithTokens({ userId: user.id, connectionId: task.connectionId })
    : null;

  // Enforce Free plan monthly token limit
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

  // Run full DeepSI-M1 Agentic Orchestrator (inherits Custom .md + 3-tier Allow/Deny SOP + 36 Tools!)
  const scheduledPrompt = `[TÁC VỤ HẸN GIỜ TỰ ĐỘNG · ${task.taskType}]
Tiêu đề: ${task.title}
Yêu cầu chi tiết: ${task.prompt}
Hãy thực hiện đúng nhiệm vụ theo Hồ sơ Custom & tài liệu SOP được cấp phép, trả về nội dung hoàn chỉnh sẵn sàng gửi/đăng.`;

  const orch = await runAgenticWorkflow({
    user,
    connection: conn,
    incomingText: scheduledPrompt,
    agentIdOverride: task.agentId,
    dryRun: false,
  });

  const generatedText = orch.replyText;
  const family = conn ? detectPlatformFamily(conn.platformName || conn.platformId) : '';

  const mustDraft =
    task.requireApproval ||
    policy?.autonomyMode === 'draft-only' ||
    conn?.approvalMode === 'draft-approval';

  let finalStatus: 'success' | 'draft_pending' | 'failed' = mustDraft ? 'draft_pending' : 'success';
  let errorMessage: string | undefined;
  let deliveryOutcome = '';

  if (mustDraft) {
    // Queue real pending approval so user can click 1 button in Step 4 or Telegram to execute!
    const createdApr = await createPendingApproval({
      userId: user.id,
      kind: 'scheduled_post',
      title: `[Lịch hẹn] ${task.title}`,
      summary: generatedText.slice(0, 700),
      agentId: task.agentId,
      agentTitle,
      connectionId: conn?.id,
      connectionLabel: conn?.accountLabel || `Nội bộ · ${agentTitle}`,
      platformFamily: family || undefined,
      replyText: generatedText,
      templateId: orch.templateId,
    });
    deliveryOutcome = `Đã lưu vào Hàng đợi Duyệt (${createdApr.id}) chờ xác nhận trước khi gửi/đăng.`;
  } else if (conn && conn.status === 'connected') {
    // Load real Canvas platformConfigs from running workflow so scheduled tasks honor Sheets/Drive/Gmail scopes!
    const platformCfgMap = new Map<string, WorkflowPlatformNodeConfig>();
    const activeTpl = await findActiveTemplateForConnection(user.id, conn.id);
    if (activeTpl) {
      for (const n of activeTpl.nodes) {
        if (n.kind === 'platform' && n.platformConfig) {
          platformCfgMap.set(n.refId, n.platformConfig);
        }
      }
    }
    const emptyCfgMap = platformCfgMap;
    if (family === 'facebook' && task.taskType === 'auto_post') {
      if (conn.channelPermissions?.auto_post_feed === false) {
        finalStatus = 'draft_pending';
        errorMessage = 'Quyền "Đăng bài trực tiếp lên Fanpage" đang tắt — đã lưu dạng nháp.';
      } else {
        deliveryOutcome = await executeRealToolAction({
          toolKey: 'fb_publish_post',
          args: { message: generatedText },
          user,
          agentId: task.agentId,
          allConnections,
          platformConfigsByConnId: emptyCfgMap,
          sourceConnection: conn,
          allowedConnIds: new Set([conn.id]),
          deniedConnIds: new Set(),
          permittedDocsText: '',
          sourceChannelLabel: conn.accountLabel,
          dryRun: false,
        });
        if (deliveryOutcome.includes('từ chối') || deliveryOutcome.includes('thiếu')) {
          finalStatus = 'failed';
          errorMessage = deliveryOutcome;
        }
      }
    } else if (family === 'telegram') {
      deliveryOutcome = await executeRealToolAction({
        toolKey: 'tg_notify_team_group',
        args: { title: task.title, summary: generatedText },
        user,
        agentId: task.agentId,
        allConnections,
        platformConfigsByConnId: emptyCfgMap,
        sourceConnection: conn,
        allowedConnIds: new Set([conn.id]),
        deniedConnIds: new Set(),
        permittedDocsText: '',
        sourceChannelLabel: conn.accountLabel,
        dryRun: false,
      });
      if (deliveryOutcome.includes('từ chối') || deliveryOutcome.includes('chưa cấu hình')) {
        finalStatus = 'failed';
        errorMessage = deliveryOutcome;
      }
    } else if (family === 'google-sheets') {
      deliveryOutcome = await executeRealToolAction({
        toolKey: 'sheets_append_order',
        args: {
          customerName: `[Lịch hẹn] ${task.title}`,
          items: generatedText.slice(0, 400),
          status: 'Tự động định kỳ',
        },
        user,
        agentId: task.agentId,
        allConnections,
        platformConfigsByConnId: emptyCfgMap,
        sourceConnection: conn,
        allowedConnIds: new Set([conn.id]),
        deniedConnIds: new Set(),
        permittedDocsText: '',
        sourceChannelLabel: conn.accountLabel,
        dryRun: false,
      });
      if (deliveryOutcome.includes('từ chối') || deliveryOutcome.includes('Không tìm thấy')) {
        finalStatus = 'failed';
        errorMessage = deliveryOutcome;
      }
    } else if (family === 'google-mail') {
      deliveryOutcome = await executeRealToolAction({
        toolKey: 'gmail_send_or_reply',
        args: {
          to: user.email,
          subject: `[DeepSI AI · ${agentTitle}] ${task.title}`,
          body: generatedText,
        },
        user,
        agentId: task.agentId,
        allConnections,
        platformConfigsByConnId: emptyCfgMap,
        sourceConnection: conn,
        allowedConnIds: new Set([conn.id]),
        deniedConnIds: new Set(),
        permittedDocsText: '',
        sourceChannelLabel: conn.accountLabel,
        dryRun: false,
      });
      if (deliveryOutcome.includes('từ chối') || deliveryOutcome.includes('thiếu')) {
        finalStatus = 'failed';
        errorMessage = deliveryOutcome;
      }
    }
  } else {
    // Internal task (no target connection) → if user has Telegram connected, deliver report there too!
    const tgConn = allConnections.find(
      (c) =>
        c.status === 'connected' &&
        detectPlatformFamily(c.platformName || c.platformId) === 'telegram'
    );
    if (tgConn && (task.taskType === 'periodic_report' || task.taskType === 'inventory_check')) {
      deliveryOutcome = await executeRealToolAction({
        toolKey: 'tg_notify_team_group',
        args: { title: `[Báo cáo tự động] ${task.title}`, summary: generatedText },
        user,
        agentId: task.agentId,
        allConnections,
        platformConfigsByConnId: new Map(),
        sourceConnection: tgConn,
        allowedConnIds: new Set([tgConn.id]),
        deniedConnIds: new Set(),
        permittedDocsText: '',
        sourceChannelLabel: `Nội bộ · ${agentTitle}`,
        dryRun: false,
      });
    }
  }

  const combinedOutput = deliveryOutcome
    ? `${generatedText}\n\n— Kết quả thực thi: ${deliveryOutcome}`
    : generatedText;

  const event = await recordSocialAutomationEvent({
    userId: user.id,
    connectionId: conn?.id || 'internal',
    agentId: task.agentId,
    platformName: conn?.accountLabel || `Nội bộ · ${agentTitle}`,
    kind: family === 'facebook' && task.taskType === 'auto_post' ? 'auto_post' : 'scheduled_task',
    incomingText: `[Lịch hẹn] ${task.title}`,
    outputText: combinedOutput,
    provider: orch.provider,
    status: finalStatus,
    errorMessage,
  });

  const now = new Date();
  const updatedTask = await updateScheduledTask(user.id, task.id, {
    lastRunAt: now.toISOString(),
    lastStatus: finalStatus,
    lastOutput: combinedOutput,
    runCount: task.runCount + 1,
    enabled: task.scheduleType === 'once' ? false : task.enabled,
    nextRunAt: task.scheduleType === 'once' ? undefined : computeNextRunAt(task, now),
  });

  return {
    ok: finalStatus !== 'failed',
    status: finalStatus,
    output: combinedOutput,
    event,
    updatedTask,
  };
}
