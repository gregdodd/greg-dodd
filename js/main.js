// The words come first. Once they are on screen, fetch the lake; if this browser cannot draw
// it, show a picture instead, which is not downloaded until then.

const stage = document.querySelector('.lake');
const canvas = stage.querySelector('canvas');
const parts = ['gl', 'kinds', 'chance', 'flock', 'fish', 'giants', 'water', 'ripples', 'mesh', 'shapes', 'boat', 'angler', 'tackle', 'lure', 'cast'];

/** The same still picture that is shown without JavaScript. */
function showPicture() {
  if (stage.querySelector('.still')) return;
  stage.insertAdjacentHTML('beforeend', stage.querySelector('noscript').textContent);
  document.documentElement.classList.add('printed');
}

function hidePicture() {
  stage.querySelector('.still')?.remove();
  document.documentElement.classList.remove('printed');
}

async function start() {
  const small = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: small ? 'low-power' : 'default' });
  if (!gl) throw null;
  // Ask for every module at once, not one after another as each is found to need the next.
  for (const part of parts) document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: new URL(`${part}.js`, import.meta.url) }));
  const { mountScene } = await import('./scene.js');
  await mountScene({
    stage, canvas, gl,
    words: [document.querySelector('.who'), document.querySelector('.hint')],
    onCast: () => stage.classList.add('cast'),
    onLost: showPicture,
    onBack: hidePicture,
  });
}

// A frame, and then a moment after it: by now the page has been painted.
requestAnimationFrame(() => setTimeout(() => start().catch((error) => {
  canvas.remove();
  showPicture();
  if (error) console.error(error);
})));
