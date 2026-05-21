'use strict';
const multer = require('multer');
const path   = require('path');
const fs     = require('fs');
const { v4: uuidv4 } = require('uuid');

const PHOTOS_DIR = path.join(__dirname, '../../uploads/photos');
const DOCS_DIR   = path.join(__dirname, '../../uploads/docs');

[PHOTOS_DIR, DOCS_DIR].forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });

const PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const DOC_MIMES   = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.ms-excel',
];
const DOC_EXTS = ['.pdf', '.docx', '.xlsx', '.doc', '.xls'];

const PROFILE_PHOTO_MAX = 2  * 1024 * 1024;
const FIELD_PHOTO_MAX   = 5  * 1024 * 1024;
const DOC_MAX           = 20 * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (DOC_EXTS.includes(ext) || DOC_MIMES.includes(file.mimetype)) {
      return cb(null, DOCS_DIR);
    }
    cb(null, PHOTOS_DIR);
  },
  filename: (req, file, cb) => {
    cb(null, uuidv4() + path.extname(file.originalname).toLowerCase());
  }
});

const uploadAny = multer({ storage, limits: { fileSize: DOC_MAX } }).any();

// fieldType: 'profile_photo' | 'photo' | 'document'
function validateFieldFile(file, fieldType) {
  if (fieldType === 'profile_photo') {
    if (!PHOTO_MIMES.includes(file.mimetype)) return 'Only JPEG, PNG or WebP images allowed.';
    if (file.size > PROFILE_PHOTO_MAX) return 'Max 2 MB.';
    return null;
  }
  if (fieldType === 'photo') {
    if (!PHOTO_MIMES.includes(file.mimetype)) return 'Only JPEG, PNG or WebP images allowed.';
    if (file.size > FIELD_PHOTO_MAX) return 'Max 5 MB.';
    return null;
  }
  if (fieldType === 'document') {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!DOC_MIMES.includes(file.mimetype) && !DOC_EXTS.includes(ext)) {
      return 'Only PDF, DOCX, XLSX files allowed.';
    }
    if (file.size > DOC_MAX) return 'Max 20 MB.';
    return null;
  }
  return null;
}

function deleteUploadedFile(urlPath) {
  if (!urlPath || typeof urlPath !== 'string') return;
  try {
    let filePath;
    if (urlPath.startsWith('/uploads/docs/')) {
      filePath = path.join(DOCS_DIR, path.basename(urlPath));
    } else if (urlPath.startsWith('/uploads/photos/')) {
      filePath = path.join(PHOTOS_DIR, path.basename(urlPath));
    } else return;
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
}

function fileUrl(file) {
  const ext = path.extname(file.filename).toLowerCase();
  if (DOC_EXTS.includes(ext)) return '/uploads/docs/' + file.filename;
  return '/uploads/photos/' + file.filename;
}

module.exports = { uploadAny, validateFieldFile, deleteUploadedFile, fileUrl, PHOTOS_DIR, DOCS_DIR };
