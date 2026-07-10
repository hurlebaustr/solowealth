import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { useAutosaveState } from '../hooks/useAutosaveState';
import { resumeAutosave } from '../services/autosaveService';

export const AutosaveBanner = () => {
  const autosave = useAutosaveState();

  if (autosave.status !== 'permission-needed') return null;

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <div className="flex items-center gap-3">
        <div className="shrink-0 text-amber-600">
          <ShieldAlert size={20} />
        </div>
        <div>
          <div className="text-sm font-bold text-amber-900">Autosave is paused</div>
          <div className="text-xs text-amber-800">
            The browser needs a quick confirmation to keep writing backups
            {autosave.folderName ? ` to "${autosave.folderName}"` : ''}.
          </div>
        </div>
      </div>
      <button
        onClick={() => { void resumeAutosave(); }}
        className="bg-amber-600 text-white px-4 py-2 rounded-lg hover:bg-amber-700 transition-colors text-sm font-bold shadow-sm"
      >
        Resume Autosave
      </button>
    </div>
  );
};
