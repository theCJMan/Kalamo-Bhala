// Print or save as PDF on the phone (lion, handoff row 12): the open document as it is drawn (formulas, diagrams,
// molecules, graphs and pictures included) goes to the phone's own print screen, where "Save as PDF" makes a PDF.
// Nothing is sent anywhere by Kalamo.
import { h, toast } from './util.js';

/** Print the editor's drawn document. title: the document's name (the PDF's suggested name). */
export function printDocument(ed, title) {
  const copy = ed.view.dom.cloneNode(true);
  copy.removeAttribute('contenteditable');
  copy.classList.add('print-doc');
  // editing bars and block sources never print
  copy.querySelectorAll('[class$="-src"], [class$="-bar"], .ProseMirror-separator, .ProseMirror-trailingBreak').forEach((e) => e.remove());
  // page view (heron-2) is for the screen only: its spaces, sheets and zoom never print
  copy.classList.remove('pages');
  ['--pg-w', '--pg-h', '--pg-stride', '--pg-mt', '--pg-ms', '--pg-mb', 'min-height'].forEach((k) => copy.style.removeProperty(k));
  copy.querySelectorAll('.pg-gap, .pg-labels').forEach((e) => e.remove());
  copy.querySelectorAll('.pg-pushed, .pg-fill').forEach((e) => { e.style.marginTop = ''; e.style.height = ''; e.classList.remove('pg-pushed', 'pg-fill'); });
  const view = h('div', { class: 'print-view' }, h('h1', { class: 'print-title' }, title), copy);
  document.body.append(view);
  document.body.classList.add('printing');
  const oldTitle = document.title;
  document.title = title;
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    document.body.classList.remove('printing');
    view.remove();
    document.title = oldTitle;
  };
  addEventListener('afterprint', end, { once: true });
  setTimeout(() => {
    try { window.print(); } catch (e) { toast('This phone cannot print from here.', 'error'); end(); return; }
    // some phones return from print() before the print screen closes; afterprint cleans up then
    setTimeout(() => { if (!matchMedia('print').matches) end(); }, 1500);
  }, 60);
  return view;
}
