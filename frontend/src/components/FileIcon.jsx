import {
  File,
  FileArchive,
  FileAudio,
  FileBraces,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
} from 'lucide-react';
import { normalizeExt } from '../utils.js';
// 与 Worker 端白名单同源：这里只覆盖有专用图标的类型，其余回落到通用文档图标。
import { ALLOWED_EXTS, ARCHIVE_EXTS } from '@worker/extPolicy.js';

const EXT_MAP = {
  pdf: FileText,
  doc: FileText,
  docx: FileText,
  ppt: FileText,
  pptx: FileText,
  xls: FileSpreadsheet,
  xlsx: FileSpreadsheet,
  csv: FileSpreadsheet,
  jpg: FileImage,
  jpeg: FileImage,
  png: FileImage,
  gif: FileImage,
  svg: FileImage,
  txt: FileText,
  md: FileText,
  json: FileBraces,
  mp3: FileAudio,
  mp4: FileVideo,
};

// 白名单里的同族类型复用同族图标（如 wps/wpt → 文档、dps/dpt → 幻灯片、xlt/xltx/et → 表格）。
const DOC_EXTS = ['wps', 'wpt', 'pps', 'ppsx', 'potx', 'dps', 'dpt'];
const SHEET_EXTS = ['xlt', 'xltx', 'et'];
for (const e of DOC_EXTS) if (ALLOWED_EXTS.has(e)) EXT_MAP[e] = FileText;
for (const e of SHEET_EXTS) if (ALLOWED_EXTS.has(e)) EXT_MAP[e] = FileSpreadsheet;
// 压缩包统一用压缩包图标（不预览，只下载）
for (const e of ARCHIVE_EXTS) EXT_MAP[e] = FileArchive;

const ICON_COLOR = 'text-ink-2';

export default function FileIcon({ type, ext, className = 'w-5 h-5' }) {
  const key = normalizeExt(ext);
  if (type === 'folder') {
    return (
      <span className={`${className} inline-flex shrink-0 items-center justify-center`}>
        <Folder className={`h-full w-full ${ICON_COLOR}`} strokeWidth={1.75} />
      </span>
    );
  }

  const Icon = EXT_MAP[key] || File;

  return (
    <span className={`${className} inline-flex shrink-0 items-center justify-center`}>
      <Icon className={`h-full w-full ${ICON_COLOR}`} strokeWidth={1.75} />
    </span>
  );
}
