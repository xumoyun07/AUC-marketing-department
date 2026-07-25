import React, { useState, useEffect } from 'react';
import { 
  DndContext, 
  closestCenter, 
  PointerSensor, 
  useSensor, 
  useSensors, 
  DragEndEvent 
} from '@dnd-kit/core';
import { 
  SortableContext, 
  verticalListSortingStrategy, 
  useSortable 
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { 
  Plus, 
  Edit2, 
  Trash2, 
  ChevronDown, 
  ChevronUp, 
  GripVertical, 
  Sparkles, 
  Save, 
  X, 
  Loader2,
  FolderOpen
} from 'lucide-react';
import * as LucideIcons from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from './Toast';
import { api } from '../api/client';
import DeleteConfirmModal from './Modal';

// Helper to render Lucide icon dynamically
const DynamicIcon = ({ name, className, size = 18 }: { name: string; className?: string; size?: number }) => {
  const IconComponent = (LucideIcons as any)[name];
  if (!IconComponent) {
    return <Sparkles className={className} size={size} />;
  }
  return <IconComponent className={className} size={size} />;
};

const PRESET_ICONS = [
  { name: 'User', label: 'User / Personal' },
  { name: 'BookOpen', label: 'Academic' },
  { name: 'FileText', label: 'Documents' },
  { name: 'Briefcase', label: 'Professional' },
  { name: 'Phone', label: 'Contact' },
  { name: 'Home', label: 'Home / Address' },
  { name: 'MapPin', label: 'Location' },
  { name: 'CreditCard', label: 'Finance' },
  { name: 'Award', label: 'Achievements' },
  { name: 'Info', label: 'General / Other' },
];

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

interface SectionFormBuilderProps {
  formId: string;
  sections: FormSection[];
  ungroupedFragments: FormFragment[];
  onReload: () => Promise<void>;
  fieldTypesList: Array<{ value: string; label: string }>;
  handleUpdateFieldAttributes: (id: string, payload: any) => Promise<void>;
  handleDeleteField: (id: string) => Promise<void>;
  FieldEditorCard: React.ComponentType<any>;
}

export default function SectionFormBuilder({
  formId,
  sections,
  ungroupedFragments,
  onReload,
  fieldTypesList,
  handleUpdateFieldAttributes,
  handleDeleteField,
  FieldEditorCard
}: SectionFormBuilderProps) {
  const { t } = useLanguage();
  const { success, error } = useToast();

  const [isAddingSection, setIsAddingSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionIcon, setNewSectionIcon] = useState('User');
  const [savingSection, setSavingSection] = useState(false);

  // Collapsed sections tracking
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  // Editing Section States
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editSectionTitle, setEditSectionTitle] = useState('');
  const [editSectionIcon, setEditSectionIcon] = useState('User');
  const [savingEditSection, setSavingEditSection] = useState(false);

  // Deleting Section States
  const [deletingSectionId, setDeletingSectionId] = useState<string | null>(null);
  const [isDeletingSection, setIsDeletingSection] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  const handleCreateSection = async () => {
    if (!newSectionTitle.trim()) {
      error(t('Section title is required.'));
      return;
    }
    setSavingSection(true);
    try {
      await api.post(`/admin/forms/${formId}/sections`, {
        title: newSectionTitle.trim(),
        icon: newSectionIcon
      });
      success(t('Section created successfully.'));
      setNewSectionTitle('');
      setIsAddingSection(false);
      await onReload();
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to create section.'));
    } finally {
      setSavingSection(false);
    }
  };

  const handleStartEditSection = (sec: FormSection) => {
    setEditingSectionId(sec.id);
    setEditSectionTitle(sec.title);
    setEditSectionIcon(sec.icon || 'User');
  };

  const handleSaveEditSection = async () => {
    if (!editSectionTitle.trim()) {
      error(t('Section title is required.'));
      return;
    }
    setSavingEditSection(true);
    try {
      await api.put(`/admin/forms/${formId}/sections/${editingSectionId}`, {
        title: editSectionTitle.trim(),
        icon: editSectionIcon
      });
      success(t('Section updated successfully.'));
      setEditingSectionId(null);
      await onReload();
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to update section.'));
    } finally {
      setSavingEditSection(false);
    }
  };

  const handleDeleteSectionConfirm = async () => {
    if (!deletingSectionId) return;
    setIsDeletingSection(true);
    try {
      await api.delete(`/admin/forms/${formId}/sections/${deletingSectionId}`);
      success(t('Section deleted. Fields inside have been returned to other information.'));
      setDeletingSectionId(null);
      await onReload();
    } catch (err: any) {
      error(err.response?.data?.message || err.message || t('Failed to delete section.'));
    } finally {
      setIsDeletingSection(false);
    }
  };

  // Drag and Drop End handlers
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;

    // Check if we are reordering sections
    if (active.data.current?.type === 'section') {
      const activeId = active.id as string;
      const overId = over.id as string;

      if (activeId !== overId) {
        const activeIdx = sections.findIndex(s => s.id === activeId);
        const overIdx = sections.findIndex(s => s.id === overId);

        if (activeIdx !== -1 && overIdx !== -1) {
          const reordered = [...sections];
          const [moved] = reordered.splice(activeIdx, 1);
          reordered.splice(overIdx, 0, moved);

          try {
            const orderedIds = reordered.map(s => s.id);
            await api.patch(`/admin/forms/${formId}/sections/reorder`, { orderedIds });
            success(t('Section order updated.'));
            await onReload();
          } catch (err: any) {
            error(t('Failed to reorder sections.'));
          }
        }
      }
    }

    // Check if we are reordering fragments
    if (active.data.current?.type === 'fragment') {
      const fragId = active.id as string;
      const targetOverId = over.id as string;

      // Find active fragment info
      let activeFrag: FormFragment | null = null;
      let activeSectionId: string | null = null;

      // Search sections
      for (const sec of sections) {
        const f = sec.fragments.find(fr => fr.id === fragId);
        if (f) {
          activeFrag = f;
          activeSectionId = sec.id;
          break;
        }
      }
      // Search ungrouped
      if (!activeFrag) {
        const f = ungroupedFragments.find(fr => fr.id === fragId);
        if (f) {
          activeFrag = f;
          activeSectionId = null;
        }
      }

      if (!activeFrag) return;

      // Find over target info (could be a section container id or a fragment id)
      let overSectionId: string | null = null;
      let isOverSection = false;

      // Check if over target is a section itself
      const overSection = sections.find(s => s.id === targetOverId);
      if (overSection) {
        overSectionId = overSection.id;
        isOverSection = true;
      } else if (targetOverId === 'ungrouped-section') {
        overSectionId = null;
        isOverSection = true;
      } else {
        // Find section containing the over fragment
        for (const sec of sections) {
          if (sec.fragments.some(fr => fr.id === targetOverId)) {
            overSectionId = sec.id;
            break;
          }
        }
      }

      // 1. Move to a different section
      if (activeSectionId !== overSectionId) {
        try {
          // Update the fragment's section in database
          await api.put(`/admin/forms/${formId}/fragments/${fragId}`, {
            label: activeFrag.label,
            field_type: activeFrag.field_type,
            is_required: activeFrag.is_required,
            placeholder: activeFrag.placeholder || '',
            mask: activeFrag.mask || '',
            options: activeFrag.options || [],
            selection_mode: activeFrag.selection_mode || 'multiple',
            section_id: overSectionId,
            sort_order: activeFrag.sort_order
          });

          // After updating section_id, we need to send a clean reorder pattern!
          // Build new flat order
          let allFrags: FormFragment[] = [];
          sections.forEach(sec => {
            let frs = [...sec.fragments];
            if (sec.id === activeSectionId) {
              frs = frs.filter(fr => fr.id !== fragId);
            }
            if (sec.id === overSectionId) {
              frs.push({ ...activeFrag!, section_id: overSectionId });
            }
            allFrags.push(...frs);
          });

          let ungr = [...ungroupedFragments];
          if (activeSectionId === null) {
            ungr = ungr.filter(fr => fr.id !== fragId);
          }
          if (overSectionId === null) {
            ungr.push({ ...activeFrag, section_id: null });
          }
          allFrags.push(...ungr);

          const orderedIds = allFrags.map(f => f.id);
          await api.patch(`/admin/forms/${formId}/fragments/reorder`, { orderedIds });

          success(t('Field moved to section.'));
          await onReload();
        } catch (err: any) {
          error(t('Failed to move field.'));
        }
      } else {
        // 2. Simple reordering within the same section
        const sectionFragments = activeSectionId 
          ? sections.find(s => s.id === activeSectionId)?.fragments || []
          : ungroupedFragments;

        const activeIdx = sectionFragments.findIndex(f => f.id === fragId);
        const overIdx = sectionFragments.findIndex(f => f.id === targetOverId);

        if (activeIdx !== -1 && overIdx !== -1 && activeIdx !== overIdx) {
          const reorderedFrags = [...sectionFragments];
          const [moved] = reorderedFrags.splice(activeIdx, 1);
          reorderedFrags.splice(overIdx, 0, moved);

          // Flatten ALL fields for reindexing
          let allFrags: FormFragment[] = [];
          sections.forEach(sec => {
            if (sec.id === activeSectionId) {
              allFrags.push(...reorderedFrags);
            } else {
              allFrags.push(...sec.fragments);
            }
          });

          if (activeSectionId === null) {
            allFrags.push(...reorderedFrags);
          } else {
            allFrags.push(...ungroupedFragments);
          }

          try {
            const orderedIds = allFrags.map(f => f.id);
            await api.patch(`/admin/forms/${formId}/fragments/reorder`, { orderedIds });
            success(t('Fields order updated.'));
            await onReload();
          } catch (err: any) {
            error(t('Failed to reorder fields.'));
          }
        }
      }
    }
  };

  const handleMoveFragment = async (frag: FormFragment, direction: 'up' | 'down') => {
    // Collect all fragments
    let allFrags: FormFragment[] = [];
    sections.forEach(sec => {
      allFrags.push(...sec.fragments);
    });
    allFrags.push(...ungroupedFragments);

    const index = allFrags.findIndex(f => f.id === frag.id);
    if (index === -1) return;

    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === allFrags.length - 1) return;

    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    const reordered = [...allFrags];
    const temp = reordered[index];
    reordered[index] = reordered[targetIdx];
    reordered[targetIdx] = temp;

    try {
      const orderedIds = reordered.map(f => f.id);
      await api.patch(`/admin/forms/${formId}/fragments/reorder`, { orderedIds });
      success(t('Reordering saved.'));
      await onReload();
    } catch (err: any) {
      error(t('Failed to reorder fields.'));
    }
  };

  const handleUpdateFragmentSection = async (frag: FormFragment, secId: string | null) => {
    try {
      await api.put(`/admin/forms/${formId}/fragments/${frag.id}`, {
        label: frag.label,
        field_type: frag.field_type,
        is_required: frag.is_required,
        placeholder: frag.placeholder || '',
        mask: frag.mask || '',
        options: frag.options || [],
        selection_mode: frag.selection_mode || 'multiple',
        section_id: secId,
        sort_order: frag.sort_order
      });
      success(t('Field section updated.'));
      await onReload();
    } catch (err: any) {
      error(t('Failed to update field section.'));
    }
  };

  return (
    <div className="flex flex-col gap-5 text-left">
      {/* Modals & Forms */}
      <DeleteConfirmModal
        isOpen={!!deletingSectionId}
        onClose={() => setDeletingSectionId(null)}
        onConfirm={handleDeleteSectionConfirm}
        title={t("Delete Form Section")}
        message={t("Are you sure you want to delete this form section? Any custom fields inside this section will remain intact but become ungrouped (placed under Other Information).")}
        isLoading={isDeletingSection}
      />

      {/* Button to Create Section */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setIsAddingSection(prev => !prev)}
          className="px-4 py-2.5 bg-indigo-50 border border-indigo-100 hover:bg-indigo-100/75 text-indigo-700 text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={15} />
          {t("Add Form Section")}
        </button>
      </div>

      {isAddingSection && (
        <div className="p-4 border border-indigo-100 bg-indigo-50/30 rounded-2xl flex flex-col gap-4">
          <h4 className="text-xs font-bold text-indigo-700 uppercase tracking-wider">{t("Create Named Group Section")}</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">{t("Section Title")}</label>
              <input
                type="text"
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                placeholder={t("e.g. Personal Details, Documents")}
                className="w-full px-3.5 py-2 bg-white border border-slate-200 focus:border-indigo-500 rounded-xl text-xs font-semibold text-slate-800 outline-none transition-all"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">{t("Select Section Icon")}</label>
              <select
                value={newSectionIcon}
                onChange={(e) => setNewSectionIcon(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 cursor-pointer shadow-inner"
              >
                {PRESET_ICONS.map(ico => (
                  <option key={ico.name} value={ico.name}>{ico.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => setIsAddingSection(false)}
              className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold rounded-lg transition-colors cursor-pointer"
            >
              {t("Cancel")}
            </button>
            <button
              type="button"
              onClick={handleCreateSection}
              disabled={savingSection || !newSectionTitle.trim()}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-600/60 text-white text-xs font-bold rounded-lg shadow-sm transition-colors cursor-pointer flex items-center gap-1"
            >
              {savingSection ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
              {t("Create")}
            </button>
          </div>
        </div>
      )}

      {/* DndContext for Drag and Drop */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        
        {/* Sections List */}
        <div className="flex flex-col gap-6">
          <SortableContext items={sections.map(s => s.id)} strategy={verticalListSortingStrategy}>
            {sections.map((section) => {
              const isCollapsed = collapsedSections[section.id];
              const isEditing = editingSectionId === section.id;

              return (
                <SortableSectionContainer 
                  key={section.id} 
                  id={section.id}
                  section={section}
                >
                  <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden text-left">
                    {/* Header bar */}
                    <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-150 flex items-center justify-between gap-3 select-none">
                      <div className="flex items-center gap-2">
                        {/* Drag Handle */}
                        <SectionDragHandle id={section.id} />

                        {section.icon && (
                          <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                            <DynamicIcon name={section.icon} size={15} />
                          </div>
                        )}

                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editSectionTitle}
                              onChange={(e) => setEditSectionTitle(e.target.value)}
                              className="px-2 py-0.5 text-xs font-bold border border-slate-300 rounded focus:border-indigo-500 outline-none"
                            />
                            <select
                              value={editSectionIcon}
                              onChange={(e) => setEditSectionIcon(e.target.value)}
                              className="px-2 py-0.5 text-xs border border-slate-300 rounded focus:border-indigo-500 outline-none"
                            >
                              {PRESET_ICONS.map(ico => (
                                <option key={ico.name} value={ico.name}>{ico.label}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={handleSaveEditSection}
                              disabled={savingEditSection}
                              className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                            >
                              {savingEditSection ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSectionId(null)}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <span className="font-extrabold text-slate-800 text-xs sm:text-sm uppercase tracking-wide">
                            {section.title}
                          </span>
                        )}
                      </div>

                      {/* Header Actions */}
                      <div className="flex items-center gap-1">
                        {!isEditing && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStartEditSection(section)}
                              className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded transition-colors"
                              title={t("Edit Section Name/Icon")}
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingSectionId(section.id)}
                              className="p-1 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                              title={t("Delete Section")}
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setCollapsedSections(prev => ({ ...prev, [section.id]: !prev[section.id] }))}
                          className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded transition-colors ml-1"
                        >
                          {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                        </button>
                      </div>
                    </div>

                    {/* Collapsible Fields Area */}
                    {!isCollapsed && (
                      <div className="p-4 flex flex-col gap-4">
                        {section.fragments.length === 0 ? (
                          <div className="py-6 text-center text-slate-400 text-xs font-semibold border border-dashed rounded-xl select-none">
                            {t("Drag and drop fields here or update below.")}
                          </div>
                        ) : (
                          <div className="flex flex-col gap-4">
                            {section.fragments.map((frag, idx) => {
                              return (
                                <SortableFragmentContainer key={frag.id} id={frag.id}>
                                  <div className="relative group/frag flex items-start gap-2 bg-slate-50 border border-slate-150 rounded-xl p-1.5">
                                    <div className="mt-4 pl-1 flex items-center gap-1 text-slate-400">
                                      <GripVertical size={14} className="cursor-grab active:cursor-grabbing" />
                                    </div>
                                    <div className="flex-1">
                                      <FieldEditorCard
                                        frag={frag}
                                        index={idx}
                                        total={section.fragments.length}
                                        onUpdate={handleUpdateFieldAttributes}
                                        onDelete={handleDeleteField}
                                        onReorder={(dir: 'up' | 'down') => handleMoveFragment(frag, dir)}
                                        fieldTypesList={fieldTypesList}
                                      />
                                      
                                      {/* Quick Move Section Dropdown */}
                                      <div className="mt-2 flex items-center gap-2 pl-4 pb-2">
                                        <span className="text-[10px] font-bold text-slate-400 uppercase">{t("Belongs to Section:")}</span>
                                        <select
                                          value={frag.section_id || ''}
                                          onChange={(e) => handleUpdateFragmentSection(frag, e.target.value || null)}
                                          className="px-2 py-1 bg-white border border-slate-200 rounded text-[10px] font-bold text-slate-600 cursor-pointer focus:border-indigo-500 outline-none"
                                        >
                                          <option value="">{t("Other Information")}</option>
                                          {sections.filter(s => s.id !== section.id).map(s => (
                                            <option key={s.id} value={s.id}>{s.title}</option>
                                          ))}
                                        </select>
                                      </div>
                                    </div>
                                  </div>
                                </SortableFragmentContainer>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </SortableSectionContainer>
              );
            })}
          </SortableContext>
        </div>

        {/* Ungrouped/Other Fields Section */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden text-left mt-4">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-150 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center">
                <FolderOpen size={14} />
              </div>
              <span className="font-extrabold text-slate-700 text-xs sm:text-sm uppercase tracking-wide select-none">
                {t("Other Information (Ungrouped Fields)")}
              </span>
            </div>
            <span className="bg-slate-100 text-slate-600 font-extrabold text-[10px] px-2.5 py-1 rounded-full border border-slate-200">
              {ungroupedFragments.length} {t("Fields")}
            </span>
          </div>

          <div className="p-4 flex flex-col gap-4">
            {ungroupedFragments.length === 0 ? (
              <div className="py-6 text-center text-slate-400 text-xs font-semibold border border-dashed rounded-xl select-none">
                {t("No ungrouped custom fields present.")}
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {ungroupedFragments.map((frag, idx) => {
                  return (
                    <SortableFragmentContainer key={frag.id} id={frag.id}>
                      <div className="relative group/frag flex items-start gap-2 bg-slate-50 border border-slate-150 rounded-xl p-1.5">
                        <div className="mt-4 pl-1 flex items-center gap-1 text-slate-400">
                          <GripVertical size={14} className="cursor-grab active:cursor-grabbing" />
                        </div>
                        <div className="flex-1">
                          <FieldEditorCard
                            frag={frag}
                            index={idx}
                            total={ungroupedFragments.length}
                            onUpdate={handleUpdateFieldAttributes}
                            onDelete={handleDeleteField}
                            onReorder={(dir: 'up' | 'down') => handleMoveFragment(frag, dir)}
                            fieldTypesList={fieldTypesList}
                          />

                          {/* Quick Move Section Dropdown */}
                          <div className="mt-2 flex items-center gap-2 pl-4 pb-2">
                            <span className="text-[10px] font-bold text-slate-400 uppercase">{t("Move to Section:")}</span>
                            <select
                              value={frag.section_id || ''}
                              onChange={(e) => handleUpdateFragmentSection(frag, e.target.value || null)}
                              className="px-2 py-1 bg-white border border-slate-200 rounded text-[10px] font-bold text-slate-600 cursor-pointer focus:border-indigo-500 outline-none"
                            >
                              <option value="">{t("Other Information")}</option>
                              {sections.map(s => (
                                <option key={s.id} value={s.id}>{s.title}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    </SortableFragmentContainer>
                  );
                })}
              </div>
            )}
          </div>
        </div>

      </DndContext>
    </div>
  );
}

// Sub-components for Sortable Items
interface SortableSectionProps {
  key?: any;
  id: string;
  section: FormSection;
  children: React.ReactNode;
}

function SortableSectionContainer({ id, section, children }: SortableSectionProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ 
    id,
    data: {
      type: 'section',
      section
    }
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes}>
      {children}
    </div>
  );
}

function SectionDragHandle({ id }: { id: string }) {
  const { listeners } = useSortable({ id });

  return (
    <div {...listeners} className="p-1 text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing hover:bg-slate-200 rounded shrink-0 mr-1">
      <GripVertical size={15} />
    </div>
  );
}

interface SortableFragmentProps {
  key?: any;
  id: string;
  children: React.ReactNode;
}

function SortableFragmentContainer({ id, children }: SortableFragmentProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ 
    id,
    data: {
      type: 'fragment'
    }
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes}>
      {children}
    </div>
  );
}
