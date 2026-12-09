/* Page setup shared by the editor, browser-local draft, and exports. */
(function () {
  'use strict';

  const DEFAULTS = Object.freeze({
    paper: 'a4',
    marginTop: 25.4,
    marginRight: 25.4,
    marginBottom: 25.4,
    marginLeft: 25.4,
    lineSpacing: 1.5,
    header: '',
    footer: '',
    pageNumbers: true,
  });
  const PAPER = {
    a4: { width: 210, height: 297 },
    letter: { width: 215.9, height: 279.4 },
  };
  let settings = { ...DEFAULTS };

  function normalize(value) {
    const input = value && typeof value === 'object' ? value : {};
    const paper = input.paper === 'letter' ? 'letter' : 'a4';
    const margin = key => {
      const number = Number(input[key]);
      return Number.isFinite(number) ? Math.min(50, Math.max(10, number)) : DEFAULTS[key];
    };
    const lineSpacing = Number(input.lineSpacing);
    return {
      paper,
      marginTop: margin('marginTop'),
      marginRight: margin('marginRight'),
      marginBottom: margin('marginBottom'),
      marginLeft: margin('marginLeft'),
      lineSpacing: [1, 1.5, 2].includes(lineSpacing) ? lineSpacing : DEFAULTS.lineSpacing,
      header: typeof input.header === 'string' ? input.header.slice(0, 120) : '',
      footer: typeof input.footer === 'string' ? input.footer.slice(0, 120) : '',
      pageNumbers: input.pageNumbers !== false,
    };
  }

  function toPixels(mm) {
    return Math.round(mm * 96 / 25.4);
  }

  function apply() {
    const canvas = document.getElementById('page-canvas');
    const editor = document.querySelector('.ql-editor');
    if (!canvas) return;

    const paper = PAPER[settings.paper];
    canvas.style.setProperty('--document-page-width', toPixels(paper.width) + 'px');
    canvas.style.setProperty('--document-page-height', toPixels(paper.height) + 'px');
    canvas.style.setProperty('--page-width', toPixels(paper.width) + 'px');
    canvas.style.setProperty('--page-height', toPixels(paper.height) + 'px');
    canvas.dataset.pageSetup = 'true';
    ['top', 'right', 'bottom', 'left'].forEach(side => {
      canvas.style.setProperty('--document-margin-' + side, toPixels(settings['margin' + side[0].toUpperCase() + side.slice(1)]) + 'px');
    });
    if (editor) editor.style.lineHeight = String(settings.lineSpacing);
    renderRunningMatter();
    applyPrintSettings();
    window.PagePagination?.refresh?.();
  }

  function applyPrintSettings() {
    let style = document.getElementById('document-print-settings');
    if (!style) {
      style = document.createElement('style');
      style.id = 'document-print-settings';
      document.head.appendChild(style);
    }
    const paper = settings.paper === 'letter' ? 'letter' : 'A4';
    style.textContent =
      '@page{size:' + paper + ' portrait;margin:' +
      settings.marginTop + 'mm ' + settings.marginRight + 'mm ' +
      settings.marginBottom + 'mm ' + settings.marginLeft + 'mm}' +
      '@media print{.ql-editor{line-height:' + settings.lineSpacing + ' !important}}';

    document.getElementById('document-print-header')?.remove();
    document.getElementById('document-print-footer')?.remove();
    if (settings.header) {
      const header = document.createElement('div');
      header.id = 'document-print-header';
      header.className = 'document-print-running-matter document-print-header';
      header.textContent = settings.header;
      header.style.left = settings.marginLeft + 'mm';
      header.style.right = settings.marginRight + 'mm';
      document.body.appendChild(header);
    }
    if (settings.footer || settings.pageNumbers) {
      const footer = document.createElement('div');
      footer.id = 'document-print-footer';
      footer.className = 'document-print-running-matter document-print-footer';
      footer.style.left = settings.marginLeft + 'mm';
      footer.style.right = settings.marginRight + 'mm';
      if (settings.footer) {
        const text = document.createElement('span');
        text.textContent = settings.footer;
        footer.appendChild(text);
      }
      if (settings.pageNumbers) {
        const page = document.createElement('span');
        page.className = 'document-print-page-number';
        footer.appendChild(page);
      }
      document.body.appendChild(footer);
    }
  }

  function renderRunningMatter() {
    const runningMatter = document.getElementById('page-running-matter');
    if (!runningMatter) return;
    runningMatter.replaceChildren();
    const canvas = document.getElementById('page-canvas');
    const pageCount = Number(canvas?.style.getPropertyValue('--page-count')) || 1;
    const styles = getComputedStyle(canvas);
    const height = parseFloat(styles.getPropertyValue('--page-height')) || toPixels(PAPER[settings.paper].height);
    const pitch = height + (parseFloat(styles.getPropertyValue('--page-gap')) || 28);
    const marginLeft = parseFloat(styles.paddingLeft) || toPixels(settings.marginLeft);
    const marginRight = parseFloat(styles.paddingRight) || toPixels(settings.marginRight);
    const marginTop = parseFloat(styles.paddingTop) || toPixels(settings.marginTop);
    const marginBottom = parseFloat(styles.paddingBottom) || toPixels(settings.marginBottom);

    for (let page = 1; page <= pageCount; page += 1) {
      const top = (page - 1) * pitch;
      if (settings.header) {
        const header = document.createElement('span');
        header.className = 'running-matter running-header';
        header.textContent = settings.header;
        header.style.top = (top + Math.max(8, marginTop * 0.35)) + 'px';
        header.style.left = marginLeft + 'px';
        header.style.right = marginRight + 'px';
        runningMatter.appendChild(header);
      }
      if (settings.footer || settings.pageNumbers) {
        const footer = document.createElement('span');
        footer.className = 'running-matter running-footer';
        footer.style.top = (top + height - Math.max(10, marginBottom * 0.55)) + 'px';
        footer.style.left = marginLeft + 'px';
        footer.style.right = marginRight + 'px';
        if (settings.footer) {
          const label = document.createElement('span');
          label.textContent = settings.footer;
          footer.appendChild(label);
        }
        if (settings.pageNumbers) {
          const number = document.createElement('span');
          number.textContent = String(page);
          footer.appendChild(number);
        }
        runningMatter.appendChild(footer);
      }
    }
  }

  function updateForm() {
    Object.entries(settings).forEach(([key, value]) => {
      const field = document.getElementById('page-' + key.replace(/[A-Z]/g, m => '-' + m.toLowerCase()));
      if (field) {
        if (field.type === 'checkbox') field.checked = value;
        else field.value = String(value);
      }
    });
  }

  function open() {
    updateForm();
    document.getElementById('page-setup-modal')?.classList.remove('hidden');
  }

  function close() {
    document.getElementById('page-setup-modal')?.classList.add('hidden');
  }

  function saveFromForm() {
    const data = {};
    Object.keys(DEFAULTS).forEach(key => {
      const field = document.getElementById('page-' + key.replace(/[A-Z]/g, m => '-' + m.toLowerCase()));
      if (field) data[key] = field.type === 'checkbox' ? field.checked : field.value;
    });
    settings = normalize(data);
    apply();
    window.AutoSave?.flush?.();
    close();
    window.showToast?.('Page setup updated', 'success');
  }

  function set(value) {
    settings = normalize(value);
    apply();
    updateForm();
  }

  function reset() {
    set(DEFAULTS);
  }

  document.getElementById('page-setup-btn')?.addEventListener('click', open);
  document.getElementById('page-setup-close')?.addEventListener('click', close);
  document.getElementById('page-setup-cancel')?.addEventListener('click', close);
  document.getElementById('page-setup-save')?.addEventListener('click', saveFromForm);
  document.getElementById('page-setup-modal')?.addEventListener('click', event => {
    if (event.target.id === 'page-setup-modal') close();
  });
  window.addEventListener('resize', apply);
  window.DocumentSettings = {
    get: () => ({ ...settings }),
    set,
    reset,
    apply,
    refreshRunningMatter: renderRunningMatter,
  };
  apply();
})();
