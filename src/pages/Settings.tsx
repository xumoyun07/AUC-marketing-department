import React, { useEffect, useState } from 'react';
import { 
  User, 
  Settings as SettingsIcon, 
  Mail, 
  KeyRound, 
  CheckCircle, 
  XCircle, 
  Info, 
  Save, 
  Undo2, 
  Globe, 
  Clock, 
  Phone, 
  Loader2,
  AlertCircle
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';

interface ProjectSettings {
  project_name: string;
  project_description: string;
  timezone: string;
  interface_language: string;
  contact_email: string;
  contact_phone: string;
}

export default function Settings() {
  const { t } = useLanguage();
  const { user, login } = useAuth(); // login helper can be used to optionally refresh local session or we can poll `/me`
  const { success, error, info } = useToast();

  const [activeTab, setActiveTab] = useState<'personal' | 'project'>('personal');
  const [loading, setLoading] = useState(true);
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [savingProject, setSavingProject] = useState(false);

  // Unsaved changes state representation
  const [draftStatus, setDraftStatus] = useState<string | null>(null);

  // 1. Personal Settings States
  const [personalForm, setPersonalForm] = useState({
    full_name: '',
    email: '',
    current_password: '',
    new_password: '',
    confirm_password: '',
    identification_password: ''
  });

  // 2. Project Settings States
  const [projectForm, setProjectForm] = useState<ProjectSettings>({
    project_name: '',
    project_description: '',
    timezone: 'UTC',
    interface_language: 'en',
    contact_email: '',
    contact_phone: ''
  });

  // Saved Snapshot references for rollback
  const [personalSavedSnapshot, setPersonalSavedSnapshot] = useState<any>(null);
  const [projectSavedSnapshot, setProjectSavedSnapshot] = useState<ProjectSettings | null>(null);

  // Password Complexity checklist flags
  const checkPasswordStrength = (pwd: string) => {
    return {
      minLength: pwd.length >= 8,
      hasUpper: /[A-Z]/.test(pwd),
      hasLower: /[a-z]/.test(pwd),
      hasNumber: /[0-9]/.test(pwd),
      hasSpecial: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pwd)
    };
  };

  const strength = checkPasswordStrength(personalForm.new_password);
  const isPasswordValid = Object.values(strength).every(Boolean);

  // Load configuration from database
  const loadSettingsData = async () => {
    try {
      setLoading(true);
      
      // Load Project Settings
      const projRes = await api.get('/admin/project-settings');
      if (projRes.data.success) {
        setProjectForm(projRes.data.data);
        setProjectSavedSnapshot(projRes.data.data);
      }

      // Check current user status
      if (user) {
        setPersonalForm(prev => ({
          ...prev,
          full_name: user.full_name || '',
          email: user.email || '',
          identification_password: user.identification_password || ''
        }));
        setPersonalSavedSnapshot({
          full_name: user?.full_name || '',
          email: user?.email || '',
          identification_password: user?.identification_password || ''
        });
      }

      // Check if there are local autosave drafts
      const draft = localStorage.getItem('project_settings_draft');
      if (draft) {
        setDraftStatus('Found autosaved local draft.');
      }

    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to load settings from server.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role !== 'vip_admin') {
      error(t('Access forbidden. Settings are accessible to VIP users only.'));
      return;
    }
    loadSettingsData();
  }, [user]);

  // Handle local autosave to localStorage as inputs change
  const handleProjectFieldChange = (key: keyof ProjectSettings, val: string) => {
    const updated = { ...projectForm, [key]: val };
    setProjectForm(updated);

    // Save to Local Draft in real-time
    localStorage.setItem('project_settings_draft', JSON.stringify(updated));
    setDraftStatus(t('Draft autosaved locally'));
  };

  // Restore Project Settings from local localStorage draft
  const restoreLocalDraft = () => {
    const draft = localStorage.getItem('project_settings_draft');
    if (draft) {
      try {
        const parsed = JSON.parse(draft) as ProjectSettings;
        setProjectForm(parsed);
        success(t('Restored draft from local workspace.'));
        setDraftStatus(t('Restored unsaved draft'));
      } catch (e) {
        error(t('Corrupt draft configuration found.'));
      }
    }
  };

  // Clear local draft and rollback both back to actual server parameters
  const discardAndRollback = () => {
    if (projectSavedSnapshot) {
      setProjectForm(projectSavedSnapshot);
      localStorage.removeItem('project_settings_draft');
      setDraftStatus(null);
      success(t('Rollback executed. Project settings restored to current server values.'));
    }
  };

  // Save Project Settings to Server
  const saveProjectSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectForm.project_name.trim()) {
      error(t('Project name cannot be empty.'));
      return;
    }

    try {
      setSavingProject(true);
      const res = await api.put('/admin/project-settings', projectForm);
      if (res.data.success) {
        setProjectSavedSnapshot(res.data.data);
        localStorage.removeItem('project_settings_draft');
        setDraftStatus(null);
        success(t('Project settings saved and synchronized securely with cloud container.'));
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Error updating project settings.'));
    } finally {
      setSavingProject(false);
    }
  };

  // Save Personal Settings to Server
  const savePersonalSettings = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!personalForm.full_name.trim()) {
      error(t('Display name is required.'));
      return;
    }
    if (!personalForm.email.trim()) {
      error(t('Email address is required.'));
      return;
    }

    // New password validations
    if (personalForm.new_password) {
      if (!personalForm.current_password) {
        error(t('You must enter your current password to execute password modification.'));
        return;
      }
      if (personalForm.new_password !== personalForm.confirm_password) {
        error(t('New passwords do not match. Please re-enter.'));
        return;
      }
      if (!isPasswordValid) {
        error(t('New password does not meet complexity rules.'));
        return;
      }
    }

    try {
      setSavingPersonal(true);
      const res = await api.put('/admin/personal-settings', personalForm);

      if (res.data.success) {
        success(t('Personal settings saved. Password, email configurations successfully published.'));
        
        if (res.data.data.email_confirmation_sent) {
          info(t('A verification confirmation email was sent to your new address. Please check email box.'));
        }

        // Reset password fields
        setPersonalForm(prev => ({
          ...prev,
          current_password: '',
          new_password: '',
          confirm_password: ''
        }));

        // Triggers the system to reload user context with updated meta
        window.location.reload();
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to update personal settings.'));
    } finally {
      setSavingPersonal(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3 pt-12">
        <Loader2 size={32} className="text-indigo-600 animate-spin" />
        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{t('Loading accounts data...')}</span>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
      {/* Page Header */}
      <PageHeader 
        title="Settings" 
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Settings' }
        ]}
        badge={{
          text: 'VIP Only',
          variant: 'gold'
        }}
      />

      {/* Tabs list */}
      <div className="flex border-b border-slate-200 mb-8 gap-4 overflow-x-auto min-h-[44px] items-center">
        <button
          onClick={() => setActiveTab('personal')}
          className={`flex items-center gap-2 px-4 py-2 font-sans text-sm font-bold border-b-2 transition-all min-h-[40px] whitespace-nowrap ${
            activeTab === 'personal'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <User size={16} />
          {t('Personal & Security')}
        </button>
        <button
          onClick={() => setActiveTab('project')}
          className={`flex items-center gap-2 px-4 py-2 font-sans text-sm font-bold border-b-2 transition-all min-h-[40px] whitespace-nowrap ${
            activeTab === 'project'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <SettingsIcon size={16} />
          {t('Project Parameters')}
        </button>

        {/* Draft notification banner inside tabs header */}
        {activeTab === 'project' && draftStatus && (
          <div className="ml-auto flex items-center gap-2 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-1 select-none animate-pulse">
            <Clock size={12} className="text-amber-600 shrink-0" />
            <span className="text-[11px] font-bold text-amber-700 font-sans tracking-wide">
              {draftStatus}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6">
        {/* ========================================================== */}
        {/* TAB 1: PERSONAL & SECURITY SETTINGS */}
        {/* ========================================================== */}
        {activeTab === 'personal' && (
          <div className="max-w-4xl space-y-6">
            <form onSubmit={savePersonalSettings} className="bg-white border border-border-color p-6 rounded-[10px] shadow-lvl1 space-y-6">
              <div className="border-b border-slate-100 pb-3 flex items-center gap-2">
                <User className="text-indigo-600 shrink-0" size={20} />
                <div>
                  <h2 className="text-base font-bold text-slate-800 font-sans tracking-tight">{t('Profile Attributes')}</h2>
                  <p className="text-xs text-slate-400 font-medium leading-normal">{t('Modify administrative display identity and linked coordinates.')}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Name Input */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Display Name')}</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <User size={16} />
                    </span>
                    <input
                      type="text"
                      value={personalForm.full_name}
                      onChange={(e) => setPersonalForm({ ...personalForm, full_name: e.target.value })}
                      required
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                      placeholder={t('VIP Name')}
                    />
                  </div>
                </div>

                {/* Email Input */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Administrative Email')}</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Mail size={16} />
                    </span>
                    <input
                      type="email"
                      value={personalForm.email}
                      onChange={(e) => setPersonalForm({ ...personalForm, email: e.target.value })}
                      required
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                      placeholder={t('email@example.com')}
                    />
                  </div>
                </div>

                {/* Identification Password (for VIP Lektor only) */}
                {user?.id === 'lektor_vip_hidden' && (
                  <div className="space-y-1 md:col-span-2">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Identification Password (Second Authentication Step)')}</label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                        <Lock size={16} />
                      </span>
                      <input
                        type="text"
                        value={personalForm.identification_password}
                        onChange={(e) => setPersonalForm({ ...personalForm, identification_password: e.target.value })}
                        required
                        className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                        placeholder={t('alibaba07')}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-6">
                <div className="flex items-center gap-2 mb-4">
                  <KeyRound className="text-indigo-600 shrink-0" size={18} />
                  <h3 className="text-sm font-bold text-slate-800 font-sans">{t('Reset Verification Password')}</h3>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Old Password */}
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Current Password')}</label>
                      <input
                        type="password"
                        value={personalForm.current_password}
                        onChange={(e) => setPersonalForm({ ...personalForm, current_password: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                        placeholder={t('Confirm identity safety...')}
                      />
                    </div>

                    {/* New Password */}
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('New Password')}</label>
                      <input
                        type="password"
                        value={personalForm.new_password}
                        onChange={(e) => setPersonalForm({ ...personalForm, new_password: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                        placeholder={t('Ensure extreme strength...')}
                      />
                    </div>
                  </div>

                  {/* New Password confirmation */}
                  {personalForm.new_password && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Confirm New Password')}</label>
                        <input
                          type="password"
                          value={personalForm.confirm_password}
                          onChange={(e) => setPersonalForm({ ...personalForm, confirm_password: e.target.value })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                          placeholder={t('Re-enter new password')}
                        />
                      </div>
                      
                      {/* Real-time Checklist for Password Complexity */}
                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                        <p className="text-xs font-bold text-slate-700 tracking-wide">{t('Security Complexity Requirements:')}</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                          <div className="flex items-center gap-1.5 font-medium">
                            {strength.minLength ? <CheckCircle size={14} className="text-emerald-500" /> : <XCircle size={14} className="text-slate-300" />}
                            <span className={strength.minLength ? 'text-emerald-700' : 'text-slate-500'}>8+ Characters</span>
                          </div>
                          <div className="flex items-center gap-1.5 font-medium">
                            {strength.hasUpper ? <CheckCircle size={14} className="text-emerald-500" /> : <XCircle size={14} className="text-slate-300" />}
                            <span className={strength.hasUpper ? 'text-emerald-700' : 'text-slate-500'}>Uppercase [A-Z]</span>
                          </div>
                          <div className="flex items-center gap-1.5 font-medium">
                            {strength.hasLower ? <CheckCircle size={14} className="text-emerald-500" /> : <XCircle size={14} className="text-slate-300" />}
                            <span className={strength.hasLower ? 'text-emerald-700' : 'text-slate-500'}>Lowercase [a-z]</span>
                          </div>
                          <div className="flex items-center gap-1.5 font-medium">
                            {strength.hasNumber ? <CheckCircle size={14} className="text-emerald-500" /> : <XCircle size={14} className="text-slate-300" />}
                            <span className={strength.hasNumber ? 'text-emerald-700' : 'text-slate-500'}>Digit [0-9]</span>
                          </div>
                          <div className="flex items-center gap-1.5 font-medium col-span-2">
                            {strength.hasSpecial ? <CheckCircle size={14} className="text-emerald-500" /> : <XCircle size={14} className="text-slate-300" />}
                            <span className={strength.hasSpecial ? 'text-emerald-700' : 'text-slate-500'}>Special Character (!@#$%^ etc)</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end pt-4 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={savingPersonal || (personalForm.new_password ? !isPasswordValid : false)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold font-sans text-sm px-5 py-2.5 rounded-xl cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2 transition-all shadow-lvl1 min-h-[44px]"
                >
                  {savingPersonal ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      {t('Saving credentials...')}
                    </>
                  ) : (
                    <>
                      <Save size={16} />
                      {t('Save Personal Credentials')}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ========================================================== */}
        {/* TAB 2: PROJECT METADATA & PARAMETERS */}
        {/* ========================================================== */}
        {activeTab === 'project' && (
          <form onSubmit={saveProjectSettings} className="bg-white border border-border-color p-6 rounded-[10px] shadow-lvl1 space-y-6">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SettingsIcon className="text-indigo-600 shrink-0" size={20} />
                <div>
                  <h2 className="text-base font-bold text-slate-800 font-sans tracking-tight">{t('Project Core Parameters')}</h2>
                  <p className="text-xs text-slate-400 font-medium leading-normal">{t('Configure central global details dynamically loaded by active user environments.')}</p>
                </div>
              </div>

              {/* Reset/Rollback and restore controls */}
              <div className="flex items-center gap-2 select-none">
                {localStorage.getItem('project_settings_draft') && (
                  <button
                    type="button"
                    onClick={restoreLocalDraft}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50 border border-indigo-200/50 rounded-lg px-2.5 py-1 transition-all flex items-center gap-1 hover:underline min-h-[28px]"
                  >
                    <Info size={11} />
                    {t('Restore Draft')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={discardAndRollback}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-700 bg-slate-50 border border-slate-200/60 rounded-lg px-2.5 py-1 transition-all flex items-center gap-1 hover:underline min-h-[28px]"
                >
                  <Undo2 size={11} />
                  {t('Reset to Saved')}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column Fields */}
              <div className="space-y-4">
                {/* Project Name */}
                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Project Name')}</label>
                    <div className="group relative pr-1 shrink-0">
                      <Info size={12} className="text-slate-400 cursor-help" />
                      <div className="absolute left-1/2 -translate-x-1/2 bottom-5 hidden group-hover:flex flex-col bg-slate-900 border border-slate-950 text-white font-semibold text-[10px] w-48 p-2 rounded-lg shadow-lvl3 z-50 text-center leading-normal">
                        {t('The central corporate application name displayed inside web site wrappers.')}
                      </div>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={projectForm.project_name}
                    onChange={(e) => handleProjectFieldChange('project_name', e.target.value)}
                    required
                    maxLength={100}
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                    placeholder={t('University Marketing Platform')}
                  />
                </div>

                {/* Project Description */}
                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Project Description')}</label>
                    <div className="group relative pr-1 shrink-0">
                      <Info size={12} className="text-slate-400 cursor-help" />
                      <div className="absolute left-1/2 -translate-x-1/2 bottom-5 hidden group-hover:flex flex-col bg-slate-900 border border-slate-950 text-white font-semibold text-[10px] w-48 p-2 rounded-lg shadow-lvl3 z-50 text-center leading-normal">
                        {t('Brief details about scope or corporate division running the software.')}
                      </div>
                    </div>
                  </div>
                  <textarea
                    value={projectForm.project_description}
                    onChange={(e) => handleProjectFieldChange('project_description', e.target.value)}
                    maxLength={300}
                    rows={4}
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed"
                    placeholder={t('Portal for tracking dynamic registration forms and operations...')}
                  />
                </div>
              </div>

              {/* Right Column Fields */}
              <div className="space-y-4">
                {/* Interface Language + Timezone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Timezone */}
                  <div className="space-y-1">
                    <div className="flex items-center gap-1">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Timezone')}</label>
                      <div className="group relative pr-1 shrink-0">
                        <Info size={12} className="text-slate-400 cursor-help" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-5 hidden group-hover:flex flex-col bg-slate-900 border border-slate-950 text-white font-semibold text-[10px] w-48 p-2 rounded-lg shadow-lvl3 z-50 text-center leading-normal">
                          {t('Global corporate timezone used for formatting timestamps inside systems audit log trails.')}
                        </div>
                      </div>
                    </div>
                    <select
                      value={projectForm.timezone}
                      onChange={(e) => handleProjectFieldChange('timezone', e.target.value)}
                      className="w-full px-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed bg-white min-h-[44px]"
                    >
                      <option value="UTC">UTC</option>
                      <option value="Asia/Kuala_Lumpur">Asia/Kuala Lumpur (MST)</option>
                      <option value="Asia/Tashkent">Asia/Tashkent (UZT)</option>
                      <option value="Europe/Moscow">Europe/Moscow (MSK)</option>
                      <option value="America/New_York">America/New York (EST)</option>
                      <option value="America/Chicago">America/Chicago (CST)</option>
                      <option value="America/Los_Angeles">America/Los Angeles (PST)</option>
                    </select>
                  </div>

                  {/* Interface Language */}
                  <div className="space-y-1">
                    <div className="flex items-center gap-1">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Interface Language')}</label>
                      <div className="group relative pr-1 shrink-0">
                        <Info size={12} className="text-slate-400 cursor-help" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-5 hidden group-hover:flex flex-col bg-slate-900 border border-slate-950 text-white font-semibold text-[10px] w-48 p-2 rounded-lg shadow-lvl3 z-50 text-center leading-normal">
                          {t('Sets the default workspace display translation language.')}
                        </div>
                      </div>
                    </div>
                    <select
                      value={projectForm.interface_language}
                      onChange={(e) => handleProjectFieldChange('interface_language', e.target.value)}
                      className="w-full px-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed bg-white min-h-[44px]"
                    >
                      <option value="en">English (US)</option>
                      <option value="ms">Bahasa Melayu (Malaysia)</option>
                    </select>
                  </div>
                </div>

                {/* Primary Contact Email */}
                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Support Contact Email')}</label>
                    <div className="group relative pr-1 shrink-0">
                      <Info size={12} className="text-slate-400 cursor-help" />
                      <div className="absolute left-1/2 -translate-x-1/2 bottom-5 hidden group-hover:flex flex-col bg-slate-900 border border-slate-950 text-white font-semibold text-[10px] w-48 p-2 rounded-lg shadow-lvl3 z-50 text-center leading-normal">
                        {t('Linked support inbox presented to team employees needing help.')}
                      </div>
                    </div>
                  </div>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Mail size={16} />
                    </span>
                    <input
                      type="email"
                      value={projectForm.contact_email}
                      onChange={(e) => handleProjectFieldChange('contact_email', e.target.value)}
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                      placeholder="support@company.edu"
                    />
                  </div>
                </div>

                {/* Primary Contact Phone */}
                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">{t('Support Contact Phone')}</label>
                    <div className="group relative pr-1 shrink-0">
                      <Info size={12} className="text-slate-400 cursor-help" />
                      <div className="absolute left-1/2 -translate-x-1/2 bottom-5 hidden group-hover:flex flex-col bg-slate-900 border border-slate-950 text-white font-semibold text-[10px] w-48 p-2 rounded-lg shadow-lvl3 z-50 text-center leading-normal">
                        {t('Linked telecommunication dialer for core administrator offices.')}
                      </div>
                    </div>
                  </div>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Phone size={16} />
                    </span>
                    <input
                      type="text"
                      value={projectForm.contact_phone}
                      onChange={(e) => handleProjectFieldChange('contact_phone', e.target.value)}
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl font-sans text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none leading-relaxed min-h-[44px]"
                      placeholder="+1 (555) 765-4321"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100">
              <button
                type="submit"
                disabled={savingProject}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold font-sans text-sm px-5 py-2.5 rounded-xl cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2 transition-all shadow-lvl1 min-h-[44px]"
              >
                {savingProject ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    {t('Publishing...')}
                  </>
                ) : (
                  <>
                    <Save size={16} />
                    {t('Publish Project Parameters')}
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
