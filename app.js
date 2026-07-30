// ── IndexedDB helpers for persisting FileSystem handles ─────────────
const HANDLE_DB_NAME = "resume-template-handles";
const HANDLE_STORE_NAME = "handles";
const DIR_HANDLE_KEY = "resumeDirectory";

function openHandleDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HANDLE_DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(HANDLE_STORE_NAME);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveHandleToDb(key, handle) {
  try {
    const db = await openHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
      tx.objectStore(HANDLE_STORE_NAME).put(handle, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // IndexedDB unavailable or handle not serialisable — silently ignore
  }
}

async function loadHandleFromDb(key) {
  try {
    const db = await openHandleDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, "readonly");
      const req = tx.objectStore(HANDLE_STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

// ── App constants ────────────────────────────────────────────────────
const DEFAULT_SETTINGS = {
  marginX: 48,
  marginY: 36,
  baseFontSize: 13,
  headingFontSize: 15,
  nameFontSize: 21,
  lineHeight: 1.48,
  paragraphGap: 3,
  normalTextDepth: 28,
  fontFamily: '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", Arial, sans-serif',
};

const STORAGE_KEYS = {
  settings: "resume-template-settings",
};

const PROFILE_PHOTO_ALT_PATTERN = /(证件照|照片|头像|photo|avatar)/i;
const MARKDOWN_IMAGE_LINE_PATTERN = /^!\[([^\]]*)\]\((.+)\)\s*$/;
const PROFILE_PHOTO_DIR_NAME = "image";

let isLoadingMarkdown = false;
let markdownFileHandle = null;
let resumeDirectoryHandle = null;
let lastKnownFileModified = 0;
let pendingSaveTimer = null;
let hasPendingLocalSave = false;
let isWritingMarkdown = false;
const localImageUrls = new Map();

const els = {
  preview: document.querySelector("#resumePreview"),
  markdown: document.querySelector("#markdownInput"),
  printBtn: document.querySelector("#printBtn"),
  openMdBtn: document.querySelector("#openMdBtn"),
  photoBtn: document.querySelector("#photoBtn"),
  fileStatus: document.querySelector("#fileStatus"),
  marginX: document.querySelector("#marginX"),
  marginY: document.querySelector("#marginY"),
  baseFontSize: document.querySelector("#baseFontSize"),
  headingFontSize: document.querySelector("#headingFontSize"),
  nameFontSize: document.querySelector("#nameFontSize"),
  lineHeight: document.querySelector("#lineHeight"),
  paragraphGap: document.querySelector("#paragraphGap"),
  normalTextDepth: document.querySelector("#normalTextDepth"),
  fontFamily: document.querySelector("#fontFamily"),
  sidebar: document.querySelector("#settingsSidebar"),
  sidebarToggle: document.querySelector("#sidebarToggle"),
};

const outputs = {
  marginX: document.querySelector("#marginXValue"),
  marginY: document.querySelector("#marginYValue"),
  baseFontSize: document.querySelector("#baseFontSizeValue"),
  headingFontSize: document.querySelector("#headingFontSizeValue"),
  nameFontSize: document.querySelector("#nameFontSizeValue"),
  lineHeight: document.querySelector("#lineHeightValue"),
  paragraphGap: document.querySelector("#paragraphGapValue"),
  normalTextDepth: document.querySelector("#normalTextDepthValue"),
};

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizeMarkdownImageSrc(rawSrc) {
  const trimmed = rawSrc.trim();

  if (trimmed.startsWith("<") && trimmed.includes(">")) {
    return trimmed.slice(1, trimmed.indexOf(">")).trim();
  }

  const titleMatch = trimmed.match(/^(\S+)\s+["'][^"']*["']$/);
  return titleMatch ? titleMatch[1] : trimmed;
}

function parseMarkdownImage(line) {
  const match = line.trim().match(MARKDOWN_IMAGE_LINE_PATTERN);
  if (!match) {
    return null;
  }

  const src = normalizeMarkdownImageSrc(match[2]);
  if (!src) {
    return null;
  }

  return {
    alt: match[1].trim(),
    src,
  };
}

function resolveImageSrc(src) {
  return localImageUrls.get(src) || src;
}

function renderImageTag(image, className) {
  return `<img class="${className}" src="${escapeHtml(resolveImageSrc(image.src))}" alt="${escapeHtml(image.alt)}" />`;
}

function renderResumeImage(image) {
  return `<figure class="resume-image-frame">${renderImageTag(image, "resume-image")}</figure>`;
}

function renderInline(text) {
  const placeholders = [];
  let safe = escapeHtml(text);

  safe = safe.replace(/`([^`]+)`/g, (_, label) => {
    const token = `@@TAG_${placeholders.length}@@`;
    placeholders.push(`<span class="tag">${label}</span>`);
    return token;
  });

  safe = safe.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

  placeholders.forEach((html, index) => {
    safe = safe.replace(`@@TAG_${index}@@`, html);
  });

  return safe;
}

function stripOuterBold(text) {
  const trimmed = text.trim();
  const match = trimmed.match(/^\*\*(.*)\*\*$/);
  return match ? match[1].trim() : trimmed;
}

function splitTrailingDate(text) {
  const cleaned = stripOuterBold(text);
  const datePattern = /\s*([（(]\s*(?:\d{4}\.\d{2}|至今|现在|Present|present)\s*[-~至]\s*(?:\d{4}\.\d{2}|至今|现在|Present|present)\s*[）)])\s*$/;
  const match = cleaned.match(datePattern);

  if (!match) {
    return null;
  }

  return {
    main: cleaned.slice(0, match.index).trim(),
    date: match[1].trim(),
  };
}

function isStrongOnlyLine(line) {
  return /^\*\*.+\*\*$/.test(line.trim());
}

function renderDatedLine(line) {
  const parts = splitTrailingDate(line);
  if (!parts) {
    return null;
  }

  return `<div class="entry-row"><div class="entry-main">${renderInline(parts.main)}</div><time class="entry-date">${escapeHtml(parts.date)}</time></div>`;
}

function closeList(state, html) {
  if (!state.listType) {
    return;
  }
  html.push(`</${state.listType}>`);
  state.listType = null;
}

function closeHeader(state, html) {
  if (!state.headerStarted || state.headerComplete) {
    return;
  }

  const hasPhoto = Boolean(state.profilePhoto);
  html.push(`<header class="resume-header${hasPhoto ? " has-photo" : ""}">`);

  if (hasPhoto) {
    html.push('<div class="resume-header-main">');
  }

  if (state.headerName) {
    html.push(`<h1>${state.headerName}</h1>`);
  }
  html.push(...state.headerDetails);

  if (hasPhoto) {
    html.push(`</div><div class="resume-photo-slot">${renderImageTag(state.profilePhoto, "profile-photo")}</div>`);
  }

  html.push("</header>");
  state.headerComplete = true;
}

function renderBodyLine(line) {
  const image = parseMarkdownImage(line);
  if (image) {
    return renderResumeImage(image);
  }

  const dated = renderDatedLine(line);
  if (dated) {
    return dated;
  }

  if (isStrongOnlyLine(line)) {
    const label = stripOuterBold(line);
    if (/^(项目描述|主要工作|项目职责|技术栈|项目亮点|成果)[:：]?$/.test(label)) {
      return `<h4>${renderInline(label)}</h4>`;
    }
    return `<h3>${renderInline(label)}</h3>`;
  }

  return `<p>${renderInline(line)}</p>`;
}

function renderMarkdown(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const html = [];
  const state = {
    listType: null,
    inSection: false,
    headerStarted: false,
    headerComplete: false,
    headerName: "",
    headerDetails: [],
    profilePhoto: null,
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      closeList(state, html);
      continue;
    }

    if (line.startsWith("# ")) {
      closeList(state, html);
      closeHeader(state, html);
      if (state.inSection) {
        html.push("</section>");
        state.inSection = false;
      }
      state.headerStarted = true;
      state.headerComplete = false;
      state.headerName = renderInline(line.slice(2).trim());
      state.headerDetails = [];
      state.profilePhoto = null;
      continue;
    }

    if (line.startsWith("## ")) {
      closeList(state, html);
      closeHeader(state, html);
      if (state.inSection) {
        html.push("</section>");
      }
      html.push(`<section class="section"><h2 class="section-title">${renderInline(line.slice(3).trim())}</h2>`);
      state.inSection = true;
      continue;
    }

    if (line === "---") {
      closeList(state, html);
      html.push('<hr class="project-separator" />');
      continue;
    }

    if (!state.headerComplete && !state.inSection) {
      state.headerStarted = true;

      const image = parseMarkdownImage(line);
      if (image) {
        if (!state.profilePhoto) {
          state.profilePhoto = image;
        }
        continue;
      }

      state.headerDetails.push(`<p>${renderInline(line)}</p>`);
      continue;
    }

    const ordered = line.match(/^\d+\.\s+(.+)$/);
    const unordered = line.match(/^[-*]\s+(.+)$/);
    if (ordered || unordered) {
      const listType = ordered ? "ol" : "ul";
      if (state.listType !== listType) {
        closeList(state, html);
        html.push(`<${listType}>`);
        state.listType = listType;
      }
      html.push(`<li>${renderInline((ordered || unordered)[1])}</li>`);
      continue;
    }

    closeList(state, html);
    html.push(renderBodyLine(line));
  }

  closeList(state, html);
  closeHeader(state, html);
  if (state.inSection) {
    html.push("</section>");
  }

  return html.join("");
}

function normalTextColor(depth) {
  const lightness = 4 + depth * 0.68;
  return `hsl(210 19% ${lightness.toFixed(1)}%)`;
}

function fitToOnePage() {
  const content = els.preview.querySelector(".resume-content");
  if (!content) {
    return;
  }

  document.documentElement.style.setProperty("--fit-scale", "1");
  content.style.width = "100%";

  requestAnimationFrame(() => {
    const pageStyle = getComputedStyle(els.preview);
    const availableHeight = els.preview.clientHeight - parseFloat(pageStyle.paddingTop) - parseFloat(pageStyle.paddingBottom);
    const contentHeight = content.scrollHeight;
    const scale = Math.min(1, availableHeight / Math.max(contentHeight, 1));

    document.documentElement.style.setProperty("--fit-scale", scale.toFixed(4));
    content.style.width = `calc(100% / ${scale.toFixed(4)})`;
  });
}

function setStatus(message) {
  els.fileStatus.textContent = message;
}

function renderPreview() {
  els.preview.innerHTML = `<div class="resume-content">${renderMarkdown(els.markdown.value)}</div>`;
  fitToOnePage();
}

function readSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) || "{}") };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function getCurrentSettings() {
  return {
    marginX: Number(els.marginX.value),
    marginY: Number(els.marginY.value),
    baseFontSize: Number(els.baseFontSize.value),
    headingFontSize: Number(els.headingFontSize.value),
    nameFontSize: Number(els.nameFontSize.value),
    lineHeight: Number(els.lineHeight.value),
    paragraphGap: Number(els.paragraphGap.value),
    normalTextDepth: Number(els.normalTextDepth.value),
    fontFamily: els.fontFamily.value,
  };
}

function applySettings(settings) {
  document.documentElement.style.setProperty("--page-margin-x", `${settings.marginX}px`);
  document.documentElement.style.setProperty("--page-margin-y", `${settings.marginY}px`);
  document.documentElement.style.setProperty("--base-font-size", `${settings.baseFontSize}px`);
  document.documentElement.style.setProperty("--heading-font-size", `${settings.headingFontSize}px`);
  document.documentElement.style.setProperty("--name-font-size", `${settings.nameFontSize}px`);
  document.documentElement.style.setProperty("--line-height", settings.lineHeight);
  document.documentElement.style.setProperty("--paragraph-gap", `${settings.paragraphGap}px`);
  document.documentElement.style.setProperty("--resume-font-family", settings.fontFamily);
  document.documentElement.style.setProperty("--normal-text-color", normalTextColor(settings.normalTextDepth));

  outputs.marginX.textContent = `${settings.marginX}px`;
  outputs.marginY.textContent = `${settings.marginY}px`;
  outputs.baseFontSize.textContent = `${settings.baseFontSize}px`;
  outputs.headingFontSize.textContent = `${settings.headingFontSize}px`;
  outputs.nameFontSize.textContent = `${settings.nameFontSize}px`;
  outputs.lineHeight.textContent = settings.lineHeight.toFixed(2);
  outputs.paragraphGap.textContent = `${settings.paragraphGap}px`;
  outputs.normalTextDepth.textContent = `${settings.normalTextDepth}%`;
}

function syncControls(settings) {
  Object.entries(settings).forEach(([key, value]) => {
    if (els[key]) {
      els[key].value = value;
    }
  });
}

function loadMarkdown(markdown, status) {
  isLoadingMarkdown = true;
  els.markdown.value = markdown;
  renderPreview();
  setStatus(status);
  isLoadingMarkdown = false;
}

function loadInitialMarkdown() {
  loadMarkdown("", "请选择 Markdown 文件，选择后会自动双向同步。");
}

function findFirstSectionLineIndex(lines) {
  return lines.findIndex((line) => line.trim().startsWith("## "));
}

function findProfilePhotoLineIndex(lines) {
  const firstSectionIndex = findFirstSectionLineIndex(lines);
  const headerEndIndex = firstSectionIndex === -1 ? lines.length : firstSectionIndex;

  for (let index = 0; index < headerEndIndex; index += 1) {
    const image = parseMarkdownImage(lines[index]);
    if (image && PROFILE_PHOTO_ALT_PATTERN.test(image.alt)) {
      return index;
    }
  }

  return -1;
}

function insertProfilePhotoMarkdown(imageSrc) {
  const normalizedMarkdown = els.markdown.value.replace(/\r\n/g, "\n");
  const lines = normalizedMarkdown ? normalizedMarkdown.split("\n") : [];
  const imageLine = `![证件照](${imageSrc})`;
  const profilePhotoLineIndex = findProfilePhotoLineIndex(lines);

  if (profilePhotoLineIndex !== -1) {
    lines[profilePhotoLineIndex] = imageLine;
  } else {
    const firstSectionIndex = findFirstSectionLineIndex(lines);
    const nameLineIndex = lines.findIndex((line, index) => {
      const isBeforeFirstSection = firstSectionIndex === -1 || index < firstSectionIndex;
      return isBeforeFirstSection && line.trim().startsWith("# ");
    });
    const insertIndex = nameLineIndex === -1 ? Math.max(firstSectionIndex, 0) : nameLineIndex + 1;
    lines.splice(insertIndex, 0, imageLine);
  }

  els.markdown.value = lines.join("\n");
  renderAndPersist();
}

function getImageFileExtension(file) {
  const nameMatch = file.name.match(/\.([a-z0-9]+)$/i);
  if (nameMatch) {
    return nameMatch[1].toLowerCase();
  }

  const extensionByType = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/bmp": "bmp",
    "image/svg+xml": "svg",
  };

  return extensionByType[file.type] || "jpg";
}

function createProfilePhotoFileName(file) {
  const extension = getImageFileExtension(file);
  const timestamp = new Date()
    .toISOString()
    .replace(/\D/g, "")
    .slice(0, 17);

  return `profile-photo-${timestamp}.${extension}`;
}

async function ensureResumeDirectoryHandle() {
  if (resumeDirectoryHandle && (await verifyFilePermission(resumeDirectoryHandle, "readwrite"))) {
    return resumeDirectoryHandle;
  }

  if (!window.showDirectoryPicker) {
    throw new Error("当前浏览器不支持创建本地 image 文件夹，请使用新版 Chrome 或 Edge。");
  }

  setStatus("请选择简历所在文件夹（仅首次需要，之后直接选照片即可）。");
  const pickerOpts = { mode: "readwrite" };
  if (markdownFileHandle) {
    pickerOpts.startIn = markdownFileHandle; // pre-navigate to the .md file's directory
  }
  const handle = await window.showDirectoryPicker(pickerOpts);

  if (!(await verifyFilePermission(handle, "readwrite"))) {
    throw new Error("没有文件夹读写权限，无法复制证件照。");
  }

  resumeDirectoryHandle = handle;
  saveHandleToDb(DIR_HANDLE_KEY, handle); // persist for next session
  return handle;
}

async function chooseProfilePhotoFile() {
  if (!window.showOpenFilePicker) {
    throw new Error("当前浏览器不支持选择并复制证件照，请使用新版 Chrome 或 Edge。");
  }

  const [handle] = await window.showOpenFilePicker({
    types: [{ description: "图片", accept: { "image/*": [".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".svg"] } }],
    excludeAcceptAllOption: false,
    multiple: false,
  });

  return await handle.getFile();
}

async function copyProfilePhotoToImageFolder(file) {
  const directoryHandle = await ensureResumeDirectoryHandle();
  const imageDirectoryHandle = await directoryHandle.getDirectoryHandle(PROFILE_PHOTO_DIR_NAME, { create: true });
  const fileName = createProfilePhotoFileName(file);
  const photoFileHandle = await imageDirectoryHandle.getFileHandle(fileName, { create: true });
  const writable = await photoFileHandle.createWritable();

  await writable.write(file);
  await writable.close();

  const relativePath = `./${PROFILE_PHOTO_DIR_NAME}/${fileName}`;
  const copiedFile = await photoFileHandle.getFile();
  const previousUrl = localImageUrls.get(relativePath);

  if (previousUrl) {
    URL.revokeObjectURL(previousUrl);
  }

  localImageUrls.set(relativePath, URL.createObjectURL(copiedFile));
  return relativePath;
}

async function openProfilePhotoPicker() {
  if (!window.showOpenFilePicker || !window.showDirectoryPicker) {
    setStatus("当前浏览器不支持复制证件照到本地文件夹，请使用新版 Chrome 或 Edge。");
    return;
  }

  try {
    // Ensure directory is set; if not yet selected, shows picker then continues immediately
    await ensureResumeDirectoryHandle();
    const file = await chooseProfilePhotoFile();

    if (!file.type.startsWith("image/")) {
      setStatus("请选择图片文件作为证件照。");
      return;
    }

    const relativePath = await copyProfilePhotoToImageFolder(file);
    insertProfilePhotoMarkdown(relativePath);
    setStatus(`已复制证件照到 ${relativePath}，预览已刷新。`);
  } catch (error) {
    if (error.name !== "AbortError") {
      setStatus(`插入证件照失败：${error.message}`);
    }
  }
}

async function verifyFilePermission(handle, mode = "read") {
  if (!handle?.queryPermission) {
    return false;
  }

  const options = { mode };
  if ((await handle.queryPermission(options)) === "granted") {
    return true;
  }

  return (await handle.requestPermission(options)) === "granted";
}

async function readMarkdownFile() {
  const file = await markdownFileHandle.getFile();
  lastKnownFileModified = file.lastModified;
  return await file.text();
}

async function writeMarkdownFile() {
  if (!markdownFileHandle || isLoadingMarkdown) {
    return;
  }

  try {
    isWritingMarkdown = true;
    const writable = await markdownFileHandle.createWritable();
    await writable.write(els.markdown.value);
    await writable.close();

    const file = await markdownFileHandle.getFile();
    lastKnownFileModified = file.lastModified;
    hasPendingLocalSave = false;
    setStatus(`已自动保存到 ${markdownFileHandle.name}。外部修改也会自动刷新。`);
  } catch (error) {
    setStatus(`自动保存失败：${error.message}`);
  } finally {
    isWritingMarkdown = false;
  }
}

function scheduleMarkdownSave() {
  if (!markdownFileHandle || isLoadingMarkdown) {
    return;
  }

  hasPendingLocalSave = true;
  clearTimeout(pendingSaveTimer);
  setStatus(`正在等待保存到 ${markdownFileHandle.name}...`);
  pendingSaveTimer = window.setTimeout(writeMarkdownFile, 500);
}

async function pollMarkdownFile() {
  if (!markdownFileHandle || isLoadingMarkdown || isWritingMarkdown || hasPendingLocalSave) {
    return;
  }

  try {
    const file = await markdownFileHandle.getFile();
    if (file.lastModified === lastKnownFileModified) {
      return;
    }

    const markdown = await file.text();
    lastKnownFileModified = file.lastModified;
    loadMarkdown(markdown, `检测到 ${markdownFileHandle.name} 已在外部修改，已刷新。`);
  } catch (error) {
    setStatus(`检测文件变化失败：${error.message}`);
  }
}

async function openMarkdownFile() {
  if (!window.showOpenFilePicker) {
    setStatus("当前浏览器不支持自动写回文件，请使用新版 Chrome 或 Edge。");
    return;
  }

  try {
    const [handle] = await window.showOpenFilePicker({
      types: [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown"], "text/plain": [".txt"] } }],
      excludeAcceptAllOption: false,
      multiple: false,
    });

    if (!(await verifyFilePermission(handle, "readwrite"))) {
      setStatus("没有文件读写权限，无法自动双向同步。");
      return;
    }

    markdownFileHandle = handle;
    const markdown = await readMarkdownFile();
    loadMarkdown(markdown, `已绑定 ${handle.name}，网页修改会自动保存，外部修改会自动刷新。`);
  } catch (error) {
    if (error.name !== "AbortError") {
      setStatus(`选择失败：${error.message}`);
    }
  }
}

function renderAndPersist() {
  const settings = getCurrentSettings();
  renderPreview();
  applySettings(settings);
  fitToOnePage();
  localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  scheduleMarkdownSave();
}

async function init() {
  const settings = readSettings();

  syncControls(settings);
  applySettings(settings);
  renderPreview();
  loadInitialMarkdown();

  // Try to restore previously selected resume directory from IndexedDB
  loadHandleFromDb(DIR_HANDLE_KEY).then((handle) => {
    if (handle) {
      resumeDirectoryHandle = handle;
    }
  });

  // Restore sidebar collapsed state
  if (localStorage.getItem("resume-sidebar-collapsed") === "true") {
    els.sidebar.classList.add("collapsed");
    els.sidebarToggle.textContent = "▶";
  }

  els.sidebarToggle.addEventListener("click", () => {
    const isCollapsed = els.sidebar.classList.toggle("collapsed");
    els.sidebarToggle.textContent = isCollapsed ? "▶" : "◀";
    localStorage.setItem("resume-sidebar-collapsed", isCollapsed);
  });

  els.markdown.addEventListener("input", renderAndPersist);
  els.printBtn.addEventListener("click", () => window.print());
  els.openMdBtn.addEventListener("click", openMarkdownFile);
  els.photoBtn.addEventListener("click", openProfilePhotoPicker);

  ["marginX", "marginY", "baseFontSize", "headingFontSize", "nameFontSize", "lineHeight", "paragraphGap", "normalTextDepth", "fontFamily"].forEach((key) => {
    els[key].addEventListener("input", renderAndPersist);
    els[key].addEventListener("change", renderAndPersist);
  });

  window.addEventListener("resize", fitToOnePage);
  window.setInterval(pollMarkdownFile, 1000);
}

init();
