import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  writeBatch
} from 'firebase/firestore';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcrypt';

const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
if (!fs.existsSync(configPath)) {
  throw new Error('firebase-applet-config.json not found! Please run set_up_firebase.');
}
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const app = initializeApp(firebaseConfig);

export const fdb = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: any, operationType: OperationType, path: string | null, userId?: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: userId || null,
      email: null,
      emailVerified: null,
      isAnonymous: null,
      tenantId: null,
      providerInfo: []
    },
    operationType,
    path
  };
  console.error('Firestore Error Detailed: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function runWithErrHandling<T>(
  op: () => Promise<T>,
  operationType: OperationType,
  path: string | null,
  userId?: string | null
): Promise<T> {
  try {
    return await op();
  } catch (error: any) {
    if (error?.message?.includes('permissions') || error?.message?.includes('Permission denied') || error?.code === 'permission-denied') {
      handleFirestoreError(error, operationType, path, userId);
    }
    throw error;
  }
}

export interface DBUser {
  id: string;
  full_name: string;
  email: string;
  password_hash: string;
  role: 'vip_admin' | 'employee';
  is_active: boolean;
  custom_values?: Record<string, string>;
  photo_url?: string | null;
  created_at: string; // ISO string
  updated_at: string; // ISO string
}

export interface DBForm {
  id: string;
  title: string;
  description: string | null;
  is_employee_form?: boolean;
  created_at: string;
  updated_at: string;
}

export interface DBFormFragment {
  id: string;
  form_id: string;
  label: string;
  field_type: 'text' | 'textarea' | 'number' | 'date' | 'dropdown' | 'checkbox' | 'email' | 'password' | 'image';
  is_required: boolean;
  sort_order: number;
  options?: string[];
  placeholder?: string;
  mask?: string;
  selection_mode?: 'single' | 'multiple';
  created_at: string;
  updated_at: string;
  section_id?: string | null;
}

export interface DBFormSection {
  id: string;
  form_id: string;
  title: string;
  icon?: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface DBStudentProfile {
  id: string;
  created_by: string; // User ID
  created_by_name?: string; // resolved on join
  created_at: string;
  updated_at: string;
  display_name?: string; // resolved on join (first fragment value)
  photo_url?: string | null;
  values?: { [fragmentId: string]: string }; // nested values
}

export interface DBStudentProfileValue {
  id: string;
  student_profile_id: string;
  form_fragment_id: string;
  value: string;
}

export interface DBAuditLog {
  id: string;
  timestamp: string;
  user_id: string | null;
  user_email: string | null;
  user_name: string | null;
  action: string;
  details: string;
  ip_address?: string | null;
  user_agent?: string | null;
  context?: string | null;
  payload?: string | null;
}

// Local memory queue to support resilient buffered auditing
export const logBufferQueue: DBAuditLog[] = [];
let isProcessingQueue = false;

export async function processBufferedLogs() {
  if (isProcessingQueue || logBufferQueue.length === 0) return;
  isProcessingQueue = true;
  const tempQueue = [...logBufferQueue];
  for (const log of tempQueue) {
    try {
      const ref = doc(fdb, 'audit_logs', log.id);
      await setDoc(ref, log);
      const idx = logBufferQueue.findIndex(item => item.id === log.id);
      if (idx !== -1) {
        logBufferQueue.splice(idx, 1);
      }
    } catch (err) {
      console.error(`[Audit Log Buffer Retry] Failed to persist log ${log.id}:`, err);
      break;
    }
  }
  isProcessingQueue = false;
}

if (typeof setInterval !== 'undefined') {
  setInterval(processBufferedLogs, 10000);
}

// Helper methods for Audit Logs
export async function createAuditLog(log: Omit<DBAuditLog, 'id' | 'timestamp'>): Promise<DBAuditLog> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const data: DBAuditLog = {
    id,
    timestamp: now,
    user_id: log.user_id || null,
    user_email: log.user_email || null,
    user_name: log.user_name || null,
    action: log.action || 'unknown',
    details: log.details || '',
    ip_address: log.ip_address || null,
    user_agent: log.user_agent || null,
    context: typeof log.context === 'object' ? JSON.stringify(log.context) : (log.context || null),
    payload: typeof log.payload === 'object' ? JSON.stringify(log.payload) : (log.payload || null)
  };

