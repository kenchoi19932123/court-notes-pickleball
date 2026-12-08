"use strict";

const gate = document.querySelector("#gate");
const site = document.querySelector("#site");
const form = document.querySelector("#unlock-form");
const message = document.querySelector("#gate-message");
const username = document.querySelector("#guide-username");
const password = document.querySelector("#guide-password");
const submit = form.querySelector("button");

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (submit.disabled || !site.hidden) return;
  const invite = location.hash.match(/^#invite=([\w-]{43})$/)?.[1];
  if (!invite) {
    message.textContent = "Open the complete invitation link first. 請先開啟完整邀請連結。";
    return;
  }

  submit.disabled = true;
  message.textContent = "Signing in… 正在登入…";
  try {
    const response = await fetch("guide-da05998e9181.bin");
    if (!response.ok) throw new Error("Guide unavailable");
    const bytes = new Uint8Array(await response.arrayBuffer());
    const credentials = new TextEncoder().encode([username.value.trim(), password.value, invite].join("\0"));
    const material = await crypto.subtle.importKey("raw", credentials, "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({
      name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: bytes.subarray(0, 32),
    }, material, {
      name: "AES-GCM", length: 256,
    }, false, ["decrypt"]);
    const decoded = await crypto.subtle.decrypt({
      name: "AES-GCM", iv: bytes.subarray(32, 44),
    }, key, bytes.subarray(44));
    const guide = JSON.parse(new TextDecoder().decode(decoded));
    site.innerHTML = guide.template;
    start(guide, invite);
    document.querySelector("#sign-out").addEventListener("click", () => location.reload());
    form.reset();
    gate.hidden = true;
    site.hidden = false;
    document.title = "Court Notes | 匹克球入門";
    document.querySelector("#main").focus();
  } catch (error) {
    if (error.name === "OperationError") {
      message.textContent = "Sign-in failed. Check the invitation link, username and password. 登入失敗，請檢查邀請連結、用戶名稱及密碼。";
    } else {
      console.error(error);
      message.textContent = "The guide could not load. Try again. 無法載入指南，請再試。";
    }
  } finally {
    submit.disabled = false;
  }
});

const glyphs = {
  court: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14M3 12h5m8 0h5M8 5v14m8-14v14"/>',
  group: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 5a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v2"/>',
  play: '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="m10 8 6 4-6 4Z"/>',
  serve: '<path d="M4 19C8 10 12 7 20 6m-5-3 5 3-2 5M4 19h5"/>',
  bounce: '<path d="M3 7c4 0 4 9 6 9s3-7 6-7 3 6 6 6M3 21h18"/>',
  kitchen: '<path d="M3 5h18v14H3zm9 0v14M8 5v14m8-14v14"/>',
  score: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M12 5v14M7 10h2v4m6-4h2v2h-2v2h2"/>',
  line: '<path d="M3 19 19 3m-4 16 5-5"/><circle cx="7" cy="7" r="3"/>',
  paddle: '<path d="M7 16 3 20l1 1 5-4m-1-2-2-2a4 4 0 0 1 0-6l4-4a4 4 0 0 1 6 0l4 4a4 4 0 0 1 0 6l-4 4a4 4 0 0 1-6 0Z"/>',
};

const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + glyphs[name] + '</svg>';
const find = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];

function escape(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, char => entities[char]);
}

