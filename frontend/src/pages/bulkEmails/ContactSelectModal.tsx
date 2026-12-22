import { useCallback, useEffect, useState } from 'react';
import Modal from '../../components/Modal';
import api from '../../api/client';
import { Contact, PaginatedContactsResponse } from '../../types';
import { formatCompanyName } from '../../utils/format';
import { primaryEmail, primaryLocationName } from './placeholders';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  selected: Contact[];
  onConfirm: (contacts: Contact[]) => void;
}

export default function ContactSelectModal({ isOpen, onClose, selected, onConfirm }: Props) {
  const [searchQuery, setSearchQuery] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [items, setItems] = useState<Contact[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<Map<number, Contact>>(new Map());
  const [showWithoutEmail, setShowWithoutEmail] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const map = new Map<number, Contact>();
    selected.forEach((c) => map.set(c.id, c));
    setDraft(map);
    setSearchQuery('');
    setQ('');
    setPage(1);
    setShowWithoutEmail(false);
  }, [isOpen, selected]);

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => {
      setPage(1);
      setQ(searchQuery.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery, isOpen]);

  const load = useCallback(() => {
    if (!isOpen) return;
    setLoading(true);
    api
      .get<PaginatedContactsResponse>('/crm/contacts', {
        params: {
          page,
          pageSize,
          ...(q ? { q } : {}),
          ...(!showWithoutEmail ? { hasEmail: true } : {}),
        },
      })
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
  }, [isOpen, page, pageSize, q, showWithoutEmail]);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = (contact: Contact) => {
    if (!primaryEmail(contact) && !draft.has(contact.id)) return;
    setDraft((prev) => {
      const next = new Map(prev);
      if (next.has(contact.id)) next.delete(contact.id);
      else next.set(contact.id, contact);
      return next;
    });
  };

  const footer = (
    <div className="flex items-center justify-between w-full gap-3">
      <span className="text-sm text-gray-600">{draft.size} 件選択中</span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onClose}
          className="border border-gray-300 px-4 py-2 rounded-md text-sm hover:bg-gray-50"
        >
          キャンセル
        </button>
        <button
          type="button"
          onClick={() => onConfirm([...draft.values()].filter((c) => primaryEmail(c)))}
          className="bg-sky-600 text-white px-4 py-2 rounded-md text-sm hover:bg-sky-700"
        >
          選択を確定
        </button>
      </div>
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="連絡先を選択" size="xl" footer={footer}>
      <div className="space-y-3">
        <input
          type="text"
          placeholder="氏名・企業名・メールなどで検索..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <p className="text-xs text-gray-500">
          {total === 0
            ? '0 件'
            : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} / 全 ${total} 件`}
        </p>
        <div className="border rounded-md overflow-hidden max-h-[50vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b sticky top-0">
              <tr>
                <th className="w-10 px-3 py-2" />
                <th className="text-left px-3 py-2 font-medium text-gray-600">企業</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600">拠点</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600">氏名</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600">メール</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-gray-500">
                    読み込み中...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-gray-500">
                    連絡先がありません
                  </td>
                </tr>
              ) : (
                items.map((c) => {
                  const email = primaryEmail(c);
                  const selectable = Boolean(email);
                  const locationName = primaryLocationName(c);
                  const checked = draft.has(c.id);
                  return (
                    <tr
                      key={c.id}
                      className={
                        selectable
                          ? 'hover:bg-gray-50 cursor-pointer'
                          : 'bg-gray-50 text-gray-400 cursor-default'
                      }
                      onClick={() => {
                        if (selectable) toggle(c);
                      }}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!selectable}
                          onChange={() => toggle(c)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={
                            selectable
                              ? `${c.lastName} ${c.firstName} を選択`
                              : `${c.lastName} ${c.firstName} はメール未設定のため選択できません`
                          }
                        />
                      </td>
                      <td className="px-3 py-2 text-gray-600">
                        {formatCompanyName(c.company) || c.company?.name || '-'}
                      </td>
                      <td className="px-3 py-2 text-gray-600">
                        {locationName || '-'}
                      </td>
                      <td className="px-3 py-2 text-slate-800">
                        {c.lastName} {c.firstName}
                      </td>
                      <td className="px-3 py-2 text-gray-600">
                        {email || (
                          <span className="text-amber-600 text-xs">メール未設定</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={showWithoutEmail}
              onChange={(e) => {
                setShowWithoutEmail(e.target.checked);
                setPage(1);
              }}
              className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
            />
            メール未設定を表示
          </label>
          {totalPages > 1 && (
            <div className="flex items-center gap-2">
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
      </div>
    </Modal>
  );
}
