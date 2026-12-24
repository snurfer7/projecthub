import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { requirePermission } from '../middleware/permissions';
import {
  getAccessibleProjectIds,
  isRequestAdmin,
} from '../services/projectAccess';
import { getListableProjectIds } from '../services/projectPermissions';
import { applyAggregatedParentFields } from '../utils/issueParent';

const router = Router();
const prisma = new PrismaClient();

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10) === value ? date : null;
}

function isWithinRange(value: Date | null, start: Date, endExclusive: Date): boolean {
  return value != null && value >= start && value < endExclusive;
}

function issueOverlapsRange(
  issue: { startDate: Date | null; endDate: Date | null; dueDate: Date | null },
  start: Date,
  endExclusive: Date,
): boolean {
  if (issue.startDate != null && issue.endDate != null) {
    return issue.startDate < endExclusive && issue.endDate >= start;
  }
  if (issue.startDate != null) return isWithinRange(issue.startDate, start, endExclusive);
  if (issue.endDate != null) return isWithinRange(issue.endDate, start, endExclusive);
  return isWithinRange(issue.dueDate, start, endExclusive);
}

router.use(authenticateToken);

router.get('/', requirePermission('calendar', 'use'), async (req: AuthRequest, res: Response) => {
  try {
    const start = parseDate(req.query.startDate);
    const end = parseDate(req.query.endDate);
    if (!start || !end || start > end) {
      res.status(400).json({ error: 'startDate と endDate は YYYY-MM-DD 形式で指定してください' });
      return;
    }

    const admin = isRequestAdmin(req);
    const accessibleIds = await getAccessibleProjectIds(req.userId!, admin);
    const projectIds = await getListableProjectIds(req.userId!, accessibleIds, 'projects.issues', admin);
    if (projectIds.length === 0) {
      res.json([]);
      return;
    }

    const [issues, statuses] = await Promise.all([
      prisma.issue.findMany({
        where: { projectId: { in: projectIds } },
        select: {
          id: true,
          projectId: true,
          trackerId: true,
          parentId: true,
          subject: true,
          startDate: true,
          endDate: true,
          dueDate: true,
          statusId: true,
          tracker: { select: { id: true, name: true, useInCalendar: true } },
          status: { select: { id: true, name: true, isClosed: true, position: true } },
          project: {
            select: {
              id: true,
              name: true,
              company: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.issueStatus.findMany({ select: { id: true, name: true, isClosed: true, position: true } }),
    ]);

    const positions = new Map(statuses.map((status) => [status.id, status.position]));
    const statusById = new Map(statuses.map((status) => [status.id, status]));
    const aggregated = applyAggregatedParentFields(issues, positions);
    const aggregatedById = new Map(aggregated.map((issue) => [issue.id, issue]));
    const endExclusive = new Date(end.getTime() + 24 * 60 * 60 * 1000);

    res.json(
      issues
        .filter((issue) => issue.tracker.useInCalendar)
        .map((issue) => {
          const schedule = aggregatedById.get(issue.id);
          const statusId = schedule?.statusId ?? issue.statusId;
          return {
            ...issue,
            startDate: schedule?.startDate ?? null,
            endDate: schedule?.endDate ?? null,
            statusId,
            status: statusById.get(statusId) ?? issue.status,
          };
        })
        .filter((issue) => issueOverlapsRange(issue, start, endExclusive))
    );
  } catch (error) {
    console.error('Calendar issue list error:', error);
    res.status(500).json({ error: 'カレンダーのチケット取得に失敗しました' });
  }
});

export default router;