const label = ([en, zh]) => escape(en) + ' <span lang="zh-Hant">' + escape(zh) + "</span>";
const copy = ([en, zh]) => '<p>' + escape(en) + '</p><p lang="zh-Hant" class="zh">' + escape(zh) + '</p>';
const link = (url, title) => '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + title + '</a>';

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem("court-notes-done") || "[]");
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function start(guide, secret) {
  const { sources, rules, formats, social, drills, categories, videos } = guide;
  const panels = all("[data-panel]");
  const nav = all(".nav button");
  const done = loadProgress();
  const channels = [...new Map(videos.map(video => [video.channel, video.authorUrl])).entries()];
  const selectedChannel = find("#channel-filter");
  const incompleteOnly = find("#hide-completed");
  const videoList = find("#video-list");
  const skillFilter = find("#skill-filter");
  const formatFilter = find("#format-filter");
  const search = find("#video-search");
  const viewControls = all("[data-video-view]");
  const limits = new Map();
  const pageSize = 18;
  const titles = new Map(categories.map(category => [category.id, category.title]));
  const videosById = new Map(videos.map(video => [video.id, video]));
  const searchable = new Map(videos.map(video => [
    video.id, [video.title, video.channel, ...titles.get(video.skill)].join(" ").toLocaleLowerCase(),
  ]));
  let videoView = "uploads";
  let pageName = "home";
  let scoringFormat = "doubles";
  let game = newGame(scoringFormat);

  function setPage(page, push = true) {
    if (!panels.some(panel => panel.dataset.panel === page)) return;
    if (push && page !== pageName) history.pushState({ page }, "");
    pageName = page;
    for (const panel of panels) panel.hidden = panel.dataset.panel !== page;
    if (page === "videos" && !videoList.hasChildNodes()) renderVideos();
    for (const button of nav) {
      if (button.dataset.page === page) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
    window.scrollTo(0, 0);
    if (push) find("#main").focus({ preventScroll: true });
  }

  function showFormat(format) {
    const entry = formats[format];
    for (const button of all("[data-format]")) button.setAttribute("aria-pressed", button.dataset.format === format);
    find("#format-detail").innerHTML = '<h2>' + label(entry.title) + '</h2>' + copy(entry.intro) +
      '<ul class="format-points">' + entry.points.map(point => '<li>' + copy(point) + '</li>').join("") +
      '</ul><div class="phrase">' + copy(entry.phrase) + '</div>';
  }

  function updateProgress() {
    const count = videos.filter(video => done.has(video.id)).length;
    find("#header-progress").textContent = count + "/" + videos.length;
    find("#progress-count").innerHTML = "<strong>" + count + "</strong> / " + videos.length + ' <span>complete <span lang="zh-Hant">已完成</span></span>';
    const progress = find("#lesson-progress");
    progress.max = videos.length;
    progress.value = count;
  }

  function renderVideos() {
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const activeQuery = terms.length > 0 || skillFilter.value !== "all";
    const matches = videos.filter(video =>
      (skillFilter.value === "all" || video.skill === skillFilter.value) &&
      (selectedChannel.value === "all" || video.channel === selectedChannel.value) &&
      (formatFilter.value === "all" || (video.format || "video") === formatFilter.value) &&
      (!incompleteOnly.checked || !done.has(video.id)) &&
      terms.every(term => searchable.get(video.id).includes(term)));
    const count = matches.length;
    find("#results-count").innerHTML = label([
      count.toLocaleString() + (count === 1 ? " video" : " videos"),
      count.toLocaleString() + " 條影片",
    ]);
    if (!count) {
      videoList.innerHTML = '<div class="empty">' + copy(["No videos match these filters.", "沒有符合篩選條件的影片。"]) + '</div>';
      return;
    }
    if (videoView === "uploads") {
      videoList.innerHTML = '<div class="all-uploads">' + matches.map(video => videoRow(video, true)).join("") + '</div>';
      return;
    }

    const groups = new Map();
    for (const video of matches) {
      if (!groups.has(video.skill)) groups.set(video.skill, []);
      groups.get(video.skill).push(video);
    }
    const oldGroups = new Map(all(".video-group").map(group => [group.dataset.group, group.open]));
    videoList.innerHTML = categories.map(category => {
      const items = groups.get(category.id);
      if (!items) return "";
      const limit = limits.get(category.id) || pageSize;
      const rows = items.slice(0, limit).map(video => videoRow(video)).join("");
      const open = activeQuery || (oldGroups.get(category.id) ?? category.id === "basics");
      const more = items.length > limit
        ? '<button type="button" class="button outline load-videos" data-more="' + category.id +
          '">' + label(["Show more videos", "顯示更多影片"]) + ' (' + (items.length - limit) + ')</button>'
        : "";
      return '<details class="video-group" data-group="' + category.id + '"' + (open ? " open" : "") +
        '><summary class="group-heading"><span>' + label(category.title) +
        '</span><span class="group-count">' + items.length + '</span></summary><div>' + rows + more + '</div></details>';
    }).join("");
  }

  function videoRow(video, showSkill = false) {
    const chapter = video.start ? " · 30:49" : "";
    const watch = "https://www.youtube.com/watch?v=" + video.id + (video.start ? "&t=" + video.start + "s" : "");
    const url = video.format === "short" ? "https://www.youtube.com/shorts/" + video.id : watch;
    const format = video.format === "short" ? label(["Short", "短片"]) :
      video.format === "live" ? label(["Live replay", "直播重溫"]) : "";
    const level = video.level === "start" ? label(["Start here", "先睇"]) : "";
    const skill = showSkill ? '<span>' + label(titles.get(video.skill)) + '</span>' : '';
    return '<article class="video-row"><span class="badge video-icon" aria-hidden="true">' + icon("play") + '</span>' +
      '<div class="video-content"><div class="video-meta"><span>' + escape(video.channel) + chapter +
      '</span>' + skill + (format ? '<span>' + format + '</span>' : '') +
      (level ? '<span class="lesson-level">' + level + '</span>' : '') + '</div><h3>' + link(url, escape(video.title)) +
      '</h3>' + (video.note ? copy(video.note) : '') +
      '</div>' + completionButton(video) + '</article>';
  }

  function completionButton(video) {
    const checked = done.has(video.id);
    const state = checked ? ["Done", "完成"] : ["Mark done", "剔選完成"];
    return '<button type="button" class="complete-button" aria-label="' + escape(state[0] + " / " + state[1] + " — " + video.title) +
      '" aria-pressed="' + checked + '" data-complete="' + video.id + '"><span class="completion-check" aria-hidden="true">✓</span>' +
      label(state) + '</button>';
  }

  function setVideoView(view) {
    videoView = view;
    for (const control of viewControls) control.setAttribute("aria-pressed", control.dataset.videoView === view);
    resetVideoList();
  }

  function resetVideoList() {
    limits.clear();
    renderVideos();
  }

  function refreshScore() {
    const opponent = 1 - game.serving;
    const serving = game.serving ? ["Team B", "B 方"] : ["Team A", "A 方"];
    const side = game.side === "right" ? ["Right side", "右邊"] : ["Left side", "左邊"];
    const values = [game.points[game.serving], game.points[opponent]];
    if (game.server) values.push(game.server);
    const situation = game.finished ? label([serving[0] + " wins", serving[1] + "勝出"]) :
      label(serving) + ' <span class="score-dot">·</span> ' + label(side);
    find("#score-state").innerHTML = '<div class="score-readout">' + values.join("–") + '</div><div class="score-situation">' + situation +
      '</div><p class="score-explain">' + label(game.note) + '</p>';
    for (const button of all("[data-rally]")) button.disabled = game.finished;
  }

  for (const badge of all("[data-icon]")) badge.innerHTML = icon(badge.dataset.icon);
  find("#drill-grid").innerHTML = drills.map(drill => '<article class="drill"><h3>' + label(drill.title) + '</h3>' +
    copy(drill.copy) + '<button class="text-button" type="button" data-open-skill="' + drill.skill +
    '">See lessons <span lang="zh-Hant">睇相關影片</span></button></article>').join("");
  find("#rule-grid").innerHTML = rules.map(rule => '<article class="rule"><div class="rule-top"><span class="badge">' + icon(rule.icon) +
    '</span><a class="chapter" href="' + sources.official + '#page=' + rule.page + '" target="_blank" rel="noopener noreferrer" aria-label="Official rulebook ' +
    escape(rule.chapter) + '"> ' + escape(rule.chapter) + '</a></div><h2>' + label(rule.title) +
    '</h2><figure class="rule-figure"><img src="' + rule.picture.url + '" alt="" width="880" height="410" loading="lazy">' +
    '<figcaption>' + copy(rule.picture.caption) + '</figcaption></figure>' + copy(rule.copy) +
    '<div class="example">' + copy(rule.example) + '</div></article>').join("");
  find("#rule-sources").innerHTML = link(sources.official, label(["2026 official rulebook PDF", "2026 官方規則 PDF"])) +
    link(sources.summary, label(["USA Pickleball rules summary", "USA Pickleball 規則摘要"]));
  find("#social-checklist").innerHTML = social.map(entry => '<section><h3>' + label(entry.title) + '</h3>' + copy(entry.copy) + '</section>').join("");
  find("#social-sources").innerHTML = link(sources.openPlay, label(["212HK Open Play", "212HK 自由對打"])) +
    link(sources.hk, label(["Pickleball HK beginner guide", "Pickleball HK 入門指南"])) +
    link(sources.etiquette, label(["DinkStart court etiquette", "DinkStart 球場禮儀"]));
  skillFilter.innerHTML = '<option value="all">All skills / 全部技巧</option>' + categories.map(category =>
    '<option value="' + category.id + '">' + escape(category.title.join(" / ")) + '</option>').join("");
  selectedChannel.innerHTML = '<option value="all">All channels / 全部頻道</option>' + channels.map(([name]) =>
    '<option value="' + escape(name) + '">' + escape(name) + '</option>').join("");
  find("#channel-links").innerHTML = channels.map(([name, url]) => link(url, escape(name))).join("");

  site.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const { page, openSkill, format, scoreFormat, rally, more, complete, videoView: view } = button.dataset;
    if (page) setPage(page);
    if (view && view !== videoView) setVideoView(view);
    if (openSkill) {
      skillFilter.value = openSkill;
      selectedChannel.value = "all";
      formatFilter.value = "all";
      search.value = "";
      incompleteOnly.checked = false;
      setVideoView("skills");
      setPage("videos");
    }
    if (more) {
      const previousLimit = limits.get(more) || pageSize;
      limits.set(more, previousLimit + pageSize);
      renderVideos();
      const rows = find('[data-group="' + more + '"]').querySelectorAll(".video-row");
      rows[previousLimit]?.querySelector("a").focus();
    }
    if (format) showFormat(format);
    if (scoreFormat || button.id === "reset-score") {
      scoringFormat = scoreFormat || scoringFormat;
      game = newGame(scoringFormat);
      for (const control of all("[data-score-format]")) control.setAttribute("aria-pressed", control.dataset.scoreFormat === scoringFormat);
      refreshScore();
    }
    if (rally) {
      playRally(game, rally === "win");
      refreshScore();
    }
    if (complete) {
      if (done.has(complete)) done.delete(complete);
      else done.add(complete);
      try {
        localStorage.setItem("court-notes-done", JSON.stringify([...done]));
      } catch {
        find(".progress-card p").innerHTML = label(["Progress stays until you close this page.", "進度只保留至關閉此頁。"]);
      }
      updateProgress();
      if (incompleteOnly.checked) renderVideos();
      else button.outerHTML = completionButton(videosById.get(complete));
      (find('[data-complete="' + complete + '"]') || find("#hide-completed")).focus({ preventScroll: true });
    }
    if (button.id === "share-guide") {
      const url = new URL(location.href);
      url.hash = "invite=" + secret;
      navigator.clipboard.writeText(url.toString()).then(() => {
        find("#share-status").textContent = "Link copied. 已複製連結。";
      }).catch(() => {
        find("#share-status").textContent = "Copy the full URL from your address bar. 請從網址列複製完整連結。";
      });
    }
  });

  for (const filter of [selectedChannel, skillFilter, formatFilter, incompleteOnly]) {
    filter.addEventListener("change", resetVideoList);
  }
  search.addEventListener("input", resetVideoList);
  window.addEventListener("popstate", event => setPage(event.state?.page || "home", false));
  showFormat("doubles");
  updateProgress();
  refreshScore();
}

