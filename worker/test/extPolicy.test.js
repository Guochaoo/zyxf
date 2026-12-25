import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_EXTS,
  BLOCKED_EXTS,
  normalizeExt,
  isExtAllowed,
  shouldForceDownload,
  INLINE_SAFE_EXTS,
  getContentType,
} from '../src/extPolicy.js';

describe('extPolicy', () => {
  test('normalizeExt strips leading dot and lowercases', () => {
    assert.equal(normalizeExt('.PDF'), 'pdf');
    assert.equal(normalizeExt('Docx'), 'docx');
    assert.equal(normalizeExt(undefined), '');
    assert.equal(normalizeExt(null), '');
    assert.equal(normalizeExt(''), '');
  });

  test('allowed office/pdf/text/archive extensions pass', () => {
    for (const ext of ['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'csv', 'pdf', 'txt', 'zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'wps', 'dps', 'et']) {
      assert.ok(isExtAllowed(ext), `expected ${ext} to be allowed`);
    }
  });

  test('blocked extensions are rejected even though some look innocuous', () => {
    for (const ext of BLOCKED_EXTS) {
      assert.ok(!isExtAllowed(ext), `expected blocked ${ext} to be rejected`);
    }
  });

  test('unknown / empty / weird extensions are rejected', () => {
    assert.ok(!isExtAllowed('exe'));
    assert.ok(!isExtAllowed('html'));
    assert.ok(!isExtAllowed('js'));
    assert.ok(!isExtAllowed('dll'));
    assert.ok(!isExtAllowed('unknown'));
    assert.ok(!isExtAllowed(''));
    assert.ok(!isExtAllowed('.'));
    assert.ok(!isExtAllowed('a b'));
  });

  test('uppercase or dotted input is normalized before checking', () => {
    assert.ok(isExtAllowed('.DOCX'));
    assert.ok(isExtAllowed('PDF'));
    assert.ok(!isExtAllowed('.EXE'));
  });

  test('shouldForceDownload: archives and anything blocked/empty are download-only', () => {
    for (const ext of ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2']) {
      assert.ok(shouldForceDownload(ext), `expected ${ext} to force download`);
    }
    assert.ok(shouldForceDownload('exe'));
    assert.ok(shouldForceDownload('html'));
    assert.ok(shouldForceDownload(''));
  });

  test('shouldForceDownload: allow-listed documents are inline', () => {
    for (const ext of ['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'csv']) {
      assert.ok(!shouldForceDownload(ext), `expected ${ext} to be inline`);
    }
  });

  test('INLINE_SAFE_EXTS = allowed minus archives', () => {
    for (const ext of INLINE_SAFE_EXTS) {
      assert.ok(ALLOWED_EXTS.has(ext), `${ext} must be allowed`);
      assert.ok(!shouldForceDownload(ext), `${ext} must not force download`);
    }
    for (const ext of ['zip', 'rar', '7z']) {
      assert.ok(!INLINE_SAFE_EXTS.has(ext));
    }
  });

  test('shouldForceDownload: svg/html/unknown forced to attachment; raster images allowed inline', () => {
    assert.ok(shouldForceDownload('svg'));
    assert.ok(shouldForceDownload('html'));
    assert.ok(shouldForceDownload('xhtml'));
    assert.ok(shouldForceDownload('js'));
    assert.ok(!shouldForceDownload('png'));
    assert.ok(!shouldForceDownload('jpg'));
    assert.ok(!shouldForceDownload('webp'));
  });

  test('getContentType maps documents, images, text and archives accurately', () => {
    assert.equal(getContentType('pdf'), 'application/pdf');
    assert.equal(getContentType('.PNG'), 'image/png');
    assert.equal(getContentType('txt'), 'text/plain; charset=utf-8');
    assert.equal(getContentType('md'), 'text/markdown; charset=utf-8');
    assert.equal(getContentType('mp4'), 'video/mp4');
    assert.equal(getContentType('zip'), 'application/zip');
    assert.equal(getContentType('docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    assert.equal(getContentType('unknownxyz'), 'application/octet-stream');
  });
});
