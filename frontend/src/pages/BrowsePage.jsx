// 浏览页容器（IMPROVE-01）：只做编排——路由参数、数据/同步/拖拽三个 hook 的接线、
// 管理操作与页面级弹窗。展示件在 ./Browse/ 下，数据请求在 ./Browse/use*.js 里。
// 传给 ItemList 的处理器一律 useCallback（IMPROVE-52）：行组件 memo 依赖
// 处理器身份稳定，每次渲染换新闭包会让列表行全部跟着重渲染。
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Archive, CloudUpload, FolderPlus, Home, RotateCw, Sparkles } from 'lucide-react';
import {
  createFolder,
  deleteFile,
  deleteFolder,
  getFileUrl,
  renameFile,
  renameFolder,
} from '../api.js';
import { useAuth } from '../auth.jsx';
import Toast from '../components/Toast.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import NamePromptDialog from '../components/NamePromptDialog.jsx';
import SearchBar from '../components/SearchBar.jsx';
import { Breadcrumb, BreadcrumbItem } from '../components/Breadcrumb.jsx';
import { downloadAndAlert, errMsg, notifyFoldersChanged } from '../utils.js';
import { useFolderContents } from './Browse/useFolderContents.js';
import { useItemDragDrop } from './Browse/useItemDragDrop.js';
import { useOssSync } from './Browse/useOssSync.js';
import ItemList from './Browse/ItemList.jsx';
import RenameDialog from './Browse/RenameDialog.jsx';
import { FloatingPill, ToolbarIconButton } from './Browse/primitives.jsx';

// 非首屏浮层按需加载，避免首屏解析全部预览器与上传弹窗代码。
const Preview = lazy(() => import('../components/Preview/index.jsx'));
const UploadDialog = lazy(() => import('../components/UploadDialog.jsx'));
const ForkLearnModal = lazy(() => import('../components/ForkLearnModal.jsx'));

