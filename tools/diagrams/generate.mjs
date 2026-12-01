// Generates the architecture SVGs in docs/diagrams/.
//
//   node tools/diagrams/generate.mjs
//
// Two diagrams, each in a light and a dark variant, because GitHub serves
// README images through <picture> and a single diagram legible on one theme is
// unreadable on the other.
//
// Layout is declarative and absolute. That is the trade against Mermaid: no
// layout engine to fight, and no layout engine to do the work either — moving
// a box means changing its coordinates here.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { arrowHead, cylinder, esc, line, rect, rng } from "./rough.mjs";

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs/diagrams");

const THEMES = {
  light: {
    bg: "transparent",
    text: "#1f2328",
    muted: "#4a5560",
    edge: "#57606a",
    accents: {
      src: "#8250df",
      svc: "#0969da",
      bus: "#bf3989",
      eng: "#bc4c00",
      store: "#1a7f37",
      obs: "#57606a",
    },
    fills: {
      src: "#f5f0ff",
      svc: "#eef6ff",
      bus: "#fff0f7",
      eng: "#fff4ed",
      store: "#eefbf1",
      obs: "#f6f8fa",
    },
  },
  dark: {
    bg: "transparent",
    text: "#e6edf3",
    muted: "#adb6c0",
    edge: "#8b949e",
    accents: {
      src: "#d2a8ff",
      svc: "#79c0ff",
      bus: "#ff9bce",
      eng: "#ffa657",
      store: "#56d364",
      obs: "#9198a1",
    },
    fills: {
      src: "#1d1b2e",
      svc: "#0d1b2a",
      bus: "#2b1222",
      eng: "#2a1a0c",
      store: "#0c2113",
      obs: "#161b22",
    },
  },
};

// The handwriting font is embedded as base64 rather than linked.
//
// GitHub serves README images through <img>, and an <img>-embedded SVG cannot
// load external resources — a linked webfont would silently fall back to the
// system sans. Self-contained is the only way the lettering survives, which is
// also how Excalidraw's own SVG export does it.
//
// Architects Daughter (SIL OFL, Kimberly Geswein), subset to the ~100 glyphs
// these diagrams actually use: 9KB rather than 13KB for the full face.
const FONT_FILE = new URL("./fonts/ArchitectsDaughter-subset.woff2", import.meta.url);
const FONT_B64 = readFileSync(FONT_FILE).toString("base64");
// No quoted family names: the attribute is emitted inside single quotes.
const FONT = "MDPHand, Segoe Print, Bradley Hand, cursive";

const FONT_FACE = `  <defs>
    <style>
      @font-face {
        font-family: "MDPHand";
        src: url("data:font/woff2;base64,${FONT_B64}") format("woff2");
        font-weight: 400 700;
      }
    </style>
  </defs>`;

function textBlock(node, theme) {
  const cx = node.x + node.w / 2;
  const lines = node.label;
  const lineH = 20;
  // Vertically centre the stack; the title line is a little taller.
  const total = lines.length * lineH;
  const top = node.y + node.h / 2 - total / 2 + 13;
  return lines
    .map((l, i) => {
      const bold = i === 0;
      const fill = bold ? theme.text : theme.muted;
      const size = bold ? 17 : 14.5;
      const weight = bold ? 600 : 400;
      return `  <text x="${cx}" y="${top + i * lineH}" text-anchor="middle" font-family='${FONT}' font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(l)}</text>`;
    })
    .join("\n");
}

