import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Preview from '../components/Preview/index.jsx';
import MediaViewer from '../components/Preview/MediaViewer.jsx';
import ImageViewer from '../components/Preview/ImageViewer.jsx';
import OfficeViewer from '../components/Preview/OfficeViewer.jsx';
import { decodeTextBuffer, trimIncompleteUtf8Tail } from '../components/Preview/textDecode.js';
import { parseCsvRows } from '../components/Preview/SpreadsheetViewer.jsx';
import { findZipEocd, parseZipCentralDirectory, buildZipTree } from '../components/Preview/zipCentralDir.js';
import { LARGE_FILE_THRESHOLD } from '../utils.js';

// 全格式预览组件回归与能力测试：
// 覆盖 PDF（含 AbortController）、文本/Range/GB18030/Markdown 消毒、图片非被动滚轮与快捷键、
// 音视频错误重置与 metadata 预加载、Office embed.aspx / 软超时 / 大文件保护卡片、
// CSV 解析、ZIP Central Directory 解析、不可预览兜底、同目录上下切换与下载流程。
const getFileUrlMock = vi.fn();
const downloadFileByIdMock = vi.fn();

vi.mock('../api.js', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  API_BASE: '/api',
  TOKEN_KEY: 'zyxf_token',
  getFileUrl: (...args) => getFileUrlMock(...args),
}));

vi.mock('../utils.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, downloadFileById: (...args) => downloadFileByIdMock(...args) };
});

const pdfFile = { id: 7, name: 'test.pdf', ext: 'pdf', size: 1024 };
const txtFile = { id: 8, name: 'notes.txt', ext: 'txt', size: 20 };
const rarFile = { id: 9, name: 'pack.rar', ext: 'rar', size: 4096 };
const imgFile = { id: 10, name: 'chart.png', ext: 'png', size: 2048 };
const docFile = { id: 11, name: 'syllabus.docx', ext: 'docx', size: 10240 };
const mdFile = { id: 12, name: 'README.md', ext: 'md', size: 128 };
const csvFile = { id: 13, name: 'scores.csv', ext: 'csv', size: 64 };
const zipFile = { id: 14, name: 'homework.zip', ext: 'zip', size: 256 };
const FIND = { timeout: 3000 };

const okText = (text, { status = 200, contentRange = null } = {}) => ({
  ok: true,
  status,
  headers: {
    get: (k) => (k.toLowerCase() === 'content-range' ? contentRange : null),
  },
  arrayBuffer: async () => new TextEncoder().encode(text).buffer,
});

// 构造最小合法 ZIP（含 Central Directory + EOCD，无需压缩数据正文即可测试目录树解析）
function buildMinimalZipBuffer(entries) {
  const cdChunks = [];
  const encoder = new TextEncoder();
  for (const e of entries) {
    const nameBytes = encoder.encode(e.name);
    const hdr = new Uint8Array(46 + nameBytes.length);
    const v = new DataView(hdr.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(8, 0x0800, true); // UTF-8 flag
    v.setUint32(20, e.compressedSize ?? e.size ?? 0, true);
    v.setUint32(24, e.size ?? 0, true);
    v.setUint16(28, nameBytes.length, true);
    hdr.set(nameBytes, 46);
    cdChunks.push(hdr);
  }
  const cdSize = cdChunks.reduce((s, c) => s + c.length, 0);
  const cdOffset = 32; // 假设前 32 字节是本地文件数据区
  const out = new Uint8Array(cdOffset + cdSize + 22);
  let pos = cdOffset;
  for (const c of cdChunks) {
    out.set(c, pos);
    pos += c.length;
  }
  const eocd = new DataView(out.buffer, pos, 22);
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, cdOffset, true);
  return out;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn());
  URL.createObjectURL = vi.fn(() => 'blob:mock-pdf');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Preview：PDF 走浏览器原生阅读器（带 AbortController）', () => {
  test('取回 PDF 后转 blob URL 渲染 iframe，并传入 AbortSignal', async () => {
    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/signed.pdf' });
    fetch.mockResolvedValue({ ok: true, blob: async () => ({ type: 'application/pdf' }) });

    render(<Preview file={pdfFile} onClose={() => {}} />);

    const frame = await screen.findByTitle('test.pdf', {}, FIND);
    expect(frame.tagName).toBe('IFRAME');
    expect(frame.getAttribute('src')).toBe('blob:mock-pdf');
    expect(fetch).toHaveBeenCalledWith(
      'https://oss.test/signed.pdf',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  test('卸载时中止在途 PDF fetch 请求', async () => {
    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/slow.pdf' });
    let capturedSignal;
    fetch.mockImplementation((_url, init) => {
      capturedSignal = init?.signal;
      return new Promise(() => {});
    });

    const { unmount } = render(<Preview file={pdfFile} onClose={() => {}} />);
    await waitFor(() => expect(capturedSignal).toBeDefined(), FIND);
    expect(capturedSignal.aborted).toBe(false);

    unmount();
    expect(capturedSignal.aborted).toBe(true);
  });

  test('取 PDF 失败：提示下载与重试，不卡在 loading', async () => {
    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/signed.pdf' });
    fetch.mockResolvedValue({ ok: false, status: 403 });

    render(<Preview file={pdfFile} onClose={() => {}} />);

    expect(await screen.findByText('PDF 加载失败，请下载后查看', {}, FIND)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下载文件' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重新加载' })).toBeInTheDocument();
  });

  test('签名 URL 失败：显示错误与「重新加载」，重试成功后渲染 iframe', async () => {
    getFileUrlMock.mockRejectedValueOnce(new Error('signed url down'));
    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/retry.pdf' });
    fetch.mockResolvedValue({ ok: true, blob: async () => ({ type: 'application/pdf' }) });
    render(<Preview file={pdfFile} onClose={() => {}} />);

    expect(await screen.findByText('signed url down', {}, FIND)).toBeInTheDocument();
    expect(screen.queryByTitle('test.pdf')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '重新加载' }));

    expect(await screen.findByTitle('test.pdf', {}, FIND)).toBeInTheDocument();
    await waitFor(() => expect(getFileUrlMock).toHaveBeenCalledTimes(2), FIND);
  });
});

