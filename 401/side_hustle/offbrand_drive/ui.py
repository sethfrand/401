from __future__ import annotations

import html
import json
from urllib.parse import quote


def _h(s: str) -> str:
    return html.escape(s, quote=True)


def page(
    title: str,
    body: str,
    *,
    boot: dict | None = None,
    user: str | None = None,
    is_admin: bool = False,
    active: str | None = None,
) -> bytes:
    boot_json = json.dumps(boot or {}, ensure_ascii=True)
    active = (active or "").strip().lower()
    user_html = ""
    admin_link = ""
    auth_link = ""
    browse_cur = ' aria-current="page"' if active == "browse" else ""
    new_cur = ' aria-current="page"' if active == "new" else ""
    shared_cur = ' aria-current="page"' if active == "shared" else ""
    help_cur = ' aria-current="page"' if active == "help" else ""
    admin_cur = ' aria-current="page"' if active == "admin" else ""
    if user:
        initial = _h((user[:1] or "?").upper())
        user_html = f"""
        <div class="account">
          <span class="account__avatar" aria-hidden="true">{initial}</span>
          <span class="account__name">{_h(user)}</span>
        </div>
        """
        auth_link = '<a class="navlink navlink--quiet" href="/logout">Logout</a>'
        if is_admin:
            admin_link = f'<a class="navlink" href="/admin"{admin_cur}>Admin</a>'
    doc = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#070a0f" />
  <title>{_h(title)}</title>
  <link rel="stylesheet" href="/static/app.css" />
</head>
<body>
  <a class="skiplink" href="#main">Skip to content</a>
  <header class="topbar">
    <div class="brand">
      <a class="brand__link" href="/" aria-label="Offbrand Drive home">Offbrand Drive</a>
      <span class="brand__tag">tailnet-first drive</span>
    </div>
    <nav class="topnav" aria-label="Primary">
      <a class="navlink" href="/"{browse_cur}>Browse</a>
      <a class="navlink" href="/new"{new_cur}>Upload</a>
      <a class="navlink" href="/shared"{shared_cur}>Shared</a>
      <a class="navlink navlink--quiet" href="/help"{help_cur}>Help</a>
      {admin_link}
    </nav>
    <div class="topbar__right">
      {user_html}
      {auth_link}
    </div>
  </header>

  <main id="main" class="shell">
    {body}
  </main>

  <div id="toastRoot" class="toasts" aria-live="polite" aria-relevant="additions text"></div>

  <script>window.__OFFBRAND_BOOT__ = {boot_json};</script>
  <script type="module" src="/static/app.js"></script>
</body>
</html>
"""
    return doc.encode("utf-8")


def login(next_path: str, *, error: str | None = None, mode: str = "users") -> bytes:
    err = f'<p class="warn">{_h(error)}</p>' if error else ""
    mode = (mode or "users").strip().lower()
    if mode == "token":
        body = f"""
<section class="auth">
  <div class="auth__card">
    <div class="auth__head">
      <h1>Sign in</h1>
      <p class="muted">This instance uses a shared token.</p>
    </div>
    {err}
    <form method="POST" action="/login">
      <input type="hidden" name="next" value="{_h(next_path)}" />
      <label class="field">
        <span>Token</span>
        <input name="token" type="password" autocomplete="current-password" autofocus required />
      </label>
      <button class="btn btn--primary" type="submit">Continue</button>
    </form>
    <div class="auth__foot">
      <span>Need a refresher? <a href="/help">Help</a></span>
      <span>Tailnet-first, private-by-default.</span>
    </div>
  </div>
</section>
"""
        return page("Login", body)

    body = f"""
