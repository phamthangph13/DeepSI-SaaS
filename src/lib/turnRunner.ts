import type { AgentWorkflowTemplate, PlatformConnection } from '@/lib/cmsStore';
import type { SaaSUser } from '@/lib/saasStore';
import {
  getAgentPolicy,
  listAgentRoles,
} from '@/lib/cmsStore';
import { resolveEffectiveDocs } from '@/lib/governance';
import { loadConversationContext, recordTurnAndCheckCompact } from '@/lib/conversationMemory';
import {
  classifyMicroTurn,
  extractPronounPair,
} from '@/lib/conversationQuality';
import {
  checkBargeInBeforeSend,
  completeTurnBucket,
  enqueueInboundTurn,
  splitReplyIntoBubbles,
  waitAndClaimFlush,
  type ReplyPacingMode,
} from '@/lib/inboundDebounce';
import {
  ingestIncomingAttachments,
  type NormalizedAttachment,
} from '@/lib/mediaIngestion';
import {
  runAgenticWorkflow,
  type OrchestratorResult,
} from '@/lib/agentOrchestrator';

export type CoalescedTurnOutcome =
  | { kind: 'buffered' }
  | { kind: 'silent' }
  | { kind: 'barge_in_cancelled'; combinedText: string }
  | { kind: 'paused_by_human' }
  | {
      kind: 'reply';
      combinedText: string;
      replyText: string;
      bubbles: string[];
      provider: OrchestratorResult['provider'] | 'micro-turn';
      agentId: string;
      agentTitle: string;
      effectiveApprovalMode?: OrchestratorResult['effectiveApprovalMode'];
      itemCount: number;
    };

/**
 * Shared Serverless-safe Turn Runner used across FB Messenger, Instagram DM, Zalo OA, and Telegram.
 * Combines: MongoDB atomic burst coalescing -> typing indicator -> 0-token micro-turn ->
 * single-pass media ingestion -> 7-layer orchestrator -> barge-in abort -> bubble pacing.
 */
