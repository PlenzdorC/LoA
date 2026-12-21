(() => {
  'use strict';

  // ---------------------------------------------------------------- Helfer
  const STORE_KEY = 'manifest.v1';
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromKey = (k) => {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const fmtLong = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const fmtDate = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  const daysBetween = (a, b) => Math.round((new Date(b).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / 864e5);
  const fmtClock = (sec) => `${Math.floor(sec / 60)}:${pad(sec % 60)}`;

  const ICON = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="9" rx="2"/><rect x="13.5" y="3.5" width="7" height="5" rx="2"/><rect x="13.5" y="11.5" width="7" height="9" rx="2"/><rect x="3.5" y="15.5" width="7" height="5" rx="2"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h11a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z"/><path d="M5 16.5a3 3 0 0 1 3-3h11M9 8.5h6"/></svg>',
    target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    mark: '<svg class="hero-mark" viewBox="0 0 132 132" fill="none" stroke="#f3b76a" stroke-width="2.5" aria-hidden="true"><circle cx="66" cy="66" r="60" opacity=".22"/><circle cx="66" cy="66" r="43" opacity=".5"/><circle cx="66" cy="66" r="26" opacity=".85"/><circle cx="66" cy="66" r="10" fill="#f3b76a" stroke="none"/></svg>',
  };

  const FEELINGS = ['dankbar', 'frei', 'stolz', 'ruhig', 'lebendig', 'sicher', 'geliebt', 'erfüllt', 'leicht', 'stark'];
  const VIZ_DURATIONS = [
    { s: 68, label: '68 Sek.' },
    { s: 180, label: '3 Min.' },
    { s: 300, label: '5 Min.' },
  ];

  // ---------------------------------------------------------------- Zustand
  const defaults = () => ({
    version: 1,
    goal: null,
    days: {},
    archive: [],
    settings: { vizSeconds: 68, voice: false, morningTime: '07:00', eveningTime: '21:00', installHintDismissed: false },
  });

  function normalize(s) {
    const d = defaults();
    return { ...d, ...s, days: s.days || {}, archive: s.archive || [], settings: { ...d.settings, ...(s.settings || {}) } };
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) { /* beschädigte Daten: neu beginnen */ }
    return defaults();
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      toast('Speichern fehlgeschlagen – Speicher voll?');
    }
  }

  let state = load();
  let images = [];
  const ui = { tab: 'today', flow: null, done: null, lightbox: null, cleanup: null, shownDay: dayKey() };

  // Bilder liegen in IndexedDB, weil localStorage dafür zu klein ist.
  const db = (() => {
    let opening;
    const open = () =>
      (opening ||= new Promise((res, rej) => {
        const rq = indexedDB.open('manifest', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('images', { keyPath: 'id' });
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => rej(rq.error);
      }));
    const run = async (mode, fn) => {
      const conn = await open();
      return new Promise((res, rej) => {
        const tx = conn.transaction('images', mode);
        const rq = fn(tx.objectStore('images'));
        tx.oncomplete = () => res(rq && rq.result);
        tx.onerror = tx.onabort = () => rej(tx.error);
      });
    };
    return {
      all: () => run('readonly', (s) => s.getAll()),
      put: (v) => run('readwrite', (s) => s.put(v)),
      del: (id) => run('readwrite', (s) => s.delete(id)),
      clear: () => run('readwrite', (s) => s.clear()),
    };
  })();

  // ---------------------------------------------------------------- Auswertung
  const today = () => state.days[dayKey()] || {};
  const practiced = (k) => {
    const d = state.days[k];
    return !!(d && (d.morning || d.evening));
  };
  function streak() {
    const d = new Date();
    if (!practiced(dayKey(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (practiced(dayKey(d))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }
  function affirmationOfDay() {
    const list = state.goal.affirmations;
    const idx = Math.max(0, daysBetween(state.goal.createdAt, Date.now()));
    return list[idx % list.length];
  }
  function greeting() {
    const h = new Date().getHours();
    if (h < 5) return 'Gute Nacht';
    if (h < 11) return 'Guten Morgen';
    if (h < 18) return 'Guten Tag';
    return 'Guten Abend';
  }

  // ---------------------------------------------------------------- Ansichten
  function viewToday() {
    const g = state.goal;
    const t = today();
    const dayNo = daysBetween(g.createdAt, Date.now()) + 1;
    let countdown = '';
    if (g.date) {
      const left = daysBetween(Date.now(), fromKey(g.date));
      countdown = left > 1 ? `noch ${left} Tage` : left === 1 ? 'noch 1 Tag' : left === 0 ? 'Zieldatum: heute' : `Zieldatum war am ${fmtDate.format(fromKey(g.date))}`;
    }

    // Wochenleiste Montag–Sonntag
    const now = new Date();
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const letters = ['M', 'D', 'M', 'D', 'F', 'S', 'S'];
    const dots = letters
      .map((l, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        const k = dayKey(d);
        const day = state.days[k] || {};
        const cls = day.morning && day.evening ? 'done' : day.morning || day.evening ? 'half' : '';
        return `<span class="dot ${cls} ${k === dayKey() ? 'today' : ''}">${l}</span>`;
      })
      .join('');
    const st = streak();

    const eveningTime = new Date().getHours() >= 16;
    const morningPrimary = !t.morning && !(eveningTime && t.step);
    const eveningPrimary = !morningPrimary && !t.evening && eveningTime;

    const stepCard = t.step
      ? `<button class="ritual ${t.stepDone ? 'checked' : ''}" data-action="toggle-step" aria-pressed="${!!t.stepDone}">
          <span class="check">${ICON.check}</span>
          <span class="txt"><b>${esc(t.step)}</b><span>Dein Schritt heute</span></span>
        </button>`
      : `<button class="ritual" data-action="start" data-flow="step">
          <span class="check"></span>
          <span class="txt"><b>Schritt des Tages</b><span>Eine kleine Handlung in Richtung Ziel</span></span>
          <span class="state">Festlegen</span>
        </button>`;

    const iosSafari = /iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone;
    const installHint =
      iosSafari && !state.settings.installHintDismissed
        ? `<div class="card hint-banner">
            <p><b>Als App installieren:</b> Tippe in Safari auf das Teilen-Symbol und wähle „Zum Home-Bildschirm“.</p>
            <button class="icon-btn" data-action="dismiss-install" aria-label="Hinweis schließen">${ICON.close}</button>
          </div>`
        : '';

    return `
      <header class="top">
        <p class="eyebrow">${esc(fmtLong.format(new Date()))}</p>
        <h1>${greeting()}</h1>
      </header>
      ${installHint}
      <section class="goal-card">
        <p class="eyebrow">Mein Ziel · Tag ${dayNo}</p>
        <blockquote>${esc(affirmationOfDay())}</blockquote>
        <p class="meta">${esc(g.title)}${countdown ? ` · ${esc(countdown)}` : ''}</p>
      </section>
      <section class="week" aria-label="Diese Woche">
        <div class="week-days">${dots}</div>
        <p class="streak">${st ? `<b>${st}</b> ${st === 1 ? 'Tag' : 'Tage'} in Folge` : 'Heute beginnt deine Serie'}</p>
      </section>
      <section class="stack">
        <button class="ritual ${t.morning ? 'is-done' : ''} ${morningPrimary ? 'primary' : ''}" data-action="start" data-flow="morning">
          <span class="ico">${ICON.sun}</span>
          <span class="txt"><b>Morgenritual</b><span>Atmen · Affirmation · Visualisieren · Danken</span></span>
          <span class="state">${t.morning ? 'Erledigt' : 'ca. 4 Min.'}</span>
        </button>
        ${stepCard}
        <button class="ritual ${t.evening ? 'is-done' : ''} ${eveningPrimary ? 'primary' : ''}" data-action="start" data-flow="evening">
          <span class="ico">${ICON.moon}</span>
          <span class="txt"><b>Abendritual</b><span>Rückblick · Zeichen · Loslassen</span></span>
          <span class="state">${t.evening ? 'Erledigt' : 'ca. 2 Min.'}</span>
        </button>
      </section>`;
  }

  function viewVision() {
    const body = images.length
      ? `<div class="board">${images
          .map((im) => `<button data-action="open-image" data-id="${esc(im.id)}" aria-label="Bild ansehen"><img src="${im.data}" alt="" loading="lazy"></button>`)
          .join('')}</div>
         <button class="btn ghost block" data-action="add-images">Bilder hinzufügen</button>`
      : `<div class="empty">
          <p>Sammle hier Bilder, die sich nach deinem Ziel anfühlen. Sie begleiten dich auch beim Visualisieren.</p>
          <button class="btn primary" data-action="add-images">Bilder hinzufügen</button>
        </div>`;
    return `
      <header class="top">
        <p class="eyebrow">Vision Board</p>
        <h1>So sieht es aus, wenn es da ist</h1>
      </header>
      ${body}`;
  }

  function entryHtml(k, d) {
    const parts = [];
    const thanks = (d.morning?.gratitude || []).filter(Boolean);
    if (thanks.length) parts.push(`<div><dt>Dankbar für</dt><dd><ul>${thanks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></dd></div>`);
    if (d.step) parts.push(`<div><dt>Schritt ${d.stepDone ? '· gemacht' : '· offen'}</dt><dd>${esc(d.step)}</dd></div>`);
    if (d.evening?.signs) parts.push(`<div><dt>Zeichen</dt><dd>${esc(d.evening.signs)}</dd></div>`);
    if (d.evening?.closeness) parts.push(`<div><dt>Nähe zum Ziel</dt><dd>${d.evening.closeness} von 10</dd></div>`);
    if (!parts.length) parts.push('<div><dd class="muted">Ritual gemacht, nichts notiert.</dd></div>');
    return `<article class="card entry"><h3>${esc(fmtLong.format(fromKey(k)))}</h3><dl>${parts.join('')}</dl></article>`;
  }

  function viewJournal() {
    const keys = Object.keys(state.days).filter((k) => practiced(k) || state.days[k].step).sort().reverse();
    const stepsDone = keys.filter((k) => state.days[k].stepDone).length;
    const list = keys.length
      ? keys.map((k) => entryHtml(k, state.days[k])).join('')
      : `<div class="empty"><p>Hier sammelt sich, wofür du dankbar bist, was du getan hast und welche Zeichen dir begegnen.</p></div>`;
    return `
      <header class="top">
        <p class="eyebrow">Journal</p>
        <h1>Dein Weg bis hierher</h1>
      </header>
      <section class="stats">
        <div class="stat"><b>${keys.filter(practiced).length}</b><span>Tage geübt</span></div>
        <div class="stat"><b>${streak()}</b><span>in Folge</span></div>
        <div class="stat"><b>${stepsDone}</b><span>Schritte getan</span></div>
      </section>
      ${list}`;
  }

  function viewGoal() {
    const g = state.goal;
    const s = state.settings;
    const archive = state.archive.length
      ? `<section class="card">
          <h3>Erreichte Ziele</h3>
          <ul class="list-plain">${state.archive
            .map((a) => `<li>${esc(a.goal.title)} <span class="muted small">· ${esc(fmtDate.format(new Date(a.completedAt)))}</span></li>`)
            .join('')}</ul>
        </section>`
      : '';
    return `
      <header class="top">
        <p class="eyebrow">Mein Ziel</p>
        <h1>${esc(g.title)}</h1>
        <p class="muted small">Gesetzt am ${esc(fmtDate.format(new Date(g.createdAt)))}${g.date ? ` · Zieldatum ${esc(fmtDate.format(fromKey(g.date)))}` : ''}</p>
      </header>
      <section class="card">
        <h3>Affirmationen</h3>
        <ul class="list-plain aff-list">${g.affirmations.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
        ${g.feelings.length ? `<p class="muted small">Gefühl: ${esc(g.feelings.join(', '))}</p>` : ''}
        <div class="btn-row">
          <button class="btn ghost sm" data-action="start" data-flow="edit">Bearbeiten</button>
          <button class="btn ghost sm" data-action="complete-goal">Ziel erreicht</button>
        </div>
      </section>
      <section class="card">
        <h3>Erinnerungen</h3>
        <p class="muted small">Web-Apps dürfen auf dem iPhone nicht von sich aus klingeln. Deshalb legst du die Erinnerung als täglichen Kalendertermin an.</p>
        <div class="row time-row"><span class="grow">Morgenritual</span><input type="time" data-setting="morningTime" value="${esc(s.morningTime)}" aria-label="Uhrzeit Morgenritual"></div>
        <div class="row time-row"><span class="grow">Abendritual</span><input type="time" data-setting="eveningTime" value="${esc(s.eveningTime)}" aria-label="Uhrzeit Abendritual"></div>
        <button class="btn ghost sm" data-action="export-ics">Zum Kalender hinzufügen</button>
      </section>
      <section class="card">
        <h3>Datensicherung</h3>
        <p class="muted small">Alles bleibt nur auf diesem Gerät. Sichere deine Daten gelegentlich als Datei.</p>
        <div class="btn-row">
          <button class="btn ghost sm" data-action="export-backup">Sichern</button>
          <button class="btn ghost sm" data-action="import-backup">Wiederherstellen</button>
        </div>
      </section>
      ${archive}
      <section class="card">
        <h3>Worauf diese App setzt</h3>
        <p class="muted small">Wünschen allein bewegt nichts – Klarheit, Gefühl und tägliches Handeln schon. Die Rituale halten dein Ziel jeden Tag im Blick und stimmen dich darauf ein. Der Schritt des Tages sorgt dafür, dass du ihm auch wirklich näher kommst.</p>
      </section>`;
  }

  const TABS = [
    { id: 'today', label: 'Heute', icon: ICON.sun, view: viewToday },
    { id: 'vision', label: 'Vision', icon: ICON.board, view: viewVision },
    { id: 'journal', label: 'Journal', icon: ICON.book, view: viewJournal },
    { id: 'goal', label: 'Ziel', icon: ICON.target, view: viewGoal },
  ];

  // ---------------------------------------------------------------- Geführte Abläufe
  const chipsHtml = (selected) =>
    `<div class="chips" role="group" aria-label="Gefühle">${FEELINGS.map(
      (f) => `<button type="button" class="chip" data-action="toggle-feeling" data-value="${f}" aria-pressed="${selected.includes(f)}">${f}</button>`
    ).join('')}</div>`;

  const STEPS = {
    // ---- Einrichtung
    welcome: {
      center: true,
      nextLabel: 'Los geht’s',
      render: () => `
        ${ICON.mark}
        <h1>Manifest</h1>
        <p class="lead">Ein tägliches Ritual, das dich auf dein Ziel ausrichtet: klären, fühlen, danken, handeln.</p>`,
    },
    goal: {
      render: (d) => `
        <p class="eyebrow">Dein Ziel</p>
        <h2>Was willst du in dein Leben ziehen?</h2>
        <p class="lead">Konkret und positiv: das, was du willst – nicht das, was du loswerden möchtest.</p>
        <textarea id="f-title" maxlength="140" placeholder="z. B. Meine eigene Praxis eröffnen" aria-label="Dein Ziel">${esc(d.title)}</textarea>
        <p class="error" id="f-error"></p>`,
      collect(d, root) {
        d.title = $('#f-title', root).value.trim();
        if (!d.title) return 'Schreib dein Ziel in ein paar Worten auf.';
      },
    },
    affirm: {
      render: (d) => `
        <p class="eyebrow">Deine Affirmation</p>
        <h2>Formuliere es so, als wäre es schon wahr.</h2>
        <p class="lead">In der Gegenwart, in der Ich-Form: „Ich bin …“, „Ich habe …“, „Ich lebe …“.</p>
        <textarea id="f-aff" class="serif" maxlength="220" placeholder="Ich …" aria-label="Deine Affirmation">${esc(d.affirmation)}</textarea>
        <p class="error" id="f-error"></p>`,
      collect(d, root) {
        d.affirmation = $('#f-aff', root).value.trim();
        if (!d.affirmation) return 'Ein Satz genügt – du kannst ihn später ändern.';
      },
    },
    feel: {
      render: (d) => `
        <p class="eyebrow">Das Gefühl</p>
        <h2>Wie fühlt es sich an, wenn es wahr ist?</h2>
        <p class="lead">Wähle, was passt. Dieses Gefühl rufst du beim Visualisieren wach.</p>
        ${chipsHtml(d.feelings)}`,
    },
    date: {
      nextLabel: 'Ziel setzen',
      render: (d) => `
        <p class="eyebrow">Der Zeitpunkt</p>
        <h2>Bis wann soll es da sein?</h2>
        <p class="lead">Ein Datum gibt Richtung. Du kannst es auch offen lassen.</p>
        <input type="date" id="f-date" value="${esc(d.date)}" min="${dayKey()}" aria-label="Zieldatum">`,
      collect(d, root) {
        d.date = $('#f-date', root).value || '';
      },
    },

    // ---- Morgen
    breathe: {
      center: true,
      render: () => `
        <p class="eyebrow">Ankommen</p>
        <h2>Drei ruhige Atemzüge</h2>
        <div class="breath" id="breath"></div>
        <p class="breath-label" id="breathLabel" aria-live="polite">Einatmen</p>`,
      mount(d, root) {
        const label = $('#breathLabel', root);
        $('#breath', root).classList.add('run');
        const timers = [];
        for (let i = 0; i < 3; i++) {
          timers.push(setTimeout(() => (label.textContent = 'Einatmen'), i * 10000));
          timers.push(setTimeout(() => (label.textContent = 'Ausatmen'), i * 10000 + 4000));
        }
        timers.push(setTimeout(() => (label.textContent = 'Gut. Du bist da.'), 30000));
        return () => timers.forEach(clearTimeout);
      },
    },
    say: {
      center: true,
      render: (d) => `
        <p class="eyebrow">Affirmation</p>
        <p class="affirm">${esc(affirmationOfDay())}</p>
        <button class="say-btn ${d.said >= 3 ? 'full' : ''}" id="sayBtn" data-action="say" aria-label="Affirmation gesprochen">${Math.min(d.said, 3)} / 3</button>
        <p class="lead" id="sayHint">${d.said >= 3 ? 'Spür nach, wie es klingt.' : 'Sprich den Satz dreimal laut aus. Tippe nach jedem Mal.'}</p>`,
    },
    viz: {
      center: true,
      render: () => `
        <p class="eyebrow">Visualisieren</p>
        <h2>Sei für einen Moment schon dort.</h2>
        <div class="viz">
          <div class="viz-slide" id="vizSlide"></div>
          <svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-bg" cx="60" cy="60" r="56"/><circle class="ring-fg" id="vizRing" cx="60" cy="60" r="56" pathLength="100"/></svg>
          <div class="viz-center">
            <div class="viz-time" id="vizTime">${fmtClock(state.settings.vizSeconds)}</div>
            <button class="btn primary sm" id="vizBtn" data-action="viz-toggle">Start</button>
          </div>
        </div>
        <p class="prompt" id="vizPrompt" aria-live="polite">Mach es dir bequem. Wenn du startest, schließe die Augen.</p>
        <div class="chips" id="vizDurations" role="group" aria-label="Dauer">${VIZ_DURATIONS.map(
          (o) => `<button type="button" class="chip" data-action="viz-duration" data-value="${o.s}" aria-pressed="${state.settings.vizSeconds === o.s}">${o.label}</button>`
        ).join('')}</div>
        <label class="toggle"><input type="checkbox" data-setting="voice" ${state.settings.voice ? 'checked' : ''}> Anleitung vorlesen</label>`,
      mount(d, root) {
        const g = state.goal;
        const prompts = [
          'Schließe die Augen. Dein Ziel ist Wirklichkeit.',
          'Wo bist du gerade? Sieh dich um.',
          'Was hörst du? Wer ist bei dir?',
          'Was tust du als Erstes an diesem Tag?',
          g.feelings.length ? `Du fühlst dich ${g.feelings.join(', ')}. Wo im Körper spürst du das?` : 'Wo im Körper spürst du es? Lass das Gefühl größer werden.',
          'Sag innerlich: Danke. Es ist schon auf dem Weg.',
        ];
        const el = { time: $('#vizTime', root), ring: $('#vizRing', root), btn: $('#vizBtn', root), prompt: $('#vizPrompt', root), slide: $('#vizSlide', root), durs: $('#vizDurations', root) };
        let running = false, endAt = 0, total = 0, tick = null, slideTimer = null, lastPrompt = -1, audio = null, wake = null, slideIdx = 0;

        const speak = (text) => {
          if (!state.settings.voice || !('speechSynthesis' in window)) return;
          try {
            speechSynthesis.cancel();
            const u = new SpeechSynthesisUtterance(text);
            u.lang = 'de-DE';
            u.rate = 0.88;
            speechSynthesis.speak(u);
          } catch (e) { /* Sprachausgabe ist optional */ }
        };
        const chime = () => {
          if (!audio) return;
          try {
            audio.resume();
            const t0 = audio.currentTime + 0.05;
            [528, 792].forEach((freq, i) => {
              const osc = audio.createOscillator();
              const gain = audio.createGain();
              const t = t0 + i * 0.4;
              osc.frequency.value = freq;
              gain.gain.setValueAtTime(0.0001, t);
              gain.gain.exponentialRampToValueAtTime(0.2, t + 0.05);
              gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
              osc.connect(gain).connect(audio.destination);
              osc.start(t);
              osc.stop(t + 2.7);
            });
          } catch (e) { /* Ton ist optional */ }
        };
        const nextSlide = () => {
          if (!images.length) return;
          el.slide.classList.remove('show');
          setTimeout(() => {
            el.slide.style.backgroundImage = `url("${images[slideIdx++ % images.length].data}")`;
            el.slide.classList.add('show');
          }, 400);
        };
        const stop = (finished) => {
          running = false;
          clearInterval(tick);
          clearInterval(slideTimer);
          el.slide.classList.remove('show');
          if (wake) wake.release().catch(() => {});
          wake = null;
          el.durs.hidden = false;
          el.btn.hidden = finished;
          el.btn.textContent = 'Start';
          if (finished) {
            d.vizDone = true;
            el.time.textContent = 'Danke';
            el.ring.style.strokeDashoffset = 0;
            el.prompt.textContent = 'Öffne langsam die Augen. Nimm das Gefühl mit in den Tag.';
            chime();
            speak('Öffne langsam die Augen. Nimm das Gefühl mit in den Tag.');
          } else {
            if ('speechSynthesis' in window) speechSynthesis.cancel();
            el.time.textContent = fmtClock(state.settings.vizSeconds);
            el.ring.style.strokeDashoffset = 100;
            el.prompt.textContent = 'Mach es dir bequem. Wenn du startest, schließe die Augen.';
          }
        };
        const update = () => {
          const left = Math.max(0, endAt - Date.now());
          const done = 1 - left / (total * 1000);
          el.time.textContent = fmtClock(Math.ceil(left / 1000));
          el.ring.style.strokeDashoffset = 100 - done * 100;
          const idx = Math.min(prompts.length - 1, Math.floor(done * prompts.length));
          if (idx !== lastPrompt) {
            lastPrompt = idx;
            el.prompt.textContent = prompts[idx];
            speak(prompts[idx]);
          }
          if (left <= 0) stop(true);
        };
        const start = () => {
          running = true;
          total = state.settings.vizSeconds;
          endAt = Date.now() + total * 1000;
          lastPrompt = -1;
          el.btn.textContent = 'Beenden';
          el.durs.hidden = true;
          try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC && !audio) audio = new AC();
          } catch (e) { /* ohne Ton weiter */ }
          if (navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => (wake = w)).catch(() => {});
          update();
          tick = setInterval(update, 250);
          nextSlide();
          slideTimer = setInterval(nextSlide, 9000);
        };

        ui.viz = {
          toggle: () => (running ? stop(false) : start()),
          setDuration(sec) {
            if (running) return;
            state.settings.vizSeconds = sec;
            save();
            el.time.textContent = fmtClock(sec);
            el.durs.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(Number(c.dataset.value) === sec)));
          },
        };
        return () => {
          clearInterval(tick);
          clearInterval(slideTimer);
          if (wake) wake.release().catch(() => {});
          if ('speechSynthesis' in window) speechSynthesis.cancel();
          if (audio) setTimeout(() => audio.close().catch(() => {}), 3500);
          ui.viz = null;
        };
      },
    },
    thanks: {
      render: (d) => `
        <p class="eyebrow">Dankbarkeit</p>
        <h2>Wofür bist du heute dankbar?</h2>
        <p class="lead">Drei Dinge. Auch für das, was schon auf dem Weg zu dir ist.</p>
        <div class="stack">
          ${[0, 1, 2].map((i) => `<input type="text" class="f-thanks" maxlength="160" placeholder="Ich bin dankbar für …" value="${esc(d.gratitude[i] || '')}" aria-label="Dankbarkeit ${i + 1}" enterkeyhint="next">`).join('')}
        </div>`,
      collect(d, root) {
        d.gratitude = [...root.querySelectorAll('.f-thanks')].map((x) => x.value.trim());
      },
    },
    step: {
      nextLabel: 'Fertig',
      render: (d) => `
        <p class="eyebrow">Inspirierter Schritt</p>
        <h2>Was tust du heute für dein Ziel?</h2>
        <p class="lead">So klein, dass du es sicher machst. Zehn Minuten reichen.</p>
        <input type="text" id="f-step" maxlength="160" placeholder="z. B. Drei Räume online ansehen" value="${esc(d.step)}" aria-label="Dein Schritt heute" enterkeyhint="done">`,
      collect(d, root) {
        d.step = $('#f-step', root).value.trim();
      },
    },

    // ---- Abend
    stepcheck: {
      render: (d) => `
        <p class="eyebrow">Rückblick</p>
        <h2>Dein Schritt heute</h2>
        <p class="affirm">${esc(today().step)}</p>
        <div class="chips" role="group" aria-label="Schritt gemacht?">
          <button type="button" class="chip" data-action="set-stepdone" data-value="1" aria-pressed="${d.stepDone}">Gemacht</button>
          <button type="button" class="chip" data-action="set-stepdone" data-value="0" aria-pressed="${!d.stepDone}">Noch nicht</button>
        </div>
        <p class="lead">Auch „noch nicht“ ist in Ordnung. Morgen wählst du einen kleineren Schritt.</p>`,
    },
    signs: {
      render: (d) => `
        <p class="eyebrow">Zeichen</p>
        <h2>Was hat dir heute gezeigt, dass du auf dem Weg bist?</h2>
        <p class="lead">Begegnungen, Ideen, kleine Fortschritte, glückliche Zufälle.</p>
        <textarea id="f-signs" maxlength="600" placeholder="Heute ist mir aufgefallen …" aria-label="Zeichen des Tages">${esc(d.signs)}</textarea>`,
      collect(d, root) {
        d.signs = $('#f-signs', root).value.trim();
      },
    },
    close: {
      nextLabel: 'Tag abschließen',
      render: (d) => `
        <p class="eyebrow">Nähe</p>
        <h2>Wie nah fühlt sich dein Ziel heute an?</h2>
        <p class="scale-value" id="scaleValue">${d.closeness}</p>
        <input type="range" id="f-close" min="1" max="10" step="1" value="${d.closeness}" aria-label="Nähe zum Ziel von 1 bis 10">
        <div class="scale-ends"><span>weit weg</span><span>zum Greifen nah</span></div>`,
      mount(d, root) {
        const range = $('#f-close', root);
        const onInput = () => ($('#scaleValue', root).textContent = range.value);
        range.addEventListener('input', onInput);
        return () => range.removeEventListener('input', onInput);
      },
      collect(d, root) {
        d.closeness = Number($('#f-close', root).value);
      },
    },

    // ---- Ziel bearbeiten
    edit: {
      nextLabel: 'Speichern',
      render: (d) => `
        <p class="eyebrow">Ziel bearbeiten</p>
        <label class="field"><span>Dein Ziel</span><input type="text" id="f-title" maxlength="140" value="${esc(d.title)}"></label>
        <label class="field"><span>Affirmationen – eine pro Zeile. Sie wechseln täglich.</span><textarea id="f-affs" class="serif" maxlength="1200">${esc(d.affirmations)}</textarea></label>
        <div class="field"><p class="muted small" style="margin-bottom:6px">Gefühl</p>${chipsHtml(d.feelings)}</div>
        <label class="field"><span>Zieldatum (optional)</span><input type="date" id="f-date" value="${esc(d.date)}"></label>
        <p class="error" id="f-error"></p>`,
      collect(d, root) {
        d.title = $('#f-title', root).value.trim();
        d.affirmations = $('#f-affs', root).value;
        d.date = $('#f-date', root).value || '';
        if (!d.title) return 'Dein Ziel braucht einen Namen.';
        if (!d.affirmations.trim()) return 'Mindestens eine Affirmation.';
      },
    },
  };

  function startFlow(type) {
    const t = today();
    let steps, d;
    if (type === 'onboarding') {
      steps = ['welcome', 'goal', 'affirm', 'feel', 'date'];
      d = { title: '', affirmation: '', feelings: [], date: '' };
    } else if (type === 'morning') {
      steps = ['breathe', 'say', 'viz', 'thanks', 'step'];
      d = { said: 0, vizDone: false, gratitude: [...(t.morning?.gratitude || [])], step: t.step || '' };
    } else if (type === 'evening') {
      steps = [...(t.step ? ['stepcheck'] : []), 'signs', 'close'];
      d = { stepDone: !!t.stepDone, signs: t.evening?.signs || '', closeness: t.evening?.closeness || 5 };
    } else if (type === 'step') {
      steps = ['step'];
      d = { step: t.step || '' };
    } else if (type === 'edit') {
      const g = state.goal;
      steps = ['edit'];
      d = { title: g.title, affirmations: g.affirmations.join('\n'), feelings: [...g.feelings], date: g.date || '' };
    } else return;
    ui.flow = { type, steps, i: 0, d };
    render();
  }

  function finishFlow() {
    const { type, d } = ui.flow;
    const k = dayKey();
    ui.flow = null;
    if (type === 'onboarding') {
      state.goal = { title: d.title, affirmations: [d.affirmation], feelings: d.feelings, date: d.date, createdAt: Date.now() };
      ui.tab = 'today';
      ui.done = {
        title: 'Dein Ziel steht.',
        text: 'Ab jetzt richtest du dich jeden Tag darauf aus: morgens ein paar Minuten, abends ein kurzer Rückblick.',
        cta: 'Erstes Ritual starten',
        next: 'morning',
      };
    } else if (type === 'morning') {
      const day = (state.days[k] ||= {});
      day.morning = { doneAt: Date.now(), gratitude: d.gratitude.filter(Boolean), said: d.said, visualized: d.vizDone };
      if (d.step) day.step = d.step;
      const n = streak();
      ui.done = {
        title: 'Du bist ausgerichtet.',
        text: `${n > 1 ? `${n} Tage in Folge. ` : ''}${day.step ? `Dein Schritt heute: ${day.step}` : 'Geh mit diesem Gefühl in den Tag.'}`,
        cta: 'Fertig',
      };
    } else if (type === 'evening') {
      const day = (state.days[k] ||= {});
      day.evening = { doneAt: Date.now(), signs: d.signs, closeness: d.closeness };
      if (day.step) day.stepDone = d.stepDone;
      ui.done = { title: 'Lass jetzt los.', text: 'Du hast deinen Teil getan. Morgen geht es weiter.', cta: 'Gute Nacht' };
    } else if (type === 'step') {
      if (d.step) (state.days[k] ||= {}).step = d.step;
    } else if (type === 'edit') {
      Object.assign(state.goal, {
        title: d.title,
        affirmations: d.affirmations.split('\n').map((x) => x.trim()).filter(Boolean),
        feelings: d.feelings,
        date: d.date,
      });
      toast('Gespeichert');
    }
    save();
    render();
  }

  function flowHtml() {
    const f = ui.flow;
    const step = STEPS[f.steps[f.i]];
    const last = f.i === f.steps.length - 1;
    const closable = !!state.goal;
    const dots = f.steps.length > 1 ? f.steps.map((_, i) => `<i class="${i <= f.i ? 'on' : ''}"></i>`).join('') : '';
    return `
      <div class="flow">
        <header class="flow-top">
          ${closable ? `<button class="icon-btn" data-action="flow-close" aria-label="Schließen">${ICON.close}</button>` : '<span class="spacer"></span>'}
          <div class="dots" aria-hidden="true">${dots}</div>
          <span class="spacer"></span>
        </header>
        <section class="flow-body ${step.center ? 'center' : ''}" id="flowBody">${step.render(f.d)}</section>
        <footer class="flow-foot">
          ${f.i > 0 ? '<button class="btn ghost" data-action="flow-back">Zurück</button>' : ''}
          <button class="btn primary" data-action="flow-next">${step.nextLabel || (last ? 'Fertig' : 'Weiter')}</button>
        </footer>
      </div>`;
  }

  function doneHtml() {
    const d = ui.done;
    return `
      <div class="flow">
        <header class="flow-top"></header>
        <section class="flow-body center">
          ${ICON.mark}
          <h1>${esc(d.title)}</h1>
          <p class="lead">${esc(d.text)}</p>
        </section>
        <footer class="flow-foot" style="flex-direction:column">
          <button class="btn primary" data-action="done-ok">${esc(d.cta)}</button>
          ${d.next ? '<button class="btn ghost" data-action="done-later">Später</button>' : ''}
        </footer>
      </div>`;
  }

  // ---------------------------------------------------------------- Rendern
  function render() {
    if (ui.cleanup) {
      ui.cleanup();
      ui.cleanup = null;
    }
    const app = $('#app');
    ui.shownDay = dayKey();
    if (!state.goal && !ui.flow && !ui.done) {
      startFlow('onboarding');
      return;
    }
    if (ui.flow) {
      app.innerHTML = flowHtml();
      const step = STEPS[ui.flow.steps[ui.flow.i]];
      if (step.mount) ui.cleanup = step.mount(ui.flow.d, $('#flowBody')) || null;
      window.scrollTo(0, 0);
      return;
    }
    if (ui.done) {
      app.innerHTML = doneHtml();
      window.scrollTo(0, 0);
      return;
    }
    const tab = TABS.find((t) => t.id === ui.tab) || TABS[0];
    const lightbox = ui.lightbox && images.find((im) => im.id === ui.lightbox);
    app.innerHTML = `
      <main class="view">${tab.view()}</main>
      <div class="tabbar"><nav aria-label="Hauptnavigation">${TABS.map(
        (t) => `<button class="tab" data-action="tab" data-tab="${t.id}" ${t.id === tab.id ? 'aria-current="page"' : ''}>${t.icon}<span>${t.label}</span></button>`
      ).join('')}</nav></div>
      ${
        lightbox
          ? `<div class="lightbox" role="dialog" aria-label="Bild">
              <div class="row"><button class="icon-btn" data-action="close-image" aria-label="Schließen">${ICON.close}</button>
              <button class="btn danger sm" data-action="delete-image">Löschen</button></div>
              <div class="pic"><img src="${lightbox.data}" alt=""></div>
            </div>`
          : ''
      }`;
  }

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  // ---------------------------------------------------------------- Dateien
  async function shareOrDownload(name, type, text) {
    const file = new File([text], name, { type });
    // Als installierte App funktioniert auf dem iPhone nur das Teilen-Menü zuverlässig.
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  function buildIcs() {
    const s = state.settings;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const day = dayKey().replace(/-/g, '');
    const event = (id, time, title) => [
      'BEGIN:VEVENT',
      `UID:manifest-${id}@manifest.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${day}T${time.replace(':', '')}00`,
      'DURATION:PT5M',
      'RRULE:FREQ=DAILY',
      `SUMMARY:${title}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${title}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    ];
    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Manifest//Rituale//DE',
      'CALSCALE:GREGORIAN',
      ...event('morgen', s.morningTime, 'Morgenritual – Manifest'),
      ...event('abend', s.eveningTime, 'Abendritual – Manifest'),
      'END:VCALENDAR',
    ].join('\r\n');
  }

  function loadImageFile(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const max = 1200;
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        rej(new Error('Bild konnte nicht gelesen werden'));
      };
      img.src = url;
    });
  }

  async function addImages(files) {
    let failed = 0;
    for (const file of files) {
      try {
        const rec = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, data: await loadImageFile(file), createdAt: Date.now() };
        await db.put(rec);
        images.push(rec);
      } catch (e) {
        failed++;
      }
    }
    if (failed) toast(failed === 1 ? 'Ein Bild konnte nicht gespeichert werden' : `${failed} Bilder konnten nicht gespeichert werden`);
    render();
  }

  async function importBackup(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch (e) {
      return toast('Das ist keine gültige Sicherung');
    }
    if (!data || data.app !== 'manifest' || !data.state) return toast('Das ist keine gültige Sicherung');
    if (!confirm('Aktuelle Daten durch die Sicherung ersetzen?')) return;
    state = normalize(data.state);
    save();
    try {
      await db.clear();
      images = Array.isArray(data.images) ? data.images.filter((im) => im && im.id && typeof im.data === 'string' && im.data.startsWith('data:image/')) : [];
      for (const im of images) await db.put(im);
    } catch (e) {
      toast('Bilder konnten nicht wiederhergestellt werden');
    }
    ui.flow = ui.done = null;
    ui.tab = 'today';
    render();
    toast('Wiederhergestellt');
  }

  // ---------------------------------------------------------------- Aktionen
  const actions = {
    tab(el) {
      ui.tab = el.dataset.tab;
      render();
      window.scrollTo(0, 0);
    },
    start(el) {
      startFlow(el.dataset.flow);
    },
    'flow-next'() {
      const f = ui.flow;
      const step = STEPS[f.steps[f.i]];
      const err = step.collect && step.collect(f.d, $('#flowBody'));
      if (err) {
        const box = $('#f-error');
        if (box) box.textContent = err;
        return;
      }
      if (f.i < f.steps.length - 1) {
        f.i++;
        render();
      } else finishFlow();
    },
    'flow-back'() {
      const f = ui.flow;
      const step = STEPS[f.steps[f.i]];
      if (step.collect) step.collect(f.d, $('#flowBody'));
      f.i--;
      render();
    },
    'flow-close'() {
      ui.flow = null;
      render();
    },
    'done-ok'() {
      const next = ui.done.next;
      ui.done = null;
      if (next) startFlow(next);
      else render();
    },
    'done-later'() {
      ui.done = null;
      render();
    },
    'toggle-feeling'(el) {
      const list = ui.flow.d.feelings;
      const v = el.dataset.value;
      const i = list.indexOf(v);
      if (i >= 0) list.splice(i, 1);
      else list.push(v);
      el.setAttribute('aria-pressed', String(i < 0));
    },
    say(el) {
      const d = ui.flow.d;
      if (d.said >= 3) return;
      d.said++;
      el.textContent = `${d.said} / 3`;
      el.classList.remove('pulse');
      void el.offsetWidth;
      el.classList.add('pulse');
      if (d.said >= 3) {
        el.classList.add('full');
        $('#sayHint').textContent = 'Spür nach, wie es klingt.';
      }
    },
    'viz-toggle'() {
      if (ui.viz) ui.viz.toggle();
    },
    'viz-duration'(el) {
      if (ui.viz) ui.viz.setDuration(Number(el.dataset.value));
    },
    'set-stepdone'(el) {
      ui.flow.d.stepDone = el.dataset.value === '1';
      el.parentElement.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === el)));
    },
    'toggle-step'() {
      const day = state.days[dayKey()];
      if (!day) return;
      day.stepDone = !day.stepDone;
      save();
      render();
    },
    'dismiss-install'() {
      state.settings.installHintDismissed = true;
      save();
      render();
    },
    'add-images'() {
      $('#pickImages').click();
    },
    'open-image'(el) {
      ui.lightbox = el.dataset.id;
      render();
    },
    'close-image'() {
      ui.lightbox = null;
      render();
    },
    async 'delete-image'() {
      if (!confirm('Dieses Bild vom Vision Board entfernen?')) return;
      const id = ui.lightbox;
      try {
        await db.del(id);
      } catch (e) { /* Eintrag war bereits weg */ }
      images = images.filter((im) => im.id !== id);
      ui.lightbox = null;
      render();
    },
    'complete-goal'() {
      if (!confirm(`„${state.goal.title}“ als erreicht markieren? Danach setzt du ein neues Ziel. Dein Journal wird mit dem Ziel archiviert.`)) return;
      state.archive.unshift({ goal: state.goal, completedAt: Date.now(), days: state.days });
      state.goal = null;
      state.days = {};
      save();
      ui.tab = 'today';
      render();
    },
    'export-ics'() {
      shareOrDownload('manifest-rituale.ics', 'text/calendar', buildIcs());
    },
    'export-backup'() {
      const data = JSON.stringify({ app: 'manifest', exportedAt: new Date().toISOString(), state, images });
      shareOrDownload(`manifest-sicherung-${dayKey()}.json`, 'application/json', data);
    },
    'import-backup'() {
      $('#pickBackup').click();
    },
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const fn = actions[el.dataset.action];
    if (fn) fn(el, e);
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'pickImages') {
      const files = [...el.files];
      el.value = '';
      if (files.length) addImages(files);
    } else if (el.id === 'pickBackup') {
      const file = el.files[0];
      el.value = '';
      if (file) importBackup(file);
    } else if (el.dataset.setting) {
      const key = el.dataset.setting;
      const value = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'time' && !value) return;
      state.settings[key] = value;
      save();
    }
  });

  // Enter springt im Formular weiter statt nichts zu tun.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !ui.flow || e.target.tagName !== 'INPUT' || e.isComposing) return;
    const fields = [...document.querySelectorAll('#flowBody input[type="text"]')];
    const i = fields.indexOf(e.target);
    if (i < 0) return;
    e.preventDefault();
    if (i < fields.length - 1) fields[i + 1].focus();
    else {
      e.target.blur();
      actions['flow-next']();
    }
  });

  // Nach Mitternacht oder beim Zurückkehren in die App den neuen Tag zeigen.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !ui.flow && !ui.done && ui.shownDay !== dayKey()) render();
  });

  // ---------------------------------------------------------------- Start
  render();
  db.all()
    .then((list) => {
      images = list.sort((a, b) => a.createdAt - b.createdAt);
      if (!ui.flow && !ui.done && ui.tab === 'vision') render();
    })
    .catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
