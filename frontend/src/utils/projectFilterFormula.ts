import type { Issue, Project } from '../types';
import {
  effectiveDateRange,
  isDateRangeRelativePreset,
  relativePresetLabel,
  type DateRangeRelativePreset,
  type DateRangeSpecifyMode,
} from './dateRangeSpecify';
import {
  SELF_COMPANY_FILTER_VALUE,
  type ProjectFilterCriteria,
  defaultProjectFilterCriteria,
  matchesProjectSearchQuery,
} from './projectFilter';
import {
  UNASSIGNED_ASSIGNEE_VALUE,
  defaultIssueFilterCriteria,
  isIssueUnscheduled,
  overlapsScheduleRange,
  type IssueFilterCriteria,
} from './issueFilter';
import { issueHasAssigneeUser, isIssueUnassigned } from './issueAssignees';

/** セクション（プロジェクト / チケット / 時間記録） */
export type FormulaScope = 'project' | 'issue' | 'time';

/**
 * 内部キー。表示は `プロジェクト．企業` のようにスコープ付き。
 */
export type FormulaFieldKey =
  | 'project.text'
  | 'project.name'
  | 'project.status'
  | 'project.company'
  | 'project.member'
  | 'project.dueDate'
  | 'issue.subject'
  | 'issue.tracker'
  | 'issue.status'
  | 'issue.assignee'
  | 'issue.dueDate'
  | 'issue.schedule'
  | 'time.user'
  | 'time.spentOn';

/** 部分一致（~）のテキスト系項目 */
export function isTextFormulaField(field: FormulaFieldKey): boolean {
  return field === 'project.text' || field === 'project.name' || field === 'issue.subject';
}

/** 数式上の区切り（全角ピリオド） */
export const FIELD_SCOPE_SEP = '．';

export type FormulaFieldDef = {
  key: FormulaFieldKey;
  scope: FormulaScope;
  scopeLabel: string;
  shortLabel: string;
  /** 数式表示名 例: プロジェクト．企業 */
  displayLabel: string;
};

/**
 * パレット表示用。フリーワード（project.text）は別枠の検索欄のため含めない。
 * パーサ／評価では project.text を後方互換のため残す。
 */
export const FORMULA_FIELD_DEFS: FormulaFieldDef[] = [
  { key: 'project.name', scope: 'project', scopeLabel: 'プロジェクト', shortLabel: '名前', displayLabel: `プロジェクト${FIELD_SCOPE_SEP}名前` },
  { key: 'project.status', scope: 'project', scopeLabel: 'プロジェクト', shortLabel: 'ステータス', displayLabel: `プロジェクト${FIELD_SCOPE_SEP}ステータス` },
  { key: 'project.company', scope: 'project', scopeLabel: 'プロジェクト', shortLabel: '企業', displayLabel: `プロジェクト${FIELD_SCOPE_SEP}企業` },
  { key: 'project.member', scope: 'project', scopeLabel: 'プロジェクト', shortLabel: 'メンバー', displayLabel: `プロジェクト${FIELD_SCOPE_SEP}メンバー` },
  { key: 'project.dueDate', scope: 'project', scopeLabel: 'プロジェクト', shortLabel: '期限日', displayLabel: `プロジェクト${FIELD_SCOPE_SEP}期限日` },
  { key: 'issue.subject', scope: 'issue', scopeLabel: 'チケット', shortLabel: '名前', displayLabel: `チケット${FIELD_SCOPE_SEP}名前` },
  { key: 'issue.tracker', scope: 'issue', scopeLabel: 'チケット', shortLabel: 'トラッカー', displayLabel: `チケット${FIELD_SCOPE_SEP}トラッカー` },
  { key: 'issue.status', scope: 'issue', scopeLabel: 'チケット', shortLabel: 'ステータス', displayLabel: `チケット${FIELD_SCOPE_SEP}ステータス` },
  { key: 'issue.assignee', scope: 'issue', scopeLabel: 'チケット', shortLabel: '担当者', displayLabel: `チケット${FIELD_SCOPE_SEP}担当者` },
  { key: 'issue.dueDate', scope: 'issue', scopeLabel: 'チケット', shortLabel: '期限', displayLabel: `チケット${FIELD_SCOPE_SEP}期限` },
  { key: 'issue.schedule', scope: 'issue', scopeLabel: 'チケット', shortLabel: '開始終了', displayLabel: `チケット${FIELD_SCOPE_SEP}開始終了` },
  { key: 'time.user', scope: 'time', scopeLabel: '時間記録', shortLabel: '記録者', displayLabel: `時間記録${FIELD_SCOPE_SEP}記録者` },
  { key: 'time.spentOn', scope: 'time', scopeLabel: '時間記録', shortLabel: '記録日', displayLabel: `時間記録${FIELD_SCOPE_SEP}記録日` },
];

/** 表示ラベル解決用（パレット外の project.text 含む） */
const ALL_FIELD_LABELS: Record<FormulaFieldKey, string> = {
  'project.text': `プロジェクト${FIELD_SCOPE_SEP}テキスト`,
  'project.name': `プロジェクト${FIELD_SCOPE_SEP}名前`,
  'project.status': `プロジェクト${FIELD_SCOPE_SEP}ステータス`,
  'project.company': `プロジェクト${FIELD_SCOPE_SEP}企業`,
  'project.member': `プロジェクト${FIELD_SCOPE_SEP}メンバー`,
  'project.dueDate': `プロジェクト${FIELD_SCOPE_SEP}期限日`,
  'issue.subject': `チケット${FIELD_SCOPE_SEP}名前`,
  'issue.tracker': `チケット${FIELD_SCOPE_SEP}トラッカー`,
  'issue.status': `チケット${FIELD_SCOPE_SEP}ステータス`,
  'issue.assignee': `チケット${FIELD_SCOPE_SEP}担当者`,
  'issue.dueDate': `チケット${FIELD_SCOPE_SEP}期限`,
  'issue.schedule': `チケット${FIELD_SCOPE_SEP}開始終了`,
  'time.user': `時間記録${FIELD_SCOPE_SEP}記録者`,
  'time.spentOn': `時間記録${FIELD_SCOPE_SEP}記録日`,
};

/** 表示名・短縮名・英語キー → FormulaFieldKey */
const FIELD_RESOLVE_MAP: Record<string, FormulaFieldKey> = (() => {
  const map: Record<string, FormulaFieldKey> = {};
  const register = (
    key: FormulaFieldKey,
    scopeLabel: string,
    shortLabel: string,
    displayLabel: string,
  ) => {
    map[key] = key;
    map[displayLabel] = key;
    map[displayLabel.replace(FIELD_SCOPE_SEP, '.')] = key;
    map[`${scopeLabel}.${shortLabel}`] = key;
    map[shortLabel] = key;
  };
  register('project.text', 'プロジェクト', 'テキスト', ALL_FIELD_LABELS['project.text']);
  for (const d of FORMULA_FIELD_DEFS) {
    register(d.key, d.scopeLabel, d.shortLabel, d.displayLabel);
  }
  // 別名（ユーザー向け表記）
  map['プロジェクト名'] = 'project.name';
  map[`プロジェクト${FIELD_SCOPE_SEP}プロジェクト名`] = 'project.name';
  map['チケット名'] = 'issue.subject';
  map[`チケット${FIELD_SCOPE_SEP}チケット名`] = 'issue.subject';
  map[`チケット${FIELD_SCOPE_SEP}件名`] = 'issue.subject';
  map['件名'] = 'issue.subject';
  // 英語ショート（旧）
  map.text = 'project.text';
  map.name = 'project.name';
  map.status = 'project.status';
  map.company = 'project.company';
  map.member = 'project.member';
  map.dueDate = 'project.dueDate';
  map.subject = 'issue.subject';
  map.tracker = 'issue.tracker';
  map.assignee = 'issue.assignee';
  map.schedule = 'issue.schedule';
  map.user = 'time.user';
  map.spentOn = 'time.spentOn';
  map['記録者'] = 'time.user';
  map['記録日'] = 'time.spentOn';
  return map;
})();

export function resolveFormulaField(name: string): FormulaFieldKey | null {
  const normalized = name.trim().replace(/\./g, FIELD_SCOPE_SEP);
  return FIELD_RESOLVE_MAP[name.trim()] ?? FIELD_RESOLVE_MAP[normalized] ?? null;
}

export function fieldDisplayLabel(key: FormulaFieldKey): string {
  return ALL_FIELD_LABELS[key];
}

export function fieldScope(key: FormulaFieldKey): FormulaScope {
  if (key.startsWith('issue.')) return 'issue';
  if (key.startsWith('time.')) return 'time';
  return 'project';
}

export function isDateFormulaFieldKey(key: FormulaFieldKey): boolean {
  return (
    key === 'project.dueDate' ||
    key === 'issue.dueDate' ||
    key === 'issue.schedule' ||
    key === 'time.spentOn'
  );
}

/** DnD 時の初期断片。日付項目は相対指定（今日）をデフォルトにする */
export function defaultFieldFormula(key: FormulaFieldKey): string {
  if (isTextFormulaField(key)) return `${formatFieldRef(key)} ~ ""`;
  if (isDateFormulaFieldKey(key)) {
    return formatDateFieldCondition(key, { mode: 'relative', relative: 'today' });
  }
  return `${formatFieldRef(key)} = 0`;
}

