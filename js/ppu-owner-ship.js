/* Patriot Peptides USA · owner app: ship an order with Pirate Ship (Dec 29 2026, Jeff). Replaces the Shippo label screen.
   Order → "Ship with Pirate Ship": copy the address and open Pirate Ship, buy the label there, come back and paste the tracking
   number. The carrier is read from the number. pst-owner-ops.js shipFlow records the shipment and sends the usual email.
   Also shows where a shipped package is (ppu_tracking, filled by the ppu-track-delivery function) and keeps the ship-from address
   (printed on POs) and box sizes in ppu_ship_settings. */
(function () {
  "use strict";
  const P = window.PST; if (!P) return;
  const { $$, esc } = P;
  const PIRATE = "https://ship.pirateship.com/ship";
  const st = document.createElement("style");
  st.textContent = `.shstep{border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:12px 0}.shstep>b:first-child{display:block;margin-bottom:6px}.shstep address{font-style:normal;line-height:1.45;margin:0 0 10px;user-select:all;-webkit-user-select:all}
.shbox{font-weight:700;margin:8px 0 10px}.shpaste{display:flex;gap:8px;align-items:flex-end}.shpaste label{flex:1;min-width:0;margin:0}.shpaste .btn{flex:none}
.shtrack{display:block;margin:6px 0;padding:9px 12px;border:1px solid var(--line);border-left:4px solid var(--navy,#12266E);border-radius:8px;font-size:14px}.shtrack.ok{border-left-color:#0f8a3b}.shtrack.bad{border-left-color:#C8102E}.shtrack small{display:block;color:var(--muted)}
.lbpk{display:grid;grid-template-columns:repeat(4,1fr) auto;gap:6px;align-items:end;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--line)}.lbpk label:first-child{grid-column:1/-1}.lbpk input{width:100%;min-width:0}
.opill.exp{background:#c3262c;color:#fff}`;
  document.head.appendChild(st);

  const isExpress = o => o.shipping_service === "express" || /Delivery method: Shipping · EXPRESS/i.test(o.customer_notes || "");

  /* ---------- tracking number: find it in whatever was pasted, and say who carries it ---------- */
  function readTracking(text) {
    const t = String(text || "").toUpperCase(), tight = t.replace(/[ \-]/g, "");
    const hit = (re, carrier) => { const m = tight.match(re); return m ? { carrier, number: m[1] } : null; };
    return hit(/(?:^|[^0-9A-Z])(1Z[0-9A-Z]{16})(?![0-9A-Z])/, "UPS") || hit(/(1Z[0-9A-Z]{16})(?![0-9A-Z])/, "UPS")
      || hit(/(?:^|\D)(?:420\d{5}(?:\d{4})?)?(9[1-5]\d{20})(?!\d)/, "USPS")
      || hit(/(?:^|\D)(96\d{20})(?!\d)/, "FedEx") || hit(/(?:^|\D)(\d{15}|\d{12})(?!\d)/, "FedEx") || null;
  }

  async function settings() { const { data } = await P.client().from("ppu_ship_settings").select("*").eq("id", 1).maybeSingle(); return data || { packages: [] }; }
  const size = p => `${p.length} × ${p.width} × ${p.height} in · ${p.weight_oz} oz`;

  /* ---------- the top part of the ship form ---------- */
  const steps = (o, addr) => `${isExpress(o) ? `<p class="small" style="margin:6px 0 0"><span class="opill exp">EXPRESS</span> They paid for Express. Pick <b>Priority Mail Express</b> in Pirate Ship.</p>` : ""}
<div class="shstep" data-shpirate><b>1. Buy the label</b>${addr.length ? `<address>${addr.map(esc).join("<br>")}</address>` : `<p class="notice err">There's no shipping address on this order.</p>`}
<div data-shboxes></div>${addr.length ? `<button class="btn primary wide" type="button" data-shgo>Copy address &amp; open Pirate Ship</button><p class="muted small" style="margin:8px 0 0">In Pirate Ship: <b>Create a Single Label</b>, then <b>Paste Address</b>. After you buy it, download the 4 × 6 label.</p>` : ""}</div>`;
  const trackField = `<div class="shpaste"><label data-trk>Tracking number<input name="tracking" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Tracking number" required></label><button class="btn ghost" type="button" data-shpastebtn>Paste</button></div>`;

  /* ---------- tracking box on the order itself (any carrier) ---------- */
  const quick = () => `<form class="shstep" data-qtrk><b>Already have a label?</b><div class="shpaste"><label>Tracking number<input name="qt" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="From any carrier"></label><button class="btn primary" type="submit">Add</button></div><p class="status small" data-qs role="status" style="margin:6px 0 0"></p></form>`;
  function wireQuick(f, go) {
    f?.addEventListener("submit", e => {
      e.preventDefault(); const raw = f.qt.value.trim(), r = readTracking(raw), t = r ? r.number : raw.replace(/[\s-]+/g, "").toUpperCase();
      if (!/^[0-9A-Z]{8,40}$/.test(t) || !/\d/.test(t)) { f.querySelector("[data-qs]").textContent = "Type or paste the tracking number first."; return; }
      go(t, r?.carrier || "");
    });
  }

  function wire(f, o, addr) {
    const note = t => { f.querySelector("[data-shs]").textContent = t; };
    const pick = c => { const r = [...f.querySelectorAll("[name=carrier]")].find(x => x.value === c); if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); } };
    const take = text => { const r = readTracking(text); if (!r) return false; f.tracking.value = r.number; pick(r.carrier); note(`${r.carrier} number found.`); return true; };
    f.querySelector("[data-shgo]")?.addEventListener("click", e => { // copy and open in the same tap, or iPhone blocks one of them
      const b = e.currentTarget, text = addr.join("\n");
      const copied = navigator.clipboard?.writeText ? navigator.clipboard.writeText(text) : Promise.reject();
      window.open(PIRATE, "_blank", "noopener");
      copied.then(() => { b.textContent = "Address copied ✓ Open Pirate Ship again"; }, () => note("The address didn't copy. Press and hold it above to copy it."));
    });
    f.querySelector("[data-shpastebtn]").addEventListener("click", async () => {
      let t = ""; try { t = await navigator.clipboard.readText(); } catch { f.tracking.focus(); return note("Press and hold the box, then tap Paste."); }
      if (!take(t)) note("That isn't a tracking number I know. Type it in and pick who is carrying it.");
    });
    f.tracking.addEventListener("input", () => { const r = readTracking(f.tracking.value); if (r) pick(r.carrier); });
    f.tracking.addEventListener("change", () => take(f.tracking.value));
    settings().then(s => {
      const pks = Array.isArray(s.packages) ? s.packages : [], el = f.querySelector("[data-shboxes]"); if (!el) return;
      el.innerHTML = pks.length ? `<div class="chips">${pks.map((p, i) => `<label class="chip"><input type="radio" name="shbox" value="${i}"${i ? "" : " checked"}><span>${esc(p.name)}</span></label>`).join("")}</div><p class="shbox" data-shsize>${esc(size(pks[0]))}</p>` : "";
      el.addEventListener("change", e => { if (e.target.name === "shbox") el.querySelector("[data-shsize]").textContent = size(pks[Number(e.target.value)]); });
    }).catch(() => {});
  }

  /* ---------- where the package is ---------- */
  const day = d => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const WORDS = { PRE_TRANSIT: "Label made, waiting for the carrier", TRANSIT: "On the way", DELIVERED: "Delivered", RETURNED: "Coming back to you", FAILURE: "Delivery problem", UNKNOWN: "No tracking news yet" };
  async function mount(o, el) {
    if (!el) return;
    const { data, error } = await P.client().from("ppu_tracking").select("*").eq("order_id", o.id).order("checked_at", { ascending: false });
    if (error || !data?.length) { el.innerHTML = ""; return; }
    el.innerHTML = data.map(t => { const eta = t.eta && /TRANSIT/.test(t.status) ? ` · due ${new Date(t.eta).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}` : ""; // the carrier's date, not shifted to this phone's time zone
      return `<div class="shtrack ${t.status === "DELIVERED" ? "ok" : /RETURNED|FAILURE/.test(t.status) ? "bad" : ""}"><b>${esc(WORDS[t.status] || WORDS.UNKNOWN)}</b>${t.status === "DELIVERED" && t.status_at ? ` ${esc(day(t.status_at))}` : eta}${t.detail ? `<small>${esc(t.detail)}</small>` : ""}<small>Checked ${esc(new Date(t.checked_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</small></div>`; }).join("");
  }

  /* ---------- your address and boxes ---------- */
  async function settingsSheet() {
    const s = await settings(), pk = s.packages?.length ? s.packages : [{}];
    const row = p => `<div class="lbpk" data-pk><label>Name<input name="pn" value="${esc(p.name || "")}" placeholder="Padded mailer"></label>${[["pl", "L in", p.length], ["pw", "W in", p.width], ["ph", "H in", p.height], ["po", "oz", p.weight_oz]].map(([n, l, v]) => `<label>${l}<input name="${n}" inputmode="decimal" value="${esc(v ?? "")}"></label>`).join("")}<button class="btn ghost sm" type="button" data-pkrm aria-label="Remove this box">✕</button></div>`;
    const F = [["from_street1", "Street", 1], ["from_street2", "Apt, suite (optional)"], ["from_city", "City", 1], ["from_state", "State", 1], ["from_zip", "ZIP", 1]];
    const w = P.sheet(`<form class="osheet"><h2 class="serif">Boxes and address</h2><p class="kick" style="margin:12px 0 6px">Your boxes</p><p class="muted small" style="margin:0 0 8px">Inches, and packed weight in ounces.</p><div data-pks>${pk.map(row).join("")}</div><button class="btn ghost sm" type="button" data-pkadd>+ Add a box</button>
<p class="kick" style="margin:18px 0 6px">Your address (prints on purchase orders)</p>${F.map(([n, l, req]) => `<label>${l}<input name="${n}" value="${esc(s[n] || "")}"${req ? " required" : ""}></label>`).join("")}
<p class="muted small">Pirate Ship keeps its own return address. Change that one in Pirate Ship.</p><p class="status" data-ss role="status"></p><button class="btn primary wide" type="submit">Save</button></form>`, { label: "Boxes and address" });
    w.classList.add("full");
    const f = w.querySelector("form"), list = f.querySelector("[data-pks]");
    f.querySelector("[data-pkadd]").addEventListener("click", () => list.insertAdjacentHTML("beforeend", row({})));
    list.addEventListener("click", e => { if (e.target.closest("[data-pkrm]")) e.target.closest("[data-pk]").remove(); });
    f.addEventListener("submit", async e => {
      e.preventDefault(); const b = f.querySelector("[type=submit]"), out = f.querySelector("[data-ss]");
      const packages = $$("[data-pk]", f).map(r => { const v = n => r.querySelector(`[name=${n}]`).value.trim(); return { name: v("pn"), length: Number(v("pl")), width: Number(v("pw")), height: Number(v("ph")), weight_oz: Number(v("po")) }; }).filter(p => p.name || p.length || p.width || p.height || p.weight_oz);
      if (packages.some(p => !p.name || ![p.length, p.width, p.height, p.weight_oz].every(n => n > 0))) { out.textContent = "Each box needs a name, a size and a weight."; return; }
      b.disabled = true; const { error } = await P.client().from("ppu_ship_settings").update({ packages, ...Object.fromEntries(F.map(([n]) => [n, f[n].value.trim()])), updated_at: new Date().toISOString() }).eq("id", 1);
      if (error) { out.textContent = "That didn't save. Try again."; b.disabled = false; return; }
      P.closeSheet(); P.toast("Saved");
    });
  }

  window.PPUShip = { quick, wireQuick, steps, trackField, wire, mount, isExpress, readTracking, settingsSheet };
})();