function newGame(format) {
  return {
    points: [0, 0],
    serving: 0,
    server: format === "doubles" ? 2 : 0,
    side: "right",
    finished: false,
    note: format === "doubles"
      ? ["The opening team starts with server 2.", "開局一方以第 2 發球員開始。"]
      : ["At 0, the first serve starts on the right.", "0 分時從右邊發球。"],
  };
}

function playRally(game, serverWon) {
  if (game.finished) return;
  const other = 1 - game.serving;
  const reverse = side => side === "right" ? "left" : "right";
  if (serverWon) {
    const points = ++game.points[game.serving];
    game.finished = points >= 11 && points - game.points[other] >= 2;
    game.side = reverse(game.side);
    game.note = game.finished ? ["At least 11 and ahead by two.", "至少 11 分並領先兩分。"] :
      ["One point. Same server, switch sides.", "得一分。同一發球員換邊發球。"];
  } else if (game.server === 1) {
    game.server = 2;
    game.side = reverse(game.side);
    game.note = ["No point. The partner serves next.", "沒有得分。由隊友發球。"];
  } else {
    game.serving = other;
    game.side = !game.server && game.points[other] % 2 ? "left" : "right";
    if (game.server) game.server = 1;
    game.note = ["Side out. The other side serves.", "換發球權。到對面發球。"];
  }
}
