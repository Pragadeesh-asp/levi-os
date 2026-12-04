// Regenerates the app icons from one drawing: `node scripts/make-icons.mjs`.
// "any" icons are rounded; maskable and Apple icons fill the square, because the device crops them.
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s}) skewX(-8)">
  <path d="M0 0h30v66h38v28H0z" transform="translate(9 10)" fill="#b8b3ff"/>
  <path d="M0 0h30v66h38v28H0z" fill="#fff" stroke="#1d1a4a" stroke-width="7" stroke-linejoin="round"/></g>`;
const svg = (full) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
  ${full ? '<rect width="192" height="192" fill="#8f8df7"/>' : '<rect x="7" y="7" width="178" height="178" rx="44" fill="#8f8df7" stroke="#1d1a4a" stroke-width="9"/>'}
  ${full ? mark(72, 57, 0.82) : mark(68, 46, 1.02)}</svg>`;

mkdirSync("public/icons", { recursive: true });
const png = (source, size, file) => sharp(Buffer.from(source), { density: 600 }).resize(size, size).png().toFile(file);
await png(svg(false), 192, "public/icons/icon-192.png");
await png(svg(false), 512, "public/icons/icon-512.png");
await png(svg(true), 512, "public/icons/maskable-512.png");
await png(svg(true), 180, "src/app/apple-icon.png");
writeFileSync("src/app/icon.svg", svg(false).replace(/\n\s*/g, ""));
