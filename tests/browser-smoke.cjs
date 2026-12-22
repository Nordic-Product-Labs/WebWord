// Run with Node 22+ and Microsoft Edge installed. No npm dependencies required.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const artifacts = path.join(root, 'test-results');
fs.mkdirSync(artifacts, { recursive: true });
const profile = fs.mkdtempSync(path.join(artifacts, 'edge-'));
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + decodeURIComponent(req.url.split('?')[0] === '/' ? '/index.html' : req.url.split('?')[0]));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
  res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
let edge, ws;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  edge = spawn(process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; break; } catch {}
    await sleep(100);
  }
  assert.ok(port, 'Edge debugger started');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.id) {
      const task = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) task.reject(new Error(data.error.message)); else task.resolve(data.result);
    }
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.text);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function run(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  // Smoke tests never transmit writing samples or download optional AI models.
  await send('Network.setBlockedURLs', { urls: ['https://*', 'http://api.*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { if (await run('!!window.Usability && !!window.quill && !!document.querySelector(".ql-editor[role]")')) break; await sleep(100); }
  assert.equal(await run('document.querySelector(".ql-editor").getAttribute("aria-label")'), 'Document content');
  await run(`window.quill.setContents({ops:[{insert:'alpha ',attributes:{background:'#00ff00'}},{insert:'alpha beta\\n'}]}, 'user'); document.getElementById('doc-title').value='Smoke draft'; document.getElementById('doc-title').dispatchEvent(new Event('input'));`);
  assert.equal(await run('AutoSave.isDirty()'), true);
  await sleep(1200);
  assert.equal(await run('JSON.parse(localStorage.docpdf_draft).title'), 'Smoke draft');
  await run(`document.getElementById('page-setup-btn').click(); document.getElementById('page-paper').value='letter'; document.getElementById('page-margin-top').value='30'; document.getElementById('page-line-spacing').value='2'; document.getElementById('page-header').value='Lab manuscript'; document.getElementById('page-setup-save').click()`);
  assert.equal(await run('JSON.parse(localStorage.docpdf_draft).pageSettings.paper'), 'letter');
  assert.equal(await run('DocumentSettings.get().marginTop'), 30);
  assert.equal(await run('document.querySelector(".running-header").textContent'), 'Lab manuscript');
  assert.equal(await run('document.getElementById("document-print-header").textContent'), 'Lab manuscript', 'Native print fallback uses the running header');
  assert.equal(await run('document.getElementById("document-print-settings").textContent.includes("@page{size:letter")'), true, 'Native print fallback uses the selected paper size');
  await send('Page.reload');
  await sleep(700);
  assert.equal(await run('DocumentSettings.get().paper'), 'letter', 'Paper setup restores with the draft');
  assert.equal(await run('DocumentSettings.get().lineSpacing'), 2, 'Line spacing restores with the draft');
  assert.equal(await run('document.querySelector(".running-header").textContent'), 'Lab manuscript');
  await run(`window.beforeFind = JSON.stringify(quill.getContents()); FindReplace.open(); document.getElementById('find-input').value='alpha'; document.getElementById('find-input').dispatchEvent(new Event('input'));`);
  assert.equal(await run('document.getElementById("match-counter").textContent'), '1 / 2');
  assert.equal(await run('JSON.stringify(quill.getContents()) === window.beforeFind'), true);
  await run(`document.getElementById('replace-input').value='longer'; document.getElementById('replace-all-btn').click();`);
  assert.equal(await run('quill.getText()'), 'longer longer beta\n');
  await run('quill.history.undo()');
  assert.equal(await run('JSON.stringify(quill.getContents()) === window.beforeFind'), true);
  await run('FindReplace.close(); AutoSave.flush()');
  await send('Page.reload');
  await sleep(700);
  assert.equal(await run('quill.getText()'), 'alpha alpha beta\n');
  assert.equal(await run('document.getElementById("doc-title").value'), 'Smoke draft');
  await run(`window.originalSetItem=Storage.prototype.setItem; Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError')}; quill.insertText(0,'x','user'); AutoSave.save();`);
  assert.equal(await run('AutoSave.isDirty()'), true);
  assert.equal(await run('document.getElementById("indicator-text").textContent'), 'Not saved — export a copy');
  await run('Storage.prototype.setItem=window.originalSetItem; AutoSave.flush()');
  await run(`quill.setContents({ops:[{insert:{image:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'}},{insert:'\\n'}]},'user'); AutoSave.flush()`);
  await send('Page.reload');
  await sleep(600);
  assert.equal(await run('quill.getContents().ops[0].insert.image.src.startsWith("data:")'), true);
  await run(`quill.insertText(1,'alpha','user'); FindReplace.open(); document.getElementById('find-input').value='alpha'; document.getElementById('find-input').dispatchEvent(new Event('input')); document.getElementById('replace-input').value='beta'; document.getElementById('replace-one-btn').click(); FindReplace.close();`);
  assert.equal(await run('quill.getText()'), 'beta\n');
  assert.equal(await run('typeof quill.getContents().ops[0].insert'), 'object');
  await run(`document.getElementById('new-doc-btn').click()`);
  await sleep(50);
  assert.equal(await run('document.activeElement.id'), 'modal-cancel');
  await run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  assert.equal(await run('document.getElementById("new-doc-modal").classList.contains("hidden")'), true);
  await run(`document.getElementById('help-btn').click()`);
  assert.equal(await run('document.getElementById("help-dialog").open'), true);
  await run(`document.getElementById('help-dialog').close()`);
  await run(`window.confirm=()=>true; document.getElementById('templates-btn').click(); document.querySelector('[data-template-id="research-paper"]').click()`);
  assert.equal(await run(`quill.getText().includes('Abstract') && quill.getText().includes('Methods')`), true, 'Research paper template contains core manuscript sections');
  assert.equal(await run(`!!document.querySelector('.ql-editor h2')`), true, 'Research-paper section headings retain their heading format');
  await run(`document.getElementById('citations-btn').click(); document.getElementById('reference-authors').value='A. Author'; document.getElementById('reference-title').value='A Study'; document.getElementById('reference-publication').value='Journal of Tests'; document.getElementById('reference-year').value='2026'; document.getElementById('reference-add').click(); document.querySelector('#reference-list button[aria-label^="Insert citation"]').click()`);
  assert.equal(await run('document.querySelector(".academic-citation").textContent'), '[1]', 'IEEE citation is numbered at first appearance');
  await run(`document.getElementById('reference-authors').value='B. Author'; document.getElementById('reference-title').value='Uncited Study'; document.getElementById('reference-publication').value='Journal of Tests'; document.getElementById('reference-year').value='2025'; document.getElementById('reference-add').click()`);
  await run(`document.getElementById('reference-bibliography').click()`);
  assert.equal(await run(`quill.getText().includes('[1] A. Author, "A Study," Journal of Tests, 2026.')`), true, 'IEEE reference list is generated');
  assert.equal(await run(`!quill.getText().includes('Uncited Study')`), true, 'IEEE reference list excludes sources that are not cited');
  assert.equal(await run('JSON.parse(localStorage.docpdf_draft).references.length'), 2, 'Cited and uncited sources are saved with the document');
  await run(`document.getElementById('btn-academic-tools').click(); document.getElementById('academic-table-caption').value='Sample measurements'; document.querySelectorAll('#academic-table-cells input')[0].value='Measure'; document.querySelectorAll('#academic-table-cells input')[1].value='Mean'; document.querySelectorAll('#academic-table-cells input')[2].value='SD'; document.querySelectorAll('#academic-table-cells input')[3].value='A'; document.querySelectorAll('#academic-table-cells input')[4].value='1.2'; document.querySelectorAll('#academic-table-cells input')[5].value='0.3'; document.getElementById('academic-table-insert').click()`);
  assert.equal(await run('document.querySelectorAll(".academic-table tbody tr").length'), 2, 'Structured table rows render');
  await run(`document.querySelector('.academic-table').click(); document.querySelectorAll('#academic-table-cells input')[1].value='Mean value'; document.getElementById('academic-table-insert').click()`);
  assert.equal(await run('document.querySelector(".academic-table thead th:nth-child(2)").textContent'), 'Mean value', 'Structured table can be edited after insertion');
  await run(`document.getElementById('btn-academic-tools').click(); document.getElementById('academic-caption-text').value='Study workflow'; document.getElementById('academic-caption-insert').click()`);
  assert.equal(await run('document.querySelector(".academic-caption").textContent'), 'Figure 1. Study workflow');
  await run(`document.getElementById('btn-academic-tools').click(); document.getElementById('academic-equation-source').value='<math><mrow><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow></math>'; document.getElementById('academic-equation-insert').click()`);
  assert.equal(await run('!!document.querySelector(".academic-equation math")'), true, 'Safe MathML renders as a numbered equation');
  await run(`document.getElementById('btn-academic-tools').click(); document.getElementById('academic-footnote-text').value='A methodological note.'; document.getElementById('academic-footnote-insert').click(); document.getElementById('academic-footnotes-generate').click()`);
  assert.equal(await run('document.querySelector(".academic-footnote").textContent'), '1');
  assert.equal(await run(`document.querySelector('.academic-list[data-list-title="Footnotes"] li').textContent.includes('methodological note')`), true, 'Footnote list is generated');
  await run(`document.getElementById('academic-figures-generate').click(); document.getElementById('academic-tables-generate').click(); document.getElementById('academic-toc-generate').click();`);
  assert.equal(await run('!!document.querySelector(".academic-contents a[data-editor-index]")'), true, 'Contents links are generated from headings');
  assert.equal(await run(`!!document.querySelector('.academic-list[data-list-title="List of Figures"]')`), true);
  assert.equal(await run(`!!document.querySelector('.academic-list[data-list-title="List of Tables"]')`), true);
  await run(`document.getElementById('academic-tools-done').click()`);
  await run(`document.getElementById('templates-btn').click(); document.querySelector('[data-template-id="thesis"]').click()`);
  assert.equal(await run(`!quill.getText().includes('Prepare and verify the contents list') && !quill.getText().includes('Add figure and table lists')`), true, 'Thesis template no longer contains list placeholders');
  assert.equal(await run('quill.getContents().ops.filter(op => op.insert && op.insert.pageBreak).length'), 2, 'Thesis template includes explicit front-matter and chapter page breaks');
  await run(`document.getElementById('btn-academic-tools').click(); document.getElementById('academic-toc-generate').click()`);
  assert.equal(await run('!!document.querySelector(".academic-contents a[data-editor-index]")'), true, 'Thesis contents generate beneath the contents heading');
  await run(`document.getElementById('academic-tools-done').click()`);
  await run(`quill.setText('BeforeAfter\\n','user'); quill.setSelection(6,0); document.getElementById('btn-page-break').click(); quill.insertText(quill.getSelection().index,'Next page: ','user')`);
  await sleep(100);
  assert.equal(await run('quill.getContents().ops.some(op => op.insert && op.insert.pageBreak)'), true, 'Manual page break is represented in the document');
  assert.equal(await run(`quill.getText().includes('Before') && quill.getText().includes('Next page: After')`), true, 'Inserting a page break preserves text on both sides');
  assert.equal(await run(`(() => { const br = quill.root.querySelector('.doc-page-break'); return !!br && br.previousElementSibling.textContent.includes('Before') && br.nextElementSibling.textContent.includes('Next page: After'); })()`), true, 'Page-break text before and after the break occupies separate blocks');
  assert.ok(await run(`window.PagePagination.getPageFor(quill.getText().indexOf('After')) >= 2`), 'Manual page break moves following content to a new page');
  assert.equal(await run('JSON.parse(localStorage.docpdf_draft).references.length'), 0, 'Replacing a document clears its source list');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: artifacts });
  await run(`quill.setText('Export smoke test\\n','user'); document.getElementById('export-txt-item').click(); document.getElementById('export-html-item').click();`);
  await run('ExportPDF.export()');
  await sleep(500);
  assert.equal(await run('document.getElementById("page-canvas").style.getPropertyValue("--page-count")'), '1', 'Short document stays on one page after export');
  const downloads = fs.readdirSync(artifacts);
  for (const ext of ['.txt', '.html', '.pdf']) assert.ok(downloads.some(name => name.endsWith(ext)), `${ext} download`);
  await run(`window.printOpened=false; window.open = function(url){window.printOpened=url.startsWith('blob:'); return {};}; ExportPDF.print()`);
  assert.equal(await run('window.printOpened'), true);
  await send('Page.captureScreenshot').then(result => fs.writeFileSync(path.join(artifacts, 'desktop.png'), Buffer.from(result.data, 'base64')));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await run('StatsPanel.open()');
  assert.equal(await run('getComputedStyle(document.getElementById("stats-panel")).display'), 'flex');
  await run('StatsPanel.close()');
  await sleep(150);
  assert.equal(await run('document.getElementById("page-canvas").style.getPropertyValue("--page-count")'), '1', 'Resize does not create blank pages');
  assert.equal(await run(`['help-btn','new-doc-btn','export-pdf-btn','theme-toggle'].every(id => {const r=document.getElementById(id).getBoundingClientRect(); return r.left>=0 && r.right<=innerWidth;})`), true);
  await send('Page.captureScreenshot').then(result => fs.writeFileSync(path.join(artifacts, 'mobile.png'), Buffer.from(result.data, 'base64')));
  await run(`quill.setText(('A paragraph for pagination.\\n').repeat(80), 'user')`);
  await sleep(150);
  assert.ok(await run('Number(document.getElementById("page-canvas").style.getPropertyValue("--page-count")) > 1'));
  assert.equal(await run(`(() => { const canvas=document.getElementById('page-canvas'); const root=quill.root; const styles=getComputedStyle(canvas); const pageHeight=parseFloat(styles.getPropertyValue('--page-height')); const gap=parseFloat(styles.getPropertyValue('--page-gap')); const contentHeight=pageHeight-parseFloat(styles.paddingTop)-parseFloat(styles.paddingBottom); const pitch=pageHeight+gap; return [...root.querySelectorAll('p')].every(block => { const padding=parseFloat(block.style.paddingTop)||0; const top=block.offsetTop+padding; const blockHeight=block.offsetHeight-padding; return (top%pitch)+blockHeight<=contentHeight+1; }); })()`), true, 'Paragraphs start on a page where they fit within printable space');
  await run(`quill.setText('A long pasted paragraph '.repeat(180), 'user')`);
  await sleep(150);
  assert.ok(await run('Number(document.getElementById("page-canvas").style.getPropertyValue("--page-count")) > 1'), 'Long paragraph paginates');
  assert.equal(await run('quill.root.firstElementChild.style.paddingTop'), '', 'Long paragraph flows without page spacer');
  await run(`quill.setText('Start' + '\\n'.repeat(90), 'user'); quill.setSelection(quill.getLength() - 1, 0, 'silent')`);
  await sleep(150);
  assert.ok(await run(`(()=>{const canvas=document.getElementById('page-canvas');const s=getComputedStyle(canvas);const h=parseFloat(s.getPropertyValue('--page-height'));const gap=parseFloat(s.getPropertyValue('--page-gap'));const b=quill.getBounds(quill.getSelection().index);return (b.top % (h + gap)) <= h;})()`), 'Caret skips page gutter');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(150);
  for (const zoom of ['1', '1.25']) {
    await run(`document.getElementById('zoom-select').value='${zoom}'; document.getElementById('zoom-select').dispatchEvent(new Event('change'))`);
    const point = await run(`(()=>{const r=document.querySelector('.page-thumbnail[data-page="2"]').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+20};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    await sleep(900);
    assert.ok(await run('document.getElementById("page-area").scrollTop > 500'), 'Thumbnail actually scrolls document');
    assert.equal(await run('document.getElementById("page-status").textContent.startsWith("Page 2 of")'), true);
    assert.ok(await run(`(()=>{const marker=document.querySelectorAll('.page-marker')[1].getBoundingClientRect();const area=document.getElementById('page-area').getBoundingClientRect();return marker.top>=area.top && marker.top<area.top+80;})()`), 'Page 2 is visible below toolbar at selected zoom');
    await run(`document.querySelector('.page-thumbnail[data-page="1"]').click()`);
    await sleep(900);
    assert.ok(await run('document.getElementById("page-area").scrollTop < 100'), 'Can return to page 1');
  }
  await run(`document.getElementById('zoom-select').value='1'; document.getElementById('zoom-select').dispatchEvent(new Event('change')); document.getElementById('page-next-btn').click()`);
  await sleep(900);
  assert.equal(await run('document.getElementById("page-status").textContent.startsWith("Page 2 of")'), true, 'Footer next page scrolls');
  await run(`window.beforeDelete=quill.getText(); window.confirm=()=>false; document.querySelector('.page-thumbnail-delete[data-page="2"]').click()`);
  assert.equal(await run('quill.getText() === window.beforeDelete'), true, 'Cancel preserves page');
  await run(`window.confirm=()=>true; document.querySelector('.page-thumbnail-delete[data-page="2"]').click()`);
  assert.equal(await run('quill.getText().length < window.beforeDelete.length'), true, 'Sidebar delete removes page content');
  await run('quill.history.undo()');
  assert.equal(await run('quill.getText() === window.beforeDelete'), true, 'Page deletion is one undo step');
  await run(`window.neuralCalls=0; window.LLMDetector={isSupported:()=>true,isReady:()=>true,analyze:async()=>{window.neuralCalls++;return {neuralScore:99,perplexity:10,logRank:1,tokens:100}}}; quill.setText('asdf qwer zxcv. '.repeat(50),'user'); StatsPanel.open()`);
  await sleep(900);
  assert.equal(await run('document.getElementById("ai-score-value").textContent'), '—');
  assert.equal(await run('window.neuralCalls'), 0, 'Random text cannot reach neural scorer');
  await run(`window.LLMDetector.analyze=()=>new Promise(resolve=>{window.finishNeural=resolve}); quill.setText(('I walked to the shop this morning because we had run out of bread and milk at home. ').repeat(5),'user'); StatsPanel.open()`);
  await sleep(650);
  assert.equal(await run('typeof window.finishNeural'), 'function');
  await run(`quill.setText('asdaf','user'); window.finishNeural({neuralScore:99,perplexity:10,logRank:1,tokens:100})`);
  await sleep(900);
  assert.equal(await run('document.getElementById("ai-score-value").textContent'), '—', 'Late neural result cannot overwrite current text');
  await run('StatsPanel.close()');
  await run(`quill.setText('Short again\\n','user')`);
  await sleep(150);
  assert.equal(await run('document.getElementById("page-canvas").style.getPropertyValue("--page-count")'), '1', 'Deleting content removes automatic pages');
  await run(`document.getElementById('new-doc-btn').click(); document.getElementById('modal-confirm').click()`);
  await send('Page.reload');
  await sleep(600);
  assert.equal(await run('quill.getText()'), '\n', 'New document does not resurrect the old draft');
  await run(`localStorage.removeItem('docpdf_draft'); localStorage.setItem('docpdf_content', JSON.stringify({ops:[{insert:'Legacy draft\\n'}]})); localStorage.setItem('docpdf_title', 'Legacy title')`);
  await send('Page.reload');
  await sleep(600);
  assert.equal(await run('quill.getText()'), 'Legacy draft\n');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window, 'localStorage', {get(){throw new DOMException('Blocked','SecurityError')}})` });
  await send('Page.reload');
  await sleep(600);
  assert.equal(await run('document.querySelector(".ql-editor").getAttribute("aria-label")'), 'Document content', 'Editor boots when browser storage is blocked');
  assert.deepEqual(errors, [], 'No uncaught browser exceptions');
  console.log('PASS: editing, save/restore, storage failure, image drafts, search formatting, replacement/undo, dialogs, TXT/HTML/PDF downloads, print entry, mobile controls and analysis.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  ws?.close(); edge?.kill(); server.close();
});
