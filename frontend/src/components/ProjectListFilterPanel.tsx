import { useEffect, useMemo, useState } from 'react';
import { X, ArrowUpDown, Search } from 'lucide-react';
import api from '../api/client';
import { IssueStatus, ProjectCompanyOption, Tracker, SavedSearch } from '../types';
import type { ProjectListViewMode } from '../utils/projectListStorage';
import type { ProjectListSort } from '../utils/projectTree';
import type { IssueListSort } from '../utils/issueSort';
import type { DisplaySort } from '../utils/displaySort';
import { type ComboboxOption } from './Combobox';
import SavedSearchDropdown from './SavedSearchDropdown';
import DateRangeSpecify, { type DateRangeSpecifyValue } from './DateRangeSpecify';
import { toSavedDateRangeFields, isDefaultGanttDisplayDate } from '../utils/dateRangeSpecify';
import { buildGroupedUserOptions } from '../utils/groupedUserOptions';
import {
  extractIssueFilterFromFormula,
  extractTimeFilterFromFormula,
} from '../utils/projectFilterFormula';
import ProjectFilterFormulaEditor from './ProjectFilterFormulaEditor';
import TextInput from './TextInput';

interface ProjectListFilterPanelProps {
  viewMode: ProjectListViewMode;
  companies: ProjectCompanyOption[];
  searchQuery: string;
  onSearchQueryChange: (next: string) => void;
  projectFormula: string;
  onProjectFormulaChange: (next: string) => void;
  ganttZoom: 'day' | 'month' | 'year';
  ganttDate: DateRangeSpecifyValue;
  onGanttDateChange: (value: DateRangeSpecifyValue) => void;
  showEmptyProjects: boolean;
  onShowEmptyProjectsChange: (value: boolean) => void;
  onResetAll: () => void;
  projectCount: number;
  issueCount?: number;
  entryCount?: number;
  onNewProjectClick: () => void;
  onSortClick?: () => void;
  onIssueSortClick?: () => void;
  onDisplaySortClick?: () => void;
  listSort: ProjectListSort[];
  issueSort: IssueListSort[];
  displaySort: DisplaySort[];
  activeSavedSearchId: number | null;
  onLoadSavedSearch: (search: SavedSearch) => void;
  savedSearches: SavedSearch[];
  onReloadSavedSearches: () => Promise<void> | void;
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
      <span className="text-xs font-medium text-slate-500 w-[4.5rem] shrink-0 pt-2">{label}</span>
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">{children}</div>
    </div>
  );
}