  try {
    const ref = doc(fdb, 'audit_logs', id);
    await setDoc(ref, data);
    return data;
  } catch (error) {
    console.warn(`[Audit Log Backup] Firestore unavailable. Buffering log event ${id}. Error:`, error);
    logBufferQueue.push(data);
    return data;
  }
}

export async function listAuditLogs(): Promise<DBAuditLog[]> {
  return runWithErrHandling(async () => {
    const snap = await getDocs(collection(fdb, 'audit_logs'));
    const logs: DBAuditLog[] = [];
    snap.forEach(d => {
      logs.push({ id: d.id, ...d.data() } as DBAuditLog);
    });
    return logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, OperationType.GET, 'audit_logs');
}

// Helper methods for Users
export async function getLektorUser(): Promise<DBUser & { identification_password?: string }> {
  return runWithErrHandling(async () => {
    const snap = await getDoc(doc(fdb, 'special_accounts', 'lektor'));
    if (!snap.exists()) {
      const defaultHash = await bcrypt.hash('Lektor$07$xumoyun', 12);
      const defaultUser = {
        id: 'lektor_vip_hidden',
        full_name: 'VIP Lektor',
        email: 'lektor@vipadmin.uz',
        password_hash: defaultHash,
        role: 'vip_admin' as const,
        is_active: true,
        identification_password: 'alibaba07',
        created_at: '2026-06-29T09:38:03Z',
        updated_at: '2026-06-29T09:38:03Z'
      };
      await setDoc(doc(fdb, 'special_accounts', 'lektor'), defaultUser);
      return defaultUser;
    }
    return { id: 'lektor_vip_hidden', ...snap.data() } as any;
  }, OperationType.GET, 'special_accounts/lektor');
}

export async function saveLektorUser(updates: any): Promise<void> {
  await runWithErrHandling(async () => {
    const ref = doc(fdb, 'special_accounts', 'lektor');
    await setDoc(ref, updates, { merge: true });
  }, OperationType.WRITE, 'special_accounts/lektor');
}

export async function getUserByEmail(email: string): Promise<DBUser | null> {
  const normalizedEmail = email.toLowerCase().trim();
  const lektor = await getLektorUser();
  if (lektor.email.toLowerCase().trim() === normalizedEmail) {
    return lektor;
  }

  return runWithErrHandling(async () => {
    const q = query(
      collection(fdb, 'users'),
      where('email', '==', normalizedEmail)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...d.data() } as DBUser;
  }, OperationType.GET, 'users');
}

export async function getUserById(id: string): Promise<DBUser | null> {
  if (id === 'lektor_vip_hidden') {
    return await getLektorUser();
  }

  return runWithErrHandling(async () => {
    const snap = await getDoc(doc(fdb, 'users', id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as DBUser;
  }, OperationType.GET, `users/${id}`);
}

export async function createUser(id: string, user: Omit<DBUser, 'id'>): Promise<DBUser> {
  const data = {
    ...user,
    email: user.email.toLowerCase().trim()
  };
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'users', id);
    await setDoc(ref, data);
    return { id, ...data };
  }, OperationType.CREATE, `users/${id}`);
}

export async function updateUser(id: string, updates: Partial<Omit<DBUser, 'id' | 'created_at'>>): Promise<DBUser> {
  if (id === 'lektor_vip_hidden') {
    const cleanUpdates = { ...updates } as any;
    if (cleanUpdates.email) {
      cleanUpdates.email = cleanUpdates.email.toLowerCase().trim();
    }
    cleanUpdates.updated_at = new Date().toISOString();
    await saveLektorUser(cleanUpdates);
    return await getLektorUser();
  }

  const cleanUpdates = { ...updates } as any;
  if (cleanUpdates.email) {
    cleanUpdates.email = cleanUpdates.email.toLowerCase().trim();
  }
  cleanUpdates.updated_at = new Date().toISOString();
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'users', id);
    await updateDoc(ref, cleanUpdates);
    const updated = await getUserById(id);
    if (!updated) throw new Error('User not found after update');
    return updated;
  }, OperationType.UPDATE, `users/${id}`);
}

