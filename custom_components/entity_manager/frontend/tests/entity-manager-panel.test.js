/**
 * Entity Manager Panel – Vitest unit tests
 *
 * Run:  npm test
 *
 * The vitest.setup.js file evals entity-manager-panel.js into the jsdom window
 * before these tests run, so customElements.get('entity-manager-panel') works.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mockHass = {
  callWS: vi.fn().mockResolvedValue({}),
  states: {
    'light.living_room': {
      entity_id: 'light.living_room',
      state: 'on',
      attributes: { friendly_name: 'Living Room Light' },
      last_changed: new Date(Date.now() - 60_000).toISOString(),
      last_updated: new Date(Date.now() - 60_000).toISOString(),
    },
  },
  auth: { data: { hassUrl: 'http://localhost:8123' } },
};

// ---------------------------------------------------------------------------
// Panel instance factory
// ---------------------------------------------------------------------------

let Panel;

beforeAll(() => {
  Panel = customElements.get('entity-manager-panel');
  if (!Panel) throw new Error('entity-manager-panel not registered — check vitest.setup.js');
});

function makePanel() {
  const el = new Panel();
  // Bypass the setter to avoid triggering updateView() before the element is
  // connected to the DOM.
  el._hass = { ...mockHass, callWS: vi.fn().mockResolvedValue({}) };
  return el;
}

// ---------------------------------------------------------------------------
// _formatTimeDiff
// ---------------------------------------------------------------------------

describe('_formatTimeDiff(ms)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('returns "?" for null', () => {
    expect(el._formatTimeDiff(null)).toBe('?');
  });

  it('returns "?" for NaN', () => {
    expect(el._formatTimeDiff(NaN)).toBe('?');
  });

  it('formats seconds correctly', () => {
    expect(el._formatTimeDiff(5_000)).toBe('5s');
    expect(el._formatTimeDiff(59_000)).toBe('59s');
  });

  it('formats minutes correctly', () => {
    expect(el._formatTimeDiff(60_000)).toBe('1m');
    expect(el._formatTimeDiff(90_000)).toBe('1m');
    expect(el._formatTimeDiff(3_599_000)).toBe('59m');
  });

  it('formats hours correctly', () => {
    expect(el._formatTimeDiff(3_600_000)).toBe('1h');
    expect(el._formatTimeDiff(86_399_000)).toBe('23h');
  });

  it('formats days correctly', () => {
    expect(el._formatTimeDiff(86_400_000)).toBe('1 day');
    expect(el._formatTimeDiff(2 * 86_400_000)).toBe('2 days');
    // 7 days = 1 week (the function switches to weeks at 7+ days)
    expect(el._formatTimeDiff(7 * 86_400_000)).toBe('1 week');
  });
});

// ---------------------------------------------------------------------------
// _fmtAgo
// ---------------------------------------------------------------------------

describe('_fmtAgo(isoStr, fallback)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('returns default fallback "Never" for null', () => {
    expect(el._fmtAgo(null)).toBe('Never');
  });

  it('returns custom fallback for null', () => {
    expect(el._fmtAgo(null, 'Unknown')).toBe('Unknown');
  });

  it('returns "just now" or a time-ago string for a recent timestamp', () => {
    const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
    const result = el._fmtAgo(oneMinuteAgo);
    // Should be something like "1m ago" — not the fallback
    expect(result).not.toBe('Never');
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('contains "ago" suffix for past dates', () => {
    const tenMinutesAgo = new Date(Date.now() - 600_000).toISOString();
    expect(el._fmtAgo(tenMinutesAgo)).toContain('ago');
  });
});

// ---------------------------------------------------------------------------
// _escapeHtml / _escapeAttr
// ---------------------------------------------------------------------------

describe('_escapeHtml(str)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('escapes < and >', () => {
    expect(el._escapeHtml('<script>')).toBe('&lt;script&gt;');
  });

  it('escapes ampersand', () => {
    expect(el._escapeHtml('a & b')).toBe('a &amp; b');
  });

  it('escapes double quotes', () => {
    expect(el._escapeHtml('"hello"')).toBe('&quot;hello&quot;');
  });

  it('passes through plain strings unchanged', () => {
    expect(el._escapeHtml('hello world')).toBe('hello world');
  });

  it('handles empty string', () => {
    expect(el._escapeHtml('')).toBe('');
  });
});

describe('_escapeAttr(str)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('escapes double quotes in attribute values', () => {
    const result = el._escapeAttr('say "hello"');
    expect(result).not.toContain('"');
  });

  it('handles plain strings', () => {
    expect(el._escapeAttr('sensor.temperature')).toBe('sensor.temperature');
  });
});

// ---------------------------------------------------------------------------
// _collGroup
// ---------------------------------------------------------------------------

describe('_collGroup(label, bodyHtml)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('returns a non-empty HTML string', () => {
    const html = el._collGroup('My Section', '<p>content</p>');
    expect(typeof html).toBe('string');
    expect(html.length).toBeGreaterThan(0);
  });

  it('includes the label text', () => {
    const html = el._collGroup('Automations (5)', '<div>body</div>');
    expect(html).toContain('Automations (5)');
  });

  it('includes the body HTML', () => {
    const html = el._collGroup('Label', '<span id="inner">content</span>');
    expect(html).toContain('id="inner"');
    expect(html).toContain('content');
  });

  it('includes the em-collapsible class for listener attachment', () => {
    const html = el._collGroup('Label', '<div></div>');
    expect(html).toContain('em-collapsible');
  });

  it('produces a collapse arrow element', () => {
    const html = el._collGroup('Label', '<div></div>');
    // Arrow is either .em-collapse-arrow or .em-collapsible-icon
    const hasArrow = html.includes('em-collapse-arrow') || html.includes('em-collapsible-icon');
    expect(hasArrow).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// _reAttachCollapsibles
// ---------------------------------------------------------------------------

describe('_reAttachCollapsibles(root, opts)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  function buildRoot(bodyDisplay = '') {
    const root = document.createElement('div');
    root.innerHTML = `
      <div class="em-collapsible">
        Header
        <span class="em-collapse-arrow"></span>
      </div>
      <div class="em-group-body" style="display:${bodyDisplay}">Body content</div>
    `;
    return root;
  }

  it('toggles body visibility on header click (hide)', () => {
    const root = buildRoot('');
    el._reAttachCollapsibles(root);

    const header = root.querySelector('.em-collapsible');
    const body = root.querySelector('.em-group-body');

    expect(body.style.display).toBe('');
    header.click();
    expect(body.style.display).toBe('none');
  });

  it('toggles body visibility on header click (show again)', () => {
    const root = buildRoot('');
    el._reAttachCollapsibles(root);

    const header = root.querySelector('.em-collapsible');
    const body = root.querySelector('.em-group-body');

    header.click(); // hide
    header.click(); // show
    expect(body.style.display).toBe('');
  });

  it('expands a collapsed body when { expand: true }', () => {
    const root = buildRoot('none');
    el._reAttachCollapsibles(root, { expand: true });
    const body = root.querySelector('.em-group-body');
    expect(body.style.display).toBe('');
  });

  it('resets arrow transform when { expand: true }', () => {
    const root = buildRoot('none');
    const arrow = root.querySelector('.em-collapse-arrow');
    arrow.style.transform = 'rotate(-90deg)';
    el._reAttachCollapsibles(root, { expand: true });
    expect(arrow.style.transform).toBe('');
  });

  it('respects a custom selector', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <div class="custom-toggle">Header</div>
      <div style="">Body</div>
      <div class="em-collapsible">Other</div>
      <div style="">Other body</div>
    `;
    el._reAttachCollapsibles(root, { selector: '.custom-toggle' });

    // Only the custom-toggle should have a click listener
    root.querySelector('.custom-toggle').click();
    expect(root.querySelector('div:nth-child(2)').style.display).toBe('none');
    // .em-collapsible should NOT be wired
    root.querySelector('.em-collapsible').click();
    expect(root.querySelector('div:nth-child(4)').style.display).toBe('');
  });
});

// ---------------------------------------------------------------------------
// _animateStatCounters — RAF cancellation guard
// ---------------------------------------------------------------------------

describe('_animateStatCounters()', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('cancels an existing RAF before starting a new animation', () => {
    const cancelSpy = vi.spyOn(global, 'cancelAnimationFrame');

    // Build a container with a .stat-value whose textContent is ≥ 2 (the early-return guard)
    // and a pre-existing _animRafId to trigger the cancellation path.
    const container = document.createElement('div');
    const stat = document.createElement('span');
    stat.className = 'stat-value';
    stat.textContent = '100'; // must be >= 2 to pass the isNaN/< 2 guard
    stat._animRafId = 42;     // simulate an in-progress animation
    container.appendChild(stat);

    el._animateStatCounters(container);

    expect(cancelSpy).toHaveBeenCalledWith(42);
    cancelSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// _triggerBadge — null vs undefined distinction
// ---------------------------------------------------------------------------

describe('_triggerBadge(item)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('returns "Never triggered" badge when last_triggered is explicitly null', () => {
    const html = el._triggerBadge({ last_triggered: null });
    expect(html).toContain('Never triggered');
    expect(html).toContain('em-never-triggered-badge');
  });

  it('does NOT return "Never triggered" when last_triggered is undefined (field absent)', () => {
    // Template sensors have no last_triggered field (undefined, not null)
    const html = el._triggerBadge({ triggered_by: undefined });
    expect(html).not.toContain('Never triggered');
  });

  it('returns human trigger badge for triggered_by="human"', () => {
    const item = { triggered_by: 'human', triggered_by_name: 'alice' };
    const html = el._triggerBadge(item);
    expect(html).toContain('alice');
    expect(html).not.toContain('Never triggered');
  });

  it('returns automation badge for triggered_by="automation"', () => {
    const html = el._triggerBadge({ triggered_by: 'automation' });
    expect(html).toContain('Automation');
    expect(html).not.toContain('Never triggered');
  });

  it('returns system/HA badge for unknown trigger type', () => {
    const html = el._triggerBadge({ triggered_by: 'system' });
    expect(html).toContain('HA');
    expect(html).not.toContain('Never triggered');
  });
});

// ---------------------------------------------------------------------------
// _attachDialogSearch — filtering and group hiding
// ---------------------------------------------------------------------------

describe('_attachDialogSearch(root)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  function buildSearchRoot(cards) {
    const root = document.createElement('div');
    root.innerHTML = `<input type="search" id="em-stat-search">`;
    const group = document.createElement('div');
    group.className = 'em-collapsible';
    root.appendChild(group);
    const body = document.createElement('div');
    body.className = 'em-group-body';
    root.appendChild(body);

    cards.forEach(({ id, name }) => {
      const card = document.createElement('div');
      card.className = 'em-mini-card';
      card.dataset.entityId = id;
      const nameEl = document.createElement('span');
      nameEl.className = 'entity-header-device';
      nameEl.textContent = name;
      card.appendChild(nameEl);
      body.appendChild(card);
    });
    return root;
  }

  it('adds the em-stat-search-input class to the input', () => {
    const root = buildSearchRoot([{ id: 'sensor.a', name: 'Sensor A' }]);
    el._attachDialogSearch(root);
    expect(root.querySelector('#em-stat-search').classList.contains('em-stat-search-input')).toBe(true);
  });

  it('hides cards whose entity_id does not match the search term', () => {
    const root = buildSearchRoot([
      { id: 'sensor.temperature', name: 'Temperature' },
      { id: 'light.kitchen', name: 'Kitchen Light' },
    ]);
    el._attachDialogSearch(root);
    const input = root.querySelector('#em-stat-search');
    input.value = 'temperature';
    input.dispatchEvent(new Event('input'));

    const cards = root.querySelectorAll('.em-mini-card');
    expect(cards[0].style.display).toBe(''); // matches
    expect(cards[1].style.display).toBe('none'); // does not match
  });

  it('shows all cards when search is cleared', () => {
    const root = buildSearchRoot([
      { id: 'sensor.foo', name: 'Foo' },
      { id: 'sensor.bar', name: 'Bar' },
    ]);
    el._attachDialogSearch(root);
    const input = root.querySelector('#em-stat-search');

    input.value = 'foo';
    input.dispatchEvent(new Event('input'));
    input.value = '';
    input.dispatchEvent(new Event('input'));

    root.querySelectorAll('.em-mini-card').forEach(card => {
      expect(card.style.display).not.toBe('none');
    });
  });

  it('hides group header when all cards in the group are hidden', () => {
    const root = buildSearchRoot([{ id: 'sensor.xyz', name: 'XYZ' }]);
    el._attachDialogSearch(root);
    const input = root.querySelector('#em-stat-search');
    input.value = 'no_match_at_all';
    input.dispatchEvent(new Event('input'));

    const body = root.querySelector('.em-group-body');
    expect(body.style.display).toBe('none');
  });

  it('does nothing when there is no #em-stat-search input', () => {
    const root = document.createElement('div'); // no search input
    expect(() => el._attachDialogSearch(root)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Bulk rename CSV: _parseCsv, _validateRenameCsv, _renameCsvText
// ---------------------------------------------------------------------------

describe('_parseCsv(text)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('splits comma rows with CRLF and trims cells', () => {
    expect(el._parseCsv('a, b ,c\r\nd,e,f\r\n')).toEqual([['a', 'b', 'c'], ['d', 'e', 'f']]);
  });

  it('strips a BOM and handles quoted delimiters, quotes and newlines', () => {
    expect(el._parseCsv('﻿x,"Eldhús, loft","say ""hi"""\ny,"two\nlines",z'))
      .toEqual([['x', 'Eldhús, loft', 'say "hi"'], ['y', 'two\nlines', 'z']]);
  });

  it('detects semicolon as the delimiter', () => {
    expect(el._parseCsv('a;b;Stofa, ljós\n')).toEqual([['a', 'b', 'Stofa, ljós']]);
  });

  it('honours an Excel sep= line', () => {
    expect(el._parseCsv('sep=;\na;b,c\n')).toEqual([['a', 'b,c']]);
  });

  it('returns no rows for empty input', () => {
    expect(el._parseCsv('')).toEqual([]);
  });
});

describe('_validateRenameCsv(rows, known)', () => {
  let el;
  const known = new Map([
    ['light.stofa', 'Stofa'],
    ['light.eldhus', 'Eldhús'],
    ['sensor.temp', ''],
  ]);
  beforeEach(() => { el = makePanel(); });
  const run = rows => el._validateRenameCsv(rows, known);

  it('skips the header, blank and comment rows', () => {
    const r = run([['old_entity_id', 'new_entity_id', 'display_name'], [''], ['# note'], ['light.stofa', 'light.lounge']]);
    expect(r.problems).toEqual([]);
    expect(r.changes).toEqual([{ old: 'light.stofa', new: 'light.lounge', name: null }]);
  });

  it('accepts a new ID without the domain', () => {
    expect(run([['light.stofa', 'lounge']]).changes[0].new).toBe('light.lounge');
  });

  it('drops unchanged rows and unchanged display names', () => {
    expect(run([['light.stofa', 'light.stofa', 'Stofa'], ['light.eldhus', '', '']]).changes).toEqual([]);
  });

  it('keeps a display-name-only change', () => {
    expect(run([['light.eldhus', 'light.eldhus', 'Eldhúsljós']]).changes)
      .toEqual([{ old: 'light.eldhus', new: 'light.eldhus', name: 'Eldhúsljós' }]);
  });

  it('rejects bad rows with a reason and 1-based row number', () => {
    const r = run([
      ['light.missing', 'light.x'],
      ['Light.Stofa', 'x'],
      ['light.stofa', 'switch.stofa'],
      ['light.stofa', 'light.Bad-Name'],
      ['light.stofa', 'light.eldhus'],
      ['sensor.temp', 'sensor.a'],
      ['light.eldhus', 'light.a'.replace('light', 'sensor')],
    ]);
    expect(r.changes).toEqual([{ old: 'sensor.temp', new: 'sensor.a', name: null }]);
    expect(r.problems.map(p => [p.row, p.reason])).toEqual([
      [1, 'Entity not found'],
      [2, 'Current entity ID is not valid'],
      [3, 'The domain cannot change'],
      [4, 'New entity ID is not valid — lowercase letters, digits and _ only'],
      [5, 'light.eldhus is already in use'],
      [7, 'The domain cannot change'],
    ]);
  });

  it('rejects duplicate sources and duplicate targets', () => {
    const r = run([['light.stofa', 'light.a'], ['light.stofa', 'light.b'], ['light.eldhus', 'light.a']]);
    expect(r.changes).toHaveLength(1);
    expect(r.problems.map(p => p.reason)).toEqual([
      'Entity is listed more than once',
      'Another row already renames to light.a',
    ]);
  });

  it('rejects a swap', () => {
    const r = run([['light.stofa', 'light.eldhus'], ['light.eldhus', 'light.stofa']]);
    expect(r.changes).toEqual([]);
    expect(r.problems).toHaveLength(2);
  });
});

describe('_renameCsvText(entityIds)', () => {
  it('writes a BOM, header and quoted display names that round-trip', () => {
    const el = makePanel();
    el._hass.states['light.q'] = { attributes: { friendly_name: 'Stofa, "aðal"' } };
    const text = el._renameCsvText(['light.living_room', 'light.q']);
    expect(text.startsWith('﻿old_entity_id,new_entity_id,display_name\r\n')).toBe(true);
    const rows = el._parseCsv(text);
    expect(rows[1]).toEqual(['light.living_room', 'light.living_room', 'Living Room Light']);
    expect(rows[2]).toEqual(['light.q', 'light.q', 'Stofa, "aðal"']);
    const known = new Map([['light.living_room', 'Living Room Light'], ['light.q', 'Stofa, "aðal"']]);
    expect(el._validateRenameCsv(rows, known).changes).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// File import / export helpers (work in the Companion apps too)
// ---------------------------------------------------------------------------

describe('_decodeImportText(bytes)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });
  const utf8 = s => new TextEncoder().encode(s);

  it('decodes UTF-8, keeping Icelandic letters', () => {
    expect(el._decodeImportText(utf8('light.a,light.b,Eldhúsljós þvottahús\r\n')))
      .toBe('light.a,light.b,Eldhúsljós þvottahús\r\n');
  });

  it('reads a BOM-prefixed export back through the CSV parser', () => {
    const text = el._decodeImportText(utf8('﻿old_entity_id,new_entity_id\r\nlight.a,light.b\r\n'));
    expect(el._parseCsv(text)).toEqual([['old_entity_id', 'new_entity_id'], ['light.a', 'light.b']]);
  });

  it('falls back to Windows-1252 for non-UTF-8 files from Excel', () => {
    // "Stofa ljós, gólf ð" in Windows-1252: ó = 0xF3, ð = 0xF0
    const bytes = new Uint8Array([...utf8('light.a,light.b,Stofa lj'), 0xf3, ...utf8('s g'), 0xf3, ...utf8('lf '), 0xf0]);
    expect(el._decodeImportText(bytes)).toBe('light.a,light.b,Stofa ljós gólf ð');
  });

  it('refuses an Excel workbook with a hint to save as CSV', () => {
    const xlsx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);
    expect(() => el._decodeImportText(xlsx)).toThrow(/Excel workbook.*CSV UTF-8/);
  });

  it('refuses an old .xls file', () => {
    const xls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(() => el._decodeImportText(xls)).toThrow(/\.xls/);
  });

  it('refuses other binary files', () => {
    expect(() => el._decodeImportText(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00]))).toThrow(/not a text file/);
  });
});

describe('_readImportText(file)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('reads a File as text', async () => {
    const file = new File(['light.a,light.b,Bílskúr'], 'rename.csv', { type: 'text/comma-separated-values' });
    await expect(el._readImportText(file)).resolves.toBe('light.a,light.b,Bílskúr');
  });

  it('reads a file whose reported type is not text/csv', async () => {
    const file = new File(['light.a,light.b'], 'rename.csv', { type: 'application/octet-stream' });
    await expect(el._readImportText(file)).resolves.toBe('light.a,light.b');
  });

  it('refuses files over 5 MB before reading them', async () => {
    const readSpy = vi.spyOn(el, '_readFileBytes');
    await expect(el._readImportText({ size: 6 * 1024 * 1024, name: 'big.csv' })).rejects.toThrow(/5 MB/);
    expect(readSpy).not.toHaveBeenCalled();
  });
});

describe('_pickFile(onFile)', () => {
  let el;
  let clickSpy;
  beforeEach(() => {
    el = makePanel();
    clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => {
    clickSpy.mockRestore();
    document.querySelectorAll('input.em-file-picker').forEach(i => i.remove());
  });

  const current = () => document.querySelector('input.em-file-picker');

  it('opens an unfiltered file input that is attached to the page', () => {
    el._pickFile(() => {});
    const input = current();
    expect(input).not.toBeNull();
    expect(input.type).toBe('file');
    expect(input.accept).toBe('');
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('passes the chosen file on and removes the input', () => {
    const onFile = vi.fn();
    el._pickFile(onFile);
    const input = current();
    const file = new File(['x'], 'a.csv');
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    expect(onFile).toHaveBeenCalledWith(file);
    expect(current()).toBeNull();
  });

  it('removes the input when the picker is cancelled', () => {
    const onFile = vi.fn();
    el._pickFile(onFile);
    current().dispatchEvent(new Event('cancel'));
    expect(current()).toBeNull();
    expect(onFile).not.toHaveBeenCalled();
  });

  it('replaces a picker left behind by an earlier call', () => {
    el._pickFile(() => {});
    el._pickFile(() => {});
    expect(document.querySelectorAll('input.em-file-picker')).toHaveLength(1);
  });
});

describe('_downloadFile(blob, filename)', () => {
  let el;
  beforeEach(() => {
    el = makePanel();
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:http://localhost/abc');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('clicks an attached link, removes it, and keeps the blob URL alive for 10 s', () => {
    let seen = null;
    const dispatchSpy = vi.spyOn(HTMLAnchorElement.prototype, 'dispatchEvent').mockImplementation(function () {
      seen = { href: this.getAttribute('href'), download: this.download, target: this.target, attached: document.body.contains(this) };
      return true;
    });
    el._downloadFile(new Blob(['a,b'], { type: 'text/csv' }), 'em-rename.csv');
    dispatchSpy.mockRestore();

    expect(seen).toEqual({ href: 'blob:http://localhost/abc', download: 'em-rename.csv', target: '_blank', attached: true });
    expect(document.querySelector('a[download="em-rename.csv"]')).toBeNull();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(9_999);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/abc');
  });
});

describe('_confirmReferencePreview(renameCount, preview)', () => {
  afterEach(() => document.querySelectorAll('.confirm-no').forEach(b => b.click()));

  it('pluralises counts correctly and lets long paths wrap', () => {
    const el = makePanel();
    const longPath = 'amira/snapshots/20260314_235710_automations.yaml';
    el._confirmReferencePreview(2, {
      total_replacements: 28,
      files_updated: [{ file: longPath, replacements: 27 }, { file: 'configuration.yaml', replacements: 1 }],
      manual_references: [{ file: '.storage/daily_brief_items', matches: 1 }, { file: '.storage/home_health_overview.frequency', matches: 481 }],
    });
    const text = document.body.textContent;
    expect(text).toContain('27 refs');
    expect(text).toContain('1 ref');
    expect(text).toContain('1 match');
    expect(text).toContain('481 matches');
    expect(text).not.toContain('matchs');
    const label = [...document.querySelectorAll('span')].find(s => s.textContent === longPath);
    expect(label.style.overflowWrap).toBe('anywhere');
    expect(parseFloat(label.style.minWidth)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Header filter pills
// ---------------------------------------------------------------------------

/** A panel with one device in Stofa (floor Efri hæð) and one loose entity in Eldhús. */
function makePillPanel() {
  const el = makePanel();
  el.deviceInfo = {
    dev_shelly: { area_id: 'stofa', connections: [['mac', 'aa:bb']], identifiers: [['shelly', 'x']] },
    dev_cloud: { area_id: null, connections: [], identifiers: [['cloudy', 'y']] },
  };
  el.areaLookup = new Map([
    ['stofa', { areaName: 'Stofa', floorName: 'Efri hæð' }],
    ['eldhus', { areaName: 'Eldhús', floorName: 'Neðri hæð' }],
  ]);
  el.entityAreaMap = new Map([['sensor.loose', 'eldhus']]);
  el.entityDeviceMap = new Map();
  el.entityLabelsMap = new Map([['switch.lamp', ['lbl_critical']]]);
  el.deviceLabelsMap = new Map([['dev_shelly', ['lbl_device']]]);
  el.areaLabelsMap = new Map([['stofa', ['lbl_downstairs']]]);
  el.labelLookup = new Map([
    ['lbl_critical', { name: 'Critical', color: 'red' }],
    ['lbl_device', { name: 'Device', color: null }],
  ]);
  return el;
}

