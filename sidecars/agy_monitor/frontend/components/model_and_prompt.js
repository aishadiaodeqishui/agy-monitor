/**
 * System prompt rules selector (builtin presets, custom .md import with security
 * feedback, custom preset management modal + quick actions, and ? help modal).
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const RULES_MAX_BYTES = 24000;
const OVERWRITE_PREF_KEY = "agy_monitor_prompt_overwrite_same_file";
const CONFIRM_ARM_MS = 3500;

function translate(tFn, key, fallback, vars) {
  let raw = typeof tFn === "function" ? tFn(key, vars) : "";
  if (!raw || raw === key) raw = fallback;
  if (!vars) return raw;
  return String(raw).replace(/\{\{?(\w+)\}?\}/g, (_, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : ""
  );
}

function isEnglishLocale(tFn) {
  if (typeof tFn?.getLang === "function") return tFn.getLang() === "en";
  if (typeof tFn?.lang === "string") return tFn.lang === "en";
  return typeof document !== "undefined" && document.documentElement?.lang === "en";
}

function readStoredOverwritePref() {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(OVERWRITE_PREF_KEY) === "1";
  } catch {
    return false;
  }
}

function writeStoredOverwritePref(enabled) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(OVERWRITE_PREF_KEY, enabled ? "1" : "0");
    }
  } catch {
    // Ignore storage restriction errors in sandboxed webviews
  }
}

async function requestJson(apiFetch, url, options) {
  const fetcher =
    typeof apiFetch === "function"
      ? apiFetch
      : typeof window !== "undefined" && typeof window.sidecar?.fetch === "function"
        ? window.sidecar.fetch
        : null;
  if (!fetcher) {
    throw new Error("window.sidecar.fetch is unavailable");
  }
  const res = await fetcher(url, options);
  if (res && typeof res.json === "function") {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.reason || data?.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }
  return res ?? {};
}

function createIconSvg(pathD, size = 12) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", pathD);
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.35");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.appendChild(path);
  return svg;
}

function formatPresetTimestamp(ts) {
  const ms = Number(ts);
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatPresetBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${Math.round(n)} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

function normalizePrompt(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id || "").trim();
  if (!id) return null;
  const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : 0;
  const updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : createdAt;
  const content = typeof raw.content === "string" ? raw.content : "";
  const bytes = Number.isFinite(Number(raw.bytes)) && Number(raw.bytes) > 0
    ? Number(raw.bytes)
    : content
      ? (typeof TextEncoder !== "undefined" ? new TextEncoder().encode(content).length : content.length)
      : 0;
  return {
    id,
    group: String(raw.group || (raw.builtin === false ? "custom" : "preset")),
    name: String(raw.name || id),
    nameEn: raw.nameEn ? String(raw.nameEn) : "",
    description: String(raw.description || raw.desc || ""),
    descriptionEn: raw.descriptionEn ? String(raw.descriptionEn) : "",
    filename: raw.filename ? String(raw.filename) : "",
    content,
    bytes,
    createdAt,
    updatedAt,
    tokens: Math.max(0, Number(raw.rulesTokens ?? raw.tokens ?? 0)),
    builtin: raw.builtin !== false,
    placeholder: Boolean(raw.placeholder),
  };
}

/**
 * Mounts prompt rules dropdown, .md importer, custom preset management modal,
 * and ? security help modal.
 */