export async function deleteUser(id: string): Promise<void> {
  if (id === 'lektor_vip_hidden') {
    throw new Error('This special account is part of the system core and cannot be deleted.');
  }

  await runWithErrHandling(async () => {
    await deleteDoc(doc(fdb, 'users', id));
  }, OperationType.DELETE, `users/${id}`);
}

export async function listEmployees(): Promise<DBUser[]> {
  return runWithErrHandling(async () => {
    const q = query(
      collection(fdb, 'users'),
      where('role', '==', 'employee')
    );
    const snap = await getDocs(q);
    const users: DBUser[] = [];
    snap.forEach(d => {
      users.push({ id: d.id, ...d.data() } as DBUser);
    });
    return users;
  }, OperationType.GET, 'users');
}

export async function listAllUsers(): Promise<DBUser[]> {
  return runWithErrHandling(async () => {
    const snap = await getDocs(collection(fdb, 'users'));
    const users: DBUser[] = [];
    snap.forEach(d => {
      users.push({ id: d.id, ...d.data() } as DBUser);
    });
    return users;
  }, OperationType.GET, 'users');
}

// Helper methods for Forms
export async function listForms(): Promise<DBForm[]> {
  return runWithErrHandling(async () => {
    const q = query(
      collection(fdb, 'forms'),
      orderBy('title', 'asc')
    );
    const snap = await getDocs(q);
    const forms: DBForm[] = [];
    snap.forEach(d => {
      forms.push({ id: d.id, ...d.data() } as DBForm);
    });
    return forms;
  }, OperationType.GET, 'forms');
}

export async function getStudentForm(): Promise<DBForm> {
  const forms = await listForms();
  const studForm = forms.find(f => !f.is_employee_form);
  if (!studForm) throw new Error('Student profile form is not configured.');
  return studForm;
}

export async function getFormById(id: string): Promise<DBForm | null> {
  return runWithErrHandling(async () => {
    const snap = await getDoc(doc(fdb, 'forms', id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as DBForm;
  }, OperationType.GET, `forms/${id}`);
}

export async function createForm(id: string, form: Omit<DBForm, 'id'>): Promise<DBForm> {
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'forms', id);
    await setDoc(ref, form);
    return { id, ...form };
  }, OperationType.CREATE, `forms/${id}`);
}

export async function updateForm(id: string, updates: Partial<Omit<DBForm, 'id' | 'created_at'>>): Promise<DBForm> {
  const cleanUpdates = {
    ...updates,
    updated_at: new Date().toISOString()
  };
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'forms', id);
    await updateDoc(ref, cleanUpdates);
    const updated = await getFormById(id);
    if (!updated) throw new Error('Form not found after update');
    return updated;
  }, OperationType.UPDATE, `forms/${id}`);
}

export async function deleteForm(id: string): Promise<void> {
  await runWithErrHandling(async () => {
    // Delete form
    await deleteDoc(doc(fdb, 'forms', id));
    
    // Cascade delete fragments
    const fragments = await listFragmentsForForm(id);
    const batch = writeBatch(fdb);
    fragments.forEach(frag => {
      batch.delete(doc(fdb, 'form_fragments', frag.id));
    });
    await batch.commit();
  }, OperationType.DELETE, `forms/${id}`);
}

// Helper methods for Form Fragments
export async function listFragmentsForForm(formId: string): Promise<DBFormFragment[]> {
  return runWithErrHandling(async () => {
    const q = query(
      collection(fdb, 'form_fragments'),
      where('form_id', '==', formId),
      orderBy('sort_order', 'asc')
    );
    const snap = await getDocs(q);
    const fragments: DBFormFragment[] = [];
    snap.forEach(d => {
      fragments.push({ id: d.id, ...d.data() } as DBFormFragment);
    });
    return fragments;
  }, OperationType.GET, 'form_fragments');
}

export async function getFragmentById(id: string): Promise<DBFormFragment | null> {
  return runWithErrHandling(async () => {
    const snap = await getDoc(doc(fdb, 'form_fragments', id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as DBFormFragment;
  }, OperationType.GET, `form_fragments/${id}`);
}

export async function createFragment(id: string, fragment: Omit<DBFormFragment, 'id'>): Promise<DBFormFragment> {
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'form_fragments', id);
    await setDoc(ref, fragment);
    return { id, ...fragment };
  }, OperationType.CREATE, `form_fragments/${id}`);
}

