import { useState, useMemo, useEffect, type CSSProperties, type ReactNode, type Dispatch, type SetStateAction } from 'react';
import { ChevronDown, ChevronRight, Briefcase, Plus, Pencil, Trash2 } from 'lucide-react';
import api from '../api/client';
import { Project, Issue, IssueStatus, IssueMetaWorkflow, TimeEntry, PermissionMap } from '../types';
import DateInput from './DateInput';
import IssueDoneRatioSelect from './IssueDoneRatioSelect';
import IssueStatusSelect from './IssueStatusSelect';
import { projectMapCanInput } from '../utils/projectPermissionsCache';
import { type IssueListSort } from '../utils/issueSort';
import { type ProjectListSort } from '../utils/projectTree';
import { displaySortFromLegacy, type DisplaySort } from '../utils/displaySort';
import {
  buildGanttTimeDisplayRows,
  type GanttTimeDisplayRow,
  type GanttTimeProjectRow,
} from '../utils/ganttTimeRows';
import { prepareIssueStatusPut } from '../utils/issueStatusUpdate';

const ACTIVITY_OPTIONS = ['開発', '設計', 'レビュー', 'テスト', 'ドキュメント', 'その他'];

/** ガントと同程度の行高（コンテンツ 24px + 区切り線 1px） */
const TIME_ROW_CONTENT_HEIGHT = 24;
const TIME_ROW_HEIGHT = TIME_ROW_CONTENT_HEIGHT + 1;
/** 階層の字下げ幅（1段あたり） */
const TIME_INDENT_STEP = 16;
/** ∨マークとプロジェクト名／チケット名の間隔（全角スペース相当） */
const CHEVRON_LABEL_GAP = '1em';

/** ガントと同様: ルート塊末尾は濃い実線、それ以外（プロジェクト↔チケット・チケット間・時間記録行同士）は通常の実線 */
type RowBorderKind = 'root' | 'normal';

function rowBorderStyle(kind: RowBorderKind): { borderBottom: string } {
  if (kind === 'root') return { borderBottom: '1px solid #64748B' };
  return { borderBottom: '1px solid #E5E7EB' };
}

function rowStyle(kind: RowBorderKind, opts?: { form?: boolean; entry?: boolean }): CSSProperties {
  // 時間記録行は従来どおり内容に応じた高さ（固定しない）
  if (opts?.entry || opts?.form) {
    return {
      boxSizing: 'border-box',
      ...rowBorderStyle(kind),
    };
  }
  return {
    height: TIME_ROW_HEIGHT,
    boxSizing: 'border-box',
    ...rowBorderStyle(kind),
  };
}

function projectIndentPx(depth: number): number {
  return depth * TIME_INDENT_STEP + 4;
}

function ticketIndentPx(projectDepth: number, issueDepth: number): number {
  return projectIndentPx(projectDepth) + TIME_INDENT_STEP * (1 + issueDepth);
}

function entryIndentPx(projectDepth: number, issueDepth: number): number {
  return ticketIndentPx(projectDepth, issueDepth) + TIME_INDENT_STEP;
}

interface TimeRecordTreeProps {
  projects: Project[];
  issues: Issue[];
  statuses: IssueStatus[];
  timeEntries: TimeEntry[];
  permissionsByProject: Record<number, PermissionMap>;
  workflowByProject: Record<number, IssueMetaWorkflow | null>;
  onIssuesChange: Dispatch<SetStateAction<Issue[]>>;
  onTimeEntriesChange: Dispatch<SetStateAction<TimeEntry[]>>;
  /** プロジェクトの複合並び替え（ルート・兄弟間） */
  projectSort?: ProjectListSort[];
  /** プロジェクト配下のチケット並び替え */
  issueSort?: IssueListSort[];
  /** プロジェクト＋チケット統合並び替え */
  displaySort?: DisplaySort[];
}

interface TreeIssue {
  issue: Issue;
  depth: number;
  hasChildren: boolean;
  /** API 上の子有無（フィルタ外の子含む）。ステータス編集ロック用 */
  statusLocked: boolean;
  entries: TimeEntry[];
}

