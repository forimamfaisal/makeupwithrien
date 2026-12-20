import React, { useState } from "react";
import { api, Button, Field, Modal } from "./ui-shared.jsx";
import { Lookbook } from "./lookbook.jsx";
import { optimize } from "./optimize-image.js";

export function PhotoPicker({ data, purpose, load, selected, onChange, manage = false }) {
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  const [remove, setRemove] = useState("");
  const reference = purpose === "reference";
  async function upload(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    report("");
    setBusy(true);
    try {
      const response = await fetch(`/api/studio/photos/${purpose}`, { method:"POST", body:await optimize(file) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await load();
      onChange?.(result.id);
    } catch (e) {
      report(e.message);
    } finally {
      setBusy(false);
    }
  }
  return <section className="photo-picker">
    {!manage && <Field label={reference ? "Upload private reference" : "Upload portfolio photo"} type="file"
      accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={upload} />}
    {busy && <p role="status">Optimising photo...</p>}
    {error && <p role="alert">{error}</p>}
    <ul>
      {data.library.filter(p => p.purpose === purpose).map((p, index) => <li key={p.id}>
        <button type="button" disabled={busy} aria-label={`${manage ? "Review" : "Select"} ${reference ? "reference" : "portrait"} ${index + 1}`}
          aria-pressed={manage ? undefined : selected.includes(p.id)}
          onClick={() => manage ? setRemove(p.id) : onChange(p.id)}>
          <img src={`/api/studio/photos/${p.id}`} alt="" width="96" height="120" loading="lazy" />
        </button>
        {remove === p.id && <Modal title="Delete original?" onClose={() => setRemove("")}>
          <p>Only unused images can be deleted. This cannot be undone.</p>
          <img className="reference-photo" src={`/api/studio/photos/${p.id}`} alt="Selected original" />
          <Button onClick={async () => {
            try { await api(`/studio/photos/${p.id}`, {}, "DELETE"); await load(); report(""); }
            catch (e) { report(e.message); }
            setRemove("");
          }}>Delete permanently</Button>
        </Modal>}
      </li>)}
    </ul>
  </section>;
}

export function StudioPortfolio({ data, action, load, refreshPublic }) {
  const [draft, setDraft] = useState(null);
  const [before, pair] = useState("");
  const [width, preview] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  const saved = data.tools.gallery;
  const items = draft?.items ?? saved?.value ?? [];
  const change = items => setDraft({ items, revision:draft?.revision ?? saved?.revision ?? 0 });
  const patch = (id, fields) => change(items.map(item => item.id === id ? { ...item, ...fields } : item));
  function select(id) {
    if (before) {
      if (before !== id) patch(before, { before:id, consent:false });
      pair("");
    } else if (!items.some(p => p.id === id)) change([...items, { id, alt:"", service:0, hero:false, before:"", consent:false }]);
  }
  function reorder(from, to) {
    if (from < 0 || to < 0 || to >= items.length || from === to) return;
    const next = items.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  }
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    report("");
    try {
      if (await action("/studio/tools/gallery", { revision:draft.revision, value:items }, "PUT", "Draft saved", report)) setDraft(null);
    } finally { setBusy(false); }
  }
  async function publish() {
    if (!confirm(`Replace the public collection with ${items.length} saved looks? This changes the booking site.`)) return;
    setBusy(true);
    report("");
    try {
      if (await action("/studio/publish", { revision:saved.revision }, "POST", "Collection published", report)) await refreshPublic();
    } finally { setBusy(false); }
  }
  return <section className="panel padded desk">
    <h2>Photo library</h2>
    <p>Uploads are private until you publish. Only upload portraits you have permission to store.</p>
    {before && <p role="status">Choose the before image. <button className="text-button" onClick={() => pair("")}>Cancel pairing</button></p>}
    <PhotoPicker purpose="portfolio" data={data} load={load} selected={items.map(p => p.id)} onChange={select} />
    <form onSubmit={save}>
      <header className="desk-row">
        <h2>Website collection</h2>
        <nav className="desk-row">
          <Button secondary disabled={!items.length} onClick={() => preview(390)}>Phone preview</Button>
          <Button secondary disabled={!items.length} onClick={() => preview(1200)}>Desktop preview</Button>
        </nav>
      </header>
      <p>{draft ? "Unsaved changes" : saved?.revision === data.tools.published?.revision ? "No unpublished changes" : "Saved draft, not yet published"}. Drag to reorder or use the arrow buttons.</p>
      {items.map((p, index) => <article className="gallery-edit desk-line" key={p.id} draggable
        onDragStart={e => e.dataTransfer.setData("application/x-look",p.id)}
        onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); reorder(items.findIndex(row => row.id === e.dataTransfer.getData("application/x-look")),index); }}>
        <figure>
          <img draggable="false" src={`/api/studio/photos/${p.id}`} width="128" height="160" alt={p.alt || "New portrait"} />
          {p.before && <img draggable="false" src={`/api/studio/photos/${p.before}`} width="128" height="160" alt="Before makeup" />}
        </figure>
        <section>
          <Field label="Photo description" required maxLength={240} value={p.alt} onChange={e => patch(p.id,{ alt:e.target.value })} />
          <Field label="Package"><select value={p.service} onChange={e => patch(p.id,{ service:Number(e.target.value) })}>
            <option value={0}>No package</option>
            {data.services.filter(s => s.active).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></Field>
          <label className="desk-check"><input type="checkbox" checked={p.hero}
            onChange={() => change(items.map(row => ({ ...row, hero: row.id === p.id && !p.hero })))} />Use as homepage cover</label>
          <label className="desk-check"><input type="checkbox" required checked={p.consent}
            onChange={e => patch(p.id,{ consent:e.target.checked })} />Client approved public use of {p.before ? "both photos" : "this photo"}</label>
          <footer className="desk-row">
            <Button secondary disabled={!index} onClick={() => reorder(index,index-1)}>Move up</Button>
            <Button secondary disabled={index === items.length - 1} onClick={() => reorder(index,index+1)}>Move down</Button>
            <button type="button" className="text-button" onClick={() => {
              if (p.before) patch(p.id,{ before:"" });
              else { pair(p.id); document.querySelector(".photo-picker")?.scrollIntoView(); }
            }}>{p.before ? "Unpair" : "Add before photo"}</button>
            <button type="button" className="text-button" onClick={() => { change(items.filter(row => row.id !== p.id)); pair(""); }}>Remove from draft</button>
          </footer>
        </section>
      </article>)}
      {error && <p className="error" role="alert">{error}</p>}
      <footer className="desk-row">
        <Button type="submit" secondary disabled={!draft || busy}>Save draft</Button>
        <Button disabled={busy || !!draft || !saved || saved.revision === data.tools.published?.revision} onClick={publish}>Publish collection</Button>
      </footer>
    </form>
    <details><summary>Delete unused photos</summary>
      <h3>Portfolio</h3><PhotoPicker data={data} load={load} purpose="portfolio" manage />
      <h3>Private references</h3><PhotoPicker data={data} load={load} purpose="reference" manage />
    </details>
    {width > 0 && <Modal wide title={width === 390 ? "Phone preview" : "Desktop preview"} onClose={() => preview(0)}>
      <section className="preview-scroll"><section style={{ width }} data-phone={width === 390 || undefined}>
        {items.filter(p => p.hero).map(p => <figure className="preview-cover" key={p.id}>
          <img src={`/api/studio/photos/${p.id}`} alt={p.alt} />
          <figcaption>{data.settings.tagline}</figcaption>
        </figure>)}
        <Lookbook items={items} services={data.services} preview />
      </section></section>
    </Modal>}
  </section>;
}
