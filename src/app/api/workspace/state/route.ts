import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getAuthenticatedUser } from '@/lib/auth';
import {
  FREE_MONTHLY_TOKEN_LIMIT,
  sanitizeUser,
  updateUser,
  type KnowledgeDoc,
} from '@/lib/saasStore';
import { listAgentRoles } from '@/lib/cmsStore';
import type { BillingCycleId } from '@/data/pricing';

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });
  }
  return NextResponse.json({ ok: true, user: sanitizeUser(user) });
}

export async function PATCH(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const action = body.action as string;

    if (action === 'toggle-agent') {
      const agentId = typeof body.agentId === 'string' ? body.agentId : '';
      const allAgents = await listAgentRoles();
      const agent = allAgents.find((a) => a.id === agentId);
      if (!agent) {
        return NextResponse.json({ error: 'Không tìm thấy vị trí AI' }, { status: 404 });
      }

      if (user.plan === 'free' && agent.tier !== 'free-core') {
        return NextResponse.json(
          {
            error: `Vị trí ${agent.id} (${agent.title}) thuộc gói Mythos. Nâng cấp lên Mythos để kích hoạt.`,
            requiresMythos: true,
          },
          { status: 403 }
        );
      }

      const updated = await updateUser(user.id, (u) => {
        const exists = u.activeAgentIds.includes(agentId);
        return {
          ...u,
          activeAgentIds: exists
            ? u.activeAgentIds.filter((id) => id !== agentId)
            : [...u.activeAgentIds, agentId],
        };
      });

      return NextResponse.json({ ok: true, user: updated ? sanitizeUser(updated) : null });
    }

    if (action === 'add-doc') {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const content = typeof body.content === 'string' ? body.content.trim() : '';
      const category = body.category as KnowledgeDoc['category'];
      const kind: KnowledgeDoc['kind'] =
        body.kind === 'agent-custom' ? 'agent-custom' : 'knowledge';
      const targetAgentIds = Array.isArray(body.targetAgentIds)
        ? body.targetAgentIds.map(String).slice(0, 20)
        : undefined;

      if (title.length < 2 || content.length < 10) {
        return NextResponse.json(
          { error: 'Vui lòng nhập tiêu đề và nội dung tài liệu (tối thiểu 10 ký tự).' },
          { status: 400 }
        );
      }

      const newDoc: KnowledgeDoc = {
        id: `doc_${crypto.randomUUID().slice(0, 8)}`,
        title,
        kind,
        category: category || (kind === 'agent-custom' ? 'sop-noi-quy' : 'khac'),
        content,
        active: body.active !== false,
        targetAgentIds,
        fileType: kind === 'agent-custom' ? 'md' : 'manual',
        fileSizeBytes: Buffer.byteLength(content, 'utf8'),
        updatedAt: new Date().toISOString(),
      };

      const updated = await updateUser(user.id, (u) => ({
        ...u,
        knowledgeDocs: [newDoc, ...u.knowledgeDocs],
      }));

      return NextResponse.json({ ok: true, doc: newDoc, user: updated ? sanitizeUser(updated) : null });
    }

    if (action === 'update-doc') {
      const docId = typeof body.docId === 'string' ? body.docId : '';
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const content = typeof body.content === 'string' ? body.content.trim() : '';
      if (!docId || title.length < 2 || content.length < 10) {
        return NextResponse.json({ error: 'Thiếu dữ liệu cập nhật tài liệu.' }, { status: 400 });
      }
      const updated = await updateUser(user.id, (u) => ({
        ...u,
        knowledgeDocs: u.knowledgeDocs.map((d) =>
          d.id === docId
            ? {
                ...d,
                title,
                content,
                targetAgentIds: Array.isArray(body.targetAgentIds)
                  ? body.targetAgentIds.map(String).slice(0, 20)
                  : d.targetAgentIds,
                fileSizeBytes: Buffer.byteLength(content, 'utf8'),
                updatedAt: new Date().toISOString(),
              }
            : d
        ),
      }));
      return NextResponse.json({ ok: true, user: updated ? sanitizeUser(updated) : null });
    }

    if (action === 'toggle-doc-active') {
      const docId = typeof body.docId === 'string' ? body.docId : '';
      const updated = await updateUser(user.id, (u) => ({
        ...u,
        knowledgeDocs: u.knowledgeDocs.map((d) =>
          d.id === docId ? { ...d, active: d.active === false ? true : false } : d
        ),
      }));
      return NextResponse.json({ ok: true, user: updated ? sanitizeUser(updated) : null });
    }

    if (action === 'delete-doc') {
      const docId = typeof body.docId === 'string' ? body.docId : '';
      const updated = await updateUser(user.id, (u) => ({
        ...u,
        knowledgeDocs: u.knowledgeDocs.filter((d) => d.id !== docId),
      }));
      return NextResponse.json({ ok: true, user: updated ? sanitizeUser(updated) : null });
    }

    if (action === 'update-profile') {
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
      const businessName = typeof body.businessName === 'string' ? body.businessName.trim() : '';
      const businessModel =
        body.businessModel === 'ca-nhan' ||
        body.businessModel === 'ho-kinh-doanh' ||
        body.businessModel === 'doanh-nghiep'
          ? body.businessModel
          : user.businessModel;

      if (fullName.length < 2 || businessName.length < 2) {
        return NextResponse.json(
          { error: 'Họ tên và tên doanh nghiệp cần tối thiểu 2 ký tự.' },
          { status: 400 }
        );
      }

      const updated = await updateUser(user.id, (u) => ({
        ...u,
        fullName,
        businessName,
        businessModel,
      }));
      return NextResponse.json({ ok: true, user: updated ? sanitizeUser(updated) : null });
    }

    if (action === 'switch-plan') {
      const targetPlan = body.plan === 'mythos' ? 'mythos' : 'free';
      const billingCycle: BillingCycleId =
        body.billingCycle === '1m' ||
        body.billingCycle === '3m' ||
        body.billingCycle === '6m' ||
        body.billingCycle === '1y'
          ? body.billingCycle
          : user.billingCycle;

      const updated = await updateUser(user.id, (u) => ({
        ...u,
        plan: targetPlan,
        billingCycle,
        monthlyTokenLimit: targetPlan === 'free' ? FREE_MONTHLY_TOKEN_LIMIT : null,
      }));

      return NextResponse.json({ ok: true, user: updated ? sanitizeUser(updated) : null });
    }

    return NextResponse.json({ error: 'Hành động không hợp lệ' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật dữ liệu.' }, { status: 400 });
  }
}
