function qs(name) {
  const u = new URL(window.location.href);
  return u.searchParams.get(name) || "";
}

function boot() {
  return (window.__OFFBRAND_BOOT__ && typeof window.__OFFBRAND_BOOT__ === "object" ? window.__OFFBRAND_BOOT__ : {}) || {};
}

function ctx() {
  const b = boot();
  const mode = (b.mode || "").toString();
  const isShared = mode === "shared" && Number(b.shareId || 0) > 0;
  const shareId = isShared ? Number(b.shareId || 0) : 0;
  const sharePerm = ((b.sharePerm || "ro") + "").toLowerCase() === "rw" ? "rw" : "ro";
  return { mode: isShared ? "shared" : "drive", shareId, sharePerm };
}

function escHtml(s) {
  return (s || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

async function api(path, { method = "GET", body, headers } = {}) {
  const res = await fetch(path, {
    method,
    headers: {
      ...(body && !(body instanceof Uint8Array) ? { "Content-Type": "application/json" } : {}),
      ...(headers || {}),
    },
    body: body
      ? body instanceof Uint8Array
        ? body
        : JSON.stringify(body)
      : undefined,
  });
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) return await res.json();
  return { ok: res.ok, status: res.status };
}

function toast(title, msg, { kind = "info", ttlMs = 2600 } = {}) {
  const root = document.querySelector("#toastRoot");
  if (!root) return;
  const el = document.createElement("div");
  el.className = "toast";
  if (kind === "danger") el.style.borderColor = "rgba(255,107,107,.35)";
  if (kind === "warn") el.style.borderColor = "rgba(255,209,102,.35)";
  if (kind === "ok") el.style.borderColor = "rgba(77,230,181,.35)";
  el.innerHTML = `<p class="toast__title">${escHtml(title)}</p><p class="toast__msg">${escHtml(msg || "")}</p>`;
  root.appendChild(el);
  window.setTimeout(() => el.remove(), ttlMs);
}

function supportsDialog() {
  return typeof HTMLDialogElement !== "undefined";
}

function ensureOverlayModal() {
  let root = document.querySelector("#obOverlayModal");
  if (root) return root;
  root = document.createElement("div");
  root.id = "obOverlayModal";
  root.className = "overlay";
  root.innerHTML = `
    <div class="overlay__card modal__card" role="dialog" aria-modal="true" aria-labelledby="obOverlayTitle">
      <div class="modal__head">
        <div>
          <h2 class="modal__title" id="obOverlayTitle">Modal</h2>
          <p class="muted modal__sub" id="obOverlaySub"></p>
        </div>
        <button class="btn btn--ghost btn--sm" type="button" data-ov-act="close" aria-label="Close">Close</button>
      </div>
      <div class="modal__body" id="obOverlayBody"></div>
      <div class="modal__actions" id="obOverlayActions"></div>
    </div>
  `;
  root.addEventListener("click", (ev) => {
    if (ev.target === root) {
      root.dataset.ret = "cancel";
      root.remove();
    }
  });
  root.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      root.dataset.ret = "cancel";
      root.remove();
    }
  });
  return root;
}