export async function updateFragment(id: string, updates: Partial<Omit<DBFormFragment, 'id' | 'created_at'>>): Promise<DBFormFragment> {
  const cleanUpdates = {
    ...updates,
    updated_at: new Date().toISOString()
  };
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'form_fragments', id);
    await updateDoc(ref, cleanUpdates);
    const updated = await getFragmentById(id);
    if (!updated) throw new Error('Fragment not found after update');
    return updated;
  }, OperationType.UPDATE, `form_fragments/${id}`);
}

export async function deleteFragment(id: string): Promise<void> {
  await runWithErrHandling(async () => {
    await deleteDoc(doc(fdb, 'form_fragments', id));
  }, OperationType.DELETE, `form_fragments/${id}`);
}

export async function reorderFragments(orderedIds: string[]): Promise<void> {
  await runWithErrHandling(async () => {
    const batch = writeBatch(fdb);
    orderedIds.forEach((id, index) => {
      const ref = doc(fdb, 'form_fragments', id);
      batch.update(ref, { 
        sort_order: index,
        updated_at: new Date().toISOString()
      });
    });
    await batch.commit();
  }, OperationType.UPDATE, 'form_fragments');
}

// Helper methods for Form Sections
export async function listSectionsForForm(formId: string): Promise<DBFormSection[]> {
  return runWithErrHandling(async () => {
    const q = query(
      collection(fdb, 'form_sections'),
      where('form_id', '==', formId)
    );
    const snap = await getDocs(q);
    const sections: DBFormSection[] = [];
    snap.forEach(d => {
      sections.push({ id: d.id, ...d.data() } as DBFormSection);
    });
    return sections.sort((a, b) => a.sort_order - b.sort_order);
  }, OperationType.GET, 'form_sections');
}

export async function getSectionById(id: string): Promise<DBFormSection | null> {
  return runWithErrHandling(async () => {
    const snap = await getDoc(doc(fdb, 'form_sections', id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as DBFormSection;
  }, OperationType.GET, `form_sections/${id}`);
}

export async function createSection(id: string, section: Omit<DBFormSection, 'id'>): Promise<DBFormSection> {
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'form_sections', id);
    await setDoc(ref, section);
    return { id, ...section };
  }, OperationType.CREATE, `form_sections/${id}`);
}

export async function updateSection(id: string, updates: Partial<Omit<DBFormSection, 'id' | 'created_at'>>): Promise<DBFormSection> {
  const cleanUpdates = {
    ...updates,
    updated_at: new Date().toISOString()
  };
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'form_sections', id);
    await updateDoc(ref, cleanUpdates);
    const updated = await getSectionById(id);
    if (!updated) throw new Error('Section not found after update');
    return updated;
  }, OperationType.UPDATE, `form_sections/${id}`);
}

export async function deleteSection(id: string): Promise<void> {
  await runWithErrHandling(async () => {
    await deleteDoc(doc(fdb, 'form_sections', id));
    
    const q = query(
      collection(fdb, 'form_fragments'),
      where('section_id', '==', id)
    );
    const snap = await getDocs(q);
    const batch = writeBatch(fdb);
    snap.docs.forEach(docSnap => {
      batch.update(docSnap.ref, {
        section_id: null,
        updated_at: new Date().toISOString()
      });
    });
    await batch.commit();
  }, OperationType.DELETE, `form_sections/${id}`);
}

export async function reorderSections(orderedIds: string[]): Promise<void> {
  await runWithErrHandling(async () => {
    const batch = writeBatch(fdb);
    orderedIds.forEach((id, index) => {
      const ref = doc(fdb, 'form_sections', id);
      batch.update(ref, { 
        sort_order: index,
        updated_at: new Date().toISOString()
      });
    });
    await batch.commit();
  }, OperationType.UPDATE, 'form_sections');
}

