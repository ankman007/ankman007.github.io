// Everything here is optional: the page reads fine if a feed is down or JavaScript is off.

async function getJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

async function getFeed(rssUrl) {
  const data = await getJson(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`);
  if (data.status !== "ok") throw new Error(`${rssUrl}: ${data.message}`);
  return data.items.filter((item) => item.link.startsWith("https://"));
}

function externalLink(text, href) {
  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = text;
  return link;
}

// Feed titles can arrive with HTML entities such as &amp;
function decode(text) {
  return new DOMParser().parseFromString(text, "text/html").body.textContent;
}

function startClock() {
  const clock = document.getElementById("clock");
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kathmandu",
    hour: "2-digit",
    minute: "2-digit",
  });
  const tick = () => {
    clock.textContent = ` · ${format.format(new Date())} NPT`;
    setTimeout(tick, 60_000 - (Date.now() % 60_000));
  };
  tick();
}

async function showPosts() {
  const items = (await getFeed("https://medium.com/feed/@ankitpoudel_")).slice(0, 3);
  if (!items.length) return;

  const rows = items.map((item) => {
    const day = item.pubDate.slice(0, 10);
    const time = document.createElement("time");
    time.className = "meta";
    time.dateTime = day;
    time.textContent = new Date(day).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });

    const row = document.createElement("li");
    row.append(externalLink(decode(item.title), item.link.split("?")[0]), time);
    return row;
  });
  document.getElementById("posts").replaceChildren(...rows);
}

function highlightNav() {
  const links = [...document.querySelectorAll(".site-header nav a")];
  const sections = [...document.querySelectorAll("main section")];
  const update = () => {
    // The last section is too short to reach the top of a tall window, so the page end counts as reaching it.
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const current = atEnd
      ? sections.at(-1)
      : sections.findLast((section) => section.getBoundingClientRect().top <= window.innerHeight * 0.3);
    for (const link of links) {
      if (link.hash === `#${current?.id}`) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
  };
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  update();
}

/** Size a canvas for sharp dots and return its pen, cleared. */
function prepare(canvas, width, height) {
  const scale = window.devicePixelRatio || 1;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const pen = canvas.getContext("2d");
  pen.scale(scale, scale);
  return pen;
}

function dot(pen, x, y, radius, color) {
  pen.fillStyle = color;
  pen.beginPath();
  pen.arc(x, y, radius, 0, 2 * Math.PI);
  pen.fill();
}

// The request path on a grid of 66 by 39 dots. Nodes: column, row, radius, colour.
const GRID = { columns: 66, rows: 39 };
const NODES = [
  [5, 19, 2.2, "#ffffff"],
  [19, 19, 4.6, "#a9d3b4"],
  [36, 19, 6.7, "#f4c64f"],
  [58, 5, 4.6, "#a9d3b4"],
  [58, 19, 3.6, "#f08a6c"],
  [58, 32, 3.6, "#a9d3b4"],
];
const NGINX = [[5, 19], [36, 19]];
const POSTGRES = [[36, 19], [48, 19], [48, 5], [58, 5]];
const REDIS = [[36, 19], [58, 19]];
const CELERY = [[36, 19], [48, 19], [48, 32], [58, 32]];
const ROUTES = [POSTGRES, REDIS, CELERY].map((end) => [...along(NGINX), ...along(end)]);

/** Every grid cell on a line through these corners. */
function along(corners) {
  return corners.slice(1).flatMap(([toX, toY], i) => {
    const [x, y] = corners[i];
    const steps = Math.max(Math.abs(toX - x), Math.abs(toY - y));
    return Array.from({ length: steps }, (_, n) => [x + ((toX - x) / steps) * n, y + ((toY - y) / steps) * n]);
  });
}

/** Draw the path. A request takes 4 of every 5 seconds to reach the end of the next route. */
function drawPath(canvas, time) {
  const width = canvas.clientWidth;
  const step = width / GRID.columns;
  const cells = new Map();
  const put = (x, y, size, color) => cells.set(`${x},${y}`, [x, y, size, color]);

  for (const route of ROUTES) for (const [x, y] of route) if ((x + y) % 2 === 0) put(x, y, 0.26, "#5f9d7b");
  const route = ROUTES[Math.floor(time / 5000) % ROUTES.length];
  const head = ((time % 5000) / 4000) * route.length;
  route.forEach(([x, y], i) => {
    const behind = head - i;
    if (behind >= 0 && behind < 7) put(x, y, 0.48 - behind * 0.035, "#ffffff");
  });
  for (const [column, row, radius, color] of NODES) {
    const reach = Math.floor(radius);
    for (let y = -reach; y <= reach; y++) {
      for (let x = -reach; x <= reach; x++) if (Math.hypot(x, y) <= radius) put(column + x, row + y, 0.4, color);
    }
  }

  canvas.style.height = `${GRID.rows * step}px`;
  const pen = prepare(canvas, width, GRID.rows * step);
  for (const [x, y, size, color] of cells.values()) dot(pen, (x + 0.5) * step, (y + 0.5) * step, step * size, color);
}

function startPath() {
  const canvas = document.getElementById("path");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    new ResizeObserver(() => drawPath(canvas, 0)).observe(canvas.parentElement);
    return;
  }
  let visible = false;
  let last = 0;
  const frame = (now) => {
    if (!visible) return;
    if (now - last > 45) {
      last = now;
      drawPath(canvas, now);
    }
    requestAnimationFrame(frame);
  };
  drawPath(canvas, 0);
  // Rest while the path is scrolled out of view.
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !visible) requestAnimationFrame(frame);
    visible = entry.isIntersecting;
  }).observe(canvas);
}

const figures = [...document.querySelectorAll("[data-count]")];

/** One dot for each film, song, book, repo, pull request and post. */
function drawDots() {
  const canvas = document.getElementById("dots");
  const colors = figures.flatMap((figure) =>
    Array(Number(figure.textContent.replace(/\D/g, ""))).fill(getComputedStyle(figure).color),
  );
  const width = canvas.clientWidth;
  const columns = Math.floor(width / (width > 480 ? 8 : 6));
  const step = width / columns;
  const height = Math.ceil(colors.length / columns) * step;
  canvas.style.height = `${height}px`;
  const pen = prepare(canvas, width, height);
  colors.forEach((color, i) =>
    dot(pen, ((i % columns) + 0.5) * step, (Math.floor(i / columns) + 0.5) * step, step * 0.33, color),
  );
}

async function showCounts() {
  const counts = await getJson("https://mcp.ankit-poudel.com.np/stats");
  for (const figure of figures) {
    const parts = figure.dataset.count.split(" ").map((name) => counts[name]);
    if (parts.every(Number.isInteger)) figure.textContent = parts.reduce((a, b) => a + b).toLocaleString("en");
  }
  drawDots();
}

function startCopy() {
  const button = document.querySelector(".copy button");
  const code = document.querySelector(".copy code");
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = "Copied";
    } catch {
      // No clipboard access: select the address so it can be copied by hand.
      getSelection().selectAllChildren(code);
      button.textContent = "Selected";
    }
    setTimeout(() => { button.textContent = "Copy"; }, 2000);
  });
}

startClock();
highlightNav();
startPath();
new ResizeObserver(drawDots).observe(document.getElementById("dots").parentElement);
startCopy();
for (const load of [showPosts, showCounts]) {
  load().catch((error) => console.warn(error));
}