/** 区切り判定用の平坦行メタ（描画前に境界を決める） */
interface FlatRowMeta {
  /** 所属ルート塊のキー */
  rootKey: string;
}

export default function TimeRecordTree({
  projects,
  issues,
  statuses,
  timeEntries,
  permissionsByProject: permByProject,
  workflowByProject,
  onIssuesChange,
  onTimeEntriesChange,
  projectSort,
  issueSort,
  displaySort,
}: TimeRecordTreeProps) {
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(new Set());
  const [collapsedIssues, setCollapsedIssues] = useState<Set<number>>(new Set());
  const [localIssues, setLocalIssues] = useState<Issue[]>(issues);
  const [updatingIssueIds, setUpdatingIssueIds] = useState<Set<number>>(new Set());

  // New entry state
  const [addingForIssueId, setAddingForIssueId] = useState<number | null>(null);
  const [newEntrySpentOn, setNewEntrySpentOn] = useState(new Date().toISOString().split('T')[0]);
  const [newEntryHours, setNewEntryHours] = useState('');
  const [newEntryActivity, setNewEntryActivity] = useState('開発');
  const [newEntryComments, setNewEntryComments] = useState('');

  // Edit entry state
  const [editingEntryId, setEditingEntryId] = useState<number | null>(null);
  const [editEntrySpentOn, setEditEntrySpentOn] = useState('');
  const [editEntryHours, setEditEntryHours] = useState('');
  const [editEntryActivity, setEditEntryActivity] = useState('開発');
  const [editEntryComments, setEditEntryComments] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [systemEndTime, setSystemEndTime] = useState('18:00');

  useEffect(() => {
    setLocalIssues(issues);
  }, [issues]);

  useEffect(() => {
    api.get('/settings/calendar').then((res) => {
      if (res.data?.endTime) setSystemEndTime(res.data.endTime);
    }).catch(() => {});
  }, []);

  const canEditTime = (projectId: number) =>
    projectMapCanInput(permByProject[projectId], 'projects.time-entries');

  const canEditIssueField = (projectId: number, fieldCode: string) =>
    projectMapCanInput(permByProject[projectId], 'projects.issues') &&
    projectMapCanInput(permByProject[projectId], fieldCode);

  const markUpdating = (issueId: number, on: boolean) => {
    setUpdatingIssueIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(issueId);
      else next.delete(issueId);
      return next;
    });
  };

  const patchIssue = (issueId: number, patch: Partial<Issue>) => {
    setLocalIssues((prev) => prev.map((i) => (i.id === issueId ? { ...i, ...patch } : i)));
    onIssuesChange((prev) => prev.map((i) => (i.id === issueId ? { ...i, ...patch } : i)));
  };

  const handleStatusChange = async (issue: Issue, nextStatusId: number) => {
    const status = statuses.find((s) => s.id === nextStatusId);
    const previousClosed =
      issue.status?.isClosed ?? statuses.find((s) => s.id === issue.statusId)?.isClosed ?? false;
    const body = prepareIssueStatusPut({
      currentStatusId: issue.statusId,
      nextStatusId,
      currentIsClosed: previousClosed,
      nextStatus: status,
      canUpdateEndDate: canEditIssueField(issue.projectId, 'projects.issues.fields.endDateTime'),
      existingEndDate: issue.endDate,
      systemEndTime,
    });
    if (!body) return;

    const previous = { statusId: issue.statusId, status: issue.status, endDate: issue.endDate };
    patchIssue(issue.id, {
      statusId: body.statusId,
      status: status ?? issue.status,
      ...(body.endDate ? { endDate: body.endDate } : {}),
    });
    markUpdating(issue.id, true);
    try {
      await api.put(`/issues/${issue.id}`, body);
    } catch (e: any) {
      patchIssue(issue.id, previous);
      alert(e.response?.data?.error || 'ステータスの更新に失敗しました');
    } finally {
      markUpdating(issue.id, false);
    }
  };

  const handleDoneRatioChange = async (issue: Issue, nextDoneRatio: number) => {
    if (issue.doneRatio === nextDoneRatio) return;
    const previous = issue.doneRatio;
    patchIssue(issue.id, { doneRatio: nextDoneRatio });
    markUpdating(issue.id, true);
    try {
      await api.put(`/issues/${issue.id}`, { doneRatio: nextDoneRatio });
    } catch (e: any) {
      patchIssue(issue.id, { doneRatio: previous });
      alert(e.response?.data?.error || '進捗率の更新に失敗しました');
    } finally {
      markUpdating(issue.id, false);
    }
  };

  const effectiveDisplaySort = useMemo(
    () => displaySort ?? displaySortFromLegacy(projectSort, issueSort),
    [displaySort, projectSort, issueSort],
  );

  const { displayRows, treeIssuesByRowKey, projectById } = useMemo(() => {
    const projectIds = new Set(projects.map((p) => p.id));
    const filteredIssues = localIssues.filter((i) => projectIds.has(i.projectId));
    const byId = new Map(projects.map((p) => [p.id, p]));

    const entriesByIssueId = new Map<number, TimeEntry[]>();
    for (const entry of timeEntries) {
      if (entry.issueId != null) {
        if (!entriesByIssueId.has(entry.issueId)) entriesByIssueId.set(entry.issueId, []);
        entriesByIssueId.get(entry.issueId)!.push(entry);
      }
    }

    const rows = buildGanttTimeDisplayRows({
      projects,
      issues: filteredIssues,
      displaySort: effectiveDisplaySort,
      showEmptyProjects: false,
      collapsedKeys: collapsedProjects,
    });

    const issuesByRow = new Map<string, TreeIssue[]>();
    for (const row of rows) {
      if (row.type !== 'project') continue;
      const projectIssues = row.issues.map((o) => o.issue);
      const childIds = new Set(
        projectIssues
          .filter((i) => i.parentId != null && projectIssues.some((p) => p.id === i.parentId))
          .map((i) => i.parentId as number),
      );
      issuesByRow.set(
        row.rowKey,
        row.issues.map(({ issue, depth }) => ({
          issue,
          depth,
          hasChildren: childIds.has(issue.id),
          statusLocked: childIds.has(issue.id) || (issue._count?.children ?? 0) > 0,
          entries: entriesByIssueId.get(issue.id) || [],
        })),
      );
    }

    return { displayRows: rows, treeIssuesByRowKey: issuesByRow, projectById: byId };
  }, [projects, localIssues, timeEntries, effectiveDisplaySort, collapsedProjects]);

  const headingHoursByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (let h = 0; h < displayRows.length; h++) {
      const heading = displayRows[h];
      if (heading.type !== 'heading') continue;
      const seen = new Set<number>();
      let sum = 0;
      for (let i = h + 1; i < displayRows.length; i++) {
        const row = displayRows[i];
        if (row.type === 'heading') {
          if (row.depth <= heading.depth) break;
          continue;
        }
        const treeIssues = treeIssuesByRowKey.get(row.rowKey) ?? [];
        for (const { entries } of treeIssues) {
          for (const entry of entries) {
            if (seen.has(entry.id)) continue;
            seen.add(entry.id);
            sum += entry.hours;
          }
        }
      }
      map.set(heading.rowKey, sum);
    }
    return map;
  }, [displayRows, treeIssuesByRowKey]);

  const toggleProject = (rowKey: string) => {
    setCollapsedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const toggleIssue = (id: number) => {
    const isCurrentlyCollapsed = collapsedIssues.has(id);
    setCollapsedIssues((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (!isCurrentlyCollapsed && addingForIssueId === id) setAddingForIssueId(null);
  };

  const startAdding = (issueId: number) => {
    setEditingEntryId(null);
    setAddingForIssueId(issueId);
    setNewEntrySpentOn(new Date().toISOString().split('T')[0]);
    setNewEntryHours('');
    setNewEntryActivity('開発');
    setNewEntryComments('');
    setCollapsedIssues((prev) => {
      const next = new Set(prev);
      next.delete(issueId);
      return next;
    });
  };

  const startEditing = (entry: TimeEntry) => {
    setAddingForIssueId(null);
    setEditingEntryId(entry.id);
    setEditEntrySpentOn(entry.spentOn.split('T')[0]);
    setEditEntryHours(String(entry.hours));
    setEditEntryActivity(entry.activity);
    setEditEntryComments(entry.comments || '');
  };

  const handleAddConfirm = async (issueId: number, projectId: number) => {
    if (!newEntryHours || Number(newEntryHours) <= 0) {
      alert('時間を入力してください');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/time-entries', {
        projectId,
        issueId,
        hours: Number(newEntryHours),
        activity: newEntryActivity,
        spentOn: newEntrySpentOn,
        comments: newEntryComments || undefined,
      });
      onTimeEntriesChange((prev) => [res.data as TimeEntry, ...prev]);
      setAddingForIssueId(null);
    } catch (e: any) {
      alert('保存に失敗しました: ' + (e.response?.data?.error || e.message));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditConfirm = async () => {
    if (!editEntryHours || Number(editEntryHours) <= 0) {
      alert('時間を入力してください');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.put(`/time-entries/${editingEntryId}`, {
        hours: Number(editEntryHours),
        activity: editEntryActivity,
        spentOn: editEntrySpentOn,
        comments: editEntryComments || undefined,
      });
      const updated = res.data as TimeEntry;
      onTimeEntriesChange((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setEditingEntryId(null);
    } catch (e: any) {
      alert('保存に失敗しました: ' + (e.response?.data?.error || e.message));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (entryId: number) => {
    if (!confirm('この時間記録を削除しますか？')) return;
    try {
      await api.delete(`/time-entries/${entryId}`);
      onTimeEntriesChange((prev) => prev.filter((e) => e.id !== entryId));
    } catch (e: any) {
      alert('削除に失敗しました: ' + (e.response?.data?.error || e.message));
    }
  };

  const collectFlatMeta = (
    row: GanttTimeProjectRow,
    rootKey: string,
    out: FlatRowMeta[],
  ) => {
    out.push({ rootKey });
    if (collapsedProjects.has(row.rowKey)) return;
    const treeIssues = treeIssuesByRowKey.get(row.rowKey) ?? [];
    let skipUntilDepth: number | null = null;
    for (const { issue, depth: issueDepth, entries } of treeIssues) {
      if (skipUntilDepth != null) {
        if (issueDepth > skipUntilDepth) continue;
        skipUntilDepth = null;
      }
      out.push({ rootKey });
      if (collapsedIssues.has(issue.id)) {
        skipUntilDepth = issueDepth;
        continue;
      }
      for (const _entry of entries) {
        out.push({ rootKey });
      }
      if (addingForIssueId === issue.id) {
        out.push({ rootKey });
      }
    }
  };

  const flatMeta = useMemo(() => {
    const out: FlatRowMeta[] = [];
    let rootKey = 'root';
    for (const row of displayRows) {
      if (row.type === 'heading') {
        if (row.depth === 0) rootKey = row.rowKey;
        out.push({ rootKey });
        continue;
      }
      if (row.depth === 0 && !displayRows.some((r) => r.type === 'heading')) {
        rootKey = row.rowKey;
      }
      collectFlatMeta(row, rootKey, out);
    }
    return out;
  }, [displayRows, treeIssuesByRowKey, collapsedProjects, collapsedIssues, addingForIssueId]);

  const borderForIndex = (index: number): RowBorderKind => {
    const current = flatMeta[index];
    const next = flatMeta[index + 1] ?? null;
    if (!next || next.rootKey !== current.rootKey) return 'root';
    return 'normal';
  };

  const renderIssueStatusCell = (issue: Issue, projectId: number, statusLocked: boolean) => {
    const canEdit = canEditIssueField(projectId, 'projects.issues.fields.status') && !statusLocked;
    const statusLabel = issue.status?.name ?? statuses.find((s) => s.id === issue.statusId)?.name ?? '—';
    const isClosed =
      issue.status?.isClosed ?? statuses.find((s) => s.id === issue.statusId)?.isClosed ?? false;
    if (!canEdit) {
      return (
        <td
          className="px-2 align-middle text-gray-600 whitespace-nowrap"
          title={statusLocked ? '子チケットから算出' : undefined}
        >
          <span
            className={`px-2 py-0.5 rounded text-xs font-medium ${
              isClosed ? 'bg-gray-100 text-gray-600' : 'bg-green-100 text-green-700'
            }`}
          >
            {statusLabel}
          </span>
        </td>
      );
    }
    return (
      <td className="px-1 align-middle">
        <IssueStatusSelect
          statusId={issue.statusId}
          statusName={statusLabel}
          isClosed={isClosed}
          statuses={statuses}
          workflow={workflowByProject[projectId]}
          disabled={updatingIssueIds.has(issue.id)}
          size="sm"
          aria-label={`チケット #${issue.id} のステータス`}
          onChange={(nextStatusId) => {
            void handleStatusChange(issue, nextStatusId);
          }}
        />
      </td>
    );
  };

  const renderIssueDoneRatioCell = (issue: Issue, projectId: number) => {
    const canEdit = canEditIssueField(projectId, 'projects.issues.fields.doneRatio');
    if (!canEdit) {
      return (
        <td className="px-2 align-middle text-gray-600 whitespace-nowrap tabular-nums">
          {issue.doneRatio}%
        </td>
      );
    }
    return (
      <td className="px-1 align-middle">
        <IssueDoneRatioSelect
          doneRatio={issue.doneRatio}
          disabled={updatingIssueIds.has(issue.id)}
          size="sm"
          aria-label={`チケット #${issue.id} の進捗率`}
          onChange={(nextDoneRatio) => {
            void handleDoneRatioChange(issue, nextDoneRatio);
          }}
        />
      </td>
    );
  };

  const emptyIssueFieldCells = (
    <>
      <td></td>
      <td></td>
    </>
  );

  const renderProjectNode = (row: GanttTimeProjectRow, metaOffset: { i: number }): ReactNode[] => {
    const project =
      projectById.get(row.projectId) ??
      ({
        id: row.projectId,
        name: row.projectName,
        identifier: '',
        status: row.projectStatus ?? 'active',
        createdAt: '',
        company: row.companyName ? { id: 0, name: row.companyName } : null,
      } as Project);
    const depth = row.depth;
    const treeIssues = treeIssuesByRowKey.get(row.rowKey) ?? [];
    const isCollapsed = collapsedProjects.has(row.rowKey);
    const totalHours = (() => {
      const start = displayRows.findIndex((r) => r.type === 'project' && r.rowKey === row.rowKey);
      let sum = 0;
      for (let i = start; i < displayRows.length; i++) {
        const item = displayRows[i];
        if (item.type !== 'project') break;
        if (i > start && item.depth <= row.depth) break;
        const issues = treeIssuesByRowKey.get(item.rowKey) ?? [];
        sum += issues.reduce(
          (s, { entries }) => s + entries.reduce((acc, e) => acc + e.hours, 0),
          0,
        );
      }
      return sum;
    })();
    const rows: ReactNode[] = [];

    const takeBorder = () => {
      const border = borderForIndex(metaOffset.i);
      metaOffset.i += 1;
      return border;
    };

    rows.push(
      <tr key={row.rowKey} className="bg-slate-50 text-xs" style={rowStyle(takeBorder())}>
        <td className="pr-2 align-middle" style={{ paddingLeft: projectIndentPx(depth) }}>
          <div className="flex items-center min-w-0" style={{ gap: CHEVRON_LABEL_GAP }}>
            <button
              onClick={() => toggleProject(row.rowKey)}
              className="text-gray-500 hover:text-gray-700 inline-flex items-center flex-shrink-0"
            >
              {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            </button>
            <div className="flex items-center gap-1 min-w-0">
              {depth > 0 && <span className="text-gray-300 select-none flex-shrink-0">└</span>}
              <Briefcase size={12} className="text-sky-500 shrink-0" />
              <span className="font-semibold text-gray-700 truncate">
                {project.company?.name && <span className="text-slate-500 font-normal">{project.company.name} / </span>}
                {project.name}
              </span>
            </div>
          </div>
        </td>
        {emptyIssueFieldCells}
        <td></td>
        <td></td>
        <td></td>
        <td className="px-2 align-middle text-gray-500">{totalHours > 0 ? `${totalHours.toFixed(1)}h` : ''}</td>
        <td></td>
        <td></td>
      </tr>,
    );

    if (!isCollapsed) {
      let skipUntilDepth: number | null = null;
      treeIssues.forEach(({ issue, depth: issueDepth, hasChildren, statusLocked, entries }) => {
        if (skipUntilDepth != null) {
          if (issueDepth > skipUntilDepth) return;
          skipUntilDepth = null;
        }

        const isIssueCollapsed = collapsedIssues.has(issue.id);
        const issueTotalHours = entries.reduce((s, e) => s + e.hours, 0);
        const isAddingHere = addingForIssueId === issue.id;
        const ticketPad = ticketIndentPx(depth, issueDepth);
        const entryPad = entryIndentPx(depth, issueDepth);
        const canCollapse = hasChildren || entries.length > 0 || isAddingHere;

        rows.push(
          <tr key={`${row.rowKey}:i-${issue.id}`} className="bg-sky-50/40 hover:bg-sky-50/60 text-xs" style={rowStyle(takeBorder())}>
            <td className="pr-2 align-middle" style={{ paddingLeft: ticketPad }}>
              <div className="flex items-center min-w-0" style={{ gap: CHEVRON_LABEL_GAP }}>
                {canCollapse ? (
                  <button
                    onClick={() => toggleIssue(issue.id)}
                    className="text-gray-400 hover:text-gray-600 inline-flex items-center flex-shrink-0"
                  >
                    {isIssueCollapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
                  </button>
                ) : (
                  <span className="inline-flex w-[11px] flex-shrink-0" />
                )}
                <span className="truncate flex items-center gap-1 min-w-0">
                  {issueDepth > 0 && <span className="text-gray-300 select-none flex-shrink-0">└</span>}
                  <span className="text-gray-400 flex-shrink-0">#{issue.id}</span>
                  <span className={`text-gray-700 truncate ${hasChildren ? 'font-semibold' : ''}`}>{issue.subject}</span>
                  {!issue.startDate && !issue.endDate && (
                    <span className="text-gray-400 text-[10px] flex-shrink-0 whitespace-nowrap">日付未設定</span>
                  )}
                </span>
              </div>
            </td>
            {renderIssueStatusCell(issue, project.id, statusLocked)}
            {renderIssueDoneRatioCell(issue, project.id)}
            <td></td>
            <td></td>
            <td></td>
            <td className="px-2 align-middle text-gray-500">
              {issueTotalHours > 0 ? `${issueTotalHours.toFixed(1)}h` : ''}
            </td>
            <td></td>
            <td className="px-2 align-middle">
              {canEditTime(project.id) && (
              <button
                onClick={() => startAdding(issue.id)}
                className="flex items-center gap-0.5 text-[11px] leading-none text-sky-600 bg-sky-50 hover:bg-sky-100 px-1.5 py-0.5 rounded ml-auto"
              >
                <Plus size={10} />
                記録を追加
              </button>
              )}
            </td>
          </tr>,
        );

        if (isIssueCollapsed) {
          skipUntilDepth = issueDepth;
          return;
        }

        entries.forEach((entry) => {
          const isEditing = editingEntryId === entry.id;

          if (isEditing) {
            rows.push(
              <tr key={`${row.rowKey}:e-${entry.id}`} className="bg-amber-50/60 text-xs" style={rowStyle(takeBorder(), { form: true })}>
                <td className="py-1.5 text-amber-600 font-medium align-middle" style={{ paddingLeft: entryPad }}>
                  編集
                </td>
                {emptyIssueFieldCells}
                <td className="px-2 py-1 align-middle">
                  <DateInput
                    value={editEntrySpentOn}
                    onChange={setEditEntrySpentOn}
                    size="small"
                    showFloatingLabel={false}
                    className="w-28"
                  />
                </td>
                <td className="px-3 py-1.5 text-gray-400 whitespace-nowrap align-middle">
                  {entry.user.lastName} {entry.user.firstName}
                </td>
                <td className="px-2 py-1 align-middle">
                  <select
                    value={editEntryActivity}
                    onChange={(e) => setEditEntryActivity(e.target.value)}
                    className="w-24 border border-gray-300 rounded px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                  >
                    {ACTIVITY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-1 align-middle">
                  <input
                    type="number"
                    value={editEntryHours}
                    onChange={(e) => setEditEntryHours(e.target.value)}
                    step="0.25"
                    min="0.25"
                    placeholder="時間"
                    className="w-16 border border-gray-300 rounded px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                </td>
                <td className="px-2 py-1 align-middle">
                  <input
                    type="text"
                    value={editEntryComments}
                    onChange={(e) => setEditEntryComments(e.target.value)}
                    placeholder="コメント"
                    className="w-full border border-gray-300 rounded px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                </td>
                <td className="px-2 py-1 text-right whitespace-nowrap align-middle">
                  <button
                    onClick={handleEditConfirm}
                    disabled={submitting}
                    className="text-xs bg-sky-600 text-white px-2.5 py-1 rounded hover:bg-sky-700 mr-1 disabled:opacity-50"
                  >
                    確定
                  </button>
                  <button
                    onClick={() => setEditingEntryId(null)}
                    className="text-xs bg-gray-200 text-gray-600 px-2 py-1 rounded hover:bg-gray-300"
                  >
                    ×
                  </button>
                </td>
              </tr>,
            );
          } else {
            rows.push(
              <tr key={`${row.rowKey}:e-${entry.id}`} className="bg-white group text-xs" style={rowStyle(takeBorder(), { entry: true })}>
                <td className="align-middle" style={{ paddingLeft: entryPad }}></td>
                {emptyIssueFieldCells}
                <td className="px-3 py-1.5 align-middle text-gray-600 whitespace-nowrap">
                  {entry.spentOn.split('T')[0]}
                </td>
                <td className="px-3 py-1.5 align-middle text-gray-600 whitespace-nowrap">
                  {entry.user.lastName} {entry.user.firstName}
                </td>
                <td className="px-3 py-1.5 align-middle text-gray-600">{entry.activity}</td>
                <td className="px-3 py-1.5 align-middle font-medium text-gray-700">{entry.hours}h</td>
                <td className="px-3 py-1.5 align-middle text-gray-500 truncate">{entry.comments || ''}</td>
                <td className="px-3 py-1.5 align-middle text-right whitespace-nowrap">
                  {canEditTime(project.id) && (
                  <>
                  <button
                    onClick={() => startEditing(entry)}
                    className="text-sky-500 hover:text-sky-700 mr-2 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer inline-flex"
                    title="編集"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    onClick={() => handleDelete(entry.id)}
                    className="text-red-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer inline-flex"
                    title="削除"
                  >
                    <Trash2 size={13} />
                  </button>
                  </>
                  )}
                </td>
              </tr>,
            );
          }
        });

        if (isAddingHere) {
          rows.push(
            <tr key={`${row.rowKey}:new-${issue.id}`} className="bg-white text-xs" style={rowStyle(takeBorder(), { form: true })}>
              <td className="py-1.5 text-sky-500 font-medium align-middle" style={{ paddingLeft: entryPad }}>
                新規
              </td>
              {emptyIssueFieldCells}
              <td className="px-2 py-1 align-middle">
                <DateInput
                  value={newEntrySpentOn}
                  onChange={setNewEntrySpentOn}
                  size="small"
                  showFloatingLabel={false}
                  className="w-28"
                />
              </td>
              <td className="px-3 py-1.5 text-gray-400 whitespace-nowrap align-middle">（自分）</td>
              <td className="px-2 py-1 align-middle">
                <select
                  value={newEntryActivity}
                  onChange={(e) => setNewEntryActivity(e.target.value)}
                  className="w-24 border border-gray-300 rounded px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                >
                  {ACTIVITY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </td>
              <td className="px-2 py-1 align-middle">
                <input
                  type="number"
                  value={newEntryHours}
                  onChange={(e) => setNewEntryHours(e.target.value)}
                  step="0.25"
                  min="0.25"
                  placeholder="時間"
                  className="w-16 border border-gray-300 rounded px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </td>
              <td className="px-2 py-1 align-middle">
                <input
                  type="text"
                  value={newEntryComments}
                  onChange={(e) => setNewEntryComments(e.target.value)}
                  placeholder="コメント"
                  className="w-full border border-gray-300 rounded px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </td>
              <td className="px-2 py-1 text-right whitespace-nowrap align-middle">
                <button
                  onClick={() => handleAddConfirm(issue.id, project.id)}
                  disabled={submitting}
                  className="text-xs bg-sky-600 text-white px-2.5 py-1 rounded hover:bg-sky-700 mr-1 disabled:opacity-50"
                >
                  確定
                </button>
                <button
                  onClick={() => setAddingForIssueId(null)}
                  className="text-xs bg-gray-200 text-gray-600 px-2 py-1 rounded hover:bg-gray-300"
                >
                  ×
                </button>
              </td>
            </tr>,
          );
        }
      });
    }

    return rows;
  };

  const renderDisplayRows = (metaOffset: { i: number }): ReactNode[] => {
    const rows: ReactNode[] = [];
    for (const item of displayRows) {
      if (item.type === 'heading') {
        const takeBorder = () => {
          const border = borderForIndex(metaOffset.i);
          metaOffset.i += 1;
          return border;
        };
        const headingHours = headingHoursByKey.get(item.rowKey) ?? 0;
        rows.push(
          <tr key={item.rowKey} className="bg-amber-50 text-xs" style={rowStyle(takeBorder())}>
            <td
              className="px-2 align-middle font-semibold text-amber-900"
              style={{ paddingLeft: projectIndentPx(item.depth) }}
            >
              {item.label}
            </td>
            {emptyIssueFieldCells}
            <td></td>
            <td></td>
            <td></td>
            <td className="px-2 align-middle font-semibold text-amber-900 whitespace-nowrap">
              {`${headingHours.toFixed(1)}h`}
            </td>
            <td></td>
            <td></td>
          </tr>,
        );
        continue;
      }
      rows.push(...renderProjectNode(item, metaOffset));
    }
    return rows;
  };

  const grandTotalHours = useMemo(() => {
    const seen = new Set<number>();
    let sum = 0;
    for (const entry of timeEntries) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      sum += entry.hours;
    }
    return sum;
  }, [timeEntries]);

  if (displayRows.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow">
        <div className="text-center py-12 text-gray-500">表示するデータがありません</div>
      </div>
    );
  }

  const metaOffset = { i: 0 };

  return (
    <div className="bg-white rounded-lg shadow overflow-hidden">
      <table className="w-full text-xs border-collapse">
        <thead className="bg-gray-50" style={{ borderBottom: '1px solid #64748B' }}>
          <tr style={{ height: TIME_ROW_HEIGHT, boxSizing: 'border-box' }}>
            <th className="text-left px-2 font-medium text-gray-600">プロジェクト / チケット</th>
            <th className="text-left px-2 font-medium text-gray-600 w-28">ステータス</th>
            <th className="text-left px-2 font-medium text-gray-600 w-20">進捗率</th>
            <th className="text-left px-2 font-medium text-gray-600 w-28">日付</th>
            <th className="text-left px-2 font-medium text-gray-600 w-28">ユーザー</th>
            <th className="text-left px-2 font-medium text-gray-600 w-24">活動</th>
            <th className="text-left px-2 font-medium text-gray-600 w-16">時間</th>
            <th className="text-left px-2 font-medium text-gray-600">コメント</th>
            <th className="w-24"></th>
          </tr>
        </thead>
        <tbody>
          {renderDisplayRows(metaOffset)}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100" style={{ height: TIME_ROW_HEIGHT, boxSizing: 'border-box' }}>
            <td className="px-2 font-semibold text-gray-700 align-middle">合計</td>
            <td></td>
            <td></td>
            <td></td>
            <td></td>
            <td></td>
            <td className="px-2 font-semibold text-gray-800 whitespace-nowrap align-middle">
              {grandTotalHours.toFixed(1)}h
            </td>
            <td></td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
