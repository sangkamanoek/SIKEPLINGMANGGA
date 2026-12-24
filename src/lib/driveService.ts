/**
 * Service to handle Google Drive file operations
 */

export const SURAT_PRINT_DRIVE_FOLDER_ID = '1I2p49JTO87qYlVUe7XOuizSUknm-6Ldr';
export const SURAT_PRINT_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1I2p49JTO87qYlVUe7XOuizSUknm-6Ldr?usp=drive_link';

export class DriveAuthError extends Error {
  status: number;
  constructor(message: string, status: number = 401) {
    super(message);
    this.name = 'DriveAuthError';
    this.status = status;
  }
}

export async function uploadBlobToDriveFolder(
  accessToken: string,
  folderId: string,
  fileBlob: Blob,
  fileName: string,
  mimeType: string
): Promise<{ fileId: string; webViewLink: string; name: string }> {
  const metadata = {
    name: fileName,
    mimeType,
    parents: [folderId],
  };

  const formData = new FormData();
  formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  formData.append('file', fileBlob);

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    }
  );

  if (response.status === 401) {
    throw new DriveAuthError('Sesi akses Google Drive telah kedaluwarsa. Silakan masuk ulang dengan Google.', 401);
  }

  if (!response.ok) {
    const errText = await response.text();
    if (response.status === 403 || response.status === 404) {
      throw new Error(
        `Folder Google Drive tidak dapat diakses (${response.status}). Pastikan akun Google Anda memiliki izin Edit pada folder tujuan.`
      );
    }
    throw new Error(`Gagal mengunggah hasil cetak ke Google Drive: ${errText}`);
  }

  const data = await response.json();
  return {
    fileId: data.id,
    name: data.name || fileName,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const PDF_MIME = 'application/pdf';

export async function listTemplatesInDriveFolder(
  accessToken: string,
  folderId: string = SURAT_PRINT_DRIVE_FOLDER_ID
): Promise<DriveFileEntry[]> {
  const q = `'${folderId}' in parents and trashed = false`;
  const url =
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}` +
    `&supportsAllDrives=true&includeItemsFromAllDrives=true` +
    `&pageSize=100&orderBy=name&fields=files(id,name,mimeType,webViewLink,modifiedTime)`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    throw new DriveAuthError('Sesi akses Google telah kedaluwarsa. Silakan masuk ulang dengan Google.', 401);
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal membaca isi folder Google Drive (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const files: DriveFileEntry[] = Array.isArray(data.files) ? data.files : [];
  return files.filter(
    (f) => f.mimeType === GOOGLE_DOC_MIME || f.mimeType === DOCX_MIME
  );
}

export async function copyDriveFileToFolder(
  accessToken: string,
  sourceFileId: string,
  targetFolderId: string,
  newName: string,
  targetMimeType?: string
): Promise<{ fileId: string; name: string; webViewLink: string }> {
  const body: Record<string, any> = {
    name: newName,
    parents: [targetFolderId],
  };
  if (targetMimeType) {
    body.mimeType = targetMimeType;
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      sourceFileId
    )}/copy?supportsAllDrives=true&fields=id,name,webViewLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  if (res.status === 401) {
    throw new DriveAuthError('Sesi akses Google telah kedaluwarsa. Silakan masuk ulang dengan Google.', 401);
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal menyalin template dari Google Drive (${res.status}): ${errText}`);
  }

  const data = await res.json();
  return {
    fileId: data.id,
    name: data.name || newName,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function downloadDriveFileArrayBuffer(
  accessToken: string,
  fileId: string
): Promise<ArrayBuffer> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (res.status === 401) {
    throw new DriveAuthError('Sesi akses Google telah kedaluwarsa. Silakan masuk ulang dengan Google.', 401);
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal mengunduh file template dari Google Drive (${res.status}): ${errText}`);
  }

  return await res.arrayBuffer();
}

export async function exportGoogleDocBlob(
  accessToken: string,
  docId: string,
  exportMimeType: string = PDF_MIME
): Promise<Blob> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      docId
    )}/export?mimeType=${encodeURIComponent(exportMimeType)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (res.status === 401) {
    throw new DriveAuthError('Sesi akses Google telah kedaluwarsa. Silakan masuk ulang dengan Google.', 401);
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal mengekspor Google Docs (${res.status}): ${errText}`);
  }

  return await res.blob();
}

