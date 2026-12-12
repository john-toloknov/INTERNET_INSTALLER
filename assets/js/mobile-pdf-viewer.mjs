// INTERNET INSTALLER · PDF-MOBILE-2026-12-12.4 · mobile preview only. Original PDF bytes are never rewritten.
const libraryRoot = new URL('../vendor/pdfjs/6.5.438/', import.meta.url);
let libraryPromise;

function loadLibrary() {
  if (!libraryPromise) {
    libraryPromise = import(new URL('legacy/build/pdf.min.mjs', libraryRoot).href).then(pdfjs => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('legacy/build/pdf.worker.min.mjs', libraryRoot).href;
      return pdfjs;
    }).catch(error => { libraryPromise = null; throw error; });
  }
  return libraryPromise;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createMobilePdfPreview(host, data, { isActive = () => true } = {}) {
  const root = element('section', 'ii-pdf-mobile');
  root.setAttribute('aria-label', 'Предпросмотр PDF');
  const navigation = element('div', 'ii-pdf-navigation');
  const previous = element('button', 'btn action-btn', '‹');
  const counter = element('span', 'ii-pdf-counter', 'Загрузка…');
  const next = element('button', 'btn action-btn', '›');
  const zoomTools = element('div', 'ii-pdf-zoom');
  const minus = element('button', 'btn action-btn', '−');
  const fit = element('button', 'btn action-btn ii-pdf-fit', '100% · По ширине');
  const plus = element('button', 'btn action-btn', '+');
  const stage = element('div', 'ii-pdf-stage');
  const sheet = element('div', 'ii-pdf-sheet');
  const canvas = element('canvas', 'ii-pdf-canvas');
  const status = element('p', 'ii-pdf-status', '⏳ Открываем PDF…');
  counter.setAttribute('aria-live', 'polite');
  status.setAttribute('role', 'status');
  stage.tabIndex = 0;
  stage.setAttribute('aria-label', 'Страница PDF. Увеличенную страницу можно прокручивать.');
  canvas.setAttribute('role', 'img');
  canvas.hidden = true;
  const buttons = [previous, next, minus, fit, plus];
  buttons.forEach(button => { button.type = 'button'; button.disabled = true; });
  for (const [button, label] of [[previous, 'Предыдущая страница'], [next, 'Следующая страница'], [minus, 'Уменьшить'], [plus, 'Увеличить'], [fit, 'По ширине страницы']]) {
    button.setAttribute('aria-label', label);
    button.title = label;
  }
  navigation.append(previous, counter, next);
  zoomTools.append(minus, fit, plus);
  sheet.append(canvas);
  stage.append(sheet);
  root.append(navigation, zoomTools, stage, status);
  host.replaceChildren(root);

  let destroyed = false, documentProxy = null, loadingTask = null, renderTask = null;
  let pageNumber = 1, zoom = 1, revision = 0, baseSize = null, pinch = null;
  let renderTimer = 0, resizeTimer = 0, observedWidth = stage.clientWidth;
  const listeners = [];
  const active = () => !destroyed && host.isConnected && isActive();
  function on(node, type, handler, options) {
    node.addEventListener(type, handler, options);
    listeners.push(() => node.removeEventListener(type, handler, options));
  }
  function controls() {
    const available = !!documentProxy && active();
    previous.disabled = !available || pageNumber <= 1;
    next.disabled = !available || pageNumber >= (documentProxy?.numPages || 0);
    minus.disabled = !available || zoom <= 1;
    plus.disabled = !available || zoom >= 3;
    fit.disabled = !available;
    fit.textContent = Math.round(zoom * 100) + '% · По ширине';
    if (documentProxy) counter.textContent = pageNumber + ' / ' + documentProxy.numPages;
  }
  function failure() {
    if (!active()) return;
    canvas.hidden = true;
    root.classList.add('ii-pdf-failed');
    status.textContent = 'Предпросмотр недоступен. Используйте «Открыть отдельно» или «Скачать PDF» ниже.';
    status.hidden = false;
    stage.setAttribute('aria-busy', 'false');
  }
  function sizeCanvas() {
    if (!baseSize) return;
    canvas.style.width = Math.round(baseSize.width * zoom) + 'px';
    canvas.style.height = Math.round(baseSize.height * zoom) + 'px';
  }
  async function render() {
    if (!active() || !documentProxy) return;
    clearTimeout(renderTimer);
    const current = ++revision, number = pageNumber;
    const previousTask = renderTask;
    if (previousTask) previousTask.cancel();
    stage.setAttribute('aria-busy', 'true');
    status.hidden = false;
    status.textContent = '⏳ Загружаем страницу ' + number + '…';
    try {
      if (previousTask) await previousTask.promise.catch(() => {});
      const page = await documentProxy.getPage(number);
      if (!active() || current !== revision) return;
      const natural = page.getViewport({ scale: 1 }), renderedZoom = zoom;
      const fitScale = Math.max(1, stage.clientWidth - 24) / natural.width;
      baseSize = { width: natural.width * fitScale, height: natural.height * fitScale };
      const viewport = page.getViewport({ scale: fitScale * renderedZoom });
      // Keep a single rendered page and bound its backing canvas on phones.
      const density = Math.min(window.devicePixelRatio || 1, 2,
        Math.sqrt(6000000 / (viewport.width * viewport.height)),
        8192 / viewport.width, 8192 / viewport.height);
      canvas.width = Math.max(1, Math.floor(viewport.width * density));
      canvas.height = Math.max(1, Math.floor(viewport.height * density));
      sizeCanvas();
      canvas.setAttribute('aria-label', 'Страница ' + number + ' из ' + documentProxy.numPages);
      const task = page.render({ canvasContext: canvas.getContext('2d'), viewport,
        transform: density === 1 ? null : [density, 0, 0, density, 0, 0], background: 'rgb(255,255,255)' });
      renderTask = task;
      await task.promise;
      if (!active() || current !== revision) return;
      renderTask = null;
      canvas.hidden = false;
      root.classList.remove('ii-pdf-failed');
      root.dataset.renderedPage = String(number);
      root.dataset.zoom = String(renderedZoom);
      stage.setAttribute('aria-busy', 'false');
      status.textContent = '';
      status.hidden = true;
      controls();
      page.cleanup();
    } catch (error) {
      if (!active() || current !== revision || error?.name === 'RenderingCancelledException') return;
      renderTask = null;
      failure();
    }
  }
  function setZoom(value, anchor) {
    if (!active() || !documentProxy) return;
    const nextZoom = Math.max(1, Math.min(3, value));
    if (Math.abs(nextZoom - zoom) < .005) return;
    const rect = stage.getBoundingClientRect();
    const x = anchor ? anchor.x - rect.left : stage.clientWidth / 2;
    const y = anchor ? anchor.y - rect.top : stage.clientHeight / 2;
    const ratio = nextZoom / zoom, left = (stage.scrollLeft + x) * ratio - x, top = (stage.scrollTop + y) * ratio - y;
    zoom = nextZoom;
    sizeCanvas();
    stage.scrollLeft = Math.max(0, left);
    stage.scrollTop = Math.max(0, top);
    controls();
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 140);
  }
  function move(delta) {
    if (!active() || !documentProxy) return;
    const number = Math.min(documentProxy.numPages, Math.max(1, pageNumber + delta));
    if (number === pageNumber) return;
    pageNumber = number;
    canvas.hidden = true;
    stage.scrollTop = stage.scrollLeft = 0;
    controls();
    void render();
  }
  on(previous, 'click', () => move(-1));
  on(next, 'click', () => move(1));
  on(minus, 'click', () => setZoom(zoom - .25));
  on(plus, 'click', () => setZoom(zoom + .25));
  on(fit, 'click', () => setZoom(1));
  const distance = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  on(stage, 'touchstart', event => {
    if (event.touches.length === 2 && documentProxy) {
      pinch = { distance: distance(event.touches), zoom };
      event.preventDefault();
    }
  }, { passive: false });
  on(stage, 'touchmove', event => {
    if (!pinch || event.touches.length !== 2) return;
    event.preventDefault();
    if (pinch.distance > 0) setZoom(pinch.zoom * distance(event.touches) / pinch.distance,
      { x: (event.touches[0].clientX + event.touches[1].clientX) / 2, y: (event.touches[0].clientY + event.touches[1].clientY) / 2 });
  }, { passive: false });
  const endPinch = event => { if (event.touches.length < 2 && pinch) { pinch = null; void render(); } };
  on(stage, 'touchend', endPinch);
  on(stage, 'touchcancel', endPinch);
  on(stage, 'keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (['ArrowLeft', 'ArrowRight', '+', '=', '-', '0'].includes(event.key)) event.preventDefault();
    if (event.key === 'ArrowLeft') move(-1);
    if (event.key === 'ArrowRight') move(1);
    if (event.key === '+' || event.key === '=') setZoom(zoom + .25);
    if (event.key === '-') setZoom(zoom - .25);
    if (event.key === '0') setZoom(1);
  });
  function resized() {
    if (!active() || Math.abs(observedWidth - stage.clientWidth) < 1) return;
    observedWidth = stage.clientWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 100);
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resized) : null;
  observer?.observe(stage);
  on(window, 'resize', resized);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    revision++;
    clearTimeout(renderTimer);
    clearTimeout(resizeTimer);
    observer?.disconnect();
    listeners.forEach(remove => remove());
    renderTask?.cancel();
    if (loadingTask) Promise.resolve(loadingTask.destroy()).catch(() => {});
    documentProxy = null;
    canvas.width = canvas.height = 0;
  }
  const ready = (async () => {
    try {
      const pdfjs = await loadLibrary();
      if (!active()) return false;
      // PDF.js may transfer this buffer to its worker. Keep original data intact.
      loadingTask = pdfjs.getDocument({ data: data.slice(), cMapUrl: new URL('cmaps/', libraryRoot).href,
        cMapPacked: true, standardFontDataUrl: new URL('standard_fonts/', libraryRoot).href,
        wasmUrl: new URL('wasm/', libraryRoot).href, isEvalSupported: false });
      const pdf = await loadingTask.promise;
      if (!active()) { destroy(); return false; }
      documentProxy = pdf;
      controls();
      await render();
      return active() && !root.classList.contains('ii-pdf-failed');
    } catch (error) {
      failure();
      return false;
    }
  })();
  return { destroy, ready };
}
