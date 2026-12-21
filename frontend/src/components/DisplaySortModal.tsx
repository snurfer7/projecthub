import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import Modal from './Modal';
import {
  DEFAULT_DISPLAY_SORT,
  DISPLAY_SORT_OPTIONS,
  createDisplaySortEntry,
  displaySortId,
  isOptionalDisplaySort,
  type DisplaySort,
} from '../utils/displaySort';

interface DisplaySortModalProps {
  isOpen: boolean;
  onClose: () => void;
  value: DisplaySort[];
  onApply: (sort: DisplaySort[]) => void;
}

function optionOf(id: string) {
  return DISPLAY_SORT_OPTIONS.find((o) => displaySortId(o) === id);
}

function sortLabel(id: string): string {
  return optionOf(id)?.label ?? id;
}

function not(a: readonly string[], b: readonly string[]) {
  return a.filter((value) => !b.includes(value));
}

function intersection(a: readonly string[], b: readonly string[]) {
  return a.filter((value) => b.includes(value));
}

function union(a: readonly string[], b: readonly string[]) {
  return [...a, ...not(b, a)];
}

function parseId(id: string): { scope: 'project' | 'issue'; key: string } {
  const [scope, ...rest] = id.split(':');
  return { scope: scope === 'issue' ? 'issue' : 'project', key: rest.join(':') };
}

