'use client';

import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { TicketHelpdeskBoard } from '@/components/shared/TicketHelpdeskBoard';

export default function WorkspaceSupportPage() {
  const { user } = useWorkspace();
  return <TicketHelpdeskBoard mode="client" currentUserEmail={user.email} />;
}
