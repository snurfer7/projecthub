import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { requireAnyPermission, requirePermission } from '../middleware/permissions';
import {
  formatCompanyDisplayName,
  formatContactName,
  resolveContactEmail,
  resolveContactLocationName,
} from '../services/bulkEmailPlaceholders';
import { enqueueBulkEmailCampaign } from '../services/bulkEmailDispatch';

const router = Router();
const prisma = new PrismaClient();

const MAX_RECIPIENTS = 1000;

const createdBySelect = { id: true, firstName: true, lastName: true, email: true };
const templateSelect = { id: true, name: true };


function recipientCounts(
  recipients: { status: string }[],
): { sent: number; failed: number; skipped: number; pending: number; total: number } {
  const counts = { sent: 0, failed: 0, skipped: 0, pending: 0, total: recipients.length };
  for (const r of recipients) {
    if (r.status === 'sent') counts.sent += 1;
    else if (r.status === 'failed') counts.failed += 1;
    else if (r.status === 'skipped') counts.skipped += 1;
    else counts.pending += 1;
  }
  return counts;
}

type CampaignRecipientRow = {
  id: number;
  campaignId: number;
  contactId: number | null;
  email: string;
  companyName: string;
  contactName: string;
  locationName: string;
  status: string;
  errorMessage: string | null;
  sentAt: Date | null;
};

function serializeCampaign(
  campaign: {
    id: number;
    subject: string;
    body: string;
    templateId: number | null;
    status: string;
    createdById: number;
    createdAt: Date;
    completedAt: Date | null;
    createdBy: { id: number; firstName: string; lastName: string; email: string };
    template: { id: number; name: string } | null;
    recipients?: { status: string }[] | CampaignRecipientRow[];
    _count?: { recipients: number };
  },
  includeRecipients: boolean,
) {
  const recipients = campaign.recipients ?? [];
  const counts =
    recipients.length > 0
      ? recipientCounts(recipients)
      : {
          sent: 0,
          failed: 0,
          skipped: 0,
          pending: 0,
          total: campaign._count?.recipients ?? 0,
        };

  return {
    id: campaign.id,
    subject: campaign.subject,
    body: campaign.body,
    templateId: campaign.templateId,
    status: campaign.status,
    createdById: campaign.createdById,
    createdAt: campaign.createdAt,
    completedAt: campaign.completedAt,
    createdBy: campaign.createdBy,
    template: campaign.template,
    recipientCounts: counts,
    ...(includeRecipients ? { recipients: recipients as CampaignRecipientRow[] } : {}),
  };
}

// ── Templates ──────────────────────────────────────────────

router.get(
  '/templates',
  authenticateToken,
  requireAnyPermission(['bulk-emails', 'bulk-emails.templates'], 'use'),
  async (_req: AuthRequest, res: Response) => {
    try {
      const items = await prisma.bulkEmailTemplate.findMany({
        orderBy: { updatedAt: 'desc' },
        include: { createdBy: { select: createdBySelect } },
      });
      res.json(items);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'テンプレート一覧の取得に失敗しました' });
    }
  },
);

router.post(
  '/templates',
  authenticateToken,
  requirePermission('bulk-emails.templates', 'input'),
  async (req: AuthRequest, res: Response) => {
    const { name, subject, body } = req.body ?? {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'テンプレート名は必須です' });
      return;
    }
    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      res.status(400).json({ error: '件名は必須です' });
      return;
    }
    try {
      const created = await prisma.bulkEmailTemplate.create({
        data: {
          name: name.trim(),
          subject: subject.trim(),
          body: typeof body === 'string' ? body : '',
          createdById: req.userId!,
        },
        include: { createdBy: { select: createdBySelect } },
      });
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'テンプレートの作成に失敗しました' });
    }
  },
);

router.get(
  '/templates/:id',
  authenticateToken,
  requirePermission('bulk-emails.templates', 'use'),
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      res.status(400).json({ error: '不正な ID です' });
      return;
    }
    try {
      const item = await prisma.bulkEmailTemplate.findUnique({
        where: { id },
        include: { createdBy: { select: createdBySelect } },
      });
      if (!item) {
        res.status(404).json({ error: 'テンプレートが見つかりません' });
        return;
      }
      res.json(item);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'テンプレートの取得に失敗しました' });
    }
  },
);

router.put(
  '/templates/:id',
  authenticateToken,
  requirePermission('bulk-emails.templates', 'input'),
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      res.status(400).json({ error: '不正な ID です' });
      return;
    }
    const { name, subject, body } = req.body ?? {};
    const data: { name?: string; subject?: string; body?: string } = {};
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ error: 'テンプレート名は必須です' });
        return;
      }
      data.name = name.trim();
    }
    if (subject !== undefined) {
      if (typeof subject !== 'string' || !subject.trim()) {
        res.status(400).json({ error: '件名は必須です' });
        return;
      }
      data.subject = subject.trim();
    }
    if (body !== undefined) {
      if (typeof body !== 'string') {
        res.status(400).json({ error: '本文の形式が不正です' });
        return;
      }
      data.body = body;
    }
    try {
      const existing = await prisma.bulkEmailTemplate.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ error: 'テンプレートが見つかりません' });
        return;
      }
      const updated = await prisma.bulkEmailTemplate.update({
        where: { id },
        data,
        include: { createdBy: { select: createdBySelect } },
      });
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'テンプレートの更新に失敗しました' });
    }
  },
);