<section class="auth">
  <div class="auth__card">
    <div class="auth__head">
      <h1>Welcome back</h1>
      <p class="muted">Sign in to your private drive.</p>
    </div>
    {err}
    <form method="POST" action="/login">
      <input type="hidden" name="next" value="{_h(next_path)}" />
      <label class="field">
        <span>Username</span>
        <input name="username" autocomplete="username" autofocus required />
      </label>
      <label class="field">
        <span>Password</span>
        <input name="password" type="password" autocomplete="current-password" required />
      </label>
      <button class="btn btn--primary" type="submit">Continue</button>
    </form>
    <div class="auth__foot">
      <span>Need help? <a href="/help">Help</a></span>
      <span>Tip: ask your admin for an account if you don't have one.</span>
    </div>
  </div>
</section>
"""
    return page("Login", body, active=None)


def setup_page(*, error: str | None = None, require_setup_token: bool = False) -> bytes:
    err = f'<p class="warn">{_h(error)}</p>' if error else ""
    tok_field = ""
    if require_setup_token:
        tok_field = """
    <label class="field">
      <span>Setup Token</span>
      <input name="setup_token" type="password" autocomplete="one-time-code" required />
    </label>
"""
    body = f"""
<section class="auth">
  <div class="auth__card">
    <div class="auth__head">
      <h1>Set up your drive</h1>
      <p class="muted">Create the first admin account for this instance.</p>
    </div>
    {err}
    <form method="POST" action="/setup">
      {tok_field}
      <label class="field">
        <span>Admin Username</span>
        <input name="username" autocomplete="username" required />
      </label>
      <label class="field">
        <span>Password</span>
        <input name="password" type="password" autocomplete="new-password" required />
      </label>
      <label class="field">
        <span>Confirm Password</span>
        <input name="password2" type="password" autocomplete="new-password" required />
      </label>
      <label class="check">
        <input name="import_root" type="checkbox" value="1" />
        <span>Import existing files from the storage root into this admin account</span>
      </label>
      <button class="btn btn--primary" type="submit">Create Admin</button>
    </form>
    <div class="auth__foot">
      <span><a href="/login">I already have an account</a></span>
      <span><a href="/help">Help</a></span>
      <span class="muted">Tailnet tip: set <code class="code">OFFBRAND_DRIVE_SETUP_TOKEN</code> before first start.</span>
    </div>
  </div>
</section>
"""
    return page("Setup", body)


def admin_page(current_user: str, users: list[dict]) -> bytes:
    rows = []
    for u in users:
        tag = "admin" if u.get("is_admin") else "user"
        rows.append(
            f"<tr><td><span class=\"badge badge--{_h(tag)}\">{_h(tag)}</span></td><td>{_h(u.get('username') or '')}</td></tr>"
        )
    table = f"""
    <table class="table">
      <thead><tr><th>Role</th><th>Username</th></tr></thead>
      <tbody>{''.join(rows)}</tbody>
    </table>
    """ if rows else "<p class=\"muted\">No users.</p>"

    body = f"""
<section class="panel">
  <div class="mast">
    <div>
      <h1>Admin</h1>
      <p class="muted">Signed in as <strong>{_h(current_user)}</strong>. Create users here, then share files from Browse (··· → Share).</p>
    </div>
  </div>

  <div class="grid">
    <form class="card card--inset" method="POST" action="/admin/create-user">
      <h2>Create User</h2>
      <p class="muted">Tip: set a temporary password and send it to the user. They can sign in at <code class="code">/login</code>.</p>
      <label class="field">
        <span>Username</span>
        <input id="newUserUsername" name="username" autocomplete="username" required />
      </label>
      <label class="field">
        <span>Password</span>
        <div class="pwrow">
          <input id="newUserPassword" name="password" type="password" autocomplete="new-password" required />
          <button class="btn btn--ghost btn--sm" type="button" id="toggleUserPw">Show</button>
          <button class="btn btn--ghost btn--sm" type="button" id="genUserPw">Generate</button>
        </div>
      </label>
      <label class="check">
        <input name="is_admin" type="checkbox" value="1" />
        <span>Make this user an admin</span>
      </label>
      <button class="btn btn--primary" type="submit">Create</button>
    </form>

    <div class="card card--inset">
      <h2>Users</h2>
      {table}
    </div>
  </div>
