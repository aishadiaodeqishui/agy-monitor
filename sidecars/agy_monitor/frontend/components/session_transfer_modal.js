/**
 * Cross-device Session Export & Import Modal Component.
 * Uses chunked JSON upload + binary Blob download via apiFetch (zero raw fetch).
 */

const UPLOAD_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB raw per chunk

function translate(tFn, key, fallback, vars) {
  let raw = typeof tFn === "function" ? tFn(key, vars) : "";
  if (!raw || raw === key) raw = fallback;
  if (!vars) return raw;
  return String(raw).replace(/\{\{?(\w+)\}?\}/g, (_, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : ""
  );
}

function formatBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatTimeShort(msOrIso) {
  const ms = typeof msOrIso === "number" ? msOrIso : Date.parse(String(msOrIso || ""));
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const d = new Date(ms);
  const pad = (v) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function platformLabel(plat) {
  const p = String(plat || "").toLowerCase();
  if (p === "win32") return "Windows";
  if (p === "darwin") return "macOS";
  if (p === "linux") return "Linux";
  return plat || "Unknown";
}

async function requestJson(apiFetch, url, options) {
  const fetcher =
    typeof apiFetch === "function"
      ? apiFetch
      : typeof window !== "undefined" && typeof window.sidecar?.fetch === "function"
        ? window.sidecar.fetch
        : null;
  if (!fetcher) throw new Error("window.sidecar.fetch unavailable");
  const res = await fetcher(url, options);
  if (res && typeof res.json === "function") {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error || data?.reason || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }
  return res ?? {};
}

export function createSessionTransferModal({
  apiFetch,
  t,
  getCurrentConvId,
  onSelectConversation,
  onImported,
  onToast,
} = {}) {
  const triggerNavBtn = document.getElementById("sessionTransferBtn");
  const triggerHubBtn = document.getElementById("sessionsHubTransferBtn");
  const modalEl = document.getElementById("sessionTransferModal");
  const closeEls = modalEl ? Array.from(modalEl.querySelectorAll("[data-st-modal-close]")) : [];
  const tabBtns = modalEl ? Array.from(modalEl.querySelectorAll("[data-st-tab]")) : [];
  const exportPaneEl = document.getElementById("stExportPane");
  const importPaneEl = document.getElementById("stImportPane");

  // Export DOM
  const searchInputEl = document.getElementById("stExportSearchInput");
  const projectFilterEl = document.getElementById("stExportProjectFilter");
  const selectCurrentBtn = document.getElementById("stSelectCurrentBtn");
  const selectAllBtn = document.getElementById("stSelectAllBtn");
  const clearSelectBtn = document.getElementById("stClearSelectBtn");
  const selectionMetaEl = document.getElementById("stExportSelectionMeta");
  const exportListEl = document.getElementById("stExportList");
  const brainModeBtns = modalEl ? Array.from(modalEl.querySelectorAll("[data-st-brain-mode]")) : [];
  const brainModeDescEl = document.getElementById("stBrainModeDesc");
  const includeSubagentsCheck = document.getElementById("stIncludeSubagentsCheck");
  const exportResultBox = document.getElementById("stExportResultBox");
  const exportResultSummaryEl = document.getElementById("stExportResultSummary");
  const exportResultPathEl = document.getElementById("stExportResultPath");
  const downloadExportBtn = document.getElementById("stDownloadExportBtn");
  const openExportFolderBtn = document.getElementById("stOpenExportFolderBtn");
  const exportSubmitBtn = document.getElementById("stExportSubmitBtn");

  // Import DOM
  const dropzoneEl = document.getElementById("stImportDropzone");
  const chooseFileBtn = document.getElementById("stChooseFileBtn");
  const fileInputEl = document.getElementById("stImportFileInput");
  const uploadProgressWrap = document.getElementById("stUploadProgressWrap");
  const uploadProgressBar = document.getElementById("stUploadProgressBar");
  const uploadProgressText = document.getElementById("stUploadProgressText");
  const localPathInput = document.getElementById("stLocalPathInput");
  const inspectPathBtn = document.getElementById("stInspectPathBtn");
  const importErrorEl = document.getElementById("stImportError");
  const importPreviewWrap = document.getElementById("stImportPreviewWrap");
  const importArchiveMetaEl = document.getElementById("stImportArchiveMeta");
  const importListEl = document.getElementById("stImportList");
  const targetProjectModeSelect = document.getElementById("stTargetProjectModeSelect");
  const targetProjectSelectWrap = document.getElementById("stTargetProjectSelectWrap");
  const targetProjectSelect = document.getElementById("stTargetProjectSelect");
  const customFolderWrap = document.getElementById("stCustomFolderWrap");
  const customFolderInput = document.getElementById("stCustomFolderInput");
  const conflictPolicySelect = document.getElementById("stConflictPolicySelect");
  const importResultBox = document.getElementById("stImportResultBox");
  const importResultTitleEl = document.getElementById("stImportResultTitle");
  const importResultDetailEl = document.getElementById("stImportResultDetail");
  const importResultListEl = document.getElementById("stImportResultList");
  const importResetBtn = document.getElementById("stImportResetBtn");
  const importSubmitBtn = document.getElementById("stImportSubmitBtn");

  let translator = t;
  const tr = (key, fallback, vars) => translate(translator, key, fallback, vars);

  const state = {
    open: false,
    activeTab: "export",
    // Export state
    catalogLoading: false,
    conversations: [],
    localProjects: [],
    searchQuery: "",
    projectFilter: "",
    selectedExportIds: new Set(),
    brainMode: "standard",
    includeSubagents: true,
    exportBusy: false,
    lastExport: null,
    // Import state
    importBusy: false,
    uploadBusy: false,
    inspected: null,
    selectedImportIds: new Set(),
    lastImportResult: null,
  };

  const cleanups = [];
  const bind = (el, evt, fn) => {
    if (!el || typeof el.addEventListener !== "function") return;
    el.addEventListener(evt, fn);
    cleanups.push(() => el.removeEventListener(evt, fn));
  };

  function getFilteredConversations() {
    const q = state.searchQuery.trim().toLowerCase();
    const pid = state.projectFilter;
    return state.conversations.filter((c) => {
      if (pid && c.projectId !== pid) return false;
      if (!q) return true;
      return (
        String(c.title || "").toLowerCase().includes(q) ||
        String(c.projectName || "").toLowerCase().includes(q) ||
        String(c.workspace || "").toLowerCase().includes(q) ||
        String(c.id || "").toLowerCase().includes(q)
      );
    });
  }

  function renderTabs() {
    tabBtns.forEach((btn) => {
      const tab = btn.getAttribute("data-st-tab");
      const active = tab === state.activeTab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    if (exportPaneEl) exportPaneEl.hidden = state.activeTab !== "export";
    if (importPaneEl) importPaneEl.hidden = state.activeTab !== "import";
  }

  function renderBrainModeUi() {
    brainModeBtns.forEach((btn) => {
      const mode = btn.getAttribute("data-st-brain-mode");
      const active = mode === state.brainMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (brainModeDescEl) {
      if (state.brainMode === "full") {
        brainModeDescEl.textContent = tr(
          "sessionTransfer.modeFullDesc",
          "打包完整会话数据库与 brain 全部目录（含 scratch 与全部 step 日志），体积较大。"
        );
      } else if (state.brainMode === "slim") {
        brainModeDescEl.textContent = tr(
          "sessionTransfer.modeSlimDesc",
          "仅打包对话数据库、标题与搜索索引，不含 brain 附件与截图，体积最小、传输最快。"
        );
      } else {
        brainModeDescEl.textContent = tr(
          "sessionTransfer.modeStandardDesc",
          "打包完整对话、制品、上传图片与转录日志，自动跳过 scratch 等临时大缓存，跨设备通用推荐。"
        );
      }
    }
  }

  function renderProjectFilterOptions() {
    if (!projectFilterEl) return;
    const prev = state.projectFilter;
    projectFilterEl.textContent = "";
    const allOpt = document.createElement("option");
    allOpt.value = "";
    allOpt.textContent = tr("sessionTransfer.allProjects", "全部项目");
    projectFilterEl.appendChild(allOpt);

    const seen = new Map();
    for (const c of state.conversations) {
      if (c.projectId && !seen.has(c.projectId)) {
        seen.set(c.projectId, c.projectName || c.projectId);
      }
    }
    for (const [id, name] of seen.entries()) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = name;
      projectFilterEl.appendChild(opt);
    }
    projectFilterEl.value = seen.has(prev) ? prev : "";
    state.projectFilter = projectFilterEl.value;
  }

  function updateExportSelectionBar() {
    const selected = state.conversations.filter((c) => state.selectedExportIds.has(c.id));
    const totalDbBytes = selected.reduce((sum, c) => sum + (Number(c.dbBytes) || 0), 0);
    if (selectionMetaEl) {
      selectionMetaEl.textContent = tr(
        "sessionTransfer.selectedSummary",
        "已选 {count} 条会话 · 数据库约 {size}",
        { count: selected.length, size: formatBytes(totalDbBytes) }
      );
    }
    if (exportSubmitBtn) {
      exportSubmitBtn.disabled = state.exportBusy || selected.length === 0;
      exportSubmitBtn.textContent = state.exportBusy
        ? tr("sessionTransfer.exporting", "正在打包导出…")
        : selected.length > 0
          ? tr("sessionTransfer.exportBtnCount", "导出所选会话 ({count})", { count: selected.length })
          : tr("sessionTransfer.exportBtn", "导出所选会话");
    }
  }

  function renderExportList() {
    if (!exportListEl) return;
    exportListEl.textContent = "";

    if (state.catalogLoading) {
      const msg = document.createElement("div");
      msg.className = "st-empty-state";
      msg.textContent = tr("sessionTransfer.loading", "正在读取本机会话列表…");
      exportListEl.appendChild(msg);
      updateExportSelectionBar();
      return;
    }

    const filtered = getFilteredConversations();
    if (state.conversations.length === 0) {
      const msg = document.createElement("div");
      msg.className = "st-empty-state";
      msg.textContent = tr("sessionTransfer.emptyCatalog", "暂无可导出的本机会话记录。");
      exportListEl.appendChild(msg);
      updateExportSelectionBar();
      return;
    }
    if (filtered.length === 0) {
      const msg = document.createElement("div");
      msg.className = "st-empty-state";
      msg.textContent = tr("sessionTransfer.noMatching", "没有匹配的会话。");
      exportListEl.appendChild(msg);
      updateExportSelectionBar();
      return;
    }

    const curId = typeof getCurrentConvId === "function" ? String(getCurrentConvId() || "") : "";
    const frag =
      typeof document.createDocumentFragment === "function"
        ? document.createDocumentFragment()
        : exportListEl;
    for (const c of filtered) {
      const label = document.createElement("label");
      label.className = "st-conv-row";
      if (state.selectedExportIds.has(c.id)) label.classList.add("is-selected");
      label.setAttribute("data-st-conv-id", c.id);

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "st-conv-check";
      cb.checked = state.selectedExportIds.has(c.id);
      cb.addEventListener("change", () => {
        if (cb.checked) state.selectedExportIds.add(c.id);
        else state.selectedExportIds.delete(c.id);
        label.classList.toggle("is-selected", cb.checked);
        updateExportSelectionBar();
      });

      const body = document.createElement("div");
      body.className = "st-conv-body";

      const top = document.createElement("div");
      top.className = "st-conv-top";

      const titleSpan = document.createElement("span");
      titleSpan.className = "st-conv-title";
      titleSpan.textContent = c.title || c.id.slice(0, 8);
      titleSpan.title = c.title || c.id;
      top.appendChild(titleSpan);

      if (curId && curId === c.id) {
        const curBadge = document.createElement("span");
        curBadge.className = "st-pill is-accent";
        curBadge.textContent = tr("sessions.currentTag", "当前");
        top.appendChild(curBadge);
      }

      const meta = document.createElement("div");
      meta.className = "st-conv-meta";
      const parts = [
        c.projectName || "Outside of Project",
        tr("sessionTransfer.stepsUnit", "{count} 步", { count: c.stepCount || 0 }),
        formatBytes(c.dbBytes || 0),
      ];
      if (c.childCount > 0) {
        parts.push(tr("sessionTransfer.subagentsUnit", "+{count} 子代理", { count: c.childCount }));
      }
      const timeStr = formatTimeShort(c.modifiedMs);
      if (timeStr) parts.push(timeStr);
      meta.textContent = parts.join(" · ");

      body.appendChild(top);
      body.appendChild(meta);
      label.appendChild(cb);
      label.appendChild(body);
      frag.appendChild(label);
    }
    if (frag !== exportListEl) exportListEl.appendChild(frag);
    updateExportSelectionBar();
  }

  function renderExportResult() {
    if (!exportResultBox) return;
    if (!state.lastExport) {
      exportResultBox.hidden = true;
      return;
    }
    exportResultBox.hidden = false;
    const exp = state.lastExport;
    if (exportResultSummaryEl) {
      exportResultSummaryEl.textContent = tr(
        "sessionTransfer.exportSummary",
        "已打包 {count} 条会话（含 {sub} 条子代理），归档大小 {size}",
        {
          count: exp.stats?.topLevelCount || 0,
          sub: exp.stats?.subagentCount || 0,
          size: formatBytes(exp.sizeBytes || 0),
        }
      );
    }
    if (exportResultPathEl) {
      exportResultPathEl.textContent = exp.filePath || exp.filename || "";
      exportResultPathEl.title = exp.filePath || exp.filename || "";
    }
  }

  async function triggerExportDownload(exportInfo) {
    if (!exportInfo?.exportId) return;
    const fetcher =
      typeof apiFetch === "function"
        ? apiFetch
        : typeof window !== "undefined" && typeof window.sidecar?.fetch === "function"
          ? window.sidecar.fetch
          : null;
    if (!fetcher) return;
    try {
      const res = await fetcher(`/api/sessions/transfer/download?id=${encodeURIComponent(exportInfo.exportId)}`, {
        method: "GET",
      });
      if (!res || !res.ok || typeof res.blob !== "function") {
        throw new Error(`HTTP ${res?.status || 500}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = exportInfo.filename || "agy-sessions.agysess.zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      onToast?.(
        tr("sessionTransfer.downloadStarted", "已开始下载 {name}", { name: a.download }),
        "success"
      );
    } catch {
      onToast?.(
        tr("sessionTransfer.downloadFailed", "浏览器下载未触发，请点击「打开所在目录」直接获取文件"),
        "info"
      );
    }
  }

  async function loadCatalog() {
    state.catalogLoading = true;
    renderExportList();
    try {
      const data = await requestJson(apiFetch, "/api/sessions/transfer/catalog", { method: "GET" });
      state.conversations = Array.isArray(data?.conversations) ? data.conversations : [];
      state.localProjects = Array.isArray(data?.localProjects) ? data.localProjects : [];
      // Remove stale selections
      const validIds = new Set(state.conversations.map((c) => c.id));
      for (const id of Array.from(state.selectedExportIds)) {
        if (!validIds.has(id)) state.selectedExportIds.delete(id);
      }
      // Pre-select current active conversation on first open if nothing selected yet
      if (state.selectedExportIds.size === 0 && typeof getCurrentConvId === "function") {
        const cur = String(getCurrentConvId() || "").trim();
        if (cur && validIds.has(cur)) state.selectedExportIds.add(cur);
      }
      renderProjectFilterOptions();
    } catch (err) {
      onToast?.(err?.message || tr("sessionTransfer.exportFailed", "读取会话列表失败"), "error");
    } finally {
      state.catalogLoading = false;
      renderExportList();
    }
  }

  async function handleExportSubmit() {
    if (state.exportBusy) return;
    const ids = Array.from(state.selectedExportIds);
    if (ids.length === 0) {
      onToast?.(tr("sessionTransfer.selectAtLeastOne", "请至少选择一条会话"), "info");
      return;
    }
    state.exportBusy = true;
    updateExportSelectionBar();
    try {
      const res = await requestJson(apiFetch, "/api/sessions/transfer/export", {
        method: "POST",
        body: JSON.stringify({
          conversationIds: ids,
          brainMode: state.brainMode,
          includeSubagents: state.includeSubagents,
        }),
      });
      state.lastExport = res;
      renderExportResult();
      onToast?.(
        tr("sessionTransfer.exportSuccess", "会话导出成功：{name}", { name: res.filename || "" }),
        "success"
      );
      await triggerExportDownload(res);
    } catch (err) {
      onToast?.(err?.message || tr("sessionTransfer.exportFailed", "导出会话失败"), "error");
    } finally {
      state.exportBusy = false;
      updateExportSelectionBar();
    }
  }

  // ---- Import flow ----
  function setImportError(msg) {
    if (!importErrorEl) return;
    if (!msg) {
      importErrorEl.hidden = true;
      importErrorEl.textContent = "";
    } else {
      importErrorEl.hidden = false;
      importErrorEl.textContent = msg;
    }
  }

  function setUploadProgress(visible, pct = 0, text = "") {
    if (!uploadProgressWrap) return;
    uploadProgressWrap.hidden = !visible;
    if (uploadProgressBar) uploadProgressBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (uploadProgressText) uploadProgressText.textContent = text;
  }

  function syncTargetProjectInputsVisibility() {
    const mode = targetProjectModeSelect?.value || "auto";
    if (targetProjectSelectWrap) targetProjectSelectWrap.hidden = mode !== "existing";
    if (customFolderWrap) customFolderWrap.hidden = mode !== "keep_create";
  }

  function updateImportSubmitState() {
    if (!importSubmitBtn) return;
    const count = state.selectedImportIds.size;
    importSubmitBtn.disabled = !state.inspected || state.importBusy || state.uploadBusy || count === 0;
    importSubmitBtn.textContent = state.importBusy
      ? tr("sessionTransfer.importing", "正在导入会话…")
      : count > 0
        ? tr("sessionTransfer.importBtnCount", "开始导入 ({count})", { count })
        : tr("sessionTransfer.importBtn", "开始导入");
    if (importResetBtn) {
      importResetBtn.hidden = !state.inspected && !state.lastImportResult;
    }
  }

  function renderImportPreview() {
    const info = state.inspected;
    if (!importPreviewWrap) return;
    if (!info) {
      importPreviewWrap.hidden = true;
      updateImportSubmitState();
      return;
    }
    importPreviewWrap.hidden = false;
    if (importArchiveMetaEl) {
      importArchiveMetaEl.textContent = tr(
        "sessionTransfer.archiveMeta",
        "来源：{platform} · 导出时间：{time} · {count} 条会话 · {size}",
        {
          platform: platformLabel(info.sourcePlatform),
          time: formatTimeShort(info.exportedAt) || "-",
          count: info.conversations?.length || 0,
          size: formatBytes(info.archiveSizeBytes || 0),
        }
      );
    }

    if (targetProjectSelect) {
      const prevVal = targetProjectSelect.value;
      targetProjectSelect.textContent = "";
      const projects = Array.isArray(info.localProjects) ? info.localProjects : state.localProjects;
      for (const p of projects) {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.workspaceLabel ? `${p.name} (${p.workspaceLabel})` : p.name;
        targetProjectSelect.appendChild(opt);
      }
      if (prevVal && projects.some((p) => p.id === prevVal)) {
        targetProjectSelect.value = prevVal;
      }
    }

    if (importListEl) {
      importListEl.textContent = "";
      const frag =
        typeof document.createDocumentFragment === "function"
          ? document.createDocumentFragment()
          : importListEl;
      for (const c of info.conversations || []) {
        const label = document.createElement("label");
        label.className = "st-conv-row";
        if (state.selectedImportIds.has(c.id)) label.classList.add("is-selected");

        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "st-conv-check";
        cb.checked = state.selectedImportIds.has(c.id);
        cb.addEventListener("change", () => {
          if (cb.checked) state.selectedImportIds.add(c.id);
          else state.selectedImportIds.delete(c.id);
          label.classList.toggle("is-selected", cb.checked);
          updateImportSubmitState();
        });

        const body = document.createElement("div");
        body.className = "st-conv-body";

        const top = document.createElement("div");
        top.className = "st-conv-top";
        const titleSpan = document.createElement("span");
        titleSpan.className = "st-conv-title";
        titleSpan.textContent = c.title || c.id.slice(0, 8);
        top.appendChild(titleSpan);

        const statusPill = document.createElement("span");
        statusPill.className = c.existsLocally ? "st-pill is-warn" : "st-pill is-ok";
        statusPill.textContent = c.existsLocally
          ? tr("sessionTransfer.conflictBadge", "本机已存在同 ID")
          : tr("sessionTransfer.readyBadge", "可导入");
        top.appendChild(statusPill);

        const meta = document.createElement("div");
        meta.className = "st-conv-meta";
        const parts = [
          c.sourceProjectName || "Outside of Project",
          tr("sessionTransfer.stepsUnit", "{count} 步", { count: c.stepCount || 0 }),
          formatBytes(c.dbBytes || 0),
        ];
        if (c.childCount > 0) {
          parts.push(tr("sessionTransfer.subagentsUnit", "+{count} 子代理", { count: c.childCount }));
        }
        meta.textContent = parts.join(" · ");

        body.appendChild(top);
        body.appendChild(meta);
        label.appendChild(cb);
        label.appendChild(body);
        frag.appendChild(label);
      }
      if (frag !== importListEl) importListEl.appendChild(frag);
    }

    syncTargetProjectInputsVisibility();
    updateImportSubmitState();
  }

  function renderImportResult() {
    if (!importResultBox) return;
    const res = state.lastImportResult;
    if (!res) {
      importResultBox.hidden = true;
      return;
    }
    importResultBox.hidden = false;
    if (importResultTitleEl) {
      importResultTitleEl.textContent = tr(
        "sessionTransfer.importSuccessTitle",
        "已成功导入 {count} 条会话",
        { count: res.imported?.length || 0 }
      );
    }
    if (importResultDetailEl) {
      const skippedCount = res.skipped?.length || 0;
      const subCount = res.importedSubagentCount || 0;
      importResultDetailEl.textContent =
        tr(
          "sessionTransfer.importSuccessDetail",
          "含 {sub} 条子代理，跳过 {skipped} 条。",
          { sub: subCount, skipped: skippedCount }
        ) +
        " " +
        tr(
          "sessionTransfer.restartHint",
          "若 Antigravity 左侧会话栏未立即刷新，重启 Antigravity 即可完整显示并继续对话。"
        );
    }
    if (importResultListEl) {
      importResultListEl.textContent = "";
      for (const item of res.imported || []) {
        const row = document.createElement("div");
        row.className = "st-import-done-row";

        const infoWrap = document.createElement("div");
        infoWrap.className = "st-import-done-info";

        const tEl = document.createElement("span");
        tEl.className = "st-conv-title";
        tEl.textContent = item.title || item.id.slice(0, 8);
        infoWrap.appendChild(tEl);

        if (item.cloned) {
          const b = document.createElement("span");
          b.className = "st-pill is-accent";
          b.textContent = tr("sessionTransfer.clonedTag", "副本新 ID");
          infoWrap.appendChild(b);
        } else if (item.overwritten) {
          const b = document.createElement("span");
          b.className = "st-pill is-warn";
          b.textContent = tr("sessionTransfer.overwrittenTag", "已覆盖并备份");
          infoWrap.appendChild(b);
        }

        const pEl = document.createElement("span");
        pEl.className = "st-conv-meta";
        pEl.textContent = item.projectName || "";
        infoWrap.appendChild(pEl);

        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "st-mini-btn";
        openBtn.textContent = tr("sessionTransfer.openConvBtn", "打开会话");
        openBtn.addEventListener("click", () => {
          onSelectConversation?.({ id: item.id, title: item.title });
          closeModal();
        });

        row.appendChild(infoWrap);
        row.appendChild(openBtn);
        importResultListEl.appendChild(row);
      }
    }
  }

  async function inspectBundleSource(payload) {
    setImportError("");
    state.lastImportResult = null;
    renderImportResult();
    setUploadProgress(true, 100, tr("sessionTransfer.inspecting", "正在校验并解析归档…"));
    try {
      const info = await requestJson(apiFetch, "/api/sessions/transfer/inspect", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      state.inspected = info;
      state.selectedImportIds = new Set((info.conversations || []).map((c) => c.id));
      renderImportPreview();
    } catch (err) {
      state.inspected = null;
      state.selectedImportIds.clear();
      renderImportPreview();
      setImportError(err?.message || tr("sessionTransfer.inspectFailed", "解析会话包失败"));
    } finally {
      setUploadProgress(false);
    }
  }

  async function handleFileSelected(file) {
    if (!file || state.uploadBusy) return;
    if (!String(file.name || "").toLowerCase().endsWith(".zip")) {
      setImportError(tr("sessionTransfer.invalidFileType", "请选择 .agysess.zip 或 .zip 格式的会话归档文件"));
      return;
    }
    setImportError("");
    state.uploadBusy = true;
    state.inspected = null;
    state.lastImportResult = null;
    renderImportPreview();
    renderImportResult();
    updateImportSubmitState();

    try {
      const totalChunks = Math.max(1, Math.ceil(file.size / UPLOAD_CHUNK_BYTES));
      let uploadId = "";
      for (let i = 0; i < totalChunks; i += 1) {
        const pct = Math.round(((i + 0.5) / totalChunks) * 100);
        setUploadProgress(
          true,
          pct,
          tr("sessionTransfer.uploadingPct", "正在读取并上传归档 ({pct}%)…", { pct })
        );
        const start = i * UPLOAD_CHUNK_BYTES;
        const slice = file.slice(start, Math.min(file.size, start + UPLOAD_CHUNK_BYTES));
        const buf = await slice.arrayBuffer();
        const base64 = arrayBufferToBase64(buf);
        const res = await requestJson(apiFetch, "/api/sessions/transfer/upload-chunk", {
          method: "POST",
          body: JSON.stringify({
            uploadId,
            chunkIndex: i,
            totalChunks,
            base64,
            filename: file.name,
          }),
        });
        uploadId = res.uploadId;
      }
      await inspectBundleSource({ uploadId });
    } catch (err) {
      setUploadProgress(false);
      setImportError(err?.message || tr("sessionTransfer.inspectFailed", "上传或解析归档失败"));
    } finally {
      state.uploadBusy = false;
      updateImportSubmitState();
    }
  }

  async function handleImportSubmit() {
    if (!state.inspected || state.importBusy) return;
    const selectedIds = Array.from(state.selectedImportIds);
    if (selectedIds.length === 0) {
      onToast?.(tr("sessionTransfer.selectAtLeastOne", "请至少选择一条会话"), "info");
      return;
    }
    state.importBusy = true;
    setImportError("");
    updateImportSubmitState();
    try {
      const payload = {
        uploadId: state.inspected.uploadId || "",
        filePath: state.inspected.filePath || "",
        selectedIds,
        conflictPolicy: conflictPolicySelect?.value || "clone",
        targetProjectMode: targetProjectModeSelect?.value || "auto",
        targetProjectId: targetProjectSelect?.value || "",
        customFolderPath: String(customFolderInput?.value || "").trim(),
      };
      const res = await requestJson(apiFetch, "/api/sessions/transfer/import", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      state.lastImportResult = res;
      renderImportResult();
      onToast?.(
        tr("sessionTransfer.importSuccessTitle", "已成功导入 {count} 条会话", {
          count: res.imported?.length || 0,
        }),
        "success"
      );
      onImported?.(res);
      // Refresh export catalog in background so newly imported chats appear
      void loadCatalog();
    } catch (err) {
      setImportError(err?.message || tr("sessionTransfer.importFailed", "导入会话失败"));
      onToast?.(err?.message || tr("sessionTransfer.importFailed", "导入会话失败"), "error");
    } finally {
      state.importBusy = false;
      updateImportSubmitState();
    }
  }

  function resetImportState() {
    state.inspected = null;
    state.selectedImportIds.clear();
    state.lastImportResult = null;
    setImportError("");
    setUploadProgress(false);
    if (localPathInput) localPathInput.value = "";
    renderImportPreview();
    renderImportResult();
  }

  function openModal(initialTab = "export") {
    if (!modalEl) return;
    state.open = true;
    state.activeTab = initialTab === "import" ? "import" : "export";
    modalEl.hidden = false;
    renderTabs();
    renderBrainModeUi();
    renderExportResult();
    renderImportPreview();
    renderImportResult();
    void loadCatalog();
  }

  function closeModal() {
    if (!modalEl) return;
    state.open = false;
    modalEl.hidden = true;
  }

  // Event wiring
  bind(triggerNavBtn, "click", () => openModal("export"));
  bind(triggerHubBtn, "click", () => openModal("export"));
  closeEls.forEach((el) => bind(el, "click", closeModal));

  tabBtns.forEach((btn) => {
    bind(btn, "click", () => {
      state.activeTab = btn.getAttribute("data-st-tab") === "import" ? "import" : "export";
      renderTabs();
    });
  });

  bind(searchInputEl, "input", () => {
    state.searchQuery = String(searchInputEl.value || "");
    renderExportList();
  });
  bind(projectFilterEl, "change", () => {
    state.projectFilter = String(projectFilterEl.value || "");
    renderExportList();
  });
  bind(selectCurrentBtn, "click", () => {
    const curId = typeof getCurrentConvId === "function" ? String(getCurrentConvId() || "").trim() : "";
    if (!curId || !state.conversations.some((c) => c.id === curId)) {
      onToast?.(tr("sessionTransfer.currentNotInList", "当前会话未在可导出列表中"), "info");
      return;
    }
    state.selectedExportIds.clear();
    state.selectedExportIds.add(curId);
    renderExportList();
  });
  bind(selectAllBtn, "click", () => {
    for (const c of getFilteredConversations()) state.selectedExportIds.add(c.id);
    renderExportList();
  });
  bind(clearSelectBtn, "click", () => {
    state.selectedExportIds.clear();
    renderExportList();
  });

  brainModeBtns.forEach((btn) => {
    bind(btn, "click", () => {
      const m = btn.getAttribute("data-st-brain-mode");
      if (m === "standard" || m === "full" || m === "slim") {
        state.brainMode = m;
        renderBrainModeUi();
      }
    });
  });
  bind(includeSubagentsCheck, "change", () => {
    state.includeSubagents = Boolean(includeSubagentsCheck.checked);
  });
  bind(exportSubmitBtn, "click", () => void handleExportSubmit());
  bind(downloadExportBtn, "click", () => void triggerExportDownload(state.lastExport));
  bind(openExportFolderBtn, "click", async () => {
    if (!state.lastExport?.exportId) return;
    try {
      await requestJson(apiFetch, "/api/sessions/transfer/open-export", {
        method: "POST",
        body: JSON.stringify({ exportId: state.lastExport.exportId }),
      });
      onToast?.(tr("sessionTransfer.openFolderSuccess", "已打开导出文件所在目录"), "success");
    } catch (err) {
      onToast?.(err?.message || tr("sessionTransfer.openFolderFailed", "无法打开导出目录"), "error");
    }
  });

  bind(chooseFileBtn, "click", () => fileInputEl?.click());
  bind(fileInputEl, "change", () => {
    const file = fileInputEl.files?.[0];
    fileInputEl.value = "";
    if (file) void handleFileSelected(file);
  });
  if (dropzoneEl) {
    bind(dropzoneEl, "dragover", (e) => {
      e.preventDefault();
      dropzoneEl.classList.add("is-dragover");
    });
    bind(dropzoneEl, "dragleave", () => {
      dropzoneEl.classList.remove("is-dragover");
    });
    bind(dropzoneEl, "drop", (e) => {
      e.preventDefault();
      dropzoneEl.classList.remove("is-dragover");
      const file = e.dataTransfer?.files?.[0];
      if (file) void handleFileSelected(file);
    });
  }
  bind(inspectPathBtn, "click", () => {
    const rawPath = String(localPathInput?.value || "").trim();
    if (!rawPath) return;
    void inspectBundleSource({ filePath: rawPath });
  });
  bind(localPathInput, "keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const rawPath = String(localPathInput.value || "").trim();
      if (rawPath) void inspectBundleSource({ filePath: rawPath });
    }
  });
  bind(targetProjectModeSelect, "change", syncTargetProjectInputsVisibility);
  bind(importResetBtn, "click", resetImportState);
  bind(importSubmitBtn, "click", () => void handleImportSubmit());

  if (typeof document !== "undefined") {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && state.open) {
        e.preventDefault();
        closeModal();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    cleanups.push(() => document.removeEventListener("keydown", onKeyDown));
  }

  return {
    open: openModal,
    close: closeModal,
    setTranslator(nextT) {
      translator = nextT;
      if (state.open) {
        renderBrainModeUi();
        renderProjectFilterOptions();
        renderExportList();
        renderExportResult();
        renderImportPreview();
        renderImportResult();
      }
    },
    destroy() {
      cleanups.forEach((fn) => {
        try { fn(); } catch { /* ignore */ }
      });
    },
  };
}
