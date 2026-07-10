
import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency } from '../utils/formatters';
import {
  buildExpensesCsv,
  createDatedBackupFilename,
  downloadJsonFile,
  exportDatabaseBackup,
  prepareBackupImport,
  PreparedBackupImport,
  restoreDatabaseFromBackup,
} from '../services/backupService';
import {
  Download,
  Key,
  Save,
  FileJson,
  Upload,
  AlertTriangle,
  Database,
  History,
  CheckCircle,
  FileText,
  SlidersHorizontal,
  FolderCheck,
  FolderOpen,
  Sun,
  Moon,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { ensureBrokerageAccounts } from '../utils/brokerageAccounts';
import { useAutosaveState } from '../hooks/useAutosaveState';
import { useTheme } from '../hooks/useTheme';
import {
  AUTOSAVE_FILENAME,
  disableAutosave,
  enableAutosave,
  resumeAutosave,
  saveAutosaveBackupNow,
} from '../services/autosaveService';
import { format } from 'date-fns';

const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;

export const Settings = () => {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<PreparedBackupImport | null>(null);
  const [pendingImportFilename, setPendingImportFilename] = useState('');
  const [status, setStatus] = useState<{type: 'success' | 'error', msg: string} | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const settings = useLiveQuery(() => db.settings.orderBy('id').first());
  const brokerageAccounts = useLiveQuery(() => db.brokerageAccounts.orderBy('sortOrder').toArray());
  const autosave = useAutosaveState();
  const { theme, setTheme } = useTheme();

  // Database stats for the diagnostic view
  const stats = useLiveQuery(async () => {
    return {
      expenses: await db.expenses.count(),
      income: await db.income.count(),
      stocks: await db.stocks.count(),
      assets: await db.assets.count(),
      categories: await db.categories.count(),
    };
  });

  useEffect(() => {
    setApiKeyInput(settings?.stockApiKey || '');
  }, [settings]);

  useEffect(() => {
    if (status) {
      const timer = setTimeout(() => setStatus(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [status]);

  const saveApiKey = async () => {
    if (settings) {
      await db.settings.update(settings.id!, { stockApiKey: apiKeyInput });
      setStatus({ type: 'success', msg: "API Key saved!" });
    }
  };

  // --- FULL SYSTEM EXPORT (Migration Solution) ---
  const exportFullBackup = async () => {
    try {
      const backup = await exportDatabaseBackup(db);
      downloadJsonFile(createDatedBackupFilename('solowealth_backup'), backup);
      setStatus({ type: 'success', msg: "Full system backup generated!" });
    } catch (err) {
      console.error(err);
      setStatus({ type: 'error', msg: "Failed to generate backup." });
    }
  };

  // --- FULL SYSTEM IMPORT (Migration Solution) ---
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        throw new Error('Backup file is too large. Choose a SoloWealth backup under 5 MB.');
      }

      const rawText = await file.text();
      const prepared = prepareBackupImport(JSON.parse(rawText));
      setPendingImport(prepared);
      setPendingImportFilename(file.name);
      setImportModalOpen(true);
    } catch (err) {
      console.error(err);
      setPendingImport(null);
      setPendingImportFilename('');
      setStatus({ type: 'error', msg: err instanceof Error ? err.message : 'Invalid backup file format.' });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const performImport = async () => {
    if (!pendingImport) return;

    try {
      const safetyBackup = await exportDatabaseBackup(db);
      downloadJsonFile(createDatedBackupFilename('solowealth_pre_restore_backup'), safetyBackup);
      await restoreDatabaseFromBackup(db, pendingImport);
      await ensureBrokerageAccounts();

      setImportModalOpen(false);
      setPendingImport(null);
      setPendingImportFilename('');
      setStatus({ type: 'success', msg: "Data restored successfully. A safety backup was downloaded first." });
      window.location.reload(); // Hard refresh to reset all hooks/state
    } catch (err) {
      console.error(err);
      setStatus({ type: 'error', msg: "Restoration failed. Your current local data was left unchanged." });
    }
  };

  const handleEnableAutosave = async () => {
    const enabled = await enableAutosave();
    if (enabled) {
      setStatus({ type: 'success', msg: 'Autosave enabled! Backups now write automatically.' });
    }
  };

  const handleResumeAutosave = async () => {
    const resumed = await resumeAutosave();
    if (resumed) {
      setStatus({ type: 'success', msg: 'Autosave resumed.' });
    }
  };

  const handleDisableAutosave = async () => {
    await disableAutosave();
    setStatus({ type: 'success', msg: 'Autosave turned off.' });
  };

  const handleSaveNow = async () => {
    const saved = await saveAutosaveBackupNow();
    setStatus(saved
      ? { type: 'success', msg: 'Backup written to your autosave folder.' }
      : { type: 'error', msg: 'Could not write the backup. Check the autosave status below.' });
  };

  const exportCSV = async () => {
    const expenses = await db.expenses.toArray();
    const csvContent = `data:text/csv;charset=utf-8,${encodeURIComponent(buildExpensesCsv(expenses))}`;
    const link = document.createElement("a");
    link.setAttribute("href", csvContent);
    link.setAttribute("download", "solo_expenses.csv");
    link.click();
  };

  const exportPDF = async () => {
    const doc = new jsPDF();
    const expenses = await db.expenses.toArray();
    const cats = await db.categories.toArray();

    doc.setFontSize(20);
    doc.text("SoloWealth Financial Report", 14, 22);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, 28);

    const tableData = expenses.map(e => [
      e.date,
      cats.find(c => c.id === e.categoryId)?.name || 'Other',
      e.merchantName,
      formatCurrency(e.amount)
    ]);

    autoTable(doc, {
      head: [['Date', 'Category', 'Merchant', 'Amount']],
      body: tableData,
      startY: 35,
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42] }
    });

    doc.save("solowealth_report.pdf");
  };

  return (
    <div className="space-y-6">
      <ConfirmModal
        isOpen={importModalOpen}
        title="Restore Backup In Place?"
        confirmLabel="Restore Backup"
        confirmVariant="primary"
        message={pendingImport ? (
          <div className="space-y-3">
            <p>
              <span className="font-semibold text-slate-800">{pendingImportFilename}</span> passed preflight validation.
              Restoring it will replace the current local database in one transaction.
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">Backup Summary</div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {pendingImport.summary.tables.map((table) => (
                  <div key={table.name} className="flex justify-between gap-3">
                    <span className="text-slate-500">{table.name}</span>
                    <span className="font-semibold text-slate-800">{table.count}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200 flex justify-between text-xs">
                <span className="text-slate-500">Total records</span>
                <span className="font-semibold text-slate-800">{pendingImport.summary.totalRecords}</span>
              </div>
            </div>
            <p className="text-amber-700 bg-amber-50 border border-amber-100 rounded-lg p-3">
              A dated safety backup of your current local data will download before the restore begins.
            </p>
          </div>
        ) : (
          'No backup is ready to restore.'
        )}
        onConfirm={performImport}
        onCancel={() => {
          setImportModalOpen(false);
          setPendingImport(null);
          setPendingImportFilename('');
        }}
      />

      {/* Header */}
      <div className="flex justify-between items-center bg-white p-6 rounded-xl shadow-sm border border-slate-100">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Settings & Portability</h2>
          <p className="text-sm text-slate-500">Configure integrations and manage your data.</p>
        </div>
        {status && (
          <div className={`px-4 py-2 rounded-lg text-sm font-medium animate-in fade-in slide-in-from-right-4 ${
            status.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
          }`}>
            {status.msg}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* Left Column: Data Migration & Safety */}
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100 flex flex-col h-full">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <History size={20} className="text-blue-600" />
              Device Migration & Backups
            </h3>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              Transfer your entire financial history to a new machine. Restores are preflight-checked, and a safety backup of your current local database is downloaded before any import is applied.
            </p>

            <div className="space-y-4">
              <button
                onClick={exportFullBackup}
                className="w-full flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 transition-colors group"
              >
                <div className="flex items-center gap-3 text-left">
                  <div className="p-2 bg-blue-100 text-blue-600 rounded-lg group-hover:bg-blue-600 group-hover:text-white transition-colors">
                    <Download size={20} />
                  </div>
                  <div>
                    <div className="font-bold text-slate-800">Export System Snapshot</div>
                    <div className="text-xs text-slate-500">Includes all transactions, assets, and settings.</div>
                  </div>
                </div>
                <FileJson size={18} className="text-slate-400" />
              </button>

              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 transition-colors group"
              >
                <div className="flex items-center gap-3 text-left">
                  <div className="p-2 bg-purple-100 text-purple-600 rounded-lg group-hover:bg-purple-600 group-hover:text-white transition-colors">
                    <Upload size={20} />
                  </div>
                  <div>
                    <div className="font-bold text-slate-800">Restore from Backup</div>
                    <div className="text-xs text-slate-500">Validate a snapshot before replacing local data.</div>
                  </div>
                </div>
                <AlertTriangle size={18} className="text-amber-500" />
              </button>
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept=".json"
                onChange={handleFileSelect}
              />
            </div>

            {/* Diagnostic View */}
            <div className="mt-8 pt-6 border-t border-slate-100">
               <h4 className="text-xs font-bold uppercase text-slate-400 tracking-wider mb-4 flex items-center gap-2">
                 <Database size={14} /> Database Statistics
               </h4>
               <div className="grid grid-cols-2 gap-4">
                  <StatItem label="Transactions" count={(stats?.expenses || 0) + (stats?.income || 0)} />
                  <StatItem label="Stock Holdings" count={stats?.stocks || 0} />
                  <StatItem label="Manual Assets" count={stats?.assets || 0} />
                  <StatItem label="Categories" count={stats?.categories || 0} />
               </div>
            </div>
          </div>

          {/* Automatic Backups */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <FolderCheck size={20} className="text-emerald-600" />
              Automatic Backups
            </h3>

            {autosave.status === 'unsupported' && (
              <p className="text-sm text-slate-600 leading-relaxed">
                Automatic backups need the File System Access API, which this browser does not support.
                Open SoloWealth in <span className="font-semibold">Chrome</span> or <span className="font-semibold">Edge</span> to enable autosave.
              </p>
            )}

            {autosave.status === 'off' && (
              <>
                <p className="text-sm text-slate-600 mb-4 leading-relaxed">
                  Pick a backup folder once (for example <span className="font-semibold">solowealth_Export_File</span> in your OneDrive) and SoloWealth will
                  rewrite <span className="font-semibold">{AUTOSAVE_FILENAME}</span> there automatically every time your data changes.
                </p>
                <button
                  onClick={handleEnableAutosave}
                  className="w-full flex items-center justify-center gap-2 p-3 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors font-bold text-sm shadow-sm"
                >
                  <FolderOpen size={18} /> Choose Backup Folder
                </button>
              </>
            )}

            {autosave.status === 'permission-needed' && (
              <>
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-lg p-3 mb-4">
                  Autosave is paused. The browser needs a quick confirmation to keep writing backups
                  {autosave.folderName ? ` to "${autosave.folderName}"` : ''}.
                </p>
                <button
                  onClick={handleResumeAutosave}
                  className="w-full flex items-center justify-center gap-2 p-3 bg-amber-600 text-white rounded-xl hover:bg-amber-700 transition-colors font-bold text-sm shadow-sm"
                >
                  Resume Autosave
                </button>
              </>
            )}

            {autosave.status === 'error' && (
              <>
                <p className="text-sm text-rose-700 bg-rose-50 border border-rose-100 rounded-lg p-3 mb-4">
                  Autosave hit a problem{autosave.errorMessage ? `: ${autosave.errorMessage}` : '.'}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={handleSaveNow}
                    className="flex items-center justify-center gap-2 p-3 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-colors font-bold text-sm"
                  >
                    Retry Save
                  </button>
                  <button
                    onClick={handleEnableAutosave}
                    className="flex items-center justify-center gap-2 p-3 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors font-bold text-sm text-slate-700"
                  >
                    Pick New Folder
                  </button>
                </div>
              </>
            )}

            {autosave.status === 'active' && (
              <>
                <div className="flex items-center gap-3 rounded-lg border border-emerald-100 bg-emerald-50 p-3 mb-4">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500"></span>
                  </span>
                  <div className="text-sm">
                    <span className="font-bold text-emerald-800">Autosave is on.</span>{' '}
                    <span className="text-emerald-700">
                      Writing {AUTOSAVE_FILENAME}
                      {autosave.folderName ? ` to "${autosave.folderName}"` : ''}
                      {autosave.lastSavedAt ? ` — last saved ${format(new Date(autosave.lastSavedAt), 'MMM d, h:mm a')}` : ''}.
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    onClick={handleSaveNow}
                    className="flex items-center justify-center gap-2 p-3 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-colors font-bold text-sm"
                  >
                    <Save size={16} /> Save Now
                  </button>
                  <button
                    onClick={handleEnableAutosave}
                    className="flex items-center justify-center gap-2 p-3 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors font-bold text-sm text-slate-700"
                  >
                    Change Folder
                  </button>
                  <button
                    onClick={handleDisableAutosave}
                    className="flex items-center justify-center gap-2 p-3 border border-rose-200 text-rose-600 rounded-xl hover:bg-rose-50 transition-colors font-bold text-sm"
                  >
                    Turn Off
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Column: Integration & Reporting */}
        <div className="space-y-6">
          {/* Appearance */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <Moon size={20} className="text-slate-600" />
              Appearance
            </h3>
            <p className="text-sm text-slate-600 mb-4">
              Choose a theme for the app. Dark mode is easier on your eyes in low light.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border font-bold text-sm transition-colors ${
                  theme === 'light'
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Sun size={18} /> Light
              </button>
              <button
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border font-bold text-sm transition-colors ${
                  theme === 'dark'
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Moon size={18} /> Dark
              </button>
            </div>
          </div>

          {/* API Key */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <Key size={20} className="text-yellow-500" />
              External Integrations
            </h3>
            <p className="text-sm text-slate-600 mb-4">
              Connect to <a href="https://finnhub.io/" target="_blank" rel="noopener noreferrer" className="text-blue-600 font-medium hover:underline">Finnhub.io</a> for real-time market data.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                placeholder="Finnhub API Key"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                className="flex-1 bg-slate-50 text-slate-900 border border-slate-200 p-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
              <button onClick={saveApiKey} className="bg-slate-900 text-white px-4 py-2.5 rounded-lg hover:bg-slate-800 flex items-center gap-2 transition-all shadow-sm">
                <Save size={18} /> Save
              </button>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <SlidersHorizontal size={20} className="text-indigo-600" />
              Brokerage Accounts
            </h3>
            <p className="text-sm text-slate-600 mb-4">
              Add and edit accounts like Individual, Roth IRA, or 401(k) from the Positions section on Assets & Net Worth.
            </p>
            {brokerageAccounts && brokerageAccounts.length > 0 && (
              <div className="mb-4 space-y-2">
                {brokerageAccounts.map(account => (
                  <div key={account.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="text-sm font-bold text-slate-800">{account.title}</div>
                    {account.subtitle && (
                      <div className="text-xs text-slate-500">{account.subtitle}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
            <Link
              to="/assets"
              className="inline-flex items-center gap-2 bg-slate-900 text-white px-4 py-2.5 rounded-lg hover:bg-slate-800 transition-all shadow-sm text-sm font-bold"
            >
              Manage on Assets Page
            </Link>
          </div>

          {/* Reporting */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                <FileText size={20} className="text-emerald-600" />
                Expense Reporting
            </h3>
            <p className="text-sm text-slate-600 mb-6">Export expense-only data for tax prep or external analysis.</p>

            <div className="grid grid-cols-2 gap-3">
               <button onClick={exportCSV} className="flex flex-col items-center gap-2 p-4 border border-slate-200 rounded-xl hover:bg-slate-50 transition-all hover:border-slate-300">
                  <div className="p-2 bg-slate-100 text-slate-600 rounded-lg"><Download size={20} /></div>
                  <span className="text-sm font-bold text-slate-700">CSV Export</span>
               </button>
               <button onClick={exportPDF} className="flex flex-col items-center gap-2 p-4 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-md">
                  <div className="p-2 bg-slate-700 text-white rounded-lg"><CheckCircle size={20} /></div>
                  <span className="text-sm font-bold">PDF Report</span>
               </button>
            </div>
          </div>

          {/* Privacy Note */}
          <div className="p-4 bg-blue-50 border border-blue-100 rounded-xl">
             <div className="flex gap-3">
                <div className="shrink-0 text-blue-500"><AlertTriangle size={20} /></div>
                <div>
                   <div className="text-sm font-bold text-blue-900">Privacy First</div>
                   <div className="text-xs text-blue-800 mt-1 leading-relaxed">
                     SoloWealth is purely local. Your data never leaves this browser unless you manually export or refresh stock prices. We do not use any tracking or cloud storage.
                   </div>
                </div>
             </div>
          </div>
        </div>

      </div>
    </div>
  );
};

const StatItem = ({ label, count }: { label: string, count: number }) => (
  <div className="p-3 bg-slate-50 border border-slate-100 rounded-lg">
    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">{label}</div>
    <div className="text-xl font-bold text-slate-700">{count}</div>
  </div>
);
