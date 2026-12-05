import {
  normalizeSavePathList,
  normalizeSendSavePathProfiles,
  savePreferences,
} from "../../../shared/prefs.js";
import { getTorrentProfilePassword } from "../../../shared/torrent-profiles.js";

// A client's Save path field in the Send dialog: an editable input with a
// dropdown of that client's previous paths.
//
// The input only ever holds a path the user picked: their last-used one for
// that client, or whatever they type or choose now. The client's default
// (the profile's Save path in Settings, else the client's own download
// folder) is shown as the placeholder and as the first dropdown entry, and
// choosing it empties the input, so nothing is sent and the client decides.

const CLIENT_DIR_TTL_MS = 10 * 60 * 1000;
// Keyed by profile id and URL; survives between dialogs on the same page so
// reopening the dialog doesn't log in to the client again.
const clientDirCache = new Map();

function clientDirKey(profile) {
  return `${profile.id}|${profile.url}`;
}

function cachedClientDir(profile) {
  const hit = clientDirCache.get(clientDirKey(profile));
  if (!hit || typeof hit.dir !== "string") return null;
  if (Date.now() - hit.at > CLIENT_DIR_TTL_MS) return null;
  return hit.dir;
}

// Asks the client for its default download folder. Resolves "" when it
// can't tell; concurrent calls for the same profile share one request.
function fetchClientDir(prefs, profile) {
  const key = clientDirKey(profile);
  const hit = clientDirCache.get(key);
  if (hit?.pending) return hit.pending;
  const pending = browser.runtime
    .sendMessage({
      type: "testConnection",
      client: profile.client,
      url: profile.url,
      username: profile.client === "deluge" ? "" : profile.username || "",
      password: getTorrentProfilePassword(prefs, profile.id),
    })
    .then((result) => {
      const dir =
        result?.ok && typeof result.downloadDir === "string" ? result.downloadDir.trim() : "";
      if (result?.ok) clientDirCache.set(key, { dir, at: Date.now() });
      else clientDirCache.delete(key);
      return dir;
    })
    .catch(() => {
      clientDirCache.delete(key);
      return "";
    });
  clientDirCache.set(key, { pending });
  return pending;
}

// `key` (a profile id, so only [\w-]) makes the element ids unique: one
// field per client panel.
export function savePathFieldHtml(key) {
  const k = String(key).replace(/[^\w-]/g, "");
  return `
      <div class="qbt-modal-field">
        <label class="qbt-modal-label" for="neSendSavePath-${k}">Save path <span class="qbt-modal-label-note">(optional)</span></label>
        <div class="ne-path-combobox" data-path-combo="${k}">
          <input type="text" id="neSendSavePath-${k}" class="qbt-modal-input ne-path-combobox__input" data-path-input role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="neSendSavePathList-${k}" autocomplete="off" spellcheck="false" />
          <button type="button" class="ne-path-combobox__toggle" data-path-toggle tabindex="-1" aria-label="Show save paths" title="Save paths"></button>
          <ul class="ne-path-combobox__list" id="neSendSavePathList-${k}" role="listbox" aria-label="Save paths" hidden></ul>
        </div>
      </div>`;
}