export default function BrowsePage() {
  const { id: idParam } = useParams();
  const folderId = Number(idParam) || 0;
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin } = useAuth();
  const { t } = useTranslation();

  const { data, loading, err, sort, order, setSort, refresh, toggleSort } =
    useFolderContents(folderId);
  const { syncing, syncNotice, clearSyncNotice, onSyncRefresh } = useOssSync(refresh);
  const {
    dragging,
    dropZone,
    moveError,
    onDragStart,
    onDragEnd,
    onRowDragOver,
    onRowDragLeave,
    onRowDrop,
  } = useItemDragDrop({ data, folderId, sort, isAdmin, setSort, refresh });

  const [previewing, setPreviewing] = useState(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [forkLearnTarget, setForkLearnTarget] = useState(null);
  const [category, setCategory] = useState('all');
  const [zipProgress, setZipProgress] = useState(null); // { done, total } | null
  const zipAbortRef = useRef(null);
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  // IMPROVE-53：原生 prompt/confirm/alert 换成站内弹窗 + Toast。
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState(null); // { kind: 'folder'|'file', item }
  const [deleting, setDeleting] = useState(false);
  // 失败提示：Toast 靠 key 重置计时，用递增 id 保证连续两次失败也能重新弹出。
  const [errorNotice, setErrorNotice] = useState(null);
  const showError = useCallback((message) => setErrorNotice({ id: Date.now(), message }), []);

  const closedPreviewIdRef = useRef(null);

  const openPreview = useCallback(
    (file) => {
      closedPreviewIdRef.current = null;
      setPreviewing(file);
      const params = new URLSearchParams(location.search);
      if (params.get('preview') !== String(file.id) || location.state?.previewFile) {
        params.set('preview', String(file.id));
        navigate(`${location.pathname}?${params.toString()}`, { replace: true, state: null });
      }
    },
    [location.pathname, location.search, location.state, navigate]
  );

  const closePreview = useCallback(() => {
    const params = new URLSearchParams(location.search);
    closedPreviewIdRef.current = params.get('preview');
    setPreviewing(null);
    if (params.has('preview') || location.state?.previewFile) {
      params.delete('preview');
      const qs = params.toString();
      navigate(`${location.pathname}${qs ? `?${qs}` : ''}`, { replace: true, state: null });
    }
  }, [location.pathname, location.search, location.state, navigate]);

  // 深链预览：支持搜索跳转的 state.previewFile 以及可分享的 URL ?preview=<fileId>
  useEffect(() => {
    if (loading || !data) return;
    const stateFile = location.state?.previewFile;
    if (stateFile) {
      openPreview(stateFile);
      return;
    }
    const previewParam = new URLSearchParams(location.search).get('preview');
    if (!previewParam) {
      closedPreviewIdRef.current = null;
      return;
    }
    if (previewParam === closedPreviewIdRef.current) return;
    if (!previewing || String(previewing.id) !== previewParam) {
      const targetId = Number(previewParam);
      const matched = (data.files || []).find((f) => f.id === targetId);
      if (matched) setPreviewing(matched);
    }
  }, [data, loading, location.search, location.state, openPreview, previewing]);

  useEffect(() => () => zipAbortRef.current?.abort(), []);
  useEffect(() => {
    setCategory('all');
  }, [folderId]);

  const categoryKeys = useMemo(() => ['all', 'math', 'phychem', 'cs', 'mech', 'general', 'other'], []);
  const categoryKeywords = useMemo(
    () => t('browse.categoryKeywords', { returnObjects: true, defaultValue: {} }),
    [t]
  );

  const showCategoryBar = folderId === 0 && !loading && (data?.folders?.length || 0) >= 8;

  const displayData = useMemo(() => {
    if (!data || !showCategoryBar || category === 'all') return data;
    const kws = Array.isArray(categoryKeywords?.[category]) ? categoryKeywords[category] : [];
    const extraAscii = category === 'cs' ? ['dsp'] : category === 'other' ? ['acm', 'latex'] : [];
    const matchName = (name) => {
      const s = String(name || '');
      const low = s.toLowerCase();
      return kws.some((k) => low.includes(String(k).toLowerCase())) || extraAscii.some((k) => low.includes(k));
    };
    const filteredFolders = (data.folders || []).filter((f) => matchName(f.name));
    const filteredIds = new Set(filteredFolders.map((f) => f.id));
    return {
      ...data,
      folders: filteredFolders,
      ...(data.items
        ? { items: data.items.filter((it) => it.type !== 'folder' || filteredIds.has(it.id)) }
        : {}),
    };
  }, [category, categoryKeywords, data, showCategoryBar]);

  const folderFiles = useMemo(() => data?.files || [], [data]);
  const folderSubfolders = useMemo(() => data?.folders || [], [data]);
  const folderTotalSize = useMemo(
    () =>
      folderFiles.reduce((sum, f) => sum + (Number(f.size) || 0), 0) +
      folderSubfolders.reduce((sum, f) => sum + (Number(f.size) || 0), 0),
    [folderFiles, folderSubfolders]
  );

  const handleZipFolder = useCallback(async () => {
    if (zipProgress || folderFiles.length === 0) return;
    const controller = new AbortController();
    zipAbortRef.current = controller;
    setZipProgress({ done: 0, total: folderFiles.length });
    try {
      const { downloadFilesAsZip } = await import('../utils/zipDownload.js');
      const folderName = data?.folder?.name || t('tree.home');
      await downloadFilesAsZip(folderFiles, folderName, getFileUrl, {
        signal: controller.signal,
        onProgress: (p) => setZipProgress(p),
      });
    } catch (e) {
      if (e?.name !== 'AbortError') {
        showError(errMsg(e, t('browse.zipError')));
      }
    } finally {
      zipAbortRef.current = null;
      setZipProgress(null);
    }
  }, [data?.folder?.name, folderFiles, showError, t, zipProgress]);

  // 管理操作共享骨架：await 动作 → 通知目录树 + 刷新；失败用站内 Toast 提示。
  // notify=false 用于不影响目录树的操作（如删除文件）。
  const runAdmin = useCallback(
    async (fn, failMsg, notify = true) => {
      try {
        await fn();
        if (notify) notifyFoldersChanged();
        refresh();
      } catch (e) {
        showError(errMsg(e, failMsg));
      }
    },
    [refresh, showError]
  );

  const submitCreateFolder = useCallback(
    (name) => {
      const trimmed = name?.trim();
      if (!trimmed) {
        setCreateOpen(false);
        return;
      }
      setCreating(true);
      runAdmin(() => createFolder(trimmed, folderId || null), t('browse.createError'))
        .finally(() => {
          setCreating(false);
          setCreateOpen(false);
        });
    },
    [folderId, runAdmin, t]
  );

  const requestDeleteFolder = useCallback((f) => {
    setConfirmTarget({ kind: 'folder', item: f });
  }, []);

  const requestDeleteFile = useCallback((f) => {
    setConfirmTarget({ kind: 'file', item: f });
  }, []);

  const confirmDelete = useCallback(() => {
    if (!confirmTarget) return;
    const { kind, item } = confirmTarget;
    setDeleting(true);
    runAdmin(
      () => (kind === 'folder' ? deleteFolder(item.id) : deleteFile(item.id)),
      t('browse.deleteError'),
      kind === 'folder'
    ).finally(() => {
      setDeleting(false);
      setConfirmTarget(null);
    });
  }, [confirmTarget, runAdmin, t]);

  const openRenameDialog = useCallback((item) => {
    setRenameTarget(item);
    setRenameValue(item.name);
  }, []);

  const onRenameFolder = useCallback(
    (f) => openRenameDialog({ ...f, type: 'folder' }),
    [openRenameDialog]
  );

  const onRenameFile = useCallback(
    (f) => openRenameDialog({ ...f, type: 'file' }),
    [openRenameDialog]
  );

  const onDownloadFile = useCallback((f) => downloadAndAlert(f, getFileUrl), []);

  const onEnterFolder = useCallback((f) => navigate(`/folder/${f.id}`), [navigate]);

  const closeRenameDialog = () => {
    if (renaming) return;
    setRenameTarget(null);
    setRenameValue('');
  };

  const submitRenameDialog = async (e) => {
    e.preventDefault();
    if (!renameTarget) return;
    const name = renameValue.trim();
    if (!name || name === renameTarget.name) {
      closeRenameDialog();
      return;
    }
    setRenaming(true);
    try {
      if (renameTarget.type === 'folder') {
        await renameFolder(renameTarget.id, name);
      } else {
        await renameFile(renameTarget.id, name);
      }
      notifyFoldersChanged();
      setRenameTarget(null);
      setRenameValue('');
      refresh();
    } catch (err) {
      showError(errMsg(err, t('browse.renameError')));
    } finally {
      setRenaming(false);
    }
  };

  const trail = data?.breadcrumbs ?? data?.breadcrumb ?? [];

  return (
    <div className="space-y-4">
      {/* 工具栏这一行在侧栏收起时要让开左上角的「展开侧边栏」浮动按钮（x=2~30）。
          留 32px 让搜索胶囊左缘落在 x=32，于是两侧间距相等：
            页面左缘 → 按钮左缘 = 2px，按钮宽 28px → 右缘 30px，再到胶囊左缘 32px = 2px。
          整个左侧留白带（0~32）居中，视觉上均衡；之前留 46px 会让右侧空 16px、左侧只 2px。
          收起与否看 App 根节点的 data-sidebar 属性。
          缩进只给工具栏：给整列会让文件列表一起右移、左侧空出一条。 */}
      {/* 宽屏左侧收起时让开展开按钮（32px，与侧栏 320ms 同步过渡避免搜索框文字突变）；
          右侧让开固定「菜单」开关按钮（112px），文件列表本体则继续铺满整行。 */}
      <div className="flex w-full items-center gap-2 lg:pr-[112px] lg:transition-[padding-left] lg:duration-panel lg:ease-out-ui [.app-theme[data-sidebar='collapsed']_&]:lg:pl-[32px]">
        <div className="hidden lg:block min-w-0 flex-1">
          <SearchBar className="w-full max-w-none" />
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0 max-lg:ml-auto">
            <ToolbarIconButton title={t('browse.refresh')} onClick={onSyncRefresh}>
              <RotateCw className={`w-6 h-6 ${syncing ? 'animate-spin' : ''}`} />
            </ToolbarIconButton>
            <button
              onClick={() => setCreateOpen(true)}
              className="rb-toolbar-btn"
            >
              <FolderPlus className="w-4 h-4" strokeWidth={1.75} />
              {t('browse.createFolder')}
            </button>
            <button
              onClick={() => setUploadOpen(true)}
              className="rb-btn-dark h-[34px]"
            >
              <CloudUpload className="w-4 h-4" strokeWidth={1.75} />
              {t('browse.upload')}
            </button>
          </div>
        )}
      </div>

      {/* Floating banners — fixed so they don't disrupt drag layout */}
      {isAdmin && dragging && (
        <FloatingPill className="pointer-events-none text-black/70 bg-black/5 border border-black/10">
          {t('browse.moving', { name: dragging.name })}
          {sort === 'manual'
            ? t('browse.dragSortHint')
            : t('browse.dragMoveHint')}
        </FloatingPill>
      )}
      {moveError && (
        <FloatingPill className="text-red-text bg-red-soft border border-red/30">{moveError}</FloatingPill>
      )}
      {/* 同步结果用顶部 Toast 通知卡（与登录/注册页同一个自定义组件）；
          key 绑定通知 id，保证连续两次结果文本相同时也会重新计时。
          主行给短标题、副行给明细，避免长文案被单行省略号截断。 */}
      {syncNotice && (
        <Toast
          key={syncNotice.id}
          type={syncNotice.ok ? 'success' : 'error'}
          message={syncNotice.message}
          sub={syncNotice.sub}
          onClose={clearSyncNotice}
        />
      )}
      {/* 管理操作失败的站内 Toast（IMPROVE-53）：替代原生 alert，不阻塞主线程。 */}
      {errorNotice && (
        <Toast
          key={errorNotice.id}
          type="error"
          message={errorNotice.message}
          onClose={() => setErrorNotice(null)}
        />
      )}

      {/* Body: breadcrumb trail + folder quick actions + full-width file list (two-column layout). */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Breadcrumb ariaLabel={t('browse.breadcrumbAria')}>
            <BreadcrumbItem icon={Home} to={folderId === 0 ? undefined : '/'} current={folderId === 0}>
              {t('tree.home')}
            </BreadcrumbItem>
            {trail.map((seg, idx) => {
              const isLast = idx === trail.length - 1;
              return (
                <BreadcrumbItem
                  key={seg.id}
                  to={isLast ? undefined : `/folder/${seg.id}`}
                  current={isLast}
                >
                  {seg.name}
                </BreadcrumbItem>
              );
            })}
          </Breadcrumb>
          {folderId !== 0 && !loading && data && (
            <div className="flex flex-wrap items-center gap-1.5">
              {folderFiles.length > 0 && (
                <button
                  type="button"
                  onClick={handleZipFolder}
                  disabled={Boolean(zipProgress)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-control bg-field px-2.5 text-meta font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink disabled:opacity-60 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {zipProgress
                      ? t('browse.zipping', { done: zipProgress.done, total: zipProgress.total })
                      : t('browse.downloadFolderZip', { count: folderFiles.length })}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setForkLearnTarget({
                    kind: 'folder',
                    id: folderId,
                    name: data.folder?.name || '',
                    folderCount: folderSubfolders.length,
                    fileCount: folderFiles.length,
                    totalSize: folderTotalSize,
                  })
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-control bg-green-soft px-2.5 text-meta font-medium text-green-text transition-opacity hover:opacity-85 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{t('forklearn.studyFolder')}</span>
              </button>
            </div>
          )}
        </div>
        {showCategoryBar && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5" role="tablist" aria-label={t('browse.categories.all')}>
            {categoryKeys.map((key) => {
              const active = category === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(key)}
                  className={`h-7 rounded-pill px-3 text-meta font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-ink text-page'
                      : 'bg-field text-ink-2 hover:bg-hover hover:text-ink'
                  }`}
                >
                  {t(`browse.categories.${key}`)}
                </button>
              );
            })}
          </div>
        )}
        <div className="bg-surface rounded-panel overflow-hidden">
        {err ? (
          <div className="py-16 text-center text-red">{err}</div>
        ) : (
          <ItemList
            data={displayData}
            isLoading={loading}
            sort={sort}
            order={order}
            onSort={toggleSort}
            isAdmin={isAdmin}
            dragging={dragging}
            dropZone={dropZone}
            onEnterFolder={onEnterFolder}
            onPreviewFile={openPreview}
            onDeleteFolder={requestDeleteFolder}
            onDeleteFile={requestDeleteFile}
            onRenameFolder={onRenameFolder}
            onRenameFile={onRenameFile}
            onDownloadFile={onDownloadFile}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onRowDragOver={onRowDragOver}
            onRowDragLeave={onRowDragLeave}
            onRowDrop={onRowDrop}
          />
        )}
        </div>
      </div>

      {/* 页脚法务条：仅首页显示，文件夹页不展示。ICP 备案号跳工信部备案系统。
          字体署名随 OPPO Sans 一并移除（2026-12）：全站改用系统字体后不再分发
          该字体，授权里的署名 / 随附协议义务不再适用。 */}
      {folderId === 0 && (
        <footer className="-mt-3.5 text-center text-xs leading-normal text-ink-3">
          <a
            href="https://beian.miit.gov.cn"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-ink-2"
          >
            陕ICP备2026017448号
          </a>
        </footer>
      )}

      <RenameDialog
        target={renameTarget}
        value={renameValue}
        onValueChange={setRenameValue}
        onSubmit={submitRenameDialog}
        onClose={closeRenameDialog}
        renaming={renaming}
      />

      {/* 新建文件夹：站内输入弹窗（IMPROVE-53，替代 window.prompt） */}
      <NamePromptDialog
        open={createOpen}
        title={t('browse.createFolder')}
        placeholder={t('browse.newFolderName')}
        submitLabel={t('common.confirm')}
        onSubmit={submitCreateFolder}
        onClose={() => setCreateOpen(false)}
        busy={creating}
      />

      {/* 删除确认：站内确认弹窗（IMPROVE-53，替代 window.confirm） */}
      <ConfirmDialog
        open={!!confirmTarget}
        title={
          confirmTarget?.kind === 'folder'
            ? t('browse.deleteFolderTitle')
            : t('browse.deleteFileTitle')
        }
        message={
          confirmTarget
            ? confirmTarget.kind === 'folder'
              ? t('browse.confirmDeleteFolder', { name: confirmTarget.item.name })
              : t('browse.confirmDeleteFile', { name: confirmTarget.item.name })
            : ''
        }
        confirmLabel={t('common.delete')}
        onConfirm={confirmDelete}
        onClose={() => setConfirmTarget(null)}
        busy={deleting}
      />

      {/* 自带 Suspense，避免懒加载浮层时把外层 BrowsePage 整页换成 RouteSkeleton。 */}
      {previewing && (
        <Suspense fallback={null}>
          <Preview file={previewing} onClose={closePreview} />
        </Suspense>
      )}
      {forkLearnTarget && (
        <Suspense fallback={null}>
          <ForkLearnModal target={forkLearnTarget} onClose={() => setForkLearnTarget(null)} />
        </Suspense>
      )}
      {uploadOpen && (
        <Suspense fallback={null}>
          <UploadDialog
            folderId={folderId || null}
            onClose={() => setUploadOpen(false)}
            onDone={refresh}
          />
        </Suspense>
      )}
    </div>
  );
}
