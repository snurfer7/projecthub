import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';
import api from '../../api/client';
import ConfirmationModal from '../../components/ConfirmationModal';
import { useAuth } from '../../hooks/useAuth';
import { usePermissions } from '../../hooks/usePermissions';
import { BulkEmailTemplate } from '../../types';

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('ja-JP');
}

export default function BulkEmailTemplatesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { canInput } = usePermissions(user?.permissions);
  const [items, setItems] = useState<BulkEmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState<BulkEmailTemplate | null>(null);

  const load = () => {
    setLoading(true);
    api
      .get<BulkEmailTemplate[]>('/bulk-emails/templates')
      .then((res) => setItems(res.data))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleDelete = async (id: number) => {
    try {
      await api.delete(`/bulk-emails/templates/${id}`);
      setConfirmDelete(null);
      load();
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        '削除に失敗しました';
      alert(message);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-slate-800">メールテンプレート</h1>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/bulk-emails"
            className="border border-gray-300 text-slate-700 px-4 py-2 rounded-md hover:bg-gray-50 text-sm"
          >
            ← 配信履歴へ
          </Link>
          {canInput('bulk-emails.templates') && (
            <Link
              to="/bulk-emails/templates/new"
              className="bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 text-sm"
            >
              新規テンプレート
            </Link>
          )}
        </div>
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-gray-600">名前</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">件名</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">更新日時</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">作成者</th>
              <th className="text-right px-4 py-3 font-medium text-gray-600">アクション</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                  読み込み中...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                  テンプレートはありません
                </td>
              </tr>
            ) : (
              items.map((t) => (
                <tr key={t.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-slate-800">{t.name}</td>
                  <td className="px-4 py-3 text-gray-700">{t.subject}</td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                    {formatDateTime(t.updatedAt)}
                  </td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                    {t.createdBy
                      ? `${t.createdBy.lastName} ${t.createdBy.firstName}`
                      : '-'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canInput('bulk-emails.templates') && (
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/bulk-emails/templates/${t.id}`)}
                          className="p-1.5 text-gray-500 hover:text-sky-600"
                          title="編集"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(t)}
                          className="p-1.5 text-gray-500 hover:text-red-600"
                          title="削除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmationModal
        isOpen={!!confirmDelete}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && handleDelete(confirmDelete.id)}
        title="テンプレートの削除"
        message={
          confirmDelete
            ? `「${confirmDelete.name}」を削除しますか？配信履歴の参照は残ります。`
            : ''
        }
        confirmText="削除"
      />
    </div>
  );
}
