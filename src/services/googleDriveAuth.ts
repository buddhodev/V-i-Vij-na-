import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';

export const DRIVE_READONLY_SCOPE =
  'https://www.googleapis.com/auth/drive.readonly';

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const DRIVE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

interface FirebaseWebConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

const localConfigModules = import.meta.glob<{ default?: FirebaseWebConfig }>(
  '../../firebase-applet-config.json',
  { eager: true },
);
const localConfig: FirebaseWebConfig =
  Object.values(localConfigModules)[0]?.default ?? {};

const firebaseConfig: FirebaseWebConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || localConfig.apiKey,
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || localConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || localConfig.projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || localConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    localConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || localConfig.appId,
};

const hasFirebaseConfig = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

const app = hasFirebaseConfig
  ? getApps().length
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;
const auth = app ? getAuth(app) : null;

// In-memory OAuth access token only — never written to localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let cachedTokenAcquiredAt = 0;
const TOKEN_SOFT_TTL_MS = 50 * 60 * 1000; // 50 minutes (Google OAuth tokens live ~60 min)

if (auth) {
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      cachedTokenAcquiredAt = 0;
    }
  });
}

export interface GoogleDriveUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number | null;
  modifiedTime: string;
  webViewLink?: string;
  isFolder: boolean;
  isGoogleSheet: boolean;
}

export interface DriveHeadPreview {
  fileId: string;
  name: string;
  sizeBytes: number | null;
  header: string[];
  sampleLines: string[];
  delimiter: string;
}

function toDriveUser(user: User | null): GoogleDriveUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

export function subscribeDriveAuth(
  callback: (user: GoogleDriveUser | null, hasToken: boolean) => void,
): () => void {
  if (!auth) {
    callback(null, false);
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      cachedTokenAcquiredAt = 0;
    }
    callback(toDriveUser(user), Boolean(getCachedDriveToken()));
  });
}

export function getCachedDriveToken(): string | null {
  if (!cachedAccessToken) return null;
  if (Date.now() - cachedTokenAcquiredAt > TOKEN_SOFT_TTL_MS) {
    cachedAccessToken = null;
    cachedTokenAcquiredAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearCachedDriveToken(): void {
  cachedAccessToken = null;
  cachedTokenAcquiredAt = 0;
}

export async function signInForGoogleDrive(
  forceAccountSelect = false,
): Promise<{ user: GoogleDriveUser; accessToken: string }> {
  if (!auth) {
    throw new Error(
      'Google Drive sign-in is not configured in this environment. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, and VITE_FIREBASE_APP_ID in environment variables.',
    );
  }
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_READONLY_SCOPE);
  if (forceAccountSelect) {
    provider.setCustomParameters({ prompt: 'select_account' });
  }

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken ?? null;
  if (!token) {
    throw new Error(
      'Google sign-in completed, but no Drive access token was returned. Please try again and allow read-only Google Drive access.',
    );
  }

  cachedAccessToken = token;
  cachedTokenAcquiredAt = Date.now();

  const mapped = toDriveUser(result.user);
  if (!mapped) {
    throw new Error('Unable to read signed-in Google account profile.');
  }
  return { user: mapped, accessToken: token };
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  cachedTokenAcquiredAt = 0;
  if (auth) {
    await signOut(auth);
  }
}

/**
 * Extracts a Google Drive folder or file ID from a pasted URL or raw ID string.
 */
export function extractDriveId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const patterns = [
    /\/folders\/([a-zA-Z0-9_-]{8,128})/,
    /\/file\/d\/([a-zA-Z0-9_-]{8,128})/,
    /\/spreadsheets\/d\/([a-zA-Z0-9_-]{8,128})/,
    /[?&]id=([a-zA-Z0-9_-]{8,128})/,
  ];

  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match?.[1]) return match[1];
  }

  if (/^[a-zA-Z0-9_-]{10,128}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function mapRawDriveFile(raw: Record<string, unknown>): DriveFileEntry {
  const mimeType = String(raw.mimeType || '');
  const sizeVal =
    raw.size !== undefined && raw.size !== null ? Number(raw.size) : null;
  return {
    id: String(raw.id || ''),
    name: String(raw.name || 'untitled'),
    mimeType,
    sizeBytes: Number.isFinite(sizeVal) ? sizeVal : null,
    modifiedTime: String(raw.modifiedTime || ''),
    webViewLink:
      typeof raw.webViewLink === 'string' ? raw.webViewLink : undefined,
    isFolder: mimeType === DRIVE_FOLDER_MIME,
    isGoogleSheet: mimeType === DRIVE_SHEET_MIME,
  };
}

async function driveFetchJson(
  url: string,
  accessToken: string,
): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    clearCachedDriveToken();
    throw new Error(
      'Google Drive session expired (401). Please click Sign in with Google to reconnect.',
    );
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errObj = data.error as { message?: string } | undefined;
    throw new Error(
      errObj?.message || `Google Drive API error (HTTP ${res.status}).`,
    );
  }
  return data;
}

