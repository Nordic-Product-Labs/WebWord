/* Browser-local source list and IEEE-style in-text citation tools. */
(function () {
  'use strict';

  let references = [];
  let savedRange = null;
  const fields = ['authors', 'title', 'publication', 'year', 'doi'];

  function normalizeReferences(value) {
    if (!Array.isArray(value)) return [];
    return value.slice(0, 500).filter(item => item && typeof item.id === 'string').map(item => {
      const clean = text => typeof text === 'string' ? text.trim().slice(0, 500) : '';
      return {
        id: item.id.slice(0, 80),
        authors: clean(item.authors),
        title: clean(item.title),
        publication: clean(item.publication),
        year: clean(item.year),
        doi: clean(item.doi),
      };
    }).filter(item => item.id && item.authors && item.title);
  }

  function firstCitedOrder() {
    const ordered = [];
    const seen = new Set();
    window.quill.root.querySelectorAll('.academic-citation').forEach(node => {
      const id = node.dataset.referenceId;
      if (references.some(ref => ref.id === id) && !seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    });
    return ordered;
  }

  function citedOrder() {
    const ordered = firstCitedOrder();
    const seen = new Set(ordered);
    references.forEach(ref => {
      if (!seen.has(ref.id)) ordered.push(ref.id);
    });
    return ordered;
  }

  function relabelCitations() {
    const numbers = new Map(citedOrder().map((id, index) => [id, index + 1]));
    window.quill.root.querySelectorAll('.academic-citation').forEach(node => {
      const number = numbers.get(node.dataset.referenceId);
      node.textContent = number ? '[' + number + ']' : '[?]';
    });
  }

  function formatIEEE(reference) {
    let result = reference.authors + ', "' + reference.title + ',"';
    if (reference.publication) result += ' ' + reference.publication + ',';
    if (reference.year) result += ' ' + reference.year + '.';
    else result += '.';
    if (reference.doi) result += ' ' + reference.doi;
    return result;
  }

  function renderList() {
    const list = document.getElementById('reference-list');
    if (!list) return;
    const byId = new Map(references.map(ref => [ref.id, ref]));
    list.replaceChildren();
    citedOrder().forEach((id, index) => {
      const reference = byId.get(id);
      if (!reference) return;
      const item = document.createElement('li');
      item.value = index + 1;
      item.appendChild(document.createTextNode(formatIEEE(reference)));
      const cite = document.createElement('button');
      cite.type = 'button';
      cite.className = 'btn btn-ghost';
      cite.textContent = 'Cite';
      cite.setAttribute('aria-label', 'Insert citation for reference ' + (index + 1));
      cite.addEventListener('click', () => insertCitationFor(reference));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-ghost';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove reference ' + (index + 1));
      remove.addEventListener('click', () => removeReference(reference.id));
      item.append(cite, remove);
      list.appendChild(item);
    });
  }

  function removeReference(id) {
    const isCited = [...window.quill.root.querySelectorAll('.academic-citation')]
      .some(node => node.dataset.referenceId === id);
    if (isCited) {
      window.showToast?.('Remove citations to this source before deleting it.', 'warning');
      return;
    }
    references = references.filter(reference => reference.id !== id);
    relabelCitations();
    renderList();
    window.AutoSave?.flush?.();
  }

  function open() {
    savedRange = window.quill.getSelection() || savedRange;
    relabelCitations();
    renderList();
    document.getElementById('citations-modal')?.classList.remove('hidden');
  }

  function close() {
    document.getElementById('citations-modal')?.classList.add('hidden');
  }

  function readForm() {
    const reference = {};
    fields.forEach(key => {
      reference[key] = (document.getElementById('reference-' + key)?.value || '').trim();
    });
    if (!reference.authors || !reference.title) {
      window.showToast?.('Author(s) and title are required.', 'warning');
      return null;
    }
    if (reference.year && !/^\d{4}$/.test(reference.year)) {
      window.showToast?.('Enter the publication year as four digits.', 'warning');
      return null;
    }
    if (reference.doi) {
      const doi = /^10\.\d{4,9}\//i.test(reference.doi)
        ? 'https://doi.org/' + reference.doi
        : reference.doi;
      try {
        const parsed = new URL(doi);
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported protocol');
        reference.doi = parsed.href;
      } catch (_) {
        window.showToast?.('Enter a valid DOI or http(s) URL.', 'warning');
        return null;
      }
    }
    return reference;
  }

  function clearForm() {
    fields.forEach(key => {
      const field = document.getElementById('reference-' + key);
      if (field) field.value = '';
    });
  }

  function addReference() {
    const reference = readForm();
    if (!reference) return;
    reference.id = window.crypto?.randomUUID?.() || ('ref-' + Date.now() + '-' + Math.random().toString(36).slice(2));
    references.push(reference);
    relabelCitations();
    renderList();
    clearForm();
    window.AutoSave?.flush?.();
    window.showToast?.('Reference added', 'success');
  }

  function insertCitation() {
    const reference = readForm();
    if (!reference) return;
    let saved = references.find(item =>
      item.title.toLowerCase() === reference.title.toLowerCase()
      && item.authors.toLowerCase() === reference.authors.toLowerCase());
    if (!saved) {
      reference.id = window.crypto?.randomUUID?.() || ('ref-' + Date.now() + '-' + Math.random().toString(36).slice(2));
      references.push(reference);
      saved = reference;
    }
    insertCitationFor(saved);
  }

  function insertCitationFor(saved) {
    const range = savedRange || window.quill.getSelection() || { index: window.quill.getLength() - 1, length: 0 };
    if (range.length) window.quill.deleteText(range.index, range.length, 'user');
    window.quill.insertEmbed(range.index, 'citation', { id: saved.id, label: '[?]' }, 'user');
    window.quill.insertText(range.index + 1, ' ', 'user');
    window.quill.setSelection(range.index + 2, 0, 'silent');
    savedRange = { index: range.index + 2, length: 0 };
    relabelCitations();
    renderList();
    window.AutoSave?.flush?.();
    window.showToast?.('IEEE citation inserted', 'success');
  }

  function insertBibliography() {
    const ordered = firstCitedOrder().map(id => references.find(reference => reference.id === id)).filter(Boolean);
    if (!ordered.length) {
      window.showToast?.('Add or cite at least one source first.', 'warning');
      return;
    }
    const lines = window.quill.getLines(0, window.quill.getLength());
    let offset = 0;
    let referenceHeadingEnd = -1;
    let referenceHeadingLine = -1;
    lines.forEach((line, lineIndex) => {
      const element = line.domNode;
      if (/^H[1-6]$/.test(element.tagName) && element.textContent.trim().toLowerCase() === 'references') {
        referenceHeadingEnd = offset + line.length();
        referenceHeadingLine = lineIndex;
      }
      offset += line.length();
    });

    let index = window.quill.getLength() - 1;
    let replaceEnd = index;
    if (referenceHeadingEnd >= 0) {
      index = referenceHeadingEnd;
      replaceEnd = index;
      for (let lineIndex = referenceHeadingLine + 1; lineIndex < lines.length; lineIndex += 1) {
        const line = lines[lineIndex];
        const text = line.domNode.textContent.trim();
        if (/^H[1-6]$/.test(line.domNode.tagName) && text) break;
        if (text && !/^\[\d+\]\s/.test(text)) break;
        replaceEnd += line.length();
      }
      if (replaceEnd > index) window.quill.deleteText(index, replaceEnd - index, 'user');
    } else {
      const headingIndex = window.quill.getLength() - 1;
      const heading = '\nReferences\n';
      window.quill.insertText(headingIndex, heading, 'user');
      window.quill.formatLine(headingIndex + 1, 1, 'header', 2, 'user');
      index = headingIndex + heading.length;
    }

    const text = ordered.map((reference, position) =>
      '[' + (position + 1) + '] ' + formatIEEE(reference) + '\n'
    ).join('');
    window.quill.insertText(index, text, 'user');
    window.quill.setSelection(window.quill.getLength() - 1, 0, 'user');
    close();
    window.showToast?.('IEEE reference list inserted at the end of the document.', 'success');
  }

  document.getElementById('citations-btn')?.addEventListener('click', open);
  document.getElementById('citations-close')?.addEventListener('click', close);
  document.getElementById('reference-add')?.addEventListener('click', addReference);
  document.getElementById('reference-insert')?.addEventListener('click', insertCitation);
  document.getElementById('reference-bibliography')?.addEventListener('click', insertBibliography);
  document.getElementById('citations-modal')?.addEventListener('click', event => {
    if (event.target.id === 'citations-modal') close();
  });
  window.quill.on('selection-change', range => {
    if (range) savedRange = { index: range.index, length: range.length };
  });
  window.quill.on('text-change', relabelCitations);
  window.Citations = {
    getReferences: () => references.map(reference => ({ ...reference })),
    refresh: relabelCitations,
    setReferences(value) {
      references = normalizeReferences(value);
      relabelCitations();
      renderList();
    },
    reset() {
      references = [];
      savedRange = null;
      renderList();
    },
  };
})();
