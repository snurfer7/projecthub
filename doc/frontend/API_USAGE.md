# Frontend API 利用仕様

## クライアント

- **ファイル**: `frontend/src/api/client.ts`
- **実体**: axios インスタンス。`baseURL: '/api'`（Vite の proxy でバックエンドへ転送する想定）。
- **認証**: リクエストインターセプターで `localStorage.getItem('token')` を取得し、`Authorization: Bearer <token>` を付与。
- **401 処理**: レスポンスインターセプターで 401 の場合（トークン未付与・無効・期限切れを含む）、`localStorage` から token/user を削除し、`window.location.href = '/login'` でログイン画面へ遷移。ただし `auth/login` および `auth/microsoft/exchange` の 401 は画面側でエラー表示するためリダイレクトしない。権限不足の 403 ではリダイレクトしない。
- **Microsoft SSO**: ログインは `/api/auth/microsoft/start` へ遷移 → コールバック後 `/login?ssoCode=` → `POST /auth/microsoft/exchange`。設定からの連携は `GET /auth/microsoft/link/start` の `authorizationUrl` へ遷移。認証方式は `PUT /auth/auth-method`。

## 権限チェック

- **フック**: `frontend/src/hooks/usePermissions.ts` — `canUse(code)`, `canInput(code)` を提供。`useAuth` が `/auth/me` の `permissions` を保持。
- **トークン差し替え**: `useAuth` は `/auth/me` の応答に `token` があれば `localStorage` のトークンを差し替える（`role` / `isAdmin` の変更を反映するため）。`token` は `user` オブジェクトには保存しない。
- **コンポーネント**: `PermissionGate` — 子要素の表示/非表示・readOnly 切替。
- **権限設定管理**: `GET admin/permissions/resources`, `GET/POST/PUT/DELETE admin/permission-sets`（Body に `groupIds`, `permissions`）。

- **権限チェック**: `usePermissions` の `canUse` / `canInput`。新画面・新ボタン・新フィールド追加時は [doc/README.md](../README.md) の権限チェックリストに従い、同一変更で反映する。

## 利用方針

- 各ページ・コンポーネントで `import api from '@/api/client'`（または相対パス）し、`api.get()`, `api.post()`, `api.put()`, `api.patch()`, `api.delete()` でエンドポイントを呼ぶ。
- レスポンス型は `frontend/src/types/index.ts` の型と一致させる。必要に応じて `include` パラメータや API 仕様に合わせて部分型を定義してよい。
- エラー時は `error.response?.data?.error` でメッセージを取得し、UI に表示する。
- **プロジェクトメンバー可視性**: `GET projects` / `gantt/all` / `issues` / `time-entries` / `time-tree` 等は、個別メンバーまたは割当グループのカバレッジ（子孫所属含む）で見えるプロジェクトのみ返す（`isAdmin` は全件）。詳細で非メンバーは 403。`GET projects/:id` の `members` は個別割当、`groups` は `roleIds` と実効メンバー（展開済み）。グループへの後からの所属は再割当なしで一覧に出る。個別／グループとも 0 件になる解除時は API が操作ユーザーを個別メンバーとして自動追加する。
- **プロジェクトロール権限**: `GET projects/:id` の `myPermissions` でプロジェクト詳細機能・項目を制御。グループの PermissionSet はトップレベル `projects` のみ。管理 > ロールでプロジェクト権限マトリクスを編集。システム管理者は `projects.members` のみ RolePermission をバイパス（メンバー選択 UI が常に利用可能）。一覧系 API（`GET projects` / `gantt/all` / `issues` / `time-entries` / `time-tree`）もシステム管理者はロール権限で絞り込まれない。
- **チケットステータス／ワークフロー**: `GET issues/meta/options?projectId=` の `workflow`（`assignableStatusIds` / `allowedTransitions`）で作成・編集の選択肢とカンバン移動を制限。API の POST/PUT でも検証する。プロジェクト詳細の**チケット**／**ガント**では、ステータス／優先度ラベルクリックのポップアップ（条件検索の演算子変更と同型）から `PUT /issues/:id`（`statusId` / `priorityId`）で更新する。カンバンでは優先度も同様のポップアップで更新できる。プロジェクト一覧の**時間**タブもチケット行のステータス／進捗率を同型ポップアップから `statusId` / `doneRatio` で更新する（権限 `projects.issues` + 各 field。ワークフロー制限・子チケットロックは時間タブと同様）。カンバンは DnD で同 PUT を行う。時間タブは `GET /time-tree` の `workflowByProjectId` を用い、成功時はローカル更新し全件再取得しない。終了フラグ（`isClosed`）のステータスへ変更する場合は確認後、`endDate` を当日（既存終了時刻または `GET /settings/calendar` の `endTime`）に含めて PUT する（`projects.issues.fields.endDateTime` の input があるとき）。