const LAMP = { entity_id: 'switch.lamp', device_id: 'dev_shelly' };
const RSSI = { entity_id: 'sensor.rssi', device_id: 'dev_shelly', entity_category: 'diagnostic' };
const LOOSE = { entity_id: 'sensor.loose', device_id: null };

describe('_intgEntityAreaId(entity, deviceId)', () => {
  it('prefers the entity override, then the device area, else null', () => {
    const el = makePillPanel();
    expect(el._intgEntityAreaId(LAMP, 'dev_shelly')).toBe('stofa');
    expect(el._intgEntityAreaId(LOOSE, 'no_device')).toBe('eldhus');
    expect(el._intgEntityAreaId({ entity_id: 'sensor.nowhere' }, 'dev_cloud')).toBeNull();
  });

  it('lets an entity-level area override the device it belongs to', () => {
    const el = makePillPanel();
    el.entityAreaMap.set('switch.lamp', 'eldhus');
    expect(el._intgEntityAreaId(LAMP, 'dev_shelly')).toBe('eldhus');
  });
});

describe('_intgPillMatches(filter, entity, deviceId)', () => {
  let el;
  beforeEach(() => { el = makePillPanel(); });

  it('matches on category', () => {
    expect(el._intgPillMatches({ kind: 'cat', value: 'diagnostic' }, RSSI, 'dev_shelly')).toBe(true);
    expect(el._intgPillMatches({ kind: 'cat', value: 'diagnostic' }, LAMP, 'dev_shelly')).toBe(false);
    expect(el._intgPillMatches({ kind: 'cat', value: 'controls' }, LAMP, 'dev_shelly')).toBe(true);
  });

  it('matches on hardware type, never for entities with no device', () => {
    expect(el._intgPillMatches({ kind: 'hw', value: 'hardware' }, LAMP, 'dev_shelly')).toBe(true);
    expect(el._intgPillMatches({ kind: 'hw', value: 'cloud' }, LAMP, 'dev_shelly')).toBe(false);
    expect(el._intgPillMatches({ kind: 'hw', value: 'cloud' }, LOOSE, 'no_device')).toBe(false);
  });

  it('matches on area, with __none__ for entities that have none', () => {
    expect(el._intgPillMatches({ kind: 'area', value: 'stofa' }, LAMP, 'dev_shelly')).toBe(true);
    expect(el._intgPillMatches({ kind: 'area', value: 'eldhus' }, LOOSE, 'no_device')).toBe(true);
    expect(el._intgPillMatches({ kind: 'area', value: '__none__' }, LAMP, 'dev_shelly')).toBe(false);
    expect(el._intgPillMatches({ kind: 'area', value: '__none__' },
      { entity_id: 'sensor.nowhere' }, 'dev_cloud')).toBe(true);
  });

  it('matches on floor through the entity effective area', () => {
    expect(el._intgPillMatches({ kind: 'floor', value: 'Efri hæð' }, LAMP, 'dev_shelly')).toBe(true);
    expect(el._intgPillMatches({ kind: 'floor', value: 'Neðri hæð' }, LOOSE, 'no_device')).toBe(true);
    expect(el._intgPillMatches({ kind: 'floor', value: 'Efri hæð' },
      { entity_id: 'sensor.nowhere' }, 'dev_cloud')).toBe(false);
  });

  it('matches labels at entity, device and area scope alike', () => {
    expect(el._intgPillMatches({ kind: 'label', value: 'lbl_critical' }, LAMP, 'dev_shelly')).toBe(true);
    expect(el._intgPillMatches({ kind: 'label', value: 'lbl_device' }, RSSI, 'dev_shelly')).toBe(true);
    expect(el._intgPillMatches({ kind: 'label', value: 'lbl_downstairs' }, LAMP, 'dev_shelly')).toBe(true);
    expect(el._intgPillMatches({ kind: 'label', value: 'lbl_critical' }, RSSI, 'dev_shelly')).toBe(false);
  });

  it('keeps everything for an unknown filter kind', () => {
    expect(el._intgPillMatches({ kind: 'nonsense', value: 'x' }, LAMP, 'dev_shelly')).toBe(true);
  });
});

