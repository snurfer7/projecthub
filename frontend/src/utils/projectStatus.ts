export const PROJECT_STATUSES = ['active', 'on_hold', 'closed', 'archived'] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_OPTIONS: { value: ProjectStatus; label: string }[] = [
  { value: 'active', label: '有効' },
  { value: 'on_hold', label: '保留' },
  { value: 'closed', label: '終了' },
  { value: 'archived', label: 'アーカイブ' },
];

const LABEL_BY_STATUS: Record<ProjectStatus, string> = {
  active: '有効',
  on_hold: '保留',
  closed: '終了',
  archived: 'アーカイブ',
};

const BADGE_CLASS_BY_STATUS: Record<ProjectStatus, string> = {
  active: 'bg-green-100 text-green-700',
  on_hold: 'bg-amber-100 text-amber-800',
  closed: 'bg-gray-100 text-gray-700',
  archived: 'bg-yellow-100 text-yellow-700',
};

export function isProjectStatus(value: string): value is ProjectStatus {
  return (PROJECT_STATUSES as readonly string[]).includes(value);
}

export function getProjectStatusLabel(status: string): string {
  return isProjectStatus(status) ? LABEL_BY_STATUS[status] : status;
}

export function getProjectStatusBadgeClass(status: string): string {
  return isProjectStatus(status) ? BADGE_CLASS_BY_STATUS[status] : 'bg-gray-100 text-gray-700';
}
