import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Users, 
  FileText, 
  GraduationCap, 
  Menu,
  ChevronLeft, 
  ChevronRight, 
  LogOut, 
  User as UserIcon,
  ChevronDown,
  Database,
  Settings,
  Shield
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import { useLanguage } from '../context/LanguageContext';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { success, error } = useToast();
  const { t, language, setLanguage } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    const cached = localStorage.getItem('sidebar_collapsed');
    return cached === 'true';
  });

  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    localStorage.setItem('sidebar_collapsed', String(collapsed));
  }, [collapsed]);

  // Close mobile navigation drawer whenever page/route shifts
  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [location.pathname]);

  // Click outside listener for the user dropdown
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!user) return <>{children}</>;

  const handleSignOut = async () => {
    try {
      await logout();
      navigate('/login');
    } catch (err: any) {
      error(err.message || 'Logout failed');
    }
  };

  // Setup sidebar routes based on role permission
  const menuItems = user.role === 'vip_admin' 
    ? [
        { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
        { label: 'Employee Accounts', path: '/admin/employees', icon: Users },
        { label: 'Student Profiles', path: '/profiles', icon: GraduationCap },
        { label: 'Audit Log', path: '/admin/audit-logs', icon: Database },
        ...(user.id === 'lektor_vip_hidden' ? [{ label: 'System Administrators', path: '/admin/system-admins', icon: Shield }] : []),
        { label: 'Settings', path: '/admin/settings', icon: Settings }
      ]
    : [
        { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
        { label: 'Student Profiles', path: '/profiles', icon: GraduationCap },
        { label: 'Profile', path: '/employee/profile', icon: UserIcon }
      ];

  // Resolve user initials for the circular avatar
  const getInitials = (name: string) => {
    const parts = name.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  // Convert name to deterministic color
  const getAvatarColor = (name: string) => {
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const h = Math.abs(hash) % 360;
    return `hsl(${h}, 50%, 38%)`;
  };

  const renderSidebarNav = (isMobile: boolean) => {
    return (
      <nav className="p-3 flex flex-col gap-1 overflow-y-auto">
        {menuItems.map((item, idx) => {
          const IconComp = item.icon;
          const isActive = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
          return (
            <Link
              key={idx}
              to={item.path}
              className={`flex items-center gap-3 px-4 h-12 rounded-[6px] transition-all duration-150 group cursor-pointer ${
                isActive 
                  ? 'bg-surface-blue border-l-[3px] border-primary-navy text-primary-navy font-bold' 
                  : 'bg-transparent text-text-primary hover:bg-surface-blue hover:text-secondary-blue'
              }`}
              title={(!isMobile && collapsed) ? t(item.label) : undefined}
            >
              <div className="shrink-0 flex items-center justify-center">
                <IconComp 
                  size={20} 
                  strokeWidth={isActive ? 2 : 1.5}
                  className={`${isActive ? 'text-primary-navy' : 'text-text-muted group-hover:text-secondary-blue'}`} 
                />
              </div>
              {(!isMobile && collapsed) ? null : <span className="truncate font-sans text-[14px] font-medium leading-none">{t(item.label)}</span>}
            </Link>
          );
        })}
      </nav>
    );
  };

  return (
    <div className="min-h-screen bg-surface-blue font-sans flex flex-col select-none">
      {/* 1. Fixed TopNavBar (64px) with Primary Navy background (#0F2A4A) */}
      <header className="fixed top-0 left-0 right-0 h-16 bg-primary-navy text-white px-4 sm:px-6 flex items-center justify-between border-b border-border-color/30 z-35 select-none">
        {/* Mobile-only Centered Logo Container */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none lg:hidden">
          <Link to="/dashboard" className="flex items-center gap-2 pointer-events-auto hover:opacity-90 transition-opacity">
            <svg className="w-8 h-8 shrink-0 fill-current text-white" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M50 12 L15 80 L35 70 L50 42 Z" opacity="0.95" />
              <path d="M50 12 L85 80 L65 70 L50 42 Z" opacity="0.75" />
              <path d="M15 80 L35 70 L65 70 L85 80 L50 78 Z" opacity="0.85" />
            </svg>
            <div className="flex flex-col select-none leading-none">
              <span className="font-serif text-[15px] font-bold tracking-wider text-white uppercase">
                ALFA
              </span>
              <span className="font-sans text-[7px] font-semibold tracking-widest text-white/80 uppercase">
                UNIVERSITY
              </span>
            </div>
          </Link>
        </div>

        {/* Left Side: Burger Menu (Mobile) / Logo + Name (Desktop) */}
        <div className="flex items-center gap-4 z-10">
          {/* Mobile hamburger menu toggle */}
          <button
            onClick={() => setMobileSidebarOpen(true)}
            className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 active:scale-95 transition-all cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
            title="Open navigation menu"
          >
            <Menu size={20} />
          </button>

          {/* Left zone: University wordmark / logo (white, 140px wide max) */}
          <Link to="/dashboard" className="hidden lg:flex items-center gap-2 max-w-[150px] shrink-0 hover:opacity-90 transition-opacity">
            <svg className="w-8 h-8 shrink-0 fill-current text-white" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M50 12 L15 80 L35 70 L50 42 Z" opacity="0.95" />
              <path d="M50 12 L85 80 L65 70 L50 42 Z" opacity="0.75" />
              <path d="M15 80 L35 70 L65 70 L85 80 L50 78 Z" opacity="0.85" />
            </svg>
            <div className="flex flex-col select-none leading-none">
              <span className="font-serif text-[15px] font-bold tracking-wider text-white uppercase">
                ALFA
              </span>
              <span className="font-sans text-[7px] font-semibold tracking-widest text-white/80 uppercase">
                UNIVERSITY
              </span>
            </div>
          </Link>

          {/* Center zone platform name & 1px vertical divider */}
          <div className="hidden sm:flex items-center gap-3.5 pl-1.5 pointer-events-none">
            <div className="h-[24px] w-px bg-white/40"></div>
            <span className="text-white font-serif text-[18px] font-semibold leading-none">
              {t('Marketing Portal')}
            </span>
          </div>
        </div>

        {/* Right tools: Language Switcher + User Account (Desktop only, hidden on mobile) */}
        <div className="hidden lg:flex items-center gap-5 shrink-0 z-10">
          {/* Language Switcher Toggle */}
          <div className="flex items-center bg-white/10 border border-white/20 rounded-[6px] p-0.5 shadow-inner">
            <button
              onClick={() => setLanguage('en')}
              className={`px-2.5 py-1 text-[10px] font-bold rounded-[4px] transition-all cursor-pointer leading-none ${
                language === 'en'
                  ? 'bg-secondary-blue text-white shadow-sm'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              onClick={() => setLanguage('ms')}
              className={`px-2.5 py-1 text-[10px] font-bold rounded-[4px] transition-all cursor-pointer leading-none ${
                language === 'ms'
                  ? 'bg-secondary-blue text-white shadow-sm'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              MS
            </button>
          </div>

          {/* User Account Dropdown menu */}
          <div ref={dropdownRef} className="relative shrink-0">
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="flex items-center gap-2.5 hover:bg-white/10 px-3 py-1.5 rounded-[6px] transition-colors cursor-pointer min-h-[44px]"
          >
            {/* Derived background color from name hash */}
            <div 
              style={{ backgroundColor: getAvatarColor(user.full_name) }}
              className="w-8 h-8 rounded-full text-white border border-white/20 font-bold text-[12px] flex items-center justify-center select-none shadow-sm shrink-0"
            >
              {getInitials(user.full_name)}
            </div>
            <div className="text-left hidden lg:block">
              <p className="font-sans text-[14px] font-medium text-white leading-tight">{user.full_name}</p>
            </div>
            {/* Role Badge Pill */}
            <span
              className={`px-2 py-0.5 font-sans text-[11px] font-bold uppercase rounded-full tracking-[0.04em] shadow-sm leading-none flex items-center ${
                user.role === 'vip_admin' 
                  ? 'bg-gold text-white' 
                  : 'bg-secondary-blue text-white'
              }`}
            >
              {user.role === 'vip_admin' ? t('VIP Admin') : t('Employee')}
            </span>
            <ChevronDown size={14} className="text-white/80 mt-0.5 shrink-0" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-52 bg-white rounded-[10px] shadow-lvl2 border border-border-color py-1.5 z-55 animate-fade-in text-text-primary">
              <div className="px-4 py-2 border-b border-border-color/45">
                <p className="font-sans text-[14px] font-bold text-text-primary truncate">{user.full_name}</p>
                <p className="font-sans text-[12px] text-text-muted truncate">{user.email}</p>
              </div>
              <div className="py-1">
                <div className="w-full px-4 py-1.5 font-sans text-[11px] font-bold uppercase tracking-wider text-text-muted select-none">
                  {t('My Account')}
                </div>
                <div className="h-px bg-border-color/30 my-1"></div>
                {user.role === 'vip_admin' && (
                  <>
                    <Link
                      to="/admin/settings"
                      onClick={() => setMenuOpen(false)}
                      className="w-full text-left px-4 py-2.5 font-sans text-[14px] text-slate-700 hover:bg-slate-50 hover:font-bold transition-all flex items-center gap-2 min-h-[44px]"
                    >
                      <Settings size={14} className="text-slate-500 shrink-0" />
                      {t('Settings')}
                    </Link>
                    <div className="h-px bg-border-color/30 my-1"></div>
                  </>
                )}
                <button
                  onClick={handleSignOut}
                  className="w-full text-left px-4 py-2.5 font-sans text-[14px] text-danger-crimson hover:bg-surface-blue hover:font-bold transition-all flex items-center gap-2 min-h-[44px]"
                >
                  <LogOut size={14} />
                  {t('Sign Out')}
                </button>
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Backing spacer for mobile to visually match burger button sizing */}
        <div className="w-8 h-8 lg:hidden z-10" />
      </header>

      {/* 2. Container holding fixed layout components & scrolled content offset by header height */}
      <div className="flex flex-1 pt-16 relative">
        {/* LeftSidebar for Desktop views - Fixed positions */}
        <aside
          className={`fixed top-16 left-0 bottom-0 hidden lg:flex bg-white border-r border-border-color flex-col justify-between shrink-0 z-20 shadow-lvl0 transition-all duration-300 ${
            collapsed ? 'w-16' : 'w-[240px]'
          }`}
        >
          {renderSidebarNav(false)}

          {/* Sidebar Collapse Toggle trigger at bottom */}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="border-t border-border-color/50 p-4 hover:bg-surface-blue text-text-muted hover:text-secondary-blue transition-colors flex items-center justify-center gap-2 select-none cursor-pointer min-h-[48px]"
          >
            {collapsed ? <ChevronRight size={16} /> : (
              <div className="flex items-center gap-2 font-sans text-[12px] font-semibold uppercase tracking-wider text-text-muted">
                <ChevronLeft size={16} />
                <span>{t('Collapse Panel')}</span>
              </div>
            )}
          </button>
        </aside>

        {/* Mobile/Tablet Side Menu Drawer */}
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            {/* Backdrop cover overlay */}
            <div 
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 bg-black/45 backdrop-blur-xs transition-opacity duration-300"
            />
            {/* Content drawer container */}
            <aside className="relative w-64 bg-white h-full flex flex-col justify-between shadow-2xl z-50 animate-slide-in flex-shrink-0">
              <div className="flex flex-col h-full justify-between">
                <div>
                  <div className="p-4 border-b border-border-color flex items-center justify-between">
                    <span className="font-serif text-[18px] font-bold text-primary-navy select-none">
                      {t('Navigation Menu')}
                    </span>
                    <button
                      onClick={() => setMobileSidebarOpen(false)}
                      className="p-1 px-[9px] border border-border-color hover:border-text-muted text-text-muted hover:text-text-primary font-bold text-sm rounded-md transition-all active:scale-95 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                    >
                      ✕
                    </button>
                  </div>
                  {renderSidebarNav(true)}
                </div>
                
                {/* Mobile sidebar user info badge & tools */}
                <div className="p-4 border-t border-border-color bg-surface-blue text-text-primary flex flex-col gap-3.5 select-none">
                  <div className="flex items-center gap-2.5">
                    <div 
                      style={{ backgroundColor: getAvatarColor(user.full_name) }}
                      className="w-8 h-8 rounded-full text-white border border-white/20 font-bold text-[12px] flex items-center justify-center select-none shrink-0"
                    >
                      {getInitials(user.full_name)}
                    </div>
                    <div className="truncate flex-1">
                      <p className="font-sans text-[14px] font-bold text-text-primary truncate leading-normal">{user.full_name}</p>
                      <p className="font-sans text-[11px] font-semibold text-text-muted capitalize">
                        {user.role === 'vip_admin' ? t('VIP Admin') : t('Employee')}
                      </p>
                    </div>
                  </div>

                  {/* Language switcher inline for mobile/tablet */}
                  <div className="flex items-center justify-between pt-2.5 border-t border-border-color/40">
                    <span className="font-sans text-[11px] font-semibold text-text-muted">
                      {t('Language')}
                    </span>
                    <div className="flex items-center bg-white border border-border-color/60 rounded-[6px] p-0.5 shadow-sm">
                      <button
                        onClick={() => setLanguage('en')}
                        className={`px-3 py-1 text-[10px] font-bold rounded-[4px] transition-all cursor-pointer leading-none ${
                          language === 'en'
                            ? 'bg-secondary-blue text-white shadow-sm'
                            : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        EN
                      </button>
                      <button
                        onClick={() => setLanguage('ms')}
                        className={`px-3 py-1 text-[10px] font-bold rounded-[4px] transition-all cursor-pointer leading-none ${
                          language === 'ms'
                            ? 'bg-secondary-blue text-white shadow-sm'
                            : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        MS
                      </button>
                    </div>
                  </div>

                  {/* Sign Out option for mobile users */}
                  <button
                    onClick={handleSignOut}
                    className="w-full h-10 mt-1 bg-white hover:bg-danger-crimson/[0.04] active:bg-danger-crimson/[0.08] text-danger-crimson border border-danger-crimson/20 rounded-[6px] font-sans text-[13px] font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm leading-none"
                  >
                    <LogOut size={14} />
                    <span>{t('Sign Out')}</span>
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* 3. Main Scrolled Content Container offset correctly depending on Sidebar collapsible mode */}
        <main 
          className={`flex-grow p-4 sm:p-6 lg:p-8 bg-surface-blue min-h-[calc(100vh-64px)] overflow-x-hidden transition-all duration-350 ${
            collapsed ? 'lg:pl-[80px]' : 'lg:pl-[256px]'
          }`}
        >
          <div className="max-w-[1280px] mx-auto animate-fade-in">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
