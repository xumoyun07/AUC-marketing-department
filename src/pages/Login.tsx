import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, Loader2, Compass } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { useLanguage } from '../context/LanguageContext';
import FormField from '../components/FormField';

export default function LoginPage() {
  const { login } = useAuth();
  const { success } = useToast();
  const { t, language, setLanguage } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  // Validation and process state loaders
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Secondary verification modal states
  const [showIdentificationModal, setShowIdentificationModal] = useState(false);
  const [identificationPassword, setIdentificationPassword] = useState('');
  const [identificationError, setIdentificationError] = useState<string | null>(null);
  const [isVerifyingIdentification, setIsVerifyingIdentification] = useState(false);

  // Extract redirection target path
  const from = location.state?.from?.pathname || '/dashboard';

  const validate = () => {
    let isValid = true;
    setEmailError(null);
    setPasswordError(null);

    // Validate email
    if (!email) {
      setEmailError(t('Email is required'));
      isValid = false;
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      setEmailError(t('Please enter a valid email address'));
      isValid = false;
    }

    // Validate password
    if (!password) {
      setPasswordError(t('Password is required'));
      isValid = false;
    } else if (password.length < 1) {
      setPasswordError(t('Password cannot be empty'));
      isValid = false;
    }

    return isValid;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await login(email, password);
      if (res && res.require_identification) {
        setShowIdentificationModal(true);
        setIsSubmitting(false);
        return;
      }
      navigate(from, { replace: true });
    } catch (err: any) {
      setErrorMessage(
        err.response?.data?.message || err.message || t('Unable to connect to the server. Please verify your internet connection.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleIdentificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identificationPassword) {
      setIdentificationError(t('Identification password is required'));
      return;
    }

    setIsVerifyingIdentification(true);
    setIdentificationError(null);

    try {
      const res = await login(email, password, identificationPassword);
      if (res && res.require_identification) {
        setIdentificationError(t('Invalid identification password'));
      } else {
        setShowIdentificationModal(false);
        success(t('Identification verified successfully!'));
        navigate(from, { replace: true });
      }
    } catch (err: any) {
      setIdentificationError(
        err.response?.data?.message || err.message || t('Invalid identification password')
      );
    } finally {
      setIsVerifyingIdentification(false);
    }
  };

  return (
    <div 
      className="min-h-screen w-full flex bg-primary-navy relative overflow-y-auto"
      style={{
        backgroundImage: 'repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.03) 0px, rgba(255, 255, 255, 0.03) 2px, transparent 2px, transparent 20px)'
      }}
    >
      {/* Floating Language Selector Toggle on Login Page */}
      <div className="absolute top-4 right-4 z-50 flex items-center bg-white/15 backdrop-blur-md border border-white/20 rounded-[8px] p-0.5 shadow-lvl1 md:bg-white/90 md:border-border-color">
        <button
          onClick={() => setLanguage('en')}
          className={`px-3 py-1.5 text-[10px] font-bold rounded-[6px] transition-all cursor-pointer leading-none ${
            language === 'en'
              ? 'bg-secondary-blue text-white shadow-sm'
              : 'text-white/85 hover:text-white md:text-text-muted md:hover:text-text-primary'
          }`}
        >
          EN
        </button>
        <button
          onClick={() => setLanguage('ms')}
          className={`px-3 py-1.5 text-[10px] font-bold rounded-[6px] transition-all cursor-pointer leading-none ${
            language === 'ms'
              ? 'bg-secondary-blue text-white shadow-sm'
              : 'text-white/85 hover:text-white md:text-text-muted md:hover:text-text-primary'
          }`}
        >
          MS
        </button>
      </div>

      {/* 1. Left decorative panel (45% width, hidden on mobile < 768px) */}
      <div className="hidden md:flex md:w-[45%] flex-col justify-center items-center p-12 text-white relative select-none shrink-0">
        <div className="flex flex-col text-left max-w-sm select-none w-full">
          {/* Header Row: Logo on the left of ALFA University College text block */}
          <div className="flex items-center gap-4 pl-[35px] ml-0">
            {/* Authentic ALFA University College brand visual logo - 80px x 80px */}
            <svg className="w-[80px] h-[80px] shrink-0 fill-current text-white" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M50 12 L15 80 L35 70 L50 42 Z" opacity="0.95" />
              <path d="M50 12 L85 80 L65 70 L50 42 Z" opacity="0.75" />
              <path d="M15 80 L35 70 L65 70 L85 80 L50 78 Z" opacity="0.85" />
            </svg>
            <div className="flex flex-col">
              <h2 className="font-serif text-[40px] font-bold text-white leading-none uppercase tracking-wider">
                ALFA
              </h2>
              <p className="font-sans text-[11px] font-bold text-white/85 uppercase tracking-widest mt-1.5 leading-none">
                UNIVERSITY COLLEGE
              </p>
            </div>
          </div>

          <div className="h-px w-full bg-white/20 my-4"></div>

          <p className="font-sans text-[13px] text-white/70 leading-normal pl-[43px] ml-0">
            {t('Internal Platform · Marketing Department')}
          </p>
        </div>
      </div>

      {/* 2. Right panel — Login Form (55% width, or 100% on small viewports) */}
      <div className="w-full md:w-[55%] flex items-center justify-center p-4 sm:p-8 md:p-12 bg-transparent md:bg-white">
        <div className="w-full max-w-[420px] flex flex-col bg-white/95 backdrop-blur-md rounded-2xl border border-white/20 shadow-xl p-6 sm:p-10 md:bg-transparent md:backdrop-blur-none md:rounded-none md:border-0 md:shadow-none md:p-0 animate-fade-in">
          
          {/* Compact brand logo for smaller viewports (smartphones & tablets) */}
          <div className="flex items-center gap-3.5 mb-6 md:hidden select-none">
            <svg className="w-[52px] h-[52px] shrink-0 fill-current text-primary-navy" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M50 12 L15 80 L35 70 L50 42 Z" opacity="0.95" />
              <path d="M50 12 L85 80 L65 70 L50 42 Z" opacity="0.75" />
              <path d="M15 80 L35 70 L65 70 L85 80 L50 78 Z" opacity="0.85" />
            </svg>
            <div className="flex flex-col">
              <h2 className="font-serif text-[26px] font-bold text-primary-navy leading-none uppercase tracking-wider">
                ALFA
              </h2>
              <p className="font-sans text-[8.5px] font-bold text-primary-navy/85 uppercase tracking-widest mt-1.2 leading-none">
                UNIVERSITY COLLEGE
              </p>
            </div>
          </div>
          
          <h1 className="font-serif text-[26px] font-bold text-primary-navy leading-tight">
            {t('Welcome Back')}
          </h1>
          <p className="font-sans text-[14px] text-text-muted mt-1.5 leading-none">
            {t('Sign in to your account')}
          </p>

          <div className="h-[28px]"></div> {/* Vertical gap before first form field */}

          {/* General Request Error Alert Message (same as toast error style: red left border) */}
          {errorMessage && (
            <div 
              id="login-error-alert" 
              className="p-4 mb-5 bg-white border-l-4 border-danger-crimson shadow-lvl2 rounded-[8px] text-text-primary text-[14px] flex items-start gap-2.5 leading-relaxed"
            >
              <span className="text-danger-crimson font-medium">⚠️ {errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <FormField label={t('Email Address')} required error={emailError}>
              <input
                id="email"
                type="email"
                disabled={isSubmitting}
                placeholder="name@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-[44px] px-3 bg-white border border-border-color focus:border-secondary-blue rounded-[6px] text-[14px] text-text-primary outline-none transition-all placeholder:text-text-muted focus:ring-3 focus:ring-secondary-blue/15 shadow-sm"
              />
            </FormField>

            <FormField label={t('Password')} required error={passwordError}>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  disabled={isSubmitting}
                  placeholder="&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-[44px] pl-3 pr-10 bg-white border border-border-color focus:border-secondary-blue rounded-[6px] text-[14px] text-text-primary outline-none transition-all placeholder:text-text-muted focus:ring-3 focus:ring-secondary-blue/15 shadow-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-text-muted hover:text-text-primary cursor-pointer"
                >
                  {showPassword ? <EyeOff size={18} className="text-text-muted" /> : <Eye size={18} className="text-text-muted" />}
                </button>
              </div>
            </FormField>

            <div className="h-2"></div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-[46px] bg-primary-navy hover:bg-opacity-90 disabled:opacity-50 text-white font-sans text-[14px] font-semibold rounded-[6px] transition-all hover:-translate-y-[1px] hover:shadow-lvl2 active:scale-100 flex items-center justify-center gap-2 cursor-pointer leading-none"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className="animate-spin text-white" />
                </>
              ) : (
                t('Sign In')
              )}
            </button>
          </form>

          {/* Mobile bottom branding footnote */}
          <div className="mt-8 pt-4 border-t border-border-color/40 text-center md:hidden">
            <p className="font-sans text-[11px] text-text-muted select-none">
              {t('Internal Platform · Marketing Department')}
            </p>
          </div>
        </div>
      </div>

      {showIdentificationModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-2xl p-8 max-w-md w-full mx-4 relative overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex flex-col items-center text-center">
              <div className="p-3.5 bg-amber-50 border border-amber-100 rounded-full text-amber-600 mb-4 shadow-sm">
                <Lock size={28} className="animate-pulse" />
              </div>
              <h3 className="font-serif text-[22px] font-bold text-slate-800 leading-tight">
                {t('Secondary Verification')}
              </h3>
              <p className="font-sans text-[13.5px] text-slate-500 mt-2 leading-relaxed">
                {t('This highly secured account requires an additional identification password to grant access.')}
              </p>
            </div>

            {identificationError && (
              <div className="p-3.5 bg-rose-50 border-l-4 border-rose-500 text-[13px] text-rose-700 font-semibold rounded-r-[6px] mt-4 shadow-sm text-left w-full">
                ⚠️ {identificationError}
              </div>
            )}

            <form onSubmit={handleIdentificationSubmit} className="mt-5 flex flex-col gap-4 w-full">
              <FormField label={t('Identification Password')} required>
                <input
                  id="ident-pass"
                  type="password"
                  autoFocus
                  disabled={isVerifyingIdentification}
                  placeholder="••••••••"
                  value={identificationPassword}
                  onChange={(e) => setIdentificationPassword(e.target.value)}
                  className="w-full h-[44px] px-3 bg-white border border-border-color focus:border-secondary-blue rounded-[6px] text-[14px] text-text-primary outline-none transition-all placeholder:text-text-muted focus:ring-3 focus:ring-secondary-blue/15 shadow-sm font-mono"
                />
              </FormField>

              <div className="flex gap-3.5 mt-2 w-full">
                <button
                  type="button"
                  onClick={() => {
                    setShowIdentificationModal(false);
                    setIdentificationPassword('');
                    setIdentificationError(null);
                  }}
                  className="flex-1 h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-[6px] transition-all text-[14px] cursor-pointer"
                >
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isVerifyingIdentification}
                  className="flex-1 h-[44px] bg-primary-navy hover:bg-opacity-90 disabled:opacity-50 text-white font-semibold rounded-[6px] transition-all text-[14px] flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isVerifyingIdentification ? (
                    <Loader2 size={16} className="animate-spin text-white" />
                  ) : (
                    t('Verify')
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
