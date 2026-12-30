import crypto from 'node:crypto';
import { getDb } from '@/lib/mongodb';
import type { AgentRole } from '@/data/agents';
import { FREE_PLAN, MYTHOS_CYCLES, type MythosCycleConfig } from '@/data/pricing';
import { recordAuditLog, type PlanTier, type SaaSUser } from '@/lib/saasStore';
import type { EncryptedTokenBundle } from '@/lib/platformOAuth';
import {
  buildDefaultAgentPolicy,
  buildDefaultChannelPermissions,
  buildDefaultDataPolicy,
  computeNextRunAt,
  getNodeOverrideLabels,
  type AgentPolicyDoc,
  type AgentScheduledTask,
  type ApprovalMode,
  type OperatingSchedule,
  type PlatformDataPolicy,
  type WorkflowAgentNodeConfig,
  type WorkflowPlatformNodeConfig,
  type WorkflowEdgeCondition,
} from '@/lib/governance';

export interface PlatformItem {
  id: string;
  slug: string;
  name: string;
  category: 'messaging' | 'crm' | 'ecommerce' | 'hr-ops';
  description: string;
  enabled: boolean;
  allowedPlans: PlanTier[];
  createdAt: string;
}

export interface PlatformConnection {
  id: string;
  userId: string;
  userEmail: string;
  businessName: string;
  userPlan: PlanTier;
  platformId: string;
  platformName: string;
  accountLabel: string;
  providerAccountId?: string;
  authMethod?: 'oauth' | 'widget' | 'quick';
  scopes?: string[];
  widgetSnippet?: string;
  webhookSubscribed?: boolean;
  tokenExpiresAt?: string;
  assignedAgentIds: string[];
  status: 'connected' | 'revoked';
  isPaused?: boolean;
  channelPermissions?: Record<string, boolean>;
  operatingSchedule?: OperatingSchedule;
  approvalMode?: ApprovalMode;
  dataPolicy?: PlatformDataPolicy;
  widgetGreeting?: string;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredPlatformConnection extends PlatformConnection {
  encryptedTokens?: EncryptedTokenBundle;
}

export interface WorkflowNode {
  id: string;
  kind: 'platform' | 'agent';
  refId: string;
  x: number;
  y: number;
  nodeConfig?: WorkflowAgentNodeConfig;
  platformConfig?: WorkflowPlatformNodeConfig;
}

export interface WorkflowEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  trigger: string;
  note?: string;
  matchMode?: 'any' | 'all';
  priority?: number;
  conditions?: WorkflowEdgeCondition[];
}

export interface AgentWorkflowDoc {
  userId: string;
  name: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  updatedAt: string;
}

