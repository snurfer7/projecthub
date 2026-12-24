# Frontend データモデル（型定義概要）

正定義は `frontend/src/types/index.ts` です。API レスポンスおよび画面で利用する型の概要です。

## 認証・ユーザー

- **User** — id, email, firstName, lastName, role, isAdmin, landingPage（`home` \| `projects` \| `gantt` \| `kanban` \| `time` \| `companies`）, show*Menu, createdAt, groupMembers, status（`pending` \| `active` \| `inactive`）, **authMethod**（`password` \| `sso`）, **microsoftLinked**（boolean）, **uiPreferences**（個人 UI 設定。`gantt.columns` にガント左ペイン列の key / visible / width / **showOnProjectRow**（ステータス／期日／予定工数／実工数のみ有効。false ならプロジェクト行は空白。省略時 true））, **permissions**（`Record<string, PermissionEntry>`）等。作業通知の配信先・種別は `GET /settings/notifications`（`UserNotificationSettings`）で取得し、`/auth/me` には含めない。
- **NotificationChannel** — `email` \| `teams` \| `off`。
- **UserNotificationSettings** — `channel`, `microsoftLinked`, `events`（`NotificationEventPref[]`）。
- **NotificationEventPref** — `type`, `group`（`issue` \| `project` \| `deal` \| `activity`）, `name`, `enabled`, `defaultEnabled`。
- **PermissionEntry** — `{ canUse: boolean, canInput: boolean }`。
- **PermissionResource** — id, code, name, resourceType, parentId, position, children?。
- **PermissionSet** — id, name, description, createdAt, groups?, permissions?。
- **PermissionSetPermission** — resourceId, resource?, canUse, canInput。
- **Group** — id, name, createdAt, **position**（ルート同士の表示順）, permissionSetId?, permissionSet?, _count, members, **parents**（`{ id, name }[]`・親グループ）、**children**（`{ id, name }[]`・子グループ・同一親内 position 順）。親子は多対多（DAG）。権限は直接の PermissionSet が無ければ親から継承（フロント表示用ラベル可）。

## 会社・CRM

- **Company** — id, name, 住所系（postalCode, prefecture, city, street, building）, phone, fax, website, notes, legalEntityStatusId, legalEntityStatus, legalEntityPosition, **isSales**（売上先）, **isPurchase**（仕入先）, createdAt, _count, projects, locations, contacts, associations, comments, wikiPages。
- **PaginatedCompaniesResponse** — `GET /api/companies?page=…` 用。`items`（Company[]）, `total`, `page`, `pageSize`, `totalPages`。
- **Association**, **LegalEntityStatus**, **Location** — 会社・団体・法人区分・拠点。
- **Contact** — id, companyId, firstName, lastName, notes, company（一覧 GET 時は `id`, `name`, `isSales`, `isPurchase`, `legalEntityStatus`, `legalEntityPosition` を含み得る）, details, deals, _count。
- **PaginatedContactsResponse** — `GET /api/crm/contacts?page=…` 用。`items`（Contact[]）, `total`, `page`, `pageSize`, `totalPages`。
- **ContactDetail** — 担当者詳細（department, position, phone, email, locationId, isPrimary）。`location` は id・name に加え郵便番号・住所系（postalCode, prefecture, city, street, building）を含み得る（連絡先一覧 GET 時）。
- **ContactComment**, **CompanyComment** — コメント＋user, attachments。**CompanyComment** は活動のファイル用のとき `linkedActivity?: { id, subject }`（API の紐づけ活動）を含み得る。
- **Deal** — 商談（companyId, contactId, name, amount, status, probability, expectedCloseDate, assignedToId, notes 等）。
- **Activity** — CRM アクティビティ（`type`, subject, description, dueDate, completed, `locationId`・`location`, `contactId`・`contact`, `assignedToId`・`assignedTo`, `dealId`・`deal`, **`projects`**（`{ id, name, identifier }[]`、N:N）, **`fileCommentId`**, **`fileComment`**＝`{ id, attachments: Attachment[] } | null` 等）。`type` の標準値は [API_SPEC.md](../backend/API_SPEC.md) の Activity.type（`call`〜`claim`）を参照。
- **CompanyWikiPage** — 会社 Wiki（title, content, parentId, position, children）。
- **BulkEmailTemplate** — 一斉メール配信テンプレート（id, name, subject, body, createdById, createdAt, updatedAt）。
- **BulkEmailCampaign** — 配信 1 回分（id, subject, body, templateId, status=`sending`\|`completed`\|`partial`\|`failed`, createdById, createdAt, completedAt, createdBy, template, recipients?, recipientCounts?）。
- **BulkEmailRecipient** — 宛先（id, campaignId, contactId, email, companyName, locationName, contactName, status=`pending`\|`sent`\|`failed`\|`skipped`, errorMessage, sentAt）。
- **PaginatedBulkEmailCampaignsResponse** — `GET /api/bulk-emails?page=…` 用。`items`, `total`, `page`, `pageSize`, `totalPages`。

