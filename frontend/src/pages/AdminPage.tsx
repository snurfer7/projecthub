import { useState, useEffect, useMemo, FormEvent, DragEvent } from 'react';
import { Navigate } from 'react-router-dom';
import api from '../api/client';
import { User, Tracker, IssueStatus, IssuePriority, Group, Role, SystemSetting, EmailSettings, PermissionSet, PermissionResource } from '../types';
import { usePermissions } from '../hooks/usePermissions';
import PermissionSetsPanel from '../components/PermissionSetsPanel';
import HolidaySettingsPanel from '../components/HolidaySettingsPanel';
import AdminNotificationSettingsPanel from '../components/AdminNotificationSettingsPanel';
import PermissionMatrixEditor, { flattenPermissionResources, PermissionMatrixRow } from '../components/PermissionMatrixEditor';
import { Pencil, Trash2, GripVertical, Clock, Plus, UserX, UserCheck, Mail, ChevronRight, ChevronDown } from 'lucide-react';
import Modal from '../components/Modal';
import AnalogTimePicker from '../components/AnalogTimePicker';
import CustomTimePicker from '../components/CustomTimePicker';
import ConfirmationModal from '../components/ConfirmationModal';
import TextInput from '../components/TextInput';
import Combobox from '../components/Combobox';
import NumberInput from '../components/NumberInput';
import Tabs from '../components/Tabs';


interface Props {
  user: User;
}

type UserAccountStatus = 'active' | 'pending' | 'inactive';

const USER_STATUS_FILTER_OPTIONS: { value: UserAccountStatus; label: string }[] = [
  { value: 'active', label: '有効' },
  { value: 'pending', label: '仮登録' },
  { value: 'inactive', label: '無効' },
];

const DEFAULT_USER_STATUS_FILTERS: UserAccountStatus[] = ['active', 'pending'];

