import {
  DEFAULT_PROJECT_LIST_SORT,
  PROJECT_LIST_SORT_OPTIONS,
  createSortEntry,
  isOptionalSortKey,
  type ProjectListEmptyPlacement,
  type ProjectListSort,
  type ProjectListSortDirection,
  type ProjectListSortKey,
} from './projectTree';
import {
  DEFAULT_ISSUE_LIST_SORT,
  ISSUE_LIST_SORT_OPTIONS,
  createIssueSortEntry,
  isOptionalIssueSortKey,
  type IssueListEmptyPlacement,
  type IssueListSort,
  type IssueListSortDirection,
  type IssueListSortKey,
} from './issueSort';

export type DisplaySortScope = 'project' | 'issue';

export type DisplaySort = {
  scope: DisplaySortScope;
  key: string;
  direction: 'asc' | 'desc';
  emptyPlacement?: 'first' | 'last';
};

export const DISPLAY_SORT_OPTIONS: {
  scope: DisplaySortScope;
  key: string;
  label: string;
  optional?: boolean;
}[] = [
  ...PROJECT_LIST_SORT_OPTIONS.map((o) => ({
    scope: 'project' as const,
    key: o.key,
    label: `プロジェクト．${o.label}`,
    optional: o.optional,
  })),
  ...ISSUE_LIST_SORT_OPTIONS.map((o) => ({
    scope: 'issue' as const,
    key: o.key,
    label: `チケット．${o.label}`,
    optional: o.optional,
  })),
];

export const DEFAULT_DISPLAY_SORT: DisplaySort[] = [
  { scope: 'project', key: 'name', direction: 'asc' },
  { scope: 'issue', key: 'id', direction: 'asc' },
];

export function displaySortId(entry: Pick<DisplaySort, 'scope' | 'key'>): string {
  return `${entry.scope}:${entry.key}`;
}

export function isOptionalDisplaySort(entry: Pick<DisplaySort, 'scope' | 'key'>): boolean {
  if (entry.scope === 'project') return isOptionalSortKey(entry.key as ProjectListSortKey);
  return isOptionalIssueSortKey(entry.key as IssueListSortKey);
}

export function createDisplaySortEntry(
  scope: DisplaySortScope,
  key: string,
  direction: 'asc' | 'desc' = 'asc',
): DisplaySort {
  if (scope === 'project') {
    const created = createSortEntry(key as ProjectListSortKey, direction as ProjectListSortDirection);
    return {
      scope,
      key: created.key,
      direction: created.direction,
      ...(created.emptyPlacement ? { emptyPlacement: created.emptyPlacement } : {}),
    };
  }
  const created = createIssueSortEntry(key as IssueListSortKey, direction as IssueListSortDirection);
  return {
    scope,
    key: created.key,
    direction: created.direction,
    ...(created.emptyPlacement ? { emptyPlacement: created.emptyPlacement } : {}),
  };
}

function isProjectKey(v: unknown): v is ProjectListSortKey {
  return PROJECT_LIST_SORT_OPTIONS.some((o) => o.key === v);
}

function isIssueKey(v: unknown): v is IssueListSortKey {
  return ISSUE_LIST_SORT_OPTIONS.some((o) => o.key === v);
}

function isDirection(v: unknown): v is 'asc' | 'desc' {
  return v === 'asc' || v === 'desc';
}

function isEmptyPlacement(v: unknown): v is 'first' | 'last' {
  return v === 'first' || v === 'last';
}

export function parseDisplaySortArray(raw: unknown): DisplaySort[] | null {
  if (!Array.isArray(raw)) return null;
  const parsed: DisplaySort[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const scope = s.scope;
    if (scope !== 'project' && scope !== 'issue') continue;
    if (!isDirection(s.direction)) continue;
    if (scope === 'project' && !isProjectKey(s.key)) continue;
    if (scope === 'issue' && !isIssueKey(s.key)) continue;
    const id = displaySortId({ scope, key: String(s.key) });
    if (seen.has(id)) continue;
    seen.add(id);
    const entry = createDisplaySortEntry(scope, String(s.key), s.direction);
    if (isOptionalDisplaySort(entry) && isEmptyPlacement(s.emptyPlacement)) {
      entry.emptyPlacement = s.emptyPlacement;
    }
    parsed.push(entry);
  }
  return parsed.length > 0 ? parsed : null;
}

