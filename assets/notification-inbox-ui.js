(() => {
  if (window.iiNotificationSettingsReady) return;
  window.iiNotificationSettingsReady = true;

  const android = new URL(location.href).searchParams.get('iiAndroidApp') === '1'
    || /^android-app:\/\/io\.github\.johntoloknov\.internetinstaller(?:\/|$)/i.test(document.referrer);
  const labels = { telegram: 'Telegram', android: 'Приложение' };
  const headers = { 'Content-Type': 'text/plain;charset=utf-8' };
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  function account(user = typeof currentUser === 'undefined' ? null : currentUser) {
    if (!user?.dwLogin || !user.password || !user.district) return null;
    const config = typeof CITIES_CONFIG === 'undefined' ? null : CITIES_CONFIG[user.city];
    const endpoint = config?.reportsScriptUrl;
    if (!endpoint) return null;
    return {
      endpoint,
      key: JSON.stringify([user.city, String(user.district), user.dwLogin]),
      city: user.city, district: user.district,
      actorLogin: user.dwLogin, actorPassword: user.password
    };
  }
  async function request(user, operation, fields = {}, signal) {
    const { endpoint, key, ...identity } = user;
    const response = await fetch(endpoint, {
      method: 'POST', headers, signal,
      body: JSON.stringify({ action: 'personalNotificationSettings', operation, ...identity, ...fields })
    });
    const result = await response.json();
    if (!response.ok || result.status !== 'ok') {
      const message = result.message;
      throw new Error(message && !message.startsWith('Unknown mode') ? message : 'Уведомления для этого участка пока недоступны.');
    }
    return result;
  }

  let token = '';
  let registered = null;
  let deviceWork = Promise.resolve();
  let deviceStatus = 'pending';
  let observedAccount = null;
  let registrationRetry;
  function ownerSession() {
    return typeof employeeSessionContext === 'undefined' ? null : employeeSessionContext;
  }
  function deviceAccount() {
    const session = ownerSession();
    return session ? account(session.owner) : account();
  }
  function syncDevice(user = deviceAccount()) {
    if (!android) return Promise.resolve();
    const nextToken = token;
    deviceWork = deviceWork.catch(() => {}).then(async () => {
      if (registered && (!user || registered.user.key !== user.key)) {
        await request(registered.user, 'unregister', { fcmToken: registered.token });
        registered = null;
      }
      if (!user || deviceAccount()?.key !== user.key || !nextToken) return;
      if (registered?.user.key === user.key && registered.token === nextToken) return;
      await request(user, 'register', { fcmToken: nextToken });
      registered = { user, token: nextToken };
    });
    return deviceWork;
  }
  function observeAccount() {
    const user = deviceAccount();
    const key = user?.key || null;
    if (!android || key === observedAccount) return;
    observedAccount = key;
    if (user) window.prompt('ii-notification-device', '');
    void syncDevice(user).catch(scheduleRegistrationRetry);
  }
  function scheduleRegistrationRetry() {
    if (registrationRetry) return;
    registrationRetry = setTimeout(() => {
      registrationRetry = null;
      void syncDevice().catch(scheduleRegistrationRetry);
    }, 30000);
  }
  window.iiReceiveNotificationDevice = (status, value) => {
    deviceStatus = status;
    if (status === 'ready' && typeof value === 'string' && value.length >= 80) token = value;
    if (status === 'unavailable') {
      if (deviceAccount()) setTimeout(() => {
        if (deviceAccount() && !document.hidden) window.prompt('ii-notification-device', '');
      }, 30000);
      return;
    }
    if (status === 'denied') {
      token = '';
      void syncDevice(null).catch(scheduleRegistrationRetry);
      return;
    }
    void syncDevice().catch(scheduleRegistrationRetry);
  };
  if (android) {
    observeAccount();
    const main = document.getElementById('screen-main');
    if (main) new MutationObserver(observeAccount).observe(main, {
      attributes: true, attributeFilter: ['class', 'style', 'hidden']
    });
    window.addEventListener('pageshow', observeAccount);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && deviceAccount()) {
        window.prompt('ii-notification-device', '');
        void syncDevice().catch(scheduleRegistrationRetry);
      }
    });
  }

  const style = element('style');
  style.textContent = `
#appAppearanceDialog .view-preference-field { padding-block: 7px !important }
#appAppearanceDialog .ii-notification-channel img,
#appAppearanceDialog .ii-notification-channel svg { display:block; width:23px; height:23px }
#appAppearanceDialog .ii-notification-channel[aria-busy=true] { opacity:.65 }
#appAppearanceDialog .ii-update-field { display:flex; align-items:center; justify-content:space-between; gap:12px; padding-block:8px; margin:0 20px 20px }
#appAppearanceDialog .ii-update-field .app-android-description { font-size:12px }
#appAppearanceDialog .ii-update-field #iiUpdateCheck { flex:none; width:44px; height:44px; padding:0; border-radius:50%; font-size:21px; line-height:1 }
#iiChannelResult { width:min(360px,calc(100% - 36px)); padding:20px; color:var(--text-main); background:var(--card-bg); border:1px solid var(--card-border); border-radius:18px }
#iiChannelResult::backdrop { background:#0008 }
#iiChannelResult h2 { font-size:18px; margin:0 0 10px }
#iiChannelResult p { font-size:14px; margin:0 0 16px }
#iiChannelResult button { min-height:40px; padding:6px 18px; border:0; border-radius:12px; background:var(--accent); color:#142006 }
#iiNotificationsDialog .ii-notifications-empty[hidden], #appAppearanceDialog .view-preference-field[hidden] { display:none }
#iiNotificationsDialog .ii-notifications-heading { padding:9px 14px }
#iiNotificationsDialog .ii-notifications-heading h2 { font-size:18px; line-height:1.2 }
#iiNotificationsDialog .ii-notifications-close {
  width:34px; height:34px; min-width:34px; min-height:34px; font-size:22px; border-radius:9px
}
#iiNotificationsDialog .ii-personal-inbox { display:grid; gap:8px; text-align:left; padding:12px 16px 16px }
#iiNotificationsDialog .ii-personal-inbox:empty { padding:0 }
.app-notifications-button .ii-inbox-badge {
  position:absolute; top:1px; right:1px; display:grid; place-items:center; box-sizing:border-box;
  min-width:15px; height:15px; padding:0 3px; border:1px solid var(--card-bg,#202020);
  border-radius:10px; background:#BC2826; color:#fff; font:700 9px/1 system-ui,sans-serif;
  font-variant-numeric:tabular-nums; pointer-events:none
}
.app-notifications-button .ii-inbox-badge[hidden] { display:none }
#iiNotificationsDialog .ii-inbox-card {
  position:relative; overflow:hidden; min-width:0; border:1px solid var(--card-border);
  border-radius:12px; background:var(--card-bg); white-space:normal
}
#iiNotificationsDialog .ii-inbox-card [hidden] { display:none }
#iiNotificationsDialog .ii-inbox-card details { position:relative; padding:0; border:0 }
#iiNotificationsDialog .ii-inbox-card summary {
  position:relative; display:block; box-sizing:border-box; margin:0; padding:0;
  min-height:38px; list-style:none; border-radius:11px; overflow:hidden;
  cursor:pointer; user-select:none; text-align:left; color:#152006; touch-action:pan-y pinch-zoom
}
#iiNotificationsDialog .ii-inbox-card summary::-webkit-details-marker { display:none }
#iiNotificationsDialog .ii-inbox-card summary::marker { content:'' }
#iiNotificationsDialog .ii-inbox-card summary::after { content:none }
#iiNotificationsDialog .ii-inbox-swipe-track {
  position:absolute; inset:0; border-radius:inherit; pointer-events:none;
  background:#E53935; color:#14070a; opacity:var(--ii-inbox-track-opacity,0);
  transition:opacity .22s ease
}
#iiNotificationsDialog .ii-inbox-swipe-face {
  position:relative; display:grid; box-sizing:border-box; min-height:38px; width:100%;
  grid-template-columns:minmax(0,1fr) 12px; align-items:center; gap:10px; padding:7px 12px;
  border-radius:inherit; background:#BAEB49; font-weight:700; line-height:1.25;
  overflow-wrap:anywhere; transform:translateX(var(--ii-inbox-swipe-x,0px));
  transition:transform .22s ease
}
#iiNotificationsDialog .ii-inbox-card[data-read] .ii-inbox-swipe-face {
  background:var(--ii-inbox-read-bg,#414447); color:var(--ii-inbox-read-ink,#fff)
}
html[data-app-theme="light"] #iiNotificationsDialog {
  --ii-inbox-read-bg:#DFE2E4; --ii-inbox-read-ink:#22282C
}
#iiNotificationsDialog .ii-inbox-card[data-dragging] .ii-inbox-swipe-face,
#iiNotificationsDialog .ii-inbox-card[data-dragging] .ii-inbox-swipe-track,
#iiNotificationsDialog .ii-inbox-card[data-dragging] .ii-inbox-bin { transition:none }
#iiNotificationsDialog .ii-inbox-card .dropdown-arrow {
  display:inline-flex; align-items:center; justify-content:center; justify-self:end;
  width:12px; height:12px; font-size:12px; font-weight:800; line-height:1; margin:0;
  color:inherit; transform-origin:center; transition:transform .25s ease
}
#iiNotificationsDialog .ii-inbox-card details[open] .dropdown-arrow { transform:rotate(180deg) }
#iiNotificationsDialog .ii-inbox-card summary:focus-visible .ii-inbox-swipe-face {
  outline:2px solid currentColor; outline-offset:-4px
}
#iiNotificationsDialog .ii-inbox-swipe-track .ii-inbox-bin {
  position:absolute; right:12px; top:50%;
  opacity:var(--ii-inbox-trash-opacity,0);
  transform:translate(var(--ii-inbox-trash-offset,10px),-50%) scale(var(--ii-inbox-trash-scale,.72));
  transition:opacity .2s ease,transform .2s ease
}
#iiNotificationsDialog .ii-inbox-bin {
  position:relative; display:block; width:22px; height:23px; flex:0 0 22px
}
#iiNotificationsDialog .ii-inbox-bin-lid {
  position:absolute; left:2px; top:5px; width:18px; height:2px;
  border-radius:1px; background:currentColor; transform-origin:left center;
  transform:rotate(var(--ii-inbox-lid,0deg))
}
#iiNotificationsDialog .ii-inbox-bin-lid::before {
  content:''; position:absolute; inset:-3px 6px auto; height:4px;
  border:2px solid currentColor; border-bottom:0; border-radius:2px 2px 0 0
}
#iiNotificationsDialog .ii-inbox-bin::after {
  content:''; position:absolute; inset:9px 4px 2px; box-sizing:border-box;
  border:2px solid currentColor; border-top:0; border-radius:0 0 3px 3px
}
#iiNotificationsDialog .ii-inbox-pending {
  position:relative; display:grid; grid-template-columns:22px minmax(0,1fr) auto;
  align-items:center; box-sizing:border-box; min-height:38px; gap:9px; padding:4px 6px 5px 10px;
  background:#E53935; color:#14070a; border-radius:11px
}
#iiNotificationsDialog .ii-inbox-pending .ii-inbox-bin { animation:iiInboxBinPulse .85s ease-in-out infinite }
#iiNotificationsDialog .ii-inbox-pending .ii-inbox-bin-lid {
  animation:iiInboxBinLid .85s ease-in-out infinite alternate
}
#iiNotificationsDialog .ii-inbox-card[data-delete-state="sending"] .ii-inbox-pending .ii-inbox-bin,
#iiNotificationsDialog .ii-inbox-card[data-delete-state="sending"] .ii-inbox-pending .ii-inbox-bin-lid,
#iiNotificationsDialog .ii-bulk-bar[data-delete-state="sending"] .ii-inbox-bin,
#iiNotificationsDialog .ii-bulk-bar[data-delete-state="sending"] .ii-inbox-bin-lid {
  animation:none
}
@keyframes iiInboxBinPulse { 50% { transform:scale(1.13) } }
@keyframes iiInboxBinLid { to { transform:rotate(-32deg) translateY(-1px) } }
#iiNotificationsDialog .ii-inbox-pending-status { font-size:13px; font-weight:700; line-height:1.2 }
#iiNotificationsDialog .ii-inbox-progress {
  position:absolute; inset:auto 0 0; height:3px; background:#24111580; transform-origin:left center
}
#iiNotificationsDialog .ii-inbox-pending button.ii-inbox-undo {
  background:var(--card-bg); color:var(--text-main); border:0; border-radius:8px; padding:4px 9px;
  min-height:30px; width:auto; margin:0; font-size:12px; font-weight:700; box-shadow:none
}
#iiNotificationsDialog .ii-personal-inbox p {
  margin:0; padding:10px 12px 0; text-align:left; white-space:pre-wrap; overflow-wrap:anywhere
}
#iiNotificationsDialog .ii-inbox-row-footer {
  display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; gap:10px; padding:8px 12px 10px
}
#iiNotificationsDialog .ii-inbox-row-footer time { color:var(--text-secondary); font-size:12px; white-space:nowrap }
#iiNotificationsDialog .ii-inbox-open-section {
  box-sizing:border-box; display:grid; place-items:center; width:100%; min-width:0; height:35px;
  margin:0; padding:0 6px; border:0; border-radius:8px; background:var(--accent,#BAEB49);
  color:#152006; font-family:inherit; font-size:13px;
  font-weight:700; line-height:1.2; text-align:center; white-space:normal; overflow-wrap:anywhere; cursor:pointer
}
html[data-app-layout=desktop] #iiNotificationsDialog .ii-inbox-open-section {
  justify-self:end; width:max-content; max-width:100%; padding-inline:12px;
}
#iiNotificationsDialog .ii-inbox-pickup-contacts{grid-column:1/-1;display:grid;gap:6px}
#iiNotificationsDialog .ii-inbox-pickup-contacts[hidden]{display:none}
#iiNotificationsDialog .ii-inbox-pickup-contacts>a{
  box-sizing:border-box;display:flex;align-items:center;gap:6px;min-height:28px;padding:3px 8px;
  border-radius:8px;background:var(--accent);color:#152006;font-size:12px;
  font-weight:700;line-height:1.25;text-decoration:none;overflow-wrap:anywhere
}
#iiNotificationsDialog .ii-inbox-pickup-contacts>a>span{display:flex;flex:none}
#iiNotificationsDialog .ii-inbox-pickup-contacts svg{display:block;width:16px;height:16px}
#iiNotificationsDialog .ii-inbox-open-section:focus-visible { outline:2px solid var(--accent-ink,var(--accent)); outline-offset:2px }
#iiNotificationsDialog p.ii-inbox-delete-error {
  padding:8px 12px 10px; color:var(--danger-text,#fb8a85); font-size:13px
}
#iiNotificationsDialog .ii-inbox-sr {
  position:absolute; width:1px; height:1px; padding:0; overflow:hidden; clip-path:inset(50%); white-space:nowrap
}
#iiNotificationsDialog .ii-inbox-retry[hidden] { display:none }
@media (prefers-reduced-motion: reduce) {
  #iiNotificationsDialog .ii-inbox-card *,
  #iiNotificationsDialog .ii-inbox-card *::before { animation:none!important; transition:none!important }
}
`;
  document.head.append(style);
  const bulkStyle = element('style');
  bulkStyle.textContent = `
#iiNotificationsDialog .ii-bulk-actions { display:flex; align-items:center; gap:8px; margin-left:auto }
#iiNotificationsDialog .ii-bulk-count { color:var(--text-secondary); font-size:12px; }
#iiNotificationsDialog .ii-bulk-remove { min-width:38px; height:38px; border:1px solid var(--danger); color:var(--danger); border-radius:10px; background:transparent; cursor:pointer }
#iiNotificationsDialog .ii-bulk-select { background:transparent; color:var(--accent-ink); border:0; padding:6px; cursor:pointer }
#iiNotificationsDialog .ii-bulk-checkbox { flex:0 0 20px; width:20px; height:20px; margin:0; accent-color:var(--accent); cursor:pointer }
#iiNotificationsDialog [hidden].ii-bulk-checkbox, #iiNotificationsDialog [hidden].ii-bulk-bar { display:none }
#iiNotificationsDialog[data-bulk-select] .ii-inbox-swipe-face > .dropdown-arrow { display:none !important }
#iiNotificationsDialog .ii-bulk-bar { margin:0 16px 14px; flex:none }
#iiNotificationsDialog .ii-bulk-bar [hidden] { display:none }
#iiNotificationsDialog .ii-bulk-bar[data-delete-state="error"] {
  display:block; background:var(--surface-dark); color:var(--danger); padding:10px;
}
#iiNotificationsDialog .ii-bulk-bar[data-delete-state="error"][hidden] { display:none }
@media (prefers-reduced-motion:reduce) {
  #iiNotificationsDialog .ii-bulk-bar *, #iiNotificationsDialog .ii-bulk-bar *::before {animation:none!important}
}
`;
  document.head.append(bulkStyle);
  function showResult(message, title = 'Личные уведомления') {
    const modal = element('dialog');
    modal.id = 'iiChannelResult';
    const heading = element('h2', '', title);
    heading.id = 'iiChannelResultTitle';
    modal.setAttribute('aria-labelledby', heading.id);
    const close = element('button', '', 'Понятно');
    close.type = 'button';
    close.onclick = () => modal.close();
    modal.append(heading, element('p', '', message), close);
    modal.addEventListener('close', () => modal.remove(), { once: true });
    document.body.append(modal);
    modal.showModal();
  }
  function telegramIcon() {
    const icon = element('span');
    icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#229ED9"/><path fill="white" d="m5.4 11.4 12.7-4.9c.6-.2 1.1.2.9 1l-2.2 10c-.2.7-.6.9-1.2.5l-3.3-2.5-1.6 1.5c-.2.2-.4.3-.6.3l.2-3.4 6-5.4c.3-.2 0-.3-.4-.1L8.5 13l-3.2-1c-.7-.2-.7-.5.1-.8z"/></svg>';
    return icon;
  }
  function mountSettings() {
    const dialog = document.getElementById('appAppearanceDialog');
    const controls = dialog?.querySelector('.app-settings-controls');
    if (!controls || document.getElementById('iiPersonalChannel')) return;
    dialog.querySelector('#appPushTitle')?.closest('section')?.remove();
    const note = dialog.querySelector('.app-settings-note');
    if (note) note.textContent = 'Тема и размер экрана сохраняются на этом устройстве. Канал уведомлений сохраняется в вашей учётной записи.';
    const row = element('div', 'view-preference-field');
    const title = element('span', 'view-preference-label', 'Личные уведомления');
    title.id = 'iiPersonalChannelLabel';
    const toggle = element('div', 'view-preference-toggle ii-notification-channel');
    toggle.id = 'iiPersonalChannel';
    toggle.setAttribute('role', 'radiogroup');
    toggle.setAttribute('aria-labelledby', title.id);
    const buttons = {};
    let current = '';
    let loading = false;
    let selectedAccount;
    function sync() {
      toggle.setAttribute('aria-busy', String(loading));
      for (const [key, button] of Object.entries(buttons)) {
        button.disabled = loading || !selectedAccount;
        button.setAttribute('aria-checked', String(current === key));
        button.tabIndex = current ? (current === key ? 0 : -1) : (key === 'telegram' ? 0 : -1);
      }
    }
    async function choose(channel) {
      const user = account();
      if (!user || loading || selectedAccount?.key !== user.key) return;
      loading = true;
      sync();
      try {
        if (channel === 'android' && android && token && !ownerSession()) await syncDevice(user);
        const result = await request(user, 'set', { channel });
        if (deviceAccount()?.key !== user.key) return;
        current = result.channel;
        if (dialog.open) showResult('Канал сохранён. Личные уведомления будут приходить в «' + labels[current] + '».');
      } catch (error) {
        if (dialog.open && account()?.key === user.key) {
          const message = channel === 'android' && android && deviceStatus === 'denied'
            ? 'Разрешите уведомления для INTERNET INSTALLER в настройках Android и снова откройте приложение.'
            : error.message || 'Не удалось сохранить канал. Попробуйте ещё раз.';
          showResult(message);
        }
      } finally {
        loading = false;
        sync();
      }
    }
    for (const channel of Object.keys(labels)) {
      const button = element('button');
      button.type = 'button';
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-label', labels[channel]);
      button.title = labels[channel];
      if (channel === 'telegram') button.append(telegramIcon());
      else {
        const image = element('img');
        image.src = './assets/brand/favicon.svg';
        image.alt = '';
        button.append(image);
      }
      button.onclick = () => void choose(channel);
      button.onkeydown = event => {
        if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 'telegram' : event.key === 'End' ? 'android' : (channel === 'telegram' ? 'android' : 'telegram');
        buttons[next].focus();
        void choose(next);
      };
      buttons[channel] = button;
      toggle.append(button);
    }
    sync();
    row.append(title, toggle);
    controls.append(row);
    async function refresh() {
      selectedAccount = account();
      row.hidden = !selectedAccount;
      current = '';
      if (!selectedAccount) { sync(); return; }
      const user = selectedAccount;
      loading = true;
      sync();
      try {
        const result = await request(user, 'get');
        if (account()?.key === user.key) current = result.channel;
      } catch (_) { /* Selection can be retried while this account is active. */ }
      finally { loading = false; sync(); }
    }
    new MutationObserver(() => { if (dialog.open && !loading) void refresh(); })
      .observe(dialog, { attributes: true, attributeFilter: ['open'] });
    if (dialog.open) void refresh();
  }

  function mountUpdate() {
    const card = document.getElementById('iiNativeUpdateCard');
    const button = document.getElementById('iiUpdateCheck');
    if (!card || !button || card.classList.contains('ii-update-field')) return;
    const copy = element('div');
    const title = card.querySelector('h3');
    title.textContent = 'Обновления приложения';
    copy.append(...Array.from(card.children).filter(child => child !== button));
    button.textContent = '🔄';
    button.title = 'Проверить обновления';
    button.setAttribute('aria-label', button.title);
    card.classList.add('ii-update-field');
    card.replaceChildren(copy, button);
  }

  const inboxCacheKey = 'ii-personal-inbox-v2';
  const pendingNotificationKey = 'ii-pending-notification-v1';
  const inboxRefreshAge = 45_000;
  let inbox = null;
  let renderInbox = () => {};
  let openInboxEntry = null;
  let showInbox = null;
  let pendingNotificationId = null;
  if (android) {
    try {
      const saved = JSON.parse(localStorage.getItem(pendingNotificationKey));
      if (saved && /^[1-9]\d{0,18}$/.test(saved.id) && Date.now() - saved.at < 86_400_000) {
        pendingNotificationId = saved.id;
      }
    } catch (_) {}
  }

  function readCount(value, entries) {
    return Number.isSafeInteger(value) && value >= 0
      ? value
      : (entries || []).filter(entry => !entry.read_at).length;
  }

  function bellButton() {
    return document.querySelector('.app-notifications-button[aria-controls="iiNotificationsDialog"]');
  }

  function renderUnreadBadge() {
    const bell = bellButton();
    if (!bell) return;
    let badge = bell.querySelector('.ii-inbox-badge');
    if (!badge) {
      badge = element('small', 'ii-inbox-badge');
      badge.setAttribute('aria-hidden', 'true');
      bell.append(badge);
    }
    const pendingReads = (inbox?.entries || []).filter(entry => !entry.read_at
      && (inbox.reading.has(String(entry.id)) || inbox.bulk?.ids.has(String(entry.id)))).length;
    const unread = Math.max(0, (inbox?.unread || 0) - pendingReads);
    badge.hidden = !unread;
    const label = unread > 99 ? '99+' : String(unread);
    if (badge.textContent !== label) badge.textContent = label;
    bell.setAttribute('aria-label', unread ? 'Уведомления. Непрочитанных: ' + unread : 'Уведомления');
  }

  function clearInboxCache() {
    try { localStorage.removeItem(inboxCacheKey); } catch (_) {}
  }

  function persistInbox(session) {
    try {
      const data = JSON.stringify({
        owner: session.owner, entries: session.entries, checkedAt: session.checkedAt, unread: session.unread
      });
      if (data.length <= 500_000) localStorage.setItem(inboxCacheKey, data);
      else clearInboxCache();
    } catch (_) { clearInboxCache(); }
  }

  function selectInbox(user) {
    const owner = user && JSON.stringify([user.endpoint, user.key]);
    if ((inbox?.owner || null) === owner) return inbox;
    if (inbox) {
      inbox.controller?.abort();
      inbox.opening?.controller.abort();
      clearInboxCache();
    }
    inbox = null;
    if (owner) {
      let saved;
      try { saved = JSON.parse(localStorage.getItem(inboxCacheKey)); } catch (_) {}
      if (saved && saved.owner !== owner) clearInboxCache();
      const canRestore = saved?.owner === owner && Array.isArray(saved.entries)
        && Date.now() - saved.checkedAt < 86_400_000;
      inbox = {
        owner, entries: canRestore ? saved.entries : null,
        unread: canRestore ? readCount(saved.unread, saved.entries) : 0,
        checkedAt: canRestore ? saved.checkedAt : 0, attemptedAt: 0, attemptedFocusId: null,
        focusedId: null, opening: null, openError: null, reading: new Set(),
        revision: 0, error: false, controller: null, refreshAgain: false
      };
    }
    renderInbox();
    return inbox;
  }

  function hasNoticeHeading(notice, pattern) {
    return [notice.title, ...String(notice.body || '').split(/\r?\n/, 4)]
      .some(line => pattern.test(String(line || '').trim()));
  }

  function pickupNotice(notice) {
    return notice && notice.section === 'tmcRequest'
      && hasNoticeHeading(notice, /^(?:[^\p{L}]*)(?:Сегодня выдача ТМЦ|Выдача ТМЦ сегодня)$/iu);
  }

  function loadPickupContacts(session) {
    if (session.pickupContacts) return session.pickupContacts;
    const city = currentUser?.city, url = CITIES_CONFIG[city]?.reportsScriptUrl;
    if (!isConfiguredCityUrl(url)) return Promise.reject(new Error('Скрипт участка не настроен'));
    session.pickupContacts = requestCityReadJsonp(url, {action: 'tmcPickupContacts', city},
      '__beelineTmcPickupContactsCallback_', 15000)
      .then(result => {
        if (result?.status !== 'success' || !Array.isArray(result.contacts)) {
          throw new Error(result?.message || 'Не удалось получить контакты');
        }
        return result.contacts;
      })
      .catch(error => {
        session.pickupContacts = null;
        throw error;
      });
    return session.pickupContacts;
  }

  async function renderPickupContacts(row, session) {
    if (!session || !pickupNotice(row.notice) || row.contacts.dataset.owner === session.owner) return;
    row.contacts.dataset.owner = session.owner;
    row.contacts.hidden = false;
    row.contacts.textContent = 'Загружаем контакты…';
    const current = () => inbox === session && row.contacts.isConnected
      && row.contacts.dataset.owner === session.owner && pickupNotice(row.notice);
    try {
      const contacts = await loadPickupContacts(session);
      if (!current()) return;
      const links = [];
      for (const contact of contacts) {
        const href = pwTelegramChatHref(contact)
          || (/^\d{5,20}$/.test(contact.telegramId || '') ? 'tg://user?id=' + contact.telegramId : '');
        if (!href) continue;
        const link = element('a', '', contact.name);
        const icon = document.createElement('span');
        icon.innerHTML = pwTelegramIcon();
        link.prepend(icon);
        link.href = href;
        link.title = contact.role;
        links.push(link);
      }
      row.contacts.replaceChildren(...links);
      if (!links.length) row.contacts.textContent = 'Контакты Telegram не указаны.';
    } catch (_) {
      if (!current()) return;
      delete row.contacts.dataset.owner;
      row.contacts.textContent = 'Не удалось загрузить контакты Telegram.';
    }
  }

  function noticeTarget(notice) {
    if (pickupNotice(notice)) return null;
    if (notice.section === 'tmcStock'
      || notice.section === 'tmcRequest' && hasNoticeHeading(notice, /^[^\p{L}]*Вам выданы ТМЦ$/iu)) {
      return typeof openMyEquipment === 'function'
        && { label: '📦 Мой виртуальный склад', open: () => openMyEquipment() };
    }
    if (notice.section === 'hours' && hasNoticeHeading(notice, /^[^\p{L}]*Команда за день$/iu)) {
      return typeof staffBoardAllowed === 'function' && staffBoardAllowed()
        && { label: '🕐 Часы по дням', open: () => openStaffBoard(1) };
    }
    const item = String(notice.item_id || '');
    const period = /^\d{4}-(?:0[1-9]|1[0-2])$/.test(item) ? item : '';
    const revision = /^[a-z0-9_-]{1,100}$/i.test(item) ? item : '';
    switch (notice.section) {
      case 'schedule':
        return typeof openMySchedule === 'function'
          && { label: '📅 Рабочий график', open: () => openMySchedule(true) };
      case 'shiftSwap':
        return /^[a-f0-9]{24}$/.test(item) && typeof openShiftSwapDetail === 'function'
          && { label: '🔄 Обмены сменами', open: () => openShiftSwapDetail(item) };
      case 'refarb':
      case 'refarbManager': {
        if (typeof openRefarb !== 'function') return null;
        const manager = notice.section === 'refarbManager';
        return (manager ? typeof rfUiManager === 'function' && rfUiManager() : typeof rfUiAssigned === 'function' && rfUiAssigned())
          && { label: '🛠️ Рефарб оборудования', open: () => openRefarb(manager) };
      }
      case 'salary':
        return typeof openMySalary === 'function'
          && { label: '💰 Моя зарплата', open: () => openMySalary(period) };
      case 'agency':
        return typeof openMyPayout === 'function'
          && { label: '💵 Агентское вознаграждение', open: () => openMyPayout('agency', period) };
      case 'payrollReview':
        return typeof managementAllowed === 'function' && managementAllowed() && typeof openPayrollManagement === 'function'
          && { label: '💰 Зарплата', open: () => openPayrollManagement(revision) };
      case 'payoutReview':
        return typeof managementAllowed === 'function' && managementAllowed() && typeof openPayrollManagement === 'function'
          && { label: '💵 Агентское вознаграждение', open: () => openPayrollManagement(revision, 'swap') };
      case 'gameMatch':
        return /^mk_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(item)
          && typeof openEntertainment === 'function'
          && { label: '🎮 Открыть матч', open: () => openEntertainment(item) };
      case 'employees':
        return typeof managementAllowed === 'function' && managementAllowed() && typeof openAdminEmployees === 'function'
          && { label: '👤 Список сотрудников', open: () => openAdminEmployees() };
      case 'pprPlans':
        return typeof openPprPlans === 'function'
          && { label: '📈 Планы по ППР', open: () => openPprPlans() };
      case 'managementEvent':
        return typeof engineerEventAllowed === 'function' && engineerEventAllowed() && typeof openManagementEvent === 'function'
          && { label: '📣 Мероприятия', open: () => openManagementEvent() };
      case 'returnsPersonal':
        return typeof openReturnsHub === 'function'
          && { label: '📦 Возврат оборудования', open: () => openReturnsHub('pending') };
      case 'tmcRequest':
        return typeof openTmcRequest === 'function'
          && { label: '📨 Выдача ТМЦ', open: () => openTmcRequest() };
      case 'tmcManage':
        return typeof managementAllowed === 'function' && managementAllowed() && typeof openTmcRequestsManagement === 'function'
          && { label: '📦 Заявки на Выдачу ТМЦ', open: () => openTmcRequestsManagement() };
      case 'hours':
        return typeof openMyHours === 'function'
          && { label: '🕐 Часы и дни', open: () => openMyHours() };
      case 'debts':
        return typeof openActDebts === 'function'
          && { label: '📑 Долги по актам', open: () => openActDebts() };
      default:
        return null;
    }
  }

  function canShowPush() {
    return !ownerSession() && !document.hidden && !document.documentElement.hasAttribute('data-ii-startup')
      && document.body.dataset.viewAuth !== 'true' && !!openInboxEntry;
  }

  async function showPendingNotification(user, session, retry = false) {
    if (!pendingNotificationId || !canShowPush()) return;
    const id = pendingNotificationId;
    if (session.entries?.some(notice => String(notice.id) === id)) {
      session.opening?.controller.abort();
      session.opening = null;
      session.openError = null;
      session.focusedId = id;
      renderInbox();
      if (openInboxEntry(id)) clearPendingNotification();
      return;
    }
    if (session.opening?.id === id || (!retry && session.openError === id)) return;
    session.opening?.controller.abort();
    const controller = new AbortController();
    const opening = { id, controller };
    session.opening = opening;
    session.openError = null;
    showInbox?.();
    renderInbox();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const result = await request(user, 'open', {notificationId: id}, controller.signal);
      if (inbox !== session || session.opening !== opening || pendingNotificationId !== id) return;
      if (result.notification === null) {
        clearPendingNotification();
        showResult('Уведомление недоступно для этой учётной записи.', 'Уведомления');
        return;
      }
      if (String(result.notification?.id) !== id) throw new Error('Получено другое уведомление.');
      session.focusedId = id;
      if (!(session.entries || []).some(notice => String(notice.id) === id)) {
        session.entries = [result.notification, ...(session.entries || [])];
      }
    } catch (_) {
      if (inbox === session && session.opening === opening && pendingNotificationId === id) session.openError = id;
    } finally {
      clearTimeout(timeout);
      if (session.opening === opening) {
        session.opening = null;
        if (inbox === session) {
          renderInbox();
          if (!session.openError && pendingNotificationId === id && canShowPush() && openInboxEntry(id)) {
            clearPendingNotification();
          }
        }
      }
    }
  }

  function clearPendingNotification() {
    pendingNotificationId = null;
    try { localStorage.removeItem(pendingNotificationKey); } catch (_) {}
  }

  async function refreshInbox(force = false) {
    const user = account();
    const session = selectInbox(user);
    if (!session) return;
    if (document.hidden) {
      if (force) session.refreshAgain = true;
      return;
    }
    void showPendingNotification(user, session, force);
    const focusId = document.getElementById('iiNotificationsDialog')?.open ? session.focusedId : null;
    if (session.controller) {
      if (force || (focusId && session.attemptedFocusId !== focusId)) session.refreshAgain = true;
      return;
    }
    force = force || session.refreshAgain;
    session.refreshAgain = false;
    const now = Date.now();
    const repeated = session.attemptedFocusId === focusId && now - session.attemptedAt < 5000;
    if (!force && (repeated || now - session.checkedAt < inboxRefreshAge)) return;
    session.attemptedAt = now;
    session.attemptedFocusId = focusId;
    session.error = false;
    const revision = session.revision;
    const controller = new AbortController();
    session.controller = controller;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    renderInbox();
    try {
      const result = await request(user, 'inbox', focusId ? { focusId } : {}, controller.signal);
      if (inbox !== session || deviceAccount()?.key !== user.key || revision !== session.revision) return;
      if (!Array.isArray(result.notifications)) throw new Error('Не удалось загрузить уведомления.');
      const focused = session.entries?.find(entry => String(entry.id) === session.focusedId);
      session.entries = focused && !result.notifications.some(entry => String(entry.id) === session.focusedId)
        ? [...result.notifications, focused] : result.notifications;
      session.unread = readCount(result.unreadCount, session.entries);
      session.checkedAt = Date.now();
      persistInbox(session);
    } catch (_) {
      if (inbox === session && !session.entries) session.error = true;
    } finally {
      clearTimeout(timeout);
      session.controller = null;
      if (inbox === session) {
        renderInbox();
        void showPendingNotification(user, session);
        if (session.refreshAgain) {
          session.refreshAgain = false;
          void refreshInbox(true);
        }
      }
    }
  }

  function changeInboxEntry(session, id, patch) {
    const entries = session.entries || [];
    const before = entries.find(entry => String(entry.id) === id);
    const after = before && patch && { ...before, ...patch };
    if (before) {
      session.unread = Math.max(0, session.unread
        + (after && !after.read_at ? 1 : 0) - (!before.read_at ? 1 : 0));
    }
    session.entries = entries.flatMap(entry => String(entry.id) !== id ? [entry] : after ? [after] : []);
    // A request already running may contain the previous state of this entry.
    session.revision++;
    if (session.controller) session.refreshAgain = true;
    persistInbox(session);
  }

  async function markInboxRead(id) {
    const user = account();
    const session = selectInbox(user);
    const notice = session?.entries?.find(entry => String(entry.id) === id);
    if (!notice || notice.read_at || session.reading.has(id)) return;
    session.reading.add(id);
    renderInbox();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      await request(user, 'read', { notificationId: id }, controller.signal);
      if (inbox !== session || deviceAccount()?.key !== user.key) return;
      changeInboxEntry(session, id, { read_at: Math.floor(Date.now() / 1000) });
    } catch (_) {
      // On failure the entry stays unread and the next opening may retry.
    } finally {
      clearTimeout(timeout);
      session.reading.delete(id);
      if (inbox === session) renderInbox();
    }
  }

  const inboxUndoMs = 5000;
  const inboxReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function inboxBin() {
    const bin = element('span', 'ii-inbox-bin');
    bin.setAttribute('aria-hidden', 'true');
    bin.append(element('span', 'ii-inbox-bin-lid'));
    return bin;
  }

  function bindInboxSwipe(card, summary, swipeFace, startDelete) {
    let pointer = null;
    let suppressClick = false;

    function resetSwipe() {
      card.removeAttribute('data-dragging');
      for (const property of [
        '--ii-inbox-swipe-x', '--ii-inbox-track-opacity', '--ii-inbox-trash-opacity',
        '--ii-inbox-trash-offset', '--ii-inbox-trash-scale', '--ii-inbox-lid'
      ]) card.style.removeProperty(property);
    }

    summary.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick = false;
      if (pointer || card.dataset.deleteState || card.closest('[data-bulk-select]') || !swipeFace.contains(event.target)) return;
      pointer = {
        id: event.pointerId, x: event.clientX, y: event.clientY,
        threshold: Math.min(96, Math.max(52, card.clientWidth * .25)),
        dragging: false
      };
    });

    summary.addEventListener('pointermove', event => {
      if (!pointer || pointer.id !== event.pointerId) return;
      const left = pointer.x - event.clientX;
      const vertical = Math.abs(event.clientY - pointer.y);
      if (!pointer.dragging) {
        if (Math.max(Math.abs(left), vertical) < 9) return;
        if (left < 9 || vertical > left * .85) { pointer = null; return; }
        pointer.dragging = true;
        suppressClick = true;
        card.setAttribute('data-dragging', '');
        // Touch and pen already have implicit capture on the pressed child.
        // Moving that capture mid-gesture fires lostpointercapture on the child.
        if (event.pointerType === 'mouse') summary.setPointerCapture(event.pointerId);
      }

      // Keep the rounded right edge of the green row visible while dragging.
      const distance = Math.min(Math.max(0, left), Math.max(0, card.clientWidth - 34));
      const progress = Math.min(1, distance / pointer.threshold);
      card.style.setProperty('--ii-inbox-swipe-x', -distance + 'px');
      card.style.setProperty('--ii-inbox-track-opacity', String(Math.min(1, distance / 12)));
      card.style.setProperty('--ii-inbox-trash-opacity', String(Math.min(1, Math.max(0, (distance - 14) / 28))));
      card.style.setProperty('--ii-inbox-trash-offset', 10 * (1 - progress) + 'px');
      card.style.setProperty('--ii-inbox-trash-scale', String(.72 + progress * .28));
      card.style.setProperty('--ii-inbox-lid', -25 * progress + 'deg');
    });

    function finish(event) {
      if (!pointer || pointer.id !== event.pointerId) return;
      const active = pointer;
      pointer = null;
      resetSwipe();
      const left = active.x - event.clientX;
      const vertical = Math.abs(active.y - event.clientY);
      if (event.type === 'pointerup' && left >= active.threshold && (active.dragging || vertical <= left * .85)) {
        suppressClick = true;
        startDelete();
      }
    }

    summary.addEventListener('pointerup', finish);
    summary.addEventListener('pointercancel', finish);
    summary.addEventListener('lostpointercapture', event => {
      if (event.target === summary) finish(event);
    });
    summary.addEventListener('pointerleave', event => {
      if (pointer && !pointer.dragging && event.pointerType === 'mouse') finish(event);
    });
    summary.addEventListener('click', event => {
      if (suppressClick && event.detail !== 0) {
        event.preventDefault();
        event.stopPropagation();
        suppressClick = false;
      }
    }, true);
  }

  async function collapseInboxCard(card, spacing) {
    if (inboxReducedMotion.matches || !card.isConnected) return;
    const height = card.getBoundingClientRect().height;
    const collapse = card.animate([
      { height: height + 'px', opacity: 1, marginBottom: '0px' },
      { height: '0px', opacity: 0, marginBottom: -spacing + 'px' }
    ], { duration: 220, easing: 'ease-in', fill: 'forwards' });
    await collapse.finished.catch(() => {});
  }

  async function onDeleteConfirm(id, user, session, collapse) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      await request(user, 'dismiss', { notificationId: id }, controller.signal);
      if (inbox !== session || deviceAccount()?.key !== user.key) return;
      changeInboxEntry(session, id, null);
      await collapse();
      return true;
    } finally {
      clearTimeout(timeout);
    }
  }

  function setupInboxDeletion(dialog, row, id) {
    const { card, details, summary, swipeFace, pending, undo, countdown, progress, live, error } = row;
    let timer;
    let ticks;
    let animation;

    function stopTimer() {
      clearTimeout(timer);
      clearInterval(ticks);
      animation?.cancel();
      animation = null;
    }

    function restore() {
      stopTimer();
      const focused = pending.contains(document.activeElement);
      delete card.dataset.deleteState;
      details.hidden = false;
      pending.hidden = true;
      undo.hidden = false;
      progress.hidden = false;
      if (focused && dialog.open) summary.focus({ preventScroll: true });
    }

    undo.onclick = () => {
      if (card.dataset.deleteState !== 'waiting') return;
      restore();
      live.textContent = 'Удаление отменено.';
    };

    function startDelete() {
      const user = account();
      const session = selectInbox(user);
      if (!session || card.dataset.deleteState || !card.isConnected) return;
      card.dataset.deleteState = 'waiting';
      error.hidden = true;
      details.hidden = true;
      pending.hidden = false;
      live.textContent = 'Уведомление будет удалено через 5 секунд.';
      undo.focus({ preventScroll: true });
      const deadline = Date.now() + inboxUndoMs;
      function updateCountdown() {
        countdown.textContent = 'Удаление через ' + Math.max(1, Math.ceil((deadline - Date.now()) / 1000)) + ' с';
      }
      updateCountdown();
      ticks = setInterval(updateCountdown, 250);
      if (!inboxReducedMotion.matches) {
        animation = progress.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
          { duration: inboxUndoMs, easing: 'linear', fill: 'forwards' });
      }
      timer = setTimeout(async () => {
        if (inbox !== session || deviceAccount()?.key !== user.key || !card.isConnected) { restore(); return; }
        stopTimer();
        card.dataset.deleteState = 'sending';
        countdown.textContent = 'Удаляем…';
        if (document.activeElement === undo && dialog.open) pending.focus({ preventScroll: true });
        undo.hidden = true;
        progress.hidden = true;
        try {
          const removed = await onDeleteConfirm(id, user, session, async () => {
            card.dataset.deleteState = 'collapsing';
            await collapseInboxCard(card, 8);
          });
          if (inbox !== session || !card.isConnected) return;
          if (!removed) { restore(); return; }
          live.textContent = 'Уведомление удалено.';
          const focused = card.contains(document.activeElement);
          const neighbor = card.nextElementSibling || card.previousElementSibling;
          delete card.dataset.deleteState;
          renderInbox();
          if (focused && dialog.open) {
            const target = neighbor?.querySelector('summary:not([hidden])') || dialog.querySelector('.ii-notifications-close');
            target?.focus({ preventScroll: true });
          }
        } catch (_) {
          if (inbox !== session || !card.isConnected) return;
          restore();
          error.hidden = false;
          error.textContent = 'Не удалось подтвердить удаление. Попробуйте снова.';
        }
      }, inboxUndoMs);
    }

    bindInboxSwipe(card, summary, swipeFace, startDelete);
    return stopTimer;
  }

  function mountInbox() {
    const dialog = document.getElementById('iiNotificationsDialog');
    const empty = dialog?.querySelector('.ii-notifications-empty');
    if (!empty || dialog.querySelector('.ii-personal-inbox')) return;
    const list = element('div', 'ii-personal-inbox');
    const status = empty.querySelector('strong');
    const message = empty.querySelector('p');
    const retry = element('button', 'ii-inbox-retry', 'Повторить');
    retry.type = 'button';
    retry.hidden = true;
    retry.onclick = () => void refreshInbox(true);
    empty.append(retry);
    const live = element('span', 'ii-inbox-sr');
    live.setAttribute('role', 'status');
    const heading = dialog.querySelector('.ii-notifications-heading');
    const close = dialog.querySelector('.ii-notifications-close');
    if (!heading || !close) return;
    const actions = element('div', 'ii-bulk-actions');
    const selectButton = element('button', 'ii-bulk-select', 'Выбрать');
    selectButton.type = 'button';
    const count = element('span', 'ii-bulk-count');
    const deleteButton = element('button', 'ii-bulk-remove', '🗑');
    deleteButton.type = 'button';
    deleteButton.setAttribute('aria-label', 'Удалить выбранные уведомления');
    actions.append(selectButton, count, deleteButton);
    close.before(actions);
    const bulkBar = element('div', 'ii-inbox-pending ii-bulk-bar');
    bulkBar.hidden = true;
    const bulkBin = inboxBin();
    const bulkText = element('span', 'ii-inbox-pending-status');
    const bulkUndo = element('button', 'ii-inbox-undo', 'Отмена');
    bulkUndo.type = 'button';
    const bulkProgress = element('span', 'ii-inbox-progress');
    bulkProgress.setAttribute('aria-hidden', 'true');
    bulkBar.append(bulkBin, bulkText, bulkUndo, bulkProgress);
    dialog.append(list, bulkBar, live);
    const rows = new Map();
    const selected = new Set();
    let selecting = false;
    let bulkError = '';
    let displayedOwner = null;
    const formatDate = new Intl.DateTimeFormat('ru-KZ', { dateStyle: 'short', timeStyle: 'short' });
    function clearSelection() {
      selected.clear();
      selecting = false;
    }
    function paintBulkCountdown(pending) {
      const remaining = Math.max(0, pending.deadline - Date.now());
      const label = 'Удаление через ' + Math.max(1, Math.ceil(remaining / 1000)) + ' с · Выбрано ' + pending.ids.size;
      if (bulkText.textContent !== label) bulkText.textContent = label;
      bulkProgress.style.transform = 'scaleX(' + Math.min(1, remaining / inboxUndoMs) + ')';
    }
    function flipSelection(id) {
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      selecting = selected.size > 0;
      renderInbox();
    }
    selectButton.onclick = () => {
      if (selecting) clearSelection();
      else selecting = true;
      renderInbox();
    };
    dialog.addEventListener('close', () => {
      clearSelection();
      renderInbox();
    });
    bulkUndo.onclick = () => {
      const pending = inbox?.bulk;
      if (!pending || pending.sending) return;
      clearTimeout(pending.timer);
      clearInterval(pending.tick);
      inbox.bulk = null;
      live.textContent = 'Удаление отменено.';
      renderInbox();
    };
    deleteButton.onclick = () => {
      const user = account();
      const session = selectInbox(user);
      if (!session || session.bulk || !selected.size) return;
      const ids = new Set(selected);
      clearSelection();
      bulkError = '';
      const deadline = Date.now() + inboxUndoMs;
      const pending = {ids, deadline, sending: false};
      session.bulk = pending;
      live.textContent = 'Выбранные уведомления будут удалены через 5 секунд.';
      pending.tick = setInterval(() => {
        if (inbox !== session) { clearInterval(pending.tick); return; }
        paintBulkCountdown(pending);
      }, 100);
      pending.timer = setTimeout(async () => {
        clearInterval(pending.tick);
        if (inbox !== session || deviceAccount()?.key !== user.key) return;
        pending.sending = true;
        renderInbox();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15_000);
        try {
          await request(user, 'dismissMany', {notificationIds: [...ids]}, controller.signal);
          if (inbox !== session || deviceAccount()?.key !== user.key) return;
          const entries = session.entries || [];
          session.unread = Math.max(0, session.unread - entries.filter(entry => ids.has(String(entry.id)) && !entry.read_at).length);
          session.entries = entries.filter(entry => !ids.has(String(entry.id)));
          session.revision++;
          if (session.controller) session.refreshAgain = true;
          persistInbox(session);
          live.textContent = 'Выбранные уведомления удалены.';
        } catch (_) {
          if (inbox === session) bulkError = 'Не удалось подтвердить удаление. Попробуйте снова.';
        } finally {
          clearTimeout(timeout);
          if (inbox === session) {
            session.bulk = null;
            renderInbox();
          }
        }
      }, inboxUndoMs);
      renderInbox();
      bulkUndo.focus({preventScroll:true});
    };

    renderInbox = () => {
      renderUnreadBadge();
      const owner = inbox?.owner || null;
      if (owner !== displayedOwner) {
        displayedOwner = owner;
        for (const row of rows.values()) row.dispose();
        rows.clear();
        list.replaceChildren();
        live.textContent = '';
        bulkError = '';
        clearSelection();
      }
      const opening = inbox?.opening || inbox?.openError;
      const bulk = inbox?.bulk;
      const entries = opening ? [] : (inbox?.entries || []).filter(entry => !bulk?.ids.has(String(entry.id)));
      dialog.toggleAttribute('data-bulk-select', selecting);
      count.hidden = !selected.size;
      count.textContent = selected.size ? 'Выбрано ' + selected.size : '';
      deleteButton.hidden = !selected.size;
      selectButton.hidden = android || (!selecting && (!entries.length || !!bulk));
      selectButton.textContent = selecting ? 'Отмена' : 'Выбрать';
      bulkBar.hidden = !bulk && !bulkError;
      bulkBar.dataset.deleteState = bulk ? (bulk.sending ? 'sending' : 'waiting') : 'error';
      bulkBin.hidden = !bulk;
      bulkUndo.hidden = !bulk || bulk.sending;
      bulkProgress.hidden = !bulk || bulk.sending;
      if (bulk && !bulk.sending) paintBulkCountdown(bulk);
      else bulkText.textContent = bulk ? 'Удаляем…' : bulkError;
      const nextIds = new Set(entries.map(notice => String(notice.id)));
      for (const [id, row] of rows) {
        if (!nextIds.has(id) && row.card.dataset.deleteState !== 'collapsing') {
          row.dispose();
          row.card.remove();
          rows.delete(id);
        }
      }
      let position = list.firstChild;
      for (const notice of entries) {
        const id = String(notice.id);
        let row = rows.get(id);
        if (!row) {
          const card = element('div', 'ii-inbox-card');
          const details = element('details');
          const summary = element('summary');
          const swipeTrack = element('span', 'ii-inbox-swipe-track');
          swipeTrack.setAttribute('aria-hidden', 'true');
          swipeTrack.append(inboxBin());
          const swipeFace = element('span', 'ii-inbox-swipe-face');
          const title = element('span', 'ii-inbox-row-title');
          const arrow = element('span', 'dropdown-arrow', '▼');
          arrow.setAttribute('aria-hidden', 'true');
          const check = element('input', 'ii-bulk-checkbox');
          check.type = 'checkbox';
          check.setAttribute('aria-label', 'Выбрать уведомление');
          check.hidden = true;
          check.addEventListener('click', event => event.stopPropagation());
          check.addEventListener('change', () => flipSelection(id));
          let held = false;
          let hold = null;
          let origin = null;
          function cancelHold() { clearTimeout(hold); hold = null; }
          summary.addEventListener('pointerdown', event => {
            held = false;
            if (event.pointerType !== 'touch' || selecting || inbox?.bulk || card.dataset.deleteState) return;
            origin = [event.clientX, event.clientY];
            hold = setTimeout(() => {
              held = true;
              flipSelection(id);
            }, 500);
          });
          summary.addEventListener('pointermove', event => {
            if (hold && Math.hypot(event.clientX - origin[0], event.clientY - origin[1]) > 9) cancelHold();
          });
          for (const event of ['pointerup', 'pointercancel', 'pointerleave']) summary.addEventListener(event, cancelHold);
          summary.addEventListener('contextmenu', event => { if (held || selecting) event.preventDefault(); });
          summary.addEventListener('click', event => {
            if (event.target === check) return;
            if (held || selecting) {
              event.preventDefault();
              event.stopImmediatePropagation();
              if (!held) flipSelection(id);
              held = false;
            }
          }, true);
          const body = element('p');
          const targetButton = element('button', 'ii-inbox-open-section');
          targetButton.type = 'button';
          targetButton.addEventListener('click', () => {
            const user = account();
            if (selecting || !user || inbox?.owner !== JSON.stringify([user.endpoint, user.key]) || !row.notice) return;
            const target = noticeTarget(row.notice);
            if (!target) return;
            dialog.close();
            void target.open();
          });
          const footer = element('div', 'ii-inbox-row-footer');
          const time = element('time');
          const pending = element('div', 'ii-inbox-pending');
          pending.hidden = true;
          pending.tabIndex = -1;
          const undo = element('button', 'ii-inbox-undo', 'Отмена');
          undo.type = 'button';
          const countdown = element('span', 'ii-inbox-pending-status');
          countdown.setAttribute('aria-hidden', 'true');
          const progress = element('span', 'ii-inbox-progress');
          progress.setAttribute('aria-hidden', 'true');
          pending.append(inboxBin(), countdown, undo, progress);
          swipeFace.append(title, arrow, check);
          summary.append(swipeTrack, swipeFace);
          const contacts = element('div', 'ii-inbox-pickup-contacts');
          contacts.hidden = true;
          footer.append(time, targetButton, contacts);
          details.append(summary, body, footer);
          const error = element('p', 'ii-inbox-delete-error');
          error.hidden = true;
          error.setAttribute('role', 'alert');
          card.append(details, pending, error);
          row = { card, details, summary, swipeFace, title, arrow, check, body, targetButton, time, contacts, pending, undo, countdown, progress, live, error, notice: null };
          const disposeDelete = setupInboxDeletion(dialog, row, id);
          row.dispose = () => { cancelHold(); disposeDelete(); };
          details.addEventListener('toggle', () => {
            if (details.open && dialog.open && card.isConnected && rows.get(id) === row) {
              void markInboxRead(id);
              void renderPickupContacts(row, inbox);
            }
          });
          rows.set(id, row);
        }
        row.check.hidden = !selecting;
        row.check.checked = selected.has(id);
        row.arrow.hidden = selecting;
        if (selecting) row.details.open = false;
        row.card.toggleAttribute('data-read', Boolean(notice.read_at) || inbox.reading.has(id));
        const target = noticeTarget(notice);
        row.targetButton.hidden = !target;
        if (target && row.targetButton.textContent !== target.label) row.targetButton.textContent = target.label;
        if (!row.notice || row.notice.title !== notice.title || row.notice.body !== notice.body
          || row.notice.created_at !== notice.created_at || row.notice.section !== notice.section || row.notice.item_id !== notice.item_id) {
          row.notice = notice;
          if (!pickupNotice(notice)) {
            row.contacts.hidden = true;
            row.contacts.replaceChildren();
            delete row.contacts.dataset.owner;
          } else if (row.details.open) void renderPickupContacts(row, inbox);
          const brand = /^[^\p{L}\p{N}]*INTERNET INSTALLER$/iu;
          const lines = String(notice.body || '').trim().split(/\r?\n/);
          if (brand.test(lines[0]?.trim())) lines.shift();
          let title = String(notice.title || '').trim();
          if (!title || brand.test(title)) {
            const firstLine = lines.find(line => line.trim())?.trim() || 'Уведомление';
            const characters = Array.from(firstLine);
            title = characters.length > 76 ? characters.slice(0, 75).join('') + '…' : firstLine;
          }
          row.title.textContent = title;
          row.body.textContent = lines.join('\n').trim();
          const date = new Date(Number(notice.created_at) * 1000);
          row.time.textContent = Number.isNaN(date.getTime()) ? '' : formatDate.format(date);
        }
        while (position?.dataset.deleteState === 'collapsing' && position !== row.card) {
          position = position.nextSibling;
        }
        if (row.card !== position) list.insertBefore(row.card, position);
        position = row.card.nextSibling;
      }
      empty.hidden = rows.size > 0;
      retry.hidden = !inbox?.error && !inbox?.openError;
      if (empty.hidden) return;
      if (inbox?.opening) {
        status.textContent = 'Уведомления';
        message.textContent = 'Открываем уведомление…';
      } else if (inbox?.openError) {
        status.textContent = 'Не удалось открыть уведомление';
        message.textContent = 'Проверьте подключение и нажмите «Повторить».';
      } else if (!inbox) {
        status.textContent = 'Уведомления';
        message.textContent = 'Войдите в приложение, чтобы увидеть уведомления.';
      } else if (inbox.entries) {
        status.textContent = 'Уведомлений пока нет';
        message.textContent = 'Здесь появятся новые личные уведомления.';
      } else if (inbox.error) {
        status.textContent = 'Не удалось загрузить уведомления';
        message.textContent = 'Проверьте подключение к интернету.';
      } else {
        status.textContent = 'Уведомления';
        message.textContent = 'Загружаем…';
      }
    };
    showInbox = () => {
      if (!dialog.open) {
        dialog.showModal();
        bellButton()?.setAttribute('aria-expanded', 'true');
      }
    };
    openInboxEntry = id => {
      const row = rows.get(id);
      if (!row) return false;
      showInbox();
      row.details.open = true;
      row.summary.focus({ preventScroll: true });
      row.card.scrollIntoView({ block: 'start' });
      void markInboxRead(id);
      return true;
    };
    new MutationObserver(() => {
      if (dialog.open) {
        const session = selectInbox(account());
        if (session) void loadPickupContacts(session).catch(() => {});
        renderInbox();
        void refreshInbox();
      }
    }).observe(dialog, { attributes: true, attributeFilter: ['open'] });
    renderInbox();
  }

  function mount() {
    if (android) { mountSettings(); mountUpdate(); }
    mountInbox();
  }
  mount();
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });

  const syncInbox = () => void refreshInbox();
  const main = document.getElementById('screen-main');
  if (main) new MutationObserver(syncInbox).observe(main, {
    attributes: true, attributeFilter: ['class', 'style', 'hidden']
  });
  window.iiInboxOpenPush = value => {
    const id = String(value || '');
    if (!android || !/^[1-9]\d{0,18}$/.test(id)) return false;
    if (pendingNotificationId === id) return true;
    pendingNotificationId = id;
    try { localStorage.setItem(pendingNotificationKey, JSON.stringify({ id, at: Date.now() })); } catch (_) {}
    if (inbox) inbox.focusedId = null;
    void refreshInbox(true);
    return true;
  };
  window.iiInboxReceivedPush = () => void refreshInbox(true);
  window.iiInboxResumed = () => {
    const staleAfterPause = inbox && !inbox.controller && Date.now() - inbox.attemptedAt >= 7000;
    void refreshInbox(Boolean(staleAfterPause));
  };
  new MutationObserver(syncInbox).observe(document.body, {
    attributes: true, attributeFilter: ['data-view-auth']
  });
  window.addEventListener('ii-startup-finished', syncInbox);
  document.addEventListener('visibilitychange', syncInbox);
  window.addEventListener('pageshow', syncInbox);
  window.addEventListener('online', syncInbox);
  setInterval(syncInbox, inboxRefreshAge);
  syncInbox();
})();