## プロジェクト

- **Project** — id, name, identifier, description, **status**（`active` \| `on_hold` \| `closed` \| `archived`。表示: 有効 / 保留 / 終了 / アーカイブ）, companyId, locationId, contactId, parentId, dueDate, remarks, createdAt, company, location, contact, parent, children, members, groups, relatedCompanies, **myPermissions**（当該ユーザーのロール権限マップ。詳細 GET 時）, **totalEstimatedHours** / **totalActualHours**（ガント API 応答時。チケット絞り込みに依存しないプロジェクト全体の工数合計）, _count。
- **ProjectMember** — 個別割当のみ。userId, roles, user。**ProjectMemberRole** — roleId, role（グループ由来は `ProjectGroup.roleIds`）。
- **ProjectGroup** — groupId, **roleIds**, group（`members` は API が実効メンバーへ展開済み）。
- **ProjectRelatedCompany** — projectId, companyId, locationId, contactId, remarks, company, location, contact。
- **ProjectComment** — projectId, userId, content, user, attachments。

## チケット

- **Tracker** — トラッカーマスタ（id, name, position, **useInCalendar**）。`useInCalendar` が true のトラッカーを使うチケットを全体カレンダーの表示対象とする。
- **IssuePriority** — マスタ（id, name, position）。
- **IssueStatus** — マスタ（id, name, **isClosed**（終了フラグ）, position）。
- **Role** — id, name, position, isDefaultRole（メンバー追加時のロール選択初期値・複数可）, statuses, transitions, permissions（プロジェクト詳細の RolePermission）。
- **Issue** — id, projectId, trackerId, statusId, priorityId, authorId, **assignees**（`{ id, firstName, lastName }[]`・担当ユーザー複数）, assignedToGroupId, subject, description, parentId（親チケット）, startDate, endDate（終了日時）, dueDate（期日）, estimatedHours（0 以上・**0.5 刻み**の数値）, doneRatio, createdAt, updatedAt, project, tracker, status, priority, author, assignedToGroup, parent（`{ id, subject }`）, children（子の要約配列または `_count.children`）, comments, attachments, timeEntries, relationsFrom, relationsTo, _count。後方互換で `assignedTo` / `assignedToId` は `assignees` の先頭。子を持つ場合 `startDate` / `endDate` / `status`（statusId）は子孫から集約した表示値（ステータスは position 最小）。`project` は `GET /` 応答では `company: { id, name } | null` を含む場合がある（一覧・カンバン・時間表示での「企業名 / プロジェクト名」形式表示用）。作成・更新 Body は **`assignedToIds: number[]`**（担当ユーザーの同期）と `assignedToGroupId`。**ガント API**（`GET /gantt/project/:id`・`GET /gantt/all`）のチケットには **`actualHours`**（当該チケットの時間記録 `hours` 合計。記録なしは `0`）を含む。
- **IssueRelation** — issueFromId, issueToId, relationType, issueFrom, issueTo。
- **IssueComment** — issueId, userId, content, user, attachments。
- **IssueMetaOptions** — trackers, statuses, priorities, users, groups（チケット作成/編集用メタ。`groups` は id・name・position・`members`（`{ userId }`）に加え **`parents` / `children`** を含み、担当者コンボの**グループ階層ツリー**表示に用いる）。`projectId` 指定時は **workflow**（`assignableStatusIds`, `allowedTransitions`）を含む。

