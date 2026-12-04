(() => {
  const dialog = document.getElementById('aclu-votes-dialog');
  const trigger = document.getElementById('aclu-votes-open');
  if (!dialog || !trigger) return;
  trigger.addEventListener('click', () => dialog.showModal());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
})();

// Shared acknowledgment for desktop profiles and the mobile candidate view.
(() => {
  if (window.RIEPPartnershipCredit) return;
  function create() {
    const credit = document.createElement('p');
    credit.className = 'riep-partnership-credit';
    credit.style.margin = '16px 0 0';
    credit.style.fontSize = '14px';
    credit.style.lineHeight = '1.6';
    credit.append('This work is supported in partnership with the ');
    const link = document.createElement('a');
    link.textContent = 'Elections Officials Communications Tracker';
    link.href = 'https://www.junkipedia.org/dashboards_pro/public/2026-eos-communications-tracker';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.color = 'inherit';
    link.style.textDecoration = 'underline';
    credit.append(link, ' (Thessalia Merivaki and Mara Suttmann-Lea).');
    return credit;
  }
  window.RIEPPartnershipCredit = {create};
  if (location.pathname.startsWith('/candidates/') && !document.querySelector('.riep-partnership-credit')) {
    const footer = document.querySelector('footer .shell') || document.querySelector('footer') || document.querySelector('main');
    if (footer) footer.append(create());
  }
})();

// Share the same attributed 2026 results used in search and the mobile guide.
(() => {
  if (document.body.dataset.profileLevel === 'municipal') return;
  if (window.RIEPResults2026 || document.querySelector('script[src*="election-results-2026.js"]')) return;
  const script = document.createElement('script');
  script.src = '/election-results-2026.js?v=20261119';
  document.head.append(script);
})();

