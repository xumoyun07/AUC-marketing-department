import React, { useRef, useState } from 'react';
import { Upload, X, Loader2, Camera } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../api/client';
import { useToast } from './Toast';

interface ImageUploadProps {
  label: string;
  photoUrl: string | null | undefined;
  onChange: (url: string | null) => void;
  disabled?: boolean;
}

export default function ImageUpload({ label, photoUrl, onChange, disabled }: ImageUploadProps) {
  const { t } = useLanguage();
  const { error, success } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [localPreview, setLocalPreview] = useState<string | null>(photoUrl || null);

  React.useEffect(() => {
    setLocalPreview(photoUrl || null);
  }, [photoUrl]);

  const optimizeAndAdjustImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.src = objectUrl;
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const canvas = document.createElement('canvas');
        const size = 400;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context not available'));
          return;
        }

        // Calculate center-crop dimensions (cover behavior)
        const srcW = img.width;
        const srcH = img.height;
        let cropW = srcW;
        let cropH = srcH;
        let cropX = 0;
        let cropY = 0;

        if (srcW > srcH) {
          cropW = srcH;
          cropX = (srcW - srcH) / 2;
        } else {
          cropH = srcW;
          cropY = (srcH - srcW) / 2;
        }

        // Apply professional lighting/stylization filter to the 2D context
        ctx.filter = 'brightness(1.02) contrast(1.04) saturate(0.96)';
        
        // Draw image onto canvas
        ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, size, size);

        // Perform color tone adjustments for professional "studio skin tones" and "cool shadows"
        try {
          const imgData = ctx.getImageData(0, 0, size, size);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            let r = d[i];
            let g = d[i+1];
            let b = d[i+2];

            // Normalize skin-tone parameters: warmth alignment
            if (r > 95 && r > g && g > b) {
              // Increase warmth of skin slightly for natural studio light
              d[i] = Math.min(255, r * 1.01);
              d[i+1] = Math.min(255, g * 1.005);
            } else {
              // Cool shadow optimization: neutralize yellow cast in dark and grey regions
              if (r < 75 && g < 75 && b < 75) {
                d[i+2] = Math.min(255, b * 1.02);
              }
            }
          }
          ctx.putImageData(imgData, 0, 0);
        } catch (e) {
          console.warn('Manual pixel corrections skipped:', e);
        }

        // WebP format first (outstanding quality and tiny footprint, well under 100 KB)
        try {
          const webpData = canvas.toDataURL('image/webp', 0.85);
          if (webpData && webpData.startsWith('data:image/webp')) {
            resolve(webpData);
            return;
          }
        } catch (_) {}

        // Fallback to absolute standard JPEG
        const jpegData = canvas.toDataURL('image/jpeg', 0.85);
        resolve(jpegData);
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error(t('Failed to load image file')));
      };
    });
  };

  const processFile = async (file: File) => {
    // 1. Validate file format (JPG, PNG, WebP)
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      error(t('Unsupported file format. Please upload a JPG, PNG or WebP image.'));
      return;
    }

    // 2. Validate maximum file size (5MB)
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      error(t('File is too large. Maximum allowed size is 5MB.'));
      return;
    }

    setUploading(true);

    try {
      // Apply professional canvas-based auto-grading & 400x400 center-cropping
      const optimizedBase64 = await optimizeAndAdjustImage(file);
      
      // Update local preview
      setLocalPreview(optimizedBase64);
      
      // Send secure request to backend
      const { data } = await api.post('/upload', { base64Data: optimizedBase64 });
      
      if (data && data.success) {
        onChange(data.url);
        success(t('Photo processed and uploaded successfully!'));
      } else {
        throw new Error(data.message || t('Could not verify upload metadata.'));
      }
    } catch (err: any) {
      setLocalPreview(photoUrl || null);
      error(err.response?.data?.message || err.message || t('Internal security checks failed or connection expired during transfer.'));
    } finally {
      setUploading(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const handleClearImage = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setLocalPreview(null);
    onChange(null);
  };

  const triggerSelect = () => {
    if (!disabled && !uploading && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider select-none">
        {label}
      </span>

      <div
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        onClick={triggerSelect}
        className={`relative flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-6 transition-all duration-200 cursor-pointer ${
          dragActive
            ? 'border-indigo-500 bg-indigo-50/50'
            : localPreview
            ? 'border-slate-200 hover:border-slate-300 bg-slate-50'
            : 'border-slate-200/90 hover:border-indigo-400 hover:bg-slate-50/50'
        } ${disabled || uploading ? 'opacity-70 cursor-not-allowed pointer-events-none' : ''}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleInputChange}
          disabled={disabled || uploading}
        />

        {uploading ? (
          <div className="flex flex-col items-center gap-2.5 py-4">
            <Loader2 size={32} className="text-indigo-600 animate-spin" />
            <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">
              {t('Uploading securely...')}
            </span>
          </div>
        ) : localPreview ? (
          <div className="relative group w-44 h-44 rounded-xl overflow-hidden shadow-md shadow-slate-100/85 border border-slate-900/10 bg-white self-center transition-transform hover:scale-[1.02] duration-200">
            <img
              src={localPreview}
              alt={t('Uploaded photo')}
              className="w-full h-full object-cover filter brightness-[1.01] contrast-[1.03]"
              referrerPolicy="no-referrer"
            />
            
            <button
              type="button"
              onClick={handleClearImage}
              className="absolute top-2 right-2 bg-slate-900/85 hover:bg-rose-600 text-white rounded-full p-1.5 transition-all outline-none focus:scale-110 active:scale-95 z-10"
              title={t('Remove image')}
            >
              <X size={14} />
            </button>
            
            <div className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 text-white text-xs font-bold backdrop-blur-[1px]">
              <Camera size={18} className="mr-1.5" />
              {t('Change photo')}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center gap-2.5 py-3 select-none">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-1">
              <Upload size={22} />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-700 tracking-tight">
                {t('Drag & drop your photo or click to browse')}
              </p>
              <p className="text-[10px] text-slate-400 font-semibold mt-1">
                {t('Supports: JPG, PNG, WebP — Max. 5 MB')}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
