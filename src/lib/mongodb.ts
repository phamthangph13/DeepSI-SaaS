import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, type Db } from 'mongodb';

const globalForMongo = globalThis as unknown as {
  _mongoUri?: string;
  _mongoClientPromise?: Promise<MongoClient>;
  _mongoIndexesReady?: Promise<void>;
};

function readEnvLocalKey(key: string): string | undefined {
  if (process.env.NODE_ENV === 'production') return undefined;
  try {
    const envPath = path.join(process.cwd(), '.env.local');
    if (!fs.existsSync(envPath)) return undefined;
    const raw = fs.readFileSync(envPath, 'utf8');
    const match = raw.match(new RegExp(`^${key}=(.*)$`, 'm'));
    return match?.[1]?.trim().replace(/^["']|["']$/g, '');
  } catch {
    return undefined;
  }
}

function getMongoUri(): string {
  const uri = readEnvLocalKey('MONGODB_URI') || process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not configured in environment variables.');
  }
  return uri;
}

export async function getMongoClient(): Promise<MongoClient> {
  const uri = getMongoUri();

  // If MONGODB_URI changed or wasn't recorded yet, reset cached connection
  if (globalForMongo._mongoUri !== uri) {
    globalForMongo._mongoClientPromise = undefined;
    globalForMongo._mongoIndexesReady = undefined;
  }

  if (!globalForMongo._mongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
    globalForMongo._mongoUri = uri;
    globalForMongo._mongoClientPromise = client.connect().catch((err) => {
      // Never cache a rejected connection promise
      globalForMongo._mongoClientPromise = undefined;
      globalForMongo._mongoIndexesReady = undefined;
      throw err;
    });
  }

  return globalForMongo._mongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  const dbName = process.env.MONGODB_DB || 'deepsi_saas';
  const db = client.db(dbName);

  if (!globalForMongo._mongoIndexesReady) {
    globalForMongo._mongoIndexesReady = ensureIndexes(db).catch((err) => {
      globalForMongo._mongoIndexesReady = undefined;
      throw err;
    });
  }
  await globalForMongo._mongoIndexesReady;
  return db;
}

async function ensureIndexes(db: Db): Promise<void> {
  // Drop legacy 1-account-per-platform unique index so clients can connect multiple Fanpages/Shops/Sheets
  await db
    .collection('platform_connections')
    .dropIndex('userId_1_platformId_1')
    .catch(() => undefined);

  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('pending_registrations').createIndex({ email: 1 }, { unique: true }),
    db.collection('pending_registrations').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('otp_challenges').createIndex({ email: 1, purpose: 1 }, { unique: true }),
    db.collection('otp_challenges').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('sessions').createIndex({ tokenHash: 1 }, { unique: true }),
    db.collection('sessions').createIndex({ userId: 1 }),
    db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('support_tickets').createIndex({ userId: 1, createdAt: -1 }),
    db.collection('support_tickets').createIndex({ status: 1, createdAt: -1 }),
    db.collection('audit_logs').createIndex({ createdAt: -1 }),
    db.collection('agent_roles').createIndex({ id: 1 }, { unique: true }),
    db.collection('agent_roles').createIndex({ slug: 1 }, { unique: true }),
    db.collection('platforms').createIndex({ id: 1 }, { unique: true }),
    db.collection('platform_connections').createIndex({ id: 1 }, { unique: true }),
    db.collection('platform_connections').createIndex({ userId: 1, platformId: 1 }),
    db.collection('platform_connections').createIndex({ status: 1, updatedAt: -1 }),
    db.collection('agent_workflow_templates').createIndex({ userId: 1, id: 1 }, { unique: true }),
    db.collection('agent_workflow_templates').createIndex({ userId: 1, updatedAt: -1 }),
    db.collection('conversation_threads').createIndex({ id: 1 }, { unique: true }),
    db.collection('conversation_threads').createIndex(
      { userId: 1, connectionId: 1, customerId: 1 },
      { unique: true }
    ),
    db.collection('conversation_threads').createIndex({ userId: 1, updatedAt: -1 }),
    db.collection('conversation_threads').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('conversation_messages').createIndex({ threadId: 1, seq: 1 }, { unique: true }),
    db.collection('conversation_messages').createIndex({ threadId: 1, compacted: 1, seq: 1 }),
    db.collection('conversation_messages').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('inbound_turn_buckets').createIndex({ key: 1 }, { unique: true }),
    db.collection('inbound_turn_buckets').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('social_automation_events').createIndex({ userId: 1, createdAt: -1 }),
    db.collection('agent_policies').createIndex({ userId: 1, agentId: 1 }, { unique: true }),
    db.collection('agent_scheduled_tasks').createIndex({ userId: 1, agentId: 1 }),
    db.collection('agent_scheduled_tasks').createIndex({ enabled: 1, nextRunAt: 1 }),
    db.collection('policies').createIndex({ slug: 1 }, { unique: true }),
  ]);
}
