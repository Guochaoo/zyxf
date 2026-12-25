import { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import './preview.css';

marked.setOptions({ gfm: true, breaks: true });

let hookRegistered = false;
function ensureLinkHook() {
  if (hookRegistered || typeof DOMPurify?.addHook !== 'function') return;
  hookRegistered = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }
  });
}

export default function MarkdownRenderer({ content }) {
  const safeHtml = useMemo(() => {
    ensureLinkHook();
    const rawHtml = marked.parse(String(content || ''));
    return DOMPurify.sanitize(typeof rawHtml === 'string' ? rawHtml : '', {
      USE_PROFILES: { html: true },
    });
  }, [content]);

  return (
    <article
      className="preview-prose max-w-3xl mx-auto px-5 py-6 sm:px-8"
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
