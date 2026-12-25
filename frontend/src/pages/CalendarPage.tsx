import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import api from '../api/client';
import { Issue, User, WorkCalendarSettings } from '../types';
import IssueDetailModal from '../components/IssueDetailModal';
import { IssueFormModal } from '../components/IssueForm';
import { isNonWorkingDay } from '../utils/holidayCalendar';

type ViewMode = 'month' | 'week' | 'day';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, count: number): Date {
  const result = startOfDay(date);
  result.setDate(result.getDate() + count);
  return result;
}

function startOfWeek(date: Date): Date {
  const result = startOfDay(date);
  result.setDate(result.getDate() - result.getDay());
  return result;
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateSettingName(date: Date, settings: WorkCalendarSettings | null): { name: string; className: string } | null {
  const key = dateKey(date);
  const workday = settings?.workdays.find((entry) => entry.date === key);
  if (workday) return { name: workday.name, className: 'text-emerald-700' };
  const holiday = settings?.holidays.find((entry) => entry.date === key);
  if (holiday) return { name: holiday.name, className: 'text-rose-700' };
  return null;
}

function parseIssueDate(value?: string | null, preserveDatePart = false): Date | null {
  if (!value) return null;
  const datePart = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(value);
  if (!datePart) return null;
  const [year, month, day] = datePart.slice(1).map(Number);
  const dateValidation = new Date(`${datePart[1]}-${datePart[2]}-${datePart[3]}T00:00:00.000Z`);
  if (Number.isNaN(dateValidation.getTime()) || dateValidation.toISOString().slice(0, 10) !== `${datePart[1]}-${datePart[2]}-${datePart[3]}`) {
    return null;
  }
  const parsed = !preserveDatePart && value.includes('T')
    ? new Date(value)
    : new Date(year, month - 1, day);
  if (Number.isNaN(parsed.getTime())) return null;
  return startOfDay(parsed);
}

function visibleDates(anchor: Date, view: ViewMode): Date[] {
  if (view === 'day') return [startOfDay(anchor)];
  if (view === 'week') {
    const first = startOfWeek(anchor);
    return Array.from({ length: 7 }, (_, index) => addDays(first, index));
  }
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const first = startOfWeek(firstOfMonth);
  return Array.from({ length: 42 }, (_, index) => addDays(first, index));
}

function moveAnchor(anchor: Date, view: ViewMode, amount: number): Date {
  if (view === 'day') return addDays(anchor, amount);
  if (view === 'week') return addDays(anchor, amount * 7);
  return new Date(anchor.getFullYear(), anchor.getMonth() + amount, 1);
}

function formatTitle(anchor: Date, dates: Date[], view: ViewMode): string {
  const monthFormatter = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' });
  const dayFormatter = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
  if (view === 'month') return monthFormatter.format(anchor);
  if (view === 'day') return dayFormatter.format(anchor);
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (first.getFullYear() === last.getFullYear() && first.getMonth() === last.getMonth()) {
    return `${monthFormatter.format(first)} ${first.getDate()}日〜${last.getDate()}日`;
  }
  return `${dayFormatter.format(first)}〜${dayFormatter.format(last)}`;
}

function scheduleForIssue(issue: Issue): { start: Date; end: Date } | null {
  const startDate = parseIssueDate(issue.startDate);
  const endDate = parseIssueDate(issue.endDate);
  const dueDate = parseIssueDate(issue.dueDate, true);

  if (!startDate && !endDate) {
    return dueDate ? { start: dueDate, end: dueDate } : null;
  }
  const start = startDate ?? endDate!;
  const end = endDate ?? startDate!;
  return start <= end ? { start, end } : { start: end, end: start };
}

function issueLabel(issue: Issue): string {
  return [issue.tracker?.name, issue.subject].filter(Boolean).join(' · ');
}

function projectLabel(issue: Issue): string | undefined {
  if (!issue.project) return undefined;
  return issue.project.company?.name
    ? `${issue.project.company.name} / ${issue.project.name}`
    : issue.project.name;
}

export default function CalendarPage({ user }: { user: User }) {
  const [view, setView] = useState<ViewMode>('month');
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [issues, setIssues] = useState<Issue[]>([]);
  const [calendarSettings, setCalendarSettings] = useState<WorkCalendarSettings | null>(null);
  const [selectedIssueId, setSelectedIssueId] = useState<number | null>(null);
  const [editingIssueId, setEditingIssueId] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [calendarSettingsError, setCalendarSettingsError] = useState('');
  const [toolbarHeight, setToolbarHeight] = useState(0);
  const calendarPageRef = useRef<HTMLElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const dates = useMemo(() => visibleDates(anchor, view), [anchor, view]);
  const firstDate = dates[0];
  const lastDate = dates[dates.length - 1];

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;

    const updateHeight = () => setToolbarHeight(toolbar.getBoundingClientRect().height);
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    api.get<WorkCalendarSettings>('/settings/calendar')
      .then((response) => {
        if (active) setCalendarSettings(response.data);
      })
      .catch((requestError) => {
        console.error('Failed to fetch calendar holiday settings:', requestError);
        if (active) setCalendarSettingsError('休日設定を取得できませんでした。');
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setIssues([]);
    const requestStartDate = view === 'month'
      ? new Date(anchor.getFullYear(), anchor.getMonth(), 1)
      : firstDate;
    const requestEndDate = view === 'month'
      ? new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
      : lastDate;
    api.get('/calendar', {
      params: { startDate: dateKey(requestStartDate), endDate: dateKey(requestEndDate) },
    }).then((response) => {
      if (active) setIssues(response.data);
    }).catch((requestError) => {
      if (active) {
        setError(requestError.response?.data?.error || 'カレンダーのチケット取得に失敗しました');
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [view, anchor.getTime(), firstDate.getTime(), lastDate.getTime(), refreshKey]);

  const issuesByDate = useMemo(() => {
    const byDate = new Map<string, Issue[]>();
    const visibleDateKeys = new Set(dates.map(dateKey));
    for (const issue of issues) {
      const schedule = scheduleForIssue(issue);
      if (!schedule) continue;
      const start = schedule.start < firstDate ? firstDate : schedule.start;
      const end = schedule.end > lastDate ? lastDate : schedule.end;
      for (let date = start; date <= end; date = addDays(date, 1)) {
        const key = dateKey(date);
        if (!visibleDateKeys.has(key)) continue;
        const entries = byDate.get(key) ?? [];
        entries.push(issue);
        byDate.set(key, entries);
      }
    }
    for (const entries of byDate.values()) {
      entries.sort((a, b) => a.subject.localeCompare(b.subject, 'ja') || a.id - b.id);
    }
    return byDate;
  }, [issues, dates, firstDate.getTime(), lastDate.getTime()]);

  const title = formatTitle(anchor, dates, view);
  const todayKey = dateKey(startOfDay(new Date()));

  const renderEvents = (date: Date) => {
    const events = issuesByDate.get(dateKey(date)) ?? [];
    return (
      <div className="mt-1 space-y-1">
        {events.map((issue) => (
          <button
            key={issue.id}
            type="button"
            onClick={() => setSelectedIssueId(issue.id)}
            aria-label={`チケット詳細: ${issue.subject}`}
            title={`${issueLabel(issue)}${projectLabel(issue) ? ` — ${projectLabel(issue)}` : ''}`}
            className="block w-full truncate rounded bg-sky-100 px-1.5 py-1 text-left text-xs text-sky-900 hover:bg-sky-200"
          >
            <span className="flex min-w-0 items-center gap-1 font-medium">
              {issue.tracker?.name && (
                <span className="inline-flex max-w-[40%] shrink-0 truncate rounded bg-sky-200 px-1 py-0.5 text-[10px] font-semibold leading-none text-sky-900">
                  {issue.tracker.name}
                </span>
              )}
              <span className="truncate">{issue.subject}</span>
            </span>
            {projectLabel(issue) && (
              <span className="block truncate text-[10px] text-sky-800">
                {projectLabel(issue)}
              </span>
            )}
          </button>
        ))}
      </div>
    );
  };

  const renderMonthWeek = (weekDates: Date[], weekIndex: number, month: Date) => {
    const segmentsByIssue = new Map<number, { issue: Issue; startColumn: number; endColumn: number }>();
    weekDates.forEach((date, column) => {
      if (date.getFullYear() !== month.getFullYear() || date.getMonth() !== month.getMonth()) return;
      for (const issue of issuesByDate.get(dateKey(date)) ?? []) {
        const segment = segmentsByIssue.get(issue.id);
        if (segment) {
          segment.endColumn = column;
        } else {
          segmentsByIssue.set(issue.id, { issue, startColumn: column, endColumn: column });
        }
      }
    });

    const laneEnds: number[] = [];
    const segments = [...segmentsByIssue.values()]
      .sort((a, b) => a.startColumn - b.startColumn || a.endColumn - b.endColumn ||
        a.issue.subject.localeCompare(b.issue.subject, 'ja') || a.issue.id - b.issue.id)
      .map((segment) => {
        let lane = laneEnds.findIndex((endColumn) => endColumn < segment.startColumn);
        if (lane === -1) lane = laneEnds.length;
        laneEnds[lane] = segment.endColumn;
        return { ...segment, lane };
      });

    const gridTemplateRows = `repeat(${Math.max(1, laneEnds.length)}, 1.25rem)`;

    return (
      <div key={weekIndex} className="relative border-b border-gray-200">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 grid grid-cols-7">
          {weekDates.map((date, column) => {
            return (
              <div
                key={`day-background-${weekIndex}-${column}`}
                className={[
                  'min-w-0 border-r border-gray-200',
                  column === 6 ? 'border-r-0' : '',
                  isNonWorkingDay(date, calendarSettings)
                    ? 'bg-rose-50/40'
                    : dateKey(date) === todayKey
                      ? 'bg-sky-50'
                      : date.getFullYear() !== month.getFullYear() || date.getMonth() !== month.getMonth()
                        ? 'bg-gray-50'
                        : '',
                ].filter(Boolean).join(' ')}
              >
              </div>
            );
          })}
        </div>
        <div className="relative z-10">
          <div className="grid grid-cols-7">
            {weekDates.map((date) => {
              const key = dateKey(date);
              const dateSetting = dateSettingName(date, calendarSettings);
              return (
                <div key={key} className="flex min-w-0 items-center gap-1 px-1.5 py-1">
                  <span className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 text-xs ${key === todayKey ? 'bg-sky-600 font-semibold text-white' : 'text-gray-700'}`}>
                    {date.getDate()}
                  </span>
                  {dateSetting && (
                    <span className={`min-w-0 truncate text-[10px] ${dateSetting.className}`} title={dateSetting.name}>
                      {dateSetting.name}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div
            className="grid min-h-20 grid-cols-7 gap-y-1 py-1"
            style={{ gridTemplateRows }}
          >
            {segments.map((segment) => (
              <button
                key={`${segment.issue.id}-${weekIndex}`}
                type="button"
                onClick={() => setSelectedIssueId(segment.issue.id)}
                aria-label={`チケット詳細: ${segment.issue.subject}`}
                title={`${issueLabel(segment.issue)}${projectLabel(segment.issue) ? ` — ${projectLabel(segment.issue)}` : ''}`}
                className="z-10 mx-0.5 h-5 min-w-0 self-center overflow-hidden rounded bg-sky-100 px-1.5 text-left text-xs leading-5 text-sky-900 hover:bg-sky-200"
                style={{ gridColumn: `${segment.startColumn + 1} / ${segment.endColumn + 2}`, gridRow: segment.lane + 1 }}
              >
                <span className="flex min-w-0 items-center gap-1 font-medium">
                  {segment.issue.tracker?.name && (
                    <span className="inline-flex max-w-[40%] shrink-0 truncate rounded bg-sky-200 px-1 py-0.5 text-[10px] font-semibold leading-none text-sky-900">
                      {segment.issue.tracker.name}
                    </span>
                  )}
                  <span className="truncate">{segment.issue.subject}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderMonthCalendar = () => (
    <section className="border-b border-gray-200 last:border-b-0">
      <div className="sticky z-20 bg-gray-50" style={{ top: toolbarHeight }}>
        <div className="grid grid-cols-7 border-b border-gray-300">
          {WEEKDAYS.map((weekday, index) => (
            <div
              key={weekday}
              className={`px-2 py-2 text-center text-xs font-medium ${(calendarSettings?.holidayWeekdays ?? [0, 6]).includes(index) ? 'text-rose-600' : 'text-gray-600'}`}
            >
              {weekday}
            </div>
          ))}
        </div>
      </div>
      <div>
        {Array.from({ length: Math.ceil(dates.length / 7) }, (_, weekIndex) =>
          renderMonthWeek(dates.slice(weekIndex * 7, weekIndex * 7 + 7), weekIndex, anchor))}
      </div>
    </section>
  );

  const scrollCalendarPageToTop = () => {
    const main = calendarPageRef.current?.closest('main');
    if (main instanceof HTMLElement) main.scrollTop = 0;
  };

  const handleMonthNavigation = (amount: number) => {
    setAnchor(moveAnchor(anchor, view, amount));
    scrollCalendarPageToTop();
  };

  const handleToday = () => {
    setAnchor(startOfDay(new Date()));
    scrollCalendarPageToTop();
  };

  const handleViewChange = (nextView: ViewMode) => {
    setView(nextView);
    scrollCalendarPageToTop();
  };

  const handleEditIssue = () => {
    if (selectedIssueId === null) return;
    setEditingIssueId(selectedIssueId);
    setSelectedIssueId(null);
  };

  const restoreIssueDetail = () => {
    if (editingIssueId !== null) setSelectedIssueId(editingIssueId);
    setEditingIssueId(null);
  };

  const handleEditSuccess = () => {
    const editedIssueId = editingIssueId;
    setEditingIssueId(null);
    setRefreshKey((current) => current + 1);
    if (editedIssueId !== null) setSelectedIssueId(editedIssueId);
  };

  return (
    <section ref={calendarPageRef}>
      <div ref={toolbarRef} className="sticky top-0 z-30 -mx-4 mb-6 flex flex-wrap items-center justify-between gap-3 bg-gray-50/95 px-4 pt-0 pb-2 backdrop-blur">
        <h1 className="text-2xl font-bold text-slate-800">カレンダー</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border border-gray-300 bg-white">
            <button
              type="button"
              onClick={() => handleMonthNavigation(-1)}
              aria-label="前へ"
              className="rounded-l-md p-2 text-gray-600 hover:bg-gray-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="border-x border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
            >
              今日
            </button>
            <button
              type="button"
              onClick={() => handleMonthNavigation(1)}
              aria-label="次へ"
              className="rounded-r-md p-2 text-gray-600 hover:bg-gray-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <h2 className="min-w-40 text-center text-base font-semibold text-slate-700">{title}</h2>
          <div className="flex rounded-md border border-gray-300 bg-white p-0.5">
            {([
              ['month', '月'],
              ['week', '週'],
              ['day', '日'],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={view === mode}
                onClick={() => handleViewChange(mode)}
                className={`rounded px-3 py-1.5 text-sm ${view === mode ? 'bg-sky-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {calendarSettingsError && (
        <div role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {calendarSettingsError}
        </div>
      )}
      {loading && (
        <div className="mb-2 text-sm text-gray-500">読み込み中...</div>
      )}

      <div className="overflow-clip rounded-lg border border-gray-300 bg-white">
          {view === 'month' ? (
            renderMonthCalendar()
          ) : (
            <>
              {view === 'week' && (
                <div
                  className="sticky z-20 grid grid-cols-7 border-b border-gray-300 bg-gray-50"
                  style={{ top: toolbarHeight }}
                >
                  {WEEKDAYS.map((weekday, index) => (
                    <div
                      key={weekday}
                      className={`px-2 py-2 text-center text-xs font-medium ${(calendarSettings?.holidayWeekdays ?? [0, 6]).includes(index) ? 'text-rose-600' : 'text-gray-600'}`}
                    >
                      {weekday}
                    </div>
                  ))}
                </div>
              )}
              <div className={view === 'day' ? 'grid grid-cols-1' : 'grid grid-cols-7'}>
                {dates.map((date, index) => {
                  const key = dateKey(date);
                  const dateSetting = dateSettingName(date, calendarSettings);
                  return (
                    <div
                      key={key}
                      className={[
                        'min-w-0 border-b border-r border-gray-200 p-1.5',
                        'min-h-[28rem]',
                        isNonWorkingDay(date, calendarSettings) ? 'bg-rose-50/40' : key === todayKey ? 'bg-sky-50' : '',
                        view !== 'day' && index % 7 === 6 ? 'border-r-0' : '',
                      ].filter(Boolean).join(' ')}
                    >
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1">
                          <span className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 text-xs ${key === todayKey ? 'bg-sky-600 font-semibold text-white' : 'text-gray-700'}`}>
                            {view === 'day' ? dayLabel(date) : date.getDate()}
                          </span>
                          {dateSetting && (
                            <span className={`min-w-0 truncate text-xs ${dateSetting.className}`} title={dateSetting.name}>
                              {dateSetting.name}
                            </span>
                          )}
                        </div>
                        {view === 'day' && <span className="text-sm text-gray-500">{WEEKDAYS[date.getDay()]}曜日</span>}
                      </div>
                      {renderEvents(date)}
                    </div>
                  );
                })}
              </div>
            </>
          )}
      </div>
      <IssueDetailModal
        isOpen={selectedIssueId !== null}
        onClose={() => setSelectedIssueId(null)}
        issueId={selectedIssueId}
        user={user}
        onEdit={handleEditIssue}
      />
      {editingIssueId !== null && (
        <IssueFormModal
          isOpen
          onClose={restoreIssueDetail}
          title="チケット編集"
          issueId={String(editingIssueId)}
          onSuccess={handleEditSuccess}
          onCancel={restoreIssueDetail}
        />
      )}
      {view !== 'month' && !loading && !error && issues.length === 0 && (
        <p className="mt-4 text-center text-sm text-gray-500">この期間に表示するチケットはありません。</p>
      )}
    </section>
  );
}

function dayLabel(date: Date): string {
  return new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
}
