import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { User } from '../types';
import api from '../api/client';
import TextInput from '../components/TextInput';
import { usePermissions } from '../hooks/usePermissions';
import NotificationSettingsPanel from '../components/NotificationSettingsPanel';
import {
  isProjectsLanding,
  PROJECT_VIEW_OPTIONS,
  resolveLandingForMenus,
  type ProjectLandingPage,
} from '../utils/landingPage';

interface Props {
  user: User;
  refreshUser: () => Promise<User>;
}

const LANDING_OPTIONS: Array<{
  value: string;
  label: string;
  requiresMenu?: 'projects' | 'company';
}> = [
  { value: 'home', label: 'ホーム' },
  { value: 'projects', label: 'プロジェクト', requiresMenu: 'projects' },
  { value: 'companies', label: '企業', requiresMenu: 'company' },
];

export default function SettingsPage({ user, refreshUser }: Props) {
  const { canInput } = usePermissions(user.permissions);
  const [searchParams, setSearchParams] = useSearchParams();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [navSettingMessage, setNavSettingMessage] = useState('');
  const [navSettingError, setNavSettingError] = useState('');
  const [loading, setLoading] = useState(false);

  const [landingPage, setLandingPage] = useState(() =>
    resolveLandingForMenus(user.landingPage, user.showProjectsMenu, user.showCompanyMenu)
  );

  const [showProjectsMenu, setShowProjectsMenu] = useState(user.showProjectsMenu);
  const [showCompanyMenu, setShowCompanyMenu] = useState(user.showCompanyMenu);

  const [authMethod, setAuthMethod] = useState<'password' | 'sso'>(user.authMethod === 'sso' ? 'sso' : 'password');
  const [authMethodPassword, setAuthMethodPassword] = useState('');
  const [authMethodMessage, setAuthMethodMessage] = useState('');
  const [authMethodError, setAuthMethodError] = useState('');
  const [microsoftMessage, setMicrosoftMessage] = useState('');
  const [microsoftError, setMicrosoftError] = useState('');
  const [ssoConfigured, setSsoConfigured] = useState(false);

  const canEditAuthMethod = canInput('settings.fields.authMethod');
  const canEditMicrosoft = canInput('settings.fields.microsoftAccount');
  const isSso = (user.authMethod ?? 'password') === 'sso';
  const microsoftLinked = Boolean(user.microsoftLinked);

  useEffect(() => {
    setShowProjectsMenu(user.showProjectsMenu);
    setShowCompanyMenu(user.showCompanyMenu);
    setLandingPage(
      resolveLandingForMenus(user.landingPage, user.showProjectsMenu, user.showCompanyMenu)
    );
    setAuthMethod(user.authMethod === 'sso' ? 'sso' : 'password');
  }, [user]);

  const isLandingOptionEnabled = (requiresMenu?: 'projects' | 'company') => {
    if (requiresMenu === 'projects') return showProjectsMenu;
    if (requiresMenu === 'company') return showCompanyMenu;
    return true;
  };

  const projectsLandingSelected = isProjectsLanding(landingPage);
  const projectViewValue: ProjectLandingPage = projectsLandingSelected
    ? (landingPage as ProjectLandingPage)
    : 'projects';

  const handleShowProjectsMenuChange = (checked: boolean) => {
    setShowProjectsMenu(checked);
    if (!checked && isProjectsLanding(landingPage)) {
      setLandingPage('home');
    }
  };

  const handleShowCompanyMenuChange = (checked: boolean) => {
    setShowCompanyMenu(checked);
    if (!checked && landingPage === 'companies') {
      setLandingPage('home');
    }
  };

  const handleSelectLandingOption = (value: string) => {
    if (value === 'projects') {
      setLandingPage(projectsLandingSelected ? landingPage : 'projects');
      return;
    }
    setLandingPage(value);
  };

  useEffect(() => {
    fetch('/api/auth/microsoft/status')
      .then((res) => res.json())
      .then((data) => setSsoConfigured(Boolean(data?.enabled)))
      .catch(() => setSsoConfigured(false));
  }, []);

  useEffect(() => {
    const linked = searchParams.get('microsoftLinked');
    const linkError = searchParams.get('microsoftLinkError');
    if (linked === '1') {
      setMicrosoftMessage('Microsoft アカウントを連携しました');
      setMicrosoftError('');
      refreshUser().catch(() => {});
      setSearchParams({}, { replace: true });
    } else if (linkError) {
      setMicrosoftError(linkError);
      setMicrosoftMessage('');
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, refreshUser]);

  const handleUpdateNavSettings = async () => {
    setNavSettingMessage('');
    setNavSettingError('');
    const nextLanding = resolveLandingForMenus(landingPage, showProjectsMenu, showCompanyMenu);
    try {
      setLoading(true);
      await api.put('/auth/menu-settings', {
        showProjectsMenu,
        showCompanyMenu,
      });
      await api.put('/auth/landing-page', { landingPage: nextLanding });
      await refreshUser();
      setLandingPage(nextLanding);
      setNavSettingMessage('ヘッダーメニュー・遷移先の設定を更新しました。');
    } catch (err: any) {
      setNavSettingError(err.response?.data?.error || '設定の更新に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');

    if (newPassword !== confirmPassword) {
      setError('新しいパスワードが一致しません');
      return;
    }
    if (newPassword.length < 6) {
      setError('新しいパスワードは6文字以上で入力してください');
      return;
    }

    setLoading(true);
    try {
      await api.put('/auth/password', { currentPassword, newPassword });
      setMessage('パスワードを変更しました');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setError(err.response?.data?.error || 'パスワードの変更に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAuthMethod = async () => {
    setAuthMethodMessage('');
    setAuthMethodError('');
    setLoading(true);
    try {
      const body: { authMethod: 'password' | 'sso'; newPassword?: string } = { authMethod };
      if (authMethod === 'password') {
        body.newPassword = authMethodPassword;
      }
      await api.put('/auth/auth-method', body);
      await refreshUser();
      setAuthMethodPassword('');
      setAuthMethodMessage(
        authMethod === 'sso'
          ? '認証方式を Microsoft SSO に変更しました'
          : '認証方式をパスワードに変更しました'
      );
    } catch (err: any) {
      setAuthMethodError(err.response?.data?.error || '認証方式の更新に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const handleLinkMicrosoft = async () => {
    setMicrosoftMessage('');
    setMicrosoftError('');
    setLoading(true);
    try {
      const res = await api.get<{ authorizationUrl: string }>('/auth/microsoft/link/start');
      window.location.href = res.data.authorizationUrl;
    } catch (err: any) {
      setMicrosoftError(err.response?.data?.error || 'Microsoft 連携の開始に失敗しました');
      setLoading(false);
    }
  };

  const handleUnlinkMicrosoft = async () => {
    setMicrosoftMessage('');
    setMicrosoftError('');
    setLoading(true);
    try {
      await api.post('/auth/microsoft/unlink');
      await refreshUser();
      setMicrosoftMessage('Microsoft アカウントの連携を解除しました');
    } catch (err: any) {
      setMicrosoftError(err.response?.data?.error || '連携解除に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-full">
      <h1 className="text-2xl font-bold mb-6">設定</h1>

      <div className="bg-white rounded shadow p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">アカウント情報</h2>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-gray-500">名前</dt>
          <dd>{user.lastName} {user.firstName}</dd>
          <dt className="text-gray-500">メールアドレス</dt>
          <dd>{user.email}</dd>
          <dt className="text-gray-500">ロール</dt>
          <dd>{user.role}</dd>
          <dt className="text-gray-500">認証方式</dt>
          <dd>{isSso ? 'Microsoft SSO' : 'パスワード'}</dd>
        </dl>
      </div>

      {ssoConfigured && (
        <div className="bg-white rounded shadow p-6 mb-6">
          <h2 className="text-lg font-semibold mb-4">Microsoft アカウント連携</h2>
          {microsoftMessage && <div className="mb-4 p-3 bg-green-50 text-green-700 rounded text-sm">{microsoftMessage}</div>}
          {microsoftError && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{microsoftError}</div>}
          <p className="text-sm text-gray-600 mb-4">
            連携状態: {microsoftLinked ? '連携済み' : '未連携'}
          </p>
          <p className="text-sm text-gray-500 mb-4">
            ProjectHub のメールと Microsoft のメールが一致しない場合も、ここで明示連携できます。SSO ログインには連携（またはメール一致）と認証方式「Microsoft SSO」が必要です。
          </p>
          <div className="flex flex-wrap gap-2">
            {!microsoftLinked ? (
              <button
                type="button"
                onClick={handleLinkMicrosoft}
                disabled={loading || !canEditMicrosoft}
                className="bg-sky-600 text-white px-4 py-2 rounded text-sm hover:bg-sky-700 disabled:opacity-50"
              >
                Microsoft アカウントを連携
              </button>
            ) : (
              <button
                type="button"
                onClick={handleUnlinkMicrosoft}
                disabled={loading || !canEditMicrosoft || isSso}
                className="bg-white border border-gray-300 text-slate-700 px-4 py-2 rounded text-sm hover:bg-gray-50 disabled:opacity-50"
              >
                連携を解除
              </button>
            )}
          </div>
          {isSso && microsoftLinked && (
            <p className="mt-3 text-xs text-gray-500">SSO 利用中は連携を解除できません。先に認証方式をパスワードに戻してください。</p>
          )}
        </div>
      )}

      {ssoConfigured && (
        <div className="bg-white rounded shadow p-6 mb-6">
          <h2 className="text-lg font-semibold mb-4">認証方式</h2>
          {authMethodMessage && <div className="mb-4 p-3 bg-green-50 text-green-700 rounded text-sm">{authMethodMessage}</div>}
          {authMethodError && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{authMethodError}</div>}
          <div className="space-y-4">
            <label className={`flex items-center gap-2 text-sm ${!canEditAuthMethod ? 'opacity-50' : ''}`}>
              <input
                type="radio"
                name="authMethod"
                checked={authMethod === 'password'}
                onChange={() => setAuthMethod('password')}
                disabled={!canEditAuthMethod}
              />
              パスワードのみ
            </label>
            <label className={`flex items-center gap-2 text-sm ${!canEditAuthMethod ? 'opacity-50' : ''}`}>
              <input
                type="radio"
                name="authMethod"
                checked={authMethod === 'sso'}
                onChange={() => setAuthMethod('sso')}
                disabled={!canEditAuthMethod || !microsoftLinked}
              />
              Microsoft SSO のみ
            </label>
            {!microsoftLinked && (
              <p className="text-xs text-gray-500">SSO に切り替えるには、先に Microsoft アカウントを連携してください。</p>
            )}
            {authMethod === 'password' && user.authMethod === 'sso' && (
              <TextInput
                label="新しいパスワード（パスワード認証に戻す場合）"
                type="password"
                value={authMethodPassword}
                onChange={(e) => setAuthMethodPassword(e.target.value)}
                disabled={!canEditAuthMethod}
                required
              />
            )}
            <button
              type="button"
              onClick={handleSaveAuthMethod}
              disabled={
                loading ||
                !canEditAuthMethod ||
                authMethod === (user.authMethod ?? 'password') ||
                (authMethod === 'password' && user.authMethod === 'sso' && authMethodPassword.length < 6) ||
                (authMethod === 'sso' && !microsoftLinked)
              }
              className="bg-sky-600 text-white px-4 py-2 rounded text-sm hover:bg-sky-700 disabled:opacity-50"
            >
              {loading ? '更新中...' : '認証方式を保存'}
            </button>
          </div>
        </div>
      )}

      {!isSso && (
        <div className="bg-white rounded shadow p-6">
          <h2 className="text-lg font-semibold mb-4">パスワード変更</h2>
          {message && <div className="mb-4 p-3 bg-green-50 text-green-700 rounded text-sm">{message}</div>}
          {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}
          <form onSubmit={handleSubmit} className="space-y-4">
            <TextInput
              label="現在のパスワード"
              type="password"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              required
            />
            <TextInput
              label="新しいパスワード"
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              required
            />
            <TextInput
              label="新しいパスワード（確認）"
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              required
            />
            <button
              type="submit"
              disabled={loading}
              className="bg-sky-600 text-white px-4 py-2 rounded text-sm hover:bg-sky-700 disabled:opacity-50"
            >
              {loading ? '変更中...' : 'パスワードを変更'}
            </button>
          </form>
        </div>
      )}

      <div className="bg-white rounded shadow p-6 mt-6">
        <h2 className="text-lg font-semibold mb-4">ヘッダーメニュー・遷移先の設定</h2>
        {navSettingMessage && <div className="mb-4 p-3 bg-green-50 text-green-700 rounded text-sm">{navSettingMessage}</div>}
        {navSettingError && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{navSettingError}</div>}

        <div className="space-y-6">
          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">ヘッダーに表示するメニュー</p>
            <div className="grid grid-cols-2 gap-4">
              <label className="flex items-center cursor-pointer p-3 border rounded-md hover:bg-gray-50 transition-colors">
                <input
                  type="checkbox"
                  checked={showProjectsMenu}
                  onChange={(e) => handleShowProjectsMenuChange(e.target.checked)}
                  className="mr-3 rounded border-gray-300 text-sky-600 focus:ring-sky-500 w-4 h-4"
                />
                <span className="text-sm font-medium text-gray-700">プロジェクト</span>
              </label>
              <label className="flex items-center cursor-pointer p-3 border rounded-md hover:bg-gray-50 transition-colors">
                <input
                  type="checkbox"
                  checked={showCompanyMenu}
                  onChange={(e) => handleShowCompanyMenuChange(e.target.checked)}
                  className="mr-3 rounded border-gray-300 text-sky-600 focus:ring-sky-500 w-4 h-4"
                />
                <span className="text-sm font-medium text-gray-700">企業</span>
              </label>
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">ログイン後の遷移先</p>
            <ul className="border rounded-md divide-y" role="radiogroup" aria-label="ログイン後の遷移先">
              {LANDING_OPTIONS.map((opt) => {
                const enabled = isLandingOptionEnabled(opt.requiresMenu);
                const selected =
                  opt.value === 'projects' ? projectsLandingSelected : landingPage === opt.value;
                return (
                  <li key={opt.value}>
                    <label
                      className={`flex items-center gap-3 px-3 py-3 text-sm ${
                        enabled ? 'cursor-pointer hover:bg-gray-50' : 'cursor-not-allowed opacity-50'
                      } ${selected && enabled ? 'bg-sky-50' : ''}`}
                    >
                      <input
                        type="radio"
                        name="landingPage"
                        value={opt.value}
                        checked={selected}
                        disabled={!enabled}
                        onChange={() => handleSelectLandingOption(opt.value)}
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-medium text-gray-700">{opt.label}</span>
                      {!enabled && (
                        <span className="text-xs text-gray-400">ヘッダーメニュー非表示のため選択不可</span>
                      )}
                    </label>
                    {opt.value === 'projects' && projectsLandingSelected && enabled && (
                      <ul
                        className="border-t bg-gray-50 divide-y"
                        role="radiogroup"
                        aria-label="プロジェクトの表示"
                      >
                        {PROJECT_VIEW_OPTIONS.map((viewOpt) => {
                          const viewSelected = projectViewValue === viewOpt.value;
                          return (
                            <li key={viewOpt.value}>
                              <label
                                className={`flex items-center gap-3 pl-10 pr-3 py-2.5 text-sm cursor-pointer hover:bg-gray-100 ${
                                  viewSelected ? 'bg-sky-50' : ''
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="landingProjectView"
                                  value={viewOpt.value}
                                  checked={viewSelected}
                                  onChange={() => setLandingPage(viewOpt.value)}
                                  className="text-sky-600 focus:ring-sky-500"
                                />
                                <span className="text-gray-700">{viewOpt.label}</span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <button
            type="button"
            onClick={handleUpdateNavSettings}
            disabled={loading}
            className="bg-sky-600 text-white px-4 py-2 rounded text-sm hover:bg-sky-700 disabled:opacity-50"
          >
            {loading ? '更新中...' : '設定を保存'}
          </button>
        </div>
      </div>

      <NotificationSettingsPanel user={user} />
    </div>
  );
}
