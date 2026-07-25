import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Search, Plus, Trash2, Edit2, Loader2, ArrowLeftRight, UserCheck, Sliders, Eye, X, ShieldCheck, Mail, Calendar, User } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import PageHeader from '../components/PageHeader';
import DataTable, { ColumnDefinition } from '../components/DataTable';
import DeleteConfirmModal from '../components/Modal';

export default function EmployeesList() {
  const { success, error } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useLanguage();

  // Search and status local states
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'All');

  // Employee Form template state to show pretty labels in view popup
  const [formTemplate, setFormTemplate] = useState<any>(null);
  const [viewingEmployee, setViewingEmployee] = useState<any>(null);

  // Deletion modal state
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteName, setDeleteName] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Debounced search trigger (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      const newParams = new URLSearchParams(searchParams);
      if (searchTerm.trim() !== '') {
        newParams.set('search', searchTerm.trim());
      } else {
        newParams.delete('search');
      }
      setSearchParams(newParams);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadEmployeesAndTemplate = async () => {
    setLoading(true);
    try {
      const searchVal = searchParams.get('search') || '';
      const statusVal = searchParams.get('status') || '';
      
      let endpoint = '/admin/employees';
      const params: string[] = [];
      if (searchVal) params.push(`search=${encodeURIComponent(searchVal)}`);
      if (statusVal && statusVal !== 'All') params.push(`status=${encodeURIComponent(statusVal.toLowerCase())}`);
      
      if (params.length > 0) {
         endpoint += '?' + params.join('&');
      }

      const [empRes, formRes] = await Promise.all([
        api.get(endpoint),
        api.get('/admin/employee-form').catch(() => null)
      ]);

      const sorted = (empRes.data.data || []).sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setEmployees(sorted);

      if (formRes && formRes.data?.success) {
        setFormTemplate(formRes.data.data);
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to fetch employee accounts'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEmployeesAndTemplate();
  }, [searchParams]);

  const handleStatusChange = (val: string) => {
    setStatusFilter(val);
    const newParams = new URLSearchParams(searchParams);
    if (val !== 'All') {
      newParams.set('status', val);
    } else {
      newParams.delete('status');
    }
    setSearchParams(newParams);
  };

  const triggerDelete = (id: string, name: string) => {
    setDeleteId(id);
    setDeleteName(name);
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    setIsDeleting(true);
    try {
      await api.delete(`/admin/employees/${deleteId}`);
      success(t('Employee deleted.'));
      setDeleteId(null);
      loadEmployeesAndTemplate(); // Invalidate list
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to delete employee accounts'));
    } finally {
      setIsDeleting(false);
    }
  };

  const columns: ColumnDefinition[] = [
    {
      header: t('Full Name'),
      accessor: 'full_name',
      render: (row) => (
        <div className="flex items-center gap-3.5 font-semibold text-slate-800 select-none py-1">
          {row.photo_url ? (
            <div className="w-12 h-12 rounded-full overflow-hidden border border-slate-900/10 shadow-sm shadow-slate-100 shrink-0">
              <img
                src={row.photo_url}
                alt={row.full_name}
                className="w-full h-full object-cover filter brightness-[1.01] contrast-[1.02]"
                referrerPolicy="no-referrer"
              />
            </div>
          ) : (
            <div className="w-12 h-12 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 text-sm font-bold shrink-0 shadow-sm">
              {row.full_name?.split(/\s+/).map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}
            </div>
          )}
          <span 
            onClick={() => setViewingEmployee(row)}
            className="truncate max-w-[180px] hover:text-indigo-600 cursor-pointer hover:underline transition-colors"
          >
            {row.full_name}
          </span>
        </div>
      )
    },
    { header: t('Email Address'), accessor: 'email' },
    { header: t('Registered Date'), accessor: 'created_at', render: (row) => new Date(row.created_at).toLocaleDateString() },
    {
      header: t('Status'),
      accessor: 'is_active',
      render: (row) => (
        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
          row.is_active ? 'bg-emerald-50 text-emerald-600 border-emerald-200/40' : 'bg-slate-100 text-slate-400 border-slate-200/40'
        }`}>
          {row.is_active ? t('Active') : t('Inactive')}
        </span>
      )
    },
    {
      header: t('Actions'),
      accessor: 'actions',
      render: (row) => (
        <div className="flex items-center gap-2">
          <button
            onClick={() => setViewingEmployee(row)}
            className="p-1 px-2.5 bg-white border border-slate-200 hover:border-emerald-400 hover:text-emerald-600 text-slate-500 rounded-lg text-xs font-bold leading-5 transition-all flex items-center gap-1 cursor-pointer"
            title={t("View full profile details")}
          >
            <Eye size={12} />
            {t('View')}
          </button>
          <button
            onClick={() => navigate(`/admin/employees/${row.id}/edit`)}
            className="p-1 px-2.5 bg-white border border-slate-200 hover:border-indigo-400 hover:text-indigo-600 text-slate-500 rounded-lg text-xs font-bold leading-5 transition-all flex items-center gap-1 cursor-pointer"
            title={t("Edit Employee details")}
          >
            <Edit2 size={12} />
            {t('Edit')}
          </button>
          <button
            onClick={() => triggerDelete(row.id, row.full_name)}
            className="p-1 px-2.5 bg-white border border-slate-200 hover:border-rose-400 hover:text-rose-600 text-slate-400 rounded-lg text-xs font-bold leading-5 transition-all flex items-center gap-1 cursor-pointer"
            title={t("Delete Employee account")}
          >
            <Trash2 size={12} />
            {t('Delete')}
          </button>
        </div>
      )
    }
  ];

  return (
    <div>
      <PageHeader
        title={t("Employee Accounts")}
        breadcrumbs={[{ label: 'Home', href: '/dashboard' }, { label: t('Employee Accounts') }]}
        actions={
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => navigate('/admin/employees/create')}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-[98%] text-xs font-bold text-white border border-indigo-700 rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer leading-5"
            >
              <Plus size={16} />
              {t('Create Employee')}
            </button>
          </div>
        }
      />

      {/* Query Filters container card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4.5 mb-6 shadow-sm flex flex-col sm:flex-row items-center gap-3.5">
        {/* Debounced text query input */}
        <div className="relative w-full sm:max-w-md">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder={t("Search employees by full name or email...")}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200/80 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none placeholder:text-slate-400 transition-all"
          />
        </div>

        {/* State select dropdown */}
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
          <span className="text-xs text-slate-400 font-bold uppercase tracking-wider">{t("Status:")}</span>
          <select
            value={statusFilter}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="px-3.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-sm font-semibold text-slate-700 rounded-xl outline-none cursor-pointer select-none"
          >
            <option value="All">{t("All Statuses")}</option>
            <option value="Active">{t("Active Users")}</option>
            <option value="Inactive">{t("Deactivated Users")}</option>
          </select>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={employees}
        isLoading={loading}
        emptyMessage={
          searchTerm || statusFilter !== 'All' 
            ? t('No employees matched your filtering criteria.') 
            : t('No employee accounts created in the department database records.')
        }
      />

      {/* Extreme safety cascade confirmation delete modal */}
      <DeleteConfirmModal
        isOpen={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDelete}
        title={t("Delete Employee Account")}
        message={t("Are you completely sure you want to delete this employee? This action is irreversible and all profile editing permissions will be lost.")}
        isLoading={isDeleting}
      />

      {/* Read-only Employee Full Profile Modal */}
      {viewingEmployee && createPortal(
        <div className="fixed inset-0 z-50 overflow-y-auto block select-none">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity" 
            onClick={() => setViewingEmployee(null)}
          />

          {/* Modal Container */}
          <div className="flex min-h-full items-center justify-center p-4 sm:p-6 text-center">
            <div className="relative transform overflow-hidden rounded-2xl bg-white text-left shadow-xl transition-all w-full max-w-2xl border border-slate-100 p-6 animate-fade-in my-8">
              {/* Close Button */}
              <button 
                onClick={() => setViewingEmployee(null)}
                className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 p-1 bg-slate-50 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>

              {/* Header profile info */}
              <div className="flex flex-col sm:flex-row items-center gap-5 pb-6 border-b border-slate-100">
                {viewingEmployee.photo_url ? (
                  <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-indigo-500/10 shadow-md shrink-0">
                    <img 
                      src={viewingEmployee.photo_url} 
                      alt={viewingEmployee.full_name} 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : (
                  <div className="w-20 h-20 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 text-3xl font-extrabold shrink-0 shadow-md">
                    {viewingEmployee.full_name?.split(/\s+/).map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="text-center sm:text-left space-y-1">
                  <h3 className="text-lg font-bold text-slate-800 tracking-tight flex items-center justify-center sm:justify-start gap-2">
                    {viewingEmployee.full_name}
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      viewingEmployee.is_active ? 'bg-emerald-50 text-emerald-600 border-emerald-200/40' : 'bg-slate-100 text-slate-400 border-slate-200/40'
                    }`}>
                      {viewingEmployee.is_active ? t('Active') : t('Inactive')}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 font-semibold">{t('Internal staff account')}</p>
                </div>
              </div>

              {/* Info grid */}
              <div className="py-6 space-y-6 text-left">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                  {/* Default basic attributes */}
                  <div className="bg-slate-50/50 p-3.5 rounded-xl border border-slate-100 space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">{t('Email address')}</span>
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 break-all">
                      <Mail size={12} className="text-slate-400 shrink-0" />
                      {viewingEmployee.email}
                    </span>
                  </div>

                  <div className="bg-slate-50/50 p-3.5 rounded-xl border border-slate-100 space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">{t('Onboarded on')}</span>
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Calendar size={12} className="text-slate-400 shrink-0" />
                      {new Date(viewingEmployee.created_at).toLocaleString()}
                    </span>
                  </div>

                  <div className="bg-slate-50/50 p-3.5 rounded-xl border border-slate-100 space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">{t('Account Access Role')}</span>
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <ShieldCheck size={12} className="text-indigo-500 shrink-0" />
                      {viewingEmployee.role === 'vip_admin' ? t('VIP Admin') : t('Employee')}
                    </span>
                  </div>

                  <div className="bg-slate-50/50 p-3.5 rounded-xl border border-slate-100 space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">{t('External identification ID')}</span>
                    <span className="text-xs text-slate-500 font-mono block truncate">
                      {viewingEmployee.id}
                    </span>
                  </div>
                </div>

                {/* Customized Dynamic Form Attributes Section */}
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1.5">
                    <User size={14} className="text-indigo-600 shrink-0" />
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">{t('Assigned Attributes & Dynamic Data')}</h4>
                  </div>

                  {formTemplate && formTemplate.fragments && formTemplate.fragments.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {formTemplate.fragments
                        .filter((f: any) => !['photo_url', 'full_name', 'email', 'password', 'confirm_password'].includes(f.id))
                        .map((f: any) => {
                          const val = viewingEmployee.custom_values?.[f.id];
                          const formattedValue = (val === undefined || val === null || val === '') ? t('- Not Specified -') : String(val);
                          return (
                            <div key={f.id} className="p-3 bg-white hover:bg-slate-50/50 rounded-xl border border-slate-100 transition-colors space-y-1">
                              <span className="text-[10px] text-slate-400 font-bold block">{f.label}</span>
                              <span className="text-xs font-semibold text-slate-700 break-words block">
                                {formattedValue}
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic py-2">{t('No extra customizable attributes have been initialized in constructor schemas yet.')}</p>
                  )}
                </div>
              </div>

              {/* Close controls */}
              <div className="pt-4 border-t border-slate-100 flex justify-end">
                <button
                  onClick={() => setViewingEmployee(null)}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 font-bold text-white text-xs rounded-xl transition-all cursor-pointer shadow-sm active:scale-95"
                >
                  {t('Close Details')}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