// The December 1 Junkipedia snapshot for reelected state legislators.
(async () => {
  const profile = location.pathname.match(/^\/candidates\/([a-z0-9-]+)\.html$/);
  const stack = document.querySelector('main .stack');
  if (!profile || !stack) return;

  const escape = value => String(value).replace(/[&<>"']/g, character =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[character]);
  const platforms = {
    X: ['𝕏', '#182940'],
    Facebook: ['f', '#175ab8'],
    Instagram: ['◎', '#a62c67'],
    Bluesky: ['B', '#1464aa'],
    YouTube: ['▶', '#a52222'],
    TikTok: ['♪', '#182940']
  };
  const icon = platform => `<span class="dl-icon" aria-hidden="true" style="--platform:${platforms[platform][1]}">${platforms[platform][0]}</span>`;
  const dateFormat = new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', dateStyle:'medium', timeStyle:'short'});
  const snapshotDates = ['2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-28','2026-11-29','2026-11-30','2026-12-01'];
  const dayFormat = new Intl.DateTimeFormat('en-US', {timeZone:'UTC', month:'short', day:'numeric'});
  const formatDay = day => dayFormat.format(new Date(day + 'T12:00:00Z'));
  try {
    const live = await fetch('https://raw.githubusercontent.com/nicklabriolauri/Rhode-Island-Elections-Project/main/data/digital_listening_latest.json', {
      signal: AbortSignal.timeout(3500), cache:'no-cache'
    }).then(response => response.ok ? response.json() : null).catch(() => null);
    const fresh = live?.dates?.length === 8 && live?.checkedAt && live?.profiles;
    const dates = fresh ? live.dates : snapshotDates;
    const response = fresh ? null : await fetch('/data/digital_listening_2026.json');
    if (response && !response.ok) return;
    const candidate = (fresh ? live.profiles : await response.json())[profile[1]];
    if (!candidate) return;

    const footer = document.querySelector('footer.footer .shell') || document.querySelector('footer.footer');
    if (footer && !footer.querySelector('.riep-social-media-credit')) {
      const credit = document.createElement('p');
      credit.className = 'riep-social-media-credit';
      credit.textContent = 'Social Media data via Civic Lens';
      footer.append(credit);
    }

    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/candidates/digital-listening.css';
    document.head.append(css);

    const accounts = Object.entries(candidate.accounts);
    const links = accounts.length ? `<ul class="dl-accounts" aria-label="Social media accounts">${accounts.map(([platform,url]) =>
      `<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${icon(platform)}${platform}</a></li>`).join('')}</ul>` : '';
    const total = Object.values(candidate.days).flatMap(Object.values).reduce((sum,count) => sum + count, 0);
    const days = dates.map(date => Object.entries(candidate.days[date] || {}));
    const maximum = Math.max(1, ...days.map(day => day.reduce((sum,[,n]) => sum+n, 0)));
    const chart = total ? `<figure><figcaption><strong>${total} posts captured · ${formatDay(dates[0])}–${formatDay(dates[7])}</strong><small>Daily counts in Eastern time. ${fresh ? 'Today is partial.' : 'The first and last days are partial.'}</small></figcaption><ol class="dl-days" role="list">${days.map((day,index) => {
      const count = day.reduce((sum,[,n]) => sum+n, 0);
      const label = day.map(([platform,n]) => `${n} on ${platform}`).join(', ');
      const date = dates[index];
      return `<li><div class="dl-bar"><b aria-label="${count} posts${label ? ': '+label : ''}">${count}</b>${day.map(([platform,n]) =>
        `<i aria-hidden="true" style="height:${n/maximum*66}px;--platform:${platforms[platform][1]}"></i>`).join('')}</div><time datetime="${date}" aria-label="${formatDay(date)}">${Number(date.slice(-2))}</time></li>`;
    }).join('')}</ol><p class="dl-caption">${[...new Set(days.flatMap(day=>day.map(([platform])=>platform)))].map(platform => icon(platform)+' '+platform).join(' &nbsp; ')}</p></figure>` : '';
    const posts = candidate.posts.length ? `<h3>Latest captured posts</h3><ol class="dl-posts" role="list">${candidate.posts.map(post => `
      <li><article><div class="dl-meta">${icon(post.platform)}<span>${post.platform}</span><time datetime="${escape(post.time)}">${dateFormat.format(new Date(post.time))} ET</time></div>
      ${post.context ? `<div class="dl-context"><strong>Conversation context</strong><blockquote>${escape(post.context)}</blockquote></div><p class="dl-caption">Post by ${escape(candidate.name)}</p>` : ''}
      ${post.body ? `<blockquote>${escape(post.body)}</blockquote>` : '<p>Open the original to view this post.</p>'}
      <a href="${escape(post.url)}" target="_blank" rel="noopener noreferrer">Open on ${post.platform} ↗</a></article></li>`).join('')}</ol>` :
      '<p>No posts from matched accounts in this snapshot.</p>';
    const portrait = document.querySelector('img.portrait')?.getAttribute('src');
    const section = document.createElement('section');
    section.id = 'digital-listening';
    section.className = 'card digital-listening';
    section.setAttribute('aria-labelledby','digital-listening-title');
    section.innerHTML = `<div class="dl-heading">${portrait ? `<img src="${escape(portrait)}" alt="" width="52" height="52" loading="lazy">` : ''}<h2 id="digital-listening-title">Social Media Activity</h2></div>${links}${chart}${posts}<p class="dl-caption">Social Media data via Civic Lens · ${fresh ? 'Last checked '+dateFormat.format(new Date(live.checkedAt))+' ET' : 'December 1, 2026 export'}</p>`;
    const previous = document.getElementById(section.id);
    const sources = document.getElementById('sources');
    if (previous) previous.replaceWith(section);
    else if (sources?.parentElement === stack) sources.before(section);
    else stack.append(section);
    const tabs = document.querySelector('.tabs .shell');
    const preview = document.querySelector('.preview');
    if (preview && /^Candidate profile under construction\b/i.test(preview.textContent.trim())) {
      const review = preview.textContent.trim().replace(/^Candidate profile under construction\s*(?:·\s*)?/i, '');
      if (review) preview.textContent = review;
      else preview.remove();
    }
    if (/^(Under construction|Profile notes)$/i.test(sources?.querySelector('h2')?.textContent.trim() || '')) {
      sources.remove();
      tabs?.querySelectorAll('a[href="#sources"]').forEach(link => link.remove());
    }
    if (tabs && !tabs.querySelector('a[href="#digital-listening"]')) {
      const link = document.createElement('a');
      link.href = '#digital-listening';
      link.textContent = 'Social Media Activity';
      tabs.append(link);
    }
    if (location.hash === '#digital-listening' && !previous) section.scrollIntoView();
  } catch (error) {
    console.warn('Social Media Activity could not load.', error);
  }
})();
