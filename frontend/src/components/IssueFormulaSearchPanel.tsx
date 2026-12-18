import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, X } from 'lucide-react';
import api from '../api/client';
import { IssueStatus, Tracker } from '../types';
import {
  buildGroupedUserOptions,
  type GroupedUserOptionGroup,
} from '../utils/groupedUserOptions';
import { isDefaultGanttDisplayDate } from '../utils/dateRangeSpecify';
import DateRangeSpecify, { type DateRangeSpecifyValue } from './DateRangeSpecify';
import ProjectFilterFormulaEditor from './ProjectFilterFormulaEditor';

interface IssueFormulaSearchPanelProps {
  formula: string;
  onFormulaChange: (next: string) => void;
  issueCount: number;
  onIssueSortClick?: () => void;
  /** ガント表示期間（指定時のみ表示。プロジェクト一覧と同じ DateRangeSpecify） */
  ganttDate?: DateRangeSpecifyValue;
  onGanttDateChange?: (value: DateRangeSpecifyValue) => void;
  onResetGanttDate?: () => void;
}

export default function IssueFormulaSearchPanel({
  formula,
  onFormulaChange,
  issueCount,
  onIssueSortClick,
  ganttDate,
  onGanttDateChange,
  onResetGanttDate,
}: IssueFormulaSearchPanelProps) {
  const [trackers, setTrackers] = useState<Tracker[]>([]);
  const [statuses, setStatuses] = useState<IssueStatus[]>([]);
  const [users, setUsers] = useState<{ id: number; firstName: string; lastName: string }[]>([]);
  const [groups, setGroups] = useState<GroupedUserOptionGroup[]>([]);

  useEffect(() => {
    api.get('/issues/meta/options').then((res) => {
      setTrackers(res.data.trackers ?? []);
      setStatuses(res.data.statuses ?? []);
      setUsers(res.data.users ?? []);
      setGroups(res.data.groups ?? []);
    });
  }, []);

  const memberOptions = useMemo(
    () => buildGroupedUserOptions({ users, groups }),
    [users, groups],
  );

  const showGanttRange = ganttDate != null && onGanttDateChange != null;
  const hasActiveFormula = formula.trim() !== '';
  const hasActivePeriod = showGanttRange && !isDefaultGanttDisplayDate(ganttDate);
  const hasActiveFilter = hasActiveFormula || hasActivePeriod;

  const handleReset = () => {
    onFormulaChange('');
    onResetGanttDate?.();
  };

  return (
    <div className="bg-white rounded-lg shadow">
      <div className="p-3 space-y-3">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <span className="text-xs font-medium text-slate-500 w-[4.5rem] shrink-0 pt-2">条件</span>
          <div className="flex-1 min-w-0">
            <ProjectFilterFormulaEditor
              value={formula}
              onChange={onFormulaChange}
              memberOptions={memberOptions}
              trackers={trackers}
              issueStatuses={statuses}
              showProjectFields={false}
              showIssueFields
            />
          </div>
        </div>

        {onIssueSortClick && (
          <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
            <span className="text-xs font-medium text-slate-500 w-[4.5rem] shrink-0 pt-2">
              並び替え
            </span>
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <button
                type="button"
                onClick={onIssueSortClick}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 min-h-[32px] whitespace-nowrap shrink-0"
              >
                <ArrowUpDown size={12} />
                チケット
              </button>
            </div>
          </div>
        )}

        {showGanttRange && (
          <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
            <span className="text-xs font-medium text-slate-500 w-[4.5rem] shrink-0 pt-2">ガント</span>
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <DateRangeSpecify
                label="表示期間"
                value={ganttDate}
                onChange={onGanttDateChange}
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-t border-gray-100 text-xs text-gray-500">
        <span>{issueCount} チケット</span>
        {hasActiveFilter && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800"
          >
            <X size={14} />
            条件をクリア
          </button>
        )}
      </div>
    </div>
  );
}
