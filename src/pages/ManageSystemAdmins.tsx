import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Shield, 
  Plus, 
  Search, 
  Edit2, 
  Trash2, 
  Check, 
  X, 
  User, 
  Mail, 
  Lock, 
  Loader2, 
  AlertCircle 
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { useLanguage } from '../context/LanguageContext';
import PageHeader from '../components/PageHeader';

export default function ManageSystemAdmins() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { success, error, info } = useToast();

  const [admins, setAdmins] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  // Form states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [selectedAdminId, setSelectedAdminId] = useState<string | null>(null);
  
  const [submitting, setSubmitting] = useState(false);

  // Verify access immediately
  useEffect(() => {
    if (!user || user.id !== 'lektor_vip_hidden') {
      error(t('Access denied. Only the VIP Administrator can access this section.'));
      navigate('/dashboard');
    } else {
      loadAdmins();
    }
  }, [user]);

  const loadAdmins = async () => {
    try {
      setLoading(true);
      const res = await api.get('/admin/system-admins');
      if (res.data.success) {
        setAdmins(res.data.data);
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to load system administrators.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !password.trim()) {
      error(t('All fields are required.'));
      return;
    }

    if (password.length < 8) {
      error(t('Password must be at least 8 characters long.'));
      return;
    }

    if (password !== confirmPassword) {
      error(t('Passwords do not match.'));
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.post('/admin/system-admins', {
        full_name: fullName.trim(),
        email: email.toLowerCase().trim(),
        password,
        is_active: isActive
      });

      if (res.data.success) {
        success(t('System Administrator account successfully created!'));
        setShowCreateModal(false);
        resetForm();
        loadAdmins();
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to create administrator.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdminId) return;

    if (!fullName.trim() || !email.trim()) {
      error(t('Full name and email are required.'));
      return;
    }

    if (password) {
      if (password.length < 8) {
        error(t('Password must be at least 8 characters long.'));
        return;
      }
      if (password !== confirmPassword) {
        error(t('Passwords do not match.'));
        return;
      }
    }

    try {
      setSubmitting(true);
      const res = await api.put(`/admin/system-admins/${selectedAdminId}`, {
        full_name: fullName.trim(),
        email: email.toLowerCase().trim(),
        password: password ? password : undefined,
        is_active: isActive
      });

      if (res.data.success) {
        success(t('System Administrator account details saved.'));
        setShowEditModal(false);
        resetForm();
        loadAdmins();
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to update administrator.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedAdminId) return;

    try {
      setSubmitting(true);
      const res = await api.delete(`/admin/system-admins/${selectedAdminId}`);
      if (res.data.success) {
        success(t('System Administrator permanently removed.'));
        setShowDeleteModal(false);
        setSelectedAdminId(null);
        loadAdmins();
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to delete administrator.'));
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (admin: any) => {
    setSelectedAdminId(admin.id);
    setFullName(admin.full_name);
    setEmail(admin.email);
    setIsActive(admin.is_active);
    setPassword('');
    setConfirmPassword('');
    setShowEditModal(true);
  };

  const openDeleteModal = (admin: any) => {
    setSelectedAdminId(admin.id);
    setFullName(admin.full_name);
    setShowDeleteModal(true);
  };

  const resetForm = () => {
    setFullName('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setIsActive(true);
    setSelectedAdminId(null);
  };

  const filteredAdmins = admins.filter(admin => 
    admin.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    admin.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (!user || user.id !== 'lektor_vip_hidden') {
    return null;
  }

  return (
    <div className="space-y-6">
      <PageHeader 
        title={t('System Administrators')} 
        breadcrumbs={[
          { label: t('Dashboard'), href: '/dashboard' },
          { label: t('System Administrators') }
        ]}
        badge={{
          text: 'VIP Section',
          variant: 'blue'
        }}
        actions={
          <button
            onClick={() => {
              resetForm();
              setShowCreateModal(true);
            }}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-[98%] text-xs font-bold text-white border border-indigo-700 rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer leading-5"
          >
            <Plus size={16} />
            {t('Add System Admin')}
          </button>
        }
      />

      {/* Control Filters Area */}
      <div className="flex flex-col sm:flex-row items-center gap-4 bg-white border border-border-color p-4 rounded-2xl shadow-sm">
        <div className="relative w-full sm:max-w-md">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder={t("Search administrators by full name or email...")}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200/80 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none placeholder:text-slate-400 transition-all"
          />
        </div>
      </div>

      {/* List / Table Grid Container */}
      <div className="bg-white border border-border-color rounded-2xl shadow-lvl1 overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center justify-center p-20 gap-3">
            <Loader2 size={32} className="text-indigo-600 animate-spin" />
            <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{t('Loading administrators...')}</span>
          </div>
        ) : filteredAdmins.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-20 text-center">
            <Shield size={48} className="text-slate-300 mb-3" />
            <p className="font-sans text-sm font-semibold text-slate-500">
              {searchTerm ? t('No administrators matched your search criteria.') : t('No system administrators created yet.')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/75 border-b border-slate-100">
                  <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase tracking-wider">{t('Full Name')}</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase tracking-wider">{t('Email Address')}</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase tracking-wider">{t('Status')}</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase tracking-wider text-right">{t('Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAdmins.map((admin) => (
                  <tr key={admin.id} className="hover:bg-slate-50/40 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 bg-indigo-50 border border-indigo-100 text-indigo-600 font-bold rounded-lg flex items-center justify-center text-sm shadow-sm">
                          {admin.full_name.slice(0, 2).toUpperCase()}
                        </div>
                        <span className="text-sm font-bold text-slate-800 font-sans">{admin.full_name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-sm font-semibold text-slate-500 font-mono">{admin.email}</span>
                    </td>
                    <td className="px-6 py-4">
                      {admin.is_active ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 border border-emerald-100 text-emerald-700 text-xs font-bold rounded-lg shadow-sm">
                          <Check size={12} />
                          {t('Active')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 border border-slate-200 text-slate-500 text-xs font-bold rounded-lg shadow-sm">
                          <X size={12} />
                          {t('Deactivated')}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEditModal(admin)}
                          className="p-1.5 bg-white border border-slate-200 hover:border-indigo-400 hover:text-indigo-600 text-slate-500 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 size={13} />
                          {t('Edit')}
                        </button>
                        <button
                          onClick={() => openDeleteModal(admin)}
                          className="p-1.5 bg-white border border-slate-200 hover:border-rose-400 hover:text-rose-600 text-slate-500 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 size={13} />
                          {t('Delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CREATE MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-2xl p-8 max-w-lg w-full mx-4 relative overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-serif text-[22px] font-bold text-slate-800 leading-tight">
                {t('Add New System Admin')}
              </h3>
              <button onClick={() => { setShowCreateModal(false); resetForm(); }} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Full Name')}</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <User size={16} />
                  </span>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                    placeholder="E.g. Alexander Petrov"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Email Address')}</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Mail size={16} />
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px] font-mono"
                    placeholder="email@university.edu"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Password')}</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock size={16} />
                    </span>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px] font-mono"
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Confirm Password')}</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock size={16} />
                    </span>
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px] font-mono"
                      placeholder="Confirm password"
                    />
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">{t('Must be at least 8 characters long.')}</p>

              <div className="flex items-center gap-3 py-1">
                <input
                  type="checkbox"
                  id="active-chk"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 text-indigo-600 focus:ring-indigo-500 border-slate-200 rounded cursor-pointer"
                />
                <label htmlFor="active-chk" className="text-sm font-semibold text-slate-600 select-none cursor-pointer">
                  {t('Activate account upon creation')}
                </label>
              </div>

              <div className="flex gap-3.5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    resetForm();
                  }}
                  className="flex-1 h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl transition-all text-[14px] cursor-pointer"
                >
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-all text-[14px] flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting ? <Loader2 size={16} className="animate-spin text-white" /> : t('Create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT MODAL */}
      {showEditModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-2xl p-8 max-w-lg w-full mx-4 relative overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-serif text-[22px] font-bold text-slate-800 leading-tight">
                {t('Edit System Admin')}
              </h3>
              <button onClick={() => { setShowEditModal(false); resetForm(); }} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleEdit} className="mt-5 space-y-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Full Name')}</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <User size={16} />
                  </span>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                    placeholder="E.g. Alexander Petrov"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Email Address')}</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Mail size={16} />
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px] font-mono"
                    placeholder="email@university.edu"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('New Password (Optional)')}</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock size={16} />
                    </span>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px] font-mono"
                      placeholder="Leave blank to preserve current"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Confirm Password')}</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock size={16} />
                    </span>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      disabled={!password}
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px] font-mono disabled:bg-slate-50 disabled:text-slate-400"
                      placeholder="Confirm new password"
                    />
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">{t('If set, must be at least 8 characters long.')}</p>

              <div className="flex items-center gap-3 py-1">
                <input
                  type="checkbox"
                  id="edit-active-chk"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 text-indigo-600 focus:ring-indigo-500 border-slate-200 rounded cursor-pointer"
                />
                <label htmlFor="edit-active-chk" className="text-sm font-semibold text-slate-600 select-none cursor-pointer">
                  {t('Account status active')}
                </label>
              </div>

              <div className="flex gap-3.5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditModal(false);
                    resetForm();
                  }}
                  className="flex-1 h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl transition-all text-[14px] cursor-pointer"
                >
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-all text-[14px] flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting ? <Loader2 size={16} className="animate-spin text-white" /> : t('Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE MODAL */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-2xl p-8 max-w-md w-full mx-4 relative overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <button onClick={() => { setShowDeleteModal(false); setSelectedAdminId(null); }} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 transition-colors">
              <X size={20} />
            </button>
            <div className="flex flex-col items-center text-center">
              <div className="p-3.5 bg-rose-50 border border-rose-100 rounded-full text-rose-600 mb-4 shadow-sm">
                <AlertCircle size={28} className="animate-bounce" />
              </div>
              <h3 className="font-serif text-[22px] font-bold text-slate-800 leading-tight">
                {t('Confirm Permanent Removal')}
              </h3>
              <p className="font-sans text-[13.5px] text-slate-500 mt-2 leading-relaxed">
                {t('Are you sure you want to permanently delete system administrator')} <strong className="text-slate-800 font-semibold">{fullName}</strong>? {t('This action is irreversible and logs will document this execution.')}
              </p>
            </div>

            <div className="flex gap-3.5 mt-6 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowDeleteModal(false);
                  setSelectedAdminId(null);
                }}
                className="flex-1 h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl transition-all text-[14px] cursor-pointer"
              >
                {t('Cancel')}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={submitting}
                className="flex-1 h-[44px] bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold rounded-xl transition-all text-[14px] flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? <Loader2 size={16} className="animate-spin text-white" /> : t('Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
