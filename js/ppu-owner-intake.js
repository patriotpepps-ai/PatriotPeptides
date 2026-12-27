/* Patriot Peptides USA · emailed orders (Dec 27 2026, Jeff). Orders a vendor emails in wait on Today as drafts.
   "Review and approve" opens the custom order screen filled in. Nothing is ordered, charged or sent until the owner saves it there.
   The email is read by the ppu-order-intake function (server/sql/99ay_order_intake.sql). */
(() => {
  const P = window.PST; if (!P) return;
  const { esc, money } = P, db = () => P.client(), r2 = n => Math.round(Number(n || 0) * 100) / 100;
  let rows = [];
  const when = d => new Date(d).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const card = r => {
    const items = r.items || [], un = r.unread || [], total = r2(items.reduce((n, i) => n + i.qty * i.price, 0));
    return `<div class="mkcard" data-ink="${esc(r.id)}" style="display:grid;gap:8px;margin:0 0 12px;overflow-wrap:anywhere"><div><b>Emailed order from ${esc(r.sender_name || r.from_email)}</b><small class="muted" style="display:block">${esc(when(r.created_at))}${r.subject ? ` · ${esc(r.subject)}` : ""}</small></div>
${items.map(i => `<div style="display:flex;justify-content:space-between;gap:12px"><span>${esc(i.qty)}× ${esc(i.name)}<small class="muted" style="display:block">${esc(i.strength || "")}</small>${i.note ? `<small style="display:block;color:#E5384F"><b>Check:</b> ${esc(i.note)}</small>` : ""}</span><b>${money(r2(i.qty * i.price))}</b></div>`).join("") || `<p class="muted small" style="margin:0">No items could be read from this email. Open it below and add them yourself.</p>`}
${items.length ? `<div style="display:flex;justify-content:space-between;border-top:1px solid var(--line);padding-top:8px"><span>Items at their list prices</span><b>${money(total)}</b></div>` : ""}
${un.length ? `<small style="color:#E5384F"><b>Not matched to a product:</b> ${un.map(esc).join(" · ")}</small>` : ""}${r.files ? `<small style="color:#E5384F"><b>Check:</b> the email had ${r.files === 1 ? "an attachment" : `${Number(r.files)} attachments`}, which isn't read.</small>` : ""}
<details><summary class="small">Read the email</summary><div class="small" style="white-space:pre-wrap;margin-top:6px;max-height:260px;overflow-y:auto">${esc(r.body || "(empty)")}</div></details>
<div class="obar" style="display:flex;gap:8px"><button class="btn primary" type="button" data-inkok style="flex:1">Review and approve</button><button class="btn ghost" type="button" data-inkno>Delete</button></div></div>`;
  };
  const draw = () => { const el = document.querySelector("[data-intake]"); if (el) el.innerHTML = rows.map(card).join(""); };
  async function check() {
    const { data, error } = await db().from("ppu_order_intake").select("id,from_email,sender_name,subject,body,items,unread,files,created_at").eq("status", "new").order("created_at");
    if (!error) { rows = data || []; draw(); }
  }
  const set = async (id, status, order) => { const { error } = await db().rpc("ppu_order_intake_set", { p_id: id, p_status: status, p_order: order || null }); if (error) throw error; };
  document.addEventListener("click", async e => {
    const ok = e.target.closest?.("[data-inkok]"), no = e.target.closest?.("[data-inkno]"); if (!ok && !no) return;
    const r = rows.find(x => x.id === e.target.closest("[data-ink]")?.dataset.ink); if (!r) return;
    if (ok) {
      if (!window.PSTOps?.customOrder) { P.toast("Custom orders didn't load. Refresh the app."); return; }
      PSTOps.customOrder(null, { email: r.from_email, name: r.sender_name, lines: (r.items || []).map(i => ({ name: i.name, strength: i.strength || "", qty: i.qty, price: Number(i.price).toFixed(2), note: i.note })), unread: r.unread || [],
        saved: async id => { try { await set(r.id, "ordered", id); } catch (x) { P.toast("The order is saved, but the emailed draft is still here: " + (x.message || x)); } await check(); } });
      return;
    }
    if (!no.dataset.sure) { no.dataset.sure = "1"; no.textContent = "Tap again to delete"; setTimeout(() => { if (no.isConnected) { delete no.dataset.sure; no.textContent = "Delete"; } }, 4000); return; }
    no.disabled = true;
    try { await set(r.id, "deleted"); P.toast("Deleted. Nobody was told."); } catch (x) { P.toast(x.message || "Couldn't delete it."); }
    check();
  });
  window.PPUIntake = { check, slot: () => `<div data-intake></div>` };
})();
