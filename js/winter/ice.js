// What is frozen into the ice: cracks, bubbles and cloudy places. They are drawn once, flat,
// into a picture with a channel for each. The depth comes later: the shader looks at the
// picture several times, a little further down each time, so a crack becomes a sheet that
// goes down through the ice and a bubble becomes a stack of them.

import { seeded } from './view.js';

const { PI, cos, max, min, sin, sqrt } = Math;

export function drawIce(width, height, through) {
	const small = min(1, 1500 / max(width, height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(width * small);
	canvas.height = Math.round(height * small);
	const c = canvas.getContext('2d', { alpha: false });
	c.scale(small, small);
	c.fillStyle = '#000';
	c.fillRect(0, 0, width, height);
	c.globalCompositeOperation = 'lighter';
	const roll = seeded(41);
	const area = (width * height) / 1e6;

	// Cloudy places, in blue.
	for (let k = 0; k < 26 * area + 8; k++) {
		const x = roll() * width, y = roll() * height, r = 40 + roll() * 150;
		const g = c.createRadialGradient(x, y, 0, x, y, r);
		const a = 0.1 + roll() * 0.24;
		g.addColorStop(0, `rgba(0,0,255,${a})`);
		g.addColorStop(1, 'rgba(0,0,255,0)');
		c.fillStyle = g;
		c.fillRect(x - r, y - r, r * 2, r * 2);
	}

	// Cracks, in red. Each wanders, thins out, and now and then sends off a smaller one.
	c.lineCap = 'round';
	c.lineJoin = 'round';
	const crack = (x, y, heading, long, wide, depth) => {
		let bend = 0;
		const steps = Math.ceil(long / 9);
		for (let s = 0; s < steps; s++) {
			const t = s / steps;
			bend = bend * 0.82 + (roll() - 0.5) * 0.16;
			heading += bend;
			const kink = roll() < 0.07 ? (roll() - 0.5) * 0.9 : 0;
			const nx = x + cos(heading + kink) * 9, ny = y + sin(heading + kink) * 9;
			c.strokeStyle = `rgba(255,0,0,${(0.42 + 0.58 * roll()) * (1 - t * 0.6)})`;
			c.lineWidth = max(0.5, wide * (1 - t * 0.75) * (0.65 + roll() * 0.6));
			c.beginPath();
			c.moveTo(x, y);
			c.lineTo(nx, ny);
			c.stroke();
			x = nx; y = ny;
			if (depth < 3 && roll() < 0.075) crack(x, y, heading + (roll() < 0.5 ? -1 : 1) * (0.4 + roll() * 0.8), long * (1 - t) * (0.25 + roll() * 0.4), wide * 0.6, depth + 1);
		}
	};
	// One long pressure crack passes through the place that is clear on arrival.
	const angle = -0.42;
	crack(through[0] - cos(angle) * width * 0.75, through[1] - sin(angle) * width * 0.75 + 30, angle, width * 1.7, 2.6, 0);
	crack(through[0] + 60, through[1] - 40, 1.25, 700, 1.9, 0);
	crack(through[0] - 50, through[1] + 10, -2.2, 600, 1.6, 0);
	for (let k = 0; k < 9 * area + 3; k++) crack(roll() * width, roll() * height, roll() * PI * 2, 260 + roll() * 700, 0.9 + roll() * 1.7, 0);
	for (let k = 0; k < 46 * area; k++) crack(roll() * width, roll() * height, roll() * PI * 2, 18 + roll() * 60, 0.7, 3);

	// Bubbles, in green: brightest in the middle, so that a cut through at any level is a disc.
	const bubble = (x, y, r) => {
		const g = c.createRadialGradient(x, y, 0, x, y, r);
		g.addColorStop(0, 'rgb(0,255,0)');
		g.addColorStop(1, 'rgb(0,0,0)');
		c.fillStyle = g;
		c.beginPath();
		c.ellipse(x, y, r, r * (0.86 + roll() * 0.14), roll() * PI, 0, PI * 2);
		c.fill();
	};
	c.globalCompositeOperation = 'lighten';
	const cluster = (x, y, n, wide) => {
		for (let k = 0; k < n; k++) {
			const a = roll() * PI * 2, d = sqrt(roll()) * wide;
			bubble(x + cos(a) * d, y + sin(a) * d * 0.7, 2.5 + roll() ** 3 * 11.5);
		}
	};
	cluster(through[0] - 120, through[1] + 34, 10, 66);
	cluster(through[0] + 96, through[1] - 62, 6, 40);
	for (let k = 0; k < 20 * area + 4; k++) cluster(roll() * width, roll() * height, 4 + roll() * 16, 24 + roll() * 60);
	for (let k = 0; k < 90 * area; k++) bubble(roll() * width, roll() * height, 1.5 + roll() * 3);
	return canvas;
}
