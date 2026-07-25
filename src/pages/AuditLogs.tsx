import React, { useEffect, useState } from 'react';
import { 
  Loader2, 
  RefreshCw, 
  AlertCircle, 
  Search, 
  Clock, 
  ShieldCheck, 
  Database, 
  Filter, 
  Calendar, 
  User, 
  Eye, 
  RotateCcw 
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import PageHeader from '../components/PageHeader';

interface AuditLog {
  id: string;
  timestamp: string;
  user_id?: string;
  user_email?: string;
  user_name?: string;
  action: string;
  details: string;
  ip_address?: string;
  user_agent?: string;
  context?: string;
  payload?: string;
}

interface DBUser {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

export default function AuditLogs() {
  const { error } = useToast();
  const { t } = useLanguage();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Advanced Filter Settings state
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedUserEmail, setSelectedUserEmail] = useState('');
  const [selectedActionType, setSelectedActionType] = useState('');

  // Active / Applied filters representation
  const [appliedFilters, setAppliedFilters] = useState({
    startDate: '',
    endDate: '',
    userEmail: '',
    action: ''
  });

  // Users container for dropdown selector on VIP Audit logs
  const [usersList, setUsersList] = useState<DBUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [filtering, setFiltering] = useState(false);

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, appliedFilters]);

  const fetchUsers = async () => {
    setUsersLoading(true);
    try {
      const { data } = await api.get('/admin/users');
      setUsersList(data.data || []);
    } catch (err: any) {
      console.error('Failed to load user list for drop-down filter:', err);
    } finally {
      setUsersLoading(false);
    }
  };

  const fetchLogs = async (silent = false, customParams?: any) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const { data } = await api.get('/admin/audit-logs', { params: customParams });
      // Sort logs descending by timestamp
      const sorted = (data.data || []).sort((a: AuditLog, b: AuditLog) => {
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      });
      setLogs(sorted);
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to pull system audit logs'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLogs();
    fetchUsers();
  }, []);

  const handleApplyFilters = async () => {
    setFiltering(true);
    const params: any = {};
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    if (selectedUserEmail) params.userEmail = selectedUserEmail;
    if (selectedActionType) params.action = selectedActionType;

    try {
      await fetchLogs(true, params);
      setAppliedFilters({
        startDate,
        endDate,
        userEmail: selectedUserEmail,
        action: selectedActionType
      });
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to apply audit filters'));
    } finally {
      setFiltering(false);
    }
  };

  const handleResetFilters = async () => {
    setStartDate('');
    setEndDate('');
    setSelectedUserEmail('');
    setSelectedActionType('');

    setFiltering(true);
    try {
      await fetchLogs(true);
      setAppliedFilters({
        startDate: '',
        endDate: '',
        userEmail: '',
        action: ''
      });
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to reset audit filters'));
    } finally {
      setFiltering(false);
    }
  };

  const filteredLogs = logs.filter((log) => {
    const term = searchQuery.toLowerCase();
    return (
      log.action.toLowerCase().includes(term) ||
      log.details.toLowerCase().includes(term) ||
      (log.user_email && log.user_email.toLowerCase().includes(term)) ||
      (log.user_name && log.user_name.toLowerCase().includes(term))
    );
  });

  const totalItems = filteredLogs.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedLogs = filteredLogs.slice(startIndex, startIndex + itemsPerPage);

  const getActionBadge = (action: string) => {
    const act = action.toLowerCase();
    if (act.includes('delete')) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-600 border border-rose-100 uppercase">
          {t('Delete')}
        </span>
      );
    }
    if (act.includes('create') || act.includes('add')) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-100 uppercase">
          {t('Create')}
        </span>
      );
    }
    if (act.includes('update') || act.includes('edit')) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-600 border border-amber-100 uppercase">
          {t('Update')}
        </span>
      );
    }
    if (act.includes('login') || act.includes('auth')) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-600 border border-blue-100 uppercase">
          {t('Auth')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 uppercase">
        {action}
      </span>
    );
  };

  const formatTimestamp = (isoString: string) => {
    try {
      const dt = new Date(isoString);
      return dt.toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch {
      return isoString;
    }
  };

  const PREDEFINED_ACTIONS = [
    { value: 'auth.login', label: t('Login Session') },
    { value: 'auth.logout', label: t('Logout Session') },
    { value: 'user.update_profile', label: t('Update Profile') },
    { value: 'employee.create', label: t('Create Employee') },
    { value: 'employee.update', label: t('Update Employee') },
    { value: 'employee.delete', label: t('Delete Employee') },
    { value: 'form.create', label: t('Create Form Template') },
    { value: 'form.update', label: t('Update Form Template') },
    { value: 'fragment.create', label: t('Add Form Field') },
    { value: 'fragment.update', label: t('Update Form Field') },
    { value: 'fragment.reorder', label: t('Reorder Fields') },
    { value: 'fragment.delete', label: t('Delete Form Field') },
    { value: 'profile.create', label: t('Create Student Profile') },
    { value: 'profile.update', label: t('Update Student Profile') },
    { value: 'profile.delete', label: t('Delete Student Profile') }
  ];

  if (loading && !refreshing && !filtering) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-2.5">
        <Loader2 size={36} className="text-indigo-600 animate-spin" />
        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{t('Compiling activities log...')}</span>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={t("System Audit Logs")}
        breadcrumbs={[
          { label: 'Home', href: '/dashboard' },
          { label: t('Audit Log') }
        ]}
      />

      {/* Premium Advanced Filters Control Center */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 mb-6 shadow-sm select-none animate-fade-in relative">
        <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Filter size={16} className="text-indigo-600" />
            <span className="text-sm font-bold text-slate-700">{t('Activity Filters')}</span>
            {(appliedFilters.startDate || appliedFilters.endDate || appliedFilters.userEmail || appliedFilters.action) && (
              <span className="ml-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-600 border border-emerald-100">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                {t('Active')}
              </span>
            )}
          </div>
          
          {(appliedFilters.startDate || appliedFilters.endDate || appliedFilters.userEmail || appliedFilters.action) && (
            <button
              onClick={handleResetFilters}
              disabled={filtering}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
            >
              {t('Clear Filters')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4.5">
          {/* 1. Date Range Widget */}
          <div className="col-span-12 md:col-span-5 flex flex-col gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Calendar size={12} />
              {t('Date Range')}
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div className="relative">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-[40px] px-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-700 outline-none transition-all cursor-pointer shadow-sm animate-fade-in"
                  title={t('Start Date')}
                />
                <span className="absolute right-2 top-1.5 text-[8px] font-black text-slate-400 select-none uppercase pointer-events-none bg-slate-50 border border-slate-150 rounded px-1">
                  {t('From')}
                </span>
              </div>
              <div className="relative">
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full h-[40px] px-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-700 outline-none transition-all cursor-pointer shadow-sm animate-fade-in"
                  title={t('End Date')}
                />
                <span className="absolute right-2 top-1.5 text-[8px] font-black text-slate-400 select-none uppercase pointer-events-none bg-slate-50 border border-slate-150 rounded px-1">
                  {t('To')}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Specific System User Dropdown */}
          <div className="col-span-12 sm:col-span-6 md:col-span-4 flex flex-col gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <User size={12} />
              {t('Authorized User')}
            </span>
            <select
              value={selectedUserEmail}
              onChange={(e) => setSelectedUserEmail(e.target.value)}
              disabled={usersLoading}
              className="w-full h-[40px] px-3 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-700 outline-none transition-all cursor-pointer shadow-sm"
            >
              <option value="">{t('All Users')}</option>
              {usersList.map((usr) => (
                <option key={usr.id} value={usr.email}>
                  {usr.full_name} ({usr.email})
                </option>
              ))}
            </select>
          </div>

          {/* 3. Action Type select menu */}
          <div className="col-span-12 sm:col-span-6 md:col-span-3 flex flex-col gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Eye size={12} />
              {t('Action Type')}
            </span>
            <select
              value={selectedActionType}
              onChange={(e) => setSelectedActionType(e.target.value)}
              className="w-full h-[40px] px-3 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-700 outline-none transition-all cursor-pointer shadow-sm"
            >
              <option value="">{t('All Actions')}</option>
              {PREDEFINED_ACTIONS.map((act) => (
                <option key={act.value} value={act.value}>
                  {act.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 4. Reset & Apply actions */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 mt-5 pt-4 border-t border-slate-100">
          <button
            onClick={handleResetFilters}
            disabled={filtering || refreshing}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-0 h-10 px-4 border border-slate-200 hover:border-slate-300 disabled:opacity-50 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white shadow-sm hover:shadow active:scale-95 transition-all rounded-xl cursor-pointer flex items-center justify-center gap-2 select-none"
          >
            <RotateCcw size={12} />
            {t('Reset Filters')}
          </button>
          
          <button
            onClick={handleApplyFilters}
            disabled={filtering || refreshing}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-0 h-10 px-5.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm hover:shadow active:scale-95 transition-all rounded-xl cursor-pointer flex items-center justify-center gap-2 select-none"
          >
            {filtering ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                {t('Filtering...')}
              </>
            ) : (
              <>
                <Filter size={12} />
                {t('Apply Filters')}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Keyword Search & Refresh Panel */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 mb-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-400">
            <Search size={16} />
          </span>
          <input
            type="text"
            placeholder={t("Search results user, context, detail...")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400 min-h-[44px]"
          />
        </div>

        <button
          onClick={() => {
            const params: any = {};
            if (appliedFilters.startDate) params.startDate = appliedFilters.startDate;
            if (appliedFilters.endDate) params.endDate = appliedFilters.endDate;
            if (appliedFilters.userEmail) params.userEmail = appliedFilters.userEmail;
            if (appliedFilters.action) params.action = appliedFilters.action;
            fetchLogs(true, params);
          }}
          disabled={refreshing || filtering}
          className="inline-flex items-center gap-2 px-4 py-2.5 border border-slate-200 hover:border-slate-300 disabled:opacity-50 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white shadow-sm hover:shadow active:scale-95 transition-all rounded-xl cursor-pointer min-h-[44px] justify-center"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          {t('Refresh Trail')}
        </button>
      </div>

      {/* Filtering loading overlay or Empty State or Logs table */}
      {filtering ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-20 text-center flex flex-col items-center justify-center gap-3 shadow-sm">
          <Loader2 size={32} className="text-indigo-600 animate-spin" />
          <h3 className="text-sm font-bold text-slate-700">{t('Applying Filters...')}</h3>
          <p className="text-xs text-slate-400 font-semibold">{t('Refreshing security logs securely with current parameters.')}</p>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-12 text-center flex flex-col items-center justify-center gap-4 shadow-sm animate-fade-in animate-duration-300">
          <div className="w-12 h-12 rounded-full bg-slate-50 flex items-center justify-center text-slate-400">
            <Database size={22} className="opacity-75" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-700">
              {appliedFilters.startDate || appliedFilters.endDate || appliedFilters.userEmail || appliedFilters.action
                ? t('No logs matching active filters') 
                : t('No matching activities')}
            </h3>
            <p className="text-xs text-slate-400 font-semibold mt-1">
              {appliedFilters.startDate || appliedFilters.endDate || appliedFilters.userEmail || appliedFilters.action
                ? t('Try adjusting your date range, selected user, or action type to find matching log logs.')
                : t('There are no actions logged currently matching your search query.')}
            </p>
          </div>
          {(appliedFilters.startDate || appliedFilters.endDate || appliedFilters.userEmail || appliedFilters.action) && (
            <button
              onClick={handleResetFilters}
              className="mt-2 h-9 px-4 border border-indigo-200 text-indigo-600 text-xs font-bold hover:bg-slate-50 rounded-xl transition-all cursor-pointer flex items-center gap-2 select-none"
            >
              <RotateCcw size={12} />
              {t('Clear Filters')}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* A. Desktop layout: Table view for wider screens (>= 768px) */}
          <div className="hidden md:block bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden animate-fade-in animate-duration-300">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm text-slate-500">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-400 select-none">
                  <tr>
                    <th className="px-6 py-3.5 font-bold">{t('Timestamp')}</th>
                    <th className="px-6 py-3.5 font-bold">{t('User Context')}</th>
                    <th className="px-6 py-3.5 font-bold">{t('Action')}</th>
                    <th className="px-6 py-3.5 font-bold">{t('Description Details')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedLogs.map((log) => (
                    <React.Fragment key={log.id}>
                      <tr 
                        className="hover:bg-slate-50/40 transition-colors cursor-pointer"
                        onClick={() => setExpandedLogId(expandedLogId === log.id ? null : log.id)}
                      >
                        <td className="px-6 py-4.5 whitespace-nowrap text-xs font-semibold text-slate-500 font-mono">
                          <div className="flex items-center gap-2">
                             <Clock size={13} className="text-slate-300" />
                            {formatTimestamp(log.timestamp)}
                          </div>
                        </td>
                        <td className="px-6 py-4.5 whitespace-nowrap">
                          {log.user_email ? (
                            <div className="flex flex-col">
                              <span className="text-xs font-bold text-slate-700 leading-tight">
                                {log.user_name || t('System Operator')}
                              </span>
                              <span className="text-[10px] font-semibold text-slate-400 leading-tight mt-0.5 font-mono">
                                {log.user_email}
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-xs text-amber-600 font-bold bg-amber-50 border border-amber-100/50 rounded-lg px-2 py-0.5 w-fit">
                              <ShieldCheck size={12} />
                              {t('Anonymous')}
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-4.5 whitespace-nowrap">
                          {getActionBadge(log.action)}
                        </td>
                        <td className="px-6 py-4.5 text-xs font-bold text-slate-600 leading-relaxed max-w-md break-words">
                          <div className="flex items-start justify-between gap-2">
                            <span>{log.details}</span>
                            <span className="text-[10px] font-black text-indigo-600 uppercase tracking-wider bg-indigo-50/50 border border-indigo-100 px-1.5 py-0.5 rounded-md hover:bg-indigo-100/40 shrink-0 select-none">
                              {expandedLogId === log.id ? t('Hide') : t('Inspect')}
                            </span>
                          </div>
                        </td>
                      </tr>
                      {expandedLogId === log.id && (
                        <tr className="bg-slate-50/50">
                          <td colSpan={4} className="px-6 py-4 border-b border-slate-100">
                            <div className="flex flex-col gap-3 font-mono text-[11px] text-slate-500 max-w-4xl animate-fade-in">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
                                <div>
                                  <span className="font-bold text-slate-400 uppercase tracking-wider block text-[9px] mb-1">{t('Event Unique ID')}</span>
                                  <span className="text-indigo-600 font-semibold select-all break-all">{log.id}</span>
                                </div>
                                <div>
                                  <span className="font-bold text-slate-400 uppercase tracking-wider block text-[9px] mb-1">{t('IP Address')}</span>
                                  <span className="text-slate-700 font-semibold">{log.ip_address || '127.0.0.1'}</span>
                                </div>
                                <div className="md:col-span-2">
                                  <span className="font-bold text-slate-400 uppercase tracking-wider block text-[9px] mb-1">{t('Client User Agent')}</span>
                                  <span className="text-slate-600 font-semibold break-all">{log.user_agent || 'System / Direct'}</span>
                                </div>
                                {log.context && (
                                  <div className="md:col-span-2">
                                    <span className="font-bold text-slate-400 uppercase tracking-wider block text-[9px] mb-1">{t('Execution Context')}</span>
                                    <pre className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 overflow-x-auto text-slate-600 font-mono text-[10px] whitespace-pre-wrap leading-relaxed">{log.context}</pre>
                                  </div>
                                )}
                                {log.payload && (
                                  <div className="md:col-span-2">
                                    <span className="font-bold text-slate-400 uppercase tracking-wider block text-[9px] mb-1">{t('Involved Changed Payload')}</span>
                                    <pre className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 overflow-x-auto text-slate-600 font-mono text-[10px] whitespace-pre-wrap leading-relaxed">{log.payload}</pre>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* B. Mobile layout: Standalone separated cards for phone view (< 768px) */}
          <div className="block md:hidden flex flex-col gap-4 animate-fade-in animate-duration-300">
            {paginatedLogs.map((log) => (
              <div 
                key={log.id} 
                className="bg-white border border-slate-200/85 rounded-2xl p-4.5 flex flex-col gap-3.5 shadow-sm hover:shadow transition-all duration-200"
              >
                <div className="flex items-center justify-between gap-2.5 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 font-mono">
                    <Clock size={13} className="text-slate-300" />
                    {formatTimestamp(log.timestamp)}
                  </div>
                  <div>
                    {getActionBadge(log.action)}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 bg-slate-50/60 p-3 rounded-xl border border-slate-100">
                  <span className="text-[9px] uppercase font-bold tracking-wider text-slate-400 block pb-0.5">{t('User Context')}</span>
                  {log.user_email ? (
                    <div className="flex flex-col">
                      <span className="text-xs font-black text-slate-700">
                        {log.user_name || t('System Operator')}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400 break-all select-all mt-0.5 animate-fade-in font-mono">
                        {log.user_email}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-[10px] text-amber-600 font-bold bg-amber-50 border border-amber-100/50 rounded-lg px-2 py-0.5 w-fit">
                      <ShieldCheck size={11} />
                      {t('Anonymous')}
                    </div>
                  )}
                </div>

                <div className="bg-white/50 px-1">
                  <span className="text-[9px] uppercase font-bold tracking-wider text-slate-400 block mb-1">{t('Details')}</span>
                  <p className="text-xs font-bold text-slate-600 leading-relaxed break-words">{log.details}</p>
                </div>

                {/* Mobile Expandable audit inspector toggler */}
                <button
                  type="button"
                  onClick={() => setExpandedLogId(expandedLogId === log.id ? null : log.id)}
                  className="w-full text-center py-2.5 border border-dashed border-slate-200 hover:border-indigo-300 text-[10px] font-black uppercase tracking-wider text-indigo-600 rounded-xl transition-all cursor-pointer bg-slate-50/40"
                >
                  {expandedLogId === log.id ? t('Hide Audit Details') : t('Inspect Audit Details')}
                </button>

                {expandedLogId === log.id && (
                  <div className="flex flex-col gap-3 font-mono text-[10px] bg-slate-50/80 p-3.5 rounded-xl border border-slate-200 mt-1 animate-fade-in text-slate-500">
                    <div>
                      <span className="font-bold text-slate-400 uppercase tracking-wider block text-[8px] pb-0.5">{t('Event Unique ID')}</span>
                      <span className="text-indigo-600 font-semibold select-all break-all">{log.id}</span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-400 uppercase tracking-wider block text-[8px] pb-0.5">{t('IP Address')}</span>
                      <span className="text-slate-700 font-semibold">{log.ip_address || '127.0.0.1'}</span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-400 uppercase tracking-wider block text-[8px] pb-0.5">{t('User Agent')}</span>
                      <span className="text-slate-600 font-semibold break-all leading-normal">{log.user_agent || 'System / Direct'}</span>
                    </div>
                    {log.context && (
                      <div>
                        <span className="font-bold text-slate-400 uppercase tracking-wider block text-[8px] pb-0.5">{t('Context')}</span>
                        <pre className="bg-white p-2.5 rounded border border-slate-200/60 overflow-x-auto whitespace-pre-wrap text-[9px] text-slate-600 leading-normal">{log.context}</pre>
                      </div>
                    )}
                    {log.payload && (
                      <div>
                        <span className="font-bold text-slate-400 uppercase tracking-wider block text-[8px] pb-0.5">{t('Payload')}</span>
                        <pre className="bg-white p-2.5 rounded border border-slate-200/60 overflow-x-auto whitespace-pre-wrap text-[9px] text-slate-600 leading-normal">{log.payload}</pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* C. Interactive Pagination Component */}
          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-6 pt-4 border-t border-slate-100 select-none">
              <span className="text-xs font-semibold text-slate-400">
                {t('Showing')} <span className="font-bold text-slate-700">{startIndex + 1}</span> {t('to')}{' '}
                <span className="font-bold text-slate-700">{Math.min(currentPage * itemsPerPage, totalItems)}</span> {t('of')}{' '}
                <span className="font-bold text-slate-700">{totalItems}</span> {t('entries')}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(1)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-xs font-bold text-slate-600 rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  {t('First')}
                </button>
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-xs font-bold text-slate-600 rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  {t('Previous')}
                </button>
                
                {Array.from({ length: totalPages }).map((_, idx) => {
                  const page = idx + 1;
                  if (page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1) {
                    return (
                      <button
                        key={page}
                        onClick={() => setCurrentPage(page)}
                        className={`w-8 h-8 rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer border ${
                          currentPage === page
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {page}
                      </button>
                    );
                  }
                  if (page === 2 || page === totalPages - 1) {
                    return <span key={page} className="text-xs text-slate-400 px-1 font-bold">...</span>;
                  }
                  return null;
                })}

                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-xs font-bold text-slate-600 rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  {t('Next')}
                </button>
                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(totalPages)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-xs font-bold text-slate-600 rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  {t('Last')}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
