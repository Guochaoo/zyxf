// 文件/文件夹列表（借鉴 BoardUI Table：语义 <table>、列头排序、浮动横滚条、isLoading 骨架行）。
// 纯展示：排序、拖拽状态与各类回调由容器传入，本模块不发起任何请求。
// IMPROVE-52：行组件 memo 化——容器传入的处理器必须 useCallback 稳定，拖拽高亮收敛为单值 `vis`。
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, GripVertical, PenLine, Trash } from 'lucide-react';
import FileIcon from '../../components/FileIcon.jsx';
import { Skeleton } from '../../components/Skeleton.jsx';
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '../../components/Table.jsx';
import { formatDate, formatSize } from '../../utils.js';
import { RowAction } from './primitives.jsx';

const SKELETON_WIDTHS = ['w-2/5', 'w-3/5', 'w-1/2', 'w-2/3', 'w-2/5', 'w-1/2', 'w-3/5'];

export default function ItemList({
  data,
  isLoading = false,
  sort = 'manual',
  order = 'asc',
  onSort,
  isAdmin,
  dragging,
  dropZone,
  onEnterFolder,
  onPreviewFile,
  onDeleteFolder,
  onDeleteFile,
  onRenameFolder,
  onRenameFile,
  onDownloadFile,
  onDragStart,
  onDragEnd,
  onRowDragOver,
  onRowDragLeave,
  onRowDrop,
}) {
  const { t } = useTranslation();
  const actionWidthClass = isAdmin ? 'w-24 sm:w-28' : 'w-12 sm:w-20';
  const total = data?.items?.length ?? ((data?.folders?.length || 0) + (data?.files?.length || 0));

  // 所有 hook 必须在早返回之前调用，避免空列表 → 非空列表切换触发 hook 数量异常。
  const thresholds = useMemo(
    () =>
      sizeThresholds(
        [...(data?.folders || []), ...(data?.files || [])]
          .map((x) => x.size)
          .filter((n) => Number.isFinite(n))
      ),
    [data]
  );

  const ordered = data?.items ?? [
    ...(data?.folders || []).map((f) => ({ ...f, type: 'folder' })),
    ...(data?.files || []).map((f) => ({ ...f, type: 'file' })),
  ];

  const dirFor = (key) => (sort === key ? order : null);

  return (
    <Table size="sm" glide ariaLabel={t('browse.colName')}>
      <TableHeader>
        <TableColumn
          sortable={!!onSort}
          sortDirection={dirFor('name')}
          onSort={() => onSort?.('name')}
          className="w-auto"
        >
          <span className={isAdmin ? 'sm:pl-6' : ''}>{t('browse.colName')}</span>
        </TableColumn>
        <TableColumn
          align="right"
          sortable={!!onSort}
          sortDirection={dirFor('size')}
          onSort={() => onSort?.('size')}
          className="hidden sm:table-cell w-28"
        >
          {t('browse.colSize')}
        </TableColumn>
        <TableColumn
          align="right"
          sortable={!!onSort}
          sortDirection={dirFor('created_at')}
          onSort={() => onSort?.('created_at')}
          className="hidden sm:table-cell w-32"
        >
          {t('browse.colModified')}
        </TableColumn>
        <TableColumn align="right" className={actionWidthClass}>
          {t('browse.colAction')}
        </TableColumn>
      </TableHeader>
      <TableBody isBusy={isLoading}>
        {isLoading ? (
          SKELETON_WIDTHS.map((w, i) => (
            <TableRow key={`sk-${i}`}>
              <TableCell>
                <div className="flex items-center gap-2 min-w-0">
                  {isAdmin && <span className="hidden sm:inline-block w-4 shrink-0" />}
                  <Skeleton shape="text" className="w-5 h-5 shrink-0" />
                  <Skeleton shape="text" className={`h-3.5 ${w}`} />
                </div>
              </TableCell>
              <TableCell align="right" className="hidden sm:table-cell">
                <div className="flex justify-end">
                  <Skeleton shape="text" className="h-6 w-14" />
                </div>
              </TableCell>
              <TableCell align="right" className="hidden sm:table-cell">
                <div className="flex justify-end">
                  <Skeleton shape="text" className="h-3.5 w-20" />
                </div>
              </TableCell>
              <TableCell align="right">
                <div className="flex justify-end gap-1.5">
                  <Skeleton shape="circle" className="w-6 h-6" />
                  {isAdmin && <Skeleton shape="circle" className="w-6 h-6" />}
                </div>
              </TableCell>
            </TableRow>
          ))
        ) : total === 0 ? (
          <TableRow>
            <TableCell colSpan={4} align="center" className="py-16 text-body text-ink-2">
              {t('browse.empty')}
            </TableCell>
          </TableRow>
        ) : (
          ordered.map((item) => {
            const isFolder = item.type === 'folder';
            const isSelf = dragging?.type === item.type && dragging.id === item.id;
            const targetMatch =
              dropZone && dropZone.targetType === item.type && dropZone.id === item.id;
            const vis = targetMatch ? dropZone.mode : isSelf ? 'self' : 'none';
            return (
              <Row
                key={`${isFolder ? 'd' : 'f'}-${item.id}`}
                item={item}
                tone={toneFor(item.size, thresholds)}
                vis={vis}
                isAdmin={isAdmin}
                onEnterFolder={onEnterFolder}
                onPreviewFile={onPreviewFile}
                onDeleteFolder={onDeleteFolder}
                onDeleteFile={onDeleteFile}
                onRenameFolder={onRenameFolder}
                onRenameFile={onRenameFile}
                onDownloadFile={onDownloadFile}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
                onRowDragOver={onRowDragOver}
                onRowDragLeave={onRowDragLeave}
                onRowDrop={onRowDrop}
              />
            );
          })
        )}
      </TableBody>
    </Table>
  );
}