export async function runCoalescedCustomerTurn(input: {
  user: SaaSUser;
  connection: PlatformConnection;
  channelFamily: string;
  senderId: string;
  customerName?: string;
  msgId: string;
  text: string;
  attachments?: NormalizedAttachment[];
  providerTs?: number;
  template: AgentWorkflowTemplate;
  dryRun?: boolean;
  pacingMode?: ReplyPacingMode;
  maxBubbles?: number;
  onTypingStart?: () => Promise<unknown>;
}): Promise<CoalescedTurnOutcome> {
  const pacingMode: ReplyPacingMode =
    input.pacingMode || input.template.replyPacingMode || 'natural';

  const enq = await enqueueInboundTurn({
    userId: input.user.id,
    connectionId: input.connection.id,
    channelFamily: input.channelFamily,
    senderId: input.senderId,
    customerName: input.customerName,
    msgId: input.msgId,
    text: input.text,
    attachments: input.attachments,
    providerTs: input.providerTs,
    pacingMode,
  });

  // Another Lambda instance already owns waiting and flushing this burst!
  if (!enq.shouldOwnFlush) {
    return { kind: 'buffered' };
  }

  // Show typing indicator immediately while waiting/thinking (best-effort)
  if (input.onTypingStart) {
    await input.onTypingStart().catch(() => undefined);
  }

  const snapshot = await waitAndClaimFlush({ key: enq.key, ownerId: enq.ownerId });
  if (!snapshot) {
    return { kind: 'buffered' };
  }

  let released = false;
  const releaseOnce = async () => {
    if (released) return;
    released = true;
    await completeTurnBucket(enq.key, enq.ownerId).catch(() => undefined);
  };

  try {
    // Resolve active memory & client's custom pronoun rules (strictly follows client config!)
    const memCtx = await loadConversationContext({
      userId: input.user.id,
      connectionId: input.connection.id,
      channelFamily: input.channelFamily,
      customerId: input.senderId,
      customerName: snapshot.customerName || input.customerName,
      memoryBudgetOverride: input.template.memoryBudgetTokens,
    });

    if (memCtx.isPausedByHuman && !input.dryRun) {
      await releaseOnce();
      return { kind: 'paused_by_human' };
    }

    const roles = await listAgentRoles();
    const primaryAgentId =
      memCtx.activeAgentId ||
      input.template.nodes.find((n) => n.kind === 'agent')?.refId ||
      'AG-01';
    const primaryRole = roles.find((r) => r.id === primaryAgentId) || roles[0];
    const policy = primaryRole ? await getAgentPolicy(input.user.id, primaryRole) : null;
    const customDocs = policy
      ? resolveEffectiveDocs({
          allDocs: input.user.knowledgeDocs,
          connectionId: input.connection.id,
          templateDocScopeMode: input.template.docScopeMode,
          templateAllowedDocIds: input.template.allowedDocIds,
          agentPolicy: policy,
        }).customProfileDocs
      : [];
    const pronouns = extractPronounPair(customDocs, policy?.customPersonaNote);

    // 0-Token Fast-Path for pure ack/closing/emoji messages
    const lastAssistantMsg = [...memCtx.recentMessages]
      .reverse()
      .find((m) => m.role === 'assistant');
    const micro = classifyMicroTurn({
      text: snapshot.rawTexts.length === 1 ? snapshot.rawTexts[0] : snapshot.combinedText,
      hasAttachments: snapshot.attachments.length > 0,
      hasPriorTurns: memCtx.hasPriorTurns,
      lastAgentReplyText: lastAssistantMsg?.content,
      lastAgentReplyAtIso: memCtx.lastAgentReplyAt,
      pronouns,
    });

    if (micro.kind === 'silent') {
      await releaseOnce();
      return { kind: 'silent' };
    }

    if (micro.kind === 'quick_reply') {
      if (!input.dryRun) {
        await recordTurnAndCheckCompact({
          userId: input.user.id,
          connectionId: input.connection.id,
          channelFamily: input.channelFamily,
          customerId: input.senderId,
          customerName: memCtx.slots.customerName || snapshot.customerName || input.customerName,
          userText: snapshot.combinedText,
          assistantText: micro.replyText,
          agentId: primaryAgentId,
          retentionDays: input.connection.dataPolicy?.retentionDays || 90,
          memoryBudgetTokens: input.template.memoryBudgetTokens,
        }).catch(() => undefined);
      }
      await releaseOnce();
      return {
        kind: 'reply',
        combinedText: snapshot.combinedText,
        replyText: micro.replyText,
        bubbles: [micro.replyText],
        provider: 'micro-turn',
        agentId: primaryAgentId,
        agentTitle: primaryRole?.title || primaryAgentId,
        itemCount: snapshot.itemCount,
      };
    }

    // Re-ping typing before heavy LLM + media call
    if (input.onTypingStart) {
      await input.onTypingStart().catch(() => undefined);
    }

    const mediaResult =
      snapshot.attachments.length > 0
        ? await ingestIncomingAttachments(snapshot.attachments, { maxAttachments: 4 })
        : null;

    const fullIncoming = [
      snapshot.combinedText ||
        (snapshot.attachments.length > 0
          ? `[Khách gửi ${snapshot.attachments.map((a) => a.name || a.kind).join(', ')}]`
          : ''),
      mediaResult?.summaryText || '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const orch = await runAgenticWorkflow({
      user: input.user,
      connection: input.connection,
      incomingText: fullIncoming,
      isComment: false,
      targetRecipientId: input.senderId,
      customerName: snapshot.customerName || input.customerName,
      templateOverride: input.template,
      dryRun: Boolean(input.dryRun),
      webhookAutoDeliversReply: true,
      autoCompact: true,
      mediaParts: mediaResult?.activeTurnParts,
      mediaCount: mediaResult?.mediaCount,
      mediaTokensEstimate: mediaResult?.mediaTokensEstimate,
      sensitiveMediaWarning: mediaResult?.sensitiveWarning,
    });

    if (orch.skippedByHumanPause) {
      await releaseOnce();
      return { kind: 'paused_by_human' };
    }

    // Barge-in Check: if customer sent a correction while AI was thinking, abort sending stale reply!
    const bargedIn = await checkBargeInBeforeSend(enq.key, snapshot.version);
    if (bargedIn) {
      return { kind: 'barge_in_cancelled', combinedText: fullIncoming };
    }

    await releaseOnce();
    const bubbles = splitReplyIntoBubbles(orch.replyText, input.maxBubbles ?? 2);

    return {
      kind: 'reply',
      combinedText: fullIncoming,
      replyText: orch.replyText,
      bubbles,
      provider: orch.provider,
      agentId: orch.finalAgentId,
      agentTitle: orch.finalAgentTitle,
      effectiveApprovalMode: orch.effectiveApprovalMode,
      itemCount: snapshot.itemCount,
    };
  } finally {
    await releaseOnce();
  }
}
