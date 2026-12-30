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
  const sections = [...document.querySelectorAll("main section, footer")];
  const header = document.querySelector(".site-header");
  const update = () => {
    header.classList.toggle("at-top", window.scrollY < 8);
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

const FAINT = "#1f4434";
const ROUTE = "#285240";
const PERIOD = 8000; // One request, in milliseconds
const TRAVEL = 0.62; // Share of the period that the request is moving

/** Mix two #rrggbb colours: 0 gives the first, 1 the second. */
function mix(from, to, amount) {
  const part = (color, i) => parseInt(color.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(part(from, i) + (part(to, i) - part(from, i)) * amount)).join(",")})`;
}

/** Every grid cell on a line through these corners. */
function along(corners) {
  return corners.slice(1).flatMap(([toX, toY], i) => {
    const [x, y] = corners[i];
    const steps = Math.max(Math.abs(toX - x), Math.abs(toY - y));
    return Array.from({ length: steps }, (_, n) => [
      x + Math.round(((toX - x) / steps) * n),
      y + Math.round(((toY - y) / steps) * n),
    ]);
  });
}

/** Place the services and routes on a grid of dots that fills the top of the page. */
function planPath(width, height) {
  const wide = width > 1000;
  const step = wide ? 15 : 11;
  const columns = Math.ceil(width / step);
  const rows = Math.ceil(height / step);
  const low = rows - (wide ? 6 : 18);
  const node = (name, color, x, y, radius) => ({ name, color, x: Math.round(x * columns), y: Math.round(y), radius });
  const nodes = wide
    ? [
        node("Nginx", "#a9d3b4", 0.44, low, 3.2),
        node("Django", "#f4c64f", 0.66, rows * 0.68, 8.3),
        node("PostgreSQL", "#a9d3b4", 0.9, rows * 0.36, 6.6),
        node("Redis", "#f08a6c", 0.94, rows * 0.7, 4.2),
        node("Celery", "#a9d3b4", 0.84, rows * 0.92, 4.2),
      ]
    : [
        node("Nginx", "#a9d3b4", 0.15, low, 3.2),
        node("Django", "#f4c64f", 0.47, low, 5.4),
        node("PostgreSQL", "#a9d3b4", 0.86, low - 9, 3.2),
        node("Redis", "#f08a6c", 0.86, low, 3.2),
        node("Celery", "#a9d3b4", 0.86, low + 9, 3.2),
      ];

  const [nginx, django, ...stores] = nodes;
  const turn = Math.round((nginx.x + django.x) / 2) - 2;
  const fork = django.x + (wide ? 12 : 9);
  const routes = stores.map((store) => {
    const cells = along([
      [-1, low], [turn, low], [turn, django.y], [django.x, django.y], [fork, django.y], [fork, store.y], [store.x, store.y],
    ]);
    // Where on the route the request reaches each service
    const stops = new Map([nginx, django, store].map((stop) => [
      stop,
      cells.findIndex(([x, y]) => Math.hypot(x - stop.x, y - stop.y) <= stop.radius),
    ]));
    return { cells, stops };
  });
  return { width, height, wide, step, columns, rows, nodes, routes };
}

/** A test for whether a dot is behind the words, where only faint dots belong. */
function behindText(hero, step) {
  const origin = hero.getBoundingClientRect();
  const boxes = [...hero.querySelectorAll("h1, .tagline, .intro, dt, dd, .actions")].map((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect();
  });
  return (x, y) => {
    const left = origin.left + (x + 0.5) * step;
    const top = origin.top + (y + 0.5) * step;
    return boxes.some((box) => left > box.left - 14 && left < box.right + 14 && top > box.top - 8 && top < box.bottom + 8);
  };
}

/** The still layer: faint dots everywhere, a little brighter along the routes. */
function drawGrid(canvas, plan, covered) {
  const { step, columns, rows, routes } = plan;
  const onRoute = new Set(routes.flatMap(({ cells }) => cells.filter(([x, y]) => (x + y) % 2 === 0).map(String)));
  const pen = prepare(canvas, plan.width, plan.height);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const bright = onRoute.has(`${x},${y}`) && !covered(x, y);
      dot(pen, (x + 0.5) * step, (y + 0.5) * step, step * (bright ? 0.17 : 0.13), bright ? ROUTE : FAINT);
    }
  }
}

/** The moving layer: a request, and each service lighting up as it arrives. Without a time, all are half lit. */
function drawPath(canvas, plan, covered, time) {
  const { width, height, wide, step, nodes, routes } = plan;
  const pen = prepare(canvas, width, height);
  const still = time === undefined;
  const { cells, stops } = routes[still ? 0 : Math.floor(time / PERIOD) % routes.length];
  const pace = (PERIOD * TRAVEL) / cells.length;
  const head = still ? -1 : (time % PERIOD) / pace;
  const put = (x, y, size, color) => {
    if (!covered(x, y)) dot(pen, (x + 0.5) * step, (y + 0.5) * step, step * size, color);
  };

  cells.forEach(([x, y], i) => {
    const behind = head - i;
    if (behind >= 0 && behind < 10) put(x, y, 0.36 - behind * 0.02, mix(ROUTE, "#ffffff", 1 - behind / 10));
  });

  pen.font = `${wide ? 13 : 11}px "Geist Mono", monospace`;
  pen.textAlign = "center";
  for (const service of nodes) {
    const since = stops.has(service) ? (head - stops.get(service)) * pace : -1;
    const glow = still ? 0.5 : since < 0 ? 0 : Math.min(1, since / 350) * Math.max(0, 1 - since / 3600);
    if (glow < 0.01) continue;
    const reach = Math.floor(service.radius);
    const color = mix(FAINT, service.color, glow * 0.85);
    for (let y = -reach; y <= reach; y++) {
      for (let x = -reach; x <= reach; x++) {
        if (Math.hypot(x, y) <= service.radius) put(service.x + x, service.y + y, 0.13 + 0.23 * Math.min(1, glow * 1.6), color);
      }
    }
    // The name goes under the service, or over it at the bottom edge.
    const under = (service.y + 0.5 + service.radius) * step + 24;
    pen.globalAlpha = Math.min(1, glow * 1.3);
    pen.fillStyle = "#ffffff";
    pen.fillText(
      service.name,
      Math.min(width - 44, Math.max(34, (service.x + 0.5) * step)),
      under > height - 6 ? (service.y + 0.5 - service.radius) * step - 12 : under,
    );
    pen.globalAlpha = 1;
  }
}

function startPath() {
  const canvas = document.getElementById("path");
  const hero = canvas.parentElement;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let plan;
  let covered;
  const layOut = () => {
    plan = planPath(canvas.clientWidth, canvas.clientHeight);
    covered = behindText(hero, plan.step);
    drawGrid(document.getElementById("grid"), plan, covered);
    drawPath(canvas, plan, covered, still ? undefined : performance.now());
  };
  layOut();
  new ResizeObserver(layOut).observe(hero);
  document.fonts.ready.then(layOut);
  if (still) return;

  let visible = false;
  let last = 0;
  const frame = (now) => {
    if (!visible) return;
    if (now - last > 45) {
      last = now;
      drawPath(canvas, plan, covered, now);
    }
    requestAnimationFrame(frame);
  };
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
