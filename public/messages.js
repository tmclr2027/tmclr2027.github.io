(() => {
  const config = window.TMCLR_MESSAGE_CONFIG || {};
  if (!config.apiBase || !config.turnstileSiteKey) return;
  const form = document.querySelector('#message-form');
  const board = document.querySelector('#published-messages');
  const status = document.querySelector('#message-status');
  if (!form || !board || !status) return;
  const base = config.apiBase.replace(/\/$/, '');
  let challengeToken = '';
  let widgetId;
  const submittedAt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true
  });
  const entry = message => {
    const article = document.createElement('article');
    const meta = document.createElement('div');
    meta.className = 'message-meta';
    const heading = document.createElement('h3');
    const paragraph = document.createElement('p');
    heading.textContent = String(message.display_name || 'Anonymous');
    meta.append(heading);
    const date = new Date(Number(message.created_at));
    if (date.getTime() > 0) {
      const time = document.createElement('time');
      time.dateTime = date.toISOString();
      time.textContent = submittedAt.format(date) + ' (UTC+8)';
      meta.append(time);
    }
    paragraph.textContent = String(message.body || '');
    article.append(meta, paragraph);
    return article;
  };
  fetch(`${base}/api/messages`, { headers: { accept: 'application/json' } })
    .then(async response => { if (!response.ok) throw Error(); return response.json(); })
    .then(data => {
      const messages = Array.isArray(data.messages) ? data.messages : [];
      if (!messages.length) {
        board.querySelector('p').textContent = 'Approved messages from colleagues, students, and friends will appear here.';
        return;
      }
      const count = document.createElement('h3');
      count.className = 'message-count';
      count.textContent = messages.length === 1 ? '1 Message' : `${messages.length} Messages`;
      board.replaceChildren(count, ...messages.map(entry));
    })
    .catch(() => { board.querySelector('p').textContent = 'Messages are temporarily unavailable.'; });
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true;
  script.onload = () => {
    widgetId = window.turnstile.render('#message-challenge', {
      sitekey: config.turnstileSiteKey,
      callback: token => { challengeToken = token; },
      'expired-callback': () => { challengeToken = ''; }
    });
    form.hidden = false;
  };
  document.head.append(script);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!challengeToken) { status.textContent = 'Please complete the verification.'; return; }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    status.textContent = 'Submitting…';
    try {
      const values = new FormData(form);
      const response = await fetch(`${base}/api/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: values.get('name'), message: values.get('message'), website: values.get('website'), consent: values.get('consent') === 'on', turnstile: challengeToken })
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Submission failed');
      form.reset();
      status.textContent = result.message;
    } catch (error) { status.textContent = error.message || 'Submission failed'; }
    finally {
      challengeToken = '';
      if (widgetId !== undefined) window.turnstile.reset(widgetId);
      button.disabled = false;
    }
  });
})();
