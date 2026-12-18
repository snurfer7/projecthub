import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import type { IssuePriority } from '../types';
import Portal from './Portal';

const PRIORITY_TEXT_CLASS: Record<string, string> = {
  今すぐ: 'text-red-600',
  急いで: 'text-red-600',
  高め: 'text-orange-500',
};

const PRIORITY_BADGE_CLASS: Record<string, string> = {
  今すぐ: 'bg-red-100 text-red-700 border-red-200',
  急いで: 'bg-red-100 text-red-700 border-red-200',
  高め: 'bg-orange-100 text-orange-700 border-orange-200',
  通常: 'bg-blue-100 text-blue-700 border-blue-200',
  低い: 'bg-gray-100 text-gray-700 border-gray-200',
};

export function priorityTextClass(name: string): string {
  return PRIORITY_TEXT_CLASS[name] ?? 'text-gray-600';
}

export function priorityBadgeClass(name: string): string {
  return PRIORITY_BADGE_CLASS[name] ?? 'bg-gray-100 text-gray-600 border-gray-200';
}

export type IssuePrioritySelectProps = {
  priorityId: number;
  priorityName?: string;
  priorities: IssuePriority[];
  disabled?: boolean;
  /** md: チケット一覧 / sm: ガント / badge: カンバンカード */
  variant?: 'text' | 'badge';
  size?: 'md' | 'sm';
  'aria-label'?: string;
  onChange: (nextPriorityId: number) => void;
};

/**
 * 優先度はラベル表示。クリックで条件検索の演算子ピッカーと同型のポップアップを開き、選択で変更する。
 */
export default function IssuePrioritySelect({
  priorityId,
  priorityName,
  priorities,
  disabled = false,
  variant = 'text',
  size = 'md',
  'aria-label': ariaLabel,
  onChange,
}: IssuePrioritySelectProps) {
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

  const current = priorities.find((p) => p.id === priorityId);
  const label = current?.name ?? priorityName ?? '—';

  const labelClass =
    variant === 'badge'
      ? `text-[10px] px-1.5 py-0.5 rounded border uppercase font-bold tracking-wider ${priorityBadgeClass(label)}`
      : size === 'sm'
        ? `truncate font-medium text-[10px] ${priorityTextClass(label)}`
        : `font-medium text-sm ${priorityTextClass(label)}`;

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
    if (nextId === priorityId) return;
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
        title="クリックして優先度を変更"
        onClick={(e) => {
          e.stopPropagation();
          openPicker(e.currentTarget);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        className={`${labelClass} ${
          disabled
            ? 'cursor-default opacity-70'
            : 'cursor-pointer hover:ring-2 hover:ring-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-400 rounded'
        }`}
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
            <div className="mb-2 text-xs font-medium text-slate-600">優先度</div>
            <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
              {priorities.map((p) => {
                const selected = p.id === priorityId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => pick(p.id)}
                    className={`w-full rounded-md px-3 py-1.5 text-left text-sm transition-colors ${
                      selected
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-700 hover:bg-sky-50'
                    }`}
                  >
                    <span className={`font-medium ${selected ? '' : priorityTextClass(p.name)}`}>
                      {p.name}
                    </span>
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