describe('Preview：TXT / Range / GB18030 / Markdown', () => {
  test('优先带 Range 请求文本，收到 206 截断分片时展示截断提示', async () => {
    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/signed.txt' });
    fetch.mockResolvedValue(
      okText('第一行\n第二行', { status: 206, contentRange: 'bytes 0-524287/1048576' })
    );

    render(<Preview file={txtFile} onClose={() => {}} />);

    expect(await screen.findByText(/第二行/, {}, FIND)).toBeInTheDocument();
    expect(screen.getByText('内容较长，仅显示了前面一部分，完整内容请下载查看')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      'https://oss.test/signed.txt',
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        headers: { Range: 'bytes=0-524287' },
      })
    );
  });

  test('Range 预检失败时自动回退无 Range 普通请求', async () => {
    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/cors.txt' });
    fetch
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(okText('回退成功'));

    render(<Preview file={txtFile} onClose={() => {}} />);

    expect(await screen.findByText(/回退成功/, {}, FIND)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('取文本失败：提示下载，不把浮层卡在 loading', async () => {
    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/signed.txt' });
    fetch.mockResolvedValue({ ok: false, status: 403 });

    render(<Preview file={txtFile} onClose={() => {}} />);

    expect(await screen.findByText('文本加载失败，请下载后查看', {}, FIND)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下载文件' })).toBeInTheDocument();
  });

  test('decodeTextBuffer：Range 截断半个 UTF-8 汉字不会错判成 GB18030 乱码', () => {
    const full = new TextEncoder().encode('你好世界');
    // 截断最后一个 3 字节汉字的前 2 字节
    const sliced = full.subarray(0, full.length - 1);
    expect(trimIncompleteUtf8Tail(sliced).length).toBe(full.length - 3);
    expect(decodeTextBuffer(sliced, { isPartial: true })).toBe('你好世');
  });

  test('decodeTextBuffer：兼容 GB18030 编码并剥离截断尾部替换符', () => {
    // "高数" 的 GBK/GB18030 字节: 0xB8 0xDF 0xCA 0xFD，末尾追加半个高位字节 0xC4
    const gbBytes = new Uint8Array([0xb8, 0xdf, 0xca, 0xfd, 0xc4]);
    expect(decodeTextBuffer(gbBytes, { isPartial: true })).toBe('高数');
  });

  test('Markdown 安全渲染并支持切换到源码视图（剥离 script XSS）', async () => {
    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/README.md' });
    fetch.mockResolvedValue(okText('# 标题一\n\n正文内容<script>alert(1)</script>'));

    render(<Preview file={mdFile} onClose={() => {}} />);

    const heading = await screen.findByRole('heading', { name: '标题一' }, FIND);
    expect(heading).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: '源码' }));
    expect(await screen.findByText(/# 标题一/, {}, FIND)).toBeInTheDocument();
  });
});

describe('Preview：不可预览类型', () => {
  test('RAR 等不可预览压缩包不发起任何取数请求，直接给出下载提示', () => {
    render(<Preview file={rarFile} onClose={() => {}} />);

    expect(screen.getByText('暂不支持预览此文件类型，请下载查看')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下载文件' })).toBeInTheDocument();
    expect(getFileUrlMock).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('Preview：下载与关闭', () => {
  test('点「下载文件」走 downloadFileById，失败就地显示错误', async () => {
    downloadFileByIdMock.mockRejectedValue(new Error('oss 403'));
    const onClose = vi.fn();
    render(<Preview file={rarFile} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: '下载文件' }));

    await waitFor(() => expect(downloadFileByIdMock).toHaveBeenCalledTimes(1), FIND);
    expect(downloadFileByIdMock.mock.calls[0][0]).toBe(rarFile);
    expect(await screen.findByText('oss 403', {}, FIND)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('右上角下载按钮下载中走 aria-busy（不禁用变灰）并展示 SpinnerGlyph', async () => {
    let resolveDownload;
    downloadFileByIdMock.mockImplementation(
      () => new Promise((r) => { resolveDownload = r; })
    );
    render(<Preview file={rarFile} onClose={() => {}} />);

    const btn = screen.getByRole('button', { name: '下载' });
    fireEvent.click(btn);

    await waitFor(() => {
      const busyBtn = screen.getByRole('button', { name: '下载中…' });
      expect(busyBtn).toHaveAttribute('aria-busy', 'true');
      expect(busyBtn).not.toBeDisabled();
      expect(busyBtn.querySelector('.rb-spinner')).toBeTruthy();
    }, FIND);

    fireEvent.click(screen.getByRole('button', { name: '下载中…' }));
    expect(downloadFileByIdMock).toHaveBeenCalledTimes(1);

    resolveDownload();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '下载' })).toHaveAttribute('aria-busy', 'false');
    }, FIND);
  });

  test('右上角关闭按钮触发 onClose', () => {
    const onClose = vi.fn();
    render(<Preview file={rarFile} onClose={onClose} />);

    fireEvent.click(screen.getByTitle('关闭'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Preview：图片与音视频 Viewer 回归', () => {
  test('ImageViewer 支持原生非被动滚轮缩放与快捷键（+/0/R）', async () => {
    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/chart.png' });
    render(<Preview file={imgFile} onClose={() => {}} />);
    const img = await screen.findByAltText('chart.png', {}, FIND);
    expect(img.tagName).toBe('IMG');

    expect(screen.getByText('100%')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: '+' });
    expect(screen.getByText('125%')).toBeInTheDocument();

    const container = img.parentElement;
    const wheelEvent = new WheelEvent('wheel', { deltaY: -100, cancelable: true });
    container.dispatchEvent(wheelEvent);
    expect(wheelEvent.defaultPrevented).toBe(true);
    await waitFor(() => expect(screen.getByText('140%')).toBeInTheDocument());

    fireEvent.keyDown(window, { key: '0' });
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  test('ImageViewer 双击放大并设置 data-preview-zoomed', () => {
    render(<ImageViewer url="https://oss.test/a.png" name="a.png" />);
    const img = screen.getByAltText('a.png');
    const container = img.parentElement;
    expect(container.getAttribute('data-preview-zoomed')).toBe('false');

    fireEvent.doubleClick(container);
    expect(screen.getByText('200%')).toBeInTheDocument();
    expect(container.getAttribute('data-preview-zoomed')).toBe('true');
  });

  test('MediaViewer 切换 URL 时重置 error 状态，且带 preload="metadata"、不强制 autoPlay', () => {
    const { container, rerender } = render(
      <MediaViewer url="https://oss.test/bad.mp4" name="bad.mp4" isAudio={false} />
    );
    const video = container.querySelector('video');
    expect(video.getAttribute('preload')).toBe('metadata');
    expect(video.hasAttribute('autoplay')).toBe(false);

    fireEvent.error(video);
    expect(screen.getByText('媒体加载失败，当前浏览器可能不支持此编码')).toBeInTheDocument();

    rerender(<MediaViewer url="https://oss.test/good.mp4" name="good.mp4" isAudio={false} />);
    expect(screen.queryByText('媒体加载失败，当前浏览器可能不支持此编码')).toBeNull();
    expect(container.querySelector('video')?.getAttribute('src')).toBe('https://oss.test/good.mp4');
  });
});

describe('Preview：Office（embed.aspx、软超时与大文件保护）与 CSV / ZIP', () => {
  test('OfficeViewer 嵌入使用 embed.aspx，新标签页保留 view.aspx，超时后弹出提示条', async () => {
    vi.useFakeTimers();
    render(<OfficeViewer url="https://oss.test/syllabus.docx" file={docFile} name="syllabus.docx" />);

    const frame = screen.getByTitle('syllabus.docx');
    expect(frame.tagName).toBe('IFRAME');
    expect(frame.getAttribute('src')).toContain('view.officeapps.live.com/op/embed.aspx');

    const newTabLink = screen.getByRole('link', { name: /新标签页打开/ });
    expect(newTabLink.getAttribute('href')).toContain('view.officeapps.live.com/op/view.aspx');

    act(() => {
      vi.advanceTimersByTime(10_500);
    });
    expect(screen.getByText('加载较慢，可能受网络或文件大小影响')).toBeInTheDocument();
  });

  test('超过 20 MB 的 Office 文件默认展示轻量保护卡片而非直接白屏等待', () => {
    const bigDoc = { ...docFile, size: LARGE_FILE_THRESHOLD + 1024 };
    render(<OfficeViewer url="https://oss.test/big.docx" file={bigDoc} name="big.docx" />);

    expect(screen.queryByTitle('big.docx')).toBeNull();
    expect(screen.getByRole('button', { name: '本地快速预览' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '开始在线预览' })).toBeInTheDocument();
  });

  test('CSV 直接走纯前端 SpreadsheetViewer 渲染表格', async () => {
    expect(parseCsvRows('姓名,分数\n"张三,高数",98')).toEqual([
      ['姓名', '分数'],
      ['张三,高数', '98'],
    ]);

    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/scores.csv' });
    fetch.mockResolvedValue(okText('课程,学分\n高等数学,5\n线性代数,3'));

    render(<Preview file={csvFile} onClose={() => {}} />);

    expect(await screen.findByText('高等数学', {}, FIND)).toBeInTheDocument();
    expect(screen.getByText('线性代数')).toBeInTheDocument();
  });

  test('ZIP 压缩包通过 Range 读取 Central Directory 展示目录树', async () => {
    const zipBuf = buildMinimalZipBuffer([
      { name: '第一章/讲义.pdf', size: 2048 },
      { name: '第一章/习题.txt', size: 512 },
      { name: 'README.md', size: 128 },
    ]);

    const eocd = findZipEocd(zipBuf, 0);
    const parsed = parseZipCentralDirectory(zipBuf.subarray(eocd.cdOffset, eocd.cdOffset + eocd.cdSize));
    const tree = buildZipTree(parsed);
    expect(tree.totalFiles).toBe(3);
    expect(tree.totalSize).toBe(2688);

    getFileUrlMock.mockResolvedValue({ url: 'https://oss.test/homework.zip' });
    fetch.mockResolvedValue({
      ok: true,
      status: 206,
      headers: {
        get: (k) =>
          k.toLowerCase() === 'content-range' ? `bytes 0-${zipBuf.length - 1}/${zipBuf.length}` : null,
      },
      arrayBuffer: async () => zipBuf.buffer,
    });

    render(<Preview file={{ ...zipFile, size: zipBuf.length }} onClose={() => {}} />);

    expect(await screen.findByText('第一章', {}, FIND)).toBeInTheDocument();
    expect(screen.getByText('讲义.pdf')).toBeInTheDocument();
    expect(screen.getByText('README.md')).toBeInTheDocument();
  });
});

describe('Preview：同目录上一份 / 下一份切换', () => {
  test('支持顶栏按钮与键盘左右箭头切换同目录文件', async () => {
    const onSelectFile = vi.fn();
    const list = [rarFile, imgFile, txtFile];
    render(<Preview file={rarFile} files={list} onSelectFile={onSelectFile} onClose={() => {}} />);

    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '上一份' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '下一份' }));
    expect(onSelectFile).toHaveBeenCalledWith(imgFile);

    onSelectFile.mockClear();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onSelectFile).toHaveBeenCalledWith(imgFile);
  });
});