describe('_headerPill(scopeAttrs, activeFilter, kind, value, text, count, color)', () => {
  let el;
  beforeEach(() => { el = makePillPanel(); });

  it('marks only the matching pill active and carries kind, value and colour', () => {
    const active = [{ kind: 'area', value: 'stofa' }];
    const html = el._headerPill('data-integration="shelly"', active, 'area', 'stofa', 'Stofa', 4, 'var(--em-primary)');
    expect(html).toContain('integration-pill active');
    expect(html).toContain('data-pill-kind="area"');
    expect(html).toContain('data-pill-value="stofa"');
    expect(html).toContain('--pill-c:var(--em-primary)');
    expect(html).toContain('Stofa: 4');
    expect(html).toContain('Click to clear filter');

    const other = el._headerPill('data-integration="shelly"', active, 'area', 'eldhus', 'Eldhús', 2, 'var(--em-primary)');
    expect(other).not.toContain('active');
    expect(other).toContain('Click to filter');
  });

  it('escapes a value that would otherwise break out of the attribute', () => {
    const html = el._headerPill('data-device-id="d"', [], 'label', 'a"><script>x</script>', 'Odd', 1, 'red');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&quot;');
  });
});

describe('label pill colour', () => {
  it('uses the HA label colour, and the primary accent when a label has none', () => {
    const el = makePillPanel();
    expect(el._labelPillColor('lbl_critical')).toBe(el._labelColorCss('red'));
    expect(el._labelPillColor('lbl_device')).toBe('var(--em-primary)');
    expect(el._labelPillColor('lbl_unknown')).toBe('var(--em-primary)');
  });
});

describe('_pillMatchesAll(filters, entity, deviceId)', () => {
  let el;
  beforeEach(() => { el = makePillPanel(); });

  it('keeps everything when nothing is filtering', () => {
    expect(el._pillMatchesAll([], LAMP, 'dev_shelly')).toBe(true);
    expect(el._pillMatchesAll(undefined, LAMP, 'dev_shelly')).toBe(true);
  });

  it('ORs pills of the same kind', () => {
    const areas = [{ kind: 'area', value: 'stofa' }, { kind: 'area', value: 'eldhus' }];
    expect(el._pillMatchesAll(areas, LAMP, 'dev_shelly')).toBe(true);
    expect(el._pillMatchesAll(areas, LOOSE, 'no_device')).toBe(true);
    expect(el._pillMatchesAll(areas, { entity_id: 'sensor.nowhere' }, 'dev_cloud')).toBe(false);
  });

  it('ANDs pills of different kinds', () => {
    const diagnosticInStofa = [{ kind: 'cat', value: 'diagnostic' }, { kind: 'area', value: 'stofa' }];
    expect(el._pillMatchesAll(diagnosticInStofa, RSSI, 'dev_shelly')).toBe(true);
    // Right area, wrong category
    expect(el._pillMatchesAll(diagnosticInStofa, LAMP, 'dev_shelly')).toBe(false);
    // Right category, wrong area
    el.entityAreaMap.set('sensor.rssi', 'eldhus');
    expect(el._pillMatchesAll(diagnosticInStofa, RSSI, 'dev_shelly')).toBe(false);
  });
});

describe('_togglePillFilter(map, scope, kind, value)', () => {
  let el;
  beforeEach(() => { el = makePillPanel(); localStorage.clear(); });

  it('adds, stacks and removes, dropping the scope when the last pill goes', () => {
    const map = {};
    expect(el._togglePillFilter(map, 'shelly', 'area', 'stofa')).toBe(true);
    el._togglePillFilter(map, 'shelly', 'cat', 'diagnostic');
    expect(map.shelly).toEqual([{ kind: 'area', value: 'stofa' }, { kind: 'cat', value: 'diagnostic' }]);

    el._togglePillFilter(map, 'shelly', 'area', 'stofa');
    expect(map.shelly).toEqual([{ kind: 'cat', value: 'diagnostic' }]);

    expect(el._togglePillFilter(map, 'shelly', 'cat', 'diagnostic')).toBe(false);
    expect('shelly' in map).toBe(false);
  });

  it('persists both maps so filters survive a reload', () => {
    el._togglePillFilter(el.integrationHeaderFilter, 'shelly', 'label', 'lbl_critical');
    el._togglePillFilter(el.deviceHeaderFilter, 'dev_shelly', 'cat', 'sensors');

    expect(JSON.parse(localStorage.getItem('em-intg-pill-filters')))
      .toEqual({ shelly: [{ kind: 'label', value: 'lbl_critical' }] });
    expect(el._loadPillFilters('em-device-pill-filters'))
      .toEqual({ dev_shelly: [{ kind: 'cat', value: 'sensors' }] });
  });
});

describe('_loadPillFilters(key)', () => {
  beforeEach(() => localStorage.clear());

  it('survives junk in localStorage and drops malformed entries', () => {
    const el = makePillPanel();
    localStorage.setItem('em-intg-pill-filters', 'not json{');
    expect(el._loadPillFilters('em-intg-pill-filters')).toEqual({});

    localStorage.setItem('em-intg-pill-filters', JSON.stringify({
      good: [{ kind: 'area', value: 'stofa' }, { kind: 'area' }, null, 'nope'],
      empty: [],
      wrong: 'string',
    }));
    expect(el._loadPillFilters('em-intg-pill-filters'))
      .toEqual({ good: [{ kind: 'area', value: 'stofa' }] });
  });
});

describe('_filteredActionsHtml(entityIds)', () => {
  it('is empty with no filter, and names the count when there is one', () => {
    const el = makePillPanel();
    expect(el._filteredActionsHtml([])).toBe('');

    const html = el._filteredActionsHtml(['switch.lamp', 'sensor.rssi']);
    expect(html).toContain('Select 2 entities');
    expect(html).toContain('Enable 2 entities');
    expect(html).toContain('Disable 2 entities');
    expect(html).toContain('data-entity-ids="switch.lamp,sensor.rssi"');

    expect(el._filteredActionsHtml(['switch.lamp'])).toContain('Select 1 entity');
  });
});

