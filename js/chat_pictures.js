// Chat picture bar, gallery hooks, keeping/inserting pictures, mask editing, and project picture style sheet.
import { h, icon, toast, sheet, button } from './util.js';
import * as fs from './vfs.js';
import * as ai from './ai.js';
import { pictureModel, kvSet } from './settings.js';
import { savePicture, linkFrom } from './pictures.js';
import * as PG from './picturegen.js';
import { openMaskEditor } from './picturemask.js';
import { openGallery } from './gallery.js';
import { requestSync } from './main.js';

export const STYLES = [
  ['watercolour', 'Watercolour', 'Soft watercolour painting on textured paper, gentle washes, muted colours, visible brush edges.'],
  ['pencil', 'Pencil sketch', 'Graphite pencil sketch on cream paper, fine hatching and shading, no colour.'],
  ['ink', 'Ink and wash', 'Pen-and-ink drawing with grey ink washes, confident lines, a little loose and sketchy.'],
  ['oil', 'Oil painting', 'Classic oil painting, rich colours, visible brushstrokes, soft natural light.'],
  ['photo', 'Photo', 'Realistic photograph, natural light, shallow depth of field, true-to-life colours.'],
  ['digital', 'Digital painting', 'Detailed digital painting, cinematic lighting, rich atmosphere, book-illustration quality.'],
  ['comic', 'Comic / graphic novel', 'Graphic-novel illustration, bold ink outlines, flat colours with simple shading.'],
  ['children', "Children's book", "Warm children's picture-book illustration, rounded shapes, bright friendly colours, simple backgrounds."],
  ['diagram', 'Flat diagram', 'Clean flat vector diagram, simple shapes, clear labels, white background, a few calm colours.'],
  ['map', 'Old map', 'Hand-drawn old map on aged parchment, ink lines, small labels, compass rose, muted earth colours.'],
];

export function pictureStyleSheet(pid) {
  const path = `${pid}/.kalamo/pictures.json`;
  let cur = {};
  try { cur = JSON.parse(fs.read(path) || '{}'); } catch (e) { cur = {}; }
  const text = h('textarea', { class: 'field-input', rows: '3', style: { minHeight: '90px' }, 'aria-label': 'Style description', placeholder: 'No style: the picture model decides.' });
  text.value = String(cur.text || '');
  let preset = STYLES.some(([k]) => k === cur.preset) || cur.preset === 'own' ? cur.preset : '';
  const chips = h('div', { class: 'chips' });
  const paint = () => chips.replaceChildren(
    h('button', { type: 'button', class: `chip${!preset ? ' on' : ''}`, onclick: () => { preset = ''; text.value = ''; paint(); } }, 'None'),
    ...STYLES.map(([k, name, t]) => h('button', { type: 'button', class: `chip${preset === k ? ' on' : ''}`, onclick: () => { preset = k; text.value = t; paint(); } }, name)));
  text.addEventListener('input', () => { preset = text.value.trim() ? 'own' : ''; paint(); });
  paint();
  const s = sheet({
    title: 'Picture style',
    body: h('div', {}, h('p', { class: 'muted small' }, 'Every picture made in this project (/image) uses this style. The desktop uses the same setting.'), chips,
      h('label', { class: 'field-label' }, 'Style description'), text),
    actions: [button('Cancel', () => s.close('done'), 'ghost'), button('Save', async () => {
      const t = text.value.replace(/\s+/g, ' ').trim().slice(0, 1000);
      try {
        await PG.updateInfo(pid, (d) => { d.preset = t ? preset || 'own' : ''; d.text = t; });
        requestSync();
        toast(t ? 'Picture style saved.' : 'No picture style: the picture model decides.');
        s.close('done');
      } catch (e) { toast(e.message, 'error'); }
    }, 'primary')],
  });
}

