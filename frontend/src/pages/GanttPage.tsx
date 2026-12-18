import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import api from '../api/client';
import { Issue, Project } from '../types';
import GanttChart from '../components/GanttChart';
import IssueFormulaSearchPanel from '../components/IssueFormulaSearchPanel';
import IssueListSortModal from '../components/IssueListSortModal';
import type { DateRangeSpecifyValue } from '../components/DateRangeSpecify';
import { buildIssueListQueryParams } from '../utils/issueListQueryParams';
import {
  defaultGanttDisplayDate,
  effectiveDateRange,
} from '../utils/dateRangeSpecify';
import {
  DEFAULT_ISSUE_LIST_SORT,
  type IssueListSort,
} from '../utils/issueSort';
import {
  extractIssueFilterFromFormula,
  filterIssuesByFormulaClient,
} from '../utils/projectFilterFormula';

type ZoomLevel = 'day' | 'month' | 'year';

export default function GanttPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [systemSettings, setSystemSettings] = useState<any>(null);
  const [zoom, setZoom] = useState<ZoomLevel>('day');
  const [ganttDate, setGanttDate] = useState<DateRangeSpecifyValue>(() => defaultGanttDisplayDate());
  const [issueFormula, setIssueFormula] = useState('');
  const [issueSort, setIssueSort] = useState<IssueListSort[]>(() => [...DEFAULT_ISSUE_LIST_SORT]);
  const [showIssueSortModal, setShowIssueSortModal] = useState(false);
  const [collapsedProjects, setCollapsedProjects] = useState<Set<number>>(new Set());

  const issueFilter = useMemo(
    () => extractIssueFilterFromFormula(issueFormula),
    [issueFormula],
  );

  const effectiveGanttRange = useMemo(
    () =>
      effectiveDateRange(ganttDate.mode, ganttDate.relative, ganttDate.start, ganttDate.end),
    [ganttDate],
  );

  const loadIssues = useCallback(() => {
    const params = buildIssueListQueryParams({
      trackerIds: issueFilter.trackerIds,
      statusIds: issueFilter.statusIds,
      assignedToIds: issueFilter.assignedToIds,
      assignedToGroupIds: issueFilter.assignedToGroupIds,
      includeUnassigned: issueFilter.includeUnassigned,
    });
    api.get(`/gantt/project/${projectId}`, { params }).then((res) => {
      setProject(res.data.project);
      setIssues(res.data.issues);
    });
    api.get(`/projects/${projectId}`).then((res) => {
      setProject((prev) => ({ ...(prev ?? res.data), ...res.data, myPermissions: res.data.myPermissions }));
    }).catch(() => {});
    api.get('/settings/calendar').then((res) => {
      setSystemSettings(res.data);
    }).catch(() => {});
  }, [
    projectId,
    issueFilter.trackerIds,
    issueFilter.statusIds,
    issueFilter.assignedToIds,
    issueFilter.assignedToGroupIds,
    issueFilter.includeUnassigned,
  ]);

  useEffect(() => { loadIssues(); }, [loadIssues]);

  const handleUpdateIssue = useCallback(async (id: number, data: { startDate?: string; endDate?: string; dueDate?: string }) => {
    await api.put(`/issues/${id}`, data);
    loadIssues();
  }, [loadIssues]);

  const handleCreateRelation = useCallback(async (fromId: number, toId: number) => {
    try {
      await api.post(`/issues/${fromId}/relations`, { issueToId: toId, relationType: 'precedes' });
      loadIssues();
    } catch (e) {
      console.error('Failed to create relation:', e);
      alert('関連の作成に失敗しました');
    }
  }, [loadIssues]);

  const scheduleFilteredIssues = useMemo(
    () => filterIssuesByFormulaClient(issues, issueFormula),
    [issues, issueFormula],
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-lg font-semibold text-slate-700">ガントチャート</h2>
      </div>
      <div className="mb-4">
        <IssueFormulaSearchPanel
          formula={issueFormula}
          onFormulaChange={setIssueFormula}
          issueCount={scheduleFilteredIssues.length}
          onIssueSortClick={() => setShowIssueSortModal(true)}
          ganttDate={ganttDate}
          onGanttDateChange={setGanttDate}
          onResetGanttDate={() => setGanttDate(defaultGanttDisplayDate())}
        />
      </div>
      <GanttChart
        issues={scheduleFilteredIssues}
        projects={project ? [project] : []}
        systemSettings={systemSettings}
        issueFormPermissions={project?.myPermissions}
        onUpdateIssue={handleUpdateIssue}
        onIssueCreated={loadIssues}
        onRelationCreated={handleCreateRelation}
        zoom={zoom}
        onZoomChange={setZoom}
        issueSort={issueSort}
        startValue={effectiveGanttRange.start}
        onStartValueChange={(v) => {
          setGanttDate((prev) => {
            if (prev.start === v) return prev;
            return { ...prev, mode: 'direct', relative: '', start: v };
          });
        }}
        endValue={effectiveGanttRange.end}
        onEndValueChange={(v) => {
          setGanttDate((prev) => {
            if (prev.end === v) return prev;
            return { ...prev, mode: 'direct', relative: '', end: v };
          });
        }}
        filterTrackerIds={[]}
        filterStatusIds={[]}
        filterAssignedToIds={[]}
        filterAssignedToGroupIds={[]}
        filterAssignedToGroupMemberIds={[]}
        collapsedProjects={collapsedProjects}
        onCollapsedProjectsChange={setCollapsedProjects}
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
  );
}