export default function ProjectListFilterPanel({
  viewMode,
  companies,
  searchQuery,
  onSearchQueryChange,
  projectFormula,
  onProjectFormulaChange,
  ganttZoom,
  ganttDate,
  onGanttDateChange,
  showEmptyProjects,
  onShowEmptyProjectsChange,
  onResetAll,
  projectCount,
  issueCount,
  entryCount,
  onNewProjectClick,
  onSortClick,
  onIssueSortClick,
  onDisplaySortClick,
  listSort,
  issueSort,
  displaySort,
  activeSavedSearchId,
  onLoadSavedSearch,
  savedSearches,
  onReloadSavedSearches,
}: ProjectListFilterPanelProps) {
  const [trackers, setTrackers] = useState<Tracker[]>([]);
  const [statuses, setStatuses] = useState<IssueStatus[]>([]);
  const [users, setUsers] = useState<{ id: number; firstName: string; lastName: string }[]>([]);
  const [groups, setGroups] = useState<{ id: number; name: string; members: { userId: number }[] }[]>([]);

  useEffect(() => {
    api.get('/issues/meta/options').then((res) => {
      setTrackers(res.data.trackers);
      setStatuses(res.data.statuses);
      setUsers(res.data.users);
      setGroups(res.data.groups ?? []);
    });
  }, []);

  const groupedUserOptions = useMemo(
    (): ComboboxOption[] => buildGroupedUserOptions({ users, groups }),
    [users, groups],
  );

  const showTicketFilters = viewMode !== 'list';
  const showGanttRange = viewMode === 'gantt';
  const showTimeFields = viewMode === 'time';

  // 保存用に数式から抽出（親の issueFilter / timeRecord* と一致する想定）
  const issueFromFormula = useMemo(
    () => extractIssueFilterFromFormula(projectFormula),
    [projectFormula],
  );
  const timeFromFormula = useMemo(
    () => extractTimeFilterFromFormula(projectFormula),
    [projectFormula],
  );

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    projectFormula.trim() !== '' ||
    (showGanttRange && !isDefaultGanttDisplayDate(ganttDate));

  const ganttDateSaved = showGanttRange
    ? toSavedDateRangeFields(ganttDate.mode, ganttDate.relative, ganttDate.start, ganttDate.end)
    : null;

  const issueDueSaved = toSavedDateRangeFields(
    issueFromFormula.dueDateMode,
    issueFromFormula.dueDateRelative,
    issueFromFormula.dueDateStart,
    issueFromFormula.dueDateEnd,
  );
  const scheduleSaved = toSavedDateRangeFields(
    issueFromFormula.scheduleDateMode,
    issueFromFormula.scheduleDateRelative,
    issueFromFormula.scheduleDateStart,
    issueFromFormula.scheduleDateEnd,
  );
  const timeRecordSaved = showTimeFields
    ? toSavedDateRangeFields(
        timeFromFormula.spentOnMode,
        timeFromFormula.spentOnRelative,
        timeFromFormula.spentOnStart,
        timeFromFormula.spentOnEnd,
      )
    : null;

  const currentFilter: SavedSearch['filter'] = {
    searchQuery,
    projectFormula,
    issueFilter: {
      trackerIds: issueFromFormula.trackerIds,
      statusIds: issueFromFormula.statusIds,
      assignedToIds: issueFromFormula.assignedToIds,
      assignedToGroupIds: issueFromFormula.assignedToGroupIds,
      assignedToGroupMemberIds: [],
      includeUnassigned: issueFromFormula.includeUnassigned,
      includeUnscheduled: issueFromFormula.includeUnscheduled,
      dueDateMode: issueDueSaved.mode,
      dueDateRelative: issueDueSaved.relative,
      ...(issueDueSaved.start !== undefined
        ? { dueDateStart: issueDueSaved.start, dueDateEnd: issueDueSaved.end ?? '' }
        : {}),
      scheduleDateMode: scheduleSaved.mode,
      scheduleDateRelative: scheduleSaved.relative,
      ...(scheduleSaved.start !== undefined
        ? {
            scheduleDateStart: scheduleSaved.start,
            scheduleDateEnd: scheduleSaved.end ?? '',
          }
        : {}),
    },
    ganttZoom,
    showEmptyProjects,
    ...(ganttDateSaved
      ? {
          ganttDateMode: ganttDateSaved.mode,
          ganttDateRelative: ganttDateSaved.relative,
          ...(ganttDateSaved.start !== undefined
            ? { ganttStartValue: ganttDateSaved.start, ganttEndValue: ganttDateSaved.end ?? '' }
            : {}),
        }
      : {}),
    ...(timeRecordSaved
      ? {
          timeRecordDateMode: timeRecordSaved.mode,
          timeRecordDateRelative: timeRecordSaved.relative,
          ...(timeRecordSaved.start !== undefined
            ? {
                timeRecordStartDate: timeRecordSaved.start,
                timeRecordEndDate: timeRecordSaved.end ?? '',
              }
            : {}),
        }
      : {}),
    timeRecordFilterUserIds: showTimeFields ? timeFromFormula.filterUserIds : [],
    listSort,
    issueSort,
    displaySort,
  };

  return (
    <div className="bg-white rounded-lg shadow mb-4">
      <div className="flex flex-wrap items-center gap-3 p-3 border-b border-gray-100">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none z-10"
          />
          <TextInput
            placeholder="プロジェクト名、識別子、説明、企業名..."
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            size="small"
            showFloatingLabel={false}
            className="pl-9 w-full"
          />
        </div>
        <SavedSearchDropdown
          viewMode={viewMode}
          activeId={activeSavedSearchId}
          currentFilter={currentFilter}
          onLoad={onLoadSavedSearch}
          searches={savedSearches}
          onReload={onReloadSavedSearches}
        />
        <button
          type="button"
          onClick={onNewProjectClick}
          className="bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 text-sm shadow-sm transition-all whitespace-nowrap shrink-0"
        >
          新規プロジェクト
        </button>
      </div>

      <div className="p-3 space-y-3">
        <FilterRow label="条件">
          <div className="w-full basis-full min-w-0">
            <ProjectFilterFormulaEditor
              value={projectFormula}
              onChange={onProjectFormulaChange}
              companies={companies}
              memberOptions={groupedUserOptions}
              trackers={trackers}
              issueStatuses={statuses}
              showIssueFields={showTicketFilters}
              showTimeFields={showTimeFields}
            />
          </div>
        </FilterRow>

        {((viewMode === 'list' && onSortClick) ||
          ((viewMode === 'gantt' || viewMode === 'time') && onDisplaySortClick) ||
          (viewMode === 'kanban' && onIssueSortClick)) ? (
          <FilterRow label="並び替え">
            {viewMode === 'list' && onSortClick && (
              <button
                type="button"
                onClick={onSortClick}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 min-h-[32px] whitespace-nowrap shrink-0"
              >
                <ArrowUpDown size={12} />
                プロジェクト
              </button>
            )}
            {(viewMode === 'gantt' || viewMode === 'time') && onDisplaySortClick && (
              <button
                type="button"
                onClick={onDisplaySortClick}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 min-h-[32px] whitespace-nowrap shrink-0"
              >
                <ArrowUpDown size={12} />
                並び替え
              </button>
            )}
            {viewMode === 'kanban' && onIssueSortClick && (
              <button
                type="button"
                onClick={onIssueSortClick}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 min-h-[32px] whitespace-nowrap shrink-0"
              >
                <ArrowUpDown size={12} />
                チケット
              </button>
            )}
          </FilterRow>
        ) : null}

        {showGanttRange && (
          <FilterRow label="ガント">
            <DateRangeSpecify label="表示期間" value={ganttDate} onChange={onGanttDateChange} />
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showEmptyProjects}
                onChange={(e) => onShowEmptyProjectsChange(e.target.checked)}
                className="rounded border-gray-300 text-sky-600 focus:ring-sky-500 w-3.5 h-3.5"
              />
              <span className="text-xs text-gray-600">チケットなしのプロジェクトを表示</span>
            </label>
          </FilterRow>
        )}

      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-t border-gray-100 text-xs text-gray-500">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{projectCount} プロジェクト</span>
          {showTicketFilters && issueCount != null && (
            <>
              <span className="text-gray-300">·</span>
              <span>{issueCount} チケット</span>
            </>
          )}
          {showTimeFields && entryCount != null && (
            <>
              <span className="text-gray-300">·</span>
              <span>{entryCount} 記録</span>
            </>
          )}
        </div>
        {hasActiveFilter && (
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800"
          >
            <X size={14} />
            条件をすべてクリア
          </button>
        )}
      </div>
    </div>
  );
}
