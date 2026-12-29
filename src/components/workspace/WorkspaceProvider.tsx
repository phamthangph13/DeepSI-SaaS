'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import type { KnowledgeDoc, AgentRunLog, PlanTier, UserRole, UserStatus } from '@/lib/saasStore';
import type { BillingCycleId } from '@/data/pricing';
import type { BusinessModelId } from '@/data/agents';

export interface WorkspaceUserView {
  id: string;
  fullName: string;
  contact: string;
  email: string;
  businessName: string;
  businessModel: BusinessModelId;
  plan: PlanTier;
  billingCycle: BillingCycleId;
  role: UserRole;
  status: UserStatus;
  tokensUsedThisMonth: number;
  monthlyTokenLimit: number | null;
  activeAgentIds: string[];
  knowledgeDocs: KnowledgeDoc[];
  runLogs: AgentRunLog[];
  createdAt: string;
}

interface WorkspaceContextValue {
  user: WorkspaceUserView;
  setUser: (u: WorkspaceUserView) => void;
  refreshUser: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  initialUser,
  children,
}: {
  initialUser: WorkspaceUserView;
  children: ReactNode;
}) {
  const [user, setUser] = useState<WorkspaceUserView>(initialUser);

  const refreshUser = async () => {
    const res = await fetch('/api/workspace/state');
    if (res.ok) {
      const data = await res.json();
      if (data.user) setUser(data.user);
    }
  };

  return (
    <WorkspaceContext.Provider value={{ user, setUser, refreshUser }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