export interface AgentWorkflowTemplate {
  id: string;
  userId: string;
  name: string;
  description?: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  targetConnectionIds?: string[];
  docScopeMode?: 'all-active' | 'selected';
  allowedDocIds?: string[];
  memoryBudgetTokens?: 16000 | 32000 | 64000 | 128000;
  replyPacingMode?: 'instant' | 'natural' | 'patient';
  operatingSchedule?: OperatingSchedule;
  isRunning: boolean;
  lastStartedAt?: string;
  runCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PricingConfigDoc {
  key: 'default';
  freeMonthlyTokenLabel: string;
  freePriceDisplay: string;
  mythosCycles: MythosCycleConfig[];
  updatedAt: string;
}

export interface PolicyDoc {
  slug: 'dieu-khoan' | 'bao-mat' | 'fair-use';
  title: string;
  subtitle: string;
  content: string;
  updatedAt: string;
}

export interface DynamicAgentRole extends AgentRole {
  pixelShirt?: string;
  pixelHair?: string;
  createdAt?: string;
}

function stripMongoId<T extends object>(doc: T & { _id?: unknown }): T {
  const { _id: _omit, ...rest } = doc;
  void _omit;
  return rest as T;
}

function sanitizeConnection(
  doc: StoredPlatformConnection & { _id?: unknown }
): PlatformConnection {
  const { _id: _ignoreId, encryptedTokens: _ignoreTokens, ...rest } = doc;
  void _ignoreId;
  void _ignoreTokens;
  return rest;
}

// ======================== AGENT ROLES CMS (100% DB-ONLY, ZERO AUTO-RESEED) ========================
export async function listAgentRoles(): Promise<DynamicAgentRole[]> {
  const db = await getDb();
  const docs = await db
    .collection<DynamicAgentRole>('agent_roles')
    .find({})
    .sort({ id: 1 })
    .toArray();
  return docs.map(stripMongoId);
}

export async function createAgentRole(
  input: Omit<DynamicAgentRole, 'createdAt'>,
  actor: SaaSUser
): Promise<{ ok: true; agent: DynamicAgentRole } | { ok: false; error: string; status: number }> {
  const db = await getDb();
  const col = db.collection<DynamicAgentRole>('agent_roles');
  const exists = await col.findOne({ $or: [{ id: input.id }, { slug: input.slug }] });
  if (exists) {
    return { ok: false, error: 'Mã vị trí (ID) hoặc Slug đã tồn tại.', status: 409 };
  }
  const doc: DynamicAgentRole = { ...input, createdAt: new Date().toISOString() };
  await col.insertOne(doc);
  await recordAuditLog({
    actor,
    action: 'create_agent_role',
    target: doc.id,
    detail: doc.title,
  });
  return { ok: true, agent: doc };
}

export async function updateAgentRole(
  id: string,
  updates: Partial<DynamicAgentRole>,
  actor: SaaSUser
): Promise<DynamicAgentRole | null> {
  const db = await getDb();
  const col = db.collection<DynamicAgentRole>('agent_roles');
  const { id: _ignoreId, ...rawUpdates } = updates as Partial<DynamicAgentRole> & { _id?: unknown };
  const { _id: _ignoreMongoId, ...safeUpdates } = rawUpdates;
  void _ignoreId;
  void _ignoreMongoId;
  await col.updateOne({ id }, { $set: safeUpdates });
  await recordAuditLog({
    actor,
    action: 'update_agent_role',
    target: id,
    detail: Object.keys(safeUpdates).join(', '),
  });
  const updated = await col.findOne({ id });
  return updated ? stripMongoId(updated) : null;
}

export async function deleteAgentRole(id: string, actor: SaaSUser): Promise<boolean> {
  const db = await getDb();
  const res = await db.collection('agent_roles').deleteOne({ id });
  if (res.deletedCount > 0) {
    // Cascade remove deleted agent from all user active lists and platform assignments
    await Promise.all([
      db.collection('users').updateMany({}, { $pull: { activeAgentIds: id } as never }),
      db
        .collection('platform_connections')
        .updateMany({}, { $pull: { assignedAgentIds: id } as never }),
    ]);
    await recordAuditLog({
      actor,
      action: 'delete_agent_role',
      target: id,
      detail: 'Deleted agent role & cleaned references',
    });
    return true;
  }
  return false;
}

// ======================== PLATFORMS CMS (100% DB-ONLY, ZERO AUTO-RESEED) ========================
export async function listPlatforms(): Promise<PlatformItem[]> {
  const db = await getDb();
  const docs = await db
    .collection<PlatformItem>('platforms')
    .find({})
    .sort({ createdAt: 1, id: 1 })
    .toArray();
  return docs.map(stripMongoId);
}

export async function createPlatform(
  input: Omit<PlatformItem, 'id' | 'createdAt'>,
  actor: SaaSUser
): Promise<{ ok: true; platform: PlatformItem } | { ok: false; error: string; status: number }> {
  const db = await getDb();
  const col = db.collection<PlatformItem>('platforms');
  const slug = input.slug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '');
  const existing = await col.findOne({ slug });
  if (existing) {
    return { ok: false, error: 'Slug nền tảng đã tồn tại.', status: 409 };
  }
  const doc: PlatformItem = {
    ...input,
    slug,
    id: `PLT-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
    createdAt: new Date().toISOString(),
  };
  await col.insertOne(doc);
  await recordAuditLog({
    actor,
    action: 'create_platform',
    target: doc.id,
    detail: doc.name,
  });
  return { ok: true, platform: doc };
}

export async function updatePlatform(
  id: string,
  updates: Partial<PlatformItem>,
  actor: SaaSUser
): Promise<PlatformItem | null> {
  const db = await getDb();
  const col = db.collection<PlatformItem>('platforms');
  const { id: _ignoreId, ...rawUpdates } = updates as Partial<PlatformItem> & { _id?: unknown };
  const { _id: _ignoreMongoId, ...safeUpdates } = rawUpdates;
  void _ignoreId;
  void _ignoreMongoId;
  await col.updateOne({ id }, { $set: safeUpdates });
  await recordAuditLog({
    actor,
    action: 'update_platform',
    target: id,
    detail: Object.keys(safeUpdates).join(', '),
  });
  const updated = await col.findOne({ id });
  return updated ? stripMongoId(updated) : null;
}

export async function deletePlatform(id: string, actor: SaaSUser): Promise<boolean> {
  const db = await getDb();
  const res = await db.collection('platforms').deleteOne({ id });
  if (res.deletedCount > 0) {
    await db.collection('platform_connections').deleteMany({ platformId: id });
    await recordAuditLog({
      actor,
      action: 'delete_platform',
      target: id,
      detail: 'Deleted platform & related client connections',
    });
    return true;
  }
  return false;
}

// ======================== CLIENT PLATFORM CONNECTIONS ========================
export async function listUserConnections(userId: string): Promise<PlatformConnection[]> {
  const db = await getDb();
  const docs = await db
    .collection<StoredPlatformConnection>('platform_connections')
    .find({ userId })
    .sort({ updatedAt: -1 })
    .toArray();
  return docs.map(sanitizeConnection);
}

export async function listAllConnections(): Promise<PlatformConnection[]> {
  const db = await getDb();
  const docs = await db
    .collection<StoredPlatformConnection>('platform_connections')
    .find({})
    .sort({ updatedAt: -1 })
    .limit(200)
    .toArray();
  return docs.map(sanitizeConnection);
}

export async function upsertClientConnection(input: {
  user: SaaSUser;
  platformId: string;
  accountLabel: string;
  assignedAgentIds: string[];
  providerAccountId?: string;
  authMethod?: 'oauth' | 'widget' | 'quick';
  scopes?: string[];
  widgetSnippet?: string;
  webhookSubscribed?: boolean;
  tokenExpiresAt?: string;
  encryptedTokens?: EncryptedTokenBundle;
  isPaused?: boolean;
  createNew?: boolean;
}): Promise<
  { ok: true; connection: PlatformConnection } | { ok: false; error: string; status: number }
> {
  const db = await getDb();
  const platforms = await listPlatforms();
  const platform = platforms.find((p) => p.id === input.platformId);

  if (!platform || !platform.enabled) {
    return { ok: false, error: 'Nền tảng này hiện không khả dụng hoặc đã bị tạm đóng.', status: 404 };
  }

  if (!platform.allowedPlans.includes(input.user.plan)) {
    return {
      ok: false,
      error: `Nền tảng ${platform.name} chỉ hỗ trợ gói Mythos. Vui lòng nâng cấp để kết nối.`,
      status: 403,
    };
  }

  const col = db.collection<StoredPlatformConnection>('platform_connections');
  const normalizedProviderAccountId = input.providerAccountId?.trim() || undefined;
  const trimmedLabel = input.accountLabel.trim();

  // Multi-Asset lookup: match by exact providerAccountId first, then fallback to exact accountLabel (unless createNew is requested)
  let existing: StoredPlatformConnection | null = null;
  if (normalizedProviderAccountId) {
    existing = await col.findOne({
      userId: input.user.id,
      platformId: platform.id,
      providerAccountId: normalizedProviderAccountId,
    });
  }
  if (!existing && !input.createNew) {
    existing = await col.findOne({
      userId: input.user.id,
      platformId: platform.id,
      accountLabel: trimmedLabel,
    });
  }
  const now = new Date().toISOString();

  const mergedAgentIds =
    input.assignedAgentIds.length > 0
      ? Array.from(new Set(input.assignedAgentIds))
      : existing?.assignedAgentIds ?? [];

  const connectionId = existing?.id ?? `CON-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const doc: StoredPlatformConnection = {
    id: connectionId,
    userId: input.user.id,
    userEmail: input.user.email,
    businessName: input.user.businessName,
    userPlan: input.user.plan,
    platformId: platform.id,
    platformName: platform.name,
    accountLabel: trimmedLabel,
    providerAccountId: normalizedProviderAccountId ?? existing?.providerAccountId ?? connectionId,
    authMethod: input.authMethod ?? existing?.authMethod ?? 'quick',
    scopes: input.scopes ?? existing?.scopes,
    widgetSnippet: input.widgetSnippet ?? existing?.widgetSnippet,
    webhookSubscribed: input.webhookSubscribed ?? existing?.webhookSubscribed,
    tokenExpiresAt: input.tokenExpiresAt ?? existing?.tokenExpiresAt,
    encryptedTokens: input.encryptedTokens ?? existing?.encryptedTokens,
    assignedAgentIds: mergedAgentIds,
    status: 'connected',
    isPaused:
      typeof input.isPaused === 'boolean' ? input.isPaused : existing?.isPaused ?? false,
    channelPermissions: existing?.channelPermissions,
    operatingSchedule: existing?.operatingSchedule,
    approvalMode: existing?.approvalMode,
    dataPolicy: existing?.dataPolicy,
    widgetGreeting: existing?.widgetGreeting,
    adminNote: existing?.adminNote,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await col.updateOne({ id: connectionId }, { $set: doc }, { upsert: true });

  return { ok: true, connection: sanitizeConnection(doc) };
}

export async function updateClientConnectionAgents(input: {
  userId: string;
  connectionId: string;
  assignedAgentIds: string[];
}): Promise<PlatformConnection | null> {
  const deduped = Array.from(new Set(input.assignedAgentIds.filter((id) => id.trim().length > 0)));
  return updateClientConnectionSettings({
    userId: input.userId,
    connectionId: input.connectionId,
    assignedAgentIds: deduped,
  });
}

export async function deleteClientConnection(userId: string, connectionId: string): Promise<boolean> {
  const db = await getDb();
  const res = await db
    .collection('platform_connections')
    .deleteOne({ id: connectionId, userId });
  return res.deletedCount > 0;
}

export async function getStoredConnectionWithTokens(input: {
  userId?: string;
  connectionId?: string;
  providerAccountId?: string;
}): Promise<StoredPlatformConnection | null> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  if (input.userId) query.userId = input.userId;
  if (input.connectionId) query.id = input.connectionId;
  if (input.providerAccountId) query.providerAccountId = input.providerAccountId;
  const docs = await db
    .collection<StoredPlatformConnection>('platform_connections')
    .find(query)
    .sort({ updatedAt: -1 })
    .limit(1)
    .toArray();
  return docs[0] ? stripMongoId(docs[0]) : null;
}

/**
 * Resolves the authoritative connection for an incoming external webhook (e.g. Facebook Page ID,
 * Instagram Account ID, Zalo OA ID) even when multiple workspace accounts linked the same asset.
 * Priority: (1) connected record that has a RUNNING Workflow Template, (2) most recently updated connected record.
 */
export async function resolveWebhookConnection(
  providerAccountId: string
): Promise<{
  connection: StoredPlatformConnection;
  activeTemplate: AgentWorkflowTemplate | null;
} | null> {
  const db = await getDb();
  const candidates = await db
    .collection<StoredPlatformConnection>('platform_connections')
    .find({ providerAccountId, status: 'connected' })
    .sort({ updatedAt: -1 })
    .limit(10)
    .toArray();

  if (candidates.length === 0) return null;

  for (const raw of candidates) {
    const conn = stripMongoId(raw);
    const tpl = await findActiveTemplateForConnection(conn.userId, conn.id);
    if (tpl) {
      return { connection: conn, activeTemplate: tpl };
    }
  }

  return { connection: stripMongoId(candidates[0]), activeTemplate: null };
}

export interface SocialAutomationEvent {
  id: string;
  userId: string;
  connectionId: string;
  agentId?: string;
  platformName: string;
  kind: 'auto_post' | 'messenger_reply' | 'comment_reply' | 'scheduled_task';
  incomingText?: string;
  outputText: string;
  externalId?: string;
  provider: string;
  status: 'success' | 'failed' | 'skipped_by_policy' | 'draft_pending';
  errorMessage?: string;
  createdAt: string;
}

export async function claimWebhookEventOnce(dedupKey: string): Promise<boolean> {
  const cleanKey = dedupKey.trim().slice(0, 180);
  if (!cleanKey) return true;
  const db = await getDb();
  const col = db.collection<{ _id: string; createdAt: Date }>('webhook_dedup');
  try {
    await col.insertOne({ _id: cleanKey, createdAt: new Date() });
    return true;
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code === 11000) return false;
    return true;
  }
}

