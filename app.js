document.addEventListener("DOMContentLoaded", function () {
  const username = "ankitpoudel_";
  const rssUrl = `https://medium.com/feed/@${username}`;
  const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;

  const container = document.getElementById("publications-container");

  fetch(apiUrl)
    .then((response) => response.json())
    .then((data) => {
      if (data.status === "ok" && data.items.length > 0) {
        container.innerHTML = "";

        const limitedArticles = data.items.slice(0, 3);

        limitedArticles.forEach((item) => {
          const dateObj = new Date(item.pubDate.replace(/-/g, "/"));

          const pubDate = dateObj.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          });

          const tempDiv = document.createElement("div");
          tempDiv.innerHTML = item.description;
          let textPreview = tempDiv.textContent || tempDiv.innerText || "";

          textPreview = textPreview.replace(/\s+/g, " ").trim();

          const pubBlock = document.createElement("div");
          pubBlock.className = "pub-block";

          pubBlock.innerHTML = `
                                <a href="${item.link}" target="_blank" rel="noopener noreferrer" class="pub-link">
                                    <div class="pub-title">${item.title}</div>
                                </a>
                                <div class="pub-date">Published on: ${pubDate}</div>
                                <div class="pub-preview">${textPreview}</div>
                            `;
          container.appendChild(pubBlock);
        });

        const profileLink = document.createElement("a");
        profileLink.href = `https://medium.com/@${username}`;
        profileLink.target = "_blank";
        profileLink.rel = "noopener noreferrer";
        profileLink.className = "view-all-btn";
        profileLink.innerHTML = `view all articles <i class="fa-solid fa-arrow-up-right-from-square" style="font-size: 0.8rem; margin-left: 4px;"></i>`;
        container.appendChild(profileLink);
      } else {
        container.innerHTML = "<p>No publications found or failed to load.</p>";
      }
    })
    .catch((error) => {
      console.error("Error fetching Medium articles:", error);
      container.innerHTML = "<p>Error loading publications.</p>";
    });
});