export async function getDriveItemMetadata(
  accessToken: string,
  itemId: string,
): Promise<DriveFileEntry> {
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,size,modifiedTime,webViewLink',
    supportsAllDrives: 'true',
  });
  const data = await driveFetchJson(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(itemId)}?${params.toString()}`,
    accessToken,
  );
  return mapRawDriveFile(data);
}

export interface ListDriveOptions {
  folderId?: string;
  search?: string;
  mode?: 'folder' | 'shared' | 'data_files';
  pageToken?: string;
  pageSize?: number;
}

export async function listDriveItems(
  accessToken: string,
  options: ListDriveOptions = {},
): Promise<{ files: DriveFileEntry[]; nextPageToken: string | null }> {
  const clauses: string[] = ['trashed = false'];
  const escapedSearch = options.search
    ? options.search.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    : '';

  if (escapedSearch) {
    clauses.push(`name contains '${escapedSearch}'`);
  }

  if (options.mode === 'shared') {
    clauses.push('sharedWithMe = true');
  } else if (options.mode === 'data_files') {
    clauses.push(
      `(name contains '.csv' or name contains '.gz' or name contains '.zip' or name contains '.nc' or name contains '.parquet' or name contains '.grd' or name contains '.txt' or name contains '.tsv' or name contains '.json' or name contains '.00' or mimeType = '${DRIVE_SHEET_MIME}')`,
    );
  } else if (!escapedSearch) {
    const parent = options.folderId || 'root';
    clauses.push(`'${parent.replace(/'/g, '')}' in parents`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields:
      'nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink)',
    orderBy: 'folder,name',
    pageSize: String(options.pageSize ?? 50),
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const data = await driveFetchJson(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken,
  );

  const rawFiles = Array.isArray(data.files)
    ? (data.files as Array<Record<string, unknown>>)
    : [];

  return {
    files: rawFiles.map(mapRawDriveFile),
    nextPageToken:
      typeof data.nextPageToken === 'string' ? data.nextPageToken : null,
  };
}

/**
 * Peeks only the first 16 KB of a Google Drive file via HTTP Range header so
 * even multi-GB IMD CSVs preview instantly without downloading the full file.
 */
