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

startClock();
highlightNav();
for (const load of [showPosts, showLastFilm, showChessRating]) {
  load().catch((error) => console.warn(error));
}