</section>
"""
    return page("Admin", body, user=current_user, is_admin=True, active="admin")


def shared_index_page(
    *,
    incoming: list,
    outgoing: list,
    user: str | None = None,
    is_admin: bool = False,
) -> bytes:
    def badge(perm: str) -> str:
        p = (perm or "ro").lower()
        if p == "rw":
            return '<span class="badge badge--rw">read/write</span>'
        return '<span class="badge badge--ro">read-only</span>'

    inc_rows = []
    for s in incoming or ():
        inc_rows.append(
            "<tr>"
            f"<td>{_h(getattr(s, 'owner_username', '') or '')}</td>"
            f"<td><code class=\"code\">/{_h(getattr(s, 'root_rel', '') or '')}</code></td>"
            f"<td>{badge(getattr(s, 'perm', 'ro'))}</td>"
            f"<td><a class=\"btn btn--ghost\" href=\"/shared/browse?sid={int(getattr(s, 'id'))}\">Open</a></td>"
            "</tr>"
        )
    inc_table = (
        f"""
    <table class="table">
      <thead><tr><th>From</th><th>Shared Path</th><th>Permission</th><th></th></tr></thead>
      <tbody>{''.join(inc_rows)}</tbody>
    </table>
    """
        if inc_rows
        else "<p class=\"muted\">Nothing shared with you yet.</p>"
    )

    out_rows = []
    for s in outgoing or ():
        out_rows.append(
            "<tr>"
            f"<td>{_h(getattr(s, 'target_username', '') or '')}</td>"
            f"<td><code class=\"code\">/{_h(getattr(s, 'root_rel', '') or '')}</code></td>"
            f"<td>{badge(getattr(s, 'perm', 'ro'))}</td>"
            "<td>"
            f"<form method=\"POST\" action=\"/shared/revoke\" style=\"margin:0\">"
            f"<input type=\"hidden\" name=\"id\" value=\"{int(getattr(s, 'id'))}\" />"
            f"<button class=\"btn btn--ghost danger\" type=\"submit\">Revoke</button>"
            f"</form>"
            "</td>"
            "</tr>"
        )
    out_table = (
        f"""
    <table class="table">
      <thead><tr><th>To</th><th>Shared Path</th><th>Permission</th><th></th></tr></thead>
      <tbody>{''.join(out_rows)}</tbody>
    </table>
    """
        if out_rows
        else "<p class=\"muted\">You have not shared anything yet.</p>"
    )

    body = f"""
<section class="panel">
  <div class="mast">
    <div>
      <h1>Shared</h1>
      <p class="muted">Things shared with you, and things you shared to others.</p>
    </div>
    <div class="row">
      <a class="btn btn--ghost" href="/">Go to Browse</a>
    </div>
  </div>

  <div class="grid">
    <div class="card card--inset">
      <h2>Shared With Me</h2>
      {inc_table}
    </div>
    <div class="card card--inset">
      <h2>Shared By Me</h2>
      <p class="muted">Tip: share from Browse using an item’s actions menu (···).</p>
      {out_table}
    </div>
  </div>
</section>
"""
    return page("Shared", body, user=user, is_admin=is_admin, active="shared")


def shared_browse_page(
    rel: str,
    *,
    share_id: int,
    owner: str,
    perm: str,
    user: str | None = None,
    is_admin: bool = False,
) -> bytes:
    rel_disp = rel or ""
    body = f"""
<section class="panel">
  <div class="mast">
    <div>
      <h1>Shared from {_h(owner)}</h1>
      <div class="crumbs" id="crumbs" data-path="{_h(rel_disp)}"></div>
      <p class="muted mast__hint">Folder: <code class="code">{_h('/' + rel_disp)}</code></p>
    </div>
    <div class="row">
      <a class="btn btn--ghost" href="/shared">Back</a>
    </div>
  </div>
  <div id="app"></div>
