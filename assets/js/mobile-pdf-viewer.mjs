// INTERNET INSTALLER · PDF-GESTURES-2026-12-12.6 · Original PDF bytes stay intact.
const libraryRoot = new URL('../vendor/pdfjs/6.5.438/', import.meta.url);
let libraryPromise;
function loadLibrary() {
  if (!libraryPromise) libraryPromise = import(new URL('legacy/build/pdf.min.mjs', libraryRoot).href).then(pdfjs => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('legacy/build/pdf.worker.min.mjs', libraryRoot).href;
    return pdfjs;
  }).catch(error => { libraryPromise = null; throw error; });
  return libraryPromise;
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
export function createMobilePdfPreview(host, data, { isActive = () => true, createHint = () => null, hintSeen = () => 0 } = {}) {
  const root = element('section', 'ii-pdf-mobile');root.setAttribute('aria-label', 'Предпросмотр PDF');
  const stage = element('div', 'ii-pdf-stage'), sheet = element('div', 'ii-pdf-sheet'), canvas = element('canvas', 'ii-pdf-canvas');
  const status = element('p', 'ii-pdf-status', '⏳ Открываем PDF…'), indicators = element('div', 'ii-pdf-indicators');
  const counter = element('span', 'ii-pdf-counter', 'Загрузка…'), percent = element('span', 'rp-viewer-percent ii-pdf-percent', '100%'), hint = createHint();
  stage.tabIndex = 0;stage.setAttribute('aria-label', 'Листайте страницы свайпом. Увеличивайте двумя пальцами, перемещайте увеличенный лист одним пальцем.');
  canvas.setAttribute('role', 'img');canvas.hidden = true;counter.setAttribute('aria-live', 'polite');status.setAttribute('role', 'status');
  sheet.append(canvas);stage.append(sheet, status);if (hint) stage.append(hint);
  indicators.append(counter, percent);root.append(stage, indicators);host.replaceChildren(root);
  let destroyed = false, documentProxy = null, loadingTask = null, renderTask = null;
  let pageNumber = 1, zoom = 1, pan = { x: 0, y: 0 }, base = { w: 0, h: 0 }, revision = 0;
  let renderTimer = 0, resizeTimer = 0, gesture = null, swipe = null, pinchUsed = false, drag = 0, motion = null;
  let hintStarted = false, hintDismissed = false, lastSize = null;
  const listeners = [], pointers = new Map(), hintTimers = new Set();
  const active = () => !destroyed && host.isConnected && isActive();
  const bounds = () => { const r = stage.getBoundingClientRect();return { w: stage.clientWidth || r.width || 1, h: stage.clientHeight || r.height || 1, left: r.left, top: r.top }; };
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  function on(node, type, handler, options) { node.addEventListener(type, handler, options);listeners.push(() => node.removeEventListener(type, handler, options)); }
  function dismissHints() { hintDismissed = true;if (hint) hint.hidden = true;for (const timer of hintTimers) clearTimeout(timer);hintTimers.clear(); }
  function startHints() {
    if (!hint || hintStarted || hintDismissed || !active() || !hint.querySelector('.rp-gesture-label')) return;
    const seen = hintSeen(), steps = [];
    if (documentProxy.numPages > 1 && !(seen & 1)) steps.push(['swipe', 'Листайте страницы', 1]);
    if (!(seen & 2)) steps.push(['zoom', 'Раздвиньте пальцы', 2]);
    if (!steps.length) return;
    hintStarted = true;hintSeen(steps.reduce((mask, step) => mask | step[2], 0));
    function show(index) {
      if (!active() || hintDismissed) return;
      if (index >= steps.length) { hint.hidden = true;return; }
      hint.dataset.gesture = steps[index][0];hint.querySelector('.rp-gesture-label').textContent = steps[index][1];hint.hidden = false;
      const timer = setTimeout(() => { hintTimers.delete(timer);show(index + 1); }, 2000);hintTimers.add(timer);
    }
    show(0);
  }
  function paint() {
    const b = bounds(), maxX = Math.max(0, (base.w * zoom - b.w) / 2), maxY = Math.max(0, (base.h * zoom - b.h) / 2);
    pan.x = clamp(pan.x, -maxX, maxX);pan.y = clamp(pan.y, -maxY, maxY);
    canvas.style.width = base.w + 'px';canvas.style.height = base.h + 'px';
    canvas.style.transform = 'translate(-50%,-50%) translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + zoom + ')';
    sheet.style.transform = 'translate3d(' + drag + 'px,0,0)';
    percent.textContent = Math.round(zoom * 100) + '%';percent.setAttribute('aria-label', 'Масштаб ' + Math.round(zoom * 100) + '%');
    root.dataset.zoom = String(zoom);root.dataset.panX = String(pan.x);root.dataset.panY = String(pan.y);
    if (documentProxy) counter.textContent = pageNumber + ' / ' + documentProxy.numPages;
    stage.classList.toggle('rp-zoomed', zoom > 1.001);
  }
  function failure() {
    if (!active()) return;
    canvas.hidden = true;root.classList.add('ii-pdf-failed');status.textContent = 'Предпросмотр недоступен. Используйте «Открыть отдельно» или «Скачать PDF».';
    status.hidden = false;stage.setAttribute('aria-busy', 'false');
  }
  async function render() {
    if (!active() || !documentProxy) return;
    clearTimeout(renderTimer);const current = ++revision, number = pageNumber, previousTask = renderTask;
    previousTask?.cancel();stage.setAttribute('aria-busy', 'true');status.hidden = false;status.textContent = '⏳ Открываем страницу ' + number + '…';
    try {
      if (previousTask) await previousTask.promise.catch(() => {});
      const page = await documentProxy.getPage(number);if (!active() || current !== revision) return;
      const natural = page.getViewport({ scale: 1 }), b = bounds();
      const fitScale = Math.min(Math.max(1, b.w - 16) / natural.width, Math.max(1, b.h - 16) / natural.height);
      base = { w: natural.width * fitScale, h: natural.height * fitScale };
      const renderedZoom = zoom, viewport = page.getViewport({ scale: fitScale * renderedZoom });
      const density = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(6000000 / (viewport.width * viewport.height)), 8192 / viewport.width, 8192 / viewport.height);
      canvas.width = Math.max(1, Math.floor(viewport.width * density));canvas.height = Math.max(1, Math.floor(viewport.height * density));
      paint();canvas.setAttribute('aria-label', 'Страница ' + number + ' из ' + documentProxy.numPages);
      const task = page.render({ canvasContext: canvas.getContext('2d'), viewport, transform: density === 1 ? null : [density, 0, 0, density, 0, 0], background: 'rgb(255,255,255)' });
      renderTask = task;await task.promise;if (!active() || current !== revision) return;
      renderTask = null;canvas.hidden = false;root.classList.remove('ii-pdf-failed');root.dataset.renderedPage = String(number);root.dataset.renderedZoom = String(renderedZoom);
      status.hidden = true;status.textContent = '';stage.setAttribute('aria-busy', 'false');paint();startHints();page.cleanup();
    } catch (error) { if (active() && current === revision && error?.name !== 'RenderingCancelledException') { renderTask = null;failure(); } }
  }
  function sharpen() { clearTimeout(renderTimer);renderTimer = setTimeout(render, 140); }
  function setZoom(value, point) {
    if (!active() || !documentProxy || motion) return;
    const b = bounds(), old = zoom;zoom = clamp(value, 1, 5);
    if (point) { const x = point.x - b.left - b.w / 2, y = point.y - b.top - b.h / 2;pan = { x: x - (x - pan.x) * zoom / old, y: y - (y - pan.y) * zoom / old }; }
    if (zoom === 1) pan = { x: 0, y: 0 };paint();sharpen();
  }
  function stopMotion() { if (motion) { motion.onfinish = null;motion.cancel();motion = null; }drag = 0;paint(); }
  function switchPage(delta) {
    if (!active() || !documentProxy) return;
    const number = clamp(pageNumber + delta, 1, documentProxy.numPages);if (number === pageNumber) { drag = 0;paint();return; }
    revision++;renderTask?.cancel();pageNumber = number;zoom = 1;pan = { x: 0, y: 0 };drag = 0;canvas.hidden = true;
    pointers.clear();swipe = gesture = null;pinchUsed = false;paint();void render();
  }
  function settle(delta) {
    if (!active() || !documentProxy || motion) return;
    if (pageNumber + delta < 1 || pageNumber + delta > documentProxy.numPages) delta = 0;
    const from = drag, to = delta ? -delta * bounds().w : 0;
    const finish = () => { const old = motion;motion = null;if (old) { old.onfinish = null;old.cancel(); }drag = 0;if (active()) { if (delta) switchPage(delta);else paint(); } };
    if (Math.abs(to - from) < 1 || window.matchMedia?.('(prefers-reduced-motion:reduce)').matches || typeof sheet.animate !== 'function') { finish();return; }
    motion = sheet.animate([{ transform: 'translate3d(' + from + 'px,0,0)' }, { transform: 'translate3d(' + to + 'px,0,0)' }], { duration: 190, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'forwards' });motion.onfinish = finish;
  }
  const pair = () => { const [a, b] = [...pointers.values()];return { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; };
  const beginSwipe = point => ({ x: point.x, y: point.y, pan: { ...pan }, zoom, axis: '', samples: [{ x: point.x, t: performance.now() }] });
  on(root, 'pointerdown', dismissHints, { capture: true, passive: true });on(root, 'keydown', dismissHints, { capture: true });
  on(stage, 'pointerdown', event => {
    if (!active() || !documentProxy || canvas.hidden || motion || event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });try { stage.setPointerCapture(event.pointerId); } catch (ignore) {}
    if (pointers.size === 1) { pinchUsed = false;swipe = beginSwipe({ x: event.clientX, y: event.clientY }); }
    else if (pointers.size === 2) { pinchUsed = true;drag = 0;gesture = { ...pair(), zoom, pan: { ...pan } };paint(); }
  });
  on(stage, 'pointermove', event => {
    if (!pointers.has(event.pointerId) || !active()) return;
    event.preventDefault();pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2 && gesture) {
      const p = pair(), b = bounds();zoom = clamp(gesture.zoom * p.distance / gesture.distance, 1, 5);const ratio = zoom / gesture.zoom;
      pan = { x: p.center.x - b.left - b.w / 2 - (gesture.center.x - b.left - b.w / 2 - gesture.pan.x) * ratio, y: p.center.y - b.top - b.h / 2 - (gesture.center.y - b.top - b.h / 2 - gesture.pan.y) * ratio };paint();sharpen();
    } else if (swipe) {
      const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y, now = performance.now();swipe.samples.push({ x: event.clientX, t: now });
      while (swipe.samples.length > 2 && now - swipe.samples[0].t > 100) swipe.samples.shift();
      if (zoom > 1.001) { pan = { x: swipe.pan.x + dx, y: swipe.pan.y + dy };paint(); }
      else if (!pinchUsed && documentProxy.numPages > 1) {
        if (!swipe.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 8) swipe.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
        if (swipe.axis === 'x') { const atEdge = pageNumber === 1 && dx > 0 || pageNumber === documentProxy.numPages && dx < 0;drag = clamp(dx * (atEdge ? .25 : 1), -bounds().w, bounds().w);paint(); }
      }
    }
  });
  function release(event, cancelled) {
    if (!pointers.has(event.pointerId)) return;pointers.delete(event.pointerId);
    if (!pointers.size && swipe) {
      if (!pinchUsed && swipe.zoom === 1 && zoom === 1 && documentProxy?.numPages > 1) {
        const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y, now = performance.now(), sample = swipe.samples.find(p => now - p.t <= 120);
        const velocity = sample ? (event.clientX - sample.x) / Math.max(16, now - sample.t) : 0, horizontal = swipe.axis === 'x' || !swipe.axis && Math.abs(dx) > Math.abs(dy) * 1.3;
        const threshold = Math.min(110, bounds().w * .28), projected = dx + velocity * 170;
        const commit = !cancelled && horizontal && (Math.abs(dx) >= threshold || Math.abs(dx) >= 24 && Math.abs(velocity) > .45 && Math.abs(projected) >= threshold);
        settle(commit ? ((Math.abs(velocity) > .45 ? projected : dx) < 0 ? 1 : -1) : 0);
      } else { drag = 0;paint();if (pinchUsed) void render(); }
    }
    if (pointers.size === 1) { gesture = null;swipe = beginSwipe([...pointers.values()][0]); }
    if (!pointers.size) swipe = gesture = null;
  }
  on(stage, 'pointerup', event => release(event, false));on(stage, 'pointercancel', event => release(event, true));on(stage, 'lostpointercapture', event => release(event, true));
  on(stage, 'dragstart', event => event.preventDefault());
  on(stage, 'keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (['ArrowLeft', 'ArrowRight', '+', '=', '-', '0'].includes(event.key)) event.preventDefault();
    if (event.key === 'ArrowLeft') { stopMotion();switchPage(-1); }if (event.key === 'ArrowRight') { stopMotion();switchPage(1); }
    if (event.key === '+' || event.key === '=') setZoom(zoom * 1.3);if (event.key === '-') setZoom(zoom / 1.3);if (event.key === '0') setZoom(1);
  });
  function resized() {
    if (!active()) return;const b = bounds();if (lastSize && Math.abs(b.w - lastSize.w) < 1 && Math.abs(b.h - lastSize.h) < 1) return;
    lastSize = { w: b.w, h: b.h };stopMotion();pointers.clear();swipe = gesture = null;clearTimeout(resizeTimer);resizeTimer = setTimeout(render, 80);
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resized) : null;observer?.observe(stage);on(window, 'resize', resized);
  function destroy() {
    if (destroyed) return;destroyed = true;revision++;dismissHints();clearTimeout(renderTimer);clearTimeout(resizeTimer);observer?.disconnect();listeners.forEach(remove => remove());
    if (motion) { motion.onfinish = null;motion.cancel();motion = null; }renderTask?.cancel();pointers.clear();
    if (loadingTask) Promise.resolve(loadingTask.destroy()).catch(() => {});documentProxy = null;canvas.width = canvas.height = 0;
  }
  const ready = (async () => {
    try {
      const pdfjs = await loadLibrary();if (!active()) return false;
      loadingTask = pdfjs.getDocument({ data: data.slice(), cMapUrl: new URL('cmaps/', libraryRoot).href, cMapPacked: true, standardFontDataUrl: new URL('standard_fonts/', libraryRoot).href, wasmUrl: new URL('wasm/', libraryRoot).href, isEvalSupported: false });
      const pdf = await loadingTask.promise;if (!active()) { destroy();return false; }documentProxy = pdf;paint();await render();return active() && !root.classList.contains('ii-pdf-failed');
    } catch (error) { failure();return false; }
  })();
  return { destroy, ready };
}