function drawNode(node, theme, rand) {
  const accent = theme.accents[node.kind] ?? theme.accents.obs;
  const fill = theme.fills[node.kind] ?? theme.fills.obs;
  const paths =
    node.shape === "cylinder"
      ? cylinder(node.x, node.y, node.w, node.h, rand, { wobble: 2.6 })
      : rect(node.x, node.y, node.w, node.h, rand, { radius: node.shape === "bus" ? 3 : 12, wobble: 2.6 });

  // A soft fill behind the sketched outline: the hand-drawn strokes do not
  // close cleanly, so filling the paths themselves leaks colour.
  const backing =
    node.shape === "cylinder"
      ? `  <rect x="${node.x}" y="${node.y + 8}" width="${node.w}" height="${node.h - 16}" rx="6" fill="${fill}"/>\n` +
        `  <ellipse cx="${node.x + node.w / 2}" cy="${node.y + 10}" rx="${node.w / 2}" ry="10" fill="${fill}"/>`
      : `  <rect x="${node.x}" y="${node.y}" width="${node.w}" height="${node.h}" rx="${node.shape === "bus" ? 3 : 12}" fill="${fill}"/>`;

  const stroke = paths
    .map(
      (d, i) =>
          `  <path d="${d}" fill="none" stroke="${accent}" stroke-width="${i % 2 ? 1.5 : 2.1}" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
    .join("\n");

  return `${backing}\n${stroke}\n${textBlock(node, theme)}`;
}

function drawEdge(edge, nodes, theme, rand) {
  const from = nodes[edge.from];
  const to = nodes[edge.to];
  const [x1, y1] = anchor(from, edge.fromSide ?? "right");
  const [x2, y2] = anchor(to, edge.toSide ?? "left");
  const dashed = edge.dashed ? ' stroke-dasharray="5 5"' : "";
  const colour = edge.dashed ? theme.muted : theme.edge;

  const segs = line(x1, y1, x2, y2, rand, { wobble: 3.2, passes: edge.dashed ? 1 : 2 });
  const head = arrowHead(x1, y1, x2, y2, rand, 11);

  const label = edge.label
    ? `  <rect x="${(x1 + x2) / 2 - edge.label.length * 3.8 - 5}" y="${(y1 + y2) / 2 - 18}" width="${edge.label.length * 7.6 + 10}" height="15" rx="3" fill="${theme.fills.obs}"/>\n` +
      `  <text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" font-family='${FONT}' font-size="13" fill="${theme.muted}">${esc(edge.label)}</text>`
    : "";

  return (
    segs
      .map(
        (d) =>
          `  <path d="${d}" fill="none" stroke="${colour}" stroke-width="1.8" stroke-linecap="round"${dashed}/>`,
      )
      .join("\n") +
    "\n" +
    head
      .map(
        (d) =>
          `  <path d="${d}" fill="none" stroke="${colour}" stroke-width="1.8" stroke-linecap="round"/>`,
      )
      .join("\n") +
    (label ? "\n" + label : "")
  );
}

function anchor(node, side) {
  switch (side) {
    case "left":
      return [node.x - 4, node.y + node.h / 2];
    case "right":
      return [node.x + node.w + 4, node.y + node.h / 2];
    case "top":
      return [node.x + node.w / 2, node.y - 4];
    case "bottom":
      return [node.x + node.w / 2, node.y + node.h + 4];
    default:
      return [node.x + node.w / 2, node.y + node.h / 2];
  }
}

function render(scene, themeName) {
  const theme = THEMES[themeName];
  // One seed per diagram, so a regenerated file is byte-identical.
  const rand = rng(scene.seed);
  const body = [
    ...scene.edges.map((e) => drawEdge(e, scene.nodes, theme, rand)),
    ...Object.values(scene.nodes).map((nd) => drawNode(nd, theme, rand)),
  ].join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${scene.w} ${scene.h}" width="${scene.w}" height="${scene.h}" role="img" aria-label="${esc(scene.alt)}">
  <title>${esc(scene.alt)}</title>
${FONT_FACE}
${body}
</svg>
`;
}

// ───────────────────────────── diagram 1 ─────────────────────────────

const streaming = {
  seed: 20261106,
  w: 900,
  h: 300,
  alt: "Streaming path: Coinbase and news feeds into ingest services, into Kafka, through Flink SQL event-time windows, out to ClickHouse and Iceberg.",
  nodes: {
    cb: { x: 16, y: 26, w: 165, h: 60, kind: "src", label: ["Coinbase WS", "public · keyless · 24/7"] },
    rss: { x: 16, y: 136, w: 165, h: 60, kind: "src", label: ["Crypto news RSS", "3 feeds"] },

    ic: { x: 220, y: 26, w: 160, h: 60, kind: "svc", label: ["ingest-crypto", "validate · normalise"] },
    inn: { x: 220, y: 136, w: 160, h: 60, kind: "svc", label: ["ingest-news", "tag · score sentiment"] },

    raw: { x: 418, y: 68, w: 140, h: 78, kind: "bus", shape: "bus", label: ["Kafka 4.3", "ticks.raw", "news.raw"] },
    dlq: { x: 418, y: 216, w: 140, h: 54, kind: "bus", shape: "bus", label: ["ticks.dlq"] },

    fl: { x: 594, y: 56, w: 160, h: 100, kind: "eng", label: ["Flink 2.1 SQL", "event-time windows", "watermarks", "bars · signals · late"] },

    ch: { x: 790, y: 24, w: 100, h: 80, kind: "store", shape: "cylinder", label: ["ClickHouse", "hot"] },
    ice: { x: 790, y: 140, w: 100, h: 80, kind: "store", shape: "cylinder", label: ["Iceberg", "history"] },
  },
  edges: [
    { from: "cb", to: "ic" },
    { from: "rss", to: "inn" },
    { from: "ic", to: "raw" },
    { from: "inn", to: "raw" },
    { from: "ic", to: "dlq", fromSide: "bottom", toSide: "top", dashed: true },
    { from: "raw", to: "fl" },
    { from: "fl", to: "ch" },
    { from: "fl", to: "ice" },
  ],
};

// ───────────────────────────── diagram 2 ─────────────────────────────

const serving = {
  seed: 20261107,
  w: 900,
  h: 380,
  alt: "Serving and orchestration: batch loaders and ClickHouse into dbt marts, into FastAPI and the dashboard, with Airflow scheduling batch work and Prometheus, Grafana and Jaeger observing.",
  nodes: {
    sec: { x: 16, y: 20, w: 135, h: 50, kind: "src", label: ["SEC EDGAR"] },
    fred: { x: 16, y: 86, w: 135, h: 50, kind: "src", label: ["FRED"] },

    batch: { x: 196, y: 50, w: 150, h: 56, kind: "svc", label: ["batch loaders"] },

    ch: { x: 388, y: 42, w: 120, h: 76, kind: "store", shape: "cylinder", label: ["ClickHouse"] },

    dbt: { x: 552, y: 32, w: 155, h: 92, kind: "bus", label: ["dbt", "staging → marts", "33 tests"] },

    api: { x: 748, y: 44, w: 140, h: 72, kind: "svc", label: ["FastAPI", "REST + WS"] },

    ui: { x: 748, y: 176, w: 140, h: 54, kind: "obs", label: ["Live dashboard"] },
    obs: { x: 530, y: 280, w: 200, h: 80, kind: "obs", label: ["Prometheus · Grafana", "Jaeger / OTel", "5 SLO rules"] },

    af: { x: 16, y: 268, w: 150, h: 66, kind: "eng", label: ["Airflow 3", "batch only"] },
    ice: { x: 230, y: 272, w: 130, h: 70, kind: "store", shape: "cylinder", label: ["Iceberg"] },
  },
  edges: [
    { from: "sec", to: "batch" },
    { from: "fred", to: "batch" },
    { from: "batch", to: "ch" },
    { from: "ch", to: "dbt" },
    { from: "dbt", to: "api" },
    { from: "api", to: "ui", fromSide: "bottom", toSide: "top" },
    { from: "api", to: "obs", fromSide: "bottom", toSide: "right", dashed: true, label: "metrics" },
    { from: "af", to: "batch", fromSide: "top", toSide: "left", dashed: true, label: "schedules" },
    { from: "af", to: "ice", dashed: true, label: "expiry" },
  ],
};

mkdirSync(OUT, { recursive: true });
for (const [name, scene] of Object.entries({ streaming, serving })) {
  for (const theme of Object.keys(THEMES)) {
    const file = `${OUT}/${name}-${theme}.svg`;
    writeFileSync(file, render(scene, theme));
    console.log("wrote", file.replace(`${OUT}/`, "docs/diagrams/"));
  }
}
