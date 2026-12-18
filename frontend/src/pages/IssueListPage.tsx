import { useState, useEffect, useMemo } from 'react';
import { useParams, useOutletContext } from 'react-router-dom';
import { Pencil, Trash2, Users, ChevronRight, ChevronDown } from 'lucide-react';
import api from '../api/client';
import { Issue, IssueMetaWorkflow, IssuePriority, IssueStatus, PermissionMap } from '../types';
import { IssueFormModal } from '../components/IssueForm';
import ConfirmationModal from '../components/ConfirmationModal';
import IssueDetailModal from '../components/IssueDetailModal';
import IssueFormulaSearchPanel from '../components/IssueFormulaSearchPanel';
import IssueListSortModal from '../components/IssueListSortModal';
import IssuePrioritySelect, { priorityTextClass } from '../components/IssuePrioritySelect';
import IssueStatusSelect from '../components/IssueStatusSelect';
import { usePermissions } from '../hooks/usePermissions';
import { useAuth } from '../hooks/useAuth';
import PermissionGate from '../components/PermissionGate';
import TabSectionHeader, { tabSectionPrimaryButtonClass } from '../components/TabSectionHeader';
import type { ProjectOutletContext } from './ProjectDetailPage';
import { issueAssigneeUsers } from '../utils/issueAssignees';
import { buildIssueListQueryParams } from '../utils/issueListQueryParams';
import { prepareIssueStatusPut } from '../utils/issueStatusUpdate';
import {
  DEFAULT_ISSUE_LIST_SORT,
  sortSiblingIssues,
  type IssueListSort,
} from '../utils/issueSort';
import {
  extractIssueFilterFromFormula,
  filterIssuesByFormulaClient,
} from '../utils/projectFilterFormula';

type TreeDisplayRow = {
  issue: Issue;
  depth: number;
  hasChildren: boolean;
};

function buildTreeDisplayRows(
  issues: Issue[],
  collapsedIds: Set<number>,
  issueSort?: IssueListSort[],
): TreeDisplayRow[] {
  const byId = new Map(issues.map((i) => [i.id, i]));
  const childrenMap = new Map<number, Issue[]>();
  for (const issue of issues) {
    if (issue.parentId != null && byId.has(issue.parentId)) {
      const list = childrenMap.get(issue.parentId) ?? [];
      list.push(issue);
      childrenMap.set(issue.parentId, list);
    }
  }
  for (const [parentId, list] of childrenMap) {
    childrenMap.set(parentId, sortSiblingIssues(list, issueSort));
  }
  const roots = sortSiblingIssues(
    issues.filter((i) => i.parentId == null || !byId.has(i.parentId)),
    issueSort,
  );

  const result: TreeDisplayRow[] = [];
  const visited = new Set<number>();

  const markDescendantsVisited = (id: number) => {
    for (const child of childrenMap.get(id) ?? []) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      markDescendantsVisited(child.id);
    }
  };

  const visit = (issue: Issue, depth: number) => {
    if (visited.has(issue.id)) return;
    visited.add(issue.id);
    const children = childrenMap.get(issue.id) ?? [];
    result.push({
      issue,
      depth,
      hasChildren: children.length > 0,
    });
    if (collapsedIds.has(issue.id)) {
      // 折りたたみ中の子孫を orphan フォールバックで再表示しない
      markDescendantsVisited(issue.id);
      return;
    }
    children.forEach((child) => visit(child, depth + 1));
  };

  roots.forEach((root) => visit(root, 0));
  issues.forEach((i) => {
    if (!visited.has(i.id)) visit(i, 0);
  });
  return result;
}

