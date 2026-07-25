import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { 
  Loader2, 
  ArrowLeft, 
  Edit2, 
  Trash2, 
  Calendar, 
  User, 
  CheckCircle2, 
  XSquare, 
  Clipboard, 
  HelpCircle,
  Clock,
  X
} from 'lucide-react';
import { api } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../components/Toast';
import { StudentProfile } from '../types';
import PageHeader from '../components/PageHeader';
import DeleteConfirmModal from '../components/Modal';
import * as LucideIcons from 'lucide-react';

interface ProfileViewProps {
  previewProfile?: StudentProfile | null;
  isModal?: boolean;
  onClose?: () => void;
}

export default function ProfileView({ previewProfile = null, isModal = false, onClose }: ProfileViewProps = {}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { success, error } = useToast();
  const { t } = useLanguage();

  const [profile, setProfile] = useState<StudentProfile | null>(previewProfile);
  const [loading, setLoading] = useState(true);
  const [zoomPhoto, setZoomPhoto] = useState(false);

  // Deletion modals
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // States to load form sections and ungrouped fragments for grouping fields
  const [sections, setSections] = useState<any[]>([]);
  const [ungroupedFragments, setUngroupedFragments] = useState<any[]>([]);

  const valuesMap = React.useMemo(() => {
    const map: Record<string, any> = {};
    if (profile && profile.values) {
      profile.values.forEach((v: any) => {
        map[v.form_fragment_id] = v;
      });
    }
    return map;
  }, [profile]);

  useEffect(() => {
    const loadProfileData = async () => {
      setLoading(true);
      try {
        let prof = previewProfile;
        if (!prof && id) {
          const { data } = await api.get(`/profiles/${id}`);
          prof = data.data;
        }
        setProfile(prof);

        // Fetch form template details
        const { data: formData } = await api.get('/forms');
        const forms = formData.data || [];
        const formObj = forms.find((f: any) => 
          !f.is_employee_form || 
          f.title?.toLowerCase().includes('student') || 
          f.title?.toLowerCase().includes('intake')
        ) || forms[0];

        if (formObj) {
          const sortedSections = [...(formObj.sections || [])].sort((a: any, b: any) => a.sort_order - b.sort_order).map((sec: any) => ({
            ...sec,
            fragments: (sec.fragments || []).sort((x: any, y: any) => x.sort_order - y.sort_order)
          }));
          setSections(sortedSections);

          const sortedUngrouped = [...(formObj.ungroupedFragments || [])].sort((a: any, b: any) => a.sort_order - b.sort_order);
          setUngroupedFragments(sortedUngrouped);
        }
      } catch (err: any) {
        error(err.response?.data?.message || err.message || t('Student profile not found in archives'));
        if (!isModal) navigate('/profiles');
      } finally {
        setLoading(false);
      }
    };

    loadProfileData();
  }, [id, previewProfile]);

  const handleDelete = async () => {
    setOpenDeleteModal(true);
  };

  const confirmDelete = async () => {
    setIsDeleting(true);
    try {
      await api.delete(`/profiles/${id}`);
      success(t('Student profile deleted.'));
      setDeleteOpen(false);
      navigate('/profiles');
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Deletion failed'));
    } finally {
      setIsDeleting(false);
    }
  };

  const setOpenDeleteModal = (open: boolean) => {
    setDeleteOpen(open);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-2.5">
        <Loader2 size={36} className="text-indigo-600 animate-spin" />
        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{t('Loading...')}</span>
      </div>
    );
  }

  if (!profile) return null;

  const firstNameObj = profile.values?.find((v: any) => 
    v.label?.toLowerCase().includes('first name') || 
    v.label?.toLowerCase() === 'first' || 
    v.label?.toLowerCase().includes('имя')
  );
  
  const lastNameObj = profile.values?.find((v: any) => 
    v.label?.toLowerCase().includes('last name') || 
    v.label?.toLowerCase() === 'last' || 
    v.label?.toLowerCase().includes('фамилия')
  );
  
  const fullNameObj = profile.values?.find((v: any) => 
    v.label?.toLowerCase() === 'full name' || 
    v.label?.toLowerCase() === 'name' || 
    v.label?.toLowerCase().includes('полное имя')
  );

  const first = firstNameObj?.value?.trim() || '';
  const last = lastNameObj?.value?.trim() || '';
  const full = fullNameObj?.value?.trim() || '';

  let studentFullName = '';
  if (first && last) {
    studentFullName = `${first} ${last}`;
  } else if (first) {
    studentFullName = first;
  } else if (last) {
    studentFullName = last;
  } else if (full) {
    studentFullName = full;
  } else {
    studentFullName = profile.display_name || t('Untitled Profile');
  }

  const passportObj = profile.values?.find((v: any) => v.label?.toLowerCase().includes('passport'));
  const passportNumber = passportObj?.value || '';
  const pageTitle = `${passportNumber ? `[${passportNumber}]` : '[]'} - ${t('Student Details')}`;

  const renderFieldDetail = (frag: any) => {
    const valObj = valuesMap[frag.id];
    const val = valObj?.value || '';
    const isCheckbox = frag.field_type === 'checkbox';
    const isTrue = val === 'true';

    const isLongForm = frag.field_type === 'textarea' || 
                       frag.field_type === 'image' || 
                       (val && (val.length > 80 || val.startsWith('http') || val.includes('/') || val.includes('data:image')));

    return (
      <div 
        key={frag.id} 
        className={`flex flex-col gap-1 pb-3.5 border-b border-slate-100/50 last:border-0 ${
          isLongForm ? 'md:col-span-2' : ''
        }`}
      >
        <span className="text-xs font-bold text-slate-400 flex items-center gap-1 uppercase tracking-wider leading-relaxed">
          {frag.label}
        </span>

        <div className="text-sm font-semibold text-slate-800 leading-relaxed mt-0.5">
          {isCheckbox ? (
            <div className="flex items-center gap-1.5 py-0.5 select-none">
              {isTrue ? (
                <>
                  <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                  <span className="text-xs font-extrabold text-emerald-600 uppercase tracking-widest bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/30">{t("Yes")}</span>
                </>
              ) : (
                <>
                  <XSquare size={16} className="text-slate-400 shrink-0" />
                  <span className="text-xs font-extrabold text-slate-400 uppercase tracking-widest bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200/30">{t("No")}</span>
                </>
              )}
            </div>
          ) : frag.field_type === 'image' ? (
            val ? (
              <div className="mt-1 w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-slate-200 shadow-sm bg-slate-50">
                <img src={val} alt={frag.label} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              </div>
            ) : (
              <em className="text-slate-400 italic text-xs">{t("No image provided")}</em>
            )
          ) : (
            <div className="whitespace-pre-line text-slate-700 break-words font-semibold text-sm">
              {val || <em className="text-slate-400/70 italic font-medium">{t("No answer provided")}</em>}
            </div>
          )}
        </div>
      </div>
    );
  };

  const DynamicIcon = ({ name, className = "w-5 h-5 text-indigo-500" }: { name: string; className?: string }) => {
    const IconComponent = (LucideIcons as any)[name];
    if (!IconComponent) return <LucideIcons.Sparkles className={className} />;
    return <IconComponent className={className} />;
  };

  const breadcrumbs = [
    { label: 'Home', href: '/dashboard' },
    { label: 'Student Profiles', href: '/profiles' },
    { label: studentFullName }
  ];

  return (
    <div className={isModal ? "" : "max-w-5xl mx-auto space-y-6 pb-12"}>
      {isModal ? (
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-6">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
              <User size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800">{pageTitle}</h3>
              <p className="text-[10px] text-slate-400 font-semibold">{t('Previewing Profile')}</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
      ) : (
        <PageHeader
          title={pageTitle}
          breadcrumbs={breadcrumbs}
          actions={
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigate(`/profiles/${profile.id}/edit`)}
                className="px-3.5 py-2 bg-white border border-slate-200 hover:border-indigo-500 hover:text-indigo-600 font-bold text-slate-600 rounded-xl text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95 leading-5"
              >
                <Edit2 size={13} />
                {t('Edit Profile')}
              </button>
              <button
                onClick={() => setOpenDeleteModal(true)}
                className="px-3.5 py-2 bg-white border border-slate-200 hover:border-rose-500 hover:text-rose-600 font-bold text-slate-400 hover:bg-rose-50/10 rounded-xl text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95 leading-5"
              >
                <Trash2 size={13} />
                {t('Delete')}
              </button>
            </div>
          }
        />
      )}

      {!isModal && (
        <div className="mb-6 flex">
          <Link
            to="/profiles"
            className="text-xs text-slate-400 font-bold hover:text-slate-600 flex items-center gap-1 transition-colors hover:underline"
          >
            <ArrowLeft size={14} />
            {t("Cancel and return to list")}
          </Link>
        </div>
      )}

      <div className="space-y-6">
        
        {/* Compact Horizontal Header Card */}
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 flex flex-col sm:flex-row items-center sm:items-stretch gap-6 select-none">
          {/* Photo Thumbnail on Left */}
          {profile.photo_url ? (
            <div className="flex-shrink-0">
              <div 
                className="relative group w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-slate-950/10 shadow-sm bg-slate-50 cursor-zoom-in active:scale-[0.98] transition-all duration-200"
                onClick={() => setZoomPhoto(true)}
                title={t('Click to enlarge')}
                aria-label={t('Zoom image')}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setZoomPhoto(true); }}
              >
                <img
                  src={profile.photo_url}
                  alt={studentFullName}
                  className="w-full h-full object-cover filter brightness-[1.01] contrast-[1.02] transition-transform duration-300 group-hover:scale-105"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-slate-950/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 text-white text-[10px] font-bold tracking-tight select-none backdrop-blur-[1px]">
                  <span>{t('Zoom')}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-shrink-0">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-400">
                <User size={36} />
              </div>
            </div>
          )}

          {/* Meta Fields on Right */}
          <div className="flex-grow flex flex-col justify-center">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-8 w-full">
              <div className="space-y-1 text-left">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{t("Student Display Name")}</p>
                <p className="text-sm font-bold text-slate-800 break-all">{studentFullName}</p>
              </div>
              <div className="space-y-1 text-left">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{t("Assigned Operator")}</p>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <User size={14} className="text-slate-400 shrink-0" />
                  <span>{profile.created_by_name || t('Unknown')}</span>
                </div>
              </div>
              <div className="space-y-1 text-left">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{t("Created Date")}</p>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                  <Calendar size={14} className="text-slate-400 shrink-0" />
                  <span>{new Date(profile.created_at).toLocaleString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* High-Resolution Dynamic Zoom Lightbox Modal */}
        {zoomPhoto && profile.photo_url && createPortal(
          <div 
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md transition-opacity animate-fade-in"
            onClick={() => setZoomPhoto(false)}
          >
            <div 
              className="relative max-w-full max-h-full sm:w-[500px] sm:h-[500px] md:w-[600px] md:h-[600px] lg:w-[800px] lg:h-[800px] aspect-square rounded-2xl overflow-hidden bg-slate-900 shadow-2xl border border-white/10 flex items-center justify-center animate-scale-up"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={profile.photo_url}
                alt={studentFullName}
                className="w-full h-full object-cover select-none"
                referrerPolicy="no-referrer"
              />
              
              {/* Floating Controls with premium indicators */}
              <div className="absolute top-4 left-4 right-4 flex items-center justify-between pointer-events-none select-none">
                <span className="px-3.5 py-1.5 rounded-full bg-slate-900/80 backdrop-blur border border-white/10 text-white/90 text-xs font-bold tracking-wide">
                  {studentFullName} — {t('400x400 safe area view')}
                </span>
                <button
                  onClick={() => setZoomPhoto(false)}
                  className="pointer-events-auto bg-slate-900/80 hover:bg-rose-600 border border-white/10 text-white hover:text-white rounded-full p-2.5 transition-all outline-none focus:scale-110 active:scale-95 shadow-lg flex items-center justify-center cursor-pointer"
                  title={t('Close zoom view')}
                  aria-label={t('Close')}
                >
                  <X size={18} />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* Dynamic Form Values Panel */}
        <div className="space-y-6">
          {(!profile.values || profile.values.length === 0) ? (
            <p className="text-sm font-medium text-slate-400 text-center py-8 bg-white border border-dashed border-slate-200 rounded-xl leading-relaxed">
              {t("No answered field fragments registered under this student record.")}
            </p>
          ) : (
            <div className="space-y-6">
              {sections.map((sec) => {
                // Filter out fragments from the section that do not exist or are empty in valuesMap
                const secFrags = (sec.fragments || []).filter((frag: any) => valuesMap[frag.id]);
                if (secFrags.length === 0) return null;

                return (
                  <div key={sec.id} className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm text-left">
                    <div className="flex items-center gap-2 border-b border-slate-200/30 pb-3">
                      <div className="bg-indigo-50 p-1.5 rounded-lg border border-indigo-100 text-indigo-500">
                        {sec.icon ? <DynamicIcon name={sec.icon} className="w-4 h-4" /> : <Clipboard size={16} />}
                      </div>
                      <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">{sec.title}</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
                      {secFrags.map((frag: any) => renderFieldDetail(frag))}
                    </div>
                  </div>
                );
              })}

              {ungroupedFragments.filter((frag: any) => valuesMap[frag.id]).length > 0 && (
                <div className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm text-left">
                  <div className="flex items-center gap-2 border-b border-slate-200/30 pb-3">
                    <div className="bg-indigo-50 p-1.5 rounded-lg border border-indigo-100 text-indigo-500">
                      <Clipboard size={16} />
                    </div>
                    <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">{t("Additional Information")}</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
                    {ungroupedFragments
                      .filter((frag: any) => valuesMap[frag.id])
                      .map((frag: any) => renderFieldDetail(frag))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

      </div>

      {!isModal && (
        <DeleteConfirmModal
          isOpen={deleteOpen}
          onClose={() => setOpenDeleteModal(false)}
          onConfirm={confirmDelete}
          title={t("Delete Student Profile")}
          message={t("Are you completely sure you want to delete this student profile? All stored marketing values, choice selections, and contact info will be permanently cleared.")}
          isLoading={isDeleting}
        />
      )}
    </div>
  );
}