export async function recordSocialAutomationEvent(
  event: Omit<SocialAutomationEvent, 'id' | 'createdAt'>
): Promise<SocialAutomationEvent> {
  const db = await getDb();
  const doc: SocialAutomationEvent = {
    ...event,
    id: `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    createdAt: new Date().toISOString(),
  };
  await db.collection<SocialAutomationEvent>('social_automation_events').insertOne(doc);
  return doc;
}

export async function listUserSocialEvents(
  userId: string,
  filter?: { connectionId?: string; agentId?: string; limit?: number }
): Promise<SocialAutomationEvent[]> {
  const db = await getDb();
  const query: Record<string, unknown> = { userId };
  if (filter?.connectionId) query.connectionId = filter.connectionId;
  if (filter?.agentId) query.agentId = filter.agentId;
  const docs = await db
    .collection<SocialAutomationEvent>('social_automation_events')
    .find(query)
    .sort({ createdAt: -1 })
    .limit(filter?.limit ?? 40)
    .toArray();
  return docs.map(stripMongoId);
}

export async function deleteConnectionSocialEvents(
  userId: string,
  connectionId: string
): Promise<number> {
  const db = await getDb();
  const res = await db
    .collection<SocialAutomationEvent>('social_automation_events')
    .deleteMany({ userId, connectionId });
  return res.deletedCount;
}

export async function getClientConnectionById(
  userId: string,
  connectionId: string
): Promise<PlatformConnection | null> {
  const db = await getDb();
  const doc = await db
    .collection<StoredPlatformConnection>('platform_connections')
    .findOne({ userId, id: connectionId });
  if (!doc) return null;
  const sanitized = sanitizeConnection(doc);
  return {
    ...sanitized,
    isPaused: Boolean(sanitized.isPaused),
    channelPermissions: {
      ...buildDefaultChannelPermissions(sanitized.platformName || sanitized.platformId),
      ...(sanitized.channelPermissions || {}),
    },
    operatingSchedule: sanitized.operatingSchedule || '24-7',
    approvalMode: sanitized.approvalMode || 'auto',
    dataPolicy: {
      ...buildDefaultDataPolicy(),
      ...(sanitized.dataPolicy || {}),
    },
  };
}

export async function updateClientConnectionSettings(input: {
  userId: string;
  connectionId: string;
  isPaused?: boolean;
  channelPermissions?: Record<string, boolean>;
  operatingSchedule?: OperatingSchedule;
  approvalMode?: ApprovalMode;
  dataPolicy?: PlatformDataPolicy;
  widgetGreeting?: string;
  assignedAgentIds?: string[];
  accountLabel?: string;
}): Promise<PlatformConnection | null> {
  const db = await getDb();
  const col = db.collection<StoredPlatformConnection>('platform_connections');
  const existing = await col.findOne({ userId: input.userId, id: input.connectionId });
  if (!existing) return null;

  const patch: Partial<StoredPlatformConnection> = {
    updatedAt: new Date().toISOString(),
  };
  if (typeof input.isPaused === 'boolean') patch.isPaused = input.isPaused;
  if (input.channelPermissions) {
    const cleanPerms: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(input.channelPermissions)) {
      if (typeof k === 'string' && k.length <= 64 && typeof v === 'boolean') {
        cleanPerms[k] = v;
      }
    }
    patch.channelPermissions = cleanPerms;
  }
  if (input.operatingSchedule) patch.operatingSchedule = input.operatingSchedule;
  if (input.approvalMode) patch.approvalMode = input.approvalMode;
  if (input.dataPolicy) {
    const dp = input.dataPolicy;
    patch.dataPolicy = {
      docAccessMode: dp.docAccessMode === 'selected' ? 'selected' : 'all-active',
      allowedDocIds: Array.isArray(dp.allowedDocIds)
        ? dp.allowedDocIds.filter((x): x is string => typeof x === 'string').slice(0, 100)
        : [],
      maskPiiInLogs: Boolean(dp.maskPiiInLogs),
      autoCaptureCrm: Boolean(dp.autoCaptureCrm),
      retentionDays: dp.retentionDays === 30 || dp.retentionDays === 365 ? dp.retentionDays : 90,
    };
  }
  if (typeof input.widgetGreeting === 'string') patch.widgetGreeting = input.widgetGreeting.trim();
  if (Array.isArray(input.assignedAgentIds)) patch.assignedAgentIds = input.assignedAgentIds;
  if (typeof input.accountLabel === 'string' && input.accountLabel.trim()) {
    patch.accountLabel = input.accountLabel.trim();
  }

  await col.updateOne({ userId: input.userId, id: input.connectionId }, { $set: patch });

  // Sync two-way channelAccess on affected agent_policies when assignedAgentIds changes
  if (Array.isArray(input.assignedAgentIds)) {
    const prevSet = new Set(existing.assignedAgentIds || []);
    const nextSet = new Set(input.assignedAgentIds);
    const policyCol = db.collection<AgentPolicyDoc>('agent_policies');
    const now = new Date().toISOString();
    for (const agentId of nextSet) {
      if (!prevSet.has(agentId)) {
        await policyCol.updateOne(
          { userId: input.userId, agentId },
          {
            $set: {
              [`channelAccess.${input.connectionId}`]: 'reply',
              updatedAt: now,
            },
          }
        );
      }
    }
    for (const agentId of prevSet) {
      if (!nextSet.has(agentId)) {
        await policyCol.updateOne(
          { userId: input.userId, agentId },
          {
            $set: {
              [`channelAccess.${input.connectionId}`]: 'none',
              updatedAt: now,
            },
          }
        );
      }
    }
  }

  return getClientConnectionById(input.userId, input.connectionId);
}

// ======================== AGENT GOVERNANCE POLICIES ========================
export async function getAgentPolicy(
  userId: string,
  agent: DynamicAgentRole
): Promise<AgentPolicyDoc> {
  const db = await getDb();
  const [stored, conns] = await Promise.all([
    db.collection<AgentPolicyDoc>('agent_policies').findOne({ userId, agentId: agent.id }),
    listUserConnections(userId),
  ]);

  const assignedConnIds = conns
    .filter((c) => c.status === 'connected' && c.assignedAgentIds.includes(agent.id))
    .map((c) => c.id);

  if (!stored) {
    return buildDefaultAgentPolicy(userId, agent, assignedConnIds);
  }

  const clean = stripMongoId(stored);
  const mergedChannelAccess: AgentPolicyDoc['channelAccess'] = { ...(clean.channelAccess || {}) };
  for (const cid of assignedConnIds) {
    // Only default to 'reply' if the user has NOT explicitly set a policy for this channel (preserve explicit 'none'!)
    if (!(cid in mergedChannelAccess)) {
      mergedChannelAccess[cid] = 'reply';
    }
  }
  return {
    ...clean,
    channelAccess: mergedChannelAccess,
  };
}

export async function upsertAgentPolicy(input: {
  userId: string;
  agent: DynamicAgentRole;
  policy: Partial<Omit<AgentPolicyDoc, 'userId' | 'agentId' | 'updatedAt'>>;
}): Promise<AgentPolicyDoc> {
  const db = await getDb();
  const current = await getAgentPolicy(input.userId, input.agent);
  const now = new Date().toISOString();

  const validLevels = new Set(['none', 'read', 'reply', 'full']);
  const sanitizedChannelAccess: AgentPolicyDoc['channelAccess'] = input.policy.channelAccess
    ? Object.fromEntries(
        Object.entries(input.policy.channelAccess).filter(
          ([k, v]) => typeof k === 'string' && !k.includes('.') && validLevels.has(v)
        )
      )
    : current.channelAccess;

  const next: AgentPolicyDoc = {
    userId: input.userId,
    agentId: input.agent.id,
    allowedActions: Array.isArray(input.policy.allowedActions)
      ? input.policy.allowedActions
          .filter((a) => a && typeof a.key === 'string' && typeof a.label === 'string')
          .map((a) => ({
            key: a.key.slice(0, 64),
            label: a.label.trim().slice(0, 200),
            description: typeof a.description === 'string' ? a.description.slice(0, 300) : '',
            enabled: Boolean(a.enabled),
          }))
      : current.allowedActions,
    forbiddenRules: Array.isArray(input.policy.forbiddenRules)
      ? input.policy.forbiddenRules
          .filter((r) => r && typeof r.id === 'string' && typeof r.label === 'string')
          .map((r) => ({
            id: r.id.slice(0, 64),
            label: r.label.trim().slice(0, 240),
            enabled: Boolean(r.enabled),
            isSystem: Boolean(r.isSystem),
          }))
      : current.forbiddenRules,
    autonomyMode: input.policy.autonomyMode || current.autonomyMode,
    useDefaultProfile:
      typeof input.policy.useDefaultProfile === 'boolean'
        ? input.policy.useDefaultProfile
        : current.useDefaultProfile ?? true,
    customProfileDocIds: Array.isArray(input.policy.customProfileDocIds)
      ? input.policy.customProfileDocIds
          .filter((x): x is string => typeof x === 'string')
          .slice(0, 30)
      : current.customProfileDocIds || [],
    customPersonaNote:
      typeof input.policy.customPersonaNote === 'string'
        ? input.policy.customPersonaNote.slice(0, 1000)
        : current.customPersonaNote,
    channelAccess: sanitizedChannelAccess,
    docAccessMode: input.policy.docAccessMode || current.docAccessMode,
    allowedDocIds: Array.isArray(input.policy.allowedDocIds)
      ? input.policy.allowedDocIds.filter((x): x is string => typeof x === 'string').slice(0, 100)
      : current.allowedDocIds,
    deniedDocIds: Array.isArray(input.policy.deniedDocIds)
      ? input.policy.deniedDocIds.filter((x): x is string => typeof x === 'string').slice(0, 100)
      : current.deniedDocIds || [],
    channelDocOverrides:
      input.policy.channelDocOverrides && typeof input.policy.channelDocOverrides === 'object'
        ? input.policy.channelDocOverrides
        : current.channelDocOverrides || {},
    enabledToolKeys: Array.isArray(input.policy.enabledToolKeys)
      ? input.policy.enabledToolKeys.filter((x): x is string => typeof x === 'string').slice(0, 60)
      : current.enabledToolKeys,
    toolExecutionModes:
      input.policy.toolExecutionModes && typeof input.policy.toolExecutionModes === 'object'
        ? input.policy.toolExecutionModes
        : current.toolExecutionModes || {},
    toolAssetBindings:
      input.policy.toolAssetBindings && typeof input.policy.toolAssetBindings === 'object'
        ? input.policy.toolAssetBindings
        : current.toolAssetBindings || {},
    sensitiveAccess: input.policy.sensitiveAccess || current.sensitiveAccess,
    updatedAt: now,
  };

  await db
    .collection<AgentPolicyDoc>('agent_policies')
    .updateOne({ userId: input.userId, agentId: input.agent.id }, { $set: next }, { upsert: true });

  // Two-way sync: reflect channelAccess back onto platform_connections.assignedAgentIds
  if (input.policy.channelAccess) {
    const connCol = db.collection<StoredPlatformConnection>('platform_connections');
    const userConns = await connCol.find({ userId: input.userId }).toArray();
    for (const c of userConns) {
      const level = next.channelAccess[c.id];
      if (!level) continue;
      const hasAgent = (c.assignedAgentIds || []).includes(input.agent.id);
      if (level !== 'none' && !hasAgent) {
        await connCol.updateOne(
          { userId: input.userId, id: c.id },
          { $addToSet: { assignedAgentIds: input.agent.id }, $set: { updatedAt: now } }
        );
      } else if (level === 'none' && hasAgent) {
        await connCol.updateOne(
          { userId: input.userId, id: c.id },
          { $pull: { assignedAgentIds: input.agent.id }, $set: { updatedAt: now } }
        );
      }
    }
  }

  return next;
}

// ======================== AGENT SCHEDULED TASKS (CRON / TIMERS) ========================
export async function listScheduledTasks(filter: {
  userId: string;
  agentId?: string;
  connectionId?: string;
}): Promise<AgentScheduledTask[]> {
  const db = await getDb();
  const query: Record<string, unknown> = { userId: filter.userId };
  if (filter.agentId) query.agentId = filter.agentId;
  if (filter.connectionId) query.connectionId = filter.connectionId;
  const docs = await db
    .collection<AgentScheduledTask>('agent_scheduled_tasks')
    .find(query)
    .sort({ createdAt: -1 })
    .toArray();
  return docs.map(stripMongoId);
}

export async function getScheduledTaskById(
  userId: string,
  taskId: string
): Promise<AgentScheduledTask | null> {
  const db = await getDb();
  const doc = await db
    .collection<AgentScheduledTask>('agent_scheduled_tasks')
    .findOne({ userId, id: taskId });
  return doc ? stripMongoId(doc) : null;
}

export async function createScheduledTask(
  input: Omit<
    AgentScheduledTask,
    'id' | 'timezone' | 'runCount' | 'nextRunAt' | 'createdAt' | 'updatedAt'
  >
): Promise<AgentScheduledTask> {
  const db = await getDb();
  const now = new Date().toISOString();
  const base: AgentScheduledTask = {
    ...input,
    id: `SCH-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    timezone: 'Asia/Ho_Chi_Minh',
    runCount: 0,
    nextRunAt: computeNextRunAt(input),
    createdAt: now,
    updatedAt: now,
  };
  await db.collection<AgentScheduledTask>('agent_scheduled_tasks').insertOne(base);
  return base;
}

