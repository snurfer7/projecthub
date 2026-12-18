/** Project.status の許容値（寿命ステータス。遷移制限なし） */
export const PROJECT_STATUSES = ['active', 'on_hold', 'closed', 'archived'] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export function isProjectStatus(value: unknown): value is ProjectStatus {
  return typeof value === 'string' && (PROJECT_STATUSES as readonly string[]).includes(value);
}