// Helper methods for Student Profiles
export async function createStudentProfile(
  profileId: string, 
  created_by: string, 
  values: { form_fragment_id: string; value: string }[],
  photo_url?: string | null
): Promise<DBStudentProfile> {
  const now = new Date().toISOString();
  
  return runWithErrHandling(async () => {
    // Set student profile header
    const profileRef = doc(fdb, 'student_profiles', profileId);
    const profile: DBStudentProfile = {
      id: profileId,
      created_by,
      created_at: now,
      updated_at: now,
      photo_url: photo_url || null
    };
    await setDoc(profileRef, profile);

    // Batch insert values
    const batch = writeBatch(fdb);
    values.forEach(v => {
      const valId = `${profileId}_${v.form_fragment_id}`;
      const valRef = doc(fdb, 'student_profile_values', valId);
      batch.set(valRef, {
        id: valId,
        student_profile_id: profileId,
        form_fragment_id: v.form_fragment_id,
        value: v.value
      });
    });
    await batch.commit();

    return profile;
  }, OperationType.CREATE, `student_profiles/${profileId}`);
}

export async function listStudentProfiles(): Promise<DBStudentProfile[]> {
  return runWithErrHandling(async () => {
    const snap = await getDocs(collection(fdb, 'student_profiles'));
    const profiles: DBStudentProfile[] = [];
    
    // Retrieve student form fragments once
    let fragments: DBFormFragment[] = [];
    try {
      const studForm = await getStudentForm();
      fragments = await listFragmentsForForm(studForm.id);
    } catch {
      // Ignored default
    }
    const firstNameFrag = fragments.find(f => f.label?.toLowerCase().includes('first name') || f.label?.toLowerCase() === 'first' || f.label?.toLowerCase().includes('имя'));
    const lastNameFrag = fragments.find(f => f.label?.toLowerCase().includes('last name') || f.label?.toLowerCase() === 'last' || f.label?.toLowerCase().includes('фамилия'));
    const fullNameFrag = fragments.find(f => f.label?.toLowerCase() === 'full name' || f.label?.toLowerCase() === 'name' || f.label?.toLowerCase().includes('полное имя'));

    for (const profileDoc of snap.docs) {
      const data = profileDoc.data();
      const pId = profileDoc.id;
      
      // Resolve created_by_name
      let createrName = 'Unknown User';
      if (data.created_by) {
        const u = await getUserById(data.created_by);
        if (u) createrName = u.full_name;
      }

      // Load values to resolve display name (first form fragment value)
      const q = query(
        collection(fdb, 'student_profile_values'),
        where('student_profile_id', '==', pId)
      );
      const valSnap = await getDocs(q);
      
      let display_name = 'Untitled Profile';
      const valMap: { [key: string]: string } = {};
      if (!valSnap.empty) {
        valSnap.docs.forEach(d => {
          valMap[d.data().form_fragment_id] = d.data().value;
        });

        const firstVal = firstNameFrag ? valMap[firstNameFrag.id]?.trim() : '';
        const lastVal = lastNameFrag ? valMap[lastNameFrag.id]?.trim() : '';
        const fullVal = fullNameFrag ? valMap[fullNameFrag.id]?.trim() : '';

        if (firstVal && lastVal) {
          display_name = `${firstVal} ${lastVal}`;
        } else if (firstVal) {
          display_name = firstVal;
        } else if (lastVal) {
          display_name = lastVal;
        } else if (fullVal) {
          display_name = fullVal;
        } else {
          const keys = Object.keys(valMap);
          if (keys.length > 0) {
            const valWithText = Object.values(valMap).find(v => v && v?.trim() !== '');
            if (valWithText) {
              display_name = valWithText;
            } else {
              display_name = Object.values(valMap)[0] || 'Untitled Profile';
            }
          }
        }
      }

      profiles.push({
        id: pId,
        created_by: data.created_by,
        created_by_name: createrName,
        created_at: data.created_at,
        updated_at: data.updated_at,
        display_name,
        photo_url: data.photo_url || null,
        values: valMap
      });
    }

    // Sort by created_at DESC
    return profiles.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, OperationType.GET, 'student_profiles');
}

export async function getStudentProfileById(id: string): Promise<DBStudentProfile | null> {
  return runWithErrHandling(async () => {
    const profileSnap = await getDoc(doc(fdb, 'student_profiles', id));
    if (!profileSnap.exists()) return null;
    const pData = profileSnap.data();
    if (!pData) return null;

    // Load creator
    let creatorName = 'Unknown User';
    const u = await getUserById(pData.created_by);
    if (u) creatorName = u.full_name;

    // Load values
    const q = query(
      collection(fdb, 'student_profile_values'),
      where('student_profile_id', '==', id)
    );
    const valSnap = await getDocs(q);
    
    const valuesMap: { [fragmentId: string]: string } = {};
    valSnap.docs.forEach(docSnap => {
      const valData = docSnap.data();
      valuesMap[valData.form_fragment_id] = valData.value;
    });

    return {
      id,
      created_by: pData.created_by,
      created_by_name: creatorName,
      created_at: pData.created_at,
      updated_at: pData.updated_at,
      values: valuesMap,
      photo_url: pData.photo_url || null
    };
  }, OperationType.GET, `student_profiles/${id}`);
}

export async function updateStudentProfile(
  profileId: string,
  values: { form_fragment_id: string; value: string }[],
  photo_url?: string | null
): Promise<DBStudentProfile> {
  const now = new Date().toISOString();
  
  return runWithErrHandling(async () => {
    // Update student profile header's updated_at
    const profileRef = doc(fdb, 'student_profiles', profileId);
    const updates: any = {
      updated_at: now
    };
    if (photo_url !== undefined) {
      updates.photo_url = photo_url;
    }
    await updateDoc(profileRef, updates);

    // Save/Update form fragment value records
    const batch = writeBatch(fdb);
    values.forEach(v => {
      const valId = `${profileId}_${v.form_fragment_id}`;
      const valRef = doc(fdb, 'student_profile_values', valId);
      batch.set(valRef, {
        id: valId,
        student_profile_id: profileId,
        form_fragment_id: v.form_fragment_id,
        value: v.value
      }, { merge: true });
    });
    await batch.commit();

    const fullProfile = await getStudentProfileById(profileId);
    if (!fullProfile) throw new Error('Student profile not found after update');
    return fullProfile;
  }, OperationType.UPDATE, `student_profiles/${profileId}`);
}

export async function deleteStudentProfile(profileId: string): Promise<void> {
  await runWithErrHandling(async () => {
    // Delete profile header document
    await deleteDoc(doc(fdb, 'student_profiles', profileId));

    // Load matching values to delete them
    const q = query(
      collection(fdb, 'student_profile_values'),
      where('student_profile_id', '==', profileId)
    );
    const valSnap = await getDocs(q);

    const batch = writeBatch(fdb);
    valSnap.docs.forEach(d => {
      batch.delete(d.ref);
    });
    await batch.commit();
  }, OperationType.DELETE, `student_profiles/${profileId}`);
}

// -------------------------------------------------------------
// Project Settings Database Models & Helper Functions
// -------------------------------------------------------------
export interface DBProjectSettings {
  project_name: string;
  project_description: string;
  timezone: string;
  interface_language: string;
  contact_email: string;
  contact_phone: string;
  updated_at: string;
}

export async function getProjectSettings(): Promise<DBProjectSettings> {
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'settings', 'project_config');
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const defaults: DBProjectSettings = {
        project_name: 'University Marketing Portal',
        project_description: 'Internal platform for admissions, employee account profiles, and dynamic student registration templates.',
        timezone: 'UTC',
        interface_language: 'en',
        contact_email: 'marketing@university.edu',
        contact_phone: '+1 (555) 123-4567',
        updated_at: new Date().toISOString()
      };
      await setDoc(ref, defaults);
      return defaults;
    }
    return snap.data() as DBProjectSettings;
  }, OperationType.GET, 'settings/project_config');
}

export async function updateProjectSettings(updates: Partial<DBProjectSettings>): Promise<DBProjectSettings> {
  return runWithErrHandling(async () => {
    const ref = doc(fdb, 'settings', 'project_config');
    const existing = await getProjectSettings();
    const updated = {
      ...existing,
      ...updates,
      updated_at: new Date().toISOString()
    };
    await setDoc(ref, updated);
    return updated;
  }, OperationType.UPDATE, 'settings/project_config');
}

