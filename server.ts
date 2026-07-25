import express from 'express';
import path from 'path';
import fs from 'fs';
import dns from 'dns';
import crypto from 'crypto';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import helmet from 'helmet';
import morgan from 'morgan';
import { createServer as createViteServer } from 'vite';
import ExcelJS from 'exceljs';
import { doc, setDoc, getDoc } from 'firebase/firestore';

import {
  getUserByEmail,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  listEmployees,
  listForms,
  getFormById,
  createForm,
  updateForm,
  deleteForm,
  listFragmentsForForm,
  getFragmentById,
  createFragment,
  updateFragment,
  deleteFragment,
  createStudentProfile,
  listStudentProfiles,
  getStudentProfileById,
  updateStudentProfile,
  deleteStudentProfile,
  reorderFragments,
  createAuditLog,
  listAuditLogs,
  listAllUsers,
  fdb,
  DBUser,
  DBForm,
  DBFormFragment,
  DBFormSection,
  getProjectSettings,
  updateProjectSettings,
  DBProjectSettings,
  getStudentForm,
  listSectionsForForm,
  getSectionById,
  createSection,
  updateSection,
  deleteSection,
  reorderSections,
  getLektorUser
} from './server/db.js';

import { validateStudentProfileRow, INCLUDED_FIELD_TYPES, EXCLUDED_FIELD_TYPES } from './src/utils/studentValidation.js';

import {
  hashPassword,
  comparePassword,
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  authenticateToken,
  requireRole
} from './server/auth.js';


const app = express();
app.disable('x-powered-by');

// Security & Production headers
app.use(helmet({
  contentSecurityPolicy: false, // Disabling for local preview environment unless specifically tuned
  crossOriginEmbedderPolicy: false
}));

// Production Logging
const isProd = process.env.NODE_ENV === 'production';
app.use(morgan(isProd ? 'combined' : 'dev'));

const PORT = 3000;

// Logging helpers
async function logActionDirect(
  userId: string | null,
  email: string | null,
  name: string | null,
  action: string,
  details: string,
  req?: any,
  payload?: any
) {
  try {
    const ip = req ? (req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1') : '127.0.0.1';
    const ua = req ? (req.headers['user-agent'] || 'Unknown Agent') : 'System/Background';
    const context = req ? JSON.stringify({
      method: req.method,
      url: req.originalUrl || req.url,
      path: req.path
    }) : JSON.stringify({ trigger: 'Direct Invocation' });

    await createAuditLog({
      user_id: userId,
      user_email: email,
      user_name: name,
      action,
      details,
      ip_address: ip,
      user_agent: ua,
      context,
      payload: payload ? (typeof payload === 'object' ? JSON.stringify(payload) : String(payload)) : null
    });
  } catch (error) {
    console.error('Audit logging direct fail:', error);
  }
}

async function logSystemAction(req: any, action: string, details: string, payload?: any) {
  try {
    const userPayload = req.user;
    let userId = null;
    let userEmail = null;
    let userName = null;
    if (userPayload) {
      userId = userPayload.userId;
      const dbUser = await getUserById(userId);
      if (dbUser) {
        userEmail = dbUser.email;
        userName = dbUser.full_name;
      }
    }
    const ip = req ? (req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1') : '127.0.0.1';
    const ua = req ? (req.headers['user-agent'] || 'Unknown Agent') : 'System/Background';
    const context = req ? JSON.stringify({
      method: req.method,
      url: req.originalUrl || req.url,
      path: req.path
    }) : JSON.stringify({ trigger: 'System Path' });

    await createAuditLog({
      user_id: userId,
      user_email: userEmail,
      user_name: userName,
      action,
      details,
      ip_address: ip,
      user_agent: ua,
      context,
      payload: payload ? (typeof payload === 'object' ? JSON.stringify(payload) : String(payload)) : null
    });
  } catch (error) {
    console.error('Audit logging system fail:', error);
  }
}

// Setup Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));
app.use(cookieParser());

// Helper for deleting old photos (supports local fallback, base64 is ignored)
async function deleteLocalFile(fileUrl: string | undefined | null) {
  if (!fileUrl) return;

  // 1. If it's a base64 data URI, nothing to delete on disk/storage
  if (fileUrl.startsWith('data:')) {
    return;
  }

  // 2. Fallback to local files for legacy records
  if (fileUrl.startsWith('/uploads/')) {
    const fileName = fileUrl.replace('/uploads/', '');
    // Prevent directory-traversal attacks
    if (fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) return;
    const filePath = path.join(process.cwd(), 'uploads', fileName);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
        console.log(`Deleted old file: ${filePath}`);
      } catch (e) {
        console.error(`Failed to delete file ${filePath}:`, e);
      }
    }
  }
}

// Connection-loss and client abort audit middleware
app.use((req, res, next) => {
  req.on('close', () => {
    if (!res.writableEnded) {
      const userPayload = (req as any).user;
      const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
      const ua = req.headers['user-agent'] || 'Unknown Agent';
      const context = JSON.stringify({
        method: req.method,
        url: req.originalUrl || req.url,
        status: 'Connection Aborted/Lost before response completed'
      });
      
      const userId = userPayload ? userPayload.userId : null;
      
      createAuditLog({
        user_id: userId,
        user_email: null,
        user_name: null,
        action: 'network.client_disconnected',
        details: `Client disconnected unexpectedly or aborted the connection during ${req.method} ${req.originalUrl || req.url}.`,
        ip_address: String(ip),
        user_agent: ua,
        context
      }).catch(() => {});
    }
  });
  next();
});

const activeRefreshTokens = new Set<string>();

