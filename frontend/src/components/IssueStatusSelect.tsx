import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { IssueMetaWorkflow, IssueStatus } from '../types';
import { getSelectableStatuses } from '../utils/issueWorkflow';
import Portal from './Portal';

export type IssueStatusSelectProps = {
  statusId: number;
  /** 表示用（status オブジェクトが無い場合のフォールバック名） */
  statusName?: string;
  isClosed?: boolean;
  statuses: IssueStatus[];
  workflow?: IssueMetaWorkflow | null;
  disabled?: boolean;
  /** md: チケット一覧 / sm: ガント左ペイン */
  size?: 'md' | 'sm';
  /** ボタン（バッジ＋リング）全体に付与。インデントは pl ではなく ml を推奨 */
  className?: string;
  'aria-label'?: string;
  onChange: (nextStatusId: number) => void;
};

/**
 * ステータスはバッジラベル表示。クリックで条件検索の演算子ピッカーと同型のポップアップを開き、選択で変更する。
 */
export default function IssueStatusSelect({
  statusId,
  statusName,
  isClosed,
  statuses,
  workflow,
  disabled = false,
  size = 'md',
  className = '',
  'aria-label': ariaLabel,
  onChange,
}: IssueStatusSelectProps) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setAnchor(null);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  const options = useMemo(
    () =>
      getSelectableStatuses(statuses, workflow, {
        mode: 'edit',
        currentStatusId: statusId,
      }),
    [statuses, workflow, statusId],
  );

  const current = statuses.find((s) => s.id === statusId);
  const label = current?.name ?? statusName ?? '—';
  const closed = current?.isClosed ?? isClosed ?? false;

  const badgeClass =
    size === 'sm'
      ? `px-1 rounded text-[10px] font-medium truncate ${
          closed ? 'bg-gray-100 text-gray-600' : 'bg-green-100 text-green-700'
        }`
      : `px-2 py-0.5 rounded text-xs font-medium ${
          closed ? 'bg-gray-100 text-gray-600' : 'bg-green-100 text-green-700'
        }`;

  const pickerWidth = 220;
  const pickerStyle: CSSProperties = anchor
    ? {
        position: 'fixed',
        top: Math.min(anchor.bottom + 4, window.innerHeight - 320),
        left: Math.min(anchor.left, window.innerWidth - pickerWidth - 12),
        zIndex: 80,
        width: pickerWidth,
      }
    : {};

  const openPicker = (el: HTMLElement) => {
    if (disabled) return;
    setAnchor(el.getBoundingClientRect());
    setOpen(true);
  };

  const pick = (nextId: number) => {
    close();
    if (nextId === statusId) return;
    onChange(nextId);
  };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="クリックしてステータスを変更"
        onClick={(e) => {
          e.stopPropagation();
          openPicker(e.currentTarget);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        className={`${badgeClass} ${
          disabled
            ? 'cursor-default opacity-70'
            : 'cursor-pointer hover:ring-2 hover:ring-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-400'
        } ${className}`.trim()}
      >
        {label}
      </button>

      {open && anchor && (
        <Portal>
          <div
            className="fixed inset-0 z-[70]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          />
          <div
            style={pickerStyle}
            className="rounded-md border border-gray-200 bg-white p-3 shadow-lg"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mb-2 text-xs font-medium text-slate-600">ステータス</div>
            <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
              {options.map((s) => {
                const selected = s.id === statusId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => pick(s.id)}
                    className={`w-full rounded-md px-3 py-1.5 text-left text-sm transition-colors ${
                      selected
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-700 hover:bg-sky-50'
                    }`}
                  >
                    <span className="font-medium">{s.name}</span>
                    {s.isClosed && (
                      <span className={`ml-2 text-xs ${selected ? 'text-sky-100' : 'text-slate-400'}`}>
                        終了
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={close}
                className="text-xs text-sky-700 hover:underline"
              >
                閉じる
              </button>
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}