export default function DisplaySortModal({
  isOpen,
  onClose,
  value,
  onApply,
}: DisplaySortModalProps) {
  const allIds = useMemo(() => DISPLAY_SORT_OPTIONS.map((o) => displaySortId(o)), []);

  const [chosen, setChosen] = useState<DisplaySort[]>([...DEFAULT_DISPLAY_SORT]);
  const [checkedLeft, setCheckedLeft] = useState<string[]>([]);
  const [checkedRight, setCheckedRight] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    const next: DisplaySort[] =
      value.length > 0
        ? value.map((s) =>
            isOptionalDisplaySort(s)
              ? {
                  ...s,
                  emptyPlacement: (s.emptyPlacement === 'first' ? 'first' : 'last') as
                    | 'first'
                    | 'last',
                }
              : { scope: s.scope, key: s.key, direction: s.direction },
          )
        : [...DEFAULT_DISPLAY_SORT];
    setChosen(next);
    setCheckedLeft([]);
    setCheckedRight([]);
  }, [isOpen, value]);

  const chosenIds = chosen.map((s) => displaySortId(s));
  const leftIds = not(allIds, chosenIds);

  const leftChecked = intersection(checkedLeft, leftIds);
  const rightChecked = intersection(checkedRight, chosenIds);

  const handleToggle =
    (list: 'left' | 'right', id: string) =>
    () => {
      if (list === 'left') {
        setCheckedLeft((prev) =>
          prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id],
        );
      } else {
        setCheckedRight((prev) =>
          prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id],
        );
      }
    };

  const handleToggleAllLeft = () => {
    setCheckedLeft((prev) => (prev.length === leftIds.length ? [] : [...leftIds]));
  };

  const handleToggleAllRight = () => {
    setCheckedRight((prev) => (prev.length === chosenIds.length ? [] : [...chosenIds]));
  };

  const moveCheckedToRight = () => {
    const moving = leftChecked;
    if (moving.length === 0) return;
    setChosen((prev) => [
      ...prev,
      ...moving.map((id) => {
        const parsed = parseId(id);
        return createDisplaySortEntry(parsed.scope, parsed.key);
      }),
    ]);
    setCheckedLeft((prev) => not(prev, moving));
    setCheckedRight((prev) => union(prev, moving));
  };

  const moveCheckedToLeft = () => {
    const moving = rightChecked;
    if (moving.length === 0) return;
    setChosen((prev) => prev.filter((s) => !moving.includes(displaySortId(s))));
    setCheckedRight((prev) => not(prev, moving));
    setCheckedLeft((prev) => union(prev, moving));
  };

  const moveAllToRight = () => {
    setChosen((prev) => [
      ...prev,
      ...leftIds.map((id) => {
        const parsed = parseId(id);
        return createDisplaySortEntry(parsed.scope, parsed.key);
      }),
    ]);
    setCheckedLeft([]);
  };

  const moveAllToLeft = () => {
    setChosen([]);
    setCheckedRight([]);
  };

  const setDirection = (id: string, direction: 'asc' | 'desc') => {
    setChosen((prev) =>
      prev.map((s) => (displaySortId(s) === id ? { ...s, direction } : s)),
    );
  };

  const setEmptyPlacement = (id: string, emptyPlacement: 'first' | 'last') => {
    setChosen((prev) =>
      prev.map((s) => (displaySortId(s) === id ? { ...s, emptyPlacement } : s)),
    );
  };

  const movePriority = (id: string, delta: -1 | 1) => {
    setChosen((prev) => {
      const idx = prev.findIndex((s) => displaySortId(s) === id);
      if (idx < 0) return prev;
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(nextIdx, 0, item);
      return next;
    });
  };

  const handleApply = () => {
    onApply(chosen.length > 0 ? chosen : [...DEFAULT_DISPLAY_SORT]);
    onClose();
  };

  const listBoxClass =
    'w-full min-h-[16rem] max-h-[20rem] overflow-y-auto border border-gray-200 rounded-md bg-white';

  const transferBtnClass =
    'w-10 h-8 inline-flex items-center justify-center rounded border border-gray-300 bg-white text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="並び替え"
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="px-4 py-2 text-sm font-medium text-white bg-sky-600 rounded-md hover:bg-sky-700"
          >
            適用
          </button>
        </>
      }
    >
      <p className="text-sm text-gray-600 mb-4">
        左側から並び替えに使う項目を選び、右側で優先順位と昇順・降順を設定します。右側の上にある項目ほど優先されます。プロジェクト項目が先頭のときは親子のまとまりを維持します。チケットの担当者・ステータス・トラッカー・優先度が先頭のときは見出しでまとめ、同じプロジェクト名を見出しごとに再表示します。
      </p>

      <div className="flex flex-col sm:flex-row items-stretch gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 px-1">
            <input
              type="checkbox"
              checked={leftIds.length > 0 && leftChecked.length === leftIds.length}
              ref={(el) => {
                if (el) {
                  el.indeterminate =
                    leftChecked.length > 0 && leftChecked.length < leftIds.length;
                }
              }}
              onChange={handleToggleAllLeft}
              disabled={leftIds.length === 0}
              className="rounded border-gray-300"
              aria-label="選択可能項目をすべて選択"
            />
            <span className="text-sm font-medium text-slate-700">選択可能</span>
            <span className="text-xs text-gray-400 ml-auto">
              {leftChecked.length}/{leftIds.length}
            </span>
          </div>
          <ul className={listBoxClass} role="listbox" aria-label="選択可能項目">
            {leftIds.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-gray-400">項目がありません</li>
            ) : (
              leftIds.map((id) => (
                <li key={id} className="border-b border-gray-100 last:border-0">
                  <label className="flex items-center gap-2 px-3 py-2.5 cursor-pointer hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={checkedLeft.includes(id)}
                      onChange={handleToggle('left', id)}
                      className="rounded border-gray-300"
                    />
                    <span className="text-sm text-slate-800">{sortLabel(id)}</span>
                  </label>
                </li>
              ))
            )}
          </ul>
        </div>

        <div className="flex sm:flex-col items-center justify-center gap-1.5 shrink-0 py-2">
          <button
            type="button"
            className={transferBtnClass}
            onClick={moveAllToRight}
            disabled={leftIds.length === 0}
            title="すべて追加"
            aria-label="すべて追加"
          >
            ≫
          </button>
          <button
            type="button"
            className={transferBtnClass}
            onClick={moveCheckedToRight}
            disabled={leftChecked.length === 0}
            title="追加"
            aria-label="追加"
          >
            &gt;
          </button>
          <button
            type="button"
            className={transferBtnClass}
            onClick={moveCheckedToLeft}
            disabled={rightChecked.length === 0}
            title="除外"
            aria-label="除外"
          >
            &lt;
          </button>
          <button
            type="button"
            className={transferBtnClass}
            onClick={moveAllToLeft}
            disabled={chosenIds.length === 0}
            title="すべて除外"
            aria-label="すべて除外"
          >
            ≪
          </button>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 px-1">
            <input
              type="checkbox"
              checked={chosenIds.length > 0 && rightChecked.length === chosenIds.length}
              ref={(el) => {
                if (el) {
                  el.indeterminate =
                    rightChecked.length > 0 && rightChecked.length < chosenIds.length;
                }
              }}
              onChange={handleToggleAllRight}
              disabled={chosenIds.length === 0}
              className="rounded border-gray-300"
              aria-label="選択済み項目をすべて選択"
            />
            <span className="text-sm font-medium text-slate-700">並び替え項目</span>
            <span className="text-xs text-gray-400 ml-auto">
              {rightChecked.length}/{chosenIds.length}
            </span>
          </div>
          <ul className={listBoxClass} role="listbox" aria-label="並び替え項目">
            {chosen.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-gray-400">項目を追加してください</li>
            ) : (
              chosen.map((item, index) => {
                const id = displaySortId(item);
                return (
                  <li key={id} className="border-b border-gray-100 last:border-0">
                    <div className="flex items-start gap-2 px-3 py-2.5 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={checkedRight.includes(id)}
                        onChange={handleToggle('right', id)}
                        className="rounded border-gray-300 mt-1"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <span className="text-[10px] font-semibold text-slate-500 tabular-nums w-4">
                            {index + 1}
                          </span>
                          <span className="text-sm text-slate-800">{sortLabel(id)}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-5">
                          <label className="inline-flex items-center gap-1 text-xs text-gray-600 cursor-pointer">
                            <input
                              type="radio"
                              name={`dir-${id}`}
                              checked={item.direction === 'asc'}
                              onChange={() => setDirection(id, 'asc')}
                              className="border-gray-300"
                            />
                            昇順
                          </label>
                          <label className="inline-flex items-center gap-1 text-xs text-gray-600 cursor-pointer">
                            <input
                              type="radio"
                              name={`dir-${id}`}
                              checked={item.direction === 'desc'}
                              onChange={() => setDirection(id, 'desc')}
                              className="border-gray-300"
                            />
                            降順
                          </label>
                          {isOptionalDisplaySort(item) && (
                            <>
                              <span className="text-gray-300" aria-hidden>
                                ／
                              </span>
                              <span className="text-[11px] text-gray-400 shrink-0">省略時</span>
                              <label className="inline-flex items-center gap-1 text-xs text-gray-600 cursor-pointer">
                                <input
                                  type="radio"
                                  name={`empty-${id}`}
                                  checked={(item.emptyPlacement ?? 'last') === 'first'}
                                  onChange={() => setEmptyPlacement(id, 'first')}
                                  className="border-gray-300"
                                />
                                先頭
                              </label>
                              <label className="inline-flex items-center gap-1 text-xs text-gray-600 cursor-pointer">
                                <input
                                  type="radio"
                                  name={`empty-${id}`}
                                  checked={(item.emptyPlacement ?? 'last') === 'last'}
                                  onChange={() => setEmptyPlacement(id, 'last')}
                                  className="border-gray-300"
                                />
                                末尾
                              </label>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col gap-0.5 shrink-0">
                        <button
                          type="button"
                          className="p-0.5 text-gray-500 hover:text-gray-800 disabled:opacity-30"
                          disabled={index === 0}
                          onClick={() => movePriority(id, -1)}
                          title="優先度を上げる"
                          aria-label={`${sortLabel(id)}の優先度を上げる`}
                        >
                          <ChevronUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="p-0.5 text-gray-500 hover:text-gray-800 disabled:opacity-30"
                          disabled={index === chosen.length - 1}
                          onClick={() => movePriority(id, 1)}
                          title="優先度を下げる"
                          aria-label={`${sortLabel(id)}の優先度を下げる`}
                        >
                          <ChevronDown size={14} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
