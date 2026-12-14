import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./supabase-config.js";
import { TURNSTILE_SITE_KEY } from "./turnstile-config.js?v=auth-captcha-20261125";
import { menuData } from "./data.js";

const MEDIA_BUCKET = "community-media";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_POST_VIDEOS = 2;
const SIGNED_IMAGE_TTL_SECONDS = 24 * 60 * 60;
const TURNSTILE_API_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const USER_URL_PATTERN =
  /https?:\/\/[^\s<>"'`]+|www\.[^\s<>"'`]+|(?<![@\p{L}\p{N}_])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+[\p{L}]{2,}(?:[/?#][^\s<>"'`]*)?/giu;
const IMAGE_EXTENSIONS = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const VIDEO_EXTENSIONS = new Map([
  ["video/mp4", "mp4"],
  ["video/webm", "webm"],
]);

const authPanel = document.getElementById("auth-panel");
const accountPanel = document.getElementById("account-panel");
const accountArea = document.getElementById("community-account");
const postPanel = document.getElementById("post-panel");
const moderationPanel = document.getElementById("moderation-panel");
const ownerPanel = document.getElementById("owner-panel");
const adminTools = document.getElementById("admin-tools");
const externalLinkDialog = document.getElementById("external-link-dialog");
const externalLinkDestination = document.getElementById("external-link-destination");
const confirmExternalLinkButton = document.getElementById("confirm-external-link");
const cancelExternalLinkButton = document.getElementById("cancel-external-link");
const authForm = document.getElementById("auth-form");
const authCaptchaContainer = document.getElementById("auth-captcha");
const profileForm = document.getElementById("profile-form");
const postForm = document.getElementById("post-form");
const postSubmitStatus = document.getElementById("post-submit-status");
const moderatorForm = document.getElementById("moderator-form");
const announcementForm = document.getElementById("announcement-form");
const statusMessage = document.getElementById("status-message");
const postsList = document.getElementById("posts-list");
const postSearchInput = document.getElementById("post-search-input");
const postAuthorFilter = document.getElementById("post-author-filter");
const postSearchStatus = document.getElementById("post-search-status");
const moderationPosts = document.getElementById("moderation-posts");
const banProposals = document.getElementById("ban-proposals");
const moderationUserSearchInput = document.getElementById("moderation-user-search-input");
const moderationUserResults = document.getElementById("moderation-user-results");
const moderatorList = document.getElementById("moderator-list");
const announcementList = document.getElementById("announcement-list");
const signInButton = document.getElementById("sign-in-button");
const signUpButton = document.getElementById("sign-up-button");
const saveProfileButton = document.getElementById("save-profile-button");
const publishButton = document.getElementById("publish-button");
const postTitleInput = document.getElementById("post-title-input");
const profileNameInput = document.getElementById("display-name");
const avatarFileInput = document.getElementById("avatar-file");
const avatarPreview = document.getElementById("avatar-preview");
const postImageInput = document.getElementById("post-image");
const postImagePreview = document.getElementById("post-image-preview");
const postVideoInput = document.getElementById("post-video");
const postVideoPreview = document.getElementById("post-video-preview");
const postAnalysisInput = document.getElementById("post-analysis");
const accountRole = document.getElementById("account-role");
const accountPermissions = document.getElementById("account-permissions");
const accountContent = document.getElementById("account-content");
const accountContentList = document.getElementById("account-content-list");
const accountNotifications = document.getElementById("account-notifications");
const notificationList = document.getElementById("notification-list");
const publicProfileView = document.getElementById("public-profile-view");
const publicProfileAvatar = document.getElementById("public-profile-avatar");
const publicProfileName = document.getElementById("public-profile-name");
const openPostButton = document.getElementById("open-post-button");
const closePostButton = document.getElementById("close-post-button");
const imageRatioInput = document.getElementById("image-ratio");
const mentionSearchInput = document.getElementById("mention-search");
const mentionResults = document.getElementById("mention-results");
const selectedMentions = document.getElementById("selected-mentions");
const featuredPosts = document.getElementById("featured-posts");
const placeDiscoverySection = document.getElementById("place-discovery");
let pendingExternalUrl = null;
let turnstileApiPromise = null;

function loadTurnstileApi() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (turnstileApiPromise) return turnstileApiPromise;

  turnstileApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TURNSTILE_API_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (!window.turnstile) {
        turnstileApiPromise = null;
        reject(new Error("Cloudflare Turnstile did not initialize."));
        return;
      }
      resolve(window.turnstile);
    };
    script.onerror = () => {
      turnstileApiPromise = null;
      reject(new Error("Could not load Cloudflare Turnstile."));
    };
    document.head.append(script);
  });

  return turnstileApiPromise;
}

function normalizeExternalUrl(value) {
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function confirmExternalNavigation(value) {
  const url = normalizeExternalUrl(value);
  if (!url) return;
  if (
    !externalLinkDialog ||
    !externalLinkDestination ||
    typeof externalLinkDialog.showModal !== "function"
  ) {
    if (window.confirm(`Bạn sắp rời khỏi trang để đến ${url.href}. Tiếp tục?`)) {
      window.location.assign(url.href);
    }
    return;
  }
  pendingExternalUrl = url.href;
  externalLinkDestination.textContent = `${url.hostname}\n${url.href}`;
  if (!externalLinkDialog.open) externalLinkDialog.showModal();
}

function appendSafeUserText(container, value) {
  const text = String(value ?? "");
  let cursor = 0;
  for (const match of text.matchAll(USER_URL_PATTERN)) {
    const raw = match[0];
    let urlText = raw;
    while (/[.,!?;:)\]}»"'”’]$/.test(urlText)) urlText = urlText.slice(0, -1);
    if (!urlText) continue;
    const start = match.index;
    const end = start + urlText.length;
    container.append(document.createTextNode(text.slice(cursor, start)));
    const url = normalizeExternalUrl(urlText);
    if (!url) {
      container.append(document.createTextNode(urlText));
    } else {
      const linkButton = document.createElement("button");
      linkButton.type = "button";
      linkButton.className = "user-content-url";
      linkButton.textContent = urlText;
      linkButton.setAttribute(
        "aria-label",
        `Xác nhận trước khi mở liên kết ${url.hostname}`,
      );
      linkButton.addEventListener("click", () => confirmExternalNavigation(url.href));
      container.append(linkButton);
    }
    cursor = end;
  }
  container.append(document.createTextNode(text.slice(cursor)));
}

function appendFormattedInline(container, value) {
  const text = String(value ?? "");
  const patterns = [
    { marker: "**", tag: "strong" },
    { marker: "__", tag: "strong" },
    { marker: "*", tag: "em" },
    { marker: "_", tag: "em" },
  ];
  let earliest = null;
  for (const pattern of patterns) {
    const start = text.indexOf(pattern.marker);
    if (start >= 0 && (!earliest || start < earliest.start)) {
      earliest = { ...pattern, start };
    }
  }
  if (!earliest) {
    appendSafeUserText(container, text);
    return;
  }
  appendSafeUserText(container, text.slice(0, earliest.start));
  const end = text.indexOf(earliest.marker, earliest.start + earliest.marker.length);
  if (end < 0) {
    appendSafeUserText(container, text.slice(earliest.start));
    return;
  }
  const element = document.createElement(earliest.tag);
  appendFormattedInline(element, text.slice(
    earliest.start + earliest.marker.length,
    end,
  ));
  container.append(element);
  appendFormattedInline(container, text.slice(end + earliest.marker.length));
}

function appendFormattedBlock(container, value, alignment = "") {
  const text = String(value ?? "").replace(/\r\n/g, "\n").trim();
  if (!text) return;
  const block = document.createElement("div");
  block.className = "post-format-block";
  if (["left", "center", "right", "justify"].includes(alignment)) {
    block.dataset.align = alignment;
  }
  const parts = text.split(/\n{2,}/);
  for (const part of parts) {
    const lines = part.split("\n");
    let index = 0;
    while (index < lines.length) {
      if (!lines[index].trim()) {
        index += 1;
      } else if (/^(?:[-*•])\s+/.test(lines[index])) {
        const list = document.createElement("ul");
        while (index < lines.length && /^(?:[-*•])\s+/.test(lines[index])) {
          const item = document.createElement("li");
          appendFormattedInline(
            item,
            lines[index].replace(/^(?:[-*•])\s+/, ""),
          );
          list.append(item);
          index += 1;
        }
        block.append(list);
      } else {
        const paragraph = document.createElement("p");
        let paragraphText = "";
        while (
          index < lines.length &&
          lines[index].trim() &&
          !/^(?:[-*•])\s+/.test(lines[index])
        ) {
          paragraphText += `${paragraphText ? "\n" : ""}${lines[index]}`;
          index += 1;
        }
        appendFormattedInline(paragraph, paragraphText);
        block.append(paragraph);
      }
    }
  }
  container.append(block);
}

function appendFormattedPostText(container, value) {
  const text = String(value ?? "");
  const alignmentPattern =
    /\[(left|center|right|justify)\]([\s\S]*?)\[\/\1\]/gi;
  let cursor = 0;
  for (const match of text.matchAll(alignmentPattern)) {
    appendFormattedBlock(container, text.slice(cursor, match.index));
    appendFormattedBlock(container, match[2], match[1].toLowerCase());
    cursor = match.index + match[0].length;
  }
  appendFormattedBlock(container, text.slice(cursor));
}

externalLinkDialog?.addEventListener("cancel", () => {
  pendingExternalUrl = null;
});
cancelExternalLinkButton?.addEventListener("click", () => {
  pendingExternalUrl = null;
  externalLinkDialog.close();
});
confirmExternalLinkButton?.addEventListener("click", () => {
  const url = pendingExternalUrl && normalizeExternalUrl(pendingExternalUrl);
  pendingExternalUrl = null;
  externalLinkDialog.close();
  if (url) window.location.assign(url.href);
});

const placeSearchInput = document.getElementById("place-search");
const placeSuggestions = document.getElementById("place-suggestions");
const activeTagFilter = document.getElementById("active-tag-filter");
const imageUrlCache = new Map();
const postSearchIndex = new WeakMap();
const selectedMentionUsers = new Map();
let mentionSearchTimer = null;
let mentionSearchRevision = 0;
let moderationSearchTimer = null;
let moderationSearchRevision = 0;
let composerOpen = false;
let recommendationPosts = [];
let recommendationMetadata = new Map();

function hasAccountView() {
  return Boolean(accountArea && !accountArea.hidden);
}

function getSafeReturnPath() {
  const next = new URLSearchParams(location.search).get("next");
  if (!next) return null;

  try {
    const destination = new URL(next, location.href);
    const allowedPaths = ["account.html", "community.html"].map(
      (page) => new URL(`./${page}`, location.href).pathname,
    );
    if (
      destination.origin !== location.origin ||
      !allowedPaths.includes(destination.pathname)
    ) {
      return null;
    }
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return null;
  }
}

function getAccountHref() {
  const accountUrl = new URL("./account.html", location.href);
  accountUrl.searchParams.set(
    "next",
    `${location.pathname}${location.search}${location.hash}`,
  );
  accountUrl.hash = "auth-panel";
  return accountUrl.href;
}

function normalizePlaceName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function populatePostAuthorFilter(posts) {
  if (!postAuthorFilter) return;

  const selectedAuthorName = postAuthorFilter.value;
  const authors = new Set();
  for (const post of posts) {
    authors.add(post.profiles?.display_name || "Thành viên");
  }

  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = "Tất cả người đăng";
  postAuthorFilter.replaceChildren(defaultOption);
  for (const authorName of [...authors].sort((a, b) => a.localeCompare(b, "vi"))) {
    const option = document.createElement("option");
    option.value = authorName;
    option.textContent = authorName;
    postAuthorFilter.append(option);
  }
  postAuthorFilter.value = authors.has(selectedAuthorName) ? selectedAuthorName : "";
}

function applyPostSearch() {
  if (!postsList) return;

  const query = normalizePlaceName(postSearchInput?.value || "");
  const authorName = postAuthorFilter?.value || "";
  const cards = [...postsList.querySelectorAll(".post-card")].map((card) => {
    const searchData = postSearchIndex.get(card);
    const locationsMatch = Boolean(
      query &&
        searchData?.locationTags.some((tag) =>
          normalizePlaceName(tag).includes(query),
        ),
    );
    const titleMatches = Boolean(
      query && normalizePlaceName(searchData?.title).includes(query),
    );
    return {
      card,
      matches: (!query || locationsMatch || titleMatches) &&
        (!authorName || searchData?.authorName === authorName),
      rank: locationsMatch ? 2 : titleMatches ? 1 : 0,
      locationsMatch,
      titleMatches,
    };
  });

  let visibleCount = 0;
  let locationMatchCount = 0;
  let titleMatchCount = 0;
  for (const entry of cards) {
    entry.card.hidden = !entry.matches;
    entry.card.style.order = String(2 - entry.rank);
    if (!entry.matches) continue;
    visibleCount += 1;
    if (entry.locationsMatch) locationMatchCount += 1;
    else if (entry.titleMatches) titleMatchCount += 1;
  }

  if (featuredPosts) {
    featuredPosts.hidden = Boolean(query || authorName) || !featuredPosts.childElementCount;
  }
  const emptyState = postsList.querySelector(".empty-state");
  if (emptyState) emptyState.hidden = Boolean(query || authorName);
  if (!postSearchStatus) return;

  if (query && !visibleCount) {
    postSearchStatus.textContent =
      "Không tìm thấy bài phù hợp trong 50 bài mới nhất. Thử từ khóa khác hoặc xóa bộ lọc người đăng.";
  } else if (query) {
    postSearchStatus.textContent =
      `Ưu tiên địa danh: ${locationMatchCount} bài; tiếp theo là tiêu đề: ${titleMatchCount} bài. ` +
      "Kết quả trong 50 bài mới nhất.";
  } else if (authorName) {
    postSearchStatus.textContent =
      `Hiển thị ${visibleCount} bài của ${authorName} trong 50 bài mới nhất.`;
  } else if (cards.length) {
    postSearchStatus.textContent =
      `Đang hiển thị ${visibleCount} bài trong 50 bài mới nhất.`;
  } else {
    postSearchStatus.textContent = "";
  }
}

function renderPlaceRecommendations(posts = [], metadata = new Map(), query = "") {
  if (!placeSuggestions) return;

  const normalizedQuery = normalizePlaceName(query);
  const interestScores = new Map();
  for (const post of posts) {
    const engagement = metadata.get(post.id) || {};
    const weight =
      1 +
      Number(engagement.likes_count || 0) * 0.25 +
      Number(engagement.comments_count || 0) * 0.5 +
      Number(engagement.shares_count || 0) * 0.75 +
      (engagement.is_pinned ? 3 : 0);
    for (const tag of post.location_tags || []) {
      const key = normalizePlaceName(tag);
      if (key) interestScores.set(key, (interestScores.get(key) || 0) + weight);
    }
  }
  const searchablePosts = posts.map((post) =>
    normalizePlaceName(
      `${post.title || ""} ${post.literary_work || ""} ${post.analysis || ""}`,
    ),
  );

  const candidates = [];
  const seen = new Set();
  for (const work of menuData) {
    for (const literaryWork of work.works) {
      for (const place of literaryWork.places || []) {
        const key = normalizePlaceName(place.name);
        if (!key || !place.url || seen.has(key)) continue;
        seen.add(key);
        const relevantPosts = searchablePosts.reduce(
          (count, text) => count + Number(text.includes(key)),
          0,
        );
        const score =
          (interestScores.get(key) || 0) +
          relevantPosts * 2 +
          (normalizedQuery && key.includes(normalizedQuery) ? 100 : 0);
        if (!normalizedQuery || key.includes(normalizedQuery) ||
            normalizePlaceName(literaryWork.name).includes(normalizedQuery)) {
          candidates.push({
            name: place.name,
            url: place.url,
            literaryWork: literaryWork.name,
            score,
          });
        }
      }
    }
  }

  candidates.sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name, "vi"),
  );
  placeSuggestions.replaceChildren();
  for (const place of candidates.slice(0, 6)) {
    const link = document.createElement("a");
    link.className = "place-suggestion";
    link.href = place.url;
    const name = document.createElement("strong");
    name.textContent = place.name;
    const work = document.createElement("span");
    work.textContent = place.literaryWork;
    link.append(name, work);
    placeSuggestions.append(link);
  }

  if (!placeSuggestions.childElementCount) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Chưa tìm thấy địa danh phù hợp. Hãy thử từ khóa khác.";
    placeSuggestions.append(empty);
  }
}

function showStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.dataset.error = String(isError);
}

function showActionStatus(element, message, isError = false) {
  element.textContent = message;
  element.dataset.error = String(isError);
}

function showPostSubmitStatus(message, isError = false) {
  if (!postSubmitStatus) return;
  showActionStatus(postSubmitStatus, message, isError);
}

function userError(message, name = "CommunityUserError") {
  const error = new Error(message);
  error.name = name;
  return error;
}

function showFailure(error, operation, guidance) {
  console.error(`[Cộng đồng] ${operation}`, {
    code: error?.code || error?.name || "unknown",
    status: error?.status,
    message: error?.message || String(error),
  });
  if (
    error?.name === "CommunityUserError" ||
    error?.name === "CommunitySubmissionUnconfirmedError"
  ) {
    showStatus(error.message, true);
    return;
  }

  const code = error?.code;
  const message = code === "42P01" || String(code || "").startsWith("PGRST")
    ? "Dữ liệu cộng đồng chưa được cập nhật. Vui lòng báo quản trị viên."
    : code === "invalid_credentials"
      ? "Email hoặc mật khẩu chưa chính xác. Hãy kiểm tra rồi thử lại."
      : code === "email_not_confirmed"
        ? "Bạn cần xác nhận email trong hộp thư trước khi đăng nhập."
        : "Chưa thể hoàn tất thao tác. " + guidance;
  showStatus(message, true);
}

function setBusy(button, busy, busyText) {
  if (!button.dataset.label) button.dataset.label = button.textContent;
  button.disabled = busy;
  button.textContent = busy ? busyText : button.dataset.label;
}

function formatDate(value) {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function normalizeImagePaths(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.filter((entry) => typeof entry === "string" && entry.trim()).map((entry) => entry.trim());
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((entry) => typeof entry === "string" && entry.trim()).map((entry) => entry.trim());
      }
    } catch {
      return [trimmed];
    }
    return [trimmed];
  }
  return [];
}

const MAX_POST_IMAGES = 10;

const PROFANITY_PATTERN =
  /(^|[^\p{L}\p{N}])(?:địt(?:\s+mẹ)?|đụ(?:\s+mẹ)?|đéo|lồn|cặc|buồi|đm{1,2}|đcm|dcm|dmm?|dit(?=\s+me)|vcl|vl|fuck|shit|bitch)(?=$|[^\p{L}\p{N}])/iu;

function containsProfanity(value) {
  return PROFANITY_PATTERN.test(value);
}

let selectedImageObjectUrls = [];

function renderPostImagePreview() {
  selectedImageObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  selectedImageObjectUrls = [];
  postImagePreview.replaceChildren();

  const files = Array.from(postImageInput.files || []).filter((file) => file.size > 0);
  if (!files.length) {
    postImagePreview.hidden = true;
    return;
  }

  postImagePreview.hidden = false;
  const message = document.createElement("p");
  message.className = "image-selection-message";
  const oversizedImage = files.find((file) => file.size > MAX_IMAGE_BYTES);
  if (files.length > MAX_POST_IMAGES) {
    message.textContent = `Đã chọn ${files.length} ảnh. Hãy chọn tối đa ${MAX_POST_IMAGES} ảnh.`;
    message.dataset.error = "true";
  } else if (oversizedImage) {
    message.textContent = `Ảnh “${oversizedImage.name}” vượt quá giới hạn 5 MB.`;
    message.dataset.error = "true";
  } else {
    message.textContent = `${files.length} ảnh đã chọn · ảnh đầu tiên sẽ làm ảnh bìa.`;
  }
  postImagePreview.append(message);

  files.slice(0, MAX_POST_IMAGES).forEach((file, index) => {
    const url = URL.createObjectURL(file);
    selectedImageObjectUrls.push(url);
    const figure = document.createElement("figure");
    figure.className = "image-selection-item";
    const image = document.createElement("img");
    image.src = url;
    image.alt = `Ảnh ${index + 1} đã chọn`;
    image.dataset.ratio = imageRatioInput.value;
    if (imageRatioInput.value !== "natural") {
      image.style.height = "auto";
      image.style.aspectRatio = {
        square: "1 / 1",
        landscape: "4 / 3",
        portrait: "3 / 4",
      }[imageRatioInput.value];
      image.style.objectFit = "cover";
    }
    const caption = document.createElement("figcaption");
    caption.textContent = index === 0 ? "Ảnh bìa" : `Ảnh ${index + 1}`;
    figure.append(image, caption);
    postImagePreview.append(figure);
  });
}

postImageInput?.addEventListener("change", renderPostImagePreview);
imageRatioInput?.addEventListener("change", renderPostImagePreview);

let selectedVideoObjectUrls = [];

function renderPostVideoPreview() {
  selectedVideoObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  selectedVideoObjectUrls = [];
  postVideoPreview.replaceChildren();

  const files = Array.from(postVideoInput.files || []).filter((file) => file.size > 0);
  if (!files.length) {
    postVideoPreview.hidden = true;
    return;
  }

  postVideoPreview.hidden = false;
  const message = document.createElement("p");
  message.className = "image-selection-message";
  const oversizedVideo = files.find((file) => file.size > MAX_VIDEO_BYTES);
  if (files.length > MAX_POST_VIDEOS) {
    message.textContent = `Đã chọn ${files.length} video. Hãy chọn tối đa ${MAX_POST_VIDEOS} video.`;
    message.dataset.error = "true";
  } else if (!files.every((file) => VIDEO_EXTENSIONS.has(file.type))) {
    message.textContent = "Chỉ chấp nhận video MP4 hoặc WebM.";
    message.dataset.error = "true";
  } else if (oversizedVideo) {
    message.textContent = `Video “${oversizedVideo.name}” vượt quá giới hạn 50 MB.`;
    message.dataset.error = "true";
  } else {
    message.textContent = `${files.length} video đã chọn · bài sẽ chờ kiểm duyệt.`;
  }
  postVideoPreview.append(message);

  files.slice(0, MAX_POST_VIDEOS).forEach((file, index) => {
    const url = URL.createObjectURL(file);
    selectedVideoObjectUrls.push(url);
    const figure = document.createElement("figure");
    figure.className = "video-selection-item";
    const video = document.createElement("video");
    video.src = url;
    video.controls = true;
    video.preload = "metadata";
    const caption = document.createElement("figcaption");
    caption.textContent = `Video ${index + 1}`;
    figure.append(video, caption);
    postVideoPreview.append(figure);
  });
}

postVideoInput?.addEventListener("change", renderPostVideoPreview);

const postFormatToolbar = document.querySelector(".post-format-toolbar");

function formatPostSelection(type) {
  if (!postAnalysisInput) return;
  const start = postAnalysisInput.selectionStart;
  const end = postAnalysisInput.selectionEnd;
  const selected = postAnalysisInput.value.slice(start, end);
  let replacement = "";
  if (type === "bold") {
    replacement = `**${selected || "văn bản đậm"}**`;
  } else if (type === "italic") {
    replacement = `*${selected || "văn bản nghiêng"}*`;
  } else if (type === "bullet") {
    const lines = (selected || "Nội dung").split("\n");
    replacement = lines.map((line) => `- ${line}`).join("\n");
  } else {
    const alignment = type === "left" ? "left" : type === "center"
      ? "center"
      : "justify";
    replacement =
      `[${alignment}]${selected || "Nội dung cần căn chỉnh"}[/${alignment}]`;
  }
  postAnalysisInput.setRangeText(
    replacement,
    start,
    end,
    "end",
  );
  postAnalysisInput.focus();
  postAnalysisInput.dispatchEvent(new Event("input", { bubbles: true }));
}

postFormatToolbar?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-format]");
  if (!button) return;
  formatPostSelection(button.dataset.format);
});

postAnalysisInput?.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() === "b") {
    event.preventDefault();
    formatPostSelection("bold");
  } else if (event.key.toLowerCase() === "i") {
    event.preventDefault();
    formatPostSelection("italic");
  }
});

async function signedImageUrl(supabase, path) {
  if (!path) return "";
  const cached = imageUrlCache.get(path);
  if (cached && cached.expiresAt > Date.now()) return cached.url;

  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(path, SIGNED_IMAGE_TTL_SECONDS);
  if (error) {
    console.error("[Cộng đồng] Không thể tạo liên kết ảnh an toàn.", {
      code: error.name,
      message: error.message,
    });
    throw error;
  }
  const url = data.signedUrl;
  imageUrlCache.set(path, {
    url,
    expiresAt: Date.now() + (SIGNED_IMAGE_TTL_SECONDS - 60) * 1000,
  });
  return url;
}

const CHARACTER_GLYPHS = {
  "character-reader": "📖",
  "character-explorer": "🧭",
  "character-poet": "✒️",
  "character-bamboo": "🎋",
  "character-lotus": "🪷",
  "character-starlight": "✨",
};
const PROFILE_FIELDS = "display_name, avatar_path";
const PROFILE_COSMETIC_FIELDS =
  "display_name, avatar_path, equipped_skin_id, equipped_character_id";

function isMissingProfileCosmeticColumn(error) {
  return error?.code === "42703" &&
    /equipped_(?:skin|character)_id/i.test(
      `${error.message || ""} ${error.details || ""} ${error.hint || ""}`,
    );
}

function makeAvatar(profile, className = "post-avatar") {
  const frame = document.createElement("span");
  frame.className = className;
  frame.setAttribute("aria-hidden", "true");
  if (
    ["skin-sage", "skin-river", "skin-sunset", "skin-lotus", "skin-gold"].includes(
      profile?.equipped_skin_id,
    )
  ) {
    frame.dataset.skin = profile.equipped_skin_id;
  }
  const characterGlyph = CHARACTER_GLYPHS[profile?.equipped_character_id];
  if (characterGlyph) frame.dataset.character = profile.equipped_character_id;

  if (profile?.avatar_url) {
    const image = document.createElement("img");
    image.className = "post-avatar-image";
    image.alt = "";
    image.loading = "lazy";
    image.src = profile.avatar_url;
    frame.append(image);
    if (characterGlyph) {
      const characterBadge = document.createElement("span");
      characterBadge.className = "post-avatar-character-badge";
      characterBadge.textContent = characterGlyph;
      frame.append(characterBadge);
    }
  } else {
    const placeholder = document.createElement("span");
    placeholder.className = characterGlyph
      ? "post-avatar-placeholder post-avatar-character"
      : "post-avatar-placeholder";
    placeholder.textContent =
      characterGlyph || profile?.display_name?.trim().charAt(0) || "•";
    frame.append(placeholder);
  }

  return frame;
}

function appendComments(
  card,
  post,
  currentUser,
  commentAccess,
  commentsUnavailable,
  onSubmitComment,
) {
  const commentSection = document.createElement("section");
  commentSection.className = "post-comments";
  const heading = document.createElement("h4");
  heading.textContent = commentsUnavailable
    ? "Bình luận chưa tải được"
    : `Bình luận (${post.post_comments.length + (post.pending_comments?.length || 0)})`;
  commentSection.append(heading);

  const commentList = document.createElement("div");
  commentList.className = "comment-list";
  for (const comment of post.post_comments) {
    const commentItem = document.createElement("article");
    commentItem.className = "comment-item";
    const avatar = makeAvatar(comment.profiles);
    const commentBody = document.createElement("div");
    commentBody.className = "comment-body";
    const author = document.createElement("p");
    author.className = "comment-meta";
    author.textContent = `${comment.profiles?.display_name || "Thành viên"} · ${formatDate(comment.created_at)}`;
    const content = document.createElement("p");
    content.className = "comment-content";
    appendSafeUserText(content, comment.content);
    commentBody.append(author, content);
    commentItem.append(avatar, commentBody);
    commentList.append(commentItem);
  }
  commentSection.append(commentList);
  for (const comment of post.pending_comments || []) {
    const commentItem = document.createElement("article");
    commentItem.className = "comment-item pending-comment";
    const pending = document.createElement("p");
    pending.className = "muted";
    pending.textContent = `Bình luận của bạn đang chờ AI kiểm duyệt · ${formatDate(comment.created_at)}`;
    const content = document.createElement("p");
    content.className = "comment-content";
    appendSafeUserText(content, comment.content);
    commentItem.append(pending, content);
    commentList.append(commentItem);
  }
  if (commentsUnavailable) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "Vui lòng tải lại trang để xem các bình luận.";
    commentSection.append(note);
  }

  if (commentAccess === "allowed" && currentUser) {
    const form = document.createElement("form");
    form.className = "comment-form";
    const input = document.createElement("textarea");
    input.name = "content";
    input.required = true;
    input.maxLength = 2000;
    input.rows = 2;
    input.setAttribute("aria-label", "Nội dung bình luận");
    input.placeholder = "Chia sẻ suy nghĩ của bạn về bài viết...";
    const button = document.createElement("button");
    button.type = "submit";
    button.textContent = "Gửi bình luận";
    const feedback = document.createElement("p");
    feedback.className = "comment-status";
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    form.append(input, button);
    form.addEventListener("submit", (event) => {
      void onSubmitComment(event, form, button, post.id, feedback);
    });
    commentSection.append(form, feedback);
  } else if (commentAccess === "signed-out") {
    const signInNote = document.createElement("p");
    signInNote.className = "muted";
    const link = document.createElement("a");
    link.href = getAccountHref();
    link.textContent = "Đăng nhập";
    signInNote.append(link, document.createTextNode(" để viết bình luận."));
    commentSection.append(signInNote);
  } else if (commentAccess === "unverified") {
    const unavailableNote = document.createElement("p");
    unavailableNote.className = "muted";
    unavailableNote.textContent =
      "Chưa thể xác nhận quyền tài khoản. Hãy tải lại trang hoặc đăng nhập lại để bình luận.";
    commentSection.append(unavailableNote);
  } else if (commentAccess === "banned") {
    const unavailableNote = document.createElement("p");
    unavailableNote.className = "muted";
    unavailableNote.textContent =
      "Tài khoản đang bị hạn chế nên hiện không thể bình luận.";
    commentSection.append(unavailableNote);
  }
  card.append(commentSection);
}

function addBanRequestForm(container, targetUserId, targetLabel, onBan) {
  const form = document.createElement("form");
  form.className = "moderation-actions";

  const reasonLabel = document.createElement("label");
  reasonLabel.textContent = "Lý do BAN";
  const reason = document.createElement("input");
  reason.required = true;
  reason.maxLength = 1000;
  reasonLabel.append(reason);

  const durationLabel = document.createElement("label");
  durationLabel.textContent = "Thời hạn";
  const duration = document.createElement("select");
  for (const [value, label] of [
    ["24", "24 giờ"],
    ["168", "7 ngày"],
    ["720", "30 ngày"],
    ["2160", "90 ngày"],
    ["permanent", "Vĩnh viễn"],
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    duration.append(option);
  }
  durationLabel.append(duration);

  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "Đề xuất BAN";
  button.dataset.danger = "true";
  form.append(reasonLabel, durationLabel, button);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const durationLabel = duration.value === "permanent"
      ? "vĩnh viễn"
      : duration.options[duration.selectedIndex].textContent;
    if (
      !window.confirm(
        `Xác nhận gửi lệnh BAN ${durationLabel} cho ${targetLabel} với lý do: ${reason.value.trim()}?`,
      )
    ) return;
    void onBan({
      target_user_id: targetUserId,
      reason: reason.value.trim(),
      duration_hours: duration.value === "permanent"
        ? null
        : Number(duration.value),
    });
  });
  container.append(form);
}

function createPostShareUrl(post) {
  const url = new URL("./community.html", location.href);
  url.hash = `post-${post.id}`;
  return url.href;
}

function renderPosts(
  posts,
  currentUser,
  currentRole,
  currentUserIsBanned,
  canComment,
  commentsUnavailable,
  likeData = new Map(),
  postMetadata = new Map(),
  handlers,
) {
  postsList.replaceChildren();
  featuredPosts.replaceChildren();
  featuredPosts.hidden = true;
  const featuredEntries = [];

  if (!posts.length) {
    const emptyState = document.createElement("p");
    emptyState.className = "empty-state";
    emptyState.textContent = new URLSearchParams(location.search).has("profile")
      ? "Hồ sơ này chưa có bài viết nào được duyệt."
      : "Chưa có bài đăng nào. Hãy chia sẻ điều đầu tiên!";
    postsList.append(emptyState);
    applyPostSearch();
    return;
  }

  for (const post of posts) {
    const metadata = postMetadata.get(post.id) || {
      author_role: "users",
      likes_count: 0,
      comments_count: post.post_comments?.length || 0,
      shares_count: 0,
      is_pinned: false,
    };
    const card = document.createElement("article");
    card.className = "post-card";
    postSearchIndex.set(card, {
      title: post.title || "",
      locationTags: post.location_tags || [],
      authorName: post.profiles?.display_name || "Thành viên",
    });
    const authorRow = document.createElement("div");
    authorRow.className = "post-author";
    authorRow.append(makeAvatar(post.profiles));
    const meta = document.createElement("p");
    meta.className = "post-meta";
    const profileLink = document.createElement("a");
    profileLink.href = `?profile=${encodeURIComponent(post.author_id)}#community-feed`;
    profileLink.textContent = post.profiles?.display_name || "Thành viên";
    const metaText = document.createTextNode(` · ${formatDate(post.created_at)}`);
    const roleBadge = document.createElement("span");
    roleBadge.className = `post-role post-role-${metadata.author_role}`;
    roleBadge.textContent = {
      owner: "Owner",
      moderator: "Moderator",
      users: "Member",
    }[metadata.author_role] || "Member";
    meta.append(profileLink, metaText, document.createTextNode(" "), roleBadge);
    authorRow.append(meta);
    if (metadata.is_pinned) {
      const pinned = document.createElement("span");
      pinned.className = "pinned-badge";
      pinned.textContent = "Được ghim";
      authorRow.append(pinned);
    }
    const title = document.createElement("h3");
    appendSafeUserText(title, post.title);
    card.append(authorRow);
    if (post.title) card.append(title);
    if (post.literary_work) {
      const literaryWork = document.createElement("p");
      literaryWork.className = "post-literary-work";
      appendSafeUserText(literaryWork, post.literary_work);
      card.append(literaryWork);
    }
    if (post.location_tags?.length) {
      const tags = document.createElement("div");
      tags.className = "post-tags";
      for (const tag of post.location_tags) {
        const tagLink = document.createElement("a");
        tagLink.href = `?tag=${encodeURIComponent(tag)}#community-feed`;
        tagLink.textContent = tag;
        tags.append(tagLink);
      }
      card.append(tags);
    }

    const mediaUrls = normalizeImagePaths(post.image_paths ?? post.image_path)
      .map((imagePath) => post.image_urls?.get?.(imagePath) || post.image_url || "")
      .filter(Boolean);
    if (mediaUrls.length) {
      const gallery = document.createElement("div");
      gallery.className = "post-gallery";
      for (const imageUrl of mediaUrls) {
        const image = document.createElement("img");
        image.className = "post-image";
        image.src = imageUrl;
        image.alt = `Ảnh minh họa cho ${post.title || "câu chuyện"}`;
        image.loading = "lazy";
        image.dataset.ratio = post.image_ratio || "natural";
        image.style.height = "auto";
        const aspectRatio = {
          square: "1 / 1",
          landscape: "4 / 3",
          portrait: "3 / 4",
        }[post.image_ratio];
        if (aspectRatio) image.style.aspectRatio = aspectRatio;
        else image.style.objectFit = "contain";
        gallery.append(image);
      }
      card.append(gallery);
    }
    const videoPaths = normalizeImagePaths(post.video_paths);
    if (videoPaths.length) {
      const videoGallery = document.createElement("div");
      videoGallery.className = "post-video-gallery";
      for (const videoPath of videoPaths) {
        const videoUrl = post.video_urls?.get?.(videoPath) || "";
        if (!videoUrl) continue;
        const video = document.createElement("video");
        video.className = "post-video";
        video.src = videoUrl;
        video.controls = true;
        video.preload = "metadata";
        video.playsInline = true;
        videoGallery.append(video);
      }
      if (videoGallery.childElementCount) card.append(videoGallery);
    }

    card.id = `post-${post.id}`;
    if (post.analysis) {
      const analysis = document.createElement("div");
      analysis.className = "post-analysis";
      appendFormattedPostText(analysis, post.analysis);
      card.append(analysis);
    }
    const actions = document.createElement("div");
    actions.className = "post-actions";
    const like = document.createElement("button");
    like.type = "button";
    like.className = "button-secondary post-like";
    const likeInfo = likeData.get(post.id) || { likes_count: metadata.likes_count, liked_by_me: false };
    like.textContent = `${likeInfo.liked_by_me ? "♥" : "♡"} ${likeInfo.likes_count}${currentUser ? "" : " · Đăng nhập"}`;
    like.setAttribute(
      "aria-label",
      currentUser && !currentUserIsBanned
        ? `${likeInfo.likes_count} lượt thích`
        : currentUserIsBanned
          ? "Tài khoản đang bị hạn chế"
          : "Đăng nhập để thích bài viết",
    );
    like.disabled = Boolean(currentUserIsBanned);
    like.title = currentUserIsBanned
      ? "Tài khoản đang bị hạn chế"
      : currentUser
        ? "Thích hoặc bỏ thích bài viết"
        : "Đăng nhập để thích bài viết";
    like.addEventListener("click", async () => {
      if (!currentUser) {
        location.href = getAccountHref();
        return;
      }
      const nextLiked = !likeInfo.liked_by_me;
      const nextCount = Math.max(
        0,
        likeInfo.likes_count + (nextLiked ? 1 : -1),
      );
      like.disabled = true;
      like.textContent = `${nextLiked ? "♥" : "♡"} ${nextCount}`;
      like.setAttribute("aria-label", `${nextCount} lượt thích`);
      showActionStatus(actionStatus, "Đang cập nhật lượt thích...");
      try {
        const result = await handlers.toggleLike(post.id, nextLiked);
        if (result.postsLoaded) {
          showStatus(nextLiked ? "Đã thả tim bài viết." : "Đã bỏ thích bài viết.");
        }
      } catch (error) {
        showActionStatus(
          actionStatus,
          error?.name === "CommunityUserError"
            ? error.message
            : "Chưa thể cập nhật lượt thích. Hãy thử lại.",
          true,
        );
        if (like.isConnected) {
          like.textContent = `${likeInfo.liked_by_me ? "♥" : "♡"} ${likeInfo.likes_count}`;
          like.setAttribute("aria-label", `${likeInfo.likes_count} lượt thích`);
        }
        showFailure(error, "Thay đổi lượt thích", "Hãy kiểm tra kết nối rồi thử lại.");
      } finally {
        if (like.isConnected) like.disabled = Boolean(currentUserIsBanned);
      }
    });
    const share = document.createElement("button");
    share.type = "button";
    share.className = "button-secondary post-share";
    share.textContent = `Chia sẻ · ${metadata.shares_count}`;
    share.setAttribute("aria-expanded", "false");
    const actionStatus = document.createElement("span");
    actionStatus.className = "post-action-status";
    actionStatus.setAttribute("role", "status");
    actionStatus.setAttribute("aria-live", "polite");
    const sharePanel = document.createElement("div");
    sharePanel.className = "post-share-panel";
    sharePanel.id = `post-share-${post.id}`;
    sharePanel.hidden = true;
    share.setAttribute("aria-controls", sharePanel.id);
    const shareLabel = document.createElement("label");
    shareLabel.htmlFor = `post-share-link-${post.id}`;
    shareLabel.textContent = "Liên kết bài viết";
    const shareLink = document.createElement("input");
    shareLink.id = shareLabel.htmlFor;
    shareLink.type = "url";
    shareLink.readOnly = true;
    shareLink.value = createPostShareUrl(post);
    shareLink.setAttribute("aria-label", "Liên kết bài viết");
    const shareLinkRow = document.createElement("div");
    shareLinkRow.className = "post-share-link-row";
    const copyShareLink = document.createElement("button");
    copyShareLink.type = "button";
    copyShareLink.className = "button-secondary";
    copyShareLink.textContent = "Sao chép liên kết";
    copyShareLink.addEventListener("click", () =>
      void handlers.copyPostShareLink(post, share, shareLink, actionStatus),
    );
    shareLinkRow.append(shareLink, copyShareLink);
    const nativeShare = document.createElement("button");
    nativeShare.type = "button";
    nativeShare.className = "button-secondary post-share-native";
    nativeShare.textContent = "Chia sẻ qua ứng dụng";
    nativeShare.hidden = typeof navigator.share !== "function";
    nativeShare.addEventListener("click", () =>
      void handlers.sharePost(post, share, shareLink, actionStatus),
    );
    sharePanel.append(shareLabel, shareLinkRow, nativeShare);
    share.addEventListener("click", () => {
      const opening = sharePanel.hidden;
      sharePanel.hidden = !opening;
      share.setAttribute("aria-expanded", String(opening));
      if (opening) {
        shareLink.value = createPostShareUrl(post);
        showActionStatus(actionStatus, "Bảng chia sẻ đã mở. Chọn cách bạn muốn gửi liên kết.");
        requestAnimationFrame(() => {
          sharePanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
          copyShareLink.focus({ preventScroll: true });
        });
      } else {
        showActionStatus(actionStatus, "");
      }
    });
    actions.append(like, share, sharePanel);
    if (currentUser && currentUser.id === post.author_id && !currentUserIsBanned) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "button-secondary post-delete";
      remove.textContent = "Xóa bài của tôi";
      remove.addEventListener("click", () => void handlers.deletePost(post));
      actions.append(remove);
    }
    if (currentRole === "owner" && !currentUserIsBanned) {
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "button-secondary";
      pin.textContent = metadata.is_pinned ? "Bỏ ghim" : "Ghim bài";
      pin.addEventListener("click", () =>
        void handlers.setPostPinned(post.id, !metadata.is_pinned),
      );
      actions.append(pin);
    }
    actions.append(actionStatus);
    card.append(actions);
    const commentAccess = !currentUser
      ? "signed-out"
      : currentUserIsBanned
        ? "banned"
        : canComment
          ? "allowed"
          : "unverified";
    appendComments(
      card,
      post,
      currentUser,
      commentAccess,
      commentsUnavailable,
      handlers.submitComment,
    );
    postsList.append(card);

    if (metadata.is_pinned || metadata.likes_count + metadata.comments_count * 2 + metadata.shares_count * 3 >= 5) {
      const featured = document.createElement("a");
      featured.className = "featured-post";
      featured.href = `?post=${encodeURIComponent(post.id)}#post-${encodeURIComponent(post.id)}`;
      const featuredTitle = document.createElement("strong");
      const displayTitle = post.title || post.analysis?.slice(0, 100) || "Câu chuyện mới";
      featuredTitle.textContent = metadata.is_pinned ? `📌 ${displayTitle}` : displayTitle;
      const featuredSummary = document.createElement("span");
      featuredSummary.textContent =
        `${metadata.likes_count} tim · ${metadata.comments_count} bình luận · ${metadata.shares_count} chia sẻ`;
      featured.append(featuredTitle, featuredSummary);
      featuredEntries.push({
        element: featured,
        pinned: metadata.is_pinned,
        score: metadata.likes_count + metadata.comments_count * 2 + metadata.shares_count * 3,
      });
    }
  }
  featuredEntries
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.score - a.score)
    .slice(0, 5)
    .forEach((entry) => featuredPosts.append(entry.element));
  featuredPosts.hidden = featuredPosts.childElementCount === 0;
  applyPostSearch();
}

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  if (authPanel) authPanel.hidden = true;
  const setupNote = document.getElementById("account-setup-note");
  if (setupNote) setupNote.hidden = false;
  showStatus(
    "Cộng đồng chưa được cấu hình. Hãy chạy bash scripts/setup-local.sh để nhập cấu hình Supabase vào máy này.",
    true,
  );
} else {
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  let currentUser = null;
  let currentProfile = null;
  let currentRole = null;
  let currentUserIsBanned = false;
  let currentAccountContent = null;
  let authRevision = 0;
  let captchaWidgetId = null;
  let captchaToken = null;

  function getAuthCaptchaToken() {
    if (!TURNSTILE_SITE_KEY) {
      throw userError(
        "CAPTCHA chưa được cấu hình. Vui lòng báo quản trị viên.",
      );
    }
    if (captchaWidgetId === null || !captchaToken) {
      throw userError("Hãy hoàn thành xác minh CAPTCHA trước khi tiếp tục.");
    }
    return captchaToken;
  }

  function resetAuthCaptcha() {
    captchaToken = null;
    if (captchaWidgetId !== null && window.turnstile) {
      window.turnstile.reset(captchaWidgetId);
    }
  }

  async function initializeAuthCaptcha() {
    if (!authCaptchaContainer) return;
    if (!TURNSTILE_SITE_KEY) {
      authCaptchaContainer.dataset.error = "true";
      authCaptchaContainer.textContent =
        "CAPTCHA chưa được cấu hình. Đăng nhập và tạo tài khoản đang bị khóa.";
      return;
    }

    try {
      const turnstile = await loadTurnstileApi();
      captchaWidgetId = turnstile.render(authCaptchaContainer, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: "light",
        callback: (token) => {
          captchaToken = token;
          delete authCaptchaContainer.dataset.error;
          showStatus("Đã xác minh bảo mật. Bạn có thể tiếp tục.", false);
        },
        "expired-callback": () => {
          captchaToken = null;
          showStatus("Xác minh CAPTCHA đã hết hạn. Vui lòng xác minh lại.", true);
        },
        "error-callback": (errorCode) => {
          captchaToken = null;
          console.error("[Cộng đồng] Turnstile verification failed.", {
            code: errorCode,
          });
          showStatus(
            "Không tải được CAPTCHA. Hãy tải lại trang rồi thử lại.",
            true,
          );
        },
      });
    } catch (error) {
      showFailure(
        error,
        "Khởi tạo CAPTCHA",
        "Hãy tải lại trang hoặc thử lại sau.",
      );
    }
  }

  async function invokeCommunity(action, payload) {
    const { data, error } = await supabase.functions.invoke("community-api", {
      body: { action, ...payload },
    });

    if (!error) return data;

    let responseBody = null;
    if (error.context instanceof Response) {
      try {
        responseBody = await error.context.clone().json();
      } catch {
        responseBody = null;
      }
    }

    const messages = {
      moderation_rejected: "Nội dung chưa phù hợp để đăng.",
      moderation_rate_limited:
        "Hàng đợi đang xử lý nhiều nội dung. Bài của bạn vẫn được lưu; hãy thử lại sau một phút.",
      moderation_unavailable:
        "Nội dung đã được lưu riêng tư và đang chờ AI kiểm duyệt. Hãy thử tải lại sau ít phút.",
      database_unavailable: "Chưa thể lưu dữ liệu. Hãy kiểm tra kết nối rồi thử lại.",
      invalid_comment: "Bình luận không được để trống và tối đa 2.000 ký tự.",
      invalid_post: "Hãy nhập tiêu đề hoặc câu chuyện để đăng bài.",
      invalid_literary_work: "Tác phẩm hoặc địa danh không được dài quá 180 ký tự.",
      invalid_queue_item: "Không tìm thấy nội dung cần kiểm duyệt. Hãy tải lại trang.",
      invalid_like_request: "Chưa thể cập nhật lượt thích. Hãy tải lại trang.",
      invalid_location_tags: "Hashtag địa danh chưa hợp lệ (tối đa 8 thẻ).",
      invalid_image_ratio: "Tỉ lệ ảnh đã chọn không hợp lệ.",
      invalid_video_path: "Video chưa hợp lệ. Hãy chọn MP4/WebM dưới 50 MB.",
      invalid_mentions: "Không thể gắn thẻ tài khoản này. Hãy tải lại danh sách thành viên.",
      invalid_notifications: "Danh sách thông báo không hợp lệ.",
      post_pending_ai: "Bài viết đang chờ AI kiểm duyệt; chưa thể thay đổi trạng thái.",
      post_not_found: "Bài viết này không còn tồn tại.",
      invalid_display_name: "Tên hiển thị phải có từ 1 đến 80 ký tự.",
      unauthorized: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
      account_banned: "Tài khoản đang bị cấm và không thể sử dụng cộng đồng.",
      server_not_configured: "Dịch vụ cộng đồng chưa được cấu hình đầy đủ.",
      role_not_configured: "Tài khoản chưa được thiết lập quyền cộng đồng.",
      forbidden: "Tài khoản không có quyền thực hiện thao tác này.",
      user_not_found: "Không tìm thấy tài khoản đã đăng ký.",
      user_email_not_confirmed: "Tài khoản cần xác nhận email trước khi phân quyền.",
      user_already_exists: "Email này đã có tài khoản. Hãy đăng nhập hoặc dùng email khác.",
      weak_password: "Mật khẩu chưa đủ mạnh. Hãy dùng ít nhất 8 ký tự.",
      ban_saved_auth_lock_failed:
        "Đã lưu lệnh cấm nhưng Supabase Auth chưa thể khóa phiên đăng nhập.",
      ban_decision_rejected:
        "Không thể duyệt đề xuất này. Có thể Moderator khác đã xử lý trước.",
      ban_already_pending_or_active:
        "Tài khoản đã có lệnh cấm hoặc đề xuất đang chờ duyệt.",
      pending_proposal_not_found: "Đề xuất không còn chờ xử lý.",
      cannot_approve_own_proposal: "Bạn không thể tự duyệt đề xuất BAN của mình.",
      role_change_rejected: "Không thể thay đổi quyền của tài khoản này.",
      post_moderation_rejected: "Không thể thay đổi trạng thái bài viết.",
    };
    const code = responseBody?.error;
    console.error("[Cộng đồng] Yêu cầu dịch vụ thất bại.", {
      action,
      status: error.context?.status,
      code: code || "unknown",
      message: responseBody?.message || error.message,
    });
    const requestFailed = error.name === "FunctionsFetchError" ||
      /failed to (fetch|send)|networkerror/i.test(error.message);
    const submissionOutcomeUnknown = action === "create-post" &&
      (requestFailed || error.context?.status >= 500);
    if (submissionOutcomeUnknown) {
      throw userError(
        "Kết nối bị gián đoạn nên chưa xác nhận được bài đã gửi hay chưa. Hãy kiểm tra mục Tài khoản trước khi thử lại để tránh đăng trùng.",
        "CommunitySubmissionUnconfirmedError",
      );
    }
    const fallbackMessage = requestFailed
      ? "Không thể kết nối dịch vụ cộng đồng. Hãy kiểm tra internet rồi thử lại."
      : "Dịch vụ cộng đồng chưa thể hoàn tất thao tác. Hãy thử lại sau.";
    throw userError(messages[code] || fallbackMessage);
  }

  function validateImage(file) {
    if (!file) return;
    if (!IMAGE_EXTENSIONS.has(file.type)) {
      throw userError("Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.");
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw userError("Ảnh vượt quá giới hạn 5 MB.");
    }
  }

  function validateVideo(file) {
    if (!file) return;
    if (!VIDEO_EXTENSIONS.has(file.type)) {
      throw userError("Chỉ chấp nhận video MP4 hoặc WebM.");
    }
    if (file.size > MAX_VIDEO_BYTES) {
      throw userError("Video vượt quá giới hạn 50 MB.");
    }
  }

  async function uploadImage(file, userId, folder) {
    if (!file) return null;
    validateImage(file);
    const extension = IMAGE_EXTENSIONS.get(file.type);
    const path = `${userId}/${folder}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });
    if (error) {
      console.error("[Cộng đồng] Tải ảnh lên thất bại.", {
        code: error.name,
        message: error.message,
      });
      throw userError("Chưa thể tải ảnh lên. Hãy kiểm tra định dạng, kích thước và kết nối.");
    }
    return path;
  }

  async function uploadVideo(file, userId, folder) {
    if (!file) return null;
    validateVideo(file);
    const extension = VIDEO_EXTENSIONS.get(file.type);
    const path = `${userId}/${folder}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, {
      cacheControl: "31536000",
      contentType: file.type,
      upsert: false,
    });
    if (error) {
      throw storageError(
        "Tải video lên",
        "Video chưa được tải lên. Hãy kiểm tra dung lượng và thử lại.",
      );
    }
    return path;
  }

  async function removeUploadedImage(path) {
    if (!path) return;
    const { error } = await supabase.storage.from(MEDIA_BUCKET).remove([path]);
    if (error) {
      console.error("Could not remove an unreferenced community image.", {
        path,
        message: error.message,
      });
    }
  }

  async function renderAccountContent(data) {
    accountContent.hidden = !currentUser || currentUserIsBanned;
    accountContentList.replaceChildren();
    const items = [
      ...(data.posts || []).map((post) => ({
        type: "post",
        id: post.id,
        title: post.title,
        content: post.analysis,
        literary_work: post.literary_work,
        image_path: post.image_path,
        created_at: post.created_at,
        status: post.status,
      })),
      ...(data.comments || []).map((comment) => ({
        type: "comment",
        id: comment.id,
        title: comment.posts?.title
          ? `Bình luận trong “${comment.posts.title}”`
          : "Bình luận",
        content: comment.content,
        post_id: comment.post_id,
        created_at: comment.created_at,
        status: comment.status,
      })),
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "Bạn chưa có bài viết hoặc bình luận nào.";
      accountContentList.append(empty);
      return;
    }

    for (const entry of items) {
      const item = document.createElement("article");
      item.className = "account-content-item";
      const heading = document.createElement("h4");
      heading.textContent = entry.title;
      const status = document.createElement("span");
      status.className = `content-status content-status-${entry.status}`;
      status.textContent = entry.status === "pending" ? "Đang chờ AI" : "Đã duyệt";
      const date = document.createElement("p");
      date.className = "muted";
      date.textContent = formatDate(entry.created_at);
      item.append(heading, status, date);
      if (entry.literary_work) {
        const work = document.createElement("p");
        work.className = "post-literary-work";
        work.textContent = entry.literary_work;
        item.append(work);
      }
      if (entry.content) {
        const content = document.createElement("div");
        content.className = "account-content-preview";
        appendFormattedPostText(content, entry.content);
        item.append(content);
      }
      const mediaPaths = normalizeImagePaths(entry.image_paths ?? entry.image_path);
      if (mediaPaths.length) {
        const gallery = document.createElement("div");
        gallery.className = "post-gallery";
        for (const path of mediaPaths) {
          try {
            const image = document.createElement("img");
            image.className = "post-image";
            image.src = await signedImageUrl(supabase, path);
            image.alt = `Ảnh minh họa cho ${entry.title}`;
            image.loading = "lazy";
            gallery.append(image);
          } catch (error) {
            showFailure(error, "Tải ảnh bài viết của bạn", "Nội dung chữ vẫn xem được.");
          }
        }
        item.append(gallery);
      }
      const videoPaths = normalizeImagePaths(entry.video_paths);
      if (videoPaths.length) {
        const gallery = document.createElement("div");
        gallery.className = "post-video-gallery";
        for (const path of videoPaths) {
          try {
            const video = document.createElement("video");
            video.className = "post-video";
            video.src = await signedImageUrl(supabase, path);
            video.controls = true;
            video.preload = "metadata";
            gallery.append(video);
          } catch (error) {
            console.error("[Cộng đồng] Không thể tải video cá nhân.", {
              path,
              message: error?.message,
            });
          }
        }
        if (gallery.childElementCount) item.append(gallery);
      }
      if (entry.status === "approved") {
        const link = document.createElement("a");
          link.href = entry.type === "post"
            ? `community.html?post=${encodeURIComponent(entry.id)}#post-${encodeURIComponent(entry.id)}`
            : `community.html?post=${encodeURIComponent(entry.post_id)}#post-${encodeURIComponent(entry.post_id)}`;
        link.textContent = entry.type === "post" ? "Mở bài viết" : "Mở bài đã bình luận";
        item.append(link);
      }
      if (entry.type === "post") {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "button-secondary post-delete";
        remove.textContent = "Xóa bài của tôi";
        remove.addEventListener("click", () => void deletePost({ id: entry.id, title: entry.title }));
        item.append(remove);
      }
      accountContentList.append(item);
    }
  }

  async function loadMyContent() {
    if (!currentUser || currentUserIsBanned) {
      if (accountContent) accountContent.hidden = true;
      currentAccountContent = { posts: [], comments: [], queue: [] };
      return currentAccountContent;
    }
    const data = await invokeCommunity("get-my-content", {});
    currentAccountContent = data;
    if (hasAccountView()) await renderAccountContent(data);
    return data;
  }

  async function processQueueItem(queueItem) {
    try {
      const result = await invokeCommunity("process-moderation", {
        queue_id: queueItem.id,
      });
      await loadMyContent();
      await loadPosts();
      if (result.status === "approved") {
        showStatus("Nội dung đã được AI duyệt và xuất hiện trên cộng đồng.");
      } else if (result.status === "rejected") {
        showStatus(
          "Nội dung chưa phù hợp nên đã được xóa. Hãy chỉnh sửa lời lẽ theo hướng tôn trọng rồi đăng lại.",
          true,
        );
      }
      return true;
    } catch (error) {
      showFailure(error, "Kiểm duyệt nội dung", "Nội dung vẫn ở chế độ riêng tư; hãy tải lại sau ít phút.");
      return false;
    }
  }

  async function processPendingQueue(queue) {
    for (const item of queue || []) {
      if (item.status === "pending" || item.status === "processing") {
        if (!(await processQueueItem(item))) break;
      }
    }
  }

  async function toggleLike(postId, liked) {
    await invokeCommunity("toggle-like", { post_id: postId, liked });
    return await loadPosts();
  }

  async function deletePost(post) {
    const postTitle = post.title || "không có tiêu đề";
    if (
      !window.confirm(
        `Xóa bài “${postTitle}” của bạn? Thao tác này không thể hoàn tác.`,
      )
    ) return;
    try {
      await invokeCommunity("delete-post", { post_id: post.id });
      showStatus("Đã xóa bài viết của bạn.");
      await Promise.all([loadMyContent(), loadPosts()]);
    } catch (error) {
      showFailure(error, "Xóa bài viết", "Chỉ có thể xóa bài đăng của chính bạn.");
    }
  }

  async function setPostPinned(postId, pinned) {
    try {
      await invokeCommunity("pin-post", { post_id: postId, pinned });
      showStatus(pinned ? "Đã ghim bài viết." : "Đã bỏ ghim bài viết.");
      await loadPosts();
    } catch (error) {
      showFailure(error, "Ghim bài viết", "Chỉ Owner mới có thể ghim bài viết.");
    }
  }

  async function recordPostShare(post, shareButton, feedback) {
    if (!currentUser || currentUserIsBanned) return;
    try {
      const result = await invokeCommunity("record-share", { post_id: post.id });
      if (result?.recorded) {
        const count = Number(shareButton.textContent.match(/\d+$/)?.[0] || 0);
        shareButton.textContent = `Chia sẻ · ${count + 1}`;
      }
      showActionStatus(feedback, "Đã chia sẻ liên kết bài viết.");
    } catch (error) {
      showActionStatus(
        feedback,
        "Liên kết vẫn dùng được nhưng chưa lưu được lượt chia sẻ.",
        true,
      );
      showFailure(error, "Lưu lượt chia sẻ", "Liên kết vẫn đã được chia sẻ.");
    }
  }

  async function copyPostShareLink(post, shareButton, input, feedback) {
    input.value = createPostShareUrl(post);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(input.value);
      } else {
        input.focus();
        input.select();
        if (typeof document.execCommand !== "function" || !document.execCommand("copy")) {
          showActionStatus(
            feedback,
            "Liên kết đã sẵn sàng. Hãy chọn ô liên kết rồi nhấn Ctrl+C để sao chép.",
          );
          return;
        }
      }
    } catch {
      input.focus();
      input.select();
      showActionStatus(
        feedback,
        "Không thể tự sao chép. Liên kết đã được chọn; hãy nhấn Ctrl+C hoặc dùng menu Sao chép.",
        true,
      );
      return;
    }

    showActionStatus(feedback, "Đã sao chép liên kết bài viết.");
    await recordPostShare(post, shareButton, feedback);
  }

  async function sharePost(post, shareButton, input, feedback) {
    const url = createPostShareUrl(post);
    try {
      await navigator.share({ title: post.title || "Câu chuyện từ cộng đồng", url });
    } catch (error) {
      if (error?.name === "AbortError") {
        showActionStatus(feedback, "");
        return;
      }
      input.focus();
      input.select();
      showActionStatus(
        feedback,
        "Chia sẻ qua ứng dụng không thành công. Liên kết đã được chọn để sao chép.",
        true,
      );
      return;
    }

    showActionStatus(feedback, "Đã chia sẻ liên kết bài viết.");
    await recordPostShare(post, shareButton, feedback);
  }

  function renderSelectedMentions() {
    selectedMentions.replaceChildren();
    for (const user of selectedMentionUsers.values()) {
      const chip = document.createElement("span");
      chip.className = "mention-chip";
      const name = document.createElement("span");
      name.textContent = `@${user.display_name}`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Bỏ gắn thẻ ${user.display_name}`);
      remove.addEventListener("click", () => {
        selectedMentionUsers.delete(user.id);
        renderSelectedMentions();
      });
      chip.append(name, remove);
      selectedMentions.append(chip);
    }
  }

  async function searchMentionUsers(query) {
    const revision = ++mentionSearchRevision;
    mentionResults.replaceChildren();
    mentionResults.hidden = true;
    if (query.trim().length < 2) {
      return;
    }
    try {
      const result = await invokeCommunity("search-users", { query });
      if (revision !== mentionSearchRevision) return;
      mentionResults.replaceChildren();
      for (const user of result.users || []) {
        if (selectedMentionUsers.has(user.id)) continue;
        const option = document.createElement("button");
        option.type = "button";
        option.setAttribute("role", "option");
        option.textContent = user.display_name;
        option.addEventListener("click", () => {
          if (selectedMentionUsers.size >= 10) {
            showStatus("Mỗi bài viết có thể gắn thẻ tối đa 10 tài khoản.", true);
            return;
          }
          selectedMentionUsers.set(user.id, user);
          mentionSearchInput.value = "";
          mentionResults.hidden = true;
          renderSelectedMentions();
        });
        mentionResults.append(option);
      }
      mentionResults.hidden = mentionResults.childElementCount === 0;
    } catch (error) {
      if (revision !== mentionSearchRevision) return;
      mentionResults.hidden = true;
      showFailure(error, "Tìm thành viên", "Hãy thử lại sau ít phút.");
    }
  }

  async function loadNotifications() {
    if (!currentUser || currentUserIsBanned) {
      accountNotifications.hidden = true;
      return;
    }
    const { notifications } = await invokeCommunity("get-notifications", {});
    notificationList.replaceChildren();
    accountNotifications.hidden = false;
    if (!notifications?.length) {
      notificationList.textContent = "Bạn chưa có thông báo mới.";
      return;
    }
    const unreadIds = notifications.filter((item) => !item.read_at).map((item) => item.id);
    for (const notification of notifications) {
      const item = document.createElement("a");
      item.className = `notification-item${notification.read_at ? "" : " notification-unread"}`;
      item.href = `community.html?post=${encodeURIComponent(notification.post_id)}#post-${encodeURIComponent(notification.post_id)}`;
      item.textContent =
        `${notification.actor_name} đã gắn thẻ bạn trong “${notification.post_title}” · ` +
        formatDate(notification.created_at);
      notificationList.append(item);
    }
    if (unreadIds.length) {
      await invokeCommunity("mark-notifications-read", { notification_ids: unreadIds });
    }
  }

  async function loadProfile() {
    if (!currentUser) {
      currentProfile = null;
      avatarPreview.hidden = true;
      return;
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("display_name, avatar_path")
      .eq("id", currentUser.id)
      .maybeSingle();
    if (error) throw error;

    currentProfile = data;
    profileNameInput.value = data?.display_name || "";
    avatarPreview.hidden = !data?.avatar_path;
    if (data?.avatar_path) {
    avatarPreview.src = await signedImageUrl(supabase, data.avatar_path);
    } else {
      avatarPreview.removeAttribute("src");
    }
  }

  async function loadPosts() {
    if (!postsList) return { postsLoaded: false, commentsError: null };
    const searchParams = new URLSearchParams(location.search);
    const profileId = searchParams.get("profile");
    const sharedPostId = searchParams.get("post");
    const isProfilePage = Boolean(profileId);
    let viewedProfileAvatarPath = null;
    let sharedPostLoadError = null;
    let sharedPostMissing = false;
    publicProfileView.hidden = !isProfilePage;
    if (placeDiscoverySection) placeDiscoverySection.hidden = isProfilePage;
    publicProfileAvatar.hidden = true;
    postPanel.hidden = isProfilePage || !currentUser || !currentRole || currentUserIsBanned;
    openPostButton.hidden = isProfilePage || !currentUser || !currentRole || currentUserIsBanned;
    postPanel.hidden = postPanel.hidden || !composerOpen;
    const postsTitle = document.getElementById("posts-title");
    postsTitle.textContent = isProfilePage ? "Bài viết đã duyệt" : "Bài đăng cộng đồng";
    if (isProfilePage) {
      document.getElementById("community-feed-title").textContent = "Trang cá nhân";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId)) {
        publicProfileName.textContent = "Không tìm thấy hồ sơ.";
        postsList.replaceChildren();
        return { postsLoaded: false, commentsError: null };
      }
      const loadProfile = (includeCosmetics) =>
        supabase
          .from("profiles")
          .select(
            includeCosmetics
              ? `id, ${PROFILE_COSMETIC_FIELDS}`
              : `id, ${PROFILE_FIELDS}`,
          )
          .eq("id", profileId)
          .maybeSingle();
      let { data: profile, error: profileError } = await loadProfile(true);
      if (isMissingProfileCosmeticColumn(profileError)) {
        ({ data: profile, error: profileError } = await loadProfile(false));
      }
      if (profileError || !profile) {
        if (profileError) showFailure(profileError, "Tải hồ sơ", "Hãy tải lại trang sau ít phút.");
        publicProfileName.textContent = "Không tìm thấy hồ sơ.";
        postsList.replaceChildren();
        return { postsLoaded: false, commentsError: null };
      }
      publicProfileName.textContent = profile.display_name || "Thành viên";
      publicProfileAvatar.hidden = false;
      if (!profile.avatar_path) publicProfileAvatar.removeAttribute("src");
      if (
        ["skin-sage", "skin-river", "skin-sunset", "skin-lotus", "skin-gold"].includes(
          profile.equipped_skin_id,
        )
      ) {
        publicProfileAvatar.dataset.skin = profile.equipped_skin_id;
      } else {
        delete publicProfileAvatar.dataset.skin;
      }
      if (CHARACTER_GLYPHS[profile.equipped_character_id]) {
        publicProfileAvatar.dataset.character = profile.equipped_character_id;
      } else {
        delete publicProfileAvatar.dataset.character;
      }
      viewedProfileAvatarPath = profile.avatar_path;
    } else {
      document.getElementById("community-feed-title").textContent = "Bảng tin cộng đồng";
    }

    const tagFilter = searchParams.get("tag");
    activeTagFilter.hidden = !tagFilter || isProfilePage;
    activeTagFilter.replaceChildren();
    if (tagFilter && !isProfilePage) {
      activeTagFilter.textContent = `Bài viết có hashtag ${tagFilter} · `;
      const clearTagFilter = document.createElement("a");
      clearTagFilter.href = "?#community-feed";
      clearTagFilter.textContent = "Xóa bộ lọc";
      activeTagFilter.append(clearTagFilter);
    }
    const loadPosts = (includeCosmetics) => {
      let query = supabase
        .from("posts")
        .select(
          `id, author_id, title, literary_work, analysis, image_path, image_paths, video_paths, location_tags, image_ratio, is_pinned, created_at, profiles(${includeCosmetics ? PROFILE_COSMETIC_FIELDS : PROFILE_FIELDS})`,
        )
        .eq("status", "approved")
        .order("is_pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(50);
      if (isProfilePage) query = query.eq("author_id", profileId);
      if (tagFilter && !isProfilePage) {
        query = query.contains("location_tags", [tagFilter]);
      }
      return query;
    };
    let { data: posts, error: postsError } = await loadPosts(true);
    let includeCosmetics = true;
    if (isMissingProfileCosmeticColumn(postsError)) {
      includeCosmetics = false;
      ({ data: posts, error: postsError } = await loadPosts(false));
    }

    if (postsError) {
      showFailure(postsError, "Tải bài đăng", "Hãy kiểm tra kết nối rồi thử tải lại.");
      return { postsLoaded: false, commentsError: null };
    }
    if (
      !isProfilePage &&
      sharedPostId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sharedPostId) &&
      !posts.some((post) => post.id === sharedPostId)
    ) {
      const loadSharedPost = (withCosmetics) =>
        supabase
          .from("posts")
          .select(
            `id, author_id, title, literary_work, analysis, image_path, image_paths, video_paths, location_tags, image_ratio, is_pinned, created_at, profiles(${withCosmetics ? PROFILE_COSMETIC_FIELDS : PROFILE_FIELDS})`,
          )
          .eq("id", sharedPostId)
          .eq("status", "approved")
          .maybeSingle();
      let { data: sharedPost, error } = await loadSharedPost(includeCosmetics);
      if (isMissingProfileCosmeticColumn(error) && includeCosmetics) {
        ({ data: sharedPost, error } = await loadSharedPost(false));
      }
      if (error) {
        sharedPostLoadError = error;
      } else if (sharedPost) {
        posts.push(sharedPost);
      } else {
        sharedPostMissing = true;
      }
    }
    populatePostAuthorFilter(posts);

    let comments = [];
    let commentsError = null;
    if (posts.length) {
      const loadComments = (withCosmetics) =>
        supabase
          .from("post_comments")
          .select(
            `id, post_id, author_id, content, created_at, profiles(${withCosmetics ? PROFILE_COSMETIC_FIELDS : PROFILE_FIELDS})`,
          )
          .in("post_id", posts.map((post) => post.id))
          .order("created_at", { ascending: true });
      let { data, error } = await loadComments(includeCosmetics);
      if (isMissingProfileCosmeticColumn(error) && includeCosmetics) {
        ({ data, error } = await loadComments(false));
      }

      commentsError = error;
      comments = data || [];
    }

    const imagePaths = [
      viewedProfileAvatarPath,
      ...posts.flatMap((post) => normalizeImagePaths(post.image_paths ?? post.image_path)),
      ...posts.flatMap((post) => normalizeImagePaths(post.video_paths)),
      ...posts.map((post) => post.profiles?.avatar_path),
      ...comments.map((comment) => comment.profiles?.avatar_path),
    ].filter(Boolean);
    const imageUrls = new Map();
    let imageLoadError = null;
    await Promise.all([...new Set(imagePaths)].map(async (path) => {
      try {
        imageUrls.set(path, await signedImageUrl(supabase, path));
      } catch (error) {
        if (!imageLoadError) imageLoadError = error;
      }
    }));
    if (viewedProfileAvatarPath && imageUrls.has(viewedProfileAvatarPath)) {
      publicProfileAvatar.src = imageUrls.get(viewedProfileAvatarPath);
      publicProfileAvatar.hidden = false;
    }

    const likeData = new Map();
    let likesError = null;
    const postMetadata = new Map();
    if (posts.length) {
      const postIds = posts.map((post) => post.id);
      const [{ data: likes, error: rpcLikesError }, { data: metadata, error: metadataError }] =
        await Promise.all([
          supabase.rpc("get_community_post_likes", { p_post_ids: postIds }),
          supabase.rpc("get_community_post_metadata", { p_post_ids: postIds }),
        ]);
      if (rpcLikesError || metadataError) {
        likesError = rpcLikesError || metadataError;
        console.error("[Cộng đồng] Không thể tải lượt thích.", {
          code: likesError.code,
          message: likesError.message,
        });
      } else {
        for (const item of likes || []) likeData.set(item.post_id, item);
        for (const item of metadata || []) postMetadata.set(item.post_id, item);
      }
    }
    recommendationPosts = posts;
    recommendationMetadata = postMetadata;
    if (!isProfilePage) {
      renderPlaceRecommendations(
        recommendationPosts,
        recommendationMetadata,
        placeSearchInput?.value || "",
      );
    }

    const pendingComments = currentUser && !isProfilePage
      ? (currentAccountContent?.comments || []).filter(
        (comment) => comment.status === "pending",
      )
      : [];
    const commentsByPostId = new Map();
    for (const comment of comments) {
      const postComments = commentsByPostId.get(comment.post_id) || [];
      postComments.push({
        ...comment,
        profiles: comment.profiles
          ? {
            ...comment.profiles,
            avatar_url: imageUrls.get(comment.profiles.avatar_path) || "",
          }
          : null,
      });
      commentsByPostId.set(comment.post_id, postComments);
    }
    const pendingCommentsByPostId = new Map();
    for (const comment of pendingComments) {
      const postComments = pendingCommentsByPostId.get(comment.post_id) || [];
      postComments.push(comment);
      pendingCommentsByPostId.set(comment.post_id, postComments);
    }
    renderPosts(
      posts.map((post) => {
        const mediaPaths = normalizeImagePaths(post.image_paths ?? post.image_path);
        const videoPaths = normalizeImagePaths(post.video_paths);
        return {
          ...post,
          image_paths: mediaPaths,
          video_paths: videoPaths,
          location_tags: post.location_tags || [],
          image_urls: new Map(mediaPaths.map((path) => [path, imageUrls.get(path) || ""])),
          video_urls: new Map(videoPaths.map((path) => [path, imageUrls.get(path) || ""])),
          image_url: imageUrls.get(mediaPaths[0]) || "",
          profiles: post.profiles
            ? {
              ...post.profiles,
              avatar_url: imageUrls.get(post.profiles.avatar_path) || "",
            }
            : null,
          post_comments: commentsByPostId.get(post.id) || [],
          pending_comments: pendingCommentsByPostId.get(post.id) || [],
        };
      }),
      currentUser,
      currentRole,
      currentUserIsBanned,
      Boolean(currentRole) && !currentUserIsBanned,
      Boolean(commentsError),
      likeData,
      postMetadata,
      {
        toggleLike,
        copyPostShareLink,
        sharePost,
        deletePost,
        setPostPinned,
        submitComment,
      },
    );
    if (sharedPostId) {
      requestAnimationFrame(() => {
        document.getElementById(`post-${sharedPostId}`)?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
    if (commentsError) {
      showFailure(commentsError, "Tải bình luận", "Bài viết vẫn xem được; hãy thử tải lại.");
    } else if (likesError) {
      showFailure(likesError, "Tải lượt thích", "Bài viết vẫn xem được; hãy thử tải lại.");
    } else if (imageLoadError) {
      showFailure(imageLoadError, "Tải ảnh cộng đồng", "Phần chữ vẫn xem được; hãy tải lại sau.");
    } else if (sharedPostLoadError) {
      showFailure(sharedPostLoadError, "Tải bài viết được chia sẻ", "Hãy mở lại liên kết sau ít phút.");
    } else if (sharedPostMissing) {
      showStatus("Bài viết không còn tồn tại hoặc chưa được duyệt.", true);
    } else {
      showStatus(
        posts.length ? `Đang hiển thị ${posts.length} bài đăng gần nhất.` : "",
      );
    }
    return { postsLoaded: true, commentsError };
  }

  async function loadModerationData() {
    if (!moderationPanel) return;
    if (currentRole !== "moderator" && currentRole !== "owner") return;
    const data = await invokeCommunity("get-moderation-data", {});
    moderationPosts.replaceChildren();
    banProposals.replaceChildren();

    for (const post of data.posts) {
      const item = document.createElement("article");
      item.className = "moderation-item";
      const title = document.createElement("h4");
      title.textContent = post.title || "Bài viết không có tiêu đề";
      const author = document.createElement("p");
      author.textContent =
        `Tác giả: ${post.profiles?.display_name || "Thành viên"} · ` +
        `trạng thái: ${post.status}`;
      const preview = document.createElement("p");
      appendSafeUserText(preview, post.analysis.slice(0, 360));
      const actions = document.createElement("div");
      actions.className = "moderation-actions";
      const reason = document.createElement("input");
      reason.maxLength = 1000;
      reason.setAttribute("aria-label", "Lý do kiểm duyệt bài viết");
      reason.placeholder = "Lý do (không bắt buộc)";
      const status = post.status === "approved" ? "rejected" : "approved";
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = status === "rejected" ? "Ẩn bài" : "Khôi phục bài";
      button.dataset.danger = String(status === "rejected");
      button.addEventListener("click", async () => {
        if (
          status === "rejected" &&
          !window.confirm(`Xác nhận ẩn bài “${post.title || "không có tiêu đề"}”?`)
        ) return;
        try {
          await invokeCommunity("moderate-post", {
            post_id: post.id,
            status,
            reason: reason.value.trim(),
          });
          showStatus(status === "rejected" ? "Đã ẩn bài viết." : "Đã khôi phục bài viết.");
          await loadPosts();
          if (moderationPanel) await loadModerationData();
        } catch (error) {
          showFailure(error, "Kiểm duyệt bài viết", "Hãy tải lại danh sách rồi thử lại.");
        }
      });
      actions.append(reason, button);
      item.append(title, author, preview, actions);
      moderationPosts.append(item);
    }
    if (!data.proposals.length) {
      banProposals.textContent = "Không có đề xuất BAN đang chờ.";
    }
    for (const proposal of data.proposals) {
      const item = document.createElement("article");
      item.className = "moderation-item";
      const title = document.createElement("h4");
      title.textContent = `Đề xuất BAN · tài khoản …${proposal.target_user_id.slice(-8)}`;
      const details = document.createElement("p");
      details.textContent =
        `${proposal.reason} · ` +
        (proposal.duration_hours === null
          ? "vĩnh viễn"
          : `${proposal.duration_hours} giờ`) +
        ` · đề xuất bởi …${proposal.requested_by.slice(-8)}`;
      const actions = document.createElement("div");
      actions.className = "moderation-actions";
      const decisionReason = document.createElement("input");
      decisionReason.maxLength = 1000;
      decisionReason.setAttribute("aria-label", "Lý do quyết định BAN");
      decisionReason.placeholder = "Ghi chú (không bắt buộc)";
      for (const approve of [true, false]) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = approve ? "Duyệt BAN" : "Từ chối";
        button.dataset.danger = String(approve);
        button.addEventListener("click", async () => {
          if (
            approve &&
            !window.confirm(
              `Xác nhận duyệt lệnh BAN tài khoản …${proposal.target_user_id.slice(-8)}?`,
            )
          ) return;
          try {
            await invokeCommunity("resolve-ban", {
              proposal_id: proposal.id,
              approve,
              decision_reason: decisionReason.value.trim(),
            });
            showStatus(approve ? "Đã duyệt lệnh BAN." : "Đã từ chối đề xuất.");
            await loadModerationData();
          } catch (error) {
            showFailure(error, "Xử lý đề xuất BAN", "Hãy tải lại danh sách rồi thử lại.");
          }
        });
        actions.append(button);
      }
      item.append(title, details, decisionReason, actions);
      banProposals.append(item);
    }

    if (currentRole !== "owner") return;

    moderatorList.replaceChildren();
    if (!data.moderators.length) {
      moderatorList.textContent = "Chưa có Moderator nào.";
    }
    for (const moderator of data.moderators) {
      const item = document.createElement("article");
      item.className = "moderation-item";
      item.textContent = moderator.email || "Tài khoản Moderator";
      moderatorList.append(item);
    }

    announcementList.replaceChildren();
    if (!data.announcements.length) {
      announcementList.textContent = "Chưa có thông báo.";
    }
    for (const announcement of data.announcements) {
      const item = document.createElement("article");
      item.className = "moderation-item";
      const title = document.createElement("h4");
      title.textContent = announcement.title;
      const body = document.createElement("p");
      body.textContent = announcement.body;
      const status = document.createElement("p");
      status.textContent = announcement.is_active ? "Đang hiển thị" : "Đã lưu trữ";
      item.append(title, body, status);
      if (announcement.is_active) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Gỡ thông báo";
        button.dataset.danger = "true";
        button.addEventListener("click", async () => {
          if (!window.confirm(`Xác nhận gỡ thông báo “${announcement.title}” khỏi trang chủ?`)) {
            return;
          }
          try {
            await invokeCommunity("archive-announcement", {
              announcement_id: announcement.id,
            });
            showStatus("Đã gỡ thông báo khỏi trang chủ.");
            await loadModerationData();
          } catch (error) {
            showFailure(error, "Gỡ thông báo", "Hãy thử lại sau ít phút.");
          }
        });
        item.append(button);
      }
      announcementList.append(item);
    }
  }

  async function searchModerationUsers(query) {
    const revision = ++moderationSearchRevision;
    moderationUserResults.replaceChildren();
    const normalizedQuery = query.trim();
    if (
      normalizedQuery.length < 2 ||
      (currentRole !== "moderator" && currentRole !== "owner") ||
      currentUserIsBanned
    ) return;

    try {
      const result = await invokeCommunity("search-users", { query: normalizedQuery });
      if (revision !== moderationSearchRevision) return;
      const users = result.users || [];
      if (!users.length) {
        moderationUserResults.textContent = "Không tìm thấy tài khoản phù hợp.";
        return;
      }
      for (const user of users) {
        const item = document.createElement("article");
        item.className = "moderation-item";
        const title = document.createElement("h4");
        title.textContent = user.display_name || "Thành viên";
        const accountId = document.createElement("p");
        accountId.className = "muted";
        accountId.textContent = `Mã tài khoản kết thúc bằng …${user.id.slice(-8)}`;
        item.append(title, accountId);
        addBanRequestForm(
          item,
          user.id,
          `${user.display_name || "thành viên"} (…${user.id.slice(-8)})`,
          requestBan,
        );
        moderationUserResults.append(item);
      }
    } catch (error) {
      showFailure(error, "Tìm tài khoản kiểm duyệt", "Hãy kiểm tra tên và thử lại.");
    }
  }

  async function requestBan(payload) {
    try {
      const result = await invokeCommunity("request-ban", payload);
      showStatus(
        result.status === "pending"
          ? "Đã gửi đề xuất BAN, cần Moderator khác xác nhận."
          : "Đã cấm tài khoản.",
      );
      if (hasAccountView()) await loadModerationData();
    } catch (error) {
      showFailure(error, "Cấm tài khoản", "Hãy kiểm tra lý do và thử lại.");
    }
  }

  function updateAccount(session) {
    currentUser = session?.user || null;
    const signedIn = Boolean(currentUser);
    if (authPanel) authPanel.hidden = signedIn;
    if (accountPanel) accountPanel.hidden = !signedIn;
    if (accountContent) accountContent.hidden = !signedIn || currentUserIsBanned;
    if (accountNotifications) {
      accountNotifications.hidden = !signedIn || !currentRole || currentUserIsBanned;
    }
    if (openPostButton) {
      openPostButton.hidden = !signedIn || !currentRole || currentUserIsBanned;
    }
    if (postPanel) {
      postPanel.hidden = !signedIn || !currentRole || currentUserIsBanned || !composerOpen;
    }
    if (profileForm) profileForm.hidden = !signedIn || !currentRole || currentUserIsBanned;
    if (moderationPanel) {
      moderationPanel.hidden =
        !signedIn ||
        currentUserIsBanned ||
        (currentRole !== "moderator" && currentRole !== "owner");
    }
    if (adminTools) {
      adminTools.hidden =
        !signedIn ||
        currentUserIsBanned ||
        (currentRole !== "moderator" && currentRole !== "owner");
      if (adminTools.hidden) adminTools.open = false;
    }
    if (ownerPanel) {
      ownerPanel.hidden = !signedIn || currentUserIsBanned || currentRole !== "owner";
    }
    const banNotice = document.getElementById("account-ban-notice");
    if (avatarPreview) avatarPreview.hidden = true;
    if (banNotice) {
      banNotice.hidden = !currentUserIsBanned;
      banNotice.textContent = currentUserIsBanned
        ? "Tài khoản đang bị cấm; các chức năng cộng đồng đã bị khóa."
        : "";
    }
    const roleDetails = {
      users: {
        label: "Thành viên",
        permissions: "Có thể đăng bài và bình luận sau khi đăng nhập.",
      },
      moderator: {
        label: "Moderator",
        permissions:
          "Có thể kiểm duyệt bài viết và đề xuất BAN; cần Moderator khác duyệt lệnh BAN.",
      },
      owner: {
        label: "Owner",
        permissions:
          "Có thể quản lý Moderator, kiểm duyệt, BAN trực tiếp và đăng thông báo.",
      },
    }[currentRole];
    if (accountRole) accountRole.hidden = !signedIn || !roleDetails;
    if (accountPermissions) accountPermissions.hidden = !signedIn || !roleDetails;
    if (roleDetails) {
      if (accountRole) {
        accountRole.textContent = roleDetails.label;
        accountRole.dataset.role = currentRole;
      }
      if (accountPermissions) {
        accountPermissions.textContent = currentUserIsBanned
          ? "Tài khoản đang bị cấm; quyền cộng đồng tạm khóa."
          : roleDetails.permissions;
      }
    }
    const accountEmail = document.getElementById("account-email");
    if (signedIn && accountEmail) {
      accountEmail.textContent = currentUser.email || "";
    }
  }

  async function handleSession(session) {
    const revision = ++authRevision;
    currentAccountContent = null;
    currentRole = null;
    currentUserIsBanned = false;
    updateAccount(session);
    if (!session) {
      currentProfile = null;
      currentAccountContent = null;
      await loadPosts();
      return;
    }

    let access;
    try {
      access = await invokeCommunity("get-access", {});
    } catch (error) {
      if (revision !== authRevision) return;
      currentRole = null;
      currentUserIsBanned = false;
      updateAccount(session);
      await loadPosts();
      showFailure(error, "Xác thực quyền tài khoản", "Hãy tải lại trang hoặc đăng nhập lại.");
      return;
    }

    if (revision !== authRevision) return;
    currentRole = access.role;
    currentUserIsBanned = access.banned;
    updateAccount(session);
    let accessStatus = "";
    let profileError = null;
    let accountContentError = null;
    let notificationError = null;
    let accountContentData = null;
    if (currentUserIsBanned) {
      accessStatus = access.ban_expires_at
        ? `Tài khoản đang bị cấm đến ${formatDate(access.ban_expires_at)}.`
        : "Tài khoản đang bị cấm vĩnh viễn.";
    } else {
      if (hasAccountView()) {
        try {
          await loadProfile();
        } catch (error) {
          profileError = error;
        }
      }
      try {
        accountContentData = await loadMyContent();
      } catch (error) {
        accountContentError = error;
      }
      if (hasAccountView()) {
        try {
          await loadNotifications();
        } catch (error) {
          notificationError = error;
        }
      }
    }

    await loadPosts();
    if (accessStatus) showStatus(accessStatus, true);
    else if (profileError) showFailure(profileError, "Tải hồ sơ", "Hãy thử tải lại trang.");
    else if (accountContentError) {
      showFailure(accountContentError, "Tải nội dung cá nhân", "Hãy đăng nhập lại rồi thử tải lại.");
    } else if (notificationError) {
      showFailure(notificationError, "Tải thông báo", "Hãy tải lại trang sau ít phút.");
    }
    if (accountContentData?.queue?.length) {
      void processPendingQueue(accountContentData.queue);
    }
    if (
      hasAccountView() &&
      moderationPanel &&
      !currentUserIsBanned &&
      (currentRole === "moderator" || currentRole === "owner")
    ) {
      try {
        await loadModerationData();
      } catch (error) {
        showFailure(error, "Tải công cụ kiểm duyệt", "Hãy thử tải lại trang.");
      }
    }
  }

  async function signIn(event) {
    event.preventDefault();
    if (!authForm.reportValidity()) return;

    let captchaToken;
    try {
      captchaToken = getAuthCaptchaToken();
    } catch (error) {
      showFailure(error, "Xác minh CAPTCHA", "Hãy hoàn thành xác minh rồi thử lại.");
      return;
    }

    setBusy(signInButton, true, "Đang đăng nhập...");
    try {
      const formData = new FormData(authForm);
      const { error } = await supabase.auth.signInWithPassword({
        email: formData.get("email").trim(),
        password: formData.get("password"),
        options: { captchaToken },
      });
      if (error) throw error;
      authForm.reset();
      const returnPath = getSafeReturnPath();
      if (returnPath) {
        location.assign(returnPath);
        return;
      }
      showStatus("Đăng nhập thành công.");
    } catch (error) {
      showFailure(error, "Đăng nhập", "Hãy kiểm tra thông tin và thử lại.");
    } finally {
      resetAuthCaptcha();
      setBusy(signInButton, false);
    }
  }

  async function signUp() {
    if (!authForm.reportValidity()) return;

    let captchaToken;
    try {
      captchaToken = getAuthCaptchaToken();
    } catch (error) {
      showFailure(error, "Xác minh CAPTCHA", "Hãy hoàn thành xác minh rồi thử lại.");
      return;
    }

    setBusy(signUpButton, true, "Đang tạo tài khoản...");
    try {
      const formData = new FormData(authForm);
      if (formData.get("password").length < 8) {
        throw userError("Mật khẩu phải có ít nhất 8 ký tự.");
      }
      const { data, error } = await supabase.auth.signUp({
        email: formData.get("email").trim(),
        password: formData.get("password"),
        options: { captchaToken },
      });
      if (error) throw error;
      authForm.reset();
      if (data.session) {
        const returnPath = getSafeReturnPath();
        if (returnPath) {
          location.assign(returnPath);
          return;
        }
      }
      showStatus(
        data.session
          ? "Tạo tài khoản thành công."
          : "Đã tạo tài khoản. Hãy xác nhận email để đăng nhập.",
      );
    } catch (error) {
      showFailure(error, "Tạo tài khoản", "Hãy kiểm tra email và thử lại.");
    } finally {
      resetAuthCaptcha();
      setBusy(signUpButton, false);
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    setBusy(saveProfileButton, true, "Đang kiểm duyệt...");
    let uploadedPath = null;
    try {
      const displayName = profileNameInput.value.trim();
      if (!displayName || displayName.length > 80) {
        throw userError("Tên hiển thị phải có từ 1 đến 80 ký tự.");
      }

      const file = avatarFileInput.files[0];
      uploadedPath = await uploadImage(file, currentUser.id, "avatars");
      const avatarPath = uploadedPath || currentProfile?.avatar_path || null;
      const previousAvatarPath = currentProfile?.avatar_path;
      const replacedAvatarPath = uploadedPath;
      await invokeCommunity("update-profile", {
        display_name: displayName,
        avatar_path: avatarPath,
      });

      uploadedPath = null;
      currentProfile = { display_name: displayName, avatar_path: avatarPath };
      avatarFileInput.value = "";
      avatarPreview.hidden = !avatarPath;
      if (avatarPath) avatarPreview.src = await signedImageUrl(supabase, avatarPath);
      if (replacedAvatarPath && previousAvatarPath) {
        await removeUploadedImage(previousAvatarPath);
      }
      showStatus("Đã lưu hồ sơ sau khi kiểm duyệt.");
      await loadPosts();
    } catch (error) {
      await removeUploadedImage(uploadedPath);
      showFailure(error, "Lưu hồ sơ", "Hãy kiểm tra dữ liệu, ảnh đại diện và thử lại.");
    } finally {
      setBusy(saveProfileButton, false);
    }
  }

  async function publishPost(event) {
    event.preventDefault();
    if (publishButton.disabled) return;

    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();
    if (sessionError || !sessionData?.session?.access_token) {
      showPostSubmitStatus("Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.", true);
      location.assign(getAccountHref());
      return;
    }

    setBusy(publishButton, true, "Đang gửi câu chuyện...");
    showPostSubmitStatus("Đang gửi câu chuyện...");
    let uploadedPaths = [];
    let uploadedVideoPaths = [];
    let postCreated = false;
    try {
      const formData = new FormData(postForm);
      const title = formData.get("title").trim();
      const literaryWork = formData.get("literary_work").trim();
      const analysis = formData.get("analysis").trim();
      const locationTags = formData.get("location_tags")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean)
        .map((tag) => `#${tag.replace(/^#+/, "").replace(/\s+/g, "")}`);
      const uniqueLocationTags = [...new Set(locationTags)];
      const imageRatio = formData.get("image_ratio");
      const files = Array.from(formData.getAll("image")).filter(
        (file) => file instanceof File && file.size > 0,
      );
      const videoFiles = Array.from(formData.getAll("video")).filter(
        (file) => file instanceof File && file.size > 0,
      );
      if (!title && !analysis) {
        throw userError("Hãy nhập tiêu đề hoặc câu chuyện để đăng bài.");
      }
      if ([title, literaryWork, analysis, ...uniqueLocationTags].some(containsProfanity)) {
        throw userError(
          "Thông tin bài đăng có từ ngữ không phù hợp. Hãy chỉnh sửa trước khi gửi.",
        );
      }
      if (literaryWork.length > 180) {
        throw userError("Tác phẩm hoặc địa danh không được dài quá 180 ký tự.");
      }
      if (files.length > MAX_POST_IMAGES) {
        throw userError(`Bạn có thể đăng tối đa ${MAX_POST_IMAGES} ảnh trong một bài.`);
      }
      if (videoFiles.length > MAX_POST_VIDEOS) {
        throw userError(`Bạn có thể đăng tối đa ${MAX_POST_VIDEOS} video trong một bài.`);
      }
      if (
        uniqueLocationTags.length > 8 ||
        uniqueLocationTags.some((tag) => tag.length < 2 || tag.length > 41)
      ) {
        throw userError("Bạn có thể thêm tối đa 8 hashtag địa danh, mỗi thẻ tối đa 40 ký tự.");
      }

      for (const file of files) {
        const path = await uploadImage(file, currentUser.id, "posts");
        if (path) uploadedPaths.push(path);
      }
      for (const file of videoFiles) {
        const path = await uploadVideo(file, currentUser.id, "posts");
        if (path) uploadedVideoPaths.push(path);
      }
      await invokeCommunity("create-post", {
        title,
        literary_work: literaryWork,
        analysis,
        image_path: uploadedPaths[0] || null,
        image_paths: uploadedPaths,
        video_paths: uploadedVideoPaths,
        location_tags: uniqueLocationTags,
        image_ratio: imageRatio,
        mention_user_ids: [...selectedMentionUsers.keys()],
      });

      postCreated = true;
      uploadedPaths = [];
      uploadedVideoPaths = [];
      postForm.reset();
      selectedMentionUsers.clear();
      renderSelectedMentions();
      mentionResults.hidden = true;
      renderPostImagePreview();
      renderPostVideoPreview();
      showPostSubmitStatus("Đã nhận câu chuyện. Chỉ bạn thấy bài trong lúc chờ kiểm tra.");
      void (async () => {
        try {
          const accountData = await loadMyContent();
          if (hasAccountView()) await loadNotifications();
          await loadPosts();
          void processPendingQueue(accountData.queue);
        } catch (error) {
          console.error("[Cộng đồng] Cập nhật sau khi gửi bài thất bại.", {
            code: error?.code || error?.name || "unknown",
            message: error?.message || String(error),
          });
          showPostSubmitStatus(
            "Câu chuyện đã được gửi, nhưng chưa tải được trạng thái mới. Hãy tải lại trang hoặc kiểm tra mục Tài khoản; không gửi lại.",
            true,
          );
        }
      })();
    } catch (error) {
      if (postCreated) {
        console.error("[Cộng đồng] Cập nhật sau khi gửi bài thất bại.", {
          code: error?.code || error?.name || "unknown",
          message: error?.message || String(error),
        });
        showPostSubmitStatus(
          "Câu chuyện đã được gửi, nhưng chưa tải được trạng thái mới. Hãy tải lại trang hoặc kiểm tra mục Tài khoản; không gửi lại.",
          true,
        );
      } else if (error?.name === "CommunitySubmissionUnconfirmedError") {
        uploadedPaths = [];
        uploadedVideoPaths = [];
        showFailure(error, "Xác nhận gửi bài", "Hãy kiểm tra mục Tài khoản trước khi thử lại.");
        showPostSubmitStatus(statusMessage.textContent, true);
      } else {
        await Promise.all(
          [...uploadedPaths, ...uploadedVideoPaths].map((path) => removeUploadedImage(path)),
        );
        showFailure(error, "Đăng bài", "Hãy kiểm tra nội dung và ảnh rồi thử lại.");
        showPostSubmitStatus(statusMessage.textContent, true);
      }
    } finally {
      setBusy(publishButton, false);
    }
  }

  function appendPendingComment(postId, content, commentId) {
    const commentSection = document
      .getElementById(`post-${postId}`)
      ?.querySelector(".post-comments");
    const commentList = commentSection?.querySelector(".comment-list");
    if (!commentList) return;
    if (
      commentId &&
      Array.from(commentList.children).some(
        (item) => item.dataset.commentId === commentId,
      )
    ) {
      return;
    }

    const item = document.createElement("article");
    item.className = "comment-item pending-comment";
    if (commentId) item.dataset.commentId = commentId;
    const status = document.createElement("p");
    status.className = "muted";
    status.textContent =
      `Bình luận của bạn đang chờ AI kiểm duyệt · ${formatDate(new Date().toISOString())}`;
    const body = document.createElement("p");
    body.className = "comment-content";
    body.textContent = content;
    item.append(status, body);
    commentList.append(item);

    const heading = commentSection.querySelector("h4");
    const count = heading?.textContent.match(/\((\d+)\)/);
    if (heading && count) {
      heading.textContent = `Bình luận (${Number(count[1]) + 1})`;
    }
  }

  async function submitComment(event, form, button, postId, feedback) {
    event.preventDefault();
    setBusy(button, true, "Đang gửi...");
    try {
      const value = new FormData(form).get("content");
      const content = typeof value === "string" ? value.trim() : "";
      if (!content || content.length > 2000) {
        throw userError("Bình luận không được để trống và tối đa 2.000 ký tự.");
      }
      const result = await invokeCommunity("create-comment", {
        post_id: postId,
        content,
      });
      appendPendingComment(postId, content, result?.entity_id);
    } catch (error) {
      showActionStatus(
        feedback,
        error?.name === "CommunityUserError"
          ? error.message
          : "Chưa thể gửi bình luận. Hãy thử lại.",
        true,
      );
      showFailure(error, "Đăng bình luận", "Hãy kiểm tra nội dung và thử lại.");
      setBusy(button, false);
      return;
    }

    setBusy(button, false);
    form.reset();
    showActionStatus(
      feedback,
      "Đã gửi bình luận; chỉ bạn thấy cho đến khi được kiểm duyệt.",
    );
    showStatus("Bình luận đã được gửi vào hàng chờ; hiện chỉ bạn nhìn thấy.");
    try {
      const accountData = await loadMyContent();
      await loadPosts();
      void processPendingQueue(accountData.queue);
    } catch (error) {
      showFailure(
        error,
        "Tải lại bình luận",
        "Bình luận đã được gửi; hãy tải lại trang để xem trạng thái.",
      );
    }
  }

  async function setModeratorRole(makeModerator) {
    const emailInput = moderatorForm.elements.namedItem("email");
    const email = emailInput.value.trim();
    if (!email || !moderatorForm.reportValidity()) return;
    try {
      await invokeCommunity("manage-moderator", {
        email,
        make_moderator: makeModerator,
      });
      moderatorForm.reset();
      showStatus(makeModerator ? "Đã thêm Moderator." : "Đã gỡ quyền Moderator.");
      await loadModerationData();
    } catch (error) {
      showFailure(error, "Thay đổi Moderator", "Hãy kiểm tra email tài khoản rồi thử lại.");
    }
  }

  async function publishAnnouncement(event) {
    event.preventDefault();
    try {
      const formData = new FormData(announcementForm);
      const endsAtValue = formData.get("ends_at");
      const endsAt = endsAtValue ? new Date(endsAtValue).toISOString() : null;
      await invokeCommunity("publish-announcement", {
        title: formData.get("title").trim(),
        body: formData.get("body").trim(),
        ends_at: endsAt,
      });
      announcementForm.reset();
      showStatus("Đã đăng thông báo trên trang chủ.");
      await loadModerationData();
    } catch (error) {
      showFailure(error, "Đăng thông báo", "Hãy kiểm tra tiêu đề và nội dung rồi thử lại.");
    }
  }

  document.getElementById("refresh-button")?.addEventListener("click", async () => {
    try {
      const data = await loadMyContent();
      await loadPosts();
      if (hasAccountView()) {
        await loadNotifications();
      }
      await processPendingQueue(data.queue);
    } catch (error) {
      showFailure(error, "Tải lại cộng đồng", "Hãy đăng nhập lại hoặc thử lại sau.");
    }
  });
  document.getElementById("sign-out-button")?.addEventListener("click", async () => {
    const { error } = await supabase.auth.signOut();
    if (error) showFailure(error, "Đăng xuất", "Hãy tải lại trang rồi thử lại.");
  });
  openPostButton?.addEventListener("click", () => {
    composerOpen = true;
    postPanel.hidden = false;
    postTitleInput.focus();
    postPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  closePostButton?.addEventListener("click", () => {
    composerOpen = false;
    postPanel.hidden = true;
    openPostButton.focus();
  });
  mentionSearchInput?.addEventListener("input", () => {
    clearTimeout(mentionSearchTimer);
    const query = mentionSearchInput.value;
    mentionSearchTimer = setTimeout(() => void searchMentionUsers(query), 250);
  });
  document.addEventListener("click", (event) => {
    if (
      mentionResults &&
      !mentionResults.contains(event.target) &&
      event.target !== mentionSearchInput
    ) {
      mentionResults.hidden = true;
    }
  });
  void initializeAuthCaptcha();
  authForm?.addEventListener("submit", signIn);
  signUpButton?.addEventListener("click", signUp);
  profileForm?.addEventListener("submit", saveProfile);
  postForm?.addEventListener("submit", publishPost);
  moderatorForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    void setModeratorRole(true);
  });
  document.getElementById("remove-moderator-button")
    ?.addEventListener("click", () => {
      const email = moderatorForm.elements.namedItem("email").value.trim();
      if (!email || !window.confirm(`Xác nhận gỡ quyền Moderator của ${email}?`)) return;
      void setModeratorRole(false);
    });
  announcementForm?.addEventListener("submit", publishAnnouncement);
  moderationUserSearchInput?.addEventListener("input", () => {
    clearTimeout(moderationSearchTimer);
    moderationSearchRevision += 1;
    moderationUserResults.replaceChildren();
    const query = moderationUserSearchInput.value;
    moderationSearchTimer = setTimeout(
      () => void searchModerationUsers(query),
      250,
    );
  });
  postSearchInput?.addEventListener("input", applyPostSearch);
  postAuthorFilter?.addEventListener("change", applyPostSearch);
  placeSearchInput?.addEventListener("input", () => {
    renderPlaceRecommendations(
      recommendationPosts,
      recommendationMetadata,
      placeSearchInput.value,
    );
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    queueMicrotask(() => void handleSession(session));
  });

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();
  if (sessionError) {
    showFailure(sessionError, "Kiểm tra phiên đăng nhập", "Hãy tải lại trang.");
  } else {
    await handleSession(sessionData.session);
    if (!sessionData.session && getSafeReturnPath()) {
      showStatus("Đăng nhập để tiếp tục. Sau khi đăng nhập, bạn sẽ quay lại nội dung.", false);
    }
  }
}