export default function IssueListPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user } = useAuth();
  const outlet = useOutletContext<ProjectOutletContext | null>();
  const projectPermissions: PermissionMap = outlet?.myPermissions ?? {};
  const { canInput, canInputField } = usePermissions(projectPermissions);
  const canEditStatus =
    canInput('projects.issues') && canInputField('projects.issues.fields.status');
  const canEditPriority =
    canInput('projects.issues') && canInputField('projects.issues.fields.priority');
  const canUpdateEndDate = canInputField('projects.issues.fields.endDateTime');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [statuses, setStatuses] = useState<IssueStatus[]>([]);
  const [priorities, setPriorities] = useState<IssuePriority[]>([]);
  const [workflow, setWorkflow] = useState<IssueMetaWorkflow | undefined>();
  const [systemEndTime, setSystemEndTime] = useState('18:00');
  const [updatingIssueIds, setUpdatingIssueIds] = useState<Set<number>>(() => new Set());
  const [issueFormula, setIssueFormula] = useState('');
  const [issueSort, setIssueSort] = useState<IssueListSort[]>(() => [...DEFAULT_ISSUE_LIST_SORT]);
  const [showIssueSortModal, setShowIssueSortModal] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Set<number>>(() => new Set());
  const [editingIssueId, setEditingIssueId] = useState<string | null>(null);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [isNewIssueModalOpen, setIsNewIssueModalOpen] = useState(false);
  const [copyFromIssueId, setCopyFromIssueId] = useState<string | null>(null);
  const [deletingIssueId, setDeletingIssueId] = useState<number | null>(null);

  const issueFilter = useMemo(
    () => extractIssueFilterFromFormula(issueFormula),
    [issueFormula],
  );

  const fetchIssues = () => {
    const params = buildIssueListQueryParams({
      projectId,
      statusIds: issueFilter.statusIds,
      trackerIds: issueFilter.trackerIds,
      assignedToIds: issueFilter.assignedToIds,
      assignedToGroupIds: issueFilter.assignedToGroupIds,
      includeUnassigned: issueFilter.includeUnassigned,
    });
    api.get('/issues', { params }).then((res) => setIssues(res.data));
  };

  useEffect(() => {
    fetchIssues();
  }, [
    projectId,
    issueFilter.statusIds,
    issueFilter.trackerIds,
    issueFilter.assignedToIds,
    issueFilter.assignedToGroupIds,
    issueFilter.includeUnassigned,
  ]);

  useEffect(() => {
    if (!projectId) return;
    api.get('/issues/meta/options', { params: { projectId } }).then((res) => {
      setStatuses(res.data.statuses ?? []);
      setPriorities(res.data.priorities ?? []);
      setWorkflow(res.data.workflow);
    }).catch(() => {});
    api.get('/settings/calendar').then((res) => {
      if (res.data?.endTime) setSystemEndTime(res.data.endTime);
    }).catch(() => {});
  }, [projectId]);

  const filteredIssues = useMemo(
    () => filterIssuesByFormulaClient(issues, issueFormula),
    [issues, issueFormula],
  );

  const displayRows = useMemo(
    () => buildTreeDisplayRows(filteredIssues, collapsedIds, issueSort),
    [filteredIssues, collapsedIds, issueSort]
  );

  const toggleCollapse = (id: number) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDelete = async (id: number) => {
    try {
      await api.delete(`/issues/${id}`);
      setDeletingIssueId(null);
      fetchIssues();
    } catch {
      alert('削除に失敗しました');
    }
  };

  const handleStatusChange = async (issue: Issue, nextStatusId: number) => {
    if (!canEditStatus) return;
    const nextStatus = statuses.find((s) => s.id === nextStatusId);
    const currentIsClosed =
      issue.status?.isClosed ?? statuses.find((s) => s.id === issue.statusId)?.isClosed ?? false;
    const body = prepareIssueStatusPut({
      currentStatusId: issue.statusId,
      nextStatusId,
      currentIsClosed,
      nextStatus,
      canUpdateEndDate,
      existingEndDate: issue.endDate,
      systemEndTime,
    });
    if (!body) return;

    const previous = { statusId: issue.statusId, status: issue.status, endDate: issue.endDate };
    setIssues((prev) =>
      prev.map((i) =>
        i.id === issue.id
          ? {
              ...i,
              statusId: body.statusId,
              status: nextStatus ?? i.status,
              ...(body.endDate ? { endDate: body.endDate } : {}),
            }
          : i,
      ),
    );
    setUpdatingIssueIds((prev) => new Set(prev).add(issue.id));
    try {
      await api.put(`/issues/${issue.id}`, body);
    } catch (e: any) {
      setIssues((prev) =>
        prev.map((i) => (i.id === issue.id ? { ...i, ...previous } : i)),
      );
      alert(e.response?.data?.error || 'ステータスの更新に失敗しました');
    } finally {
      setUpdatingIssueIds((prev) => {
        const next = new Set(prev);
        next.delete(issue.id);
        return next;
      });
    }
  };

  const handlePriorityChange = async (issue: Issue, nextPriorityId: number) => {
    if (!canEditPriority || issue.priorityId === nextPriorityId) return;
    const nextPriority = priorities.find((p) => p.id === nextPriorityId);
    const previous = { priorityId: issue.priorityId, priority: issue.priority };
    setIssues((prev) =>
      prev.map((i) =>
        i.id === issue.id
          ? {
              ...i,
              priorityId: nextPriorityId,
              priority: nextPriority ?? i.priority,
            }
          : i,
      ),
    );
    setUpdatingIssueIds((prev) => new Set(prev).add(issue.id));
    try {
      await api.put(`/issues/${issue.id}`, { priorityId: nextPriorityId });
    } catch (e: any) {
      setIssues((prev) =>
        prev.map((i) => (i.id === issue.id ? { ...i, ...previous } : i)),
      );
      alert(e.response?.data?.error || '優先度の更新に失敗しました');
    } finally {
      setUpdatingIssueIds((prev) => {
        const next = new Set(prev);
        next.delete(issue.id);
        return next;
      });
    }
  };

  return (
    <>
      <div className="mb-6">
        <TabSectionHeader title="チケット一覧">
          <PermissionGate code="projects.issues" action="input" permissions={projectPermissions}>
            <button
              onClick={() => {
                setCopyFromIssueId(null);
                setIsNewIssueModalOpen(true);
              }}
              className={tabSectionPrimaryButtonClass}
            >
              新規チケット
            </button>
          </PermissionGate>
        </TabSectionHeader>

        <div className="mb-6">
          <IssueFormulaSearchPanel
            formula={issueFormula}
            onFormulaChange={setIssueFormula}
            issueCount={filteredIssues.length}
            onIssueSortClick={() => setShowIssueSortModal(true)}
          />
        </div>

        <div className="bg-white rounded-lg shadow overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">#</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">トラッカー</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">題名</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">ステータス</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">優先度</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">担当者</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">進捗</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">アクション</th>
              </tr>
            </thead>
            <tbody>
              {displayRows.map(({ issue, depth, hasChildren }) => (
                <tr key={issue.id} className="border-t hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-500">{issue.id}</td>
                  <td className="px-4 py-3">
                    <span className="bg-slate-100 px-2 py-0.5 rounded text-xs">{issue.tracker?.name}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div
                      className="flex items-center min-w-0"
                      style={depth > 0 ? { paddingLeft: depth * 20 } : undefined}
                    >
                      <span className="w-5 flex-shrink-0 flex items-center justify-center mr-0.5">
                        {hasChildren ? (
                          <button
                            type="button"
                            onClick={() => toggleCollapse(issue.id)}
                            className="p-0.5 text-gray-500 hover:text-gray-800 rounded"
                            title={collapsedIds.has(issue.id) ? '展開' : '折りたたむ'}
                            aria-expanded={!collapsedIds.has(issue.id)}
                          >
                            {collapsedIds.has(issue.id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                          </button>
                        ) : (
                          <span className="w-3.5" />
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedIssueId(String(issue.id))}
                        className={`text-sky-600 hover:underline font-medium cursor-pointer text-left truncate min-w-0 ${
                          hasChildren ? 'font-semibold' : ''
                        }`}
                      >
                        {issue.subject}
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {canEditStatus && !hasChildren ? (
                      <IssueStatusSelect
                        statusId={issue.statusId}
                        statusName={issue.status?.name}
                        isClosed={issue.status?.isClosed}
                        statuses={statuses}
                        workflow={workflow}
                        disabled={updatingIssueIds.has(issue.id)}
                        aria-label={`チケット #${issue.id} のステータス`}
                        onChange={(nextStatusId) => handleStatusChange(issue, nextStatusId)}
                      />
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium ${
                          issue.status?.isClosed ? 'bg-gray-100 text-gray-600' : 'bg-green-100 text-green-700'
                        }`}
                        title={hasChildren ? '子チケットから算出' : undefined}
                      >
                        {issue.status?.name}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {canEditPriority ? (
                      <IssuePrioritySelect
                        priorityId={issue.priorityId}
                        priorityName={issue.priority?.name}
                        priorities={priorities}
                        disabled={updatingIssueIds.has(issue.id)}
                        aria-label={`チケット #${issue.id} の優先度`}
                        onChange={(nextPriorityId) => handlePriorityChange(issue, nextPriorityId)}
                      />
                    ) : (
                      <span className={`font-medium ${priorityTextClass(issue.priority?.name || '')}`}>
                        {issue.priority?.name}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600">
                    {(() => {
                      const users = issueAssigneeUsers(issue);
                      const hasAny = issue.assignedToGroup || users.length > 0;
                      if (!hasAny) return '-';
                      return (
                        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                          {issue.assignedToGroup && (
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3.5 h-3.5 text-indigo-400" /> {issue.assignedToGroup.name}
                            </span>
                          )}
                          {users.map((u) => (
                            <span key={u.id}>{u.lastName} {u.firstName}</span>
                          ))}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-16 bg-gray-200 rounded-full h-2">
                        <div className="bg-sky-500 h-2 rounded-full" style={{ width: `${issue.doneRatio}%` }} />
                      </div>
                      <span className="text-xs text-gray-500">{issue.doneRatio}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canInput('projects.issues') && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingIssueId(String(issue.id))}
                          className="text-sky-600 hover:text-sky-800 mr-4 cursor-pointer"
                          title="編集"
                        >
                          <Pencil size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingIssueId(issue.id)}
                          className="text-red-500 hover:text-red-700 cursor-pointer"
                          title="削除"
                        >
                          <Trash2 size={18} />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {issues.length === 0 && (
            <div className="text-center py-8 text-gray-500">チケットがありません</div>
          )}
        </div>

        {editingIssueId && (
          <IssueFormModal
            isOpen={!!editingIssueId}
            onClose={() => setEditingIssueId(null)}
            title="チケット編集"
            issueId={editingIssueId}
            onSuccess={() => {
              setEditingIssueId(null);
              fetchIssues();
            }}
            onCancel={() => setEditingIssueId(null)}
            permissions={projectPermissions}
          />
        )}

        <IssueDetailModal
          isOpen={!!selectedIssueId}
          onClose={() => setSelectedIssueId(null)}
          issueId={selectedIssueId}
          user={user!}
          onEdit={() => {
            setEditingIssueId(String(selectedIssueId));
            setSelectedIssueId(null);
          }}
          onCopy={() => {
            setCopyFromIssueId(String(selectedIssueId));
            setSelectedIssueId(null);
            setIsNewIssueModalOpen(true);
          }}
          onRefresh={fetchIssues}
          permissions={projectPermissions}
        />

        <IssueFormModal
          isOpen={isNewIssueModalOpen}
          onClose={() => {
            const from = copyFromIssueId;
            setIsNewIssueModalOpen(false);
            setCopyFromIssueId(null);
            if (from) setSelectedIssueId(from);
          }}
          title={copyFromIssueId ? 'チケットをコピー' : '新規チケット'}
          projectId={projectId}
          copyFromIssueId={copyFromIssueId || undefined}
          onSuccess={(savedId) => {
            setIsNewIssueModalOpen(false);
            setCopyFromIssueId(null);
            fetchIssues();
            setSelectedIssueId(String(savedId));
          }}
          onCancel={() => {
            const from = copyFromIssueId;
            setIsNewIssueModalOpen(false);
            setCopyFromIssueId(null);
            if (from) setSelectedIssueId(from);
          }}
          permissions={projectPermissions}
        />
        <ConfirmationModal
          isOpen={!!deletingIssueId}
          title="チケットの削除"
          message="本当にこのチケットを削除しますか？この操作は取り消せません。"
          onConfirm={() => deletingIssueId && handleDelete(deletingIssueId)}
          onCancel={() => setDeletingIssueId(null)}
          variant="danger"
        />
        <IssueListSortModal
          isOpen={showIssueSortModal}
          onClose={() => setShowIssueSortModal(false)}
          value={issueSort}
          onApply={(sort) => {
            setIssueSort(sort);
            setShowIssueSortModal(false);
          }}
        />
      </div>
    </>
  );
}