async function overlayModal({ title, sub, build }) {
  const ov = ensureOverlayModal();
  ov.querySelector("#obOverlayTitle").textContent = title || "Modal";
  ov.querySelector("#obOverlaySub").textContent = sub || "";
  const bodyEl = ov.querySelector("#obOverlayBody");
  const actions = ov.querySelector("#obOverlayActions");
  bodyEl.textContent = "";
  actions.textContent = "";

  const state = { ok: false };
  build({ bodyEl, actions, state });

  const closeBtn = ov.querySelector('[data-ov-act="close"]');
  closeBtn.onclick = () => {
    ov.dataset.ret = "cancel";
    ov.remove();
  };

  document.body.appendChild(ov);
  ov.tabIndex = -1;
  ov.focus();

  const res = await new Promise((resolve) => {
    const obs = new MutationObserver(() => {
      if (!document.body.contains(ov)) {
        obs.disconnect();
        resolve(ov.dataset.ret || "cancel");
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  });
  return res;
}

function ensureModal() {
  let d = document.querySelector("#obModal");
  if (d) return d;
  d = document.createElement("dialog");
  d.id = "obModal";
  d.className = "modal";
  d.innerHTML = `
    <form method="dialog" class="modal__card">
      <div class="modal__head">
        <div>
          <h2 class="modal__title" id="obModalTitle">Modal</h2>
          <p class="muted modal__sub" id="obModalSub"></p>
        </div>
        <button class="btn btn--ghost btn--sm" value="cancel" aria-label="Close">Close</button>
      </div>
      <div class="modal__body" id="obModalBody"></div>
      <div class="modal__actions" id="obModalActions"></div>
    </form>
  `;
  document.body.appendChild(d);
  d.addEventListener("click", (ev) => {
    if (ev.target === d) d.close("cancel");
  });
  return d;
}

async function confirmModal({ title, sub, body, okText = "Continue", danger = false }) {
  if (!supportsDialog()) return window.confirm(`${title}\n\n${body || ""}`);
  const d = ensureModal();
  d.querySelector("#obModalTitle").textContent = title || "Confirm";
  d.querySelector("#obModalSub").textContent = sub || "";
  const bodyEl = d.querySelector("#obModalBody");
  const actions = d.querySelector("#obModalActions");
  bodyEl.textContent = "";
  actions.textContent = "";

  if (body) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = body;
    bodyEl.appendChild(p);
  }

  const cancel = document.createElement("button");
  cancel.className = "btn btn--ghost";
  cancel.value = "cancel";
  cancel.textContent = "Cancel";

  const ok = document.createElement("button");
  ok.className = danger ? "btn btn--danger" : "btn btn--primary";
  ok.value = "ok";
  ok.textContent = okText;

  actions.appendChild(cancel);
  actions.appendChild(ok);

  const res = await new Promise((resolve) => {
    const onClose = () => {
      d.removeEventListener("close", onClose);
      resolve(d.returnValue);
    };
    d.addEventListener("close", onClose);
    d.showModal();
  });
  return res === "ok";
}

async function inputModal({
  title,
  sub,
  label,
  value = "",
  placeholder = "",
  okText = "Continue",
  danger = false,
  help,
}) {
  if (!supportsDialog()) {
    let outVal = null;
    const res = await overlayModal({
      title: title || "Input",
      sub: sub || "",
      build: ({ bodyEl, actions }) => {
        const lab = document.createElement("label");
        lab.className = "field";
        const sp = document.createElement("span");
        sp.textContent = label || "Value";
        const inp = document.createElement("input");
        inp.value = value || "";
        inp.placeholder = placeholder || "";
        inp.autocomplete = "off";
        inp.required = true;
        lab.appendChild(sp);
        lab.appendChild(inp);
        bodyEl.appendChild(lab);
        if (help) {
          const p = document.createElement("p");
          p.className = "muted";
          p.textContent = help;
          bodyEl.appendChild(p);
        }

        const cancel = document.createElement("button");
        cancel.className = "btn btn--ghost";
        cancel.type = "button";
        cancel.textContent = "Cancel";
        cancel.onclick = () => {
          const ov = document.querySelector("#obOverlayModal");
          if (ov) {
            ov.dataset.ret = "cancel";
            ov.remove();
          }
        };

        const ok = document.createElement("button");
        ok.className = danger ? "btn btn--danger" : "btn btn--primary";
        ok.type = "button";
        ok.textContent = okText;
        ok.onclick = () => {
          outVal = (inp.value || "").trim();
          const ov = document.querySelector("#obOverlayModal");
          if (ov) {
            ov.dataset.ret = "ok";
            ov.remove();
          }
        };

        actions.appendChild(cancel);
        actions.appendChild(ok);
        setTimeout(() => inp.focus(), 0);
      },
    });
    if (res !== "ok") return null;
    const trimmed = (outVal || "").trim();
    return trimmed ? trimmed : null;
  }
  const d = ensureModal();
  d.querySelector("#obModalTitle").textContent = title || "Input";
  d.querySelector("#obModalSub").textContent = sub || "";
  const bodyEl = d.querySelector("#obModalBody");
  const actions = d.querySelector("#obModalActions");
  bodyEl.textContent = "";
  actions.textContent = "";

  const lab = document.createElement("label");
  lab.className = "field";
  const sp = document.createElement("span");
  sp.textContent = label || "Value";
  const inp = document.createElement("input");
  inp.value = value || "";
  inp.placeholder = placeholder || "";
  inp.autocomplete = "off";
  inp.required = true;
  lab.appendChild(sp);
  lab.appendChild(inp);
  bodyEl.appendChild(lab);
  if (help) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = help;
    bodyEl.appendChild(p);
  }

  const cancel = document.createElement("button");
  cancel.className = "btn btn--ghost";
  cancel.value = "cancel";
  cancel.textContent = "Cancel";

  const ok = document.createElement("button");
  ok.className = danger ? "btn btn--danger" : "btn btn--primary";
  ok.value = "ok";
  ok.textContent = okText;

  actions.appendChild(cancel);
  actions.appendChild(ok);

  // Focus after modal is shown.
  d.addEventListener(
    "close",
    () => {},
    { once: true },
  );
  d.showModal();
  setTimeout(() => inp.focus(), 0);

  const res = await new Promise((resolve) => {
    const onClose = () => {
      d.removeEventListener("close", onClose);
      resolve(d.returnValue);
    };
    d.addEventListener("close", onClose);
  });
  if (res !== "ok") return null;
  const out = (inp.value || "").trim();
  return out ? out : null;
}

async function shareModal({ path }) {
  if (!supportsDialog()) {
    let out = null;
    const res = await overlayModal({
      title: "Share",
      sub: path ? `Share /${path}` : "Share this item",
      build: ({ bodyEl, actions }) => {
        const uLab = document.createElement("label");
        uLab.className = "field";
        const sp = document.createElement("span");
        sp.textContent = "Username";
        const uInp = document.createElement("input");
        uInp.placeholder = "bob";
        uInp.autocomplete = "username";
        uInp.required = true;
        uLab.appendChild(sp);
        uLab.appendChild(uInp);
        bodyEl.appendChild(uLab);

        const seg = document.createElement("div");
        seg.className = "seg";
        seg.innerHTML = `
          <div class="seg__opt">
            <label><input type="radio" name="perm" value="ro" checked /> <strong>Read-only</strong></label>
            <div class="muted">View, download, browse.</div>
          </div>
          <div class="seg__opt">
            <label><input type="radio" name="perm" value="rw" /> <strong>Read/write</strong></label>
            <div class="muted">Also edit, upload, move, delete.</div>
          </div>
        `;
        bodyEl.appendChild(seg);

        const cancel = document.createElement("button");
        cancel.className = "btn btn--ghost";
        cancel.type = "button";
        cancel.textContent = "Cancel";
        cancel.onclick = () => {
          const ov = document.querySelector("#obOverlayModal");
          if (ov) {
            ov.dataset.ret = "cancel";
            ov.remove();
          }
        };

        const ok = document.createElement("button");
        ok.className = "btn btn--primary";
        ok.type = "button";
        ok.textContent = "Share";
        ok.onclick = () => {
          const to = (uInp.value || "").trim();
          if (!to) return;
          const permVal = (seg.querySelector('input[name="perm"]:checked') || {}).value || "ro";
          out = { to, perm: permVal === "rw" ? "rw" : "ro" };
          const ov = document.querySelector("#obOverlayModal");
          if (ov) {
            ov.dataset.ret = "ok";
            ov.remove();
          }
        };

        actions.appendChild(cancel);
        actions.appendChild(ok);
        setTimeout(() => uInp.focus(), 0);
      },
    });
    return res === "ok" ? out : null;
  }

  const d = ensureModal();
  d.querySelector("#obModalTitle").textContent = "Share";
  d.querySelector("#obModalSub").textContent = path ? `Share /${path}` : "Share this item";
  const bodyEl = d.querySelector("#obModalBody");
  const actions = d.querySelector("#obModalActions");
  bodyEl.textContent = "";
  actions.textContent = "";

  const uLab = document.createElement("label");
  uLab.className = "field";
  uLab.innerHTML = `<span>Username</span>`;
  const uInp = document.createElement("input");
  uInp.placeholder = "bob";
  uInp.autocomplete = "username";
  uInp.required = true;
  uLab.appendChild(uInp);
  bodyEl.appendChild(uLab);

  const perm = document.createElement("div");
  perm.className = "seg";
  perm.innerHTML = `
    <div class="seg__opt">
      <label><input type="radio" name="perm" value="ro" checked /> <strong>Read-only</strong></label>
      <div class="muted">View, download, browse.</div>
    </div>
    <div class="seg__opt">
      <label><input type="radio" name="perm" value="rw" /> <strong>Read/write</strong></label>
      <div class="muted">Also edit, upload, move, delete.</div>
    </div>
  `;
  bodyEl.appendChild(perm);

  const cancel = document.createElement("button");
  cancel.className = "btn btn--ghost";
  cancel.value = "cancel";
  cancel.textContent = "Cancel";

  const ok = document.createElement("button");
  ok.className = "btn btn--primary";
  ok.value = "ok";
  ok.textContent = "Share";

  actions.appendChild(cancel);
  actions.appendChild(ok);

  d.showModal();
  setTimeout(() => uInp.focus(), 0);

  const res = await new Promise((resolve) => {
    const onClose = () => {
      d.removeEventListener("close", onClose);
      resolve(d.returnValue);
    };
    d.addEventListener("close", onClose);
  });
  if (res !== "ok") return null;
  const to = (uInp.value || "").trim();
  if (!to) return null;
  const permVal = (perm.querySelector('input[name="perm"]:checked') || {}).value || "ro";
  return { to, perm: permVal === "rw" ? "rw" : "ro" };
}

function fmtSize(n) {
  if (n < 1024) return `${n} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

function parentDir(rel) {
  if (!rel) return "";
  const i = rel.lastIndexOf("/");
  return i === -1 ? "" : rel.slice(0, i);
}

function crumbsFor(rel) {
  const c = ctx();
  const out = [{ name: c.mode === "shared" ? "Shared" : "Drive", path: "" }];
  if (!rel) return out;
  const parts = rel.split("/").filter(Boolean);
  let cur = "";
  for (const p of parts) {
    cur = cur ? `${cur}/${p}` : p;
    out.push({ name: p, path: cur });
  }
  return out;
}

function iconSvg(type) {
  if (type === "dir") {
    return `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M3.8 6.9c0-1.1.9-2 2-2h4.6l1.8 1.8h6.8c1.1 0 2 .9 2 2v8.4c0 1.1-.9 2-2 2H5.8c-1.1 0-2-.9-2-2V6.9Z" stroke="currentColor" stroke-width="1.6" />
      </svg>
    `;
  }
  return `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 3.8h7l3 3v13.4c0 1.1-.9 2-2 2H7c-1.1 0-2-.9-2-2V5.8c0-1.1.9-2 2-2Z" stroke="currentColor" stroke-width="1.6" />
      <path d="M14 3.8v4h4" stroke="currentColor" stroke-width="1.6" />
    </svg>
  `;
}

function safeDecode(s) {
  try {
    return decodeURIComponent(s || "");
  } catch {
    return s || "";
  }
}

async function uploadFiles({ rel, files }) {
  const c = ctx();
  if (!files || !files.length) return;
  for (const file of files) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const url =
      c.mode === "shared"
        ? `/api/shared/upload?sid=${encodeURIComponent(String(c.shareId))}&path=${encodeURIComponent(rel)}&name=${encodeURIComponent(file.name)}`
        : `/api/upload?path=${encodeURIComponent(rel)}&name=${encodeURIComponent(file.name)}`;
    const out = await api(url, { method: "PUT", body: buf, headers: { "Content-Type": "application/octet-stream" } });
    if (!out.ok) {
      toast("Upload failed", out.error || file.name, { kind: "danger" });
      return false;
    }
  }
  toast("Uploaded", `${files.length} file(s)`, { kind: "ok" });
  return true;
}

async function mountBrowse() {
  const el = document.querySelector("#app");
  if (!el) return;

  const c = ctx();
  const rel = (boot().path || qs("path") || "").toString();
  const listUrl =
    c.mode === "shared"
      ? `/api/shared/list?sid=${encodeURIComponent(String(c.shareId))}&path=${encodeURIComponent(rel)}`
      : `/api/list?path=${encodeURIComponent(rel)}`;
  const data = await api(listUrl);
  if (!data.ok) {
    el.innerHTML = `<p class="danger">Failed to list folder: ${escHtml(data.error || "unknown error")}</p>`;
    return;
  }

  const crumbsEl = document.querySelector("#crumbs");
  if (crumbsEl) {
    const parts = crumbsFor(rel);
    const links = [];
    for (let i = 0; i < parts.length; i++) {
      const c = parts[i];
      const href =
        ctx().mode === "shared"
          ? `/shared/browse?sid=${encodeURIComponent(String(ctx().shareId))}&path=${encodeURIComponent(c.path)}`
          : `/?path=${encodeURIComponent(c.path)}`;
      links.push(`<a href="${href}">${escHtml(c.name)}</a>`);
      if (i !== parts.length - 1) links.push(`<span class="crumbs__sep">/</span>`);
    }
    crumbsEl.innerHTML = links.join("");
  }

  const items = (data.items || []).slice().sort((a, b) => {
    const ad = a.type === "dir";
    const bd = b.type === "dir";
    if (ad !== bd) return ad ? -1 : 1;
    return (a.name || "").localeCompare(b.name || "");
  });

  const writeable = c.mode !== "shared" || c.sharePerm === "rw";
  el.innerHTML = `
    <div class="drive">
      <div class="drive__toolbar">
        <div class="search" role="search">
          <span class="search__hint" aria-hidden="true">⌕</span>
          <input id="q" placeholder="Search this folder..." autocomplete="off" />
        </div>
        <div class="row">
          ${writeable ? '<button class="btn btn--primary" type="button" data-act="pickUpload">Upload</button>' : ''}
          ${writeable ? '<button class="btn btn--ghost" type="button" data-act="newFolder">New folder</button>' : ''}
        </div>
      </div>

      ${writeable ? `<div class="drop" id="drop">
        <p class="muted drop__hint">Drop files here to upload into <code class="code">/${escHtml(rel || "")}</code>.</p>
      </div>` : ""}

      <div class="row row--space">
        <div class="muted">${items.length} item(s)</div>
        ${c.mode === "drive" ? `<a class="navlink navlink--quiet" href="/new?path=${encodeURIComponent(rel)}">Advanced upload</a>` : ""}
      </div>

      <div class="items" id="items"></div>
      <input id="filePick" type="file" style="display:none" multiple />
    </div>
  `;

  const q = el.querySelector("#q");
  const itemsEl = el.querySelector("#items");
  const drop = el.querySelector("#drop");
  const filePick = el.querySelector("#filePick");

  function render(filter) {
    const f = (filter || "").trim().toLowerCase();
    const show = f ? items.filter((it) => (it.name || "").toLowerCase().includes(f)) : items;

    const out = [];
    if (rel) {
      const up = parentDir(rel);
      out.push(`
        <div class="item">
          <div class="item__left">
            <span class="item__icon" aria-hidden="true">${iconSvg("dir")}</span>
            <div class="item__name">
              <a href="${
                ctx().mode === "shared"
                  ? `/shared/browse?sid=${encodeURIComponent(String(ctx().shareId))}&path=${encodeURIComponent(up)}`
                  : `/?path=${encodeURIComponent(up)}`
              }">..</a>
              <div class="item__meta">Parent folder</div>
            </div>
          </div>
          <div class="item__right"></div>
        </div>
      `);
    }

    if (!show.length) {
      const meta = f ? "No matches in this folder." : "Upload a file, or create a folder.";
      out.push(`
        <div class="item">
          <div class="item__left">
            <span class="item__icon" aria-hidden="true">${iconSvg("file")}</span>
            <div class="item__name">
              <div class="item__title">Nothing here yet</div>
              <div class="item__meta">${escHtml(meta)}</div>
            </div>
          </div>
          <div class="item__right">
            ${
              writeable && !f
                ? `<div class="row">
                    <button class="btn btn--primary btn--sm" type="button" data-act="pickUpload">Upload</button>
                    <button class="btn btn--ghost btn--sm" type="button" data-act="newFolder">New folder</button>
                  </div>`
                : ""
            }
          </div>
        </div>
      `);
    } else {
      for (const it of show) {
        const isDir = it.type === "dir";
        const targetPath = rel ? `${rel}/${it.name}` : it.name;
        const targetEnc = encodeURIComponent(targetPath);
        const link =
          ctx().mode === "shared"
            ? isDir
              ? `/shared/browse?sid=${encodeURIComponent(String(ctx().shareId))}&path=${targetEnc}`
              : `/shared/view?sid=${encodeURIComponent(String(ctx().shareId))}&path=${targetEnc}`
            : isDir
              ? `/?path=${targetEnc}`
              : `/view?path=${targetEnc}`;
        const meta = isDir
          ? (it.mtime ? `modified ${escHtml(it.mtime)}` : "folder")
          : `${fmtSize(it.size || 0)}${it.mtime ? ` · modified ${escHtml(it.mtime)}` : ""}`;

        const canWrite = ctx().mode !== "shared" || ctx().sharePerm === "rw";
        const shareBtn =
          ctx().mode === "drive"
            ? `<button type="button" data-act="share" data-path="${targetEnc}">Share <span class="muted">⇢</span></button>`
            : "";
        const menu = isDir
          ? `
            <details class="menu">
              <summary aria-label="Actions">···</summary>
              <div class="menu__panel">
                <a href="${link}">Open <span class="muted">↵</span></a>
                ${shareBtn}
                ${canWrite ? `<button type="button" data-act="rename" data-path="${targetEnc}">Rename/Move <span class="muted">⇄</span></button>` : ""}
                ${canWrite ? `<button class="danger" type="button" data-act="deleteDir" data-path="${targetEnc}">Delete <span class="muted">⌫</span></button>` : ""}
              </div>
            </details>
          `
          : `
            <details class="menu">
              <summary aria-label="Actions">···</summary>
              <div class="menu__panel">
                <a href="${link}">View <span class="muted">↵</span></a>
                ${
                  ctx().mode === "shared"
                    ? (ctx().sharePerm === "rw" ? `<a href="/shared/edit?sid=${encodeURIComponent(String(ctx().shareId))}&path=${targetEnc}">Edit <span class="muted">⌘</span></a>` : "")
                    : `<a href="/edit?path=${targetEnc}">Edit <span class="muted">⌘</span></a>`
                }
                <a href="${
                  ctx().mode === "shared"
                    ? `/api/shared/download?sid=${encodeURIComponent(String(ctx().shareId))}&path=${targetEnc}`
                    : `/api/download?path=${targetEnc}`
                }">Download <span class="muted">↓</span></a>
                ${shareBtn}
                ${canWrite ? `<button type="button" data-act="rename" data-path="${targetEnc}">Rename/Move <span class="muted">⇄</span></button>` : ""}
                ${canWrite ? `<button class="danger" type="button" data-act="deleteFile" data-path="${targetEnc}">Delete <span class="muted">⌫</span></button>` : ""}
              </div>
            </details>
          `;

        out.push(`
          <div class="item">
            <div class="item__left">
              <span class="item__icon" aria-hidden="true">${iconSvg(isDir ? "dir" : "file")}</span>
              <div class="item__name">
                <a href="${link}">${escHtml(it.name || "")}</a>
                <div class="item__meta">${meta}</div>
              </div>
            </div>
            <div class="item__right">
              ${menu}
            </div>
          </div>
        `);
      }
    }

    itemsEl.innerHTML = out.join("");
  }

  render("");

  el.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-act]");
    if (!btn) return;
    const details = btn.closest("details");
    if (details) details.open = false;
    const act = btn.getAttribute("data-act");
    const pEnc = btn.getAttribute("data-path") || "";
    const p = safeDecode(pEnc);

    if (act === "rename") {
      const dst = await inputModal({
        title: "Move / rename",
        label: "New path",
        value: p,
        placeholder: "docs/renamed.txt",
        okText: "Move",
        help: "Path is relative to your drive root.",
      });
      if (!dst || dst === p) return;
      const c = ctx();
      const out =
        c.mode === "shared"
          ? await api("/api/shared/move", { method: "POST", body: { sid: c.shareId, src: p, dst } })
          : await api("/api/move", { method: "POST", body: { src: p, dst } });
      if (!out.ok) toast("Move failed", out.error || "unknown error", { kind: "danger" });
      else window.location.reload();
    }

    if (act === "deleteFile") {
      const ok = await confirmModal({ title: "Delete file", body: `Delete /${p}?`, okText: "Delete", danger: true });
      if (!ok) return;
      const c = ctx();
      const out =
        c.mode === "shared"
          ? await api(`/api/shared/delete?sid=${encodeURIComponent(String(c.shareId))}&path=${encodeURIComponent(p)}`, { method: "DELETE" })
          : await api(`/api/delete?path=${encodeURIComponent(p)}`, { method: "DELETE" });
      if (!out.ok) toast("Delete failed", out.error || "unknown error", { kind: "danger" });
      else window.location.reload();
    }

    if (act === "deleteDir") {
      const ok = await confirmModal({
        title: "Delete folder",
        body: `Delete /${p} and everything inside it?`,
        okText: "Delete",
        danger: true,
      });
      if (!ok) return;
      const c = ctx();
      const out =
        c.mode === "shared"
          ? await api(
              `/api/shared/delete?sid=${encodeURIComponent(String(c.shareId))}&path=${encodeURIComponent(p)}&recursive=1`,
              { method: "DELETE" },
            )
          : await api(`/api/delete?path=${encodeURIComponent(p)}&recursive=1`, { method: "DELETE" });
      if (!out.ok) toast("Delete failed", out.error || "unknown error", { kind: "danger" });
      else window.location.reload();
    }

    if (act === "newFolder") {
      const name = await inputModal({
        title: "Create folder",
        label: "Folder name",
        value: "docs",
        placeholder: "docs",
        okText: "Create",
        help: "Name cannot include slashes.",
      });
      if (!name) return;
      const c = ctx();
      const out =
        c.mode === "shared"
          ? await api("/api/shared/mkdir", { method: "POST", body: { sid: c.shareId, path: rel, name } })
          : await api("/api/mkdir", { method: "POST", body: { path: rel, name } });
      if (!out.ok) toast("Create folder failed", out.error || "unknown error", { kind: "danger" });
      else window.location.reload();
    }

    if (act === "pickUpload") {
      filePick && filePick.click();
    }

    if (act === "share") {
      const outp = await shareModal({ path: p });
      if (!outp) return;
      const { to, perm } = outp;
      const out = await api("/api/shares/create", { method: "POST", body: { path: p, to, perm } });
      if (!out.ok) toast("Share failed", out.error || "unknown error", { kind: "danger" });
      else {
        toast("Shared", `Shared ${p} to ${to} (${perm})`, { kind: "ok", ttlMs: 3400 });
        window.setTimeout(() => (window.location.href = "/shared"), 700);
      }
    }
  });

  if (q) {
    q.addEventListener("input", () => render(q.value));
  }

  if (filePick) {
    filePick.addEventListener("change", async () => {
      const files = Array.from(filePick.files || []);
      if (!files.length) return;
      const ok = await uploadFiles({ rel, files });
      if (ok) window.location.reload();
    });
  }

  if (drop) {
    drop.addEventListener("click", () => filePick && filePick.click());
    drop.addEventListener("dragover", (ev) => {
      ev.preventDefault();
      drop.classList.add("drop--hot");
    });
    drop.addEventListener("dragleave", () => drop.classList.remove("drop--hot"));
    drop.addEventListener("drop", async (ev) => {
      ev.preventDefault();
      drop.classList.remove("drop--hot");
      const files = Array.from((ev.dataTransfer && ev.dataTransfer.files) || []);
      const ok = await uploadFiles({ rel, files });
      if (ok) window.location.reload();
    });
  }
}

function randPw(len = 18) {
  const a = "abcdefghijkmnpqrstuvwxyz";
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const n = "23456789";
  const s = "-_~!@#$%^&*";
  const chars = a + A + n + s;
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += chars[bytes[i] % chars.length];
  return out;
}

function mountAdmin() {
  const pw = document.querySelector("#newUserPassword");
  const gen = document.querySelector("#genUserPw");
  const tog = document.querySelector("#toggleUserPw");
  if (!(pw instanceof HTMLInputElement) || !(gen instanceof HTMLElement) || !(tog instanceof HTMLElement)) return;

  gen.addEventListener("click", () => {
    try {
      pw.value = randPw(18);
      toast("Generated", "Password filled. Copy it now.", { kind: "ok", ttlMs: 2200 });
      pw.focus();
      pw.select();
    } catch {
      // ignore
    }
  });

  tog.addEventListener("click", () => {
    pw.type = pw.type === "password" ? "text" : "password";
    tog.textContent = pw.type === "password" ? "Show" : "Hide";
  });
}

async function mountNew() {
  const mkdirForm = document.querySelector("#mkdirForm");
  const uploadForm = document.querySelector("#uploadForm");
  if (!mkdirForm && !uploadForm) return;

  const rel = (window.__OFFBRAND_BOOT__ && window.__OFFBRAND_BOOT__.path) || qs("path") || "";

  if (mkdirForm) {
    mkdirForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(mkdirForm);
      const name = (fd.get("name") || "").toString();
      const out = await api("/api/mkdir", { method: "POST", body: { path: rel, name } });
      if (!out.ok) toast("Create folder failed", out.error || "unknown error", { kind: "danger" });
      else window.location.href = `/?path=${encodeURIComponent(rel)}`;
    });
  }

  if (uploadForm) {
    uploadForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(uploadForm);
      const file = fd.get("file");
      if (!(file instanceof File)) return;
      const ok = await uploadFiles({ rel, files: [file] });
      if (!ok) return;
      else window.location.href = `/?path=${encodeURIComponent(rel)}`;
    });
  }
}

async function mountEdit() {
  const form = document.querySelector("#editForm");
  if (!form) return;
  const status = document.querySelector("#saveStatus");
  const ta = form.querySelector("textarea[name=content]");
  if (!ta) return;

  const c = ctx();
  const rel = (boot().path || qs("path") || "").toString();
  const tooLarge = !!(window.__OFFBRAND_BOOT__ && window.__OFFBRAND_BOOT__.tooLarge);
  if (tooLarge) return;

  async function doSave() {
    if (status) status.textContent = "Saving...";
    const out =
      c.mode === "shared"
        ? await api("/api/shared/save", { method: "POST", body: { sid: c.shareId, path: rel, content: ta.value } })
        : await api("/api/save", { method: "POST", body: { path: rel, content: ta.value } });
    if (!out.ok) {
      if (status) status.textContent = `Save failed: ${out.error || "unknown error"}`;
      toast("Save failed", out.error || "unknown error", { kind: "danger" });
      return;
    }
    if (status) status.textContent = "Saved.";
    toast("Saved", "Your changes are on disk.", { kind: "ok", ttlMs: 1800 });
    setTimeout(() => {
      if (status) status.textContent = "";
    }, 1200);
  }

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    await doSave();
  });

  window.addEventListener("keydown", async (ev) => {
    const isSave = (ev.ctrlKey || ev.metaKey) && (ev.key === "s" || ev.key === "S");
    if (!isSave) return;
    ev.preventDefault();
    await doSave();
  });
}

mountBrowse();
mountNew();
mountEdit();
mountAdmin();