export default function AdminPage({ user }: Props) {
  const [tab, setTab] = useState<'users' | 'groups' | 'permission-sets' | 'roles' | 'trackers' | 'statuses' | 'priorities' | 'time' | 'email' | 'holidays' | 'notifications'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [trackers, setTrackers] = useState<Tracker[]>([]);
  const [statuses, setStatuses] = useState<IssueStatus[]>([]);
  const [priorities, setPriorities] = useState<IssuePriority[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [permissionSets, setPermissionSets] = useState<PermissionSet[]>([]);

  // User modal states
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userFirstName, setUserFirstName] = useState('');
  const [userLastName, setUserLastName] = useState('');
  const [userIsAdmin, setUserIsAdmin] = useState(false);
  const [userGroupIds, setUserGroupIds] = useState<number[]>([]);
  const [userError, setUserError] = useState('');

  // Master data modal states (roles, trackers, statuses, priorities)
  const [showMasterModal, setShowMasterModal] = useState(false);
  const [masterType, setMasterType] = useState<'roles' | 'trackers' | 'statuses' | 'priorities' | null>(null);
  const [editingMasterId, setEditingMasterId] = useState<number | null>(null);
  const [masterName, setMasterName] = useState('');
  const [masterIsClosed, setMasterIsClosed] = useState(false);
  const [masterUseInCalendar, setMasterUseInCalendar] = useState(false);
  const [masterError, setMasterError] = useState('');
  const [masterStatusIds, setMasterStatusIds] = useState<number[]>([]);
  const [masterTransitions, setMasterTransitions] = useState<Set<string>>(new Set());
  const [masterIsDefaultRole, setMasterIsDefaultRole] = useState(false);
  const [rolePermissionCatalog, setRolePermissionCatalog] = useState<PermissionResource[]>([]);
  const [masterRolePermissionRows, setMasterRolePermissionRows] = useState<PermissionMatrixRow[]>([]);

  // Group modal states
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupMemberIds, setGroupMemberIds] = useState<number[]>([]);
  const [groupPermissionSetId, setGroupPermissionSetId] = useState<number | ''>('');
  const [groupParentIds, setGroupParentIds] = useState<number[]>([]);
  const [groupChildIds, setGroupChildIds] = useState<number[]>([]);
  const [groupError, setGroupError] = useState('');
  const [collapsedGroupPaths, setCollapsedGroupPaths] = useState<Set<string>>(new Set());
  const [draggedGroupId, setDraggedGroupId] = useState<number | null>(null);
  const [groupDragOverPath, setGroupDragOverPath] = useState<string | null>(null);
  const [groupDragPos, setGroupDragPos] = useState<'before' | 'after' | 'inside' | 'root' | null>(null);
  const [groupMoveError, setGroupMoveError] = useState('');

  // Group detail states
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);

  // Association modal states (削除済み)

  // Time settings states
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('18:00');
  const [managementTimes, setManagementTimes] = useState<string[]>([]);
  const [conversionTimes, setConversionTimes] = useState<number[]>([0]);
  const [timeLoading, setTimeLoading] = useState(false);
  const [timeMessage, setTimeMessage] = useState('');
  const [timeError, setTimeError] = useState('');

  const [emailTransport, setEmailTransport] = useState<'ses' | 'smtp'>('ses');
  const [emailFromOverride, setEmailFromOverride] = useState('');
  const [bulkEmailFromOverride, setBulkEmailFromOverride] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpPasswordSet, setSmtpPasswordSet] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailMessage, setEmailMessage] = useState('');
  const [emailError, setEmailError] = useState('');
  const [testToEmail, setTestToEmail] = useState('');
  const [testSending, setTestSending] = useState(false);

  // 削除用ステート
  const [confirmDelete, setConfirmDelete] = useState<{ type: string; id: number; name: string } | null>(null);
  const [confirmUserStatus, setConfirmUserStatus] = useState<{ id: number; name: string; nextStatus: 'active' | 'inactive' } | null>(null);
  const [confirmResendEmail, setConfirmResendEmail] = useState<{ id: number; name: string } | null>(null);

  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userStatusFilters, setUserStatusFilters] = useState<UserAccountStatus[]>(DEFAULT_USER_STATUS_FILTERS);

  const { canUse, canInput, canInputField } = usePermissions(user.permissions);

  const filteredUsers = useMemo(() => {
    const q = userSearchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (!userStatusFilters.includes(u.status as UserAccountStatus)) return false;
      if (!q) return true;
      const name = `${u.lastName} ${u.firstName}`.toLowerCase();
      const groups = (u.groupMembers?.map((gm) => gm.group.name).join(' ') ?? '').toLowerCase();
      return name.includes(q) || u.email.toLowerCase().includes(q) || groups.includes(q);
    });
  }, [users, userSearchQuery, userStatusFilters]);

  const toggleUserStatusFilter = (status: UserAccountStatus) => {
    setUserStatusFilters((prev) =>
      prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status],
    );
  };

  const loadAll = () => {
    api.get('/admin/users').then((res) => {
      console.log('ユーザー取得:', res.data.length);
      setUsers(res.data);
    }).catch((e) => console.error('ユーザー取得失敗:', e));
    api.get('/admin/roles').then((res) => {
      console.log('ロール取得:', res.data.length);
      setRoles(res.data);
    }).catch((e) => console.error('ロール取得失敗:', e));
    api.get('/admin/trackers').then((res) => {
      console.log('トラッカー取得:', res.data.length);
      setTrackers(res.data);
    }).catch((e) => console.error('トラッカー取得失敗:', e));
    api.get('/admin/statuses').then((res) => {
      console.log('ステータス取得:', res.data.length);
      setStatuses(res.data);
    }).catch((e) => console.error('ステータス取得失敗:', e));
    api.get('/admin/priorities').then((res) => {
      console.log('優先度取得:', res.data.length);
      setPriorities(res.data);
    }).catch((e) => console.error('優先度取得失敗:', e));
    api.get('/admin/groups').then((res) => {
      console.log('グループ取得:', res.data.length);
      setGroups(res.data);
    }).catch((e) => console.error('グループ取得失敗:', e));
    api.get('/admin/permission-sets').then((res) => setPermissionSets(res.data)).catch(console.error);
    api.get('/admin/permissions/resources', { params: { scope: 'role' } }).then((res) => setRolePermissionCatalog(res.data)).catch(console.error);
  };

  useEffect(() => { loadAll(); }, []);

  useEffect(() => {
    if (tab === 'time') {
      fetchTimeSettings();
    }
    if (tab === 'email') {
      fetchEmailSettings();
    }
  }, [tab]);

  const fetchTimeSettings = async () => {
    try {
      setTimeLoading(true);
      const res = await api.get('/admin/settings/time');
      const data: SystemSetting = res.data;
      setStartTime(data.startTime);
      setEndTime(data.endTime);
      const mt = data.managementTimes || [];
      setManagementTimes(mt);
      // conversionTimes は managementTimes.length + 1 個必要
      const ct = data.conversionTimes || [];
      const expected = mt.length + 1;
      if (ct.length === expected) {
        setConversionTimes(ct);
      } else {
        setConversionTimes(Array(expected).fill(0));
      }
    } catch (err: any) {
      console.error('Failed to fetch time settings:', err);
      setTimeError('設定の取得に失敗しました');
    } finally {
      setTimeLoading(false);
    }
  };

  const handleSaveTimeSettings = async () => {
    try {
      setTimeLoading(true);
      setTimeMessage('');
      setTimeError('');
      await api.put('/admin/settings/time', {
        startTime,
        endTime,
        managementTimes,
        conversionTimes
      });
      setTimeMessage('設定を保存しました');
    } catch (err: any) {
      setTimeError('設定の保存に失敗しました');
    } finally {
      setTimeLoading(false);
    }
  };

  const handleAddManagementTime = () => {
    setManagementTimes([...managementTimes, '12:00']);
    // 新しい管理時刻の後ろに換算時間を追加（最後の換算時間の後）
    setConversionTimes([...conversionTimes, 0]);
  };

  const handleUpdateManagementTime = (index: number, value: string) => {
    const updated = [...managementTimes];
    updated[index] = value;
    setManagementTimes(updated);
  };

  const handleRemoveManagementTime = (index: number) => {
    setManagementTimes(managementTimes.filter((_, i) => i !== index));
    // 管理時刻[index]の後ろの換算時間(index+1)を削除
    setConversionTimes(conversionTimes.filter((_, i) => i !== index + 1));
  };

  const handleUpdateConversionTime = (index: number, value: number) => {
    const updated = [...conversionTimes];
    updated[index] = Math.floor(value);
    setConversionTimes(updated);
  };

  const fetchEmailSettings = async () => {
    try {
      setEmailLoading(true);
      setEmailMessage('');
      setEmailError('');
      const res = await api.get<EmailSettings>('/admin/settings/email');
      const d = res.data;
      setEmailTransport(d.emailTransport);
      setEmailFromOverride(d.emailFromOverride ?? '');
      setBulkEmailFromOverride(d.bulkEmailFromOverride ?? '');
      setSmtpHost(d.smtpHost ?? '');
      setSmtpPort(String(d.smtpPort ?? 587));
      setSmtpUser(d.smtpUser ?? '');
      setSmtpSecure(d.smtpSecure);
      setSmtpPasswordSet(d.smtpPasswordSet);
      setSmtpPassword('');
    } catch (err: any) {
      console.error('Failed to fetch email settings:', err);
      setEmailError('メール設定の取得に失敗しました');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleSaveEmailSettings = async () => {
    try {
      setEmailLoading(true);
      setEmailMessage('');
      setEmailError('');
      const body: Record<string, unknown> = {
        emailTransport,
        smtpHost: smtpHost.trim() || null,
        smtpPort: Number(smtpPort) || 587,
        smtpUser: smtpUser.trim() || null,
        smtpSecure,
      };
      if (canInputField('admin.email-settings.fields.emailFrom')) {
        body.emailFromOverride = emailFromOverride.trim() || null;
      }
      if (canInputField('admin.email-settings.fields.bulkEmailFrom')) {
        body.bulkEmailFromOverride = bulkEmailFromOverride.trim() || null;
      }
      if (smtpPassword.trim()) {
        body.smtpPassword = smtpPassword.trim();
      }
      const res = await api.put<EmailSettings>('/admin/settings/email', body);
      setSmtpPasswordSet(res.data.smtpPasswordSet);
      setSmtpPassword('');
      setEmailMessage('メール設定を保存しました');
    } catch (err: any) {
      setEmailError(err.response?.data?.error || '保存に失敗しました');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleSendTestEmail = async () => {
    const to = testToEmail.trim();
    if (!to) {
      setEmailError('テスト送信の宛先を入力してください');
      return;
    }
    try {
      setTestSending(true);
      setEmailMessage('');
      setEmailError('');
      await api.post('/admin/settings/email/test', { toEmail: to });
      setEmailMessage('テストメールを送信しました');
    } catch (err: any) {
      const msg = err.response?.data?.error || 'テスト送信に失敗しました';
      const detail = err.response?.data?.details;
      setEmailError(detail ? `${msg}（${detail}）` : msg);
    } finally {
      setTestSending(false);
    }
  };

  // User modal helpers
  const openCreateUserModal = () => {
    setEditingUserId(null);
    setUserEmail(''); setUserPassword(''); setUserFirstName(''); setUserLastName('');
    setUserIsAdmin(false); setUserGroupIds([]); setUserError('');
    setShowUserModal(true);
  };

  const openEditUserModal = (u: User) => {
    setEditingUserId(u.id);
    setUserEmail(u.email); setUserPassword(''); setUserFirstName(u.firstName); setUserLastName(u.lastName);
    setUserIsAdmin(u.isAdmin);
    setUserGroupIds(u.groupMembers?.map((gm) => gm.group.id) || []);
    setUserError('');
    setShowUserModal(true);
  };

  const closeUserModal = () => {
    setShowUserModal(false);
    setEditingUserId(null);
    setUserError('');
  };

  const handleSubmitUser = async (e: FormEvent) => {
    e.preventDefault();
    setUserError('');
    try {
      const data: any = { email: userEmail, firstName: userFirstName, lastName: userLastName, isAdmin: userIsAdmin, groupIds: userGroupIds };
      if (editingUserId) {
        if (userPassword) data.password = userPassword;
        await api.put(`/admin/users/${editingUserId}`, data);
      } else {
        await api.post('/admin/users', data);
      }
      closeUserModal();
      loadAll();
    } catch (err: any) {
      setUserError(err.response?.data?.error || (editingUserId ? '更新に失敗しました' : '作成に失敗しました'));
    }
  };

  const handleUpdateUserStatus = async (id: number, nextStatus: 'active' | 'inactive') => {
    setConfirmUserStatus(null);
    try {
      await api.put(`/admin/users/${id}`, { status: nextStatus });
      loadAll();
    } catch (err: any) {
      alert(err.response?.data?.error || 'ユーザーステータスの更新に失敗しました');
    }
  };

  const handleResendRegistrationEmail = async (id: number) => {
    setConfirmResendEmail(null);
    try {
      await api.post(`/admin/users/${id}/resend-registration-email`);
      alert('登録メールを再送しました');
    } catch (err: any) {
      alert(err.response?.data?.error || '登録メールの再送に失敗しました');
    }
  };

  const toggleUserGroup = (groupId: number) => {
    setUserGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const handleDeleteItem = async (type: string, id: number) => {
    setDeletingIds((prev) => new Set([...prev, id]));
    setConfirmDelete(null);
    try {
      await api.delete(`/admin/${type}/${id}`);
      console.log(`${type} ${id}削除成功`);
      setTimeout(() => loadAll(), 300);
    } catch (error: any) {
      console.error(`${type}削除エラー:`, error.response?.data || error.message);
      alert(`削除に失敗しました: ${error.response?.data?.error || error.message}`);
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const moveItem = async (type: 'trackers' | 'statuses' | 'priorities' | 'roles', index: number, direction: 'up' | 'down') => {
    // kept for keyboard accessibility, but drag/drop is preferred
    const list = type === 'trackers' ? trackers : type === 'statuses' ? statuses : type === 'priorities' ? priorities : roles;
    const newList = [...list] as any[]; // union type, will cast later for setters
    const swapIdx = direction === 'up' ? index - 1 : index + 1;
    if (swapIdx < 0 || swapIdx >= newList.length) return;
    [newList[index], newList[swapIdx]] = [newList[swapIdx], newList[index]];
    if (type === 'trackers') setTrackers(newList as Tracker[]);
    else if (type === 'statuses') setStatuses(newList as IssueStatus[]);
    else if (type === 'priorities') setPriorities(newList as IssuePriority[]);
    else if (type === 'roles') setRoles(newList as Role[]);
    try {
      await api.post(`/admin/${type}/reorder`, { ids: newList.map((i) => i.id) });
    } catch (e) {
      console.error('reorder failed', e);
    }
  };

  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);
  const [deletingIds, setDeletingIds] = useState<Set<number>>(new Set());

  // Master modal helpers
  const getMasterListLabel = () => {
    switch (masterType) {
      case 'roles': return 'ロール';
      case 'trackers': return 'トラッカー';
      case 'statuses': return 'ステータス';
      case 'priorities': return '優先度';
      default: return '';
    }
  };

  const openCreateMasterModal = (type: 'roles' | 'trackers' | 'statuses' | 'priorities') => {
    setMasterType(type);
    setEditingMasterId(null);
    setMasterName('');
    setMasterIsClosed(false);
    setMasterUseInCalendar(false);
    setMasterError('');
    setMasterStatusIds([]);
    setMasterTransitions(new Set());
    setMasterIsDefaultRole(false);
    setMasterRolePermissionRows(type === 'roles' ? flattenPermissionResources(rolePermissionCatalog) : []);
    setShowMasterModal(true);
  };

  const openEditMasterModal = async (type: 'roles' | 'trackers' | 'statuses' | 'priorities', item: any) => {
    setMasterType(type);
    setEditingMasterId(item.id);
    setMasterName(item.name);
    setMasterIsClosed(type === 'statuses' ? !!item.isClosed : false);
    setMasterUseInCalendar(type === 'trackers' ? !!item.useInCalendar : false);
    setMasterError('');
    if (type === 'roles' && item.statuses) {
      setMasterStatusIds(item.statuses.map((s: any) => s.statusId));
      setMasterIsDefaultRole(!!item.isDefaultRole);
      const existing = new Map<number, { canUse: boolean; canInput: boolean }>(
        (item.permissions ?? []).map((p: any) => [p.resourceId as number, { canUse: !!p.canUse, canInput: !!p.canInput }])
      );
      setMasterRolePermissionRows(flattenPermissionResources(rolePermissionCatalog, 0, existing));
      try {
        const res = await api.get(`/admin/roles/${item.id}/transitions`);
        const set = new Set<string>();
        res.data.forEach((t: { oldStatusId: number; newStatusId: number }) => {
          set.add(`${t.oldStatusId}-${t.newStatusId}`);
        });
        setMasterTransitions(set);
      } catch {
        setMasterTransitions(new Set());
      }
    } else {
      setMasterStatusIds([]);
      setMasterTransitions(new Set());
      setMasterIsDefaultRole(false);
      setMasterRolePermissionRows([]);
    }
    setShowMasterModal(true);
  };

  const closeMasterModal = () => {
    setShowMasterModal(false);
    setMasterType(null);
    setEditingMasterId(null);
    setMasterError('');
    setMasterIsClosed(false);
    setMasterUseInCalendar(false);
    setMasterStatusIds([]);
    setMasterTransitions(new Set());
    setMasterIsDefaultRole(false);
    setMasterRolePermissionRows([]);
  };

  const handleSubmitMaster = async (e: FormEvent) => {
    e.preventDefault();
    setMasterError('');
    try {
      if (!masterType) return;
      const data: any = { name: masterName };
      if (masterType === 'statuses' && canInputField('admin.statuses.fields.isClosed')) {
        data.isClosed = masterIsClosed;
      }
      if (masterType === 'trackers' && canInputField('admin.trackers.fields.useInCalendar')) {
        data.useInCalendar = masterUseInCalendar;
      }
      if (masterType === 'roles') {
        data.statusIds = masterStatusIds;
        data.isDefaultRole = masterIsDefaultRole;
        data.permissions = masterRolePermissionRows
          .filter((r) => !r.readOnly)
          .map((r) => ({ resourceId: r.resourceId, canUse: r.canUse, canInput: r.canInput }));
      }
      if (editingMasterId) {
        await api.put(`/admin/${masterType}/${editingMasterId}`, data);
        if (masterType === 'roles') {
          const transitions = Array.from(masterTransitions)
            .map((key) => {
              const [oldStatusId, newStatusId] = key.split('-').map(Number);
              return { oldStatusId, newStatusId };
            })
            .filter((t) =>
              masterStatusIds.length === 0
              || (masterStatusIds.includes(t.oldStatusId) && masterStatusIds.includes(t.newStatusId))
            );
          await api.put(`/admin/roles/${editingMasterId}/transitions`, { transitions });
        }
      } else {
        const res = await api.post(`/admin/${masterType}`, data);
        if (masterType === 'roles') {
          // Create then update permissions (POST does not accept permissions yet)
          if (data.permissions?.length) {
            await api.put(`/admin/roles/${res.data.id}`, {
              name: masterName,
              statusIds: masterStatusIds,
              isDefaultRole: masterIsDefaultRole,
              permissions: data.permissions,
            });
          }
          if (masterTransitions.size > 0) {
            const transitions = Array.from(masterTransitions)
              .map((key) => {
                const [oldStatusId, newStatusId] = key.split('-').map(Number);
                return { oldStatusId, newStatusId };
              })
              .filter((t) =>
                masterStatusIds.length === 0
                || (masterStatusIds.includes(t.oldStatusId) && masterStatusIds.includes(t.newStatusId))
              );
            await api.put(`/admin/roles/${res.data.id}/transitions`, { transitions });
          }
        }
      }
      closeMasterModal();
      loadAll();
    } catch (err: any) {
      setMasterError(err.response?.data?.error || (editingMasterId ? '更新に失敗しました' : '作成に失敗しました'));
    }
  };

  const handleDragStart = (e: React.DragEvent, idx: number) => {
    setDraggingIdx(idx);
    e.dataTransfer.setData('text/plain', idx.toString());
    e.dataTransfer.effectAllowed = 'move';
    document.body.classList.add('grabbing-active');
  };

  const handleDragEnd = () => {
    setDraggingIdx(null);
    setDropIdx(null);
    document.body.classList.remove('grabbing-active');
  };

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropIdx(idx);
  };

  const handleDrop = async (e: React.DragEvent, idx: number, type: 'trackers' | 'statuses' | 'priorities' | 'roles') => {
    e.preventDefault();
    setDropIdx(null);
    const from = Number(e.dataTransfer.getData('text/plain'));
    if (isNaN(from) || from === idx) return;
    const list = type === 'trackers' ? trackers : type === 'statuses' ? statuses : type === 'priorities' ? priorities : roles;
    const newList = [...list] as any[];
    const [moved] = newList.splice(from, 1);
    newList.splice(idx, 0, moved);
    if (type === 'trackers') setTrackers(newList as Tracker[]);
    else if (type === 'statuses') setStatuses(newList as IssueStatus[]);
    else if (type === 'priorities') setPriorities(newList as IssuePriority[]);
    else if (type === 'roles') setRoles(newList as Role[]);
    try {
      await api.post(`/admin/${type}/reorder`, { ids: newList.map((i) => i.id) });
    } catch (err) {
      console.error('reorder failed', err);
    }
  };

  // Group modal helpers
  const openCreateGroupModal = () => {
    setEditingGroupId(null);
    setGroupName('');
    setGroupMemberIds([]);
    setGroupPermissionSetId('');
    setGroupParentIds([]);
    setGroupChildIds([]);
    setGroupError('');
    setShowGroupModal(true);
  };

  const openEditGroupModal = async (group: Group) => {
    const res = await api.get(`/admin/groups/${group.id}`);
    const detail: Group = res.data;
    setEditingGroupId(group.id);
    setGroupName(detail.name);
    setGroupMemberIds(detail.members?.map((m) => m.userId) || []);
    setGroupPermissionSetId(detail.permissionSetId ?? '');
    setGroupParentIds(detail.parents?.map((p) => p.id) || []);
    setGroupChildIds(detail.children?.map((c) => c.id) || []);
    setGroupError('');
    setShowGroupModal(true);
  };

  const closeGroupModal = () => {
    setShowGroupModal(false);
    setEditingGroupId(null);
    setGroupError('');
  };

  const handleSubmitGroup = async (e: FormEvent) => {
    e.preventDefault();
    setGroupError('');
    try {
      const data: Record<string, unknown> = {
        name: groupName,
        memberIds: groupMemberIds,
        permissionSetId: groupPermissionSetId === '' ? null : groupPermissionSetId,
      };
      if (canInputField('admin.groups.fields.parentGroups')) {
        data.parentIds = groupParentIds;
      }
      if (canInputField('admin.groups.fields.childGroups')) {
        data.childIds = groupChildIds;
      }
      if (editingGroupId) {
        await api.put(`/admin/groups/${editingGroupId}`, data);
        if (selectedGroup?.id === editingGroupId) {
          handleSelectGroup(editingGroupId);
        }
      } else {
        await api.post('/admin/groups', data);
      }
      closeGroupModal();
      loadAll();
    } catch (err: any) {
      setGroupError(err.response?.data?.error || (editingGroupId ? '更新に失敗しました' : '作成に失敗しました'));
    }
  };

  const handleDeleteGroup = async (id: number) => {
    await api.delete(`/admin/groups/${id}`);
    setConfirmDelete(null);
    if (selectedGroup?.id === id) setSelectedGroup(null);
    loadAll();
  };

  const handleSelectGroup = async (id: number) => {
    const res = await api.get(`/admin/groups/${id}`);
    setSelectedGroup(res.data);
  };

  const toggleGroupMember = (userId: number) => {
    setGroupMemberIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const toggleGroupParent = (groupId: number) => {
    setGroupParentIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
    setGroupChildIds((prev) => prev.filter((id) => id !== groupId));
  };

  const toggleGroupChild = (groupId: number) => {
    setGroupChildIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
    setGroupParentIds((prev) => prev.filter((id) => id !== groupId));
  };

  const hierarchyCandidateGroups = groups.filter((g) => g.id !== editingGroupId);

  const toggleGroupTreeNode = (path: string) => {
    setCollapsedGroupPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  type GroupTreeRow = {
    group: Group;
    depth: number;
    path: string;
    hasChildren: boolean;
    parentId: number | null;
  };

  // 親を複数持てる（DAG）ため、同じグループが親ごとに複数回現れる。
  // 展開状態はルートからのパスで管理する。
  const groupTreeRows = useMemo(() => {
    const byId = new Map(groups.map((g) => [g.id, g]));

    const childrenOf = (group: Group, ancestors: Set<number>) =>
      (group.children ?? [])
        .map((c) => byId.get(c.id))
        .filter((c): c is Group => !!c && !ancestors.has(c.id));

    const reachable = new Set<number>();
    const markReachable = (group: Group, seen: Set<number>) => {
      if (seen.has(group.id)) return;
      seen.add(group.id);
      reachable.add(group.id);
      for (const child of childrenOf(group, new Set())) {
        markReachable(child, seen);
      }
    };
    const parentlessGroups = [...groups]
      .filter((g) => !g.parents || g.parents.length === 0)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name, 'ja'));
    for (const root of parentlessGroups) markReachable(root, new Set());

    const orphanRoots = groups
      .filter((g) => !reachable.has(g.id))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name, 'ja'));
    const roots = [...parentlessGroups, ...orphanRoots];

    const rows: GroupTreeRow[] = [];
    const visit = (
      group: Group,
      depth: number,
      parentPath: string,
      parentId: number | null,
      ancestors: Set<number>
    ) => {
      const path = parentPath ? `${parentPath}/${group.id}` : String(group.id);
      const children = childrenOf(group, ancestors);
      rows.push({ group, depth, path, hasChildren: children.length > 0, parentId });
      if (collapsedGroupPaths.has(path)) return;
      const nextAncestors = new Set(ancestors).add(group.id);
      for (const child of children) {
        visit(child, depth + 1, path, group.id, nextAncestors);
      }
    };
    for (const root of roots) visit(root, 0, '', null, new Set());

    return rows;
  }, [groups, collapsedGroupPaths]);

  const canDragGroups = canInput('admin.groups');

  const clearGroupDragState = () => {
    setDraggedGroupId(null);
    setGroupDragOverPath(null);
    setGroupDragPos(null);
  };

  const isDescendantGroup = (ancestorId: number, maybeDescendantId: number): boolean => {
    const byId = new Map(groups.map((g) => [g.id, g]));
    const seen = new Set<number>();
    const stack = [ancestorId];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const g = byId.get(id);
      for (const c of g?.children ?? []) {
        if (c.id === maybeDescendantId) return true;
        stack.push(c.id);
      }
    }
    return false;
  };

  const handleGroupDragStart = (e: DragEvent, groupId: number) => {
    if (!canDragGroups) return;
    setDraggedGroupId(groupId);
    setGroupMoveError('');
    e.dataTransfer.setData('text/plain', String(groupId));
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  const handleGroupDragOverRow = (e: DragEvent, row: GroupTreeRow) => {
    if (!canDragGroups || draggedGroupId == null || draggedGroupId === row.group.id) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = e.clientY - rect.top;
    let pos: 'before' | 'after' | 'inside';
    if (y < rect.height * 0.25) pos = 'before';
    else if (y > rect.height * 0.75) pos = 'after';
    else pos = 'inside';

    const potentialParentId = pos === 'inside' ? row.group.id : row.parentId;
    if (
      potentialParentId === draggedGroupId ||
      (potentialParentId != null && isDescendantGroup(draggedGroupId, potentialParentId))
    ) {
      e.dataTransfer.dropEffect = 'none';
      setGroupDragOverPath(null);
      setGroupDragPos(null);
      return;
    }

    const addMode = e.ctrlKey || e.metaKey;
    e.dataTransfer.dropEffect = addMode ? 'copy' : 'move';
    setGroupDragOverPath(row.path);
    setGroupDragPos(pos);
  };

  const handleGroupDragOverRoot = (e: DragEvent) => {
    if (!canDragGroups || draggedGroupId == null) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      e.dataTransfer.dropEffect = 'none';
      setGroupDragOverPath('__root__');
      setGroupDragPos(null);
      return;
    }
    e.dataTransfer.dropEffect = 'move';
    setGroupDragOverPath('__root__');
    setGroupDragPos('root');
  };

  const handleGroupDropOnRow = async (e: DragEvent, row: GroupTreeRow) => {
    e.preventDefault();
    e.stopPropagation();
    const groupId = draggedGroupId;
    const pos = groupDragPos;
    clearGroupDragState();
    if (!canDragGroups || groupId == null || groupId === row.group.id || !pos || pos === 'root') return;

    const addMode = e.ctrlKey || e.metaKey;
    let parentId: number | null;
    let beforeGroupId: number | null = null;

    if (pos === 'inside') {
      parentId = row.group.id;
      beforeGroupId = null;
    } else {
      parentId = row.parentId;
      if (pos === 'before') {
        beforeGroupId = row.group.id;
      } else {
        const siblings =
          parentId == null
            ? groups
                .filter((g) => !g.parents || g.parents.length === 0)
                .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name, 'ja'))
                .map((g) => g.id)
            : (groups.find((g) => g.id === parentId)?.children ?? []).map((c) => c.id);
        const idx = siblings.indexOf(row.group.id);
        beforeGroupId = idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null;
      }
    }

    if (
      parentId === groupId ||
      (parentId != null && isDescendantGroup(groupId, parentId))
    ) {
      setGroupMoveError('グループの親子関係により循環参照になります');
      return;
    }

    try {
      await api.post('/admin/groups/move', {
        groupId,
        parentId,
        mode: addMode ? 'add' : 'replace',
        beforeGroupId,
      });
      setGroupMoveError('');
      loadAll();
    } catch (err: any) {
      setGroupMoveError(err.response?.data?.error || 'グループの移動に失敗しました');
    }
  };

  const handleGroupDropOnRoot = async (e: DragEvent) => {
    e.preventDefault();
    const groupId = draggedGroupId;
    clearGroupDragState();
    if (!canDragGroups || groupId == null) return;
    if (e.ctrlKey || e.metaKey) return;

    try {
      await api.post('/admin/groups/move', {
        groupId,
        parentId: null,
        mode: 'replace',
        beforeGroupId: groupTreeRows.find((r) => r.parentId == null)?.group.id ?? null,
      });
      setGroupMoveError('');
      loadAll();
    } catch (err: any) {
      setGroupMoveError(err.response?.data?.error || 'グループの移動に失敗しました');
    }
  };


  const tabs = [
    { key: 'users' as const, label: 'ユーザー' },
    { key: 'groups' as const, label: 'グループ' },
    { key: 'permission-sets' as const, label: '権限設定' },
    { key: 'roles' as const, label: 'ロール' },
    { key: 'trackers' as const, label: 'トラッカー' },
    { key: 'statuses' as const, label: 'ステータス' },
    { key: 'priorities' as const, label: '優先度' },
    { key: 'time' as const, label: '時間' },
    { key: 'email' as const, label: 'メール設定' },
    ...(canUse('admin.holiday-settings')
      ? [{ key: 'holidays' as const, label: '休日設定' }]
      : []),
    ...(canUse('admin.notification-settings')
      ? [{ key: 'notifications' as const, label: '通知' }]
      : []),
  ];

  if (!canUse('admin')) return <Navigate to="/no-access" replace />;

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-800 mb-6">管理</h1>

      {/* Tabs */}
      <Tabs
        tabs={tabs}
        activeTab={tab}
        onTabChange={(key) => {
          setTab(key as any);
          setSelectedGroup(null);
        }}
        className="mb-6"
      />

      {tab === 'users' && (
        <div>
          <div className="flex gap-3 mb-4 items-center">
            <div className="bg-white rounded-lg shadow p-3 flex-1 flex flex-wrap items-center gap-3">
              <span className="text-xs text-gray-500">検索:</span>
              <TextInput
                placeholder="氏名、メール、グループ名..."
                value={userSearchQuery}
                onChange={(e) => setUserSearchQuery(e.target.value)}
                size="small"
                showFloatingLabel={false}
                className="w-64"
              />
              <div className="w-px h-6 bg-gray-200" />
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-500">ステータス:</span>
                {USER_STATUS_FILTER_OPTIONS.map(({ value, label }) => (
                  <label key={value} className="flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={userStatusFilters.includes(value)}
                      onChange={() => toggleUserStatusFilter(value)}
                      className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                    />
                    {label}
                  </label>
                ))}
              </div>
              <span className="text-xs text-gray-400 ml-auto">{filteredUsers.length} 件</span>
            </div>
            <button onClick={openCreateUserModal}
              className="bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 text-sm shrink-0">
              新規ユーザー
            </button>
          </div>

          <div className="bg-white rounded-lg shadow">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">名前</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">メール</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">ステータス</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">ロール</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">グループ</th>
                  <th className="text-right px-4 py-3 font-medium text-gray-600">アクション</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="border-t hover:bg-gray-50">
                    <td className="px-4 py-3">{u.lastName} {u.firstName}</td>
                    <td className="px-4 py-3 text-gray-500">{u.email}</td>
                    <td className="px-4 py-3">
                      {u.status === 'active' && <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">有効</span>}
                      {u.status === 'pending' && <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700">仮登録</span>}
                      {u.status === 'inactive' && <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700">無効</span>}
                    </td>
                    <td className="px-4 py-3">
                      {u.isAdmin && (
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-700">管理者</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs">
                      {u.groupMembers?.map((gm) => gm.group.name).join(', ') || '-'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <button onClick={() => openEditUserModal(u)} title="編集" className="p-1.5 text-sky-600 hover:bg-sky-50 rounded">
                          <Pencil className="w-4 h-4" />
                        </button>
                        {u.status === 'active' && (
                          <button
                            onClick={() => setConfirmUserStatus({ id: u.id, name: `${u.lastName} ${u.firstName}`, nextStatus: 'inactive' })}
                            title="無効化"
                            className="p-1.5 text-amber-600 hover:bg-amber-50 rounded"
                          >
                            <UserX className="w-4 h-4" />
                          </button>
                        )}
                        {u.status === 'inactive' && (
                          <button
                            onClick={() => setConfirmUserStatus({ id: u.id, name: `${u.lastName} ${u.firstName}`, nextStatus: 'active' })}
                            title="有効化"
                            className="p-1.5 text-green-600 hover:bg-green-50 rounded"
                          >
                            <UserCheck className="w-4 h-4" />
                          </button>
                        )}
                        {u.status === 'pending' && canInput('admin.users') && (
                          <button
                            onClick={() => setConfirmResendEmail({ id: u.id, name: `${u.lastName} ${u.firstName}` })}
                            title="登録メール再送"
                            className="p-1.5 text-sky-600 hover:bg-sky-50 rounded"
                          >
                            <Mail className="w-4 h-4" />
                          </button>
                        )}
                        {u.status === 'pending' && (
                          <button onClick={() => setConfirmDelete({ type: 'users', id: u.id, name: `${u.lastName} ${u.firstName}` })} title="削除" className="p-1.5 text-red-600 hover:bg-red-50 rounded">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {users.length === 0 && (
              <div className="text-center py-8 text-gray-500">ユーザーが登録されていません</div>
            )}
            {users.length > 0 && filteredUsers.length === 0 && (
              <div className="text-center py-8 text-gray-500">条件に一致するユーザーがありません</div>
            )}
          </div>
        </div>
      )}

      {tab === 'permission-sets' && <PermissionSetsPanel />}

      {tab === 'groups' && (
        <div>
          <div className="flex items-center justify-between mb-4 gap-4">
            <button onClick={openCreateGroupModal}
              className="bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 text-sm">
              新規グループ
            </button>
            {canDragGroups && (
              <p className="text-xs text-gray-500">
                ドラッグで移動（行の間＝並び替え、行の上＝所属変更）。Ctrl/Cmd+ドロップで親を追加。ルート帯へドロップで親なし。
              </p>
            )}
          </div>

          {groupMoveError && (
            <div className="bg-red-50 text-red-600 p-3 rounded mb-4 text-sm">{groupMoveError}</div>
          )}

          <div className="bg-white rounded-lg shadow">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">グループ名</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">親グループ</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">権限設定</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">メンバー数</th>
                  <th className="text-right px-4 py-3 font-medium text-gray-600">アクション</th>
                </tr>
              </thead>
              <tbody>
                {canDragGroups && groups.length > 0 && (
                  <tr
                    className={`border-t ${groupDragOverPath === '__root__' && groupDragPos === 'root' ? 'bg-sky-50' : 'bg-gray-50/50'}`}
                    onDragOver={handleGroupDragOverRoot}
                    onDragLeave={() => {
                      if (groupDragOverPath === '__root__') {
                        setGroupDragOverPath(null);
                        setGroupDragPos(null);
                      }
                    }}
                    onDrop={handleGroupDropOnRoot}
                  >
                    <td colSpan={5} className="px-4 py-1.5 text-xs text-gray-400 text-center relative">
                      {groupDragOverPath === '__root__' && groupDragPos === 'root' && (
                        <div className="absolute top-0 left-4 right-4 h-0.5 bg-sky-500" />
                      )}
                      ここにドロップでルート（親なし）へ
                    </td>
                  </tr>
                )}
                {groupTreeRows.map((row) => {
                  const { group, depth, path, hasChildren } = row;
                  const isOver = groupDragOverPath === path;
                  return (
                    <tr
                      key={path}
                      className={`border-t hover:bg-gray-50 cursor-pointer relative ${draggedGroupId === group.id ? 'opacity-40' : ''}`}
                      draggable={canDragGroups}
                      onDragStart={(e) => handleGroupDragStart(e, group.id)}
                      onDragEnd={clearGroupDragState}
                      onDragOver={(e) => handleGroupDragOverRow(e, row)}
                      onDragLeave={() => {
                        if (groupDragOverPath === path) {
                          setGroupDragOverPath(null);
                          setGroupDragPos(null);
                        }
                      }}
                      onDrop={(e) => handleGroupDropOnRow(e, row)}
                      onClick={() => handleSelectGroup(group.id)}
                    >
                      <td className="px-4 py-3 relative">
                        {isOver && groupDragPos === 'before' && (
                          <div className="absolute left-4 right-4 top-0 h-0.5 bg-sky-500 z-10 pointer-events-none" />
                        )}
                        {isOver && groupDragPos === 'after' && (
                          <div className="absolute left-4 right-4 bottom-0 h-0.5 bg-sky-500 z-10 pointer-events-none" />
                        )}
                        <div
                          className={`flex items-center min-w-0 rounded ${isOver && groupDragPos === 'inside' ? 'ring-2 ring-sky-400 bg-sky-50' : ''}`}
                          style={depth > 0 ? { paddingLeft: depth * 20 } : undefined}
                        >
                          <span className="w-5 flex-shrink-0 flex items-center justify-center mr-0.5">
                            {hasChildren ? (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); toggleGroupTreeNode(path); }}
                                className="p-0.5 text-gray-500 hover:text-gray-800 rounded"
                                title={collapsedGroupPaths.has(path) ? '展開' : '折りたたむ'}
                                aria-expanded={!collapsedGroupPaths.has(path)}
                              >
                                {collapsedGroupPaths.has(path) ? (
                                  <ChevronRight size={14} />
                                ) : (
                                  <ChevronDown size={14} />
                                )}
                              </button>
                            ) : (
                              <span className="w-3.5" />
                            )}
                          </span>
                          {canDragGroups && (
                            <span className="mr-1 text-gray-300 cursor-grab active:cursor-grabbing" title="ドラッグして移動">
                              <GripVertical className="w-3.5 h-3.5" />
                            </span>
                          )}
                          <span className="text-sky-600 font-medium truncate">{group.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {group.parents && group.parents.length > 0
                          ? group.parents.map((p) => p.name).join(', ')
                          : '-'}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {group.permissionSet?.name || (group.parents && group.parents.length > 0 ? '継承' : '-')}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{group._count?.members || 0}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={(e) => { e.stopPropagation(); openEditGroupModal(group); }} title="編集" className="p-1.5 text-sky-600 hover:bg-sky-50 rounded">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); setConfirmDelete({ type: 'groups', id: group.id, name: group.name }); }} title="削除" className="p-1.5 text-red-600 hover:bg-red-50 rounded">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {groups.length === 0 && (
              <div className="text-center py-8 text-gray-500">グループが登録されていません</div>
            )}
          </div>
        </div>
      )}

      {tab === 'roles' && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => openCreateMasterModal('roles')}
              className="bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 text-sm">
              新規ロール
            </button>
          </div>

          <div className="bg-white rounded-lg shadow">
            {roles.length === 0 ? (
              <div className="text-center py-8 text-gray-500">ロールが登録されていません</div>
            ) : (
              roles.map((item, i) => {
                const isDragging = draggingIdx === i;
                const isDropTarget = dropIdx === i && draggingIdx !== i;
                const isDeleting = deletingIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, i)}
                    onDragEnd={handleDragEnd}
                    onDragOver={(e) => handleDragOver(e, i)}
                    onDrop={(e) => handleDrop(e, i, 'roles')}
                    className={[
                      'flex items-center justify-between px-5 py-3 transition-all',
                      i > 0 ? 'border-t' : '',
                      isDragging ? 'opacity-40 scale-95 shadow-lg' : 'animate-drop-in',
                      isDropTarget ? 'bg-sky-50 border-l-4 border-sky-500' : 'hover:bg-gray-50',
                      isDeleting ? 'animate-fade-out' : '',
                    ].filter(Boolean).join(' ')}
                  >
                    <div className="flex items-center gap-3 flex-grow">
                      <div className="p-1 -m-1 text-gray-400 hover:text-sky-500 cursor-grab active:cursor-grabbing">
                        <GripVertical className="w-4 h-4" />
                      </div>
                      <span>{item.name}</span>
                      {item.isDefaultRole && (
                        <span className="text-xs bg-sky-100 text-sky-700 px-2 py-0.5 rounded-full">初期ロール</span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => openEditMasterModal('roles', item)} title="編集" className="p-1.5 text-sky-600 hover:bg-sky-50 rounded"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => setConfirmDelete({ type: 'roles', id: item.id, name: item.name })} title="削除" className="p-1.5 text-red-600 hover:bg-red-50 rounded"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}


      {(tab === 'trackers' || tab === 'statuses' || tab === 'priorities') && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => openCreateMasterModal(tab as 'trackers' | 'statuses' | 'priorities')}
              className="bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 text-sm">
              {tab === 'trackers' ? '新規トラッカー' : tab === 'statuses' ? '新規ステータス' : '新規優先度'}
            </button>
          </div>

          <div className="bg-white rounded-lg shadow">
            {(() => {
              const list = tab === 'trackers' ? trackers : tab === 'statuses' ? statuses : priorities;
              if (list.length === 0) {
                return <div className="text-center py-8 text-gray-500">{tab === 'trackers' ? 'トラッカーが' : tab === 'statuses' ? 'ステータスが' : '優先度が'}登録されていません</div>;
              }
              return list.map((item: any, i: number) => {
                const isDragging = draggingIdx === i;
                const isDropTarget = dropIdx === i && draggingIdx !== i;
                const isDeleting = deletingIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, i)}
                    onDragEnd={handleDragEnd}
                    onDragOver={(e) => handleDragOver(e, i)}
                    onDrop={(e) => handleDrop(e, i, tab as 'trackers' | 'statuses' | 'priorities')}
                    className={[
                      'flex items-center justify-between px-5 py-3 transition-all',
                      i > 0 ? 'border-t' : '',
                      isDragging ? 'opacity-40 scale-95 shadow-lg' : 'animate-drop-in',
                      isDropTarget ? 'bg-sky-50 border-l-4 border-sky-500' : 'hover:bg-gray-50',
                      isDeleting ? 'animate-fade-out' : '',
                    ].filter(Boolean).join(' ')}
                  >
                    <div className="flex items-center gap-3 flex-grow">
                      <div className="p-1 -m-1 text-gray-400 hover:text-sky-500 cursor-grab active:cursor-grabbing">
                        <GripVertical className="w-4 h-4" />
                      </div>
                      <span>{item.name}</span>
                      {tab === 'trackers' && item.useInCalendar && (
                        <span className="text-xs text-sky-700 bg-sky-50 px-2 py-0.5 rounded">カレンダー</span>
                      )}
                      {tab === 'statuses' && item.isClosed && (
                        <span className="text-xs text-gray-400">(終了)</span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => openEditMasterModal(tab as 'trackers' | 'statuses' | 'priorities', item)} title="編集" className="p-1.5 text-sky-600 hover:bg-sky-50 rounded"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => setConfirmDelete({ type: tab, id: item.id, name: item.name })} title="削除" className="p-1.5 text-red-600 hover:bg-red-50 rounded"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {tab === 'time' && (
        <div className="max-w-lg">
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex items-center justify-between mb-6 border-b pb-4">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-sky-600" />
                <h2 className="text-lg font-semibold text-slate-800">営業時間・管理時刻設定</h2>
              </div>
              <button
                onClick={handleAddManagementTime}
                className="flex items-center gap-1 text-xs text-sky-600 hover:text-sky-700 font-medium px-2 py-1 bg-sky-50 rounded transition-colors"
              >
                <Plus className="w-3 h-3" />
                管理時刻を追加
              </button>
            </div>

            {timeMessage && <div className="mb-4 p-3 bg-green-50 text-green-700 rounded text-sm animate-drop-in">{timeMessage}</div>}
            {timeError && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm animate-drop-in">{timeError}</div>}

            {/* タイムライン縦並びレイアウト */}
            <div className="flex">
              {/* 左: ドット＋縦線 */}
              <div className="flex flex-col items-center mr-4">
                <div className="w-3 h-3 rounded-full bg-sky-500 mt-8 shrink-0" />
                <div className="w-0.5 bg-gray-200 flex-1 my-1" />
                {managementTimes.map((_, i) => (
                  <div key={i} className="contents">
                    <div className="w-3 h-3 rounded-full bg-amber-400 mt-1 shrink-0" />
                    <div className="w-0.5 bg-gray-200 flex-1 my-1" />
                  </div>
                ))}
                <div className="w-3 h-3 rounded-full bg-rose-500 mt-1 shrink-0" />
              </div>

              {/* 右: コンテンツ */}
              <div className="flex-1 min-w-0">
                {/* 開始時刻 */}
                <div className="mb-1">
                  <label className="block text-xs font-semibold text-sky-600 mb-1">開始時刻</label>
                  <CustomTimePicker value={startTime} onChange={v => setStartTime(v)} showFloatingLabel={false} size="small" />
                </div>

                {/* 換算時間[0] */}
                <div className="py-2 px-3 bg-gray-50 rounded-md my-2 flex items-center gap-3">
                  <span className="text-xs text-gray-500 whitespace-nowrap">換算時間</span>
                  <NumberInput
                    min="0"
                    step="1"
                    value={conversionTimes[0] ?? 0}
                    onChange={e => handleUpdateConversionTime(0, parseInt(e.target.value) || 0)}
                    size="small"
                    showFloatingLabel={false}
                    endAdornment="時間"
                    className="w-28"
                  />
                </div>

                {/* 管理時刻ループ */}
                {managementTimes.map((time, index) => (
                  <div key={index} className="animate-drop-in">
                    <div className="mb-1 group flex items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <label className="block text-xs font-semibold text-amber-600 mb-1">管理時刻</label>
                        <CustomTimePicker
                          value={time}
                          onChange={v => handleUpdateManagementTime(index, v)}
                          showFloatingLabel={false}
                          size="small"
                        />
                      </div>
                      <button
                        onClick={() => handleRemoveManagementTime(index)}
                        className="mt-6 p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-all opacity-0 group-hover:opacity-100"
                        title="削除"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* 換算時間[index+1] */}
                    <div className="py-2 px-3 bg-gray-50 rounded-md my-2 flex items-center gap-3">
                      <span className="text-xs text-gray-500 whitespace-nowrap">換算時間</span>
                      <NumberInput
                        min="0"
                        step="1"
                        value={conversionTimes[index + 1] ?? 0}
                        onChange={e => handleUpdateConversionTime(index + 1, parseInt(e.target.value) || 0)}
                        size="small"
                        showFloatingLabel={false}
                        endAdornment="時間"
                        className="w-28"
                      />
                    </div>
                  </div>
                ))}

                {/* 終了時刻 */}
                <div className="mt-1">
                  <label className="block text-xs font-semibold text-rose-600 mb-1">終了時刻</label>
                  <CustomTimePicker value={endTime} onChange={v => setEndTime(v)} showFloatingLabel={false} size="small" />
                </div>
              </div>
            </div>

            <div className="border-t pt-6 mt-6">
              <button
                onClick={handleSaveTimeSettings}
                disabled={timeLoading}
                className="w-full bg-sky-600 text-white px-4 py-2.5 rounded-md text-sm font-semibold hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-all flex justify-center items-center"
              >
                {timeLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />
                    保存中...
                  </>
                ) : '設定を保存'}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'email' && (
        <div className="max-w-xl">
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex items-center gap-2 mb-6 border-b pb-4">
              <Mail className="w-5 h-5 text-sky-600" />
              <h2 className="text-lg font-semibold text-slate-800">メール送信設定</h2>
            </div>

            {emailMessage && (
              <div className="mb-4 p-3 bg-green-50 text-green-700 rounded text-sm">{emailMessage}</div>
            )}
            {emailError && (
              <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm whitespace-pre-wrap">{emailError}</div>
            )}

            <p className="text-sm text-gray-600 mb-4">
              Amazon SES を API 経由で使うか、SMTP（本番の SES SMTP、またはローカルの Mailpit）を経由するかを選べます。送信元は用途ごとに分け、利用する送信経路に合わせてください。ローカル Mailpit の確認画面は http://localhost:8025 です。
            </p>

            <div className="space-y-4 mb-6">
              <div>
                <span className="block text-sm font-medium text-gray-700 mb-2">送信方式</span>
                <div className="flex flex-col gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="emailTransport"
                      checked={emailTransport === 'ses'}
                      onChange={() => setEmailTransport('ses')}
                      className="text-sky-600 focus:ring-sky-500"
                    />
                    <span className="text-sm">SES API（AWS SDK・従来方式）</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="emailTransport"
                      checked={emailTransport === 'smtp'}
                      onChange={() => setEmailTransport('smtp')}
                      className="text-sky-600 focus:ring-sky-500"
                    />
                    <span className="text-sm">SMTP（Amazon SES SMTP など）</span>
                  </label>
                </div>
              </div>

              <TextInput
                label="システム通知用送信元（任意）"
                type="email"
                value={emailFromOverride}
                onChange={(e) => setEmailFromOverride(e.target.value)}
                placeholder="空欄のときはサーバーの EMAIL_FROM を使用"
                disabled={!canInputField('admin.email-settings.fields.emailFrom')}
              />
              <p className="text-xs text-gray-500 -mt-2">
                アカウント作成・作業通知・テスト送信に使います。
              </p>
              <TextInput
                label="一斉配信用送信元（任意）"
                type="email"
                value={bulkEmailFromOverride}
                onChange={(e) => setBulkEmailFromOverride(e.target.value)}
                placeholder="空欄のときはシステム通知用送信元を使用"
                disabled={!canInputField('admin.email-settings.fields.bulkEmailFrom')}
              />
              <p className="text-xs text-gray-500 -mt-2">
                企業への一斉メール配信に使います。空欄のときはシステム通知用、それも空欄なら EMAIL_FROM を使います。
              </p>

              {emailTransport === 'smtp' && (
                <div className="border rounded-lg p-4 bg-gray-50 space-y-4">
                  <TextInput
                    label="SMTP ホスト *"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="例: email-smtp.ap-northeast-1.amazonaws.com"
                  />
                  <TextInput
                    label="ポート"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value.replace(/\D/g, '') || '587')}
                  />
                  <TextInput
                    label="SMTP ユーザー名 *"
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                  />
                  <TextInput
                    label={smtpPasswordSet ? 'SMTP パスワード（変更する場合のみ）' : 'SMTP パスワード *'}
                    type="password"
                    value={smtpPassword}
                    onChange={(e) => setSmtpPassword(e.target.value)}
                    placeholder={smtpPasswordSet ? '未入力のままなら現在のパスワードを維持' : ''}
                  />
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smtpSecure}
                      onChange={(e) => setSmtpSecure(e.target.checked)}
                      className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span className="text-sm text-gray-700">SSL/TLS（ポート 465 等で接続開始時から TLS）</span>
                  </label>
                  <p className="text-xs text-gray-500">
                    587 番・STARTTLS の場合はチェックを外し、SES の SMTP 認証情報に合わせてください。
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={handleSaveEmailSettings}
                disabled={emailLoading}
                className="w-full bg-sky-600 text-white px-4 py-2.5 rounded-md text-sm font-semibold hover:bg-sky-700 disabled:opacity-50"
              >
                {emailLoading ? '保存中…' : '設定を保存'}
              </button>
            </div>

            <div className="border-t pt-6">
              <h3 className="text-sm font-semibold text-slate-800 mb-3">テストメール送信</h3>
              <p className="text-xs text-gray-500 mb-3">保存済みの設定で 1 通送信します。送信元はシステム通知用です（先に「設定を保存」してください）。</p>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1">
                  <TextInput
                    label="宛先メールアドレス"
                    type="email"
                    value={testToEmail}
                    onChange={(e) => setTestToEmail(e.target.value)}
                    placeholder="test@example.com"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={handleSendTestEmail}
                    disabled={testSending || emailLoading}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-md text-sm font-medium bg-white border border-sky-600 text-sky-700 hover:bg-sky-50 disabled:opacity-50"
                  >
                    {testSending ? '送信中…' : 'テストメール送信'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'holidays' && <HolidaySettingsPanel user={user} />}
      {tab === 'notifications' && <AdminNotificationSettingsPanel user={user} />}

      {/* Master data modal (roles, trackers, statuses, priorities) */}
      <Modal
        isOpen={showMasterModal && !!masterType}
        onClose={closeMasterModal}
        title={editingMasterId ? `${getMasterListLabel()}編集` : `${getMasterListLabel()}登録`}
        footer={
          <>
            <button type="button" onClick={closeMasterModal} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors">
              キャンセル
            </button>
            <button type="submit" form="admin-master-form" className="px-4 py-2 text-sm font-medium text-white bg-sky-600 rounded-md hover:bg-sky-700 transition-colors">
              {editingMasterId ? '更新' : '作成'}
            </button>
          </>
        }
      >
        {masterError && <div className="bg-red-50 text-red-600 p-3 rounded mb-4 text-sm">{masterError}</div>}
        <form id="admin-master-form" onSubmit={handleSubmitMaster}>
          <div className="mb-4">
            <TextInput
              label="名前 *"
              value={masterName}
              onChange={(e) => setMasterName(e.target.value)}
              required
            />
          </div>

          {masterType === 'statuses' && (
            <div className="mb-4">
              <label className={`flex items-center gap-2 ${canInputField('admin.statuses.fields.isClosed') ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
                <input
                  type="checkbox"
                  checked={masterIsClosed}
                  onChange={(e) => setMasterIsClosed(e.target.checked)}
                  disabled={!canInputField('admin.statuses.fields.isClosed')}
                  className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="text-sm font-medium text-gray-700">終了</span>
              </label>
              <p className="text-xs text-gray-500 mt-1 ml-6">オンにすると完了扱いのステータスになります（カンバン列・チケット表示に反映）。</p>
            </div>
          )}

          {masterType === 'trackers' && (
            <div className="mb-4">
              <label className={`flex items-center gap-2 ${canInputField('admin.trackers.fields.useInCalendar') ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
                <input
                  type="checkbox"
                  checked={masterUseInCalendar}
                  onChange={(e) => setMasterUseInCalendar(e.target.checked)}
                  disabled={!canInputField('admin.trackers.fields.useInCalendar')}
                  className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="text-sm font-medium text-gray-700">カレンダーに使用</span>
              </label>
              <p className="text-xs text-gray-500 mt-1 ml-6">オンにすると、このトラッカーを使用するチケットがカレンダーに表示されます。</p>
            </div>
          )}

          {/* Role-specific isDefaultRole checkbox */}
          {masterType === 'roles' && (
            <div className="mb-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={masterIsDefaultRole}
                  onChange={(e) => setMasterIsDefaultRole(e.target.checked)}
                  className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="text-sm font-medium text-gray-700">初期ロール</span>
              </label>
              <p className="text-xs text-gray-500 mt-1 ml-6">プロジェクトのメンバー追加時に、ロール選択の初期値として使われます。複数のロールに設定できます。</p>
            </div>
          )}

          {masterType === 'roles' && masterRolePermissionRows.length > 0 && (
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">プロジェクト権限</label>
              <p className="text-xs text-gray-500 mb-2">プロジェクト内の機能・項目をこのロールで制御します（グループの権限設定とは別です）。</p>
              <PermissionMatrixEditor rows={masterRolePermissionRows} onChange={setMasterRolePermissionRows} />
            </div>
          )}

          {/* Role-specific status selection */}
          {masterType === 'roles' && (
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">利用可能なステータス</label>
              <div className="border rounded-md max-h-48 overflow-y-auto">
                {statuses.length > 0 ? (
                  statuses.map((s) => (
                    <label key={s.id} className="flex items-center px-3 py-2 hover:bg-gray-50 cursor-pointer border-b last:border-b-0">
                      <input type="checkbox" checked={masterStatusIds.includes(s.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setMasterStatusIds([...masterStatusIds, s.id]);
                          } else {
                            setMasterStatusIds(masterStatusIds.filter((id) => id !== s.id));
                          }
                        }}
                        className="mr-3 rounded border-gray-300 text-sky-600 focus:ring-sky-500" />
                      <span className="text-sm">{s.name}</span>
                      {s.isClosed && <span className="ml-2 text-xs text-gray-400">(終了)</span>}
                    </label>
                  ))
                ) : (
                  <div className="px-3 py-2 text-sm text-gray-500">ステータスがありません</div>
                )}
              </div>
            </div>
          )}

          {/* Workflow transition matrix */}
          {masterType === 'roles' && statuses.length > 0 && (
            <div className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-medium text-gray-700">ステータス遷移</label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => {
                    const matrixStatuses = masterStatusIds.length > 0
                      ? statuses.filter((s) => masterStatusIds.includes(s.id))
                      : statuses;
                    const set = new Set<string>();
                    matrixStatuses.forEach((from) => matrixStatuses.forEach((to) => {
                      if (from.id !== to.id) set.add(`${from.id}-${to.id}`);
                    }));
                    setMasterTransitions(set);
                  }} className="text-xs text-sky-600 hover:text-sky-800">全選択</button>
                  <button type="button" onClick={() => setMasterTransitions(new Set())}
                    className="text-xs text-gray-500 hover:text-gray-700">全解除</button>
                </div>
              </div>
              {(() => {
                const matrixStatuses = masterStatusIds.length > 0
                  ? statuses.filter((s) => masterStatusIds.includes(s.id))
                  : statuses;
                if (matrixStatuses.length === 0) {
                  return <p className="text-xs text-gray-400">利用可能なステータスを選択すると遷移マトリクスが表示されます</p>;
                }
                return (
              <div className="border rounded-md overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr>
                      <th className="border-b border-r px-2 py-2 bg-gray-50 text-left text-gray-600 sticky left-0 z-10 min-w-[100px]">
                        現在 ＼ 遷移先
                      </th>
                      {matrixStatuses.map((s) => (
                        <th key={s.id} className="border-b px-2 py-2 bg-gray-50 text-center text-gray-600 min-w-[60px]">
                          <div className="truncate max-w-[80px]" title={s.name}>{s.name}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrixStatuses.map((fromStatus) => (
                      <tr key={fromStatus.id} className="hover:bg-gray-50">
                        <td className="border-b border-r px-2 py-2 font-medium text-gray-700 bg-gray-50 sticky left-0 z-10">
                          {fromStatus.name}
                        </td>
                        {matrixStatuses.map((toStatus) => {
                          const key = `${fromStatus.id}-${toStatus.id}`;
                          const isSame = fromStatus.id === toStatus.id;
                          return (
                            <td key={toStatus.id} className={`border-b px-2 py-2 text-center ${isSame ? 'bg-gray-100' : ''}`}>
                              {isSame ? (
                                <span className="text-gray-300">-</span>
                              ) : (
                                <input
                                  type="checkbox"
                                  checked={masterTransitions.has(key)}
                                  onChange={(e) => {
                                    const next = new Set(masterTransitions);
                                    if (e.target.checked) {
                                      next.add(key);
                                    } else {
                                      next.delete(key);
                                    }
                                    setMasterTransitions(next);
                                  }}
                                  className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                                />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
                );
              })()}
              <p className="text-xs text-gray-400 mt-1">行: 現在のステータス、列: 遷移先のステータス（利用可能なステータスのみ表示）</p>
            </div>
          )}

        </form>
      </Modal>

      {/* Group detail modal */}
      <Modal
        isOpen={!!selectedGroup}
        onClose={() => setSelectedGroup(null)}
        title={selectedGroup?.name || 'グループ詳細'}
      >
        {selectedGroup && (
          <>
            <div className="text-sm mb-2">
              <span className="text-gray-500">登録日:</span>
              <span className="ml-2">{new Date(selectedGroup.createdAt).toLocaleDateString('ja-JP')}</span>
            </div>
            <div className="text-sm mb-2">
              <span className="text-gray-500">権限設定:</span>
              <span className="ml-2">
                {selectedGroup.permissionSet?.name
                  || (selectedGroup.parents && selectedGroup.parents.length > 0 ? '継承（親グループ）' : '未割当')}
              </span>
            </div>
            <div className="text-sm mb-2">
              <span className="text-gray-500">親グループ:</span>
              <span className="ml-2">
                {selectedGroup.parents && selectedGroup.parents.length > 0
                  ? selectedGroup.parents.map((p) => p.name).join(', ')
                  : 'なし'}
              </span>
            </div>
            <div className="text-sm mb-2">
              <span className="text-gray-500">子グループ:</span>
              <span className="ml-2">
                {selectedGroup.children && selectedGroup.children.length > 0
                  ? selectedGroup.children.map((c) => c.name).join(', ')
                  : 'なし'}
              </span>
            </div>
            <div className="border-t pt-4">
              <h3 className="text-sm font-semibold text-gray-700 mb-2">メンバー ({selectedGroup.members?.length || 0})</h3>
              {selectedGroup.members && selectedGroup.members.length > 0 ? (
                <div className="space-y-1">
                  {selectedGroup.members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between px-3 py-2 rounded border text-sm">
                      <span>{m.user.lastName} {m.user.firstName}</span>
                      <span className="text-gray-400 text-xs">{m.user.email}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-400">メンバーがいません</p>
              )}
            </div>
          </>
        )}
      </Modal>

      {/* Group create/edit modal */}
      <Modal
        isOpen={showGroupModal}
        onClose={closeGroupModal}
        title={editingGroupId ? 'グループ編集' : 'グループ登録'}
        footer={
          <>
            <button type="button" onClick={closeGroupModal}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors">キャンセル</button>
            <button type="submit" form="admin-group-form" className="px-4 py-2 text-sm font-medium text-white bg-sky-600 rounded-md hover:bg-sky-700 transition-colors">
              {editingGroupId ? '更新' : '作成'}
            </button>
          </>
        }
      >
        {groupError && <div className="bg-red-50 text-red-600 p-3 rounded mb-4 text-sm">{groupError}</div>}
        <form id="admin-group-form" onSubmit={handleSubmitGroup}>
          <div className="mb-4">
            <TextInput
              label="グループ名 *"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              required
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">権限設定</label>
            <select
              value={groupPermissionSetId}
              onChange={(e) => setGroupPermissionSetId(e.target.value === '' ? '' : Number(e.target.value))}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
            >
              <option value="">未割当（親から継承）</option>
              {permissionSets.map((ps) => (
                <option key={ps.id} value={ps.id}>{ps.name}</option>
              ))}
            </select>
          </div>
          <div className="mb-4">
            <label className={`block text-sm font-medium text-gray-700 mb-2 ${canInputField('admin.groups.fields.parentGroups') ? '' : 'opacity-60'}`}>
              親グループ
            </label>
            <div className={`border rounded-md max-h-36 overflow-y-auto ${!canInputField('admin.groups.fields.parentGroups') ? 'opacity-60' : ''}`}>
              {hierarchyCandidateGroups.length === 0 ? (
                <p className="px-3 py-2 text-sm text-gray-400">候補がありません</p>
              ) : (
                hierarchyCandidateGroups.map((g) => (
                  <label
                    key={g.id}
                    className={`flex items-center px-3 py-2 border-b last:border-b-0 ${canInputField('admin.groups.fields.parentGroups') ? 'hover:bg-gray-50 cursor-pointer' : 'cursor-not-allowed'}`}
                  >
                    <input
                      type="checkbox"
                      checked={groupParentIds.includes(g.id)}
                      onChange={() => toggleGroupParent(g.id)}
                      disabled={!canInputField('admin.groups.fields.parentGroups')}
                      className="mr-3 rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span className="text-sm">{g.name}</span>
                  </label>
                ))
              )}
            </div>
            <p className="text-xs text-gray-400 mt-1">{groupParentIds.length} 件選択中</p>
          </div>
          <div className="mb-4">
            <label className={`block text-sm font-medium text-gray-700 mb-2 ${canInputField('admin.groups.fields.childGroups') ? '' : 'opacity-60'}`}>
              子グループ
            </label>
            <div className={`border rounded-md max-h-36 overflow-y-auto ${!canInputField('admin.groups.fields.childGroups') ? 'opacity-60' : ''}`}>
              {hierarchyCandidateGroups.length === 0 ? (
                <p className="px-3 py-2 text-sm text-gray-400">候補がありません</p>
              ) : (
                hierarchyCandidateGroups.map((g) => (
                  <label
                    key={g.id}
                    className={`flex items-center px-3 py-2 border-b last:border-b-0 ${canInputField('admin.groups.fields.childGroups') ? 'hover:bg-gray-50 cursor-pointer' : 'cursor-not-allowed'}`}
                  >
                    <input
                      type="checkbox"
                      checked={groupChildIds.includes(g.id)}
                      onChange={() => toggleGroupChild(g.id)}
                      disabled={!canInputField('admin.groups.fields.childGroups')}
                      className="mr-3 rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span className="text-sm">{g.name}</span>
                  </label>
                ))
              )}
            </div>
            <p className="text-xs text-gray-400 mt-1">{groupChildIds.length} 件選択中</p>
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">メンバー</label>
            <div className="border rounded-md max-h-48 overflow-y-auto">
              {users.map((u) => (
                <label key={u.id} className="flex items-center px-3 py-2 hover:bg-gray-50 cursor-pointer border-b last:border-b-0">
                  <input type="checkbox" checked={groupMemberIds.includes(u.id)}
                    onChange={() => toggleGroupMember(u.id)}
                    className="mr-3 rounded border-gray-300 text-sky-600 focus:ring-sky-500" />
                  <span className="text-sm">{u.lastName} {u.firstName}</span>
                  <span className="text-xs text-gray-400 ml-2">{u.email}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-1">{groupMemberIds.length} 名選択中</p>
          </div>
        </form>
      </Modal>

      {/* User create/edit modal */}
      <Modal
        isOpen={showUserModal}
        onClose={closeUserModal}
        title={editingUserId ? 'ユーザー編集' : 'ユーザー登録'}
        footer={
          <>
            <button type="button" onClick={closeUserModal}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors">キャンセル</button>
            <button type="submit" form="admin-user-form" className="px-4 py-2 text-sm font-medium text-white bg-sky-600 rounded-md hover:bg-sky-700 transition-colors">
              {editingUserId ? '更新' : '作成'}
            </button>
          </>
        }
      >
        {userError && <div className="bg-red-50 text-red-600 p-3 rounded mb-4 text-sm">{userError}</div>}
        <form id="admin-user-form" onSubmit={handleSubmitUser}>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <TextInput
              label="姓 *"
              value={userLastName}
              onChange={(e) => setUserLastName(e.target.value)}
              required
            />
            <TextInput
              label="名 *"
              value={userFirstName}
              onChange={(e) => setUserFirstName(e.target.value)}
              required
            />
          </div>
          <div className="mb-4">
            <TextInput
              label="メールアドレス *"
              type="email"
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
              required
            />
          </div>
          {editingUserId && (
            <div className="mb-4">
              <TextInput
                label="パスワード（変更する場合のみ入力）"
                type="password"
                value={userPassword}
                onChange={(e) => setUserPassword(e.target.value)}
              />
            </div>
          )}
          {!editingUserId && (
            <p className="mb-4 text-xs text-gray-500">
              仮パスワードは自動生成され、ユーザーのメールアドレスへ通知されます。
            </p>
          )}
          <div className="mb-4">
            <label className="flex items-center cursor-pointer">
              <input type="checkbox" checked={userIsAdmin} onChange={(e) => setUserIsAdmin(e.target.checked)}
                className="mr-2 rounded border-gray-300 text-sky-600 focus:ring-sky-500" />
              <span className="text-sm font-medium text-gray-700">システム管理者</span>
            </label>
          </div>
          <div className="mb-4">
            <Combobox
              options={groups.map((g) => ({ value: g.id, label: g.name }))}
              value={userGroupIds}
              onChange={(val: (string | number)[]) => setUserGroupIds(val.map(Number))}
              label="グループ"
              isMulti
              showFloatingLabel
            />
          </div>
        </form>
      </Modal>

      <ConfirmationModal
        isOpen={!!confirmDelete}
        title={confirmDelete?.type === 'users' ? 'ユーザーの削除' : confirmDelete?.type === 'groups' ? 'グループの削除' : 'データの削除'}
        message={`${confirmDelete?.name} を削除しますか？この操作は取り消せません。`}
        onConfirm={() => {
          if (!confirmDelete) return;
          if (confirmDelete.type === 'groups') {
            handleDeleteGroup(confirmDelete.id);
          } else {
            handleDeleteItem(confirmDelete.type, confirmDelete.id);
          }
        }}
        onCancel={() => setConfirmDelete(null)}
        variant="danger"
      />

      <ConfirmationModal
        isOpen={!!confirmUserStatus}
        title={confirmUserStatus?.nextStatus === 'inactive' ? 'ユーザーの無効化' : 'ユーザーの有効化'}
        message={
          confirmUserStatus
            ? `${confirmUserStatus.name} を${confirmUserStatus.nextStatus === 'inactive' ? '無効化' : '有効化'}しますか？`
            : ''
        }
        onConfirm={() => {
          if (!confirmUserStatus) return;
          handleUpdateUserStatus(confirmUserStatus.id, confirmUserStatus.nextStatus);
        }}
        onCancel={() => setConfirmUserStatus(null)}
        variant="info"
      />

      <ConfirmationModal
        isOpen={!!confirmResendEmail}
        title="登録メールの再送"
        message={
          confirmResendEmail
            ? `${confirmResendEmail.name} に仮パスワードを更新して登録メールを再送します。よろしいですか？`
            : ''
        }
        onConfirm={() => {
          if (!confirmResendEmail) return;
          handleResendRegistrationEmail(confirmResendEmail.id);
        }}
        onCancel={() => setConfirmResendEmail(null)}
        variant="info"
      />
    </div>
  );
}

