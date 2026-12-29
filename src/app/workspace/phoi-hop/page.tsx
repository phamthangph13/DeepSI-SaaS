'use client';

import { useEffect, useState } from 'react';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { AgentWorkflowCanvas } from '@/components/workspace/AgentWorkflowCanvas';
import type { DynamicAgentRole, PlatformConnection } from '@/lib/cmsStore';

export default function WorkspaceCoordinationPage() {
  const { user } = useWorkspace();
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [agents, setAgents] = useState<DynamicAgentRole[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/workspace/platforms');
      if (!active || !res.ok) return;
      const data = await res.json();
      setConnections(data.connections ?? []);
      setAgents(data.agents ?? []);
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <AgentWorkflowCanvas
      connections={connections}
      agents={agents}
      activeAgentIds={user.activeAgentIds}
      knowledgeDocs={user.knowledgeDocs}
    />
  );
}
