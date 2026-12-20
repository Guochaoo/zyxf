import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Globe, Maximize, X } from 'lucide-react';
import { useFolderTree } from '../hooks/useFolderTree.js';
import PanelHeader from './PanelHeader.jsx';
import { ICON_BUTTON_CLASS } from './ui.js';
import { EASE_COLLAPSE } from '../constants/motion.js';
import { GRAPH_H } from '../constants/layout.js';
import { openFilePreview } from '../ui.js';
import GraphCanvas from './KnowledgeGraph/GraphCanvas.jsx';
import {
  buildDegrees,
  buildGraph,
  endpointId,
  localSubgraph,
  nodeIdOf,
} from './KnowledgeGraph/graphUtils.js';

export { buildDegrees, buildGraph, endpointId, localSubgraph, nodeIdOf };

// 收起状态跨页面导航保留（右栏组件会随路由卸载重建）。
let collapsedPersistent = false;

/**
 * 知识图谱卡片容器：局部子图 + 全库/放大弹窗。
 * 纯图数据逻辑在 ./KnowledgeGraph/graphUtils.js，d3-force 画布在 ./KnowledgeGraph/GraphCanvas.jsx。
 */
export default function KnowledgeGraph({ currentId = 0, className = '', onFullChange }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState(null);
  const [collapsed, setCollapsed] = useState(collapsedPersistent);
  const { tree, rootFiles, loading } = useFolderTree();

  const fullGraph = useMemo(() => buildGraph(tree, rootFiles, t('tree.home')), [tree, rootFiles, t]);
  const { nodes: localNodes, links: localLinks } = useMemo(
    () => localSubgraph(fullGraph.nodes, fullGraph.links, currentId),
    [fullGraph, currentId]
  );
  const { fullNodes, fullLinks } = useMemo(
    () => ({
      fullNodes: fullGraph.nodes.map((n) => ({ ...n })),
      fullLinks: fullGraph.links.map((l) => ({ ...l })),
    }),
    [fullGraph]
  );

  const onNavigate = useCallback(
    (node) => {
      if (node.type === 'folder') {
        navigate(node.isRoot ? '/' : `/folder/${Number(node.id.slice(1))}`);
      } else {
        openFilePreview(node.meta, navigate);
      }
    },
    [navigate]
  );

  const empty = !loading && fullNodes.length <= 1;

  useEffect(() => {
    onFullChange?.(dialog !== null);
  }, [dialog, onFullChange]);

  const onFullChangeRef = useRef(onFullChange);
  onFullChangeRef.current = onFullChange;
  useEffect(() => () => onFullChangeRef.current?.(false), []);

  return (
    <div
      className={`relative flex shrink-0 flex-col bg-surface rounded-panel overflow-hidden ${className}`.trim()}
    >
      <PanelHeader
        title={t('kg.title')}
        collapsed={collapsed}
        onToggleCollapsed={() =>
          setCollapsed((v) => {
            collapsedPersistent = !v;
            return !v;
          })
        }
        expandTitle={t('kg.expand')}
        collapseTitle={t('kg.collapse')}
      >
        {!empty && (
          <>
            <button
              type="button"
              onClick={() => setDialog('full')}
              title={t('kg.viewAll')}
              aria-label={t('kg.viewAll')}
              className={ICON_BUTTON_CLASS}
            >
              <Globe className="h-[15px] w-[15px]" />
            </button>
            <button
              type="button"
              onClick={() => setDialog('local')}
              title={t('kg.zoomIn')}
              aria-label={t('kg.zoomIn')}
              className={ICON_BUTTON_CLASS}
            >
              <Maximize className="h-[15px] w-[15px]" />
            </button>
          </>
        )}
      </PanelHeader>
      <div
        className="overflow-hidden transition-[height] duration-chart"
        style={{
          height: collapsed ? 0 : GRAPH_H,
          transitionTimingFunction: EASE_COLLAPSE,
        }}
      >
        {loading || empty ? (
          <div className="flex h-full items-center justify-center text-meta text-ink-2">
            {loading ? t('common.loading') : t('kg.empty')}
          </div>
        ) : (
          <GraphCanvas
            nodes={localNodes}
            links={localLinks}
            currentId={currentId}
            onNavigate={onNavigate}
            height={GRAPH_H}
          />
        )}
      </div>

      {dialog && !empty && (
        <div
          className="rb-frost-backdrop fixed inset-0 z-modal flex items-center justify-center p-6 sm:p-10"
          onClick={() => setDialog(null)}
        >
          <div
            className="relative h-full max-h-[85vh] w-full max-w-[1200px] overflow-hidden rounded-panel bg-surface shadow-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setDialog(null)}
              aria-label={t('kg.close')}
              className="absolute right-3 top-3 z-raised flex h-9 w-9 items-center justify-center rounded-sm bg-surface text-ink-2 shadow-raised transition-colors hover:bg-hover hover:text-ink"
            >
              <X className="h-5 w-5" />
            </button>
            <GraphCanvas
              nodes={dialog === 'local' ? localNodes : fullNodes}
              links={dialog === 'local' ? localLinks : fullLinks}
              currentId={currentId}
              onNavigate={onNavigate}
              height="100%"
            />
          </div>
        </div>
      )}
    </div>
  );
}