export async function uploadTempPublicImageForDocs(
  accessToken: string,
  folderId: string,
  dataUrl: string,
  fileName: string
): Promise<{ fileId: string; publicUrl: string; candidateUrls: string[] } | null> {
  try {
    if (!dataUrl || !dataUrl.startsWith('data:image')) return null;
    const uploaded = await uploadBase64ImageToDrive(accessToken, folderId, dataUrl, fileName);

    const permRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        uploaded.fileId
      )}/permissions?supportsAllDrives=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'reader', type: 'anyone' }),
      }
    );

    if (!permRes.ok) {
      await deleteDriveFileSilent(accessToken, uploaded.fileId);
      return null;
    }

    // Ambil thumbnailLink resolusi tinggi / webContentLink setelah izin publik aktif
    let highResThumb: string | undefined;
    let directContentLink: string | undefined = uploaded.webContentLink;
    try {
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          uploaded.fileId
        )}?supportsAllDrives=true&fields=thumbnailLink,webContentLink`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (metaRes.ok) {
        const meta = await metaRes.json();
        if (meta.thumbnailLink) {
          highResThumb = String(meta.thumbnailLink).replace(/=s\d+.*$/, '=s1200');
        }
        if (meta.webContentLink) {
          directContentLink = String(meta.webContentLink);
        }
      }
    } catch {}

    if (!highResThumb && uploaded.thumbnailLink) {
      highResThumb = String(uploaded.thumbnailLink).replace(/=s\d+.*$/, '=s1200');
    }

    const candidates = Array.from(
      new Set(
        [
          highResThumb,
          `https://lh3.googleusercontent.com/d/${uploaded.fileId}=w1000`,
          directContentLink,
          `https://drive.usercontent.google.com/download?id=${uploaded.fileId}&export=view`,
          `https://drive.google.com/uc?export=view&id=${uploaded.fileId}`,
        ].filter((u): u is string => Boolean(u && u.startsWith('https://')))
      )
    );

    return {
      fileId: uploaded.fileId,
      publicUrl: candidates[0],
      candidateUrls: candidates,
    };
  } catch {
    return null;
  }
}

export async function deleteDriveFileSilent(
  accessToken: string,
  fileId: string
): Promise<void> {
  try {
    await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        fileId
      )}?supportsAllDrives=true`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
  } catch {}
}

export async function getOrCreateFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const q = parentId
    ? `name = '${folderName}' and '${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    : `name = '${folderName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;

  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)`;
  
  try {
    const res = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    
    if (res.ok) {
      const data = await res.json();
      if (data.files && data.files.length > 0) {
        return data.files[0].id;
      }
    }
  } catch (err) {
    console.warn(`Error searching for folder ${folderName}:`, err);
  }

  // Create folder if not found
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: parentId ? [parentId] : undefined,
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Gagal membuat folder ${folderName}: ${errText}`);
  }

  const createdData = await createRes.json();
  return createdData.id;
}

export async function ensureAppFolderStructure(accessToken: string): Promise<{ rootId: string; photosId: string }> {
  const rootId = await getOrCreateFolder(accessToken, 'SI_MANGGA_DATA_CENTER');
  const photosId = await getOrCreateFolder(accessToken, 'Foto_Laporan_Kinerja', rootId);
  return { rootId, photosId };
}

export async function uploadBase64ImageToDrive(
  accessToken: string,
  folderId: string,
  base64Data: string,
  fileName: string
): Promise<{ fileId: string; webViewLink: string; webContentLink?: string; thumbnailLink?: string }> {
  // Convert base64 to blob
  let mimeType = 'image/jpeg';
  let dataPart = base64Data;
  
  if (base64Data.startsWith('data:')) {
    const parts = base64Data.split(',');
    mimeType = parts[0].split(':')[1].split(';')[0];
    dataPart = parts[1];
  }
  
  const byteCharacters = atob(dataPart);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  const fileBlob = new Blob([byteArray], { type: mimeType });

  const metadata = {
    name: fileName,
    mimeType: mimeType,
    parents: [folderId],
  };

  const formData = new FormData();
  formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  formData.append('file', fileBlob);

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink,webContentLink,thumbnailLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gagal mengunggah foto ke Google Drive: ${errText}`);
  }

  const data = await response.json();
  return {
    fileId: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    webContentLink: data.webContentLink,
    thumbnailLink: data.thumbnailLink,
  };
}

export async function uploadMakalahToGoogleDrive(accessToken: string): Promise<{ fileId: string; webViewLink: string }> {
  // Fetch the generated .docx file from public folder
  const docxRes = await fetch('/Makalah_Ilmiah_Sistem_Laporan_Kepling.docx');
  if (!docxRes.ok) {
    throw new Error('File Makalah (.docx) tidak ditemukan di server.');
  }
  const fileBlob = await docxRes.blob();

  const metadata = {
    name: 'Makalah Ilmiah - SI-MANGGA (Sistem Informasi & Administrasi Kelurahan Mangga).docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };

  const formData = new FormData();
  formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  formData.append('file', fileBlob);

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gagal mengunggah ke Google Drive: ${errText}`);
  }

  const data = await response.json();
  return {
    fileId: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function uploadBackupToGoogleDrive(
  accessToken: string,
  backupData: any,
  fileName: string = `CADANGAN_SISTEM_SI_MANGGA_3_OKTOBER_2026_2300WIB.json`
): Promise<{ fileId: string; webViewLink: string }> {
  const fileBlob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });

  const metadata = {
    name: fileName,
    mimeType: 'application/json',
  };

  const formData = new FormData();
  formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  formData.append('file', fileBlob);

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gagal mengunggah cadangan ke Google Drive: ${errText}`);
  }

  const data = await response.json();
  return {
    fileId: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

