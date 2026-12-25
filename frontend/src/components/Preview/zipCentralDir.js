import { ZIP_EOCD_TAIL_BYTES, ZIP_FALLBACK_MAX_BYTES } from '../../constants/interaction.js';

const EOCD_SIG = 0x06054b50;
const CD_FILE_SIG = 0x02014b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const UTF8_FLAG = 0x0800;

function decodeZipFilename(bytes, isUtf8) {
  if (isUtf8) {
    return new TextDecoder('utf-8').decode(bytes);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('gb18030').decode(bytes);
  }
}

function readUint64AsNumber(view, offset) {
  const low = view.getUint32(offset, true);
  const high = view.getUint32(offset + 4, true);
  return high * 0x100000000 + low;
}

/**
 * 从 ZIP 尾部字节中找到 End of Central Directory（兼容 ZIP64）。
 */
export function findZipEocd(tailBytes, tailStartOffset = 0) {
  const bytes = tailBytes instanceof Uint8Array ? tailBytes : new Uint8Array(tailBytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minPos = Math.max(0, bytes.length - 65557);

  for (let pos = bytes.length - 22; pos >= minPos; pos -= 1) {
    if (view.getUint32(pos, true) !== EOCD_SIG) continue;
    const commentLen = view.getUint16(pos + 20, true);
    if (pos + 22 + commentLen !== bytes.length) continue;

    let totalEntries = view.getUint16(pos + 10, true);
    let cdSize = view.getUint32(pos + 12, true);
    let cdOffset = view.getUint32(pos + 16, true);

    // 若为 ZIP64，往前检查 20 字节的 ZIP64 EOCD Locator
    if ((cdOffset === 0xffffffff || cdSize === 0xffffffff || totalEntries === 0xffff) && pos >= 20) {
      const locPos = pos - 20;
      if (view.getUint32(locPos, true) === ZIP64_LOCATOR_SIG) {
        const zip64EocdGlobalOffset = readUint64AsNumber(view, locPos + 8);
        const relPos = zip64EocdGlobalOffset - tailStartOffset;
        if (relPos >= 0 && relPos + 56 <= bytes.length && view.getUint32(relPos, true) === ZIP64_EOCD_SIG) {
          totalEntries = readUint64AsNumber(view, relPos + 32);
          cdSize = readUint64AsNumber(view, relPos + 40);
          cdOffset = readUint64AsNumber(view, relPos + 48);
        } else {
          throw new Error('ZIP64_EOCD_OUT_OF_TAIL');
        }
      }
    }

    return { totalEntries, cdSize, cdOffset };
  }

  throw new Error('INVALID_ZIP_EOCD');
}

/**
 * 解析 Central Directory 字节段，提取全部文件与目录清单（不解压正文）。
 */
export function parseZipCentralDirectory(cdBytes) {
  const bytes = cdBytes instanceof Uint8Array ? cdBytes : new Uint8Array(cdBytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = [];
  let offset = 0;

  while (offset + 46 <= bytes.length) {
    if (view.getUint32(offset, true) !== CD_FILE_SIG) break;

    const flags = view.getUint16(offset + 8, true);
    let compressedSize = view.getUint32(offset + 20, true);
    let size = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);

    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > bytes.length) break;

    // 读取 ZIP64 extra field（headerId = 0x0001）补全超大单文件尺寸
    const extraStart = nameEnd;
    const extraEnd = Math.min(extraStart + extraLen, bytes.length);
    if (size === 0xffffffff || compressedSize === 0xffffffff) {
      let ex = extraStart;
      while (ex + 4 <= extraEnd) {
        const headerId = view.getUint16(ex, true);
        const dataSize = view.getUint16(ex + 2, true);
        if (headerId === 0x0001) {
          let cursor = ex + 4;
          if (size === 0xffffffff && cursor + 8 <= ex + 4 + dataSize) {
            size = readUint64AsNumber(view, cursor);
            cursor += 8;
          }
          if (compressedSize === 0xffffffff && cursor + 8 <= ex + 4 + dataSize) {
            compressedSize = readUint64AsNumber(view, cursor);
          }
          break;
        }
        ex += 4 + dataSize;
      }
    }

    const rawName = decodeZipFilename(bytes.subarray(nameStart, nameEnd), Boolean(flags & UTF8_FLAG));
    const normalized = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
    const isDir = normalized.endsWith('/');
    const cleanPath = normalized.replace(/\/+$/, '');

    // 过滤 macOS 打包附带的 __MACOSX 元数据垃圾目录
    if (cleanPath && !cleanPath.startsWith('__MACOSX')) {
      entries.push({
        path: cleanPath,
        isDir,
        size: isDir ? 0 : size,
        compressedSize: isDir ? 0 : compressedSize,
      });
    }

    offset = nameEnd + extraLen + commentLen;
  }

  return entries;
}

