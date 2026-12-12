// INTERNET INSTALLER · PPR-PDF-2026-12-12.5
// Copy complete server-generated PDFs, retaining text, fonts and full photo pages.
let libraryPromise;
async function library() {
  if (!libraryPromise) libraryPromise = import(new URL('../vendor/pdf-lib/1.17.1/pdf-lib.esm.min.js', import.meta.url).href)
    .catch(error => { libraryPromise = null; throw error; });
  return libraryPromise;
}
const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 0));
function cancelled() { const error = new Error('Подготовка PDF отменена'); error.name = 'AbortError'; return error; }

export async function buildFilteredPprPdf(records, { fetchFile, isActive = () => true, progress = () => {},
  maxBytes = 128 * 1024 * 1024 } = {}) {
  if (!Array.isArray(records) || !records.length) throw Error('Нет отчётов по выбранным фильтрам');
  const identities = new Set();
  for (const record of records) {
    if (!/^ППР (FTTB|GPON)$/.test(record.sheet) || !Number.isInteger(record.row) || record.row < 2)
      throw Error('Некорректный список отчётов ППР. Обновите раздел.');
    const key = record.sheet + ':' + record.row;
    if (identities.has(key)) throw Error('Отчёт повторяется в списке. Обновите раздел.');
    identities.add(key);
  }
  const check = () => { if (!isActive()) throw cancelled(); };
  check();
  const total = records.length;
  progress({ done: 0, total, phase: 'loading' });
  // A one-report filter keeps the original PDF. Load the merger only for a batch.
  const pdfLib = total > 1 ? await library() : null;
  check();
  const output = pdfLib ? await pdfLib.PDFDocument.create() : null;
  let sourceBytes = 0, pageCount = 0, singleBytes = null;
  const pending = new Map();
  function start(index) {
    if (index >= total) return;
    // At most two authenticated server requests; collect rejections immediately.
    pending.set(index, Promise.resolve().then(() => { check(); return fetchFile(records[index], index); })
      .then(file => ({ file }), error => ({ error })));
  }
  start(0); start(1);
  for (let index = 0; index < total; index++) {
    check();
    const result = await pending.get(index);
    pending.delete(index);
    check();
    const record = records[index], label = record.values?.A || record.sheet + ', строка ' + record.row;
    try {
      if (result.error) throw result.error;
      const file = result.file;
      if (!file || file.mime !== 'application/pdf') throw Error('Сервер не вернул PDF');
      const bytes = file.bytes || Uint8Array.from(atob(file.base64 || ''), char => char.charCodeAt(0));
      if (!bytes.length || String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') throw Error('Не подтверждён формат PDF');
      sourceBytes += bytes.length;
      if (sourceBytes > maxBytes) throw Error('Подборка слишком большая для одного PDF. Уточните фильтры.');
      if (output) {
        const input = await pdfLib.PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
        if (!input.getPageCount()) throw Error('В отчёте нет страниц');
        const pages = await output.copyPages(input, input.getPageIndices());
        check();
        for (const page of pages) output.addPage(page);
        pageCount += pages.length;
      } else singleBytes = bytes;
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Отчёт «' + label + '»: ' + (error.message || error));
    }
    check();
    progress({ done: index + 1, total, phase: 'reports', pageCount });
    start(index + 2);
    await yieldToBrowser();
  }
  check();
  progress({ done: total, total, phase: 'saving', pageCount });
  let bytes;
  if (output) {
    output.setTitle('Отчёты ППР · ' + total);
    output.setCreator('INTERNET INSTALLER');
    output.setLanguage('ru-RU');
    bytes = await output.save({ objectsPerTick: 30, addDefaultPage: false });
  } else bytes = singleBytes;
  check();
  if (!bytes?.length) throw Error('Общий PDF не сформирован');
  return { bytes, reportCount: total, pageCount: output ? pageCount : null };
}
