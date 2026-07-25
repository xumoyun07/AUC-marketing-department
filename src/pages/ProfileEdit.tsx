import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Loader2, ArrowLeft, Save, Clipboard } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import PageHeader from '../components/PageHeader';
import FormField from '../components/FormField';
import { FieldType } from '../types';
import ImageUpload from '../components/ImageUpload';
import GroupedFormFields from '../components/GroupedFormFields';

interface ProfileValueAnswers {
  form_fragment_id: string;
  label: string;
  field_type: FieldType;
  value: string;
  is_required: boolean; // computed or held
}

const sortEditAnswers = (list: ProfileValueAnswers[]): ProfileValueAnswers[] => {
  if (!list || list.length === 0) return [];
  
  // Find passport index
  const passportIdx = list.findIndex(f => f.label?.toLowerCase().includes('passport'));
  if (passportIdx === -1) return list;
  
  const passportFrag = list[passportIdx];
  const listWithoutPassport = list.filter((_, idx) => idx !== passportIdx);
  
  // Find name indexes in the filtered list
  let lastNameIdx = -1;
  const nameKeywords = ['name', 'surname', 'имя', 'фамилия', 'last', 'first', 'f.name', 'l.name'];
  for (let i = listWithoutPassport.length - 1; i >= 0; i--) {
    const lbl = listWithoutPassport[i].label?.toLowerCase() || '';
    if (nameKeywords.some(kw => lbl.includes(kw))) {
      lastNameIdx = i;
      break;
    }
  }
  
  if (lastNameIdx === -1) {
    return [passportFrag, ...listWithoutPassport];
  } else {
    const result = [...listWithoutPassport];
    result.splice(lastNameIdx + 1, 0, passportFrag);
    return result;
  }
};

export default function ProfileEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { success, error } = useToast();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [displayName, setDisplayName] = useState('');

  // Sections, ungrouped, and fields values structure
  const [sections, setSections] = useState<any[]>([]);
  const [ungroupedFragments, setUngroupedFragments] = useState<any[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    const fetchProfileData = async () => {
      try {
        const { data } = await api.get(`/profiles/${id}`);
        const prof = data.data;
        setDisplayName(prof.display_name || t('Student'));
        setPhotoUrl(prof.photo_url || null);

        // Fetch form template details
        const { data: formData } = await api.get('/forms');
        const forms = formData.data || [];
        const formObj = forms.find((f: any) => 
          !f.is_employee_form || 
          f.title?.toLowerCase().includes('student') || 
          f.title?.toLowerCase().includes('intake')
        ) || forms[0];

        if (formObj) {
          const joined = prof.values || [];
          const valMap: Record<string, string> = {};
          
          // Map student's profile values
          joined.forEach((v: any) => {
            valMap[v.form_fragment_id] = v.value;
          });

          // Ensure any fragment from the template that is missing in student's profile gets default value
          const templateFrags = formObj.fragments || [];
          templateFrags.forEach((frag: any) => {
            if (valMap[frag.id] === undefined) {
              valMap[frag.id] = frag.field_type === 'checkbox' ? 'false' : '';
            }
          });

          setFieldValues(valMap);

          // Sort and store sections/ungrouped fragments
          const loadedSections = formObj.sections || [];
          const sortedSections = [...loadedSections].sort((a: any, b: any) => a.sort_order - b.sort_order).map((sec: any) => ({
            ...sec,
            fragments: (sec.fragments || []).sort((x: any, y: any) => x.sort_order - y.sort_order)
          }));
          setSections(sortedSections);

          const loadedUngrouped = formObj.ungroupedFragments || [];
          const sortedUngrouped = [...loadedUngrouped].sort((a: any, b: any) => a.sort_order - b.sort_order);
          setUngroupedFragments(sortedUngrouped);
        }
      } catch (err: any) {
        error(err.response?.data?.message || err.message || t('Failed to retrieve profile record'));
        navigate('/profiles');
      } finally {
        setLoading(false);
      }
    };

    fetchProfileData();
  }, [id]);

  const handleInputChange = (fragId: string, val: string) => {
    setFieldValues((prev) => ({ ...prev, [fragId]: val }));

    if (fieldErrors[fragId]) {
      setFieldErrors((prev) => ({ ...prev, [fragId]: '' }));
    }
  };

  const validate = (): boolean => {
    let isValid = true;
    const errors: Record<string, string> = {};

    const allFrags = [
      ...sections.flatMap(s => s.fragments || []),
      ...ungroupedFragments
    ];

    allFrags.forEach((frag) => {
      const val = fieldValues[frag.id] || '';
      if (frag.is_required && !val.trim()) {
        errors[frag.id] = `${frag.label} ${t('is required')}`;
        isValid = false;
      }
    });

    setFieldErrors(errors);
    return isValid;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      const payloadValues = Object.entries(fieldValues).map(([fragId, val]) => ({
        form_fragment_id: fragId,
        value: val
      }));

      await api.put(`/profiles/${id}`, {
        values: payloadValues,
        photo_url: photoUrl
      });

      success(t('Student profile updated successfully.'));
      navigate(`/profiles/${id}`);
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to update profile records'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[300px] gap-2.5">
        <Loader2 size={32} className="text-indigo-600 animate-spin" />
        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{t('Loading details sheet...')}</span>
      </div>
    );
  }

  const breadcrumbs = [
    { label: 'Home', href: '/dashboard' },
    { label: 'Student Profiles', href: '/profiles' },
    { label: displayName, href: `/profiles/${id}` },
    { label: 'Edit Profile' }
  ];

  return (
    <div>
      <PageHeader
        title={`${t("Edit")} ${displayName}`}
        breadcrumbs={breadcrumbs}
      />

      <div className="mb-6 flex">
        <Link
          to={`/profiles/${id}`}
          className="text-xs text-slate-400 font-bold hover:text-slate-600 flex items-center gap-1 transition-colors hover:underline"
        >
          <ArrowLeft size={14} />
          {t("Cancel and return")}
        </Link>
      </div>

      <div className="flex justify-center">
        <div className="w-full max-w-2xl bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden p-4 sm:p-6 md:p-8">
          
          <div className="mb-6 pb-6 border-b border-slate-100 select-none">
            <h2 className="text-base font-bold text-slate-800 tracking-tight leading-3">{t("Edit Intake Record")}</h2>
            <p className="text-xs text-slate-400 font-semibold mt-1.5 leading-relaxed">
              {t("Modify dynamic values captured for this student prospect list response below.")}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            
            <ImageUpload
              label={t("Student Photo")}
              photoUrl={photoUrl}
              onChange={(url) => setPhotoUrl(url)}
              disabled={submitting}
            />
            
            <GroupedFormFields
              sections={sections}
              ungroupedFragments={ungroupedFragments}
              fieldValues={fieldValues}
              fieldErrors={fieldErrors}
              handleInputChange={handleInputChange}
              submitting={submitting}
            />

            <div className="flex flex-col gap-3.5 mt-6 pt-4 border-t border-slate-100">
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-600/70 border border-indigo-700 text-sm font-bold text-white rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[98%]"
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    {t("Saving Profile...")}
                  </>
                ) : (
                  <>
                    <Save size={16} />
                    {t("Save Profile")}
                  </>
                )}
              </button>
            </div>

          </form>
        </div>
      </div>
    </div>
  );
}