export function displaySortFromLegacy(
  listSort: ProjectListSort[] | undefined,
  issueSort: IssueListSort[] | undefined,
): DisplaySort[] {
  const projects = (listSort && listSort.length > 0 ? listSort : DEFAULT_PROJECT_LIST_SORT).map(
    (s) => ({
      scope: 'project' as const,
      key: s.key,
      direction: s.direction,
      ...(s.emptyPlacement ? { emptyPlacement: s.emptyPlacement } : {}),
    }),
  );
  const issues = (issueSort && issueSort.length > 0 ? issueSort : DEFAULT_ISSUE_LIST_SORT).map(
    (s) => ({
      scope: 'issue' as const,
      key: s.key,
      direction: s.direction,
      ...(s.emptyPlacement ? { emptyPlacement: s.emptyPlacement } : {}),
    }),
  );
  return [...projects, ...issues];
}

export function parseDisplaySort(
  o: Record<string, unknown>,
  listSort: ProjectListSort[],
  issueSort: IssueListSort[],
): DisplaySort[] {
  return parseDisplaySortArray(o.displaySort) ?? displaySortFromLegacy(listSort, issueSort);
}

export function projectSortsFromDisplay(sorts: DisplaySort[]): ProjectListSort[] {
  const parsed: ProjectListSort[] = [];
  for (const s of sorts) {
    if (s.scope !== 'project' || !isProjectKey(s.key)) continue;
    const entry = createSortEntry(s.key, s.direction as ProjectListSortDirection);
    if (isOptionalSortKey(s.key) && (s.emptyPlacement === 'first' || s.emptyPlacement === 'last')) {
      entry.emptyPlacement = s.emptyPlacement as ProjectListEmptyPlacement;
    }
    parsed.push(entry);
  }
  return parsed.length > 0 ? parsed : [...DEFAULT_PROJECT_LIST_SORT];
}

export function issueSortsFromDisplay(sorts: DisplaySort[]): IssueListSort[] {
  const parsed: IssueListSort[] = [];
  for (const s of sorts) {
    if (s.scope !== 'issue' || !isIssueKey(s.key)) continue;
    const entry = createIssueSortEntry(s.key, s.direction as IssueListSortDirection);
    if (
      isOptionalIssueSortKey(s.key) &&
      (s.emptyPlacement === 'first' || s.emptyPlacement === 'last')
    ) {
      entry.emptyPlacement = s.emptyPlacement as IssueListEmptyPlacement;
    }
    parsed.push(entry);
  }
  return parsed.length > 0 ? parsed : [...DEFAULT_ISSUE_LIST_SORT];
}

export function mergeDisplaySortFromListSort(
  displaySort: DisplaySort[],
  listSort: ProjectListSort[],
): DisplaySort[] {
  const projectEntries: DisplaySort[] = listSort.map((s) => ({
    scope: 'project',
    key: s.key,
    direction: s.direction,
    ...(s.emptyPlacement ? { emptyPlacement: s.emptyPlacement } : {}),
  }));
  const issueEntries = displaySort.filter((s) => s.scope === 'issue');
  return [...projectEntries, ...(issueEntries.length > 0 ? issueEntries : displaySortFromLegacy([], DEFAULT_ISSUE_LIST_SORT).filter((s) => s.scope === 'issue'))];
}

export function mergeDisplaySortFromIssueSort(
  displaySort: DisplaySort[],
  issueSort: IssueListSort[],
): DisplaySort[] {
  const projectEntries = displaySort.filter((s) => s.scope === 'project');
  const issueEntries: DisplaySort[] = issueSort.map((s) => ({
    scope: 'issue',
    key: s.key,
    direction: s.direction,
    ...(s.emptyPlacement ? { emptyPlacement: s.emptyPlacement } : {}),
  }));
  return [
    ...(projectEntries.length > 0
      ? projectEntries
      : displaySortFromLegacy(DEFAULT_PROJECT_LIST_SORT, []).filter((s) => s.scope === 'project')),
    ...issueEntries,
  ];
}

export function isTicketFirstDisplaySort(sorts: DisplaySort[]): boolean {
  return sorts[0]?.scope === 'issue';
}

export function isGroupableIssueSortKey(key: string): boolean {
  return key === 'assignee' || key === 'status' || key === 'tracker' || key === 'priority';
}
