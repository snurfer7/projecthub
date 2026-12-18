export type GanttColumnKey =
  | 'ticket'
  | 'priority'
  | 'assignee'
  | 'status'
  | 'dueDate'
  | 'schedule'
  | 'estimated'
  | 'actual';

export interface GanttColumnConfig {
  key: GanttColumnKey;
  visible: boolean;
  width: number;
  /** プロジェクト行に値を表示するか。false のときプロジェクト行はその列が空白 */
  showOnProjectRow: boolean;
}

const COLUMN_KEYS: GanttColumnKey[] = [
  'ticket',
  'priority',
  'assignee',
  'status',
  'dueDate',
  'schedule',
  'estimated',
  'actual',
];

const KEY_SET = new Set<string>(COLUMN_KEYS);

type ProjectRowValueMode = 'always' | 'optional' | 'never';

const BOUNDS: Record<
  GanttColumnKey,
  {
    min: number;
    max: number;
    defaultWidth: number;
    hideable: boolean;
    projectRowValue: ProjectRowValueMode;
  }
> = {
  ticket: { min: 120, max: 600, defaultWidth: 220, hideable: false, projectRowValue: 'always' },
  priority: { min: 40, max: 160, defaultWidth: 56, hideable: true, projectRowValue: 'never' },
  assignee: { min: 56, max: 240, defaultWidth: 96, hideable: true, projectRowValue: 'never' },
  status: { min: 56, max: 160, defaultWidth: 80, hideable: true, projectRowValue: 'optional' },
  dueDate: { min: 56, max: 160, defaultWidth: 80, hideable: true, projectRowValue: 'optional' },
  schedule: { min: 100, max: 320, defaultWidth: 168, hideable: true, projectRowValue: 'never' },
  estimated: { min: 40, max: 120, defaultWidth: 56, hideable: true, projectRowValue: 'optional' },
  actual: { min: 40, max: 120, defaultWidth: 52, hideable: true, projectRowValue: 'optional' },
};

export function defaultGanttColumns(): GanttColumnConfig[] {
  return COLUMN_KEYS.map((key) => ({
    key,
    visible: true,
    width: BOUNDS[key].defaultWidth,
    showOnProjectRow: BOUNDS[key].projectRowValue !== 'never',
  }));
}

export function normalizeGanttColumns(raw: unknown): GanttColumnConfig[] {
  const defaults = defaultGanttColumns();
  if (!Array.isArray(raw) || raw.length === 0) return defaults;

  const seen = new Set<GanttColumnKey>();
  const ordered: GanttColumnConfig[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const key = (item as { key?: unknown }).key;
    if (typeof key !== 'string' || !KEY_SET.has(key)) continue;
    const colKey = key as GanttColumnKey;
    if (seen.has(colKey)) continue;
    seen.add(colKey);
    const bounds = BOUNDS[colKey];
    const visibleRaw = (item as { visible?: unknown }).visible;
    const widthRaw = (item as { width?: unknown }).width;
    const showOnProjectRowRaw = (item as { showOnProjectRow?: unknown }).showOnProjectRow;
    const width =
      typeof widthRaw === 'number' && Number.isFinite(widthRaw)
        ? Math.max(bounds.min, Math.min(bounds.max, Math.round(widthRaw)))
        : bounds.defaultWidth;
    let showOnProjectRow: boolean;
    if (bounds.projectRowValue === 'always') {
      showOnProjectRow = true;
    } else if (bounds.projectRowValue === 'never') {
      showOnProjectRow = false;
    } else {
      showOnProjectRow = showOnProjectRowRaw !== false;
    }
    ordered.push({
      key: colKey,
      visible: bounds.hideable === false ? true : visibleRaw !== false,
      width,
      showOnProjectRow,
    });
  }

  for (const d of defaults) {
    if (!seen.has(d.key)) ordered.push(d);
  }

  return ordered;
}

export type UserUiPreferences = {
  gantt?: {
    columns?: GanttColumnConfig[];
  };
};

export function parseUiPreferences(raw: unknown): UserUiPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const ganttRaw = obj.gantt;
  if (!ganttRaw || typeof ganttRaw !== 'object' || Array.isArray(ganttRaw)) {
    return {};
  }
  const columnsRaw = (ganttRaw as { columns?: unknown }).columns;
  return {
    gantt: {
      columns: normalizeGanttColumns(columnsRaw),
    },
  };
}

/** Deep-merge uiPreferences; gantt.columns は正規化して置換 */
export function mergeUiPreferences(current: unknown, patch: unknown): UserUiPreferences {
  const base = parseUiPreferences(current);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return base;
  }
  const patchObj = patch as Record<string, unknown>;
  const next: UserUiPreferences = { ...base };

  if (patchObj.gantt != null && typeof patchObj.gantt === 'object' && !Array.isArray(patchObj.gantt)) {
    const ganttPatch = patchObj.gantt as { columns?: unknown };
    next.gantt = {
      ...(base.gantt ?? {}),
      ...(ganttPatch.columns !== undefined
        ? { columns: normalizeGanttColumns(ganttPatch.columns) }
        : {}),
    };
  }

  return next;
}