export async function updateScheduledTask(
  userId: string,
  taskId: string,
  patch: Partial<Omit<AgentScheduledTask, 'id' | 'userId' | 'createdAt'>>
): Promise<AgentScheduledTask | null> {
  const db = await getDb();
  const col = db.collection<AgentScheduledTask>('agent_scheduled_tasks');
  const existing = await col.findOne({ userId, id: taskId });
  if (!existing) return null;

  // Strip undefined keys so partial PATCH calls never wipe existing fields
  const definedPatch = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined)
  ) as Partial<Omit<AgentScheduledTask, 'id' | 'userId' | 'createdAt'>>;

  const merged: AgentScheduledTask = {
    ...stripMongoId(existing),
    ...definedPatch,
    updatedAt: new Date().toISOString(),
  };
  // Recompute nextRunAt whenever schedule fields or enabled flag changed (unless explicitly provided)
  if (!('nextRunAt' in definedPatch)) {
    merged.nextRunAt = computeNextRunAt(merged);
  }

  await col.updateOne({ userId, id: taskId }, { $set: merged });
  return merged;
}

export async function deleteScheduledTask(userId: string, taskId: string): Promise<boolean> {
  const db = await getDb();
  const res = await db
    .collection<AgentScheduledTask>('agent_scheduled_tasks')
    .deleteOne({ userId, id: taskId });
  return res.deletedCount > 0;
}

