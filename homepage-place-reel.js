(() => {
  const reel = document.getElementById('heroPlaceReel');
  if (!reel) return;

  // Municipalities listed in the homepage's local maps chooser.
  const places = ['Cranston', 'Central Falls', 'Newport', 'Providence', 'Woonsocket'];
  const storageKey = 'riep-hero-last-place';
  let previous;
  try {
    previous = sessionStorage.getItem(storageKey);
  } catch {
    // The reel also works when browser storage is unavailable.
  }
  const options = places.filter(place => place !== previous);
  const place = options[Math.floor(Math.random() * options.length)];
  try {
    sessionStorage.setItem(storageKey, place);
  } catch {
    // Remembering the last place is optional.
  }

  const phrase = name => name + ' works.';
  const finish = () => {
    reel.textContent = phrase(place);
    reel.removeAttribute('aria-label');
    reel.removeAttribute('role');
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !reel.animate) {
    finish();
    return;
  }

  reel.setAttribute('aria-label', phrase(place));
  reel.setAttribute('role', 'img');
  const track = document.createElement('span');
  track.className = 'hero-reel-track';
  track.setAttribute('aria-hidden', 'true');
  for (const name of ['Rhode Island', ...options.filter(name => name !== place), place]) {
    const item = document.createElement('span');
    item.className = 'hero-reel-item';
    item.textContent = phrase(name);
    track.append(item);
  }
  reel.replaceChildren(track);
  const animation = track.animate([
    {transform: 'translateY(0)'},
    {transform: 'translateY(-' + (track.children.length - 1) * 1.14 + 'em)'}
  ], {duration: 1050, easing: 'cubic-bezier(.2,.75,.2,1)', fill: 'forwards'});
  animation.finished.then(finish, finish);
})();
