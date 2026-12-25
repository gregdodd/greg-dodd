// Presses the toggle in every awkward rhythm, in the Chrome on this computer, and then looks at
// the picture itself: does it show the view that was asked for last, and is it moving?
//
//     node tools/switch.mjs [how many browsers at once]
//
// Needs Chrome (or CHROME=/path/to/it) and nothing else. Takes about four minutes.

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const site = fileURLToPath(new URL('..', import.meta.url));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp' };

// Two copies of the site: /now/, and /late/, where the view that is not shown first takes a while to arrive.
const server = createServer(async (ask, answer) => {
	const [, copy, name] = new URL(ask.url, 'http://x').pathname.match(/^\/(now|late-summer|late-winter)\/(.*)$/) ?? [];
	if (copy?.startsWith('late') && name.startsWith(`js/${copy.slice(5)}/`)) await wait(1500);
	try {
		const body = readFileSync(join(site, name || 'index.html'));
		answer.writeHead(200, { 'content-type': TYPES[extname(name || 'index.html')] ?? 'text/plain', 'cache-control': 'no-store' }).end(body);
	} catch { answer.writeHead(404).end(); }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;

async function browser() {
	const home = mkdtempSync(join(tmpdir(), 'lake-'));
	const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--use-angle=metal', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
	let port;
	for (let i = 0; i < 100 && !port; i++) {
		await wait(100);
		try { port = readFileSync(join(home, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not yet */ }
	}
	const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
	const socket = new WebSocket(tab.webSocketDebuggerUrl);
	await new Promise((done) => { socket.onopen = done; });
	const waiting = new Map();
	const errors = [];
	let id = 0;
	socket.onmessage = ({ data }) => {
		const m = JSON.parse(data);
		if (m.id) waiting.get(m.id)(m.result ?? {});
		else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? 'error');
	};
	const send = (method, params = {}) => new Promise((done) => {
		waiting.set(++id, done);
		socket.send(JSON.stringify({ id, method, params }));
	});
	await send('Runtime.enable');
	await send('Page.enable');
	const run = async (source) => (await send('Runtime.evaluate', { expression: `(async () => { ${source} })()`, awaitPromise: true, returnByValue: true })).result?.value;
	const close = async () => {
		socket.close();
		chrome.kill();
		await wait(300);
		rmSync(home, { recursive: true, force: true, maxRetries: 5 });
	};
	return { send, run, errors, close };
}

/**
 * What the picture shows, whatever the page says about itself. In summer there are dark fish far
 * from the boat, and no snow. In winter nearly everything is snow, there is dark ice in one
 * place, and somebody in a red jacket on it. A lake that is half frozen is neither.
 */
const LOOK = `
	const image = new Image();
	image.src = 'data:image/png;base64,' + data;
	await image.decode();
	const c = Object.assign(document.createElement('canvas'), { width: innerWidth, height: innerHeight });
	const x = c.getContext('2d');
	x.drawImage(image, 0, 0, c.width, c.height);
	const { data: d } = x.getImageData(0, 0, c.width, c.height);
	const squares = new Set();
	let snow = 0, red = 0;
	for (let i = 0; i < d.length; i += 4) {
		const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
		if (r + g + b < 330 && b >= r) squares.add(((i / 4 % c.width) / 40 | 0) + 100 * ((i / 4 / c.width) / 40 | 0));
		if (r > 205 && b >= g && g >= r && b - r > 2 && b - r < 20) snow++;
		if (r > 150 && g < 80 && b < 70) red++;
	}
	snow /= c.width * c.height;
	const wide = squares.size / (c.width * c.height / 1600);
	return [snow > 0.55 && red > 60 ? 'winter' : wide > 0.1 && snow < 0.2 ? 'summer' : 'neither', +snow.toFixed(3), +wide.toFixed(3), red];`;

async function play({ send, run, errors }, { size, first, gap, presses, when }) {
	const other = first === 'winter' ? 'summer' : 'winter';
	const phone = size[0] < 600;
	errors.length = 0;
	await send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: phone });
	await send('Emulation.setTouchEmulationEnabled', { enabled: phone });
	await send('Page.navigate', { url: 'about:blank' });
	await send('Page.navigate', { url: `${base}/${when === 'late' ? `late-${other}` : 'now'}/about.html` });
	await wait(100);
	await run('localStorage.clear()');
	await send('Page.navigate', { url: `${base}/${when === 'late' ? `late-${other}` : 'now'}/${first === 'winter' ? '?view=winter' : ''}` });
	// Asked again and again from here, because a page on its way out never answers.
	for (let i = 0; !(await run(`return !!document.querySelector('.lake.drawn')`)); i++) {
		if (i > 300) throw new Error('The lake was never drawn');
		await wait(50);
	}
	const at = await run(`return Object.fromEntries([...document.querySelectorAll('.views input')].map((i) => { const r = i.closest('label').getBoundingClientRect(); return [i.value, [r.x + r.width / 2, r.y + r.height / 2]]; }))`);
	const press = async ([x, y]) => {
		if (phone) {
			await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
			await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		} else for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
	};
	if (when === 'cast') {
		await press([size[0] * 0.66, size[1] * 0.5]);
		await wait(500);
	}
	if (when === 'warm') {
		// Both have been seen once, so nothing is being made while the pressing goes on.
		await press(at[other]);
		await wait(1500);
		await press(at[first]);
		await wait(1500);
	}
	let last = first;
	for (let i = 0; i < presses; i++) {
		last = i % 2 ? first : other;
		await press(at[last]);
		if (when === 'calm' && i === presses - 1) {
			// Reduced motion is turned on in the middle of a change.
			await wait(200);
			await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
		}
		await wait(gap === 'any' ? Math.random() * 500 : gap);
	}
	await wait(when === 'late' ? 5500 : 2500);
	const shot = async () => (await send('Page.captureScreenshot', { format: 'png' })).data;
	const data = await shot();
	const [seen, ...numbers] = await run(`const data = '${data}'; ${LOOK}`);
	const says = await run(`return [document.documentElement.dataset.view, document.querySelector('.views input:checked').value, location.search === '?view=winter' ? 'winter' : 'summer',
		...await Promise.all(['summer', 'winter'].map(async (n) => { const v = await document.querySelector('.lake').made[n]; return v ? v.clock.on + ' ' + (v.canvas.width > 1) + ' ' + !v.canvas.hidden : 'none'; }))]`);
	await wait(300);
	const moving = (await shot()) !== data;
	const [on, off] = last === 'winter' ? [says[4], says[3]] : [says[3], says[4]];
	const good = seen === last && says.slice(0, 3).every((v) => v === last) && on === 'true true true' && (off === 'none' || off === 'false false false') && moving === (when !== 'calm') && !errors.length;
	if (when === 'calm') await send('Emulation.setEmulatedMedia', { features: [] });
	return { good, last, seen, numbers, says, moving, errors: [...errors], data };
}

const jobs = [];
for (const size of [[1440, 900], [390, 844]]) for (const first of ['summer', 'winter']) {
	for (const when of ['warm', 'cast', 'late', 'calm']) for (const gap of when === 'calm' ? [90, 700] : [0, 16, 50, 90, 150, 300, 700, 'any']) {
		const many = gap === 'any' ? 16 : gap > 200 ? 6 : 24;
		for (const presses of [many, many + 1]) jobs.push({ size, first, gap, presses, when });
	}
}
const total = jobs.length;
let bad = 0;
const near = [1, 1];
await Promise.all(Array.from({ length: +(process.argv[2] ?? 6) }, async () => {
	const one = await browser();
	for (let job; (job = jobs.shift());) {
		const r = await play(one, job);
		if (r.seen === 'winter') near[0] = Math.min(near[0], r.numbers[0]);
		if (r.seen === 'summer') near[1] = Math.min(near[1], r.numbers[1]);
		if (r.good) continue;
		bad++;
		const name = join(tmpdir(), `lake-switch-${bad}.png`);
		writeFileSync(name, Buffer.from(r.data, 'base64'));
		console.log(`FAIL  ${job.size.join('x')}, begins ${job.first}, ${job.when}, ${job.presses} presses ${job.gap} ms apart: wanted ${r.last}, shows ${r.seen}${r.moving ? '' : ', still'}`, r.numbers.join(' '), r.says.join(' | '), r.errors.join(' '), name);
	}
	await one.close();
}));
server.close();
console.log(`${bad ? 'FAIL' : 'ok  '}  ${total - bad} of ${total} rhythms end on the view asked for last (snow at least ${near[0]}, fish at least ${near[1]})`);
process.exitCode = bad ? 1 : 0;
