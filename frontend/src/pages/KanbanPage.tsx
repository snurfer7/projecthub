import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useOutletContext } from 'react-router-dom';
import { Plus } from 'lucide-react';
import api from '../api/client';
import { Issue, IssueStatus, IssueMetaWorkflow, PermissionMap } from '../types';
import Modal from '../components/Modal';
import { IssueFormModal } from '../components/IssueForm';
import KanbanBoard from '../components/KanbanBoard';
import IssueDetail from '../components/IssueDetail';
import { useAuth } from '../hooks/useAuth';
import { usePermissions } from '../hooks/usePermissions';
import IssueFormulaSearchPanel from '../components/IssueFormulaSearchPanel';
import IssueListSortModal from '../components/IssueListSortModal';
import { isLeafIssue } from '../utils/issueTree';
import { isStatusAssignable, isStatusTransitionAllowed } from '../utils/issueWorkflow';
import { buildIssueListQueryParams } from '../utils/issueListQueryParams';
import {
  DEFAULT_ISSUE_LIST_SORT,
  type IssueListSort,
} from '../utils/issueSort';
import {
  extractIssueFilterFromFormula,
  filterIssuesByFormulaClient,
} from '../utils/projectFilterFormula';
import type { ProjectOutletContext } from './ProjectDetailPage';