export const FORMULA_FIELDS: {
  key: FormulaFieldKey;
  scope: FormulaScope;
  scopeLabel: string;
  label: string;
  insert: string;
}[] = FORMULA_FIELD_DEFS.map((d) => ({
  key: d.key,
  scope: d.scope,
  scopeLabel: d.scopeLabel,
  label: d.shortLabel,
  insert: defaultFieldFormula(d.key),
}));

export const FORMULA_DND_MIME = 'application/x-projecthub-formula-fragment';
export const FORMULA_FIELD_DND_MIME = 'application/x-projecthub-formula-field';

/** 開始終了の「未設定を含む」 */
export const SCHEDULE_UNSCHEDULED_VALUE = '__unscheduled__';

export type CompareOp = '=' | '!=' | '~' | '^=' | '$=' | '>=' | '<=';

export type FormulaAst =
  | { type: 'and'; left: FormulaAst; right: FormulaAst }
  | { type: 'or'; left: FormulaAst; right: FormulaAst }
  | { type: 'not'; expr: FormulaAst }
  | { type: 'compare'; field: FormulaFieldKey; op: CompareOp; value: string }
  | { type: 'in'; field: FormulaFieldKey; values: string[]; negated: boolean };

export type ParseFormulaResult =
  | { ok: true; ast: FormulaAst | null }
  | { ok: false; error: string };

type Token =
  | { kind: 'and' | 'or' | 'not' | 'in' | 'lparen' | 'rparen' | 'comma' }
  | { kind: 'op'; value: CompareOp }
  | { kind: 'ident'; value: string }
  | { kind: 'string'; value: string }
  | { kind: 'number'; value: string };

function escapeFormulaString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** YYYY-MM-DD */
export function isIsoDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function formatAtom(value: string): string {
  if (/^-?\d+(\.\d+)?$/.test(value)) return value;
  if (isIsoDateOnly(value)) return value.trim().slice(0, 10);
  if (value === SELF_COMPANY_FILTER_VALUE) return value;
  if (value === UNASSIGNED_ASSIGNEE_VALUE) return value;
  if (value === SCHEDULE_UNSCHEDULED_VALUE) return value;
  if (/^g:\d+$/i.test(value)) return value;
  if (isDateRangeRelativePreset(value)) return value;
  if (/^(active|on_hold|closed|archived)$/.test(value)) return value;
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) return value;
  return escapeFormulaString(value);
}

export type DateConstraint =
  | { kind: 'none' }
  | { kind: 'relative'; preset: DateRangeRelativePreset }
  | { kind: 'range'; start: string; end: string };

/** 日付条件の値配列を相対／直接範囲へ正規化。日付2つは範囲（小さい方が開始）。 */
export function resolveDateConstraint(values: string[]): DateConstraint {
  const cleaned = values
    .map((v) => String(v).trim())
    .filter((v) => v !== '' && v !== '0' && v !== SCHEDULE_UNSCHEDULED_VALUE);
  if (cleaned.length === 0) return { kind: 'none' };
  if (cleaned.length === 1 && isDateRangeRelativePreset(cleaned[0])) {
    return { kind: 'relative', preset: cleaned[0] as DateRangeRelativePreset };
  }
  const iso = cleaned.map((v) => v.slice(0, 10)).filter(isIsoDateOnly);
  if (iso.length === 1 && cleaned.length === 1) {
    return { kind: 'range', start: iso[0], end: iso[0] };
  }
  if (iso.length === 2 && cleaned.length === 2) {
    const [a, b] = iso;
    return a <= b ? { kind: 'range', start: a, end: b } : { kind: 'range', start: b, end: a };
  }
  // 旧互換: 複数日付は OR（最初の相対があれば相対優先はしない）
  if (iso.length >= 1 && iso.length === cleaned.length) {
    const sorted = [...iso].sort();
    return { kind: 'range', start: sorted[0], end: sorted[sorted.length - 1] };
  }
  return { kind: 'none' };
}

/**
 * 日付項目の数式断片を生成。
 * 相対: IN preset / 両端: IN (start, end) / 片側: >= または <=
 */
export function formatDateFieldCondition(
  field: FormulaFieldKey,
  opts: {
    mode: 'relative' | 'direct';
    relative?: DateRangeRelativePreset | '';
    start?: string;
    end?: string;
    includeUnscheduled?: boolean;
  },
): string {
  const extras =
    field === 'issue.schedule' && opts.includeUnscheduled ? [SCHEDULE_UNSCHEDULED_VALUE] : [];
  if (opts.mode === 'relative' && opts.relative && isDateRangeRelativePreset(opts.relative)) {
    return formatConditionFormula(field, [...extras, opts.relative]);
  }
  const start = (opts.start ?? '').trim().slice(0, 10);
  const end = (opts.end ?? '').trim().slice(0, 10);
  if (start && end) {
    return formatConditionFormula(field, [...extras, start, end]);
  }
  if (start && !end) {
    const main = `${formatFieldRef(field)} >= ${formatAtom(start)}`;
    if (extras.length === 0) return main;
    return `(${main} OR ${formatConditionFormula(field, extras)})`;
  }
  if (!start && end) {
    const main = `${formatFieldRef(field)} <= ${formatAtom(end)}`;
    if (extras.length === 0) return main;
    return `(${main} OR ${formatConditionFormula(field, extras)})`;
  }
  if (extras.length > 0) return formatConditionFormula(field, extras);
  return formatConditionFormula(field, ['0']);
}

export function formatDateConstraintLabel(constraint: DateConstraint): string {
  if (constraint.kind === 'none') return '0';
  if (constraint.kind === 'relative') {
    return `IN ${relativePresetLabel(constraint.preset)}`;
  }
  const { start, end } = constraint;
  const fmt = (d: string) => d.replace(/-/g, '/');
  if (start && end && start === end) return `= ${fmt(start)}`;
  if (start && end) return `${fmt(start)}〜${fmt(end)}`;
  if (start) return `>= ${fmt(start)}`;
  if (end) return `<= ${fmt(end)}`;
  return '0';
}

function formatFieldRef(key: FormulaFieldKey): string {
  return `[${ALL_FIELD_LABELS[key]}]`;
}

export function formatConditionFormula(
  field: FormulaFieldKey,
  values: string[],
  opts?: { op?: CompareOp },
): string {
  const ref = formatFieldRef(field);
  if (isTextFormulaField(field)) {
    const allowed: CompareOp[] = ['~', '=', '!=', '^=', '$='];
    const op = opts?.op && allowed.includes(opts.op) ? opts.op : '~';
    return `${ref} ${op} ${escapeFormulaString(values[0] ?? '')}`;
  }
  const cleaned = values.map((v) => String(v).trim()).filter((v) => v !== '');
  const isDateField = isDateFormulaFieldKey(field);
  if (cleaned.length === 0 || (cleaned.length === 1 && cleaned[0] === '0' && !isDateField)) {
    const emptyOp = opts?.op === '!=' ? '!=' : '=';
    return `${ref} ${emptyOp} 0`;
  }
  if (cleaned.length === 1) {
    const op = opts?.op ?? '=';
    if (isDateField && isDateRangeRelativePreset(cleaned[0])) {
      return `${ref} IN ${cleaned[0]}`;
    }
    return `${ref} ${op} ${formatAtom(cleaned[0])}`;
  }
  return `${ref} IN (${cleaned.map(formatAtom).join(', ')})`;
}

/** 旧フラット条件を AND 数式へ変換（searchQuery は別枠のため数式に含めない） */
export function flatCriteriaToFormula(criteria: ProjectFilterCriteria): string {
  const parts: string[] = [];
  if (criteria.statuses.length > 0) parts.push(formatConditionFormula('project.status', criteria.statuses));
  if (criteria.companyIds.length > 0) {
    parts.push(formatConditionFormula('project.company', criteria.companyIds.map(String)));
  }
  const memberAtoms = [
    ...criteria.memberIds.map(String),
    ...criteria.memberGroupIds.map((id) => `g:${id}`),
  ];
  if (memberAtoms.length > 0) parts.push(formatConditionFormula('project.member', memberAtoms));
  if (
    criteria.dueDateMode === 'relative' &&
    isDateRangeRelativePreset(criteria.dueDateRelative)
  ) {
    parts.push(
      formatDateFieldCondition('project.dueDate', {
        mode: 'relative',
        relative: criteria.dueDateRelative,
      }),
    );
  } else if (criteria.dueDateStart.trim() || criteria.dueDateEnd.trim()) {
    parts.push(
      formatDateFieldCondition('project.dueDate', {
        mode: 'direct',
        start: criteria.dueDateStart,
        end: criteria.dueDateEnd,
      }),
    );
  }
  return parts.join(' AND ');
}

