/* Graceview dashboard. Talks only to /api/admin (the keys live in Vercel, never in this file). */
(function () {
  'use strict';
  var TOKEN_KEY = 'gv_admin_token';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var view = $('#view');
  var unread = 0;

  /* ---------- tiny DOM helper ---------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected') { if (v) el[k] = true; }
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(c) : c);
  }

  /* ---------- api ---------- */
  function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function api(action, data) {
    return fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: JSON.stringify(Object.assign({ action: action }, data || {}))
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && action !== 'login') { showLogin('Your session ended. Please log in again.'); }
        if (!r.ok) throw new Error(j.error || ('Something went wrong (' + r.status + ')'));
        return j;
      });
    });
  }

  /* ---------- toasts + confirm ---------- */
  function toast(msg, kind) {
    var t = h('div', { class: 'toast ' + (kind || ''), text: msg });
    $('#toasts').appendChild(t);
    setTimeout(function () { t.remove(); }, kind === 'bad' ? 6000 : 3200);
  }
  function ask(title, text, yes) {
    return new Promise(function (resolve) {
      var m = $('#modal');
      $('#mTitle').textContent = title; $('#mText').textContent = text; $('#mYes').textContent = yes || 'Delete';
      m.hidden = false; $('#mNo').focus();
      function done(v) { m.hidden = true; $('#mYes').onclick = $('#mNo').onclick = null; resolve(v); }
      $('#mYes').onclick = function () { done(true); };
      $('#mNo').onclick = function () { done(false); };
    });
  }
  function fail(e) { toast(e && e.message ? e.message : 'Something went wrong', 'bad'); }

  /* ---------- uploads (straight to Supabase Storage with a one-time signed URL) ---------- */
  function shrinkImage(file) {
    return new Promise(function (resolve) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || !window.createImageBitmap) return resolve(file);
      createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bmp) {
        var max = 1800, big = Math.max(bmp.width, bmp.height) > max;
        if (!big && file.size < 1500000) return resolve(file);
        var sc = big ? max / Math.max(bmp.width, bmp.height) : 1;
        var c = document.createElement('canvas');
        c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
        var ctx = c.getContext('2d');
        if (file.type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(bmp, 0, 0, c.width, c.height);
        var out = file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
        c.toBlob(function (b) { resolve(b && b.size < file.size ? b : file); }, out, 0.86);
      }).catch(function () { resolve(file); });
    });
  }
  function putFile(url, blob, onProgress) {
    return new Promise(function (resolve, reject) {
      var fd = new FormData();
      fd.append('cacheControl', '31536000');
      fd.append('', blob);
      var x = new XMLHttpRequest();
      x.open('PUT', url);
      x.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) return resolve();
        var msg = 'Upload failed (' + x.status + ')';
        try { var j = JSON.parse(x.responseText); if (j.message) msg = j.message; } catch (e) {}
        if (x.status === 413) msg = 'File is too big for your Supabase plan (free plan allows 50 MB per file).';
        reject(new Error(msg));
      };
      x.onerror = function () { reject(new Error('Network problem while uploading. Please try again.')); };
      x.send(fd);
    });
  }
  function uploadFile(file, folder, onProgress) {
    return shrinkImage(file).then(function (blob) {
      var type = blob.type || file.type;
      return api('sign_upload', { filename: file.name, contentType: type, size: blob.size, folder: folder }).then(function (sig) {
        return putFile(sig.uploadUrl, blob, onProgress).then(function () { return sig; });
      });
    });
  }

  /* ---------- sections ---------- */
  var ICON = {
    home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    inbox: '<path d="M4 4h16l2 9v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-6z"/><path d="M2 13h6l1 3h6l1-3h6"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 16l-5-5-9 9"/>',
    page: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h8"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-7 7-7s7 3 7 7M17 4a4 4 0 0 1 0 8M22 21c0-3-2-5-5-6"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9a3 3 0 0 0-2.500-1.500c-1.700 0-3 1-3 2.300 0 3 6 1.700 6 4.600 0 1.400-1.300 2.400-3 2.400A3.300 3.300 0 0 1 9 15.200M12 6v2M12 16v2"/>',
    heart: '<path d="M12 21s-8-5-8-11a4.500 4.500 0 0 1 8-2.800A4.500 4.500 0 0 1 20 10c0 6-8 11-8 11z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9a2.500 2.500 0 0 1 5 0c0 1.700-2.500 2-2.500 4M12 17h.01"/>',
    phone: '<path d="M22 17v3a2 2 0 0 1-2.200 2A19 19 0 0 1 2 4.200 2 2 0 0 1 4 2h3l2 5-2.500 1.500a14 14 0 0 0 7 7L15 13l5 2z"/>'
  };
  var NAV = [
    ['overview', 'Overview', 'home'], ['enquiries', 'Enquiries', 'inbox'], ['gallery', 'Photos & Videos', 'image'],
    ['homepage', 'Homepage & About', 'page'], ['event', "What's Happening", 'cal'], ['team', 'Teachers', 'users'],
    ['fees', 'Fees & Banking', 'coin'], ['approach', 'Approach & Values', 'heart'], ['faqs', 'FAQs', 'help'],
    ['contact', 'Contact & Footer', 'phone']
  ];

  /* Settings page definitions: every field is one row in the site_settings table */
  var G = {
    hero: { title: 'Top of the homepage (hero)', fields: [
      { k: 'hero_kicker', l: 'Small line above the heading' },
      { k: 'hero_title_1', l: 'Heading, first line' }, { k: 'hero_title_2', l: 'Heading, second line (blue italic)' },
      { k: 'hero_lead', l: 'Intro text', t: 'area', full: 1 },
      { k: 'hero_motto', l: 'Motto (also shown in the footer)', full: 1 },
      { k: 'hero_image', l: 'Background photo', t: 'image', folder: 'site', full: 1 }] },
    about: { title: 'About us', fields: [
      { k: 'about_title_1', l: 'Heading, first line' }, { k: 'about_title_2', l: 'Heading, second line (blue italic)' },
      { k: 'about_p1', l: 'First paragraph', t: 'area', full: 1 }, { k: 'about_p2', l: 'Second paragraph', t: 'area', full: 1 },
      { k: 'about_quote', l: 'Quote', full: 1 },
      { k: 'about_owner', l: "Owner's name" }, { k: 'about_owner_role', l: 'Role under the name' },
      { k: 'about_image', l: "Owner's photo", t: 'image', folder: 'site', full: 1 }] },
    guide: { title: 'Grade R Readiness Guide', fields: [
      { k: 'guide_title_1', l: 'Heading, first line' }, { k: 'guide_title_2', l: 'Heading, second line (blue italic)' },
      { k: 'guide_text', l: 'Short description', t: 'area', full: 1 },
      { k: 'guide_chips', l: 'Topic tags (one per line)', t: 'area', full: 1, hint: 'Each line becomes a small tag on the website.' },
      { k: 'guide_image', l: 'Guide poster / image', t: 'image', folder: 'site', full: 1 }] },
    cta: { title: 'Closing banner (bottom of the page)', fields: [
      { k: 'cta_title_1', l: 'Heading, first part' }, { k: 'cta_title_2', l: 'Heading, second part (blue italic)' },
      { k: 'cta_text', l: 'Text', t: 'area', full: 1 }] },
    event: { title: "What's Happening (event or news)", sub: 'Use this for school events. Switch it off when the event is over and the section disappears from the website.', fields: [
      { k: 'event_visible', l: 'Show this section on the website', t: 'toggle', full: 1 },
      { k: 'event_kicker', l: 'Small label above the heading' }, { k: 'event_title_1', l: 'Heading, first part' },
      { k: 'event_title_2', l: 'Heading, second part (blue italic)' },
      { k: 'event_text', l: 'Description', t: 'area', full: 1 },
      { k: 'event_when', l: 'When', hint: 'Example: Friday 20 March' }, { k: 'event_price', l: 'Price' },
      { k: 'event_where', l: 'Where', full: 1 },
      { k: 'event_image', l: 'Poster', t: 'image', folder: 'site', full: 1 }] },
    gallery: { title: 'Gallery heading', fields: [
      { k: 'gallery_title_1', l: 'Heading, first part' }, { k: 'gallery_title_2', l: 'Heading, second part (blue italic)' },
      { k: 'gallery_intro', l: 'Intro text', t: 'area', full: 1 }] },
    teamHead: { title: 'Teachers heading', fields: [
      { k: 'team_title_1', l: 'Heading, first part' }, { k: 'team_title_2', l: 'Heading, second part (blue italic)' },
      { k: 'team_intro', l: 'Intro text', t: 'area', full: 1 }] },
    feesHead: { title: 'Fees heading', fields: [
      { k: 'fees_kicker', l: 'Small label (e.g. 2027 Fees)' }, { k: 'fees_title_1', l: 'Heading, first part' },
      { k: 'fees_title_2', l: 'Heading, second part (blue italic)' },
      { k: 'fees_intro', l: 'Intro text', t: 'area', full: 1 }] },
    bank: { title: 'Official banking details', fields: [
      { k: 'bank_holder', l: 'Account holder', full: 1 }, { k: 'bank_name', l: 'Bank name' }, { k: 'bank_account', l: 'Account number' },
      { k: 'bank_type', l: 'Account type' }, { k: 'bank_branch', l: 'Branch code' },
      { k: 'bank_reference', l: 'Payment reference note', t: 'area', full: 1, hint: 'Shown after "Payment reference:"' },
      { k: 'bank_proof', l: 'Proof of payment note', t: 'area', full: 1, hint: 'Shown after "Proof of payment:"' }] },
    approachHead: { title: 'Our Approach heading', fields: [
      { k: 'approach_title_1', l: 'Heading, first part' }, { k: 'approach_title_2', l: 'Heading, second part (blue italic)' }] },
    standHead: { title: '"What We Stand For" heading', fields: [{ k: 'stand_title', l: 'Heading', full: 1 }] },
    faqHead: { title: 'FAQ heading', fields: [
      { k: 'faq_title_1', l: 'Heading, first part' }, { k: 'faq_title_2', l: 'Heading, second part (blue italic)' },
      { k: 'faq_intro', l: 'Intro text', t: 'area', full: 1 }] },
    phones: { title: 'Phone numbers & email', sub: 'Phone 1 and 2 are the WhatsApp numbers shown on the big buttons. Type numbers the way you want them shown.', fields: [
      { k: 'phone_1', l: 'WhatsApp 1' }, { k: 'phone_2', l: 'WhatsApp 2' },
      { k: 'phone_3', l: 'Phone 3' }, { k: 'phone_4', l: 'Phone 4' },
      { k: 'email', l: 'Email address', full: 1 }, { k: 'address', l: 'Street address', full: 1 }] },
    contactHead: { title: 'Contact section text', fields: [
      { k: 'contact_title_1', l: 'Heading, first part' }, { k: 'contact_title_2', l: 'Heading, second part (blue italic)' },
      { k: 'contact_intro', l: 'Intro text', t: 'area', full: 1 }] },
    footer: { title: 'Footer', fields: [
      { k: 'official_name', l: 'Official school name' }, { k: 'footer_text', l: 'Welcome line', t: 'area', full: 1 }] }
  };

  var LISTS = {
    fees: { table: 'fees', title: 'Fee rows', add: 'Add a fee row', empty: 'No fee rows yet.',
      fields: [{ k: 'label', l: 'Name (e.g. Grade R)' }, { k: 'amount', l: 'Fee (e.g. R800)' }, { k: 'cycle', l: 'Billing cycle (e.g. Per month)' }] },
    faqs: { table: 'faqs', title: 'Questions & answers', add: 'Add a question', empty: 'No questions yet.',
      fields: [{ k: 'question', l: 'Question', full: 1 }, { k: 'answer', l: 'Answer', t: 'area', full: 1 }] },
    team: { table: 'team_members', title: 'Teacher posters', add: 'Add a teacher', empty: 'No teachers yet. The Teachers section is hidden until you add one.',
      fields: [{ k: 'caption', l: 'Caption (e.g. Grade R Teacher)', full: 1 },
        { k: 'image_url', l: 'Poster or photo', t: 'image', folder: 'team', pathKey: 'path', full: 1 },
        { k: 'alt', l: 'Describe the picture (for screen readers)', t: 'area', full: 1 }] },
    approach: { table: 'approach_items', title: 'Approach items', add: 'Add an item', empty: 'No items yet.',
      fields: [{ k: 'title', l: 'Title', full: 1 }, { k: 'body', l: 'Description', t: 'area', full: 1 }] },
    stand: { table: 'stand_items', title: 'What we stand for', add: 'Add a line', empty: 'No lines yet.',
      fields: [{ k: 'text', l: 'Line of text', full: 1 }] }
  };

  /* ---------- generic components ---------- */
  function imageField(cfg, getVal, setVal) {
    var img = h('img', { class: 'thumb', alt: '' });
    var name = h('span', { text: '' });
    var file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
    var btn = h('button', { type: 'button', class: 'btn btn-light btn-sm', text: 'Choose a picture', onclick: function () { file.click(); } });
    function paint() { var v = getVal(); img.src = v || ''; img.style.visibility = v ? 'visible' : 'hidden'; }
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      btn.disabled = true; name.textContent = 'Uploading...';
      uploadFile(f, cfg.folder || 'site', function (p) { name.textContent = 'Uploading ' + Math.round(p * 100) + '%'; })
        .then(function (sig) { setVal(sig.publicUrl, sig.path); paint(); name.textContent = 'Uploaded. Press Save to keep it.'; })
        .catch(function (e) { name.textContent = ''; fail(e); })
        .then(function () { btn.disabled = false; file.value = ''; });
    });
    paint();
    return h('div', { class: 'imgfield' }, img, h('div', { class: 'info' }, btn, name), file);
  }

  function inputFor(f, get, set) {
    var t = f.t || 'text', c;
    if (t === 'area') c = h('textarea', { value: get() || '', oninput: function (e) { set(e.target.value); } });
    else if (t === 'toggle') {
      var on = String(get()) !== 'false';
      return h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: on, onchange: function (e) { set(e.target.checked ? 'true' : 'false'); } }), f.l);
    } else if (t === 'image') return imageField(f, get, function (u, p) { set(u, p); });
    else c = h('input', { type: 'text', value: get() || '', oninput: function (e) { set(e.target.value); } });
    return c;
  }

  function settingsCard(group, values) {
    var draft = {};
    group.fields.forEach(function (f) { draft[f.k] = values[f.k] == null ? '' : values[f.k]; });
    var grid = h('div', { class: 'grid2' });
    group.fields.forEach(function (f) {
      var id = 's_' + f.k;
      var ctl = inputFor(f, function () { return draft[f.k]; }, function (v) { draft[f.k] = v; });
      if (ctl.tagName === 'INPUT' || ctl.tagName === 'TEXTAREA') ctl.id = id;
      grid.appendChild(h('div', { class: 'field' + (f.full ? ' full' : '') },
        f.t === 'toggle' ? null : h('label', { for: f.t === 'image' ? null : id, class: f.t === 'image' ? 'lbl' : null, text: f.l }),
        ctl, f.hint ? h('p', { class: 'hint', text: f.hint }) : null));
    });
    var save = h('button', { type: 'button', class: 'btn btn-yellow', text: 'Save changes' });
    save.addEventListener('click', function () {
      save.disabled = true;
      api('settings_save', { values: draft }).then(function () { toast('Saved. It shows on the website within about a minute.', 'ok'); })
        .catch(fail).then(function () { save.disabled = false; });
    });
    return h('section', { class: 'card' }, h('h2', { text: group.title }),
      group.sub ? h('p', { class: 'sub', text: group.sub }) : null, grid, h('div', { class: 'savebar' }, save));
  }

  function settingsBlock(groupKeys) {
    var box = h('div', null, h('div', { class: 'loading', text: 'Loading...' }));
    api('settings_get').then(function (r) {
      box.innerHTML = '';
      groupKeys.forEach(function (k) { box.appendChild(settingsCard(G[k], r.settings || {})); });
    }).catch(function (e) { box.innerHTML = ''; box.appendChild(h('div', { class: 'empty', text: e.message })); });
    return box;
  }

  function listEditor(cfg) {
    var box = h('section', { class: 'card' }), body = h('div', { class: 'items' }), rows = [];
    var addBtn = h('button', { type: 'button', class: 'btn btn-navy btn-sm', text: '+ ' + cfg.add });
    box.appendChild(h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px' }, h('h2', { text: cfg.title, style: 'margin:0' }), addBtn));
    box.appendChild(body);

    function load() {
      return api('list', { table: cfg.table }).then(function (r) { rows = r.rows || []; paint(); }).catch(function (e) { body.innerHTML = ''; body.appendChild(h('div', { class: 'empty', text: e.message })); });
    }
    function paint(draftRow) {
      body.innerHTML = '';
      if (draftRow) body.appendChild(card(draftRow, -1));
      rows.forEach(function (r, i) { body.appendChild(card(r, i)); });
      if (!rows.length && !draftRow) body.appendChild(h('div', { class: 'empty', text: cfg.empty }));
    }
    function move(i, d) {
      var a = rows[i], b = rows[i + d]; if (!b) return;
      var sa = a.sort_order, sb = b.sort_order; if (sa === sb) sb = sa + d;
      api('reorder', { table: cfg.table, items: [{ id: a.id, sort_order: sb }, { id: b.id, sort_order: sa }] }).then(load).catch(fail);
    }
    function card(r, i) {
      var d = Object.assign({}, r), isNew = !r.id;
      var grid = h('div', { class: 'grid2' });
      cfg.fields.forEach(function (f) {
        var id = 'l_' + cfg.table + '_' + (r.id || 'new') + '_' + f.k;
        var ctl = inputFor(f, function () { return d[f.k]; }, function (v, p) { d[f.k] = v; if (f.pathKey && p) d[f.pathKey] = p; });
        if (ctl.tagName === 'INPUT' || ctl.tagName === 'TEXTAREA') ctl.id = id;
        grid.appendChild(h('div', { class: 'field' + (f.full ? ' full' : '') }, h('label', { for: f.t === 'image' ? null : id, class: f.t === 'image' ? 'lbl' : null, text: f.l }), ctl));
      });
      var vis = h('input', { type: 'checkbox', checked: d.visible !== false, onchange: function (e) { d.visible = e.target.checked; } });
      var save = h('button', { type: 'button', class: 'btn btn-yellow btn-sm', text: isNew ? 'Add' : 'Save' });
      save.addEventListener('click', function () {
        var row = {}; cfg.fields.forEach(function (f) { row[f.k] = d[f.k] == null ? '' : d[f.k]; if (f.pathKey) row[f.pathKey] = d[f.pathKey]; });
        row.visible = d.visible !== false;
        var missing = cfg.fields.filter(function (f) { return f.k !== 'alt' && f.k !== 'body' && f.k !== 'cycle' && !String(row[f.k] || '').trim(); })[0];
        if (missing) return toast('Please fill in: ' + missing.l, 'bad');
        if (r.id) row.id = r.id;
        save.disabled = true;
        api('save', { table: cfg.table, row: row, append: isNew }).then(function () { toast('Saved.', 'ok'); return load(); }).catch(function (e) { fail(e); save.disabled = false; });
      });
      var acts = h('div', { class: 'acts' }, save, h('label', { class: 'switch' }, vis, 'Show on website'), h('span', { class: 'sp' }));
      if (isNew) acts.appendChild(h('button', { type: 'button', class: 'btn btn-light btn-sm', text: 'Cancel', onclick: function () { paint(); } }));
      else {
        acts.appendChild(h('button', { type: 'button', class: 'icon-btn', title: 'Move up', 'aria-label': 'Move up', text: '\u2191', disabled: i === 0, onclick: function () { move(i, -1); } }));
        acts.appendChild(h('button', { type: 'button', class: 'icon-btn', title: 'Move down', 'aria-label': 'Move down', text: '\u2193', disabled: i === rows.length - 1, onclick: function () { move(i, 1); } }));
        acts.appendChild(h('button', { type: 'button', class: 'btn btn-ghost-danger btn-sm', text: 'Delete', onclick: function () {
          ask('Delete this?', 'This removes it from the website. It cannot be undone.').then(function (ok) {
            if (ok) api('remove', { table: cfg.table, id: r.id }).then(function () { toast('Deleted.'); return load(); }).catch(fail);
          });
        } }));
      }
      return h('div', { class: 'item' + (isNew ? ' draft' : '') + (d.visible === false ? ' off' : '') }, isNew ? h('span', { class: 'tag-new', text: 'New' }) : null, grid, acts);
    }
    addBtn.addEventListener('click', function () { paint({ visible: true }); var f = $('.item.draft input[type=text], .item.draft textarea', box); if (f) f.focus(); });
    load();
    return box;
  }

  function head(title, sub) {
    return h('div', { class: 'page-head' }, h('h1', { text: title }), sub ? h('p', { text: sub }) : null);
  }

  /* ---------- pages ---------- */
  function fmtDate(s) {
    try { return new Date(s).toLocaleString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return s; }
  }
  function waLink(phone) {
    var d = String(phone || '').replace(/\D/g, ''); if (d.charAt(0) === '0') d = '27' + d.slice(1); return 'https://wa.me/' + d;
  }

  var PAGES = {};

  PAGES.overview = function (root) {
    root.appendChild(head('Welcome back', 'Everything on your website can be changed from here. Changes show on the website within about a minute.'));
    var stats = h('div', { class: 'stats' }, h('div', { class: 'loading', text: 'Loading...' }));
    var latest = h('section', { class: 'card' });
    root.appendChild(stats);
    root.appendChild(h('section', { class: 'card' }, h('h2', { text: 'Quick actions' }), h('div', { class: 'quick' },
      h('button', { class: 'btn btn-yellow', type: 'button', text: 'Upload photos & videos', onclick: function () { go('gallery'); } }),
      h('button', { class: 'btn btn-navy', type: 'button', text: 'Edit fees', onclick: function () { go('fees'); } }),
      h('button', { class: 'btn btn-navy', type: 'button', text: "Update What's Happening", onclick: function () { go('event'); } }),
      h('a', { class: 'btn btn-light', href: '/', target: '_blank', rel: 'noopener', text: 'View the website' }))));
    root.appendChild(latest);
    Promise.all([api('list', { table: 'gallery_items' }), api('list', { table: 'enquiries' }), api('list', { table: 'faqs' })]).then(function (r) {
      var g = r[0].rows, e = r[1].rows, f = r[2].rows;
      var photos = g.filter(function (x) { return x.media_type !== 'video'; }).length;
      var un = e.filter(function (x) { return !x.read; }).length;
      setUnread(un);
      stats.innerHTML = '';
      [['Photos', photos, 'gallery'], ['Videos', g.length - photos, 'gallery'], ['New enquiries', un, 'enquiries'], ['All enquiries', e.length, 'enquiries'], ['FAQs', f.length, 'faqs']].forEach(function (s) {
        stats.appendChild(h('button', { type: 'button', class: 'stat', onclick: function () { go(s[2]); } }, h('b', { text: String(s[1]) }), h('span', { text: s[0] })));
      });
      latest.appendChild(h('h2', { text: 'Latest enquiries' }));
      if (!e.length) latest.appendChild(h('div', { class: 'empty', text: 'No enquiries yet. They appear here when parents use the form on your website.' }));
      e.slice(0, 3).forEach(function (x) {
        latest.appendChild(h('div', { class: 'item', style: 'margin-bottom:10px' }, h('b', { text: x.parent + ' · ' + x.phone }), h('div', { class: 'meta', style: 'font-size:.82rem;color:#5e7592', text: fmtDate(x.created_at) }), h('p', { style: 'margin:6px 0 0', text: x.message.length > 140 ? x.message.slice(0, 140) + '...' : x.message })));
      });
    }).catch(function (err) { stats.innerHTML = ''; stats.appendChild(h('div', { class: 'empty', text: err.message })); });
  };

  PAGES.enquiries = function (root) {
    root.appendChild(head('Enquiries', 'Messages sent from the form on your website. Parents also get taken to WhatsApp, so you may have a chat there too.'));
    var tabs = h('div', { class: 'tabs' }), list = h('div'), rows = [], mode = 'all';
    root.appendChild(tabs); root.appendChild(list);
    function paint() {
      tabs.innerHTML = '';
      var un = rows.filter(function (r) { return !r.read; }).length;
      [['all', 'All', rows.length], ['unread', 'Unread', un]].forEach(function (t) {
        tabs.appendChild(h('button', { type: 'button', class: 'tab' + (mode === t[0] ? ' on' : ''), onclick: function () { mode = t[0]; paint(); } }, t[1], h('small', { text: t[2] })));
      });
      setUnread(un);
      list.innerHTML = '';
      var shown = rows.filter(function (r) { return mode === 'all' || !r.read; });
      if (!shown.length) list.appendChild(h('div', { class: 'empty', text: mode === 'unread' ? 'No unread enquiries.' : 'No enquiries yet.' }));
      shown.forEach(function (r) {
        list.appendChild(h('div', { class: 'card enq' + (r.read ? '' : ' unread') },
          h('h3', { text: r.parent }),
          h('div', { class: 'meta', text: fmtDate(r.created_at) + ' · ' + r.phone + (r.child ? ' · Child: ' + r.child : '') + (r.contact_pref ? ' · Prefers: ' + r.contact_pref : '') }),
          h('div', { class: 'msg', text: r.message }),
          h('div', { class: 'quick' },
            h('a', { class: 'btn btn-yellow btn-sm', href: waLink(r.phone), target: '_blank', rel: 'noopener', text: 'Reply on WhatsApp' }),
            h('a', { class: 'btn btn-light btn-sm', href: 'tel:' + String(r.phone).replace(/[^\d+]/g, ''), text: 'Call' }),
            h('button', { type: 'button', class: 'btn btn-light btn-sm', text: r.read ? 'Mark as unread' : 'Mark as read', onclick: function () {
              api('save', { table: 'enquiries', row: { id: r.id, read: !r.read } }).then(function () { r.read = !r.read; paint(); }).catch(fail);
            } }),
            h('button', { type: 'button', class: 'btn btn-ghost-danger btn-sm', text: 'Delete', onclick: function () {
              ask('Delete this enquiry?', 'This cannot be undone.').then(function (ok) {
                if (ok) api('remove', { table: 'enquiries', id: r.id }).then(function () { rows = rows.filter(function (x) { return x.id !== r.id; }); paint(); }).catch(fail);
              });
            } }))));
      });
    }
    list.appendChild(h('div', { class: 'loading', text: 'Loading...' }));
    api('list', { table: 'enquiries' }).then(function (r) { rows = r.rows || []; paint(); }).catch(function (e) { list.innerHTML = ''; list.appendChild(h('div', { class: 'empty', text: e.message })); });
  };

  PAGES.gallery = function (root) {
    root.appendChild(head('Photos & Videos', 'Upload photos and videos for the gallery on your website. Drag them in or tap the button. The website shows Photos and Videos tabs automatically once there is at least one of each.'));
    var items = [], tab = 'image';
    var queue = h('div', { class: 'queue' }), grid = h('div', { class: 'mgrid' }), tabs = h('div', { class: 'tabs' });
    var file = h('input', { type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime', hidden: true });
    var drop = h('div', { class: 'drop' },
      h('b', { text: 'Add photos or videos' }),
      h('p', { text: 'Photos: JPG, PNG or WebP (made smaller automatically). Videos: MP4 is best, up to 50 MB each.' }),
      h('button', { type: 'button', class: 'btn btn-yellow', text: 'Choose files', onclick: function () { file.click(); } }), file, queue);
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { startUploads(Array.prototype.slice.call(e.dataTransfer.files)); });
    file.addEventListener('change', function () { startUploads(Array.prototype.slice.call(file.files)); file.value = ''; });

    root.appendChild(drop);
    root.appendChild(h('div', { style: 'height:22px' }));
    root.appendChild(tabs); root.appendChild(grid);
    root.appendChild(h('div', { style: 'height:22px' }));
    root.appendChild(h('div', { id: 'galHead' }));
    $('#galHead', root).appendChild(settingsBlock(['gallery']));

    function startUploads(files) {
      var chain = Promise.resolve(), okCount = 0;
      files.forEach(function (f) {
        var isVid = /^video\//.test(f.type);
        if (!isVid && !/^image\//.test(f.type)) { toast(f.name + ' is not a photo or video.', 'bad'); return; }
        var bar = h('i'), st = h('span', { class: 'st', text: 'Waiting...' });
        var row = h('div', { class: 'q-row' }, h('span', { text: f.name }), st, h('div', { class: 'bar' }, bar));
        queue.appendChild(row);
        chain = chain.then(function () {
          st.textContent = 'Uploading...';
          return uploadFile(f, 'gallery', function (p) { bar.style.width = Math.round(p * 100) + '%'; st.textContent = Math.round(p * 100) + '%'; })
            .then(function (sig) {
              return api('save', { table: 'gallery_items', append: true, row: { media_type: sig.mediaType, url: sig.publicUrl, path: sig.path, caption: '', visible: true } });
            })
            .then(function () { row.classList.add('done'); bar.style.width = '100%'; st.textContent = 'Done'; okCount++; tab = isVid ? 'video' : 'image'; })
            .catch(function (e) { row.classList.add('fail'); st.textContent = e.message; });
        });
      });
      chain.then(function () { if (okCount) { toast(okCount + (okCount === 1 ? ' file' : ' files') + ' uploaded.', 'ok'); load(); } });
    }

    function paintTabs() {
      var p = items.filter(function (i) { return i.media_type !== 'video'; }).length;
      tabs.innerHTML = '';
      [['image', 'Photos', p], ['video', 'Videos', items.length - p]].forEach(function (t) {
        tabs.appendChild(h('button', { type: 'button', class: 'tab' + (tab === t[0] ? ' on' : ''), onclick: function () { tab = t[0]; paint(); } }, t[1], h('small', { text: t[2] })));
      });
    }
    function paint() {
      paintTabs();
      grid.innerHTML = '';
      var list = items.filter(function (i) { return (i.media_type === 'video') === (tab === 'video'); });
      if (!list.length) { grid.appendChild(h('div', { class: 'empty', style: 'grid-column:1/-1', text: tab === 'video' ? 'No videos yet. Upload one above.' : 'No photos yet. Upload some above.' })); return; }
      list.forEach(function (it, i) {
        var isVid = it.media_type === 'video';
        var pv = h('div', { class: 'pv' }, isVid
          ? h('video', { src: it.url + '#t=0.5', controls: true, preload: 'metadata', playsinline: true, muted: true })
          : h('img', { src: it.url, alt: it.caption || '', loading: 'lazy' }), h('span', { class: 'tag', text: isVid ? 'Video' : 'Photo' }));
        var cap = h('input', { type: 'text', value: it.caption || '', placeholder: 'Caption (optional)', 'aria-label': 'Caption' });
        cap.addEventListener('change', function () {
          api('save', { table: 'gallery_items', row: { id: it.id, caption: cap.value } }).then(function () { it.caption = cap.value; toast('Caption saved.', 'ok'); }).catch(fail);
        });
        var vis = h('input', { type: 'checkbox', checked: it.visible !== false });
        vis.addEventListener('change', function () {
          api('save', { table: 'gallery_items', row: { id: it.id, visible: vis.checked } }).then(function () { it.visible = vis.checked; paint(); }).catch(fail);
        });
        function mv(d) {
          var o = list[i + d]; if (!o) return;
          var a = it.sort_order, b = o.sort_order; if (a === b) b = a + d;
          api('reorder', { table: 'gallery_items', items: [{ id: it.id, sort_order: b }, { id: o.id, sort_order: a }] }).then(load).catch(fail);
        }
        grid.appendChild(h('div', { class: 'media' + (it.visible === false ? ' off' : '') }, pv,
          h('div', { class: 'body' }, cap,
            h('div', { class: 'row' }, h('label', { class: 'switch' }, vis, 'Show'), h('span', { class: 'sp' }),
              h('button', { type: 'button', class: 'icon-btn', title: 'Move earlier', 'aria-label': 'Move earlier', text: '\u2190', disabled: i === 0, onclick: function () { mv(-1); } }),
              h('button', { type: 'button', class: 'icon-btn', title: 'Move later', 'aria-label': 'Move later', text: '\u2192', disabled: i === list.length - 1, onclick: function () { mv(1); } })),
            h('button', { type: 'button', class: 'btn btn-ghost-danger btn-sm', text: 'Delete', onclick: function () {
              ask('Delete this ' + (isVid ? 'video' : 'photo') + '?', 'It will be removed from the website and from storage.').then(function (ok) {
                if (ok) api('remove', { table: 'gallery_items', id: it.id }).then(function () { toast('Deleted.'); return load(); }).catch(fail);
              });
            } }))));
      });
    }
    function load() {
      return api('list', { table: 'gallery_items' }).then(function (r) { items = r.rows || []; paint(); }).catch(function (e) { grid.innerHTML = ''; grid.appendChild(h('div', { class: 'empty', style: 'grid-column:1/-1', text: e.message })); });
    }
    load();
  };

  PAGES.homepage = function (root) {
    root.appendChild(head('Homepage & About', 'The words and pictures at the top of your website, your About section and the closing banner.'));
    root.appendChild(settingsBlock(['hero', 'about', 'guide', 'cta']));
  };
  PAGES.event = function (root) {
    root.appendChild(head("What's Happening", 'Promote an event, a fun day or an announcement.'));
    root.appendChild(settingsBlock(['event']));
  };
  PAGES.team = function (root) {
    root.appendChild(head('Teachers', 'The teacher posters shown on your website.'));
    root.appendChild(listEditor(LISTS.team));
    root.appendChild(settingsBlock(['teamHead']));
  };
  PAGES.fees = function (root) {
    root.appendChild(head('Fees & Banking', 'Update your fee table and bank details whenever they change.'));
    root.appendChild(settingsBlock(['feesHead']));
    root.appendChild(listEditor(LISTS.fees));
    root.appendChild(settingsBlock(['bank']));
  };
  PAGES.approach = function (root) {
    root.appendChild(head('Approach & Values', 'The four ideas that guide your days, and the "What we stand for" list.'));
    root.appendChild(settingsBlock(['approachHead']));
    root.appendChild(listEditor(LISTS.approach));
    root.appendChild(settingsBlock(['standHead']));
    root.appendChild(listEditor(LISTS.stand));
  };
  PAGES.faqs = function (root) {
    root.appendChild(head('FAQs', 'Questions parents often ask.'));
    root.appendChild(settingsBlock(['faqHead']));
    root.appendChild(listEditor(LISTS.faqs));
  };
  PAGES.contact = function (root) {
    root.appendChild(head('Contact & Footer', 'Phone numbers, email, address and footer text. These update everywhere on the website, including the buttons and the enquiry form.'));
    root.appendChild(settingsBlock(['phones', 'contactHead', 'footer']));
  };

  /* ---------- shell ---------- */
  var current = 'overview';
  function setUnread(n) {
    unread = n;
    var b = $('#nav [data-k="enquiries"] .badge');
    if (b) { b.textContent = n; b.hidden = !n; }
  }
  function buildNav() {
    var nav = $('#nav'); nav.innerHTML = '';
    NAV.forEach(function (n) {
      var btn = h('button', { type: 'button', 'data-k': n[0], onclick: function () { go(n[0]); closeSide(); } },
        h('span', { html: '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[n[2]] + '</svg>' }), n[1],
        n[0] === 'enquiries' ? h('span', { class: 'badge', hidden: !unread, text: String(unread) }) : null);
      nav.appendChild(btn);
    });
  }
  function go(key) {
    if (!PAGES[key]) key = 'overview';
    current = key;
    document.querySelectorAll('#nav button').forEach(function (b) {
      if (b.getAttribute('data-k') === key) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    view.innerHTML = '';
    PAGES[key](view);
    try { history.replaceState(null, '', '#' + key); } catch (e) {}
    window.scrollTo(0, 0);
  }
  function openSide() { $('#side').classList.add('open'); $('#scrim').classList.add('show'); $('#burger').setAttribute('aria-expanded', 'true'); }
  function closeSide() { $('#side').classList.remove('open'); $('#scrim').classList.remove('show'); $('#burger').setAttribute('aria-expanded', 'false'); }
  $('#burger').addEventListener('click', function () { $('#side').classList.contains('open') ? closeSide() : openSide(); });
  $('#scrim').addEventListener('click', closeSide);

  function showLogin(msg) {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
    $('#app').hidden = true; $('#login').hidden = false;
    $('#lErr').textContent = msg || '';
    $('#lEmail').focus();
  }
  function showApp() {
    $('#login').hidden = true; $('#app').hidden = false;
    buildNav();
    var start = (location.hash || '').replace('#', '');
    go(PAGES[start] ? start : 'overview');
    api('list', { table: 'enquiries' }).then(function (r) { setUnread((r.rows || []).filter(function (x) { return !x.read; }).length); }).catch(function () {});
  }

  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('#lBtn'); btn.disabled = true; $('#lErr').textContent = '';
    api('login', { email: $('#lEmail').value, password: $('#lPass').value }).then(function (r) {
      try { localStorage.setItem(TOKEN_KEY, r.token); } catch (x) {}
      $('#lPass').value = '';
      showApp();
    }).catch(function (err) { $('#lErr').textContent = err.message; }).then(function () { btn.disabled = false; });
  });
  $('#logout').addEventListener('click', function () { showLogin(''); });

  if (token()) {
    api('me').then(showApp).catch(function () { showLogin(''); });
  } else showLogin('');
})();
