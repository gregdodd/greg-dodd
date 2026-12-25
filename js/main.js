// The words come first. Then the lake: in summer, or in winter. This decides which of the two is
// shown, goes from one to the other, and turns the pages.

const root = document.documentElement;
const stage = document.querySelector('.lake');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const words = () => [document.querySelector('.who'), document.querySelector('.foot') ?? document.querySelector('.who')];

const VIEWS = {
	summer: {
		scene: () => import('./summer/lake.js'),
		label: 'Cast the line. A small boat on a lake full of fish, seen from above.',
		still: () => stage.querySelector('noscript').textContent,
		paper: { alpha: false },
	},
	winter: {
		scene: () => import('./winter/lake.js'),
		label: 'Drill a hole in the ice. The same lake in winter, seen from above: someone fishing on the ice, with fish below. The arrow keys walk them about.',
		still: () => '<picture class="still"><source srcset="img/ice-tall.webp" media="(max-aspect-ratio: 4/5)"><img src="img/ice.webp" width="1600" height="1000" alt="The same lake in winter: snow, a clear place in the ice with fish under it, and someone fishing through a hole."></picture>',
		paper: { alpha: true }, // the summer can be seen through it while it freezes
	},
};

// --- One view ---

const made = {};

/** Fetch a view and get it ready, once. Nothing of it is seen yet. Gives null if this browser cannot draw it. */
const prepare = (name) => (made[name] ??= mount(name).catch((error) => {
	console.error(error);
	made[name] = null; // so that it can be tried again
	throw error;
}));

async function mount(name) {
	const canvas = document.createElement('canvas');
	const small = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
	const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: small ? 'low-power' : 'default', ...VIEWS[name].paper });
	if (!gl) return null;
	canvas.tabIndex = 0;
	canvas.hidden = true;
	canvas.className = `v${name}`;
	canvas.setAttribute('role', 'button');
	canvas.setAttribute('aria-label', VIEWS[name].label);
	stage.append(canvas);
	try {
		const { mountScene } = await VIEWS[name].scene();
		const scene = await mountScene({
			stage, canvas, gl, words,
			onCast: () => stage.classList.add('cast'),
			onLost: () => shown === name && picture(name),
			onBack: () => shown === name && picture(),
		});
		if (wanted !== name) scene.rest(); // ready, but only a guess: hold no big pictures meanwhile
		return Object.assign(scene, { canvas });
	} catch (error) {
		canvas.remove();
		throw error;
	}
}

/** A still picture instead, which is not downloaded until then. Without a name, take it away. */
function picture(name) {
	stage.querySelector('.still')?.remove();
	stage.classList.toggle('printed', !!name);
	if (name) stage.insertAdjacentHTML('beforeend', VIEWS[name].still());
}

// --- From one view to the other ---

let wanted = root.dataset.view;
let shown = '';
let busy = false;

const fade = (canvas, from, to, ms) => canvas.animate([{ opacity: from }, { opacity: to }], { duration: calm.matches ? 0 : ms, easing: 'ease-out', fill: 'both' });

/** However often and however quickly it is asked for, one change is finished before the next begins. */
async function show(name) {
	wanted = root.dataset.view = name;
	tell();
	if (busy) return;
	busy = true;
	try {
		while (shown !== wanted) await change(wanted);
	} finally {
		busy = false;
	}
}