describe('integration header pill counts', () => {
  it('counts entities on every pill, with devices only in the Hardware tooltip', () => {
    const el = makePillPanel();
    el.integrationHeaderFilter = {};
    el.expandedIntegrations = new Set();
    el.expandedDevices = new Set();
    el.selectedEntities = new Set();
    const html = el.renderIntegration({
      integration: 'shelly',
      devices: {
        dev_shelly: { entities: [LAMP, RSSI] },
        dev_cloud: { entities: [{ entity_id: 'sensor.cloudy' }] },
      },
    });
    // The hardware pill shows its 2 entities, not its 1 device
    expect(html).toMatch(/data-pill-value="hardware"[^>]*>[^<]*: 2</);
    expect(html).toMatch(/data-pill-value="cloud"[^>]*>[^<]*: 1</);
    // The device count lives in the tooltip
    expect(html).toContain('1 device • 2 entities');
    expect(html).toContain('1 device • 1 entity');
    // Categories count entities too: one switch, one sensor, one diagnostic.
    // Their labels carry an inline icon, so the count is matched loosely.
    expect(html).toMatch(/data-pill-value="controls"[\s\S]{0,400}?: 1</);
    expect(html).toMatch(/data-pill-value="diagnostic"[\s\S]{0,400}?: 1</);
  });
});

describe('integration header pill colours', () => {
  it('gives areas and floors the accent, and labels their own colour', () => {
    const el = makePillPanel();
    el.integrationHeaderFilter = {};
    el.expandedIntegrations = new Set();
    el.expandedDevices = new Set();
    el.selectedEntities = new Set();
    const html = el.renderIntegration({
      integration: 'shelly',
      devices: { dev_shelly: { entities: [LAMP, RSSI] } },
    });
    // Matches .device-area-chip in the Devices view, which is drawn in the accent
    expect(html).toMatch(/data-pill-value="stofa"[^>]*--pill-c:var\(--em-primary\)/);
    expect(html).toMatch(/data-pill-kind="floor"[^>]*--pill-c:var\(--em-primary\)/);
    // A label keeps its HA colour
    const red = el._labelColorCss('red');
    expect(html).toContain(`--pill-c:${red}`);
    // A label with no colour falls back to the accent
    expect(el._labelPillColor('lbl_device')).toBe('var(--em-primary)');
  });
});

describe('active filter summary and banner', () => {
  let el;
  beforeEach(() => {
    el = makePillPanel();
    el.integrationHeaderFilter = {};
    el.deviceHeaderFilter = {};
  });

  it('names each kind of filter in words', () => {
    expect(el._pillFilterLabel({ kind: 'area', value: 'stofa' })).toBe('Stofa');
    expect(el._pillFilterLabel({ kind: 'area', value: '__none__' })).toBe('No area');
    expect(el._pillFilterLabel({ kind: 'floor', value: 'Efri hæð' })).toBe('Efri hæð');
    expect(el._pillFilterLabel({ kind: 'label', value: 'lbl_critical' })).toBe('Critical');
    // The category label carries an inline icon; the chip wants words only
    expect(el._pillFilterLabel({ kind: 'cat', value: 'diagnostic' })).toBe('Diagnostic');
    expect(el._pillFilterLabel({ kind: 'cat', value: 'diagnostic' })).not.toContain('<');
  });

  it('is empty with no filters, and lists removable chips with a count when there are', () => {
    expect(el._filterSummaryHtml('data-integration="shelly"', [], 0, 12)).toBe('');

    const html = el._filterSummaryHtml(
      'data-integration="shelly"',
      [{ kind: 'cat', value: 'diagnostic' }, { kind: 'area', value: 'stofa' }],
      3,
      12,
    );
    expect(html).toContain('Diagnostic');
    expect(html).toContain('Stofa');
    expect(html).toContain('3 of 12 entities');
    expect(html).toContain('pill-clear-one');
    expect(html).toContain('pill-clear-scope');
  });

  it('counts pills and headers in the banner, and says nothing when clear', () => {
    expect(el._activeFiltersBannerHtml()).toBe('');

    el.integrationHeaderFilter = { shelly: [{ kind: 'cat', value: 'diagnostic' }] };
    el.deviceHeaderFilter = {
      dev_shelly: [{ kind: 'area', value: 'stofa' }, { kind: 'label', value: 'lbl_critical' }],
    };
    const banner = el._activeFiltersBannerHtml();
    expect(banner).toContain('3 pill filters active on 2 headers');
    expect(banner).toContain('pill-clear-all');

    el.deviceHeaderFilter = {};
    expect(el._activeFiltersBannerHtml()).toContain('1 pill filter active on 1 header');
  });
});
// ---------------------------------------------------------------------------
// Duplicate-name audit
// ---------------------------------------------------------------------------

/** A panel whose WS calls answer with the given registries. */
function makeAuditPanel(entities, devices) {
  const el = makePanel();
  el._hass.callWS = vi.fn(({ type }) =>
    Promise.resolve(type === 'config/device_registry/list' ? devices : entities));
  return el;
}

const DEVICES = [
  { id: 'dev_dish', name: 'Tafla B Gr.13 Uppþvottavél' },
  { id: 'dev_backup', name: 'Backup' },
  { id: 'dev_screen', name: 'Forstofa skjár app' },
  { id: 'dev_old', name: 'Forstofa skjár' },
];

describe('_nameWords and _startsWithWords', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('folds Icelandic the way the entity IDs are spelled', () => {
    expect(el._nameWords('Tafla B Gr.13 Uppþvottavél'))
      .toEqual(['tafla', 'b', 'gr', '13', 'uppthvottavel']);
    expect(el._nameWords('Baðherbergi Loftljós')).toEqual(['badherbergi', 'loftljos']);
  });

  it('matches whole words only', () => {
    expect(el._startsWithWords(['backup', 'manager', 'state'], ['backup'])).toBe(true);
    expect(el._startsWithWords(['backup', 'manager', 'state'], ['backup', 'manager'])).toBe(true);
    // The prefix must be whole words, not a substring: "back" is not "backup"
    expect(el._startsWithWords(['backup', 'manager'], ['back'])).toBe(false);
    expect(el._startsWithWords(['backup'], ['backup', 'manager'])).toBe(false);
    expect(el._startsWithWords(['anything'], [])).toBe(false);
  });
});

describe('_computeDuplicateNames()', () => {
  it('finds the device name repeated, and what the entity would become', async () => {
    const el = makeAuditPanel([
      {
        entity_id: 'sensor.tafla_b_gr_13_uppthvottavel_power',
        device_id: 'dev_dish',
        has_entity_name: true,
        name: null,
        original_name: 'Tafla B Gr.13 Uppþvottavél power',
      },
      {
        entity_id: 'binary_sensor.tafla_b_gr_13_uppthvottavel_cloud',
        device_id: 'dev_dish',
        has_entity_name: true,
        name: null,
        original_name: 'Cloud',
      },
    ], DEVICES);

    const { doubled, needName, mismatched } = await el._computeDuplicateNames();
    expect(doubled).toHaveLength(1);
    expect(doubled[0].entity_id).toBe('sensor.tafla_b_gr_13_uppthvottavel_power');
    expect(doubled[0].current).toBe('Tafla B Gr.13 Uppþvottavél Tafla B Gr.13 Uppþvottavél power');
    expect(doubled[0].suggested).toBe('Tafla B Gr.13 Uppþvottavél power');
    expect(doubled[0].remainder).toBe('power');
    expect(needName).toEqual([]);
    expect(mismatched).toEqual([]);
  });

  it('catches a one-word device name repeated, like HA core Backup', async () => {
    // Verified on live HA: friendly_name really is "Backup Backup Manager state"
    const el = makeAuditPanel([
      {
        entity_id: 'sensor.backup_backup_manager_state',
        device_id: 'dev_backup',
        has_entity_name: true,
        name: null,
        original_name: 'Backup Manager state',
      },
    ], DEVICES);

    const { doubled } = await el._computeDuplicateNames();
    expect(doubled).toHaveLength(1);
    expect(doubled[0].current).toBe('Backup Backup Manager state');
    expect(doubled[0].suggested).toBe('Backup Manager state');
  });

  it('does not flag a device name that is only a partial word', async () => {
    const el = makeAuditPanel([
      {
        entity_id: 'sensor.backpack_weight',
        device_id: 'dev_back',
        has_entity_name: true,
        name: null,
        original_name: 'Backpack weight',
      },
    ], [{ id: 'dev_back', name: 'Back' }]);

    const { doubled } = await el._computeDuplicateNames();
    expect(doubled).toEqual([]);
  });

  it('separates the ones with nothing left after the device name', async () => {
    const el = makeAuditPanel([
      {
        entity_id: 'switch.tafla_b_gr_13_uppthvottavel',
        device_id: 'dev_dish',
        has_entity_name: true,
        name: null,
        original_name: 'Tafla B Gr.13 Uppþvottavél',
      },
    ], DEVICES);

    const { doubled, needName } = await el._computeDuplicateNames();
    expect(doubled).toEqual([]);
    expect(needName).toHaveLength(1);
    expect(needName[0].suggested).toBe('');
  });

  it('reports entities carrying another device name, grouped by device', async () => {
    const el = makeAuditPanel([
      {
        entity_id: 'sensor.forstofa_skjar_battery',
        device_id: 'dev_screen',
        has_entity_name: false,
        name: null,
        original_name: 'Forstofa skjár battery',
      },
      {
        entity_id: 'sensor.forstofa_skjar_wifi',
        device_id: 'dev_screen',
        has_entity_name: false,
        name: null,
        original_name: 'Forstofa skjár wifi',
      },
    ], DEVICES);

    const { mismatched } = await el._computeDuplicateNames();
    expect(mismatched).toHaveLength(1);
    expect(mismatched[0].deviceName).toBe('Forstofa skjár app');
    expect(mismatched[0].groups).toEqual([['Forstofa skjár', 2]]);
  });

  it('ignores entities with no name and entities with no device', async () => {
    const el = makeAuditPanel([
      { entity_id: 'sensor.nameless', device_id: 'dev_dish', has_entity_name: true, name: null, original_name: null },
      { entity_id: 'sensor.loose', device_id: null, has_entity_name: false, name: 'Tafla B Gr.13 Uppþvottavél power', original_name: null },
    ], DEVICES);

    const { doubled, needName, mismatched } = await el._computeDuplicateNames();
    expect(doubled).toEqual([]);
    expect(needName).toEqual([]);
    expect(mismatched).toEqual([]);
  });
});

describe('_suggestEntityName(entity, deviceName)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('uses what is left of the object ID after the device part', () => {
    expect(el._suggestEntityName(
      { entity_id: 'sensor.tafla_h_gr_04_eldhus_power' }, 'Tafla H Gr.04 Eldhús',
    )).toBe('Tafla H Gr.04 Eldhús Power');
    expect(el._suggestEntityName(
      { entity_id: 'binary_sensor.tafla_h_gr_04_eldhus_restart_required' }, 'Tafla H Gr.04 Eldhús',
    )).toBe('Tafla H Gr.04 Eldhús Restart Required');
  });

  it('falls back to the domain when the entity is the device', () => {
    // A Shelly's main switch: object ID and device name are the same
    expect(el._suggestEntityName(
      { entity_id: 'switch.tafla_h_gr_04_eldhus' }, 'Tafla H Gr.04 Eldhús',
    )).toBe('Tafla H Gr.04 Eldhús Switch');
  });

  it('keeps the whole object ID when it does not start with the device name', () => {
    expect(el._suggestEntityName({ entity_id: 'sensor.loose_reading' }, 'Some Device'))
      .toBe('Some Device Loose Reading');
    // With no device there is nothing to carry
    expect(el._suggestEntityName({ entity_id: 'sensor.loose_reading' }, ''))
      .toBe('Loose Reading');
  });
});

