// ==UserScript==
// @name         Twitter to Discord
// @namespace    https://x.com/
// @version      1.1.0
// @description  One-click send a tweet URL to a Discord channel. Hover for channel picker.
// @match        https://twitter.com/*
// @match        https://x.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      discord.com
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  const KEYS = {
    token: 'x2d_token',
    channels: 'x2d_channels',
    template: 'x2d_template',
    legacyChannel: 'x2d_channel',
  };
  const DEFAULT_TEMPLATE = '{url}';
  const MARK = 'data-x2d-injected';

  // ---------- Storage + migration ----------
  function loadChannels() {
    const raw = GM_getValue(KEYS.channels, '');
    if (raw) {
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      } catch {}
    }
    // Migrate from old single-channel key
    const legacy = GM_getValue(KEYS.legacyChannel, '');
    if (legacy) {
      const migrated = [{ id: rid(), name: 'Default', channelId: legacy, default: true }];
      GM_setValue(KEYS.channels, JSON.stringify(migrated));
      return migrated;
    }
    return [];
  }

  const getCfg = () => ({
    token: GM_getValue(KEYS.token, ''),
    channels: loadChannels(),
    template: GM_getValue(KEYS.template, DEFAULT_TEMPLATE),
  });

  const setCfg = (cfg) => {
    GM_setValue(KEYS.token, cfg.token);
    GM_setValue(KEYS.channels, JSON.stringify(cfg.channels));
    GM_setValue(KEYS.template, cfg.template);
  };

  const rid = () => Math.random().toString(36).slice(2, 10);
  const getDefault = (channels) => channels.find((c) => c.default) || channels[0];

  // ---------- Toast ----------
  function toast(msg, isError = false) {
    const el = document.createElement('div');
    el.textContent = msg;
    el.style.cssText = `
      position: fixed; top: 70px; right: 16px; z-index: 2147483647;
      padding: 10px 14px; border-radius: 8px;
      background: ${isError ? '#ef4444' : '#10b981'}; color: #fff;
      font: 500 13px system-ui, sans-serif;
      box-shadow: 0 4px 16px rgba(0,0,0,.4);
      opacity: 0; transition: opacity .25s;
    `;
    document.body.appendChild(el);
    requestAnimationFrame(() => (el.style.opacity = '1'));
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 300);
    }, 2500);
  }

  // ---------- Discord API ----------
  function sendToDiscord(content, token, channelId) {
    return new Promise((resolve, reject) => {
      if (!token) return reject(new Error('No token set'));
      if (!channelId) return reject(new Error('No channel set'));
      GM_xmlhttpRequest({
        method: 'POST',
        url: `https://discord.com/api/v9/channels/${channelId}/messages`,
        headers: { 'Content-Type': 'application/json', 'Authorization': token },
        data: JSON.stringify({ content }),
        onload: (res) => {
          if (res.status >= 200 && res.status < 300) resolve(res);
          else reject(new Error(`HTTP ${res.status}: ${(res.responseText || '').slice(0, 200)}`));
        },
        onerror: () => reject(new Error('Network error')),
        ontimeout: () => reject(new Error('Request timed out')),
      });
    });
  }

  // ---------- Tweet parsing ----------
  function getTweetUrl(actionBar) {
    const article = actionBar.closest('article');
    if (!article) return null;
    const links = article.querySelectorAll('a[href*="/status/"]');
    for (const link of links) {
      if (link.querySelector('time')) {
        const u = new URL(link.getAttribute('href'), location.origin);
        u.search = '';
        u.hash = '';
        return u.href;
      }
    }
    return null;
  }

  function getAuthor(actionBar) {
    const article = actionBar.closest('article');
    if (!article) return '';
    const statusLink = [...article.querySelectorAll('a[href*="/status/"]')].find((a) =>
      a.querySelector('time')
    );
    if (!statusLink) return '';
    const m = statusLink.getAttribute('href').match(/^\/([^/]+)\/status\//);
    return m ? '@' + m[1] : '';
  }

  // ---------- Shared popover (channel picker) ----------
  let popover = null;
  let popoverHideTimer = null;
  let currentBtnForPopover = null;

  function ensurePopover() {
    if (popover) return popover;

    // Inject hover styles once
    const style = document.createElement('style');
    style.textContent = `
      .x2d-pop-row {
        display: flex; align-items: center; gap: 8px;
        padding: 7px 10px; border-radius: 6px; cursor: pointer;
        background: transparent;
      }
      .x2d-pop-row:hover { background: #1f242a; }
      .x2d-pop-star { width: 10px; text-align: center; }
    `;
    document.head.appendChild(style);

    popover = document.createElement('div');
    popover.style.cssText = `
      position: fixed; z-index: 2147483645;
      background: #15181c; color: #e7e9ea;
      border: 1px solid #2f3336; border-radius: 10px;
      padding: 6px; min-width: 180px;
      font: 13px system-ui, sans-serif;
      box-shadow: 0 8px 22px rgba(0,0,0,.5);
      display: none;
    `;
    popover.addEventListener('mouseenter', () => clearTimeout(popoverHideTimer));
    popover.addEventListener('mouseleave', schedulePopoverHide);
    document.body.appendChild(popover);

    // Failsafe dismissals — in case mouseleave doesn't fire due to fast movement or DOM reflow
    document.addEventListener('mousemove', (e) => {
      if (!popover || popover.style.display === 'none') return;
      const pr = popover.getBoundingClientRect();
      const br = currentBtnForPopover && currentBtnForPopover.getBoundingClientRect();
      const pad = 4; // tolerance around edges so borders don't flicker
      const inPop =
        e.clientX >= pr.left - pad && e.clientX <= pr.right + pad &&
        e.clientY >= pr.top - pad && e.clientY <= pr.bottom + pad;
      const inBtn = br &&
        e.clientX >= br.left - pad && e.clientX <= br.right + pad &&
        e.clientY >= br.top - pad && e.clientY <= br.bottom + pad;
      if (!inPop && !inBtn) schedulePopoverHide();
      else clearTimeout(popoverHideTimer);
    });
    document.addEventListener('click', (e) => {
      if (!popover || popover.style.display === 'none') return;
      if (popover.contains(e.target)) return;
      if (currentBtnForPopover && currentBtnForPopover.contains(e.target)) return;
      popover.style.display = 'none';
      currentBtnForPopover = null;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && popover && popover.style.display !== 'none') {
        popover.style.display = 'none';
        currentBtnForPopover = null;
      }
    });
    document.addEventListener('scroll', () => {
      if (popover) popover.style.display = 'none';
      currentBtnForPopover = null;
    }, true);

    return popover;
  }

  function schedulePopoverHide() {
    clearTimeout(popoverHideTimer);
    popoverHideTimer = setTimeout(() => {
      if (popover) popover.style.display = 'none';
      currentBtnForPopover = null;
    }, 150);
  }

  function showPopover(btn, actionBar) {
    clearTimeout(popoverHideTimer);
    const p = ensurePopover();
    currentBtnForPopover = btn;
    p.innerHTML = '';

    const cfg = getCfg();
    if (!cfg.channels.length) {
      const empty = document.createElement('div');
      empty.textContent = 'No channels — open settings';
      empty.style.cssText = 'padding:8px 10px;opacity:.7;';
      p.appendChild(empty);
    } else {
      cfg.channels.forEach((ch) => {
        const row = document.createElement('div');
        row.className = 'x2d-pop-row';
        row.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          await doSend(actionBar, btn, ch);
          if (popover) popover.style.display = 'none';
        });

        const star = document.createElement('span');
        star.textContent = ch.default ? '★' : '·';
        star.className = 'x2d-pop-star';
        star.style.opacity = ch.default ? '1' : '.4';
        const label = document.createElement('span');
        label.textContent = ch.name || ch.channelId;
        label.style.flex = '1';
        row.append(star, label);
        p.appendChild(row);
      });
    }

    // Position: try above the button first, fall back to below if not enough space
    p.style.display = 'block';
    const r = btn.getBoundingClientRect();
    const pr = p.getBoundingClientRect();
    const vh = window.innerHeight;
    const spaceAbove = r.top;
    const spaceBelow = vh - r.bottom;
    let top;
    if (spaceAbove > pr.height + 8 || spaceAbove > spaceBelow) {
      top = r.top - pr.height - 6;
    } else {
      top = r.bottom + 6;
    }
    let left = r.left + r.width / 2 - pr.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - pr.width - 8));
    p.style.top = top + 'px';
    p.style.left = left + 'px';
  }

  async function doSend(actionBar, btn, channel) {
    const url = getTweetUrl(actionBar);
    if (!url) return toast('Could not detect tweet URL', true);
    const cfg = getCfg();
    if (!cfg.token) return toast('Set token in settings', true);
    if (!channel) return toast('No channel selected', true);

    const author = getAuthor(actionBar);
    const content = (cfg.template || DEFAULT_TEMPLATE)
      .replace(/\{url\}/g, url)
      .replace(/\{author\}/g, author);

    const label = btn.firstElementChild;
    btn.disabled = true;
    if (label) label.style.color = '#5865F2';
    try {
      await sendToDiscord(content, cfg.token, channel.channelId);
      toast(`Sent → ${channel.name || channel.channelId}`);
    } catch (err) {
      toast('Failed: ' + err.message, true);
    } finally {
      btn.disabled = false;
      if (label) label.style.color = 'rgb(113, 118, 123)';
    }
  }

  // ---------- Button injection ----------
  function injectButton(actionBar) {
    if (actionBar.hasAttribute(MARK)) return;
    actionBar.setAttribute(MARK, '1');

    const shareWrap = actionBar
      .querySelector('button[aria-label="Share post"]')
      ?.closest('div.css-175oi2r');
    if (!shareWrap) return;

    const wrap = document.createElement('div');
    wrap.className = 'css-175oi2r r-18u37iz r-1h0z5md r-13awgt0';
    wrap.style.cssText = 'display:inline-flex;align-items:center;';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Send to Discord');
    btn.setAttribute('role', 'button');
    btn.className = 'css-175oi2r r-1777fci r-bt1l66 r-bztko3 r-lrvibr r-1loqt21 r-1ny4l3l';
    btn.innerHTML = `
      <div dir="ltr" class="css-146c3p1 r-bcqeeo r-1ttztb7 r-qvutc0 r-37j5jr r-a023e6 r-rjixqe r-16dba41 r-1awozwy r-6koalj r-1h0z5md r-o7ynqc r-clp7b1 r-3s2u2q" style="color: rgb(113, 118, 123);">
        <div class="css-175oi2r r-xoduu5" style="padding:4px;">
          <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="currentColor">
            <path d="M19.952 5.672a15.96 15.96 0 0 0-3.962-1.23.06.06 0 0 0-.063.03c-.172.304-.362.7-.495 1.012a14.73 14.73 0 0 0-4.425 0 10.2 10.2 0 0 0-.502-1.012.062.062 0 0 0-.063-.03 15.92 15.92 0 0 0-3.962 1.23.056.056 0 0 0-.026.022C3.452 9.548 2.64 13.31 3.036 17.027a.066.066 0 0 0 .025.044 16.02 16.02 0 0 0 4.83 2.44.062.062 0 0 0 .068-.022c.372-.508.704-1.044.988-1.607a.06.06 0 0 0-.033-.085 10.56 10.56 0 0 1-1.51-.72.061.061 0 0 1-.006-.102c.101-.076.203-.155.3-.235a.06.06 0 0 1 .063-.008c3.167 1.446 6.594 1.446 9.723 0a.06.06 0 0 1 .063.007c.098.08.2.16.301.236a.061.061 0 0 1-.005.102 9.9 9.9 0 0 1-1.51.72.061.061 0 0 0-.033.086c.29.562.621 1.099.987 1.607a.062.062 0 0 0 .068.023 15.97 15.97 0 0 0 4.838-2.44.062.062 0 0 0 .025-.043c.48-4.293-.805-8.023-3.412-11.333a.05.05 0 0 0-.025-.022zM8.684 14.81c-.953 0-1.738-.874-1.738-1.949 0-1.074.77-1.948 1.738-1.948.975 0 1.753.882 1.738 1.948 0 1.075-.77 1.95-1.738 1.95zm6.432 0c-.953 0-1.738-.874-1.738-1.949 0-1.074.77-1.948 1.738-1.948.975 0 1.753.882 1.738 1.948 0 1.075-.762 1.95-1.738 1.95z"/>
          </svg>
        </div>
      </div>
    `;
    const label = btn.firstElementChild;
    btn.addEventListener('mouseenter', () => {
      label.style.color = '#5865F2';
      showPopover(btn, actionBar);
    });
    btn.addEventListener('mouseleave', () => {
      label.style.color = 'rgb(113, 118, 123)';
      schedulePopoverHide();
    });

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const cfg = getCfg();
      const channel = getDefault(cfg.channels);
      if (!channel) return toast('Add a channel in settings', true);
      if (popover) popover.style.display = 'none';
      await doSend(actionBar, btn, channel);
    });

    wrap.appendChild(btn);
    shareWrap.parentElement.insertBefore(wrap, shareWrap);
  }

  // ---------- Settings panel ----------
  function buildPanel() {
    const gear = document.createElement('button');
    gear.type = 'button';
    gear.textContent = '⚙  Discord';
    gear.style.cssText = `
      position: fixed; top: 12px; right: 12px; z-index: 2147483646;
      background: rgba(29,31,35,.95); color: #e7e9ea; padding: 6px 12px;
      border: 1px solid #2f3336; border-radius: 999px;
      font: 500 12px system-ui, sans-serif; cursor: pointer;
      box-shadow: 0 2px 10px rgba(0,0,0,.35);
    `;

    const modal = document.createElement('div');
    modal.style.cssText = `
      position: fixed; top: 50px; right: 12px; z-index: 2147483646;
      background: #15181c; color: #e7e9ea; padding: 14px;
      border: 1px solid #2f3336; border-radius: 12px;
      width: 380px; max-height: 80vh; overflow-y: auto;
      font: 13px system-ui, sans-serif;
      box-shadow: 0 8px 28px rgba(0,0,0,.55);
      display: none;
    `;

    const title = document.createElement('div');
    title.textContent = 'Twitter → Discord';
    title.style.cssText = 'font-weight:700;margin-bottom:10px;font-size:14px;';

    const tokenWrap = mkField('User token', 'your Discord user token', '', 'password');
    const tmplWrap = mkField('Message template', '{url}', '');
    const channelsSection = document.createElement('div');
    channelsSection.style.cssText = 'margin-bottom:10px;';
    const channelsLabel = document.createElement('div');
    channelsLabel.textContent = 'Channels (★ = default, click radio to change)';
    channelsLabel.style.cssText = 'opacity:.75;font-size:12px;margin-bottom:6px;';
    const channelsList = document.createElement('div');
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.textContent = '+ Add channel';
    addBtn.style.cssText = `
      margin-top:6px;padding:6px 10px;border-radius:6px;
      border:1px dashed #2f3336;background:transparent;color:#8a9299;
      font:12px system-ui,sans-serif;cursor:pointer;width:100%;
    `;
    channelsSection.append(channelsLabel, channelsList, addBtn);

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;gap:8px;margin-top:6px;';
    const saveBtn = document.createElement('button');
    saveBtn.textContent = 'Save';
    saveBtn.style.cssText =
      'flex:1;padding:8px;border:none;border-radius:6px;background:#5865F2;color:#fff;cursor:pointer;font-weight:600;';
    const testBtn = document.createElement('button');
    testBtn.textContent = 'Test default';
    testBtn.style.cssText =
      'flex:1;padding:8px;border:1px solid #2f3336;border-radius:6px;background:transparent;color:#e7e9ea;cursor:pointer;';
    btnRow.append(saveBtn, testBtn);

    const hint = document.createElement('div');
    hint.innerHTML =
      'Token stored locally in Tampermonkey. Use <b>{url}</b> and <b>{author}</b> in template. Selfbotting violates Discord ToS.';
    hint.style.cssText = 'margin-top:10px;font-size:11px;opacity:.55;line-height:1.4;';

    modal.append(title, tokenWrap.wrap, channelsSection, tmplWrap.wrap, btnRow, hint);

    // State for channels editor
    let editorState = []; // [{id, name, channelId, default}]

    function renderChannels() {
      channelsList.innerHTML = '';
      if (!editorState.length) {
        const empty = document.createElement('div');
        empty.textContent = 'No channels yet.';
        empty.style.cssText = 'opacity:.5;font-size:12px;padding:4px 0;';
        channelsList.appendChild(empty);
        return;
      }
      editorState.forEach((ch, idx) => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:6px;align-items:center;margin-bottom:6px;';
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'x2d-default';
        radio.checked = !!ch.default;
        radio.title = 'Set as default';
        radio.style.cssText = 'accent-color:#5865F2;margin:0;';
        radio.addEventListener('change', () => {
          editorState.forEach((c, i) => (c.default = i === idx));
        });
        const name = document.createElement('input');
        name.type = 'text';
        name.placeholder = 'Name';
        name.value = ch.name;
        name.style.cssText = inputStyle(110);
        name.addEventListener('input', () => (editorState[idx].name = name.value));
        const cid = document.createElement('input');
        cid.type = 'text';
        cid.placeholder = 'Channel ID';
        cid.value = ch.channelId;
        cid.style.cssText = inputStyle(140);
        cid.addEventListener('input', () => (editorState[idx].channelId = cid.value.trim()));
        const del = document.createElement('button');
        del.type = 'button';
        del.textContent = '×';
        del.style.cssText = `
          background:transparent;border:1px solid #2f3336;color:#e7e9ea;
          border-radius:6px;width:28px;height:28px;cursor:pointer;
        `;
        del.addEventListener('click', () => {
          editorState.splice(idx, 1);
          if (editorState.length && !editorState.some((c) => c.default)) {
            editorState[0].default = true;
          }
          renderChannels();
        });
        row.append(radio, name, cid, del);
        channelsList.appendChild(row);
      });
    }

    addBtn.addEventListener('click', () => {
      const makeDefault = editorState.length === 0;
      editorState.push({ id: rid(), name: '', channelId: '', default: makeDefault });
      renderChannels();
    });

    function loadIntoEditor() {
      const cfg = getCfg();
      tokenWrap.input.value = cfg.token;
      tmplWrap.input.value = cfg.template || DEFAULT_TEMPLATE;
      editorState = cfg.channels.map((c) => ({ ...c }));
      if (editorState.length && !editorState.some((c) => c.default)) {
        editorState[0].default = true;
      }
      renderChannels();
    }

    gear.addEventListener('click', () => {
      if (modal.style.display === 'none') {
        loadIntoEditor();
        modal.style.display = 'block';
      } else {
        modal.style.display = 'none';
      }
    });

    saveBtn.addEventListener('click', () => {
      const cleaned = editorState
        .map((c) => ({
          id: c.id || rid(),
          name: (c.name || '').trim() || c.channelId,
          channelId: (c.channelId || '').trim(),
          default: !!c.default,
        }))
        .filter((c) => c.channelId);
      if (cleaned.length && !cleaned.some((c) => c.default)) cleaned[0].default = true;
      setCfg({
        token: tokenWrap.input.value.trim(),
        channels: cleaned,
        template: tmplWrap.input.value || DEFAULT_TEMPLATE,
      });
      toast('Settings saved');
      modal.style.display = 'none';
    });

    testBtn.addEventListener('click', async () => {
      const def = editorState.find((c) => c.default) || editorState[0];
      if (!def || !def.channelId) return toast('No default channel', true);
      testBtn.disabled = true;
      try {
        await sendToDiscord(
          '✅ Test from Twitter→Discord userscript',
          tokenWrap.input.value.trim(),
          def.channelId
        );
        toast(`Test sent → ${def.name || def.channelId}`);
      } catch (err) {
        toast('Test failed: ' + err.message, true);
      } finally {
        testBtn.disabled = false;
      }
    });

    document.body.append(gear, modal);
  }

  function inputStyle(width) {
    return `
      flex:${width === 140 ? '1' : '0 0 ' + width + 'px'};
      padding: 6px 8px; box-sizing: border-box;
      background: #0a0a0a; color: #fff;
      border: 1px solid #2f3336; border-radius: 6px;
      font: 12px ui-monospace, monospace; min-width: 0;
    `;
  }

  function mkField(label, placeholder, value, type = 'text') {
    const wrap = document.createElement('label');
    wrap.style.cssText = 'display:block;margin-bottom:10px;';
    const cap = document.createElement('div');
    cap.textContent = label;
    cap.style.cssText = 'margin-bottom:4px;opacity:.75;font-size:12px;';
    const input = document.createElement('input');
    input.type = type;
    input.placeholder = placeholder;
    input.value = value;
    input.style.cssText = `
      width: 100%; padding: 7px 9px; box-sizing: border-box;
      background: #0a0a0a; color: #fff;
      border: 1px solid #2f3336; border-radius: 6px;
      font: 12px ui-monospace, monospace;
    `;
    wrap.append(cap, input);
    return { wrap, input };
  }

  // ---------- Scanner ----------
  function scan() {
    const bars = document.querySelectorAll(`div[role="group"]:not([${MARK}])`);
    bars.forEach((bar) => {
      if (
        bar.querySelector('button[data-testid="like"]') &&
        bar.querySelector('button[data-testid="bookmark"]')
      ) {
        injectButton(bar);
      }
    });
  }

  let scanTimer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 100);
  });

  function init() {
    buildPanel();
    observer.observe(document.body, { childList: true, subtree: true });
    scan();
  }

  if (document.body) init();
  else window.addEventListener('DOMContentLoaded', init);
})();

//# sourceURL=twitter-to-discord-dev.js