// 大小配色：6 档语义色名（小→大），对应 tokens.css 的 --chip-*-{bg,fg} 成对令牌
const SIZE_TONES = ['lime', 'cyan', 'blue', 'purple', 'orange', 'rose'];

function sizeThresholds(sizes) {
  const sorted = [...sizes].sort((a, b) => a - b);
  if (sorted.length === 0) return [];
  const n = SIZE_TONES.length;
  const t = [];
  for (let i = 1; i < n; i += 1) {
    t.push(sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * i) / n))]);
  }
  return t;
}

function toneFor(size, thresholds) {
  let i = 0;
  while (i < thresholds.length && size >= thresholds[i]) i += 1;
  return i;
}

function SizeChip(size, tone) {
  const key = SIZE_TONES[tone] ?? SIZE_TONES[0];
  return (
    <span className="records-tag" data-tone={key}>
      {formatSize(size)}
    </span>
  );
}

const Row = memo(function Row({
  item,
  tone,
  vis,
  isAdmin,
  onEnterFolder,
  onPreviewFile,
  onDeleteFolder,
  onDeleteFile,
  onRenameFolder,
  onRenameFile,
  onDownloadFile,
  onDragStart,
  onDragEnd,
  onRowDragOver,
  onRowDragLeave,
  onRowDrop,
}) {
  const { t } = useTranslation();
  const isFolder = item.type === 'folder';
  const isSelf = vis === 'self';
  const dropAttr = vis === 'into' || vis === 'before' || vis === 'after' ? vis : undefined;

  const actions = isFolder ? (
    isAdmin && (
      <>
        <RowAction title={t('browse.rename')} onClick={() => onRenameFolder(item)}>
          <PenLine className="w-4 h-4" />
        </RowAction>
        <RowAction title={t('common.delete')} onClick={() => onDeleteFolder(item)}>
          <Trash className="w-4 h-4" />
        </RowAction>
      </>
    )
  ) : (
    <>
      <RowAction title={t('browse.download')} onClick={() => onDownloadFile(item)}>
        <Download className="w-4 h-4" />
      </RowAction>
      {isAdmin && (
        <>
          <RowAction title={t('browse.rename')} onClick={() => onRenameFile(item)}>
            <PenLine className="w-4 h-4" />
          </RowAction>
          <RowAction title={t('common.delete')} onClick={() => onDeleteFile(item)}>
            <Trash className="w-4 h-4" />
          </RowAction>
        </>
      )}
    </>
  );

  const onClick = isFolder ? () => onEnterFolder(item) : () => onPreviewFile(item);

  return (
    <TableRow
      data-glide-row
      data-interactive="true"
      data-drop={dropAttr}
      draggable={isAdmin}
      onDragStart={(e) => onDragStart(e, { type: item.type, id: item.id, name: item.name })}
      onDragEnd={onDragEnd}
      onDragOver={(e) => onRowDragOver(e, { type: item.type, id: item.id })}
      onDragLeave={() => onRowDragLeave({ type: item.type, id: item.id })}
      onDrop={(e) => onRowDrop(e, { type: item.type, id: item.id })}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      onClick={onClick}
      className={`cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink/30 ${
        isSelf ? 'opacity-40' : ''
      }`}
    >
      <TableCell>
        <div className="flex items-center gap-2 min-w-0">
          {isAdmin && (
            <GripVertical className="hidden sm:block w-4 h-4 -ml-1 shrink-0 cursor-grab text-ink-3" />
          )}
          <FileIcon type={item.type} ext={item.ext} />
          <span
            title={item.name}
            className="min-w-0 flex-1 line-clamp-2 break-words text-[15px] leading-snug text-ink"
          >
            {item.name}
          </span>
          {!isFolder && item.has_preview && (
            <span
              title={t('browse.pdfPreviewTitle')}
              className="hidden sm:inline-flex shrink-0 items-center rounded-xs bg-field px-1.5 py-0.5 text-caption font-medium text-ink-3"
            >
              {t('browse.pdfPreviewBadge')}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell align="right" className="hidden sm:table-cell whitespace-nowrap">
        {SizeChip(item.size, tone)}
      </TableCell>
      <TableCell
        align="right"
        className="hidden sm:table-cell whitespace-nowrap text-meta text-ink-3 tabular-nums"
      >
        {formatDate(item.created_at)}
      </TableCell>
      <TableCell align="right" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-1">{actions}</div>
      </TableCell>
    </TableRow>
  );
});
