import React, { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';

export interface ColumnDefinition {
  header: string;
  accessor: string;
  render?: (row: any) => React.ReactNode;
}

interface DataTableProps {
  columns: ColumnDefinition[];
  data: any[];
  isLoading?: boolean;
  emptyMessage?: string;
}

export default function DataTable({ columns, data, isLoading, emptyMessage = 'No data available' }: DataTableProps) {
  const { t } = useLanguage();
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Reset pagination on data array change
  useEffect(() => {
    setCurrentPage(1);
  }, [data]);

  const totalItems = data.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedData = data.slice(startIndex, startIndex + itemsPerPage);

  return (
    <div className="w-full">
      {/* A. Desktop Tables Layout (>= 768px: md breakpoint) */}
      <div className="hidden md:block w-full overflow-hidden bg-white border border-border-color rounded-[10px] shadow-lvl1">
        <div className="w-full overflow-x-auto min-w-full inline-block align-middle">
          <table className="min-w-full table-auto">
            <thead className="bg-surface-blue">
              <tr>
                {columns.map((col, idx) => (
                  <th
                    key={idx}
                    scope="col"
                    className="px-6 py-[14px] text-left font-sans text-[12px] font-bold text-text-muted uppercase tracking-[0.06em]"
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white">
              {isLoading ? (
                // 5 skeleton rows under loading state
                Array.from({ length: 5 }).map((_, rIdx) => (
                  <tr key={rIdx} className="border-b border-border-color/40 bg-white even:bg-row-alt">
                    {columns.map((_, cIdx) => (
                      <td key={cIdx} className="px-6 py-[16px]">
                        <div className="h-[14px] bg-slate-200/80 rounded-[4px] w-[80%] animate-pulse"></div>
                      </td>
                    ))}
                  </tr>
                ))
              ) : paginatedData.length === 0 ? (
                // Empty list state spanning all columns
                <tr>
                  <td colSpan={columns.length} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center justify-center gap-1.5 py-6">
                      <span className="font-sans text-[14px] text-text-muted">{emptyMessage}</span>
                    </div>
                  </td>
                </tr>
              ) : (
                // Rendered data rows
                paginatedData.map((row, rIdx) => (
                  <tr 
                    key={row.id || rIdx} 
                    className="bg-white even:bg-row-alt border-b border-border-color/40 hover:bg-surface-blue transition-colors duration-100"
                  >
                    {columns.map((col, cIdx) => (
                      <td key={cIdx} className="px-6 py-[16px] font-sans text-[14px] text-text-primary">
                        {col.render ? col.render(row) : row[col.accessor]}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* B. Mobile/Tablet Responsive Cards Layout (< 768px: md breakpoint) */}
      <div className="block md:hidden flex flex-col gap-4">
        {isLoading ? (
          // Shimmer loaders for mobile cards
          Array.from({ length: 3 }).map((_, rIdx) => (
            <div key={rIdx} className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm animate-pulse space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-slate-100 shrink-0"></div>
                <div className="space-y-2 flex-grow animate-pulse">
                  <div className="h-4 bg-slate-100 rounded w-1/3"></div>
                  <div className="h-3 bg-slate-100 rounded w-1/2"></div>
                </div>
              </div>
              <div className="h-px bg-slate-100/80"></div>
              <div className="space-y-2 animate-pulse">
                <div className="h-3 bg-slate-100 rounded w-3/4"></div>
                <div className="h-3 bg-slate-100 rounded w-2/3"></div>
              </div>
            </div>
          ))
        ) : paginatedData.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center text-sm font-semibold text-slate-400 shadow-sm">
            {emptyMessage}
          </div>
        ) : (
          paginatedData.map((row, rIdx) => {
            const primaryColumn = columns[0];
            const actionColumn = columns.find(col => col.accessor === 'actions' || col.header?.toLowerCase().includes('action'));
            const detailColumns = columns.filter(col => col !== primaryColumn && col !== actionColumn);

            return (
              <div
                key={row.id || rIdx}
                className="bg-white border border-slate-200/85 rounded-2xl shadow-sm hover:shadow-md transition-all duration-200 flex flex-col overflow-hidden max-w-full"
              >
                {/* Header Section */}
                <div className="p-4 bg-slate-50/50 border-b border-slate-100 flex items-center justify-between gap-3 min-h-[52px]">
                  <div className="text-sm font-bold text-slate-800 truncate max-w-full flex items-center gap-3">
                    {primaryColumn.render ? primaryColumn.render(row) : <span className="truncate">{row[primaryColumn.accessor]}</span>}
                  </div>
                </div>

                {/* Info List Section */}
                <div className="p-4 flex flex-col gap-3">
                  {detailColumns.map((col, idx) => (
                    <div key={idx} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 border-b border-slate-100/45 pb-2.5 last:border-0 last:pb-0">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{col.header}</span>
                      <div className="text-xs font-semibold text-slate-600 sm:text-right leading-relaxed shrink-0">
                        {col.render ? col.render(row) : row[col.accessor]}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Actions Footer Section */}
                {actionColumn && (
                  <div className="mt-auto px-4 py-3.5 bg-slate-50/30 border-t border-slate-100 flex items-center justify-end gap-3 min-h-[56px] select-none">
                    {actionColumn.render ? (
                      <div className="flex items-center gap-2.5 justify-end w-full touch-manipulation">
                        {actionColumn.render(row)}
                      </div>
                    ) : (
                      <span className="text-xs font-bold text-slate-500">{row[actionColumn.accessor]}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* C. Interactive Pagination Component for DataTable */}
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-6 pt-4 border-t border-slate-100 select-none">
          <span className="text-xs font-semibold text-slate-400">
            {t('Showing')} <span className="font-bold text-slate-700">{startIndex + 1}</span> {t('to')}{' '}
            <span className="font-bold text-slate-700">{Math.min(currentPage * itemsPerPage, totalItems)}</span> {t('of')}{' '}
            <span className="font-bold text-slate-700">{totalItems}</span> {t('entries')}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(1)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-xs font-bold text-slate-600 rounded-lg shadow-sm transition-all cursor-pointer"
            >
              {t('First')}
            </button>
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
              className="px-2.5 py-1.5 bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-xs font-bold text-slate-600 rounded-lg shadow-sm transition-all cursor-pointer"
            >
              {t('Previous')}
            </button>
            
            {Array.from({ length: totalPages }).map((_, idx) => {
              const page = idx + 1;
              if (page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1) {
                return (
                  <button
                    key={page}
                    onClick={() => setCurrentPage(page)}
                    className={`w-8 h-8 rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer border ${
                      currentPage === page
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {page}
                  </button>
                );
              }
              if (page === 2 || page === totalPages - 1) {
                return <span key={page} className="text-xs text-slate-400 px-1 font-bold">...</span>;
              }
              return null;
            })}

            <button
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
              className="px-2.5 py-1.5 bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-xs font-bold text-slate-600 rounded-lg shadow-sm transition-all cursor-pointer"
            >
              {t('Next')}
            </button>
            <button
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(totalPages)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-xs font-bold text-slate-600 rounded-lg shadow-sm transition-all cursor-pointer"
            >
              {t('Last')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