/** 旧チケット条件を数式断片へ */
export function flatIssueCriteriaToFormula(criteria: IssueFilterCriteria): string {
  const parts: string[] = [];
  if (criteria.trackerIds.length > 0) {
    parts.push(formatConditionFormula('issue.tracker', criteria.trackerIds.map(String)));
  }
  if (criteria.statusIds.length > 0) {
    parts.push(formatConditionFormula('issue.status', criteria.statusIds.map(String)));
  }
  const assignees = [
    ...(criteria.includeUnassigned ? [UNASSIGNED_ASSIGNEE_VALUE] : []),
    ...criteria.assignedToIds.map(String),
    ...criteria.assignedToGroupIds.map((id) => `g:${id}`),
  ];
  if (assignees.length > 0) parts.push(formatConditionFormula('issue.assignee', assignees));
  if (
    criteria.dueDateMode === 'relative' &&
    isDateRangeRelativePreset(criteria.dueDateRelative)
  ) {
    parts.push(
      formatDateFieldCondition('issue.dueDate', {
        mode: 'relative',
        relative: criteria.dueDateRelative,
      }),
    );
  } else if (criteria.dueDateStart.trim() || criteria.dueDateEnd.trim()) {
    parts.push(
      formatDateFieldCondition('issue.dueDate', {
        mode: 'direct',
        start: criteria.dueDateStart,
        end: criteria.dueDateEnd,
      }),
    );
  }
  if (
    criteria.includeUnscheduled ||
    (criteria.scheduleDateMode === 'relative' &&
      isDateRangeRelativePreset(criteria.scheduleDateRelative)) ||
    criteria.scheduleDateStart.trim() ||
    criteria.scheduleDateEnd.trim()
  ) {
    parts.push(
      formatDateFieldCondition('issue.schedule', {
        mode:
          criteria.scheduleDateMode === 'relative' &&
          isDateRangeRelativePreset(criteria.scheduleDateRelative)
            ? 'relative'
            : 'direct',
        relative: criteria.scheduleDateRelative,
        start: criteria.scheduleDateStart,
        end: criteria.scheduleDateEnd,
        includeUnscheduled: criteria.includeUnscheduled,
      }),
    );
  }
  return parts.join(' AND ');
}

function tokenize(input: string): Token[] | { error: string } {
  const tokens: Token[] = [];
  let i = 0;
  const s = input;
  const peek = () => s[i];
  const advance = () => s[i++];

  while (i < s.length) {
    const c = peek();
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      advance();
      continue;
    }
    if (c === '[') {
      advance();
      let label = '';
      while (i < s.length && peek() !== ']') label += advance();
      if (peek() !== ']') return { error: '"]" が必要です' };
      advance();
      const field = resolveFormulaField(label.trim());
      if (!field) return { error: `不明な項目名: [${label}]` };
      tokens.push({ kind: 'ident', value: field });
      continue;
    }
    if (c === '(') {
      advance();
      tokens.push({ kind: 'lparen' });
      continue;
    }
    if (c === ')') {
      advance();
      tokens.push({ kind: 'rparen' });
      continue;
    }
    if (c === ',') {
      advance();
      tokens.push({ kind: 'comma' });
      continue;
    }
    if (c === '"') {
      advance();
      let value = '';
      while (i < s.length) {
        const ch = advance();
        if (ch === '\\' && i < s.length) {
          value += advance();
          continue;
        }
        if (ch === '"') break;
        value += ch;
      }
      tokens.push({ kind: 'string', value });
      continue;
    }
    if (c === '!' && s[i + 1] === '=') {
      i += 2;
      tokens.push({ kind: 'op', value: '!=' });
      continue;
    }
    if (c === '^' && s[i + 1] === '=') {
      i += 2;
      tokens.push({ kind: 'op', value: '^=' });
      continue;
    }
    if (c === '$' && s[i + 1] === '=') {
      i += 2;
      tokens.push({ kind: 'op', value: '$=' });
      continue;
    }
    if (c === '>' && s[i + 1] === '=') {
      i += 2;
      tokens.push({ kind: 'op', value: '>=' });
      continue;
    }
    if (c === '<' && s[i + 1] === '=') {
      i += 2;
      tokens.push({ kind: 'op', value: '<=' });
      continue;
    }
    if (c === '=') {
      advance();
      tokens.push({ kind: 'op', value: '=' });
      continue;
    }
    if (c === '~') {
      advance();
      tokens.push({ kind: 'op', value: '~' });
      continue;
    }
    if (/[0-9]/.test(c) || (c === '-' && i + 1 < s.length && /[0-9]/.test(s[i + 1]))) {
      let value = '';
      if (c === '-') value += advance();
      while (i < s.length && /[0-9.]/.test(peek())) value += advance();
      if (peek() === '-' && i + 1 < s.length && /[0-9]/.test(s[i + 1])) {
        value += advance();
        while (i < s.length && /[0-9]/.test(peek())) value += advance();
        if (peek() === '-' && i + 1 < s.length && /[0-9]/.test(s[i + 1])) {
          value += advance();
          while (i < s.length && /[0-9]/.test(peek())) value += advance();
        }
      }
      tokens.push({ kind: 'number', value });
      continue;
    }
    if (/[A-Za-z_あ-んア-ン一-龯]/.test(c) || c === ':' || c === FIELD_SCOPE_SEP) {
      let value = '';
      while (i < s.length && /[A-Za-z0-9_.:．-]/.test(peek())) value += advance();
      const upper = value.toUpperCase();
      if (upper === 'AND') tokens.push({ kind: 'and' });
      else if (upper === 'OR') tokens.push({ kind: 'or' });
      else if (upper === 'NOT') tokens.push({ kind: 'not' });
      else if (upper === 'IN') tokens.push({ kind: 'in' });
      else tokens.push({ kind: 'ident', value });
      continue;
    }
    return { error: `予期しない文字: ${c}` };
  }
  return tokens;
}

