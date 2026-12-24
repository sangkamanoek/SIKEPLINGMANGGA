import React, { useMemo, useState } from 'react';
import {
  X,
  Database,
  Copy,
  Download,
  ExternalLink,
  CheckCircle2,
  Terminal,
  Search,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import indexesData from '../../firestore.indexes.json';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../lib/firebase';

interface FirestoreIndexModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FIREBASE_INDEXES_CONSOLE_URL = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/indexes`;
const FIREBASE_CLI_COMMAND = `firebase deploy --only firestore:indexes --project ${FIREBASE_PROJECT_ID}`;

export const FirestoreIndexModal: React.FC<FirestoreIndexModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [activeView, setActiveView] = useState<'composite' | 'exemptions' | 'json'>('composite');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedFlag, setCopiedFlag] = useState<'json' | 'cli' | null>(null);

  const compositeIndexes = useMemo(
    () => (Array.isArray(indexesData?.indexes) ? indexesData.indexes : []),
    []
  );
  const fieldOverrides = useMemo(
    () => (Array.isArray(indexesData?.fieldOverrides) ? indexesData.fieldOverrides : []),
    []
  );

  const filteredComposite = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return compositeIndexes;
    return compositeIndexes.filter((idx) => {
      const col = (idx.collectionGroup || '').toLowerCase();
      const fieldsStr = (idx.fields || [])
        .map((f: { fieldPath?: string }) => f.fieldPath || '')
        .join(' ')
        .toLowerCase();
      return col.includes(q) || fieldsStr.includes(q);
    });
  }, [compositeIndexes, searchTerm]);

  const filteredOverrides = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return fieldOverrides;
    return fieldOverrides.filter(
      (ov) =>
        (ov.collectionGroup || '').toLowerCase().includes(q) ||
        (ov.fieldPath || '').toLowerCase().includes(q)
    );
  }, [fieldOverrides, searchTerm]);

  const formattedJson = useMemo(() => JSON.stringify(indexesData, null, 2), []);

  if (!isOpen) return null;

  const handleCopy = async (text: string, type: 'json' | 'cli') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlag(type);
      setTimeout(() => setCopiedFlag(null), 2500);
    } catch {
      // ignore clipboard errors cleanly
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([formattedJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'firestore.indexes.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white w-full max-w-4xl max-h-[90vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                Optimasi Performa Cloud Firestore
              </span>
              <h3 className="text-base sm:text-lg font-black text-white leading-tight mt-0.5">
                Persiapan Indeks Firestore (Composite &amp; Pengecualian Foto)
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Project: <span className="font-mono text-emerald-300">{FIREBASE_PROJECT_ID}</span> · DB:{' '}
                <span className="font-mono text-slate-200">{FIRESTORE_DATABASE_ID}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal indeks Firestore"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                Composite Indexes Siap Deploy
              </p>
              <p className="text-2xl font-black text-emerald-950 mt-1">
                {compositeIndexes.length} Indeks
              </p>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                Untuk query PBB, Laporan, Surat, Aduan, PKK, &amp; Musrenbang 2027.
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70">
              <p className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                Pengecualian Field Foto/Base64
              </p>
              <p className="text-2xl font-black text-amber-950 mt-1">
                {fieldOverrides.length} Field
              </p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Mencegah batas ukuran indeks &amp; mempercepat tulis dokumen.
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                Perlindungan Query Otomatis
              </p>
              <div className="flex items-center gap-1.5 mt-1.5 text-xs font-black text-slate-900">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Fallback Aman Aktif</span>
              </div>
              <p className="text-[11px] text-slate-600 mt-1">
                Aplikasi tetap berjalan normal sebelum maupun sesudah indeks aktif.
              </p>
            </div>
          </div>

          {/* Action Bar: CLI & Console */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-black text-slate-800">
              <Terminal className="w-4 h-4 text-indigo-600" />
              <span>Cara Menerapkan ke Firebase Project Anda</span>
            </div>
            <div className="bg-slate-900 text-emerald-300 font-mono text-[11px] px-3 py-2 rounded-lg overflow-x-auto">
              {FIREBASE_CLI_COMMAND}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => handleCopy(FIREBASE_CLI_COMMAND, 'cli')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                {copiedFlag === 'cli' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedFlag === 'cli' ? 'Perintah CLI Tersalin' : 'Salin Perintah Firebase CLI'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleCopy(formattedJson, 'json')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
              >
                {copiedFlag === 'json' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedFlag === 'json' ? 'JSON Tersalin' : 'Salin JSON'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh firestore.indexes.json</span>
              </button>

              <a
                href={FIREBASE_INDEXES_CONSOLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka Firebase Console Indexes</span>
              </a>
            </div>
          </div>

          {/* Filter Tabs & Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 gap-1">
              <button
                type="button"
                onClick={() => setActiveView('composite')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  activeView === 'composite'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Composite ({compositeIndexes.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveView('exemptions')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  activeView === 'exemptions'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pengecualian Field ({fieldOverrides.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveView('json')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  activeView === 'json'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pratinjau JSON
              </button>
            </div>

            {activeView !== 'json' && (
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filter koleksi atau field..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}
          </div>

          {/* Content List */}
          {activeView === 'composite' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredComposite.map((idx, i) => (
                <div
                  key={`${idx.collectionGroup}-${i}`}
                  className="p-3 rounded-xl border border-slate-200 bg-white space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-900 font-mono">
                      <Layers className="w-3.5 h-3.5 text-emerald-600" />
                      {idx.collectionGroup}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      {idx.queryScope || 'COLLECTION'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(idx.fields || []).map((f: { fieldPath: string; order?: string }, fi: number) => (
                      <span
                        key={`${f.fieldPath}-${fi}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-800"
                      >
                        <span>{f.fieldPath}</span>
                        <span
                          className={`text-[9px] font-black px-1 rounded ${
                            f.order === 'DESCENDING'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {f.order === 'DESCENDING' ? 'DESC' : 'ASC'}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              {filteredComposite.length === 0 && (
                <div className="col-span-full py-8 text-center text-xs text-slate-400">
                  Tidak ada composite index yang cocok dengan kata kunci.
                </div>
              )}
            </div>
          )}

          {activeView === 'exemptions' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {filteredOverrides.map((ov, i) => (
                <div
                  key={`${ov.collectionGroup}-${ov.fieldPath}-${i}`}
                  className="p-3 rounded-xl border border-amber-200/80 bg-amber-50/40 flex flex-col gap-1"
                >
                  <span className="text-[11px] font-mono font-bold text-slate-900">
                    {ov.collectionGroup}
                  </span>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-black text-amber-900">
                      .{ov.fieldPath}
                    </span>
                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                      Tanpa Indeks
                    </span>
                  </div>
                </div>
              ))}
              {filteredOverrides.length === 0 && (
                <div className="col-span-full py-8 text-center text-xs text-slate-400">
                  Tidak ada field override yang cocok dengan kata kunci.
                </div>
              )}
            </div>
          )}

          {activeView === 'json' && (
            <pre className="p-3.5 rounded-xl bg-slate-950 text-emerald-300 text-[11px] font-mono overflow-x-auto max-h-80 border border-slate-800">
              {formattedJson}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
