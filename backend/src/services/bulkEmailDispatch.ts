import { PrismaClient } from '@prisma/client';
import { createMailSession } from './email';
import { applyBulkEmailPlaceholders } from './bulkEmailPlaceholders';

const prisma = new PrismaClient();

const MAX_RETRIES = 4;
const queue: number[] = [];
const queued = new Set<number>();
const inFlight = new Set<number>();
let pumping = false;

function maxPerSecond(): number {
  const n = Number(process.env.BULK_EMAIL_MAX_PER_SECOND);
  if (Number.isFinite(n) && n > 0) return Math.min(50, Math.floor(n));
  return 10;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isThrottleError(err: unknown): boolean {
  const anyErr = err as { name?: string; code?: string; message?: string; responseCode?: number };
  const text = `${anyErr?.name ?? ''} ${anyErr?.code ?? ''} ${anyErr?.message ?? ''}`.toLowerCase();
  if (anyErr?.responseCode === 421 || anyErr?.responseCode === 454) return true;
  return (
    text.includes('throttl') ||
    text.includes('too many') ||
    text.includes('rate exceeded') ||
    text.includes('maximum sending rate') ||
    text.includes('try again later')
  );
}

function recipientCounts(recipients: { status: string }[]) {
  const counts = { sent: 0, failed: 0, skipped: 0, pending: 0, total: recipients.length };
  for (const r of recipients) {
    if (r.status === 'sent') counts.sent += 1;
    else if (r.status === 'failed') counts.failed += 1;
    else if (r.status === 'skipped') counts.skipped += 1;
    else counts.pending += 1;
  }
  return counts;
}

function resolveCampaignStatus(counts: { sent: number; failed: number }): 'completed' | 'partial' | 'failed' {
  if (counts.failed === 0) return 'completed';
  if (counts.sent > 0) return 'partial';
  return 'failed';
}

async function sendWithRetry(
  send: (payload: { to: string; subject: string; text: string }) => Promise<void>,
  payload: { to: string; subject: string; text: string },
): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      await send(payload);
      return;
    } catch (err) {
      lastError = err;
      if (!isThrottleError(err) || attempt === MAX_RETRIES) {
        throw err;
      }
      const waitMs = 1000 * 2 ** attempt;
      console.warn(`Bulk email throttled for ${payload.to}, retry in ${waitMs}ms`);
      await sleep(waitMs);
    }
  }
  throw lastError;
}

async function finalizeCampaign(campaignId: number): Promise<void> {
  const recipients = await prisma.bulkEmailRecipient.findMany({
    where: { campaignId },
    select: { status: true },
  });
  const counts = recipientCounts(recipients);
  if (counts.pending > 0) return;
  await prisma.bulkEmailCampaign.update({
    where: { id: campaignId },
    data: {
      status: resolveCampaignStatus(counts),
      completedAt: new Date(),
    },
  });
}

async function processCampaign(campaignId: number): Promise<void> {
  const campaign = await prisma.bulkEmailCampaign.findUnique({
    where: { id: campaignId },
  });
  if (!campaign) return;

  await prisma.bulkEmailCampaign.update({
    where: { id: campaignId },
    data: { status: 'sending', completedAt: null },
  });

  const pending = await prisma.bulkEmailRecipient.findMany({
    where: { campaignId, status: 'pending' },
    orderBy: { id: 'asc' },
  });

  if (pending.length === 0) {
    await finalizeCampaign(campaignId);
    return;
  }

  let session;
  try {
    session = await createMailSession();
  } catch (err) {
    const message = err instanceof Error ? err.message : '送信設定が不正です';
    await prisma.bulkEmailRecipient.updateMany({
      where: { campaignId, status: 'pending' },
      data: { status: 'failed', errorMessage: message },
    });
    await finalizeCampaign(campaignId);
    return;
  }
  const minIntervalMs = Math.ceil(1000 / maxPerSecond());
  try {
    for (const recipient of pending) {
      const started = Date.now();
      const vars = {
        companyName: recipient.companyName,
        contactName: recipient.contactName,
        locationName: recipient.locationName,
      };
      const renderedSubject = applyBulkEmailPlaceholders(campaign.subject, vars);
      const renderedBody = applyBulkEmailPlaceholders(campaign.body, vars);
      try {
        await sendWithRetry(session.send, {
          to: recipient.email,
          subject: renderedSubject,
          text: renderedBody,
        });
        await prisma.bulkEmailRecipient.update({
          where: { id: recipient.id },
          data: { status: 'sent', sentAt: new Date(), errorMessage: null },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : '送信に失敗しました';
        console.error(`Bulk email failed for recipient ${recipient.id}:`, err);
        await prisma.bulkEmailRecipient.update({
          where: { id: recipient.id },
          data: { status: 'failed', errorMessage: message },
        });
      }
      const elapsed = Date.now() - started;
      if (elapsed < minIntervalMs) {
        await sleep(minIntervalMs - elapsed);
      }
    }
  } finally {
    await session.close();
  }

  await finalizeCampaign(campaignId);
}

async function pumpQueue(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    while (queue.length > 0) {
      const campaignId = queue.shift()!;
      queued.delete(campaignId);
      if (inFlight.has(campaignId)) continue;
      inFlight.add(campaignId);
      try {
        await processCampaign(campaignId);
      } catch (err) {
        console.error(`Bulk email campaign ${campaignId} dispatch failed:`, err);
      } finally {
        inFlight.delete(campaignId);
      }
    }
  } finally {
    pumping = false;
    if (queue.length > 0) {
      void pumpQueue();
    }
  }
}

export function enqueueBulkEmailCampaign(campaignId: number): void {
  if (queued.has(campaignId) || inFlight.has(campaignId)) return;
  queued.add(campaignId);
  queue.push(campaignId);
  void pumpQueue();
}

/** 起動時に未完了の配信を再開する */
export async function resumeBulkEmailCampaigns(): Promise<void> {
  const rows = await prisma.bulkEmailCampaign.findMany({
    where: {
      OR: [{ status: 'sending' }, { recipients: { some: { status: 'pending' } } }],
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  for (const row of rows) {
    enqueueBulkEmailCampaign(row.id);
  }
  if (rows.length > 0) {
    console.log(`Resumed ${rows.length} bulk email campaign(s)`);
  }
}
