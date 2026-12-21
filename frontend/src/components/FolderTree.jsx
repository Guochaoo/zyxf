// 左侧目录树（借鉴 BoardUI TreeView：连接主干 + 弧形 SVG 分支 + 柔雾展开动画）：
// - 文件夹图标保留用户偏好的 BsFolder / BsFolder2Open，文件图标走 FileIcon（BsFiletype*）；
// - 展开箭头独立于跳转链接，键盘 Enter/Space 均可切换；
// - 祖先链随当前路由自动展开，并监听全局 folders-changed 自动刷新。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { BsFolder, BsFolder2Open } from 'react-icons/bs';
import FileIcon from './FileIcon.jsx';
import GlideList from './GlideList.jsx';
import { FolderTreeSkeleton } from './Skeleton.jsx';
import { useFolderTree } from '../hooks/useFolderTree.js';
import { openFilePreview } from '../ui.js';
import { SCROLL_HIDE_DELAY_MS } from '../constants/interaction.js';

const INDENT_BASE = 8;
const INDENT_STEP = 20;
const axisX = (depth) => `${18 + depth * INDENT_STEP}px`;

export default function FolderTree({ currentId = 0, className = '' }) {
  const { t } = useTranslation();
  const { tree, rootFiles, loading } = useFolderTree();
  const [expanded, setExpanded] = useState(() => new Set());
  const location = useLocation();
  const currentRef = useRef(currentId);
  currentRef.current = currentId;

  const toggle = useCallback((id) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const activePath = useMemo(() => {
    if (!tree) return [];
    const ids = [];
    const walk = (nodes) => {
      for (const n of nodes) {
        ids.push(n.id);
        if (n.id === currentRef.current) return true;
        if (n.children?.length && walk(n.children)) return true;
        ids.pop();
      }
      return false;
    };
    walk(tree);
    return ids;
  }, [tree, location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setExpanded((prev) => {
      const next = new Set(prev);
      // #62：根节点（id 0）不在 activePath 里（那里只遍历 tree），必须无条件展开。
      next.add(0);
      for (const id of activePath) next.add(id);
      return next;
    });
  }, [activePath]);

  const scrollHideTimer = useRef(null);
  useEffect(() => () => clearTimeout(scrollHideTimer.current), []);
  const handleTreeScroll = (e) => {
    const el = e.currentTarget;
    el.classList.add('is-scrolling');
    clearTimeout(scrollHideTimer.current);
    scrollHideTimer.current = setTimeout(
      () => el.classList.remove('is-scrolling'),
      SCROLL_HIDE_DELAY_MS
    );
  };

  if (loading && !tree) return <FolderTreeSkeleton />;
  if ((!tree || tree.length === 0) && rootFiles.length === 0) return null;

  const rootId = currentId || 0;

  return (
    <aside className={`flex min-h-0 flex-1 flex-col ${className}`.trim()}>
      <div className="px-2 pb-2 text-meta font-medium text-ink-3">{t('tree.title')}</div>
      <nav
        aria-label={t('tree.title')}
        className="rb-side-scroll -mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-2"
        onScroll={handleTreeScroll}
      >
        <GlideList
          role="tree"
          aria-label={t('tree.title')}
          className="flex min-w-0 flex-col"
          highlightClassName="bg-hover"
        >
          <TreeNode
            node={{ id: 0, name: t('tree.home'), children: tree || [], files: rootFiles }}
            depth={0}
            currentId={rootId}
            expanded={expanded}
            onToggle={toggle}
            continuingLevels={[]}
            hasNext={false}
          />
        </GlideList>
      </nav>
    </aside>
  );
}

/** 连接主干 + 弧形分支 SVG（借鉴 BoardUI TreeGuides）。 */
function TreeGuides({ depth, continuingLevels, hasNext, expanded, branchWidth }) {
  return (
    <span aria-hidden className="rb-tree-guides pointer-events-none absolute inset-0">
      {continuingLevels.map((lvl) => (
        <span
          key={lvl}
          className="absolute -inset-y-px w-px bg-current"
          style={{ left: axisX(lvl) }}
        />
      ))}
      {depth > 0 && (
        <span
          className="absolute -inset-y-px"
          style={{ left: axisX(depth - 1), width: branchWidth }}
        >
          <span
            className="absolute left-0 top-0 w-px bg-current"
            style={{ bottom: 'calc(50% + 6px)' }}
          />
          <svg
            width={branchWidth}
            height="7"
            viewBox={`0 0 ${branchWidth} 7`}
            fill="none"
            className="absolute left-0"
            style={{ top: 'calc(50% - 6px)' }}
          >
            <path
              d={`M0.5 0 Q0.5 6 6.5 6 H${branchWidth - 0.5}`}
              stroke="currentColor"
              strokeWidth="1"
            />
          </svg>
          {hasNext && (
            <span
              className="absolute left-0 bottom-0 w-px bg-current"
              style={{ top: 'calc(50% - 6px)' }}
            />
          )}
        </span>
      )}
      {expanded && (
        <span
          className="absolute -bottom-px w-px bg-current"
          style={{ left: axisX(depth), top: 'calc(50% + 8px)' }}
        />
      )}
    </span>
  );
}

function TreeNode({ node, depth, currentId, expanded, onToggle, continuingLevels, hasNext }) {
  const { t } = useTranslation();
  const isCurrent = node.id === currentId;
  const children = node.children || [];
  const files = node.files || [];
  const hasChildren = children.length > 0;
  const hasFiles = files.length > 0;
  const expandable = hasChildren || hasFiles;
  const open = expanded.has(node.id);
  const FolderIcon = open && expandable ? BsFolder2Open : BsFolder;

  const nextContinuing = depth > 0 && hasNext ? [...continuingLevels, depth - 1] : continuingLevels;
  const totalItems = children.length + files.length;

  const row = (
    <span
      data-glide-row
      data-active={isCurrent ? 'true' : undefined}
      className="rb-tree-row relative flex h-8 min-w-0 w-full items-center gap-1.5 rounded-sm pr-2 text-body leading-none text-ink-2"
      style={{ paddingLeft: `${INDENT_BASE + depth * INDENT_STEP}px` }}
    >
      <TreeGuides
        depth={depth}
        continuingLevels={continuingLevels}
        hasNext={hasNext}
        expanded={expandable && open}
        branchWidth={expandable ? 12 : 16}
      />
      {expandable ? (
        <span
          role="button"
          tabIndex={0}
          aria-expanded={open}
          aria-label={
            open
              ? t('tree.collapseAria', { name: node.name })
              : t('tree.expandAria', { name: node.name })
          }
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggle(node.id);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onToggle(node.id);
            }
          }}
          className="relative z-raised flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-xs text-ink-3 transition-colors hover:text-ink"
        >
          <ChevronRight
            className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? 'rotate-90' : ''}`}
            strokeWidth={1.75}
            aria-hidden
          />
        </span>
      ) : (
        <span aria-hidden className={`h-5 shrink-0 ${depth > 0 ? 'w-2' : 'w-5'}`} />
      )}
      <FolderIcon
        aria-hidden
        className={`h-4 w-4 shrink-0 ${isCurrent ? 'text-ink' : 'text-ink-3'}`}
      />
      <span className="min-w-0 flex-1 truncate">{node.name}</span>
    </span>
  );

  return (
    <div role="treeitem" aria-expanded={expandable ? open : undefined} aria-selected={isCurrent}>
      {isCurrent ? (
        <div aria-current="page">{row}</div>
      ) : (
        <Link className="block rounded-sm focus-visible:outline-hidden" to={node.id === 0 ? '/' : `/folder/${node.id}`}>
          {row}
        </Link>
      )}
      {expandable && open && (
        <div role="group" className="rb-tree-branch">
          {children.map((c, idx) => (
            <TreeNode
              key={c.id}
              node={c}
              depth={depth + 1}
              currentId={currentId}
              expanded={expanded}
              onToggle={onToggle}
              continuingLevels={nextContinuing}
              hasNext={idx < totalItems - 1}
            />
          ))}
          {files.map((f, idx) => (
            <FileRow
              key={`f-${f.id}`}
              file={f}
              depth={depth + 1}
              continuingLevels={nextContinuing}
              hasNext={children.length + idx < totalItems - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FileRow({ file, depth, continuingLevels, hasNext }) {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      role="treeitem"
      aria-selected={false}
      onClick={() => openFilePreview(file, navigate)}
      className="block w-full text-left"
    >
      <span
        data-glide-row
        className="rb-tree-row relative flex h-8 min-w-0 w-full items-center gap-1.5 rounded-sm pr-2 text-body leading-none text-ink-2"
        style={{ paddingLeft: `${INDENT_BASE + depth * INDENT_STEP}px` }}
      >
        <TreeGuides
          depth={depth}
          continuingLevels={continuingLevels}
          hasNext={hasNext}
          expanded={false}
          branchWidth={16}
        />
        <span aria-hidden className={`h-5 shrink-0 ${depth > 0 ? 'w-2' : 'w-5'}`} />
        <FileIcon type="file" ext={file.ext} className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{file.name}</span>
      </span>
    </button>
  );
}
