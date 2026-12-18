import { ReactNode } from 'react';

interface TabSectionHeaderProps {
  title: string;
  /** 件数など。タイトル横に「N 件」として表示 */
  count?: number;
  /** タイトル下の補足（合計時間など） */
  subtitle?: ReactNode;
  /** 右側の操作（新規ボタンなど） */
  children?: ReactNode;
  className?: string;
}

/** 詳細画面タブ先頭の見出し行（タイトル + 任意の件数 / 操作）を統一する */
export default function TabSectionHeader({
  title,
  count,
  subtitle,
  children,
  className = '',
}: TabSectionHeaderProps) {
  return (
    <div className={`flex items-center justify-between mb-6 ${className}`.trim()}>
      <div>
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-slate-700">{title}</h2>
          {count !== undefined && (
            <span className="text-sm text-gray-500">{count} 件</span>
          )}
        </div>
        {subtitle}
      </div>
      {children}
    </div>
  );
}

/** タブ見出し右側の主操作ボタン用クラス */
export const tabSectionPrimaryButtonClass =
  'bg-sky-600 text-white px-4 py-2 rounded-md text-sm hover:bg-sky-700 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
