import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  ScanSearch,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { DriveTemplateMapping, MasterJenisSurat } from '../types';
import {
  DOCX_MIME,
  DriveAuthError,
  DriveFileEntry,
  GOOGLE_DOC_MIME,
  SURAT_PRINT_DRIVE_FOLDER_ID,
  SURAT_PRINT_DRIVE_FOLDER_URL,
  listTemplatesInDriveFolder,
} from '../lib/driveService';
import {
  PERMOHONAN_FIELD_OPTIONS,
  PHOTO_SLOT_OPTIONS,
  autoMatchFilesToJenisSurat,
  deleteDriveTemplateMapping,
  deriveCitizenSchemaFromMapping,
  formatHumanLabelFromPlaceholder,
  isGeneratedArchiveFileName,
  isKnownPlaceholder,
  parseCustomMappingTarget,
  resolvePhotoSlotForPlaceholder,
  saveDriveTemplateMapping,
  scanTemplatePlaceholders,
  serializeCustomMappingTarget,
} from '../lib/driveTemplateService';
import { clearGoogleAccessToken, getGoogleAccessToken } from '../lib/googleAuthService';
import { GoogleSignInButton } from './GoogleSignInButton';

interface DriveTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  jenisSuratList: MasterJenisSurat[];
  mappings: Record<string, DriveTemplateMapping>;
  needsGoogleAuth: boolean;
  onConnectGoogle: () => Promise<void>;
  isConnectingGoogle: boolean;
  actorName: string;
}