export function createChatPictures({ ctx, ed, S, getChat, input, draw, setStatus, makePicture, putInDocument }) {
  const linkTo = (path) => linkFrom(ctx.rel, path);

  function picBarEl() {
    S.picBar = h('div', { class: 'pic-bar hidden', 'aria-label': 'Picture options' });
    return S.picBar;
  }

  async function pictureInfo() {
    const model = pictureModel();
    if (!S.picInfo || S.picInfo.id !== model) S.picInfo = { id: model, info: await ai.infoFor(model) };
    return S.picInfo.info;
  }

  function pictureThumb(p, blob) {
    const key = `start:${p}`;
    if (!S.pictureUrls.has(key)) S.pictureUrls.set(key, URL.createObjectURL(blob));
    return S.pictureUrls.get(key);
  }

  function paintPicBar() {
    const on = /^\/(image|picture)\b/i.test(input.value) || S.start.length > 0;
    S.picBar.classList.toggle('hidden', !on || S.streaming);
    if (!on) { S.picBar.replaceChildren(); return; }
    const est = h('span', { class: 'pic-est' }, '…');
    pictureInfo().then((info) => { est.textContent = PG.estimateText(info, S.count); }).catch(() => { est.textContent = ''; });
    S.picBar.replaceChildren(
      h('div', { class: 'pic-row' }, h('span', { class: 'small' }, 'How many'),
        h('div', { class: 'chips pic-count', role: 'group', 'aria-label': 'How many pictures' }, [1, 2, 3, 4].map((i) => h('button', {
          type: 'button', class: `chip${i === S.count ? ' on' : ''}`, 'aria-pressed': String(i === S.count), onmousedown: (e) => e.preventDefault(),
          onclick: () => { S.count = i; kvSet('picture_count', i); paintPicBar(); } }, String(i)))),
        h('button', { type: 'button', class: 'chip pic-gallery', onmousedown: (e) => e.preventDefault(), onclick: () => showGallery() }, icon('image', 'ic tiny'), 'All pictures…')),
      h('div', { class: 'pic-row small muted' }, est),
      S.start.length ? h('div', { class: 'pic-row pic-start', 'aria-label': 'Pictures to start from' }, h('span', { class: 'small' }, 'Start from'),
        S.start.map((p) => {
          const e = fs.get(`${ctx.pid}/${p}`);
          const u = e?.blob ? pictureThumb(p, e.blob) : '';
          return h('span', { class: 'pic-chip' }, u ? h('img', { src: u, alt: '' }) : null, h('span', {}, p.replace(/^images\//, '')),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Do not start from ${p}`, onmousedown: (ev) => ev.preventDefault(),
              onclick: () => { S.start = S.start.filter((x) => x !== p); paintPicBar(); } }, icon('close', 'ic tiny')));
        })) : '');
  }

  function showGallery() {
    if (!ctx.pid) { toast('Open a project first.', 'error'); return; }
    openGallery({
      pid: ctx.pid, title: 'All pictures',
      canInsert: () => !!(ed && ctx.rel),
      onInsert: (path, alt) => {
        putInDocument(ed, `![${alt}](${linkTo(path)})`, false);
        ctx.changed();
        toast('Inserted at the cursor in the document. The chat stays open.');
      },
      onChangePart: (path) => changePart(path),
      onStartFrom: (path) => {
        S.start = [path];
        if (!/^\/(image|picture)\b/i.test(input.value)) input.value = '/image ';
        paintPicBar();
        setStatus('Now describe the new picture after /image, then send.');
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      },
    });
  }

  async function saveToImages(m) {
    if (!ctx.pid) throw new Error('Open a document in a project first.');
    const P = m.picture;
    if (!P.blob) throw new Error('That picture is not on this phone yet (it comes from the cloud when you are online).');
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[P.mime] || 'png';
    const stem = P.editOf ? PG.nextEditName(ctx.pid, P.editOf) : P.description.split(/\s+/).slice(0, 6).join(' ');
    const saved = await savePicture(ctx.pid, ctx.rel, P.blob, `${stem}.${ext}`);
    try {
      await PG.setPictureInfo(ctx.pid, saved.path, {
        description: P.description.slice(0, 2000), prompt: P.prompt || P.description,
        model: P.model || '', ai: true, edit_of: P.editOf || '', from: P.from || [],
      });
    } catch (e) { /* the picture is kept anyway */ }
    requestSync();
    return saved;
  }

  async function keep(m) {
    const P = m.picture;
    if (P.kept) return P.kept;
    P.kept = (await saveToImages(m)).path;
    return P.kept;
  }

  async function pictureMarkdown(m) {
    if (!ctx.pid) throw new Error('Open a document in a project first.');
    if (!m.picture.kept && !m.picture.blob) throw new Error('That picture is not on this phone yet (it comes from the cloud when you are online).');
    const saved = m.picture.kept ? { path: m.picture.kept, src: linkTo(m.picture.kept) } : await saveToImages(m);
    m.picture.inDoc = saved.path;
    const alt = m.picture.description.slice(0, 120).replace(/[[\]\\]/g, '');
    return { md: `![${alt}](${saved.src})`, saved };
  }

  async function insertPicture(m, atEnd) {
    if (!ed || !ctx.rel) { toast('Open a document first.', 'error'); return; }
    if (ctx.locked && ctx.locked()) { toast('This document is locked.'); return; }
    try {
      const { md, saved } = await pictureMarkdown(m);
      putInDocument(ed, md, atEnd);
      ctx.changed();
      toast(`${atEnd ? 'Added at the end' : 'Inserted at the cursor'} (saved as ${saved.path}).`);
    } catch (e) { toast(e.message, 'error'); }
  }

  async function lastPicture(atEnd) {
    const chat = getChat();
    const last = [...chat.messages].reverse().find((x) => x.picture && (x.picture.blob || x.picture.kept));
    if (!last) { setStatus('There is no picture in this chat yet. Make one with /image and a description.', true); return; }
    const set = chat.messages.filter((x) => x.picture && x.picture.batch === last.picture.batch);
    if (set.length === 1 || !last.picture.batch) { insertPicture(last, atEnd); return; }
    if (!ed || !ctx.rel) { toast('Open a document first.', 'error'); return; }
    if (ctx.locked && ctx.locked()) { toast('This document is locked.'); return; }
    try {
      const mds = [];
      for (const m of set) mds.push((await pictureMarkdown(m)).md);
      putInDocument(ed, mds.join('\n\n'), atEnd);
      ctx.changed();
      toast(`${set.length} pictures ${atEnd ? 'added at the end' : 'inserted at the cursor'}.`);
    } catch (e) { toast(e.message, 'error'); }
  }

  async function changePartOf(m) {
    try { await keep(m); draw(); } catch (e) { toast(e.message, 'error'); return; }
    await changePart(m.picture.kept);
  }

  async function changePart(path) {
    if (S.streaming) { toast('Wait until the picture being made is finished, or press Stop.'); return; }
    const e = fs.get(`${ctx.pid}/${path}`);
    if (!e || !e.blob) { toast(`${path} is not on this phone.`, 'error'); return; }
    if (/svg/.test(PG.pictureMime(path, e))) { toast('A drawing (SVG) cannot be changed by a picture model.', 'error'); return; }
    const info = await pictureInfo();
    const mime = PG.pictureMime(path, e);
    const res = await openMaskEditor({
      blob: e.blob.type === mime ? e.blob : new Blob([e.blob], { type: mime }), name: path.replace(/^images\//, ''), count: S.count,
      estimate: (k) => `${info?.name || pictureModel()}: ${PG.estimateText(info, k)}`,
      onCount: (k) => { S.count = k; kvSet('picture_count', k); },
    });
    if (!res) { input.focus(); return; }
    getChat().messages.push({ role: 'user', content: `Change part of ${path.replace(/^images\//, '')}: ${res.instruction}`, time: new Date().toISOString(), pictureAsk: true });
    draw();
    await makePicture(res.instruction, { ...res, path });
  }

  return { picBarEl, pictureInfo, paintPicBar, showGallery, pictureMarkdown, insertPicture, lastPicture, changePartOf, changePart };
}
