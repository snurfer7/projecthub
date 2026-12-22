import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { usePermissions } from '../../hooks/usePermissions';
import { BulkEmailCampaign, PaginatedBulkEmailCampaignsResponse } from '../../types';
import { campaignStatusClass, campaignStatusLabel } from './statusLabels';

const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('ja-JP');
}

export default function BulkEmailHistoryPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { canUse, canInput } = usePermissions(user?.permissions);
  const [items, setItems] = useState<BulkEmailCampaign[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<PaginatedBulkEmailCampaignsResponse>('/bulk-emails', { params: { page, pageSize } })
      .then((res) => {
        setItems(res.data.items);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages);
      })
      .catch(() => {
        setItems([]);
        setTotal(0);
        setTotalPages(1);
      })
      .finally(() => setLoading(false));
  }, [page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!items.some((c) => c.status === 'sending')) return;
    const t = setInterval(() => load(), 3000);
    return () => clearInterval(t);
  }, [items, load]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-slate-800">一斉メール配信</h1>
        <div className="flex flex-wrap gap-2">
          {canUse('bulk-emails.templates') && (
            <Link
              to="/bulk-emails/templates"
              className="border border-gray-300 text-slate-700 px-4 py-2 rounded-md hover:bg-gray-50 text-sm"
            >
              テンプレート編集
            </Link>
          )}
          {canInput('bulk-emails') && (
            <Link
              to="/bulk-emails/new"
              className="bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 text-sm"
            >
              新規送信
            </Link>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <label className="text-sm text-gray-600 flex items-center gap-2">
          表示件数
          <select
            value={pageSize}
            onChange={(e) => {
              setPage(1);
              setPageSize(Number(e.target.value));
            }}
            className="border border-gray-300 rounded-md px-2 py-1.5 text-sm"
          >
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <span className="text-sm text-gray-500">
          {total === 0
            ? '0 件'
            : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} / 全 ${total} 件`}
        </span>
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-gray-600">送信日時</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">件名</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">ステータス</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">宛先</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">送信者</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">テンプレート</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                  読み込み中...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                  配信履歴はありません
                </td>
              </tr>
            ) : (
              items.map((c) => {
                const counts = c.recipientCounts;
                return (
                  <tr
                    key={c.id}
                    className="hover:bg-gray-50 transition-colors cursor-pointer"
                    onClick={() => navigate(`/bulk-emails/${c.id}`)}
                  >
                    <td className="px-4 py-3 text-gray-700 whitespace-nowrap">
                      {formatDateTime(c.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{c.subject}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${campaignStatusClass(c.status)}`}
                      >
                        {campaignStatusLabel(c.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      {counts
                        ? `${counts.sent} 成功 / ${counts.failed} 失敗 / ${counts.skipped} スキップ${counts.pending > 0 ? ` / ${counts.pending} 待機` : ''}（計 ${counts.total}）`
                        : '-'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      {c.createdBy
                        ? `${c.createdBy.lastName} ${c.createdBy.firstName}`
                        : '-'}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{c.template?.name ?? '-'}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 mt-4">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 border rounded-md text-sm disabled:opacity-40"
          >
            前へ
          </button>
          <span className="text-sm text-gray-600">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-3 py-1.5 border rounded-md text-sm disabled:opacity-40"
          >
            次へ
          </button>
        </div>
      )}
    </div>
  );
}
