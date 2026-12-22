import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { usePermissions } from '../../hooks/usePermissions';
import { BulkEmailTemplate } from '../../types';
import { BULK_EMAIL_PLACEHOLDERS, insertAtCursor } from './placeholders';

export default function BulkEmailTemplateFormPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { user } = useAuth();
  const { canInput } = usePermissions(user?.permissions);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [insertTarget, setInsertTarget] = useState<'subject' | 'body'>('body');

  useEffect(() => {
    if (isNew) return;
    setLoading(true);
    api
      .get<BulkEmailTemplate>(`/bulk-emails/templates/${id}`)
      .then((res) => {
        setName(res.data.name);
        setSubject(res.data.subject);
        setBody(res.data.body);
      })
      .catch((err) => {
        setError(err.response?.data?.error || 'テンプレートの取得に失敗しました');
      })
      .finally(() => setLoading(false));
  }, [id, isNew]);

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canInput('bulk-emails.templates')) return;
    setError('');
    setSaving(true);
    try {
      const payload = { name: name.trim(), subject: subject.trim(), body };
      if (isNew) {
        await api.post('/bulk-emails/templates', payload);
      } else {
        await api.put(`/bulk-emails/templates/${id}`, payload);
      }
      navigate('/bulk-emails/templates');
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          '保存に失敗しました',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="text-gray-500">読み込み中...</div>;
  }

  return (
    <div>
      <div className="mb-4">
        <Link to="/bulk-emails/templates" className="text-sky-600 text-sm hover:underline">
          ← テンプレート一覧へ
        </Link>
      </div>

      <h1 className="text-2xl font-bold text-slate-800 mb-6">
        {isNew ? 'テンプレート作成' : 'テンプレート編集'}
      </h1>

      <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow p-6 max-w-3xl space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">名前</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            disabled={!canInput('bulk-emails.templates')}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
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
            disabled={!canInput('bulk-emails.templates')}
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
            disabled={!canInput('bulk-emails.templates')}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500">差込:</span>
          {BULK_EMAIL_PLACEHOLDERS.map((p) => (
            <button
              key={p.token}
              type="button"
              disabled={!canInput('bulk-emails.templates')}
              onClick={() => insertPlaceholder(p.token)}
              className="text-xs px-2 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-40"
              title={`${p.label}を挿入（フォーカス中の件名または本文）`}
            >
              {p.label} {p.token}
            </button>
          ))}
        </div>

        <div className="flex gap-2 pt-2">
          <button
            type="submit"
            disabled={saving || !canInput('bulk-emails.templates')}
            className="bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 text-sm disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存'}
          </button>
          <Link
            to="/bulk-emails/templates"
            className="border border-gray-300 px-4 py-2 rounded-md text-sm hover:bg-gray-50"
          >
            キャンセル
          </Link>
        </div>
      </form>
    </div>
  );
}
