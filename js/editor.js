/* ================================================================
   editor.js — Quill rich text editor initialization
   Registers custom fonts, sizes, HR, and rich image embed formats
   ================================================================ */

(function () {
  'use strict';

  // ── Register HR block embed blot ─────────────────────────────
  const BlockEmbed = Quill.import('blots/block/embed');
  class HrBlot extends BlockEmbed {
    static create() {
      const node = super.create();
      node.setAttribute('style', 'border:none;border-top:2px solid #dadce0;margin:1.5em 0;');
      return node;
    }
  }
  HrBlot.blotName = 'hr';
  HrBlot.tagName  = 'hr';
  Quill.register(HrBlot, true);

  class PageBreakBlot extends Quill.import('blots/block/embed') {
    static create() {
      const node = super.create();
      node.setAttribute('aria-label', 'Page break');
      return node;
    }

    static value() { return true; }
  }
  PageBreakBlot.blotName = 'pageBreak';
  PageBreakBlot.tagName = 'div';
  PageBreakBlot.className = 'doc-page-break';
  Quill.register(PageBreakBlot, true);

  const Embed = Quill.import('blots/embed');
  class CitationBlot extends Embed {
    static create(value) {
      const node = super.create();
      const id = value && typeof value.id === 'string' ? value.id : '';
      node.dataset.referenceId = id;
      node.textContent = value && typeof value.label === 'string' ? value.label : '[?]';
      node.setAttribute('contenteditable', 'false');
      node.setAttribute('aria-label', 'Academic citation');
      return node;
    }

    static value(node) {
      return { id: node.dataset.referenceId || '', label: node.textContent || '[?]' };
    }
  }
  CitationBlot.blotName = 'citation';
  CitationBlot.tagName = 'span';
  CitationBlot.className = 'academic-citation';
  Quill.register(CitationBlot, true);

  const AcademicBlock = Quill.import('blots/block/embed');

  function readAcademicData(node, key, fallback) {
    try { return JSON.parse(node.dataset[key] || ''); } catch (_) { return fallback; }
  }

  function boundedText(value, limit) {
    return typeof value === 'string' ? value.slice(0, limit) : '';
  }

  function normalizeTableData(value) {
    const rows = Array.isArray(value && value.rows) ? value.rows.slice(0, 20) : [];
    const cells = rows.map(row => Array.isArray(row) ? row.slice(0, 8).map(cell => boundedText(cell, 300)) : []);
    return {
      caption: boundedText(value && value.caption, 300),
      number: Math.max(1, Number(value && value.number) || 1),
      rows: cells.length ? cells : [['Column 1', 'Column 2'], ['', '']],
    };
  }

  class AcademicTableBlot extends AcademicBlock {
    static create(value) {
      const data = normalizeTableData(value);
      const node = super.create();
      node.dataset.tableData = JSON.stringify(data);
      node.setAttribute('contenteditable', 'false');
      if (data.caption) {
        const caption = document.createElement('figcaption');
        caption.textContent = 'Table ' + data.number + '. ' + data.caption;
        node.appendChild(caption);
      }
      const table = document.createElement('table');
      const head = document.createElement('thead');
      const headRow = document.createElement('tr');
      data.rows[0].forEach(text => {
        const cell = document.createElement('th');
        cell.scope = 'col';
        cell.textContent = text;
        headRow.appendChild(cell);
      });
      head.appendChild(headRow);
      table.appendChild(head);
      if (data.rows.length > 1) {
        const body = document.createElement('tbody');
        data.rows.slice(1).forEach(row => {
          const tr = document.createElement('tr');
          data.rows[0].forEach((_header, index) => {
            const cell = document.createElement('td');
            cell.textContent = row[index] || '';
            tr.appendChild(cell);
          });
          body.appendChild(tr);
        });
        table.appendChild(body);
      }
      node.appendChild(table);
      return node;
    }

    static value(node) {
      return normalizeTableData(readAcademicData(node, 'tableData', null));
    }
  }
  AcademicTableBlot.blotName = 'academicTable';
  AcademicTableBlot.tagName = 'figure';
  AcademicTableBlot.className = 'academic-table';
  Quill.register(AcademicTableBlot, true);

  function safeMathML(source) {
    if (!/^\s*<math(?:\s|>)/i.test(source)) return null;
    const parsed = new DOMParser().parseFromString(source, 'application/xml');
    const sourceRoot = parsed.documentElement;
    if (!sourceRoot || sourceRoot.localName !== 'math' || parsed.querySelector('parsererror')) return null;
    const allowed = new Set([
      'math', 'mrow', 'mi', 'mn', 'mo', 'mtext', 'msup', 'msub', 'msubsup',
      'mfrac', 'msqrt', 'mroot', 'mover', 'munder', 'munderover', 'mfenced',
      'mtable', 'mtr', 'mtd', 'mstyle', 'mspace',
    ]);
    function copy(node) {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue || '');
      if (node.nodeType !== Node.ELEMENT_NODE || !allowed.has(node.localName)) return null;
      const element = document.createElementNS('http://www.w3.org/1998/Math/MathML', node.localName);
      Array.from(node.childNodes).forEach(child => {
        const safeChild = copy(child);
        if (safeChild) element.appendChild(safeChild);
      });
      return element;
    }
    return copy(sourceRoot);
  }

  class AcademicEquationBlot extends AcademicBlock {
    static create(value) {
      const source = boundedText(value && value.source, 4000);
      const number = Math.max(1, Number(value && value.number) || 1);
      const node = super.create();
      node.dataset.equationData = JSON.stringify({ source, number });
      node.setAttribute('contenteditable', 'false');
      node.setAttribute('aria-label', 'Academic equation');
      const body = document.createElement('div');
      body.className = 'equation-body';
      const math = safeMathML(source);
      if (math) {
        math.setAttribute('display', 'block');
        body.appendChild(math);
      } else {
        body.textContent = source;
      }
      node.appendChild(body);
      const label = document.createElement('figcaption');
      label.textContent = '(' + number + ')';
      node.appendChild(label);
      return node;
    }

    static value(node) {
      return readAcademicData(node, 'equationData', { source: node.querySelector('.equation-body')?.textContent || '' });
    }
  }
  AcademicEquationBlot.blotName = 'academicEquation';
  AcademicEquationBlot.tagName = 'figure';
  AcademicEquationBlot.className = 'academic-equation';
  Quill.register(AcademicEquationBlot, true);

  class AcademicCaptionBlot extends AcademicBlock {
    static create(value) {
      const data = {
        type: value && value.type === 'Table' ? 'Table' : 'Figure',
        number: Math.max(1, Number(value && value.number) || 1),
        text: boundedText(value && value.text, 500),
      };
      const node = super.create();
      node.dataset.captionData = JSON.stringify(data);
      node.textContent = data.type + ' ' + data.number + '. ' + data.text;
      return node;
    }

    static value(node) {
      return readAcademicData(node, 'captionData', { type: 'Figure', number: 1, text: node.textContent || '' });
    }
  }
  AcademicCaptionBlot.blotName = 'academicCaption';
  AcademicCaptionBlot.tagName = 'figcaption';
  AcademicCaptionBlot.className = 'academic-caption';
  Quill.register(AcademicCaptionBlot, true);

  class AcademicFootnoteBlot extends Embed {
    static create(value) {
      const data = {
        id: boundedText(value && value.id, 80),
        number: Math.max(1, Number(value && value.number) || 1),
        text: boundedText(value && value.text, 2000),
      };
      const node = super.create();
      node.dataset.footnoteData = JSON.stringify(data);
      node.textContent = String(data.number);
      node.setAttribute('aria-label', 'Footnote ' + data.number + ': ' + data.text);
      return node;
    }

    static value(node) {
      return readAcademicData(node, 'footnoteData', { id: '', number: 1, text: '' });
    }
  }
  AcademicFootnoteBlot.blotName = 'academicFootnote';
  AcademicFootnoteBlot.tagName = 'sup';
  AcademicFootnoteBlot.className = 'academic-footnote';
  Quill.register(AcademicFootnoteBlot, true);

  class AcademicContentsBlot extends AcademicBlock {
    static create(value) {
      const items = Array.isArray(value && value.items) ? value.items.slice(0, 300) : [];
      const node = super.create();
      node.dataset.contentsData = JSON.stringify({ items });
      node.setAttribute('contenteditable', 'false');
      const title = document.createElement('strong');
      title.textContent = 'Table of Contents';
      node.appendChild(title);
      const list = document.createElement('ol');
      items.forEach(item => {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.href = '#';
        link.dataset.editorIndex = String(Math.max(0, Number(item.index) || 0));
        link.textContent = boundedText(item.title, 300) + '  ·  ' + Math.max(1, Number(item.page) || 1);
        li.appendChild(link);
        list.appendChild(li);
      });
      node.appendChild(list);
      return node;
    }

    static value(node) {
      return readAcademicData(node, 'contentsData', { items: [] });
    }
  }
  AcademicContentsBlot.blotName = 'academicContents';
  AcademicContentsBlot.tagName = 'div';
  AcademicContentsBlot.className = 'academic-contents';
  Quill.register(AcademicContentsBlot, true);

  class AcademicListBlot extends AcademicBlock {
    static create(value) {
      const items = Array.isArray(value && value.items) ? value.items.slice(0, 300) : [];
      const validTitles = new Set(['List of Tables', 'List of Figures', 'Footnotes']);
      const titleText = validTitles.has(value && value.title) ? value.title : 'List of Figures';
      const node = super.create();
      node.dataset.listTitle = titleText;
      node.dataset.academicListData = JSON.stringify({ items, title: titleText });
      node.setAttribute('contenteditable', 'false');
      const title = document.createElement('strong');
      title.textContent = titleText;
      node.appendChild(title);
      const list = document.createElement('ol');
      items.forEach(item => {
        const li = document.createElement('li');
        li.textContent = boundedText(item.text, 500) + '  ·  ' + Math.max(1, Number(item.page) || 1);
        list.appendChild(li);
      });
      node.appendChild(list);
      return node;
    }

    static value(node) {
      return readAcademicData(node, 'academicListData', { items: [], title: 'List of Figures' });
    }
  }
  AcademicListBlot.blotName = 'academicList';
  AcademicListBlot.tagName = 'div';
  AcademicListBlot.className = 'academic-list';
  Quill.register(AcademicListBlot, true);

  // ── Register custom image blot with width/alignment persistence ─
  const BaseImage = Quill.import('formats/image');

  function clampImageWidth(v) {
    const n = parseInt(v, 10);
    if (!Number.isFinite(n)) return 75;
    return Math.max(15, Math.min(100, n));
  }

  function sanitizeImageAlign(v) {
    return ['left', 'center', 'right'].includes(v) ? v : 'center';
  }

  function applyImageLayout(node) {
    const width = clampImageWidth(node.getAttribute('data-image-width') || '75');
    const align = sanitizeImageAlign(node.getAttribute('data-image-align') || 'center');

    node.setAttribute('data-image-width', String(width));
    node.setAttribute('data-image-align', align);

    node.style.width = width + '%';
    node.style.maxWidth = '100%';
    node.style.height = 'auto';
    node.style.display = 'block';

    if (align === 'left') {
      node.style.margin = '0.8em auto 0.8em 0';
    } else if (align === 'right') {
      node.style.margin = '0.8em 0 0.8em auto';
    } else {
      node.style.margin = '0.8em auto';
    }
  }

  class DocImageBlot extends BaseImage {
    static create(value) {
      const src = typeof value === 'string' ? value : (value && value.src) || '';
      const node = super.create(src);
      node.classList.add('doc-image');
      node.setAttribute('draggable', 'true');

      const width = clampImageWidth(value && value.width ? value.width : '75');
      const align = sanitizeImageAlign(value && value.align ? value.align : 'center');
      node.setAttribute('data-image-width', String(width));
      node.setAttribute('data-image-align', align);
      applyImageLayout(node);
      return node;
    }

    static value(node) {
      return {
        src: node.getAttribute('src') || '',
        width: node.getAttribute('data-image-width') || '75',
        align: node.getAttribute('data-image-align') || 'center',
      };
    }

    static formats(node) {
      return {
        imageWidth: node.getAttribute('data-image-width') || '75',
        imageAlign: node.getAttribute('data-image-align') || 'center',
      };
    }

    format(name, value) {
      if (name === 'imageWidth') {
        this.domNode.setAttribute('data-image-width', String(clampImageWidth(value)));
        applyImageLayout(this.domNode);
        return;
      }
      if (name === 'imageAlign') {
        this.domNode.setAttribute('data-image-align', sanitizeImageAlign(value));
        applyImageLayout(this.domNode);
        return;
      }
      super.format(name, value);
    }
  }

  DocImageBlot.blotName = 'image';
  DocImageBlot.tagName = 'img';
  Quill.register(DocImageBlot, true);

  // ── Register custom font families (inline style attributor) ──
  const FontAttributor = Quill.import('attributors/style/font');
  FontAttributor.whitelist = [
    'Inter',
    'Libre Baskerville',
    'Arial',
    'Source Code Pro',
    'Georgia',
    'Times New Roman',
    'Courier New',
    'Verdana',
    'Trebuchet MS',
  ];
  Quill.register(FontAttributor, true);

  // ── Register custom point sizes (inline style attributor) ────
  const SizeAttributor = Quill.import('attributors/style/size');
  SizeAttributor.whitelist = [
    '8pt', '9pt', '10pt', '11pt', '12pt',
    '14pt', '16pt', '18pt', '24pt', '30pt',
    '36pt', '48pt', '60pt', '72pt',
  ];
  Quill.register(SizeAttributor, true);

  // ── Initialize Quill ─────────────────────────────────────────
  const quill = new Quill('#editor-container', {
    theme: 'snow',
    placeholder: 'Start typing your document…',
    modules: {
      toolbar: false,           // use our custom toolbar
      history: {
        delay: 1000,
        maxStack: 200,
        userOnly: true,
      },
      // Ctrl+S is handled exclusively by ui.js bindKeyboard()
    },
  });

  // Set default font size on the container so new text inherits it
  quill.root.style.fontSize = '12pt';
  quill.root.style.fontFamily = 'Inter, sans-serif';
  quill.root.style.lineHeight = '1.7';

  let paginationFrame = null;
  let activePage = 1;
  let lastLayoutSignature = '';
  let lastEditorRange = null;

  function parsePx(value, fallback) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function syncPaperMetrics(canvas) {
    const rootStyles = window.getComputedStyle(document.documentElement);
    const baseWidth = parsePx(canvas.style.getPropertyValue('--document-page-width'), parsePx(rootStyles.getPropertyValue('--page-width'), 794));
    const baseHeight = parsePx(canvas.style.getPropertyValue('--document-page-height'), parsePx(rootStyles.getPropertyValue('--page-height'), 1123));
    const basePadding = parsePx(rootStyles.getPropertyValue('--page-padding'), 72);
    const visibleWidth = canvas.clientWidth || baseWidth;
    const scale = Math.min(1, visibleWidth / baseWidth);

    canvas.style.setProperty('--page-height', Math.round(baseHeight * scale) + 'px');
    canvas.style.setProperty('--page-padding', Math.max(20, Math.round(basePadding * scale)) + 'px');
    ['top', 'right', 'bottom', 'left'].forEach(function (side) {
      const baseMargin = parsePx(canvas.style.getPropertyValue('--document-margin-' + side), basePadding);
      canvas.style.setProperty('--page-margin-' + side, Math.max(12, Math.round(baseMargin * scale)) + 'px');
    });
  }

  function pageMetrics(canvas) {
    const styles = window.getComputedStyle(canvas);
    const pageHeight = parsePx(styles.getPropertyValue('--page-height'), 1123);
    const pageGap = parsePx(styles.getPropertyValue('--page-gap'), 12);
    const paddingTop = parsePx(styles.paddingTop, 0);
    const paddingBottom = parsePx(styles.paddingBottom, 0);
    return {
      pageHeight,
      pageGap,
      paddingTop,
      paddingBottom,
      contentHeight: Math.max(1, pageHeight - paddingTop - paddingBottom),
    };
  }

  function resetPageFlow(editor) {
    Array.from(editor.children).forEach(function (block) {
      if (!block.hasAttribute('data-page-flow-padding')) return;
      block.style.paddingTop = block.getAttribute('data-page-flow-padding') || '';
      block.removeAttribute('data-page-flow-padding');
    });
  }

  function applyPageFlow(editor, metrics) {
    resetPageFlow(editor);

    const pitch = metrics.pageHeight + metrics.pageGap;
    let currentPage = 0;
    let pageEnd = metrics.contentHeight;

    Array.from(editor.children).forEach(function (block) {
      const computed = window.getComputedStyle(block);
      const top = block.offsetTop;
      const height = block.offsetHeight + parsePx(computed.marginBottom, 0);

      if (block.classList.contains('doc-page-break')) {
        const nextPageStart = (Math.floor(Math.max(0, top) / pitch) + 1) * pitch;
        const existingPadding = parsePx(computed.paddingTop, 0);
        block.setAttribute('data-page-flow-padding', block.style.paddingTop || '');
        block.style.paddingTop = (existingPadding + Math.max(0, nextPageStart - top - height)) + 'px';
        currentPage = Math.floor(nextPageStart / pitch);
        pageEnd = (currentPage * pitch) + metrics.contentHeight;
        return;
      }

      while (top >= pageEnd) {
        currentPage += 1;
        pageEnd = (currentPage * pitch) + metrics.contentHeight;
      }

      // Prose must flow through the remaining page space. Moving a paragraph
      // as one unit creates large blank areas and makes pasted text appear to
      // jump to the next page.
      const isBlankBlock = block.textContent.trim() === '';
      const isBreakable = !isBlankBlock && (block.tagName === 'P'
        || block.tagName === 'LI'
        || block.tagName === 'BLOCKQUOTE');
      if (isBreakable) {
        pageEnd = Math.max(pageEnd, top + height);
        return;
      }

      // Keep compact structural blocks together when possible. Oversized
      // blocks remain breakable because no page can contain them whole.
      if (top + height <= pageEnd || height > metrics.contentHeight) return;

      currentPage += 1;
      const nextPageStart = currentPage * pitch;
      const existingPadding = parsePx(computed.paddingTop, 0);
      block.setAttribute('data-page-flow-padding', block.style.paddingTop || '');
      block.style.paddingTop = (existingPadding + Math.max(0, nextPageStart - top)) + 'px';
      pageEnd = nextPageStart + metrics.contentHeight;
    });
  }

  function renderPageNavigation(pageCount, metrics) {
    const markers = document.getElementById('page-markers');
    const thumbnails = document.getElementById('page-thumbnail-list');
    if (!markers || !thumbnails) return;

    const markerFragment = document.createDocumentFragment();
    const thumbnailFragment = document.createDocumentFragment();
    const pitch = metrics.pageHeight + metrics.pageGap;

    for (let page = 1; page <= pageCount; page += 1) {
      if (page > 1) {
        const gutter = document.createElement('span');
        gutter.className = 'page-gutter';
        gutter.style.top = (((page - 1) * pitch) - metrics.pageGap) + 'px';
        gutter.style.height = metrics.pageGap + 'px';
        markerFragment.appendChild(gutter);
      }

      const marker = document.createElement('span');
      marker.className = 'page-marker';
      marker.style.top = (12 + ((page - 1) * pitch)) + 'px';
      marker.textContent = 'Page ' + page;
      markerFragment.appendChild(marker);

      const thumbnail = document.createElement('button');
      thumbnail.type = 'button';
      thumbnail.className = 'page-thumbnail';
      thumbnail.dataset.page = String(page);
      thumbnail.setAttribute('aria-label', 'Go to page ' + page);
      thumbnail.innerHTML = '<span class="page-thumbnail-sheet"></span><span class="page-thumbnail-label">' + page + '</span>';
      const item = document.createElement('div');
      item.className = 'page-thumbnail-item';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'page-thumbnail-delete';
      remove.dataset.page = String(page);
      remove.title = 'Delete page ' + page;
      remove.setAttribute('aria-label', remove.title);
      remove.disabled = pageCount <= 1;
      remove.innerHTML = '<i class="fas fa-trash-alt" aria-hidden="true"></i>';
      item.append(thumbnail, remove);
      thumbnailFragment.appendChild(item);
    }

    markers.replaceChildren(markerFragment);
    thumbnails.replaceChildren(thumbnailFragment);
  }

  function setActivePage(page, pageCount) {
    activePage = Math.max(1, Math.min(page, pageCount));
    const label = document.getElementById('page-status');
    if (label) label.textContent = 'Page ' + activePage + ' of ' + pageCount;
    const prev = document.getElementById('page-prev-btn');
    const next = document.getElementById('page-next-btn');
    const remove = document.getElementById('page-delete-btn');
    if (prev) prev.disabled = activePage <= 1;
    if (next) next.disabled = activePage >= pageCount;
    if (remove) remove.disabled = pageCount <= 1;
    document.querySelectorAll('.page-thumbnail').forEach(function (thumb) {
      const isActive = Number(thumb.dataset.page) === activePage;
      thumb.classList.toggle('active', isActive);
      if (isActive) thumb.setAttribute('aria-current', 'page');
      else thumb.removeAttribute('aria-current');
    });
  }

  function goToPage(page) {
    const canvas = document.getElementById('page-canvas');
    const pageArea = document.getElementById('page-area');
    if (!canvas || !pageArea) return;
    const metrics = pageMetrics(canvas);
    const pageCount = Number(canvas.style.getPropertyValue('--page-count')) || 1;
    const canvasRect = canvas.getBoundingClientRect();
    const areaRect = pageArea.getBoundingClientRect();
    const scale = canvasRect.width / canvas.offsetWidth || 1;
    const target = pageArea.scrollTop + canvasRect.top - areaRect.top
      + ((Math.max(1, Math.min(page, pageCount)) - 1) * (metrics.pageHeight + metrics.pageGap) * scale) - 12;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    pageArea.scrollTo({ top: Math.max(0, target), behavior });
    setActivePage(page, pageCount);
  }

  function getPageRange(page) {
    const canvas = document.getElementById('page-canvas');
    if (!canvas) return null;
    const metrics = pageMetrics(canvas);
    const pitch = metrics.pageHeight + metrics.pageGap;
    const length = quill.getLength();
    const pageAt = function (index) {
      const bounds = quill.getBounds(Math.max(0, Math.min(index, length - 1)));
      return Math.floor(Math.max(0, bounds.top) / pitch) + 1;
    };
    const firstIndexAtPage = function (targetPage) {
      let low = 0;
      let high = length;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (pageAt(middle) < targetPage) low = middle + 1;
        else high = middle;
      }
      return low;
    };

    const start = firstIndexAtPage(page);
    const end = firstIndexAtPage(page + 1);
    return start < end ? { start, end } : null;
  }

  function getPageFor(index) {
    const canvas = document.getElementById('page-canvas');
    if (!canvas) return 1;
    const metrics = pageMetrics(canvas);
    const bounds = quill.getBounds(Math.max(0, Math.min(index, quill.getLength() - 1)));
    return Math.floor(Math.max(0, bounds.top) / (metrics.pageHeight + metrics.pageGap)) + 1;
  }

  function deletePage(page) {
    const canvas = document.getElementById('page-canvas');
    if (!canvas) return;
    const pageCount = Number(canvas.style.getPropertyValue('--page-count')) || 1;
    if (pageCount <= 1) {
      window.showToast('The document must keep one page', 'info');
      return;
    }

    const range = getPageRange(page);
    if (!range || range.end <= range.start) {
      window.showToast('This automatic page has no separate content to remove', 'info');
      return;
    }

    const text = quill.getText(range.start, range.end - range.start).trim();
    if (!window.confirm('Delete all content on page ' + page + '? You can undo this with Ctrl+Z.')) return;

    quill.history.cutoff();
    quill.deleteText(range.start, range.end - range.start, 'user');
    quill.history.cutoff();
    quill.setSelection(Math.min(range.start, quill.getLength() - 1), 0, 'silent');
    schedulePaginationUpdate();
    window.showToast(text ? 'Page ' + page + ' deleted' : 'Blank page removed', 'success');
  }

  function updatePagination() {
    const canvas = document.getElementById('page-canvas');
    const editor = quill.root;
    if (!canvas || !editor) return;

    syncPaperMetrics(canvas);
    const metrics = pageMetrics(canvas);
    applyPageFlow(editor, metrics);
    const physicalContentHeight = Math.max(editor.scrollHeight, metrics.contentHeight);

    // The flow includes physical page gutters. Count by the complete page pitch,
    // not by printable height, so one spacer cannot be miscounted as another page.
    const pageCount = Math.max(1, Math.ceil(
      (physicalContentHeight + metrics.paddingTop + metrics.paddingBottom + metrics.pageGap - 0.5)
      / (metrics.pageHeight + metrics.pageGap)
    ));
    const canvasHeight = (pageCount * metrics.pageHeight) + ((pageCount - 1) * metrics.pageGap);

    canvas.style.setProperty('--page-count', String(pageCount));
    canvas.style.minHeight = canvasHeight + 'px';
    const layoutSignature = [pageCount, metrics.pageHeight, metrics.pageGap, metrics.contentHeight].join(':');
    if (layoutSignature !== lastLayoutSignature) {
      renderPageNavigation(pageCount, metrics);
      lastLayoutSignature = layoutSignature;
    }
    window.DocumentSettings?.refreshRunningMatter?.();
    setActivePage(activePage, pageCount);
  }

  function schedulePaginationUpdate() {
    if (paginationFrame != null) cancelAnimationFrame(paginationFrame);
    paginationFrame = requestAnimationFrame(function () {
      paginationFrame = null;
      updatePagination();
    });
  }

  quill.on('text-change', schedulePaginationUpdate);
  quill.on('selection-change', function (range) {
    if (!range) return;
    lastEditorRange = { index: range.index, length: range.length };
    const canvas = document.getElementById('page-canvas');
    if (!canvas) return;
    const metrics = pageMetrics(canvas);
    const pageCount = Number(canvas.style.getPropertyValue('--page-count')) || 1;
    const bounds = quill.getBounds(range.index);
    setActivePage(Math.floor(bounds.top / (metrics.pageHeight + metrics.pageGap)) + 1, pageCount);
  });
  window.addEventListener('resize', schedulePaginationUpdate);
  if ('ResizeObserver' in window) {
    const pageArea = document.getElementById('page-area');
    if (pageArea) new ResizeObserver(schedulePaginationUpdate).observe(pageArea);
  }
  quill.root.addEventListener('load', function (event) {
    if (event.target && event.target.tagName === 'IMG') schedulePaginationUpdate();
  }, true);
  quill.root.addEventListener('paste', schedulePaginationUpdate);
  document.getElementById('page-thumbnail-list')?.addEventListener('click', function (event) {
    const remove = event.target.closest('.page-thumbnail-delete');
    if (remove) { deletePage(Number(remove.dataset.page)); return; }
    const thumb = event.target.closest('.page-thumbnail');
    if (thumb) goToPage(Number(thumb.dataset.page));
  });
  document.getElementById('page-prev-btn')?.addEventListener('click', function () { goToPage(activePage - 1); });
  document.getElementById('page-next-btn')?.addEventListener('click', function () { goToPage(activePage + 1); });
  document.getElementById('page-status')?.addEventListener('click', function () { goToPage(activePage); });
  document.getElementById('page-delete-btn')?.addEventListener('click', function () { deletePage(activePage); });
  document.getElementById('btn-page-break')?.addEventListener('click', function () {
    const range = quill.getSelection() || lastEditorRange || { index: quill.getLength() - 1, length: 0 };
    let index = Math.max(0, Math.min(range.index, quill.getLength() - 1));
    const length = Math.min(range.length, quill.getLength() - index - 1);
    if (length) quill.deleteText(index, length, 'user');

    if (index > 0 && quill.getText(index - 1, 1) !== '\n') {
      quill.insertText(index, '\n', 'user');
      index += 1;
    }

    quill.insertEmbed(index, 'pageBreak', true, 'user');
    const nextIndex = index + 1;
    if (quill.getText(nextIndex, 1) !== '\n') {
      quill.insertText(nextIndex, '\n', 'user');
    }
    const cursorIndex = Math.min(nextIndex + 1, quill.getLength() - 1);
    quill.setSelection(cursorIndex, 0, 'silent');
    lastEditorRange = { index: cursorIndex, length: 0 };
    schedulePaginationUpdate();
  });
  document.getElementById('page-area')?.addEventListener('scroll', function () {
    const canvas = document.getElementById('page-canvas');
    const pageArea = document.getElementById('page-area');
    if (!canvas || !pageArea) return;
    const metrics = pageMetrics(canvas);
    const pageCount = Number(canvas.style.getPropertyValue('--page-count')) || 1;
    const canvasRect = canvas.getBoundingClientRect();
    const scale = canvasRect.width / canvas.offsetWidth || 1;
    const viewportMiddle = (pageArea.getBoundingClientRect().top + (pageArea.clientHeight * 0.4) - canvasRect.top) / scale;
    setActivePage(Math.floor(Math.max(0, viewportMiddle) / (metrics.pageHeight + metrics.pageGap)) + 1, pageCount);
  }, { passive: true });
  schedulePaginationUpdate();

  // Expose globally so other modules can access
  window.quill = quill;
  window.PagePagination = {
    refresh: schedulePaginationUpdate,
    goToPage,
    getPageFor,
    deletePage,
    clearFlow: function () { resetPageFlow(quill.root); },
  };
})();
