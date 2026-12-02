import { downloadBlob, copyToClipboard } from '../utils.js';
import { escapeHtml as esc } from './fields.js';

function renderField({ name, label, type, value = '', options, ...attrs }) {
  const id = 'v2-' + name;
  const allowed = ['required', 'min', 'max', 'step', 'accept', 'multiple', 'webkitdirectory', 'placeholder'];
  const attributes = Object.entries(attrs).filter(([key, val]) => allowed.includes(key) && val != null && val !== false)
    .map(([key, val]) => val === true ? key : `${key}="${esc(val)}"`).join(' ');
  const common = `id="${id}" name="${name}" ${attributes}`;
  let control = `<input ${common} type="${type}" value="${esc(value)}">`;
  if (type === 'textarea') control = `<textarea ${common} rows="6">${esc(value)}</textarea>`;
  if (type === 'select') control = `<select ${common}>${options.map(val => `<option>${esc(val)}</option>`).join('')}</select>`;
  return `<label class="v2-field v2-field-${type}" for="${id}"><span>${esc(label)}</span>${control}</label>`;
}

export function renderV2Tool(tool) {
  return `<section class="v2-workbench" data-v2-tool="${tool.id}">
    <form><fieldset><legend>Inputs</legend>
      <div class="v2-fields">${tool.definition.fields.map(renderField).join('')}</div>
      <button class="btn btn-primary" type="submit">${esc(tool.definition.actionLabel || (tool.id === 'countdown-timer' ? 'Start timer' : 'Run tool'))}</button>
    </fieldset></form>
    <p class="v2-privacy">${esc(tool.definition.privacy || 'This tool processes your inputs in this browser.')}</p>
    <p class="v2-status" role="status" aria-live="polite"></p>
    <section class="v2-result" aria-label="Result" hidden>
      <div class="v2-preview"></div><pre hidden></pre><div class="v2-actions"></div>
    </section>
  </section>`;
}

export function bindV2Tool(tool) {
  const panel = document.querySelector('[data-v2-tool]');
  if (!panel || !tool?.definition) return () => {};
  const form = panel.querySelector('form');
  const submit = form.querySelector('button');
  const status = panel.querySelector('.v2-status');
  const result = panel.querySelector('.v2-result');
  const preview = result.querySelector('.v2-preview');
  const pre = result.querySelector('pre');
  const actions = result.querySelector('.v2-actions');
  const controller = new AbortController();
  let cleanup = () => {};

  function action(label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-secondary';
    button.textContent = label;
    button.addEventListener('click', async () => {
      try { await handler(); } catch (error) { status.textContent = error.message; }
    });
    actions.append(button);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    cleanup();
    result.hidden = true;
    preview.replaceChildren();
    actions.replaceChildren();
    status.textContent = 'Working…';
    const values = {};
    for (const field of tool.definition.fields) {
      const element = form.elements[field.name];
      values[field.name] = field.type === 'file' ? [...element.files] : field.type === 'number' ? element.valueAsNumber : element.value;
    }
    let stop = () => {};
    const urls = [];
    cleanup = () => {
      stop();
      for (const url of urls) URL.revokeObjectURL(url);
    };
    try {
      const response = await tool.definition.run(values, { signal: controller.signal });
      const { text, node, downloads = [], dispose } = typeof response === 'string' ? { text: response } : response;
      if (controller.signal.aborted) { dispose?.(); return; }
      if (dispose) stop = dispose;
      if (node) preview.append(node);
      pre.hidden = text == null;
      if (text != null) {
        pre.textContent = text || '(Empty result)';
        action('Copy result', async () => {
          await copyToClipboard(text);
          status.textContent = 'Copied.';
        });
        if (!downloads.length) action('Download text', () => downloadBlob(new Blob([text]), tool.id + '.txt'));
      }
      for (const [index, { blob, name }] of downloads.entries()) {
        if (index === 0 && !node && /^(image\/(png|jpeg|gif|webp|bmp)|audio\/)/.test(blob.type)) {
          const media = document.createElement(blob.type.startsWith('image/') ? 'img' : 'audio');
          media.src = URL.createObjectURL(blob);
          urls.push(media.src);
          if (media.tagName === 'IMG') media.alt = 'Result preview';
          else media.controls = true;
          preview.append(media);
        }
        action('Download ' + name, () => downloadBlob(blob, name));
      }
      result.hidden = false;
      status.textContent = 'Done.';
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message || 'This input could not be processed.';
    } finally {
      if (!controller.signal.aborted) submit.disabled = false;
    }
  });
  return () => { controller.abort(); cleanup(); };
}