async function change(name) {
	const old = await made[shown];
	let next;
	try {
		next = await prepare(name);
	} catch {
		// It could not be fetched. Stay with what there is.
		if (shown) wanted = root.dataset.view = shown;
		else picture((shown = name));
		return tell();
	}
	if (wanted !== name) return;
	stage.classList.remove('cast'); // there is something new to try
	if (!next || !old) {
		old?.rest();
		if (old) old.canvas.hidden = true;
		shown = name;
		picture(next ? '' : name);
		if (!next) return;
		next.canvas.hidden = false;
		next.start();
		await fade(next.canvas, 0, 1, 450).finished;
	} else {
		// Winter lies over summer. It spreads or melts toward whichever is wanted by then, and
		// the water under it only moves while it is melting.
		const [summer, winter] = name === 'winter' ? [old, next] : [next, old];
		const turned = (to) => (to ? summer.stop() : summer.start());
		winter.canvas.hidden = summer.canvas.hidden = false;
		if (name === 'winter') winter.start(0);
		turned(name === 'winter');
		shown = (await winter.freeze(() => wanted === 'winter', turned)) ? 'winter' : 'summer';
		const gone = shown === 'winter' ? summer : winter;
		gone.canvas.hidden = true;
		gone.rest();
	}
	stage.classList.add('drawn');
}

// For the checks, and for anyone curious enough to open the console.
stage.made = made;

// --- The two words that change it ---

const OTHER = { summer: 'winter', winter: 'summer' };
const home = () => root.classList.contains('home');

/** Put the choice in the address and in the toggle. */
function tell() {
	for (const input of document.querySelectorAll('.views input')) input.checked = input.value === wanted;
	if (!home()) return;
	const url = new URL(location);
	if (wanted === 'winter') url.searchParams.set('view', 'winter');
	else url.searchParams.delete('view');
	if (url.href !== location.href) history.replaceState(null, '', url);
}

document.addEventListener('change', (e) => {
	if (!e.target.matches('.views input')) return;
	try { localStorage.setItem('view', e.target.value); } catch { /* then it is not remembered */ }
	// After a click the arrow keys are for the lake again, and not for the toggle.
	if (!e.target.matches(':focus-visible')) e.target.blur();
	show(e.target.value);
});
// Someone is about to choose: get the other view ready.
for (const sign of ['pointerover', 'focusin', 'touchstart']) document.addEventListener(sign, (e) => { if (e.target.closest?.('.views') && !busy) prepare(OTHER[wanted]).catch(() => {}); }, { passive: true });

// --- From page to page ---
// The pages are ordinary files and the links ordinary links. But both show the same lake, so
// rather than start it again, fetch the other page, change the words, and let the lake make room.

let latest = '';

async function turnTo(url) {
	latest = url;
	try {
		const answer = await fetch(url);
		if (!answer.ok) throw null;
		const next = new DOMParser().parseFromString(await answer.text(), 'text/html');
		if (latest !== url) return;
		document.title = next.title;
		root.className = `${next.documentElement.className} turned`;
		for (const part of ['.who', '.page', '.foot']) {
			document.querySelector(part)?.remove();
			const other = next.querySelector(part);
			if (other) part === '.foot' ? stage.after(other) : stage.before(other);
		}
		scrollTo(0, 0);
		const title = document.querySelector('h1');
		title.tabIndex = -1;
		title.focus({ preventScroll: true });
		tell();
		(await made[shown])?.turn();
	} catch {
		location.href = url;
	}
}

document.addEventListener('click', (e) => {
	const link = e.target.closest?.('a');
	if (!link || link.origin !== location.origin || !link.pathname.endsWith('.html') || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
	e.preventDefault();
	if (link.pathname === location.pathname) return;
	history.pushState(null, '', link.href);
	turnTo(link.href);
});
addEventListener('popstate', async () => {
	// Each time the lake was left, its address said how it was seen.
	const view = new URL(location).searchParams.get('view') === 'winter' ? 'winter' : 'summer';
	await turnTo(location.href);
	if (home() && view !== wanted) show(view);
});

// A frame, and then a moment after it: by now the page has been painted.
tell();
requestAnimationFrame(() => setTimeout(async () => {
	await show(wanted);
	// Nothing else to do: fetch the other view, but do not start it.
	if (navigator.connection?.saveData) return;
	(window.requestIdleCallback ?? setTimeout)(() => window.fetchView(OTHER[wanted]), { timeout: 4000 });
}));
