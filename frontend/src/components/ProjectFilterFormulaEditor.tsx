import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DATE_RANGE_RELATIVE_OPTIONS,
  isDateRangeRelativePreset,
  relativePresetLabel,
  resolveRelativeDateRange,
  type DateRangeRelativePreset,
} from '../utils/dateRangeSpecify';
import { SELF_COMPANY_FILTER_VALUE } from '../utils/projectFilter';
import { UNASSIGNED_ASSIGNEE_VALUE } from '../utils/issueFilter';
import {
  FIELD_SCOPE_SEP,
  FORMULA_FIELDS,
  SCHEDULE_UNSCHEDULED_VALUE,
  appendFieldToFormula,
  dateConstraintFromSpan,
  fieldDisplayLabel,
  fieldScope,
  findConditionSpans,
  formatDateConstraintLabel,
  formatDateFieldCondition,
  compareOpChoicesForField,
  compareOpLabel,
  insertFieldAtOffset,
  insertFormulaFragment,
  insertOperatorAtOffset,
  isDateFormulaFieldKey,
  isTextFormulaField,
  moveFormulaRange,
  parseProjectFormula,
  removeFormulaRange,
  replaceConditionFragment,
  replaceConditionValues,
  setConditionCompareOp,
  tokenizeFormulaDisplay,
  type CompareOp,
  type FormulaConditionSpan,
  type FormulaFieldKey,
  type FormulaScope,
} from '../utils/projectFilterFormula';
import type { IssueStatus, ProjectCompanyOption, Tracker } from '../types';
import { PROJECT_STATUS_OPTIONS } from '../utils/projectStatus';
import Combobox, { type ComboboxOption } from './Combobox';
import DateInput from './DateInput';
import Portal from './Portal';

function isDateFormulaField(field: FormulaFieldKey): boolean {
  return isDateFormulaFieldKey(field);
}

function spanDateMode(span: FormulaConditionSpan): 'relative' | 'direct' {
  const constraint = dateConstraintFromSpan(
    span.field === 'issue.schedule'
      ? {
          ...span,
          values: span.values.filter((v) => v !== SCHEDULE_UNSCHEDULED_VALUE),
        }
      : span,
  );
  return constraint.kind === 'relative' ? 'relative' : 'direct';
}

function spanDirectDates(span: FormulaConditionSpan): { start: string; end: string } {
  const constraint = dateConstraintFromSpan(
    span.field === 'issue.schedule'
      ? {
          ...span,
          values: span.values.filter((v) => v !== SCHEDULE_UNSCHEDULED_VALUE),
        }
      : span,
  );
  if (constraint.kind === 'range') return { start: constraint.start, end: constraint.end };
  return { start: '', end: '' };
}

type OpChip = { label: string; insert: string };

const OPERATOR_CHIPS: OpChip[] = [
  { label: 'AND', insert: 'AND' },
  { label: 'OR', insert: 'OR' },
  { label: 'NOT', insert: 'NOT' },
  { label: '(', insert: '(' },
  { label: ')', insert: ')' },
];


/** dataTransfer のカスタム MIME はブラウザで不安定なため、text/plain + モジュール変数で運ぶ */
const DRAG_TEXT_PREFIX = 'projecthub-formula:';
type FormulaDragPayload =
  | { kind: 'field'; key: FormulaFieldKey }
  | { kind: 'op'; value: string }
  | { kind: 'move'; start: number; end: number; text: string };

let activeFormulaDrag: FormulaDragPayload | null = null;
/** 数式面へのドロップが成功したか（dragEnd での枠外削除判定用） */
let formulaDropSucceeded = false;

function encodeDragPayload(payload: FormulaDragPayload): string {
  if (payload.kind === 'field') return `${DRAG_TEXT_PREFIX}field:${payload.key}`;
  if (payload.kind === 'op') return `${DRAG_TEXT_PREFIX}op:${payload.value}`;
  return `${DRAG_TEXT_PREFIX}move:${payload.start}:${payload.end}`;
}

function parseDragPayload(e: React.DragEvent): FormulaDragPayload | null {
  if (activeFormulaDrag) return activeFormulaDrag;
  const plain = e.dataTransfer.getData('text/plain') || '';
  if (plain.startsWith(`${DRAG_TEXT_PREFIX}field:`)) {
    const key = plain.slice(`${DRAG_TEXT_PREFIX}field:`.length) as FormulaFieldKey;
    if (FORMULA_FIELDS.some((f) => f.key === key)) return { kind: 'field', key };
  }
  if (plain.startsWith(`${DRAG_TEXT_PREFIX}op:`)) {
    return { kind: 'op', value: plain.slice(`${DRAG_TEXT_PREFIX}op:`.length) };
  }
  if (plain.startsWith(`${DRAG_TEXT_PREFIX}move:`)) {
    const rest = plain.slice(`${DRAG_TEXT_PREFIX}move:`.length);
    const [a, b] = rest.split(':');
    const start = Number(a);
    const end = Number(b);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      return { kind: 'move', start, end, text: '' };
    }
  }
  const field = FORMULA_FIELDS.find((f) => f.insert === plain || f.key === plain)?.key;
  if (field) return { kind: 'field', key: field };
  if (/^(AND|OR|NOT|\(|\))$/i.test(plain.trim())) {
    const t = plain.trim();
    return { kind: 'op', value: /^(AND|OR|NOT)$/i.test(t) ? t.toUpperCase() : t };
  }
  return null;
}