// Wires one client's field inside `root` (an element holding
// savePathFieldHtml(profile.id)). `onChange` runs whenever the value, the
// touched state or the known default changes.
//
// Returns:
//   refresh({ sharedPath }) — redraws an untouched field: with a path typed
//     for all clients it stays empty and says so, else it shows the
//     remembered path. Also starts the default-folder lookup if needed.
//   touched()   — whether the user typed or picked something here.
//   value()     — the trimmed input.
//   reset()     — forgets what the user did, back to the remembered path.
//   effective(sharedPath) — { path, isDefault } this client will use.
export function wireSavePathField(root, prefs, profile, { onChange = () => {} } = {}) {
  const combo = root.querySelector(`[data-path-combo="${CSS.escape(profile.id)}"]`);
  const input = combo.querySelector("[data-path-input]");
  const toggle = combo.querySelector("[data-path-toggle]");
  const list = combo.querySelector("[role='listbox']");
  const optionPrefix = `${input.id}-opt-`;

  const savedEntry = () =>
    normalizeSendSavePathProfiles(prefs.sendSavePathProfiles)[profile.id] || {
      last: "",
      history: [],
    };

  let history = normalizeSavePathList(savedEntry().history, savedEntry().last);
  let defaultPath = profile.savePath?.trim() || "";
  let lookupStarted = !!defaultPath;
  let options = []; // [{ path, isDefault }] currently shown
  let activeIndex = -1;
  let currentFilter = "";
  let sharedPath = "";

  const isTouched = () => input.dataset.touched === "1";

  // Every entry the dropdown can show: the default first, then the history.
  const allOptions = () => {
    const out = [];
    if (defaultPath) out.push({ path: defaultPath, isDefault: true });
    for (const path of history) {
      if (path !== defaultPath) out.push({ path, isDefault: false });
    }
    return out;
  };

  const updateToggle = () => {
    toggle.disabled = allOptions().length === 0;
  };

  const setPlaceholder = () => {
    if (!isTouched() && sharedPath) input.placeholder = `All clients: ${sharedPath}`;
    else if (defaultPath) input.placeholder = `Default: ${defaultPath}`;
    else input.placeholder = "The client's default save path";
  };

  const setActive = (index) => {
    activeIndex = index;
    list.querySelectorAll(".ne-path-combobox__option").forEach((el, i) => {
      const active = i === index;
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-selected", active ? "true" : "false");
      if (active) el.scrollIntoView?.({ block: "nearest" });
    });
    if (index >= 0) input.setAttribute("aria-activedescendant", `${optionPrefix}${index}`);
    else input.removeAttribute("aria-activedescendant");
  };

  const close = () => {
    list.hidden = true;
    combo.classList.remove("is-open", "is-above");
    input.setAttribute("aria-expanded", "false");
    setActive(-1);
  };

  // Opens upward when the dialog body has more room above the field.
  const place = () => {
    combo.classList.remove("is-above");
    const body = combo.closest(".qbt-modal-body");
    if (!body) return;
    const box = body.getBoundingClientRect();
    const field = input.getBoundingClientRect();
    const needed = list.offsetHeight + 8;
    const below = box.bottom - field.bottom;
    const above = field.top - box.top;
    if (below < needed && above > below) combo.classList.add("is-above");
  };

  const markTouched = () => {
    input.dataset.touched = "1";
    setPlaceholder();
    onChange();
  };

  const choose = (option) => {
    input.value = option.isDefault ? "" : option.path;
    close();
    markTouched();
    input.focus();
    input.setSelectionRange?.(input.value.length, input.value.length);
  };

  const removePath = (path) => {
    const keepIndex = activeIndex;
    history = history.filter((p) => p !== path);
    const all = normalizeSendSavePathProfiles(prefs.sendSavePathProfiles);
    const prev = all[profile.id] || { last: "", history: [] };
    const next = normalizeSendSavePathProfiles({
      ...all,
      [profile.id]: { last: prev.last === path ? "" : prev.last, history },
    });
    prefs.sendSavePathProfiles = next;
    savePreferences({ sendSavePathProfiles: next });
    updateToggle();
    if (!list.hidden) {
      render(currentFilter);
      if (keepIndex >= 0 && options.length) setActive(Math.min(keepIndex, options.length - 1));
    }
    onChange();
  };

  // filter: text typed so far; "" shows every entry.
  const render = (filter = "") => {
    currentFilter = filter;
    const needle = filter.trim().toLowerCase();
    const value = input.value.trim();
    options = allOptions().filter(
      (o) => !needle || (o.path.toLowerCase().includes(needle) && o.path !== value),
    );
    if (!options.length) {
      close();
      return;
    }
    list.textContent = "";
    options.forEach((option, idx) => {
      const li = document.createElement("li");
      li.className = "ne-path-combobox__option ne-marquee-host";
      li.id = `${optionPrefix}${idx}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      li.title = option.path;
      const current = option.isDefault ? isTouched() && !value : option.path === value;
      if (current) li.classList.add("is-current");

      const text = document.createElement("span");
      text.className = "ne-path-combobox__text ne-marquee";
      const textInner = document.createElement("span");
      textInner.className = "ne-marquee__inner";
      textInner.textContent = option.path;
      text.append(textInner);
      li.append(text);

      if (option.isDefault) {
        const tag = document.createElement("span");
        tag.className = "ne-path-combobox__tag";
        tag.textContent = "default";
        li.append(tag);
      } else {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "ne-path-combobox__remove";
        remove.tabIndex = -1;
        remove.title = "Remove from history (Delete)";
        remove.setAttribute("aria-hidden", "true");
        remove.innerHTML = '<i class="fa fa-times" aria-hidden="true"></i>';
        remove.addEventListener("click", (e) => {
          e.stopPropagation();
          removePath(option.path);
        });
        li.append(remove);
      }

      li.addEventListener("click", () => choose(option));
      list.append(li);
    });
    list.hidden = false;
    combo.classList.add("is-open");
    input.setAttribute("aria-expanded", "true");
    setActive(-1);
    place();
  };

  const lookUpDefault = () => {
    if (lookupStarted) return;
    lookupStarted = true;
    const cached = cachedClientDir(profile);
    if (cached !== null) {
      defaultPath = cached;
      return;
    }
    fetchClientDir(prefs, profile).then((dir) => {
      if (!combo.isConnected || !dir) return;
      defaultPath = dir;
      setPlaceholder();
      updateToggle();
      if (!list.hidden) render(currentFilter);
      onChange();
    });
  };

  // Keep focus in the input while clicking the list (its scrollbar included)
  // or the toggle, so blur doesn't close the list first.
  list.addEventListener("mousedown", (e) => e.preventDefault());
  toggle.addEventListener("mousedown", (e) => e.preventDefault());
  toggle.addEventListener("click", () => {
    if (!list.hidden) close();
    else render("");
    input.focus();
  });

  input.addEventListener("input", () => {
    if (!isTouched()) {
      input.dataset.touched = "1";
      setPlaceholder();
    }
    if (input.value.trim()) render(input.value);
    else close();
    onChange();
  });

  input.addEventListener("blur", () => close());

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (list.hidden) {
        if (e.key === "ArrowUp" || toggle.disabled) return;
        e.preventDefault();
        render("");
        if (options.length) setActive(0);
        return;
      }
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next =
        activeIndex < 0
          ? step > 0
            ? 0
            : options.length - 1
          : (activeIndex + step + options.length) % options.length;
      setActive(next);
      return;
    }
    if (list.hidden) return;
    const option = options[activeIndex];
    if (e.key === "Enter" && option) {
      e.preventDefault();
      e.stopPropagation();
      choose(option);
    } else if (e.key === "Delete" && option && !option.isDefault) {
      e.preventDefault();
      e.stopPropagation();
      removePath(option.path);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });

  updateToggle();

  return {
    refresh({ sharedPath: shared = "" } = {}) {
      sharedPath = shared;
      lookUpDefault();
      if (!isTouched()) {
        close();
        input.value = sharedPath ? "" : savedEntry().last;
      }
      setPlaceholder();
      updateToggle();
    },
    touched: isTouched,
    value: () => input.value.trim(),
    reset() {
      delete input.dataset.touched;
      this.refresh({ sharedPath });
      onChange();
    },
    effective(shared = sharedPath) {
      if (isTouched()) {
        const value = input.value.trim();
        return value ? { path: value, isDefault: false } : { path: defaultPath, isDefault: true };
      }
      if (shared) return { path: shared, isDefault: false };
      const last = savedEntry().last;
      return last ? { path: last, isDefault: false } : { path: defaultPath, isDefault: true };
    },
  };
}

// The save path each profile gets when nothing in the plan overrides it:
// what the user last chose for that client in the Send dialog. Profiles
// without one fall back to their Settings save path in buildSendMessage.
export function rememberedSavePaths(prefs, profiles) {
  const saved = normalizeSendSavePathProfiles(prefs.sendSavePathProfiles);
  const out = {};
  for (const profile of profiles) {
    const last = saved[profile.id]?.last;
    if (last) out[profile.id] = last;
  }
  return out;
}

// Records the paths the user set for individual clients in the dialog
// ({ [profileId]: path }; "" means "use the client's default" next time too).
// A path typed under "All clients" is a one-off and isn't passed here.
export function updateProfileSavePaths(existing, chosenPaths) {
  let next = normalizeSendSavePathProfiles(existing);
  for (const [id, usedPath] of Object.entries(chosenPaths)) {
    const cleaned = typeof usedPath === "string" ? usedPath.trim().slice(0, 512) : "";
    const prev = next[id] || { last: "", history: [] };
    next = normalizeSendSavePathProfiles({
      ...next,
      [id]: { last: cleaned, history: normalizeSavePathList(prev.history, cleaned) },
    });
  }
  return next;
}