router.delete(
  '/templates/:id',
  authenticateToken,
  requirePermission('bulk-emails.templates', 'input'),
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      res.status(400).json({ error: '不正な ID です' });
      return;
    }
    try {
      const existing = await prisma.bulkEmailTemplate.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ error: 'テンプレートが見つかりません' });
        return;
      }
      await prisma.bulkEmailTemplate.delete({ where: { id } });
      res.status(204).send();
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'テンプレートの削除に失敗しました' });
    }
  },
);

// ── Campaigns ──────────────────────────────────────────────

router.get(
  '/',
  authenticateToken,
  requirePermission('bulk-emails', 'use'),
  async (req: AuthRequest, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
    try {
      const [total, rows] = await Promise.all([
        prisma.bulkEmailCampaign.count(),
        prisma.bulkEmailCampaign.findMany({
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            createdBy: { select: createdBySelect },
            template: { select: templateSelect },
            recipients: { select: { status: true } },
          },
        }),
      ]);
      const items = rows.map((c) => serializeCampaign(c, false));
      res.json({
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: '配信履歴の取得に失敗しました' });
    }
  },
);

router.get(
  '/:id',
  authenticateToken,
  requirePermission('bulk-emails', 'use'),
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      res.status(400).json({ error: '不正な ID です' });
      return;
    }
    try {
      const campaign = await prisma.bulkEmailCampaign.findUnique({
        where: { id },
        include: {
          createdBy: { select: createdBySelect },
          template: { select: templateSelect },
          recipients: { orderBy: { id: 'asc' } },
        },
      });
      if (!campaign) {
        res.status(404).json({ error: '配信が見つかりません' });
        return;
      }
      res.json(serializeCampaign(campaign, true));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: '配信詳細の取得に失敗しました' });
    }
  },
);

router.post(
  '/',
  authenticateToken,
  requirePermission('bulk-emails', 'input'),
  async (req: AuthRequest, res: Response) => {
    const { subject, body, contactIds, templateId } = req.body ?? {};
    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      res.status(400).json({ error: '件名は必須です' });
      return;
    }
    if (typeof body !== 'string') {
      res.status(400).json({ error: '本文は必須です' });
      return;
    }
    if (!Array.isArray(contactIds) || contactIds.length === 0) {
      res.status(400).json({ error: '連絡先を1件以上選択してください' });
      return;
    }
    if (contactIds.length > MAX_RECIPIENTS) {
      res.status(400).json({ error: `一度に送信できる連絡先は最大 ${MAX_RECIPIENTS} 件です` });
      return;
    }
    const ids = [
      ...new Set(
        contactIds
          .map((x: unknown) => Number(x))
          .filter((n: number) => Number.isInteger(n) && n > 0),
      ),
    ];
    if (ids.length === 0) {
      res.status(400).json({ error: '連絡先を1件以上選択してください' });
      return;
    }
    if (ids.length > MAX_RECIPIENTS) {
      res.status(400).json({ error: `一度に送信できる連絡先は最大 ${MAX_RECIPIENTS} 件です` });
      return;
    }
    if (ids.length !== contactIds.length) {
      // duplicates removed is OK; invalid ids are not
      const invalid = contactIds.some(
        (x: unknown) => !Number.isInteger(Number(x)) || Number(x) < 1,
      );
      if (invalid) {
        res.status(400).json({ error: '連絡先 ID が不正です' });
        return;
      }
    }

    let resolvedTemplateId: number | null = null;
    if (templateId != null && templateId !== '') {
      const tid = Number(templateId);
      if (!Number.isInteger(tid) || tid < 1) {
        res.status(400).json({ error: 'テンプレート ID が不正です' });
        return;
      }
      const tpl = await prisma.bulkEmailTemplate.findUnique({ where: { id: tid } });
      if (!tpl) {
        res.status(400).json({ error: '指定されたテンプレートが見つかりません' });
        return;
      }
      resolvedTemplateId = tid;
    }

    try {
      const contacts = await prisma.contact.findMany({
        where: { id: { in: ids } },
        include: {
          company: {
            select: {
              id: true,
              name: true,
              legalEntityPosition: true,
              legalEntityStatus: { select: { name: true } },
            },
          },
          details: {
            select: {
              email: true,
              isPrimary: true,
              location: { select: { name: true } },
            },
          },
        },
      });
      if (contacts.length !== ids.length) {
        res.status(400).json({ error: '存在しない連絡先が含まれています' });
        return;
      }
      const byId = new Map(contacts.map((c) => [c.id, c]));

      const campaign = await prisma.bulkEmailCampaign.create({
        data: {
          subject: subject.trim(),
          body,
          templateId: resolvedTemplateId,
          status: 'sending',
          createdById: req.userId!,
          recipients: {
            create: ids.map((contactId) => {
              const c = byId.get(contactId)!;
              const email = resolveContactEmail(c.details);
              return {
                contactId,
                email,
                companyName: formatCompanyDisplayName(c.company),
                contactName: formatContactName(c.lastName, c.firstName),
                locationName: resolveContactLocationName(c.details),
                status: email ? 'pending' : 'skipped',
                errorMessage: email ? null : 'メールアドレスが未設定です',
              };
            }),
          },
        },
        include: {
          createdBy: { select: createdBySelect },
          template: { select: templateSelect },
          recipients: { orderBy: { id: 'asc' } },
        },
      });

      enqueueBulkEmailCampaign(campaign.id);
      res.status(202).json(serializeCampaign(campaign, true));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: '一斉メール配信の送信に失敗しました' });
    }
  },
);

export default router;