/**
 * 把扁平 ZIP 条目整理为嵌套目录树（目录优先、按名称排序，并聚合每层文件数与总字节）。
 */
export function buildZipTree(entries) {
  const root = { name: '', path: '', isDir: true, children: new Map(), size: 0, fileCount: 0 };

  for (const entry of entries) {
    const parts = entry.path.split('/').filter(Boolean);
    if (!parts.length) continue;

    let node = root;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const isDir = isLast ? entry.isDir : true;
      const fullPath = parts.slice(0, i + 1).join('/');

      let child = node.children.get(part);
      if (!child) {
        child = {
          name: part,
          path: fullPath,
          isDir,
          size: isDir ? 0 : entry.size,
          compressedSize: isDir ? 0 : entry.compressedSize,
          fileCount: 0,
          children: new Map(),
        };
        node.children.set(part, child);
      } else if (!isDir) {
        child.isDir = false;
        child.size = entry.size;
        child.compressedSize = entry.compressedSize;
      }
      node = child;
    }
  }

  const finalize = (dirNode) => {
    const list = [...dirNode.children.values()].map((child) => {
      if (child.isDir) {
        const sub = finalize(child);
        return {
          name: child.name,
          path: child.path,
          isDir: true,
          size: sub.totalSize,
          fileCount: sub.totalFiles,
          children: sub.nodes,
        };
      }
      return {
        name: child.name,
        path: child.path,
        isDir: false,
        size: child.size,
        compressedSize: child.compressedSize,
        fileCount: 1,
        children: [],
      };
    });

    list.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN', { numeric: true });
    });

    const totalSize = list.reduce((sum, item) => sum + item.size, 0);
    const totalFiles = list.reduce((sum, item) => sum + item.fileCount, 0);
    return { nodes: list, totalSize, totalFiles };
  };

  return finalize(root);
}

function parseContentRange(header) {
  const match = String(header || '').match(/bytes\s+(\d+)-(\d+)\/(\d+)/i);
  if (!match) return null;
  return {
    start: Number(match[1]),
    end: Number(match[2]),
    total: Number(match[3]),
  };
}

/**
 * 仅用 1–2 次 HTTP Range 请求读取远程 ZIP 的目录树，无需整包下载。
 */
export async function fetchZipDirectoryTree(url, { fileSize = 0, signal } = {}) {
  const knownSize = Number.isFinite(Number(fileSize)) && Number(fileSize) > 0 ? Number(fileSize) : 0;
  const tailRange = knownSize > 0
    ? `bytes=${Math.max(0, knownSize - ZIP_EOCD_TAIL_BYTES)}-${knownSize - 1}`
    : `bytes=-${ZIP_EOCD_TAIL_BYTES}`;

  const tailResp = await fetch(url, {
    signal,
    headers: { Range: tailRange },
  });

  if (!tailResp.ok) {
    throw new Error(`HTTP_${tailResp.status}`);
  }

  // 若服务端不支持 Range 而返回 200，仅在小文件范围内解析全文，避免把几十 MB 全吃进内存
  if (tailResp.status === 200) {
    const cl = Number(tailResp.headers?.get?.('content-length') || knownSize || 0);
    if (cl > ZIP_FALLBACK_MAX_BYTES) {
      await tailResp.body?.cancel?.().catch(() => {});
      throw new Error('RANGE_UNSUPPORTED');
    }
    const fullBytes = new Uint8Array(await tailResp.arrayBuffer());
    const eocd = findZipEocd(fullBytes, 0);
    const cdSlice = fullBytes.subarray(eocd.cdOffset, eocd.cdOffset + eocd.cdSize);
    return buildZipTree(parseZipCentralDirectory(cdSlice));
  }

  const tailBytes = new Uint8Array(await tailResp.arrayBuffer());
  const cr = parseContentRange(tailResp.headers?.get?.('content-range'));
  const tailStart = cr ? cr.start : Math.max(0, knownSize - tailBytes.length);

  const eocd = findZipEocd(tailBytes, tailStart);

  // 如果整个 Central Directory 已经落在第一次拉取的尾部窗口内，零额外请求直接解析
  if (eocd.cdOffset >= tailStart && eocd.cdOffset + eocd.cdSize <= tailStart + tailBytes.length) {
    const relStart = eocd.cdOffset - tailStart;
    const cdSlice = tailBytes.subarray(relStart, relStart + eocd.cdSize);
    return buildZipTree(parseZipCentralDirectory(cdSlice));
  }

  // 否则再发起一次精确 Range 拉取 Central Directory
  const cdResp = await fetch(url, {
    signal,
    headers: { Range: `bytes=${eocd.cdOffset}-${eocd.cdOffset + eocd.cdSize - 1}` },
  });
  if (!cdResp.ok) {
    throw new Error(`HTTP_${cdResp.status}`);
  }
  const cdBytes = new Uint8Array(await cdResp.arrayBuffer());
  return buildZipTree(parseZipCentralDirectory(cdBytes));
}