</section>
"""
    return page(
        "Shared Browse",
        body,
        boot={"mode": "shared", "shareId": int(share_id), "sharePerm": (perm or "ro"), "path": rel},
        user=user,
        is_admin=is_admin,
        active="shared",
    )

def help_page(*, user: str | None = None, is_admin: bool = False) -> bytes:
    body = """
<section class="panel">
  <div class="mast">
    <div>
      <h1>Help</h1>
      <p class="muted">Shortcuts and how things work.</p>
    </div>
  </div>
  <div class="grid">
    <div class="card card--inset">
      <h2>Browse</h2>
      <ul class="list">
        <li><strong>Upload:</strong> use the upload drop zone or the Upload button.</li>
        <li><strong>New folder:</strong> create folders inline from the Browse toolbar.</li>
        <li><strong>Rename/Move:</strong> use item actions, enter a new relative path.</li>
        <li><strong>Delete:</strong> files delete immediately; folders can be recursive.</li>
      </ul>
    </div>
    <div class="card card--inset">
      <h2>Edit</h2>
      <ul class="list">
        <li><strong>Save:</strong> click Save or use Ctrl/Cmd+S.</li>
        <li><strong>Large files:</strong> editing is disabled; download instead.</li>
      </ul>
    </div>
  </div>
</section>
"""
    return page("Help", body, user=user, is_admin=is_admin, active="help")


def browse_page(rel: str, *, user: str | None = None, is_admin: bool = False) -> bytes:
    rel_disp = rel or ""
    body = f"""
<section class="panel">
  <div class="mast">
    <div>
      <h1>Browse</h1>
      <div class="crumbs" id="crumbs" data-path="{_h(rel_disp)}"></div>
      <p class="muted mast__hint">Folder: <code class="code">{_h('/' + rel_disp)}</code></p>
    </div>
    <div class="row">
      <a class="btn btn--ghost" href="/new?path={quote(rel)}">Upload</a>
    </div>
  </div>
  <div id="app"></div>
</section>
"""
    return page("Browse", body, boot={"path": rel}, user=user, is_admin=is_admin, active="browse")


def new_page(rel: str, *, user: str | None = None, is_admin: bool = False) -> bytes:
    body = f"""
<section class="panel">
  <div class="mast">
    <div>
      <h1>Upload</h1>
      <p class="muted">Destination: <code class="code">{_h('/' + (rel or ''))}</code></p>
    </div>
    <div class="row">
      <a class="btn btn--ghost" href="/?path={quote(rel)}">Back</a>
    </div>
  </div>

  <div class="grid">
    <form class="card card--inset" id="mkdirForm">
      <h2>New Folder</h2>
      <label class="field">
        <span>Name</span>
        <input name="name" placeholder="docs" required />
      </label>
      <button class="btn btn--primary" type="submit">Create</button>
    </form>

    <form class="card card--inset" id="uploadForm">
      <h2>Upload File</h2>
      <label class="field">
        <span>File</span>
        <input name="file" type="file" required />
      </label>
      <button class="btn btn--primary" type="submit">Upload</button>
    </form>
  </div>
</section>
"""
    return page("Upload", body, boot={"path": rel}, user=user, is_admin=is_admin, active="new")


def view_page(
    rel: str,
    *,
    name: str,
    kind: str,
    content: str | None,
    too_large: bool,
    user: str | None = None,
    is_admin: bool = False,
    share: dict | None = None,
) -> bytes:
    title = f"View: {name}"
    share = share or None
    is_shared = bool(share and int(share.get("id") or 0))
    sid = int(share.get("id") or 0) if is_shared else 0
    perm = (share.get("perm") if is_shared else "") or "ro"
    can_edit = (perm or "").lower() == "rw"
    if is_shared:
        edit_href = f"/shared/edit?sid={sid}&path={quote(rel)}"
        view_back = parent_dir(rel)
        back_href = f"/shared/browse?sid={sid}&path={quote(view_back)}" if view_back else "/shared"
        dl_href = f"/api/shared/download?sid={sid}&path={quote(rel)}"
    else:
        edit_href = f"/edit?path={quote(rel)}"
        back_href = f"/?path={quote(parent_dir(rel))}"
        dl_href = f"/api/download?path={quote(rel)}"
    if kind == "text" and content is not None:
        safe = _h(content)
        note = '<p class="muted">Rendered as plain text.</p>'
        if too_large:
            note = '<p class="warn">File is large; showing a truncated preview.</p>'
        body = f"""
