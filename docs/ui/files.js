// Files in and out: the page's own data, a visitor's file, and results to save. Nothing is ever uploaded.
import { $, h } from './dom.js';

const LOST =
  'Some of this page’s data didn’t load, so parts of the demo can’t start. Check your connection and try again. The README on GitHub has the results in the meantime.';

function sayLost() {
  if ($('.notice')) return;
  const again = h('button', { type: 'button', onclick: () => location.reload() }, 'Try again');
  ($('main .card') || $('main')).before(h('div', { class: 'notice', role: 'alert' }, h('p', {}, LOST), again));
}

// load(path) reads JSON and load(path, 'text') plain text; a file that doesn't arrive is said where the visitor is looking
export async function load(path, as = 'json') {
  try {
    const answer = await fetch(path);
    if (!answer.ok) throw new Error(`${path} answered ${answer.status}`);
    return await answer[as]();
  } catch (error) {
    sayLost();
    throw error;
  }
}

// a file picked in the input or dropped on the zone: take(text, name, file)
export function dropFile(zone, input, take) {
  const read = async (file) => {
    if (file) take(await file.text(), file.name, file);
  };
  input.addEventListener('change', () => {
    read(input.files[0]);
    input.value = '';
  });
  zone.addEventListener('dragover', (event) => {
    event.preventDefault();
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (event) => {
    event.preventDefault();
    zone.classList.remove('over');
    read(event.dataTransfer.files[0]);
  });
}

export function download(name, text, type = 'text/csv') {
  const link = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

// a table cell for a CSV file, quoted where needed; text that a spreadsheet would run as a formula stays text
export function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) && !Number.isFinite(Number(text)) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
export const csv = (rows) => `${rows.map((row) => row.map(csvCell).join()).join('\n')}\n`;