export const DriveTemplateModal: React.FC<DriveTemplateModalProps> = ({
  isOpen,
  onClose,
  jenisSuratList,
  mappings,
  needsGoogleAuth,
  onConnectGoogle,
  isConnectingGoogle,
  actorName,
}) => {
  const [driveFiles, setDriveFiles] = useState<DriveFileEntry[]>([]);
  const [isScanningFolder, setIsScanningFolder] = useState(false);
  const [scanningJenisId, setScanningJenisId] = useState<string | null>(null);
  const [savingJenisId, setSavingJenisId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [draftSelections, setDraftSelections] = useState<Record<string, string>>({});
  const [draftCustomFields, setDraftCustomFields] = useState<
    Record<string, Record<string, string>>
  >({});
  const [expandedJenisIds, setExpandedJenisIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isOpen) return;
    const initSel: Record<string, string> = {};
    const initCustom: Record<string, Record<string, string>> = {};
    const initExpanded: Record<string, boolean> = {};
    jenisSuratList.forEach((j) => {
      const m = mappings[j.id];
      if (m) {
        initSel[j.id] = m.driveFileId;
        initCustom[j.id] = { ...(m.customMappings || {}) };
        const hasUnmatched = (m.detectedPlaceholders || []).some(
          (ph) => !isKnownPlaceholder(ph, m.customMappings || {})
        );
        if (hasUnmatched) {
          initExpanded[j.id] = true;
        }
      }
    });
    setDraftSelections(initSel);
    setDraftCustomFields(initCustom);
    setExpandedJenisIds(initExpanded);
    setErrorMsg(null);
    setStatusMsg(null);
  }, [isOpen, jenisSuratList, mappings]);

  const handleScanFolder = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const token = await getGoogleAccessToken();
    if (!token) {
      setErrorMsg(
        'Silakan masuk dengan Google terlebih dahulu agar aplikasi bisa membaca isi folder Drive.'
      );
      return;
    }

    setIsScanningFolder(true);
    try {
      const files = await listTemplatesInDriveFolder(token, SURAT_PRINT_DRIVE_FOLDER_ID);
      const templateCandidates = files.filter((f) => !isGeneratedArchiveFileName(f.name));
      setDriveFiles(templateCandidates);
      if (templateCandidates.length === 0) {
        setStatusMsg(
          'Tidak ditemukan file Google Docs atau Word (.docx) template di dalam folder tujuan. Unggah atau buat file contoh surat ke folder tersebut terlebih dahulu.'
        );
      } else {
        setStatusMsg(
          `Ditemukan ${templateCandidates.length} file template (Google Docs / Word) di folder tujuan.`
        );
      }
    } catch (err: any) {
      if (err instanceof DriveAuthError || err?.status === 401) {
        clearGoogleAccessToken();
        setErrorMsg('Sesi akses Google berakhir. Silakan klik Sign in with Google kembali.');
      } else {
        setErrorMsg(err?.message || 'Gagal membaca isi folder Google Drive.');
      }
    } finally {
      setIsScanningFolder(false);
    }
  };

  useEffect(() => {
    if (isOpen && !needsGoogleAuth && driveFiles.length === 0) {
      handleScanFolder();
    }
  }, [isOpen, needsGoogleAuth]);

  if (!isOpen) return null;

  const handleAutoMatchAndSaveAll = async () => {
    const token = await getGoogleAccessToken();
    if (!token || driveFiles.length === 0) return;

    setErrorMsg(null);
    setIsScanningFolder(true);
    try {
      const matched = autoMatchFilesToJenisSurat(driveFiles, jenisSuratList);
      const entries = Object.entries(matched);
      if (entries.length === 0) {
        setStatusMsg(
          'Belum ada nama file yang cocok otomatis. Silakan pilih pasangan file template secara manual di daftar sebelah kanan.'
        );
        return;
      }

      for (const [jenisId, file] of entries) {
        setDraftSelections((prev) => ({ ...prev, [jenisId]: file.id }));
        const placeholders = await scanTemplatePlaceholders(token, file);
        const currentCustom =
          draftCustomFields[jenisId] || mappings[jenisId]?.customMappings || {};
        const derived = deriveCitizenSchemaFromMapping(placeholders, currentCustom);
        const mapping: DriveTemplateMapping = {
          jenisSuratId: jenisId,
          driveFileId: file.id,
          driveFileName: file.name,
          mimeType: file.mimeType,
          templateType: file.mimeType === GOOGLE_DOC_MIME ? 'google_doc' : 'docx',
          detectedPlaceholders: placeholders,
          customMappings: currentCustom,
          citizenFormFields: derived.citizenFormFields,
          hasPhoto5Slot: derived.hasPhoto5Slot,
          updatedAt: new Date().toISOString(),
          updatedBy: actorName,
        };
        await saveDriveTemplateMapping(mapping);
      }
      setStatusMsg(
        `Berhasil mencocokkan dan memindai variabel pada ${entries.length} template surat.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses pencocokan otomatis template.');
    } finally {
      setIsScanningFolder(false);
    }
  };

  const handleScanAndSaveSingle = async (jenis: MasterJenisSurat, selectedFileId?: string) => {
    const fileId = selectedFileId ?? draftSelections[jenis.id];
    if (!fileId) return;

    const token = await getGoogleAccessToken();
    if (!token) {
      setErrorMsg('Sesi Google belum aktif. Silakan masuk dengan Google terlebih dahulu.');
      return;
    }

    const fileObj =
      driveFiles.find((f) => f.id === fileId) ||
      (mappings[jenis.id]?.driveFileId === fileId
        ? {
            id: mappings[jenis.id].driveFileId,
            name: mappings[jenis.id].driveFileName,
            mimeType: mappings[jenis.id].mimeType,
          }
        : null);

    if (!fileObj) {
      setErrorMsg('File template tidak ditemukan dalam daftar. Klik Pindai Folder Drive.');
      return;
    }

    setErrorMsg(null);
    setScanningJenisId(jenis.id);
    setSavingJenisId(jenis.id);
    try {
      const placeholders = await scanTemplatePlaceholders(token, fileObj);
      const currentCustom = draftCustomFields[jenis.id] || {};
      const derived = deriveCitizenSchemaFromMapping(placeholders, currentCustom);
      const nextMapping: DriveTemplateMapping = {
        jenisSuratId: jenis.id,
        driveFileId: fileObj.id,
        driveFileName: fileObj.name,
        mimeType: fileObj.mimeType,
        templateType: fileObj.mimeType === GOOGLE_DOC_MIME ? 'google_doc' : 'docx',
        detectedPlaceholders: placeholders,
        customMappings: currentCustom,
        citizenFormFields: derived.citizenFormFields,
        hasPhoto5Slot: derived.hasPhoto5Slot,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      };
      await saveDriveTemplateMapping(nextMapping);
      setExpandedJenisIds((prev) => ({ ...prev, [jenis.id]: true }));
      setStatusMsg(
        `Template "${fileObj.name}" tersimpan untuk ${jenis.nama} (${placeholders.length} variabel terdeteksi).`
      );
    } catch (err: any) {
      if (err instanceof DriveAuthError || err?.status === 401) {
        clearGoogleAccessToken();
        setErrorMsg('Sesi akses Google berakhir. Silakan masuk ulang.');
      } else {
        setErrorMsg(err?.message || `Gagal memindai variabel template "${fileObj.name}".`);
      }
    } finally {
      setScanningJenisId(null);
      setSavingJenisId(null);
    }
  };

  const handleSaveCustomMapping = async (jenisId: string) => {
    const existing = mappings[jenisId];
    if (!existing) return;
    setSavingJenisId(jenisId);
    setErrorMsg(null);
    try {
      const nextCustom = { ...(draftCustomFields[jenisId] || {}) };
      const derived = deriveCitizenSchemaFromMapping(
        existing.detectedPlaceholders || [],
        nextCustom
      );
      await saveDriveTemplateMapping({
        ...existing,
        customMappings: nextCustom,
        citizenFormFields: derived.citizenFormFields,
        hasPhoto5Slot: derived.hasPhoto5Slot,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      });
      setStatusMsg(
        `Pemetaan variabel untuk ${existing.driveFileName} berhasil disimpan & diselaraskan ke Form Warga.`
      );
    } finally {
      setSavingJenisId(null);
    }
  };

  const updatePlaceholderCustomRule = (
    jenisId: string,
    placeholder: string,
    serializedValue: string
  ) => {
    setDraftCustomFields((prev) => {
      const current = { ...(prev[jenisId] || {}) };
      if (!serializedValue || serializedValue === '__AUTO__') {
        delete current[placeholder];
      } else {
        current[placeholder] = serializedValue;
      }
      return {
        ...prev,
        [jenisId]: current,
      };
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full p-5 sm:p-6 shadow-xl space-y-5 my-4 max-h-[92vh] overflow-y-auto">
        {/* Header Modal */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Sinkronisasi &amp; Pemetaan Variabel Template Google Drive
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Hubungkan jenis surat ke template Google Docs / Word (.docx) dan sesuaikan pencocokan variabel teks, foto lampiran, maupun kolom isian Form Warga.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
            aria-label="Tutup pengaturan template Drive"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Check */}
        {needsGoogleAuth ? (
          <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              Hubungkan Akun Google Anda untuk Membaca Template Folder Drive
            </p>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              Masuk dengan akun Google yang memiliki akses ke folder Google Drive Kelurahan agar daftar file contoh surat dapat dipindai dan dipetakan.
            </p>
            <div className="flex justify-center pt-1">
              <GoogleSignInButton onClick={onConnectGoogle} disabled={isConnectingGoogle} />
            </div>
          </div>
        ) : (
          <>
            {/* Toolbar Pemindaian Folder */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                <a
                  href={SURAT_PRINT_DRIVE_FOLDER_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#293880] hover:underline inline-flex items-center gap-1.5"
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span>Buka Folder Template Drive</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {driveFiles.length} template terbaca
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleScanFolder}
                  disabled={isScanningFolder}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {isScanningFolder ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>Pindai Folder Drive</span>
                </button>

                <button
                  type="button"
                  onClick={handleAutoMatchAndSaveAll}
                  disabled={isScanningFolder || driveFiles.length === 0}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#293880] hover:bg-[#1f2b66] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Wand2 className="w-4 h-4" />
                  <span>Cocokkan Otomatis</span>
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg border border-rose-300 bg-rose-50 text-xs text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {statusMsg && (
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}

            {/* Daftar Pemetaan Per Jenis Surat */}
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {jenisSuratList.map((jenis) => {
                const saved = mappings[jenis.id];
                const selectedId = draftSelections[jenis.id] ?? saved?.driveFileId ?? '';
                const customMap = draftCustomFields[jenis.id] || {};
                const placeholders = saved?.detectedPlaceholders || [];
                const unmatchedCount = placeholders.filter(
                  (ph) => !isKnownPlaceholder(ph, customMap)
                ).length;
                const photoCount = placeholders.filter((ph) =>
                  Boolean(resolvePhotoSlotForPlaceholder(ph, customMap))
                ).length;
                const isExpanded = Boolean(expandedJenisIds[jenis.id]);
                const isBusy =
                  scanningJenisId === jenis.id || savingJenisId === jenis.id;

                return (
                  <div key={jenis.id} className="p-4 bg-white space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      {/* Kolom Kiri: Info Jenis Surat */}
                      <div className="md:col-span-5 space-y-1">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-[#293880] shrink-0" />
                          <span className="font-bold text-sm text-slate-900">
                            {jenis.nama}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                          <span>Kode: {jenis.prefixNomor}</span>
                          <span aria-hidden="true">·</span>
                          {saved ? (
                            <span className="text-emerald-700 font-sans font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {saved.templateType === 'google_doc' ? 'Google Docs' : 'Word .docx'}
                            </span>
                          ) : (
                            <span className="text-amber-700 font-sans font-medium">
                              Belum dipetakan
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Kolom Kanan: Pilih File Template & Aksi */}
                      <div className="md:col-span-7 flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <select
                          value={selectedId}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftSelections((prev) => ({ ...prev, [jenis.id]: val }));
                          }}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#293880]"
                        >
                          <option value="">-- Pilih File Contoh di Folder Drive --</option>
                          {saved && !driveFiles.some((f) => f.id === saved.driveFileId) && (
                            <option value={saved.driveFileId}>
                              {saved.driveFileName} (Tersimpan)
                            </option>
                          )}
                          {driveFiles.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}{' '}
                              {f.mimeType === GOOGLE_DOC_MIME
                                ? '(Google Docs)'
                                : f.mimeType === DOCX_MIME
                                ? '(Word .docx)'
                                : ''}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={!selectedId || isBusy}
                          onClick={() => handleScanAndSaveSingle(jenis, selectedId)}
                          className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#293880] hover:bg-[#1f2b66] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ScanSearch className="w-3.5 h-3.5" />
                          )}
                          <span>Pindai &amp; Simpan</span>
                        </button>

                        {saved && (
                          <button
                            type="button"
                            onClick={() => deleteDriveTemplateMapping(jenis.id)}
                            className="min-h-[40px] px-2.5 py-2 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer shrink-0"
                            title="Putuskan template ini"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Ringkasan & Editor Pemetaan Seluruh Variabel */}
                    {saved && (
                      <div className="pt-2.5 border-t border-slate-100 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-3 text-slate-600 font-mono tabular-nums">
                            <span>
                              Total:{' '}
                              <strong className="text-slate-900">{placeholders.length}</strong> variabel
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Foto:{' '}
                              <strong className="text-slate-900">{photoCount}</strong> slot
                            </span>
                            <span aria-hidden="true">·</span>
                            {unmatchedCount > 0 ? (
                              <span className="font-sans font-semibold text-amber-700 inline-flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {unmatchedCount} perlu dipetakan
                              </span>
                            ) : (
                              <span className="font-sans font-semibold text-emerald-700 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Semua variabel cocok
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedJenisIds((prev) => ({
                                ...prev,
                                [jenis.id]: !prev[jenis.id],
                              }))
                            }
                            className="min-h-[32px] px-3 py-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <span>
                              {isExpanded ? 'Tutup Editor Variabel' : 'Atur Pemetaan Variabel'}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="space-y-3">
                            {placeholders.length === 0 ? (
                              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600">
                                Tidak ada penanda variabel seperti{' '}
                                <code className="font-mono">&lt;&lt;NAMA&gt;&gt;</code>,{' '}
                                <code className="font-mono">{'{{NAMA}}'}</code>, atau{' '}
                                <code className="font-mono">[NAMA]</code> yang terdeteksi pada file ini.
                              </div>
                            ) : (
                              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                                      <th className="py-2.5 px-3">Variabel di Template</th>
                                      <th className="py-2.5 px-3">Sumber Pencocokan Data</th>
                                      <th className="py-2.5 px-3">Detail Label / Teks</th>
                                      <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200 bg-white">
                                    {placeholders.map((ph) => {
                                      const rawRule = customMap[ph] || '__AUTO__';
                                      const parsed = parseCustomMappingTarget(rawRule);
                                      const autoPhoto = resolvePhotoSlotForPlaceholder(ph, customMap);
                                      const known = isKnownPlaceholder(ph, customMap);

                                      const selectModeValue =
                                        parsed.type === 'auto'
                                          ? '__AUTO__'
                                          : parsed.type === 'citizen_input'
                                          ? '__CITIZEN_INPUT__'
                                          : parsed.type === 'literal'
                                          ? '__LITERAL__'
                                          : rawRule;

                                      return (
                                        <tr key={ph} className="hover:bg-slate-50/70">
                                          <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                                            {ph}
                                          </td>
                                          <td className="py-2.5 px-3 min-w-[220px]">
                                            <select
                                              value={selectModeValue}
                                              onChange={(e) => {
                                                const v = e.target.value;
                                                if (v === '__AUTO__') {
                                                  updatePlaceholderCustomRule(jenis.id, ph, '__AUTO__');
                                                } else if (v === '__CITIZEN_INPUT__') {
                                                  updatePlaceholderCustomRule(
                                                    jenis.id,
                                                    ph,
                                                    serializeCustomMappingTarget({
                                                      type: 'citizen_input',
                                                      label: formatHumanLabelFromPlaceholder(ph),
                                                    })
                                                  );
                                                } else if (v === '__LITERAL__') {
                                                  updatePlaceholderCustomRule(
                                                    jenis.id,
                                                    ph,
                                                    serializeCustomMappingTarget({
                                                      type: 'literal',
                                                      value: '',
                                                    })
                                                  );
                                                } else {
                                                  updatePlaceholderCustomRule(jenis.id, ph, v);
                                                }
                                              }}
                                              className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#293880]"
                                            >
                                              <option value="__AUTO__">
                                                Otomatis (Cocokkan Kamus Standar)
                                              </option>
                                              <optgroup label="Data Pemohon & Surat">
                                                {PERMOHONAN_FIELD_OPTIONS.map((opt) => (
                                                  <option
                                                    key={opt.id}
                                                    value={`field:${opt.id}`}
                                                  >
                                                    {opt.label}
                                                  </option>
                                                ))}
                                              </optgroup>
                                              <optgroup label="Kotak Foto Lampiran">
                                                {PHOTO_SLOT_OPTIONS.map((slot) => (
                                                  <option
                                                    key={slot.field}
                                                    value={`photo:${slot.field}`}
                                                  >
                                                    Foto: {slot.label}
                                                  </option>
                                                ))}
                                              </optgroup>
                                              <optgroup label="Kustomisasi Lanjutan">
                                                <option value="__CITIZEN_INPUT__">
                                                  Minta Warga Mengisi di Form Publik
                                                </option>
                                                <option value="__LITERAL__">
                                                  Teks Tetap (Nilai Statis)
                                                </option>
                                              </optgroup>
                                            </select>
                                          </td>
                                          <td className="py-2.5 px-3 min-w-[180px]">
                                            {parsed.type === 'citizen_input' ? (
                                              <input
                                                type="text"
                                                value={parsed.label}
                                                onChange={(e) =>
                                                  updatePlaceholderCustomRule(
                                                    jenis.id,
                                                    ph,
                                                    serializeCustomMappingTarget({
                                                      type: 'citizen_input',
                                                      label: e.target.value,
                                                    })
                                                  )
                                                }
                                                placeholder="Label isian pada Form Warga"
                                                className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs"
                                              />
                                            ) : parsed.type === 'literal' ? (
                                              <input
                                                type="text"
                                                value={parsed.value}
                                                onChange={(e) =>
                                                  updatePlaceholderCustomRule(
                                                    jenis.id,
                                                    ph,
                                                    serializeCustomMappingTarget({
                                                      type: 'literal',
                                                      value: e.target.value,
                                                    })
                                                  )
                                                }
                                                placeholder="Masukkan teks tetap"
                                                className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs"
                                              />
                                            ) : autoPhoto ? (
                                              <span className="text-slate-600 inline-flex items-center gap-1">
                                                <ImageIcon className="w-3.5 h-3.5 text-[#293880]" />
                                                <span>
                                                  {PHOTO_SLOT_OPTIONS.find(
                                                    (o) => o.field === autoPhoto
                                                  )?.label || autoPhoto}
                                                </span>
                                              </span>
                                            ) : (
                                              <span className="text-slate-400">
                                                Mengikuti sumber data terpilih
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2.5 px-3 whitespace-nowrap">
                                            {autoPhoto ? (
                                              <span className="text-[#293880] font-semibold inline-flex items-center gap-1">
                                                <ImageIcon className="w-3.5 h-3.5" />
                                                <span>Foto Lampiran</span>
                                              </span>
                                            ) : known ? (
                                              <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                                                <CheckCircle2 className="w-3.5 h-3.5" />
                                                <span>Terhubung</span>
                                              </span>
                                            ) : (
                                              <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                                                <AlertTriangle className="w-3.5 h-3.5" />
                                                <span>Belum Cocok</span>
                                              </span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            {placeholders.length > 0 && (
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] text-slate-500">
                                  Variabel bertipe <strong>Minta Warga Mengisi di Form Publik</strong> dan slot foto ke-5 akan otomatis tampil pada Portal Layanan Warga.
                                </span>
                                <button
                                  type="button"
                                  disabled={savingJenisId === jenis.id}
                                  onClick={() => handleSaveCustomMapping(jenis.id)}
                                  className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#293880] hover:bg-[#1f2b66] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  {savingJenisId === jenis.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Save className="w-3.5 h-3.5" />
                                  )}
                                  <span>Simpan Aturan Pemetaan</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            Mendukung berbagai format penanda:{' '}
            <code className="font-mono text-slate-700">&lt;&lt;NAMA&gt;&gt;</code>,{' '}
            <code className="font-mono text-slate-700">{'{{NAMA}}'}</code>,{' '}
            <code className="font-mono text-slate-700">[NAMA]</code>, atau{' '}
            <code className="font-mono text-slate-700">&lt;&lt;FOTO KTP&gt;&gt;</code>.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
