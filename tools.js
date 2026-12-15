(() => {
  'use strict';

  // =========================================================================
  // SHARED UTILITIES (100% client-side, zero inline styles, strict CSP safe)
  // =========================================================================
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function setMsg(el, text, kind = '') {
    if (!el) return;
    el.textContent = text;
    el.classList.remove('is-ok', 'is-err');
    if (kind === 'ok') el.classList.add('is-ok');
    if (kind === 'err') el.classList.add('is-err');
  }

  function setGlobalStatus(text) {
    const el = $('#wb-global-status');
    if (!el) return;
    const span = el.querySelector('span:last-child');
    if (span) span.textContent = text;
  }

  function renderReceipt(slotEl, { title, subtitle, rows, tag = '0 KB UPLOADED', note = 'PROCESSED LOCALLY' }) {
    if (!slotEl) return;
    slotEl.textContent = '';

    const box = document.createElement('div');
    box.className = 'wb-receipt';

    const head = document.createElement('div');
    head.className = 'wb-receipt-head';
    const strong = document.createElement('strong');
    strong.textContent = title;
    const sub = document.createElement('span');
    sub.textContent = subtitle;
    head.append(strong, sub);

    const dl = document.createElement('dl');
    dl.className = 'wb-receipt-rows';
    rows.forEach(([label, val]) => {
      const row = document.createElement('div');
      row.className = 'wb-receipt-row';
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.className = 'num';
      dd.textContent = val;
      row.append(dt, dd);
      dl.append(row);
    });

    const foot = document.createElement('div');
    foot.className = 'wb-receipt-foot';
    const tagEl = document.createElement('span');
    tagEl.className = 'shelf-tag';
    tagEl.textContent = tag;
    const noteEl = document.createElement('span');
    noteEl.textContent = note;
    foot.append(tagEl, noteEl);

    box.append(head, dl, foot);
    slotEl.append(box);
  }

  function bindDropzone(dropEl, inputEl, onFiles) {
    if (!dropEl || !inputEl) return;

    inputEl.addEventListener('change', () => {
      const files = Array.from(inputEl.files || []);
      if (files.length) onFiles(files);
      inputEl.value = '';
    });

    const prevent = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    ['dragenter', 'dragover'].forEach((ev) => {
      dropEl.addEventListener(ev, (e) => {
        prevent(e);
        dropEl.classList.add('is-dragover');
      });
    });

    ['dragleave', 'drop'].forEach((ev) => {
      dropEl.addEventListener(ev, (e) => {
        prevent(e);
        dropEl.classList.remove('is-dragover');
      });
    });

    dropEl.addEventListener('drop', (e) => {
      const dt = e.dataTransfer;
      if (dt && dt.files && dt.files.length) {
        onFiles(Array.from(dt.files));
      }
    });
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, revoke: () => URL.revokeObjectURL(url) });
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`Could not decode image: ${file.name}`));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, mimeType = 'image/jpeg', quality = 0.9) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Browser failed to encode canvas image.'));
      }, mimeType, quality);
    });
  }

  function getExt(filename) {
    const idx = filename.lastIndexOf('.');
    return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
  }

  function stripExt(filename) {
    const idx = filename.lastIndexOf('.');
    return idx >= 0 ? filename.slice(0, idx) : filename;
  }

  function ensurePdfName(name, fallback) {
    const clean = (name || fallback).trim() || fallback;
    return clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`;
  }

  // Sanitize text so pdf-lib WinAnsi standard fonts never throw on unsupported codepoints
  function sanitizeWinAnsi(str) {
    const replaced = String(str || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\t/g, '    ')
      .replace(/\u20B1/g, 'PHP ')
      .replace(/[\u2018\u2019\u201A]/g, "'")
      .replace(/[\u201C\u201D\u201E]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/\u2022/g, '*')
      .replace(/\u00A0/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF]/g, '');

    let out = '';
    for (let i = 0; i < replaced.length; i++) {
      const code = replaced.charCodeAt(i);
      if (code === 10 || (code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
        out += replaced[i];
      } else if (code > 255) {
        out += '?';
      }
    }
    return out;
  }

  function parsePageRanges(rangeStr, totalPages) {
    const trimmed = (rangeStr || '').trim();
    if (!trimmed) {
      return Array.from({ length: totalPages }, (_, i) => i);
    }
    const indices = [];
    const parts = trimmed.split(',');
    for (const rawPart of parts) {
      const part = rawPart.trim();
      if (!part) continue;
      if (part.includes('-')) {
        const [aStr, bStr] = part.split('-').map((s) => s.trim());
        const a = parseInt(aStr, 10);
        const b = parseInt(bStr, 10);
        if (!Number.isInteger(a) || !Number.isInteger(b)) {
          throw new Error(`Invalid range "${part}". Use numbers like 1-3, 5.`);
        }
        if (a < 1 || b < 1 || a > totalPages || b > totalPages) {
          throw new Error(`Range "${part}" is outside 1-${totalPages}.`);
        }
        const step = a <= b ? 1 : -1;
        for (let p = a; step > 0 ? p <= b : p >= b; p += step) {
          indices.push(p - 1);
        }
      } else {
        const p = parseInt(part, 10);
        if (!Number.isInteger(p) || p < 1 || p > totalPages) {
          throw new Error(`Page "${part}" is outside 1-${totalPages}.`);
        }
        indices.push(p - 1);
      }
    }
    if (!indices.length) {
      throw new Error('No valid pages specified.');
    }
    return indices;
  }

  function requireLibs(names) {
    for (const n of names) {
      if (typeof window[n] === 'undefined') {
        throw new Error(`Local library "${n}" did not load. Reload the page.`);
      }
    }
  }

  // =========================================================================
  // AISLE 01: MAKE PDF (Images + 18+ Document Formats)
  // =========================================================================
  const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp']);
  const CODE_EXTS = new Set(['js', 'ts', 'py', 'java', 'kt', 'c', 'cpp', 'css', 'sql', 'json', 'xml', 'yaml', 'yml', 'ini', 'csv', 'tsv', 'log']);
  const PAPER_DIMS = {
    a4: [595.28, 841.89],
    letter: [612, 792],
    legal: [612, 1008],
    longbond: [612, 936]
  };

  function isImageFile(file) {
    return (file.type && file.type.startsWith('image/')) || IMAGE_EXTS.has(getExt(file.name));
  }

  function parseRtfToText(rtf) {
    const skipDestinations = new Set([
      'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'datafield',
      'fldinst', 'header', 'footer', 'headerl', 'headerr', 'footerl', 'footerr',
      'listtable', 'listoverridetable', 'revtbl', 'rsidtbl', 'generator', 'xmlnstbl'
    ]);
    let out = '';
    const stack = [];
    let ignorable = false;
    let ucSkip = 1;
    let skipChars = 0;

    for (let i = 0; i < rtf.length; i++) {
      const ch = rtf[i];
      if (ch === '{') {
        stack.push({ ignorable, ucSkip });
        continue;
      }
      if (ch === '}') {
        const prev = stack.pop();
        if (prev) {
          ignorable = prev.ignorable;
          ucSkip = prev.ucSkip;
        }
        continue;
      }
      if (ch === '\r' || ch === '\n') continue;

      if (ch === '\\') {
        const next = rtf[i + 1];
        if (!next) break;
        if (next === '\\' || next === '{' || next === '}') {
          if (!ignorable && skipChars === 0) out += next;
          else if (skipChars > 0) skipChars--;
          i++;
          continue;
        }
        if (next === '*') {
          ignorable = true;
          i++;
          continue;
        }
        if (next === '~') {
          if (!ignorable) out += ' ';
          i++;
          continue;
        }
        if (next === '\'') {
          const hex = rtf.slice(i + 2, i + 4);
          if (/^[0-9a-fA-F]{2}$/.test(hex)) {
            if (!ignorable && skipChars === 0) {
              out += String.fromCharCode(parseInt(hex, 16));
            } else if (skipChars > 0) {
              skipChars--;
            }
            i += 3;
            continue;
          }
        }
        // Control word
        const match = /^([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i + 1));
        if (match) {
          const word = match[1];
          const num = match[2] !== undefined ? parseInt(match[2], 10) : null;
          i += match[0].length;
          if (skipDestinations.has(word)) {
            ignorable = true;
          } else if (word === 'uc' && num !== null) {
            ucSkip = Math.max(0, num);
          } else if (word === 'u' && num !== null) {
            if (!ignorable) {
              const code = num < 0 ? num + 65536 : num;
              out += String.fromCharCode(code);
            }
            skipChars = ucSkip;
          } else if (!ignorable) {
            if (word === 'par' || word === 'line') out += '\n';
            else if (word === 'tab') out += '    ';
            else if (word === 'page') out += '\n\n';
          }
          continue;
        }
        i++;
        continue;
      }

      if (skipChars > 0) {
        skipChars--;
        continue;
      }
      if (!ignorable) {
        out += ch;
      }
    }
    return out.replace(/\n{3,}/g, '\n\n').trim();
  }

  function parseCsvRows(text, delimiter = ',') {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field);
        field = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }

  async function extractDocumentText(file) {
    const ext = getExt(file.name);
    const parser = new DOMParser();

    if (ext === 'docx' || ext === 'xlsx' || ext === 'pptx' || ext === 'odt' || ext === 'ods' || ext === 'odp' || ext === 'epub') {
      requireLibs(['JSZip']);
      const zip = await window.JSZip.loadAsync(await file.arrayBuffer());

      if (ext === 'docx') {
        const docXml = zip.file('word/document.xml');
        if (!docXml) throw new Error('Invalid DOCX: missing word/document.xml');
        const xml = parser.parseFromString(await docXml.async('string'), 'application/xml');
        const paragraphs = Array.from(xml.getElementsByTagNameNS('*', 'p'));
        const lines = paragraphs.map((p) => {
          let line = '';
          const walker = xml.createTreeWalker(p, NodeFilter.SHOW_ELEMENT);
          let node = walker.nextNode();
          while (node) {
            const local = node.localName;
            if (local === 't') line += node.textContent || '';
            else if (local === 'tab') line += '    ';
            else if (local === 'br') line += '\n';
            node = walker.nextNode();
          }
          return line;
        });
        return lines.join('\n').trim() || '(Empty DOCX document)';
      }

      if (ext === 'xlsx') {
        const shared = [];
        const ssFile = zip.file('xl/sharedStrings.xml');
        if (ssFile) {
          const ssXml = parser.parseFromString(await ssFile.async('string'), 'application/xml');
          Array.from(ssXml.getElementsByTagNameNS('*', 'si')).forEach((si) => {
            const parts = Array.from(si.getElementsByTagNameNS('*', 't')).map((t) => t.textContent || '');
            shared.push(parts.join(''));
          });
        }
        const sheetNames = Object.keys(zip.files)
          .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const sections = [];
        for (let sIdx = 0; sIdx < sheetNames.length; sIdx++) {
          const sXml = parser.parseFromString(await zip.file(sheetNames[sIdx]).async('string'), 'application/xml');
          const rows = Array.from(sXml.getElementsByTagNameNS('*', 'row')).map((r) => {
            const cells = Array.from(r.getElementsByTagNameNS('*', 'c')).map((c) => {
              const tAttr = c.getAttribute('t');
              if (tAttr === 's') {
                const v = c.getElementsByTagNameNS('*', 'v')[0];
                const idx = v ? parseInt(v.textContent || '', 10) : -1;
                return shared[idx] || '';
              }
              if (tAttr === 'inlineStr') {
                return Array.from(c.getElementsByTagNameNS('*', 't')).map((t) => t.textContent || '').join('');
              }
              const v = c.getElementsByTagNameNS('*', 'v')[0];
              return v ? (v.textContent || '') : '';
            });
            return cells.join('  |  ');
          }).filter(Boolean);
          sections.push(`=== Sheet ${sIdx + 1} ===\n${rows.join('\n')}`);
        }
        return sections.join('\n\n').trim() || '(Empty XLSX workbook)';
      }

      if (ext === 'pptx') {
        const slideNames = Object.keys(zip.files)
          .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const slides = [];
        for (let i = 0; i < slideNames.length; i++) {
          const sXml = parser.parseFromString(await zip.file(slideNames[i]).async('string'), 'application/xml');
          const paras = Array.from(sXml.getElementsByTagNameNS('*', 'p')).map((p) => {
            return Array.from(p.getElementsByTagNameNS('*', 't')).map((t) => t.textContent || '').join('');
          }).filter((l) => l.trim().length > 0);
          slides.push(`=== Slide ${i + 1} ===\n${paras.join('\n')}`);
        }
        return slides.join('\n\n').trim() || '(Empty PPTX deck)';
      }

      if (ext === 'odt' || ext === 'ods' || ext === 'odp') {
        const contentFile = zip.file('content.xml');
        if (!contentFile) throw new Error(`Invalid ${ext.toUpperCase()}: missing content.xml`);
        const xml = parser.parseFromString(await contentFile.async('string'), 'application/xml');
        if (ext === 'ods') {
          const rows = Array.from(xml.getElementsByTagNameNS('*', 'table-row')).map((r) => {
            const cells = Array.from(r.getElementsByTagNameNS('*', 'table-cell')).map((c) => (c.textContent || '').trim());
            return cells.filter(Boolean).join('  |  ');
          }).filter(Boolean);
          return rows.join('\n') || '(Empty ODS spreadsheet)';
        }
        const blocks = Array.from(xml.getElementsByTagNameNS('*', 'p'))
          .concat(Array.from(xml.getElementsByTagNameNS('*', 'h')))
          .map((n) => (n.textContent || '').trim())
          .filter(Boolean);
        return blocks.join('\n\n') || `(Empty ${ext.toUpperCase()} document)`;
      }

      if (ext === 'epub') {
        const htmlEntries = Object.keys(zip.files)
          .filter((k) => /\.(xhtml|html|htm)$/i.test(k) && !zip.files[k].dir)
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const parts = [];
        for (const entryName of htmlEntries) {
          const raw = await zip.file(entryName).async('string');
          const doc = parser.parseFromString(raw, 'text/html');
          doc.querySelectorAll('script, style').forEach((n) => n.remove());
          const txt = (doc.body ? doc.body.textContent : '').replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
          if (txt) parts.push(txt);
        }
        return parts.join('\n\n---\n\n').trim() || '(Empty EPUB archive)';
      }
    }

    const rawText = await file.text();
    if (ext === 'rtf') return parseRtfToText(rawText) || '(Empty RTF document)';
    if (ext === 'html' || ext === 'htm') {
      const doc = parser.parseFromString(rawText, 'text/html');
      doc.querySelectorAll('script, style, noscript').forEach((n) => n.remove());
      return (doc.body ? doc.body.textContent : rawText).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    }
    if (ext === 'csv' || ext === 'tsv') {
      const rows = parseCsvRows(rawText, ext === 'tsv' ? '\t' : ',');
      return rows.map((r) => r.join('  |  ')).join('\n');
    }
    if (ext === 'json') {
      try {
        return JSON.stringify(JSON.parse(rawText), null, 2);
      } catch {
        return rawText;
      }
    }
    return rawText;
  }

  function wrapParagraphs(text, font, fontSize, maxWidth) {
    const clean = sanitizeWinAnsi(text);
    const wrapped = [];
    const rawLines = clean.split('\n');

    for (const rawLine of rawLines) {
      if (!rawLine.trim()) {
        wrapped.push('');
        continue;
      }
      const words = rawLine.split(/\s+/);
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
          current = candidate;
        } else {
          if (current) wrapped.push(current);
          if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
            current = word;
          } else {
            // Hard-wrap very long token/URL
            let chunk = '';
            for (const ch of word) {
              if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
                wrapped.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            current = chunk;
          }
        }
      }
      if (current) wrapped.push(current);
    }
    return wrapped;
  }

  function initAisle01() {
    const queue = [];
    const dropEl = $('#a1-dropzone');
    const inputEl = $('#a1-file-input');
    const listEl = $('#a1-queue-list');
    const countEl = $('#a1-queue-count');
    const clearBtn = $('#a1-clear-btn');
    const buildBtn = $('#a1-build-btn');
    const statusEl = $('#a1-status');
    const receiptEl = $('#a1-receipt');

    function renderQueue() {
      countEl.textContent = `Queue (${queue.length} ${queue.length === 1 ? 'file' : 'files'})`;
      clearBtn.disabled = queue.length === 0;
      buildBtn.disabled = queue.length === 0;
      listEl.textContent = '';

      if (!queue.length) {
        const li = document.createElement('li');
        li.className = 'queue-empty';
        li.textContent = 'No files queued yet. Drop photos or Office/text files above.';
        listEl.append(li);
        return;
      }

      queue.forEach((file, idx) => {
        const li = document.createElement('li');
        li.className = 'queue-item';

        const badge = document.createElement('span');
        const isImg = isImageFile(file);
        badge.className = isImg ? 'queue-badge' : 'queue-badge is-doc';
        badge.textContent = isImg ? 'IMG' : (getExt(file.name).toUpperCase() || 'DOC');

        const meta = document.createElement('div');
        meta.className = 'queue-meta';
        const nameEl = document.createElement('span');
        nameEl.className = 'queue-name';
        nameEl.textContent = `${idx + 1}. ${file.name}`;
        const subEl = document.createElement('span');
        subEl.className = 'queue-sub num';
        subEl.textContent = formatBytes(file.size);
        meta.append(nameEl, subEl);

        const actions = document.createElement('div');
        actions.className = 'queue-actions';

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'btn-mini';
        upBtn.textContent = 'Up';
        upBtn.disabled = idx === 0;
        upBtn.addEventListener('click', () => {
          [queue[idx - 1], queue[idx]] = [queue[idx], queue[idx - 1]];
          renderQueue();
        });

        const dnBtn = document.createElement('button');
        dnBtn.type = 'button';
        dnBtn.className = 'btn-mini';
        dnBtn.textContent = 'Dn';
        dnBtn.disabled = idx === queue.length - 1;
        dnBtn.addEventListener('click', () => {
          [queue[idx + 1], queue[idx]] = [queue[idx], queue[idx + 1]];
          renderQueue();
        });

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'btn-mini';
        rmBtn.textContent = 'X';
        rmBtn.setAttribute('aria-label', `Remove ${file.name}`);
        rmBtn.addEventListener('click', () => {
          queue.splice(idx, 1);
          renderQueue();
        });

        actions.append(upBtn, dnBtn, rmBtn);
        li.append(badge, meta, actions);
        listEl.append(li);
      });
    }

    bindDropzone(dropEl, inputEl, (files) => {
      queue.push(...files);
      renderQueue();
      setMsg(statusEl, `Added ${files.length} file(s) to queue. Total: ${queue.length}.`, 'ok');
    });

    clearBtn.addEventListener('click', () => {
      queue.length = 0;
      renderQueue();
      receiptEl.textContent = '';
      setMsg(statusEl, 'Queue cleared.');
    });

    buildBtn.addEventListener('click', async () => {
      if (!queue.length) return;
      buildBtn.disabled = true;
      setGlobalStatus('BUILDING PDF LOCALLY...');
      setMsg(statusEl, 'Building PDF in browser memory...');

      try {
        requireLibs(['PDFLib']);
        const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
        const pdfDoc = await PDFDocument.create();
        const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

        const paperKey = $('#a1-paper-size').value;
        const orientation = $('#a1-orientation').value;
        const addNumbers = $('#a1-page-numbers').checked;
        let [pageW, pageH] = PAPER_DIMS[paperKey] || PAPER_DIMS.a4;
        if (orientation === 'landscape') [pageW, pageH] = [pageH, pageW];

        let totalInputBytes = 0;
        for (let i = 0; i < queue.length; i++) {
          const file = queue[i];
          totalInputBytes += file.size;
          setMsg(statusEl, `Processing ${i + 1}/${queue.length}: ${file.name}...`);

          if (isImageFile(file)) {
            const { img, revoke } = await loadImageFromFile(file);
            try {
              const canvas = document.createElement('canvas');
              canvas.width = img.naturalWidth || img.width;
              canvas.height = img.naturalHeight || img.height;
              const ctx = canvas.getContext('2d');
              const isPngLike = getExt(file.name) === 'png' || file.type === 'image/png';
              if (!isPngLike) {
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
              }
              ctx.drawImage(img, 0, 0);
              const blob = await canvasToBlob(canvas, isPngLike ? 'image/png' : 'image/jpeg', 0.92);
              const bytes = new Uint8Array(await blob.arrayBuffer());
              const embedded = isPngLike ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);

              const margin = 36;
              const bottomPad = addNumbers ? 44 : 36;
              const availW = pageW - margin * 2;
              const availH = pageH - margin - bottomPad;
              const scale = Math.min(availW / embedded.width, availH / embedded.height);
              const drawW = embedded.width * scale;
              const drawH = embedded.height * scale;
              const x = (pageW - drawW) / 2;
              const y = bottomPad + (availH - drawH) / 2;

              const page = pdfDoc.addPage([pageW, pageH]);
              page.drawImage(embedded, { x, y, width: drawW, height: drawH });
            } finally {
              revoke();
            }
          } else {
            const extracted = await extractDocumentText(file);
            const ext = getExt(file.name);
            const useMono = CODE_EXTS.has(ext);
            const bodyFont = useMono ? fontMono : fontSans;
            const fontSize = useMono ? 9.5 : 10.5;
            const lineHeight = useMono ? 13 : 15;
            const marginX = 44;
            const marginTop = 48;
            const marginBottom = addNumbers ? 48 : 40;
            const maxW = pageW - marginX * 2;

            const lines = wrapParagraphs(extracted, bodyFont, fontSize, maxW);
            let page = pdfDoc.addPage([pageW, pageH]);
            let y = pageH - marginTop;

            // Subtle file header on first page of each document
            page.drawText(sanitizeWinAnsi(file.name), {
              x: marginX,
              y,
              size: 12,
              font: fontBold,
              color: rgb(0, 0.48, 0.30)
            });
            y -= 8;
            page.drawLine({
              start: { x: marginX, y },
              end: { x: pageW - marginX, y },
              thickness: 1,
              color: rgb(0.75, 0.8, 0.77)
            });
            y -= 18;

            for (const line of lines) {
              if (y < marginBottom) {
                page = pdfDoc.addPage([pageW, pageH]);
                y = pageH - marginTop;
              }
              if (line) {
                page.drawText(line, {
                  x: marginX,
                  y,
                  size: fontSize,
                  font: bodyFont,
                  color: rgb(0.08, 0.1, 0.09)
                });
              }
              y -= lineHeight;
            }
          }
        }

        const pages = pdfDoc.getPages();
        if (addNumbers && pages.length) {
          pages.forEach((p, idx) => {
            const label = `Page ${idx + 1} of ${pages.length}`;
            const w = fontSans.widthOfTextAtSize(label, 9);
            const { width } = p.getSize();
            p.drawText(label, {
              x: (width - w) / 2,
              y: 18,
              size: 9,
              font: fontSans,
              color: rgb(0.35, 0.4, 0.38)
            });
          });
        }

        const outBytes = await pdfDoc.save();
        const outBlob = new Blob([outBytes], { type: 'application/pdf' });
        const outName = ensurePdfName($('#a1-filename').value, 'dali11-document.pdf');
        downloadBlob(outBlob, outName);

        setMsg(statusEl, `Done! Downloaded ${outName} (${pages.length} pages).`, 'ok');
        renderReceipt(receiptEl, {
          title: 'AISLE 01 · PDF RECEIPT',
          subtitle: outName,
          rows: [
            ['FILES COMBINED', String(queue.length)],
            ['TOTAL PAGES', String(pages.length)],
            ['PAPER', `${paperKey.toUpperCase()} (${orientation})`],
            ['INPUT TOTAL', formatBytes(totalInputBytes)],
            ['OUTPUT PDF SIZE', formatBytes(outBlob.size)]
          ]
        });
      } catch (err) {
        setMsg(statusEl, `Error: ${err.message || err}`, 'err');
      } finally {
        buildBtn.disabled = queue.length === 0;
        setGlobalStatus('LOCAL ENGINE READY');
      }
    });
  }

  // =========================================================================
  // AISLE 02: PDF TOOLKIT (Merge, Split, Rotate, Watermark & Page Numbers)
  // =========================================================================
  function initAisle02() {
    // --- Merge ---
    const mergeItems = []; // { file, pages }
    const mergeList = $('#a2-merge-list');
    const mergeCount = $('#a2-merge-count');
    const mergeClear = $('#a2-merge-clear');
    const mergeBtn = $('#a2-merge-btn');
    const mergeStatus = $('#a2-merge-status');
    const mergeReceipt = $('#a2-merge-receipt');

    function renderMerge() {
      const totalPages = mergeItems.reduce((s, x) => s + x.pages, 0);
      mergeCount.textContent = `PDF Queue (${mergeItems.length} files · ${totalPages} pages)`;
      mergeClear.disabled = mergeItems.length === 0;
      mergeBtn.disabled = mergeItems.length < 2;
      mergeList.textContent = '';

      if (!mergeItems.length) {
        const li = document.createElement('li');
        li.className = 'queue-empty';
        li.textContent = 'No PDFs added yet. Add 2 or more PDFs to merge.';
        mergeList.append(li);
        return;
      }

      mergeItems.forEach((item, idx) => {
        const li = document.createElement('li');
        li.className = 'queue-item';
        const badge = document.createElement('span');
        badge.className = 'queue-badge is-pdf';
        badge.textContent = `${item.pages}P`;

        const meta = document.createElement('div');
        meta.className = 'queue-meta';
        const n = document.createElement('span');
        n.className = 'queue-name';
        n.textContent = `${idx + 1}. ${item.file.name}`;
        const s = document.createElement('span');
        s.className = 'queue-sub num';
        s.textContent = `${formatBytes(item.file.size)} · ${item.pages} pages`;
        meta.append(n, s);

        const acts = document.createElement('div');
        acts.className = 'queue-actions';
        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'btn-mini';
        up.textContent = 'Up';
        up.disabled = idx === 0;
        up.addEventListener('click', () => {
          [mergeItems[idx - 1], mergeItems[idx]] = [mergeItems[idx], mergeItems[idx - 1]];
          renderMerge();
        });
        const dn = document.createElement('button');
        dn.type = 'button';
        dn.className = 'btn-mini';
        dn.textContent = 'Dn';
        dn.disabled = idx === mergeItems.length - 1;
        dn.addEventListener('click', () => {
          [mergeItems[idx + 1], mergeItems[idx]] = [mergeItems[idx], mergeItems[idx + 1]];
          renderMerge();
        });
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'btn-mini';
        rm.textContent = 'X';
        rm.addEventListener('click', () => {
          mergeItems.splice(idx, 1);
          renderMerge();
        });
        acts.append(up, dn, rm);
        li.append(badge, meta, acts);
        mergeList.append(li);
      });
    }

    bindDropzone($('#a2-merge-drop'), $('#a2-merge-input'), async (files) => {
      try {
        requireLibs(['PDFLib']);
        for (const f of files) {
          if (getExt(f.name) !== 'pdf' && f.type !== 'application/pdf') continue;
          const doc = await window.PDFLib.PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
          mergeItems.push({ file: f, pages: doc.getPageCount() });
        }
        renderMerge();
        setMsg(mergeStatus, `Loaded ${mergeItems.length} PDF(s).`, 'ok');
      } catch (err) {
        setMsg(mergeStatus, `Could not read PDF: ${err.message}`, 'err');
      }
    });

    mergeClear.addEventListener('click', () => {
      mergeItems.length = 0;
      renderMerge();
      mergeReceipt.textContent = '';
      setMsg(mergeStatus, 'Cleared.');
    });

    mergeBtn.addEventListener('click', async () => {
      if (mergeItems.length < 2) return;
      mergeBtn.disabled = true;
      setGlobalStatus('MERGING PDFS...');
      try {
        requireLibs(['PDFLib']);
        const merged = await window.PDFLib.PDFDocument.create();
        let inBytes = 0;
        for (const item of mergeItems) {
          inBytes += item.file.size;
          const src = await window.PDFLib.PDFDocument.load(await item.file.arrayBuffer(), { ignoreEncryption: true });
          const copied = await merged.copyPages(src, src.getPageIndices());
          copied.forEach((p) => merged.addPage(p));
        }
        const bytes = await merged.save();
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const outName = ensurePdfName($('#a2-merge-name').value, 'dali11-merged.pdf');
        downloadBlob(blob, outName);
        setMsg(mergeStatus, `Merged ${mergeItems.length} PDFs into ${outName}.`, 'ok');
        renderReceipt(mergeReceipt, {
          title: 'AISLE 02 · MERGE RECEIPT',
          subtitle: outName,
          rows: [
            ['PDFS MERGED', String(mergeItems.length)],
            ['TOTAL PAGES', String(merged.getPageCount())],
            ['INPUT TOTAL', formatBytes(inBytes)],
            ['OUTPUT SIZE', formatBytes(blob.size)]
          ]
        });
      } catch (err) {
        setMsg(mergeStatus, `Merge failed: ${err.message}`, 'err');
      } finally {
        mergeBtn.disabled = mergeItems.length < 2;
        setGlobalStatus('LOCAL ENGINE READY');
      }
    });

    // --- Split / Extract ---
    let splitFile = null;
    let splitTotalPages = 0;
    const splitInfo = $('#a2-split-fileinfo');
    const splitBtn = $('#a2-split-btn');
    const splitStatus = $('#a2-split-status');
    const splitReceipt = $('#a2-split-receipt');

    bindDropzone($('#a2-split-drop'), $('#a2-split-input'), async (files) => {
      const f = files[0];
      if (!f) return;
      try {
        requireLibs(['PDFLib']);
        const doc = await window.PDFLib.PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
        splitFile = f;
        splitTotalPages = doc.getPageCount();
        splitInfo.textContent = `${f.name} · ${splitTotalPages} pages · ${formatBytes(f.size)}`;
        $('#a2-split-ranges').value = splitTotalPages > 1 ? `1-${Math.min(3, splitTotalPages)}` : '1';
        splitBtn.disabled = false;
        setMsg(splitStatus, `Ready. Enter any range between 1 and ${splitTotalPages}.`, 'ok');
      } catch (err) {
        setMsg(splitStatus, `Invalid PDF: ${err.message}`, 'err');
      }
    });

    splitBtn.addEventListener('click', async () => {
      if (!splitFile) return;
      splitBtn.disabled = true;
      try {
        requireLibs(['PDFLib']);
        const indices = parsePageRanges($('#a2-split-ranges').value, splitTotalPages);
        const src = await window.PDFLib.PDFDocument.load(await splitFile.arrayBuffer(), { ignoreEncryption: true });
        const out = await window.PDFLib.PDFDocument.create();
        const copied = await out.copyPages(src, indices);
        copied.forEach((p) => out.addPage(p));
        const bytes = await out.save();
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const outName = `${stripExt(splitFile.name)}-extracted.pdf`;
        downloadBlob(blob, outName);
        setMsg(splitStatus, `Extracted ${indices.length} page(s) to ${outName}.`, 'ok');
        renderReceipt(splitReceipt, {
          title: 'AISLE 02 · SPLIT RECEIPT',
          subtitle: outName,
          rows: [
            ['SOURCE PAGES', String(splitTotalPages)],
            ['EXTRACTED PAGES', String(indices.length)],
            ['OUTPUT SIZE', formatBytes(blob.size)]
          ]
        });
      } catch (err) {
        setMsg(splitStatus, `Error: ${err.message}`, 'err');
      } finally {
        splitBtn.disabled = !splitFile;
      }
    });

    // --- Rotate ---
    let rotFile = null;
    let rotTotalPages = 0;
    const rotInfo = $('#a2-rot-fileinfo');
    const rotBtn = $('#a2-rot-btn');
    const rotStatus = $('#a2-rot-status');
    const rotReceipt = $('#a2-rot-receipt');

    bindDropzone($('#a2-rot-drop'), $('#a2-rot-input'), async (files) => {
      const f = files[0];
      if (!f) return;
      try {
        requireLibs(['PDFLib']);
        const doc = await window.PDFLib.PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
        rotFile = f;
        rotTotalPages = doc.getPageCount();
        rotInfo.textContent = `${f.name} · ${rotTotalPages} pages · ${formatBytes(f.size)}`;
        rotBtn.disabled = false;
        setMsg(rotStatus, `Loaded ${rotTotalPages} pages.`, 'ok');
      } catch (err) {
        setMsg(rotStatus, `Invalid PDF: ${err.message}`, 'err');
      }
    });

    rotBtn.addEventListener('click', async () => {
      if (!rotFile) return;
      rotBtn.disabled = true;
      try {
        requireLibs(['PDFLib']);
        const angle = parseInt($('#a2-rot-angle').value, 10) || 90;
        const indices = parsePageRanges($('#a2-rot-pages').value, rotTotalPages);
        const doc = await window.PDFLib.PDFDocument.load(await rotFile.arrayBuffer(), { ignoreEncryption: true });
        const pages = doc.getPages();
        const unique = new Set(indices);
        unique.forEach((idx) => {
          const p = pages[idx];
          const cur = p.getRotation().angle || 0;
          p.setRotation(window.PDFLib.degrees((cur + angle) % 360));
        });
        const bytes = await doc.save();
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const outName = `${stripExt(rotFile.name)}-rot${angle}.pdf`;
        downloadBlob(blob, outName);
        setMsg(rotStatus, `Rotated ${unique.size} page(s) by ${angle}° clockwise.`, 'ok');
        renderReceipt(rotReceipt, {
          title: 'AISLE 02 · ROTATE RECEIPT',
          subtitle: outName,
          rows: [
            ['PAGES ROTATED', `${unique.size} of ${rotTotalPages}`],
            ['ROTATION', `+${angle}° CW`],
            ['OUTPUT SIZE', formatBytes(blob.size)]
          ]
        });
      } catch (err) {
        setMsg(rotStatus, `Error: ${err.message}`, 'err');
      } finally {
        rotBtn.disabled = !rotFile;
      }
    });

    // --- Watermark & Page Numbers ---
    let wmFile = null;
    let wmTotalPages = 0;
    const wmInfo = $('#a2-wm-fileinfo');
    const wmBtn = $('#a2-wm-btn');
    const wmStatus = $('#a2-wm-status');
    const wmReceipt = $('#a2-wm-receipt');
    const wmOpacityInput = $('#a2-wm-opacity');
    const wmOpacityVal = $('#a2-wm-opacity-val');

    wmOpacityInput.addEventListener('input', () => {
      wmOpacityVal.textContent = `${wmOpacityInput.value}%`;
    });

    bindDropzone($('#a2-wm-drop'), $('#a2-wm-input'), async (files) => {
      const f = files[0];
      if (!f) return;
      try {
        requireLibs(['PDFLib']);
        const doc = await window.PDFLib.PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
        wmFile = f;
        wmTotalPages = doc.getPageCount();
        wmInfo.textContent = `${f.name} · ${wmTotalPages} pages · ${formatBytes(f.size)}`;
        wmBtn.disabled = false;
        setMsg(wmStatus, `Loaded ${wmTotalPages} pages.`, 'ok');
      } catch (err) {
        setMsg(wmStatus, `Invalid PDF: ${err.message}`, 'err');
      }
    });

    wmBtn.addEventListener('click', async () => {
      if (!wmFile) return;
      wmBtn.disabled = true;
      try {
        requireLibs(['PDFLib']);
        const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;
        const wmText = sanitizeWinAnsi($('#a2-wm-text').value.trim());
        const addNums = $('#a2-wm-numbers').checked;
        if (!wmText && !addNums) {
          throw new Error('Enter watermark text or enable page numbers.');
        }
        const opacity = (parseInt(wmOpacityInput.value, 10) || 25) / 100;
        const doc = await PDFDocument.load(await wmFile.arrayBuffer(), { ignoreEncryption: true });
        const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
        const fontSans = await doc.embedFont(StandardFonts.Helvetica);
        const pages = doc.getPages();

        pages.forEach((p, idx) => {
          const { width, height } = p.getSize();
          if (wmText) {
            const size = Math.max(24, Math.min(64, Math.floor(width / Math.max(8, wmText.length * 0.72))));
            const textW = fontBold.widthOfTextAtSize(wmText, size);
            const rad = (40 * Math.PI) / 180;
            const cx = width / 2 - (textW * Math.cos(rad)) / 2;
            const cy = height / 2 - (textW * Math.sin(rad)) / 2;
            p.drawText(wmText, {
              x: cx,
              y: cy,
              size,
              font: fontBold,
              color: rgb(0.56, 0.11, 0.42),
              opacity,
              rotate: degrees(40)
            });
          }
          if (addNums) {
            const label = `Page ${idx + 1} of ${pages.length}`;
            const lw = fontSans.widthOfTextAtSize(label, 9.5);
            p.drawText(label, {
              x: (width - lw) / 2,
              y: 18,
              size: 9.5,
              font: fontSans,
              color: rgb(0.25, 0.3, 0.28)
            });
          }
        });

        const bytes = await doc.save();
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const outName = `${stripExt(wmFile.name)}-stamped.pdf`;
        downloadBlob(blob, outName);
        setMsg(wmStatus, `Stamped ${pages.length} page(s) and downloaded ${outName}.`, 'ok');
        renderReceipt(wmReceipt, {
          title: 'AISLE 02 · STAMP RECEIPT',
          subtitle: outName,
          rows: [
            ['PAGES STAMPED', String(pages.length)],
            ['WATERMARK', wmText || 'None'],
            ['PAGE NUMBERS', addNums ? 'YES' : 'NO'],
            ['OUTPUT SIZE', formatBytes(blob.size)]
          ]
        });
      } catch (err) {
        setMsg(wmStatus, `Error: ${err.message}`, 'err');
      } finally {
        wmBtn.disabled = !wmFile;
      }
    });
  }

  // =========================================================================
  // AISLE 03: SMART PHOTO COMPRESSOR (Adaptive Downscaling + JPEG Binary Search)
  // =========================================================================
  async function compressImageToTarget(file, targetBytes) {
    const { img, revoke } = await loadImageFromFile(file);
    try {
      const origW = img.naturalWidth || img.width;
      const origH = img.naturalHeight || img.height;
      let scale = 1.0;
      let bestBlob = null;
      let bestW = origW;
      let bestH = origH;
      let bestQ = 0.9;

      for (let pass = 0; pass < 7; pass++) {
        const w = Math.max(240, Math.round(origW * scale));
        const h = Math.max(240, Math.round(origH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        // Quick check at high quality
        const highBlob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
        if (highBlob.size <= targetBytes) {
          return { blob: highBlob, width: w, height: h, quality: 0.92, hitTarget: true };
        }

        // Check floor quality for this scale
        const floorQ = pass < 5 ? 0.30 : 0.12;
        const lowBlob = await canvasToBlob(canvas, 'image/jpeg', floorQ);
        bestBlob = lowBlob;
        bestW = w;
        bestH = h;
        bestQ = floorQ;

        if (lowBlob.size <= targetBytes) {
          // Binary search between floorQ and 0.92
          let lo = floorQ;
          let hi = 0.92;
          let winner = lowBlob;
          let winQ = floorQ;
          for (let step = 0; step < 7; step++) {
            const mid = (lo + hi) / 2;
            const probe = await canvasToBlob(canvas, 'image/jpeg', mid);
            if (probe.size <= targetBytes) {
              winner = probe;
              winQ = mid;
              lo = mid;
            } else {
              hi = mid;
            }
          }
          return { blob: winner, width: w, height: h, quality: winQ, hitTarget: true };
        }

        // Downscale proportionally based on size ratio
        if (w <= 240 && h <= 240) break;
        const ratio = Math.sqrt(targetBytes / lowBlob.size) * 0.92;
        scale = Math.max(0.15, scale * Math.min(0.82, Math.max(0.45, ratio)));
      }

      return {
        blob: bestBlob,
        width: bestW,
        height: bestH,
        quality: bestQ,
        hitTarget: bestBlob ? bestBlob.size <= targetBytes : false
      };
    } finally {
      revoke();
    }
  }

  function initAisle03() {
    let selectedFiles = [];
    let compressedItems = [];
    let activeUrls = [];

    const countEl = $('#a3-count');
    const clearBtn = $('#a3-clear-btn');
    const runBtn = $('#a3-run-btn');
    const zipBtn = $('#a3-zip-btn');
    const resultsEl = $('#a3-results');
    const customKb = $('#a3-custom-kb');
    const presetBtns = $$('#a3-presets .preset-btn');
    const statusEl = $('#a3-status');
    const receiptEl = $('#a3-receipt');

    function cleanupUrls() {
      activeUrls.forEach((u) => URL.revokeObjectURL(u));
      activeUrls = [];
    }

    function renderSelected() {
      countEl.textContent = `Selected Photos (${selectedFiles.length})`;
      clearBtn.disabled = selectedFiles.length === 0;
      runBtn.disabled = selectedFiles.length === 0;
      zipBtn.hidden = true;
      compressedItems = [];
      cleanupUrls();
      resultsEl.textContent = '';

      if (!selectedFiles.length) {
        const empty = document.createElement('div');
        empty.className = 'queue-empty';
        empty.textContent = 'Pick one or more photos and click Compress to see live before/after savings.';
        resultsEl.append(empty);
        return;
      }

      selectedFiles.forEach((f) => {
        const card = document.createElement('div');
        card.className = 'result-card';
        const url = URL.createObjectURL(f);
        activeUrls.push(url);
        const img = document.createElement('img');
        img.className = 'result-thumb';
        img.src = url;
        img.alt = f.name;
        const info = document.createElement('div');
        info.className = 'result-info';
        const strong = document.createElement('strong');
        strong.textContent = f.name;
        const meta = document.createElement('div');
        meta.className = 'result-meta num';
        meta.textContent = `Original: ${formatBytes(f.size)} · Ready to compress`;
        info.append(strong, meta);
        card.append(img, info);
        resultsEl.append(card);
      });
    }

    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        presetBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        customKb.value = btn.dataset.kb;
      });
    });

    customKb.addEventListener('input', () => {
      presetBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.kb === customKb.value));
    });

    bindDropzone($('#a3-dropzone'), $('#a3-file-input'), (files) => {
      const imgs = files.filter(isImageFile);
      if (!imgs.length) {
        setMsg(statusEl, 'Please drop image files (JPG, PNG, WebP, BMP).', 'err');
        return;
      }
      selectedFiles.push(...imgs);
      renderSelected();
      setMsg(statusEl, `Loaded ${selectedFiles.length} photo(s). Click Compress Photos Now.`, 'ok');
    });

    clearBtn.addEventListener('click', () => {
      selectedFiles = [];
      renderSelected();
      receiptEl.textContent = '';
      setMsg(statusEl, 'Cleared.');
    });

    runBtn.addEventListener('click', async () => {
      if (!selectedFiles.length) return;
      const targetKb = Math.max(20, parseInt(customKb.value, 10) || 200);
      const targetBytes = targetKb * 1024;
      runBtn.disabled = true;
      setGlobalStatus('COMPRESSING PHOTOS...');
      setMsg(statusEl, `Compressing ${selectedFiles.length} photo(s) to ≤ ${targetKb} KB...`);

      try {
        cleanupUrls();
        compressedItems = [];
        resultsEl.textContent = '';
        let totalOrig = 0;
        let totalOut = 0;

        for (let i = 0; i < selectedFiles.length; i++) {
          const f = selectedFiles[i];
          totalOrig += f.size;
          const res = await compressImageToTarget(f, targetBytes);
          totalOut += res.blob.size;
          const outName = `${stripExt(f.name)}-${targetKb}kb.jpg`;
          compressedItems.push({ name: outName, blob: res.blob });

          const savedPct = f.size > 0 ? Math.round(((f.size - res.blob.size) / f.size) * 100) : 0;
          const thumbUrl = URL.createObjectURL(res.blob);
          activeUrls.push(thumbUrl);

          const card = document.createElement('div');
          card.className = 'result-card';

          const img = document.createElement('img');
          img.className = 'result-thumb';
          img.src = thumbUrl;
          img.alt = outName;

          const info = document.createElement('div');
          info.className = 'result-info';
          const title = document.createElement('strong');
          title.textContent = outName;
          const meta = document.createElement('div');
          meta.className = 'result-meta num';
          meta.textContent = `${formatBytes(f.size)} → ${formatBytes(res.blob.size)} · ${res.width}×${res.height}px`;
          const badges = document.createElement('div');
          badges.className = 'result-badges';
          const b1 = document.createElement('span');
          b1.className = savedPct >= 0 ? 'badge-saved' : 'badge-warn';
          b1.textContent = savedPct >= 0 ? `-${savedPct}% SAVED` : `+${Math.abs(savedPct)}%`;
          const b2 = document.createElement('span');
          b2.className = res.hitTarget ? 'badge-saved' : 'badge-warn';
          b2.textContent = res.hitTarget ? `HIT ≤${targetKb}KB` : 'MIN SIZE REACHED';
          badges.append(b1, b2);
          info.append(title, meta, badges);

          const dlBtn = document.createElement('button');
          dlBtn.type = 'button';
          dlBtn.className = 'btn-mini btn-mini-emerald';
          dlBtn.textContent = 'Download JPG';
          dlBtn.addEventListener('click', () => downloadBlob(res.blob, outName));

          card.append(img, info, dlBtn);
          resultsEl.append(card);
        }

        zipBtn.hidden = compressedItems.length < 2;
        const totalSaved = totalOrig > 0 ? Math.max(0, Math.round(((totalOrig - totalOut) / totalOrig) * 100)) : 0;
        setMsg(statusEl, `Compressed ${compressedItems.length} photo(s) locally!`, 'ok');
        renderReceipt(receiptEl, {
          title: 'AISLE 03 · SAVINGS RECEIPT',
          subtitle: `Target ≤ ${targetKb} KB per photo`,
          rows: [
            ['PHOTOS', String(compressedItems.length)],
            ['ORIGINAL TOTAL', formatBytes(totalOrig)],
            ['COMPRESSED TOTAL', formatBytes(totalOut)],
            ['SPACE SAVED', `${totalSaved}%`]
          ]
        });
      } catch (err) {
        setMsg(statusEl, `Compression failed: ${err.message}`, 'err');
      } finally {
        runBtn.disabled = selectedFiles.length === 0;
        setGlobalStatus('LOCAL ENGINE READY');
      }
    });

    zipBtn.addEventListener('click', async () => {
      if (compressedItems.length < 2) return;
      try {
        requireLibs(['JSZip']);
        const zip = new window.JSZip();
        compressedItems.forEach((item) => zip.file(item.name, item.blob));
        const blob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(blob, 'dali11-compressed-photos.zip');
        setMsg(statusEl, `Downloaded ZIP (${formatBytes(blob.size)}).`, 'ok');
      } catch (err) {
        setMsg(statusEl, `ZIP error: ${err.message}`, 'err');
      }
    });
  }

  // =========================================================================
  // AISLE 04: PH ID PHOTO MAKER & DOC / RECEIPT SCAN ENHANCER
  // =========================================================================
  const PH_ID_SPECS = {
    '1x1': { label: '1×1 in · 300×300 px', pxW: 300, pxH: 300, ptW: 72, ptH: 72, cols4R: 5, rows4R: 3 },
    '2x2': { label: '2×2 in · 600×600 px', pxW: 600, pxH: 600, ptW: 144, ptH: 144, cols4R: 3, rows4R: 2 },
    passport: { label: 'Passport PH · 35×45 mm', pxW: 413, pxH: 531, ptW: 99.21, ptH: 127.56, cols4R: 4, rows4R: 2 }
  };

  function initAisle04() {
    // --- PH ID Photo Maker ---
    let idImg = null;
    let idRevoke = null;
    let idKey = '2x2';
    const idCanvas = $('#a4-id-canvas');
    const idCtx = idCanvas.getContext('2d');
    const idBadge = $('#a4-id-badge');
    const zoomEl = $('#a4-id-zoom');
    const zoomVal = $('#a4-id-zoom-val');
    const offsetEl = $('#a4-id-offsety');
    const offsetVal = $('#a4-id-offsety-val');
    const idSizeBtns = $$('#a4-id-sizes .preset-btn');
    const dlDigitalBtn = $('#a4-dl-digital');
    const dl4rPngBtn = $('#a4-dl-4r-png');
    const dl4rPdfBtn = $('#a4-dl-4r-pdf');
    const dlA4PdfBtn = $('#a4-dl-a4-pdf');
    const idStatus = $('#a4-id-status');
    const idReceipt = $('#a4-id-receipt');

    function renderIdCanvas() {
      const spec = PH_ID_SPECS[idKey];
      idCanvas.width = spec.pxW;
      idCanvas.height = spec.pxH;
      idBadge.textContent = `LIVE ID PREVIEW (${spec.label})`;

      idCtx.fillStyle = '#FFFFFF';
      idCtx.fillRect(0, 0, spec.pxW, spec.pxH);

      if (!idImg) {
        // Draw helpful framing guide silhouette
        idCtx.strokeStyle = '#C8D3CD';
        idCtx.lineWidth = Math.max(2, spec.pxW * 0.008);
        idCtx.setLineDash([8, 6]);
        idCtx.beginPath();
        idCtx.ellipse(spec.pxW / 2, spec.pxH * 0.42, spec.pxW * 0.22, spec.pxH * 0.26, 0, 0, Math.PI * 2);
        idCtx.stroke();
        idCtx.beginPath();
        idCtx.arc(spec.pxW / 2, spec.pxH * 0.98, spec.pxW * 0.36, Math.PI, 0);
        idCtx.stroke();
        idCtx.setLineDash([]);
        idCtx.fillStyle = '#3A4540';
        idCtx.font = `700 ${Math.round(spec.pxW * 0.055)}px sans-serif`;
        idCtx.textAlign = 'center';
        idCtx.fillText('DROP PORTRAIT ABOVE', spec.pxW / 2, spec.pxH * 0.92);
        return;
      }

      const zoom = (parseInt(zoomEl.value, 10) || 100) / 100;
      const offsetY = (parseInt(offsetEl.value, 10) || 0) / 100;
      const imgW = idImg.naturalWidth || idImg.width;
      const imgH = idImg.naturalHeight || idImg.height;
      const coverScale = Math.max(spec.pxW / imgW, spec.pxH / imgH) * zoom;
      const drawW = imgW * coverScale;
      const drawH = imgH * coverScale;
      const dx = (spec.pxW - drawW) / 2;
      const dy = (spec.pxH - drawH) / 2 + offsetY * spec.pxH;
      idCtx.drawImage(idImg, dx, dy, drawW, drawH);
    }

    renderIdCanvas();

    idSizeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        idKey = btn.dataset.idsize;
        idSizeBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        renderIdCanvas();
      });
    });

    zoomEl.addEventListener('input', () => {
      zoomVal.textContent = `${zoomEl.value}%`;
      renderIdCanvas();
    });

    offsetEl.addEventListener('input', () => {
      offsetVal.textContent = `${offsetEl.value}%`;
      renderIdCanvas();
    });

    bindDropzone($('#a4-id-drop'), $('#a4-id-input'), async (files) => {
      const f = files[0];
      if (!f || !isImageFile(f)) return;
      try {
        if (idRevoke) idRevoke();
        const loaded = await loadImageFromFile(f);
        idImg = loaded.img;
        idRevoke = loaded.revoke;
        renderIdCanvas();
        [dlDigitalBtn, dl4rPngBtn, dl4rPdfBtn, dlA4PdfBtn].forEach((b) => { b.disabled = false; });
        setMsg(idStatus, `Portrait loaded (${idImg.naturalWidth}×${idImg.naturalHeight}). Adjust zoom/framing or export below.`, 'ok');
      } catch (err) {
        setMsg(idStatus, `Could not load photo: ${err.message}`, 'err');
      }
    });

    dlDigitalBtn.addEventListener('click', async () => {
      if (!idImg) return;
      try {
        const spec = PH_ID_SPECS[idKey];
        // Binary search JPEG quality to guarantee <= 200 KB
        let blob = await canvasToBlob(idCanvas, 'image/jpeg', 0.94);
        if (blob.size > 200 * 1024) {
          let lo = 0.2;
          let hi = 0.94;
          for (let i = 0; i < 7; i++) {
            const mid = (lo + hi) / 2;
            const probe = await canvasToBlob(idCanvas, 'image/jpeg', mid);
            if (probe.size <= 200 * 1024) {
              blob = probe;
              lo = mid;
            } else {
              hi = mid;
            }
          }
        }
        const outName = `dali11-phid-${idKey}-digital.jpg`;
        downloadBlob(blob, outName);
        setMsg(idStatus, `Downloaded ${outName} (${formatBytes(blob.size)}).`, 'ok');
        renderReceipt(idReceipt, {
          title: 'AISLE 04 · DIGITAL ID RECEIPT',
          subtitle: outName,
          rows: [
            ['LAYOUT', spec.label],
            ['PORTAL CAP', '≤ 200 KB'],
            ['OUTPUT SIZE', formatBytes(blob.size)]
          ]
        });
      } catch (err) {
        setMsg(idStatus, `Export failed: ${err.message}`, 'err');
      }
    });

    dl4rPngBtn.addEventListener('click', async () => {
      if (!idImg) return;
      try {
        const spec = PH_ID_SPECS[idKey];
        // 4R Landscape 6×4 in @ 300 DPI = 1800 × 1200 px
        const sheetW = 1800;
        const sheetH = 1200;
        const sheet = document.createElement('canvas');
        sheet.width = sheetW;
        sheet.height = sheetH;
        const sctx = sheet.getContext('2d');
        sctx.fillStyle = '#FFFFFF';
        sctx.fillRect(0, 0, sheetW, sheetH);

        const gapX = spec.cols4R * spec.pxW < sheetW ? Math.floor((sheetW - spec.cols4R * spec.pxW) / (spec.cols4R + 1)) : 0;
        const gapY = spec.rows4R * spec.pxH < sheetH ? Math.floor((sheetH - spec.rows4R * spec.pxH) / (spec.rows4R + 1)) : 0;
        const startX = Math.floor((sheetW - (spec.cols4R * spec.pxW + Math.max(0, spec.cols4R - 1) * gapX)) / 2);
        const startY = Math.floor((sheetH - (spec.rows4R * spec.pxH + Math.max(0, spec.rows4R - 1) * gapY)) / 2);

        sctx.strokeStyle = '#66736D';
        sctx.lineWidth = 2;
        sctx.setLineDash([8, 6]);

        for (let r = 0; r < spec.rows4R; r++) {
          for (let c = 0; c < spec.cols4R; c++) {
            const x = startX + c * (spec.pxW + gapX);
            const y = startY + r * (spec.pxH + gapY);
            sctx.drawImage(idCanvas, x, y, spec.pxW, spec.pxH);
            sctx.strokeRect(x, y, spec.pxW, spec.pxH);
          }
        }

        const blob = await canvasToBlob(sheet, 'image/png', 1);
        const outName = `dali11-phid-${idKey}-4R-sheet.png`;
        downloadBlob(blob, outName);
        const count = spec.cols4R * spec.rows4R;
        setMsg(idStatus, `Downloaded 4R PNG sheet (${count} tiles @ 300 DPI).`, 'ok');
        renderReceipt(idReceipt, {
          title: 'AISLE 04 · 4R PRINT SHEET',
          subtitle: outName,
          rows: [
            ['SHEET SIZE', '4R (6×4 in · 300 DPI)'],
            ['ID TILES', `${count} × ${idKey.toUpperCase()}`],
            ['CROP GUIDES', 'INCLUDED'],
            ['OUTPUT SIZE', formatBytes(blob.size)]
          ]
        });
      } catch (err) {
        setMsg(idStatus, `4R PNG error: ${err.message}`, 'err');
      }
    });

    async function exportIdSheetPdf(paperMode) {
      if (!idImg) return;
      try {
        requireLibs(['PDFLib']);
        const { PDFDocument, rgb } = window.PDFLib;
        const spec = PH_ID_SPECS[idKey];
        const jpgBlob = await canvasToBlob(idCanvas, 'image/jpeg', 0.94);
        const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());

        const pdfDoc = await PDFDocument.create();
        const embedded = await pdfDoc.embedJpg(jpgBytes);

        // 4R = 6×4 in = 432 × 288 pt; A4 = 595.28 × 841.89 pt
        const pageW = paperMode === '4r' ? 432 : 595.28;
        const pageH = paperMode === '4r' ? 288 : 841.89;
        const page = pdfDoc.addPage([pageW, pageH]);

        const minGap = paperMode === '4r' ? 0 : 14;
        const cols = paperMode === '4r' ? spec.cols4R : Math.max(1, Math.floor((pageW - 40 + minGap) / (spec.ptW + minGap)));
        const rows = paperMode === '4r' ? spec.rows4R : Math.max(1, Math.floor((pageH - 40 + minGap) / (spec.ptH + minGap)));
        const gapX = paperMode === '4r'
          ? (cols * spec.ptW < pageW ? (pageW - cols * spec.ptW) / (cols + 1) : 0)
          : minGap;
        const gapY = paperMode === '4r'
          ? (rows * spec.ptH < pageH ? (pageH - rows * spec.ptH) / (rows + 1) : 0)
          : minGap;

        const totalW = cols * spec.ptW + Math.max(0, cols - 1) * gapX;
        const totalH = rows * spec.ptH + Math.max(0, rows - 1) * gapY;
        const startX = (pageW - totalW) / 2;
        const startY = (pageH - totalH) / 2;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = startX + c * (spec.ptW + gapX);
            const y = startY + r * (spec.ptH + gapY);
            page.drawImage(embedded, { x, y, width: spec.ptW, height: spec.ptH });
            page.drawRectangle({
              x,
              y,
              width: spec.ptW,
              height: spec.ptH,
              borderColor: rgb(0.45, 0.5, 0.48),
              borderWidth: 0.6,
              borderDashArray: [3, 3]
            });
          }
        }

        const outBytes = await pdfDoc.save();
        const blob = new Blob([outBytes], { type: 'application/pdf' });
        const outName = `dali11-phid-${idKey}-${paperMode.toUpperCase()}-sheet.pdf`;
        downloadBlob(blob, outName);
        setMsg(idStatus, `Downloaded ${paperMode.toUpperCase()} PDF sheet (${cols * rows} tiles).`, 'ok');
        renderReceipt(idReceipt, {
          title: `AISLE 04 · ${paperMode.toUpperCase()} PDF SHEET`,
          subtitle: outName,
          rows: [
            ['PAPER', paperMode === '4r' ? '4R (6×4 in)' : 'A4 (210×297 mm)'],
            ['ID TILES', `${cols * rows} × ${idKey.toUpperCase()}`],
            ['CROP LINES', 'DASHED VECTOR'],
            ['OUTPUT SIZE', formatBytes(blob.size)]
          ]
        });
      } catch (err) {
        setMsg(idStatus, `PDF sheet error: ${err.message}`, 'err');
      }
    }

    dl4rPdfBtn.addEventListener('click', () => exportIdSheetPdf('4r'));
    dlA4PdfBtn.addEventListener('click', () => exportIdSheetPdf('a4'));

    // --- Doc / Receipt Scan Enhancer ---
    let scanImg = null;
    let scanRevoke = null;
    let scanFilter = 'auto';
    let scanRotation = 0;
    const scanCanvas = $('#a4-scan-canvas');
    const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
    const scanBadge = $('#a4-scan-badge');
    const scanFilterBtns = $$('#a4-scan-filters .preset-btn[data-filter]');
    const scanRotBtn = $('#a4-scan-rotate');
    const scanDlJpg = $('#a4-scan-dl-jpg');
    const scanDlPdf = $('#a4-scan-dl-pdf');
    const scanStatus = $('#a4-scan-status');
    const scanReceipt = $('#a4-scan-receipt');

    function drawScanPlaceholder() {
      scanCanvas.width = 640;
      scanCanvas.height = 400;
      scanCtx.fillStyle = '#FFFFFF';
      scanCtx.fillRect(0, 0, 640, 400);
      scanCtx.strokeStyle = '#C8D3CD';
      scanCtx.lineWidth = 3;
      scanCtx.setLineDash([10, 6]);
      scanCtx.strokeRect(48, 36, 544, 328);
      scanCtx.setLineDash([]);
      scanCtx.fillStyle = '#3A4540';
      scanCtx.font = '700 22px sans-serif';
      scanCtx.textAlign = 'center';
      scanCtx.fillText('DROP A RECEIPT OR DOCUMENT PHOTO', 320, 206);
    }

    drawScanPlaceholder();

    function applyScanFilter(imageData, mode) {
      const d = imageData.data;
      const w = imageData.width;
      const h = imageData.height;
      const len = d.length;

      if (mode === 'original') return;

      if (mode === 'gray') {
        for (let i = 0; i < len; i += 4) {
          const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const c = Math.max(0, Math.min(255, (g - 128) * 1.2 + 132));
          d[i] = d[i + 1] = d[i + 2] = c;
        }
        return;
      }

      if (mode === 'auto' || mode === 'whiteboard') {
        // Compute 2nd and 98th percentile luminance for clean contrast stretch
        const hist = new Uint32Array(256);
        const totalPx = w * h;
        for (let i = 0; i < len; i += 4) {
          const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
          hist[lum]++;
        }
        let acc = 0;
        let low = 0;
        let high = 255;
        const lowCut = totalPx * (mode === 'whiteboard' ? 0.04 : 0.02);
        const highCut = totalPx * (mode === 'whiteboard' ? 0.86 : 0.97);
        for (let v = 0; v < 256; v++) {
          acc += hist[v];
          if (acc >= lowCut) { low = v; break; }
        }
        acc = 0;
        for (let v = 0; v < 256; v++) {
          acc += hist[v];
          if (acc >= highCut) { high = v; break; }
        }
        const span = Math.max(18, high - low);
        const satBoost = mode === 'whiteboard' ? 1.38 : 1.08;

        for (let i = 0; i < len; i += 4) {
          let r = ((d[i] - low) * 255) / span;
          let g = ((d[i + 1] - low) * 255) / span;
          let b = ((d[i + 2] - low) * 255) / span;
          const avg = (r + g + b) / 3;
          r = avg + (r - avg) * satBoost;
          g = avg + (g - avg) * satBoost;
          b = avg + (b - avg) * satBoost;
          if (mode === 'whiteboard' && avg > 215) {
            r = g = b = 255;
          }
          d[i] = Math.max(0, Math.min(255, r));
          d[i + 1] = Math.max(0, Math.min(255, g));
          d[i + 2] = Math.max(0, Math.min(255, b));
        }
        return;
      }

      if (mode === 'bw') {
        // Adaptive local-mean thresholding via integral image (handles shadows on receipts!)
        const gray = new Uint8Array(w * h);
        for (let p = 0, i = 0; i < len; i += 4, p++) {
          gray[p] = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        }
        const integral = new Float64Array((w + 1) * (h + 1));
        for (let y = 0; y < h; y++) {
          let rowSum = 0;
          const rowOff = (y + 1) * (w + 1);
          const prevOff = y * (w + 1);
          for (let x = 0; x < w; x++) {
            rowSum += gray[y * w + x];
            integral[rowOff + x + 1] = integral[prevOff + x + 1] + rowSum;
          }
        }
        const radius = Math.max(8, Math.round(Math.min(w, h) * 0.035));
        for (let y = 0; y < h; y++) {
          const y1 = Math.max(0, y - radius);
          const y2 = Math.min(h - 1, y + radius);
          for (let x = 0; x < w; x++) {
            const x1 = Math.max(0, x - radius);
            const x2 = Math.min(w - 1, x + radius);
            const count = (x2 - x1 + 1) * (y2 - y1 + 1);
            const sum =
              integral[(y2 + 1) * (w + 1) + (x2 + 1)] -
              integral[y1 * (w + 1) + (x2 + 1)] -
              integral[(y2 + 1) * (w + 1) + x1] +
              integral[y1 * (w + 1) + x1];
            const mean = sum / count;
            const gVal = gray[y * w + x];
            const outVal = gVal < mean - 11 ? 18 : 255;
            const idx = (y * w + x) * 4;
            d[idx] = d[idx + 1] = d[idx + 2] = outVal;
          }
        }
      }
    }

    function renderScanToCanvas(targetCanvas, maxDim) {
      if (!scanImg) return;
      const srcW = scanImg.naturalWidth || scanImg.width;
      const srcH = scanImg.naturalHeight || scanImg.height;
      const scale = maxDim ? Math.min(1, maxDim / Math.max(srcW, srcH)) : 1;
      const w = Math.max(1, Math.round(srcW * scale));
      const h = Math.max(1, Math.round(srcH * scale));
      const swapped = scanRotation === 90 || scanRotation === 270;

      targetCanvas.width = swapped ? h : w;
      targetCanvas.height = swapped ? w : h;
      const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
      ctx.translate(targetCanvas.width / 2, targetCanvas.height / 2);
      ctx.rotate((scanRotation * Math.PI) / 180);
      ctx.drawImage(scanImg, -w / 2, -h / 2, w, h);
      ctx.restore();

      const imgData = ctx.getImageData(0, 0, targetCanvas.width, targetCanvas.height);
      applyScanFilter(imgData, scanFilter);
      ctx.putImageData(imgData, 0, 0);
    }

    function updateScanPreview() {
      if (!scanImg) return;
      renderScanToCanvas(scanCanvas, 1200);
      scanBadge.textContent = `LIVE SCAN (${scanFilter.toUpperCase()} · ${scanRotation}°)`;
    }

    scanFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        scanFilter = btn.dataset.filter;
        scanFilterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        updateScanPreview();
      });
    });

    scanRotBtn.addEventListener('click', () => {
      scanRotation = (scanRotation + 90) % 360;
      updateScanPreview();
    });

    bindDropzone($('#a4-scan-drop'), $('#a4-scan-input'), async (files) => {
      const f = files[0];
      if (!f || !isImageFile(f)) return;
      try {
        if (scanRevoke) scanRevoke();
        const loaded = await loadImageFromFile(f);
        scanImg = loaded.img;
        scanRevoke = loaded.revoke;
        scanRotation = 0;
        updateScanPreview();
        scanDlJpg.disabled = false;
        scanDlPdf.disabled = false;
        setMsg(scanStatus, `Loaded ${f.name}. Choose a filter or rotate 90°.`, 'ok');
      } catch (err) {
        setMsg(scanStatus, `Could not open image: ${err.message}`, 'err');
      }
    });

    scanDlJpg.addEventListener('click', async () => {
      if (!scanImg) return;
      try {
        const exportCanvas = document.createElement('canvas');
        renderScanToCanvas(exportCanvas, 2200);
        const blob = await canvasToBlob(exportCanvas, 'image/jpeg', 0.92);
        const outName = `dali11-scan-${scanFilter}.jpg`;
        downloadBlob(blob, outName);
        setMsg(scanStatus, `Downloaded ${outName} (${formatBytes(blob.size)}).`, 'ok');
        renderReceipt(scanReceipt, {
          title: 'AISLE 04 · SCAN RECEIPT',
          subtitle: outName,
          rows: [
            ['FILTER', scanFilter.toUpperCase()],
            ['ROTATION', `${scanRotation}°`],
            ['RESOLUTION', `${exportCanvas.width}×${exportCanvas.height}`],
            ['OUTPUT SIZE', formatBytes(blob.size)]
          ]
        });
      } catch (err) {
        setMsg(scanStatus, `Export failed: ${err.message}`, 'err');
      }
    });

    scanDlPdf.addEventListener('click', async () => {
      if (!scanImg) return;
      try {
        requireLibs(['PDFLib']);
        const exportCanvas = document.createElement('canvas');
        renderScanToCanvas(exportCanvas, 2200);
        const jpgBlob = await canvasToBlob(exportCanvas, 'image/jpeg', 0.92);
        const pdfDoc = await window.PDFLib.PDFDocument.create();
        const embedded = await pdfDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
        const isLandscape = exportCanvas.width > exportCanvas.height;
        const pageW = isLandscape ? 841.89 : 595.28;
        const pageH = isLandscape ? 595.28 : 841.89;
        const margin = 24;
        const scale = Math.min((pageW - margin * 2) / embedded.width, (pageH - margin * 2) / embedded.height);
        const dw = embedded.width * scale;
        const dh = embedded.height * scale;
        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embedded, { x: (pageW - dw) / 2, y: (pageH - dh) / 2, width: dw, height: dh });
        const bytes = await pdfDoc.save();
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const outName = `dali11-scan-${scanFilter}-A4.pdf`;
        downloadBlob(blob, outName);
        setMsg(scanStatus, `Downloaded ${outName} (${formatBytes(blob.size)}).`, 'ok');
        renderReceipt(scanReceipt, {
          title: 'AISLE 04 · SCAN A4 PDF',
          subtitle: outName,
          rows: [
            ['FILTER', scanFilter.toUpperCase()],
            ['ORIENTATION', isLandscape ? 'A4 Landscape' : 'A4 Portrait'],
            ['OUTPUT SIZE', formatBytes(blob.size)]
          ]
        });
      } catch (err) {
        setMsg(scanStatus, `PDF scan error: ${err.message}`, 'err');
      }
    });
  }

  // =========================================================================
  // AISLE 05: EXIF INSPECTOR & STRIPPER + IMAGE CONVERTER & RESIZER
  // =========================================================================
  function parseJpegExif(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const result = { hasExif: false, hasGps: false, tags: {} };
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xFFD8) {
      return result;
    }

    let offset = 2;
    while (offset + 4 < view.byteLength) {
      if (view.getUint8(offset) !== 0xFF) break;
      const marker = view.getUint8(offset + 1);
      if (marker === 0xDA || marker === 0xD9) break;
      const segLen = view.getUint16(offset + 2, false);
      if (marker === 0xE1 && segLen >= 14) {
        const sig =
          String.fromCharCode(
            view.getUint8(offset + 4),
            view.getUint8(offset + 5),
            view.getUint8(offset + 6),
            view.getUint8(offset + 7)
          );
        if (sig === 'Exif') {
          result.hasExif = true;
          const tiffStart = offset + 10;
          const endianTag = view.getUint16(tiffStart, false);
          const le = endianTag === 0x4949;
          if (!le && endianTag !== 0x4D4D) return result;
          const ifd0Offset = view.getUint32(tiffStart + 4, le);
          const readAscii = (pos, count) => {
            let s = '';
            for (let i = 0; i < count && pos + i < view.byteLength; i++) {
              const c = view.getUint8(pos + i);
              if (c === 0) break;
              s += String.fromCharCode(c);
            }
            return s.trim();
          };
          const readRational = (pos) => {
            if (pos + 8 > view.byteLength) return 0;
            const num = view.getUint32(pos, le);
            const den = view.getUint32(pos + 4, le);
            return den ? num / den : 0;
          };
          const readIfd = (relOffset) => {
            const dirStart = tiffStart + relOffset;
            if (dirStart + 2 > view.byteLength) return {};
            const entries = view.getUint16(dirStart, le);
            const map = {};
            for (let i = 0; i < entries; i++) {
              const eOff = dirStart + 2 + i * 12;
              if (eOff + 12 > view.byteLength) break;
              const tag = view.getUint16(eOff, le);
              const type = view.getUint16(eOff + 2, le);
              const count = view.getUint32(eOff + 4, le);
              const valOff = eOff + 8;

              if (type === 2) {
                const strPos = count <= 4 ? valOff : tiffStart + view.getUint32(valOff, le);
                map[tag] = readAscii(strPos, count);
              } else if (type === 3) {
                map[tag] = view.getUint16(valOff, le);
              } else if (type === 4) {
                map[tag] = view.getUint32(valOff, le);
              } else if (type === 5) {
                const ratPos = tiffStart + view.getUint32(valOff, le);
                if (count === 1) {
                  map[tag] = readRational(ratPos);
                } else {
                  const arr = [];
                  for (let k = 0; k < Math.min(count, 6); k++) {
                    arr.push(readRational(ratPos + k * 8));
                  }
                  map[tag] = arr;
                }
              }
            }
            return map;
          };

          const ifd0 = readIfd(ifd0Offset);
          if (ifd0[0x010F]) result.tags['Camera Make'] = ifd0[0x010F];
          if (ifd0[0x0110]) result.tags['Camera Model'] = ifd0[0x0110];
          if (ifd0[0x0131]) result.tags['Software'] = ifd0[0x0131];
          if (ifd0[0x0132]) result.tags['Date Modified'] = ifd0[0x0132];
          if (ifd0[0x0112]) {
            const orientLabels = { 1: '1 (Normal)', 3: '3 (180°)', 6: '6 (90° CW)', 8: '8 (270° CW)' };
            result.tags['Orientation'] = orientLabels[ifd0[0x0112]] || String(ifd0[0x0112]);
          }

          if (ifd0[0x8769]) {
            const exifIfd = readIfd(ifd0[0x8769]);
            if (exifIfd[0x9003]) result.tags['Date Taken'] = exifIfd[0x9003];
            if (exifIfd[0x829A]) {
              const exp = exifIfd[0x829A];
              result.tags['Exposure Time'] = exp < 1 ? `1/${Math.round(1 / exp)} s` : `${exp.toFixed(2)} s`;
            }
            if (exifIfd[0x829D]) result.tags['Aperture'] = `f/${exifIfd[0x829D].toFixed(1)}`;
            if (exifIfd[0x8827]) result.tags['ISO'] = String(exifIfd[0x8827]);
            if (exifIfd[0x920A]) result.tags['Focal Length'] = `${exifIfd[0x920A].toFixed(1)} mm`;
            if (exifIfd[0xA434]) result.tags['Lens Model'] = exifIfd[0xA434];
          }

          if (ifd0[0x8825]) {
            const gps = readIfd(ifd0[0x8825]);
            const dmsToDeg = (arr, ref) => {
              if (!Array.isArray(arr) || arr.length < 3) return null;
              let deg = arr[0] + arr[1] / 60 + arr[2] / 3600;
              if (ref === 'S' || ref === 'W') deg = -deg;
              return deg;
            };
            const lat = dmsToDeg(gps[0x0002], gps[0x0001]);
            const lon = dmsToDeg(gps[0x0004], gps[0x0003]);
            if (lat !== null && lon !== null) {
              result.hasGps = true;
              result.tags['GPS Latitude'] = `${lat.toFixed(6)}° (${gps[0x0001] || 'N'})`;
              result.tags['GPS Longitude'] = `${lon.toFixed(6)}° (${gps[0x0003] || 'E'})`;
            }
            if (typeof gps[0x0006] === 'number') {
              result.tags['GPS Altitude'] = `${gps[0x0006].toFixed(1)} m`;
            }
          }
          break;
        }
      }
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
    return result;
  }

  function initAisle05() {
    // --- EXIF Inspector & Stripper ---
    let exifFile = null;
    const alertEl = $('#a5-exif-alert');
    const tableWrap = $('#a5-exif-table');
    const stripBtn = $('#a5-strip-btn');
    const statusEl = $('#a5-exif-status');
    const receiptEl = $('#a5-exif-receipt');

    bindDropzone($('#a5-exif-drop'), $('#a5-exif-input'), async (files) => {
      const f = files[0];
      if (!f || !isImageFile(f)) return;
      exifFile = f;
      stripBtn.disabled = false;
      receiptEl.textContent = '';

      try {
        const [buf, loaded] = await Promise.all([f.arrayBuffer(), loadImageFromFile(f)]);
        const dims = `${loaded.img.naturalWidth} × ${loaded.img.naturalHeight} px`;
        loaded.revoke();

        const exif = parseJpegExif(buf);
        const rows = [
          ['File Name', f.name],
          ['File Size', formatBytes(f.size)],
          ['Format', f.type || getExt(f.name).toUpperCase()],
          ['Dimensions', dims],
          ...Object.entries(exif.tags)
        ];

        alertEl.hidden = false;
        alertEl.classList.remove('is-danger', 'is-clean');
        if (exif.hasGps) {
          alertEl.classList.add('is-danger');
          alertEl.textContent = 'PRIVACY WARNING: Exact GPS location coordinates found in this photo! Strip metadata before posting or sharing.';
        } else if (exif.hasExif && Object.keys(exif.tags).length > 0) {
          alertEl.classList.add('is-danger');
          alertEl.textContent = `EXIF METADATA FOUND: ${Object.keys(exif.tags).length} camera/device tag(s) detected. Click Strip Metadata for a clean copy.`;
        } else {
          alertEl.classList.add('is-clean');
          alertEl.textContent = 'CLEAN PHOTO: No JPEG EXIF camera or GPS coordinates detected. You can still re-encode a fresh copy.';
        }

        tableWrap.textContent = '';
        const table = document.createElement('table');
        table.className = 'exif-table';
        const thead = document.createElement('thead');
        const hr = document.createElement('tr');
        ['Field', 'Detected Value'].forEach((t) => {
          const th = document.createElement('th');
          th.textContent = t;
          hr.append(th);
        });
        thead.append(hr);
        const tbody = document.createElement('tbody');
        rows.forEach(([k, v]) => {
          const tr = document.createElement('tr');
          const td1 = document.createElement('td');
          td1.textContent = k;
          const td2 = document.createElement('td');
          td2.textContent = String(v);
          tr.append(td1, td2);
          tbody.append(tr);
        });
        table.append(thead, tbody);
        tableWrap.append(table);
        setMsg(statusEl, 'Inspection complete.', 'ok');
      } catch (err) {
        setMsg(statusEl, `Failed to inspect image: ${err.message}`, 'err');
      }
    });

    stripBtn.addEventListener('click', async () => {
      if (!exifFile) return;
      stripBtn.disabled = true;
      try {
        const { img, revoke } = await loadImageFromFile(exifFile);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext('2d');
          const isPng = getExt(exifFile.name) === 'png' || exifFile.type === 'image/png';
          if (!isPng) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          ctx.drawImage(img, 0, 0);
          const mime = isPng ? 'image/png' : 'image/jpeg';
          const blob = await canvasToBlob(canvas, mime, 0.94);
          const outName = `${stripExt(exifFile.name)}-clean.${isPng ? 'png' : 'jpg'}`;
          downloadBlob(blob, outName);
          setMsg(statusEl, `Stripped all metadata and downloaded ${outName}.`, 'ok');
          renderReceipt(receiptEl, {
            title: 'AISLE 05 · PRIVACY SCRUB',
            subtitle: outName,
            rows: [
              ['EXIF / GPS TAGS', '0 (100% STRIPPED)'],
              ['ORIGINAL SIZE', formatBytes(exifFile.size)],
              ['CLEAN COPY SIZE', formatBytes(blob.size)]
            ]
          });
        } finally {
          revoke();
        }
      } catch (err) {
        setMsg(statusEl, `Scrub failed: ${err.message}`, 'err');
      } finally {
        stripBtn.disabled = !exifFile;
      }
    });

    // --- Image Converter & Resizer ---
    let convFiles = [];
    let convOutputs = [];
    let convUrls = [];
    const convCount = $('#a5-conv-count');
    const convClear = $('#a5-conv-clear');
    const convResults = $('#a5-conv-results');
    const convFormat = $('#a5-conv-format');
    const convQuality = $('#a5-conv-quality');
    const convQualityVal = $('#a5-conv-quality-val');
    const convMaxW = $('#a5-conv-maxw');
    const convRun = $('#a5-conv-run');
    const convZip = $('#a5-conv-zip');
    const convStatus = $('#a5-conv-status');

    function cleanupConvUrls() {
      convUrls.forEach((u) => URL.revokeObjectURL(u));
      convUrls = [];
    }

    convQuality.addEventListener('input', () => {
      convQualityVal.textContent = `${convQuality.value}%`;
    });

    convFormat.addEventListener('change', () => {
      convQuality.disabled = convFormat.value === 'image/png';
    });

    function renderConvPending() {
      convCount.textContent = `Selected Images (${convFiles.length})`;
      convClear.disabled = convFiles.length === 0;
      convRun.disabled = convFiles.length === 0;
      convZip.hidden = true;
      convOutputs = [];
      cleanupConvUrls();
      convResults.textContent = '';

      if (!convFiles.length) {
        const empty = document.createElement('div');
        empty.className = 'queue-empty';
        empty.textContent = 'Pick images, choose output format & optional max width, then click Convert.';
        convResults.append(empty);
        return;
      }

      convFiles.forEach((f) => {
        const card = document.createElement('div');
        card.className = 'result-card';
        const u = URL.createObjectURL(f);
        convUrls.push(u);
        const img = document.createElement('img');
        img.className = 'result-thumb';
        img.src = u;
        img.alt = f.name;
        const info = document.createElement('div');
        info.className = 'result-info';
        const strong = document.createElement('strong');
        strong.textContent = f.name;
        const meta = document.createElement('div');
        meta.className = 'result-meta num';
        meta.textContent = `${formatBytes(f.size)} · Ready`;
        info.append(strong, meta);
        card.append(img, info);
        convResults.append(card);
      });
    }

    bindDropzone($('#a5-conv-drop'), $('#a5-conv-input'), (files) => {
      const imgs = files.filter(isImageFile);
      if (!imgs.length) return;
      convFiles.push(...imgs);
      renderConvPending();
      setMsg(convStatus, `Loaded ${convFiles.length} image(s).`, 'ok');
    });

    convClear.addEventListener('click', () => {
      convFiles = [];
      renderConvPending();
      setMsg(convStatus, 'Cleared.');
    });

    convRun.addEventListener('click', async () => {
      if (!convFiles.length) return;
      convRun.disabled = true;
      const mime = convFormat.value;
      const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
      const outExt = extMap[mime] || 'jpg';
      const q = (parseInt(convQuality.value, 10) || 88) / 100;
      const maxW = parseInt(convMaxW.value, 10) || 0;

      try {
        cleanupConvUrls();
        convOutputs = [];
        convResults.textContent = '';

        for (const f of convFiles) {
          const { img, revoke } = await loadImageFromFile(f);
          try {
            const origW = img.naturalWidth || img.width;
            const origH = img.naturalHeight || img.height;
            const scale = maxW > 0 && origW > maxW ? maxW / origW : 1;
            const w = Math.max(1, Math.round(origW * scale));
            const h = Math.max(1, Math.round(origH * scale));

            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (mime === 'image/jpeg') {
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, w, h);
            }
            ctx.drawImage(img, 0, 0, w, h);
            const blob = await canvasToBlob(canvas, mime, q);
            const outName = `${stripExt(f.name)}.${outExt}`;
            convOutputs.push({ name: outName, blob });

            const thumb = URL.createObjectURL(blob);
            convUrls.push(thumb);
            const card = document.createElement('div');
            card.className = 'result-card';
            const im = document.createElement('img');
            im.className = 'result-thumb';
            im.src = thumb;
            im.alt = outName;
            const info = document.createElement('div');
            info.className = 'result-info';
            const st = document.createElement('strong');
            st.textContent = outName;
            const meta = document.createElement('div');
            meta.className = 'result-meta num';
            meta.textContent = `${w}×${h}px · ${formatBytes(f.size)} → ${formatBytes(blob.size)}`;
            info.append(st, meta);
            const dl = document.createElement('button');
            dl.type = 'button';
            dl.className = 'btn-mini btn-mini-emerald';
            dl.textContent = `Download .${outExt.toUpperCase()}`;
            dl.addEventListener('click', () => downloadBlob(blob, outName));
            card.append(im, info, dl);
            convResults.append(card);
          } finally {
            revoke();
          }
        }

        convZip.hidden = convOutputs.length < 2;
        setMsg(convStatus, `Converted ${convOutputs.length} image(s) to ${outExt.toUpperCase()}.`, 'ok');
      } catch (err) {
        setMsg(convStatus, `Convert error: ${err.message}`, 'err');
      } finally {
        convRun.disabled = convFiles.length === 0;
      }
    });

    convZip.addEventListener('click', async () => {
      if (convOutputs.length < 2) return;
      try {
        requireLibs(['JSZip']);
        const zip = new window.JSZip();
        convOutputs.forEach((o) => zip.file(o.name, o.blob));
        const blob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(blob, 'dali11-converted-images.zip');
        setMsg(convStatus, `Downloaded ZIP (${formatBytes(blob.size)}).`, 'ok');
      } catch (err) {
        setMsg(convStatus, `ZIP error: ${err.message}`, 'err');
      }
    });
  }

  // =========================================================================
  // AISLE 06: DESK & STUDY COUNTER (QR Studio, ZIP, Text, CSV<->JSON + SHA-256)
  // =========================================================================
  function initAisle06() {
    // --- 6A: Offline QR Studio ---
    const qrType = $('#a6-qr-type');
    const qrEc = $('#a6-qr-ec');
    const qrColor = $('#a6-qr-color');
    const qrCanvas = $('#a6-qr-canvas');
    const qrDl = $('#a6-qr-dl');
    const qrStatus = $('#a6-qr-status');
    const fieldGroups = {
      text: $('#a6-qr-fields-text'),
      wifi: $('#a6-qr-fields-wifi'),
      vcard: $('#a6-qr-fields-vcard'),
      email: $('#a6-qr-fields-email')
    };

    function buildQrPayload() {
      const mode = qrType.value;
      if (mode === 'wifi') {
        const ssid = ($('#a6-qr-ssid').value || '').replace(/([\\;,:"])/g, '\\$1');
        const sec = $('#a6-qr-sec').value;
        const pass = ($('#a6-qr-pass').value || '').replace(/([\\;,:"])/g, '\\$1');
        if (!ssid) return '';
        return `WIFI:T:${sec};S:${ssid};P:${sec === 'nopass' ? '' : pass};;`;
      }
      if (mode === 'vcard') {
        const name = $('#a6-qr-vname').value.trim();
        const org = $('#a6-qr-vorg').value.trim();
        const phone = $('#a6-qr-vphone').value.trim();
        const email = $('#a6-qr-vemail').value.trim();
        if (!name && !phone && !email) return '';
        return [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${name}`,
          org ? `ORG:${org}` : '',
          phone ? `TEL:${phone}` : '',
          email ? `EMAIL:${email}` : '',
          'END:VCARD'
        ].filter(Boolean).join('\r\n');
      }
      if (mode === 'email') {
        const to = $('#a6-qr-eto').value.trim();
        if (!to) return '';
        const params = new URLSearchParams();
        if ($('#a6-qr-esubj').value.trim()) params.set('subject', $('#a6-qr-esubj').value.trim());
        if ($('#a6-qr-ebody').value.trim()) params.set('body', $('#a6-qr-ebody').value.trim());
        const qs = params.toString();
        return qs ? `mailto:${to}?${qs}` : `mailto:${to}`;
      }
      return $('#a6-qr-text').value.trim();
    }

    function renderQr() {
      const ctx = qrCanvas.getContext('2d');
      const size = 512;
      qrCanvas.width = size;
      qrCanvas.height = size;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);

      const payload = buildQrPayload();
      if (!payload) {
        ctx.fillStyle = '#3A4540';
        ctx.font = '700 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ENTER DETAILS TO GENERATE QR', size / 2, size / 2);
        qrDl.disabled = true;
        setMsg(qrStatus, 'Type a URL, Wi-Fi SSID, vCard, or Email to generate QR.');
        return;
      }

      try {
        requireLibs(['qrcode']);
        const qr = window.qrcode(0, qrEc.value || 'M');
        qr.addData(payload);
        qr.make();
        const modules = qr.getModuleCount();
        const marginModules = 4;
        const total = modules + marginModules * 2;
        const cell = Math.floor(size / total);
        const offset = Math.floor((size - cell * modules) / 2);

        ctx.fillStyle = qrColor.value || '#141917';
        for (let r = 0; r < modules; r++) {
          for (let c = 0; c < modules; c++) {
            if (qr.isDark(r, c)) {
              ctx.fillRect(offset + c * cell, offset + r * cell, cell, cell);
            }
          }
        }
        qrDl.disabled = false;
        setMsg(qrStatus, `Generated ${modules}×${modules} offline QR (${payload.length} chars).`, 'ok');
      } catch (err) {
        qrDl.disabled = true;
        setMsg(qrStatus, `QR error: ${err.message}`, 'err');
      }
    }

    qrType.addEventListener('change', () => {
      Object.entries(fieldGroups).forEach(([k, el]) => {
        el.hidden = k !== qrType.value;
      });
      renderQr();
    });

    $$('#a6-qr input, #a6-qr textarea, #a6-qr select').forEach((el) => {
      el.addEventListener('input', renderQr);
      el.addEventListener('change', renderQr);
    });

    qrDl.addEventListener('click', async () => {
      try {
        const blob = await canvasToBlob(qrCanvas, 'image/png', 1);
        downloadBlob(blob, `dali11-qr-${qrType.value}.png`);
        setMsg(qrStatus, 'Downloaded crisp 512×512 PNG.', 'ok');
      } catch (err) {
        setMsg(qrStatus, `Download failed: ${err.message}`, 'err');
      }
    });

    renderQr();

    // --- 6B: ZIP Counter (Pack + Inspect/Unpack) ---
    const packFiles = [];
    const packList = $('#a6-zip-pack-list');
    const packCount = $('#a6-zip-pack-count');
    const packClear = $('#a6-zip-pack-clear');
    const packBtn = $('#a6-zip-pack-btn');
    const packStatus = $('#a6-zip-pack-status');

    function renderPackList() {
      packCount.textContent = `Files to Pack (${packFiles.length})`;
      packClear.disabled = packFiles.length === 0;
      packBtn.disabled = packFiles.length === 0;
      packList.textContent = '';

      if (!packFiles.length) {
        const li = document.createElement('li');
        li.className = 'queue-empty';
        li.textContent = 'No files added yet.';
        packList.append(li);
        return;
      }

      packFiles.forEach((f, idx) => {
        const li = document.createElement('li');
        li.className = 'queue-item';
        const meta = document.createElement('div');
        meta.className = 'queue-meta';
        const n = document.createElement('span');
        n.className = 'queue-name';
        n.textContent = f.name;
        const s = document.createElement('span');
        s.className = 'queue-sub num';
        s.textContent = formatBytes(f.size);
        meta.append(n, s);
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'btn-mini';
        rm.textContent = 'X';
        rm.addEventListener('click', () => {
          packFiles.splice(idx, 1);
          renderPackList();
        });
        li.append(meta, rm);
        packList.append(li);
      });
    }

    bindDropzone($('#a6-zip-pack-drop'), $('#a6-zip-pack-input'), (files) => {
      packFiles.push(...files);
      renderPackList();
      setMsg(packStatus, `Queued ${packFiles.length} file(s).`, 'ok');
    });

    packClear.addEventListener('click', () => {
      packFiles.length = 0;
      renderPackList();
      setMsg(packStatus, 'Cleared.');
    });

    packBtn.addEventListener('click', async () => {
      if (!packFiles.length) return;
      packBtn.disabled = true;
      try {
        requireLibs(['JSZip']);
        const zip = new window.JSZip();
        let totalIn = 0;
        packFiles.forEach((f) => {
          totalIn += f.size;
          zip.file(f.name, f);
        });
        const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
        let outName = ($('#a6-zip-name').value || 'dali11-bundle.zip').trim();
        if (!outName.toLowerCase().endsWith('.zip')) outName += '.zip';
        downloadBlob(blob, outName);
        setMsg(packStatus, `Created ${outName}: ${formatBytes(totalIn)} → ${formatBytes(blob.size)}.`, 'ok');
      } catch (err) {
        setMsg(packStatus, `ZIP pack error: ${err.message}`, 'err');
      } finally {
        packBtn.disabled = packFiles.length === 0;
      }
    });

    const unpackList = $('#a6-zip-unpack-list');
    const unpackCount = $('#a6-zip-unpack-count');
    const unpackStatus = $('#a6-zip-unpack-status');

    bindDropzone($('#a6-zip-unpack-drop'), $('#a6-zip-unpack-input'), async (files) => {
      const f = files[0];
      if (!f) return;
      try {
        requireLibs(['JSZip']);
        const zip = await window.JSZip.loadAsync(await f.arrayBuffer());
        const entries = Object.values(zip.files).filter((entry) => !entry.dir);
        unpackCount.textContent = `${f.name} (${entries.length} ${entries.length === 1 ? 'file' : 'files'})`;
        unpackList.textContent = '';

        if (!entries.length) {
          const li = document.createElement('li');
          li.className = 'queue-empty';
          li.textContent = 'Archive contains no files.';
          unpackList.append(li);
          return;
        }

        entries.forEach((entry) => {
          const li = document.createElement('li');
          li.className = 'queue-item';
          const meta = document.createElement('div');
          meta.className = 'queue-meta';
          const n = document.createElement('span');
          n.className = 'queue-name';
          n.textContent = entry.name;
          const rawSize = entry._data && Number.isFinite(entry._data.uncompressedSize) ? formatBytes(entry._data.uncompressedSize) : 'file';
          const s = document.createElement('span');
          s.className = 'queue-sub num';
          s.textContent = rawSize;
          meta.append(n, s);

          const exBtn = document.createElement('button');
          exBtn.type = 'button';
          exBtn.className = 'btn-mini btn-mini-emerald';
          exBtn.textContent = 'Extract';
          exBtn.addEventListener('click', async () => {
            const blob = await entry.async('blob');
            const baseName = entry.name.split('/').pop() || entry.name;
            downloadBlob(blob, baseName);
            setMsg(unpackStatus, `Extracted ${baseName}.`, 'ok');
          });
          li.append(meta, exBtn);
          unpackList.append(li);
        });
        setMsg(unpackStatus, `Inspected ${entries.length} file(s) inside ${f.name}.`, 'ok');
      } catch (err) {
        setMsg(unpackStatus, `Could not read ZIP: ${err.message}`, 'err');
      }
    });

    // --- 6C: Essay / Text Counter & Case Cleaner ---
    const textArea = $('#a6-text-area');
    const textStatus = $('#a6-text-status');

    function updateTextStats() {
      const val = textArea.value;
      const trimmed = val.trim();
      const words = trimmed ? trimmed.split(/\s+/).length : 0;
      const chars = val.length;
      const noSpace = val.replace(/\s/g, '').length;
      const sentences = trimmed ? (trimmed.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || []).filter((s) => s.trim()).length : 0;
      const paras = trimmed ? trimmed.split(/\n\s*\n+/).filter((p) => p.trim()).length : 0;
      const mins = words ? Math.max(1, Math.ceil(words / 200)) : 0;

      $('#a6-stat-words').textContent = String(words);
      $('#a6-stat-chars').textContent = String(chars);
      $('#a6-stat-nospace').textContent = String(noSpace);
      $('#a6-stat-sentences').textContent = String(sentences);
      $('#a6-stat-paras').textContent = String(paras);
      $('#a6-stat-read').textContent = `${mins} min`;
    }

    textArea.addEventListener('input', updateTextStats);
    $$('[data-text-op]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const op = btn.dataset.textOp;
        const v = textArea.value;
        if (op === 'upper') textArea.value = v.toUpperCase();
        else if (op === 'lower') textArea.value = v.toLowerCase();
        else if (op === 'title') {
          textArea.value = v.toLowerCase().replace(/(^|[\s\-/("'“])([a-z])/g, (m, p1, p2) => p1 + p2.toUpperCase());
        } else if (op === 'sentence') {
          textArea.value = v.toLowerCase().replace(/(^\s*|[.!?]\s+)([a-z])/g, (m, p1, p2) => p1 + p2.toUpperCase());
        } else if (op === 'spaces') {
          textArea.value = v.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        } else if (op === 'dedupe') {
          const seen = new Set();
          textArea.value = v.split(/\r?\n/).filter((line) => {
            if (seen.has(line)) return false;
            seen.add(line);
            return true;
          }).join('\n');
        } else if (op === 'copy') {
          try {
            await navigator.clipboard.writeText(v);
            setMsg(textStatus, 'Copied text to clipboard.', 'ok');
          } catch {
            textArea.select();
            setMsg(textStatus, 'Text selected — press Ctrl+C to copy.');
          }
          return;
        } else if (op === 'clear') {
          textArea.value = '';
        }
        updateTextStats();
        setMsg(textStatus, `Applied: ${btn.textContent}.`, 'ok');
      });
    });

    // --- 6D: CSV <-> JSON Converter & Table Preview + SHA-256 ---
    const dataInput = $('#a6-data-input');
    const dataOutput = $('#a6-data-output');
    const dataStatus = $('#a6-data-status');
    const dataTableWrap = $('#a6-data-table-wrap');
    let lastDataExt = 'json';

    function renderDataTable(headers, rows) {
      dataTableWrap.textContent = '';
      if (!headers.length || !rows.length) return;
      const table = document.createElement('table');
      table.className = 'data-table';
      const thead = document.createElement('thead');
      const trH = document.createElement('tr');
      headers.forEach((h) => {
        const th = document.createElement('th');
        th.textContent = String(h);
        trH.append(th);
      });
      thead.append(trH);
      const tbody = document.createElement('tbody');
      rows.slice(0, 100).forEach((r) => {
        const tr = document.createElement('tr');
        headers.forEach((h) => {
          const td = document.createElement('td');
          const val = r[h];
          td.textContent = val === undefined || val === null ? '' : (typeof val === 'object' ? JSON.stringify(val) : String(val));
          tr.append(td);
        });
        tbody.append(tr);
      });
      table.append(thead, tbody);
      dataTableWrap.append(table);
    }

    function escapeCsvCell(val) {
      const s = val === undefined || val === null ? '' : (typeof val === 'object' ? JSON.stringify(val) : String(val));
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    $('#a6-data-file').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      dataInput.value = await f.text();
      setMsg(dataStatus, `Loaded ${f.name} (${formatBytes(f.size)}).`, 'ok');
      e.target.value = '';
    });

    $('#a6-csv-to-json').addEventListener('click', () => {
      try {
        const raw = dataInput.value.trim();
        if (!raw) throw new Error('Paste or load CSV first.');
        const rows = parseCsvRows(raw, ',');
        if (rows.length < 2) throw new Error('CSV needs a header row and at least 1 data row.');
        const headers = rows[0].map((h, i) => h.trim() || `col_${i + 1}`);
        const objects = rows.slice(1).map((r) => {
          const obj = {};
          headers.forEach((h, i) => { obj[h] = r[i] !== undefined ? r[i] : ''; });
          return obj;
        });
        dataOutput.value = JSON.stringify(objects, null, 2);
        lastDataExt = 'json';
        renderDataTable(headers, objects);
        setMsg(dataStatus, `Converted ${objects.length} CSV row(s) to JSON.`, 'ok');
      } catch (err) {
        setMsg(dataStatus, `CSV error: ${err.message}`, 'err');
      }
    });

    $('#a6-json-to-csv').addEventListener('click', () => {
      try {
        const raw = dataInput.value.trim();
        if (!raw) throw new Error('Paste or load JSON array first.');
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        if (!arr.length || typeof arr[0] !== 'object' || arr[0] === null) {
          throw new Error('JSON must be an object or array of objects.');
        }
        const headerSet = new Set();
        arr.forEach((item) => {
          if (item && typeof item === 'object') Object.keys(item).forEach((k) => headerSet.add(k));
        });
        const headers = Array.from(headerSet);
        const lines = [
          headers.map(escapeCsvCell).join(','),
          ...arr.map((item) => headers.map((h) => escapeCsvCell(item ? item[h] : '')).join(','))
        ];
        dataOutput.value = lines.join('\n');
        lastDataExt = 'csv';
        renderDataTable(headers, arr);
        setMsg(dataStatus, `Converted ${arr.length} JSON record(s) to CSV.`, 'ok');
      } catch (err) {
        setMsg(dataStatus, `JSON error: ${err.message}`, 'err');
      }
    });

    $('#a6-data-copy').addEventListener('click', async () => {
      if (!dataOutput.value) return;
      try {
        await navigator.clipboard.writeText(dataOutput.value);
        setMsg(dataStatus, 'Copied output to clipboard.', 'ok');
      } catch {
        dataOutput.select();
        setMsg(dataStatus, 'Output selected — press Ctrl+C.');
      }
    });

    $('#a6-data-dl').addEventListener('click', () => {
      if (!dataOutput.value) return;
      const mime = lastDataExt === 'json' ? 'application/json' : 'text/csv';
      downloadBlob(new Blob([dataOutput.value], { type: mime }), `dali11-converted.${lastDataExt}`);
      setMsg(dataStatus, `Downloaded dali11-converted.${lastDataExt}.`, 'ok');
    });

    // SHA-256 Checksum
    const hashOut = $('#a6-hash-output');
    const hashCopy = $('#a6-hash-copy');
    const hashVerify = $('#a6-hash-verify');
    const hashStatus = $('#a6-hash-status');
    let currentHash = '';

    function checkHashMatch() {
      const expected = hashVerify.value.trim().toLowerCase();
      if (!currentHash) return;
      if (!expected) {
        setMsg(hashStatus, 'SHA-256 ready. Paste an expected hash to verify.', 'ok');
        return;
      }
      if (expected === currentHash) {
        setMsg(hashStatus, 'MATCH VERIFIED: File SHA-256 matches expected hash.', 'ok');
      } else {
        setMsg(hashStatus, 'MISMATCH: File SHA-256 does NOT match expected hash.', 'err');
      }
    }

    bindDropzone($('#a6-hash-drop'), $('#a6-hash-input'), async (files) => {
      const f = files[0];
      if (!f) return;
      try {
        if (!window.crypto || !window.crypto.subtle) {
          throw new Error('Web Crypto requires HTTPS or localhost.');
        }
        setMsg(hashStatus, `Hashing ${f.name} (${formatBytes(f.size)})...`);
        const digest = await window.crypto.subtle.digest('SHA-256', await f.arrayBuffer());
        currentHash = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        hashOut.value = currentHash;
        hashCopy.disabled = false;
        checkHashMatch();
      } catch (err) {
        setMsg(hashStatus, `Hash error: ${err.message}`, 'err');
      }
    });

    hashVerify.addEventListener('input', checkHashMatch);
    hashCopy.addEventListener('click', async () => {
      if (!currentHash) return;
      try {
        await navigator.clipboard.writeText(currentHash);
        setMsg(hashStatus, 'SHA-256 copied to clipboard.', 'ok');
      } catch {
        hashOut.select();
        setMsg(hashStatus, 'Hash selected — press Ctrl+C.');
      }
    });
  }

  // Boot all 6 live workbench aisles
  function boot() {
    initAisle01();
    initAisle02();
    initAisle03();
    initAisle04();
    initAisle05();
    initAisle06();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