export function createModelAndPrompt({
  apiFetch,
  t,
  onPromptChanged,
  onToast,
} = {}) {
  const promptSelector = document.getElementById("promptSelector");
  const promptBtn = document.getElementById("promptSelectBtn");
  const promptDropdown = document.getElementById("promptDropdown");
  const promptActiveNameEl = document.getElementById("promptActiveName");
  const promptActiveTokensEl = document.getElementById("promptActiveTokens");
  const promptImportBtn = document.getElementById("promptImportBtn");
  const promptManageBtn = document.getElementById("promptManageBtn");
  const promptManageCountEl = document.getElementById("promptManageCount");
  const promptMdInput = document.getElementById("promptMdInput");
  const promptHelpBtn = document.getElementById("promptHelpBtn");
  const promptImportStatusEl = document.getElementById("promptImportStatus");
  const promptHelpModal = document.getElementById("promptHelpModal");

  const promptManageModal = document.getElementById("promptManageModal");
  const promptManageTotalBadge = document.getElementById("promptManageTotalBadge");
  const promptOverwriteToggle = document.getElementById("promptOverwriteToggle");
  const promptManageImportBtn = document.getElementById("promptManageImportBtn");
  const promptClearUnusedBtn = document.getElementById("promptClearUnusedBtn");
  const promptManageList = document.getElementById("promptManageList");
  const promptManageStorageWrap = document.getElementById("promptManageStorageWrap");
  const promptManageStoragePath = document.getElementById("promptManageStoragePath");

  let translator = t;
  let prompts = [];
  let activePromptId = "official";
  let customPresetsFile = "";
  let overwriteSameFile = readStoredOverwritePref();
  let isSavingPrompt = false;
  let statusHideTimer = null;

  let armedDeleteKey = "";
  let armedDeleteTimer = null;
  let armedClearUnused = false;
  let armedClearTimer = null;
  let editingPresetId = "";
  const previewPresetIds = new Set();
  const cleanups = [];

  const tr = (key, fallback, vars) => translate(translator, key, fallback, vars);

  if (promptOverwriteToggle) {
    promptOverwriteToggle.checked = overwriteSameFile;
  }

  function clearArmedDelete() {
    armedDeleteKey = "";
    if (armedDeleteTimer) {
      clearTimeout(armedDeleteTimer);
      armedDeleteTimer = null;
    }
  }

  function clearArmedUnused() {
    armedClearUnused = false;
    if (armedClearTimer) {
      clearTimeout(armedClearTimer);
      armedClearTimer = null;
    }
  }

  function getCustomPresetsSorted() {
    return prompts
      .filter((p) => p.group === "custom" || p.builtin === false)
      .slice()
      .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  }

  function getUnusedCustomPresets() {
    return getCustomPresetsSorted().filter((p) => p.id !== activePromptId);
  }

  function getLocalizedPromptText(item) {
    const en = isEnglishLocale(translator);
    let desc = en && item.descriptionEn ? item.descriptionEn : item.description;
    if (!desc && (item.group === "custom" || item.builtin === false)) {
      const parts = [];
      if (item.filename) parts.push(item.filename);
      const stamp = formatPresetTimestamp(item.updatedAt || item.createdAt);
      if (stamp) parts.push(stamp);
      desc = parts.join(" · ");
    }
    return {
      name: en && item.nameEn ? item.nameEn : item.name,
      desc,
    };
  }

  function showInlineStatus(message, level = "info", autoHideMs = 0) {
    if (!promptImportStatusEl) return;
    if (statusHideTimer) {
      clearTimeout(statusHideTimer);
      statusHideTimer = null;
    }
    if (!message) {
      promptImportStatusEl.hidden = true;
      promptImportStatusEl.textContent = "";
      promptImportStatusEl.className = "inline-feedback";
      return;
    }
    const levelClass =
      level === "blocked"
        ? "is-blocked"
        : level === "error"
          ? "is-error"
          : level === "warning"
            ? "is-warning"
            : level === "success"
              ? "is-success"
              : "";
    promptImportStatusEl.className = `inline-feedback ${levelClass}`.trim();
    promptImportStatusEl.textContent = message;
    promptImportStatusEl.hidden = false;

    if (autoHideMs > 0) {
      statusHideTimer = setTimeout(() => {
        if (promptImportStatusEl) promptImportStatusEl.hidden = true;
      }, autoHideMs);
    }
  }

  function setPromptDropdownOpen(open) {
    if (!promptDropdown || !promptSelector || !promptBtn) return;
    if (!open && armedDeleteKey.startsWith("dropdown:")) {
      clearArmedDelete();
    }
    promptDropdown.hidden = !open;
    promptSelector.classList.toggle("is-open", open);
    promptBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      renderPromptOptions();
    }
  }

  function renderManageCounters() {
    const customList = getCustomPresetsSorted();
    const count = customList.length;
    if (promptManageCountEl) {
      promptManageCountEl.textContent = String(count);
      promptManageCountEl.hidden = count === 0;
    }
    if (promptManageTotalBadge) {
      promptManageTotalBadge.textContent = tr("promptManage.countUnit", "{count} 项", { count });
    }
    if (promptClearUnusedBtn) {
      const unusedCount = getUnusedCustomPresets().length;
      promptClearUnusedBtn.disabled = unusedCount === 0 || isSavingPrompt;
      promptClearUnusedBtn.classList.toggle("is-armed", armedClearUnused && unusedCount > 0);
      promptClearUnusedBtn.textContent =
        armedClearUnused && unusedCount > 0
          ? tr("promptManage.clearUnusedConfirm", "确认清理 {count} 项?", { count: unusedCount })
          : tr("promptManage.clearUnused", "清理未启用");
    }
    if (promptManageStorageWrap && promptManageStoragePath) {
      if (customPresetsFile) {
        promptManageStoragePath.textContent = customPresetsFile;
        promptManageStoragePath.title = customPresetsFile;
        promptManageStorageWrap.hidden = false;
      } else {
        promptManageStorageWrap.hidden = true;
      }
    }
  }

  function renderPromptTrigger() {
    const active = prompts.find((p) => p.id === activePromptId) || prompts[0] || null;
    if (!active) {
      if (promptActiveNameEl) promptActiveNameEl.textContent = tr("prompt.noPresets", "暂无可用规则预设");
      if (promptActiveTokensEl) promptActiveTokensEl.textContent = "+0";
      renderManageCounters();
      return;
    }
    const { name } = getLocalizedPromptText(active);
    if (promptActiveNameEl) {
      promptActiveNameEl.textContent = name;
      promptActiveNameEl.title = name;
    }
    if (promptActiveTokensEl) {
      promptActiveTokensEl.textContent = `+${Math.round(active.tokens).toLocaleString("en-US")}`;
    }
    renderManageCounters();
  }

  function syncAllViews() {
    renderPromptTrigger();
    renderPromptOptions();
    if (promptManageModal && !promptManageModal.hidden) {
      renderManageModalList();
    }
  }

  async function selectPromptPreset(item) {
    if (!item || isSavingPrompt) return;
    setPromptDropdownOpen(false);
    if (item.id === activePromptId) return;

    const prevId = activePromptId;
    activePromptId = item.id;
    syncAllViews();

    isSavingPrompt = true;
    try {
      const resp = await requestJson(apiFetch, "/api/prompts/select", {
        method: "POST",
        body: JSON.stringify({ presetId: item.id }),
      });
      if (resp?.ok === false || resp?.blocked) {
        throw new Error(resp.reason || resp.error || "select failed");
      }
      if (typeof resp?.rulesTokens === "number") {
        item.tokens = Math.max(0, resp.rulesTokens);
      }
      activePromptId = resp?.activePromptId || item.id;
      syncAllViews();

      const { name } = getLocalizedPromptText(item);
      showInlineStatus("");
      onPromptChanged?.(resp);
      onToast?.(tr("prompt.selectedToast", "已切换全局规则预设：{name}（下轮对话生效）", { name }), "success");
    } catch (err) {
      activePromptId = prevId;
      syncAllViews();
      const msg = err?.message || tr("prompt.selectFailed", "切换规则预设失败");
      showInlineStatus(msg, "error", 5000);
      onToast?.(tr("prompt.selectFailed", "切换规则预设失败"), "error");
    } finally {
      isSavingPrompt = false;
      renderManageCounters();
    }
  }

  async function renameCustomPreset(item, rawNextName) {
    if (!item || isSavingPrompt) return;
    const nextName = String(rawNextName ?? "").trim();
    if (!nextName) {
      const msg = tr("prompt.renameEmpty", "预设名称不能为空");
      onToast?.(msg, "error");
      return;
    }
    if (nextName === item.name) {
      editingPresetId = "";
      syncAllViews();
      return;
    }

    isSavingPrompt = true;
    renderManageCounters();
    try {
      const resp = await requestJson(apiFetch, "/api/prompts/rename", {
        method: "POST",
        body: JSON.stringify({ presetId: item.id, name: nextName }),
      });
      if (resp?.ok === false) {
        throw new Error(resp.reason || resp.error || "rename failed");
      }
      if (Array.isArray(resp?.prompts)) {
        prompts = resp.prompts.map(normalizePrompt).filter(Boolean);
      } else if (resp?.preset) {
        const updated = normalizePrompt(resp.preset);
        const idx = prompts.findIndex((p) => p.id === item.id);
        if (updated && idx >= 0) prompts[idx] = updated;
      } else {
        item.name = nextName;
      }
      editingPresetId = "";
      syncAllViews();
      onPromptChanged?.(resp);
      onToast?.(tr("prompt.renameSuccess", "已重命名自定义规则：{name}", { name: nextName }), "success");
    } catch (err) {
      const msg = err?.message || tr("prompt.renameFailed", "重命名自定义规则失败");
      showInlineStatus(msg, "error", 5000);
      onToast?.(msg, "error");
    } finally {
      isSavingPrompt = false;
      renderManageCounters();
    }
  }

  async function deleteCustomPreset(item) {
    if (!item || isSavingPrompt) return;
    clearArmedDelete();
    clearArmedUnused();

    isSavingPrompt = true;
    renderManageCounters();
    try {
      const resp = await requestJson(apiFetch, "/api/prompts/delete", {
        method: "POST",
        body: JSON.stringify({ presetId: item.id }),
      });
      if (resp?.ok === false) {
        throw new Error(resp.reason || resp.error || "delete failed");
      }
      if (Array.isArray(resp?.prompts)) {
        prompts = resp.prompts.map(normalizePrompt).filter(Boolean);
      } else {
        prompts = prompts.filter((p) => p.id !== item.id);
      }
      if (resp?.activePromptId) {
        activePromptId = String(resp.activePromptId);
      } else if (activePromptId === item.id) {
        activePromptId = prompts[0]?.id || "official";
      }
      if (editingPresetId === item.id) editingPresetId = "";
      previewPresetIds.delete(item.id);
      syncAllViews();

      const { name } = getLocalizedPromptText(item);
      const toastMsg = resp?.fallbackToOfficial
        ? tr("prompt.deleteFallbackToast", "已删除「{name}」，并自动切回官方原版", { name })
        : tr("prompt.deleteSuccess", "已删除自定义规则：{name}", { name });
      showInlineStatus(toastMsg, "success", 5000);
      onToast?.(toastMsg, "success");
      onPromptChanged?.(resp);
    } catch (err) {
      const msg = err?.message || tr("prompt.deleteFailed", "删除自定义规则失败");
      showInlineStatus(msg, "error", 5000);
      onToast?.(msg, "error");
    } finally {
      isSavingPrompt = false;
      syncAllViews();
    }
  }

  async function clearUnusedCustomPresets() {
    if (isSavingPrompt) return;
    const unused = getUnusedCustomPresets();
    if (unused.length === 0) {
      onToast?.(tr("promptManage.clearUnusedEmpty", "没有可清理的未启用自定义预设"), "info");
      return;
    }
    if (!armedClearUnused) {
      clearArmedDelete();
      armedClearUnused = true;
      armedClearTimer = setTimeout(() => {
        clearArmedUnused();
        renderManageCounters();
      }, CONFIRM_ARM_MS);
      renderManageCounters();
      return;
    }

    clearArmedUnused();
    isSavingPrompt = true;
    renderManageCounters();
    try {
      const resp = await requestJson(apiFetch, "/api/prompts/delete", {
        method: "POST",
        body: JSON.stringify({ clearUnused: true }),
      });
      if (resp?.ok === false) {
        throw new Error(resp.reason || resp.error || "clear unused failed");
      }
      const deletedCount = Number(resp?.deletedCount ?? unused.length);
      if (Array.isArray(resp?.prompts)) {
        prompts = resp.prompts.map(normalizePrompt).filter(Boolean);
      } else {
        const deletedSet = new Set(Array.isArray(resp?.deletedIds) ? resp.deletedIds : unused.map((p) => p.id));
        prompts = prompts.filter((p) => !deletedSet.has(p.id));
      }
      if (resp?.activePromptId) {
        activePromptId = String(resp.activePromptId);
      }
      if (editingPresetId && !prompts.some((p) => p.id === editingPresetId)) {
        editingPresetId = "";
      }
      for (const id of [...previewPresetIds]) {
        if (!prompts.some((p) => p.id === id)) previewPresetIds.delete(id);
      }
      syncAllViews();

      const msg = tr("promptManage.clearUnusedSuccess", "已清理 {count} 项未启用的自定义预设", {
        count: deletedCount,
      });
      showInlineStatus(msg, "success", 5000);
      onToast?.(msg, "success");
      onPromptChanged?.(resp);
    } catch (err) {
      const msg = err?.message || tr("prompt.deleteFailed", "删除自定义规则失败");
      showInlineStatus(msg, "error", 5000);
      onToast?.(msg, "error");
    } finally {
      isSavingPrompt = false;
      syncAllViews();
    }
  }

  function handleDeleteTrigger(scope, item) {
    const key = `${scope}:${item.id}`;
    if (armedDeleteKey === key) {
      deleteCustomPreset(item);
      return;
    }
    clearArmedUnused();
    clearArmedDelete();
    armedDeleteKey = key;
    armedDeleteTimer = setTimeout(() => {
      clearArmedDelete();
      syncAllViews();
    }, CONFIRM_ARM_MS);
    syncAllViews();
  }

  function renderPromptOptions() {
    if (!promptDropdown) return;
    promptDropdown.innerHTML = "";

    if (prompts.length === 0) {
      const empty = document.createElement("div");
      empty.className = "favorite-add-empty";
      empty.textContent = tr("prompt.noPresets", "暂无可用规则预设");
      promptDropdown.appendChild(empty);
      return;
    }

    const customItems = getCustomPresetsSorted();
    const builtinItems = prompts.filter((p) => p.group !== "custom" && p.builtin !== false);

    const groups = [];
    if (customItems.length > 0) {
      groups.push({
        kind: "custom",
        title: `${tr("prompt.groupCustom", "已导入自定义规则")} (${customItems.length})`,
        items: customItems,
      });
    }
    if (builtinItems.length > 0) {
      groups.push({
        kind: "builtin",
        title: tr("prompt.groupBuiltin", "内置预设"),
        items: builtinItems,
      });
    }

    groups.forEach((group) => {
      const groupHead = document.createElement("div");
      groupHead.className = "prompt-group-header";

      const groupLabel = document.createElement("div");
      groupLabel.className = "prompt-group-label";
      groupLabel.textContent = group.title;
      groupHead.appendChild(groupLabel);

      if (group.kind === "custom") {
        const manageLink = document.createElement("button");
        manageLink.type = "button";
        manageLink.className = "prompt-group-manage-link";
        manageLink.textContent = tr("prompt.manageBtn", "管理");
        manageLink.addEventListener("click", (e) => {
          e.stopPropagation();
          openManageModal();
        });
        groupHead.appendChild(manageLink);
      }

      promptDropdown.appendChild(groupHead);

      group.items.forEach((item) => {
        const isCurrent = item.id === activePromptId;
        const { name, desc } = getLocalizedPromptText(item);

        const optBtn = document.createElement("button");
        optBtn.type = "button";
        optBtn.className = `prompt-option${isCurrent ? " is-active" : ""}`;
        optBtn.setAttribute("role", "option");
        optBtn.setAttribute("aria-selected", String(isCurrent));
        optBtn.dataset.promptId = item.id;

        const main = document.createElement("span");
        main.className = "prompt-option-main";

        const indicator = document.createElement("span");
        indicator.className = "prompt-option-indicator";

        const texts = document.createElement("span");
        texts.className = "prompt-option-texts";

        const nameSpan = document.createElement("span");
        nameSpan.className = "prompt-option-name";
        nameSpan.textContent = name;
        nameSpan.title = desc ? `${name} — ${desc}` : name;

        const descSpan = document.createElement("span");
        descSpan.className = "prompt-option-desc";
        descSpan.textContent = desc;

        texts.appendChild(nameSpan);
        if (desc) texts.appendChild(descSpan);
        main.appendChild(indicator);
        main.appendChild(texts);

        const right = document.createElement("span");
        right.className = "prompt-option-right";

        if (group.kind === "custom") {
          const badge = document.createElement("span");
          badge.className = "prompt-option-badge";
          badge.textContent = ".md";
          right.appendChild(badge);
        }

        const tokensSpan = document.createElement("span");
        tokensSpan.className = "prompt-option-tokens";
        tokensSpan.textContent = `+${Math.round(item.tokens).toLocaleString("en-US")}`;
        right.appendChild(tokensSpan);

        optBtn.appendChild(main);
        optBtn.appendChild(right);

        optBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          selectPromptPreset(item);
        });

        if (group.kind !== "custom") {
          promptDropdown.appendChild(optBtn);
          return;
        }

        const wrap = document.createElement("div");
        wrap.className = `prompt-option-wrap${isCurrent ? " is-active" : ""}`;
        wrap.dataset.promptWrapId = item.id;
        wrap.appendChild(optBtn);

        const actions = document.createElement("div");
        actions.className = "prompt-option-actions";

        const renameBtn = document.createElement("button");
        renameBtn.type = "button";
        renameBtn.className = "prompt-option-act";
        renameBtn.dataset.promptRenameId = item.id;
        const renameTitle = tr("prompt.renamePreset", "重命名自定义规则");
        renameBtn.title = renameTitle;
        renameBtn.setAttribute("aria-label", renameTitle);
        renameBtn.appendChild(createIconSvg("M11.4 2.6a1.5 1.5 0 0 1 2.1 2.1L6 12.2l-3 .8.8-3 7.6-7.4Z", 11));
        renameBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openManageModal({ editPresetId: item.id });
        });

        const deleteKey = `dropdown:${item.id}`;
        const isArmed = armedDeleteKey === deleteKey;
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = `prompt-option-act is-danger${isArmed ? " is-armed" : ""}`;
        delBtn.dataset.promptDeleteId = item.id;
        const delTitle = tr("prompt.deletePreset", "删除自定义规则");
        delBtn.title = delTitle;
        delBtn.setAttribute("aria-label", delTitle);
        if (isArmed) {
          delBtn.textContent = tr("prompt.confirmDeleteShort", "确认?");
        } else {
          delBtn.appendChild(
            createIconSvg("M3.2 4.5h9.6M6.2 4.5V3.1a.8.8 0 0 1 .8-.8h2a.8.8 0 0 1 .8.8v1.4M4.8 4.5l.5 8.2a1 1 0 0 0 1 .9h3.4a1 1 0 0 0 1-.9l.5-8.2", 11)
          );
        }
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          handleDeleteTrigger("dropdown", item);
        });

        actions.appendChild(renameBtn);
        actions.appendChild(delBtn);
        wrap.appendChild(actions);
        promptDropdown.appendChild(wrap);
      });
    });
  }

  function renderManageModalList() {
    if (!promptManageList) return;
    renderManageCounters();
    promptManageList.innerHTML = "";

    const customItems = getCustomPresetsSorted();
    if (customItems.length === 0) {
      const empty = document.createElement("div");
      empty.className = "prompt-manage-empty";
      empty.textContent = tr(
        "promptManage.empty",
        "暂无已导入的自定义规则预设，点击上方「导入 .md」即可添加。"
      );
      promptManageList.appendChild(empty);
      return;
    }

    customItems.forEach((item) => {
      const isCurrent = item.id === activePromptId;
      const isEditing = editingPresetId === item.id;
      const isPreviewOpen = previewPresetIds.has(item.id);
      const isArmed = armedDeleteKey === `modal:${item.id}`;

      const card = document.createElement("div");
      card.className = `prompt-manage-item${isCurrent ? " is-active" : ""}`;
      card.dataset.managePresetId = item.id;

      const head = document.createElement("div");
      head.className = "prompt-manage-item-head";

      if (isEditing) {
        const editForm = document.createElement("div");
        editForm.className = "prompt-rename-row";

        const input = document.createElement("input");
        input.type = "text";
        input.className = "prompt-rename-input";
        input.maxLength = 64;
        input.value = item.name;
        input.placeholder = tr("promptManage.renamePlaceholder", "输入新的预设名称");
        input.dataset.renameInputId = item.id;

        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "prompt-manage-act-btn is-primary";
        saveBtn.dataset.renameSaveId = item.id;
        saveBtn.textContent = tr("promptManage.saveBtn", "保存");
        saveBtn.addEventListener("click", () => renameCustomPreset(item, input.value));

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "prompt-manage-act-btn";
        cancelBtn.dataset.renameCancelId = item.id;
        cancelBtn.textContent = tr("promptManage.cancelBtn", "取消");
        cancelBtn.addEventListener("click", () => {
          editingPresetId = "";
          renderManageModalList();
        });

        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            renameCustomPreset(item, input.value);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            editingPresetId = "";
            renderManageModalList();
          }
        });

        editForm.appendChild(input);
        editForm.appendChild(saveBtn);
        editForm.appendChild(cancelBtn);
        head.appendChild(editForm);

        setTimeout(() => {
          input.focus?.();
          input.select?.();
        }, 0);
      } else {
        const titleWrap = document.createElement("div");
        titleWrap.className = "prompt-manage-item-title-wrap";

        const nameEl = document.createElement("span");
        nameEl.className = "prompt-manage-item-name";
        nameEl.textContent = item.name;
        nameEl.title = item.name;
        titleWrap.appendChild(nameEl);

        if (isCurrent) {
          const activeTag = document.createElement("span");
          activeTag.className = "prompt-manage-active-tag";
          activeTag.textContent = tr("promptManage.activeBadge", "当前生效");
          titleWrap.appendChild(activeTag);
        }
        head.appendChild(titleWrap);
      }

      const badges = document.createElement("div");
      badges.className = "prompt-manage-item-badges";

      const tokPill = document.createElement("span");
      tokPill.className = "prompt-manage-stat-pill";
      tokPill.textContent = `+${Math.round(item.tokens).toLocaleString("en-US")} tok`;
      badges.appendChild(tokPill);

      const sizeText = formatPresetBytes(item.bytes);
      if (sizeText) {
        const sizePill = document.createElement("span");
        sizePill.className = "prompt-manage-stat-pill";
        sizePill.textContent = sizeText;
        badges.appendChild(sizePill);
      }
      head.appendChild(badges);
      card.appendChild(head);

      const meta = document.createElement("div");
      meta.className = "prompt-manage-item-meta";
      const metaParts = [];
      if (item.filename) metaParts.push(item.filename);
      const tsText = formatPresetTimestamp(item.updatedAt || item.createdAt);
      if (tsText) metaParts.push(tsText);
      meta.textContent = metaParts.join(" · ");
      card.appendChild(meta);

      const actions = document.createElement("div");
      actions.className = "prompt-manage-item-actions";

      if (!isCurrent) {
        const useBtn = document.createElement("button");
        useBtn.type = "button";
        useBtn.className = "prompt-manage-act-btn is-primary";
        useBtn.dataset.manageUseId = item.id;
        useBtn.textContent = tr("promptManage.usePreset", "设为当前");
        useBtn.addEventListener("click", () => selectPromptPreset(item));
        actions.appendChild(useBtn);
      }

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = `prompt-manage-act-btn${isPreviewOpen ? " is-active" : ""}`;
      previewBtn.dataset.managePreviewId = item.id;
      previewBtn.textContent = isPreviewOpen
        ? tr("promptManage.previewHide", "收起预览")
        : tr("promptManage.previewShow", "预览内容");
      previewBtn.addEventListener("click", () => {
        if (previewPresetIds.has(item.id)) {
          previewPresetIds.delete(item.id);
        } else {
          previewPresetIds.add(item.id);
        }
        renderManageModalList();
      });
      actions.appendChild(previewBtn);

      if (!isEditing) {
        const renameBtn = document.createElement("button");
        renameBtn.type = "button";
        renameBtn.className = "prompt-manage-act-btn";
        renameBtn.dataset.manageRenameId = item.id;
        renameBtn.textContent = tr("promptManage.renameBtn", "重命名");
        renameBtn.addEventListener("click", () => {
          clearArmedDelete();
          clearArmedUnused();
          editingPresetId = item.id;
          renderManageModalList();
        });
        actions.appendChild(renameBtn);
      }

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = `prompt-manage-act-btn is-danger${isArmed ? " is-armed" : ""}`;
      delBtn.dataset.manageDeleteId = item.id;
      delBtn.textContent = isArmed
        ? tr("promptManage.confirmDeleteBtn", "确认删除?")
        : tr("promptManage.deleteBtn", "删除");
      delBtn.addEventListener("click", () => handleDeleteTrigger("modal", item));
      actions.appendChild(delBtn);

      card.appendChild(actions);

      if (isPreviewOpen) {
        const pre = document.createElement("pre");
        pre.className = "prompt-manage-preview";
        pre.dataset.managePreviewBody = item.id;
        pre.textContent = item.content || tr("promptManage.noContent", "（内容为空）");
        card.appendChild(pre);
      }

      promptManageList.appendChild(card);
    });
  }

  function openManageModal({ editPresetId = "" } = {}) {
    if (!promptManageModal) return;
    setPromptDropdownOpen(false);
    closeHelpModal();
    clearArmedDelete();
    clearArmedUnused();
    editingPresetId = editPresetId ? String(editPresetId) : "";
    promptManageModal.hidden = false;
    renderManageModalList();
    if (!editingPresetId) {
      const closeBtn = document.getElementById("promptManageCloseBtn");
      setTimeout(() => closeBtn?.focus?.(), 0);
    }
  }

  function closeManageModal() {
    if (!promptManageModal || promptManageModal.hidden) return;
    clearArmedDelete();
    clearArmedUnused();
    editingPresetId = "";
    promptManageModal.hidden = true;
    promptManageBtn?.focus?.();
  }

  async function handleMdImport(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (!content.trim()) {
        const msg = tr("prompt.importEmpty", "所选 Markdown 文件内容为空");
        showInlineStatus(msg, "error");
        onToast?.(msg, "error");
        return;
      }

      const byteLen = typeof TextEncoder !== "undefined"
        ? new TextEncoder().encode(content).length
        : content.length;
      if (byteLen > RULES_MAX_BYTES) {
        const msg = tr(
          "prompt.importTooLarge",
          "文件超出单文件 24,000 字节 (UTF-8) 上限，请精简后再导入"
        );
        showInlineStatus(msg, "error");
        onToast?.(msg, "error");
        return;
      }

      if (promptImportBtn) promptImportBtn.disabled = true;
      if (promptManageImportBtn) promptManageImportBtn.disabled = true;
      try {
        const resp = await requestJson(apiFetch, "/api/prompts/import", {
          method: "POST",
          body: JSON.stringify({
            filename: file.name,
            content,
            replaceExisting: overwriteSameFile,
          }),
        });

        if (resp?.blocked || resp?.ok === false) {
          const reason = resp?.reason || resp?.error || tr("prompt.importFailed", "导入规则文件失败");
          const msg = tr("prompt.importBlocked", "安全风控已拦截该文件：{reason}", { reason });
          showInlineStatus(msg, "blocked");
          onToast?.(msg, "error");
          return;
        }

        const imported = normalizePrompt(resp?.preset);
        if (Array.isArray(resp?.prompts)) {
          prompts = resp.prompts.map(normalizePrompt).filter(Boolean);
        } else if (imported) {
          const existingIdx = prompts.findIndex((p) => p.id === imported.id);
          if (existingIdx >= 0) {
            prompts[existingIdx] = imported;
          } else {
            prompts.push(imported);
          }
        }
        if (resp?.activePromptId || imported?.id) {
          activePromptId = String(resp?.activePromptId || imported.id);
        }
        syncAllViews();

        const warnings = Array.isArray(resp?.warnings)
          ? resp.warnings.filter(Boolean)
          : resp?.warning
            ? [String(resp.warning)]
            : [];

        if (warnings.length > 0) {
          const msg = tr("prompt.importWarning", "规则已导入（存在提示）：{warning}", {
            warning: warnings.join(" "),
          });
          showInlineStatus(msg, "warning");
          onToast?.(msg, "info");
        } else {
          const presetName = imported ? getLocalizedPromptText(imported).name : file.name;
          const tokenStr = Math.round(imported?.tokens || 0).toLocaleString("en-US");
          const msg = resp?.replaced
            ? tr("prompt.importReplacedSuccess", "已覆盖更新并启用规则预设：{name}（+{tokens} tokens，下轮生效）", {
                name: presetName,
                tokens: tokenStr,
              })
            : tr("prompt.importSuccess", "已导入并写入全局 rules/AGENTS.md：{name}（+{tokens} tokens，下轮生效）", {
                name: presetName,
                tokens: tokenStr,
              });
          showInlineStatus(msg, "success", 6000);
          onToast?.(msg, "success");
        }

        onPromptChanged?.(resp);
      } catch (err) {
        const errData = err?.data || {};
        if (errData.blocked) {
          const msg = tr("prompt.importBlocked", "安全风控已拦截该文件：{reason}", {
            reason: errData.reason || err.message,
          });
          showInlineStatus(msg, "blocked");
          onToast?.(msg, "error");
        } else {
          const msg = err?.message || tr("prompt.importFailed", "导入规则文件失败");
          showInlineStatus(msg, "error");
          onToast?.(msg, "error");
        }
      } finally {
        if (promptImportBtn) promptImportBtn.disabled = false;
        if (promptManageImportBtn) promptManageImportBtn.disabled = false;
      }
    };
    reader.readAsText(file, "UTF-8");
  }

  function openHelpModal() {
    if (!promptHelpModal) return;
    setPromptDropdownOpen(false);
    closeManageModal();
    promptHelpModal.hidden = false;
    const closeBtn = document.getElementById("promptHelpCloseBtn");
    setTimeout(() => closeBtn?.focus?.(), 0);
  }

  function closeHelpModal() {
    if (!promptHelpModal || promptHelpModal.hidden) return;
    promptHelpModal.hidden = true;
    promptHelpBtn?.focus?.();
  }

  if (promptBtn && promptDropdown) {
    const onPromptBtnClick = (e) => {
      e.stopPropagation();
      setPromptDropdownOpen(promptDropdown.hidden);
    };
    promptBtn.addEventListener("click", onPromptBtnClick);
    cleanups.push(() => promptBtn.removeEventListener("click", onPromptBtnClick));
  }

  if (promptImportBtn && promptMdInput) {
    const onImportClick = () => {
      setPromptDropdownOpen(false);
      promptMdInput.click();
    };
    const onFileChange = () => {
      const file = promptMdInput.files && promptMdInput.files[0];
      promptMdInput.value = "";
      if (file) handleMdImport(file);
    };
    promptImportBtn.addEventListener("click", onImportClick);
    promptMdInput.addEventListener("change", onFileChange);
    cleanups.push(() => promptImportBtn.removeEventListener("click", onImportClick));
    cleanups.push(() => promptMdInput.removeEventListener("change", onFileChange));
  }

  if (promptManageImportBtn && promptMdInput) {
    const onManageImportClick = () => {
      promptMdInput.click();
    };
    promptManageImportBtn.addEventListener("click", onManageImportClick);
    cleanups.push(() => promptManageImportBtn.removeEventListener("click", onManageImportClick));
  }

  if (promptManageBtn) {
    const onManageClick = () => openManageModal();
    promptManageBtn.addEventListener("click", onManageClick);
    cleanups.push(() => promptManageBtn.removeEventListener("click", onManageClick));
  }

  if (promptOverwriteToggle) {
    const onOverwriteChange = () => {
      overwriteSameFile = Boolean(promptOverwriteToggle.checked);
      writeStoredOverwritePref(overwriteSameFile);
    };
    promptOverwriteToggle.addEventListener("change", onOverwriteChange);
    cleanups.push(() => promptOverwriteToggle.removeEventListener("change", onOverwriteChange));
  }

  if (promptClearUnusedBtn) {
    const onClearUnusedClick = () => clearUnusedCustomPresets();
    promptClearUnusedBtn.addEventListener("click", onClearUnusedClick);
    cleanups.push(() => promptClearUnusedBtn.removeEventListener("click", onClearUnusedClick));
  }

  if (promptManageModal) {
    promptManageModal.querySelectorAll("[data-manage-modal-close]").forEach((el) => {
      const onCloseClick = () => closeManageModal();
      el.addEventListener("click", onCloseClick);
      cleanups.push(() => el.removeEventListener("click", onCloseClick));
    });
  }

  if (promptHelpBtn) {
    const onHelpClick = () => openHelpModal();
    promptHelpBtn.addEventListener("click", onHelpClick);
    cleanups.push(() => promptHelpBtn.removeEventListener("click", onHelpClick));
  }

  if (promptHelpModal) {
    promptHelpModal.querySelectorAll("[data-modal-close]").forEach((el) => {
      const onCloseClick = () => closeHelpModal();
      el.addEventListener("click", onCloseClick);
      cleanups.push(() => el.removeEventListener("click", onCloseClick));
    });
  }

  const onDocClick = (e) => {
    if (promptSelector && !promptSelector.contains(e.target)) {
      setPromptDropdownOpen(false);
    }
  };

  const onDocKeyDown = (e) => {
    if (e.key !== "Escape") return;
    if (promptManageModal && !promptManageModal.hidden) {
      if (editingPresetId) {
        editingPresetId = "";
        renderManageModalList();
        return;
      }
      closeManageModal();
      return;
    }
    if (promptHelpModal && !promptHelpModal.hidden) {
      closeHelpModal();
      return;
    }
    if (promptDropdown && !promptDropdown.hidden) {
      setPromptDropdownOpen(false);
      promptBtn?.focus?.();
    }
  };

  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onDocKeyDown);
  cleanups.push(() => document.removeEventListener("click", onDocClick));
  cleanups.push(() => document.removeEventListener("keydown", onDocKeyDown));

  syncAllViews();

  return {
    update(prefs) {
      if (!prefs || typeof prefs !== "object") return;
      if (Array.isArray(prefs.prompts)) {
        prompts = prefs.prompts.map(normalizePrompt).filter(Boolean);
      }
      if (prefs.activePromptId) {
        activePromptId = String(prefs.activePromptId);
      }
      if (typeof prefs.customPresetsFile === "string") {
        customPresetsFile = prefs.customPresetsFile.trim();
      }
      syncAllViews();
    },
    setTranslator(nextT) {
      translator = nextT;
      syncAllViews();
    },
    openManageModal,
    closeManageModal,
    destroy() {
      if (statusHideTimer) {
        clearTimeout(statusHideTimer);
        statusHideTimer = null;
      }
      clearArmedDelete();
      clearArmedUnused();
      cleanups.forEach((fn) => fn());
      cleanups.length = 0;
    },
  };
}
