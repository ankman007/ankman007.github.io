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

async function showLastFilm() {
  // Reviews are titled "Sinners, 2025 - ★★★★ (contains spoilers)"; lists don't match and are skipped.
  const pattern = /^(.+), (\d{4})(?: - ([★½]+))?(?: \(contains spoilers\))?$/;
  for (const item of await getFeed("https://letterboxd.com/ankitxo/rss/")) {
    const match = decode(item.title).match(pattern);
    if (!match) continue;
    const link = externalLink("", item.link);
    const title = document.createElement("cite");
    title.textContent = match[1];
    link.append(title, ` (${match[2]})`);
    document.getElementById("film").replaceChildren(link, match[3] ? ` · ${match[3]}` : "");
    return;
  }
}

async function showChessRating() {
  const stats = await getJson("https://api.chess.com/pub/player/lightsongthebold/stats");
  const rating = stats.chess_rapid?.last?.rating;
  if (rating) document.getElementById("chess").textContent = `${rating} on `;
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

/** Hours since midnight in Kathmandu, which is UTC+5:45 all year. */
const kathmanduHour = () => (Date.now() / 3_600_000 + 5.75) % 24;

// A fixed "random" number from 0 to 1 for each dot, so stars and windows stay in place.
const scatter = (x, y) => Math.abs(Math.sin(x * 127.1 + y * 311.7) * 43758.5453) % 1;

// Far to near: height as a share of the canvas, colour, and shape.
const RIDGES = [
  { color: "#a9d3b4", height: (x) => 0.38 + 0.1 * Math.sin(x * 5.1 + 0.6) + 0.2 * Math.abs(Math.sin(x * 8 + 1)) + 0.07 * Math.abs(Math.sin(x * 23)) },
  { color: "#5f9d7b", height: (x) => 0.36 + 0.1 * Math.sin(x * 6.3 + 3.4) + 0.05 * Math.sin(x * 15) },
  { color: "#377356", height: (x) => 0.22 + 0.08 * Math.sin(x * 4.4 + 1.2) + 0.03 * Math.sin(x * 19) },
];

function drawHills(canvas, pointer) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const step = width > 700 ? 10 : 8;
  const pen = prepare(canvas, width, height);
  const hour = kathmanduHour();
  const day = hour >= 6 && hour < 18;
  // The sun crosses from left to right between 6:00 and 18:00, and the moon does the same at night.
  const along = ((hour + 18) % 12) / 12;
  const light = { x: width * (0.06 + 0.88 * along), y: height * (0.42 - 0.22 * Math.sin(along * Math.PI)), radius: step * 4.6 };
  const lightColor = !day ? "#f3efdf" : along < 0.08 || along > 0.9 ? "#f08a6c" : "#f4c64f";

  const columns = Math.ceil(width / step);
  const rows = Math.floor(height / step);
  for (let column = 0; column < columns; column++) {
    const x = (column + 0.5) * step;
    // Wide windows see more hills, not stretched ones.
    const tops = RIDGES.map((ridge) => height * (1 - ridge.height(x / 1100)));
    for (let row = 0; row < rows; row++) {
      const y = height - (row + 0.5) * step;
      const chance = scatter(column, row);
      const ridge = tops.findLastIndex((top) => y > top);
      let color;
      if (ridge >= 0) {
        color = RIDGES[ridge].color;
        if (ridge === 0 && y < tops[0] + step * 2) color = "#ffffff";
        if (ridge === 2 && !day && chance > 0.86) color = "#f4c64f";
      } else {
        const inLight = Math.hypot(x - light.x, y - light.y) < light.radius;
        if (inLight) color = lightColor;
        else if (!day && chance > 0.975) color = "#ffffff";
        else color = "#21483a";
      }
      const near = pointer ? Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / 80) : 0;
      dot(pen, x, y, step * (0.32 + 0.16 * near), color);
    }
  }
}

function startHills() {
  const canvas = document.getElementById("hills");
  let pointer = null;
  let queued = false;
  const draw = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      drawHills(canvas, pointer);
    });
  };
  new ResizeObserver(draw).observe(canvas);
  setInterval(draw, 60_000);
  if (!matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
  canvas.addEventListener("pointermove", (event) => {
    pointer = { x: event.offsetX, y: event.offsetY };
    draw();
  });
  canvas.addEventListener("pointerleave", () => {
    pointer = null;
    draw();
  });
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
startHills();
new ResizeObserver(drawDots).observe(document.getElementById("dots").parentElement);
startCopy();
for (const load of [showPosts, showLastFilm, showChessRating, showCounts]) {
  load().catch((error) => console.warn(error));
}