export async function listDueScheduledTasks(nowIso: string): Promise<AgentScheduledTask[]> {
  const db = await getDb();
  const docs = await db
    .collection<AgentScheduledTask>('agent_scheduled_tasks')
    .find({
      enabled: true,
      nextRunAt: { $lte: nowIso },
    })
    .limit(25)
    .toArray();
  return docs.map(stripMongoId);
}

export async function updateConnectionStatusByStaff(input: {
  connectionId: string;
  status: PlatformConnection['status'];
  adminNote?: string;
  actor: SaaSUser;
}): Promise<PlatformConnection | null> {
  const db = await getDb();
  const col = db.collection<StoredPlatformConnection>('platform_connections');
  await col.updateOne(
    { id: input.connectionId },
    {
      $set: {
        status: input.status,
        adminNote: input.adminNote?.trim() || undefined,
        updatedAt: new Date().toISOString(),
      },
    }
  );
  await recordAuditLog({
    actor: input.actor,
    action: 'update_platform_connection',
    target: input.connectionId,
    detail: `status=${input.status}`,
  });
  const updated = await col.findOne({ id: input.connectionId });
  return updated ? sanitizeConnection(updated) : null;
}

// ======================== MULTI-TEMPLATE WORKFLOWS ========================
export async function listUserWorkflowTemplates(userId: string): Promise<AgentWorkflowTemplate[]> {
  const db = await getDb();
  const docs = await db
    .collection<AgentWorkflowTemplate>('agent_workflow_templates')
    .find({ userId })
    .sort({ updatedAt: -1 })
    .toArray();
  return docs.map(stripMongoId);
}

