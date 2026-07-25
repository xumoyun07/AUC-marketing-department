import React, { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  title: string;
  breadcrumbs: BreadcrumbItem[];
  badge?: {
    text: string;
    variant: 'gold' | 'blue' | 'slate';
  };
  actions?: ReactNode;
}

export default function PageHeader({ title, breadcrumbs, badge, actions }: PageHeaderProps) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col md:flex-row md:items-center md:justify-between justify-start gap-4 mb-10 pb-4 border-b border-border-color select-none">
      <div className="flex flex-col gap-2">
        {/* Title and Pill Badge */}
        <div className="flex items-center flex-wrap">
          <h1 className="font-serif text-[28px] font-bold text-primary-navy leading-tight">
            {t(title)}
          </h1>
          {badge && (
            <span
              className={`ml-2 px-3 py-1 font-sans text-[11px] font-bold leading-none tracking-[0.04em] uppercase rounded-full shadow-lvl0 ${
                badge.variant === 'gold'
                  ? 'bg-gold text-white'
                  : 'bg-secondary-blue text-white'
              }`}
            >
              {t(badge.text)}
            </span>
          )}
        </div>

        {/* Dynamic Breadcrumbs */}
        <nav aria-label="Breadcrumb">
          <ol className="flex items-center flex-wrap gap-1 font-sans text-[12px] text-text-muted leading-tight">
            {breadcrumbs.map((bc, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <li key={idx} className="flex items-center gap-1">
                  {idx > 0 && <span className="text-text-muted px-1">/</span>}
                  {isLast || !bc.href ? (
                    <span className="text-text-muted font-normal">{t(bc.label)}</span>
                  ) : (
                    <Link
                      to={bc.href}
                      className="text-text-muted hover:text-secondary-blue font-normal transition-colors"
                    >
                      {t(bc.label)}
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      {/* Button / Action actions block */}
      {actions && (
        <div className="flex items-center gap-3 shrink-0 self-start md:self-center">
          {actions}
        </div>
      )}
    </div>
  );
}