## Wiki・添付・工数

- **WikiPage** — id, projectId, title, content, authorId, parentId, position, author, project, children。
- **Attachment** — id, filename, contentType, fileSize, filePath, 紐づきID（projectId, issueId, issueCommentId 等）, authorId, createdAt, author。
- **TimeEntry** — id, projectId, issueId, userId, hours, activity, spentOn, comments, project, issue, user。

## フィルタ条件（プロジェクト一覧）

- **DateRangeSpecifyMode** — `relative`（相対指定）| `direct`（直接指定）。
- **DateRangeRelativePreset** — グループ付き相対期間。今日周辺: `today` / `tomorrow` / `yesterday`。直近・将来: `last7Days`（直近7日間・今日含む）/ `last30Days`（直近30日間・今日含む）/ `next7Days`（今後7日間・今日〜+6日）。週単位: `thisWeek`（月〜日）/ `nextWeek` / `lastWeek`。月単位: `thisMonth`（1日〜末日）/ `nextMonth` / `lastMonth` / `thisHalfYear`（当月1日〜当月+5か月の末日。UI 表示は `半年（N月〜M月）` で当月と5か月後の月番号。終了月が翌年の場合は `翌M月`）。年度単位: `thisFiscalYear`（6月〜翌3月）/ `lastFiscalYear`（前年度）。
- **ProjectCompanyOption** — `id`, `name`。`GET /projects/company-options` の要素。プロジェクト検索の企業フィルタ専用で、`companies` の use は不要（`projects` use）。
- **searchQuery（フリーワード）** — プロジェクト一覧上部の独立入力。名前・識別子・説明・企業名・親プロジェクト名・関連企業名への部分一致（大文字小文字無視）。数式とは AND で併用。`sessionStorage` および保存済み検索の `filter.searchQuery` に保持。
- **ProjectFilterFormula** — 構造化条件のテキスト数式（クライアント側でパース・評価）。フリーワードは別枠のためパレットには含めない（旧数式の `project.text` は読み込み時にフリーワードへ移行）。項目は **プロジェクト** / **チケット** / **時間記録** セクションに分かれ、数式上は `[プロジェクト．企業]` / `[チケット．ステータス]` / `[時間記録．記録者]` のようにスコープ付きで表示（同名項目の区別用。旧 `[企業]` や英語キーも互換でプロジェクト側へ解決）。DnD／クリックで追加すると初期値は `[プロジェクト．企業] = 0`。値クリックでリスト選択（複数で `IN`）。**日付項目**（プロジェクト．期限日 / チケット．期限 / チケット．開始終了 / 時間記録．記録日）は相対指定に加え **直接の日付範囲**（開始〜終了。片側のみ可）を指定可能。両端指定は `IN (YYYY-MM-DD, YYYY-MM-DD)`、片側は `>=` / `<=`。開始終了には「未設定を含む」も可。プロジェクト: 名前 / ステータス / 企業 / メンバー / 期限日。チケット: 名前（件名） / トラッカー / ステータス / 担当者 / 期限 / 開始終了。時間記録（**時間**タブのみ UI 表示）: 記録者 / 記録日。名前系の演算子はクリックで選択肢（一致 / 不一致 / 完全一致 / 部分一致 / 前方一致 / 後方一致）を表示し、数式上は `=` / `!=` / `~` / `^=` / `$=` で表現。選択肢系は一致 / 不一致。数式上の `AND` / `OR` / `NOT` / `(` / `)` はクリックで選択肢を表示し、選択肢は **演算** パレットと同じ `AND` / `OR` / `NOT` / `(` / `)` を含む。**プロジェクト詳細**のチケット／カンバン／ガントではチケット項目のみの数式 UI（`IssueFormulaSearchPanel`）を用いる。結合: `AND` / `OR` / `NOT` / `(` `)`。空数式は条件なし。構文エラー時はフィルタ未適用＋エラー表示。時間記録条件は数式から抽出し `GET /time-tree` の `userIds` / `userGroupIds` / `startDate` / `endDate` に渡す（旧 `timeRecord*` フラット保存は読み込み時に数式へ合流）。**時間タブのクライアント評価**: 時間記録条件はチケット配下の各時間記録に対して評価し、**同一記録上で AND**（例: 記録者 AND 記録日は同じ1件が両方満たすこと）。チケットは数式全体が真のものだけ表示する（`チケット条件 OR 時間記録条件` なら、開始終了ヒットまたは条件に合う時間記録があるチケット）。プロジェクト行はヒットしたチケットの所属（祖先含む）に限定。一覧／ガント／カンバンでは時間記録項目は評価しない（他スコープとして無視）。
- **ProjectFilterCriteria** — 旧フラット条件（`searchQuery`, `dueDateStart`/`End`/`Mode`/`Relative`, `companyIds`, `statuses`, `memberIds`, `memberGroupIds`, `memberGroupMemberIds`）。保存済み検索・sessionStorage の後方互換用。読み込み時に AND 数式へ変換し、`searchQuery` はフリーワード欄へ復元する。
- **IssueFilterCriteria** — `trackerIds`, `statusIds`, `assignedToIds`, `assignedToGroupIds`, `assignedToGroupMemberIds`（後方互換用・常に空。グループ選択時はメンバー展開しない）, `includeUnassigned`（true のとき担当ユーザー・担当グループのいずれも未設定のチケットを担当者条件の OR 対象に含める。省略時は false）, `dueDateStart`, `dueDateEnd`, `dueDateMode`, `dueDateRelative`（チケット期限。ガント／カンバン等）, `scheduleDateStart`, `scheduleDateEnd`, `scheduleDateMode`, `scheduleDateRelative`（チケット開始日〜終了日との期間重なり。ガント／カンバン／時間）, `includeUnscheduled`（true のとき開始・終了期間指定ありでも `startDate`・`endDate` とも未設定のチケットを期間重なりと OR で含める。省略時は false。開始のみは開始日以降・終了のみは終了日以前として期間判定し、両方未設定のみ未設定扱い）。担当者条件は `assignedToIds`（ユーザー担当）・`assignedToGroupIds`（担当グループ一致のみ）・`includeUnassigned` を OR。グループ選択時は所属メンバーのユーザー担当チケットは含めない。ガント／カンバン／時間では、数式が AND のみのときトラッカー・ステータス・担当者を API Query（`assignedToIds` と `assignedToGroupIds` はサーバー側 OR）で絞り込み、期日・開始終了・未割当含む場合の担当者 OR はクライアント側。数式にチケット条件の OR / NOT が含まれるときは API 抽出せず、クライアントで数式全体を評価する。相対指定時は対応する `*Mode`=`relative` と `*Relative` プリセットを保持し、絞り込み時に日付範囲を再計算する。ガントで `statusIds` を指定した場合は、親子集約後の表示ステータスが条件外となる親・祖先行も表示しない。