async function seedAdminUser() {
  try {
    const adminEmail = 'admin@university.edu';
    const existing = await getUserByEmail(adminEmail);
    if (!existing) {
      const hashed = await hashPassword('Admin@12345');
      const adminId = crypto.randomUUID();
      await createUser(adminId, {
        full_name: 'System Administrator',
        email: adminEmail,
        password_hash: hashed,
        role: 'vip_admin',
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      console.log('Successfully seeded default VIP Admin account.');
    } else {
      console.log('Seeded VIP Admin account already exists.');
    }

    // Seed core templates: Employee Profile Form & Student Profile Form
    const forms = await listForms();
    
    // 1. Employee Form
    let empForm = forms.find(f => f.is_employee_form);
    if (!empForm) {
      empForm = await createForm('employee_custom_fields_form', {
        title: 'staff form',
        description: 'Configurable custom fields for administrative employee registration and details.',
        is_employee_form: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      console.log('Successfully seeded default staff form.');
    } else if (empForm.title !== 'staff form') {
      await updateForm(empForm.id, { title: 'staff form' });
      empForm.title = 'staff form';
      console.log('Successfully updated existing Employee form title to: staff form.');
    }

    // 2. Student Form
    let studForm = forms.find(f => !f.is_employee_form);
    if (!studForm) {
      studForm = await createForm('student_custom_fields_form', {
        title: 'Student Profile Form',
        description: 'Configurable custom fields for student registration, profiles, and prospects.',
        is_employee_form: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      console.log('Successfully seeded default Student Profile Form.');
    }

    const studFormId = studForm ? studForm.id : 'student_custom_fields_form';
    const studFragments = await listFragmentsForForm(studFormId);
    
    if (studFragments.length < 13) {
      console.log('Migrating student form fragments with comprehensive field set...');
      // Clear existing student form fragments
      for (const frag of studFragments) {
        await deleteFragment(frag.id);
      }

      // Seed core required student fields
      await createFragment('student_photo_url', {
        form_id: studFormId,
        label: 'Profile Photo',
        field_type: 'image',
        placeholder: 'Upload student photo',
        is_required: true,
        sort_order: 10,
        options: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_full_name', {
        form_id: studFormId,
        label: 'Full Name',
        field_type: 'text',
        placeholder: 'John Doe',
        is_required: true,
        sort_order: 20,
        options: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_passport_number', {
        form_id: studFormId,
        label: 'Passport number',
        field_type: 'text',
        placeholder: 'AB1234567',
        is_required: true,
        sort_order: 30,
        options: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_course_start_date', {
        form_id: studFormId,
        label: 'Course Start Date',
        field_type: 'date',
        placeholder: 'Select a date',
        is_required: false,
        sort_order: 40,
        options: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_birth_date', {
        form_id: studFormId,
        label: 'Date of Birth',
        field_type: 'date',
        placeholder: 'Select a date',
        is_required: false,
        sort_order: 50,
        options: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_gender', {
        form_id: studFormId,
        label: 'Gender',
        field_type: 'dropdown',
        placeholder: 'Select gender',
        is_required: false,
        sort_order: 60,
        options: ['Male', 'Female', 'Other'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_religion', {
        form_id: studFormId,
        label: 'Religion',
        field_type: 'dropdown',
        placeholder: 'Select religion',
        is_required: false,
        sort_order: 70,
        options: ['Christianity', 'Islam', 'Buddhism', 'Hinduism', 'Judaism', 'Other', 'None'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_nationality', {
        form_id: studFormId,
        label: 'Nationality',
        field_type: 'text',
        placeholder: 'e.g. American, French, etc.',
        is_required: false,
        sort_order: 80,
        options: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_phone', {
        form_id: studFormId,
        label: 'Phone Number',
        field_type: 'text',
        placeholder: '+1 (555) 123-4567',
        is_required: false,
        sort_order: 90,
        options: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_academic_group', {
        form_id: studFormId,
        label: 'Academic Group (Учебная группа)',
        field_type: 'text',
        placeholder: 'e.g. CS-101, BA-202',
        is_required: false,
        sort_order: 100,
        options: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_course', {
        form_id: studFormId,
        label: 'Course (Курс)',
        field_type: 'dropdown',
        placeholder: 'Select course',
        is_required: false,
        sort_order: 110,
        options: ['1', '2', '3', '4', '5'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_faculty', {
        form_id: studFormId,
        label: 'Faculty (Факультет)',
        field_type: 'text',
        placeholder: 'e.g. Computer Science, Economics',
        is_required: false,
        sort_order: 120,
        options: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await createFragment('student_status', {
        form_id: studFormId,
        label: 'Study Status (Статус обучения)',
        field_type: 'dropdown',
        placeholder: 'Select status',
        is_required: false,
        sort_order: 130,
        options: ['Active', 'On Leave', 'Graduated', 'Expelled'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      console.log('Successfully updated Student Profile Form to have core and comprehensive query fields.');
    }
  } catch (error) {
    console.error('Failed on startup seeding:', error);
  }
}

// Health check endpoint for diagnostic purposes
app.get('/api/health-db', async (req, res) => {
  try {
    const adminEmail = 'admin@university.edu';
    const existing = await getUserByEmail(adminEmail);
    res.json({
      success: true,
      status: 'connected',
      adminUserExists: !!existing,
      databaseId: fdb ? (fdb as any).databaseId || '(default)' : 'not_initialized'
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      status: 'error',
      message: error.message || String(error),
      stack: error.stack
    });
  }
});

// Authentication endpoints

app.post('/api/v1/auth/login', async (req, res) => {
  const { email, password, identification_password } = req.body;

  // Validate inputs
  if (!email || !password || email.trim() === '' || password.trim() === '') {
    return res.status(400).json({ success: false, message: 'Email and password are required' });
  }

  try {
    const user = await getUserByEmail(email);
    if (!user) {
      await logActionDirect(null, email, null, 'auth.failed_sign_in_no_user', `Failed sign-in attempt: email "${email}" does not exist in the system.`, req, { email });
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    if (!user.is_active) {
      await logActionDirect(user.id, user.email, user.full_name, 'auth.failed_sign_in_deactivated', `Failed sign-in attempt: account is currently deactivated for "${user.email}".`, req, { email: user.email });
      return res.status(403).json({ success: false, message: 'Your account has been deactivated.' });
    }

    // Verify password match
    const isMatch = await comparePassword(password, user.password_hash);
    if (!isMatch) {
      await logActionDirect(user.id, user.email, user.full_name, 'auth.failed_sign_in_bad_password', `Failed sign-in attempt: wrong password entered for "${user.email}".`, req, { email: user.email });
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    // Dual-password verification if this is the hidden VIP Lektor user
    if (user.id === 'lektor_vip_hidden') {
      const lektorRecord = await getLektorUser();
      const expectedIdPwd = lektorRecord.identification_password || 'alibaba07';
      
      if (!identification_password) {
        return res.status(200).json({
          success: true,
          data: {
            require_identification: true
          }
        });
      }

      if (identification_password !== expectedIdPwd) {
        await logActionDirect(user.id, user.email, user.full_name, 'auth.failed_identification_password', `Failed sign-in attempt: wrong identification password entered for "${user.email}".`, req, { email: user.email });
        return res.status(401).json({ success: false, message: 'Invalid identification password' });
      }
    }

    // Generate tokens
    const accessToken = generateAccessToken({ userId: user.id, role: user.role });
    const refreshToken = generateRefreshToken({ userId: user.id });

    // Store in-memory
    activeRefreshTokens.add(refreshToken);

    // Set HttpOnly cookie
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });

    await logActionDirect(user.id, user.email, user.full_name, 'auth.login', `User ${user.email} logged in successfully.`, req, { userId: user.id, role: user.role });

    res.status(200).json({
      success: true,
      data: {
        accessToken,
        user: {
          id: user.id,
          full_name: user.full_name,
          email: user.email,
          role: user.role
        }
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Internal Server Error' });
  }
});

app.post('/api/v1/auth/refresh', (req, res) => {
  const refreshToken = req.cookies.refreshToken;

  if (!refreshToken || !activeRefreshTokens.has(refreshToken)) {
    return res.status(401).json({ success: false, message: 'Refresh token invalid or missing' });
  }

  const decoded = verifyRefreshToken(refreshToken);
  if (!decoded) {
    activeRefreshTokens.delete(refreshToken);
    res.clearCookie('refreshToken');
    return res.status(401).json({ success: false, message: 'Refresh token expired' });
  }

  // Look up user role to match the payload
  getUserById(decoded.userId).then(user => {
    if (!user || !user.is_active) {
      activeRefreshTokens.delete(refreshToken);
      res.clearCookie('refreshToken');
      return res.status(401).json({ success: false, message: 'User unauthorized' });
    }

    const accessToken = generateAccessToken({ userId: user.id, role: user.role });
    res.status(200).json({
      success: true,
      data: { accessToken }
    });
  }).catch(() => {
    res.status(500).json({ success: false, message: 'Token refresh failed' });
  });
});

app.post('/api/v1/auth/logout', async (req, res) => {
  let userToLog: any = null;
  let reason = 'Explicit Sign-Out';

  // 1. Try resolving user from cookies (refreshToken)
  const refreshToken = req.cookies?.refreshToken;
  if (refreshToken) {
    activeRefreshTokens.delete(refreshToken);
    try {
      const decoded = verifyRefreshToken(refreshToken);
      if (decoded) {
        userToLog = await getUserById(decoded.userId);
      }
    } catch (e) {
      // ignore
    }
  }

  // 2. Try resolving user from Authorization Header (accessToken) as backup
  const authHeader = req.headers['authorization'];
  const bearerToken = authHeader && authHeader.split(' ')[1];
  if (!userToLog && bearerToken) {
    try {
      const decodedAny: any = jwt.decode(bearerToken);
      if (decodedAny && decodedAny.userId) {
        userToLog = await getUserById(decodedAny.userId);
        reason = 'Explicit Sign-Out (via Access Token)';
      }
    } catch (e) {
      // ignore
    }
  }

  if (userToLog) {
    await logActionDirect(
      userToLog.id,
      userToLog.email,
      userToLog.full_name,
      'auth.logout',
      `User ${userToLog.email} logged out successfully.`,
      req,
      { userId: userToLog.id, reason }
    );
  } else {
    await logActionDirect(
      null,
      null,
      null,
      'auth.logout_stateless',
      'Session terminated successfully.',
      req,
      { reason: 'Stateless Session Termination' }
    );
  }

  res.clearCookie('refreshToken');
  res.status(200).json({ success: true, data: { message: 'Logged out successfully' } });
});

app.get('/api/v1/auth/me', authenticateToken, async (req, res) => {
  const userPayload = (req as any).user;
  try {
    const user = await getUserById(userPayload.userId);
    if (!user || !user.is_active) {
      return res.status(401).json({ success: false, message: 'User deactivated or not found' });
    }
    res.status(200).json({
      success: true,
      data: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        is_active: user.is_active,
        ...(user.id === 'lektor_vip_hidden' ? { identification_password: (user as any).identification_password } : {})
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/v1/auth/profile', authenticateToken, async (req, res) => {
  const { email, password, full_name } = req.body;
  const currentUserId = (req as any).user.userId;

  try {
    const user = await getUserById(currentUserId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (email && email.toLowerCase().trim() !== user.email) {
      const dupe = await getUserByEmail(email);
      if (dupe && dupe.id !== currentUserId) {
        return res.status(409).json({ success: false, message: 'This email is already in use.' });
      }
    }

    const updates: Partial<DBUser> = {};
    if (full_name !== undefined && full_name.trim() !== '') updates.full_name = full_name;
    if (email !== undefined && email.trim() !== '') updates.email = email;
    if (password && password.trim() !== '') {
      if (password.length < 8) {
        return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
      }
      updates.password_hash = await hashPassword(password);
    }

    const updated = await updateUser(currentUserId, updates);
    
    await logActionDirect(updated.id, updated.email, updated.full_name, 'user.update_profile', `User ${updated.email} updated their profile info.`);

    const { password_hash, ...scrubbed } = updated;
    res.status(200).json({ success: true, data: scrubbed });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Employee self-profile management

app.get('/api/v1/employee/profile', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  const currentUserId = (req as any).user.userId;
  try {
    const user = await getUserById(currentUserId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User profile not found' });
    }
    const { password_hash, ...scrubbed } = user;
    res.status(200).json({ success: true, data: scrubbed });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/v1/employee/profile', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  const currentUserId = (req as any).user.userId;
  const { full_name, email, password, photo_url, custom_values } = req.body;

  try {
    const user = await getUserById(currentUserId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User profile not found' });
    }

    const updates: Partial<DBUser> = {};

    // Validate and update email
    if (email && email.toLowerCase().trim() !== user.email) {
      const dupe = await getUserByEmail(email);
      if (dupe && dupe.id !== currentUserId) {
        return res.status(409).json({ success: false, message: 'This email is already in use.' });
      }
      updates.email = email.toLowerCase().trim();
    }

    // Validate and update full name
    if (full_name !== undefined) {
      if (full_name.trim() === '') {
        return res.status(400).json({ success: false, message: 'Full name cannot be empty.' });
      }
      updates.full_name = full_name.trim();
    }

    // Validate and update password
    if (password && password.trim() !== '') {
      if (password.length < 8) {
        return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
      }
      updates.password_hash = await hashPassword(password);
    }

    // Update image photo url
    if (photo_url !== undefined) {
      updates.photo_url = photo_url || null;
    }

    // Update dynamic custom values
    if (custom_values !== undefined) {
      updates.custom_values = {
        ...(user.custom_values || {}),
        ...custom_values
      };
    }

    const updated = await updateUser(currentUserId, updates);

    // Logging action
    await logSystemAction(req, 'employee.profile_update', `Employee updated their own profile: ${updated.email} (${updated.full_name})`);

    const { password_hash, ...scrubbed } = updated;
    res.status(200).json({ success: true, message: 'Profile updated successfully', data: scrubbed });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/v1/employee/form-template', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  try {
    const list = await listForms();
    let empForm = list.find(f => f.is_employee_form);
    if (!empForm) {
      const id = 'employee_custom_fields_form';
      empForm = await createForm(id, {
        title: 'staff form',
        description: 'Configurable custom fields for administrative employee registration and details.',
        is_employee_form: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
    }
    const fragments = await listFragmentsForForm(empForm.id);
    res.status(200).json({
      success: true,
      data: {
        ...empForm,
        fragments
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Employee account management (admin only)

app.get('/api/v1/admin/employees', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    let list = await listEmployees();
    const { search, status } = req.query;

    if (search) {
      const q = (search as string).toLowerCase().trim();
      list = list.filter(u => u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
    }

    if (status) {
      const isActiveFilter = status === 'active';
      list = list.filter(u => u.is_active === isActiveFilter);
    }

    res.status(200).json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/v1/admin/employees', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { full_name, email, password, is_active, custom_values, photo_url } = req.body;

  if (!full_name || !email || !password) {
    return res.status(400).json({ success: false, message: 'Full name, email and password are required' });
  }

  if (password.length < 8) {
    return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
  }

  try {
    const existing = await getUserByEmail(email);
    if (existing) {
      return res.status(409).json({ success: false, message: 'This email is already in use.' });
    }

    const hashed = await hashPassword(password);
    const userId = crypto.randomUUID();
    const newUser = await createUser(userId, {
      full_name,
      email,
      password_hash: hashed,
      role: 'employee',
      is_active: typeof is_active === 'boolean' ? is_active : true,
      custom_values: custom_values || {},
      photo_url: photo_url || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    await logSystemAction(req, 'employee.create', `Created employee account: ${email} (${full_name})`);

    const { password_hash, ...scrubbed } = newUser;
    res.status(201).json({ success: true, data: scrubbed });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/v1/admin/employees/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const user = await getUserById(req.params.id);
    if (!user || user.role !== 'employee') {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }
    const { password_hash, ...scrubbed } = user;
    res.status(200).json({ success: true, data: scrubbed });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/v1/admin/employees/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { full_name, email, is_active, password, custom_values, photo_url } = req.body;
  const currentUserId = (req as any).user.userId;

  try {
    const user = await getUserById(req.params.id);
    if (!user || user.role !== 'employee') {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    if (email && email.toLowerCase().trim() !== user.email) {
      const dupe = await getUserByEmail(email);
      if (dupe && dupe.id !== req.params.id) {
        return res.status(409).json({ success: false, message: 'This email is already in use.' });
      }
    }

    const updates: Partial<DBUser> = {};
    if (full_name !== undefined) updates.full_name = full_name;
    if (email !== undefined) updates.email = email;
    if (custom_values !== undefined) updates.custom_values = custom_values;
    if (photo_url !== undefined) {
      if (user.photo_url && user.photo_url !== photo_url) {
        await deleteLocalFile(user.photo_url);
      }
      updates.photo_url = photo_url;
    }
    if (is_active !== undefined) {
      // Prevent VIP admins from deactivating themselves
      if (req.params.id === currentUserId) {
        return res.status(400).json({ success: false, message: 'Cannot deactivate your own account.' });
      }
      updates.is_active = is_active;
    }
    if (password && password.trim() !== '') {
      if (password.length < 8) {
        return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
      }
      updates.password_hash = await hashPassword(password);
    }

    const updated = await updateUser(req.params.id, updates);
    
    await logSystemAction(req, 'employee.update', `Updated employee account: ${updated.email} (${updated.full_name})`);

    const { password_hash, ...scrubbed } = updated;
    res.status(200).json({ success: true, data: scrubbed });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/v1/admin/employees/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const user = await getUserById(req.params.id);
    if (!user || user.role !== 'employee') {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    if (user.photo_url) {
      await deleteLocalFile(user.photo_url);
    }

    await deleteUser(req.params.id);

    await logSystemAction(req, 'employee.delete', `Deleted employee account: ${user.email} (${user.full_name})`);

    res.status(200).json({ success: true, data: { message: 'Employee deleted.' } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Form template management (admin only)

app.get('/api/v1/admin/forms', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const forms = await listForms();
    const withCounts = await Promise.all(
      forms.map(async f => {
        const frags = await listFragmentsForForm(f.id);
        return {
          ...f,
          fragment_count: frags.length
        };
      })
    );
    res.status(200).json({ success: true, data: withCounts });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/v1/admin/forms', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { title, description, is_employee_form } = req.body;
  if (!title) {
    return res.status(400).json({ success: false, message: 'Title is required' });
  }

  try {
    const id = crypto.randomUUID();
    
    // Reset other forms designated for employees if this one is designated as employee form
    if (is_employee_form) {
      const allForms = await listForms();
      for (const f of allForms) {
        if (f.is_employee_form) {
          await updateForm(f.id, { is_employee_form: false });
        }
      }
    }

    const created = await createForm(id, {
      title,
      description: description || null,
      is_employee_form: !!is_employee_form,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    await logSystemAction(req, 'form.create', `Created form template: "${title}" (ID: ${id})`);

    res.status(201).json({ success: true, data: created });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/v1/admin/forms/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const form = await getFormById(req.params.id);
    if (!form) return res.status(404).json({ success: false, message: 'Form not found' });
    res.status(200).json({ success: true, data: form });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/v1/admin/forms/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { title, description, is_employee_form } = req.body;
  try {
    const form = await getFormById(req.params.id);
    if (!form) return res.status(404).json({ success: false, message: 'Form not found' });

    if (is_employee_form) {
      const allForms = await listForms();
      for (const f of allForms) {
        if (f.id !== req.params.id && f.is_employee_form) {
          await updateForm(f.id, { is_employee_form: false });
        }
      }
    }

    const updated = await updateForm(req.params.id, {
      title: title || form.title,
      description: description !== undefined ? description : form.description,
      is_employee_form: is_employee_form !== undefined ? !!is_employee_form : !!form.is_employee_form
    });

    await logSystemAction(req, 'form.update', `Updated form template: "${updated.title}" (ID: ${req.params.id})`);

    res.status(200).json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/v1/admin/forms/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const form = await getFormById(req.params.id);
    if (!form) return res.status(404).json({ success: false, message: 'Form not found' });

    await deleteForm(req.params.id);
    res.status(200).json({ success: true, data: { message: 'Form deleted.' } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Form field fragments (admin only)

app.get('/api/v1/admin/forms/:formId/fragments', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const frags = await listFragmentsForForm(req.params.formId);
    res.status(200).json({ success: true, data: frags });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/v1/admin/forms/:formId/fragments', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { label, field_type, is_required, sort_order, options, placeholder, mask, selection_mode, section_id } = req.body;
  const { formId } = req.params;

  if (!label || !field_type) {
    return res.status(400).json({ success: false, message: 'Label and field type are required' });
  }

  const validTypes = ['text', 'textarea', 'number', 'date', 'dropdown', 'checkbox', 'email', 'password', 'image'];
  if (!validTypes.includes(field_type)) {
    return res.status(400).json({ success: false, message: 'Invalid field type supplied' });
  }

  if (section_id) {
    const sectionObj = await getSectionById(section_id);
    if (!sectionObj || sectionObj.form_id !== formId) {
      return res.status(400).json({ success: false, message: 'Invalid section_id supplied' });
    }
  }

  try {
    const form = await getFormById(formId);
    if (!form) return res.status(404).json({ success: false, message: 'Parent form not found' });

    const fragments = await listFragmentsForForm(formId);
    let resolvedSortOrder = sort_order;
    if (resolvedSortOrder === undefined) {
      const maxSort = fragments.length > 0 ? Math.max(...fragments.map(f => f.sort_order)) : -1;
      resolvedSortOrder = maxSort + 1;
    }

    const fid = crypto.randomUUID();
    const created = await createFragment(fid, {
      form_id: formId,
      label,
      field_type: field_type as any,
      is_required: !!is_required,
      sort_order: resolvedSortOrder,
      options: Array.isArray(options) ? options : [],
      placeholder: placeholder !== undefined ? String(placeholder) : '',
      mask: mask !== undefined ? String(mask) : '',
      selection_mode: selection_mode === 'single' ? 'single' : 'multiple',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      section_id: section_id || null
    });

    await logSystemAction(req, 'fragment.create', `Added field "${label}" [${field_type}] to form "${form.title}" (ID: ${formId})`);

    res.status(201).json({ success: true, data: created });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/v1/admin/forms/:formId/fragments/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const frag = await getFragmentById(req.params.id);
    if (!frag || frag.form_id !== req.params.formId) {
      return res.status(404).json({ success: false, message: 'Fragment not found' });
    }
    res.status(200).json({ success: true, data: frag });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/v1/admin/forms/:formId/fragments/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { label, field_type, is_required, sort_order, options, placeholder, mask, selection_mode, section_id } = req.body;
  try {
    const frag = await getFragmentById(req.params.id);
    if (!frag || frag.form_id !== req.params.formId) {
      return res.status(404).json({ success: false, message: 'Fragment not found' });
    }

    if (section_id) {
      const sectionObj = await getSectionById(section_id);
      if (!sectionObj || sectionObj.form_id !== req.params.formId) {
        return res.status(400).json({ success: false, message: 'Invalid section_id supplied' });
      }
    }

    const updated = await updateFragment(req.params.id, {
      label: label !== undefined ? label : frag.label,
      field_type: field_type !== undefined ? field_type as any : frag.field_type,
      is_required: is_required !== undefined ? !!is_required : frag.is_required,
      sort_order: sort_order !== undefined ? sort_order : frag.sort_order,
      options: options !== undefined ? (Array.isArray(options) ? options : []) : frag.options,
      placeholder: placeholder !== undefined ? String(placeholder) : frag.placeholder,
      mask: mask !== undefined ? String(mask) : frag.mask,
      selection_mode: selection_mode !== undefined ? selection_mode : frag.selection_mode,
      section_id: section_id !== undefined ? (section_id || null) : frag.section_id
    });

    await logSystemAction(req, 'fragment.update', `Updated field "${updated.label}" [${updated.field_type}] on form ID: ${req.params.formId}`);

    res.status(200).json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.patch('/api/v1/admin/forms/:formId/fragments/reorder', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { orderedIds } = req.body;
  if (!Array.isArray(orderedIds)) {
    return res.status(400).json({ success: false, message: 'orderedIds string array is required' });
  }

  try {
    await reorderFragments(orderedIds);

    await logSystemAction(req, 'fragment.reorder', `Reordered fields on form ID: ${req.params.formId}`);

    res.status(200).json({ success: true, data: { message: 'Fragments reordered.' } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/v1/admin/forms/:formId/fragments/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { formId, id } = req.params;
  console.log(`[DELETE FRAGMENT] Request to delete fragment ID: "${id}" under form ID: "${formId}"`);
  try {
    const frag = await getFragmentById(id);
    if (!frag) {
      console.warn(`[DELETE FRAGMENT] Fragment with ID "${id}" was not found in DB.`);
      return res.status(404).json({ success: false, message: 'Fragment not found' });
    }

    if (frag.form_id !== formId) {
      console.warn(`[DELETE FRAGMENT] Form mismatch. Fragment form_id: "${frag.form_id}", requested formId: "${formId}". Proceeding with deletion anyway.`);
    }

    await deleteFragment(id);

    await logSystemAction(req, 'fragment.delete', `Deleted field "${frag.label}" (ID: ${id}) from form ID: ${formId}`);

    res.status(200).json({ success: true, data: { message: 'Fragment deleted.' } });
  } catch (err: any) {
    console.error(`[DELETE FRAGMENT ERROR] ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Form sections (admin only)

app.get('/api/v1/admin/forms/:formId/sections', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const sections = await listSectionsForForm(req.params.formId);
    res.status(200).json({ success: true, data: sections });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/v1/admin/forms/:formId/sections', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { title, icon, sort_order } = req.body;
  const { formId } = req.params;

  if (!title) {
    return res.status(400).json({ success: false, message: 'Title is required' });
  }

  try {
    const form = await getFormById(formId);
    if (!form) return res.status(404).json({ success: false, message: 'Parent form not found' });

    const sections = await listSectionsForForm(formId);
    let resolvedSortOrder = sort_order;
    if (resolvedSortOrder === undefined) {
      const maxSort = sections.length > 0 ? Math.max(...sections.map(s => s.sort_order)) : -1;
      resolvedSortOrder = maxSort + 1;
    }

    const sid = crypto.randomUUID();
    const created = await createSection(sid, {
      form_id: formId,
      title,
      icon: icon || null,
      sort_order: resolvedSortOrder,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    await logSystemAction(req, 'section.create', `Added section "${title}" to form "${form.title}" (ID: ${formId})`);

    res.status(201).json({ success: true, data: created });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/v1/admin/forms/:formId/sections/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { title, icon, sort_order } = req.body;
  const { formId, id } = req.params;
  try {
    const section = await getSectionById(id);
    if (!section || section.form_id !== formId) {
      return res.status(404).json({ success: false, message: 'Section not found' });
    }

    const updated = await updateSection(id, {
      title: title !== undefined ? title : section.title,
      icon: icon !== undefined ? (icon || null) : section.icon,
      sort_order: sort_order !== undefined ? sort_order : section.sort_order
    });

    await logSystemAction(req, 'section.update', `Updated section "${updated.title}" on form ID: ${formId}`);

    res.status(200).json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/v1/admin/forms/:formId/sections/:id', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { formId, id } = req.params;
  try {
    const section = await getSectionById(id);
    if (!section || section.form_id !== formId) {
      return res.status(404).json({ success: false, message: 'Section not found' });
    }

    await deleteSection(id);

    await logSystemAction(req, 'section.delete', `Deleted section "${section.title}" (ID: ${id}) from form ID: ${formId}`);

    res.status(200).json({ success: true, data: { message: 'Section deleted.' } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.patch('/api/v1/admin/forms/:formId/sections/reorder', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  const { orderedIds } = req.body;
  if (!Array.isArray(orderedIds)) {
    return res.status(400).json({ success: false, message: 'orderedIds string array is required' });
  }

  try {
    await reorderSections(orderedIds);

    await logSystemAction(req, 'section.reorder', `Reordered sections on form ID: ${req.params.formId}`);

    res.status(200).json({ success: true, data: { message: 'Sections reordered.' } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Image upload endpoint
app.post('/api/v1/upload', authenticateToken, async (req, res) => {
  const { base64Data, filename } = req.body;
  if (!base64Data) {
    return res.status(400).json({ success: false, message: 'No image data provided' });
  }

  try {
    // 1. Format check
    const matches = base64Data.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
    if (!matches) {
      return res.status(400).json({ success: false, message: 'Invalid image format' });
    }

    const mimeType = matches[1];
    const b64DataString = matches[2];

    const allowedMimeTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedMimeTypes.includes(mimeType.toLowerCase())) {
      return res.status(400).json({ success: false, message: 'Unsupported file format. Please upload JPG, PNG or WebP' });
    }

    // 2. Size validation (max 800 KB for Firestore document limit)
    const buffer = Buffer.from(b64DataString, 'base64');
    const maxSize = 800 * 1024; // 800 KB
    if (buffer.length > maxSize) {
      return res.status(400).json({ success: false, message: 'Image size is too large. Maximum allowed size is 800KB.' });
    }

    // 3. Simple magic bytes verification for secure validation of real image types
    let isValidSignature = false;
    if (mimeType.includes('jpeg') || mimeType.includes('jpg')) {
      if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
        isValidSignature = true;
      }
    } else if (mimeType.includes('png')) {
      if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
        isValidSignature = true;
      }
    } else if (mimeType.includes('webp')) {
      if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46) {
        isValidSignature = true;
      }
    }

    if (!isValidSignature) {
      return res.status(400).json({ success: false, message: 'Security Scan failed: corrupted file structure or potential malicious content detected.' });
    }

    // 4. Return base64Data string directly to the client
    res.status(200).json({
      success: true,
      url: base64Data
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Student profiles management

app.get('/api/v1/profiles', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  try {
    const list = await listStudentProfiles();
    const {
      search,
      name,
      passport,
      courseStartMin,
      courseStartMax,
      ageMin,
      ageMax,
      birthMin,
      birthMax,
      gender,
      religions,
      nationality,
      phone
    } = req.query as any;

    // Security Audit Log: Log the full search query and filter parameters of VIP/Employee users
    await logSystemAction(
      req,
      'profile.search_filter',
      `Advanced student profile search executed by ${(req as any).user?.email || 'Unknown'} (Role: ${(req as any).user?.role || 'User'})`,
      req.query
    );

    // Validation of input search formats
    const errors: string[] = [];

    if (passport && !/^[a-zA-Z0-9\s-]+$/.test(passport)) {
      errors.push('Passport number format is invalid. Only alphanumeric characters, spaces, and hyphens are supported.');
    }

    if (courseStartMin && isNaN(Date.parse(courseStartMin))) {
      errors.push('Course start minimum date is an invalid format. Expected YYYY-MM-DD.');
    }
    if (courseStartMax && isNaN(Date.parse(courseStartMax))) {
      errors.push('Course start maximum date is an invalid format. Expected YYYY-MM-DD.');
    }
    if (birthMin && isNaN(Date.parse(birthMin))) {
      errors.push('Date of birth minimum date is an invalid format. Expected YYYY-MM-DD.');
    }
    if (birthMax && isNaN(Date.parse(birthMax))) {
      errors.push('Date of birth maximum date is an invalid format. Expected YYYY-MM-DD.');
    }

    if (ageMin && isNaN(parseInt(ageMin, 10))) {
      errors.push('Minimum age must be a valid number.');
    }
    if (ageMax && isNaN(parseInt(ageMax, 10))) {
      errors.push('Maximum age must be a valid number.');
    }

    if (errors.length > 0) {
      return res.status(400).json({ success: false, message: errors.join(' | ') });
    }

    let filtered = list;

    // 1. Full-text search on Name and Surname
    if (search || name) {
      const q = ((search || name) as string).toLowerCase().trim();
      filtered = filtered.filter(p => {
        const dName = (p.display_name || '').toLowerCase();
        const fName = (p.values?.student_full_name || '').toLowerCase();
        return dName.includes(q) || fName.includes(q);
      });
    }

    // 2. Search by passport number
    if (passport) {
      const q = passport.toLowerCase().trim();
      filtered = filtered.filter(p => {
        const passVal = (p.values?.student_passport_number || '').toLowerCase();
        return passVal.includes(q);
      });
    }

    // 3. Filtering by Course Start Date range
    if (courseStartMin || courseStartMax) {
      const pMin = courseStartMin ? new Date(courseStartMin).getTime() : -Infinity;
      const pMax = courseStartMax ? new Date(courseStartMax).getTime() : Infinity;

      filtered = filtered.filter(p => {
        const pDateVal = p.values?.student_course_start_date;
        if (!pDateVal) return false;
        const pDate = new Date(pDateVal).getTime();
        if (isNaN(pDate)) return false;
        return pDate >= pMin && pDate <= pMax;
      });
    }

    // 4. Filtering by age range logic computed from birthdate
    if (ageMin || ageMax) {
      const minVal = ageMin ? parseInt(ageMin, 10) : 0;
      const maxVal = ageMax ? parseInt(ageMax, 10) : 200;

      filtered = filtered.filter(p => {
        const dobVal = p.values?.student_birth_date;
        if (!dobVal) return false;
        const bDate = new Date(dobVal);
        if (isNaN(bDate.getTime())) return false;

        const today = new Date();
        let age = today.getFullYear() - bDate.getFullYear();
        const m = today.getMonth() - bDate.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < bDate.getDate())) {
          age--;
        }
        return age >= minVal && age <= maxVal;
      });
    }

    // Direct DOB range alternative
    if (birthMin || birthMax) {
      const pMin = birthMin ? new Date(birthMin).getTime() : -Infinity;
      const pMax = birthMax ? new Date(birthMax).getTime() : Infinity;

      filtered = filtered.filter(p => {
        const dobVal = p.values?.student_birth_date;
        if (!dobVal) return false;
        const bTime = new Date(dobVal).getTime();
        if (isNaN(bTime)) return false;
        return bTime >= pMin && bTime <= pMax;
      });
    }

    // 5. Gender filter
    if (gender) {
      const q = gender.toLowerCase().trim();
      filtered = filtered.filter(p => {
        const pGen = (p.values?.student_gender || '').toLowerCase().trim();
        return pGen === q;
      });
    }

    // 6. Religion multiple selection check (passed as comma-separated or list values)
    if (religions) {
      const religionList = religions.split(',').map((r: string) => r.trim().toLowerCase()).filter((r: string) => r !== '');
      if (religionList.length > 0) {
        filtered = filtered.filter(p => {
          const pRel = (p.values?.student_religion || '').toLowerCase().trim();
          return religionList.includes(pRel);
        });
      }
    }

    // 7. Extra: Nationality
    if (nationality) {
      const q = nationality.toLowerCase().trim();
      filtered = filtered.filter(p => {
        const pNat = (p.values?.student_nationality || '').toLowerCase();
        return pNat.includes(q);
      });
    }

    // Extra: Phone
    if (phone) {
      const q = phone.toLowerCase().trim();
      filtered = filtered.filter(p => {
        const pPhone = (p.values?.student_phone || '').toLowerCase();
        return pPhone.includes(q);
      });
    }

    res.status(200).json({ success: true, data: filtered });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/v1/profiles', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  const { values, photo_url } = req.body;
  const userId = (req as any).user.userId;

  if (!Array.isArray(values)) {
    return res.status(400).json({ success: false, message: 'values array is required' });
  }

  try {
    const studForm = await getStudentForm();
    const fragments = await listFragmentsForForm(studForm.id);
    if (fragments.length === 0) {
      return res.status(500).json({ success: false, message: 'No student profile fields are configured. Please contact your administrator.' });
    }

    const rowMap: Record<string, string> = {};
    fragments.forEach(frag => {
      const match = values.find(v => v.form_fragment_id === frag.id);
      rowMap[frag.id] = match ? String(match.value) : '';
    });

    const currentProfiles = await listStudentProfiles();
    const existingPassportNumbers = new Set<string>();
    
    // Find passport field ID dynamically from active fragments
    const passportFrag = fragments.find(f => f.id === 'student_passport_number' || f.label?.toLowerCase().includes('passport') || f.label?.toLowerCase().includes('паспорт'));
    const passportFieldId = passportFrag ? passportFrag.id : 'student_passport_number';

    currentProfiles.forEach(p => {
      if (p.values) {
        const pVal = p.values[passportFieldId];
        if (pVal) {
          existingPassportNumbers.add(String(pVal).trim().toLowerCase());
        }
      }
    });

    const validation = validateStudentProfileRow(rowMap, {
      existingIds: existingPassportNumbers,
      fragments
    });

    if (!validation.valid) {
      return res.status(400).json({ 
        success: false, 
        message: validation.errors.map(e => e.message).join('; '),
        errors: validation.errors
      });
    }

    const profileId = crypto.randomUUID();
    const profileHeader = await createStudentProfile(profileId, userId, values, photo_url);

    // Return full profile
    const fullProfile = await getStudentProfileById(profileId);

    // Log the created profile details
    let profileName = 'Untitled Profile';
    if (fullProfile && fullProfile.display_name) profileName = fullProfile.display_name;
    await logSystemAction(req, 'profile.create', `Created student profile: "${profileName}" (ID: ${profileId})`);

    res.status(201).json({ success: true, data: fullProfile });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/v1/profiles/batch', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  const { profiles } = req.body; // Array of { values: Array, photo_url?: string }
  const userId = (req as any).user.userId;

  if (!Array.isArray(profiles)) {
    return res.status(400).json({ success: false, message: 'profiles array is required' });
  }

  try {
    const studForm = await getStudentForm();
    const fragments = await listFragmentsForForm(studForm.id);
    if (fragments.length === 0) {
      return res.status(500).json({ success: false, message: 'No student profile fields are configured. Please contact your administrator.' });
    }

    const currentProfiles = await listStudentProfiles();
    const existingPassportNumbers = new Set<string>();
    
    // Find passport field ID dynamically from active fragments
    const passportFrag = fragments.find(f => f.id === 'student_passport_number' || f.label?.toLowerCase().includes('passport') || f.label?.toLowerCase().includes('паспорт'));
    const passportFieldId = passportFrag ? passportFrag.id : 'student_passport_number';

    currentProfiles.forEach(p => {
      if (p.values) {
        const pVal = p.values[passportFieldId];
        if (pVal) {
          existingPassportNumbers.add(String(pVal).trim().toLowerCase());
        }
      }
    });

    // Validate all profiles in the batch first to make sure there are no issues.
    const seenInBatch = new Set<string>();
    for (let idx = 0; idx < profiles.length; idx++) {
      const p = profiles[idx];
      const rowMap: Record<string, string> = {};
      fragments.forEach(frag => {
        const match = p.values.find((v: any) => v.form_fragment_id === frag.id);
        rowMap[frag.id] = match ? String(match.value) : '';
      });

      const validation = validateStudentProfileRow(rowMap, {
        existingIds: existingPassportNumbers,
        seenIdsInBatch: seenInBatch,
        fragments
      });

      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          message: `Validation failed for row ${idx + 1}: ` + validation.errors.map(e => e.message).join('; '),
          errors: validation.errors
        });
      }

      // Add to batch uniqueness tracker if passport is valid
      const passportVal = (rowMap[passportFieldId] || '').trim().toLowerCase();
      if (passportVal) {
        seenInBatch.add(passportVal);
      }
    }

    // Save them if all are valid
    const createdCount = profiles.length;
    for (const p of profiles) {
      const profileId = crypto.randomUUID();
      await createStudentProfile(profileId, userId, p.values, p.photo_url || null);
      
      const fullProfile = await getStudentProfileById(profileId);
      let profileName = 'Untitled Profile';
      if (fullProfile && fullProfile.display_name) profileName = fullProfile.display_name;
      await logSystemAction(req, 'profile.create', `Created student profile (bulk import): "${profileName}" (ID: ${profileId})`);
    }

    res.status(201).json({ success: true, count: createdCount });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Student profiles bulk import from Excel/CSV

// GET Bulk Import Sheet Template Model Generator
app.get('/api/v1/profiles/import/template', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet1 = workbook.addWorksheet('Student Profiles');
    
    // Freeze header row 1
    sheet1.views = [{ state: 'frozen', ySplit: 1 }];

    // Fetch dynamic form fragments
    const forms = await listForms();
    const studForm = forms.find(f => !f.is_employee_form);
    if (!studForm) {
      return res.status(500).json({ success: false, message: 'Student profile form is not configured.' });
    }
    const fragments = await listFragmentsForForm(studForm.id);
    const includedFragments = fragments.filter(frag => !EXCLUDED_FIELD_TYPES.includes(frag.field_type));
    console.log('[template] form fragments fetched:', fragments.length, 'included:', includedFragments.length);

    if (includedFragments.length === 0) {
      return res.status(500).json({ success: false, message: 'No student profile fields are configured. Please contact your administrator.' });
    }

    // Style properties index settings
    const headerRow = sheet1.getRow(1);
    headerRow.height = 28;

    includedFragments.forEach((frag, idx) => {
      const colIndex = idx + 1;
      const cleanLabel = frag.label || 'Field';
      const headerText = cleanLabel + (frag.is_required ? ' *' : '');
      
      const cell = sheet1.getCell(1, colIndex);
      cell.value = headerText;
      
      // Styling rules for headers: Red for required, dark Gray otherwise
      cell.font = {
        name: 'Segoe UI',
        bold: true,
        size: 11,
        color: frag.is_required ? { argb: 'FFE11D48' } : { argb: 'FF1F2937' }
      };

      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: frag.is_required ? { argb: 'FFFDF2F2' } : { argb: 'FFF9FAFB' }
      };

      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        bottom: { style: 'medium', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };

      // Set width
      const column = sheet1.getColumn(colIndex);
      column.width = Math.max(18, cleanLabel.length + 5);

      // Dropout options validations
      if (frag.field_type === 'dropdown' && frag.options && frag.options.length > 0) {
        // Pre-fill validations down to 1000 rows
        for (let r = 2; r <= 1000; r++) {
          const listCell = sheet1.getCell(r, colIndex);
          listCell.dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`"${frag.options.map(o => o.replace(/"/g, '""')).join(',')}"`],
            showErrorMessage: true,
            errorTitle: 'Selection Error',
            error: `Select one of: ${frag.options.join(', ')}`
          };
        }
      }

      // Checkbox options validations (true,false)
      if (frag.field_type === 'checkbox') {
        for (let r = 2; r <= 1000; r++) {
          const checkCell = sheet1.getCell(r, colIndex);
          checkCell.dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: ['"true,false"'],
            showErrorMessage: true,
            errorTitle: 'Value Error',
            error: 'Value must be either true or false.'
          };
        }
      }

      // Date format validations + custom formatting string template
      if (frag.field_type === 'date') {
        for (let r = 2; r <= 1000; r++) {
          const dateCell = sheet1.getCell(r, colIndex);
          dateCell.numFmt = 'yyyy-mm-dd';
          dateCell.dataValidation = {
            type: 'date',
            operator: 'greaterThan',
            allowBlank: true,
            formulae: ['1900-01-01'],
            showErrorMessage: true,
            errorTitle: 'Date Format Error',
            error: 'Please input a valid date format matching YYYY-MM-DD.'
          };
        }
      }
    });

    // Sheet 2: Guidelines & Instruction Manual
    const sheet2 = workbook.addWorksheet('Instructions');
    sheet2.getColumn(1).width = 28;
    sheet2.getColumn(2).width = 15;
    sheet2.getColumn(3).width = 45;
    sheet2.getColumn(4).width = 28;

    sheet2.getCell('A1').value = 'COLUMN IDENTIFIER';
    sheet2.getCell('B1').value = 'IS REQUIRED';
    sheet2.getCell('C1').value = 'EXPECTED FORMAT / CONSTRAINTS';
    sheet2.getCell('D1').value = 'EXAMPLE SAMPLE VALUE';

    ['A1', 'B1', 'C1', 'D1'].forEach(cellId => {
      const cell = sheet2.getCell(cellId);
      cell.font = { name: 'Segoe UI', bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    includedFragments.forEach((frag, idx) => {
      const rowIdx = idx + 2;
      sheet2.getCell(`A${rowIdx}`).value = frag.label;
      sheet2.getCell(`B${rowIdx}`).value = frag.is_required ? 'YES *' : 'NO';
      
      let formatText = `Field Type: ${frag.field_type}`;
      let sampleVal = '';

      if (frag.field_type === 'dropdown' && frag.options) {
        formatText += ` (Select from: ${frag.options.join(', ')})`;
        sampleVal = frag.options[0] || '';
      } else if (frag.field_type === 'date') {
        formatText += ' (Use calendar date format YYYY-MM-DD)';
        sampleVal = '2005-04-12';
      } else if (frag.field_type === 'checkbox') {
        formatText += ' (Options: true or false)';
        sampleVal = 'true';
      } else if (frag.field_type === 'email') {
        formatText += ' (Valid internet email format)';
        sampleVal = 'student.name@domain.com';
      } else if (frag.mask) {
        formatText += ` (Input pattern matching RegExp: ${frag.mask})`;
        sampleVal = 'A-998';
      } else {
        formatText += ' (Plain text textfield)';
        sampleVal = frag.label.toLowerCase().includes('phone') ? '+1 (555) 019-2834' : 'Sample Text';
      }

      sheet2.getCell(`C${rowIdx}`).value = formatText;
      sheet2.getCell(`D${rowIdx}`).value = sampleVal;
    });

    // General guidelines paragraph block
    const baseRow = includedFragments.length + 4;
    sheet2.getCell(`A${baseRow}`).value = 'GENERAL BULK IMPORT CONVENTIONS:';
    sheet2.getCell(`A${baseRow}`).font = { name: 'Segoe UI', bold: true, size: 12, color: { argb: 'FF1E293B' } };
    
    sheet2.getCell(`A${baseRow + 1}`).value = '1. Columns marked with asterisk (*) inside the sheet header are mandatory fields.';
    sheet2.getCell(`A${baseRow + 2}`).value = '2. Passport numbers must be uniquely assigned; duplicates within the registry/file will fail validation.';
    sheet2.getCell(`A${baseRow + 3}`).value = '3. Excel cells for Date fields should ideally reside in exact YYYY-MM-DD formulation.';
    sheet2.getCell(`A${baseRow + 4}`).value = '4. Please upload only valid uncorrupted .xlsx workbook files.';

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=student_profile_import_template.xlsx');
    res.setHeader('Cache-Control', 'no-cache');

    await workbook.xlsx.write(res);
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST Bulk Import spreadsheet payload upload
app.post('/api/v1/profiles/import', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  const { base64Data, filename } = req.body;
  const userId = (req as any).user.userId;

  if (!base64Data) {
    return res.status(400).json({ success: false, message: 'No spreadsheet base64Data payload was provided.' });
  }

  // File extension rejection check
  const ext = path.extname(filename || 'import.xlsx').toLowerCase();
  if (ext !== '.xlsx') {
    return res.status(400).json({ success: false, message: 'Unsupported file extension. Please upload a standard spreadsheet file with .xlsx extension.' });
  }

  try {
    // 1. Enforce max file size check
    let b64String = base64Data;
    if (b64String.startsWith('data:')) {
      const idx = b64String.indexOf(';base64,');
      if (idx !== -1) {
        b64String = b64String.substring(idx + 8);
      }
    }

    const buffer = Buffer.from(b64String, 'base64');
    const maxMB = Number(process.env.MAX_IMPORT_FILE_SIZE_MB || '10');
    const maxBytes = maxMB * 1024 * 1024;
    
    if (buffer.length > maxBytes) {
      return res.status(400).json({ success: false, message: `The uploaded Excel file exceeds the maximum permitted size limit of ${maxMB} MB.` });
    }

    // 2. Parse workbook with ExcelJS
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer);
    } catch (e) {
      return res.status(400).json({ success: false, message: 'Invalid or corrupt Excel workbook format.' });
    }

    const sheet1 = workbook.worksheets[0];
    if (!sheet1 || sheet1.rowCount < 1) {
      return res.status(400).json({ success: false, message: 'The uploaded file does not contain any worksheets or readable rows.' });
    }

    // 3. Load program template validation fragments
    const forms = await listForms();
    const studForm = forms.find(f => !f.is_employee_form);
    if (!studForm) {
      return res.status(500).json({ success: false, message: 'Student profile form is not configured.' });
    }
    const fragments = await listFragmentsForForm(studForm.id);

    if (fragments.length === 0) {
      return res.status(500).json({ success: false, message: 'No student profile fields are configured. Please contact your administrator.' });
    }

    const includedFragments = fragments.filter(frag => !EXCLUDED_FIELD_TYPES.includes(frag.field_type));
    const excludedFragments = fragments.filter(frag => EXCLUDED_FIELD_TYPES.includes(frag.field_type));

    // Order-independent header scanning map
    const headerRow = sheet1.getRow(1);
    const sheetHeaderNames: string[] = [];
    headerRow.eachCell({ includeEmpty: true }, (cell) => {
      sheetHeaderNames.push(cell.value ? String(cell.value).trim().toLowerCase() : '');
    });

    const headerMap: Record<string, number> = {};
    includedFragments.forEach((frag) => {
      const cleanLabel = frag.label.trim().toLowerCase();
      const requiredLabel = cleanLabel + ' *';

      for (let i = 0; i < sheetHeaderNames.length; i++) {
        const title = sheetHeaderNames[i];
        if (title === cleanLabel || title === requiredLabel) {
          headerMap[frag.id] = i + 1; // 1-indexed column reference
          break;
        }
      }
    });

    // Reject immediately if any of the mandatory schema keys are missing
    const missingColumns: string[] = [];
    includedFragments.forEach((frag) => {
      if (!headerMap[frag.id]) {
        missingColumns.push(frag.label);
      }
    });

    if (missingColumns.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Upload layout rejection. Missing layout columns: ${missingColumns.join(', ')}`
      });
    }

    // 4. Convert sheets to JSON row map format
    const rowsList: Record<string, string>[] = [];
    sheet1.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // skip header row 1

      let hasData = false;
      const rowItem: Record<string, string> = {};

      includedFragments.forEach((frag) => {
        const colIndex = headerMap[frag.id];
        const cell = row.getCell(colIndex);
        let cellVal = '';

        if (cell.value !== null && cell.value !== undefined) {
          if (typeof cell.value === 'object' && cell.value !== null) {
            if ('text' in cell.value) {
              cellVal = String((cell.value as any).text).trim();
            } else if ('result' in cell.value) {
              cellVal = String((cell.value as any).result).trim();
            } else {
              cellVal = String(cell.value).trim();
            }
          } else if (cell.value instanceof Date) {
            cellVal = cell.value.toISOString().substring(0, 10);
          } else {
            cellVal = String(cell.value).trim();
          }
        }

        if (cellVal !== '') {
          hasData = true;
        }
        rowItem[frag.id] = cellVal;
      });

      if (hasData) {
        rowsList.push(rowItem);
      }
    });

    // 5. Synchronous validation for all rows
    const profilesList = await listStudentProfiles();
    const existingPassportNumbers = new Set<string>();
    
    // Find passport field ID
    const passportField = includedFragments.find(f => 
      f.id === 'student_passport_number' || 
      f.label?.toLowerCase().includes('passport') || 
      f.label?.toLowerCase().includes('паспорт')
    );
    const passportFieldId = passportField ? passportField.id : null;

    profilesList.forEach(p => {
      if (passportFieldId && p.values && p.values[passportFieldId]) {
        existingPassportNumbers.add(p.values[passportFieldId].trim().toLowerCase());
      }
    });

    const errorReport: any[] = [];
    const seenPassportNumbersInBatch = new Set<string>();
    const validRows: any[] = [];

    rowsList.forEach((row, idx) => {
      const rowNumber = idx + 2; // Rows start at 2 in the sheet
      const validation = validateStudentProfileRow(row, {
        existingIds: existingPassportNumbers,
        seenIdsInBatch: seenPassportNumbersInBatch,
        fragments: includedFragments
      });

      if (!validation.valid) {
        validation.errors.forEach(err => {
          errorReport.push({
            rowNumber,
            field: err.field,
            violationType: err.violationType,
            message: err.message
          });
        });
      } else {
        if (passportFieldId) {
          const passportVal = (row[passportFieldId] || '').trim().toLowerCase();
          if (passportVal) {
            seenPassportNumbersInBatch.add(passportVal);
          }
        }
        validRows.push(row);
      }
    });

    if (errorReport.length > 0) {
      const jobId = crypto.randomUUID();
      
      // Save error report directly inside Firestore for cloud persistence and 100% Starter Tier compatibility
      await setDoc(doc(fdb, 'import_error_reports', jobId), {
        errors: errorReport,
        created_at: new Date().toISOString()
      });

      return res.status(400).json({
        success: false,
        message: 'Some rows in the uploaded Excel file failed validation.',
        jobId,
        rejectedCount: errorReport.length,
        totalRows: rowsList.length
      });
    }

    // 6. Return rows and excluded fields
    const excludedFields = excludedFragments.map(frag => ({
      fragmentId: frag.id,
      label: frag.label,
      field_type: frag.field_type,
      is_required: frag.is_required,
      options: frag.options || [],
      mask: frag.mask || null,
      placeholder: frag.placeholder || null
    }));

    const allFields = fragments.map(frag => ({
      fragmentId: frag.id,
      label: frag.label,
      field_type: frag.field_type,
      is_required: frag.is_required,
      options: frag.options || [],
      mask: frag.mask || null,
      placeholder: frag.placeholder || null
    }));

    return res.status(200).json({
      success: true,
      data: {
        rows: validRows,
        excludedFields,
        allFields
      }
    });

  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET Bulk Import job state status polling interface 
app.get('/api/v1/profiles/import/:jobId/status', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  try {
    // Check if there is an error report in Firestore
    const errorSnap = await getDoc(doc(fdb, 'import_error_reports', req.params.jobId));
    if (errorSnap.exists()) {
      return res.status(200).json({
        success: true,
        data: {
          id: req.params.jobId,
          status: 'failed'
        }
      });
    }

    const jobSnap = await getDoc(doc(fdb, 'import_jobs', req.params.jobId));
    if (!jobSnap.exists()) {
      return res.status(404).json({ success: false, message: 'Bulk intake validation job not found.' });
    }
    res.status(200).json({ success: true, data: jobSnap.data() });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET CSV detailed bulk upload transaction audit logs errors generator download
app.get('/api/v1/profiles/import/:jobId/error-report', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  try {
    const errorSnap = await getDoc(doc(fdb, 'import_error_reports', req.params.jobId));
    if (!errorSnap.exists()) {
      return res.status(404).json({ success: false, message: 'No error reports are present for this particular job.' });
    }

    const errors = errorSnap.data().errors || [];
    
    // Construct polished CSV stream
    let csvData = 'Row Index,Field Label,Violation Category,Error Message Details\r\n';
    errors.forEach((err: any) => {
      const cleanMessage = String(err.message).replace(/"/g, '""');
      const cleanField = String(err.field).replace(/"/g, '""');
      const cleanType = String(err.violationType).replace(/"/g, '""');
      csvData += `${err.rowNumber},"${cleanField}","${cleanType}","${cleanMessage}"\r\n`;
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=job_import_failure_report_${req.params.jobId}.csv`);
    res.status(200).send(csvData);
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/v1/profiles/:id', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  try {
    const profile = await getStudentProfileById(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student profile not found' });

    // Join labels and field types
    const joinedValues: { label: string; field_type: string; value: string; form_fragment_id: string }[] = [];
    if (profile.values) {
      for (const [fragId, val] of Object.entries(profile.values)) {
        const frag = await getFragmentById(fragId);
        if (frag) {
          joinedValues.push({
            form_fragment_id: fragId,
            label: frag.label,
            field_type: frag.field_type,
            value: val
          });
        }
      }
    }

    res.status(200).json({
      success: true,
      data: {
        id: profile.id,
        created_by_name: profile.created_by_name,
        created_at: profile.created_at,
        photo_url: profile.photo_url || null,
        values: joinedValues
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/v1/profiles/:id', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  const { values, photo_url } = req.body;
  const profileId = req.params.id;

  if (!Array.isArray(values)) {
    return res.status(400).json({ success: false, message: 'values array is required' });
  }

  try {
    const profile = await getStudentProfileById(profileId);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Student profile not found' });
    }

    // Validate fragments exist and are required fields
    for (const val of values) {
      const frag = await getFragmentById(val.form_fragment_id);
      if (!frag) {
        return res.status(400).json({ success: false, message: `Form fragment ID ${val.form_fragment_id} does not exist` });
      }
      if (frag.is_required && (!val.value || val.value.trim() === '')) {
        return res.status(400).json({ success: false, message: `Field '${frag.label}' is required` });
      }
    }

    // If photo_url changed, delete old file
    if (photo_url !== undefined && profile.photo_url && profile.photo_url !== photo_url) {
      await deleteLocalFile(profile.photo_url);
    }

    // Save/Update student profile values using helper
    const fullProfile = await updateStudentProfile(profileId, values, photo_url);

    let profileName = 'Untitled Profile';
    if (fullProfile && fullProfile.display_name) profileName = fullProfile.display_name;
    await logSystemAction(req, 'profile.update', `Updated student profile: "${profileName}" (ID: ${profileId})`);

    res.status(200).json({ success: true, data: fullProfile });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/v1/profiles/:id', authenticateToken, requireRole(['vip_admin', 'employee']), async (req, res) => {
  try {
    const profileId = req.params.id;
    const profile = await getStudentProfileById(profileId);
    let profileName = 'Untitled Profile';
    if (profile && profile.display_name) profileName = profile.display_name;

    if (profile && profile.photo_url) {
      await deleteLocalFile(profile.photo_url);
    }

    await deleteStudentProfile(profileId);

    await logSystemAction(req, 'profile.delete', `Deleted student profile: "${profileName}" (ID: ${profileId})`);

    res.status(200).json({ success: true, data: { message: 'Profile deleted.' } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Forms and fields public endpoints

app.get('/api/v1/forms', authenticateToken, async (req, res) => {
  try {
    const list = await listForms();
    const formsWithFragments = await Promise.all(
      list.map(async f => {
        const frags = await listFragmentsForForm(f.id);
        const sections = await listSectionsForForm(f.id);

        const sectionsWithFragments = sections.map(sec => {
          return {
            ...sec,
            fragments: frags.filter(frag => frag.section_id === sec.id)
          };
        });

        const ungroupedFragments = frags.filter(frag => !frag.section_id || !sections.some(sec => sec.id === frag.section_id));

        return {
          ...f,
          fragments: frags,
          sections: sectionsWithFragments,
          ungroupedFragments: ungroupedFragments
        };
      })
    );
    res.status(200).json({ success: true, data: formsWithFragments });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Platform statistics endpoint

app.get('/api/v1/admin/stats', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const emps = await listEmployees();
    const profs = await listStudentProfiles();
    const formsList = await listForms();

    // Calculate total fragments
    let fragmentSum = 0;
    for (const f of formsList) {
      const frags = await listFragmentsForForm(f.id);
      fragmentSum += frags.length;
    }

    res.status(200).json({
      success: true,
      data: {
        employeeCount: emps.length,
        profileCount: profs.length,
        formCount: formsList.length,
        fragmentCount: fragmentSum
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/v1/admin/employee-form', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const list = await listForms();
    let empForm = list.find(f => f.is_employee_form);
    if (!empForm) {
      const id = 'employee_custom_fields_form';
      empForm = await createForm(id, {
        title: 'staff form',
        description: 'Configurable custom fields for administrative employee registration and details.',
        is_employee_form: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
    } else if (empForm.title !== 'staff form') {
      await updateForm(empForm.id, { title: 'staff form' });
      empForm.title = 'staff form';
    }
    let fragments = await listFragmentsForForm(empForm.id);
    if (fragments.length === 0) {
      const defaultFrags = [
        {
          id: 'photo_url',
          form_id: empForm.id,
          label: 'Profile Photo',
          field_type: 'image',
          placeholder: 'Upload a professional employee photo',
          is_required: false,
          sort_order: 10,
          options: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        },
        {
          id: 'full_name',
          form_id: empForm.id,
          label: 'Full Name',
          field_type: 'text',
          placeholder: 'John Doe',
          is_required: true,
          sort_order: 20,
          options: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        },
        {
          id: 'email',
          form_id: empForm.id,
          label: 'Email Address',
          field_type: 'email',
          placeholder: 'johndoe@university.edu',
          is_required: true,
          sort_order: 30,
          options: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        },
        {
          id: 'password',
          form_id: empForm.id,
          label: 'Password',
          field_type: 'password',
          placeholder: 'Minimum 8 characters',
          is_required: true,
          sort_order: 40,
          options: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        },
        {
          id: 'confirm_password',
          form_id: empForm.id,
          label: 'Confirm Password',
          field_type: 'password',
          placeholder: 'Must match password exactly',
          is_required: true,
          sort_order: 50,
          options: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }
      ];
      for (const f of defaultFrags) {
        await createFragment(f.id, f as any);
      }
      fragments = await listFragmentsForForm(empForm.id);
    }
    res.status(200).json({
      success: true,
      data: {
        ...empForm,
        fragments
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/v1/admin/audit-logs', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const { startDate, endDate, userEmail, action } = req.query;
    let list = await listAuditLogs();

    // Filter by start date (inclusive)
    if (startDate) {
      const start = new Date(startDate as string);
      if (!isNaN(start.getTime())) {
        list = list.filter(log => {
          if (!log.timestamp) return false;
          return new Date(log.timestamp).getTime() >= start.getTime();
        });
      }
    }

    // Filter by end date (inclusive)
    if (endDate) {
      const end = new Date(endDate as string);
      if (!isNaN(end.getTime())) {
        let endTime = end.getTime();
        // If it's a simple YYYY-MM-DD input, extend to the end of the day
        if ((endDate as string).length === 10) {
          const customEnd = new Date(endDate as string);
          customEnd.setHours(23, 59, 59, 999);
          endTime = customEnd.getTime();
        }
        list = list.filter(log => {
          if (!log.timestamp) return false;
          return new Date(log.timestamp).getTime() <= endTime;
        });
      }
    }

    // Filter by specific user email
    if (userEmail && (userEmail as string).trim() !== '') {
      const emailQuery = (userEmail as string).toLowerCase().trim();
      list = list.filter(log => {
        return log.user_email && log.user_email.toLowerCase() === emailQuery;
      });
    }

    // Filter by specific action type
    if (action && (action as string).trim() !== '') {
      const actionQuery = (action as string).toLowerCase().trim();
      list = list.filter(log => {
        return log.action && log.action.toLowerCase() === actionQuery;
      });
    }

    res.status(200).json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Secure endpoint for VIP Admin to retrieve list of system users for filtering (passwords scrubbed)
app.get('/api/v1/admin/users', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const users = await listAllUsers();
    const sanitized = users.map(u => {
      const { password_hash, ...rest } = u as any;
      return rest;
    });
    res.status(200).json({ success: true, data: sanitized });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Project settings endpoints

// Retrieve Project Settings (VIP Admin Only)
app.get('/api/v1/admin/project-settings', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const settings = await getProjectSettings();
    res.status(200).json({ success: true, data: settings });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update Project Settings (VIP Admin Only with Validation & Auditing)
app.put('/api/v1/admin/project-settings', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const { project_name, project_description, timezone, interface_language, contact_email, contact_phone } = req.body;

    // Strict validation
    if (!project_name || project_name.trim() === '') {
      return res.status(400).json({ success: false, message: 'Project Name cannot be empty.' });
    }
    if (contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact_email)) {
      return res.status(400).json({ success: false, message: 'Invalid Contact Email format.' });
    }

    const updates: Partial<DBProjectSettings> = {
      project_name: project_name.trim(),
      project_description: (project_description || '').trim(),
      timezone: (timezone || 'UTC').trim(),
      interface_language: (interface_language || 'en').trim(),
      contact_email: (contact_email || '').trim().toLowerCase(),
      contact_phone: (contact_phone || '').trim()
    };

    const updated = await updateProjectSettings(updates);
    const userPayload = (req as any).user;
    const user = await getUserById(userPayload.userId);

    // Logging to Audit Trail
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
    const ua = req.headers['user-agent'] || 'Unknown Agent';
    await createAuditLog({
      user_id: user ? user.id : null,
      user_email: user ? user.email : null,
      user_name: user ? user.full_name : null,
      action: 'project.update_settings',
      details: `Project settings updated. New Name: "${updates.project_name}", lang: "${updates.interface_language}".`,
      ip_address: String(ip),
      user_agent: ua,
      context: JSON.stringify({ method: 'PUT', url: '/api/v1/admin/project-settings' }),
      payload: JSON.stringify(updates)
    });

    res.status(200).json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// System administrator management

// Helper middleware to strictly verify that the requester is the hidden VIP Lektor admin
const requireLektorAdmin = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const userPayload = (req as any).user;
  if (userPayload && userPayload.userId === 'lektor_vip_hidden') {
    next();
  } else {
    res.status(403).json({ success: false, message: 'Access Denied: Only the VIP Administrator can execute this action.' });
  }
};

// List all System Administrators (excluding Lektor itself)
app.get('/api/v1/admin/system-admins', authenticateToken, requireLektorAdmin, async (req, res) => {
  try {
    const allUsers = await listAllUsers();
    // Filter only those with role === 'vip_admin' and exclude 'lektor_vip_hidden' just in case
    const admins = allUsers.filter(u => u.role === 'vip_admin' && u.id !== 'lektor_vip_hidden');
    const sanitized = admins.map(u => {
      const { password_hash, ...rest } = u as any;
      return rest;
    });
    res.status(200).json({ success: true, data: sanitized });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Create a new System Administrator
app.post('/api/v1/admin/system-admins', authenticateToken, requireLektorAdmin, async (req, res) => {
  const { full_name, email, password, is_active } = req.body;

  if (!full_name || !email || !password) {
    return res.status(400).json({ success: false, message: 'Full name, email and password are required.' });
  }

  if (password.length < 8) {
    return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
  }

  try {
    const existing = await getUserByEmail(email);
    if (existing) {
      return res.status(409).json({ success: false, message: 'This email is already in use.' });
    }

    const hashed = await hashPassword(password);
    const adminId = crypto.randomUUID();
    const newAdmin = await createUser(adminId, {
      full_name,
      email,
      password_hash: hashed,
      role: 'vip_admin',
      is_active: typeof is_active === 'boolean' ? is_active : true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
    const ua = req.headers['user-agent'] || 'Unknown Agent';
    await createAuditLog({
      user_id: 'lektor_vip_hidden',
      user_email: 'lektor@vipadmin.uz',
      user_name: 'VIP Lektor',
      action: 'system_admin.create',
      details: `VIP Admin created new System Admin: ${email} (${full_name})`,
      ip_address: String(ip),
      user_agent: ua,
      context: JSON.stringify({ method: 'POST', url: '/api/v1/admin/system-admins' })
    });

    const { password_hash, ...scrubbed } = newAdmin;
    res.status(201).json({ success: true, data: scrubbed });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update a System Administrator
app.put('/api/v1/admin/system-admins/:id', authenticateToken, requireLektorAdmin, async (req, res) => {
  const { full_name, email, password, is_active } = req.body;
  const targetId = req.params.id;

  if (targetId === 'lektor_vip_hidden') {
    return res.status(403).json({ success: false, message: 'The primary VIP Administrator cannot be modified.' });
  }

  try {
    const targetAdmin = await getUserById(targetId);
    if (!targetAdmin || targetAdmin.role !== 'vip_admin') {
      return res.status(404).json({ success: false, message: 'System Administrator not found.' });
    }

    const updates: any = {};
    if (full_name !== undefined) {
      if (full_name.trim() === '') {
        return res.status(400).json({ success: false, message: 'Display name cannot be empty.' });
      }
      updates.full_name = full_name.trim();
    }

    if (email !== undefined) {
      const emailLower = email.toLowerCase().trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
        return res.status(400).json({ success: false, message: 'Invalid email format.' });
      }
      const dupe = await getUserByEmail(emailLower);
      if (dupe && dupe.id !== targetId) {
        return res.status(409).json({ success: false, message: 'This email is already in use.' });
      }
      updates.email = emailLower;
    }

    if (password !== undefined && password.trim() !== '') {
      if (password.length < 8) {
        return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
      }
      updates.password_hash = await hashPassword(password);
    }

    if (is_active !== undefined) {
      updates.is_active = is_active;
    }

    const updatedAdmin = await updateUser(targetId, updates);

    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
    const ua = req.headers['user-agent'] || 'Unknown Agent';
    await createAuditLog({
      user_id: 'lektor_vip_hidden',
      user_email: 'lektor@vipadmin.uz',
      user_name: 'VIP Lektor',
      action: 'system_admin.update',
      details: `VIP Admin updated System Admin ID ${targetId} (${updatedAdmin.email})`,
      ip_address: String(ip),
      user_agent: ua,
      context: JSON.stringify({ method: 'PUT', url: `/api/v1/admin/system-admins/${targetId}` })
    });

    const { password_hash, ...scrubbed } = updatedAdmin;
    res.status(200).json({ success: true, data: scrubbed });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Delete a System Administrator
app.delete('/api/v1/admin/system-admins/:id', authenticateToken, requireLektorAdmin, async (req, res) => {
  const targetId = req.params.id;

  if (targetId === 'lektor_vip_hidden') {
    return res.status(403).json({ success: false, message: 'The primary VIP Administrator cannot be deleted.' });
  }

  try {
    const targetAdmin = await getUserById(targetId);
    if (!targetAdmin || targetAdmin.role !== 'vip_admin') {
      return res.status(404).json({ success: false, message: 'System Administrator not found.' });
    }

    await deleteUser(targetId);

    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
    const ua = req.headers['user-agent'] || 'Unknown Agent';
    await createAuditLog({
      user_id: 'lektor_vip_hidden',
      user_email: 'lektor@vipadmin.uz',
      user_name: 'VIP Lektor',
      action: 'system_admin.delete',
      details: `VIP Admin deleted System Admin: ${targetAdmin.email}`,
      ip_address: String(ip),
      user_agent: ua,
      context: JSON.stringify({ method: 'DELETE', url: `/api/v1/admin/system-admins/${targetId}` })
    });

    res.status(200).json({ success: true, message: 'System Administrator account permanently removed.' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update VIP Personal settings (VIP Admin Only, with Password check, complexity check, and mock mail sending)
app.put('/api/v1/admin/personal-settings', authenticateToken, requireRole(['vip_admin']), async (req, res) => {
  try {
    const { full_name, email, current_password, new_password, identification_password } = req.body;
    const userPayload = (req as any).user;
    const currentUserId = userPayload.userId;

    const user = await getUserById(currentUserId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User session not found.' });
    }

    const updates: Partial<DBUser> = {};

    // 1. Password change block
    if (new_password && new_password.trim() !== '') {
      // Validate old password
      if (!current_password) {
        return res.status(400).json({ success: false, message: 'Current password is required to set a new password.' });
      }
      const isMatch = await comparePassword(current_password, user.password_hash);
      if (!isMatch) {
         return res.status(400).json({ success: false, message: 'Invalid current password.' });
      }

      // Check complexity: min 8, at least 1 uppercase, 1 lowercase, 1 number, 1 special character
      const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]).{8,}$/;
      if (!passwordRegex.test(new_password)) {
        return res.status(400).json({ 
          success: false, 
          message: 'New password does not meet complexity requirements: must contain at least 8 characters, one uppercase letter, one lowercase letter, one number, and one special character.' 
        });
      }

      updates.password_hash = await hashPassword(new_password);
    }

    // 2. Profile attributes validation
    if (full_name !== undefined) {
      if (full_name.trim() === '') {
        return res.status(400).json({ success: false, message: 'Display Name cannot be empty.' });
      }
      updates.full_name = full_name.trim();
    }

    // 3. Identification password (Lektor only)
    if (currentUserId === 'lektor_vip_hidden' && identification_password !== undefined) {
      if (identification_password.trim() === '') {
        return res.status(400).json({ success: false, message: 'Identification password cannot be empty.' });
      }
      (updates as any).identification_password = identification_password.trim();
    }

    let isEmailChanged = false;
    let oldEmail = user.email;
    if (email && email.toLowerCase().trim() !== user.email) {
      const emailLower = email.toLowerCase().trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
        return res.status(400).json({ success: false, message: 'Invalid Email Address format.' });
      }
      // Check duplicate
      const dupe = await getUserByEmail(emailLower);
      if (dupe && dupe.id !== currentUserId) {
        return res.status(409).json({ success: false, message: 'This email is already in use.' });
      }
      updates.email = emailLower;
      isEmailChanged = true;
    }

    // 4. Save updates and simulate Email notification for changes
    const updated = await updateUser(currentUserId, updates);

    // Mock Email Delivery (logged to console / simulation payload)
    let emailSimulationLog = '';
    if (isEmailChanged) {
      emailSimulationLog = `[Mock SMTP Server] Sent verification confirmation link to new email address: ${updated.email} (Changed from ${oldEmail}). Click code block to simulate clicking the email link!`;
      console.log('============================= EMAIL SIMULATOR =============================');
      console.log(emailSimulationLog);
      console.log('=============================================================================');
    }

    // 5. Audit Logging with full payload, IP, user-agent details
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
    const ua = req.headers['user-agent'] || 'Unknown Agent';
    await createAuditLog({
      user_id: updated.id,
      user_email: updated.email,
      user_name: updated.full_name,
      action: 'user.update_personal_settings',
      details: `User personal settings updated.${isEmailChanged ? ` Email changed from ${oldEmail} to ${updated.email}.` : ''}${new_password ? ' Password reset executed.' : ''}`,
      ip_address: String(ip),
      user_agent: ua,
      context: JSON.stringify({ method: 'PUT', url: '/api/v1/admin/personal-settings' })
    });

    const { password_hash, ...scrubbed } = updated;
    res.status(200).json({ 
      success: true, 
      data: {
        user: scrubbed,
        email_confirmation_sent: isEmailChanged,
        simulation_message: emailSimulationLog
      } 
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Application bootstrap and frontend serving

export async function setupApp(forServerless = false) {
  // Seed admin on bootup so it works out-of-the-box
  await seedAdminUser();

  if (!forServerless) {
    // Support serving uploaded file assets only for local dev (not on Netlify)
    app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));
  }

  if (process.env.NODE_ENV !== 'production' && !forServerless) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else if (!forServerless) {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}

async function startServer() {
  await setupApp(false);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`University Marketing Portal listening on port ${PORT}`);
  });
}

// Only start the server if this file is executed directly (not imported)
const isMainModule = process.argv[1] && process.argv[1].includes('server');
if (isMainModule) {
  startServer();
}

export { app };
