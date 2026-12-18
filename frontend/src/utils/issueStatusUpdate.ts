import type { IssueStatus } from '../types';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function localTimeHm(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** 当日の終了日時（ISO）。時刻は既存終了時刻、なければシステム終了時刻。 */
export function todayEndDateIso(existingEndDate: string | undefined, systemEndTime: string): string {
  let time = systemEndTime && /^\d{1,2}:\d{2}/.test(systemEndTime)
    ? systemEndTime.slice(0, 5)
    : '18:00';
  if (existingEndDate) {
    const prev = new Date(existingEndDate);
    if (!Number.isNaN(prev.getTime())) {
      time = localTimeHm(prev);
    }
  }
  const [h, m] = time.split(':').map(Number);
  const local = new Date();
  local.setHours(h, m, 0, 0);
  return local.toISOString();
}

export type IssueStatusPutBody = {
  statusId: number;
  endDate?: string;
};

/**
 * 終了ステータスへの遷移確認と PUT body の組み立て。
 * キャンセル時は null。
 */
export function prepareIssueStatusPut(opts: {
  currentStatusId: number;
  nextStatusId: number;
  currentIsClosed: boolean;
  nextStatus: IssueStatus | undefined;
  canUpdateEndDate: boolean;
  existingEndDate?: string;
  systemEndTime?: string;
  confirm?: (message: string) => boolean;
}): IssueStatusPutBody | null {
  const {
    currentStatusId,
    nextStatusId,
    currentIsClosed,
    nextStatus,
    canUpdateEndDate,
    existingEndDate,
    systemEndTime = '18:00',
    confirm = window.confirm.bind(window),
  } = opts;
  if (currentStatusId === nextStatusId) return null;

  const closing = Boolean(nextStatus?.isClosed) && !currentIsClosed;
  if (closing) {
    const message = canUpdateEndDate
      ? 'ステータスを終了に変更します。終了日時を本日に更新します。よろしいですか？'
      : 'ステータスを終了に変更します。よろしいですか？';
    if (!confirm(message)) return null;
  }

  const body: IssueStatusPutBody = { statusId: nextStatusId };
  if (closing && canUpdateEndDate) {
    body.endDate = todayEndDateIso(existingEndDate, systemEndTime);
  }
  return body;
}