## 保存済み検索

- **SavedSearch** — id, userId, viewMode（`list` | `gantt` | `kanban` | `time`）, name, isDefault, filter（`SavedSearchFilter`）, createdAt, updatedAt。
- **SavedSearchFilter** — `searchQuery?`（フリーワード）, `projectFormula?`（構造化条件のテキスト数式。正。時間記録の記録者・記録日も含む）, `projectFilter?`（旧 ProjectFilterCriteria。`projectFormula` が無い場合のみ読み込み時に AND 数式へ変換。`searchQuery` はフリーワードへ）, `issueFilter?`（IssueFilterCriteria）, `ganttZoom?`（`day`|`month`|`year`）, `showEmptyProjects?`（boolean。ガントでチケットなしプロジェクトを表示するか。省略時は true）, `ganttStartValue?`, `ganttEndValue?`（ガント表示期間・直接指定時）, `ganttDateMode?`, `ganttDateRelative?`（ガント表示期間・相対指定時）, `timeRecordStartDate?`, `timeRecordEndDate?`, `timeRecordDateMode?`, `timeRecordDateRelative?`, `timeRecordFilterUserIds?`（(number|string)[]。ユーザー ID およびグループ選択 `g:{groupId}`。数式の時間記録条件から抽出して保存・API 呼び出しに用いる。旧フラットのみの保存は読み込み時に数式へ合流。API 呼び出し時にグループはメンバーのユーザー ID へ展開）, `listSort?`（`{ key, direction, emptyPlacement? }[]`。一覧のプロジェクト複合並び替え。`key` は `companyName`|`name`|`identifier`|`dueDate`|`issueCount`|`status`、`direction` は `asc`|`desc`、`emptyPlacement` は省略可能な項目向けに `first`|`last`（未設定値の位置。省略時は末尾）。省略時は適用しない）、`issueSort?`（`{ key, direction, emptyPlacement? }[]`。カンバンのチケット複合並び替え。ガント／時間の旧保存互換としても用いる。`key` は `id`|`subject`|`tracker`|`status`|`priority`|`dueDate`|`startDate`|`endDate`|`assignee`、`emptyPlacement` は省略可能な項目（期日・開始日・終了日・担当者）向け。省略時は適用しない）、`displaySort?`（`{ scope, key, direction, emptyPlacement? }[]`。ガント／時間の統合並び替え。`scope` は `project`|`issue`。`scope=project` の `key` は `listSort` と同じ、`scope=issue` の `key` は `issueSort` と同じ。省略時は `listSort` の後ろに `issueSort` を連結して復元し、それも無ければプロジェクト名昇順＋チケット ID 昇順）。日付範囲条件の保存: **相対指定**では `*Mode` / `*Relative` のみを保存し開始・終了日付は保存しない（適用時に再計算）。**直接指定**では `*Mode`=`direct` とともに開始・終了日付も保存する。