describe('_entityNameLinesHtml(entity, state)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('shows the name as HA shows it, plus the entity name when it differs', () => {
    const html = el._entityNameLinesHtml(
      {
        entity_id: 'sensor.tafla_h_gr_04_eldhus_power',
        original_name: 'power',
        deviceName: 'Tafla H Gr.04 Eldhús',
      },
      { attributes: { friendly_name: 'Tafla H Gr.04 Eldhús power' } },
    );
    expect(html).toContain('>Name<');
    expect(html).toContain('Tafla H Gr.04 Eldhús power');
    expect(html).toContain('>Entity<');
    expect(html).not.toContain('entity-name-custom');
  });

  it('marks a name the user set, and drops the entity line when it only differs by case', () => {
    const html = el._entityNameLinesHtml(
      {
        entity_id: 'sensor.oven_power',
        original_name: 'Oven power',
        name: 'Oven Power',
        deviceName: 'Oven',
      },
      { attributes: { friendly_name: 'Oven Power' } },
    );
    expect(html).toContain('>Name<');
    expect(html).toContain('entity-name-custom');
    // "Oven power" and "Oven Power" are the same words — one line is enough
    expect(html).not.toContain('>Entity<');
  });

  it('offers a suggestion when the shown name reads the device twice', () => {
    const html = el._entityNameLinesHtml(
      {
        entity_id: 'switch.tafla_h_gr_04_eldhus',
        original_name: 'Tafla H Gr.04 Eldhús',
        deviceName: 'Tafla H Gr.04 Eldhús',
      },
      { attributes: { friendly_name: 'Tafla H Gr.04 Eldhús Tafla H Gr.04 Eldhús' } },
    );
    expect(html).toContain('>Suggested<');
    expect(html).toContain('em-name-suggest-btn');
    expect(html).toContain('data-suggestion="Tafla H Gr.04 Eldhús Switch"');
  });

  it('stops suggesting once the name is fixed', () => {
    // The display name starts with the device name ONCE, which is correct
    const html = el._entityNameLinesHtml(
      {
        entity_id: 'sensor.tafla_h_gr_03_bakaraofn_efri_current',
        original_name: 'Tafla H Gr.03 Bakaraofn efri current',
        name: 'Tafla H Gr.03 Bakaraofn efri Current',
        deviceName: 'Tafla H Gr.03 Bakaraofn efri',
      },
      { attributes: { friendly_name: 'Tafla H Gr.03 Bakaraofn efri Current' } },
    );
    expect(html).not.toContain('Suggested');
  });

  it('offers undo instead of a suggestion right after a rename', () => {
    el._recentRenames = new Map([['switch.lamp', { oldName: 'Lamp', newName: 'Hue Lamp' }]]);
    const html = el._entityNameLinesHtml(
      { entity_id: 'switch.lamp', original_name: 'Lamp', name: 'Hue Lamp', deviceName: 'Hue' },
      { attributes: { friendly_name: 'Hue Lamp' } },
    );
    expect(html).toContain('>Renamed<');
    expect(html).toContain('em-name-undo-btn');
    expect(html).toContain('Lamp');
    expect(html).not.toContain('Suggested');
  });

  it('offers nothing extra for an ordinary entity', () => {
    const html = el._entityNameLinesHtml(
      { entity_id: 'sensor.rssi', original_name: 'Signal strength', deviceName: 'Hue' },
      { attributes: { friendly_name: 'Hue Signal strength' } },
    );
    expect(html).not.toContain('Suggested');
  });
});

describe('_friendlyNamePreview(entityId, typedName)', () => {
  let el;
  beforeEach(() => {
    el = makePanel();
    el.data = [{
      integration: 'shelly',
      devices: {
        dev_oven: {
          entities: [{
            entity_id: 'sensor.tafla_h_gr_03_bakaraofn_efri_current',
            original_name: 'Tafla H Gr.03 Bakaraofn efri current',
            has_entity_name: true,
            device_id: 'dev_oven',
          }],
        },
      },
    }];
    el.deviceInfo = { dev_oven: { name: 'Tafla H Gr.03 Bakaraofn efri' } };
  });

  it('shows a typed name exactly as typed — HA does not add the device', () => {
    expect(el._friendlyNamePreview('sensor.tafla_h_gr_03_bakaraofn_efri_current', 'Current'))
      .toBe('Current');
  });

  it('falls back to device plus entity name when the field is empty', () => {
    expect(el._friendlyNamePreview('sensor.tafla_h_gr_03_bakaraofn_efri_current', ''))
      .toBe('Tafla H Gr.03 Bakaraofn efri Tafla H Gr.03 Bakaraofn efri current');
  });

  it('falls back to the entity ID when nothing is known', () => {
    expect(el._friendlyNamePreview('sensor.unknown', '')).toBe('sensor.unknown');
  });
});

describe('_awaitFriendlyName(entityId, expected)', () => {
  it('returns as soon as HA reports the new name', async () => {
    const el = makePanel();
    el._hass = { ...el._hass, states: { 'switch.lamp': { attributes: { friendly_name: 'Old' } } } };
    setTimeout(() => {
      el._hass = { ...el._hass, states: { 'switch.lamp': { attributes: { friendly_name: 'New name' } } } };
    }, 150);
    expect(await el._awaitFriendlyName('switch.lamp', 'New name', 2000)).toBe(true);
  });

  it('gives up rather than hanging when the state never arrives', async () => {
    const el = makePanel();
    el._hass = { ...el._hass, states: { 'switch.lamp': { attributes: { friendly_name: 'Old' } } } };
    expect(await el._awaitFriendlyName('switch.lamp', 'Never', 300)).toBe(false);
  });
});

describe('_deviceLineWorthShowing(entity, state)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('is hidden when the name already begins with the device name', () => {
    expect(el._deviceLineWorthShowing(
      { entity_id: 'sensor.oven_power', deviceName: 'Tafla H Gr.03 Bakaraofn efri' },
      { attributes: { friendly_name: 'Tafla H Gr.03 Bakaraofn efri Power' } },
    )).toBe(false);
  });

  it('is shown when the name says nothing about the device', () => {
    expect(el._deviceLineWorthShowing(
      { entity_id: 'sensor.oven_power', deviceName: 'Tafla H Gr.03 Bakaraofn efri' },
      { attributes: { friendly_name: 'Current' } },
    )).toBe(true);
  });
});

describe('_hasDoubledName(entityId, friendlyName)', () => {
  let el;
  beforeEach(() => {
    el = makePanel();
    el.data = [{
      integration: 'shelly',
      devices: {
        dev_eldhus: {
          entities: [
            { entity_id: 'sensor.tafla_h_gr_04_eldhus_power', device_id: 'dev_eldhus', original_name: 'Tafla H Gr.04 Eldhús power' },
            { entity_id: 'sensor.tafla_h_gr_04_eldhus_rssi', device_id: 'dev_eldhus', original_name: 'Signal strength' },
          ],
        },
      },
    }];
    el.deviceInfo = { dev_eldhus: { name: 'Tafla H Gr.04 Eldhús' } };
  });

  it('is true when the shown name repeats the device name', () => {
    expect(el._hasDoubledName(
      'sensor.tafla_h_gr_04_eldhus_power',
      'Tafla H Gr.04 Eldhús Tafla H Gr.04 Eldhús power',
    )).toBe(true);
  });

  it('is false for a name that says the device once, or not at all', () => {
    expect(el._hasDoubledName('sensor.tafla_h_gr_04_eldhus_power', 'Tafla H Gr.04 Eldhús power')).toBe(false);
    expect(el._hasDoubledName('sensor.tafla_h_gr_04_eldhus_rssi', 'Tafla H Gr.04 Eldhús Signal strength')).toBe(false);
  });

  it('is false when the entity has no device to repeat', () => {
    expect(el._hasDoubledName('sensor.unknown', 'Anything at all')).toBe(false);
  });
});

describe('_deviceSlug(name)', () => {
  it('slugifies a device name the way entity IDs are spelled', () => {
    const el = makePanel();
    expect(el._deviceSlug('Tafla H Gr.04 Eldhús')).toBe('tafla_h_gr_04_eldhus');
    expect(el._deviceSlug('Baðherbergi Loftljós')).toBe('badherbergi_loftljos');
    expect(el._deviceSlug('Þvottahús')).toBe('thvottahus');
  });
});

describe('_computeEntryTitleDrift(devices, entries)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('flags a title that no longer says what the device is called', () => {
    // The real case: entry titled when the Shelly was added in Nov 2024
    const drift = el._computeEntryTitleDrift(
      [{ id: 'dev_eldhus', name: 'Tafla H Gr.04 Eldhús', primary_config_entry: 'entry_4' }],
      [{ entry_id: 'entry_4', domain: 'shelly', title: 'Gr.4 Þvottavél' }],
    );
    expect(drift).toHaveLength(1);
    expect(drift[0].title).toBe('Gr.4 Þvottavél');
    expect(drift[0].suggested).toBe('Tafla H Gr.04 Eldhús');
  });

  it('accepts a title the device name contains, or the same name spelled differently', () => {
    const entries = [{ entry_id: 'e', domain: 'shelly', title: 'Uppþvottavél' }];
    // The device name carries the title inside it
    expect(el._computeEntryTitleDrift(
      [{ id: 'd', name: 'Tafla H Gr.05 Uppþvottavél', primary_config_entry: 'e' }], entries,
    )).toEqual([]);
    // Accents and þ are folded, so this is the same name
    expect(el._computeEntryTitleDrift(
      [{ id: 'd', name: 'uppthvottavel', primary_config_entry: 'e' }], entries,
    )).toEqual([]);
  });

  it('flags a title that names the same circuit differently', () => {
    // "Gr.5" vs "Gr.05", and the board is missing — worth reporting
    const drift = el._computeEntryTitleDrift(
      [{ id: 'd', name: 'Tafla H Gr.05 Uppþvottavél', primary_config_entry: 'e' }],
      [{ entry_id: 'e', domain: 'shelly', title: 'Gr.5 Uppþvottavél' }],
    );
    expect(drift).toHaveLength(1);
    expect(drift[0].suggested).toBe('Tafla H Gr.05 Uppþvottavél');
  });

  it('reports an entry with several devices but offers no name', () => {
    const drift = el._computeEntryTitleDrift(
      [
        { id: 'd1', name: 'Gólfhiti Stofa 1', primary_config_entry: 'e' },
        { id: 'd2', name: 'Gólfhiti Stofa 2', primary_config_entry: 'e' },
      ],
      [{ entry_id: 'e', domain: 'shelly', title: 'Gólfhiti stofa1' }],
    );
    expect(drift).toHaveLength(1);
    expect(drift[0].suggested).toBe('');
    expect(drift[0].devices).toHaveLength(2);
  });

  it('ignores entries with no device, and devices with no entry', () => {
    expect(el._computeEntryTitleDrift(
      [{ id: 'd', name: 'Some device' }],
      [{ entry_id: 'e', domain: 'shelly', title: 'Whatever' }],
    )).toEqual([]);
  });

  it('reads config_entries when primary_config_entry is absent', () => {
    const drift = el._computeEntryTitleDrift(
      [{ id: 'd', name: 'Baðherbergi innstunga', config_entries: ['e'] }],
      [{ entry_id: 'e', domain: 'shelly', title: 'shellyplug-s-B4D047' }],
    );
    expect(drift[0].suggested).toBe('Baðherbergi innstunga');
  });
});

describe('_commonObjectIdPrefix(entityIds)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('finds what a device shares across its entity IDs, cut at an underscore', () => {
    expect(el._commonObjectIdPrefix([
      'sensor.tafla_h_gr_04_eldhus_power',
      'sensor.tafla_h_gr_04_eldhus_energy',
      'binary_sensor.tafla_h_gr_04_eldhus_cloud',
    ])).toBe('tafla_h_gr_04_eldhus');
  });

  it('does not cut mid-word when two IDs share a partial segment', () => {
    // "power" and "powering" share "power", but the prefix must end at _
    expect(el._commonObjectIdPrefix([
      'sensor.oven_power',
      'binary_sensor.oven_powering',
    ])).toBe('oven');
  });

  it('gives nothing to go on for one entity or unrelated IDs', () => {
    expect(el._commonObjectIdPrefix(['sensor.only_one'])).toBe('');
    expect(el._commonObjectIdPrefix(['sensor.alpha', 'sensor.beta'])).toBe('');
  });
});