export default function KanbanPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const outlet = useOutletContext<ProjectOutletContext | null>();
  const projectPermissions: PermissionMap = outlet?.myPermissions ?? {};
  const { canInput } = usePermissions(projectPermissions);
  const canEditIssues = canInput('projects.issues');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [statuses, setStatuses] = useState<IssueStatus[]>([]);
  const [workflow, setWorkflow] = useState<IssueMetaWorkflow | undefined>();
  const [issueFormula, setIssueFormula] = useState('');
  const [issueSort, setIssueSort] = useState<IssueListSort[]>(() => [...DEFAULT_ISSUE_LIST_SORT]);
  const [showIssueSortModal, setShowIssueSortModal] = useState(false);
  const [isNewIssueModalOpen, setIsNewIssueModalOpen] = useState(false);
  const [newIssueStatusId, setNewIssueStatusId] = useState<number | undefined>(undefined);
  const [copyFromIssueId, setCopyFromIssueId] = useState<number | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedIssueId, setSelectedIssueId] = useState<number | null>(null);
  const { user } = useAuth();

  const issueFilter = useMemo(
    () => extractIssueFilterFromFormula(issueFormula),
    [issueFormula],
  );

  const fetchData = useCallback(async () => {
    try {
      const params = buildIssueListQueryParams({
        projectId,
        trackerIds: issueFilter.trackerIds,
        statusIds: issueFilter.statusIds,
        assignedToIds: issueFilter.assignedToIds,
        assignedToGroupIds: issueFilter.assignedToGroupIds,
        includeUnassigned: issueFilter.includeUnassigned,
      });
      const [issuesRes, metaRes] = await Promise.all([
        api.get('/issues', { params }),
        api.get('/issues/meta/options', { params: { projectId } }),
      ]);

      setIssues(issuesRes.data);
      setStatuses(metaRes.data.statuses);
      setWorkflow(metaRes.data.workflow);
    } catch (e) {
      console.error('Failed to fetch kanban data:', e);
    }
  }, [
    projectId,
    issueFilter.trackerIds,
    issueFilter.statusIds,
    issueFilter.assignedToIds,
    issueFilter.assignedToGroupIds,
    issueFilter.includeUnassigned,
  ]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const leafIssues = useMemo(() => {
    return filterIssuesByFormulaClient(issues, issueFormula).filter((issue) =>
      isLeafIssue(issue, issues),
    );
  }, [issues, issueFormula]);

  const handleDrop = async (issueId: number, targetStatusId: number) => {
    if (!canEditIssues) return;
    const issueToUpdate = issues.find(i => i.id === issueId);
    if (!issueToUpdate || issueToUpdate.statusId === targetStatusId) return;
    if (!isStatusTransitionAllowed(workflow, issueToUpdate.statusId, targetStatusId)) return;

    setIssues(prev => prev.map(i => i.id === issueId ? { ...i, statusId: targetStatusId } : i));

    try {
      await api.put(`/issues/${issueId}`, { statusId: targetStatusId });
    } catch (err: any) {
      alert(err.response?.data?.error || 'ステータスの更新に失敗しました');
      fetchData();
    }
  };

  const openNewIssueForColumn = (statusId: number) => {
    if (!canEditIssues) return;
    if (!isStatusAssignable(workflow, statusId)) return;
    setCopyFromIssueId(null);
    setNewIssueStatusId(statusId);
    setIsNewIssueModalOpen(true);
  };

  const canDropToStatus = useCallback(
    (issueId: number, targetStatusId: number) => {
      const issue = issues.find((i) => i.id === issueId);
      if (!issue) return false;
      return isStatusTransitionAllowed(workflow, issue.statusId, targetStatusId);
    },
    [issues, workflow]
  );

  const canCreateInStatus = useCallback(
    (statusId: number) => isStatusAssignable(workflow, statusId),
    [workflow]
  );

  const handleIssueClick = (issueId: number) => {
    setSelectedIssueId(issueId);
    setIsDetailModalOpen(true);
  };

  const handleEditFromDetail = () => {
    if (!canEditIssues) return;
    setIsDetailModalOpen(false);
    setIsEditModalOpen(true);
  };

  const handleCopyFromDetail = () => {
    if (!canEditIssues || selectedIssueId == null) return;
    setCopyFromIssueId(selectedIssueId);
    setNewIssueStatusId(undefined);
    setIsDetailModalOpen(false);
    setIsNewIssueModalOpen(true);
  };

  const closeModal = () => {
    setIsDetailModalOpen(false);
    setIsEditModalOpen(false);
    setSelectedIssueId(null);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] overflow-hidden">
      <div className="px-6 pb-3 flex-shrink-0">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-slate-700">カンバンボード</h2>
          {canEditIssues && (
          <button
            onClick={() => { setNewIssueStatusId(undefined); setIsNewIssueModalOpen(true); }}
            className="bg-sky-600 text-white px-4 py-2 rounded-md text-sm hover:bg-sky-700 transition-colors flex items-center gap-1.5"
          >
            <Plus size={16} className="w-4 h-4" />
            新規チケット
          </button>
          )}
        </div>
        <IssueFormulaSearchPanel
          formula={issueFormula}
          onFormulaChange={setIssueFormula}
          issueCount={leafIssues.length}
          onIssueSortClick={() => setShowIssueSortModal(true)}
        />
      </div>

      <KanbanBoard
        statuses={statuses}
        issues={leafIssues}
        hierarchyIssues={issues}
        onDrop={handleDrop}
        onNewIssue={canEditIssues ? openNewIssueForColumn : undefined}
        onIssueClick={handleIssueClick}
        canDrag={canEditIssues}
        canDropToStatus={canDropToStatus}
        canCreateInStatus={canCreateInStatus}
        issueSort={issueSort}
      />

      <IssueFormModal
        isOpen={isNewIssueModalOpen}
        onClose={() => {
          const fromCopy = copyFromIssueId != null;
          setIsNewIssueModalOpen(false);
          setCopyFromIssueId(null);
          if (fromCopy) setIsDetailModalOpen(true);
        }}
        title={copyFromIssueId != null ? 'チケットをコピー' : '新規チケット作成'}
        projectId={String(projectId)}
        defaultStatusId={copyFromIssueId != null ? undefined : newIssueStatusId}
        copyFromIssueId={copyFromIssueId != null ? String(copyFromIssueId) : undefined}
        permissions={projectPermissions}
        onSuccess={(savedId) => {
          setIsNewIssueModalOpen(false);
          setCopyFromIssueId(null);
          fetchData();
          setSelectedIssueId(savedId);
          setIsDetailModalOpen(true);
        }}
        onCancel={() => {
          const fromCopy = copyFromIssueId != null;
          setIsNewIssueModalOpen(false);
          setCopyFromIssueId(null);
          if (fromCopy) setIsDetailModalOpen(true);
        }}
      />

      <Modal
        isOpen={isDetailModalOpen}
        onClose={closeModal}
        title="チケット詳細"
      >
        {isDetailModalOpen && selectedIssueId && user && (
          <IssueDetail
            issueId={String(selectedIssueId)}
            user={user}
            onEdit={canEditIssues ? handleEditFromDetail : undefined}
            onCopy={canEditIssues ? handleCopyFromDetail : undefined}
            permissions={projectPermissions}
          />
        )}
      </Modal>

      {selectedIssueId && (
        <IssueFormModal
          isOpen={isEditModalOpen}
          onClose={closeModal}
          title="チケット編集"
          issueId={String(selectedIssueId)}
          permissions={projectPermissions}
          onSuccess={() => {
            setIsEditModalOpen(false);
            fetchData();
            setIsDetailModalOpen(true);
          }}
          onCancel={() => {
            setIsEditModalOpen(false);
            setIsDetailModalOpen(true);
          }}
        />
      )}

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
  );
}