## システム

- **SystemSetting** — id, startTime, endTime, managementTimes, conversionTimes。メール関連: emailTransport（`ses` \| `smtp`）, emailFromOverride（システム通知用送信元）, bulkEmailFromOverride（一斉配信用送信元）, smtpHost, smtpPort, smtpUser, smtpSecure（API の GET ではパスワードは含めず `smtpPasswordSet` を別途返す）。休日関連は `HolidaySettings` を参照。
- **EmailSettings（API 応答）** — GET `/admin/settings/email`: emailTransport, emailFromOverride, bulkEmailFromOverride, smtpHost, smtpPort, smtpUser, smtpSecure, smtpPasswordSet。
- **HolidayDateEntry** — `{ date: string`（`YYYY-MM-DD`）, `name: string }`。
- **HolidaySettings（API 応答）** — GET `/admin/settings/holidays`: `holidayWeekdays`（number[]、0=日〜6=土）, `holidays`（HolidayDateEntry[]）, `workdays`（HolidayDateEntry[]）。
- **AdminNotificationSettings（API 応答）** — GET `/admin/settings/notifications`: `defaultChannel`（NotificationChannel）。
- **WorkCalendarSettings（API 応答）** — GET `/settings/calendar`: 時間設定（startTime, endTime, managementTimes, conversionTimes）＋休日設定（holidayWeekdays, holidays, workdays）。ガント等の参照専用。
- **CalendarIssue** — `GET /calendar` の応答要素。Issue の id, projectId, trackerId, subject, startDate, endDate, dueDate, project, tracker, status 等、カレンダー表示に必要な項目。カレンダーでは開始日〜終了日を表示期間とし、両方未設定の場合は期日を表示日とする。

## 注意

- 日付は API から ISO 8601 文字列で渡る想定。`createdAt`, `updatedAt`, `dueDate`, `spentOn` 等は string で扱う。
- オプショナル・ネストは API の include に依存するため、フロントでは optional chaining で参照すること。