describe('_computeDuplicateNames() after a fix', () => {
  it('does not re-flag an entity whose display name was already fixed', async () => {
    // The live case: sensor.backup_backup_manager_state read "Backup Backup
    // Manager state"; after the fix HA holds name = "Backup Manager state",
    // which starts with the device name once and is correct.
    const el = makeAuditPanel([
      {
        entity_id: 'sensor.backup_backup_manager_state',
        device_id: 'dev_backup',
        has_entity_name: true,
        name: 'Backup Manager state',
        original_name: 'Backup Manager state',
      },
    ], DEVICES);

    const { doubled, needName } = await el._computeDuplicateNames();
    expect(doubled).toEqual([]);
    expect(needName).toEqual([]);
  });

  it('still flags it before the fix, and offers the name that ends the doubling', async () => {
    const el = makeAuditPanel([
      {
        entity_id: 'sensor.backup_backup_manager_state',
        device_id: 'dev_backup',
        has_entity_name: true,
        name: null,
        original_name: 'Backup Manager state',
      },
    ], DEVICES);

    const { doubled } = await el._computeDuplicateNames();
    expect(doubled).toHaveLength(1);
    expect(doubled[0].current).toBe('Backup Backup Manager state');
    expect(doubled[0].suggested).toBe('Backup Manager state');
  });

  it('leaves an entity alone once its own doubled name has been overridden', async () => {
    // has_entity_name with a doubled original_name, but a display name set
    const el = makeAuditPanel([
      {
        entity_id: 'sensor.tafla_b_gr_13_uppthvottavel_power',
        device_id: 'dev_dish',
        has_entity_name: true,
        name: 'Tafla B Gr.13 Uppþvottavél power',
        original_name: 'Tafla B Gr.13 Uppþvottavél power',
      },
    ], DEVICES);

    const { doubled } = await el._computeDuplicateNames();
    expect(doubled).toEqual([]);
  });
});


// ---------------------------------------------------------------------------
// Voice: _voiceFolded / _suggestVoiceAlias / _voiceResultHtml
// ---------------------------------------------------------------------------

describe('_voiceFolded(text)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('mirrors _folded_form in voice_assistant.py', () => {
    expect(el._voiceFolded('Eldhús Ljós')).toBe('eldhus ljos');
    expect(el._voiceFolded('Þvottahús')).toBe('thvottahus');
    expect(el._voiceFolded('Bílskúr Hurð')).toBe('bilskur hurd');
    expect(el._voiceFolded('Tafla B Gr.13 Uppþvottavél')).toBe('tafla b gr 13 uppthvottavel');
  });

  it('collapses separators and case', () => {
    expect(el._voiceFolded('  Living___Room  ')).toBe('living room');
  });
});

describe('_suggestVoiceAlias(name)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('turns an Icelandic name into something an English recogniser can hear', () => {
    expect(el._suggestVoiceAlias('Skrifstofa Loftljós')).toBe('office ceiling light');
    expect(el._suggestVoiceAlias('Eldhús Ljós')).toBe('kitchen light');
    expect(el._suggestVoiceAlias('Baðherbergi Loftljós')).toBe('bathroom ceiling light');
  });

  it('keeps words it does not know, so the alias stays specific', () => {
    expect(el._suggestVoiceAlias('Bílskúr Zigbee')).toBe('garage zigbee');
  });

  it('suggests nothing for a name that is already English', () => {
    expect(el._suggestVoiceAlias('Living Room Lamp')).toBe('');
    expect(el._suggestVoiceAlias('')).toBe('');
  });

  it('does not repeat a word the translation duplicates', () => {
    // "Eldhús ljós yfir vaski" → kitchen light over sink, not "light light"
    expect(el._suggestVoiceAlias('Eldhús Ljós yfir vaski')).toBe('kitchen light over sink');
  });
});

describe('_voiceResultHtml(result)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  it('warns when the wording would never reach Entity Manager', () => {
    const html = el._voiceResultHtml({
      intent: null, spoken: 'lamp', entity_id: 'switch.lamp', method: 'exact',
      matches: ['switch.lamp'], near_misses: [], error: null,
      entity: { name: 'Lamp', aliases: [], disabled: false, state: 'on' },
    });
    expect(html).toContain('No Entity Manager phrasing matches');
    expect(html).toContain('switch.lamp');
  });

  it('shows the near misses and what they scored when nothing matched', () => {
    const html = el._voiceResultHtml({
      intent: 'entity_manager_enable_entity', spoken: 'eldhus golfljos',
      entity_id: null, method: 'none', matches: [], error: 'I could not find an entity called eldhus golfljos',
      near_misses: [{ entity_id: 'light.eldhus_loftljos', score: 0.33 }], entity: null,
    });
    expect(html).toContain('light.eldhus_loftljos');
    expect(html).toContain('33% of your words');
    expect(html).toContain('could not find');
  });

  it('escapes what came back from the backend', () => {
    const html = el._voiceResultHtml({
      intent: null, spoken: '<img src=x onerror=alert(1)>', entity_id: null,
      method: 'none', matches: [], near_misses: [], error: '<script>bad()</script>', entity: null,
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});


describe('_voicePipelinesHtml(pipelines)', () => {
  let el;
  beforeEach(() => { el = makePanel(); });

  const LIST = {
    preferred_pipeline: 'p2',
    pipelines: [
      { id: 'p1', name: 'Ollama Conversation AllenPorter', stt_engine: 'stt.speech_to_phrase', language: 'en', conversation_engine: 'ollama' },
      { id: 'p2', name: 'Home Assistant Cloud', stt_engine: 'stt.home_assistant_cloud', language: 'en', conversation_engine: 'conversation.home_assistant' },
      { id: 'p3', name: 'Google íslenska', stt_engine: null, language: 'is', conversation_engine: 'conversation.home_assistant' },
    ],
  };

  it('warns that speech-to-phrase cannot fill the wildcard slot', () => {
    const html = el._voicePipelinesHtml(LIST);
    expect(html).toContain('cannot transcribe a free-text entity name');
  });

  it('warns about a pipeline running in another language', () => {
    expect(el._voicePipelinesHtml(LIST)).toContain('and the sentence file is English only');
  });

  it('marks the preferred pipeline and leaves a working one unwarned', () => {
    const html = el._voicePipelinesHtml(LIST);
    expect(html).toContain('preferred');
    const cloud = html.split('Home Assistant Cloud')[1].split('em-voice-pipeline')[0];
    expect(cloud).not.toContain('cannot transcribe');
  });

  it('says so when Assist pipelines are unavailable', () => {
    expect(el._voicePipelinesHtml(null)).toContain('not available on this install');
  });
});

describe('the Voice view', () => {
  function makeVoicePanel(callWS) {
    const el = makePanel();
    el._hass = { ...mockHass, callWS };
    const host = document.createElement('div');
    host.innerHTML = '<div id="content"></div>';
    el.content = host;
    return el;
  }

  it('renders the tab shell and the phrase tester', async () => {
    const el = makeVoicePanel(vi.fn().mockResolvedValue({}));
    await el._renderVoiceView();

    const view = el.content.querySelector('.em-inline-view[data-view="voice"]');
    expect(view).not.toBeNull();
    expect([...el.content.querySelectorAll('.em-voice-tab')].map(b => b.dataset.voiceTab))
      .toEqual(['test', 'aliases', 'status', 'exposure']);
    expect(el.content.querySelector('#em-voice-phrase')).not.toBeNull();
  });

  it('asks the backend and shows the resolved entity', async () => {
    const callWS = vi.fn().mockResolvedValue({
      phrase: 'enable entity lamp', intent: 'entity_manager_enable_entity', spoken: 'lamp',
      entity_id: 'switch.lamp', method: 'exact', matches: ['switch.lamp'],
      near_misses: [], error: null,
      entity: { entity_id: 'switch.lamp', name: 'Lamp', aliases: ['desk lamp'], disabled: false, state: 'on' },
    });
    const el = makeVoicePanel(callWS);
    await el._renderVoiceView();

    el.content.querySelector('#em-voice-phrase').value = 'enable entity lamp';
    el.content.querySelector('#em-voice-test-btn').click();
    await vi.waitFor(() => {
      expect(el.content.querySelector('#em-voice-result').innerHTML).toContain('switch.lamp');
    });

    expect(callWS).toHaveBeenCalledWith({
      type: 'entity_manager/resolve_voice_target',
      phrase: 'enable entity lamp',
    });
    const html = el.content.querySelector('#em-voice-result').innerHTML;
    expect(html).toContain('desk lamp');
    expect(html).toContain('Routes to');
  });

  it('suggests aliases only for entities that have none', async () => {
    const callWS = vi.fn().mockImplementation(({ type }) => {
      if (type === 'config/entity_registry/list') {
        return Promise.resolve([
          { entity_id: 'light.skrifstofa_loftljos', name: 'Skrifstofa Loftljós', aliases: [] },
          { entity_id: 'light.eldhus_ljos', name: 'Eldhús Ljós', aliases: ['kitchen light'] },
          { entity_id: 'light.desk', name: 'Desk Lamp', aliases: [] },
        ]);
      }
      return Promise.resolve({});
    });
    const el = makeVoicePanel(callWS);
    await el._renderVoiceView();
    await el._renderVoiceTab('aliases');

    const rows = [...el.content.querySelectorAll('.em-voice-list-row')];
    // "Desk Lamp" is already English and "Eldhús Ljós" already has an alias
    expect(rows).toHaveLength(1);
    expect(rows[0].dataset.entity).toBe('light.skrifstofa_loftljos');
    expect(rows[0].innerHTML).toContain('office ceiling light');
  });
});


describe('the Voice sidebar action', () => {
  it('opens the Voice view, like the stat tile does', async () => {
    const el = makePanel();
    el._openView = vi.fn();
    const item = document.createElement('div');
    item.dataset.action = 'voice';

    await el._handleSidebarItemAction(item);

    expect(el._openView).toHaveBeenCalledWith('voice');
  });
});


describe('Voice exposure safeguards', () => {
  async function setup(count = 2) {
    const el = makePanel();
    const rows = Array.from({ length: count }, (_, i) => ({ entity_id: `light.test_${i}`, name: `Light ${i}`, aliases: [] }));
    el._voiceEntityRows = vi.fn().mockResolvedValue(rows);
    el._confirmAsync = vi.fn().mockResolvedValue(true);
    el._pushUndoAction = vi.fn();
    el._showToast = vi.fn();
    el._hass.callWS = vi.fn().mockImplementation(({ type }) => Promise.resolve(type.endsWith('/list')
      ? { exposed_entities: Object.fromEntries(rows.map(r => [r.entity_id, { conversation: true, 'cloud.google_assistant': true }])) }
      : {}));
    const body = document.createElement('div');
    await el._renderVoiceExposure(body);
    body.querySelector('#em-voice-exp-selall').click();
    const writes = () => el._hass.callWS.mock.calls.filter(([m]) => m.type === 'homeassistant/expose_entity');
    return { el, body, writes };
  }

  it('cancelling confirmation writes nothing and keeps the selection', async () => {
    const { el, body, writes } = await setup();
    el._confirmAsync.mockResolvedValue(false);
    body.querySelector('#em-voice-exp-off').click();
    await vi.waitFor(() => expect(body.querySelector('#em-voice-exp-off').disabled).toBe(false));
    expect(el._confirmAsync).toHaveBeenCalledWith('Stop exposing to Assist', expect.stringContaining('2 entities'));
    expect(writes()).toHaveLength(0);
    expect(el._pushUndoAction).not.toHaveBeenCalled();
    expect(body.querySelector('#em-voice-exp-count').textContent).toContain('2 selected');
  });

  it('refuses more than 500 selected entities before confirmation or writing', async () => {
    const { el, body, writes } = await setup(501);
    body.querySelector('#em-voice-exp-off').click();
    expect(el._showToast).toHaveBeenCalledWith(expect.stringContaining('at most 500'), 'warning');
    expect(el._confirmAsync).not.toHaveBeenCalled();
    expect(writes()).toHaveLength(0);
  });

  it('accepts 500 entities, changes only Assist and records exact previous states', async () => {
    const { el, body, writes } = await setup(500);
    body.querySelector('#em-voice-exp-off').click();
    await vi.waitFor(() => expect(el._pushUndoAction).toHaveBeenCalledOnce());
    expect(writes()).toHaveLength(1);
    expect(writes()[0][0]).toMatchObject({ assistants: ['conversation'], should_expose: false });
    expect(writes()[0][0].entity_ids).toHaveLength(500);
    expect(el._pushUndoAction.mock.calls[0][0].before).toHaveLength(500);
    expect(el._pushUndoAction.mock.calls[0][0].before.every(e => e.exposed)).toBe(true);
  });

  it('keeps selection and creates no undo step when the write fails', async () => {
    const { el, body } = await setup();
    el._hass.callWS.mockRejectedValue(new Error('Connection lost'));
    body.querySelector('#em-voice-exp-off').click();
    await vi.waitFor(() => expect(el._showToast).toHaveBeenCalledWith(expect.stringContaining('Connection lost'), 'error'));
    expect(el._pushUndoAction).not.toHaveBeenCalled();
    expect(body.querySelector('#em-voice-exp-count').textContent).toContain('2 selected');
    expect(body.querySelector('#em-voice-exp-off').disabled).toBe(false);
  });

  it('blocks a second action while confirmation is pending', async () => {
    const { el, body, writes } = await setup();
    let finish;
    el._confirmAsync.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    body.querySelector('#em-voice-exp-off').click();
    body.querySelector('#em-voice-exp-on').dispatchEvent(new Event('click'));
    expect(el._confirmAsync).toHaveBeenCalledOnce();
    finish(true);
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
  });

  it('explains the administrator and satellite requirements in Status', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockResolvedValue({ sentences: [], intents: [] });
    const body = document.createElement('div');
    await el._renderVoiceStatus(body);
    expect(body.textContent).toContain('signed in as an administrator');
    expect(body.textContent).toContain('satellite without a user identity');
    expect(body.textContent).toContain('not light power');
  });
});

describe('bulk enable/disable batching and undo', () => {
  const ids = n => Array.from({ length: n }, (_, i) => `light.l${i}`);

  it('splits a bulk call into batches of 500 and merges the results', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn(async ({ entity_ids }) => ({
      success: entity_ids.filter(id => id !== 'light.l600'),
      failed: entity_ids.includes('light.l600') ? [{ entity_id: 'light.l600', error: 'x' }] : [],
    }));
    const res = await el._bulkSetEnabled(ids(1201), false);
    const sizes = el._hass.callWS.mock.calls.map(([m]) => m.entity_ids.length);
    expect(sizes).toEqual([500, 500, 201]);
    expect(el._hass.callWS.mock.calls.every(([m]) => m.type === 'entity_manager/bulk_disable')).toBe(true);
    expect(res.success).toHaveLength(1200);
    expect(res.failed).toHaveLength(1);
  });

  it('counts a failed batch as failed but keeps the others', async () => {
    const el = makePanel();
    let call = 0;
    el._hass.callWS = vi.fn(async ({ entity_ids }) => {
      if (call++ === 0) throw new Error('boom');
      return { success: entity_ids, failed: [] };
    });
    const res = await el._bulkSetEnabled(ids(700), true);
    expect(res.success).toHaveLength(200);
    expect(res.failed).toHaveLength(500);
  });

  it('throws when nothing succeeded and a call errored', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockRejectedValue(new Error('boom'));
    await expect(el._bulkSetEnabled(ids(3), true)).rejects.toThrow('boom');
  });

  it('undo of a bulk disable enables in batches without reloading per entity', async () => {
    const el = makePanel();
    el.loadData = vi.fn();
    el._hass.callWS = vi.fn(async ({ entity_ids }) => ({ success: entity_ids, failed: [] }));
    await el._executeAction({ type: 'bulk_disable', entityIds: ids(600) }, true);
    expect(el._hass.callWS.mock.calls.map(([m]) => m.type)).toEqual([
      'entity_manager/bulk_enable',
      'entity_manager/bulk_enable',
    ]);
    expect(el.loadData).not.toHaveBeenCalled();
  });

  it('a failing enable during undo propagates so the stack can be restored', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockRejectedValue(new Error('nope'));
    el.showErrorDialog = vi.fn();
    await expect(el.enableEntity('light.a', true)).rejects.toThrow('nope');
    expect(el.showErrorDialog).not.toHaveBeenCalled();
  });

  it('removes entities in batches of 10 and keeps the result order', async () => {
    const el = makePanel();
    let inFlight = 0;
    let peak = 0;
    el._hass.callWS = vi.fn(async ({ entity_id }) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise(r => setTimeout(r, 0));
      inFlight--;
      if (entity_id === 'light.l13') throw new Error('x');
      return {};
    });
    const results = await el._removeEntitiesSettled(ids(25));
    expect(results).toHaveLength(25);
    expect(peak).toBeLessThanOrEqual(10);
    expect(results[13].status).toBe('rejected');
    expect(results[12].status).toBe('fulfilled');
  });
});

