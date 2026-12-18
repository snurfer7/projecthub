import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import Portal from './Portal';

export const DONE_RATIO_OPTIONS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

export type IssueDoneRatioSelectProps = {
  doneRatio: number;
  disabled?: boolean;
  size?: 'md' | 'sm';
  'aria-label'?: string;
  onChange: (nextDoneRatio: number) => void;
};

/**
 * 進捗率はラベル表示。クリックで条件検索の演算子ピッカーと同型のポップアップを開き、選択で変更する。
 */
export default function IssueDoneRatioSelect({
  doneRatio,
  disabled = false,
  size = 'sm',
  'aria-label': ariaLabel,
  onChange,
}: IssueDoneRatioSelectProps) {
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

  const options = useMemo(() => {
    if (DONE_RATIO_OPTIONS.includes(doneRatio as (typeof DONE_RATIO_OPTIONS)[number])) {
      return [...DONE_RATIO_OPTIONS];
    }
    return [...DONE_RATIO_OPTIONS, doneRatio].sort((a, b) => a - b);
  }, [doneRatio]);

  const labelClass =
    size === 'sm'
      ? 'text-xs text-gray-700 tabular-nums'
      : 'text-sm text-gray-700 tabular-nums';

  const pickerWidth = 160;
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

  const pick = (next: number) => {
    close();
    if (next === doneRatio) return;
    onChange(next);
  };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="クリックして進捗率を変更"
        onClick={(e) => {
          e.stopPropagation();
          openPicker(e.currentTarget);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        className={`${labelClass} ${
          disabled
            ? 'cursor-default opacity-70'
            : 'cursor-pointer hover:ring-2 hover:ring-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-400 rounded px-1'
        }`}
      >
        {doneRatio}%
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
            <div className="mb-2 text-xs font-medium text-slate-600">進捗率</div>
            <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
              {options.map((v) => {
                const selected = v === doneRatio;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => pick(v)}
                    className={`w-full rounded-md px-3 py-1.5 text-left text-sm tabular-nums transition-colors ${
                      selected
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-700 hover:bg-sky-50'
                    }`}
                  >
                    {v}%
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
