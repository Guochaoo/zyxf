import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Download, File, Folder, FolderArchive, Loader2, RefreshCw, Search } from 'lucide-react';
import { formatSize } from '../../utils.js';
import { fetchZipDirectoryTree } from './zipCentralDir.js';
import { reportPreviewEvent } from './telemetry.js';

function filterNodes(nodes, query) {
  if (!query) return nodes;
  const q = query.toLowerCase();
  const out = [];
  for (const node of nodes) {
    if (node.isDir) {
      const matchedChildren = filterNodes(node.children, q);
      if (node.name.toLowerCase().includes(q) || matchedChildren.length > 0) {
        out.push({ ...node, children: matchedChildren });
      }
    } else if (node.name.toLowerCase().includes(q) || node.path.toLowerCase().includes(q)) {
      out.push(node);
    }
  }
  return out;
}

function collectDirPaths(nodes, out = new Set()) {
  for (const node of nodes) {
    if (node.isDir) {
      out.add(node.path);
      collectDirPaths(node.children, out);
    }
  }
  return out;
}

function TreeBranch({ nodes, depth, expanded, forceExpand, onToggle }) {
  return (
    <ul className="space-y-0.5">
      {nodes.map((node) => {
        const isOpen = forceExpand || expanded.has(node.path);
        return (
          <li key={node.path}>
            <div
              className={`flex items-center justify-between gap-2 py-1.5 px-2 rounded-sm text-ui ${
                node.isDir ? 'hover:bg-hover cursor-pointer text-ink font-medium' : 'text-ink-2'
              }`}
              style={{ paddingLeft: `${depth * 18 + 8}px` }}
              onClick={node.isDir ? () => onToggle(node.path) : undefined}
              role={node.isDir ? 'button' : undefined}
              tabIndex={node.isDir ? 0 : undefined}
              onKeyDown={
                node.isDir
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onToggle(node.path);
                      }
                    }
                  : undefined
              }
            >
              <div className="min-w-0 flex items-center gap-1.5">
                {node.isDir ? (
                  <>
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 text-ink-3" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0 text-ink-3" />
                    )}
                    <Folder className="w-4 h-4 shrink-0 text-orange-text" />
                  </>
                ) : (
                  <>
                    <span className="w-3.5 shrink-0" />
                    <File className="w-4 h-4 shrink-0 text-ink-3" />
                  </>
                )}
                <span className="truncate" title={node.path}>
                  {node.name}
                </span>
              </div>
              <span className="shrink-0 text-caption tabular-nums text-ink-3">
                {formatSize(node.size)}
              </span>
            </div>
            {node.isDir && isOpen && node.children.length > 0 && (
              <TreeBranch
                nodes={node.children}
                depth={depth + 1}
                expanded={expanded}
                forceExpand={forceExpand}
                onToggle={onToggle}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * ZipViewer — 压缩包目录清单预览（通过 Range 读取末尾 Central Directory，无需整包下载）。
 */
export default function ZipViewer({ url, file, onDownload }) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());
  const [state, setState] = useState({ status: 'loading', nodes: [], totalFiles: 0, totalSize: 0 });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setState({ status: 'loading', nodes: [], totalFiles: 0, totalSize: 0 });
    setQuery('');

    fetchZipDirectoryTree(url, { fileSize: file?.size, signal: controller.signal })
      .then((tree) => {
        if (cancelled) return;
        // 默认展开顶层目录，兼顾清晰度与首屏信息量
        const initialOpen = new Set(tree.nodes.filter((n) => n.isDir).map((n) => n.path));
        setExpanded(initialOpen);
        setState({
          status: 'ready',
          nodes: tree.nodes,
          totalFiles: tree.totalFiles,
          totalSize: tree.totalSize,
        });
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        setState({ status: 'error', nodes: [], totalFiles: 0, totalSize: 0 });
        reportPreviewEvent({
          file,
          viewer: 'zip',
          event: 'error',
          detail: err?.message || 'zip_cd_failed',
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [url, attempt, file]);

  const filteredNodes = useMemo(() => filterNodes(state.nodes, query.trim()), [state.nodes, query]);

  const toggleDir = (path) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  if (state.status === 'loading') {
    return (
      <div className="h-full flex items-center justify-center gap-2 text-meta text-ink-3">
        <Loader2 className="w-4 h-4 animate-spin" />
        {t('preview.zipLoading')}
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <FolderArchive className="w-10 h-10 text-ink-3" />
        <div className="text-sm text-ink-2">{t('preview.zipFailed')}</div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-field hover:bg-hover text-ink text-ui font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {t('preview.reload')}
          </button>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="flex items-center gap-2 px-4 py-2 rounded-control bg-ink hover:opacity-90 text-page text-ui font-medium transition-opacity cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t('preview.downloadFile')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-surface">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-field/70 border-b border-line">
        <div className="flex items-center gap-2 text-meta text-ink-2">
          <FolderArchive className="w-4 h-4 text-ink-3" />
          <span>
            {t('preview.zipSummary', {
              count: state.totalFiles,
              size: formatSize(state.totalSize),
            })}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-3 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('preview.zipFilterPlaceholder')}
              aria-label={t('preview.zipFilterPlaceholder')}
              className="h-7 w-44 sm:w-56 pl-7 pr-2.5 rounded-sm bg-surface border border-line-strong text-meta text-ink placeholder:text-ink-3 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setExpanded(collectDirPaths(state.nodes))}
            className="px-2 py-1 rounded-sm text-caption text-ink-2 hover:bg-hover hover:text-ink transition-colors cursor-pointer"
          >
            {t('preview.zipExpandAll')}
          </button>
          <button
            type="button"
            onClick={() => setExpanded(new Set())}
            className="px-2 py-1 rounded-sm text-caption text-ink-2 hover:bg-hover hover:text-ink transition-colors cursor-pointer"
          >
            {t('preview.zipCollapseAll')}
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto p-3">
        {filteredNodes.length === 0 ? (
          <div className="py-12 text-center text-meta text-ink-3">{t('preview.zipEmpty')}</div>
        ) : (
          <TreeBranch
            nodes={filteredNodes}
            depth={0}
            expanded={expanded}
            forceExpand={Boolean(query.trim())}
            onToggle={toggleDir}
          />
        )}
      </div>
    </div>
  );
}
