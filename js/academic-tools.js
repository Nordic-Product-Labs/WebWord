/* Structured tables, equations, captions, footnotes, and generated thesis lists. */
(function () {
  'use strict';

  let savedRange = null;
  let selectedTableIndex = null;
  let selectedTableData = null;
  const rowsInput = document.getElementById('academic-table-rows');
  const columnsInput = document.getElementById('academic-table-columns');
  const tableCells = document.getElementById('academic-table-cells');

  function clamp(value, min, max) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.floor(number))) : min;
  }

  function rememberSelection(range) {
    if (range) savedRange = { index: range.index, length: range.length };
  }

  function openTools() {
    rememberSelection(window.quill.getSelection());
    if (!savedRange) savedRange = { index: window.quill.getLength() - 1, length: 0 };
    document.getElementById('academic-tools-modal')?.classList.remove('hidden');
  }

  function closeTools() {
    document.getElementById('academic-tools-modal')?.classList.add('hidden');
    selectedTableIndex = null;
    selectedTableData = null;
  }

  function renderTableCells(rowCount, columnCount, values) {
    if (!tableCells) return;
    const rows = clamp(rowCount, 2, 20);
    const columns = clamp(columnCount, 1, 8);
    rowsInput.value = String(rows);
    columnsInput.value = String(columns);
    tableCells.style.setProperty('--table-columns', String(columns));
    tableCells.replaceChildren();
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const label = document.createElement('label');
        label.textContent = row === 0 ? 'Column heading ' + (column + 1) : 'Cell ' + row + '.' + (column + 1);
        const input = document.createElement('input');
        input.className = 'form-input';
        input.type = 'text';
        input.maxLength = 300;
        input.dataset.row = String(row);
        input.dataset.column = String(column);
        input.value = values?.[row]?.[column] || (row === 0 ? 'Column ' + (column + 1) : '');
        label.appendChild(input);
        tableCells.appendChild(label);
      }
    }
  }

  function getTableData() {
    const rowCount = clamp(rowsInput.value, 2, 20);
    const columnCount = clamp(columnsInput.value, 1, 8);
    const rows = Array.from({ length: rowCount }, () => Array(columnCount).fill(''));
    tableCells.querySelectorAll('input').forEach(input => {
      rows[Number(input.dataset.row)][Number(input.dataset.column)] = input.value.trim().slice(0, 300);
    });
    const previous = selectedTableData;
    const tables = window.quill.root.querySelectorAll('.academic-table');
    return {
      caption: document.getElementById('academic-table-caption').value.trim().slice(0, 300),
      number: previous?.number || tables.length + 1,
      rows,
    };
  }

  function replaceOrInsertEmbed(blotName, index, value) {
    const quill = window.quill;
    quill.history.cutoff();
    if (selectedTableIndex != null && blotName === 'academicTable') {
      quill.deleteText(index, 1, 'user');
    } else {
      const range = savedRange || quill.getSelection() || { index: quill.getLength() - 1, length: 0 };
      index = Math.max(0, Math.min(range.index, quill.getLength() - 1));
      if (range.length) quill.deleteText(index, range.length, 'user');
    }
    quill.insertEmbed(index, blotName, value, 'user');
    quill.setSelection(Math.min(index + 1, quill.getLength() - 1), 0, 'silent');
    quill.history.cutoff();
    savedRange = { index: index + 1, length: 0 };
    window.PagePagination?.refresh?.();
    window.AutoSave?.flush?.();
    return index;
  }

  function insertTable() {
    const data = getTableData();
    const index = selectedTableIndex == null
      ? (savedRange || { index: window.quill.getLength() - 1 }).index
      : selectedTableIndex;
    replaceOrInsertEmbed('academicTable', index, data);
    closeTools();
    window.showToast?.('Accessible table inserted. Edit it by selecting it and reopening Scholarly tools.', 'success');
  }

  function findHeadingEnd(title) {
    const headings = window.quill.root.querySelectorAll('h1,h2,h3,h4,h5,h6');
    for (const heading of headings) {
      if (heading.textContent.trim().toLowerCase() !== title.toLowerCase()) continue;
      const blot = window.Quill.find(heading);
      if (blot) return window.quill.getIndex(blot) + blot.length();
    }
    return null;
  }

  function existingBlockIndex(selector, title) {
    const nodes = window.quill.root.querySelectorAll(selector);
    for (const node of nodes) {
      if (!title || node.dataset.listTitle === title) {
        const blot = window.Quill.find(node);
        if (blot) return window.quill.getIndex(blot);
      }
    }
    return null;
  }

  function upsertBlock(blotName, selector, data, headingTitle, listTitle) {
    const quill = window.quill;
    let index = existingBlockIndex(selector, listTitle);
    if (index == null) index = findHeadingEnd(headingTitle);
    if (index == null) index = savedRange?.index ?? quill.getLength() - 1;
    quill.history.cutoff();
    if (existingBlockIndex(selector, listTitle) != null) quill.deleteText(index, 1, 'user');
    quill.insertEmbed(index, blotName, data, 'user');
    quill.history.cutoff();
    quill.setSelection(Math.min(index + 1, quill.getLength() - 1), 0, 'silent');
    window.PagePagination?.refresh?.();
    window.AutoSave?.flush?.();
    return index;
  }

  function makeHeadingItems() {
    const items = [];
    window.quill.root.querySelectorAll('h1,h2,h3,h4').forEach(heading => {
      const title = heading.textContent.trim();
      if (!title || /^(table of contents|list of figures|list of tables|footnotes)$/i.test(title)) return;
      const blot = window.Quill.find(heading);
      if (!blot) return;
      const index = window.quill.getIndex(blot);
      items.push({
        title: title.slice(0, 300),
        index,
        page: window.PagePagination?.getPageFor(index) || 1,
      });
    });
    return items;
  }

  function generateContents() {
    const items = makeHeadingItems();
    if (!items.length) {
      window.showToast?.('Add section headings before generating contents.', 'warning');
      return;
    }
    upsertBlock('academicContents', '.academic-contents', { items }, 'Table of Contents');
    window.showToast?.('Table of contents generated. Refresh it after editing headings.', 'success');
  }

  function captionItems(type) {
    const items = [];
    window.quill.root.querySelectorAll('.academic-caption').forEach(node => {
      try {
        const data = JSON.parse(node.dataset.captionData || '{}');
        if (data.type !== type) return;
        const blot = window.Quill.find(node);
        const index = blot ? window.quill.getIndex(blot) : 0;
        items.push({
          text: type + ' ' + data.number + '. ' + data.text,
          page: window.PagePagination?.getPageFor(index) || 1,
          index,
        });
      } catch (_) {}
    });
    if (type === 'Table') {
      window.quill.root.querySelectorAll('.academic-table').forEach(node => {
        try {
          const data = JSON.parse(node.dataset.tableData || '{}');
          if (!data.caption) return;
          const blot = window.Quill.find(node);
          const index = blot ? window.quill.getIndex(blot) : 0;
          items.push({
            text: 'Table ' + (data.number || 1) + '. ' + data.caption,
            page: window.PagePagination?.getPageFor(index) || 1,
            index,
          });
        } catch (_) {}
      });
    }
    return items.sort((a, b) => a.index - b.index);
  }

  function generateList(type) {
    const title = type === 'Table' ? 'List of Tables' : 'List of Figures';
    const items = captionItems(type);
    if (!items.length) {
      window.showToast?.('Add captions before generating ' + title.toLowerCase() + '.', 'warning');
      return;
    }
    upsertBlock('academicList', '.academic-list', { title, items }, title, title);
    window.showToast?.(title + ' generated. Refresh it after editing captions.', 'success');
  }

  function generateFootnotes() {
    const notes = [];
    window.quill.root.querySelectorAll('.academic-footnote').forEach(node => {
      try {
        const data = JSON.parse(node.dataset.footnoteData || '{}');
        const blot = window.Quill.find(node);
        const index = blot ? window.quill.getIndex(blot) : 0;
        notes.push({
          text: '[' + data.number + '] ' + data.text,
          page: window.PagePagination?.getPageFor(index) || 1,
        });
      } catch (_) {}
    });
    if (!notes.length) {
      window.showToast?.('Insert a footnote before generating the notes list.', 'warning');
      return;
    }
    upsertBlock('academicList', '.academic-list', { title: 'Footnotes', items: notes }, 'Footnotes', 'Footnotes');
    window.showToast?.('Footnotes generated at the selected location.', 'success');
  }

  function insertEquation() {
    const source = document.getElementById('academic-equation-source').value.trim();
    if (!source) {
      window.showToast?.('Enter an equation first.', 'warning');
      return;
    }
    if (/^\s*<math(?:\s|>)/i.test(source)) {
      const parsed = new DOMParser().parseFromString(source, 'application/xml');
      if (parsed.querySelector('parsererror') || parsed.documentElement.localName !== 'math') {
        window.showToast?.('The MathML expression is not valid XML.', 'warning');
        return;
      }
    }
    const number = window.quill.root.querySelectorAll('.academic-equation').length + 1;
    replaceOrInsertEmbed('academicEquation', savedRange?.index ?? window.quill.getLength() - 1, { source, number });
    document.getElementById('academic-equation-source').value = '';
    window.showToast?.('Numbered equation inserted.', 'success');
  }

  function insertCaption() {
    const text = document.getElementById('academic-caption-text').value.trim();
    if (!text) {
      window.showToast?.('Enter a caption first.', 'warning');
      return;
    }
    const type = document.getElementById('academic-caption-kind').value === 'Table' ? 'Table' : 'Figure';
    const count = [...window.quill.root.querySelectorAll('.academic-caption')].filter(node => {
      try { return JSON.parse(node.dataset.captionData || '{}').type === type; } catch (_) { return false; }
    }).length;
    const number = count + 1;
    replaceOrInsertEmbed('academicCaption', savedRange?.index ?? window.quill.getLength() - 1, { type, number, text });
    document.getElementById('academic-caption-text').value = '';
    window.showToast?.(type + ' caption ' + number + ' inserted.', 'success');
  }

  function insertFootnote() {
    const text = document.getElementById('academic-footnote-text').value.trim();
    if (!text) {
      window.showToast?.('Enter footnote text first.', 'warning');
      return;
    }
    const number = window.quill.root.querySelectorAll('.academic-footnote').length + 1;
    const range = savedRange || window.quill.getSelection() || { index: window.quill.getLength() - 1, length: 0 };
    if (range.length) window.quill.deleteText(range.index, range.length, 'user');
    window.quill.insertEmbed(range.index, 'academicFootnote', {
      id: 'note-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      number,
      text,
    }, 'user');
    window.quill.setSelection(range.index + 1, 0, 'silent');
    savedRange = { index: range.index + 1, length: 0 };
    document.getElementById('academic-footnote-text').value = '';
    window.AutoSave?.flush?.();
    window.showToast?.('Footnote ' + number + ' inserted.', 'success');
  }

  function openTableForEditing(node) {
    const blot = window.Quill.find(node);
    if (!blot) return;
    selectedTableIndex = window.quill.getIndex(blot);
    const data = JSON.parse(node.dataset.tableData || '{}');
    selectedTableData = data;
    const rows = data.rows || [['Column 1', 'Column 2'], ['', '']];
    document.getElementById('academic-table-caption').value = data.caption || '';
    renderTableCells(rows.length, Math.max(1, ...rows.map(row => row.length)), rows);
    openTools();
  }

  document.getElementById('btn-academic-tools')?.addEventListener('click', () => {
    selectedTableIndex = null;
    selectedTableData = null;
    const range = window.quill.getSelection() || savedRange;
    if (range) savedRange = { index: range.index, length: range.length };
    document.getElementById('academic-table-caption').value = '';
    renderTableCells(rowsInput.value, columnsInput.value);
    openTools();
  });
  document.getElementById('academic-tools-close')?.addEventListener('click', closeTools);
  document.getElementById('academic-tools-done')?.addEventListener('click', closeTools);
  document.getElementById('academic-tools-modal')?.addEventListener('click', event => {
    if (event.target.id === 'academic-tools-modal') closeTools();
  });
  document.getElementById('academic-table-insert')?.addEventListener('click', insertTable);
  document.getElementById('academic-equation-insert')?.addEventListener('click', insertEquation);
  document.getElementById('academic-caption-insert')?.addEventListener('click', insertCaption);
  document.getElementById('academic-footnote-insert')?.addEventListener('click', insertFootnote);
  document.getElementById('academic-toc-generate')?.addEventListener('click', generateContents);
  document.getElementById('academic-figures-generate')?.addEventListener('click', () => generateList('Figure'));
  document.getElementById('academic-tables-generate')?.addEventListener('click', () => generateList('Table'));
  document.getElementById('academic-footnotes-generate')?.addEventListener('click', generateFootnotes);
  [rowsInput, columnsInput].forEach(input => input?.addEventListener('change', () => {
    const values = Array.from(tableCells.querySelectorAll('input')).map(cell => ({
      row: Number(cell.dataset.row),
      column: Number(cell.dataset.column),
      value: cell.value,
    }));
    const currentRows = values.reduce((all, cell) => {
      all[cell.row] ||= [];
      all[cell.row][cell.column] = cell.value;
      return all;
    }, []);
    renderTableCells(rowsInput.value, columnsInput.value, currentRows);
  }));
  window.quill.root.addEventListener('click', event => {
    const table = event.target.closest('.academic-table');
    if (table) {
      openTableForEditing(table);
      return;
    }
    const link = event.target.closest('.academic-contents a[data-editor-index]');
    if (link) {
      event.preventDefault();
      const index = Number(link.dataset.editorIndex);
      window.quill.setSelection(index, 0, 'user');
      window.PagePagination?.goToPage?.(Number(link.textContent.split('·').pop()) || 1);
      closeTools();
    }
  });
  window.quill.on('selection-change', rememberSelection);
  window.quill.on('text-change', () => {
    let number = 0;
    window.quill.root.querySelectorAll('.academic-footnote').forEach(node => {
      number += 1;
      try {
        const data = JSON.parse(node.dataset.footnoteData || '{}');
        data.number = number;
        node.dataset.footnoteData = JSON.stringify(data);
        node.textContent = String(number);
        node.setAttribute('aria-label', 'Footnote ' + number + ': ' + data.text);
      } catch (_) {}
    });
    let equationNumber = 0;
    window.quill.root.querySelectorAll('.academic-equation').forEach(node => {
      try {
        const data = JSON.parse(node.dataset.equationData || '{}');
        data.number = ++equationNumber;
        node.dataset.equationData = JSON.stringify(data);
        const label = node.querySelector('figcaption');
        if (label) label.textContent = '(' + data.number + ')';
      } catch (_) {}
    });
    let captionNumber = 0;
    window.quill.root.querySelectorAll('.academic-caption').forEach(node => {
      try {
        const data = JSON.parse(node.dataset.captionData || '{}');
        if (data.type !== 'Figure') return;
        data.number = ++captionNumber;
        node.dataset.captionData = JSON.stringify(data);
        node.textContent = 'Figure ' + data.number + '. ' + data.text;
      } catch (_) {}
    });
    let tableNumber = 0;
    window.quill.root.querySelectorAll('.academic-table').forEach(node => {
      try {
        const data = JSON.parse(node.dataset.tableData || '{}');
        if (!data.caption) return;
        data.number = ++tableNumber;
        node.dataset.tableData = JSON.stringify(data);
        const caption = node.querySelector('figcaption');
        if (caption) caption.textContent = 'Table ' + data.number + '. ' + data.caption;
      } catch (_) {}
    });
  });
  renderTableCells(3, 3);
})();
