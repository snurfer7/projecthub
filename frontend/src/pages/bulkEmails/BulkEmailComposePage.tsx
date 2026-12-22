import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { usePermissions } from '../../hooks/usePermissions';
import {
  BulkEmailCampaign,
  BulkEmailTemplate,
  Contact,
} from '../../types';
import { formatCompanyName } from '../../utils/format';
import ContactSelectModal from './ContactSelectModal';
import {
  applyBulkEmailPlaceholders,
  BULK_EMAIL_PLACEHOLDERS,
  insertAtCursor,
  primaryEmail,
  primaryLocationName,
} from './placeholders';

const MAX_RECIPIENTS = 1000;

export default function BulkEmailComposePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { canInput } = usePermissions(user?.permissions);
  const [templates, setTemplates] = useState<BulkEmailTemplate[]>([]);
  const [templateId, setTemplateId] = useState<string>('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [recipients, setRecipients] = useState<Contact[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [insertTarget, setInsertTarget] = useState<'subject' | 'body'>('body');

  useEffect(() => {
    api
      .get<BulkEmailTemplate[]>('/bulk-emails/templates')
      .then((res) => setTemplates(res.data))
      .catch(() => setTemplates([]));
  }, []);

  const onTemplateChange = (value: string) => {
    setTemplateId(value);
    if (!value) return;
    const tpl = templates.find((t) => String(t.id) === value);
    if (tpl) {
      setSubject(tpl.subject);
      setBody(tpl.body);
    }
  };

  const insertPlaceholder = (token: string) => {
    if (insertTarget === 'subject') {
      const el = subjectRef.current;
      const start = el?.selectionStart ?? subject.length;
      const end = el?.selectionEnd ?? subject.length;
      const { next, caret } = insertAtCursor(subject, token, start, end);
      setSubject(next);
      requestAnimationFrame(() => {
        el?.focus();
        el?.setSelectionRange(caret, caret);
      });
    } else {
      const el = bodyRef.current;
      const start = el?.selectionStart ?? body.length;
      const end = el?.selectionEnd ?? body.length;
      const { next, caret } = insertAtCursor(body, token, start, end);
      setBody(next);
      requestAnimationFrame(() => {
        el?.focus();
        el?.setSelectionRange(caret, caret);
      });
    }
  };

  const previewVars = useMemo(() => {
    const first = recipients[0];
    if (!first) {
      return { companyName: '（企業名）', locationName: '（拠点）', contactName: '（連絡先名）' };
    }
    return {
      companyName: first.company ? formatCompanyName(first.company) : '（企業名）',
      locationName: primaryLocationName(first) || '（拠点）',
      contactName: `${first.lastName}${first.firstName}`,
    };
  }, [recipients]);

  const previewSubject = applyBulkEmailPlaceholders(subject, previewVars);
  const previewBody = applyBulkEmailPlaceholders(body, previewVars);

  const removeRecipient = (id: number) => {
    setRecipients((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canInput('bulk-emails')) return;
    setError('');
    if (!subject.trim()) {
      setError('件名は必須です');
      return;
    }
    if (recipients.length === 0) {
      setError('連絡先を1件以上選択してください');
      return;
    }
    if (recipients.length > MAX_RECIPIENTS) {
      setError(`一度に送信できる連絡先は最大 ${MAX_RECIPIENTS} 件です`);
      return;
    }
    setSending(true);
    try {
      const res = await api.post<BulkEmailCampaign>('/bulk-emails', {
        subject: subject.trim(),
        body,
        contactIds: recipients.map((c) => c.id),
        ...(templateId ? { templateId: Number(templateId) } : {}),
      });
      navigate(`/bulk-emails/${res.data.id}`);
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          '送信に失敗しました',
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <div className="mb-4">
        <Link to="/bulk-emails" className="text-sky-600 text-sm hover:underline">
          ← 配信履歴へ
        </Link>
      </div>

      <h1 className="text-2xl font-bold text-slate-800 mb-6">新規送信</h1>

      <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-md px-3 py-2">
            {error}
          </p>
        )}

        <div className="bg-white rounded-lg shadow p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              テンプレート
            </label>
            <select
              value={templateId}
              onChange={(e) => onTemplateChange(e.target.value)}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="">（選択なし）</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">
              選択すると件名・本文に反映されます（その後編集可能）
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">件名</label>
            <input
              ref={subjectRef}
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              onFocus={() => setInsertTarget('subject')}
              required
              disabled={!canInput('bulk-emails')}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">本文</label>
            <textarea
              ref={bodyRef}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onFocus={() => setInsertTarget('body')}
              rows={12}
              disabled={!canInput('bulk-emails')}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-gray-500">差込:</span>
            {BULK_EMAIL_PLACEHOLDERS.map((p) => (
              <button
                key={p.token}
                type="button"
                disabled={!canInput('bulk-emails')}
                onClick={() => insertPlaceholder(p.token)}
                className="text-xs px-2 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-40"
              >
                {p.label} {p.token}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-lg shadow p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-700">
              宛先（{recipients.length} 件）
            </h2>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="border border-gray-300 px-3 py-1.5 rounded-md text-sm hover:bg-gray-50"
            >
              連絡先を選択
            </button>
          </div>
          {recipients.length === 0 ? (
            <p className="text-sm text-gray-500">連絡先が選択されていません</p>
          ) : (
            <ul className="divide-y divide-gray-100 border rounded-md max-h-60 overflow-y-auto">
              {recipients.map((c) => {
                const email = primaryEmail(c);
                const locationName = primaryLocationName(c);
                return (
                  <li
                    key={c.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                  >
                    <div>
                      <span className="font-medium text-slate-800">
                        {formatCompanyName(c.company) || c.company?.name}
                      </span>
                      {locationName && (
                        <span className="text-gray-500 ml-2">{locationName}</span>
                      )}
                      <span className="text-gray-500 ml-2">
                        {c.lastName} {c.firstName}
                      </span>
                      <span className="text-gray-400 ml-2">
                        {email || 'メール未設定'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRecipient(c.id)}
                      className="p-1 text-gray-400 hover:text-red-600"
                      title="解除"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {recipients.length > MAX_RECIPIENTS && (
            <p className="text-sm text-red-600">
              最大 {MAX_RECIPIENTS} 件までです（現在 {recipients.length} 件）
            </p>
          )}
        </div>

        <div className="bg-white rounded-lg shadow p-6 space-y-2">
          <h2 className="text-sm font-semibold text-gray-700">
            プレビュー
            {recipients[0]
              ? `（先頭宛先: ${recipients[0].lastName}${recipients[0].firstName}）`
              : '（差込例）'}
          </h2>
          <p className="text-sm font-medium text-slate-800 border-b pb-2">
            {previewSubject || '（件名なし）'}
          </p>
          <pre className="whitespace-pre-wrap text-sm text-slate-700 font-sans bg-gray-50 rounded p-3 border border-gray-100 min-h-[6rem]">
            {previewBody || '（本文なし）'}
          </pre>
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={sending || !canInput('bulk-emails')}
            className="bg-sky-600 text-white px-5 py-2.5 rounded-md hover:bg-sky-700 text-sm disabled:opacity-50"
          >
            {sending ? '受付中…' : '送信する'}
          </button>
          <Link
            to="/bulk-emails"
            className="border border-gray-300 px-4 py-2.5 rounded-md text-sm hover:bg-gray-50"
          >
            キャンセル
          </Link>
        </div>
      </form>

      <ContactSelectModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        selected={recipients}
        onConfirm={(contacts) => {
          setRecipients(contacts);
          setModalOpen(false);
        }}
      />
    </div>
  );
}