## エンドポイントとの対応

- バックエンドの [API_SPEC.md](../backend/API_SPEC.md) を契約とする。パスは `client` の baseURL が `/api` のため、`api.get('auth/me')` は `GET /api/auth/me` に相当。
- プロジェクト一覧の企業フィルタは `api.get('projects/company-options')` で `{ id, name }[]` を取得する。権限は `projects` use のみで、`companies` の use は不要。登録・編集モーダルの企業・拠点・担当者は従来どおり `api.get('companies')`（`companies` use。拠点・連絡先を含む全件配列）。
- 企業一覧ページは `api.get('companies', { params: { page, pageSize, q, isSales, isPurchase } })` でページング応答（`items`, `total`, …）を取得する。`isSales` / `isPurchase` はフィルタ ON のとき `true` を付ける。ドロップダウン用など全件が必要な箇所は `page` なしで配列を取得する。登録・更新 Body に `isSales` / `isPurchase`（boolean）を含める（field 権限 `companies.fields.transactionTypes`）。
- 連絡先一覧ページは `api.get('crm/contacts', { params: { page, pageSize, q } })` でページング応答を取得する。企業別の連絡先タブは `page` なしで `api.get('crm/contacts', { params: { companyId } })` を使用する（配列）。CSV 出力時は一覧と同じ `q` を付け、`pageSize=100` で一致する全ページを取得し、拠点の郵便番号・住所および所属企業の取引区分（`company.isSales` / `company.isPurchase`）を含む列を出力する。
- 企業統合は `api.post('companies/' + sourceId + '/merge', { targetCompanyId })` のように POST `/companies/:id/merge` を呼ぶ（成功時は統合先の企業詳細へ遷移する）。契約は `API_SPEC.md` の当該エンドポイントを参照。
- ファイルアップロードは `FormData` で `api.post('attachments/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } })` のように呼ぶ。
- 管理画面のメール設定は `GET/PUT admin/settings/email`、`POST admin/settings/email/test`（Body: `toEmail`。送信元はシステム通知用）を使用する。PUT には `emailFromOverride`（システム通知用）と `bulkEmailFromOverride`（一斉配信用）を含める。SMTP パスワードは PUT でのみ送り、GET では `smtpPasswordSet` のみ参照する。送信元の入力は field 権限 `admin.email-settings.fields.emailFrom` / `admin.email-settings.fields.bulkEmailFrom` の canInput。
- 管理画面の休日設定は `GET/PUT admin/settings/holidays`（Body/応答: `holidayWeekdays`, `holidays`, `workdays`）。国民の祝日データはフロントから `https://holidays-jp.github.io/api/v1/date.json` を直接取得し、モーダルで年選択後に既存 `holidays` へマージして PUT する。
- 個人の作業通知は `GET/PUT settings/notifications`（`channel`, `events`）。権限 `settings` use。`events` は機能権限がある種別のみ返る／保存する。設定画面では対応機能の canUse が無いグループ（例: 商談=`companies.deals` / `deals`）のチェックを出さない。
- 管理画面の通知設定は `GET/PUT admin/settings/notifications`（`defaultChannel`）、テストは `POST admin/settings/notifications/test`（Body: `channel`）。権限 `admin.notification-settings`。
- ガント等での営業時間・休日の参照は `GET settings/calendar`（認証のみ。時間設定＋休日設定をまとめて返す）。
- ガントデータ（`GET gantt/project/:id` / `GET gantt/all`）の各チケットには `actualHours`（時間記録の hours 合計）が含まれる。左ペイン列の実工数表示に利用する。
- カレンダーは `GET calendar?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` で表示期間に該当するチケットを取得する。`calendar` canUse が必要で、API はユーザーが参照できるプロジェクトのうち `projects.issues` use を満たすプロジェクトと、`tracker.useInCalendar=true` のチケットに限定する。開始日〜終了日が表示期間と重なるチケットを返し、開始・終了日が両方未設定の場合は期日が表示期間内のチケットを返す。休日の表示には `GET settings/calendar` の `holidayWeekdays` / `holidays` / `workdays` を利用し、個別出勤日、個別休日、曜日休日の優先関係に従って非営業日を強調する。画面は月／週／日表示に切り替え、登録 API は呼び出さない。
- **チケット／ガントの担当者絞り込み（サーバー側）**: プロジェクト詳細のチケット一覧（`IssueListPage`）はステータス・トラッカーの複数選択を `GET issues` の `statusIds` / `trackerIds` に渡す。プロジェクト一覧のガント・カンバンはトラッカー／ステータス／担当者条件を `GET issues` または `GET gantt/*` の Query に渡して取得する。時間タブは `GET /time-tree` に同趣旨の Query を渡す（記録期間・記録者変更時は `include=entries` で時間記録のみ再取得）。`assignedToIds` と `assignedToGroupIds` は **OR**（ユーザー担当一致または担当グループ一致）。「未割当」を含む場合は担当者 Query を付けず、クライアントの `matchesIssueFilter` で OR 判定する。期日・開始終了期間など日付系は従来どおりクライアント側。時間記録の記録者・記録日は数式（`time.user` / `time.spentOn`）から抽出し、`userIds` / `userGroupIds`（グループ所属メンバーへサーバー展開）と `startDate` / `endDate` で絞り込む。取得後、時間タブは数式全体をクライアント再評価し、条件に合わないチケット／プロジェクトを除外する（時間記録条件は同一エントリ上で AND）。
- ガント左ペイン列の表示・順序・幅・プロジェクト行への値表示は `PUT /auth/ui-preferences`（Body `{ uiPreferences: { gantt: { columns } } }`。各列に `showOnProjectRow`）で保存し、`GET /auth/me` の `uiPreferences` から復元する（ログインユーザー自身の設定。PermissionSet 不要。`showOnProjectRow` 省略時は true）。
- 仮登録ユーザーへの登録メール再送は `api.post('admin/users/' + id + '/resend-registration-email')`（権限 `admin.users` input。成功時は仮パスワード更新済み）。
- 活動履歴からファイルを付ける場合は、活動保存後に `api.post('companies/:companyId/comments', { sourceActivityId })` でファイル用コメントを紐づけ、続けて `companyCommentId` 付きでアップロードする。一覧・編集では `GET /crm/activities?companyId=...` の `fileComment.attachments` を使い、`attachments/token/:id` と `attachments/file/:id?downloadToken=` でダウンロード、`DELETE attachments/:id` で削除する（コメントタブの添付一覧とも同期）。活動削除は `api.delete('crm/activities/:id', { params: { deleteLinkedComment: 'true' | 'false' } })` — ファイル用コメントがあるとき `true` でコメント・添付も削除、`false` で活動のみ削除（未指定は API 仕様どおりコメントは残す）。コメント一覧から活動への強調表示は `?tab=activities&activity=<id>` を利用する。企業活動の作成・更新でプロジェクトを複数紐づける場合は Body に `projectIds: number[]`。活動の拠点は Body に `locationId`（当該企業の拠点。field 権限 `companies.activities.fields.location`）。プロジェクト活動履歴タブからの既存活動の紐づけは `api.post('projects/:id/activities', { activityId })`、解除は `api.delete('projects/:id/activities/:activityId')`（権限 `companies.activities` input）。一覧は `api.get('projects/:id/activities')`。プロジェクト側からの活動の新規作成は行わない。活動履歴からのプロジェクト半自動作成は `api.post('projects', { name, identifier, companyId, contactId, locationId, parentId, dueDate, description, sourceActivityId })`（権限 `projects` input）。モーダル初期値は活動の件名・詳細・期限・企業・拠点・先方担当者を引き継ぐ。`sourceActivityId` 指定時は作成と同時に `ActivityProject` が作られ、活動一覧の再取得でプロジェクトバッジが更新される。