export async function createUserWorkflowTemplate(input: {
  userId: string;
  name: string;
  description?: string;
  nodes?: WorkflowNode[];
  edges?: WorkflowEdge[];
  targetConnectionIds?: string[];
  docScopeMode?: 'all-active' | 'selected';
  allowedDocIds?: string[];
  memoryBudgetTokens?: 16000 | 32000 | 64000 | 128000;
  replyPacingMode?: 'instant' | 'natural' | 'patient';
  operatingSchedule?: OperatingSchedule;
}): Promise<AgentWorkflowTemplate> {
  const db = await getDb();
  const col = db.collection<AgentWorkflowTemplate>('agent_workflow_templates');
  const now = new Date().toISOString();
  const doc: AgentWorkflowTemplate = {
    id: `TPL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    userId: input.userId,
    name: input.name.trim() || 'Quy trình phối hợp mới',
    description: input.description?.trim() || '',
    nodes: (input.nodes ?? []).slice(0, 60),
    edges: (input.edges ?? []).slice(0, 120),
    targetConnectionIds: Array.from(new Set(input.targetConnectionIds ?? [])).slice(0, 100),
    docScopeMode: input.docScopeMode === 'selected' ? 'selected' : 'all-active',
    allowedDocIds: Array.from(new Set(input.allowedDocIds ?? [])).slice(0, 100),
    operatingSchedule: input.operatingSchedule || '24-7',
    isRunning: false,
    runCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  await col.insertOne(doc);
  return doc;
}

export async function updateUserWorkflowTemplate(input: {
  userId: string;
  id: string;
  name?: string;
  description?: string;
  nodes?: WorkflowNode[];
  edges?: WorkflowEdge[];
  targetConnectionIds?: string[];
  docScopeMode?: 'all-active' | 'selected';
  allowedDocIds?: string[];
  memoryBudgetTokens?: 16000 | 32000 | 64000 | 128000;
  replyPacingMode?: 'instant' | 'natural' | 'patient';
  operatingSchedule?: OperatingSchedule;
}): Promise<AgentWorkflowTemplate | null> {
  const db = await getDb();
  const col = db.collection<AgentWorkflowTemplate>('agent_workflow_templates');
  const current = await col.findOne({ userId: input.userId, id: input.id });
  if (!current) return null;

  const updates: Partial<AgentWorkflowTemplate> = {
    updatedAt: new Date().toISOString(),
  };
  if (typeof input.name === 'string' && input.name.trim()) updates.name = input.name.trim();
  if (typeof input.description === 'string') updates.description = input.description.trim();
  if (Array.isArray(input.targetConnectionIds)) {
    updates.targetConnectionIds = Array.from(new Set(input.targetConnectionIds)).slice(0, 100);
  }
  if (input.docScopeMode === 'all-active' || input.docScopeMode === 'selected') {
    updates.docScopeMode = input.docScopeMode;
  }
  if (Array.isArray(input.allowedDocIds)) {
    updates.allowedDocIds = Array.from(new Set(input.allowedDocIds)).slice(0, 100);
  }
  if (
    input.operatingSchedule === '24-7' ||
    input.operatingSchedule === 'after-hours' ||
    input.operatingSchedule === 'business-hours'
  ) {
    updates.operatingSchedule = input.operatingSchedule;
  }
  if (Array.isArray(input.nodes)) updates.nodes = input.nodes.slice(0, 60);
  if (Array.isArray(input.edges)) updates.edges = input.edges.slice(0, 120);

  await col.updateOne({ userId: input.userId, id: input.id }, { $set: updates });
  const updated = await col.findOne({ userId: input.userId, id: input.id });
  return updated ? stripMongoId(updated) : null;
}

export async function setWorkflowTemplatesRunningState(input: {
  userId: string;
  templateIds: string[];
  isRunning: boolean;
}): Promise<AgentWorkflowTemplate[]> {
  const db = await getDb();
  const col = db.collection<AgentWorkflowTemplate>('agent_workflow_templates');
  const ids = Array.from(new Set(input.templateIds.filter((x) => x.trim().length > 0)));
  if (ids.length > 0) {
    const now = new Date().toISOString();
    if (input.isRunning) {
      await col.updateMany(
        { userId: input.userId, id: { $in: ids } },
        {
          $set: { isRunning: true, lastStartedAt: now, updatedAt: now },
          $inc: { runCount: 1 },
        }
      );
    } else {
      await col.updateMany(
        { userId: input.userId, id: { $in: ids } },
        {
          $set: { isRunning: false, updatedAt: now },
        }
      );
    }
  }
  return listUserWorkflowTemplates(input.userId);
}

export async function deleteUserWorkflowTemplate(userId: string, id: string): Promise<boolean> {
  const db = await getDb();
  const res = await db
    .collection<AgentWorkflowTemplate>('agent_workflow_templates')
    .deleteOne({ userId, id });
  return res.deletedCount > 0;
}

/**
 * Finds the highest-priority running workflow template scoped to a specific connectionId
 * (matches either targetConnectionIds OR a platform node placed on the Canvas).
 */
export async function findActiveTemplateForConnection(
  userId: string,
  connectionId: string
): Promise<AgentWorkflowTemplate | null> {
  const db = await getDb();
  const docs = await db
    .collection<AgentWorkflowTemplate>('agent_workflow_templates')
    .find({
      userId,
      isRunning: true,
      $or: [
        { targetConnectionIds: connectionId },
        { nodes: { $elemMatch: { kind: 'platform', refId: connectionId } } },
      ],
    })
    .sort({ lastStartedAt: -1, updatedAt: -1 })
    .limit(1)
    .toArray();
  return docs[0] ? stripMongoId(docs[0]) : null;
}

export interface AgentTemplateUsageSummary {
  id: string;
  name: string;
  isRunning: boolean;
  operatingSchedule: OperatingSchedule;
  targetConnectionIds: string[];
  overrideLabels: string[];
}

export async function listTemplatesUsingAgent(
  userId: string,
  agentId: string
): Promise<AgentTemplateUsageSummary[]> {
  const templates = await listUserWorkflowTemplates(userId);
  const out: AgentTemplateUsageSummary[] = [];
  for (const tpl of templates) {
    const node = tpl.nodes.find((n) => n.kind === 'agent' && n.refId === agentId);
    if (!node) continue;
    out.push({
      id: tpl.id,
      name: tpl.name,
      isRunning: Boolean(tpl.isRunning),
      operatingSchedule: tpl.operatingSchedule || '24-7',
      targetConnectionIds: tpl.targetConnectionIds || [],
      overrideLabels: getNodeOverrideLabels(node.nodeConfig),
    });
  }
  return out;
}

// ======================== PRICING CONFIG CMS (NO SILENT INSERT) ========================
export async function getPricingConfig(): Promise<PricingConfigDoc> {
  const db = await getDb();
  const existing = await db.collection<PricingConfigDoc>('pricing_config').findOne({ key: 'default' });
  if (existing) return stripMongoId(existing);

  // Return baseline schema in-memory without writing to DB until Admin explicitly saves
  return {
    key: 'default',
    freeMonthlyTokenLabel: FREE_PLAN.tokenLimit,
    freePriceDisplay: FREE_PLAN.priceDisplay,
    mythosCycles: MYTHOS_CYCLES,
    updatedAt: '',
  };
}

export async function updatePricingConfig(
  updates: {
    freeMonthlyTokenLabel?: string;
    mythosCycles: MythosCycleConfig[];
  },
  actor: SaaSUser
): Promise<PricingConfigDoc> {
  const db = await getDb();
  const col = db.collection<PricingConfigDoc>('pricing_config');
  const current = await getPricingConfig();
  const next: PricingConfigDoc = {
    ...current,
    freeMonthlyTokenLabel: updates.freeMonthlyTokenLabel || current.freeMonthlyTokenLabel,
    mythosCycles: updates.mythosCycles,
    updatedAt: new Date().toISOString(),
  };
  await col.updateOne({ key: 'default' }, { $set: next }, { upsert: true });
  await recordAuditLog({
    actor,
    action: 'update_pricing_config',
    target: 'pricing_config',
    detail: next.mythosCycles.map((c) => `${c.id}:${c.monthlyPriceVnd}`).join(', '),
  });
  return next;
}

// ======================== POLICIES CMS (100% DB-ONLY, ZERO AUTO-RESEED) ========================
export async function listPolicies(): Promise<PolicyDoc[]> {
  const db = await getDb();
  const docs = await db.collection<PolicyDoc>('policies').find({}).sort({ slug: 1 }).toArray();
  return docs.map(stripMongoId);
}

export async function updatePolicy(
  slug: PolicyDoc['slug'],
  updates: { title: string; subtitle: string; content: string },
  actor: SaaSUser
): Promise<PolicyDoc | null> {
  const db = await getDb();
  const col = db.collection<PolicyDoc>('policies');
  const now = new Date().toISOString();
  await col.updateOne(
    { slug },
    {
      $set: {
        slug,
        title: updates.title.trim(),
        subtitle: updates.subtitle.trim(),
        content: updates.content.trim(),
        updatedAt: now,
      },
    },
    { upsert: true }
  );
  await recordAuditLog({
    actor,
    action: 'update_policy',
    target: slug,
    detail: updates.title,
  });
  const updated = await col.findOne({ slug });
  return updated ? stripMongoId(updated) : null;
}
