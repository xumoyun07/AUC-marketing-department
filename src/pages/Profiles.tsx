import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { 
  Search, Plus, Trash2, Eye, Loader2, Award, ChevronRight, 
  Filter, RotateCcw, Calendar, ChevronDown, ChevronUp, 
  User, Globe, Phone, ShieldCheck, Check, AlertCircle,
  FileSpreadsheet, Download, Upload, AlertTriangle, CheckCircle, RefreshCw
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import PageHeader from '../components/PageHeader';
import DataTable, { ColumnDefinition } from '../components/DataTable';
import DeleteConfirmModal from '../components/Modal';
import FormField from '../components/FormField';
import ImageUpload from '../components/ImageUpload';
import ProfileView from './ProfileView';
import * as LucideIcons from 'lucide-react';
import { Layers } from 'lucide-react';

const RELIGION_OPTIONS = ['Christianity', 'Islam', 'Buddhism', 'Hinduism', 'Judaism', 'Other', 'None'];

export default function StudentProfilesList() {
  const { user } = useAuth();
  const { success, error } = useToast();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [profiles, setProfiles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Advanced search filters states
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
  const [passport, setPassport] = useState(searchParams.get('passport') || '');
  const [courseStartMin, setCourseStartMin] = useState(searchParams.get('courseStartMin') || '');
  const [courseStartMax, setCourseStartMax] = useState(searchParams.get('courseStartMax') || '');
  const [ageMin, setAgeMin] = useState(searchParams.get('ageMin') || '');
  const [ageMax, setAgeMax] = useState(searchParams.get('ageMax') || '');
  const [gender, setGender] = useState(searchParams.get('gender') || '');
  const [selectedReligions, setSelectedReligions] = useState<string[]>(
    searchParams.get('religions') ? searchParams.get('religions')!.split(',').filter(Boolean) : []
  );
  const [nationality, setNationality] = useState(searchParams.get('nationality') || '');
  const [phone, setPhone] = useState(searchParams.get('phone') || '');

  // Validation state
  const [validationErrors, setValidationErrors] = useState<{ [key: string]: string }>({});

  // Delete confirmations states
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteName, setDeleteName] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Excel Bulk Import states
  const [showImportModal, setShowImportModal] = useState(false);
  const [importing, setImporting] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<any>(null);
  const [dragActive, setDragActive] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // Hybrid Import Wizard & Review states
  const [importRows, setImportRows] = useState<any[]>([]); // Array of Record<fragmentId, string>
  const [excludedFields, setExcludedFields] = useState<any[]>([]); // Array of field definitions
  const [allFields, setAllFields] = useState<any[]>([]); // Array of all field definitions
  const [wizardIndex, setWizardIndex] = useState<number | null>(null); // Index of row currently edited in manual wizard (null = not active)
  const [wizardData, setWizardData] = useState<Record<string, string>>({}); // Temp form values for currently active row in wizard
  const [wizardErrors, setWizardErrors] = useState<Record<string, string>>({}); // Validation errors for the wizard form
  const [showReviewScreen, setShowReviewScreen] = useState<boolean>(false); // Show the pre-save Review list of all completed profiles
  const [reviewEditIndex, setReviewEditIndex] = useState<number | null>(null); // Index of row being edited in review list modal
  const [selectedReviewIndices, setSelectedReviewIndices] = useState<Set<number>>(new Set()); // Multi-select row indices in Review list
  const [savingProfiles, setSavingProfiles] = useState<boolean>(false); // final Save & Upload submit state
  const [previewingProfile, setPreviewingProfile] = useState<any | null>(null);

  // States to load form sections for grouping manual wizard fields
  const [formSections, setFormSections] = useState<any[]>([]);
  const [formUngrouped, setFormUngrouped] = useState<any[]>([]);

  useEffect(() => {
    const fetchFormTemplate = async () => {
      try {
        const { data } = await api.get('/forms');
        const forms = data.data || [];
        const formObj = forms.find((f: any) => 
          !f.is_employee_form || 
          f.title?.toLowerCase().includes('student') || 
          f.title?.toLowerCase().includes('intake')
        ) || forms[0];

        if (formObj) {
          const loadedSections = formObj.sections || [];
          const sortedSections = [...loadedSections].sort((a: any, b: any) => a.sort_order - b.sort_order).map((sec: any) => ({
            ...sec,
            fragments: (sec.fragments || []).sort((x: any, y: any) => x.sort_order - y.sort_order)
          }));
          setFormSections(sortedSections);

          const loadedUngrouped = formObj.ungroupedFragments || [];
          const sortedUngrouped = [...loadedUngrouped].sort((a: any, b: any) => a.sort_order - b.sort_order);
          setFormUngrouped(sortedUngrouped);
        }
      } catch (err) {
        console.error("Failed to load student form sections for wizard", err);
      }
    };
    fetchFormTemplate();
  }, []);

  const pollImportJobStatus = (targetJobId: string) => {
    let attempts = 0;
    const interval = setInterval(async () => {
      try {
        const res = await api.get(`/profiles/import/${targetJobId}/status`);
        if (res.data && res.data.success) {
          const data = res.data.data;
          setJobStatus(data);

          if (data.status === 'completed' || data.status === 'failed') {
            clearInterval(interval);
            setImporting(false);
            // Refresh listing data
            loadProfiles();
            if (data.status === 'completed') {
              success(`${t('Excel bulk import job completed!')} ${data.successCount} ${t('profiles added')}.`);
            } else {
              error(t('Excel bulk import job failed.'));
            }
          }
        }
      } catch (err) {
        attempts++;
        if (attempts > 10) {
          clearInterval(interval);
          setImportError(t('Lost connection while polling import job state.'));
          setImporting(false);
        }
      }
    }, 1000);
  };

  const handleExcelUpload = async (file: File) => {
    if (!file) return;

    if (!file.name.endsWith('.xlsx')) {
      error(t('Only .xlsx spreadsheet formats are accepted.'));
      return;
    }

    const MAX_SIZE_MB = 10;
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      error(`${t('File exceeds maximum upload size limit of')} ${MAX_SIZE_MB}MB.`);
      return;
    }

    setImporting(true);
    setImportError(null);
    setJobId(null);
    setJobStatus(null);

    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const base64Data = e.target?.result as string;
          const res = await api.post('/profiles/import', {
            base64Data,
            filename: file.name
          });

          if (res.data?.success && res.data?.data) {
            const { rows, excludedFields: exclFields, allFields: aFields } = res.data.data;
            if (rows && rows.length > 0) {
              setImportRows(rows);
              setExcludedFields(exclFields || []);
              setAllFields(aFields || []);
              setShowImportModal(false);
              
              // Start the wizard at index 0!
              setWizardIndex(0);
              
              // Initialize temporary wizardData for the first profile (index 0)
              const initData: any = {};
              (exclFields || []).forEach((f: any) => {
                initData[f.fragmentId] = f.field_type === 'checkbox' ? 'false' : '';
              });
              setWizardData(initData);
              setWizardErrors({});
              success(t('Excel template parsed successfully! Starting manual field completion...'));
            } else {
              setImportError(t('The uploaded file does not contain any valid rows.'));
            }
            setImporting(false);
          } else {
            setImportError(res.data?.message || t('Failed to process import file.'));
            setImporting(false);
          }
        } catch (postErr: any) {
          const errData = postErr.response?.data;
          if (errData && errData.jobId) {
            // Set job status to show download report button
            setJobStatus({
              id: errData.jobId,
              status: 'failed',
              rejectedCount: errData.rejectedCount,
              totalRows: errData.totalRows
            });
            setImportError(errData.message || t('Excel rows failed validation. Please download the audit sheet below.'));
          } else {
            setImportError(postErr.response?.data?.message || postErr.message || t('Failed to process spreadsheet payload.'));
          }
          setImporting(false);
        }
      };

      reader.onerror = () => {
        setImportError(t('Unable to parse the selected file buffer.'));
        setImporting(false);
      };

      reader.readAsDataURL(file);
    } catch (err: any) {
      setImportError(err.message || t('Unknown spreadsheet upload error.'));
      setImporting(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleExcelUpload(e.dataTransfer.files[0]);
    }
  };

  const handleWizardSaveAndNext = () => {
    if (wizardIndex === null) return;

    // Validate active excluded fields
    const errors: Record<string, string> = {};
    excludedFields.forEach((field) => {
      const val = wizardData[field.fragmentId];
      if (field.is_required) {
        if (field.field_type === 'checkbox') {
          if (val !== 'true' && val !== '1' && String(val).toLowerCase() !== 'yes') {
            errors[field.fragmentId] = `${field.label} is required.`;
          }
        } else {
          if (!val || String(val).trim() === '') {
            errors[field.fragmentId] = `${field.label} is required.`;
          }
        }
      }
    });

    if (Object.keys(errors).length > 0) {
      setWizardErrors(errors);
      error(t('Please fill in all required fields.'));
      return;
    }

    // Update the row in local state
    const updatedRows = [...importRows];
    updatedRows[wizardIndex] = {
      ...updatedRows[wizardIndex],
      ...wizardData
    };
    setImportRows(updatedRows);

    // Advance to next or finish
    if (wizardIndex < importRows.length - 1) {
      const nextIndex = wizardIndex + 1;
      
      // Explicitly reset the excluded-fields form state back to empty defaults first
      const emptyDefaults: Record<string, string> = {};
      excludedFields.forEach((f: any) => {
        emptyDefaults[f.fragmentId] = f.field_type === 'checkbox' ? 'false' : '';
      });
      setWizardData(emptyDefaults);
      
      // Load/initialize wizardData for next row
      const nextData: any = {};
      excludedFields.forEach((f: any) => {
        const existingVal = updatedRows[nextIndex]?.[f.fragmentId];
        nextData[f.fragmentId] = existingVal !== undefined && existingVal !== null ? existingVal : (f.field_type === 'checkbox' ? 'false' : '');
      });
      
      setWizardIndex(nextIndex);
      setWizardData(nextData);
      setWizardErrors({});
    } else {
      // Completed last profile! Open review screen
      setWizardIndex(null);
      setShowReviewScreen(true);
      success(t('All profiles completed manually! Please review before saving.'));
    }
  };

  const handleReviewEditSave = (tempRowData: Record<string, string>) => {
    if (reviewEditIndex === null) return;

    // Validate all fields inside tempRowData
    const errors: Record<string, string> = {};
    allFields.forEach((field) => {
      const val = tempRowData[field.fragmentId];
      if (field.is_required) {
        if (field.field_type === 'checkbox') {
          if (val !== 'true' && val !== '1' && String(val).toLowerCase() !== 'yes') {
            errors[field.fragmentId] = `${field.label} is required.`;
          }
        } else {
          if (!val || String(val).trim() === '') {
            errors[field.fragmentId] = `${field.label} is required.`;
          }
        }
      }
    });

    if (Object.keys(errors).length > 0) {
      setWizardErrors(errors);
      error(t('Please fill in all required fields.'));
      return;
    }

    const updatedRows = [...importRows];
    updatedRows[reviewEditIndex] = tempRowData;
    setImportRows(updatedRows);
    setReviewEditIndex(null);
    setWizardErrors({});
    success(t('Profile updated successfully in-memory.'));
  };

  const handleReviewDeleteOne = (index: number) => {
    const updatedRows = importRows.filter((_, i) => i !== index);
    setImportRows(updatedRows);
    
    // Clear selections as indices changed
    setSelectedReviewIndices(new Set());
    success(t('Profile removed from import list.'));
  };

  const handleReviewDeleteSelected = () => {
    if (selectedReviewIndices.size === 0) return;
    const updatedRows = importRows.filter((_, i) => !selectedReviewIndices.has(i));
    setImportRows(updatedRows);
    setSelectedReviewIndices(new Set());
    success(t('Selected profiles removed from import list.'));
  };

  const handleFinalUploadAndSave = async () => {
    if (importRows.length === 0) {
      error(t('No profiles to save.'));
      return;
    }

    setSavingProfiles(true);
    try {
      // Find the image fragment to resolve photo_url per row
      const imageFrag = allFields.find(f => f.field_type === 'image');

      const profilesPayload = importRows.map(row => {
        const photoUrlVal = imageFrag ? row[imageFrag.fragmentId] : null;
        
        const formattedValues = Object.entries(row).map(([fragId, value]) => ({
          form_fragment_id: fragId,
          value: String(value).trim()
        }));

        return {
          values: formattedValues,
          photo_url: photoUrlVal || null
        };
      });

      const res = await api.post('/profiles/batch', {
        profiles: profilesPayload
      });

      if (res.data?.success) {
        success(`${res.data.count || importRows.length} ${t('profiles successfully created!')}`);
        setImportRows([]);
        setShowReviewScreen(false);
        // Reload listing
        loadProfiles();
      } else {
        error(res.data?.message || t('Failed to save profiles.'));
      }
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('An error occurred while uploading batch profiles.'));
    } finally {
      setSavingProfiles(false);
    }
  };

  const [downloadingTemplate, setDownloadingTemplate] = useState(false);

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      const response = await api.get('/profiles/import/template', {
        responseType: 'blob'
      });
      const blob = new Blob([response.data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'student_profile_import_template.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      success(t('Template downloaded successfully!'));
    } catch (err: any) {
      error(t('Failed to download Excel template. Please check your permissions or network connection.'));
    } finally {
      setDownloadingTemplate(false);
    }
  };

  // Validate fields in real-time
  const validateInputs = () => {
    const errors: { [key: string]: string } = {};
    if (passport && !/^[a-zA-Z0-9\s-]*$/.test(passport)) {
      errors.passport = t('Passport can only contain alphanumeric characters, spaces and hyphens.');
    }
    if (ageMin && (isNaN(Number(ageMin)) || Number(ageMin) < 0 || Number(ageMin) > 150)) {
      errors.ageMin = t('Invalid range (0 - 150).');
    }
    if (ageMax && (isNaN(Number(ageMax)) || Number(ageMax) < 0 || Number(ageMax) > 150)) {
      errors.ageMax = t('Invalid range (0 - 150).');
    }
    if (ageMin && ageMax && Number(ageMin) > Number(ageMax)) {
      errors.ageRange = t('Min age cannot exceed Max age.');
    }
    if (courseStartMin && courseStartMax && new Date(courseStartMin) > new Date(courseStartMax)) {
      errors.courseDateRange = t('Min date cannot exceed Max date.');
    }
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  useEffect(() => {
    validateInputs();
  }, [passport, ageMin, ageMax, courseStartMin, courseStartMax]);

  // Debounced search trigger (300ms) with multiple combined metrics
  useEffect(() => {
    const timer = setTimeout(() => {
      // If there are validation errors, we do not update search params to avoid bad request errors on API
      let hasError = false;
      if (passport && !/^[a-zA-Z0-9\s-]*$/.test(passport)) hasError = true;
      if (ageMin && (isNaN(Number(ageMin)) || Number(ageMin) < 0 || Number(ageMin) > 150)) hasError = true;
      if (ageMax && (isNaN(Number(ageMax)) || Number(ageMax) < 0 || Number(ageMax) > 150)) hasError = true;
      if (ageMin && ageMax && Number(ageMin) > Number(ageMax)) hasError = true;
      if (courseStartMin && courseStartMax && new Date(courseStartMin) > new Date(courseStartMax)) hasError = true;

      if (!hasError) {
        const newParams = new URLSearchParams();
        if (searchTerm.trim() !== '') newParams.set('search', searchTerm.trim());
        if (passport.trim() !== '') newParams.set('passport', passport.trim());
        if (courseStartMin !== '') newParams.set('courseStartMin', courseStartMin);
        if (courseStartMax !== '') newParams.set('courseStartMax', courseStartMax);
        if (ageMin !== '') newParams.set('ageMin', ageMin);
        if (ageMax !== '') newParams.set('ageMax', ageMax);
        if (gender !== '') newParams.set('gender', gender);
        if (selectedReligions.length > 0) newParams.set('religions', selectedReligions.join(','));
        if (nationality.trim() !== '') newParams.set('nationality', nationality.trim());
        if (phone.trim() !== '') newParams.set('phone', phone.trim());

        setSearchParams(newParams);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [
    searchTerm, 
    passport, 
    courseStartMin, 
    courseStartMax, 
    ageMin, 
    ageMax, 
    gender, 
    selectedReligions, 
    nationality, 
    phone
  ]);

  const loadProfiles = async () => {
    setLoading(true);
    try {
      const queryParams: string[] = [];
      searchParams.forEach((val, key) => {
        queryParams.push(`${key}=${encodeURIComponent(val)}`);
      });

      const url = `/profiles${queryParams.length > 0 ? '?' + queryParams.join('&') : ''}`;
      const { data } = await api.get(url);
      const sorted = (data.data || []).sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setProfiles(sorted);
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to load prospect profiles'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles();
  }, [searchParams]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setPassport('');
    setCourseStartMin('');
    setCourseStartMax('');
    setAgeMin('');
    setAgeMax('');
    setGender('');
    setSelectedReligions([]);
    setNationality('');
    setPhone('');
    setValidationErrors({});
    setSearchParams(new URLSearchParams());
    success(t('Search filters successfully reset.'));
  };

  const toggleReligion = (rel: string) => {
    if (selectedReligions.includes(rel)) {
      setSelectedReligions(selectedReligions.filter(r => r !== rel));
    } else {
      setSelectedReligions([...selectedReligions, rel]);
    }
  };

  const triggerDelete = (id: string, name: string) => {
    setDeleteId(id);
    setDeleteName(name);
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    setIsDeleting(true);
    try {
      await api.delete(`/profiles/${deleteId}`);
      success(t('Student profile deleted.'));
      setDeleteId(null);
      loadProfiles();
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to delete student profile'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Determine active dynamic filters quantity
  const activeFiltersCount = [
    searchTerm, passport, courseStartMin, courseStartMax, 
    ageMin, ageMax, gender, nationality, phone
  ].filter(Boolean).length + selectedReligions.length;

  const columns: ColumnDefinition[] = [
    {
      header: t('Student Display Name'),
      accessor: 'display_name',
      render: (row) => (
        <div className="flex items-center gap-3.5 select-none py-1">
          {row.photo_url ? (
            <div className="w-12 h-12 rounded-full overflow-hidden border border-slate-900/10 shadow-sm shadow-slate-100 shrink-0">
              <img
                src={row.photo_url}
                alt={row.display_name || ''}
                className="w-full h-full object-cover filter brightness-[1.11] contrast-[1.02]"
                referrerPolicy="no-referrer"
              />
            </div>
          ) : (
            <div className="w-12 h-12 rounded-full bg-slate-50 border border-slate-900/10 flex items-center justify-center text-slate-400 font-bold text-sm uppercase shrink-0 shadow-sm">
              {(row.display_name || 'U').charAt(0)}
            </div>
          )}
          <div className="flex flex-col">
            <span 
              className="font-bold text-slate-800 tracking-tight hover:text-indigo-600 transition-colors"
              style={{ fontSize: '10px', lineHeight: '13.5px' }}
            >
              {row.display_name || t('Untitled Profile')}
            </span>
            {row.values?.student_passport_number && (
              <span className="text-[10px] text-slate-400 font-mono tracking-wide mt-0.5">
                {t('Passport')}: {row.values.student_passport_number}
              </span>
            )}
          </div>
        </div>
      )
    },
    {
      header: t('Assigned Employee / Creator'),
      accessor: 'created_by_name',
      render: (row) => {
        const isMe = row.created_by_name?.toLowerCase().includes('you') || row.created_by_name === user?.full_name;
        return (
          <div className="flex items-center gap-2">
            <span className={`text-xs font-semibold ${isMe ? 'text-indigo-600 font-bold' : 'text-slate-500'}`}>
              {row.created_by_name}
            </span>
            {isMe && (
              <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200/40 text-[9px] font-bold text-indigo-600 uppercase tracking-widest select-none">
                {t('You')}
              </span>
            )}
          </div>
        );
      }
    },
    {
      header: t('Vital Stats / Fields'),
      accessor: 'values',
      render: (row) => {
        const values = row.values || {};
        return (
          <div className="flex flex-wrap gap-1.5 max-w-[320px]">
            {values.student_gender && (
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-medium leading-none">
                {t(values.student_gender)}
              </span>
            )}
            {values.student_birth_date && (
              <span className="px-2 py-0.5 rounded-full bg-purple-50 border border-purple-100 text-purple-700 text-[10px] font-medium leading-none">
                🎂 {values.student_birth_date}
              </span>
            )}
            {values.student_course_start_date && (
              <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-100 text-amber-700 text-[10px] font-medium leading-none">
                📅 {values.student_course_start_date}
              </span>
            )}
            {values.student_religion && (
              <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-100 text-teal-700 text-[10px] font-medium leading-none">
                ✨ {values.student_religion}
              </span>
            )}
          </div>
        );
      }
    },
    {
      header: t('Date Created'),
      accessor: 'created_at',
      render: (row) => new Date(row.created_at).toLocaleDateString()
    },
    {
      header: t('Actions'),
      accessor: 'actions',
      render: (row) => (
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate(`/profiles/${row.id}`)}
            className="p-1 px-2.5 bg-white border border-slate-200 hover:border-indigo-400 hover:text-indigo-600 text-slate-500 rounded-lg text-xs font-bold leading-5 transition-all flex items-center gap-1 cursor-pointer"
            title={t("View Student details")}
          >
            <Eye size={12} />
            {t('View')}
          </button>
          <button
            onClick={() => triggerDelete(row.id, row.display_name || 'Untitled')}
            className="p-1 px-[10px] bg-white border border-slate-200 hover:border-rose-400 hover:text-rose-600 text-slate-400 rounded-lg text-xs font-bold leading-5 transition-all flex items-center gap-1 cursor-pointer"
            title={t("Delete Profile")}
          >
            <Trash2 size={12} />
            {t('Delete')}
          </button>
        </div>
      )
    }
  ];

  const renderWizardField = (field: any) => {
    const fragmentId = field.fragmentId || field.id;
    const label = field.label;
    const field_type = field.field_type;
    const is_required = field.is_required;

    const errorMsg = wizardErrors[fragmentId];
    const value = wizardData[fragmentId] || '';

    return (
      <div key={fragmentId} className="text-left">
        {field_type === 'image' && (
          <ImageUpload
            label={label}
            photoUrl={value}
            onChange={(url) => {
              setWizardData(prev => ({ ...prev, [fragmentId]: url || '' }));
              if (errorMsg) {
                setWizardErrors(prev => {
                  const copy = { ...prev };
                  delete copy[fragmentId];
                  return copy;
                });
              }
            }}
          />
        )}

        {field_type === 'date' && (
          <FormField label={label} required={is_required} error={errorMsg}>
            <input
              type="date"
              value={value}
              onChange={(e) => {
                setWizardData(prev => ({ ...prev, [fragmentId]: e.target.value }));
                if (errorMsg) {
                  setWizardErrors(prev => {
                    const copy = { ...prev };
                    delete copy[fragmentId];
                    return copy;
                  });
                }
              }}
              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all cursor-pointer"
            />
          </FormField>
        )}

        {field_type === 'checkbox' && (
          <FormField label={label} required={is_required} error={errorMsg}>
            <div className="flex items-center gap-3 py-1">
              <input
                type="checkbox"
                id={`wizard-chk-${fragmentId}`}
                checked={value === 'true' || value === true || value === 'Yes'}
                onChange={(e) => {
                  const checkedVal = e.target.checked ? 'true' : 'false';
                  setWizardData(prev => ({ ...prev, [fragmentId]: checkedVal }));
                  if (errorMsg) {
                    setWizardErrors(prev => {
                      const copy = { ...prev };
                      delete copy[fragmentId];
                      return copy;
                    });
                  }
                }}
                className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
              />
              <label htmlFor={`wizard-chk-${fragmentId}`} className="text-xs font-semibold text-slate-600 cursor-pointer">
                {t('Toggle Checkbox Flag')}
              </label>
            </div>
          </FormField>
        )}
      </div>
    );
  };

  const DynamicIcon = ({ name, className = "w-5 h-5 text-indigo-500" }: { name: string; className?: string }) => {
    const IconComponent = (LucideIcons as any)[name];
    if (!IconComponent) return <LucideIcons.Sparkles className={className} />;
    return <IconComponent className={className} />;
  };

  // Grouped segments construction for the wizard
  const wizardSections = formSections.map(sec => {
    const sectionExcludedFrags = (sec.fragments || []).filter((frag: any) => 
      excludedFields.some((ex: any) => ex.fragmentId === frag.id)
    );
    return {
      ...sec,
      fragments: sectionExcludedFrags
    };
  }).filter(sec => sec.fragments.length > 0);

  const wizardUngrouped = formUngrouped.filter((frag: any) => 
    excludedFields.some((ex: any) => ex.fragmentId === frag.id)
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Profiles"
        breadcrumbs={[{ label: 'Home', href: '/dashboard' }, { label: 'Student Profiles' }]}
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setJobId(null);
                setJobStatus(null);
                setImportError(null);
                setImporting(false);
                setShowImportModal(true);
              }}
              className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 active:scale-[98%] text-xs font-bold text-slate-700 rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer leading-5 select-none"
            >
              <FileSpreadsheet size={16} className="text-emerald-600" />
              {t('Bulk Excel Import')}
            </button>
            <button
              onClick={() => navigate('/profiles/create')}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-[98%] text-xs font-bold text-white border border-indigo-700 rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer leading-5 select-none"
            >
              <Plus size={16} />
              {t('Create Profile')}
            </button>
          </div>
        }
      />

      {/* Modern, Advanced Search & Dynamic Filters Layout */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={t('Search student display name or full name...')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200/80 focus:bg-white focus:border-indigo-500 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none placeholder:text-slate-400 transition-all shadow-inner"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Advanced Filters Button */}
            <button
              onClick={() => setShowAdvanced(!showAdvanced)}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold rounded-xl border transition-all cursor-pointer select-none ${
                showAdvanced 
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700' 
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Filter size={14} className={showAdvanced ? 'text-indigo-600' : 'text-slate-500'} />
              <span>{t('Advanced Filters')}</span>
              {activeFiltersCount > 0 && (
                <span className="bg-indigo-600 text-white rounded-full text-[10px] w-5 h-5 flex items-center justify-center font-bold tracking-tight shrink-0 select-none">
                  {activeFiltersCount}
                </span>
              )}
              {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {/* General Reset Button */}
            {activeFiltersCount > 0 && (
              <button
                onClick={handleResetFilters}
                className="flex items-center gap-1 px-3.5 py-2.5 bg-rose-50 border border-rose-200 hover:border-rose-300 text-rose-700 hover:bg-rose-100 text-xs font-bold rounded-xl transition-all cursor-pointer select-none"
                title={t('Reset all student filter inputs')}
              >
                <RotateCcw size={14} />
                <span className="hidden md:inline">{t('Reset')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Validation Warnings Panel */}
        {Object.keys(validationErrors).length > 0 && (
          <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200/60 rounded-xl">
            <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="text-[11px] text-amber-800 font-medium space-y-1">
              {Object.values(validationErrors).map((errMsg, idx) => (
                <div key={idx}>• {errMsg}</div>
              ))}
            </div>
          </div>
        )}

        {/* Advanced Filters Drawer Panel */}
        {showAdvanced && (
          <div className="pt-4 border-t border-slate-100 space-y-5 animate-fade-in">
            <div className="flex items-center gap-2 text-[11px] text-slate-400 font-bold tracking-wider uppercase select-none">
              <ShieldCheck size={14} className="text-indigo-500 shrink-0" />
              <span>{t('Refined Administrator query parameters')}</span>
            </div>

            {/* Search inputs grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4.5 text-left">
              
              {/* 1. Passport search input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 select-none">{t('Passport number')}</label>
                <input
                  type="text"
                  placeholder={t('Search by passport...')}
                  value={passport}
                  onChange={(e) => setPassport(e.target.value)}
                  className={`w-full px-3.5 py-2 text-xs font-semibold bg-slate-50 border rounded-xl outline-none transition-all ${
                    validationErrors.passport 
                      ? 'border-rose-400 focus:border-rose-500 bg-rose-50/20' 
                      : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                  }`}
                />
              </div>

              {/* 2. Gender select */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 select-none">{t('Gender')}</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl outline-none transition-all cursor-pointer"
                >
                  <option value="">{t('All Genders')}</option>
                  <option value="Male">{t('Male')}</option>
                  <option value="Female">{t('Female')}</option>
                  <option value="Other">{t('Other')}</option>
                </select>
              </div>

              {/* 3. Age range */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 select-none">{t('Age range (years)')}</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    placeholder={t('Min age')}
                    value={ageMin}
                    onChange={(e) => setAgeMin(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl outline-none transition-all"
                  />
                  <span className="text-slate-300 text-xs">-</span>
                  <input
                    type="number"
                    placeholder={t('Max age')}
                    value={ageMax}
                    onChange={(e) => setAgeMax(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl outline-none transition-all"
                  />
                </div>
              </div>

              {/* 4. Course start date MIN */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 select-none flex items-center gap-1">
                  <Calendar size={12} className="text-indigo-500" />
                  {t('Course Start (From)')}
                </label>
                <input
                  type="date"
                  value={courseStartMin}
                  onChange={(e) => setCourseStartMin(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl outline-none transition-all"
                />
              </div>

              {/* 5. Course start date MAX */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 select-none flex items-center gap-1">
                  <Calendar size={12} className="text-indigo-500" />
                  {t('Course Start (To)')}
                </label>
                <input
                  type="date"
                  value={courseStartMax}
                  onChange={(e) => setCourseStartMax(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl outline-none transition-all"
                />
              </div>

              {/* 6. Nationality */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 select-none">{t('Nationality')}</label>
                <input
                  type="text"
                  placeholder={t('e.g. American, French...')}
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl outline-none transition-all"
                />
              </div>

              {/* 7. Phone number */}
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                <label className="text-xs font-bold text-slate-600 select-none">{t('Phone Number')}</label>
                <input
                  type="text"
                  placeholder={t('+1 (555) 123-4567')}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl outline-none transition-all"
                />
              </div>
            </div>

            {/* 6. Religion multiple choice filter */}
            <div className="pt-2 text-left">
              <label className="text-xs font-bold text-slate-600 block mb-2 select-none">
                {t('Religious Affiliations (Multiple的选择)')}:
              </label>
              <div className="flex flex-wrap gap-2">
                {RELIGION_OPTIONS.map((rel) => {
                  const isSelected = selectedReligions.includes(rel);
                  return (
                    <button
                      key={rel}
                      type="button"
                      onClick={() => toggleReligion(rel)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-full border transition-all cursor-pointer flex items-center gap-1 select-none ${
                        isSelected
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-800'
                      }`}
                    >
                      {isSelected && <Check size={12} className="text-white shrink-0" />}
                      <span>{t(rel)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <DataTable
        columns={columns}
        data={profiles}
        isLoading={loading}
        emptyMessage={
          activeFiltersCount > 0
            ? t('No Student profiles matched your search criteria.')
            : t('No Student profiles created yet. Open "Create Profile" to start saving leads.')
        }
      />

      {/* Extreme warning delete profile confirm modal */}
      <DeleteConfirmModal
        isOpen={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDelete}
        title={t("Delete Student Profile")}
        message={t("Are you completely sure you want to delete this student profile? All stored marketing values, choice selections, and contact info will be permanently cleared.")}
        isLoading={isDeleting}
      />

      {/* Dynamic Excel Bulk Import Modal */}
      {showImportModal && createPortal(
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl max-w-xl w-full overflow-hidden flex flex-col transform transition-all animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-50 rounded-xl">
                  <FileSpreadsheet className="text-emerald-600" size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800 tracking-tight">{t('Excel Bulk Import')}</h3>
                  <p className="text-[11px] font-semibold text-slate-500">{t('Import student profiles using Excel templates')}</p>
                </div>
              </div>
              <button 
                onClick={() => {
                  if (!importing) setShowImportModal(false);
                }}
                disabled={importing}
                className="text-slate-400 hover:text-slate-600 p-1.5 hover:bg-slate-100 rounded-lg transition-all cursor-pointer disabled:opacity-50"
              >
                <Plus size={18} className="rotate-45" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-6">
              {/* Step 1: Download template */}
              {!jobId && !importing && (
                <div className="bg-slate-50 rounded-2xl p-4.5 border border-slate-100 flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold text-slate-800 text-left">{t('1. Get Excel Template')}</h4>
                    <p className="text-[10px] text-slate-500 font-semibold leading-relaxed text-left">
                      {t('Download the live dynamic template representing the exact active student profile form.')}
                    </p>
                  </div>
                  <button
                    onClick={handleDownloadTemplate}
                    disabled={downloadingTemplate}
                    className="shrink-0 flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 hover:border-emerald-400 hover:text-emerald-600 rounded-xl text-[11px] font-bold shadow-sm transition-all cursor-pointer leading-none disabled:opacity-50"
                  >
                    {downloadingTemplate ? (
                      <Loader2 size={13} className="animate-spin text-emerald-600" />
                    ) : (
                      <Download size={13} />
                    )}
                    {downloadingTemplate ? t('Downloading...') : t('Download')}
                  </button>
                </div>
              )}

              {/* Step 2: Sample Drag zone */}
              {!importing && !jobId && (
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-600 block text-left">{t('2. Upload Spreadsheet (.xlsx)')}</span>
                  
                  <div
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => document.getElementById('excelFileInput')?.click()}
                    className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-3 select-none ${
                      dragActive 
                        ? 'border-indigo-500 bg-indigo-50/30' 
                        : 'border-slate-200 hover:border-indigo-400 hover:bg-slate-50/40 bg-slate-50/10'
                    }`}
                  >
                    <input
                      id="excelFileInput"
                      type="file"
                      accept=".xlsx"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          handleExcelUpload(e.target.files[0]);
                        }
                      }}
                      className="hidden"
                    />
                    
                    <div className="p-3 bg-indigo-50 text-indigo-600 rounded-full shadow-inner">
                      <Upload size={22} className="animate-bounce" />
                    </div>
                    
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-slate-700">{t('Drag and drop your spreadsheet here')}</p>
                      <p className="text-[11px] text-slate-400 font-semibold">{t('or click to browse local files')}</p>
                    </div>
                    <span className="text-[10px] bg-slate-100 text-slate-500 font-bold px-2 py-0.5 rounded-md">
                      {t('Format: .xlsx only (Max 10MB)')}
                    </span>
                  </div>
                </div>
              )}

              {/* Step 3: Loading Processing Status */}
              {importing && (
                <div className="space-y-5 text-center py-4">
                  <div className="flex flex-col items-center justify-center gap-3">
                    <Loader2 className="animate-spin text-indigo-600" size={32} />
                    <div className="space-y-1">
                      <h4 className="text-xs font-bold text-slate-800">{t('Processing Enqueued Batch Job...')}</h4>
                      <p className="text-[10px] text-slate-400 font-semibold">
                        {jobStatus?.status === 'processing' 
                          ? `${t('Reading individual rows and completing validations...')}`
                          : `${t('Buffered queue is initializing this import...')}`
                        }
                      </p>
                    </div>
                  </div>

                  {jobStatus && (
                    <div className="bg-slate-50 rounded-2xl p-4.5 border border-slate-100 space-y-4 text-left">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                        <span>{t('Ingestion Progress')}</span>
                        <span>{Math.round(((jobStatus.processedRows || 0) / (jobStatus.totalRows || 1)) * 100)}%</span>
                      </div>

                      <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                        <div 
                          className="bg-indigo-600 h-full transition-all duration-300"
                          style={{ width: `${Math.round(((jobStatus.processedRows || 0) / (jobStatus.totalRows || 1)) * 100)}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-3 pt-1">
                        <div className="bg-white rounded-xl p-2.5 border border-slate-100 text-center space-y-0.5">
                          <span className="text-[9px] font-bold text-slate-400 uppercase">{t('Success')}</span>
                          <p className="text-sm font-extrabold text-emerald-600">{jobStatus.successCount || 0}</p>
                        </div>
                        <div className="bg-white rounded-xl p-2.5 border border-slate-100 text-center space-y-0.5">
                          <span className="text-[9px] font-bold text-slate-400 uppercase">{t('Rejected')}</span>
                          <p className="text-sm font-extrabold text-rose-500">{jobStatus.rejectedCount || 0}</p>
                        </div>
                        <div className="bg-white rounded-xl p-2.5 border border-slate-100 text-center space-y-0.5">
                          <span className="text-[9px] font-bold text-slate-400 uppercase">{t('Total Scanned')}</span>
                          <p className="text-sm font-extrabold text-slate-700">{jobStatus.totalRows || 0}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Step 4: Finished Audit Report download */}
              {jobStatus && !importing && (
                <div className="space-y-4">
                  {jobStatus.status === 'completed' && (
                    <div className="text-center py-2 space-y-3">
                      <div className="inline-flex p-3 bg-emerald-50 text-emerald-600 rounded-full text-center">
                        <CheckCircle size={32} />
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-sm font-bold text-slate-800">{t('Import Task Finished Successfully')}</h4>
                        <p className="text-xs text-slate-500 font-semibold">
                          {t('Imported')} <span className="font-extrabold text-emerald-600">{jobStatus.successCount}</span> {t('student profile headers and value records.')}
                        </p>
                      </div>
                    </div>
                  )}

                  {jobStatus.rejectedCount > 0 && (
                    <div className="bg-rose-50/50 border border-rose-200/50 rounded-2xl p-4.5 space-y-3.5">
                      <div className="flex items-start gap-2.5 text-left text-xs leading-relaxed">
                        <AlertTriangle className="text-rose-500 shrink-0 mt-0.5" size={16} />
                        <div>
                          <h5 className="font-bold text-rose-800">{t('Validation Violations Detected')}</h5>
                          <p className="text-[10px] text-rose-600/90 font-semibold mt-0.5">
                            {jobStatus.rejectedCount} {t('rows failed row-level format patterns, duplicate checks, or missing required attributes and were rejected.')}
                          </p>
                        </div>
                      </div>

                      <a
                        href={`/api/v1/profiles/import/${jobStatus.id}/error-report`}
                        className="w-full flex items-center justify-center gap-1.5 py-2.5 bg-rose-600 hover:bg-rose-700 active:scale-[98%] text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer leading-none text-center"
                      >
                        <Download size={14} />
                        {t('Download Failure Audit Sheet (CSV)')}
                      </a>
                    </div>
                  )}

                  {jobStatus.status === 'failed' && (
                    <div className="bg-slate-50 rounded-2xl p-4 text-center space-y-2">
                      <AlertCircle className="text-rose-500 mx-auto" size={24} />
                      <p className="text-xs font-bold text-slate-700">{t('The background bulk import task encountered an unrecoverable worker thread failure.')}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Error panels */}
              {importError && (
                <div className="bg-rose-50/50 border border-rose-100 rounded-2xl p-4 flex items-start gap-2.5 text-left text-xs text-rose-600 leading-relaxed font-semibold">
                  <AlertCircle className="text-rose-500 shrink-0 mt-0.5" size={16} />
                  <span>{importError}</span>
                </div>
              )}
            </div>

            {/* Footer buttons */}
            <div className="px-6 py-4.5 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50/40">
              <button
                type="button"
                onClick={() => {
                  setShowImportModal(false);
                  setJobId(null);
                  setJobStatus(null);
                  setImportError(null);
                }}
                disabled={importing}
                className="px-4 py-2 bg-white hover:bg-slate-100/80 border border-slate-200 text-slate-700 hover:text-slate-900 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer select-none leading-none disabled:opacity-50"
              >
                {jobStatus ? t('Close Window') : t('Cancel')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Client-Side Manual-Completion Wizard Modal */}
      {wizardIndex !== null && createPortal(
        <div key={wizardIndex} className="fixed inset-0 z-[60] overflow-y-auto bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col transform transition-all">
            {/* Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-50 rounded-xl">
                  <User className="text-indigo-600" size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800 tracking-tight">
                    {t('Manual Wizard Completion')} ({wizardIndex + 1} / {importRows.length})
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-500">
                    {t('Fill in manual fields excluded from Excel template')}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => {
                  if (window.confirm(t('Are you sure you want to quit the import? All current progress will be lost.'))) {
                    setWizardIndex(null);
                    setImportRows([]);
                  }
                }}
                className="text-slate-400 hover:text-slate-600 p-1.5 hover:bg-slate-100 rounded-lg transition-all"
              >
                <Plus size={18} className="rotate-45" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
              {/* Context display of Excel values */}
              <div className="bg-slate-50 rounded-2xl p-4.5 border border-slate-100 space-y-3">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block text-left">
                  {t('Excel Pre-filled Data')}
                </span>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {allFields
                    .filter(f => !excludedFields.some(ex => ex.fragmentId === f.fragmentId))
                    .map(field => {
                      const val = importRows[wizardIndex]?.[field.fragmentId];
                      if (!val) return null;
                      return (
                        <div key={field.fragmentId} className="bg-white rounded-xl p-2.5 border border-slate-100 space-y-0.5 text-left">
                          <span className="text-[9px] font-bold text-slate-400 uppercase block truncate">{field.label}</span>
                          <span className="text-xs font-bold text-slate-800 block truncate">{val}</span>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Manual/Excluded input form fields */}
              <div className="space-y-6">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block text-left">
                  {t('Pending Excluded Fields')}
                </span>
                
                {wizardSections.length === 0 && wizardUngrouped.length === 0 ? (
                  <div className="space-y-4">
                    {excludedFields.map((field) => renderWizardField(field))}
                  </div>
                ) : (
                  <div className="space-y-6">
                    {wizardSections.map((sec) => (
                      <div key={sec.id} className="bg-slate-50/60 rounded-3xl p-5 border border-slate-200/50 space-y-4 shadow-sm text-left">
                        <div className="flex items-center gap-2 border-b border-slate-200/70 pb-2">
                          <div className="bg-indigo-50 p-1.5 rounded-lg border border-indigo-100 text-indigo-500">
                            {sec.icon ? <DynamicIcon name={sec.icon} className="w-4 h-4" /> : <Layers size={16} />}
                          </div>
                          <span className="text-xs font-bold text-slate-700 tracking-tight">{sec.title}</span>
                        </div>
                        <div className="space-y-4">
                          {sec.fragments.map((frag: any) => renderWizardField(frag))}
                        </div>
                      </div>
                    ))}

                    {wizardUngrouped.length > 0 && (
                      <div className="bg-slate-50/60 rounded-3xl p-5 border border-slate-200/50 space-y-4 shadow-sm text-left">
                        <div className="flex items-center gap-2 border-b border-slate-200/70 pb-2">
                          <div className="bg-indigo-50 p-1.5 rounded-lg border border-indigo-100 text-indigo-500">
                            <Layers size={16} />
                          </div>
                          <span className="text-xs font-bold text-slate-700 tracking-tight">{t("Additional Information")}</span>
                        </div>
                        <div className="space-y-4">
                          {wizardUngrouped.map((frag: any) => renderWizardField(frag))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4.5 border-t border-slate-100 flex items-center justify-between bg-slate-50/40">
              <button
                type="button"
                onClick={() => {
                  if (wizardIndex > 0) {
                    const prevIdx = wizardIndex - 1;
                    setWizardIndex(prevIdx);
                    // Load prev row data
                    const prevRow = importRows[prevIdx];
                    const prevData: any = {};
                    excludedFields.forEach((f: any) => {
                      prevData[f.fragmentId] = prevRow[f.fragmentId] || (f.field_type === 'checkbox' ? 'false' : '');
                    });
                    setWizardData(prevData);
                    setWizardErrors({});
                  } else {
                    if (window.confirm(t('Quit wizard and lose import progress?'))) {
                      setWizardIndex(null);
                      setImportRows([]);
                    }
                  }
                }}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                {wizardIndex > 0 ? t('Back') : t('Cancel')}
              </button>

              <button
                type="button"
                onClick={handleWizardSaveAndNext}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer flex items-center gap-1.5"
              >
                {wizardIndex === importRows.length - 1 ? t('Save & Review') : t('Save & Next')}
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Review Screen Modal */}
      {showReviewScreen && createPortal(
        <div className="fixed inset-0 z-[60] overflow-y-auto bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl max-w-5xl w-full overflow-hidden flex flex-col transform transition-all h-[90vh]">
            {/* Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-50 rounded-xl">
                  <FileSpreadsheet className="text-emerald-600" size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800 tracking-tight">
                    {t('Bulk Import Review List')}
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-500">
                    {t('Review in-memory profiles, edit details, or remove records before final write to database')}
                  </p>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                {selectedReviewIndices.size > 0 && (
                  <button
                    onClick={handleReviewDeleteSelected}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold transition-all cursor-pointer leading-none"
                  >
                    <Trash2 size={13} />
                    {t('Delete Selected')} ({selectedReviewIndices.size})
                  </button>
                )}
                <button 
                  onClick={() => {
                    if (window.confirm(t('Cancel import and discard all manual entries? This is permanent.'))) {
                      setShowReviewScreen(false);
                      setImportRows([]);
                    }
                  }}
                  className="text-slate-400 hover:text-slate-600 p-1.5 hover:bg-slate-100 rounded-lg transition-all"
                >
                  <Plus size={18} className="rotate-45" />
                </button>
              </div>
            </div>

            {/* List Table */}
            <div className="flex-1 overflow-auto p-6">
              {importRows.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full space-y-3">
                  <AlertCircle size={40} className="text-slate-300" />
                  <p className="text-sm font-semibold text-slate-500">{t('No profiles remaining in this import batch.')}</p>
                  <button
                    onClick={() => {
                      setShowReviewScreen(false);
                      setImportRows([]);
                    }}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all"
                  >
                    {t('Close')}
                  </button>
                </div>
              ) : (
                <div className="border border-slate-100 rounded-2xl overflow-hidden shadow-sm bg-white">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-slate-700">
                        <th className="p-3.5 w-12 text-center">
                          <input
                            type="checkbox"
                            checked={selectedReviewIndices.size === importRows.length && importRows.length > 0}
                            onChange={(e) => {
                              if (e.target.checked) {
                                const allIdx = new Set<number>();
                                importRows.forEach((_, i) => allIdx.add(i));
                                setSelectedReviewIndices(allIdx);
                              } else {
                                setSelectedReviewIndices(new Set());
                              }
                            }}
                            className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                          />
                        </th>
                        {/* Render labels of first few fields dynamically as columns */}
                        {allFields.slice(0, 5).map(f => (
                          <th key={f.fragmentId} className="p-3.5 text-xs font-bold text-slate-500 uppercase tracking-wider">
                            {f.label}
                          </th>
                        ))}
                        {/* Manual entry completion visual indicator */}
                        <th className="p-3.5 text-xs font-bold text-slate-500 uppercase tracking-wider">
                          {t('Manual Status')}
                        </th>
                        <th className="p-3.5 w-32 text-right text-xs font-bold text-slate-500 uppercase tracking-wider pr-6">
                          {t('Actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {importRows.map((row, idx) => {
                        // Check if manual fields are complete
                        const missingExcluded = excludedFields.filter(f => {
                          if (!f.is_required) return false;
                          const val = row[f.fragmentId];
                          if (f.field_type === 'checkbox') {
                            return val !== 'true' && val !== true && val !== 'Yes';
                          }
                          return !val || String(val).trim() === '';
                        });
                        const isComplete = missingExcluded.length === 0;

                        return (
                          <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                            <td className="p-3.5 text-center">
                              <input
                                type="checkbox"
                                checked={selectedReviewIndices.has(idx)}
                                onChange={(e) => {
                                  const copy = new Set(selectedReviewIndices);
                                  if (e.target.checked) {
                                    copy.add(idx);
                                  } else {
                                    copy.delete(idx);
                                  }
                                  setSelectedReviewIndices(copy);
                                }}
                                className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                              />
                            </td>
                            {allFields.slice(0, 5).map(f => (
                              <td key={f.fragmentId} className="p-3.5 text-xs font-semibold text-slate-700 truncate max-w-[150px]">
                                {row[f.fragmentId] ? String(row[f.fragmentId]) : <span className="text-slate-300">-</span>}
                              </td>
                            ))}
                            <td className="p-3.5">
                              {isComplete ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-bold">
                                  <Check size={11} /> {t('Complete')}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-50 text-amber-700 rounded-full text-[10px] font-bold">
                                  <AlertTriangle size={11} /> {t('Incomplete')}
                                </span>
                              )}
                            </td>
                            <td className="p-3.5 text-right space-x-2 pr-6">
                              <button
                                onClick={() => {
                                  // Construct preview StudentProfile object from row
                                  const previewVals = allFields.map(f => ({
                                    form_fragment_id: f.fragmentId,
                                    label: f.label,
                                    field_type: f.field_type,
                                    value: row[f.fragmentId] ? String(row[f.fragmentId]) : ''
                                  }));
                                  
                                  // Find display name
                                  const firstNameObj = previewVals.find(v => 
                                    v.label?.toLowerCase().includes('first name') || 
                                    v.label?.toLowerCase() === 'first' || 
                                    v.label?.toLowerCase().includes('имя')
                                  );
                                  const lastNameObj = previewVals.find(v => 
                                    v.label?.toLowerCase().includes('last name') || 
                                    v.label?.toLowerCase() === 'last' || 
                                    v.label?.toLowerCase().includes('фамилия')
                                  );
                                  const fullNameObj = previewVals.find(v => 
                                    v.label?.toLowerCase() === 'full name' || 
                                    v.label?.toLowerCase() === 'name' || 
                                    v.label?.toLowerCase().includes('полное имя')
                                  );
                                  
                                  const first = firstNameObj?.value?.trim() || '';
                                  const last = lastNameObj?.value?.trim() || '';
                                  const full = fullNameObj?.value?.trim() || '';
                                  
                                  let dName = '';
                                  if (first && last) {
                                    dName = `${first} ${last}`;
                                  } else if (first) {
                                    dName = first;
                                  } else if (last) {
                                    dName = last;
                                  } else if (full) {
                                    dName = full;
                                  } else {
                                    dName = t('Untitled Profile');
                                  }

                                  const imageFrag = allFields.find(f => f.field_type === 'image');
                                  const photoUrlVal = imageFrag ? row[imageFrag.fragmentId] : null;

                                  const previewObj = {
                                    id: `preview-${idx}`,
                                    display_name: dName,
                                    photo_url: photoUrlVal || null,
                                    created_at: new Date().toISOString(),
                                    created_by_name: t('System (In-Memory Preview)'),
                                    values: previewVals
                                  };

                                  setPreviewingProfile(previewObj);
                                }}
                                className="text-emerald-600 hover:text-emerald-800 font-bold text-xs hover:underline cursor-pointer bg-transparent border-0"
                              >
                                {t('View')}
                              </button>
                              <button
                                onClick={() => {
                                  setReviewEditIndex(idx);
                                  setWizardData({ ...row });
                                  setWizardErrors({});
                                }}
                                className="text-indigo-600 hover:text-indigo-800 font-bold text-xs hover:underline cursor-pointer bg-transparent border-0"
                              >
                                {t('Edit')}
                              </button>
                              <button
                                onClick={() => handleReviewDeleteOne(idx)}
                                className="text-rose-600 hover:text-rose-800 font-bold text-xs hover:underline cursor-pointer bg-transparent border-0"
                              >
                                {t('Delete')}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4.5 border-t border-slate-100 flex items-center justify-between bg-slate-50/40">
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(t('Are you sure you want to quit and discard these profiles?'))) {
                    setShowReviewScreen(false);
                    setImportRows([]);
                  }
                }}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                {t('Discard All')}
              </button>

              <button
                type="button"
                onClick={handleFinalUploadAndSave}
                disabled={savingProfiles || importRows.length === 0}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-extrabold shadow-md transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {savingProfiles ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    {t('Saving...')}
                  </>
                ) : (
                  <>
                    <CheckCircle size={14} />
                    {t('Save & Upload')} ({importRows.length})
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Dynamic Profile Editor inside Review list */}
      {reviewEditIndex !== null && createPortal(
        <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col transform transition-all max-h-[85vh]">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-indigo-50 rounded-xl">
                  <User className="text-indigo-600" size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">{t('Edit Profile Record')}</h3>
                  <p className="text-[10px] text-slate-400 font-semibold">{t('Modify fields parsed from Excel or completed manually')}</p>
                </div>
              </div>
              <button 
                onClick={() => setReviewEditIndex(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 hover:bg-slate-100 rounded-lg transition-all"
              >
                <Plus size={18} className="rotate-45" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 flex-1 text-left">
              {allFields.map(field => {
                const errorMsg = wizardErrors[field.fragmentId];
                const value = wizardData[field.fragmentId] || '';

                return (
                  <div key={field.fragmentId}>
                    {field.field_type === 'image' && (
                      <ImageUpload
                        label={field.label}
                        photoUrl={value}
                        onChange={(url) => {
                          setWizardData(prev => ({ ...prev, [field.fragmentId]: url || '' }));
                        }}
                      />
                    )}

                    {field.field_type === 'date' && (
                      <FormField label={field.label} required={field.is_required} error={errorMsg}>
                        <input
                          type="date"
                          value={value}
                          onChange={(e) => setWizardData(prev => ({ ...prev, [field.fragmentId]: e.target.value }))}
                          className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all cursor-pointer"
                        />
                      </FormField>
                    )}

                    {field.field_type === 'checkbox' && (
                      <FormField label={field.label} required={field.is_required} error={errorMsg}>
                        <div className="flex items-center gap-3 py-1">
                          <input
                            type="checkbox"
                            checked={value === 'true' || value === true || value === 'Yes'}
                            onChange={(e) => {
                              const checkedVal = e.target.checked ? 'true' : 'false';
                              setWizardData(prev => ({ ...prev, [field.fragmentId]: checkedVal }));
                            }}
                            className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                          />
                          <label className="text-xs font-semibold text-slate-500 cursor-pointer">
                            {t('Yes')}
                          </label>
                        </div>
                      </FormField>
                    )}

                    {field.field_type !== 'image' && field.field_type !== 'date' && field.field_type !== 'checkbox' && (
                      <FormField label={field.label} required={field.is_required} error={errorMsg}>
                        {field.field_type === 'textarea' ? (
                          <textarea
                            value={value}
                            onChange={(e) => setWizardData(prev => ({ ...prev, [field.fragmentId]: e.target.value }))}
                            className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 h-16"
                          />
                        ) : field.field_type === 'dropdown' ? (
                          <select
                            value={value}
                            onChange={(e) => setWizardData(prev => ({ ...prev, [field.fragmentId]: e.target.value }))}
                            className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                          >
                            <option value="">{t('-- Select Option --')}</option>
                            {field.options?.map((opt: string) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={field.field_type === 'number' ? 'number' : field.field_type === 'password' ? 'password' : 'text'}
                            value={value}
                            onChange={(e) => setWizardData(prev => ({ ...prev, [field.fragmentId]: e.target.value }))}
                            className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                          />
                        )}
                      </FormField>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50/40">
              <button
                type="button"
                onClick={() => setReviewEditIndex(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                {t('Cancel')}
              </button>
              <button
                type="button"
                onClick={() => handleReviewEditSave(wizardData)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {t('Save Changes')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Read-Only Profile Preview Modal */}
      {previewingProfile !== null && createPortal(
        <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl max-w-5xl w-full overflow-hidden flex flex-col transform transition-all h-[90vh]">
            <div className="flex-1 overflow-y-auto p-6 text-left">
              <ProfileView 
                previewProfile={previewingProfile} 
                isModal={true} 
                onClose={() => setPreviewingProfile(null)} 
              />
            </div>
            <div className="px-6 py-4.5 border-t border-slate-100 flex items-center justify-end bg-slate-50/40">
              <button
                type="button"
                onClick={() => setPreviewingProfile(null)}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer"
              >
                {t('Close Preview')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