<section class="panel">
  <div class="mast">
    <div>
      <h1>{_h(name)}</h1>
      {note}
    </div>
    <div class="row">
      {f'<a class="btn btn--primary" href="{edit_href}">Edit</a>' if can_edit else ''}
      <a class="btn btn--ghost" href="{dl_href}">Download</a>
      <a class="btn btn--ghost" href="{back_href}">Back</a>
    </div>
  </div>
  <pre class="preview">{safe}</pre>
</section>
"""
        return page(title, body, user=user, is_admin=is_admin)

    body = f"""
<section class="panel">
  <div class="mast">
    <div>
      <h1>{_h(name)}</h1>
      <p class="muted">Binary or non-previewable file.</p>
    </div>
    <div class="row">
      <a class="btn btn--primary" href="{dl_href}">Download</a>
      <a class="btn btn--ghost" href="{back_href}">Back</a>
    </div>
  </div>
</section>
"""
    return page(title, body, user=user, is_admin=is_admin)


def edit_page(
    rel: str,
    *,
    name: str,
    content: str,
    too_large: bool,
    user: str | None = None,
    is_admin: bool = False,
    share: dict | None = None,
) -> bytes:
    title = f"Edit: {name}"
    share = share or None
    is_shared = bool(share and int(share.get("id") or 0))
    sid = int(share.get("id") or 0) if is_shared else 0
    if is_shared:
        view_href = f"/shared/view?sid={sid}&path={quote(rel)}"
        back_rel = parent_dir(rel)
        back_href = f"/shared/browse?sid={sid}&path={quote(back_rel)}" if back_rel else "/shared"
        dl_href = f"/api/shared/download?sid={sid}&path={quote(rel)}"
        boot = {"mode": "shared", "shareId": sid, "sharePerm": (share.get("perm") or "ro"), "path": rel, "tooLarge": too_large}
    else:
        view_href = f"/view?path={quote(rel)}"
        back_href = f"/?path={quote(parent_dir(rel))}"
        dl_href = f"/api/download?path={quote(rel)}"
        boot = {"path": rel, "tooLarge": too_large}
    note = '<p class="muted">Edits are saved as UTF-8 text.</p>'
    if too_large:
        note = '<p class="warn">File is large; editing is disabled. Download instead.</p>'
    disabled = "disabled" if too_large else ""
    body = f"""
<section class="panel">
  <div class="mast">
    <div>
      <h1>Edit</h1>
      <p class="muted">File: <code class="code">{_h('/' + rel)}</code></p>
      {note}
    </div>
    <div class="row">
      <a class="btn btn--ghost" href="{view_href}">View</a>
      <a class="btn btn--ghost" href="{dl_href}">Download</a>
      <a class="btn btn--ghost" href="{back_href}">Back</a>
    </div>
  </div>

  <form id="editForm" class="editor">
    <textarea name="content" spellcheck="false" {disabled}>{_h(content)}</textarea>
    <div class="row row--space editor__bar">
      <span class="muted" id="saveStatus"></span>
      <button class="btn btn--primary" type="submit" {disabled}>Save</button>
    </div>
  </form>
</section>
"""
    return page(title, body, boot=boot, user=user, is_admin=is_admin)


def parent_dir(rel: str) -> str:
    rel = rel or ""
    if not rel or "/" not in rel:
        return ""
    return rel.rsplit("/", 1)[0]