- 保存済み検索条件は `api.get('saved-searches', { params: { viewMode } })` で取得（`SavedSearch[]`）。作成は `api.post('saved-searches', { viewMode, name, filter, isDefault? })`、更新は `api.put('saved-searches/:id', { name?, filter?, isDefault? })`、削除は `api.delete('saved-searches/:id')`。契約は `API_SPEC.md` の `/api/saved-searches` を参照。
- 一斉メール配信は `api.get('bulk-emails', { params: { page, pageSize } })` で履歴一覧、`api.get('bulk-emails/:id')` で詳細、`api.post('bulk-emails', { subject, body, contactIds, templateId? })` で送信受付（権限 `bulk-emails`。応答は 202、status=`sending`）。件名・本文の差込は `{{companyName}}` / `{{locationName}}` / `{{contactName}}`（画面の並びは企業名 / 拠点 / 連絡先名）。連絡先選択モーダルは `api.get('crm/contacts', { params: { page, pageSize, q, hasEmail } })`。`hasEmail=true` は「メール未設定を表示」がオフのとき付ける。送信中の詳細は GET を繰り返して進捗を見る。テンプレートは `api.get/post('bulk-emails/templates')`、`api.get/put/delete('bulk-emails/templates/:id')`（権限 `bulk-emails.templates`）。契約は `API_SPEC.md` の `/api/bulk-emails` を参照。

## 開発時のプロキシ

Vite で `/api` をバックエンド（例: `http://localhost:3000`）にプロキシする設定を推奨。`vite.config.ts` の `server.proxy` で `/api` → バックエンド URL に転送する。