function isFormulaDrag(e: React.DragEvent): boolean {
  if (activeFormulaDrag) return true;
  const types = Array.from(e.dataTransfer.types || []);
  return types.some((t) => t === 'text/plain' || t === 'Text');
}

function ChipButton({
  label,
  payload,
  title,
  onInsert,
  tone = 'field',
}: {
  label: string;
  payload: FormulaDragPayload;
  title?: string;
  onInsert: () => void;
  tone?: 'field' | 'op';
}) {
  const toneClass =
    tone === 'op'
      ? 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
      : 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100';

  return (
    <span
      role="button"
      tabIndex={0}
      draggable
      title={title ?? label}
      onDragStart={(e) => {
        formulaDropSucceeded = false;
        activeFormulaDrag = payload;
        e.dataTransfer.setData('text/plain', encodeDragPayload(payload));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onDragEnd={() => {
        activeFormulaDrag = null;
        formulaDropSucceeded = false;
      }}
      onClick={onInsert}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onInsert();
        }
      }}
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border rounded-md cursor-grab active:cursor-grabbing select-none ${toneClass}`}
    >
      {label}
    </span>
  );
}

function normalizePickerValues(values: string[], field: FormulaFieldKey): string[] {
  if (isTextFormulaField(field)) return values;
  if (values.length === 1 && values[0] === '0') return [];
  return values;
}

function formatValueLabels(
  field: FormulaFieldKey,
  values: string[],
  companies: ProjectCompanyOption[],
  memberOptions: ComboboxOption[],
  trackers: Tracker[],
  issueStatuses: IssueStatus[],
  op?: FormulaConditionSpan['op'],
): string {
  const normalized = normalizePickerValues(values, field);
  if (isTextFormulaField(field)) {
    return values[0] === undefined || values[0] === '' ? '""' : `"${values[0]}"`;
  }
  if (normalized.length === 0) return '0';

  const labelOf = (v: string): string => {
    if (field === 'project.status') {
      return PROJECT_STATUS_OPTIONS.find((o) => String(o.value) === v)?.label ?? v;
    }
    if (field === 'project.company') {
      if (v === SELF_COMPANY_FILTER_VALUE) return '自社';
      return companies.find((c) => String(c.id) === v)?.name ?? v;
    }
    if (field === 'project.member' || field === 'issue.assignee' || field === 'time.user') {
      if (v === UNASSIGNED_ASSIGNEE_VALUE) return '未割当';
      const opt = memberOptions.find((o) => String(o.value) === v);
      return opt ? (opt.isGroupHeader ? `グループ: ${opt.label}` : opt.label) : v;
    }
    if (field === 'issue.tracker') {
      return trackers.find((t) => String(t.id) === v)?.name ?? v;
    }
    if (field === 'issue.status') {
      return issueStatuses.find((s) => String(s.id) === v)?.name ?? v;
    }
    if (field === 'issue.schedule' && v === SCHEDULE_UNSCHEDULED_VALUE) {
      return '未設定を含む';
    }
    if (isDateFormulaField(field)) {
      const found = DATE_RANGE_RELATIVE_OPTIONS.find((o) => o.type === 'option' && o.value === v);
      if (found && found.type === 'option') return found.label;
      if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10).replace(/-/g, '/');
      return relativePresetLabel(v as DateRangeRelativePreset);
    }
    return v;
  };

  if (isDateFormulaField(field)) {
    const includeUnscheduled =
      field === 'issue.schedule' && normalized.includes(SCHEDULE_UNSCHEDULED_VALUE);
    const constraint = dateConstraintFromSpan({
      start: 0,
      end: 0,
      field,
      values: normalized,
      op: op ?? (normalized.length > 1 || isDateRangeRelativePreset(normalized[0] ?? '') ? 'IN' : '='),
      valueStart: 0,
      valueRaw: '',
    });
    let label = formatDateConstraintLabel(constraint);
    if (includeUnscheduled) {
      label = label === '0' ? '未設定を含む' : `${label}, 未設定を含む`;
    }
    return label;
  }

  // 演算子は UI 側で分離表示するため、値ラベルのみ返す
  if (normalized.length === 1) {
    return labelOf(normalized[0]);
  }
  return `(${normalized.map(labelOf).join(', ')})`;
}

interface ProjectFilterFormulaEditorProps {
  value: string;
  onChange: (next: string) => void;
  companies?: ProjectCompanyOption[];
  memberOptions: ComboboxOption[];
  trackers: Tracker[];
  issueStatuses: IssueStatus[];
  /** プロジェクト項目セクションを出すか（プロジェクト詳細では false） */
  showProjectFields?: boolean;
  /** チケット項目セクションを出すか（一覧表示では false） */
  showIssueFields?: boolean;
  /** 時間記録項目セクションを出すか（時間タブのみ true） */
  showTimeFields?: boolean;
}

/** 幅固定の挿入ポイント（アクティブ時もサイズを変えない＝点滅防止） */
function DropSlot({
  insertOffset,
  connectorText,
  isActive,
  onActivate,
}: {
  insertOffset: number;
  connectorText?: string;
  isActive: boolean;
  onActivate: (offset: number) => void;
}) {
  const hasConnector = Boolean(connectorText?.trim());
  return (
    <span
      data-drop-offset={insertOffset}
      onDragOver={(e) => {
        if (!isFormulaDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        onActivate(insertOffset);
      }}
      className={`relative inline-flex items-center justify-center self-stretch min-h-[1.75rem] w-3 shrink-0 ${
        hasConnector ? 'min-w-[2rem] w-auto px-0.5' : ''
      }`}
      title="ここにドロップして挿入"
    >
      {hasConnector && (
        <span className={`whitespace-pre-wrap text-slate-600 ${isActive ? 'opacity-40' : ''}`}>
          {connectorText}
        </span>
      )}
      {isActive && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0.5 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-sky-500"
        />
      )}
    </span>
  );
}

function FieldSection({
  title,
  scope,
  onInsertField,
}: {
  title: string;
  scope: FormulaScope;
  onInsertField: (key: FormulaFieldKey) => void;
}) {
  const fields = FORMULA_FIELDS.filter((f) => f.scope === scope);
  return (
    <fieldset className="min-w-0 rounded-md border border-slate-200 px-1.5 py-1.5">
      <legend className="px-1 text-[11px] font-medium text-slate-600 leading-none">{title}</legend>
      <div className="flex flex-wrap items-center gap-1">
        {fields.map((f) => (
          <ChipButton
            key={f.key}
            label={f.label}
            title={`数式に [${f.scopeLabel}${FIELD_SCOPE_SEP}${f.label}] を追加`}
            payload={{ kind: 'field', key: f.key }}
            onInsert={() => onInsertField(f.key)}
            tone="field"
          />
        ))}
      </div>
    </fieldset>
  );
}

export default function ProjectFilterFormulaEditor({
  value,
  onChange,
  companies = [],
  memberOptions,
  trackers,
  issueStatuses,
  showProjectFields = true,
  showIssueFields = true,
  showTimeFields = false,
}: ProjectFilterFormulaEditorProps) {
  const [dragOver, setDragOver] = useState(false);
  const [dropInsertOffset, setDropInsertOffset] = useState<number | null>(null);
  const [activeSpanIndex, setActiveSpanIndex] = useState<number | null>(null);
  const [pickerMode, setPickerMode] = useState<'value' | 'op' | 'logicOp'>('value');
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null);
  const [activeLogicOp, setActiveLogicOp] = useState<{
    start: number;
    end: number;
    value: string;
  } | null>(null);
  const [dateMode, setDateMode] = useState<'relative' | 'direct'>('relative');
  const surfaceRef = useRef<HTMLDivElement>(null);
  const dropInsertOffsetRef = useRef<number | null>(null);

  const parseResult = useMemo(() => parseProjectFormula(value), [value]);
  const spans = useMemo(() => findConditionSpans(value), [value]);
  const displayTokens = useMemo(() => tokenizeFormulaDisplay(value), [value]);

  const companyOptions = useMemo((): ComboboxOption[] => {
    return [
      { value: SELF_COMPANY_FILTER_VALUE, label: '自社', divider: true },
      ...companies.map((c) => ({ value: c.id, label: c.name })),
    ];
  }, [companies]);

  const closePicker = useCallback(() => {
    setActiveSpanIndex(null);
    setActiveLogicOp(null);
    setPickerAnchor(null);
    setPickerMode('value');
  }, []);

  useEffect(() => {
    if (pickerAnchor == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePicker();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerAnchor, closePicker]);

  const insertField = useCallback(
    (field: FormulaFieldKey) => {
      onChange(appendFieldToFormula(value, field));
      closePicker();
    },
    [closePicker, onChange, value],
  );

  const insertOperator = useCallback(
    (fragment: string) => {
      const trimmed = value.trim();
      if (!trimmed) {
        onChange(fragment);
        return;
      }
      const { next } = insertFormulaFragment(trimmed, fragment, trimmed.length, trimmed.length);
      onChange(next);
      closePicker();
    },
    [closePicker, onChange, value],
  );

  const setInsertOffset = useCallback((offset: number | null) => {
    dropInsertOffsetRef.current = offset;
    setDropInsertOffset((prev) => (prev === offset ? prev : offset));
  }, []);

  const applyDropAt = useCallback(
    (e: React.DragEvent, offset: number | null) => {
      const payload = parseDragPayload(e);
      setDragOver(false);
      setInsertOffset(null);
      if (!payload) {
        activeFormulaDrag = null;
        return;
      }

      const at = offset == null ? value.length : offset;
      formulaDropSucceeded = true;

      if (payload.kind === 'move') {
        onChange(moveFormulaRange(value, payload.start, payload.end, at));
        activeFormulaDrag = null;
        return;
      }

      if (payload.kind === 'field') {
        const scope = fieldScope(payload.key);
        if (
          (!showIssueFields && scope === 'issue') ||
          (!showTimeFields && scope === 'time') ||
          (!showProjectFields && scope === 'project')
        ) {
          formulaDropSucceeded = false;
          activeFormulaDrag = null;
          return;
        }
        onChange(
          offset == null || at >= value.length
            ? appendFieldToFormula(value, payload.key)
            : insertFieldAtOffset(value, payload.key, at),
        );
        activeFormulaDrag = null;
        return;
      }

      onChange(
        offset == null || at >= value.length
          ? insertOperatorAtOffset(value.trim() || '', payload.value, (value.trim() || '').length)
          : insertOperatorAtOffset(value, payload.value, at),
      );
      activeFormulaDrag = null;
    },
    [onChange, setInsertOffset, showIssueFields, showProjectFields, showTimeFields, value],
  );

  const handleSurfaceDragOver = useCallback(
    (e: React.DragEvent) => {
      if (!isFormulaDrag(e)) return;
      e.preventDefault();
      const moving = activeFormulaDrag?.kind === 'move';
      e.dataTransfer.dropEffect = moving ? 'move' : 'copy';
      setDragOver(true);

      const surface = surfaceRef.current;
      if (!surface) return;
      const slots = surface.querySelectorAll<HTMLElement>('[data-drop-offset]');
      if (slots.length === 0) {
        setInsertOffset(value.length);
        return;
      }
      let bestOffset = value.length;
      let bestDist = Number.POSITIVE_INFINITY;
      slots.forEach((el) => {
        const rect = el.getBoundingClientRect();
        const mid = rect.left + rect.width / 2;
        const dist = Math.abs(e.clientX - mid);
        if (dist < bestDist) {
          bestDist = dist;
          bestOffset = Number(el.dataset.dropOffset);
        }
      });
      setInsertOffset(bestOffset);
    },
    [setInsertOffset, value.length],
  );

  const handleTokenDragEnd = useCallback(
    (e: React.DragEvent) => {
      const payload = activeFormulaDrag;
      const succeeded = formulaDropSucceeded;
      activeFormulaDrag = null;
      formulaDropSucceeded = false;
      setDragOver(false);
      setInsertOffset(null);
      // 枠外（または無効ドロップ）で離したら削除
      if (
        payload?.kind === 'move' &&
        !succeeded &&
        e.dataTransfer.dropEffect === 'none'
      ) {
        onChange(removeFormulaRange(value, payload.start, payload.end));
      }
    },
    [onChange, setInsertOffset, value],
  );

  const handleSurfaceDragLeave = useCallback(
    (e: React.DragEvent) => {
      const surface = surfaceRef.current;
      const related = e.relatedTarget as Node | null;
      if (surface && related && surface.contains(related)) return;
      setDragOver(false);
      setInsertOffset(null);
    },
    [setInsertOffset],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      applyDropAt(e, dropInsertOffsetRef.current);
    },
    [applyDropAt],
  );

  const openValuePicker = (index: number, el: HTMLElement) => {
    const span = spans[index];
    if (span && isDateFormulaField(span.field)) {
      setDateMode(spanDateMode(span));
    }
    setPickerMode('value');
    setActiveSpanIndex(index);
    setActiveLogicOp(null);
    setPickerAnchor(el.getBoundingClientRect());
  };

  const openOpPicker = (index: number, el: HTMLElement) => {
    const span = spans[index];
    if (!span || compareOpChoicesForField(span.field) == null) return;
    setPickerMode('op');
    setActiveSpanIndex(index);
    setActiveLogicOp(null);
    setPickerAnchor(el.getBoundingClientRect());
  };

  const openLogicOpPicker = (start: number, end: number, current: string, el: HTMLElement) => {
    setPickerMode('logicOp');
    setActiveSpanIndex(null);
    setActiveLogicOp({ start, end, value: current });
    setPickerAnchor(el.getBoundingClientRect());
  };

  const activeSpan: FormulaConditionSpan | null =
    activeSpanIndex != null ? spans[activeSpanIndex] ?? null : null;

  const dateRelativeOptions = useMemo((): ComboboxOption[] => {
    const now = new Date();
    const opts: ComboboxOption[] = [];
    for (const [index, o] of DATE_RANGE_RELATIVE_OPTIONS.entries()) {
      if (o.type === 'group') {
        opts.push({
          value: `__group__:${index}:${o.label}`,
          label: o.label,
          isGroupLabel: true,
        });
      } else {
        opts.push({ value: o.value, label: relativePresetLabel(o.value, now) });
      }
    }
    return opts;
  }, []);

  /** 相対指定 Combobox: 最長ラベル＋余白の 1.5 倍 */
  const relativeComboboxWidthCh = useMemo(() => {
    let max = 8;
    for (const o of dateRelativeOptions) {
      if (o.isGroupLabel) continue;
      max = Math.max(max, o.label.length);
    }
    return Math.min(Math.max((max + 3) * 1.5, 12), 33);
  }, [dateRelativeOptions]);

  const pickerOptions: ComboboxOption[] = useMemo(() => {
    if (!activeSpan) return [];
    if (isDateFormulaField(activeSpan.field) && dateMode === 'relative') {
      return dateRelativeOptions;
    }
    switch (activeSpan.field) {
      case 'project.status':
        return PROJECT_STATUS_OPTIONS;
      case 'project.company':
        return companyOptions;
      case 'project.member':
      case 'time.user':
        return memberOptions.filter((o) => !o.isGroupLabel && String(o.value) !== '__ungrouped__');
      case 'issue.assignee':
        return [
          { value: UNASSIGNED_ASSIGNEE_VALUE, label: '未割当', divider: true },
          ...memberOptions.filter((o) => !o.isGroupLabel && String(o.value) !== '__ungrouped__'),
        ];
      case 'issue.tracker':
        return trackers.map((t) => ({ value: t.id, label: t.name }));
      case 'issue.status':
        return issueStatuses.map((s) => ({ value: s.id, label: s.name }));
      default:
        return [];
    }
  }, [
    activeSpan,
    companyOptions,
    dateMode,
    dateRelativeOptions,
    issueStatuses,
    memberOptions,
    trackers,
  ]);

  const pickerValue = useMemo(() => {
    if (!activeSpan) return [];
    const normalized = normalizePickerValues(activeSpan.values, activeSpan.field);
    if (isDateFormulaField(activeSpan.field)) {
      return normalized.filter((v) => v !== SCHEDULE_UNSCHEDULED_VALUE);
    }
    return normalized;
  }, [activeSpan]);

  const directDates = useMemo(() => {
    if (!activeSpan || !isDateFormulaField(activeSpan.field)) {
      return { start: '', end: '' };
    }
    return spanDirectDates(activeSpan);
  }, [activeSpan]);

  const scheduleIncludeUnscheduled = useMemo(() => {
    if (!activeSpan || activeSpan.field !== 'issue.schedule') return false;
    return activeSpan.values.includes(SCHEDULE_UNSCHEDULED_VALUE);
  }, [activeSpan]);

  const applyPickerValues = (nextValues: (string | number)[]) => {
    if (activeSpanIndex == null) return;
    const currentSpans = findConditionSpans(value);
    const span = currentSpans[activeSpanIndex];
    if (!span) return;
    if (isDateFormulaField(span.field) && dateMode === 'relative') {
      const relativeVals = nextValues
        .map(String)
        .filter((v) => v !== SCHEDULE_UNSCHEDULED_VALUE && isDateRangeRelativePreset(v));
      const preset = relativeVals[0] ?? 'today';
      const fragment = formatDateFieldCondition(span.field, {
        mode: 'relative',
        relative: preset,
        includeUnscheduled:
          span.field === 'issue.schedule' ? scheduleIncludeUnscheduled : false,
      });
      onChange(replaceConditionFragment(value, span, fragment));
      return;
    }
    onChange(replaceConditionValues(value, span, nextValues.map(String)));
  };

  const applyTextValue = (text: string) => {
    if (activeSpanIndex == null) return;
    const currentSpans = findConditionSpans(value);
    const span = currentSpans[activeSpanIndex];
    if (!span) return;
    onChange(replaceConditionValues(value, span, [text]));
  };

  const applyCompareOp = (op: CompareOp) => {
    if (activeSpanIndex == null) return;
    const currentSpans = findConditionSpans(value);
    const span = currentSpans[activeSpanIndex];
    if (!span) return;
    const next = setConditionCompareOp(value, span, op);
    if (next != null) {
      onChange(next);
      closePicker();
    }
  };

  const applyLogicOp = (next: string) => {
    if (!activeLogicOp) return;
    if (next === activeLogicOp.value) {
      closePicker();
      return;
    }
    onChange(value.slice(0, activeLogicOp.start) + next + value.slice(activeLogicOp.end));
    closePicker();
  };

  const applyDateDirect = (patch: { start?: string; end?: string }) => {
    if (activeSpanIndex == null) return;
    const currentSpans = findConditionSpans(value);
    const span = currentSpans[activeSpanIndex];
    if (!span || !isDateFormulaField(span.field)) return;
    const fragment = formatDateFieldCondition(span.field, {
      mode: 'direct',
      start: patch.start ?? directDates.start,
      end: patch.end ?? directDates.end,
      includeUnscheduled:
        span.field === 'issue.schedule' ? scheduleIncludeUnscheduled : false,
    });
    onChange(replaceConditionFragment(value, span, fragment));
  };

  const applyScheduleUnscheduled = (includeUnscheduled: boolean) => {
    if (activeSpanIndex == null) return;
    const currentSpans = findConditionSpans(value);
    const span = currentSpans[activeSpanIndex];
    if (!span || span.field !== 'issue.schedule') return;
    if (dateMode === 'relative') {
      const preset =
        pickerValue.find((v) => isDateRangeRelativePreset(v)) ?? 'today';
      const fragment = formatDateFieldCondition(span.field, {
        mode: 'relative',
        relative: preset as DateRangeRelativePreset,
        includeUnscheduled,
      });
      onChange(replaceConditionFragment(value, span, fragment));
      return;
    }
    const fragment = formatDateFieldCondition(span.field, {
      mode: 'direct',
      start: directDates.start,
      end: directDates.end,
      includeUnscheduled,
    });
    onChange(replaceConditionFragment(value, span, fragment));
  };

  const switchDateMode = (mode: 'relative' | 'direct') => {
    setDateMode(mode);
    if (activeSpanIndex == null) return;
    const currentSpans = findConditionSpans(value);
    const span = currentSpans[activeSpanIndex];
    if (!span || !isDateFormulaField(span.field)) return;
    if (mode === 'relative') {
      const fragment = formatDateFieldCondition(span.field, {
        mode: 'relative',
        relative: 'today',
        includeUnscheduled:
          span.field === 'issue.schedule' ? scheduleIncludeUnscheduled : false,
      });
      onChange(replaceConditionFragment(value, span, fragment));
      return;
    }
    const range = resolveRelativeDateRange('today');
    const fragment = formatDateFieldCondition(span.field, {
      mode: 'direct',
      start: range.start,
      end: range.end,
      includeUnscheduled:
        span.field === 'issue.schedule' ? scheduleIncludeUnscheduled : false,
    });
    onChange(replaceConditionFragment(value, span, fragment));
  };

  const pickerWidth =
    pickerMode === 'op' || pickerMode === 'logicOp'
      ? 220
      : isDateFormulaField(activeSpan?.field ?? 'project.text')
        ? 560
        : activeSpan?.field === 'issue.assignee' ||
            activeSpan?.field === 'project.member' ||
            activeSpan?.field === 'time.user'
          ? 420
          : 340;

  const pickerStyle: React.CSSProperties = pickerAnchor
    ? {
        position: 'fixed',
        top: Math.min(pickerAnchor.bottom + 4, window.innerHeight - 320),
        left: Math.min(pickerAnchor.left, window.innerWidth - pickerWidth - 12),
        zIndex: 80,
        width: pickerWidth,
      }
    : {};

  return (
    <div className="space-y-2 w-full min-w-0">
      <div className="flex flex-wrap items-start gap-2">
        {showProjectFields && (
          <FieldSection title="プロジェクト" scope="project" onInsertField={insertField} />
        )}
        {showIssueFields && (
          <FieldSection title="チケット" scope="issue" onInsertField={insertField} />
        )}
        {showTimeFields && (
          <FieldSection title="時間記録" scope="time" onInsertField={insertField} />
        )}
        <fieldset className="min-w-0 rounded-md border border-slate-200 px-1.5 py-1.5">
          <legend className="px-1 text-[11px] font-medium text-slate-600 leading-none">演算</legend>
          <div className="flex flex-wrap items-center gap-1">
            {OPERATOR_CHIPS.map((op) => (
              <ChipButton
                key={op.label}
                label={op.label}
                payload={{ kind: 'op', value: op.insert }}
                onInsert={() => insertOperator(op.insert)}
                tone="op"
              />
            ))}
          </div>
        </fieldset>
      </div>

      <div
        ref={surfaceRef}
        onDragOver={handleSurfaceDragOver}
        onDragLeave={handleSurfaceDragLeave}
        onDrop={handleDrop}
        className={`w-full min-h-[4.5rem] rounded-md border px-3 py-2 text-sm font-mono text-slate-800 ${
          dragOver
            ? 'border-sky-400 bg-sky-50'
            : parseResult.ok
              ? 'border-gray-300 bg-white'
              : 'border-rose-300 bg-rose-50'
        }`}
      >
        {displayTokens.length === 0 ? (
          <span className="pointer-events-none text-slate-400 font-sans text-xs">
            項目をドラッグ＆ドロップ（またはクリック）して数式を組み立てます。数式上の項目・演算子は移動でき、枠外にドロップすると削除されます。
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-y-1.5">
            <DropSlot
              insertOffset={0}
              isActive={dropInsertOffset === 0}
              onActivate={setInsertOffset}
            />
            {displayTokens.map((token) => {
              const nextOffset = token.end;
              if (token.type === 'op') {
                return (
                  <span key={`op-${token.start}`} className="inline-flex items-center">
                    <span
                      draggable
                      title="クリックで演算を選択。ドラッグで移動／枠外で削除"
                      onClick={(e) => {
                        e.stopPropagation();
                        openLogicOpPicker(token.start, token.end, token.value, e.currentTarget);
                      }}
                      onDragStart={(e) => {
                        formulaDropSucceeded = false;
                        const payload: FormulaDragPayload = {
                          kind: 'move',
                          start: token.start,
                          end: token.end,
                          text: value.slice(token.start, token.end),
                        };
                        activeFormulaDrag = payload;
                        e.dataTransfer.setData('text/plain', encodeDragPayload(payload));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={handleTokenDragEnd}
                      className="inline-flex cursor-pointer select-none items-center rounded-md border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {token.value}
                    </span>
                    <DropSlot
                      insertOffset={nextOffset}
                      isActive={dropInsertOffset === nextOffset}
                      onActivate={setInsertOffset}
                    />
                  </span>
                );
              }

              const { span, spanIndex } = token;
              const label = fieldDisplayLabel(span.field);
              const valueLabel = formatValueLabels(
                span.field,
                span.values,
                companies,
                memberOptions,
                trackers,
                issueStatuses,
                span.op,
              );
              const isMultiValue =
                span.op === 'IN' ||
                normalizePickerValues(span.values, span.field).length > 1;
              const canPickOp =
                !isMultiValue && compareOpChoicesForField(span.field) != null;
              const displayOp: string = isMultiValue
                ? 'IN'
                : span.op === 'IN'
                  ? '='
                  : span.op;
              const showSeparateOp = !isDateFormulaField(span.field);
              return (
                <span key={`c-${span.start}`} className="inline-flex items-center">
                  <span
                    draggable
                    title="ドラッグで移動／枠外で削除。演算子・値はクリックで操作"
                    onDragStart={(e) => {
                      // 値ボタンからのドラッグは別扱いしないよう、条件全体を移動
                      formulaDropSucceeded = false;
                      const payload: FormulaDragPayload = {
                        kind: 'move',
                        start: token.start,
                        end: token.end,
                        text: value.slice(token.start, token.end),
                      };
                      activeFormulaDrag = payload;
                      e.dataTransfer.setData('text/plain', encodeDragPayload(payload));
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={handleTokenDragEnd}
                    className="inline-flex cursor-grab active:cursor-grabbing select-none items-center gap-0.5 rounded-md border border-sky-200 bg-sky-50 px-1 py-0.5"
                  >
                    <span className="pointer-events-none text-sky-900 font-semibold">[{label}]</span>
                    {showSeparateOp && (
                      <button
                        type="button"
                        draggable={false}
                        disabled={!canPickOp}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (canPickOp) openOpPicker(spanIndex, e.currentTarget);
                        }}
                        onMouseDown={(e) => e.stopPropagation()}
                        className={`ml-0.5 rounded px-1 py-0.5 text-slate-500 ${
                          canPickOp
                            ? 'cursor-pointer hover:bg-sky-100 hover:text-sky-800 focus:outline-none focus:ring-2 focus:ring-sky-400'
                            : 'cursor-default'
                        }`}
                        title={
                          canPickOp
                            ? `クリックで演算子を選択（${compareOpLabel(displayOp, span.field)}）`
                            : compareOpLabel(displayOp, span.field)
                        }
                      >
                        {displayOp}
                      </button>
                    )}
                    <button
                      type="button"
                      draggable={false}
                      onClick={(e) => {
                        e.stopPropagation();
                        openValuePicker(spanIndex, e.currentTarget);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      className={`cursor-pointer rounded px-1.5 py-0.5 text-left hover:bg-sky-100 focus:outline-none focus:ring-2 focus:ring-sky-400 ${
                        normalizePickerValues(span.values, span.field).length === 0 &&
                        !isTextFormulaField(span.field)
                          ? 'text-slate-400'
                          : 'text-sky-800'
                      }`}
                      title="クリックして値を選択"
                    >
                      {valueLabel}
                    </button>
                  </span>
                  <DropSlot
                    insertOffset={nextOffset}
                    isActive={dropInsertOffset === nextOffset}
                    onActivate={setInsertOffset}
                  />
                </span>
              );
            })}
          </div>
        )}
      </div>

      {!parseResult.ok && <p className="text-xs text-rose-600">{parseResult.error}</p>}
      <p className="text-[11px] text-slate-400">
        演算子をクリックすると一致方法を選べます（数式上は記号で表示）。AND / OR / NOT /
        括弧もクリックで演算の選択肢から変更できます。項目・演算子は DnD で並べ替えでき、枠の外にドロップすると削除されます。
      </p>

      {pickerAnchor && (activeSpan || pickerMode === 'logicOp') && (
        <Portal>
          <div
            className="fixed inset-0 z-[70]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closePicker();
            }}
          />
          <div
            style={pickerStyle}
            className="rounded-md border border-gray-200 bg-white p-3 shadow-lg"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {pickerMode === 'logicOp' && activeLogicOp ? (
              <>
                <div className="mb-2 text-xs font-medium text-slate-600">演算</div>
                <div className="flex flex-col gap-0.5">
                  {OPERATOR_CHIPS.map((choice) => {
                    const selected = activeLogicOp?.value === choice.insert;
                    return (
                      <button
                        key={choice.label}
                        type="button"
                        onClick={() => applyLogicOp(choice.insert)}
                        className={`w-full rounded-md px-3 py-1.5 text-left text-sm transition-colors ${
                          selected
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-700 hover:bg-sky-50'
                        }`}
                      >
                        <span className="font-medium">{choice.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={closePicker}
                    className="text-xs text-sky-700 hover:underline"
                  >
                    閉じる
                  </button>
                </div>
              </>
            ) : pickerMode === 'op' && activeSpan ? (
              <>
                <div className="mb-2 text-xs font-medium text-slate-600">
                  [{fieldDisplayLabel(activeSpan.field)}] の演算子
                </div>
                <div className="flex flex-col gap-0.5">
                  {(compareOpChoicesForField(activeSpan.field) ?? []).map((choice) => {
                    const selected = activeSpan.op === choice.op;
                    return (
                      <button
                        key={`${choice.label}:${choice.op}`}
                        type="button"
                        onClick={() => applyCompareOp(choice.op)}
                        className={`w-full rounded-md px-3 py-1.5 text-left text-sm transition-colors ${
                          selected
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-700 hover:bg-sky-50'
                        }`}
                      >
                        <span className="font-medium">{choice.label}</span>
                        <span className={`ml-2 text-xs ${selected ? 'text-sky-100' : 'text-slate-400'}`}>
                          {choice.op}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={closePicker}
                    className="text-xs text-sky-700 hover:underline"
                  >
                    閉じる
                  </button>
                </div>
              </>
            ) : activeSpan ? (
              <>
            <div className="mb-2 text-xs font-medium text-slate-600">
              [{fieldDisplayLabel(activeSpan.field)}] の値
            </div>
            {isTextFormulaField(activeSpan.field) ? (
              <input
                autoFocus
                type="text"
                value={activeSpan.values[0] ?? ''}
                onChange={(e) => applyTextValue(e.target.value)}
                placeholder={
                  activeSpan.field === 'project.name'
                    ? 'プロジェクト名'
                    : activeSpan.field === 'issue.subject'
                      ? 'チケット名'
                      : '検索キーワード'
                }
                className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            ) : isDateFormulaField(activeSpan.field) ? (
              <div className="space-y-2">
                <div className="flex flex-nowrap items-center gap-3">
                  <div className="inline-flex rounded-md border border-gray-300 overflow-hidden shrink-0">
                    <button
                      type="button"
                      onClick={() => switchDateMode('relative')}
                      className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        dateMode === 'relative'
                          ? 'bg-sky-600 text-white'
                          : 'bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      相対指定
                    </button>
                    <button
                      type="button"
                      onClick={() => switchDateMode('direct')}
                      className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap border-l border-gray-300 transition-colors ${
                        dateMode === 'direct'
                          ? 'bg-sky-600 text-white'
                          : 'bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      直接指定
                    </button>
                  </div>
                  {activeSpan.field === 'issue.schedule' && (
                    <label className="flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={scheduleIncludeUnscheduled}
                        onChange={(e) => applyScheduleUnscheduled(e.target.checked)}
                        className="rounded border-gray-300 text-sky-600 focus:ring-sky-500 w-3.5 h-3.5"
                      />
                      <span className="text-xs text-gray-600">開始・終了未設定を含む</span>
                    </label>
                  )}
                </div>
                {dateMode === 'relative' ? (
                  <div style={{ width: `${relativeComboboxWidthCh}ch` }} className="shrink-0 max-w-full">
                    <Combobox
                      label={fieldDisplayLabel(activeSpan.field)}
                      options={pickerOptions}
                      value={pickerValue[0] ?? ''}
                      onChange={(val: string | number | (string | number)[]) => {
                        const next = Array.isArray(val) ? val[0] : val;
                        applyPickerValues(next != null && next !== '' ? [next] : ['today']);
                      }}
                      placeholder="相対期間を選択..."
                      isMulti={false}
                      isSearchable={false}
                      size="small"
                      showFloatingLabel={false}
                      className="w-full"
                    />
                  </div>
                ) : (
                  <div className="flex flex-nowrap items-center gap-2">
                    <DateInput
                      value={directDates.start}
                      onChange={(start) => applyDateDirect({ start })}
                      size="small"
                      showFloatingLabel={false}
                      placeholder="開始"
                      className="w-[11rem] shrink-0"
                    />
                    <span className="text-gray-400 text-xs shrink-0">〜</span>
                    <DateInput
                      value={directDates.end}
                      onChange={(end) => applyDateDirect({ end })}
                      size="small"
                      showFloatingLabel={false}
                      placeholder="終了"
                      className="w-[11rem] shrink-0"
                    />
                  </div>
                )}
              </div>
            ) : (
              <Combobox
                label={fieldDisplayLabel(activeSpan.field)}
                options={pickerOptions}
                value={pickerValue}
                onChange={(vals: (string | number)[]) => applyPickerValues(vals)}
                placeholder="選択..."
                isMulti
                size="small"
                showFloatingLabel={false}
                className="w-full"
              />
            )}
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={closePicker}
                className="text-xs text-sky-700 hover:underline"
              >
                閉じる
              </button>
            </div>
              </>
            ) : null}
          </div>
        </Portal>
      )}
    </div>
  );
}
