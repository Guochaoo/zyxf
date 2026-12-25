import { useMemo } from 'react';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import dos from 'highlight.js/lib/languages/dos';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import latex from 'highlight.js/lib/languages/latex';
import python from 'highlight.js/lib/languages/python';
import scss from 'highlight.js/lib/languages/scss';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import './preview.css';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('c', c);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('css', css);
hljs.registerLanguage('dos', dos);
hljs.registerLanguage('ini', ini);
hljs.registerLanguage('java', java);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('latex', latex);
hljs.registerLanguage('python', python);
hljs.registerLanguage('scss', scss);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('yaml', yaml);

const EXT_TO_LANG = {
  c: 'c',
  h: 'cpp',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  py: 'python',
  java: 'java',
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  xml: 'xml',
  html: 'xml',
  css: 'css',
  scss: 'scss',
  less: 'scss',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  bat: 'dos',
  cmd: 'dos',
  tex: 'latex',
  ini: 'ini',
  conf: 'ini',
  env: 'ini',
  toml: 'ini',
};

export function isHighlightableExt(ext) {
  return Boolean(EXT_TO_LANG[String(ext || '').toLowerCase()]);
}

export default function CodeHighlighter({ code, ext }) {
  const html = useMemo(() => {
    const lang = EXT_TO_LANG[String(ext || '').toLowerCase()];
    if (!lang || !hljs.getLanguage(lang)) return null;
    try {
      return hljs.highlight(String(code || ''), { language: lang, ignoreIllegals: true }).value;
    } catch {
      return null;
    }
  }, [code, ext]);

  if (!html) {
    return (
      <pre className="p-4 text-sm leading-relaxed text-ink whitespace-pre-wrap break-words font-mono">
        {code}
      </pre>
    );
  }

  return (
    <pre className="preview-code p-4 text-sm leading-relaxed text-ink whitespace-pre-wrap break-words font-mono overflow-x-auto">
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  );
}
