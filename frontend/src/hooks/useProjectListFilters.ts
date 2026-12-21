import { useCallback, useEffect, useMemo, useState } from 'react';
import { defaultIssueFilterCriteria, type IssueFilterCriteria } from '../utils/issueFilter';
import {
  PROJECT_LIST_RESET_EVENT,
  PROJECT_LIST_STORAGE_KEY,
  defaultPersistedProjectList,
  readPersistedProjectList,
  type PersistedProjectList,
  type ProjectListViewMode,
} from '../utils/projectListStorage';
import type { ProjectListSort } from '../utils/projectTree';
import type { IssueListSort } from '../utils/issueSort';
import {
  issueSortsFromDisplay,
  mergeDisplaySortFromIssueSort,
  mergeDisplaySortFromListSort,
  projectSortsFromDisplay,
  type DisplaySort,
} from '../utils/displaySort';

export function useProjectListFilters(initialViewMode?: ProjectListViewMode) {
  const persisted = useMemo(() => readPersistedProjectList(), []);
  const defaults = defaultPersistedProjectList();

  const [viewMode, setViewMode] = useState<ProjectListViewMode>(
    () => initialViewMode ?? persisted?.viewMode ?? defaults.viewMode,
  );
  const [searchQuery, setSearchQuery] = useState<string>(
    () => persisted?.searchQuery ?? defaults.searchQuery,
  );
  const [projectFormula, setProjectFormula] = useState<string>(
    () => persisted?.projectFormula ?? defaults.projectFormula,
  );
  const [issueFilter, setIssueFilter] = useState<IssueFilterCriteria>(
    () => persisted?.issueFilter ?? defaults.issueFilter,
  );
  const [ganttZoom, setGanttZoom] = useState<'day' | 'month' | 'year'>(
    () => persisted?.ganttZoom ?? defaults.ganttZoom,
  );
  const [showEmptyProjects, setShowEmptyProjects] = useState(
    () => persisted?.showEmptyProjects ?? defaults.showEmptyProjects,
  );
  const [listSort, setListSortState] = useState<ProjectListSort[]>(
    () => persisted?.listSort ?? defaults.listSort,
  );
  const [issueSort, setIssueSortState] = useState<IssueListSort[]>(
    () => persisted?.issueSort ?? defaults.issueSort,
  );
  const [displaySort, setDisplaySortState] = useState<DisplaySort[]>(
    () => persisted?.displaySort ?? defaults.displaySort,
  );

  const setListSort = useCallback((next: ProjectListSort[]) => {
    setListSortState(next);
    setDisplaySortState((prev) => mergeDisplaySortFromListSort(prev, next));
  }, []);

  const setIssueSort = useCallback((next: IssueListSort[]) => {
    setIssueSortState(next);
    setDisplaySortState((prev) => mergeDisplaySortFromIssueSort(prev, next));
  }, []);

  const setDisplaySort = useCallback((next: DisplaySort[]) => {
    setDisplaySortState(next);
    setListSortState(projectSortsFromDisplay(next));
    setIssueSortState(issueSortsFromDisplay(next));
  }, []);

  useEffect(() => {
    try {
      const payload: PersistedProjectList = {
        v: 1,
        viewMode,
        searchQuery,
        projectFormula,
        issueFilter,
        ganttZoom,
        showEmptyProjects,
        listSort,
        issueSort,
        displaySort,
      };
      sessionStorage.setItem(PROJECT_LIST_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota / private mode
    }
  }, [
    viewMode,
    searchQuery,
    projectFormula,
    issueFilter,
    ganttZoom,
    showEmptyProjects,
    listSort,
    issueSort,
    displaySort,
  ]);

  useEffect(() => {
    const onReset = () => {
      const d = defaultPersistedProjectList();
      setViewMode(d.viewMode);
      setSearchQuery(d.searchQuery);
      setProjectFormula(d.projectFormula);
      setIssueFilter(d.issueFilter);
      setGanttZoom(d.ganttZoom);
      setShowEmptyProjects(d.showEmptyProjects);
      setListSortState(d.listSort);
      setIssueSortState(d.issueSort);
      setDisplaySortState(d.displaySort);
    };
    window.addEventListener(PROJECT_LIST_RESET_EVENT, onReset);
    return () => window.removeEventListener(PROJECT_LIST_RESET_EVENT, onReset);
  }, []);

  const resetProjectFilter = useCallback(() => {
    setSearchQuery('');
    setProjectFormula('');
  }, []);

  const resetIssueFilter = useCallback(() => {
    setIssueFilter(defaultIssueFilterCriteria());
  }, []);

  const updateIssueFilter = useCallback((patch: Partial<IssueFilterCriteria>) => {
    setIssueFilter((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    viewMode,
    setViewMode,
    searchQuery,
    setSearchQuery,
    projectFormula,
    setProjectFormula,
    resetProjectFilter,
    issueFilter,
    setIssueFilter,
    updateIssueFilter,
    resetIssueFilter,
    ganttZoom,
    setGanttZoom,
    showEmptyProjects,
    setShowEmptyProjects,
    listSort,
    setListSort,
    issueSort,
    setIssueSort,
    displaySort,
    setDisplaySort,
  };
}
