// The words come first. Then the lake: from above, or in 3D. This decides which of the two is
// shown, goes from one to the other, and turns the pages.

const root = document.documentElement;
const stage = document.querySelector('.lake');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const words = () => [document.querySelector('.who'), document.querySelector('.foot') ?? document.querySelector('.who')];

const VIEWS = {
	above: {
		scene: () => import('./above/lake.js'),
		label: 'Cast the line. A small boat on a lake full of fish, seen from above.',
		still: () => stage.querySelector('noscript').textContent,
		paper: { alpha: false },
	},
	'3d': {
		scene: () => import('./block/lake.js'),
		label: 'Cast the line. The lake in 3D, cut out as a block: someone fishing from a small boat, with fish below. The arrow keys turn it.',
		still: () => '<img class="still" src="img/block.webp" width="1200" height="919" alt="The lake in 3D, cut out as a block: someone fishing from a small boat, with fish below.">',
		paper: { alpha: true, stencil: true },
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
	if (!next || !old) {
		old?.rest();
		if (old) old.canvas.hidden = true;
		shown = name;
		picture(next ? '' : name);
		if (!next) return;
		next.canvas.hidden = false;
		next.start();
		await fade(next.canvas, 0, 1, 450).finished;
	} else if (name === '3d') {
		// The flat lake fades from around the block, which then tilts down into view.
		next.canvas.hidden = false;
		next.start(old.place());
		old.stop();
		await fade(old.canvas, 1, 0, 240).finished;
		shown = name;
		old.canvas.hidden = true;
		old.rest();
	} else {
		// The other way about: tilt up until the boat is where the flat lake has it.
		await old.leave(next.place());
		if (wanted !== name) {
			next.rest();
			return old.stay();
		}
		old.stop();
		next.canvas.hidden = false;
		next.start();
		await fade(next.canvas, 0, 1, 240).finished;
		shown = name;
		old.canvas.hidden = true;
		old.rest();
	}
	stage.classList.add('drawn');
}

// For the checks, and for anyone curious enough to open the console.
stage.made = made;

// --- The two words that change it ---

const OTHER = { above: '3d', '3d': 'above' };
const home = () => root.classList.contains('home');

/** Put the choice in the address and in the toggle. */
function tell() {
	for (const input of document.querySelectorAll('.views input')) input.checked = input.value === wanted;
	if (!home()) return;
	const url = new URL(location);
	if (wanted === '3d') url.searchParams.set('view', '3d');
	else url.searchParams.delete('view');
	if (url.href !== location.href) history.replaceState(null, '', url);
}

document.addEventListener('change', (e) => {
	if (!e.target.matches('.views input')) return;
	try { localStorage.setItem('view', e.target.value); } catch { /* then it is not remembered */ }
	show(e.target.value);
});
// Someone is about to choose: get the other view ready.
for (const sign of ['pointerover', 'focusin', 'touchstart']) document.addEventListener(sign, (e) => { if (e.target.closest?.('.views') && !busy) prepare(OTHER[wanted]).catch(() => {}); }, { passive: true });

// --- From page to page ---
// The pages are ordinary files and the links ordinary links. But both show the same lake, so
// rather than start it again, fetch the other page, change the words, and let the boat move over.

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
	const view = new URL(location).searchParams.get('view') === '3d' ? '3d' : 'above';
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