describe('spreadsheet-safe CSV cells', () => {
  it('prefixes values a spreadsheet would run as formulas', () => {
    const el = makePanel();
    expect(el._csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(el._csvCell('+1')).toBe("'+1");
    expect(el._csvCell('-2')).toBe("'-2");
    expect(el._csvCell('@sum')).toBe("'@sum");
  });

  it('quotes separators and leaves plain values alone', () => {
    const el = makePanel();
    expect(el._csvCell('light.kitchen')).toBe('light.kitchen');
    expect(el._csvCell('a,b')).toBe('"a,b"');
    expect(el._csvCell(null)).toBe('');
  });

  it('a display name starting with = survives an export/import round trip', () => {
    const el = makePanel();
    el._hass.states = {
      'light.a': { attributes: { friendly_name: '=Weird name' }, state: 'on' },
    };
    const csv = el._renameCsvText(['light.a']);
    const rows = el._parseCsv(csv.replace(/^﻿/, ''));
    const known = new Map([['light.a', 'Old name']]);
    const { changes, problems } = el._validateRenameCsv(rows, known);
    expect(problems).toEqual([]);
    expect(changes).toEqual([{ old: 'light.a', new: 'light.a', name: '=Weird name' }]);
  });
});

describe('stored preferences', () => {
  it('falls back to the default when a stored value has the wrong shape', () => {
    const el = makePanel();
    localStorage.setItem('em-test-list', '{"not":"a list"}');
    localStorage.setItem('em-test-obj', '[1,2]');
    localStorage.setItem('em-test-null', 'null');
    expect(el._loadFromStorage('em-test-list', [])).toEqual([]);
    expect(el._loadFromStorage('em-test-obj', {})).toEqual({});
    expect(el._loadFromStorage('em-test-null', [])).toEqual([]);
    localStorage.setItem('em-test-list', '["a"]');
    expect(el._loadFromStorage('em-test-list', [])).toEqual(['a']);
  });

  it('survives storage that throws', () => {
    const el = makePanel();
    const spy = vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const setSpy = vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(el._readPref('em-x', 'fallback')).toBe('fallback');
    expect(() => { el.searchTerm = 'abc'; }).not.toThrow();
    expect(el.searchTerm).toBe('abc');
    spy.mockRestore();
    setSpy.mockRestore();
  });
});

describe('document listeners', () => {
  it('disconnectedCallback removes every document-level handler it added', () => {
    const el = makePanel();
    const added = [];
    const removed = [];
    const addSpy = vi.spyOn(document, 'addEventListener').mockImplementation((t, h) => { added.push([t, h]); });
    const rmSpy = vi.spyOn(document, 'removeEventListener').mockImplementation((t, h) => { removed.push([t, h]); });
    el._themeOutsideHandler = () => {};
    el._notifOutsideHandler = () => {};
    el._intMenuClickHandler = () => {};
    el._intMenuKeyHandler = () => {};
    el._intMenuCloserAttached = true;
    const handlers = [el._themeOutsideHandler, el._notifOutsideHandler, el._intMenuClickHandler, el._intMenuKeyHandler];
    el.disconnectedCallback();
    for (const h of handlers) expect(removed.some(([, fn]) => fn === h)).toBe(true);
    expect(el._intMenuCloserAttached).toBe(false);
    expect(el._themeOutsideHandler).toBeNull();
    addSpy.mockRestore();
    rmSpy.mockRestore();
    expect(added).toEqual([]);
  });
});

describe('_unavailableSince (how long an entity has really been down)', () => {
  const t = days => Date.now() / 1000 - days * 86400;

  it('finds the start of the current unavailable run', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockResolvedValue({
      'sensor.a': [
        { s: 'on', lu: t(20) },
        { s: 'unavailable', lu: t(9) },
        { s: 'unavailable', lu: t(2) },
      ],
    });
    const since = await el._unavailableSince(['sensor.a']);
    expect(since.get('sensor.a').atLeast).toBe(false);
    expect(since.get('sensor.a').ms).toBeCloseTo(t(9) * 1000, -2);
  });

  it('prefers last_changed and accepts epoch milliseconds', async () => {
    const el = makePanel();
    const ms = Date.now() - 12 * 86400000;
    el._hass.callWS = vi.fn().mockResolvedValue({
      'sensor.a': [{ s: 'ok', lu: t(30) }, { s: 'unavailable', lc: ms, lu: ms + 5000 }],
    });
    const since = await el._unavailableSince(['sensor.a']);
    expect(since.get('sensor.a').ms).toBe(ms);
  });

  it('marks a run that reaches the oldest row as "at least"', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockResolvedValue({
      'sensor.a': [{ s: 'unavailable', lu: t(30) }],
    });
    const since = await el._unavailableSince(['sensor.a']);
    expect(since.get('sensor.a').atLeast).toBe(true);
  });

  it('leaves out entities whose newest recorded state is not unavailable, or that have no rows', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockResolvedValue({
      'sensor.a': [{ s: 'unavailable', lu: t(20) }, { s: 'on', lu: t(1) }],
      'sensor.b': [],
    });
    const since = await el._unavailableSince(['sensor.a', 'sensor.b', 'sensor.c']);
    expect(since.size).toBe(0);
  });

  it('asks in batches of 50 and carries on when one batch fails', async () => {
    const el = makePanel();
    const ids = Array.from({ length: 120 }, (_, i) => `sensor.s${i}`);
    let call = 0;
    el._hass.callWS = vi.fn(async ({ entity_ids }) => {
      if (call++ === 1) throw new Error('history unavailable');
      return Object.fromEntries(entity_ids.map(id => [id, [{ s: 'unavailable', lu: t(10) }]]));
    });
    const since = await el._unavailableSince(ids);
    expect(el._hass.callWS.mock.calls.map(([m]) => m.entity_ids.length)).toEqual([50, 50, 20]);
    expect(since.size).toBe(70);
    expect(el._hass.callWS.mock.calls[0][0]).toMatchObject({
      type: 'history/history_during_period', minimal_response: true, no_attributes: true, significant_changes_only: false,
    });
  });

  it('does not call the recorder when there is nothing to ask about', async () => {
    const el = makePanel();
    expect((await el._unavailableSince([])).size).toBe(0);
    expect(el._hass.callWS).not.toHaveBeenCalled();
  });
});

