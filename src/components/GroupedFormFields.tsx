import React, { useState } from 'react';
import { Eye, EyeOff, Sparkles } from 'lucide-react';
import * as LucideIcons from 'lucide-react';
import FormField from './FormField';
import ImageUpload from './ImageUpload';
import { useLanguage } from '../context/LanguageContext';

const DynamicIcon = ({ name, className, size = 18 }: { name: string; className?: string; size?: number }) => {
  const IconComponent = (LucideIcons as any)[name];
  if (!IconComponent) {
    return <Sparkles className={className} size={size} />;
  }
  return <IconComponent className={className} size={size} />;
};

interface FormFragment {
  id: string;
  form_id: string;
  label: string;
  field_type: string;
  is_required: boolean;
  sort_order: number;
  options?: string[];
  placeholder?: string;
  mask?: string;
  selection_mode?: string;
  section_id?: string | null;
}

interface FormSection {
  id: string;
  form_id: string;
  title: string;
  icon?: string | null;
  sort_order: number;
  fragments: FormFragment[];
}

interface GroupedFormFieldsProps {
  sections: FormSection[];
  ungroupedFragments: FormFragment[];
  fieldValues: Record<string, string>;
  fieldErrors: Record<string, string>;
  handleInputChange: (fragId: string, val: string) => void;
  submitting?: boolean;
}

export default function GroupedFormFields({
  sections,
  ungroupedFragments,
  fieldValues,
  fieldErrors,
  handleInputChange,
  submitting = false
}: GroupedFormFieldsProps) {
  const { t } = useLanguage();
  const [showPwd, setShowPwd] = useState<Record<string, boolean>>({});

  const renderFragment = (frag: FormFragment) => {
    const value = fieldValues[frag.id] || '';
    const errorMsg = fieldErrors[frag.id];

    return (
      <div key={frag.id} className="w-full">
        {/* 1. IMAGE/PHOTO TYPE */}
        {frag.field_type === 'image' && (
          <div className="flex flex-col gap-1">
            <ImageUpload
              label={frag.label}
              photoUrl={value}
              onChange={(url) => handleInputChange(frag.id, url || '')}
              disabled={submitting}
            />
            {errorMsg && (
              <span className="text-xs text-red-500 font-semibold mt-1">{errorMsg}</span>
            )}
          </div>
        )}

        {/* 2. TEXT TYPE */}
        {frag.field_type === 'text' && (
          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
            <input
              type="text"
              disabled={submitting}
              placeholder={frag.placeholder || t("Enter text...")}
              value={value}
              onChange={(e) => handleInputChange(frag.id, e.target.value)}
              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400"
            />
          </FormField>
        )}

        {/* 3. EMAIL TYPE */}
        {frag.field_type === 'email' && (
          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
            <input
              type="email"
              disabled={submitting}
              placeholder={frag.placeholder || t("e.g. prospective@university.edu")}
              value={value}
              onChange={(e) => handleInputChange(frag.id, e.target.value)}
              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400"
            />
          </FormField>
        )}

        {/* 4. PASSWORD TYPE */}
        {frag.field_type === 'password' && (
          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
            <div className="relative">
              <input
                type={showPwd[frag.id] ? 'text' : 'password'}
                disabled={submitting}
                placeholder={frag.placeholder || t('Minimum 8 characters')}
                value={value}
                onChange={(e) => handleInputChange(frag.id, e.target.value)}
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
              disabled={submitting}
              rows={3}
              placeholder={frag.placeholder || t("Enter details...")}
              value={value}
              onChange={(e) => handleInputChange(frag.id, e.target.value)}
              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400 resize-none"
            />
          </FormField>
        )}

        {/* 6. NUMBER TYPE */}
        {frag.field_type === 'number' && (
          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
            <input
              type="number"
              disabled={submitting}
              placeholder={frag.placeholder || t("Enter number...")}
              value={value}
              onChange={(e) => handleInputChange(frag.id, e.target.value)}
              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400"
            />
          </FormField>
        )}

        {/* 7. DATE TYPE */}
        {frag.field_type === 'date' && (
          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
            <input
              type="date"
              disabled={submitting}
              value={value}
              onChange={(e) => handleInputChange(frag.id, e.target.value)}
              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl text-sm font-semibold text-slate-800 outline-none transition-all cursor-pointer"
            />
          </FormField>
        )}

        {/* 8. DROPDOWN SELECTION */}
        {frag.field_type === 'dropdown' && (
          <FormField label={frag.label} required={frag.is_required} error={errorMsg}>
            <select
              disabled={submitting}
              value={value}
              onChange={(e) => handleInputChange(frag.id, e.target.value)}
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
                        disabled={submitting}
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
                          handleInputChange(frag.id, updated.join(', '));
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
                    disabled={submitting}
                    checked={value === 'true'}
                    onChange={(e) => handleInputChange(frag.id, e.target.checked ? 'true' : 'false')}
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
  };

  return (
    <div className="flex flex-col gap-6 w-full">
      {sections.map((section) => {
        if (!section.fragments || section.fragments.length === 0) return null;
        return (
          <div key={section.id} className="p-4 sm:p-5 bg-slate-50 border border-slate-150 rounded-2xl flex flex-col gap-4 text-left">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-200">
              {section.icon && (
                <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <DynamicIcon name={section.icon} size={15} />
                </div>
              )}
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide">{section.title}</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {section.fragments.map(frag => renderFragment(frag))}
            </div>
          </div>
        );
      })}

      {ungroupedFragments.length > 0 && (
        <div className="p-4 sm:p-5 bg-slate-50 border border-slate-150 rounded-2xl flex flex-col gap-4 text-left">
          <div className="flex items-center gap-2 pb-2.5 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide">{t("Other Information")}</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {ungroupedFragments.map(frag => renderFragment(frag))}
          </div>
        </div>
      )}
    </div>
  );
}
