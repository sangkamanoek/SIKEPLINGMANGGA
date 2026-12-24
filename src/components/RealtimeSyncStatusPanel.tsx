import React, { useState } from 'react';
import {
  Cloud,
  DownloadCloud,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Database,
} from 'lucide-react';
import { pullAllDataFromFirestore } from '../lib/globalSyncService';
import { FirestoreIndexModal } from './FirestoreIndexModal';

export interface RealtimeSyncStatusPanelProps {
  isGoogleConnected?: boolean;
  googleUserEmail?: string | null;
  spreadsheetTitle?: string | null;
  onForceSyncAll?: () => void | Promise<void>;
  isSuperAdmin?: boolean;
  [key: string]: any;
}

export const RealtimeSyncStatusPanel: React.FC<RealtimeSyncStatusPanelProps> = ({
  isSuperAdmin = false,
}) => {
  const [isPulling, setIsPulling] = useState(false);
  const [confirmPull, setConfirmPull] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [isIndexModalOpen, setIsIndexModalOpen] = useState(false);

  const handlePullCloud = async () => {
    setConfirmPull(false);
    setIsPulling(true);
    setStatus('idle');
    try {
      const res = await pullAllDataFromFirestore((msg) => setProgressMsg(msg));
      if (res.success) {
        setStatus('success');
        setTimeout(() => setStatus('idle'), 3000);
      } else {
        setStatus('error');
      }
    } catch (err) {
      console.error(err);
      setStatus('error');
    } finally {
      setIsPulling(false);
      setProgressMsg('');
    }
  };

  return (
    <>
      <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`p-2 rounded-xl ${
              status === 'success'
                ? 'bg-emerald-100 text-emerald-600'
                : status === 'error'
                ? 'bg-rose-100 text-rose-600'
                : 'bg-tosca-100 text-tosca-600'
            }`}
          >
            {isPulling ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : status === 'success' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : status === 'error' ? (
              <AlertCircle className="w-5 h-5" />
            ) : (
              <Cloud className="w-5 h-5" />
            )}
          </div>
          <div className="space-y-0.5">
            <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider">
              Status Sinkronisasi Cloud
            </h4>
            <p className="text-[10px] font-bold text-slate-500 uppercase">
              {isPulling
                ? progressMsg
                : status === 'success'
                ? 'Sinkronisasi Berhasil'
                : status === 'error'
                ? 'Sinkronisasi Gagal'
                : 'Terhubung dengan Firestore Realtime'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setIsIndexModalOpen(true)}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest shadow-sm hover:shadow-md transition-all cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Siapkan Indeks Firestore</span>
            </button>
          )}

          {confirmPull ? (
            <div className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 rounded-xl px-2.5 py-1">
              <span className="text-[10px] font-bold text-indigo-900">Tarik semua data server?</span>
              <button
                type="button"
                onClick={handlePullCloud}
                disabled={isPulling}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black cursor-pointer"
              >
                Ya, Tarik
              </button>
              <button
                type="button"
                onClick={() => setConfirmPull(false)}
                className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold cursor-pointer"
              >
                Batal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmPull(true)}
              disabled={isPulling}
              className="flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-[10px] font-black uppercase tracking-widest shadow-sm hover:shadow-md transition-all cursor-pointer"
            >
              <DownloadCloud className={`w-3.5 h-3.5 ${isPulling ? 'animate-bounce' : ''}`} />
              <span>{isPulling ? 'Sedang Menarik...' : 'Tarik Data dari Cloud'}</span>
            </button>
          )}
        </div>
      </div>

      {isSuperAdmin && (
        <FirestoreIndexModal
          isOpen={isIndexModalOpen}
          onClose={() => setIsIndexModalOpen(false)}
        />
      )}
    </>
  );
};
