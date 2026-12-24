import { PermohonanSurat } from '../types';
import {
  DOCX_MIME,
  DriveAuthError,
  PDF_MIME,
  SURAT_PRINT_DRIVE_FOLDER_ID,
  uploadBlobToDriveFolder,
} from './driveService';
import {
  generateAndArchiveFromDriveTemplate,
  getLocalDriveTemplateMappings,
} from './driveTemplateService';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
} from './googleAuthService';
import { updateStatusPermohonanSurat } from './layananWargaService';
import {
  buildSuratPdfFileName,
  generateSuratPdfBlob,
} from './suratPdfGenerator';
import { generateWordDocxBlob } from './wordDocxGenerator';

export interface DriveArchiveResult {
  status: 'uploaded' | 'needs_auth' | 'error';
  usedDriveTemplate?: boolean;
  fileId?: string;
  webViewLink?: string;
  googleDocUrl?: string;
  docxUrl?: string;
  fileName?: string;
  pdfBlob?: Blob;
  docxBlob?: Blob;
  docxFileName?: string;
  message: string;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function archiveSuratPrintToDrive(
  permohonan: PermohonanSurat,
  preferredMode: 'pdf' | 'docx' | 'both' = 'both',
  options?: {
    customMappingsOverride?: Record<string, string>;
    perPrintOverrides?: Record<string, string>;
  }
): Promise<DriveArchiveResult> {
  const token = await getGoogleAccessToken();
  if (!token) {
    return {
      status: 'needs_auth',
      message:
        'Hubungkan akun Google terlebih dahulu agar hasil cetak otomatis dibuat dari template Drive dan tersimpan ke folder tujuan.',
    };
  }

  try {
    const mappings = getLocalDriveTemplateMappings();
    const mapping = mappings[permohonan.jenisSuratId];

    // Prioritas 1: Gunakan file contoh template asli dari folder Google Drive bila sudah dipetakan
    if (mapping && mapping.driveFileId) {
      const result = await generateAndArchiveFromDriveTemplate(
        token,
        permohonan,
        mapping,
        options
      );

      const archivedAt = new Date().toISOString();
      try {
        await updateStatusPermohonanSurat(permohonan.id, {
          driveArchivedUrl: result.pdfUrl,
          driveDocUrl: result.googleDocUrl,
          driveDocxUrl: result.docxUrl,
          driveArchivedFileName: result.pdfFileName,
          driveArchivedAt: archivedAt,
        });
      } catch (persistErr) {
        console.warn('Info: metadata arsip Drive gagal dicatat ke Firestore:', persistErr);
      }

      return {
        status: 'uploaded',
        usedDriveTemplate: true,
        fileId: result.googleDocId,
        webViewLink: result.pdfUrl,
        googleDocUrl: result.googleDocUrl,
        docxUrl: result.docxUrl,
        fileName: result.pdfFileName,
        pdfBlob: result.pdfBlob,
        docxBlob: result.docxBlob,
        docxFileName: result.docxFileName,
        message: `Surat berhasil dibuat sesuai template Drive "${mapping.driveFileName}" dan tersimpan otomatis sebagai PDF, Word (.docx), & Google Docs.`,
      };
    }

    // Prioritas 2 (Fallback bila template Drive belum dipetakan): simpan PDF + Word bawaan ke folder Drive tujuan
    const safeName = (permohonan.namaPemohon || 'Warga')
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const pdfFileName = buildSuratPdfFileName(permohonan);
    const docxFileName = `Surat_${permohonan.jenisSuratId}_${safeName}_${permohonan.id}.docx`;

    const [pdfBlob, docxBlob] = await Promise.all([
      generateSuratPdfBlob(permohonan),
      generateWordDocxBlob(permohonan),
    ]);

    const [uploadedPdf, uploadedDocx] = await Promise.all([
      uploadBlobToDriveFolder(
        token,
        SURAT_PRINT_DRIVE_FOLDER_ID,
        pdfBlob,
        pdfFileName,
        PDF_MIME
      ),
      uploadBlobToDriveFolder(
        token,
        SURAT_PRINT_DRIVE_FOLDER_ID,
        docxBlob,
        docxFileName,
        DOCX_MIME
      ),
    ]);

    const archivedAt = new Date().toISOString();
    try {
      await updateStatusPermohonanSurat(permohonan.id, {
        driveArchivedUrl: uploadedPdf.webViewLink,
        driveDocxUrl: uploadedDocx.webViewLink,
        driveArchivedFileName:
          preferredMode === 'docx' ? uploadedDocx.name : uploadedPdf.name,
        driveArchivedAt: archivedAt,
      });
    } catch (persistErr) {
      console.warn('Info: metadata arsip Drive gagal dicatat ke Firestore:', persistErr);
    }

    return {
      status: 'uploaded',
      usedDriveTemplate: false,
      fileId: uploadedPdf.fileId,
      webViewLink: uploadedPdf.webViewLink,
      docxUrl: uploadedDocx.webViewLink,
      fileName: uploadedPdf.name,
      pdfBlob,
      docxBlob,
      docxFileName,
      message: `PDF dan Word (.docx) tersimpan otomatis di Google Drive. Petakan file contoh di "Template Surat Drive" agar mengikuti tata letak asli folder Anda.`,
    };
  } catch (err: any) {
    if (err instanceof DriveAuthError || err?.status === 401) {
      clearGoogleAccessToken();
      return {
        status: 'needs_auth',
        message: 'Sesi Google Drive berakhir. Silakan klik "Sign in with Google" kembali.',
      };
    }
    return {
      status: 'error',
      message: err?.message || 'Gagal memproses template atau menyimpan hasil cetak ke Google Drive.',
    };
  }
}
