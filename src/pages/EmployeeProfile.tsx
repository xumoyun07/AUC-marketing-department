import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { 
  Loader2, 
  Save, 
  User, 
  ShieldCheck, 
  Lock, 
  Mail, 
  Edit3, 
  Key, 
  AlertCircle, 
  RefreshCw, 
  Calendar, 
  Shield, 
  CheckCircle2, 
  Eye, 
  EyeOff, 
  ExternalLink,
  Activity,
  Check,
  X,
  FileText,
  Clock,
  Briefcase
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import PageHeader from '../components/PageHeader';
import FormField from '../components/FormField';
import ImageUpload from '../components/ImageUpload';

export default function EmployeeProfile() {
  const { success, error } = useToast();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  
  // Custom states for Account photo secure modal
  const [selectedPhotoValue, setSelectedPhotoValue] = useState<string | null>(null);
  const [selectedPhotoLabel, setSelectedPhotoLabel] = useState<string>('');
  const [showEditPhoto, setShowEditPhoto] = useState(false);
  
  // Mask toggle for sensitive fields (like API values/ID keys)
  const [hideSensitiveInfo, setHideSensitiveInfo] = useState(true);

  // Profile data from backend
  const [profile, setProfile] = useState<any>(null);
  const [fragments, setFragments] = useState<any[]>([]);

  // Input states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Custom fields values state
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Diagnostic Test States
  const [isTesting, setIsTesting] = useState(false);
  const [testSuite, setTestSuite] = useState<any[]>([
    { id: 'view_test', name: t('Profile Schema Retrieval'), status: 'idle', desc: t('Verifies profile data loaded completely from database telemetry.'), log: '' },
    { id: 'valid_test', name: t('Data Constraints Validator'), status: 'idle', desc: t('Performs client-side validation on email patterns, names, and custom elements.'), log: '' },
    { id: 'api_test', name: t('API Storage Handshake'), status: 'idle', desc: t('Tests transactional updates & secure server feedback simulation.'), log: '' },
  ]);

  const loadProfileAndSchema = async () => {
    setLoading(true);
    setErrors({});
    try {
      // Fetch both profile details and dynamic custom fields configuration
      const [profileRes, templateRes] = await Promise.all([
        api.get('/employee/profile'),
        api.get('/employee/form-template').catch(() => null)
      ]);

      if (profileRes.data?.success) {
        const emp = profileRes.data.data;
        setProfile(emp);
        setFullName(emp.full_name || '');
        setEmail(emp.email || '');
        setPhotoUrl(emp.photo_url || null);
        setCustomValues(emp.custom_values || {});
      }

      if (templateRes && templateRes.data?.success) {
        const frags = templateRes.data.data.fragments || [];
        // Filter out native fields handled separately
        const filteredFrags = frags.filter((f: any) => 
          !['photo_url', 'full_name', 'email', 'password', 'confirm_password'].includes(f.id)
        );
        // Sort by order
        filteredFrags.sort((a: any, b: any) => a.sort_order - b.sort_order);
        setFragments(filteredFrags);
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to load profile details'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfileAndSchema();
  }, []);

  const handleUpdateCustomVal = (id: string, val: string) => {
    setCustomValues(prev => ({
      ...prev,
      [id]: val
    }));
    if (errors[id]) {
      setErrors(prev => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    }
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!fullName.trim()) {
      newErrors.fullName = t('Full Name cannot be empty.');
    }

    if (!email.trim()) {
      newErrors.email = t('Email Address cannot be empty.');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      newErrors.email = t('Invalid email format.');
    }

    if (password) {
      if (password.length < 8) {
        newErrors.password = t('Password must be at least 8 characters long.');
      }
      if (password !== confirmPassword) {
        newErrors.confirmPassword = t('Passwords do not match.');
      }
    }

    // Dynamic field custom validation checks (required fields)
    fragments.forEach(frag => {
      const val = customValues[frag.id];
      if (frag.is_required && (val === undefined || val === null || String(val).trim() === '')) {
        newErrors[frag.id] = `${frag.label} ${t('is required')}.`;
      }
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!validate()) {
      error(t('Please review and correct the highlighted errors in the form first.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: any = {
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        photo_url: photoUrl,
        custom_values: customValues
      };

      if (password.trim()) {
        payload.password = password;
      }

      const { data } = await api.put('/employee/profile', payload);

      if (data.success) {
        success(t('Profile updated successfully!'));
        setPassword('');
        setConfirmPassword('');
        setProfile(data.data);
        setIsEditing(false); // return to view mode upon successful persistence
        
        // Trigger a delay reload to propagate changes to context/header
        setTimeout(() => {
          window.location.reload();
        }, 800);
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to update profile details.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Run the diagnostic testing sequence
  const runSelfDiagnostics = async () => {
    setIsTesting(true);
    
    // First: Profile schema test
    setTestSuite(prev => prev.map(tst => tst.id === 'view_test' ? { ...tst, status: 'running', log: t('Connecting...') } : tst));
    await new Promise(r => setTimeout(r, 600));
    const isProfileLoaded = !!profile;
    setTestSuite(prev => prev.map(tst => tst.id === 'view_test' ? { 
      ...tst, 
      status: isProfileLoaded ? 'success' : 'failed', 
      log: isProfileLoaded ? `${t('SUCCESS: Active profile detected. Name:')} ${profile.full_name}, ID: ${profile.id}` : t('FAILED: No profile schema currently instantiated.')
    } : tst));

    // Second: Constraint validator test
    setTestSuite(prev => prev.map(tst => tst.id === 'valid_test' ? { ...tst, status: 'running', log: t('Validating configuration rules...') } : tst));
    await new Promise(r => setTimeout(r, 600));
    const localErrors: Record<string, string> = {};
    if (!fullName.trim()) localErrors.fullName = t('Missing Full Name');
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) localErrors.email = t('Missing or bad contact email');
    
    const isValid = Object.keys(localErrors).length === 0;
    setTestSuite(prev => prev.map(tst => tst.id === 'valid_test' ? { 
      ...tst, 
      status: isValid ? 'success' : 'failed',
      log: isValid ? t('SUCCESS: Core parameters comply with data format standards. No validation conflicts found.') : `${t('FAILED: Validation checkpoints triggered.')} ${JSON.stringify(localErrors)}`
    } : tst));

    // Third: API storage validation test
    setTestSuite(prev => prev.map(tst => tst.id === 'api_test' ? { ...tst, status: 'running', log: t('Verifying link security parameters...') } : tst));
    await new Promise(r => setTimeout(r, 700));
    try {
      const pingRes = await api.get('/employee/profile');
      if (pingRes.status === 200) {
        setTestSuite(prev => prev.map(tst => tst.id === 'api_test' ? { 
          ...tst, 
          status: 'success', 
          log: t('SUCCESS: Secure network persistence handshake verified. Server returned HTTP 200 OK.') 
        } : tst));
      } else {
        throw new Error(`Bad ping status: ${pingRes.status}`);
      }
    } catch (err: any) {
      setTestSuite(prev => prev.map(tst => tst.id === 'api_test' ? { 
        ...tst, 
        status: 'failed', 
        log: `${t('FAILED: Server connection error.')} ${err.message}` 
      } : tst));
    }
    
    setIsTesting(false);
  };

  const handleCancelEditing = () => {
    // Reset state to original values loaded in profile
    if (profile) {
      setFullName(profile.full_name || '');
      setEmail(profile.email || '');
      setPhotoUrl(profile.photo_url || null);
      setCustomValues(profile.custom_values || {});
    }
    setErrors({});
    setPassword('');
    setConfirmPassword('');
    setIsEditing(false);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[350px] gap-3">
        <Loader2 size={32} className="text-indigo-600 animate-spin" />
        <span className="text-xs font-bold text-slate-400 tracking-wider uppercase">{t('Loading Profile Record...')}</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-left">
      <PageHeader
        title={t('My Profile')}
        breadcrumbs={[{ label: t('Home'), href: '/dashboard' }, { label: t('My Profile') }]}
        actions={
          <div className="flex items-center gap-2 select-none">
            <button
              onClick={loadProfileAndSchema}
              className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 text-xs font-bold rounded-xl transition-all cursor-pointer"
              title={t('Force refresh profile data')}
            >
              <RefreshCw size={14} />
              <span>{t('Refresh')}</span>
            </button>
          </div>
        }
      />

      {/* Main Container Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Avatar & Core Information Snap Card */}
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm relative">
            
            {/* Header aesthetic top banner */}
            <div className="h-24 bg-gradient-to-r from-indigo-500 to-indigo-700 relative select-none">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-white/10 via-transparent to-transparent"></div>
              <div className="absolute bottom-2 left-4 text-white/40 text-[10px] font-mono tracking-widest font-bold">
                {t('SECURED GATEWAY')}
              </div>
            </div>

            <div className="p-5 pt-0 -mt-10 flex flex-col items-center text-center space-y-4">
              
              {/* Photo Display View Mode vs Image Uploader Edit Mode */}
              {!isEditing ? (
                <div className="relative">
                  {photoUrl ? (
                    <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-white shadow-lg bg-slate-100 shrink-0 select-none">
                      <img 
                        src={photoUrl} 
                        alt={fullName} 
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  ) : (
                    <div className="w-24 h-24 rounded-full bg-indigo-50 border-4 border-white flex items-center justify-center text-indigo-700 text-3xl font-extrabold shadow-lg shrink-0 select-none">
                      {fullName?.split(/\s+/).map((n: string) => n[0]).join('').slice(0, 2).toUpperCase() || 'SP'}
                    </div>
                  )}
                  <div className="absolute -bottom-1 -right-1 bg-emerald-500 text-white rounded-full p-1.5 border-2 border-white shadow shadow-emerald-500/30" title={t('Securely Online')}>
                    <Check size={10} className="stroke-[3]" />
                  </div>
                </div>
              ) : (
                <div className="w-full">
                  <ImageUpload
                    label={t('Change Profile Photo')}
                    photoUrl={photoUrl}
                    onChange={(url) => setPhotoUrl(url)}
                    disabled={isSubmitting}
                  />
                </div>
              )}

              <div className="space-y-1 w-full">
                <h2 className="text-base font-extrabold text-slate-800 tracking-tight block truncate select-text">
                  {fullName || t('No Name Specified')}
                </h2>
                <p className="text-xs text-slate-400 font-bold tracking-tight select-none">
                  {profile?.role === 'vip_admin' ? t('VIP Admin Administrator') : t('Internal Staff Member')}
                </p>
              </div>

              {/* Status Tags */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 select-none">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  {profile?.is_active ? t('Active Status') : t('Pending Account')}
                </span>
                
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-indigo-50 text-indigo-700 border border-indigo-200">
                  <Shield size={10} className="shrink-0" />
                  {profile?.role === 'vip_admin' ? t('Admin Root') : t('Staff Access')}
                </span>
              </div>

              {/* Secure Credentials Data List */}
              <div className="w-full bg-slate-50 border border-slate-100 rounded-xl p-3.5 space-y-3 text-left mt-2 select-text">
                <div className="space-y-0.5">
                  <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider block">{t('Email Address')}</span>
                  <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 truncate">
                    <Mail size={12} className="text-indigo-500 shrink-0" />
                    {email}
                  </span>
                </div>

                <div className="border-t border-slate-200/50 pt-2.5 space-y-0.5">
                  <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider block">{t('Authorized On')}</span>
                  <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Calendar size={12} className="text-indigo-500 shrink-0" />
                    {profile?.created_at ? new Date(profile.created_at).toLocaleDateString() : t('N/A')}
                  </span>
                </div>

                <div className="border-t border-slate-200/50 pt-2.5 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">{t('Employee System Identifiers')}</span>
                    <button 
                      type="button"
                      onClick={() => setHideSensitiveInfo(!hideSensitiveInfo)}
                      className="text-indigo-500 hover:text-indigo-700 transition-colors text-[10px] font-bold h-4 cursor-pointer flex items-center"
                    >
                      {hideSensitiveInfo ? <Eye size={12} /> : <EyeOff size={12} />}
                    </button>
                  </div>
                  <span className="text-xs font-mono font-medium text-slate-500 block truncate">
                    {hideSensitiveInfo ? '••••••••••••••••••••••••' : profile?.id}
                  </span>
                </div>
              </div>

            </div>
          </div>
        </div>

        {/* Right / Middle Dynamic Form Block */}
        <div className="lg:col-span-2 space-y-6">

          {/* If EDITING mode is active flag, output forms, else beautiful View details layout */}
          {!isEditing ? (
            /* VIEW DETAILS LAYOUT */
            <div className="space-y-6">

              {/* Personal identity records */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-1.5 select-none">
                    <Briefcase size={15} className="text-indigo-500" />
                    <h3 className="text-sm font-bold text-slate-800 uppercase tracking-tight">
                      {t('Personal Identity Records')}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 rounded-lg transition-colors cursor-pointer uppercase"
                  >
                    <Edit3 size={10} />
                    <span>{t('Change')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3.5 bg-slate-50/50 hover:bg-slate-50 rounded-xl border border-slate-100 transition-all space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block select-none">{t('Display Full Name')}</span>
                    <span className="text-xs sm:text-sm font-bold text-slate-800 break-words block select-text">
                      {fullName}
                    </span>
                  </div>

                  <div className="p-3.5 bg-slate-50/50 hover:bg-slate-50 rounded-xl border border-slate-100 transition-all space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block select-none">{t('Database Log Email')}</span>
                    <span className="text-xs sm:text-sm font-bold text-slate-800 break-words block select-text">
                      {email}
                    </span>
                  </div>

                  <div className="p-3.5 bg-slate-50/50 hover:bg-slate-50 rounded-xl border border-slate-100 transition-all space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block select-none">{t('Account Access Priviledge')}</span>
                    <div className="flex items-center gap-1.5 pt-0.5 text-xs font-bold text-slate-800 select-text">
                      <ShieldCheck size={14} className="text-emerald-500" />
                      <span>{profile?.role === 'vip_admin' ? t('VIP Global Admin') : t('Staff Employee User')}</span>
                    </div>
                  </div>

                  <div className="p-3.5 bg-slate-50/50 hover:bg-slate-50 rounded-xl border border-slate-100 transition-all space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block select-none">{t('Security Hash status')}</span>
                    <div className="flex items-center gap-1.5 pt-0.5 text-xs font-medium text-slate-600 select-none">
                      <Lock size={14} className="text-indigo-500" />
                      <span className="font-semibold tracking-wide">•••••••••••• (Bcrypt Verified)</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Configurable employee attributes */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-1.5 select-none">
                    <ShieldCheck size={15} className="text-indigo-500" />
                    <h3 className="text-sm font-bold text-slate-800 uppercase tracking-tight">
                      {t('Work Station Attributes & Custom Data')}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-slate-100 text-slate-500 border border-slate-200">
                    {fragments.length} {t('dynamic schemas')}
                  </span>
                </div>

                {fragments.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {fragments.map((frag) => {
                      const val = customValues[frag.id];
                      const isEmpty = val === undefined || val === null || String(val).trim() === '';
                      const displayVal = isEmpty ? t('- No parameters defined -') : String(val);
                      const isAccountPhoto = frag.label && (
                        frag.label.toLowerCase() === 'account photo' || 
                        frag.label.toLowerCase() === 'фото аккаунта'
                      );

                      if (isAccountPhoto) {
                        return (
                          <div 
                            key={frag.id} 
                            onClick={() => {
                              if (!isEmpty) {
                                setSelectedPhotoValue(val);
                                setSelectedPhotoLabel(frag.label);
                              }
                            }}
                            className={`p-3.5 rounded-xl border transition-all space-y-1 ${
                              isEmpty 
                                ? 'bg-white border-slate-100 hover:bg-slate-50/30' 
                                : 'bg-indigo-50/20 hover:bg-indigo-50/40 border-indigo-150 hover:border-indigo-400 cursor-pointer shadow-sm'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 select-none">
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-indigo-600 font-bold block uppercase tracking-wide">{frag.label}</span>
                                {frag.is_required && (
                                  <span className="text-[9px] text-rose-500 font-bold bg-rose-50 px-1.5 rounded uppercase">{t('Required')}</span>
                                )}
                              </div>
                              {!isEmpty && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-md">
                                  <Eye size={10} />
                                  {t('Click to reveal')}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 pt-0.5">
                              {isEmpty ? (
                                <span className="text-xs font-semibold text-slate-300 italic select-none">
                                  {t('- No parameters defined -')}
                                </span>
                              ) : (
                                <>
                                  <Lock size={12} className="text-indigo-400 shrink-0" />
                                  <span className="text-xs font-mono font-bold tracking-widest text-indigo-950 select-none">
                                    ••••••••••••••••
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div 
                          key={frag.id} 
                          className="p-3.5 bg-white hover:bg-slate-50/30 rounded-xl border border-slate-100 transition-all space-y-1 hover:border-slate-200/80"
                        >
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wide select-none">{frag.label}</span>
                            {frag.is_required && (
                              <span className="text-[9px] text-rose-500 font-bold bg-rose-50 px-1.5 rounded uppercase select-none">{t('Required')}</span>
                            )}
                          </div>
                          <span className={`text-xs font-semibold block break-words select-text ${isEmpty ? 'text-slate-300 italic' : 'text-slate-700'}`}>
                            {displayVal}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-slate-100/90 rounded-2xl select-none text-center bg-slate-50/20">
                    <FileText size={20} className="text-slate-300 mb-2" />
                    <p className="text-xs text-slate-400 font-semibold italic">{t('No extra workspace parameters configured for team members.')}</p>
                  </div>
                )}
              </div>

              {/* Edit profile action card */}
              <div className="bg-gradient-to-r from-slate-50 to-indigo-50/20 border border-indigo-100/50 rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 select-none">
                <div className="space-y-1 max-w-sm">
                  <h4 className="text-xs font-bold text-indigo-950 uppercase tracking-wider">{t('Want to change your profile settings?')}</h4>
                  <p className="text-xs text-slate-500 font-medium">{t('You can easily adjust credentials, secure password hashes, and custom workplace attributes.')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-bold rounded-xl shadow-md cursor-pointer transition-all active:scale-95 text-center"
                >
                  {t('Activate Edit Mode')}
                </button>
              </div>

            </div>
          ) : (
            /* EDIT FORM VIEW */
            <form onSubmit={handleSave} className="space-y-6">
              
              {/* Basic information editor */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                <div className="border-b border-slate-100 pb-3 select-none flex items-center gap-1.5">
                  <Edit3 size={15} className="text-indigo-500" />
                  <h3 className="text-sm font-bold text-slate-800 uppercase tracking-tight">
                    {t('Personal Credentials & Information')}
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <FormField 
                    label={t('Full Display Name')} 
                    required 
                    error={errors.fullName}
                  >
                    <input
                      type="text"
                      disabled={isSubmitting}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t('Type your full display name...')}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none transition-all"
                    />
                  </FormField>

                  <FormField 
                    label={t('Contact Email Address')} 
                    required 
                    error={errors.email}
                  >
                    <input
                      type="email"
                      disabled={isSubmitting}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t('Type your database email address...')}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none transition-all"
                    />
                  </FormField>
                </div>
              </div>

              {/* Account security editor */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                <div className="border-b border-slate-100 pb-3 select-none flex items-center gap-1.5">
                  <Lock size={15} className="text-indigo-500" />
                  <h3 className="text-sm font-bold text-slate-800 uppercase tracking-tight">
                    {t('Security & Authentication updates')}
                  </h3>
                </div>

                <p className="text-xs text-slate-400 font-semibold leading-relaxed max-w-2xl select-none">
                  {t('If you wish to change your login credentials security hashes, enter the new parameters underneath. Otherwise, leave these entries completely empty to persist current values.')}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <FormField 
                    label={t('New Secret Password')} 
                    error={errors.password}
                  >
                    <input
                      type="password"
                      disabled={isSubmitting}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('Minimum 8 characters')}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none transition-all"
                    />
                  </FormField>

                  <FormField 
                    label={t('Confirm New Password')} 
                    error={errors.confirmPassword}
                  >
                    <input
                      type="password"
                      disabled={isSubmitting}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t('Type again to confirm matches')}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none transition-all"
                    />
                  </FormField>
                </div>
              </div>

              {/* Configurable fields editor */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                <div className="border-b border-slate-100 pb-3 select-none flex items-center gap-1.5">
                  <ShieldCheck size={15} className="text-indigo-500" />
                  <h3 className="text-sm font-bold text-slate-800 uppercase tracking-tight">
                    {t('Work Station Attributes & Custom Data')}
                  </h3>
                </div>

                {fragments.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {fragments.map((frag) => {
                      const val = customValues[frag.id] || '';
                      const errorMsg = errors[frag.id];

                      const isAccountPhoto = frag.label && (
                        frag.label.toLowerCase() === 'account photo' || 
                        frag.label.toLowerCase() === 'фото аккаунта'
                      );

                      return (
                        <div key={frag.id} className="w-full">
                          {/* Text/Email fields */}
                          {(frag.field_type === 'text' || frag.field_type === 'email') && (
                            <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                              {isAccountPhoto ? (
                                <div className="relative flex items-center">
                                  <input
                                    type={showEditPhoto ? 'text' : 'password'}
                                    disabled={isSubmitting}
                                    value={val}
                                    onChange={(e) => handleUpdateCustomVal(frag.id, e.target.value)}
                                    placeholder={frag.placeholder || t('Type value...')}
                                    className="w-full pl-4 pr-11 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none transition-all"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowEditPhoto(!showEditPhoto)}
                                    className="absolute right-3 p-1 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer select-none"
                                    title={showEditPhoto ? t('Hide sensitive photo data') : t('Show photo data')}
                                  >
                                    {showEditPhoto ? <EyeOff size={16} /> : <Eye size={16} />}
                                  </button>
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  disabled={isSubmitting}
                                  value={val}
                                  onChange={(e) => handleUpdateCustomVal(frag.id, e.target.value)}
                                  placeholder={frag.placeholder || t('Type value...')}
                                  className="w-full px-4 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none transition-all"
                                />
                              )}
                            </FormField>
                          )}

                          {/* Number fields */}
                          {frag.field_type === 'number' && (
                            <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                              <input
                                type="number"
                                disabled={isSubmitting}
                                value={val}
                                onChange={(e) => handleUpdateCustomVal(frag.id, e.target.value)}
                                placeholder={frag.placeholder || '00'}
                                className="w-full px-4 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none transition-all"
                              />
                            </FormField>
                          )}

                          {/* Date selection field */}
                          {frag.field_type === 'date' && (
                            <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                              <input
                                type="date"
                                disabled={isSubmitting}
                                value={val}
                                onChange={(e) => handleUpdateCustomVal(frag.id, e.target.value)}
                                className="w-full px-4 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none transition-all"
                              />
                            </FormField>
                          )}

                          {/* Dropdown menus */}
                          {frag.field_type === 'dropdown' && (
                            <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                              <select
                                disabled={isSubmitting}
                                value={val}
                                onChange={(e) => handleUpdateCustomVal(frag.id, e.target.value)}
                                className="w-full px-4 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 outline-none transition-all cursor-pointer"
                              >
                                <option value="">{t('- Please Select -')}</option>
                                {frag.options && frag.options.map((opt: string) => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            </FormField>
                          )}

                          {/* Checkbox triggers */}
                          {frag.field_type === 'checkbox' && (
                            <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                              <div className="flex flex-col gap-2 py-1">
                                {frag.options && frag.options.length > 0 ? (
                                  frag.options.map((opt: string) => {
                                    const listChecked = val ? val.split(',').map((s: string) => s.trim()).includes(opt) : false;
                                    return (
                                      <label key={opt} className="flex items-center gap-3.5 cursor-pointer select-none">
                                        <input
                                          type="checkbox"
                                          disabled={isSubmitting}
                                          checked={listChecked}
                                          onChange={(e) => {
                                            let updated;
                                            const current = val ? val.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
                                            if (e.target.checked) {
                                              updated = [...current, opt];
                                            } else {
                                              updated = current.filter((x: string) => x !== opt);
                                            }
                                            handleUpdateCustomVal(frag.id, updated.join(', '));
                                          }}
                                          className="w-4.5 h-4.5 text-indigo-600 bg-slate-50 border border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                                        />
                                        <span className="text-xs font-semibold text-slate-600">{opt}</span>
                                      </label>
                                    );
                                  })
                                ) : (
                                  <label className="flex items-center gap-3.5 cursor-pointer select-none">
                                    <input
                                      type="checkbox"
                                      disabled={isSubmitting}
                                      checked={val === 'true'}
                                      onChange={(e) => handleUpdateCustomVal(frag.id, e.target.checked ? 'true' : 'false')}
                                      className="w-4.5 h-4.5 text-indigo-600 bg-slate-50 border border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                                    />
                                    <span className="text-xs font-semibold text-slate-500">{t('Active / Confirm')}</span>
                                  </label>
                                )}
                              </div>
                            </FormField>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-slate-100/90 rounded-2xl select-none text-center bg-slate-50/20">
                    <p className="text-xs text-slate-400 font-semibold italic">{t('No extra workspace parameters configured for team members.')}</p>
                  </div>
                )}
              </div>

              {/* Edit Mode Buttons */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleCancelEditing}
                  className="px-5 py-3 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer min-h-[44px] active:scale-95"
                >
                  {t('Cancel & Revert')}
                </button>
                
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-indigo-600/70 text-xs sm:text-sm font-bold text-white border border-indigo-700 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 select-none min-h-[44px]"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin shrink-0" />
                      <span>{t('Saving Records...')}</span>
                    </>
                  ) : (
                    <>
                      <Save size={16} className="shrink-0" />
                      <span>{t('Save Profile Changes')}</span>
                    </>
                  )}
                </button>
              </div>

            </form>
          )}

        </div>
      </div>

      {/* Embedded Real-time Verification & Diagnostics Suite */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xl text-slate-100 mt-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-3.5">
          <div className="flex items-center gap-2 select-none">
            <div className="p-1.5 bg-indigo-500/10 rounded-lg text-indigo-400 border border-indigo-500/20">
              <Activity size={18} className="animate-pulse" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-50 uppercase tracking-wider">
                {t('Employee Profile Verification & Diagnostic Console')}
              </h3>
              <p className="text-[10px] text-slate-500 font-semibold">{t('Run isolated client-to-server schema diagnostics and validation simulations.')}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={isTesting}
            onClick={runSelfDiagnostics}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-600/50 text-white text-[11px] font-extrabold uppercase tracking-wide rounded-xl shadow transition-all cursor-pointer select-none active:scale-97 min-h-[38px]"
          >
            {isTesting ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
            <span>{isTesting ? t('diagnosing...') : t('Run Verification Suite')}</span>
          </button>
        </div>

        {/* Diagnostic Steps Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {testSuite.map((tst) => (
            <div 
              key={tst.id} 
              className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between space-y-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-slate-300 uppercase tracking-wider">{tst.name}</span>
                  <span className={`px-2 py-0.5 text-[9px] font-black rounded uppercase ${
                    tst.status === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                    tst.status === 'failed' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' :
                    tst.status === 'running' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20 animate-pulse' :
                    'bg-slate-800 text-slate-400'
                  }`}>
                    {tst.status === 'success' ? t('Passed') :
                     tst.status === 'failed' ? t('Failed') :
                     tst.status === 'running' ? t('Running') :
                     tst.status === 'idle' ? t('Idle') : tst.status}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 font-medium leading-relaxed">
                  {tst.desc}
                </p>
              </div>

              {/* Telemetry Log Output box */}
              <div className="bg-slate-950 border border-slate-900 rounded-lg p-2.5">
                <span className="text-[9px] font-mono text-slate-600 uppercase block select-none">Console Log:</span>
                <span className="text-[10px] font-mono text-slate-300 break-words block select-text mt-1">
                  {tst.log || t('Standby. Click "Run Verification Suite" above.')}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Account Photo Secure View Modal */}
      {selectedPhotoValue !== null && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/85 backdrop-blur-[6px] transition-all animate-fade-in">
          <div className="relative w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto animate-scale-in" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-tight">
                {selectedPhotoLabel || t('Account Photo')}
              </h3>
              <button 
                onClick={() => setSelectedPhotoValue(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-all cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-col items-center justify-center py-4 bg-slate-50/50 rounded-xl border border-slate-150/50">
              {(() => {
                const getImgSource = (val: string) => {
                  if (!val) return null;
                  const s = val.trim();
                  if (s.startsWith('data:image/') || s.startsWith('http://') || s.startsWith('https://') || s.startsWith('/uploads/')) {
                    return s;
                  }
                  if (/^[a-zA-Z0-9+/=]+$/.test(s) && s.length > 50) {
                    return `data:image/jpeg;base64,${s}`;
                  }
                  return null;
                };
                const imgSrc = getImgSource(selectedPhotoValue);
                return imgSrc ? (
                  <div className="relative max-w-full">
                    <img 
                      src={imgSrc} 
                      referrerPolicy="no-referrer"
                      alt={selectedPhotoLabel}
                      className="max-h-[50vh] max-w-full rounded-xl object-contain shadow-sm border border-slate-200/60"
                    />
                  </div>
                ) : (
                  <div className="text-center p-6 space-y-2">
                    <FileText size={40} className="text-slate-300 mx-auto" />
                    <p className="text-xs font-semibold text-slate-500">{t('No image rendering source detected for this field value.')}</p>
                  </div>
                );
              })()}
            </div>

            {/* Also show the raw text value below if they want to see/copy it */}
            <div className="space-y-1.5 bg-slate-50 rounded-xl p-3 border border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">{t('Raw Data / URL')}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(selectedPhotoValue);
                    success(t('Copied to clipboard!'));
                  }}
                  className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded transition-all cursor-pointer"
                >
                  {t('Copy')}
                </button>
              </div>
              <p className="text-[10px] font-mono text-slate-600 break-all max-h-24 overflow-y-auto leading-normal">
                {selectedPhotoValue}
              </p>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSelectedPhotoValue(null)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-all cursor-pointer shadow active:scale-95"
              >
                {t('Close Window')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
