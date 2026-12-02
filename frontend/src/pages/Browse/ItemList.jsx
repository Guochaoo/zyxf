// 文件/文件夹列表（原 BrowsePage.jsx 内联定义，IMPROVE-01 拆分）。
// 纯展示：拖拽状态与各类回调由容器传入，本模块不发起任何请求。
// IMPROVE-52：行组件 memo 化——容器传入的处理器必须 useCallback 稳定（否则 memo
// 失效）；拖拽高亮收敛为一个 `vis` 基元，行内操作按钮由 Row 自己构造，
// 使拖拽经过无关行时它们整体跳过重渲染。
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Download, PenLine, Trash } from 'lucide-react';
import { BsGripVertical } from 'react-icons/bs';
import FileIcon from '../../components/FileIcon.jsx';
import GlideList from '../../components/GlideList.jsx';
import { formatDate, formatSize } from '../../utils.js';
import { RowAction } from './primitives.jsx';

export default function ItemList({
  data,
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
  // data.items 存在（manual 模式）时它就是完整列表；否则 folders + files。
  const total = data?.items?.length ?? ((data?.folders?.length || 0) + (data?.files?.length || 0));
  const actionWidthClass = isAdmin ? 'w-28' : 'w-16';
  // 按当前列表实际大小数量等分成 6 段，得到 5 个分位阈值。
  // 所有 hook 必须在 `total === 0` 的早返回**之前**调用（条件 hook 隐患：
  // 空列表 → 非空列表的同实例更新会触发 "Rendered fewer hooks" 崩溃）。
  const thresholds = useMemo(
    () =>
      sizeThresholds(
        [...(data?.folders || []), ...(data?.files || [])]
          .map((x) => x.size)
          .filter((n) => Number.isFinite(n))
      ),
    [data]
  );
  if (total === 0) {
    return <div className="py-16 text-center text-slate-500 text-sm">{t('browse.empty')}</div>;
  }
  // 手动排序下后端返回合并视图 items（文件夹与文件共享 sort_order 序列），
  // 直接按它渲染才能保持拖拽出的交错顺序（BUG-27）；其余排序模式后端给不出
  // 交错语义，仍按「文件夹在前、文件在后」渲染。
  const ordered = data?.items ?? [
    ...(data?.folders || []).map((f) => ({ ...f, type: 'folder' })),
    ...(data?.files || []).map((f) => ({ ...f, type: 'file' })),
  ];

  return (
    <GlideList as="ul" highlightClassName="bg-hover">
      {ordered.map((item) => {
        const isFolder = item.type === 'folder';
        const isSelf = dragging?.type === item.type && dragging.id === item.id;
        const targetMatch =
          dropZone && dropZone.targetType === item.type && dropZone.id === item.id;
        // 拖拽高亮收敛为单值基元：'into' | 'before' | 'after' | 'self' | 'none'。
        // 这是 Row memo 比较的唯一随拖拽变化的 prop——高亮落到别的行时，无关行
        // 的 vis 不变，整行跳过重渲染。
        const vis = targetMatch
          ? dropZone.mode
          : isSelf
            ? 'self'
            : 'none';
        return (
          <Row
            key={`${isFolder ? 'd' : 'f'}-${item.id}`}
            item={item}
            tone={toneFor(item.size, thresholds)}
            vis={vis}
            isAdmin={isAdmin}
            actionWidthClass={actionWidthClass}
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
      })}
    </GlideList>
  );
}

// 表头独立于请求结果挂载：换排序、加载、空目录或请求失败时均保留按钮焦点。
export function ItemListHeader({ sort, order, onSort, isAdmin }) {
  const { t } = useTranslation();
  const actionWidthClass = isAdmin ? 'w-28' : 'w-16';
  return (
    <div className="rb-table-heading hidden sm:flex items-center gap-2 px-4 py-2 text-xs text-slate-500 bg-field">
      {isAdmin && <span className="w-4 h-4 -ml-1 sm:mr-1 sm:-ml-2 shrink-0" />}
      <span className="flex-1 flex items-center gap-2 min-w-0">
        <span className="w-5 h-5 shrink-0" />
        <SortHeader field="name" label={t('browse.colName')} sort={sort} order={order} onSort={onSort} />
      </span>
      <span className="w-24 shrink-0 text-right"><SortHeader field="size" label={t('browse.colSize')} sort={sort} order={order} onSort={onSort} /></span>
      <span className="w-28 shrink-0 text-right"><SortHeader field="created_at" label={t('browse.colModified')} sort={sort} order={order} onSort={onSort} /></span>
      <span className={`${actionWidthClass} text-right`}>{t('browse.colAction')}</span>
    </div>
  );
}

// 表头与工具栏共用容器中的排序状态。
function SortHeader({ field, label, sort, order, onSort }) {
  const { t } = useTranslation();
  const active = sort === field;
  const Arrow = order === 'desc' ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={t('browse.sortColumn', { column: label, direction: active ? t(order === 'desc' ? 'browse.sortDescending' : 'browse.sortAscending') : t('browse.sortInactive') })}
      onClick={() => onSort(field)}
      className="inline-flex max-w-full items-center gap-1 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
    >
      <span>{label}</span>
      {active && <Arrow aria-hidden="true" className="size-3 shrink-0" />}
    </button>
  );
}

// 大小配色：6 档（小→大）的 背景/字体 色对
const SIZE_TONES = [
  { bg: '#DCF2E9', fg: '#3DAB7D' }, // 1 绿
  { bg: '#E0F1F7', fg: '#50A8C4' }, // 2 蓝
  { bg: '#EAE4FB', fg: '#896BD9' }, // 3 紫
  { bg: '#F6E1F8', fg: '#CF81DA' }, // 4 粉紫
  { bg: '#FCE1EA', fg: '#D982AB' }, // 5 粉（字体调深，浅粉底上更清晰）
  { bg: '#FBE0DE', fg: '#D2615A' }, // 6 红（字体调深，浅粉底上更清晰）
];

// 按当前列表实际大小数量等分成 6 段，返回 5 个分位阈值（单位：字节）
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

// 大小落在哪一档（0..5）；越过所有阈值则落在最大档
function toneFor(size, thresholds) {
  let i = 0;
  while (i < thresholds.length && size >= thresholds[i]) i += 1;
  return i;
}

// 大小标签徽章：按档位取对应配色并渲染格式化后的文件大小
function SizeChip(size, tone) {
  const c = SIZE_TONES[tone] ?? SIZE_TONES[0];
  return (
    <span className="records-tag" style={{ background: c.bg, color: c.fg, '--tag-base': c.fg }}>
      {formatSize(size)}
    </span>
  );
}

const Row = memo(function Row({
  item,
  tone,
  vis,
  isAdmin,
  actionWidthClass,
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
  const isInto = vis === 'into';
  const isBefore = vis === 'before';
  const isAfter = vis === 'after';
  const isSelf = vis === 'self';

  // 行内操作由 Row 自己构造（原先是容器每渲染重建一遍全部行的 actions JSX）：
  // item + 稳定处理器之外不依赖任何随渲染漂移的东西，memo 才能生效。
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
    <li
      data-glide-row
      draggable={isAdmin}
      onDragStart={(e) => onDragStart(e, { type: item.type, id: item.id, name: item.name })}
      onDragEnd={onDragEnd}
      onDragOver={(e) => onRowDragOver(e, { type: item.type, id: item.id })}
      onDragLeave={() => onRowDragLeave({ type: item.type, id: item.id })}
      onDrop={(e) => onRowDrop(e, { type: item.type, id: item.id })}
      // BUG-66：行本身要能键盘打开（原先只有 onClick），行内按钮自行处理键盘。
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return; // 行内按钮自行处理键盘
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault(); // 空格默认会滚屏
          onClick();
        }
      }}
      // 按在行内操作按钮上时不做 active 缩放：缩放以行的中心为原点，而按钮在行最右端，
      // 按下时按钮会整体左移（实测 ~6.6px），光标抬起时已落在按钮外 → click 归给行，打开预览。
      className={`relative flex items-center gap-2 px-3 sm:px-4 py-3 sm:py-2.5 cursor-pointer transition-[background-color,transform] duration-150 not-has-[button:active]:active:scale-[0.98] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink/30 ${
        isInto ? 'bg-black/5 ring-1 ring-inset ring-black/10' : ''
      } ${
        isBefore ? 'shadow-[inset_0_2px_0_0_rgba(0,0,0,0.6)]' : ''
      } ${
        isAfter ? 'shadow-[inset_0_-2px_0_0_rgba(0,0,0,0.6)]' : ''
      } ${isSelf ? 'opacity-40' : ''}`}
      onClick={onClick}
    >
      {isAdmin && (
        <BsGripVertical className="w-4 h-4 -ml-1 sm:mr-1 sm:-ml-2 shrink-0 cursor-grab" />
      )}
      <span className="flex-1 flex items-center gap-2 min-w-0">
        <FileIcon type={item.type} ext={item.ext} />
        <span className="min-w-0 truncate">{item.name}</span>
      </span>
      <span className="hidden sm:flex w-24 justify-end">
        {SizeChip(item.size, tone)}
      </span>
      <span className="hidden sm:inline w-28 text-right text-xs text-slate-400">
        {formatDate(item.created_at)}
      </span>
      {/* self-stretch + items-center：容器撑满行高、但按钮仍是 24px 居中。
          原先容器只有按钮那么高，它上下那圈点下去会落到行上（文件开预览 / 文件夹进入）。 */}
      <span
        className={`flex items-center self-stretch ${isAdmin ? 'w-24 sm:w-28' : 'w-9 sm:w-16'} shrink-0 justify-end gap-1`}
        onClick={(e) => e.stopPropagation()}
      >
        {actions}
      </span>
    </li>
  );
});