describe('_unchangedSince (diagnostics the recorder has never seen change)', () => {
  const t = days => Date.now() / 1000 - days * 86400;

  it('includes an entity whose every recorded state is the same, stamped with its oldest row', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockResolvedValue({
      'sensor.fw': [{ s: '1.2.3', lu: t(30) }, { s: '1.2.3', lu: t(2) }],
    });
    const since = await el._unchangedSince(['sensor.fw']);
    expect(since.get('sensor.fw').ms).toBeCloseTo(t(30) * 1000, -2);
  });

  it('leaves out an entity that changed, one the recorder has no rows for, and one without a time', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockResolvedValue({
      'binary_sensor.a': [{ s: 'off', lu: t(30) }, { s: 'on', lu: t(5) }],
      'binary_sensor.b': [],
      'binary_sensor.c': [{ s: 'off' }],
    });
    const since = await el._unchangedSince(['binary_sensor.a', 'binary_sensor.b', 'binary_sensor.c', 'binary_sensor.d']);
    expect(since.size).toBe(0);
  });

  it('asks HA for significant changes only, so the answer stays small', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockResolvedValue({});
    await el._unchangedSince(['sensor.a']);
    expect(el._hass.callWS.mock.calls[0][0]).toMatchObject({
      type: 'history/history_during_period', significant_changes_only: true, minimal_response: true, no_attributes: true,
    });
  });

  it('works in batches of 50 and skips a batch that fails', async () => {
    const el = makePanel();
    const ids = Array.from({ length: 110 }, (_, i) => `sensor.d${i}`);
    let call = 0;
    el._hass.callWS = vi.fn(async ({ entity_ids }) => {
      if (call++ === 0) throw new Error('history unavailable');
      return Object.fromEntries(entity_ids.map(id => [id, [{ s: 'x', lu: t(20) }]]));
    });
    const since = await el._unchangedSince(ids);
    expect(el._hass.callWS.mock.calls.map(([m]) => m.entity_ids.length)).toEqual([50, 50, 10]);
    expect(since.size).toBe(60);
  });

  it('the unavailable reading still asks for every row, not only the significant ones', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockResolvedValue({});
    await el._unavailableSince(['sensor.a']);
    expect(el._hass.callWS.mock.calls[0][0].significant_changes_only).toBe(false);
  });
});


describe('_showRecentRenamesSection (the server-side rename log)', () => {
  const entry = (over = {}) => ({
    ts: new Date(Date.now() - 3600_000).toISOString(),
    old: 'light.old', new: 'light.new', user_id: 'u1', user: 'Davíð', exists: true, can_undo: true, ...over,
  });

  async function render(entries, total = entries.length) {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockResolvedValue({ entries, total });
    el._renameWithReferences = vi.fn().mockResolvedValue(true);
    el._confirmAsync = vi.fn().mockResolvedValue(true);
    const box = document.createElement('div');
    await el._showRecentRenamesSection(box);
    return { el, box };
  }

  it('asks the server for the latest 100', async () => {
    const { el } = await render([entry()]);
    expect(el._hass.callWS).toHaveBeenCalledWith({ type: 'entity_manager/get_rename_log', limit: 100 });
  });

  it('lists each rename with who made it', async () => {
    const { box } = await render([entry(), entry({ old: 'sensor.a', new: 'sensor.b', user: null })]);
    expect(box.querySelectorAll('.em-rename-row')).toHaveLength(2);
    expect(box.textContent).toContain('light.old → light.new');
    expect(box.textContent).toContain('By Davíð');
    expect(box.textContent).toContain('Made outside Entity Manager');
  });

  it('offers Rename back only where the server says it is possible', async () => {
    const { box } = await render([entry(), entry({ can_undo: false, exists: false })]);
    expect(box.querySelectorAll('.em-rename-undo')).toHaveLength(1);
    expect(box.textContent).toContain('no longer exists under this name');
  });

  it('says how many are shown when the log is longer than the page', async () => {
    const { box } = await render([entry()], 400);
    expect(box.textContent).toContain('the latest 1 of 400');
  });

  it('shows an empty state', async () => {
    const { box } = await render([]);
    expect(box.textContent).toContain('No renames recorded yet');
    expect(box.querySelectorAll('.em-rename-row')).toHaveLength(0);
  });

  it('escapes names so an odd ID cannot inject markup', async () => {
    const { box } = await render([entry({ old: 'light.<img src=x>', new: 'light.safe', user: '<b>x</b>' })]);
    expect(box.querySelector('img')).toBeNull();
    expect(box.querySelector('b')).toBeNull();
  });

  it('Rename back renames the new ID to the old one, with references, after a confirm', async () => {
    const { el, box } = await render([entry()]);
    box.querySelector('.em-rename-undo').click();
    await vi.waitFor(() => expect(el._renameWithReferences).toHaveBeenCalledWith('light.new', 'light.old'));
    expect(el._confirmAsync).toHaveBeenCalled();
  });

  it('does nothing when the confirm is declined', async () => {
    const { el, box } = await render([entry()]);
    el._confirmAsync.mockResolvedValue(false);
    box.querySelector('.em-rename-undo').click();
    await vi.waitFor(() => expect(el._confirmAsync).toHaveBeenCalled());
    expect(el._renameWithReferences).not.toHaveBeenCalled();
  });

  it('reports a read failure instead of throwing', async () => {
    const el = makePanel();
    el._hass.callWS = vi.fn().mockRejectedValue(new Error('boom'));
    const box = document.createElement('div');
    await el._showRecentRenamesSection(box);
    expect(box.textContent).toContain("Couldn't read the rename log: boom");
  });
});


describe('Dead devices', () => {
  const DAY = 86400000;
  const ent = (id, disabled = false) => ({ entity_id: id, is_disabled: disabled });
  const st = state => ({ state, last_changed: new Date().toISOString() });

  function setup() {
    const el = makePanel();
    el.deviceInfo = {
      router: { id: 'router', name: 'RAX40', config_entries: ['e_router'] },
      plug: { id: 'plug', name: 'Plug', config_entries: ['e_plug'] },
      bulb1: { id: 'bulb1', name: 'Bulb 1', config_entries: ['e_hub'] },
      bulb2: { id: 'bulb2', name: 'Bulb 2', config_entries: ['e_hub'] },
    };
    el.data = [
      { integration: 'netgear', devices: { router: { entities: [ent('sensor.rax_cpu'), ent('switch.rax_guest'), ent('sensor.rax_off', true)] } } },
      { integration: 'shelly', devices: { plug: { entities: [ent('switch.plug'), ent('sensor.plug_power')] } } },
      { integration: 'hue', devices: { bulb1: { entities: [ent('light.bulb1')] }, bulb2: { entities: [ent('light.bulb2')] }, no_device: { entities: [ent('sensor.loose')] } } },
    ];
    el._hass.states = {
      'sensor.rax_cpu': st('unavailable'), 'switch.rax_guest': st('unavailable'),
      'switch.plug': st('unavailable'), 'sensor.plug_power': st('12'),
      'light.bulb1': st('unavailable'), 'light.bulb2': st('on'), 'sensor.loose': st('unavailable'),
    };
    el._loadFromStorage = vi.fn((key, fallback) => fallback);
    return el;
  }

  it('picks devices whose every enabled entity is unavailable', () => {
    const el = setup();
    const found = el._deadDeviceCandidates();
    expect(found.map(d => d.id).sort()).toEqual(['bulb1', 'router']);
    const router = found.find(d => d.id === 'router');
    expect(router.liveIds).toEqual(['sensor.rax_cpu', 'switch.rax_guest']);
    expect(router.entityIds.length).toBe(3);
  });

  it('dates a device from the last entity to drop, and lists it only past the limit', async () => {
    const el = setup();
    const now = Date.now();
    el._unavailableSince = vi.fn(async () => new Map([
      ['sensor.rax_cpu', { ms: now - 20 * DAY, atLeast: true }],
      ['switch.rax_guest', { ms: now - 9 * DAY, atLeast: false }],
      ['light.bulb1', { ms: now - 2 * DAY, atLeast: false }],
    ]));
    const dead = await el._computeDeadDevices();
    expect(dead.map(d => d.id)).toEqual(['router']);
    expect(Math.floor((now - dead[0].downSince) / DAY)).toBe(9);
    expect(dead[0].atLeast).toBe(false);
  });

  it('leaves a device out when the recorder knows nothing and the live state is recent', async () => {
    const el = setup();
    el._unavailableSince = vi.fn(async () => new Map());
    expect(await el._computeDeadDevices()).toEqual([]);
  });

  it('hides a device the user chose to keep', async () => {
    const el = setup();
    const now = Date.now();
    el._loadFromStorage = vi.fn((key, fallback) => (key === 'em-dead-device-kept' ? { router: now - DAY } : fallback));
    el._unavailableSince = vi.fn(async () => new Map([
      ['sensor.rax_cpu', { ms: now - 20 * DAY, atLeast: false }],
      ['switch.rax_guest', { ms: now - 20 * DAY, atLeast: false }],
      ['light.bulb1', { ms: now - 20 * DAY, atLeast: false }],
    ]));
    expect((await el._computeDeadDevices()).map(d => d.id)).toEqual(['bulb1']);
  });

  it('plans the removal from what the integration entry allows', () => {
    const el = setup();
    const entries = new Map([
      ['e_router', { entry_id: 'e_router', domain: 'netgear', title: 'RAX40', supports_remove_device: false }],
      ['e_hub', { entry_id: 'e_hub', domain: 'hue', title: 'Hue', supports_remove_device: true }],
    ]);
    expect(el._deviceRemovalPlan('router', entries)).toEqual({ kind: 'entry', entry: entries.get('e_router') });
    expect(el._deviceRemovalPlan('bulb1', entries)).toEqual({ kind: 'device', entryIds: ['e_hub'] });
    entries.get('e_hub').supports_remove_device = false;
    expect(el._deviceRemovalPlan('bulb1', entries)).toEqual({ kind: 'manual' });
    expect(el._deviceRemovalPlan('plug', entries)).toEqual({ kind: 'manual' });
  });

  it('deletes the entry for a sole device and removes just the device otherwise', async () => {
    const el = setup();
    el._hass.callApi = vi.fn(async () => ({ require_restart: false }));
    el._hass.callWS = vi.fn(async () => ({}));
    await el._removeDeviceByPlan('router', { kind: 'entry', entry: { entry_id: 'e_router' } });
    expect(el._hass.callApi).toHaveBeenCalledWith('DELETE', 'config/config_entries/entry/e_router');
    expect(el._hass.callWS).not.toHaveBeenCalled();
    await el._removeDeviceByPlan('bulb1', { kind: 'device', entryIds: ['e_hub'] });
    expect(el._hass.callWS).toHaveBeenCalledWith({
      type: 'config/device_registry/remove_config_entry', device_id: 'bulb1', config_entry_id: 'e_hub',
    });
    expect(el._hass.callApi).toHaveBeenCalledTimes(1);
  });
});


describe('Broken References: "now called" from the rename log', () => {
  const scan = nowCalled => ({
    total: 1,
    sources: [{
      source: 'yaml', label: 'automations.yaml', target: 'automations.yaml',
      entities: [{ entity_id: 'light.before', reason: null, ...(nowCalled ? { now_called: nowCalled } : {}) }],
    }],
  });

  async function render(result) {
    const el = makePanel();
    el._hass.callWS = vi.fn(async msg => (msg.type === 'entity_manager/get_broken_references' ? result : { total_replacements: 3 }));
    el._confirmAsync = vi.fn().mockResolvedValue(true);
    const box = document.createElement('div');
    await el._showBrokenReferencesSection(box);
    return { el, box };
  }

  it('names the new ID and offers a one-click button when the log knows it', async () => {
    const { box } = await render(scan('light.after'));
    expect(box.textContent).toContain('Renamed to light.after');
    expect(box.querySelector('.em-brokenref-nowcalled').dataset.nowCalled).toBe('light.after');
  });

  it('offers no such button when the log does not know', async () => {
    const { box } = await render(scan(null));
    expect(box.querySelector('.em-brokenref-nowcalled')).toBeNull();
    expect(box.textContent).not.toContain('Renamed to');
  });

  it('the button repoints every reference at the new ID after a confirm', async () => {
    const { el, box } = await render(scan('light.after'));
    box.querySelector('.em-brokenref-nowcalled').click();
    await vi.waitFor(() => expect(el._hass.callWS).toHaveBeenCalledWith({
      type: 'entity_manager/update_yaml_references',
      old_entity_id: 'light.before', new_entity_id: 'light.after', dry_run: false,
    }));
    expect(el._confirmAsync).toHaveBeenCalled();
  });
});