function tokenizeWithStringCheck(input: string): Token[] | { error: string } {
  let i = 0;
  while (i < input.length) {
    if (input[i] === '"') {
      i++;
      let closed = false;
      while (i < input.length) {
        if (input[i] === '\\' && i + 1 < input.length) {
          i += 2;
          continue;
        }
        if (input[i] === '"') {
          closed = true;
          i++;
          break;
        }
        i++;
      }
      if (!closed) return { error: '文字列リテラルが閉じられていません' };
      continue;
    }
    i++;
  }
  return tokenize(input);
}

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }
  private advance(): Token {
    return this.tokens[this.pos++];
  }
  private fail(msg: string): never {
    throw new Error(msg);
  }

  parse(): ParseFormulaResult {
    if (this.tokens.length === 0) return { ok: true, ast: null };
    try {
      const ast = this.parseOr();
      if (this.pos < this.tokens.length) return { ok: false, error: '数式の末尾に余分なトークンがあります' };
      return { ok: true, ast };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : '数式の解析に失敗しました' };
    }
  }

  private parseOr(): FormulaAst {
    let left = this.parseAnd();
    while (this.peek()?.kind === 'or') {
      this.advance();
      left = { type: 'or', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): FormulaAst {
    let left = this.parseUnary();
    while (this.peek()?.kind === 'and') {
      this.advance();
      left = { type: 'and', left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): FormulaAst {
    if (this.peek()?.kind === 'not') {
      this.advance();
      return { type: 'not', expr: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): FormulaAst {
    if (this.peek()?.kind === 'lparen') {
      this.advance();
      const inner = this.parseOr();
      if (this.peek()?.kind !== 'rparen') this.fail('")" が必要です');
      this.advance();
      return inner;
    }
    return this.parseComparison();
  }

  private parseValueToken(): string {
    const t = this.peek();
    if (!t) this.fail('値が必要です');
    if (t.kind === 'string' || t.kind === 'number' || t.kind === 'ident') {
      this.advance();
      return t.value;
    }
    this.fail('値が必要です');
  }

  private parseComparison(): FormulaAst {
    const fieldTok = this.peek();
    if (!fieldTok || fieldTok.kind !== 'ident') this.fail('項目名（[プロジェクト．企業] など）が必要です');
    const field = resolveFormulaField(fieldTok.value);
    if (!field) this.fail('不明な項目名です');
    this.advance();

    if (this.peek()?.kind === 'in') {
      this.advance();
      if (this.peek()?.kind === 'lparen') {
        this.advance();
        const values: string[] = [];
        if (this.peek()?.kind === 'rparen') this.fail('IN のリストが空です');
        values.push(this.parseValueToken());
        while (this.peek()?.kind === 'comma') {
          this.advance();
          values.push(this.parseValueToken());
        }
        if (this.peek()?.kind !== 'rparen') this.fail('")" が必要です');
        this.advance();
        return { type: 'in', field, values, negated: false };
      }
      return { type: 'in', field, values: [this.parseValueToken()], negated: false };
    }

    const opTok = this.peek();
    if (!opTok || opTok.kind !== 'op') this.fail('演算子（= != ~ ^= $= >= <= または IN）が必要です');
    this.advance();
    const op = opTok.value;
    const value = this.parseValueToken();

    if (
      isTextFormulaField(field) &&
      op !== '~' &&
      op !== '=' &&
      op !== '!=' &&
      op !== '^=' &&
      op !== '$='
    ) {
      this.fail('名前・テキストには ~ / = / != / ^= / $= のみ使えます');
    }
    return { type: 'compare', field, op, value };
  }
}

export function parseProjectFormula(input: string): ParseFormulaResult {
  const trimmed = input.trim();
  if (!trimmed) return { ok: true, ast: null };
  const tokensOrErr = tokenizeWithStringCheck(trimmed);
  if ('error' in tokensOrErr) return { ok: false, error: tokensOrErr.error };
  return new Parser(tokensOrErr).parse();
}

// ---- matching helpers ----

function normalizeSearchQuery(query: string): string {
  return query.trim().toLowerCase();
}

function projectSearchHaystack(project: Project): string {
  return [
    project.name,
    project.identifier,
    project.description ?? '',
    project.company?.name ?? '',
    project.parent?.name ?? '',
    ...(project.relatedCompanies?.map((rc) => rc.company?.name ?? '') ?? []),
  ]
    .join('\n')
    .toLowerCase();
}

function matchText(project: Project, op: CompareOp, value: string): boolean {
  return matchStringCompare(projectSearchHaystack(project), op, value);
}

/**
 * 文字列比較（大小無視）。
 * `=` 完全一致 / `!=` 不一致 / `~` 部分一致 / `^=` 前方一致 / `$=` 後方一致
 */
function matchStringCompare(haystack: string, op: CompareOp, value: string): boolean {
  const hay = haystack.toLowerCase();
  const needle = normalizeSearchQuery(value);
  if (!needle) return true;
  if (op === '~') return hay.includes(needle);
  if (op === '^=') return hay.startsWith(needle);
  if (op === '$=') return hay.endsWith(needle);
  if (op === '=') return hay === needle;
  if (op === '!=') return hay !== needle;
  return false;
}

export type CompareOpChoice = { op: CompareOp; label: string };

/**
 * 演算子ピッカーの選択肢。
 * テキスト系: 一致 / 不一致 / 完全一致 / 部分一致 / 前方一致 / 後方一致
 * 選択肢系: 一致 / 不一致
 */
export function compareOpChoicesForField(field: FormulaFieldKey): CompareOpChoice[] | null {
  if (field === 'project.name' || field === 'issue.subject' || field === 'project.text') {
    return [
      { op: '=', label: '一致' },
      { op: '!=', label: '不一致' },
      { op: '=', label: '完全一致' },
      { op: '~', label: '部分一致' },
      { op: '^=', label: '前方一致' },
      { op: '$=', label: '後方一致' },
    ];
  }
  if (
    field === 'project.status' ||
    field === 'project.company' ||
    field === 'project.member' ||
    field === 'issue.tracker' ||
    field === 'issue.status' ||
    field === 'issue.assignee' ||
    field === 'time.user'
  ) {
    return [
      { op: '=', label: '一致' },
      { op: '!=', label: '不一致' },
    ];
  }
  return null;
}

/** @deprecated クリック切替からピッカーへ移行。互換のため残す */
export function cycleableCompareOps(field: FormulaFieldKey): CompareOp[] | null {
  const choices = compareOpChoicesForField(field);
  if (!choices) return null;
  return [...new Set(choices.map((c) => c.op))];
}

export function compareOpLabel(op: string, field?: FormulaFieldKey): string {
  if (op === '~') return '部分一致';
  if (op === '^=') return '前方一致';
  if (op === '$=') return '後方一致';
  if (op === '=') {
    if (field === 'project.name' || field === 'issue.subject' || field === 'project.text') {
      return '完全一致';
    }
    return '一致';
  }
  if (op === '!=') return '不一致';
  if (op === '>=') return '以上';
  if (op === '<=') return '以下';
  if (op === 'IN') return 'いずれか';
  return op;
}

export function nextCompareOp(field: FormulaFieldKey, current: CompareOp | 'IN'): CompareOp | null {
  const ops = cycleableCompareOps(field);
  if (!ops || ops.length === 0) return null;
  const idx = ops.indexOf(current as CompareOp);
  if (idx < 0) return ops[0];
  return ops[(idx + 1) % ops.length];
}

function matchProjectStatus(project: Project, op: CompareOp, value: string): boolean {
  const eq = project.status === value;
  if (op === '=' || op === '~') return eq;
  if (op === '!=') return !eq;
  return false;
}

function matchCompanyValue(project: Project, value: string): boolean {
  if (value === SELF_COMPANY_FILTER_VALUE) return project.companyId == null;
  const byId =
    (project.companyId != null && String(project.companyId) === value) ||
    (project.relatedCompanies?.some((rc) => String(rc.companyId) === value) ?? false);
  if (byId) return true;
  const nameLower = value.trim().toLowerCase();
  if (!nameLower) return false;
  if ((project.company?.name ?? '').toLowerCase() === nameLower) return true;
  return (
    project.relatedCompanies?.some((rc) => (rc.company?.name ?? '').toLowerCase() === nameLower) ??
    false
  );
}

function matchMemberValue(project: Project, value: string): boolean {
  const v = value.trim();
  const groupMatch = /^g:(.+)$/i.exec(v);
  if (groupMatch) {
    return project.groups?.some((g) => String(g.groupId) === String(groupMatch[1])) ?? false;
  }
  return project.members?.some((m) => String(m.userId) === v) ?? false;
}

function matchDueCompare(
  dueDate: string | null | undefined,
  op: CompareOp,
  value: string,
): boolean {
  if (!dueDate) return false;
  const due = dueDate.slice(0, 10);
  if (isDateRangeRelativePreset(value) && (op === '=' || op === '~')) {
    const range = effectiveDateRange('relative', value as DateRangeRelativePreset, '', '');
    if (range.start && due < range.start) return false;
    if (range.end && due > range.end) return false;
    return true;
  }
  const target = value.slice(0, 10);
  if (op === '=') return due === target;
  if (op === '!=') return due !== target;
  if (op === '>=') return due >= target;
  if (op === '<=') return due <= target;
  return false;
}

function matchDueIn(dueDate: string | null | undefined, values: string[]): boolean {
  if (!dueDate) return false;
  const due = dueDate.slice(0, 10);
  const constraint = resolveDateConstraint(values);
  if (constraint.kind === 'relative') {
    const range = effectiveDateRange('relative', constraint.preset, '', '');
    if (range.start && due < range.start) return false;
    if (range.end && due > range.end) return false;
    return true;
  }
  if (constraint.kind === 'range') {
    if (constraint.start && due < constraint.start) return false;
    if (constraint.end && due > constraint.end) return false;
    return true;
  }
  return false;
}

function matchIdIn(id: number | null | undefined, values: string[]): boolean {
  if (id == null) return false;
  return values.some((v) => String(v) === String(id));
}

function matchAssignee(issue: Issue, values: string[]): boolean {
  const includeUnassigned = values.includes(UNASSIGNED_ASSIGNEE_VALUE);
  const userIds = values.filter((v) => v !== UNASSIGNED_ASSIGNEE_VALUE && !/^g:/i.test(v));
  const groupIds = values.filter((v) => /^g:/i.test(v)).map((v) => v.replace(/^g:/i, ''));
  if (userIds.length === 0 && groupIds.length === 0 && !includeUnassigned) return true;
  const userMatch = userIds.length > 0 && issueHasAssigneeUser(issue, userIds);
  const groupMatch =
    groupIds.length > 0 &&
    issue.assignedToGroupId != null &&
    groupIds.some((id) => String(id) === String(issue.assignedToGroupId));
  const unassignedMatch = includeUnassigned && isIssueUnassigned(issue);
  return userMatch || groupMatch || unassignedMatch;
}

function matchSchedule(issue: Issue, values: string[], op?: CompareOp, singleValue?: string): boolean {
  const includeUnscheduled = values.includes(SCHEDULE_UNSCHEDULED_VALUE);
  const dateValues = values.filter((v) => v !== SCHEDULE_UNSCHEDULED_VALUE);

  if (op === '>=' || op === '<=') {
    const v = singleValue ?? dateValues[0] ?? '';
    const rangeStart = op === '>=' ? v.slice(0, 10) : '';
    const rangeEnd = op === '<=' ? v.slice(0, 10) : '';
    const overlaps = overlapsScheduleRange(issue.startDate, issue.endDate, rangeStart, rangeEnd);
    if (overlaps) return true;
    return includeUnscheduled && isIssueUnscheduled(issue);
  }

  if (dateValues.length === 0) {
    return includeUnscheduled ? isIssueUnscheduled(issue) : true;
  }

  const constraint = resolveDateConstraint(dateValues);
  let hit = false;
  if (constraint.kind === 'relative') {
    const range = effectiveDateRange('relative', constraint.preset, '', '');
    hit = overlapsScheduleRange(issue.startDate, issue.endDate, range.start, range.end);
  } else if (constraint.kind === 'range') {
    hit = overlapsScheduleRange(
      issue.startDate,
      issue.endDate,
      constraint.start,
      constraint.end,
    );
  }
  if (hit) return true;
  return includeUnscheduled && isIssueUnscheduled(issue);
}

type EvalMode = 'project' | 'issue' | 'issue-client';

/** 数式評価用の時間記録（グループ展開済み userId で照合） */
export type FormulaTimeEntry = {
  id: number;
  issueId?: number | null;
  projectId: number;
  userId: number;
  spentOn: string;
};

type EvalContext = {
  /** 時間記録条件を束縛する1件。未指定時は時間記録 leaf は false（プロジェクト単独評価では無視＝true） */
  timeEntry?: FormulaTimeEntry | null;
  /** `g:{groupId}` → 所属ユーザー ID */
  groupMemberIds?: Map<string, Set<number>>;
};

function buildGroupMemberIdMap(
  groups: { id: number; members: { userId: number }[] }[],
): Map<string, Set<number>> {
  const map = new Map<string, Set<number>>();
  for (const g of groups) {
    map.set(String(g.id), new Set(g.members.map((m) => m.userId)));
  }
  return map;
}

function matchTimeUser(
  userId: number,
  values: string[],
  op: CompareOp,
  groupMemberIds: Map<string, Set<number>> | undefined,
): boolean {
  const hit = values.some((raw) => {
    const v = raw.trim();
    if (!v || v === '0') return false;
    const g = /^g:(.+)$/i.exec(v);
    if (g) return groupMemberIds?.get(String(g[1]))?.has(userId) ?? false;
    return String(userId) === v;
  });
  return op === '!=' ? !hit : hit;
}

function matchTimeSpentOn(
  spentOn: string,
  values: string[],
  op?: CompareOp,
  singleValue?: string,
): boolean {
  const day = spentOn.slice(0, 10);
  if (!day) return false;
  if (op === '>=' || op === '<=') {
    const v = (singleValue ?? values[0] ?? '').slice(0, 10);
    if (!v) return false;
    if (op === '>=') return day >= v;
    return day <= v;
  }
  if (values.length === 0) return true;
  const constraint = resolveDateConstraint(values);
  if (constraint.kind === 'relative') {
    const range = effectiveDateRange('relative', constraint.preset, '', '');
    if (range.start && day < range.start) return false;
    if (range.end && day > range.end) return false;
    return true;
  }
  if (constraint.kind === 'range') {
    if (constraint.start && day < constraint.start) return false;
    if (constraint.end && day > constraint.end) return false;
    return true;
  }
  return false;
}

function matchTimeLeaf(
  entry: FormulaTimeEntry,
  field: FormulaFieldKey,
  kind: 'compare' | 'in',
  op: CompareOp | null,
  values: string[],
  groupMemberIds: Map<string, Set<number>> | undefined,
): boolean {
  if (field === 'time.user') {
    const cmpOp = op ?? '=';
    if (kind === 'compare') {
      return matchTimeUser(entry.userId, [values[0] ?? ''], cmpOp, groupMemberIds);
    }
    return matchTimeUser(entry.userId, values, '=', groupMemberIds);
  }
  if (field === 'time.spentOn') {
    if (kind === 'compare') {
      const cmpOp = op ?? '=';
      const value = values[0] ?? '';
      if (cmpOp === '>=' || cmpOp === '<=') {
        return matchTimeSpentOn(entry.spentOn, [value], cmpOp, value);
      }
      return matchTimeSpentOn(entry.spentOn, [value]);
    }
    return matchTimeSpentOn(entry.spentOn, values);
  }
  return false;
}

function astHasTimeField(ast: FormulaAst): boolean {
  switch (ast.type) {
    case 'and':
    case 'or':
      return astHasTimeField(ast.left) || astHasTimeField(ast.right);
    case 'not':
      return astHasTimeField(ast.expr);
    case 'compare':
    case 'in':
      return fieldScope(ast.field) === 'time';
    default:
      return false;
  }
}

function evalLeaf(
  mode: EvalMode,
  project: Project | null,
  issue: Issue | null,
  field: FormulaFieldKey,
  kind: 'compare' | 'in',
  op: CompareOp | null,
  values: string[],
  ctx?: EvalContext,
): boolean {
  const scope = fieldScope(field);

  // プロジェクト単独評価ではチケット／時間記録条件を無視（AND で独立適用）
  if (mode === 'project' && scope !== 'project') return true;

  // 時間記録: 束縛エントリがあれば照合。無ければ false（OR で全件通過しない）
  if (scope === 'time') {
    if (mode === 'project') return true;
    if (!ctx?.timeEntry) return false;
    return matchTimeLeaf(ctx.timeEntry, field, kind, op, values, ctx.groupMemberIds);
  }

  // チケット評価でプロジェクト条件: project が渡されていれば評価（横断 OR 用）。無ければ無視
  if ((mode === 'issue' || mode === 'issue-client') && scope === 'project') {
    if (!project) return true;
    // fall through to project field handling below
  } else if ((mode === 'issue' || mode === 'issue-client') && scope !== 'issue') {
    return true;
  }

  // API でトラッカー／ステータス／担当者を絞り込み済みのとき（祖先補完あり）
  if (mode === 'issue-client') {
    if (field === 'issue.tracker' || field === 'issue.status') return true;
    if (field === 'issue.assignee') {
      const includeUnassigned = values.includes(UNASSIGNED_ASSIGNEE_VALUE);
      if (!includeUnassigned) return true;
      // 未割当を含むときだけクライアントで OR 判定
      return issue ? matchAssignee(issue, values) : false;
    }
  }

  if (kind === 'compare') {
    const value = values[0] ?? '';
    const cmpOp = op ?? '=';
    switch (field) {
      case 'project.text':
        return project ? matchText(project, cmpOp, value) : false;
      case 'project.name':
        return project ? matchStringCompare(project.name, cmpOp, value) : false;
      case 'project.status':
        return project ? matchProjectStatus(project, cmpOp, value) : false;
      case 'project.company': {
        if (!project) return false;
        const hit = matchCompanyValue(project, value);
        return cmpOp === '!=' ? !hit : hit;
      }
      case 'project.member': {
        if (!project) return false;
        const hit = matchMemberValue(project, value);
        return cmpOp === '!=' ? !hit : hit;
      }
      case 'project.dueDate':
        return project ? matchDueCompare(project.dueDate, cmpOp, value) : false;
      case 'issue.subject':
        return issue ? matchStringCompare(issue.subject, cmpOp, value) : false;
      case 'issue.tracker':
        return issue ? matchIdIn(issue.trackerId, [value]) === (cmpOp !== '!=') : false;
      case 'issue.status':
        return issue ? matchIdIn(issue.statusId, [value]) === (cmpOp !== '!=') : false;
      case 'issue.assignee':
        return issue ? matchAssignee(issue, [value]) : false;
      case 'issue.dueDate':
        return issue ? matchDueCompare(issue.dueDate, cmpOp, value) : false;
      case 'issue.schedule':
        return issue ? matchSchedule(issue, [value], cmpOp, value) : false;
      default:
        return false;
    }
  }

  // IN
  switch (field) {
    case 'project.status':
      return project ? values.includes(project.status) : false;
    case 'project.company':
      return project ? values.some((v) => matchCompanyValue(project, v)) : false;
    case 'project.member':
      return project ? values.some((v) => matchMemberValue(project, v)) : false;
    case 'project.dueDate':
      return project ? matchDueIn(project.dueDate, values) : false;
    case 'project.text':
      return project ? values.some((v) => matchText(project, '~', v)) : false;
    case 'project.name':
      return project ? values.some((v) => matchStringCompare(project.name, '~', v)) : false;
    case 'issue.subject':
      return issue ? values.some((v) => matchStringCompare(issue.subject, '~', v)) : false;
    case 'issue.tracker':
      return issue ? matchIdIn(issue.trackerId, values) : false;
    case 'issue.status':
      return issue ? matchIdIn(issue.statusId, values) : false;
    case 'issue.assignee':
      return issue ? matchAssignee(issue, values) : false;
    case 'issue.dueDate':
      return issue ? matchDueIn(issue.dueDate, values) : false;
    case 'issue.schedule':
      return issue ? matchSchedule(issue, values) : false;
    default:
      return false;
  }
}

function evaluateAst(
  mode: EvalMode,
  project: Project | null,
  issue: Issue | null,
  ast: FormulaAst,
  ctx?: EvalContext,
): boolean {
  switch (ast.type) {
    case 'and':
      return (
        evaluateAst(mode, project, issue, ast.left, ctx) &&
        evaluateAst(mode, project, issue, ast.right, ctx)
      );
    case 'or':
      return (
        evaluateAst(mode, project, issue, ast.left, ctx) ||
        evaluateAst(mode, project, issue, ast.right, ctx)
      );
    case 'not':
      return !evaluateAst(mode, project, issue, ast.expr, ctx);
    case 'compare':
      return evalLeaf(mode, project, issue, ast.field, 'compare', ast.op, [ast.value], ctx);
    case 'in':
      return evalLeaf(mode, project, issue, ast.field, 'in', null, ast.values, ctx);
    default:
      return true;
  }
}

export function evaluateProjectFormula(project: Project, ast: FormulaAst): boolean {
  return evaluateAst('project', project, null, ast);
}

export function evaluateIssueFormula(issue: Issue, ast: FormulaAst): boolean {
  return evaluateAst('issue', null, issue, ast);
}

/** API 絞り込み＋祖先補完後のクライアント再判定用 */
export function evaluateIssueFormulaClient(issue: Issue, ast: FormulaAst): boolean {
  return evaluateAst('issue-client', null, issue, ast);
}

/**
 * 時間タブ向け: チケット＋所属プロジェクト＋配下の時間記録で数式を評価。
 * 時間記録条件は同一エントリ上で AND（エントリを束縛して some）。
 */
export function matchesIssueFormulaWithTimeEntries(
  issue: Issue,
  project: Project | null,
  entries: FormulaTimeEntry[],
  ast: FormulaAst,
  mode: EvalMode = 'issue',
  groupMemberIds?: Map<string, Set<number>>,
): boolean {
  const ctxBase: EvalContext = { groupMemberIds };
  if (!astHasTimeField(ast)) {
    return evaluateAst(mode, project, issue, ast, ctxBase);
  }
  if (entries.length === 0) {
    return evaluateAst(mode, project, issue, ast, { ...ctxBase, timeEntry: null });
  }
  return entries.some((entry) =>
    evaluateAst(mode, project, issue, ast, { ...ctxBase, timeEntry: entry }),
  );
}

/**
 * 時間タブの表示用にプロジェクト／チケット／時間記録を数式で絞る。
 * ヒットしたチケットの所属プロジェクト（祖先含む）と、そのチケットの時間記録を返す。
 */
export function filterTimeViewByFormula<T extends FormulaTimeEntry>(
  projects: Project[],
  issues: Issue[],
  timeEntries: T[],
  formula: string,
  searchQuery = '',
  groups: { id: number; members: { userId: number }[] }[] = [],
): { projects: Project[]; issues: Issue[]; timeEntries: T[] } {
  const parsed = parseProjectFormula(formula);
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const groupMemberIds = buildGroupMemberIdMap(groups);

  const entriesByIssueId = new Map<number, T[]>();
  for (const entry of timeEntries) {
    if (entry.issueId == null) continue;
    const list = entriesByIssueId.get(entry.issueId);
    if (list) list.push(entry);
    else entriesByIssueId.set(entry.issueId, [entry]);
  }

  const hasFormula = parsed.ok && parsed.ast != null;
  const mode: EvalMode =
    hasFormula && astHasOrOrNot(parsed.ast!) ? 'issue' : 'issue-client';

  const matchedIssues = issues.filter((issue) => {
    const project = projectById.get(issue.projectId);
    if (!project) return false;
    if (!matchesProjectSearchQuery(project, searchQuery)) return false;
    if (!hasFormula) return true;
    return matchesIssueFormulaWithTimeEntries(
      issue,
      project,
      entriesByIssueId.get(issue.id) ?? [],
      parsed.ast!,
      mode,
      groupMemberIds,
    );
  });

  const matchedIssueIds = new Set(matchedIssues.map((i) => i.id));
  const matchedProjectIds = new Set(matchedIssues.map((i) => i.projectId));
  for (const id of [...matchedProjectIds]) {
    let current = projectById.get(id);
    while (current?.parentId != null) {
      matchedProjectIds.add(current.parentId);
      current = projectById.get(current.parentId);
    }
  }

  return {
    projects: projects.filter((p) => matchedProjectIds.has(p.id)),
    issues: matchedIssues,
    timeEntries: timeEntries.filter(
      (e) => e.issueId != null && matchedIssueIds.has(e.issueId),
    ),
  };
}

export function matchesProjectFormula(
  project: Project,
  formula: string,
  searchQuery = '',
): boolean {
  if (!matchesProjectSearchQuery(project, searchQuery)) return false;
  const parsed = parseProjectFormula(formula);
  if (!parsed.ok || parsed.ast == null) return true;
  return evaluateProjectFormula(project, parsed.ast);
}

export function matchesIssueFormula(issue: Issue, formula: string): boolean {
  const parsed = parseProjectFormula(formula);
  if (!parsed.ok || parsed.ast == null) return true;
  return evaluateIssueFormula(issue, parsed.ast);
}

export function filterProjectsByFormula(
  projects: Project[],
  formula: string,
  searchQuery = '',
): Project[] {
  const parsed = parseProjectFormula(formula);
  const hasFormula = parsed.ok && parsed.ast != null;
  return projects.filter((p) => {
    if (!matchesProjectSearchQuery(p, searchQuery)) return false;
    if (!hasFormula) return true;
    return evaluateProjectFormula(p, parsed.ast!);
  });
}

export function filteredProjectIdSetByFormula(
  projects: Project[],
  formula: string,
  searchQuery = '',
): Set<number> {
  return new Set(filterProjectsByFormula(projects, formula, searchQuery).map((p) => p.id));
}

/**
 * 数式内の project.text をフリーワード欄へ移し、数式から除去する（二重適用防止）。
 */
export function splitSearchQueryFromFormula(formula: string): {
  formula: string;
  searchQuery: string;
} {
  const spans = findConditionSpans(formula).filter((s) => s.field === 'project.text');
  if (spans.length === 0) return { formula, searchQuery: '' };
  const parts = spans.flatMap((s) => s.values.map((v) => v.trim()).filter(Boolean));
  let next = formula;
  for (const span of [...spans].sort((a, b) => b.start - a.start)) {
    next = removeFormulaRange(next, span.start, span.end);
  }
  return {
    formula: next.replace(/[ \t]+/g, ' ').trim(),
    searchQuery: parts[0] ?? '',
  };
}

export function filterIssuesByFormula(issues: Issue[], formula: string): Issue[] {
  const parsed = parseProjectFormula(formula);
  if (!parsed.ok || parsed.ast == null) return issues;
  return issues.filter((i) => evaluateIssueFormula(i, parsed.ast!));
}

/**
 * チケット条件に OR / NOT が含まれるか。
 * 含まれる場合、API への単純な AND 抽出は誤りになるためクライアントで数式全体を評価する。
 */
export function issueFormulaNeedsFullClientEval(formula: string): boolean {
  const parsed = parseProjectFormula(formula);
  if (!parsed.ok || parsed.ast == null) return false;
  return astHasOrOrNot(parsed.ast);
}

function astHasOrOrNot(ast: FormulaAst): boolean {
  switch (ast.type) {
    case 'or':
    case 'not':
      return true;
    case 'and':
      return astHasOrOrNot(ast.left) || astHasOrOrNot(ast.right);
    default:
      return false;
  }
}

/**
 * ガント／カンバン／時間向け。
 * AND のみのときはトラッカー／ステータス／担当者（未割当なし）を API 済みとしてスキップし、
 * 期限・開始終了・未割当 OR のみ再判定する。
 * OR / NOT を含む数式は API 抽出できないためチケット条件をすべてクライアントで評価する。
 */
export function filterIssuesByFormulaClient(issues: Issue[], formula: string): Issue[] {
  const parsed = parseProjectFormula(formula);
  if (!parsed.ok || parsed.ast == null) return issues;
  if (astHasOrOrNot(parsed.ast)) {
    return issues.filter((i) => evaluateIssueFormula(i, parsed.ast!));
  }
  return issues.filter((i) => evaluateIssueFormulaClient(i, parsed.ast!));
}

/** API 用にチケット条件を数式から抽出（AND 連結の単純条件のみ。OR / NOT 時は API 項目を出さない） */
export function extractIssueFilterFromFormula(formula: string): IssueFilterCriteria {
  const base = defaultIssueFilterCriteria();
  const spans = findConditionSpans(formula).filter((s) => fieldScope(s.field) === 'issue');
  const pushApiFields = !issueFormulaNeedsFullClientEval(formula);
  for (const span of spans) {
    const values = span.values.filter((v) => v !== '' && v !== '0');
    if (pushApiFields && span.field === 'issue.tracker') {
      base.trackerIds = [...new Set([...base.trackerIds.map(String), ...values.map(String)])];
    }
    if (pushApiFields && span.field === 'issue.status') {
      base.statusIds = [...new Set([...base.statusIds.map(String), ...values.map(String)])];
    }
    if (pushApiFields && span.field === 'issue.assignee') {
      base.includeUnassigned =
        base.includeUnassigned || values.includes(UNASSIGNED_ASSIGNEE_VALUE);
      base.assignedToIds = [
        ...new Set([
          ...base.assignedToIds.map(String),
          ...values.filter((v) => v !== UNASSIGNED_ASSIGNEE_VALUE && !/^g:/i.test(v)),
        ]),
      ];
      base.assignedToGroupIds = [
        ...new Set([
          ...base.assignedToGroupIds.map(String),
          ...values.filter((v) => /^g:/i.test(v)).map((v) => v.replace(/^g:/i, '')),
        ]),
      ];
    }
    if (span.field === 'issue.dueDate' && values.length > 0) {
      const constraint = dateConstraintFromSpan(span);
      if (constraint.kind === 'relative') {
        base.dueDateMode = 'relative';
        base.dueDateRelative = constraint.preset;
      } else if (constraint.kind === 'range') {
        base.dueDateMode = 'direct';
        base.dueDateStart = constraint.start;
        base.dueDateEnd = constraint.end;
      }
    }
    if (span.field === 'issue.schedule') {
      base.includeUnscheduled = values.includes(SCHEDULE_UNSCHEDULED_VALUE);
      const constraint = dateConstraintFromSpan({
        ...span,
        values: values.filter((v) => v !== SCHEDULE_UNSCHEDULED_VALUE),
      });
      if (constraint.kind === 'relative') {
        base.scheduleDateMode = 'relative';
        base.scheduleDateRelative = constraint.preset;
      } else if (constraint.kind === 'range') {
        base.scheduleDateMode = 'direct';
        base.scheduleDateStart = constraint.start;
        base.scheduleDateEnd = constraint.end;
      }
    }
  }
  return base;
}

/** 時間記録条件（API / 画面状態との橋渡し） */
export type TimeFilterCriteria = {
  /** ユーザー ID およびグループ選択 `g:{id}`（画面の Combobox 値と同じ） */
  filterUserIds: (number | string)[];
  spentOnStart: string;
  spentOnEnd: string;
  spentOnMode: DateRangeSpecifyMode;
  spentOnRelative: DateRangeRelativePreset | '';
};

export function defaultTimeFilterCriteria(): TimeFilterCriteria {
  return {
    filterUserIds: [],
    spentOnStart: '',
    spentOnEnd: '',
    spentOnMode: 'direct',
    spentOnRelative: '',
  };
}

/** 旧フラット時間条件を数式断片へ */
export function flatTimeCriteriaToFormula(criteria: TimeFilterCriteria): string {
  const parts: string[] = [];
  if (criteria.filterUserIds.length > 0) {
    parts.push(formatConditionFormula('time.user', criteria.filterUserIds.map(String)));
  }
  const hasSpentOn =
    criteria.spentOnMode === 'relative'
      ? isDateRangeRelativePreset(criteria.spentOnRelative)
      : criteria.spentOnStart !== '' || criteria.spentOnEnd !== '';
  if (hasSpentOn) {
    if (criteria.spentOnMode === 'relative' && isDateRangeRelativePreset(criteria.spentOnRelative)) {
      parts.push(
        formatDateFieldCondition('time.spentOn', {
          mode: 'relative',
          relative: criteria.spentOnRelative,
        }),
      );
    } else {
      parts.push(
        formatDateFieldCondition('time.spentOn', {
          mode: 'direct',
          start: criteria.spentOnStart,
          end: criteria.spentOnEnd,
        }),
      );
    }
  }
  return parts.join(' AND ');
}

/**
 * 数式から時間記録の API／画面用条件を抽出。
 * OR / NOT を含む場合も記録者・記録日は抽出する（時間 API は単純 Query のみのため、
 * 複雑な論理はクライアント側フィルタを別途検討する前提で AND 抽出する）。
 */
export function extractTimeFilterFromFormula(formula: string): TimeFilterCriteria {
  const base = defaultTimeFilterCriteria();
  const spans = findConditionSpans(formula).filter((s) => fieldScope(s.field) === 'time');
  for (const span of spans) {
    const values = span.values.filter((v) => v !== '' && v !== '0');
    if (span.field === 'time.user') {
      base.filterUserIds = [
        ...new Set([...base.filterUserIds.map(String), ...values.map(String)]),
      ];
    }
    if (span.field === 'time.spentOn' && values.length > 0) {
      const constraint = dateConstraintFromSpan(span);
      if (constraint.kind === 'relative') {
        base.spentOnMode = 'relative';
        base.spentOnRelative = constraint.preset;
        const range = effectiveDateRange('relative', constraint.preset, '', '');
        base.spentOnStart = range.start;
        base.spentOnEnd = range.end;
      } else if (constraint.kind === 'range') {
        base.spentOnMode = 'direct';
        base.spentOnStart = constraint.start;
        base.spentOnEnd = constraint.end;
        base.spentOnRelative = '';
      }
    }
  }
  return base;
}

export function resolveProjectFormulaFromSaved(filter: {
  projectFormula?: string;
  projectFilter?: Partial<ProjectFilterCriteria> | null;
  issueFilter?: Partial<IssueFilterCriteria> | null;
  timeRecordFilterUserIds?: (number | string)[];
  timeRecordStartDate?: string;
  timeRecordEndDate?: string;
  timeRecordDateMode?: DateRangeSpecifyMode;
  timeRecordDateRelative?: DateRangeRelativePreset | '';
}): string {
  return resolveProjectListFilterFromSaved(filter).projectFormula;
}

/** 保存済み検索から数式＋フリーワードを復元（数式内 text はフリーワードへ移行） */
export function resolveProjectListFilterFromSaved(filter: {
  searchQuery?: string;
  projectFormula?: string;
  projectFilter?: Partial<ProjectFilterCriteria> | null;
  issueFilter?: Partial<IssueFilterCriteria> | null;
  timeRecordFilterUserIds?: (number | string)[];
  timeRecordStartDate?: string;
  timeRecordEndDate?: string;
  timeRecordDateMode?: DateRangeSpecifyMode;
  timeRecordDateRelative?: DateRangeRelativePreset | '';
}): { projectFormula: string; searchQuery: string } {
  let formula = '';
  if (typeof filter.projectFormula === 'string') {
    formula = filter.projectFormula;
  } else if (filter.projectFilter) {
    const base = defaultProjectFilterCriteria();
    const merged: ProjectFilterCriteria = {
      ...base,
      ...filter.projectFilter,
      memberIds: filter.projectFilter.memberIds ?? [],
      memberGroupIds: filter.projectFilter.memberGroupIds ?? [],
      memberGroupMemberIds: filter.projectFilter.memberGroupMemberIds ?? [],
      searchQuery: filter.projectFilter.searchQuery ?? '',
      companyIds: filter.projectFilter.companyIds ?? [],
      statuses: filter.projectFilter.statuses ?? [],
      dueDateStart: filter.projectFilter.dueDateStart ?? '',
      dueDateEnd: filter.projectFilter.dueDateEnd ?? '',
      dueDateMode: filter.projectFilter.dueDateMode ?? 'direct',
      dueDateRelative: filter.projectFilter.dueDateRelative ?? '',
    };
    formula = flatCriteriaToFormula(merged);
  }

  // 旧 issueFilter のみの保存を数式へ合流（数式にチケット項目がまだ無いとき）
  if (filter.issueFilter) {
    const hasIssueField = findConditionSpans(formula).some((s) => fieldScope(s.field) === 'issue');
    if (!hasIssueField) {
      const issuePart = flatIssueCriteriaToFormula({
        ...defaultIssueFilterCriteria(),
        ...filter.issueFilter,
        trackerIds: filter.issueFilter.trackerIds ?? [],
        statusIds: filter.issueFilter.statusIds ?? [],
        assignedToIds: filter.issueFilter.assignedToIds ?? [],
        assignedToGroupIds: filter.issueFilter.assignedToGroupIds ?? [],
        assignedToGroupMemberIds: [],
        includeUnassigned: filter.issueFilter.includeUnassigned === true,
        includeUnscheduled: filter.issueFilter.includeUnscheduled === true,
        dueDateStart: filter.issueFilter.dueDateStart ?? '',
        dueDateEnd: filter.issueFilter.dueDateEnd ?? '',
        dueDateMode: filter.issueFilter.dueDateMode ?? 'direct',
        dueDateRelative: filter.issueFilter.dueDateRelative ?? '',
        scheduleDateStart: filter.issueFilter.scheduleDateStart ?? '',
        scheduleDateEnd: filter.issueFilter.scheduleDateEnd ?? '',
        scheduleDateMode: filter.issueFilter.scheduleDateMode ?? 'direct',
        scheduleDateRelative: filter.issueFilter.scheduleDateRelative ?? '',
      });
      if (issuePart) {
        formula = formula.trim() ? `${formula.trim()} AND ${issuePart}` : issuePart;
      }
    }
  }

  // 旧 timeRecord* のみの保存を数式へ合流（数式に時間記録項目がまだ無いとき）
  const hasTimeSaved =
    (filter.timeRecordFilterUserIds && filter.timeRecordFilterUserIds.length > 0) ||
    filter.timeRecordStartDate ||
    filter.timeRecordEndDate ||
    filter.timeRecordDateMode === 'relative';
  if (hasTimeSaved) {
    const hasTimeField = findConditionSpans(formula).some((s) => fieldScope(s.field) === 'time');
    if (!hasTimeField) {
      const timePart = flatTimeCriteriaToFormula({
        filterUserIds: filter.timeRecordFilterUserIds ?? [],
        spentOnStart: filter.timeRecordStartDate ?? '',
        spentOnEnd: filter.timeRecordEndDate ?? '',
        spentOnMode: filter.timeRecordDateMode ?? 'direct',
        spentOnRelative: isDateRangeRelativePreset(filter.timeRecordDateRelative)
          ? filter.timeRecordDateRelative
          : '',
      });
      if (timePart) {
        formula = formula.trim() ? `${formula.trim()} AND ${timePart}` : timePart;
      }
    }
  }

  const split = splitSearchQueryFromFormula(formula);
  let searchQuery = '';
  if (typeof filter.searchQuery === 'string' && filter.searchQuery.trim() !== '') {
    searchQuery = filter.searchQuery;
  } else if (typeof filter.projectFilter?.searchQuery === 'string') {
    searchQuery = filter.projectFilter.searchQuery;
  }
  if (!searchQuery.trim() && split.searchQuery) {
    searchQuery = split.searchQuery;
  }
  return { projectFormula: split.formula, searchQuery };
}

export function insertFormulaFragment(
  formula: string,
  fragment: string,
  selectionStart: number,
  selectionEnd: number,
): { next: string; caret: number } {
  const before = formula.slice(0, selectionStart);
  const after = formula.slice(selectionEnd);
  const needsSpaceBefore =
    before.length > 0 && !/\s$/.test(before) && !/\($/.test(before) && !fragment.startsWith(')');
  const needsSpaceAfter =
    after.length > 0 && !/^\s/.test(after) && !/^\)/.test(after) && !fragment.endsWith('(');
  const inserted = `${needsSpaceBefore ? ' ' : ''}${fragment}${needsSpaceAfter ? ' ' : ''}`;
  return { next: `${before}${inserted}${after}`, caret: before.length + inserted.length };
}

export function appendFieldToFormula(formula: string, field: FormulaFieldKey): string {
  return insertFieldAtOffset(formula, field, formula.length);
}

/**
 * 数式の指定オフセット（文字位置）に項目を挿入する。
 * 前後が演算子でつながっていない場合は AND で接続する。
 */
export function insertFieldAtOffset(
  formula: string,
  field: FormulaFieldKey,
  offset: number,
): string {
  const fragment = defaultFieldFormula(field);
  const clamped = Math.max(0, Math.min(offset, formula.length));
  if (!formula.trim()) return fragment;

  const before = formula.slice(0, clamped).trimEnd();
  const after = formula.slice(clamped).trimStart();

  if (!before) {
    if (!after) return fragment;
    if (/^(AND|OR)\b/i.test(after) || after.startsWith(')')) return `${fragment} ${after}`;
    return `${fragment} AND ${after}`;
  }
  if (!after) {
    if (/\b(AND|OR|NOT)$/i.test(before) || before.endsWith('(')) return `${before} ${fragment}`;
    return `${before} AND ${fragment}`;
  }

  const beforeHasOp = /\b(AND|OR|NOT)$/i.test(before) || before.endsWith('(');
  const afterHasOp = /^(AND|OR)\b/i.test(after) || after.startsWith(')');
  if (beforeHasOp && afterHasOp) return `${before} ${fragment} ${after}`;
  if (beforeHasOp) return `${before} ${fragment} AND ${after}`;
  if (afterHasOp) return `${before} AND ${fragment} ${after}`;
  return `${before} AND ${fragment} AND ${after}`;
}

/** 演算子・括弧を指定オフセットへ挿入 */
export function insertOperatorAtOffset(
  formula: string,
  operator: string,
  offset: number,
): string {
  const clamped = Math.max(0, Math.min(offset, formula.length));
  const { next } = insertFormulaFragment(formula, operator, clamped, clamped);
  return next;
}

export type FormulaConditionSpan = {
  start: number;
  end: number;
  field: FormulaFieldKey;
  values: string[];
  /** IN / 比較演算子。IN のときは 'IN' */
  op: 'IN' | CompareOp;
  valueStart: number;
  valueRaw: string;
};

function skipWs(s: string, i: number): number {
  while (i < s.length && /\s/.test(s[i])) i++;
  return i;
}

function readFormulaAtom(s: string, i: number): { value: string; next: number } | null {
  i = skipWs(s, i);
  if (i >= s.length) return null;
  if (s[i] === '"') {
    i++;
    let value = '';
    while (i < s.length) {
      if (s[i] === '\\' && i + 1 < s.length) {
        value += s[i + 1];
        i += 2;
        continue;
      }
      if (s[i] === '"') {
        i++;
        break;
      }
      value += s[i++];
    }
    return { value, next: i };
  }
  let value = '';
  while (i < s.length && !/[\s,()]/.test(s[i])) value += s[i++];
  if (!value) return null;
  return { value, next: i };
}

export function findConditionSpans(formula: string): FormulaConditionSpan[] {
  const spans: FormulaConditionSpan[] = [];
  let i = 0;
  while (i < formula.length) {
    let field: FormulaFieldKey | null = null;
    let fieldEnd = i;

    if (formula[i] === '[') {
      const close = formula.indexOf(']', i + 1);
      if (close < 0) break;
      field = resolveFormulaField(formula.slice(i + 1, close).trim());
      fieldEnd = close + 1;
    } else {
      const m =
        /^(project\.(?:text|name|status|company|member|dueDate)|issue\.(?:subject|tracker|status|assignee|dueDate|schedule)|time\.(?:user|spentOn)|text|name|subject|status|company|member|dueDate|user|spentOn)\b/.exec(
          formula.slice(i),
        );
      if (m) {
        field = resolveFormulaField(m[1]);
        fieldEnd = i + m[1].length;
      }
    }

    if (!field) {
      i++;
      continue;
    }

    let j = skipWs(formula, fieldEnd);
    const valueStart = j;
    let values: string[] = [];
    let end = j;
    let op: FormulaConditionSpan['op'] = '=';

    if (/^IN\b/i.test(formula.slice(j))) {
      op = 'IN';
      j += 2;
      j = skipWs(formula, j);
      if (formula[j] === '(') {
        j++;
        while (true) {
          const atom = readFormulaAtom(formula, j);
          if (!atom) break;
          values.push(atom.value);
          j = skipWs(formula, atom.next);
          if (formula[j] === ',') {
            j++;
            continue;
          }
          break;
        }
        if (formula[j] === ')') j++;
        end = j;
      } else {
        const atom = readFormulaAtom(formula, j);
        if (!atom) {
          i = fieldEnd;
          continue;
        }
        values = [atom.value];
        end = atom.next;
      }
    } else {
      const opMatch = /^(!=|\^=|\$=|>=|<=|=|~)/.exec(formula.slice(j));
      if (!opMatch) {
        i = fieldEnd;
        continue;
      }
      op = opMatch[1] as CompareOp;
      j += opMatch[1].length;
      const atom = readFormulaAtom(formula, j);
      if (!atom) {
        i = fieldEnd;
        continue;
      }
      values = [atom.value];
      end = atom.next;
    }

    spans.push({
      start: i,
      end,
      field,
      values,
      op,
      valueStart,
      valueRaw: formula.slice(valueStart, end),
    });
    i = end;
  }
  return spans;
}

/** スパン（比較演算子含む）から日付制約を復元 */
export function dateConstraintFromSpan(span: FormulaConditionSpan): DateConstraint {
  if (span.op === '>=' && span.values[0] && isIsoDateOnly(span.values[0].slice(0, 10))) {
    return { kind: 'range', start: span.values[0].slice(0, 10), end: '' };
  }
  if (span.op === '<=' && span.values[0] && isIsoDateOnly(span.values[0].slice(0, 10))) {
    return { kind: 'range', start: '', end: span.values[0].slice(0, 10) };
  }
  return resolveDateConstraint(span.values);
}

export function replaceConditionValues(
  formula: string,
  span: FormulaConditionSpan,
  values: string[],
): string {
  const op = span.op === 'IN' ? undefined : span.op;
  return (
    formula.slice(0, span.start) +
    formatConditionFormula(span.field, values, op ? { op } : undefined) +
    formula.slice(span.end)
  );
}

/** 比較演算子だけを次の候補へ切り替える（切り替え不可なら null） */
export function cycleConditionCompareOp(
  formula: string,
  span: FormulaConditionSpan,
): string | null {
  if (span.op === 'IN' || span.values.length > 1) return null;
  const next = nextCompareOp(span.field, span.op);
  if (!next || next === span.op) return null;
  return (
    formula.slice(0, span.start) +
    formatConditionFormula(span.field, span.values, { op: next }) +
    formula.slice(span.end)
  );
}

/** 比較演算子を指定値へ置き換える */
export function setConditionCompareOp(
  formula: string,
  span: FormulaConditionSpan,
  op: CompareOp,
): string | null {
  if (span.op === 'IN' || span.values.length > 1) return null;
  const choices = compareOpChoicesForField(span.field);
  if (!choices?.some((c) => c.op === op)) return null;
  return (
    formula.slice(0, span.start) +
    formatConditionFormula(span.field, span.values, { op }) +
    formula.slice(span.end)
  );
}

export function replaceConditionFragment(
  formula: string,
  span: FormulaConditionSpan,
  fragment: string,
): string {
  return formula.slice(0, span.start) + fragment + formula.slice(span.end);
}

export type FormulaDisplayToken =
  | {
      type: 'condition';
      start: number;
      end: number;
      spanIndex: number;
      span: FormulaConditionSpan;
    }
  | { type: 'op'; start: number; end: number; value: string };

/** 数式を条件チップ／演算子チップ用トークンに分割（空白は捨てる） */
export function tokenizeFormulaDisplay(formula: string): FormulaDisplayToken[] {
  const spans = findConditionSpans(formula);
  const tokens: FormulaDisplayToken[] = [];

  const pushOps = (from: number, to: number) => {
    let i = from;
    while (i < to) {
      if (/\s/.test(formula[i])) {
        i++;
        continue;
      }
      const m = /^(AND|OR|NOT|\(|\))/i.exec(formula.slice(i, to));
      if (m) {
        const raw = m[0];
        const value = /^(AND|OR|NOT)$/i.test(raw) ? raw.toUpperCase() : raw;
        tokens.push({ type: 'op', start: i, end: i + raw.length, value });
        i += raw.length;
        continue;
      }
      i++;
    }
  };

  let cursor = 0;
  spans.forEach((span, spanIndex) => {
    pushOps(cursor, span.start);
    tokens.push({
      type: 'condition',
      start: span.start,
      end: span.end,
      spanIndex,
      span,
    });
    cursor = span.end;
  });
  pushOps(cursor, formula.length);
  return tokens;
}

export function removeFormulaRange(formula: string, start: number, end: number): string {
  const before = formula.slice(0, start).trimEnd();
  const after = formula.slice(end).trimStart();
  if (!before) return after;
  if (!after) return before;
  // 両側が識別子同士なら AND を残さない（演算子が間にあった場合は削除後に隣接）
  return `${before} ${after}`;
}

/** 既存断片を別位置へ移動（move）。insertAt は移動前のオフセット */
export function moveFormulaRange(
  formula: string,
  start: number,
  end: number,
  insertAt: number,
): string {
  if (start < 0 || end > formula.length || start >= end) return formula;
  // 元の範囲内へのドロップは移動なし
  if (insertAt >= start && insertAt <= end) return formula;
  const text = formula.slice(start, end).trim();
  const without = formula.slice(0, start) + formula.slice(end);
  let at = insertAt > start ? insertAt - (end - start) : insertAt;
  at = Math.max(0, Math.min(at, without.length));
  const { next } = insertFormulaFragment(without, text, at, at);
  return next.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim();
}
