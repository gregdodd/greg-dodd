// Put the whole site, with the lake in both seasons, in one HTML file that works offline,
// straight from disk. For showing it to someone; the site itself does not use it.
//
//     node tools/onefile.mjs somewhere/lake.html

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';

const at = (name) => new URL(`../${name}`, import.meta.url);
const text = (name) => readFileSync(at(name), 'utf8');
const data = (name, type) => `data:${type};base64,${readFileSync(at(name)).toString('base64')}`;
const swap = (source, from, to) => {
	if (!source.includes(from)) throw new Error(`The site has changed, and this no longer finds: ${from}`);
	return source.replaceAll(from, () => to);
};
const pictures = (source) => source.replace(/img\/[\w-]+\.webp/g, (name) => data(name, 'image/webp'));
const links = (html) => html.replace(/href="(index|about)\.html"/g, 'href="#$1.html"');

// Each module becomes an address that holds the module itself, under a name of its own.
const full = (name) => text(name).replace(/(from |import\()'(\.[^']+)'/g, (_, word, to) => `${word}'${posix.join(posix.dirname(name), to)}'`);
const modules = ['js', 'js/summer', 'js/winter'].flatMap((folder) => readdirSync(at(folder)).filter((name) => name.endsWith('.js') && name !== 'main.js').map((name) => `${folder}/${name}`));
const imports = Object.fromEntries(modules.map((name) => [name, `data:text/javascript;base64,${Buffer.from(full(name)).toString('base64')}`]));

// The other page is not a file here but a piece of text, and its address begins with a #.
let main = pictures(full('js/main.js'));
main = swap(main, 'await fetch(url)', "new Response(PAGES[/#about/.test(url) ? 'about' : 'index'])");
main = swap(main, 'link.pathname === location.pathname', 'link.hash === location.hash');
main += "\nif (location.hash === '#about.html') turnTo(location.href);\n";

const pages = Object.fromEntries(['index', 'about'].map((name) => [name, links(text(`${name}.html`)).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<noscript>[\s\S]*?<\/noscript>/g, '')]));
const script = (source) => source.replaceAll('</script', '<\\/script');
let page = pictures(links(text('index.html')));
page = page.replace(/\s*<link rel="preload"[^>]*>/, '');
page = swap(page, 'href="favicon.svg"', `href="${data('favicon.svg', 'image/svg+xml')}"`);
page = swap(page, "['common', 'mesh'].forEach(fetchFile);\n      fetchView(view);", 'window.fetchView = () => {}; // it is all here');
page = swap(page, '<link rel="stylesheet" href="css/site.css">', `<style>\n${text('css/site.css').replace(/url\("?'?\.\.\/(fonts\/[\w-]+\.woff2)'?"?\)/g, (_, name) => `url(${data(name, 'font/woff2')})`)}</style>
  <script type="importmap">${JSON.stringify({ imports })}</script>`);
page = swap(page, '<script type="module" src="js/main.js"></script>', `<script>const PAGES = ${script(JSON.stringify(pages))};</script>\n  <script type="module">\n${script(main)}</script>`);
writeFileSync(process.argv[2] ?? 'lake.html', page);