export async function peekDriveFileHead(
  accessToken: string,
  file: DriveFileEntry,
  maxBytes = 16384,
): Promise<DriveHeadPreview> {
  const url = file.isGoogleSheet
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text%2Fcsv`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
  };
  if (!file.isGoogleSheet) {
    headers.Range = `bytes=0-${Math.max(511, maxBytes - 1)}`;
  }

  const res = await fetch(url, { headers });
  if (res.status === 401) {
    clearCachedDriveToken();
    throw new Error(
      'Google Drive session expired (401). Please reconnect Google Drive.',
    );
  }
  if (!res.ok && res.status !== 206) {
    throw new Error(
      `Unable to preview "${file.name}" from Google Drive (HTTP ${res.status}).`,
    );
  }

  let text = '';
  if (file.isGoogleSheet) {
    const fullText = await res.text();
    text = fullText.slice(0, maxBytes);
  } else {
    const buf = await res.arrayBuffer();
    text = new TextDecoder('utf-8', { fatal: false }).decode(
      buf.slice(0, maxBytes),
    );
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const firstLine = lines[0] ?? '';
  const delimiter =
    firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const header = firstLine
    ? firstLine.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''))
    : [];

  return {
    fileId: file.id,
    name: file.isGoogleSheet && !file.name.toLowerCase().endsWith('.csv')
      ? `${file.name}.csv`
      : file.name,
    sizeBytes: file.sizeBytes,
    header,
    sampleLines: lines.slice(0, 6),
    delimiter,
  };
}

export type DataCategory =
  | 'imd_tmax'
  | 'gridded_rain'
  | 'climate_index'
  | 'traditional_knowledge'
  | 'general';

export const DATA_CATEGORY_LABELS: Record<DataCategory, string> = {
  imd_tmax: 'IMD Tmax / Temp',
  gridded_rain: 'Gridded Rainfall',
  climate_index: 'Climate Indices',
  traditional_knowledge: 'Traditional Knowledge',
  general: 'Other Data',
};

/**
 * Automatically classifies any meteorological, climate, or textual dataset by filename/path
 * so one designated folder can serve every data type seamlessly.
 */
export function classifyDataCategory(nameOrPath: string): DataCategory {
  const lower = nameOrPath.toLowerCase();
  if (
    lower.includes('tmax') ||
    lower.includes('tmin') ||
    lower.includes('temp') ||
    lower.includes('heatwave')
  ) {
    return 'imd_tmax';
  }
  if (
    lower.includes('gridded') ||
    lower.includes('rain') ||
    lower.includes('rf_') ||
    lower.includes('_rf') ||
    lower.includes('0.25') ||
    lower.includes('monsoon') ||
    lower.endsWith('.nc') ||
    lower.endsWith('.nc4') ||
    lower.endsWith('.grd') ||
    lower.endsWith('.grib') ||
    lower.endsWith('.grib2') ||
    /\.\d{3}$/.test(lower)
  ) {
    return 'gridded_rain';
  }
  if (
    lower.includes('nino') ||
    lower.includes('enso') ||
    lower.includes('iod') ||
    lower.includes('dmi') ||
    lower.includes('nao') ||
    lower.includes('pdo') ||
    lower.includes('mjo') ||
    lower.includes('noaa') ||
    lower.includes('sst') ||
    lower.includes('onset')
  ) {
    return 'climate_index';
  }
  if (
    lower.includes('jyot') ||
    lower.includes('samhita') ||
    lower.includes('khana') ||
    lower.includes('parashara') ||
    lower.includes('brihat') ||
    lower.includes('rule') ||
    lower.includes('sanskrit') ||
    lower.includes('traditional') ||
    lower.includes('astro') ||
    lower.includes('guru')
  ) {
    return 'traditional_knowledge';
  }
  return 'general';
}

export interface DesignatedDriveFolder {
  id: string;
  name: string;
  setAt: string;
}

const DESIGNATED_FOLDER_STORAGE_KEY = 'vrsti_designated_drive_folder_v1';

export function getDesignatedDriveFolder(): DesignatedDriveFolder | null {
  try {
    const raw = window.localStorage.getItem(DESIGNATED_FOLDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DesignatedDriveFolder>;
    if (typeof parsed.id === 'string' && typeof parsed.name === 'string') {
      return {
        id: parsed.id,
        name: parsed.name,
        setAt:
          typeof parsed.setAt === 'string'
            ? parsed.setAt
            : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveDesignatedDriveFolder(folder: {
  id: string;
  name: string;
}): DesignatedDriveFolder {
  const saved: DesignatedDriveFolder = {
    id: folder.id,
    name: folder.name,
    setAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(
      DESIGNATED_FOLDER_STORAGE_KEY,
      JSON.stringify(saved),
    );
  } catch {
    // ignore storage quota issues
  }
  return saved;
}

export function clearDesignatedDriveFolder(): void {
  try {
    window.localStorage.removeItem(DESIGNATED_FOLDER_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export interface DriveRecursiveFileEntry extends DriveFileEntry {
  relativePath: string;
  category: DataCategory;
}

/**
 * Recursively lists all non-folder files inside a single designated Google Drive folder,
 * preserving nested subfolder paths verbatim (up to maxDepth & maxFiles).
 */
export async function listDriveFolderRecursive(
  accessToken: string,
  rootFolderId: string,
  maxDepth = 4,
  maxFiles = 300,
): Promise<{ files: DriveRecursiveFileEntry[]; truncated: boolean }> {
  const collected: DriveRecursiveFileEntry[] = [];
  let truncated = false;

  const walk = async (folderId: string, prefix: string, depth: number) => {
    if (depth > maxDepth || collected.length >= maxFiles) {
      if (collected.length >= maxFiles) truncated = true;
      return;
    }

    let pageToken: string | undefined;
    do {
      const res = await listDriveItems(accessToken, {
        mode: 'folder',
        folderId,
        pageToken,
        pageSize: 100,
      });

      for (const entry of res.files) {
        if (collected.length >= maxFiles) {
          truncated = true;
          return;
        }
        const safeLeaf = entry.name.replace(/[/\\]/g, '_');
        const rel = prefix ? `${prefix}/${safeLeaf}` : safeLeaf;

        if (entry.isFolder) {
          if (depth < maxDepth) {
            await walk(entry.id, rel, depth + 1);
          }
        } else {
          const finalRel =
            entry.isGoogleSheet && !rel.toLowerCase().endsWith('.csv')
              ? `${rel}.csv`
              : rel;
          collected.push({
            ...entry,
            relativePath: finalRel,
            category: classifyDataCategory(finalRel),
          });
        }
      }

      pageToken = res.nextPageToken ?? undefined;
    } while (pageToken && collected.length < maxFiles);
  };

  await walk(rootFolderId, '', 0);
  collected.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return { files: collected, truncated };
}

