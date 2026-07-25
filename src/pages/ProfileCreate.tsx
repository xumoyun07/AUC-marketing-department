import React, { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { 
  Loader2, 
  Save, 
  Wrench, 
  Plus, 
  Trash2, 
  ShieldCheck, 
  Layers, 
  Sparkles,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  ArrowLeft
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import PageHeader from '../components/PageHeader';
import FormField from '../components/FormField';
import ImageUpload from '../components/ImageUpload';
import { useAuth } from '../context/AuthContext';
import DeleteConfirmModal from '../components/Modal';
import { validateStudentProfileRow } from '../utils/studentValidation';
import GroupedFormFields from '../components/GroupedFormFields';
import SectionFormBuilder from '../components/SectionFormBuilder';

export default function ProfileCreate() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { success, error } = useToast();
  const { t } = useLanguage();

  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const initialTab = (searchParams.get('tab') === 'builder' || location.state?.tab === 'builder') ? 'builder' : 'form';

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<'form' | 'builder'>(initialTab);

  // Student form schema details
  const [studentForm, setStudentForm] = useState<any>(null);
  const [fragments, setFragments] = useState<any[]>([]);
  const [sections, setSections] = useState<any[]>([]);
  const [ungroupedFragments, setUngroupedFragments] = useState<any[]>([]);

  // Filled values state mapper: { [fragmentId]: string }
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  // Form error mapper: { [fragmentId]: string }
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  // Password visibility mapper
  const [showPwd, setShowPwd] = useState<Record<string, boolean>>({});

  // Form Builder Mode State
  const [newLabel, setNewLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState('text');
  const [newIsRequired, setNewIsRequired] = useState(false);
  const [newPlaceholder, setNewPlaceholder] = useState('');
  const [newMask, setNewMask] = useState('');
  const [newOptionsString, setNewOptionsString] = useState('');
  const [newSelectionMode, setNewSelectionMode] = useState<'single' | 'multiple'>('multiple');
  const [isAddingField, setIsAddingField] = useState(false);

  // Load form template details
  const loadFormSchema = async () => {
    try {
      const { data } = await api.get('/forms');
      const forms = data.data || [];
      
      const formObj = forms.find((f: any) => 
        !f.is_employee_form || 
        f.title?.toLowerCase().includes('student') || 
        f.title?.toLowerCase().includes('intake')
      ) || forms[0];

      if (formObj) {
        setStudentForm(formObj);
        
        const frags = formObj.fragments || [];
        // Sort fragments by sort_order
        const sorted = [...frags].sort((a: any, b: any) => a.sort_order - b.sort_order);
        setFragments(sorted);

        // Load and sort sections
        const loadedSections = formObj.sections || [];
        const sortedSections = [...loadedSections].sort((a: any, b: any) => a.sort_order - b.sort_order).map((sec: any) => ({
          ...sec,
          fragments: (sec.fragments || []).sort((x: any, y: any) => x.sort_order - y.sort_order)
        }));
        setSections(sortedSections);

        const loadedUngrouped = formObj.ungroupedFragments || [];
        const sortedUngrouped = [...loadedUngrouped].sort((a: any, b: any) => a.sort_order - b.sort_order);
        setUngroupedFragments(sortedUngrouped);

        // Initialize values
        const valMap: Record<string, string> = {};
        const errMap: Record<string, string> = {};

        sorted.forEach((frag: any) => {
          valMap[frag.id] = frag.field_type === 'checkbox' ? 'false' : '';
          errMap[frag.id] = '';
          if (frag.field_type === 'image' && frag.id === 'student_photo_url') {
            setPhotoUrl(null);
          }
        });

        setFieldValues(valMap);
        setFieldErrors(errMap);
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to load student profiles template configuration'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFormSchema();
  }, []);

  const handleInputChange = (fragId: string, val: string) => {
    setFieldValues((prev) => ({ ...prev, [fragId]: val }));
    if (fieldErrors[fragId]) {
      setFieldErrors((prev) => ({ ...prev, [fragId]: '' }));
    }
  };

  const performValidation = (): boolean => {
    const { errors } = validateStudentProfileRow(fieldValues, {
      existingIds: new Set<string>(), // Handled uniquely on the server upon submission
      fragments
    });

    const errMap: Record<string, string> = {};
    errors.forEach((err) => {
      errMap[err.field] = err.message;
    });

    // Special check for image types since photocut can reside in separate state
    fragments.forEach((frag) => {
      if (frag.is_required && frag.field_type === 'image') {
        const photoVal = photoUrl || fieldValues[frag.id];
        if (!photoVal) {
          errMap[frag.id] = `${frag.label} ${t('is required')}`;
        }
      }
    });

    setFieldErrors(errMap);
    return Object.keys(errMap).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!performValidation()) {
      error(t('Please review and correct form field validation errors before continuing.'));
      return;
    }

    setSubmitting(true);
    try {
      // Find photo_url if there is a photographic custom fragment
      const imageFrag = fragments.find((f: any) => f.field_type === 'image');
      const resolvedPhotoUrl = imageFrag ? (fieldValues[imageFrag.id] || photoUrl) : photoUrl;

      const formattedValues = Object.entries(fieldValues).map(([fragId, value]) => ({
        form_fragment_id: fragId,
        value: (value as string).trim()
      }));

      await api.post('/profiles', {
        values: formattedValues,
        photo_url: resolvedPhotoUrl
      });

      success(t('Student profile created successfully.'));
      navigate('/profiles');
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to submit student profile info'));
    } finally {
      setSubmitting(false);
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
      
      await api.post(`/admin/forms/${studentForm.id}/fragments`, payload);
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
      await loadFormSchema();
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Could not create custom field.'));
    } finally {
      setIsAddingField(false);
    }
  };

  const handleUpdateFieldAttributes = async (fragId: string, updatedPayload: any) => {
    try {
      await api.put(`/admin/forms/${studentForm.id}/fragments/${fragId}`, updatedPayload);
      success(t('Field configuration saved and populated.'));
      await loadFormSchema();
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to update field parameters.'));
    }
  };

  const handleDeleteField = async (fragId: string) => {
    try {
      await api.delete(`/admin/forms/${studentForm.id}/fragments/${fragId}`);
      success(t('Form field deleted successfully.'));
      await loadFormSchema();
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
      const orderedIds = reordered.map(f => f.id);
      await api.patch(`/admin/forms/${studentForm.id}/fragments/reorder`, { orderedIds });
      success(t('Reordering saved.'));
      setFragments(reordered);
    } catch (err: any) {
      error(t('Reindexing order failed.'));
    }
  };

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
    { label: 'Student Profiles', href: '/profiles' },
    { label: t('New Prospect Student') }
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

  const isVipAdmin = user?.role === 'vip_admin';

  return (
    <div className="max-w-7xl mx-auto px-4 pb-16">
      <PageHeader
        title={t('New Student Profiles Capture')}
        breadcrumbs={breadcrumbs}
      />

      <div className="mb-6 flex">
        <Link
          to="/profiles"
          className="text-xs text-slate-400 font-bold hover:text-slate-600 flex items-center gap-1 transition-colors hover:underline"
        >
          <ArrowLeft size={14} />
          {t("Cancel and return to list")}
        </Link>
      </div>

      {/* Admin Quick Action Panel for Constructor Toggle */}
      {isVipAdmin && (
        <div className="mb-6 flex flex-col sm:flex-row items-center justify-between bg-slate-900 text-white rounded-2xl p-4 shadow-md gap-4">
          <div className="flex items-center gap-3 text-left">
            <div className="bg-indigo-500/20 p-2.5 rounded-xl border border-indigo-500/30 text-indigo-400">
              <ShieldCheck size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-tight">{t("Student Profiles Schema Optimizer")}</span>
                <span className="bg-amber-400 text-slate-950 text-[10px] uppercase font-black px-1.5 py-0.5 rounded-md tracking-wider">VIP</span>
              </div>
              <p className="text-xs text-slate-400 font-medium mt-0.5">{t("Configure student profile capture attributes dynamically, validate patterns, customize labels and constraints.")}</p>
            </div>
          </div>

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
              {t("2. Fields Builder")}
            </button>
          </div>
        </div>
      )}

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
                <h2 className="text-lg font-bold text-slate-800 tracking-tight">{t("Register Prospective Student")}</h2>
                <p className="text-xs text-slate-400 font-semibold mt-1">{t("All form fields render dynamically based on setup forms layout.")}</p>
              </div>

              <form onSubmit={handleSubmit} className="flex flex-col gap-6 text-left">
                {fragments.length === 0 ? (
                  <div className="py-8 text-center text-slate-400 text-xs font-bold border border-dashed rounded-2xl">
                    {t("All fields have been deleted! Click \"Fields Builder\" to setup student custom profile fields.")}
                  </div>
                ) : (
                  <GroupedFormFields
                    sections={sections}
                    ungroupedFragments={ungroupedFragments}
                    fieldValues={fieldValues}
                    fieldErrors={fieldErrors}
                    handleInputChange={handleInputChange}
                    submitting={submitting}
                  />
                )}

                {/* Submit Actions */}
                <div className="flex flex-col gap-3 mt-4">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 sm:py-2.5 pl-4 pr-[28px] bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-indigo-600/70 text-sm font-bold text-white rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[97%] select-none touch-manipulation overflow-hidden"
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin shrink-0" />
                        <span className="truncate text-xs sm:text-sm font-bold">{t("Saving Records...")}</span>
                      </>
                    ) : (
                      <>
                        <Save size={16} className="shrink-0" />
                        <span className="truncate text-xs sm:text-sm font-bold">{t('Onboard Dynamic Student')}</span>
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
              {studentForm && (
                <SectionFormBuilder
                  formId={studentForm.id}
                  sections={sections}
                  ungroupedFragments={ungroupedFragments}
                  onReload={loadFormSchema}
                  fieldTypesList={fieldTypesList}
                  handleUpdateFieldAttributes={handleUpdateFieldAttributes}
                  handleDeleteField={handleDeleteField}
                  FieldEditorCard={FieldEditorCard}
                />
              )}
            </div>

            {/* Right Column: Custom Field Addition Panel */}
            <div className="lg:col-span-1 flex flex-col gap-4">
              <div className="bg-white border border-slate-200/95 shadow-sm rounded-2xl p-5 text-left sticky top-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 mb-4 select-none">
                  <div className="w-2 h-2 rounded-full bg-indigo-500 animate-ping" />
                  <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-wider">{t("Create New Client Field")}</h4>
                </div>

                <div className="flex flex-col gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">{t("Field Name / Label")}</label>
                    <input
                      type="text"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      placeholder={t("e.g. Current Address, Phone...")}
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
                          placeholder={t("e.g. Part-time, Full-time")}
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
                                name="new-selection-mode-student"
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
                                name="new-selection-mode-student"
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
                        {t("Deploy New Custom Field")}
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
        message={t("Are you sure you want to completely delete this field from the student registration layout? Data stored under this custom parameter may become hidden.")}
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
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-100 transition-all shadow-inner placeholder:text-slate-300"
              placeholder={t("Option A, Option B...")}
            />
          </div>

          {fieldType === 'checkbox' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">{t("Choice Mode")}</label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 bg-white border border-slate-200 rounded-xl p-3 shadow-sm select-none">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name={`selection-mode-student-${frag.id}`}
                    value="multiple"
                    checked={selectionMode === 'multiple'}
                    onChange={() => setSelectionMode('multiple')}
                    className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-600">{t("Several options (Multiple choices)")}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name={`selection-mode-student-${frag.id}`}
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

      {/* Save Switcher & Configuration Status */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2.5 border-t border-slate-200/50">
        <label className="flex items-center gap-3 select-none cursor-pointer">
          <button
            type="button"
            onClick={() => setIsRequired(!isRequired)}
            className={`relative inline-flex h-4.5 w-8.5 items-center rounded-full transition-colors cursor-pointer outline-none ${
              isRequired ? 'bg-indigo-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-2.5 w-2.5 transform rounded-full bg-white transition-transform ${
                isRequired ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t("Required field validator")}</span>
        </label>

        <button
          type="button"
          onClick={handleLocalSave}
          disabled={saving}
          className="px-4 py-2 bg-slate-900 border border-slate-950 hover:bg-slate-800 text-white font-extrabold text-[10px] uppercase rounded-lg tracking-wider transition-all self-stretch sm:self-auto flex items-center justify-center gap-1 opacity-90 hover:opacity-100 active:scale-95 shadow-sm cursor-pointer"
        >
          {saving ? (
            <>
              <Loader2 size={11} className="animate-spin" />
              {t("Saving...")}
            </>
          ) : (
            <>
              <Save size={11} />
              {t("Save Settings")}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
