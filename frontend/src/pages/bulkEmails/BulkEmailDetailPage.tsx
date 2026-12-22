import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/client';
import { BulkEmailCampaign } from '../../types';
import {
  campaignStatusClass,
  campaignStatusLabel,
  recipientStatusClass,
  recipientStatusLabel,
} from './statusLabels';

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('ja-JP');
}

export default function BulkEmailDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [campaign, setCampaign] = useState<BulkEmailCampaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = (initial: boolean) => {
      if (initial) setLoading(true);
      api
        .get<BulkEmailCampaign>(`/bulk-emails/${id}`)
        .then((res) => {
          if (cancelled) return;
          setCampaign(res.data);
          setError('');
          if (res.data.status === 'sending') {
            timer = setTimeout(() => load(false), 2000);
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err.response?.data?.error || '配信詳細の取得に失敗しました');
          if (initial) setCampaign(null);
        })
        .finally(() => {
          if (!cancelled && initial) setLoading(false);
        });
    };

    load(true);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [id]);

  if (loading) {
    return <div className="text-gray-500">読み込み中...</div>;
  }
  if (error || !campaign) {
    return (
      <div>
        <Link to="/bulk-emails" className="text-sky-600 text-sm hover:underline">
          ← 配信履歴へ
        </Link>
        <p className="mt-4 text-red-600">{error || '配信が見つかりません'}</p>
      </div>
    );
  }

  const counts = campaign.recipientCounts;

  return (
    <div>
      <div className="mb-4">
        <Link to="/bulk-emails" className="text-sky-600 text-sm hover:underline">
          ← 配信履歴へ
        </Link>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 mb-2">{campaign.subject}</h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
            <span
              className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${campaignStatusClass(campaign.status)}`}
            >
              {campaignStatusLabel(campaign.status)}
            </span>
            <span>送信: {formatDateTime(campaign.createdAt)}</span>
            {campaign.createdBy && (
              <span>
                送信者: {campaign.createdBy.lastName} {campaign.createdBy.firstName}
              </span>
            )}
            {campaign.template && <span>テンプレート: {campaign.template.name}</span>}
          </div>
        </div>
      </div>

      {counts && (
        <p className="text-sm text-gray-600 mb-4">
          宛先 {counts.total} 件（成功 {counts.sent} / 失敗 {counts.failed} / スキップ{' '}
          {counts.skipped}
          {counts.pending > 0 ? ` / 待機 ${counts.pending}` : ''}）
        </p>
      )}

      <div className="bg-white rounded-lg shadow p-4 mb-6">
        <h2 className="text-sm font-semibold text-gray-700 mb-2">本文（差込前）</h2>
        <pre className="whitespace-pre-wrap text-sm text-slate-800 font-sans bg-gray-50 rounded p-3 border border-gray-100">
          {campaign.body || '（空）'}
        </pre>
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-gray-600">企業名</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">拠点</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">連絡先名</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">メール</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">ステータス</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">送信日時</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">エラー</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {(campaign.recipients ?? []).length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-500">
                  宛先がありません
                </td>
              </tr>
            ) : (
              (campaign.recipients ?? []).map((r) => (
                <tr key={r.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-slate-800">{r.companyName || '-'}</td>
                  <td className="px-4 py-3 text-slate-800">{r.locationName || '-'}</td>
                  <td className="px-4 py-3 text-slate-800">{r.contactName || '-'}</td>
                  <td className="px-4 py-3 text-gray-600">{r.email || '-'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${recipientStatusClass(r.status)}`}
                    >
                      {recipientStatusLabel(r.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                    {formatDateTime(r.sentAt)}
                  </td>
                  <td className="px-4 py-3 text-red-600 text-xs max-w-xs break-words">
                    {r.errorMessage || '-'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
