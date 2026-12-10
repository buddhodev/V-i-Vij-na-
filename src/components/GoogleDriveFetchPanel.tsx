import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  CloudDownload,
  Eye,
  FileSpreadsheet,
  Folder,
  FolderCheck,
  FolderOpen,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import {
  clearCachedDriveToken,
  clearDesignatedDriveFolder,
  DATA_CATEGORY_LABELS,
  extractDriveId,
  getCachedDriveToken,
  getDesignatedDriveFolder,
  getDriveItemMetadata,
  listDriveFolderRecursive,
  listDriveItems,
  peekDriveFileHead,
  saveDesignatedDriveFolder,
  signInForGoogleDrive,
  signOutGoogleDrive,
  subscribeDriveAuth,
  type DataCategory,
  type DesignatedDriveFolder,
  type DriveFileEntry,
  type DriveHeadPreview,
  type DriveRecursiveFileEntry,
  type GoogleDriveUser,
} from '../services/googleDriveAuth';

const GITHUB_MAX_FILE_BYTES = 100 * 1024 * 1024;

interface BreadcrumbNode {
  id: string;
  name: string;
}

interface StagedDiskFileRef {
  name: string;
  sizeBytes: number;
}

interface GoogleDriveFetchPanelProps {
  stagedFiles: StagedDiskFileRef[];
  onServerSnapshot: (data: Record<string, unknown>) => void;
  onRefreshDisk: () => Promise<void>;
  onDesignatedFolderChange?: (folder: DesignatedDriveFolder | null) => void;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) {
    return '—';
  }
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(
    units.length - 1,
    Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)),
  );
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx >= 2 ? 2 : 1)} ${units[idx]}`;
}

function isPreviewableDataFile(file: DriveFileEntry): boolean {
  if (file.isFolder) return false;
  if (file.isGoogleSheet) return true;
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.csv') ||
    lower.endsWith('.tsv') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.json') ||
    lower.endsWith('.asc') ||
    lower.endsWith('.ctl')
  );
}

function sanitizeRelativeForMatch(rel: string): string {
  return rel
    .trim()
    .replace(/\\/g, '/')
    .split('/')
    .filter(Boolean)
    .map((seg) => seg.replace(/[^a-zA-Z0-9._-]/g, '_'))
    .join('/');
}

export function GoogleDriveFetchPanel({
  stagedFiles,
  onServerSnapshot,
  onRefreshDisk,
  onDesignatedFolderChange,
}: GoogleDriveFetchPanelProps) {
  const [user, setUser] = useState<GoogleDriveUser | null>(null);
  const [hasToken, setHasToken] = useState<boolean>(false);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Single designated master folder (persisted ID/name only; token stays memory-only)
  const [designatedFolder, setDesignatedFolder] =
    useState<DesignatedDriveFolder | null>(() => getDesignatedDriveFolder());
  const [pickingFolder, setPickingFolder] = useState<boolean>(
    () => !getDesignatedDriveFolder(),
  );

  // Recursive contents of the designated folder
  const [designatedFiles, setDesignatedFiles] = useState<
    DriveRecursiveFileEntry[]
  >([]);
  const [designatedTruncated, setDesignatedTruncated] =
    useState<boolean>(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | DataCategory>(
    'all',
  );
  const [folderFilterText, setFolderFilterText] = useState<string>('');

  // Folder picker browser state
  const [browseMode, setBrowseMode] = useState<'folder' | 'shared'>('folder');
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbNode[]>([
    { id: 'root', name: 'My Drive' },
  ]);
  const [pickerSearchInput, setPickerSearchInput] = useState<string>('');
  const [linkInput, setLinkInput] = useState<string>('');
  const [pickerItems, setPickerItems] = useState<DriveFileEntry[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);

  const [loadingDrive, setLoadingDrive] = useState<boolean>(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pullingIds, setPullingIds] = useState<Set<string>>(new Set());
  const [pullProgressMsg, setPullProgressMsg] = useState<string | null>(null);
  const [pullSuccessMsg, setPullSuccessMsg] = useState<string | null>(null);
  const [pullErrorMsg, setPullErrorMsg] = useState<string | null>(null);

  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [drivePreview, setDrivePreview] = useState<DriveHeadPreview | null>(
    null,
  );

  useEffect(() => {
    onDesignatedFolderChange?.(designatedFolder);
  }, [designatedFolder, onDesignatedFolderChange]);

  useEffect(() => {
    return subscribeDriveAuth((nextUser, tokenReady) => {
      setUser(nextUser);
      setHasToken(tokenReady);
    });
  }, []);

  const stagedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of stagedFiles) {
      map.set(f.name, f.sizeBytes);
    }
    return map;
  }, [stagedFiles]);

  const isAlreadyStaged = useCallback(
    (entry: DriveRecursiveFileEntry): boolean => {
      const normalized = sanitizeRelativeForMatch(entry.relativePath);
      const diskSize = stagedMap.get(normalized);
      if (diskSize === undefined) return false;
      if (entry.sizeBytes === null) return true;
      return diskSize === entry.sizeBytes;
    },
    [stagedMap],
  );

  const loadDesignatedFolderContents = useCallback(
    async (folder: DesignatedDriveFolder, tokenOverride?: string) => {
      const token = tokenOverride ?? getCachedDriveToken();
      if (!token) {
        setHasToken(false);
        return;
      }
      setLoadingDrive(true);
      setDriveError(null);
      try {
        const res = await listDriveFolderRecursive(token, folder.id);
        setDesignatedFiles(res.files);
        setDesignatedTruncated(res.truncated);
        setSelectedIds(new Set());
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to scan the designated Google Drive folder.';
        setDriveError(msg);
        if (msg.includes('401')) setHasToken(false);
      } finally {
        setLoadingDrive(false);
      }
    },
    [],
  );

  const currentPickerFolder = breadcrumbs[breadcrumbs.length - 1] ?? {
    id: 'root',
    name: 'My Drive',
  };

  const loadPickerList = useCallback(
    async (opts?: {
      tokenOverride?: string;
      folderId?: string;
      mode?: 'folder' | 'shared';
      search?: string;
      appendPageToken?: string;
    }) => {
      const token = opts?.tokenOverride ?? getCachedDriveToken();
      if (!token) {
        setHasToken(false);
        return;
      }
      setLoadingDrive(true);
      setDriveError(null);
      try {
        const mode = opts?.mode ?? browseMode;
        const folderId = opts?.folderId ?? currentPickerFolder.id;
        const res = await listDriveItems(token, {
          mode,
          folderId,
          search: opts?.search,
          pageToken: opts?.appendPageToken,
        });
        // Show folders first so designating a folder is effortless
        const sorted = [...res.files].sort((a, b) => {
          if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
          return a.name.localeCompare(b.name);
        });
        setPickerItems((prev) =>
          opts?.appendPageToken ? [...prev, ...sorted] : sorted,
        );
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to browse Google Drive folders.';
        setDriveError(msg);
        if (msg.includes('401')) setHasToken(false);
      } finally {
        setLoadingDrive(false);
      }
    },
    [browseMode, currentPickerFolder.id],
  );

  const designateFolder = useCallback(
    async (folder: { id: string; name: string }, tokenOverride?: string) => {
      const saved = saveDesignatedDriveFolder(folder);
      setDesignatedFolder(saved);
      setPickingFolder(false);
      setCategoryFilter('all');
      setFolderFilterText('');
      setPullSuccessMsg(null);
      setPullErrorMsg(null);
      await loadDesignatedFolderContents(saved, tokenOverride);
    },
    [loadDesignatedFolderContents],
  );

  const handleSignIn = async (forceAccountSelect = false) => {
    setSigningIn(true);
    setAuthError(null);
    setDriveError(null);
    try {
      const { user: signedUser, accessToken } =
        await signInForGoogleDrive(forceAccountSelect);
      setUser(signedUser);
      setHasToken(true);

      if (designatedFolder && !pickingFolder) {
        await loadDesignatedFolderContents(designatedFolder, accessToken);
      } else {
        await loadPickerList({
          tokenOverride: accessToken,
          mode: 'folder',
          folderId: 'root',
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGoogleDrive();
    setUser(null);
    setHasToken(false);
    setDesignatedFiles([]);
    setPickerItems([]);
    setSelectedIds(new Set());
    setDrivePreview(null);
    setPullSuccessMsg(null);
    setPullErrorMsg(null);
    setDriveError(null);
  };

  const handleDesignateFromLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getCachedDriveToken();
    if (!token) {
      setDriveError('Please sign in with Google first.');
      return;
    }
    const id = extractDriveId(linkInput);
    if (!id) {
      setDriveError(
        'Paste a valid Google Drive folder URL (e.g. https://drive.google.com/drive/folders/...) or folder ID.',
      );
      return;
    }
    setLoadingDrive(true);
    setDriveError(null);
    try {
      const meta = await getDriveItemMetadata(token, id);
      if (!meta.isFolder) {
        setDriveError(
          `"${meta.name}" is a single file, not a folder. Please paste a Google Drive folder link so every dataset inside it is available in one place.`,
        );
        return;
      }
      setLinkInput('');
      await designateFolder({ id: meta.id, name: meta.name }, token);
    } catch (err) {
      setDriveError(
        err instanceof Error
          ? err.message
          : 'Unable to open that Google Drive folder link.',
      );
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleOpenPickerFolder = async (folder: DriveFileEntry) => {
    const nextTrail = [...breadcrumbs, { id: folder.id, name: folder.name }];
    setBrowseMode('folder');
    setPickerSearchInput('');
    setBreadcrumbs(nextTrail);
    await loadPickerList({ mode: 'folder', folderId: folder.id, search: '' });
  };

  const handleBreadcrumbClick = async (idx: number) => {
    const nextTrail = breadcrumbs.slice(0, idx + 1);
    const target = nextTrail[nextTrail.length - 1];
    setBrowseMode('folder');
    setPickerSearchInput('');
    setBreadcrumbs(nextTrail);
    await loadPickerList({ mode: 'folder', folderId: target.id, search: '' });
  };

  const handleStartChangeFolder = async () => {
    setPickingFolder(true);
    setDriveError(null);
    setBreadcrumbs([{ id: 'root', name: 'My Drive' }]);
    setBrowseMode('folder');
    await loadPickerList({ mode: 'folder', folderId: 'root', search: '' });
  };

  const handlePreviewDriveFile = async (file: DriveFileEntry) => {
    const token = getCachedDriveToken();
    if (!token) {
      setDriveError('Google Drive session expired. Please reconnect.');
      setHasToken(false);
      return;
    }
    setPreviewingId(file.id);
    setDriveError(null);
    try {
      const preview = await peekDriveFileHead(token, file);
      setDrivePreview(preview);
    } catch (err) {
      setDriveError(
        err instanceof Error ? err.message : 'Unable to preview file head.',
      );
    } finally {
      setPreviewingId(null);
    }
  };

  const pullFilesToWorkspace = async (targets: DriveRecursiveFileEntry[]) => {
    if (targets.length === 0) return;

    const token = getCachedDriveToken();
    if (!token) {
      setHasToken(false);
      setPullErrorMsg(
        'Google Drive session expired. Please click Sign in with Google again.',
      );
      return;
    }

    setPullErrorMsg(null);
    setPullSuccessMsg(null);

    let pulledCount = 0;
    let totalPulledBytes = 0;
    const failedNames: string[] = [];

    for (let i = 0; i < targets.length; i++) {
      const file = targets[i];
      setPullingIds(new Set([file.id]));
      setPullProgressMsg(
        `Syncing ${i + 1}/${targets.length} from "${designatedFolder?.name ?? 'Drive'}": ${file.relativePath} (${formatBytes(file.sizeBytes)}) → /data/gridded_imd…`,
      );

      try {
        const res = await fetch('/api/drive/pull', {
          method: 'POST',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            fileId: file.id,
            filename: file.name,
            relativePath: file.relativePath,
            mimeType: file.mimeType,
          }),
        });

        const text = await res.text();
        let data: Record<string, unknown> = {};
        try {
          data = JSON.parse(text) as Record<string, unknown>;
        } catch {
          throw new Error(`HTTP ${res.status} non-JSON response`);
        }

        if (res.status === 401) {
          clearCachedDriveToken();
          setHasToken(false);
          throw new Error(
            typeof data.error === 'string'
              ? data.error
              : 'Google Drive authorization expired (401).',
          );
        }

        if (!res.ok || data.ok !== true) {
          throw new Error(
            typeof data.error === 'string'
              ? data.error
              : `Sync failed (HTTP ${res.status})`,
          );
        }

        pulledCount += 1;
        totalPulledBytes += Number(data.sizeBytes ?? file.sizeBytes ?? 0);
        onServerSnapshot(data);
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Sync error';
        failedNames.push(`${file.relativePath} (${reason})`);
      }
    }

    setPullingIds(new Set());
    setPullProgressMsg(null);
    await onRefreshDisk();

    if (pulledCount > 0) {
      setPullSuccessMsg(
        `Synced ${pulledCount} file${pulledCount === 1 ? '' : 's'} (${formatBytes(totalPulledBytes)}) into /data/gridded_imd. All synced files are now ready in Section 2 below.`,
      );
      setSelectedIds(new Set());
    }
    if (failedNames.length > 0) {
      setPullErrorMsg(`Could not sync: ${failedNames.join('; ')}`);
    }
  };

  // Filtered view of designated folder contents
  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | DataCategory, number> = {
      all: designatedFiles.length,
      imd_tmax: 0,
      gridded_rain: 0,
      climate_index: 0,
      traditional_knowledge: 0,
      general: 0,
    };
    for (const f of designatedFiles) {
      counts[f.category] += 1;
    }
    return counts;
  }, [designatedFiles]);

  const filteredDesignatedFiles = useMemo(() => {
    const q = folderFilterText.trim().toLowerCase();
    return designatedFiles.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) {
        return false;
      }
      if (q && !f.relativePath.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [categoryFilter, designatedFiles, folderFilterText]);

  const unstagedFiles = useMemo(
    () => filteredDesignatedFiles.filter((f) => !isAlreadyStaged(f)),
    [filteredDesignatedFiles, isAlreadyStaged],
  );

  const selectedEntries = useMemo(
    () => filteredDesignatedFiles.filter((f) => selectedIds.has(f.id)),
    [filteredDesignatedFiles, selectedIds],
  );

  const allVisibleSelected =
    filteredDesignatedFiles.length > 0 &&
    filteredDesignatedFiles.every((f) => selectedIds.has(f.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredDesignatedFiles.map((f) => f.id)));
    }
  };

  const selectedOverGithub = selectedEntries.filter(
    (f) => (f.sizeBytes ?? 0) > GITHUB_MAX_FILE_BYTES,
  ).length;

  return (
    <div className="space-y-4">
      {!hasToken ? (
        <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-inset)] p-6 text-center space-y-3.5">
          <FolderCheck className="w-9 h-9 mx-auto text-[var(--accent-teal)]" />
          <div className="space-y-1 max-w-xl mx-auto">
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              {designatedFolder
                ? `Reconnect Designated Google Drive Folder: "${designatedFolder.name}"`
                : 'Connect Your One Designated Google Drive Data Folder'}
            </p>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              {designatedFolder
                ? `Sign in with Google to automatically open "${designatedFolder.name}" and sync any IMD Tmax, gridded rainfall, climate index, or traditional knowledge files straight into /data/gridded_imd in one click.`
                : 'Designate one single Google Drive folder as your master data hub. Every dataset inside it (and its subfolders) is auto-categorized and ready to preview or sync into /data/gridded_imd whenever you test.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {/* Official Google Sign-In Button Styling */}
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleSignIn(false)}
              className="inline-flex items-center gap-3 px-4 h-10 rounded-[4px] bg-white hover:bg-[#F8FAFD] active:bg-[#E8F0FE] border border-[#747775] text-[#1F1F1F] text-sm font-medium shadow-xs transition-colors disabled:opacity-60"
              style={{ fontFamily: 'Roboto, Inter, system-ui, sans-serif' }}
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
              ) : (
                <svg
                  className="w-[18px] h-[18px] shrink-0"
                  viewBox="0 0 18 18"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"
                  />
                  <path
                    fill="#34A853"
                    d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
                  />
                  <path
                    fill="#EA4335"
                    d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
                  />
                </svg>
              )}
              <span>
                {signingIn
                  ? 'Connecting to Google Drive…'
                  : user
                    ? 'Reconnect Google Drive'
                    : 'Sign in with Google'}
              </span>
            </button>
          </div>

          {user && (
            <p className="text-[11px] text-[var(--ink-muted)]">
              Signed in as <span className="font-mono">{user.email}</span>.
              Click above to refresh your temporary in-memory Google Drive read
              session.
            </p>
          )}

          {authError && (
            <div className="max-w-xl mx-auto rounded-md bg-red-50 border border-red-200 px-3.5 py-2 text-xs text-red-700 text-left">
              {authError}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Connected Account Header */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-[var(--border-card)] bg-[var(--bg-inset)] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <CheckCircle2 className="w-4 h-4 text-[var(--accent-teal)] shrink-0" />
              <span className="font-semibold text-[var(--ink-primary)]">
                Google Drive Connected
              </span>
              {user?.email && (
                <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                  ({user.email})
                </span>
              )}
              <span className="text-[var(--ink-subtle)]">·</span>
              <span className="text-[11px] text-[var(--ink-secondary)]">
                Unified Workspace Hub:{' '}
                <span className="font-mono font-semibold text-[var(--accent-teal)]">
                  /data/gridded_imd
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSignIn(true)}
                className="px-2.5 py-1 rounded border border-[var(--border-card)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[11px] text-[var(--ink-secondary)]"
              >
                Switch Account
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-card)] bg-[var(--bg-surface)] hover:border-red-300 hover:text-red-700 text-[11px] text-[var(--ink-secondary)]"
              >
                <LogOut className="w-3 h-3" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* VIEW A: Choose / Change the Single Designated Folder */}
          {pickingFolder || !designatedFolder ? (
            <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-[var(--ink-primary)] uppercase tracking-wider font-mono">
                    Step 1 — Pick Your One Designated Google Drive Data Folder
                  </h3>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                    Paste your master folder link below, or browse Drive and
                    click <strong>Designate Folder</strong>. Subfolders inside
                    it (Tmax, Gridded Rainfall, Climate Indices, Traditional
                    Knowledge) are scanned automatically.
                  </p>
                </div>
                {designatedFolder && (
                  <button
                    type="button"
                    onClick={() => setPickingFolder(false)}
                    className="px-2.5 py-1 rounded border border-[var(--border-card)] text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    Back to &ldquo;{designatedFolder.name}&rdquo;
                  </button>
                )}
              </div>

              {/* Direct Paste Folder URL / ID */}
              <form
                onSubmit={(e) => void handleDesignateFromLink(e)}
                className="flex flex-col sm:flex-row gap-2"
              >
                <div className="relative flex-1">
                  <Link2 className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="Paste Google Drive folder link (https://drive.google.com/drive/folders/...) or Folder ID…"
                    className="w-full pl-8 pr-3 py-2 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!linkInput.trim() || loadingDrive}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-teal)] text-white hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                >
                  <FolderCheck className="w-3.5 h-3.5" />
                  <span>Set as Designated Folder</span>
                </button>
              </form>

              {/* Browse My Drive / Shared With Me to pick a folder */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setBrowseMode('folder');
                      setBreadcrumbs([{ id: 'root', name: 'My Drive' }]);
                      void loadPickerList({
                        mode: 'folder',
                        folderId: 'root',
                        search: '',
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium border ${
                      browseMode === 'folder'
                        ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)] font-semibold'
                        : 'bg-[var(--bg-inset)] border-[var(--border-card)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    <FolderOpen className="w-3 h-3 text-[var(--accent-teal)]" />
                    <span>My Drive</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBrowseMode('shared');
                      void loadPickerList({ mode: 'shared', search: '' });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium border ${
                      browseMode === 'shared'
                        ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)] font-semibold'
                        : 'bg-[var(--bg-inset)] border-[var(--border-card)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    <Users className="w-3 h-3 text-[var(--accent-teal)]" />
                    <span>Shared With Me</span>
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadPickerList({
                      mode: 'folder',
                      folderId: currentPickerFolder.id,
                      search: pickerSearchInput.trim(),
                    });
                  }}
                  className="flex gap-1.5"
                >
                  <div className="relative">
                    <Search className="w-3 h-3 text-[var(--ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pickerSearchInput}
                      onChange={(e) => setPickerSearchInput(e.target.value)}
                      placeholder="Find folder by name…"
                      className="pl-7 pr-2.5 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-card)] text-xs text-[var(--ink-primary)] w-48 focus:outline-none focus:border-[var(--accent-teal)]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded border border-[var(--border-card)] bg-[var(--bg-inset)] text-xs text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    Find
                  </button>
                </form>
              </div>

              {browseMode === 'folder' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <div className="flex flex-wrap items-center gap-1 text-[var(--ink-secondary)]">
                    {breadcrumbs.map((node, idx) => (
                      <React.Fragment key={node.id}>
                        {idx > 0 && (
                          <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-subtle)]" />
                        )}
                        <button
                          type="button"
                          onClick={() => void handleBreadcrumbClick(idx)}
                          className={`hover:underline ${
                            idx === breadcrumbs.length - 1
                              ? 'font-semibold text-[var(--ink-primary)]'
                              : 'text-[var(--accent-teal)]'
                          }`}
                        >
                          {node.name}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>
                  {currentPickerFolder.id !== 'root' && (
                    <button
                      type="button"
                      onClick={() =>
                        void designateFolder({
                          id: currentPickerFolder.id,
                          name: currentPickerFolder.name,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[var(--accent-teal)] text-white text-[11px] font-sans font-semibold hover:opacity-95"
                    >
                      <FolderCheck className="w-3.5 h-3.5" />
                      <span>
                        Designate &ldquo;{currentPickerFolder.name}&rdquo;
                      </span>
                    </button>
                  )}
                </div>
              )}

              {driveError && (
                <div className="rounded-md bg-red-50 border border-red-200 px-3.5 py-2 text-xs text-red-700">
                  {driveError}
                </div>
              )}

              <div className="max-h-[260px] overflow-y-auto rounded-md border border-[var(--border-card)]">
                {loadingDrive && pickerItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--ink-muted)] flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-teal)]" />
                    <span>Loading Google Drive folders…</span>
                  </div>
                ) : pickerItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--ink-muted)]">
                    No folders or files found here.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {pickerItems.map((item) => (
                        <tr
                          key={item.id}
                          className="hover:bg-[var(--bg-surface-hover)]"
                        >
                          <td className="py-2 px-3 font-mono text-[var(--ink-primary)]">
                            {item.isFolder ? (
                              <button
                                type="button"
                                onClick={() => void handleOpenPickerFolder(item)}
                                className="inline-flex items-center gap-2 font-semibold text-[var(--accent-teal)] hover:underline text-left"
                              >
                                <Folder className="w-3.5 h-3.5 shrink-0" />
                                <span className="break-all">{item.name}</span>
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-2 text-[var(--ink-muted)]">
                                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                                <span className="break-all">{item.name}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            {item.isFolder ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleOpenPickerFolder(item)
                                  }
                                  className="px-2.5 py-1 rounded border border-[var(--border-card)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-active)] text-[11px] text-[var(--ink-primary)]"
                                >
                                  Open
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void designateFolder({
                                      id: item.id,
                                      name: item.name,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent-teal)] text-white hover:opacity-95 text-[11px] font-semibold"
                                >
                                  <FolderCheck className="w-3 h-3" />
                                  <span>Designate Folder</span>
                                </button>
                              </div>
                            ) : (
                              <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                                {formatBytes(item.sizeBytes)}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {nextPageToken && (
                <div className="text-center">
                  <button
                    type="button"
                    disabled={loadingDrive}
                    onClick={() =>
                      void loadPickerList({ appendPageToken: nextPageToken })
                    }
                    className="px-3 py-1 rounded border border-[var(--border-card)] bg-[var(--bg-inset)] text-xs text-[var(--ink-primary)]"
                  >
                    Load More
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* VIEW B: Active Designated Master Data Folder */
            <div className="space-y-3.5">
              {/* Designated Folder Control Banner */}
              <div className="rounded-lg border border-sky-300 bg-sky-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <FolderCheck className="w-4 h-4 text-[var(--accent-teal)] shrink-0" />
                    <span className="text-xs font-mono uppercase tracking-wider text-sky-900 font-semibold">
                      Designated Master Data Folder
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[var(--ink-primary)]">
                    {designatedFolder.name}
                    <span className="ml-2 text-xs font-normal font-mono text-[var(--ink-secondary)]">
                      ({designatedFiles.length} data file
                      {designatedFiles.length === 1 ? '' : 's'} discovered across
                      all subfolders)
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      pullingIds.size > 0 ||
                      loadingDrive ||
                      unstagedFiles.length === 0
                    }
                    onClick={() => void pullFilesToWorkspace(unstagedFiles)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-[var(--accent-teal)] text-white hover:opacity-95 disabled:opacity-50"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    <span>
                      {unstagedFiles.length === 0
                        ? 'All Visible Files Synced'
                        : `Sync ${unstagedFiles.length} Unstaged File${unstagedFiles.length === 1 ? '' : 's'}`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={loadingDrive}
                    onClick={() =>
                      void loadDesignatedFolderContents(designatedFolder)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-[var(--border-card)] bg-white hover:bg-[var(--bg-surface-hover)] text-[var(--ink-primary)]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[var(--accent-teal)] ${loadingDrive ? 'animate-spin' : ''}`}
                    />
                    <span>Rescan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleStartChangeFolder()}
                    className="px-3 py-2 rounded-md text-xs font-medium border border-[var(--border-card)] bg-white hover:bg-[var(--bg-surface-hover)] text-[var(--ink-secondary)]"
                  >
                    Change Folder
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      clearDesignatedDriveFolder();
                      setDesignatedFolder(null);
                      setDesignatedFiles([]);
                      void handleStartChangeFolder();
                    }}
                    className="px-2.5 py-2 rounded-md text-xs text-[var(--ink-muted)] hover:text-red-700"
                    title="Unlink designated folder"
                  >
                    Unlink
                  </button>
                </div>
              </div>

              {/* Category Filter Strip + Quick Search inside Designated Folder */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all' as const, label: 'All Data' },
                      {
                        id: 'imd_tmax' as const,
                        label: DATA_CATEGORY_LABELS.imd_tmax,
                      },
                      {
                        id: 'gridded_rain' as const,
                        label: DATA_CATEGORY_LABELS.gridded_rain,
                      },
                      {
                        id: 'climate_index' as const,
                        label: DATA_CATEGORY_LABELS.climate_index,
                      },
                      {
                        id: 'traditional_knowledge' as const,
                        label: DATA_CATEGORY_LABELS.traditional_knowledge,
                      },
                      {
                        id: 'general' as const,
                        label: DATA_CATEGORY_LABELS.general,
                      },
                    ] as const
                  ).map((tab) => {
                    const count = categoryCounts[tab.id];
                    if (tab.id !== 'all' && count === 0) return null;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCategoryFilter(tab.id)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                          categoryFilter === tab.id
                            ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)] font-semibold'
                            : 'bg-[var(--bg-inset)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {tab.label} ({count})
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={folderFilterText}
                      onChange={(e) => setFolderFilterText(e.target.value)}
                      placeholder="Filter files in folder…"
                      className="pl-8 pr-3 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] text-xs text-[var(--ink-primary)] w-52 focus:outline-none focus:border-[var(--accent-teal)]"
                    />
                  </div>
                  {selectedEntries.length > 0 && (
                    <button
                      type="button"
                      disabled={pullingIds.size > 0}
                      onClick={() => void pullFilesToWorkspace(selectedEntries)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[var(--accent-teal)] text-white hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                    >
                      <CloudDownload className="w-3.5 h-3.5" />
                      <span>Fetch Selected ({selectedEntries.length})</span>
                    </button>
                  )}
                </div>
              </div>

              {designatedTruncated && (
                <div className="rounded-md bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900">
                  Showing the first 300 files inside &ldquo;
                  {designatedFolder.name}&rdquo;. Use a more focused subfolder
                  if you have more than 300 files.
                </div>
              )}

              {selectedOverGithub > 0 && (
                <div className="rounded-md bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    {selectedOverGithub} selected file
                    {selectedOverGithub === 1 ? '' : 's'} exceed GitHub&rsquo;s
                    100 MB limit. They will still sync into{' '}
                    <span className="font-mono">/data/gridded_imd</span> for
                    live testing and analysis.
                  </span>
                </div>
              )}

              {pullProgressMsg && (
                <div className="rounded-md border border-sky-200 bg-sky-50/80 px-3.5 py-2.5 text-xs text-sky-900 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-teal)] shrink-0" />
                  <span className="font-mono">{pullProgressMsg}</span>
                </div>
              )}

              {pullSuccessMsg && (
                <div className="rounded-md border border-sky-300 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-950 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent-teal)] shrink-0 mt-0.5" />
                  <span>{pullSuccessMsg}</span>
                </div>
              )}

              {(driveError || pullErrorMsg) && (
                <div className="rounded-md bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                  {driveError || pullErrorMsg}
                </div>
              )}

              {/* Designated Folder Recursive File Catalog */}
              <div className="max-h-[360px] overflow-y-auto rounded-md border border-[var(--border-card)]">
                {loadingDrive && designatedFiles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--ink-muted)] flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-teal)]" />
                    <span>
                      Scanning all subfolders inside &ldquo;
                      {designatedFolder.name}&rdquo;…
                    </span>
                  </div>
                ) : filteredDesignatedFiles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--ink-muted)]">
                    No files found in &ldquo;{designatedFolder.name}&rdquo;
                    matching this filter. Add your IMD Tmax `.csv`, gridded
                    rainfall parts, climate indices, or traditional knowledge
                    files into that Google Drive folder and click{' '}
                    <strong>Rescan</strong>.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                        <th className="py-2 px-3 w-8">
                          <input
                            type="checkbox"
                            checked={allVisibleSelected}
                            onChange={toggleSelectAllVisible}
                            aria-label="Select all visible files"
                          />
                        </th>
                        <th className="py-2 px-3">
                          Path in Designated Folder
                        </th>
                        <th className="py-2 px-3">Data Type</th>
                        <th className="py-2 px-3 text-right">Size / GitHub</th>
                        <th className="py-2 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                      {filteredDesignatedFiles.map((item) => {
                        const isPulling = pullingIds.has(item.id);
                        const staged = isAlreadyStaged(item);
                        const overGithub =
                          (item.sizeBytes ?? 0) > GITHUB_MAX_FILE_BYTES;
                        return (
                          <tr
                            key={item.id}
                            className="hover:bg-[var(--bg-surface-hover)]"
                          >
                            <td className="py-2 px-3">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(item.id)}
                                onChange={() => toggleSelect(item.id)}
                                aria-label={`Select ${item.relativePath}`}
                              />
                            </td>
                            <td className="py-2 px-3 font-mono text-[var(--ink-primary)]">
                              <div className="flex items-center gap-2">
                                <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent-teal)] shrink-0" />
                                <span className="break-all">
                                  {item.relativePath}
                                </span>
                                {staged && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 border border-sky-300 text-sky-900 font-semibold whitespace-nowrap">
                                    Synced
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-inset)] border border-[var(--border-card)] text-[var(--ink-secondary)]">
                                {DATA_CATEGORY_LABELS[item.category]}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-[var(--ink-secondary)] whitespace-nowrap">
                              <div>{formatBytes(item.sizeBytes)}</div>
                              {item.sizeBytes !== null && (
                                <div
                                  className={`text-[10px] ${
                                    overGithub
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-sky-700'
                                  }`}
                                >
                                  {overGithub ? '> 100 MB' : '≤ 100 MB OK'}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {isPreviewableDataFile(item) && (
                                  <button
                                    type="button"
                                    disabled={previewingId === item.id}
                                    onClick={() =>
                                      void handlePreviewDriveFile(item)
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-card)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-active)] text-[11px] text-[var(--ink-primary)]"
                                  >
                                    <Eye className="w-3 h-3 text-[var(--accent-teal)]" />
                                    <span>
                                      {previewingId === item.id
                                        ? 'Reading…'
                                        : 'Peek'}
                                    </span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={pullingIds.size > 0}
                                  onClick={() =>
                                    void pullFilesToWorkspace([item])
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold disabled:opacity-50 ${
                                    staged
                                      ? 'border border-[var(--border-card)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-surface-active)]'
                                      : 'bg-[var(--accent-teal)] text-white hover:opacity-95'
                                  }`}
                                >
                                  {isPulling ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <CloudDownload className="w-3 h-3" />
                                  )}
                                  <span>
                                    {isPulling
                                      ? 'Syncing…'
                                      : staged
                                        ? 'Re-sync'
                                        : 'Fetch'}
                                  </span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Direct-from-Drive Constant-Memory Head Preview */}
              {drivePreview && (
                <div className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-inset)] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                      Live Google Drive Head Preview: {drivePreview.name} (
                      {formatBytes(drivePreview.sizeBytes)})
                    </div>
                    <button
                      type="button"
                      onClick={() => setDrivePreview(null)}
                      className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    >
                      Close
                    </button>
                  </div>
                  {drivePreview.header.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {drivePreview.header.map((col, idx) => (
                        <span
                          key={`${col}-${idx}`}
                          className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-card)] font-mono text-[11px] text-[var(--accent-teal)]"
                        >
                          {col}
                        </span>
                      ))}
                    </div>
                  )}
                  <pre className="overflow-x-auto rounded bg-[var(--bg-surface)] border border-[var(--border-card)] p-3 text-[11px] font-mono text-[var(--ink-secondary)] leading-relaxed">
                    {drivePreview.sampleLines.join('\n')}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
