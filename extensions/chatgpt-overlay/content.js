// On ChatGPT's page: puts Alan's room over it in an isolated frame (an extension page, so ChatGPT's
// styles and scripts cannot touch it and it cannot touch them), leaving a strip at the bottom
// uncovered for ChatGPT's own voice controls. It does not read or change ChatGPT's page.
(() => {
  if (window.__alanOverlay) return;          // injected twice (manifest + scripting): once is enough
  window.__alanOverlay = true;

  const ID = 'alan-chatgpt-overlay';
  let frame = null;
  let gap = 140;                             // px left free at the bottom for ChatGPT's controls

  chrome.storage.local.get('gap').then(({ gap: saved }) => { if (Number.isFinite(saved)) { gap = saved; place(); } });

  function place() {
    if (!frame) return;
    const full = document.fullscreenElement === document.documentElement && gap === 0;
    Object.assign(frame.style, {
      position: 'fixed', left: '0', top: '0', width: '100vw', height: `calc(100vh - ${full ? 0 : gap}px)`,
      border: '0', margin: '0', padding: '0', zIndex: '2147483646', colorScheme: 'normal', background: '#000',
    });
  }

  function show() {
    if (!frame) {
      frame = document.createElement('iframe');
      frame.id = ID;
      frame.src = chrome.runtime.getURL('overlay.html');
      frame.allow = 'fullscreen';
      frame.title = 'Alan';
      document.documentElement.appendChild(frame);
    }
    frame.style.display = 'block';
    place();
  }
  const hide = () => { if (frame) frame.style.display = 'none'; };
  const toggle = () => (frame && frame.style.display !== 'none' ? hide() : show());

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'alan:show') show();
    if (message?.type === 'alan:hide') hide();
    if (message?.type === 'alan:toggle') toggle();
  });

  // Requests from the overlay frame: only its own buttons, only these actions.
  addEventListener('message', (e) => {
    if (!frame || e.source !== frame.contentWindow || typeof e.data?.alan !== 'string') return;
    const { alan, value } = e.data;
    if (alan === 'hide') hide();
    if (alan === 'fullscreen') {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen().catch(() => {});   // the click in the frame counts as the user's gesture
    }
    if (alan === 'gap' && Number.isFinite(value)) {
      gap = Math.max(0, Math.min(400, value));
      chrome.storage.local.set({ gap });
      place();
    }
  });
  document.addEventListener('fullscreenchange', place);

  // After a reload: if this tab's audio is still being captured, Alan comes back by himself.
  chrome.runtime.sendMessage({ type: 'alan:hello' }).then((r) => { if (r?.capturing) show(); }).catch(() => {});
})();
