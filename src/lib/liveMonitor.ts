import crypto from 'node:crypto';
import { getDb } from '@/lib/mongodb';

export type LiveRunStage =
  | 'customer_arrived'
  | 'thinking'
  | 'tool_calling'
  | 'handoff'
  | 'waiting_approval'
  | 'replied'
  | 'skipped'
  | 'failed';

export type LiveRunChannelFamily =
  | 'facebook'
  | 'instagram'
  | 'zalo'
  | 'telegram'
  | 'scheduled'
  | 'simulator';

export interface LiveRunStep {
  at: string;
  stage: LiveRunStage;
  agentId: string;
  agentTitle: string;
  toolKey?: string;
  targetAgentId?: string;
  description: string;
}

export interface AgentLiveRunDoc {
  id: string;
  userId: string;
  status: 'running' | 'waiting_approval' | 'completed' | 'failed' | 'skipped';
  stage: LiveRunStage;
  channelFamily: LiveRunChannelFamily;
  channelLabel: string;
  customerId: string;
  customerName: string;
  incomingText: string;
  currentAgentId: string;
  currentAgentTitle: string;
  previousAgentId?: string;
  activeToolKey?: string;
  activityText: string;
  replyPreview?: string;
  templateId?: string;
  templateName?: string;
  totalTokens: number;
  isSimulation?: boolean;
  steps: LiveRunStep[];
  createdAt: string;
  updatedAt: string;
  expiresAt?: Date;
}

let ttlIndexEnsured = false;

async function ensureTtlIndex() {
  if (ttlIndexEnsured) return;
  ttlIndexEnsured = true;
  try {
    const db = await getDb();
    await db
      .collection('agent_live_runs')
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  } catch {
    // Best-effort TTL creation
  }
}

function stripMongoFields(
  doc: AgentLiveRunDoc & { _id?: unknown }
): Omit<AgentLiveRunDoc, 'expiresAt'> {
  const { _id: _omitId, expiresAt: _omitExp, ...rest } = doc;
  void _omitId;
  void _omitExp;
  return rest;
}

export async function startLiveRun(input: {
  userId: string;
  channelFamily: LiveRunChannelFamily;
  channelLabel: string;
  customerId: string;
  customerName: string;
  incomingText: string;
  agentId: string;
  agentTitle: string;
  templateId?: string;
  templateName?: string;
  isSimulation?: boolean;
}): Promise<string> {
  await ensureTtlIndex();
  const now = new Date();
  const iso = now.toISOString();
  const id = `RUN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const cleanMsg = input.incomingText.trim().slice(0, 260);
  const firstActivity = `Khách vừa nhắn từ ${input.channelLabel}: "${cleanMsg.slice(0, 70)}${cleanMsg.length > 70 ? '…' : ''}"`;

  const doc: AgentLiveRunDoc = {
    id,
    userId: input.userId,
    status: 'running',
    stage: 'customer_arrived',
    channelFamily: input.channelFamily,
    channelLabel: input.channelLabel,
    customerId: input.customerId,
    customerName: input.customerName,
    incomingText: cleanMsg,
    currentAgentId: input.agentId,
    currentAgentTitle: input.agentTitle,
    activityText: firstActivity,
    templateId: input.templateId,
    templateName: input.templateName,
    totalTokens: 0,
    isSimulation: Boolean(input.isSimulation),
    steps: [
      {
        at: iso,
        stage: 'customer_arrived',
        agentId: input.agentId,
        agentTitle: input.agentTitle,
        description: firstActivity,
      },
    ],
    createdAt: iso,
    updatedAt: iso,
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
  };

  try {
    const db = await getDb();
    await db.collection<AgentLiveRunDoc>('agent_live_runs').insertOne(doc);
  } catch {
    // Telemetry must never block core AI execution
  }
  return id;
}

export async function pushLiveRunStep(
  runId: string | null,
  input: {
    stage: LiveRunStage;
    status?: AgentLiveRunDoc['status'];
    agentId: string;
    agentTitle: string;
    previousAgentId?: string;
    activeToolKey?: string;
    targetAgentId?: string;
    description: string;
    replyPreview?: string;
    totalTokens?: number;
  }
): Promise<void> {
  if (!runId) return;
  const iso = new Date().toISOString();
  const step: LiveRunStep = {
    at: iso,
    stage: input.stage,
    agentId: input.agentId,
    agentTitle: input.agentTitle,
    toolKey: input.activeToolKey,
    targetAgentId: input.targetAgentId,
    description: input.description,
  };

  const setFields: Record<string, unknown> = {
    stage: input.stage,
    currentAgentId: input.agentId,
    currentAgentTitle: input.agentTitle,
    activityText: input.description,
    updatedAt: iso,
  };
  if (input.status) setFields.status = input.status;
  if (input.previousAgentId !== undefined) setFields.previousAgentId = input.previousAgentId;
  setFields.activeToolKey = input.activeToolKey || null;
  if (input.replyPreview !== undefined) setFields.replyPreview = input.replyPreview.slice(0, 400);
  if (typeof input.totalTokens === 'number') setFields.totalTokens = input.totalTokens;

  try {
    const db = await getDb();
    await db.collection<AgentLiveRunDoc>('agent_live_runs').updateOne(
      { id: runId },
      {
        $set: setFields,
        $push: { steps: { $each: [step], $slice: -25 } },
      }
    );
  } catch {
    // Best-effort live telemetry
  }
}

export async function listUserLiveRuns(
  userId: string,
  limit = 25
): Promise<Array<Omit<AgentLiveRunDoc, 'expiresAt'>>> {
  const db = await getDb();
  const col = db.collection<AgentLiveRunDoc>('agent_live_runs');
  const staleCutoffIso = new Date(Date.now() - 65 * 1000).toISOString();

  // Lazily expire zombie runs interrupted by serverless 60s timeout
  await col
    .updateMany(
      { userId, status: 'running', updatedAt: { $lt: staleCutoffIso } },
      {
        $set: {
          status: 'failed',
          stage: 'failed',
          activeToolKey: undefined,
          activityText: 'Quá thời gian xử lý (> 65s) — đã tự động giải phóng.',
        },
      }
    )
    .catch(() => undefined);

  const docs = await col
    .find({ userId })
    .sort({ updatedAt: -1 })
    .limit(limit)
    .toArray();
  return docs.map(stripMongoFields);
}
