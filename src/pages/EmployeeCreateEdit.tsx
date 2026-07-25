import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, Link, useLocation } from 'react-router-dom';
import { 
  Loader2, 
  Save, 
  X, 
  Eye, 
  EyeOff, 
  Wrench, 
  Plus, 
  Trash2, 
  ShieldCheck, 
  Check, 
  Layers, 
  Sparkles,
  ArrowUp,
  ArrowDown,
  ArrowLeft
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import PageHeader from '../components/PageHeader';
import FormField from '../components/FormField';
import ImageUpload from '../components/ImageUpload';
import DeleteConfirmModal from '../components/Modal';

export default function EmployeeCreateEdit() {
  const { id } = useParams();
  const isEdit = !!id;
  const navigate = useNavigate();
  const { success, error } = useToast();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isActive, setIsActive] = useState(true);
  
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const initialTab = (searchParams.get('tab') === 'builder' || location.state?.tab === 'builder') ? 'builder' : 'form';

  // Dynamic tab selector: 'form' (Live Registration Form) vs 'builder' (VIP Admin Form Constructor Mode)
  const [activeTab, setActiveTab] = useState<'form' | 'builder'>(initialTab);

  // Dynamic Employee registration shape
  const [employeeForm, setEmployeeForm] = useState<any>(null);
  const [fragments, setFragments] = useState<any[]>([]);

  // Unified Form Inputs State mapped by fragment ID
  const [formValues, setFormValues] = useState<Record<string, any>>({});
  
  // Error triggers mapped by fragment ID
  const [formErrors, setFormErrors] = useState<Record<string, string | null>>({});

  // Password visibility mapped by fragment ID or type
  const [showPwd, setShowPwd] = useState<Record<string, boolean>>({});

  // Form Builder Mode State for adding a brand new field
  const [newLabel, setNewLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState('text');
  const [newIsRequired, setNewIsRequired] = useState(false);
  const [newPlaceholder, setNewPlaceholder] = useState('');
  const [newMask, setNewMask] = useState('');
  const [newOptionsString, setNewOptionsString] = useState('');
  const [newSelectionMode, setNewSelectionMode] = useState<'single' | 'multiple'>('multiple');
  const [isAddingField, setIsAddingField] = useState(false);

  // Load employee form schema details and user record (if in Edit Mode)
  const loadFormSchemaAndData = async () => {
    try {
      // 1. Fetch customized form descriptor & its fragments
      const formRes = await api.get('/admin/employee-form');
      const formObj = formRes.data.data;
      setEmployeeForm(formObj);
      
      const loadedFragments = formObj.fragments || [];
      // Sort fragments by sort_order
      const sortedFragments = [...loadedFragments].sort((a: any, b: any) => a.sort_order - b.sort_order);
      setFragments(sortedFragments);

      // 2. Initialize default safe initial values
      const initialVals: Record<string, any> = {};
      sortedFragments.forEach((frag: any) => {
        initialVals[frag.id] = frag.field_type === 'checkbox' ? 'false' : '';
      });

      // 3. If in Edit Mode, download employee details and prefill values
      if (isEdit) {
        const { data } = await api.get(`/admin/employees/${id}`);
        const emp = data.data;
        setIsActive(emp.is_active);

        sortedFragments.forEach((frag: any) => {
          if (frag.id === 'photo_url' || frag.field_type === 'image') {
            initialVals[frag.id] = emp.photo_url || null;
          } else if (frag.id === 'full_name') {
            initialVals[frag.id] = emp.full_name || '';
          } else if (frag.id === 'email') {
            initialVals[frag.id] = emp.email || '';
          } else if (frag.id === 'password' || frag.id === 'confirm_password') {
            initialVals[frag.id] = ''; // Do not reveal existing password hashes
          } else {
            // custom field mapping from custom_values
            initialVals[frag.id] = emp.custom_values?.[frag.id] !== undefined ? emp.custom_values[frag.id] : '';
          }
        });
      }

      setFormValues(initialVals);
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Workspace sync issues'));
      navigate('/admin/employees');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFormSchemaAndData();
  }, [id, isEdit]);

  // Validation Logic
  const validateForm = () => {
    let isValid = true;
    const errors: Record<string, string | null> = {};

    fragments.forEach((frag) => {
      const val = formValues[frag.id];

      // 1. Check required attributes
      if (frag.is_required) {
        if (frag.field_type === 'checkbox') {
          if (val !== 'true' && (!val || val.length === 0)) {
            errors[frag.id] = t('This checkbox selection is required');
            isValid = false;
          }
        } else {
          // In edit mode password can be left empty
          if (isEdit && (frag.id === 'password' || frag.id === 'confirm_password')) {
            // skip
          } else if (val === undefined || val === null || val.toString().trim() === '') {
            errors[frag.id] = `${frag.label} ${t('is required')}`;
            isValid = false;
          }
        }
      }

      // 2. Format / Email matches
      if ((frag.field_type === 'email' || frag.id === 'email') && val && val.toString().trim() !== '') {
        if (!/\S+@\S+\.\S+/.test(val.toString().trim())) {
          errors[frag.id] = t('A valid email address is required');
          isValid = false;
        }
      }

      // 3. Password requirements
      if ((frag.field_type === 'password' || frag.id === 'password') && val && val.toString() !== '') {
        if (val.toString().length < 8) {
          errors[frag.id] = t('Password must be at least 8 characters long');
          isValid = false;
        }
      }

      // 4. Password Confirmation
      if (frag.id === 'confirm_password') {
        const passwordFrag = fragments.find(f => f.id === 'password' || f.field_type === 'password');
        const passVal = passwordFrag ? (formValues[passwordFrag.id] || '') : '';
        const confVal = val || '';
        if (passVal !== confVal) {
          errors[frag.id] = t('Passwords must match exactly');
          isValid = false;
        }
      }

      // 5. Input Mask / Regex Guard
      if (frag.mask && val && val.toString().trim() !== '') {
        try {
          const regex = new RegExp(frag.mask);
          if (!regex.test(val.toString().trim())) {
            errors[frag.id] = `${t('Invalid input pattern. Expected:')} ${frag.mask}`;
            isValid = false;
          }
        } catch (e) {
          console.error('Configured regex is invalid:', frag.mask);
        }
      }
    });

    setFormErrors(errors);
    return isValid;
  };

  // Submit dynamic form data
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) {
      error(t('Please review and correct form field validation errors before continuing.'));
      return;
    }

    setIsSubmitting(true);
    try {
      // Determine existences of standard inputs
      const hasPhotoField = fragments.some(f => f.id === 'photo_url' || f.field_type === 'image');
      const hasNameField = fragments.some(f => f.id === 'full_name' || f.field_type === 'text');
      const hasEmailField = fragments.some(f => f.id === 'email' || f.field_type === 'email');
      const hasPasswordField = fragments.some(f => f.id === 'password' || f.field_type === 'password');

      // Smart resolution & fallbacks
      const photoId = fragments.find(f => f.id === 'photo_url')?.id || fragments.find(f => f.field_type === 'image')?.id;
      const resolvedPhotoUrl = hasPhotoField && photoId ? (formValues[photoId] || null) : null;

      const nameId = fragments.find(f => f.id === 'full_name')?.id || fragments.find(f => f.field_type === 'text' && f.id !== 'photo_url')?.id;
      const resolvedFullName = hasNameField && nameId ? (formValues[nameId]?.trim() || `Employee ${Date.now()}`) : `Employee ${Date.now()}`;

      const emailId = fragments.find(f => f.id === 'email')?.id || fragments.find(f => f.field_type === 'email')?.id;
      const resolvedEmail = hasEmailField && emailId 
        ? (formValues[emailId]?.trim()?.toLowerCase() || `emp_${Math.random().toString(36).substring(2, 8)}${Date.now()}@university.edu`) 
        : `emp_${Math.random().toString(36).substring(2, 8)}${Date.now()}@university.edu`;

      const passId = fragments.find(f => f.id === 'password')?.id || fragments.find(f => f.field_type === 'password')?.id;
      const resolvedPassword = hasPasswordField && passId ? (formValues[passId] || '') : '';

      // Map everything else to custom values
      const custom_values: Record<string, any> = {};
      fragments.forEach((frag) => {
        if (!['photo_url', 'full_name', 'email', 'password', 'confirm_password'].includes(frag.id)) {
          custom_values[frag.id] = formValues[frag.id] !== undefined ? formValues[frag.id] : '';
        }
      });

      const payload: any = {
        full_name: resolvedFullName,
        email: resolvedEmail,
        is_active: isActive,
        custom_values: custom_values,
        photo_url: resolvedPhotoUrl
      };

      if (!isEdit || (resolvedPassword && resolvedPassword.trim() !== '')) {
        // Enforce password value with general generator fallback if deleted
        payload.password = resolvedPassword || (Math.random().toString(36).substring(2, 10) + 'A1&a');
      }

      if (isEdit) {
        await api.put(`/admin/employees/${id}`, payload);
        success(t('Employee card updated successfully.'));
      } else {
        await api.post('/admin/employees', payload);
        success(t('Employee registered successfully in system records.'));
      }

      navigate('/admin/employees');
    } catch (err: any) {
      if (err.response?.status === 409) {
        // Set error on the email field specifically if present
        const emailId = fragments.find(f => f.id === 'email' || f.field_type === 'email')?.id;
        if (emailId) {
          setFormErrors(prev => ({ ...prev, [emailId]: t('This email is already in use.') }));
        }
        error(t('This email is already in use.'));
      } else {
        error(err.response?.data?.message || err.message || t('Employee registration operation failed.'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // ===============================================
  // Dynamic Form Builder Helper Functions
  // ===============================================
  const handleAddNewField = async () => {
    if (!newLabel.trim()) {
      error(t('Label is required for the new field.'));
      return;
    }
    setIsAddingField(true);
    try {
      const payload = {
        label: newLabel.trim(),
        field_type: newFieldType,
        is_required: newIsRequired,
        placeholder: newPlaceholder.trim(),
        mask: newMask.trim(),
        options: newOptionsString.split(',').map((s: string) => s.trim()).filter(Boolean),
        selection_mode: newSelectionMode,
      };
      
      await api.post(`/admin/forms/${employeeForm.id}/fragments`, payload);
      success(t('New custom form field created successfully.'));
      
      // Reset inputs
      setNewLabel('');
      setNewFieldType('text');
      setNewIsRequired(false);
      setNewPlaceholder('');
      setNewMask('');
      setNewOptionsString('');
      setNewSelectionMode('multiple');
      
      // Reload fragments
      await loadFormSchemaAndData();
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Could not create custom field.'));
    } finally {
      setIsAddingField(false);
    }
  };

  const handleUpdateFieldAttributes = async (fragId: string, updatedPayload: any) => {
    try {
      await api.put(`/admin/forms/${employeeForm.id}/fragments/${fragId}`, updatedPayload);
      success(t('Field configuration saved and populated.'));
      await loadFormSchemaAndData();
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to update field parameters.'));
    }
  };

  const handleDeleteField = async (fragId: string) => {
    try {
      await api.delete(`/admin/forms/${employeeForm.id}/fragments/${fragId}`);
      success(t('Form field deleted successfully.'));
      await loadFormSchemaAndData();
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Operation failed.'));
    }
  };

  const handleReorder = async (direction: 'up' | 'down', index: number) => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === fragments.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const reordered = [...fragments];
    const temp = reordered[index];
    reordered[index] = reordered[targetIndex];
    reordered[targetIndex] = temp;

    try {
      // Re-assign sort orders sequentially
      const orderedIds = reordered.map(f => f.id);
      await api.patch(`/admin/forms/${employeeForm.id}/fragments/reorder`, { orderedIds });
      success(t('Reordering saved.'));
      // Update local state temporarily, then sync
      setFragments(reordered);
    } catch (err: any) {
      error(t('Reindexing order failed.'));
    }
  };

  // Rendering loading state
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-2">
        <Loader2 size={32} className="text-indigo-600 animate-spin" />
        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{t('Loading Form Schema...')}</span>
      </div>
    );
  }

  const breadcrumbs = [
    { label: 'Home', href: '/dashboard' },
    { label: 'Employee Accounts', href: '/admin/employees' },
    { label: isEdit ? t('Edit Employee') : t('New Registration') }
  ];

  const fieldTypesList = [
    { value: 'text', label: t('Text Input') },
    { value: 'textarea', label: t('Multiline Text Area') },
    { value: 'number', label: t('Numeric ID') },
    { value: 'date', label: t('Date Selector') },
    { value: 'dropdown', label: t('Dropdown Selection') },
    { value: 'checkbox', label: t('Checkbox Toggle') },
    { value: 'email', label: t('Email Field') },
    { value: 'password', label: t('Password Field') },
    { value: 'image', label: t('Profile Photo') },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 pb-16">
      <PageHeader
        title={isEdit ? t('Modify Account Profile') : t('New Employee Onboarding')}
        breadcrumbs={breadcrumbs}
      />

      <div className="mb-6 flex">
        <Link
          to="/admin/employees"
          className="text-xs text-slate-400 font-bold hover:text-slate-600 flex items-center gap-1 transition-colors hover:underline"
        >
          <ArrowLeft size={14} />
          {t("Cancel and return to registry")}
        </Link>
      </div>

      {/* Admin Quick Action Panel for Constructor Toggle */}
      <div className="mb-6 flex flex-col sm:flex-row items-center justify-between bg-slate-900 text-white rounded-2xl p-4 shadow-md gap-4">
        <div className="flex items-center gap-3">
          <div className="bg-indigo-500/20 p-2.5 rounded-xl border border-indigo-500/30 text-indigo-400">
            <ShieldCheck size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm tracking-tight">{t("Dynamic Registration Schema Optimizer")}</span>
              <span className="bg-amber-400 text-slate-950 text-[10px] uppercase font-black px-1.5 py-0.5 rounded-md tracking-wider">VIP</span>
            </div>
            <p className="text-xs text-slate-400 font-medium mt-0.5">{t("Configure standard attributes, modify fields, add validation rules, or design custom registration parameters on the fly.")}</p>
          </div>
        </div>

        {/* Dynamic Mode Switcher Tabs */}
        <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700/60 self-stretch sm:self-auto shrink-0 font-sans">
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'form' 
                ? 'bg-indigo-600 text-white shadow-sm' 
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers size={14} />
            {t("1. Active Form")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('builder')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'builder' 
                ? 'bg-indigo-600 text-white shadow-sm' 
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Wrench size={14} />
            {t("2. Field Builder")}
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'form' ? (
          /* ==========================================================
             TAB 1: LIVE REGISTER FORM
             ========================================================== */
          <motion.div
            key="form-view"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
            className="flex justify-center"
          >
            <div className="w-full max-w-[580px] bg-white border border-slate-200/90 rounded-3xl shadow-sm p-6 sm:p-8 md:p-10 relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-600" />
              
              <div className="mb-6 text-center select-none">
                <h2 className="text-lg font-bold text-slate-800 tracking-tight">{isEdit ? t("Edit Account details") : t("Register Employee")}</h2>
                <p className="text-xs text-slate-400 font-semibold mt-1">{t("All fields rendered dynamically based on active system configuration.")}</p>
              </div>

              <form onSubmit={handleSubmit} className="flex flex-col gap-6">
                {fragments.length === 0 ? (
                  <div className="py-8 text-center text-slate-400 text-xs font-bold border border-dashed rounded-2xl">
                    {t("Every field was removed! Click \"Field Builder\" to add custom fields.")}
                  </div>
                ) : (
                  fragments.map((frag) => {
                    const value = formValues[frag.id] || '';
                    const errorMsg = formErrors[frag.id];

                    const updateVal = (newVal: any) => {
                      setFormValues(prev => ({
                        ...prev,
                        [frag.id]: newVal
                      }));
                    };

                    return (
                      <div key={frag.id} className="w-full">
                        {/* 1. PROFILE PHOTO TYPE */}
                        {frag.field_type === 'image' && (
                          <ImageUpload
                            label={frag.label}
                            photoUrl={value}
                            onChange={(url) => updateVal(url)}
                            disabled={isSubmitting}
                          />
                        )}

                        {/* 2. TEXT TYPE */}
                        {frag.field_type === 'text' && (
                          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                            <input
                              type="text"
                              disabled={isSubmitting}
                              placeholder={frag.placeholder || t("Enter text...")}
                              value={value}
                              onChange={(e) => updateVal(e.target.value)}
                              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400"
                            />
                          </FormField>
                        )}

                        {/* 3. EMAIL TYPE */}
                        {frag.field_type === 'email' && (
                          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                            <input
                              type="email"
                              disabled={isSubmitting}
                              placeholder={frag.placeholder || t("e.g. employee@university.edu")}
                              value={value}
                              onChange={(e) => updateVal(e.target.value)}
                              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400"
                            />
                          </FormField>
                        )}

                        {/* 4. PASSWORD TYPE */}
                        {frag.field_type === 'password' && (
                          <FormField 
                            label={`${frag.label} ${isEdit ? t('(Leave blank to keep unchanged)') : ''}`} 
                            required={isEdit ? false : frag.is_required} 
                            error={errorMsg}
                          >
                            <div className="relative">
                              <input
                                type={showPwd[frag.id] ? 'text' : 'password'}
                                disabled={isSubmitting}
                                placeholder={frag.placeholder || (isEdit ? '••••••••' : t('Minimum 8 characters'))}
                                value={value}
                                onChange={(e) => updateVal(e.target.value)}
                                className="w-full px-4 pr-10 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPwd(p => ({ ...p, [frag.id]: !p[frag.id] }))}
                                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                              >
                                {showPwd[frag.id] ? <EyeOff size={15} /> : <Eye size={15} />}
                              </button>
                            </div>
                          </FormField>
                        )}

                        {/* 5. TEXTAREA TYPE */}
                        {frag.field_type === 'textarea' && (
                          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                            <textarea
                              disabled={isSubmitting}
                              rows={3}
                              placeholder={frag.placeholder || t("Enter multiline text...")}
                              value={value}
                              onChange={(e) => updateVal(e.target.value)}
                              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400 resize-none"
                            />
                          </FormField>
                        )}

                        {/* 6. NUMBER TYPE */}
                        {frag.field_type === 'number' && (
                          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                            <input
                              type="number"
                              disabled={isSubmitting}
                              placeholder={frag.placeholder || t("Enter number...")}
                              value={value}
                              onChange={(e) => updateVal(e.target.value)}
                              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400 animate-none"
                            />
                          </FormField>
                        )}

                        {/* 7. DATE TYPE */}
                        {frag.field_type === 'date' && (
                          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                            <input
                              type="date"
                              disabled={isSubmitting}
                              value={value}
                              onChange={(e) => updateVal(e.target.value)}
                              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all cursor-pointer"
                            />
                          </FormField>
                        )}

                        {/* 8. DROPDOWN SELECTION */}
                        {frag.field_type === 'dropdown' && (
                          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                            <select
                              disabled={isSubmitting}
                              value={value}
                              onChange={(e) => updateVal(e.target.value)}
                              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-700 outline-none transition-all cursor-pointer"
                            >
                              <option value="">{t("-- Select Option --")}</option>
                              {frag.options && frag.options.length > 0 ? (
                                frag.options.map((opt: string) => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))
                              ) : (
                                <>
                                  <option value="Yes">{t("Yes")}</option>
                                  <option value="No">{t("No")}</option>
                                  <option value="Other">{t("Other")}</option>
                                </>
                              )}
                            </select>
                          </FormField>
                        )}

                        {/* 9. CHECKBOX TOGGLES */}
                        {frag.field_type === 'checkbox' && (
                          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
                            <div className="flex flex-col gap-2.5 py-1">
                              {frag.options && frag.options.length > 0 ? (
                                frag.options.map((opt: string) => {
                                  const listChecked = value ? value.split(',').map((s: string) => s.trim()).includes(opt) : false;
                                  return (
                                    <label key={opt} className="flex items-center gap-3 cursor-pointer select-none">
                                      <input
                                        type="checkbox"
                                        disabled={isSubmitting}
                                        checked={listChecked}
                                        onChange={(e) => {
                                          let updated;
                                          if (frag.selection_mode === 'single') {
                                            updated = e.target.checked ? [opt] : [];
                                          } else {
                                            const current = value ? value.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
                                            if (e.target.checked) {
                                              updated = [...current, opt];
                                            } else {
                                              updated = current.filter((x: string) => x !== opt);
                                            }
                                          }
                                          updateVal(updated.join(', '));
                                        }}
                                        className="w-4.5 h-4.5 text-indigo-600 bg-slate-50 border border-slate-300 rounded focus:ring-indigo-500 focus:ring-2 cursor-pointer"
                                      />
                                      <span className="text-xs font-semibold text-slate-600">{opt}</span>
                                    </label>
                                  );
                                })
                              ) : (
                                <label className="flex items-center gap-3 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    disabled={isSubmitting}
                                    checked={value === 'true'}
                                    onChange={(e) => updateVal(e.target.checked ? 'true' : 'false')}
                                    className="w-4.5 h-4.5 text-indigo-600 bg-slate-50 border border-slate-300 rounded focus:ring-indigo-500 focus:ring-2 cursor-pointer"
                                  />
                                  <span className="text-xs font-semibold text-slate-500">{t("Active / Confirm")}</span>
                                </label>
                              )}
                            </div>
                          </FormField>
                        )}
                      </div>
                    );
                  })
                )}

                {/* Account Status Toggle Switch */}
                <div className="flex items-center justify-between p-4 bg-slate-50/80 rounded-xl border border-slate-200/40 my-1">
                  <div className="flex flex-col select-none">
                    <span className="text-sm font-bold text-slate-700">{t("Account Sign-in Status")}</span>
                    <span className="text-xs font-semibold text-slate-400 mt-0.5">{t("Determines if the worker can access system dashboard.")}</span>
                  </div>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setIsActive(!isActive)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer outline-none ${
                      isActive ? 'bg-indigo-600 border border-indigo-700' : 'bg-slate-300 border border-slate-400'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        isActive ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Submit Actions */}
                <div className="flex flex-col gap-3 mt-4">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-3 sm:py-2.5 pl-4 pr-[28px] bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-indigo-600/70 text-sm font-bold text-white rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[97%] select-none touch-manipulation overflow-hidden"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin shrink-0" />
                        <span className="truncate text-xs sm:text-sm font-bold">{t("Saving Records...")}</span>
                      </>
                    ) : (
                      <>
                        <Save size={16} className="shrink-0" />
                        <span className="truncate text-xs sm:text-sm font-bold">{isEdit ? t('Save Dynamic Profile Details') : t('Onboard Dynamic Employee')}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        ) : (
          /* ==========================================================
             TAB 2: INTERACTIVE FIELD BUILDER CONSTRUCTOR
             ========================================================== */
          <motion.div
            key="builder-view"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-6"
          >
            {/* Left/Middle Column: List of Existing Fields Cards */}
            <div className="lg:col-span-2 flex flex-col gap-4">
              <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-4 sm:p-6 text-left">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4 select-none">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 uppercase tracking-tight flex items-center gap-1.5">
                      <Sparkles size={16} className="text-indigo-500 animate-pulse" />
                      {t("Current Field Schematics")}
                    </h3>
                    <p className="text-xs text-slate-400 font-semibold mt-0.5">{t("Edit parameters of existing fields or delete them instantly from registration shapes.")}</p>
                  </div>
                  <span className="bg-indigo-50 text-indigo-700 font-extrabold text-[11px] px-2.5 py-1 rounded-[25%] sm:rounded-full border border-indigo-100 animate-pulse uppercase">
                    {fragments.length} {t("Fields Live")}
                  </span>
                </div>

                <div className="flex flex-col gap-4">
                  {fragments.map((frag, idx) => {
                    return (
                      <FieldEditorCard
                        key={frag.id}
                        frag={frag}
                        index={idx}
                        total={fragments.length}
                        onUpdate={handleUpdateFieldAttributes}
                        onDelete={handleDeleteField}
                        onReorder={handleReorder}
                        fieldTypesList={fieldTypesList}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Custom Field Addition Panel */}
            <div className="lg:col-span-1 flex flex-col gap-4">
              <div className="bg-white border border-slate-200/95 shadow-sm rounded-2xl p-5 text-left sticky top-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 mb-4 select-none">
                  <div className="w-2 h-2 rounded-full bg-indigo-500 animate-ping" />
                  <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-wider">{t("Create New Custom Field")}</h4>
                </div>

                <div className="flex flex-col gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">{t("Field Name / Label")}</label>
                    <input
                      type="text"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      placeholder={t("e.g. Phone Number, Address...")}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-700 outline-none transition-all placeholder:text-slate-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">{t("Input/Media Type")}</label>
                    <select
                      value={newFieldType}
                      onChange={(e) => setNewFieldType(e.target.value)}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-700 outline-none transition-all cursor-pointer"
                    >
                      {fieldTypesList.map(item => (
                        <option key={item.value} value={item.value}>{item.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">{t("Placeholder / Helper Text")}</label>
                    <input
                      type="text"
                      value={newPlaceholder}
                      onChange={(e) => setNewPlaceholder(e.target.value)}
                      placeholder={t("e.g. +1 (555) 000-0000")}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-700 outline-none transition-all placeholder:text-slate-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                      {t("Input Validation Mask (RegEx)")}
                    </label>
                    <input
                      type="text"
                      value={newMask}
                      onChange={(e) => setNewMask(e.target.value)}
                      placeholder={t("e.g. ^\\d{3}-\\d{3}-\\d{4}$")}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-700 outline-none transition-all placeholder:text-slate-400 font-mono"
                    />
                  </div>

                  {(newFieldType === 'dropdown' || newFieldType === 'checkbox') && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                          {t("Options (comma-separated)")}
                        </label>
                        <textarea
                          rows={3}
                          value={newOptionsString}
                          onChange={(e) => setNewOptionsString(e.target.value)}
                          placeholder={t("e.g. Option A, Option B, Option C")}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-700 outline-none transition-all placeholder:text-slate-400 resize-none"
                        />
                      </div>

                      {newFieldType === 'checkbox' && (
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                            {t("Choice Mode")}
                          </label>
                          <div className="flex flex-col gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3 shadow-sm select-none">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name="new-selection-mode"
                                value="multiple"
                                checked={newSelectionMode === 'multiple'}
                                onChange={() => setNewSelectionMode('multiple')}
                                className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                              />
                              <span className="text-xs font-bold text-slate-600">{t("Several options (Multiple choices)")}</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name="new-selection-mode"
                                value="single"
                                checked={newSelectionMode === 'single'}
                                onChange={() => setNewSelectionMode('single')}
                                className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                              />
                              <span className="text-xs font-bold text-slate-600">{t("One answer (Single choice)")}</span>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between py-1 bg-slate-50 p-3 rounded-xl border border-slate-200/30">
                    <span className="text-xs font-bold text-slate-600">{t("Required field")}</span>
                    <button
                      type="button"
                      onClick={() => setNewIsRequired(!newIsRequired)}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer outline-none ${
                        newIsRequired ? 'bg-indigo-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                          newIsRequired ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddNewField}
                    disabled={isAddingField || !newLabel.trim()}
                    className="w-full mt-2 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:border-transparent border border-indigo-700 text-xs font-bold text-white rounded-xl shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[98%]"
                  >
                    {isAddingField ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        {t("Creating Field...")}
                      </>
                    ) : (
                      <>
                        <Plus size={14} />
                        {t("Deploy New Form Field")}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ==========================================================
   SELF-CONTAINED SUB-COMPONENT: FIELD CONFIGURATION CARD
   ========================================================== */
interface FieldEditorCardProps {
  key?: any;
  frag: any;
  index: number;
  total: number;
  onUpdate: (id: string, payload: any) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onReorder: (direction: 'up' | 'down', index: number) => Promise<void>;
  fieldTypesList: Array<{ value: string; label: string }>;
}

function FieldEditorCard({
  frag,
  index,
  total,
  onUpdate,
  onDelete,
  onReorder,
  fieldTypesList
}: FieldEditorCardProps) {
  const { t } = useLanguage();
  
  // Local edit states
  const [label, setLabel] = useState(frag.label);
  const [fieldType, setFieldType] = useState(frag.field_type);
  const [isRequired, setIsRequired] = useState(frag.is_required);
  const [placeholder, setPlaceholder] = useState(frag.placeholder || '');
  const [mask, setMask] = useState(frag.mask || '');
  const [optionsString, setOptionsString] = useState((frag.options || []).join(', '));
  const [selectionMode, setSelectionMode] = useState<'single' | 'multiple'>(frag.selection_mode || 'multiple');
  
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Sync state if fragment props change externally
  useEffect(() => {
    setLabel(frag.label);
    setFieldType(frag.field_type);
    setIsRequired(frag.is_required);
    setPlaceholder(frag.placeholder || '');
    setMask(frag.mask || '');
    setOptionsString((frag.options || []).join(', '));
    setSelectionMode(frag.selection_mode || 'multiple');
  }, [frag]);

  const handleLocalSave = async () => {
    setSaving(true);
    try {
      const payload = {
        label: label.trim(),
        field_type: fieldType,
        is_required: isRequired,
        placeholder: placeholder.trim(),
        mask: mask.trim(),
        options: optionsString.split(',').map((s: string) => s.trim()).filter(Boolean),
        selection_mode: selectionMode,
        sort_order: frag.sort_order
      };
      await onUpdate(frag.id, payload);
    } finally {
      setSaving(false);
    }
  };

  const handleLocalDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(frag.id);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="bg-slate-50 hover:bg-slate-50/90 border border-slate-200/80 rounded-2xl p-4 sm:p-5 transition-all text-left flex flex-col gap-4">
      {/* Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        onConfirm={async () => {
          setShowConfirmModal(false);
          await handleLocalDelete();
        }}
        title={t("Delete Form Field")}
        message={t("Are you sure you want to completely delete this field from the employee registration layout? Data stored under this custom parameter may become hidden.")}
        isLoading={deleting}
      />

      {/* Card Header Info & Ordering */}
      <div className="flex items-center justify-between border-b border-slate-200/60 pb-3 gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-bold text-slate-800 text-xs sm:text-sm">
            {frag.label || t("Unnamed Field")}
          </span>
          <span className="bg-indigo-100 text-indigo-800 text-[10px] uppercase font-bold px-2 py-0.5 rounded-full select-none">
            {frag.field_type}
          </span>
          {frag.is_required && (
            <span className="bg-red-50 text-red-600 border border-red-100 text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-md select-none animate-pulse">
              {t("Required")}
            </span>
          )}
        </div>

        {/* Reordering Controls & Delete Action button */}
        <div className="flex items-center gap-1.5 self-start shrink-0">
          <button
            type="button"
            onClick={() => onReorder('up', index)}
            disabled={index === 0}
            className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-200/65 disabled:text-slate-200 disabled:hover:bg-transparent rounded transition-colors cursor-pointer"
            title={t("Move Field Up")}
          >
            <ArrowUp size={16} />
          </button>
          <button
            type="button"
            onClick={() => onReorder('down', index)}
            disabled={index === total - 1}
            className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-200/65 disabled:text-slate-200 disabled:hover:bg-transparent rounded transition-colors cursor-pointer"
            title={t("Move Field Down")}
          >
            <ArrowDown size={16} />
          </button>
          
          <div className="w-[1px] h-4 bg-slate-300/60 mx-1" />

          <button
            type="button"
            onClick={() => setShowConfirmModal(true)}
            disabled={deleting}
            className="p-1.5 bg-white border border-red-100 hover:border-red-200 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-all cursor-pointer shadow-xs active:scale-95"
            title={t("Remove Field completely")}
          >
            {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
          </button>
        </div>
      </div>

      {/* Attributes Configurations */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">{t("Field Label")}</label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-100 transition-all shadow-inner"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">{t("Type")}</label>
          <select
            value={fieldType}
            onChange={(e) => setFieldType(e.target.value)}
            className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 cursor-pointer shadow-inner"
          >
            {fieldTypesList.map(item => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">{t("Placeholder Hint")}</label>
          <input
            type="text"
            value={placeholder}
            onChange={(e) => setPlaceholder(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-100 transition-all shadow-inner"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">{t("Validation Mask (Regex)")}</label>
          <input
            type="text"
            value={mask}
            onChange={(e) => setMask(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-100 transition-all shadow-inner font-mono"
          />
        </div>
      </div>

      {/* Render Options box if Dropdown or Checkbox */}
      {(fieldType === 'dropdown' || fieldType === 'checkbox') && (
        <div className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">{t("Selection Options (comma separated)")}</label>
            <input
              type="text"
              value={optionsString}
              onChange={(e) => setOptionsString(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-100 transition-all shadow-inner"
              placeholder={t("e.g. Yes, No, Maybe")}
            />
          </div>

          {fieldType === 'checkbox' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">{t("Choice Mode")}</label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    name={`selection-mode-${frag.id}`}
                    value="multiple"
                    checked={selectionMode === 'multiple'}
                    onChange={() => setSelectionMode('multiple')}
                    className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-600">{t("Several options (Multiple choices)")}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    name={`selection-mode-${frag.id}`}
                    value="single"
                    checked={selectionMode === 'single'}
                    onChange={() => setSelectionMode('single')}
                    className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-600">{t("One answer (Single choice)")}</span>
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Field Actions Footer */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pt-3 border-t border-slate-250/20 gap-3">
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isRequired}
            onChange={(e) => setIsRequired(e.target.checked)}
            className="rounded w-4 h-4 text-indigo-600 bg-white border-slate-200 focus:ring-indigo-500 cursor-pointer"
          />
          <span className="text-xs font-bold text-slate-500">{t("This field is required for validation")}</span>
        </label>

        <button
          type="button"
          onClick={handleLocalSave}
          disabled={saving}
          className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-350 text-indigo-600 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-[97%] self-end sm:self-auto"
        >
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
          {t("Apply Settings")}
        </button>
      </div>
    </div>
  );
}
