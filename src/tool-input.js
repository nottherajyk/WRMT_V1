import { readFileAsText } from './utils.js';

let pendingInput;

export function queueToolInput(toolId, input) {
  pendingInput = { toolId, input };
}

export function setToolFiles(input, files) {
  if (!input || !files.length) return false;
  const transfer = new DataTransfer();
  for (const file of (input.multiple ? files : files.slice(0, 1))) transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles:true }));
  return true;
}

export function activeFileInput(page = document) {
  return page.querySelector('.dropzone input[type="file"], .drop-zone input[type="file"], .v2-field-file input');
}

export async function applyToolInput(toolId, page) {
  const pending = pendingInput;
  pendingInput = undefined;
  if (!pending || pending.toolId !== toolId) return;
  const { input } = pending;
  const heading = page.querySelector('h1');
  const notice = document.createElement('p');
  notice.className = 'tool-input-notice';
  notice.setAttribute('role','status');
  heading?.parentElement.append(notice);
  if (heading) {
    heading.tabIndex = -1;
    heading.focus();
  }
  try {
    if (input.target) {
      const control = page.querySelector(input.target);
      if (!control) throw new Error('The tool input is unavailable.');
      const value = input.text ?? await readFileAsText(input.files[0]);
      if (!page.isConnected) return;
      control.value = value;
      control.dispatchEvent(new Event('input', { bubbles:true }));
      control.dispatchEvent(new Event('change', { bubbles:true }));
    } else {
      const control = activeFileInput(page);
      if (!setToolFiles(control,input.files)) throw new Error('The tool file input is unavailable.');
    }
    if(input.delimiter) {
      const delimiter=page.querySelector('[name="delimiter"]');
      if(delimiter)delimiter.value=input.delimiter;
    }
    notice.textContent = input.label ? input.label + ' loaded.' : 'File loaded.';
  } catch {
    if (page.isConnected) notice.textContent = 'The selection could not be loaded. You can choose the file in this tool.';
  }
}
