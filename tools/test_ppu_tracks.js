#!/usr/bin/env node
/* Unit checks for js/ppu-tracks.js: legacy single tracking, split shipments, mixed carriers, share text, partner pills. */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const root = path.join(__dirname, "..");
function load(file) {
  const ctx = { window: {}, globalThis: {} };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(root, file), "utf8"), ctx);
  return ctx.PPUTracks;
}
const T = load("js/ppu-tracks.js");
load("staging/js/ppu-tracks.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("ok", name); };

ok("legacy single number + carrier", () => {
  const list = T.parse("9400111899223197428490", "USPS");
  assert.strictEqual(JSON.stringify(list), JSON.stringify([{ c: "USPS", n: "9400111899223197428490" }]));
  const packed = T.pack(list);
  assert.strictEqual(packed.number, "9400111899223197428490");
  assert.strictEqual(packed.carrier, "USPS");
});

ok("blank rows are ignored and all-blank clears", () => {
  assert.strictEqual(JSON.stringify(T.pack([{ c: "USPS", n: "" }, { c: "", n: "  " }])), JSON.stringify({ number: null, carrier: null, packed: null, list: [] }));
  assert.strictEqual(JSON.stringify(T.parse("", "UPS")), "[]");
});

ok("multiple mixed carriers round-trip", () => {
  const packed = T.pack([{ c: "USPS", n: "9400111899223197428490" }, { c: "UPS", n: "1Z999AA10123456784" }, { c: "FedEx", n: "123456789012" }]);
  assert.strictEqual(packed.number, "USPS:9400111899223197428490\nUPS:1Z999AA10123456784\nFedEx:123456789012");
  assert.strictEqual(packed.carrier, "USPS");
  assert.strictEqual(JSON.stringify(T.parse(packed.number, packed.carrier)), JSON.stringify([
    { c: "USPS", n: "9400111899223197428490" },
    { c: "UPS", n: "1Z999AA10123456784" },
    { c: "FedEx", n: "123456789012" }
  ]));
});

ok("display never shows the packed CARRIER:NUMBER storage form", () => {
  const raw = "USPS:9400111899223197428490\nUPS:1Z999AA10123456784";
  assert.strictEqual(T.display(raw), "USPS 9400111899223197428490, UPS 1Z999AA10123456784");
  assert.ok(!T.display(raw).includes("USPS:"));
});

ok("share text stays crisp for one tracking number", () => {
  const text = T.shareLines([{ c: "USPS", n: "9400111899223197428490" }]);
  assert.ok(text.startsWith("USPS tracking: 9400111899223197428490\n"));
  assert.ok(text.includes("tools.usps.com"));
  assert.ok(!text.includes("Box 1"));
});

ok("share text lists every split shipment with a carrier link", () => {
  const text = T.shareLines([{ c: "USPS", n: "9400111899223197428490" }, { c: "UPS", n: "1Z999AA10123456784" }]);
  assert.ok(text.includes("Box 1 · USPS tracking: 9400111899223197428490"));
  assert.ok(text.includes("Box 2 · UPS tracking: 1Z999AA10123456784"));
  assert.ok(text.includes("ups.com/track"));
});

ok("partner pills: one stays Group shipment, two become Box 1 / Box 2", () => {
  const one = T.linksHtml([{ c: "USPS", n: "9400111899223197428490" }], { label: "Group shipment" });
  assert.ok(one.includes("Group shipment"));
  assert.ok(!one.includes("Box 1"));
  const two = T.linksHtml([{ c: "USPS", n: "9400111899223197428490" }, { c: "DHL", n: "1234567890" }], { label: "Group shipment", box: true });
  assert.ok(two.includes("Box 1") && two.includes("Box 2"));
  assert.ok(two.includes("dhl.com"));
});

ok("comma-separated PO entry packs into the multi format", () => {
  const packed = T.pack(T.parse("9400111899223197428490, 1Z999AA10123456784"));
  assert.strictEqual(T.parse(packed.packed).length, 2);
});

ok("fromGroup reads legacy and packed rows", () => {
  assert.strictEqual(T.fromGroup({ tracking_number: "1Z999AA10123456784", tracking_carrier: "UPS" })[0].c, "UPS");
  assert.strictEqual(T.fromGroup({ tracking_number: "USPS:9400111899223197428490\nUPS:1Z999AA10123456784" }).length, 2);
});

ok("validation matches the existing 6-40 tracking rule", () => {
  assert.ok(T.valid("1Z999AA10123456784"));
  assert.ok(!T.valid("abc"));
  assert.ok(!T.valid("bad number!"));
});

ok("clearing every row stores null, not a leftover packed value", () => {
  const stored = T.store([]);
  assert.strictEqual(stored.tracking, null);
  assert.strictEqual(stored.carrier, null);
  assert.strictEqual(T.pack([{ c: "UPS", n: "" }]).packed, null);
});

ok("one linked PO still syncs together; two stay independent", () => {
  assert.strictEqual(T.syncsTogether([{ id: 1 }], []), true);
  assert.strictEqual(T.syncsTogether([{ id: 1 }], [{ po_number: "PP-PO1" }]), false);
  assert.strictEqual(T.syncsTogether([{ id: 1 }, { id: 2 }], []), false);
});

ok("17Track links for a single group tracking number", () => {
  assert.strictEqual(T.track17("9400111899223197428490"), "https://t.17track.net/en#nums=9400111899223197428490");
  const html = T.linksHtml([{ c: "USPS", n: "9400111899223197428490" }], { label: "Group shipment", via: "17track" });
  assert.ok(html.includes("https://t.17track.net/en#nums=9400111899223197428490"));
  assert.ok(!html.includes("tools.usps.com"));
});

ok("17Track links for every box plus a track-all URL", () => {
  const list = [{ c: "USPS", n: "9400111899223197428490" }, { c: "UPS", n: "1Z999AA10123456784" }];
  const html = T.linksHtml(list, { label: "Group shipment", box: true, via: "17track" });
  assert.ok(html.includes("https://t.17track.net/en#nums=9400111899223197428490"));
  assert.ok(html.includes("https://t.17track.net/en#nums=1Z999AA10123456784"));
  assert.ok(html.includes("Track all on 17Track"));
  assert.strictEqual(T.track17All(list), "https://t.17track.net/en#nums=9400111899223197428490,1Z999AA10123456784");
  const share = T.shareLines(list, n => T.track17(n));
  assert.ok(share.includes("https://t.17track.net/en#nums=9400111899223197428490"));
  assert.ok(share.includes("https://t.17track.net/en#nums=1Z999AA10123456784"));
});

ok("domestic partner-order links still go to the carrier page", () => {
  assert.ok(T.trackLink("1Z999AA10123456784", "UPS").includes("ups.com/track"));
});

ok("group mail, partner page, and share text use 17Track", () => {
  const mail = fs.readFileSync(path.join(root, "server/functions/ppu-group-mail/index.ts"), "utf8");
  const partner = fs.readFileSync(path.join(root, "js/ppu-partner.js"), "utf8");
  const owner = fs.readFileSync(path.join(root, "js/ppu-owner-group.js"), "utf8");
  assert.ok(mail.includes("function track17(") && mail.includes("Track package") && !/Track on 17Track/.test(mail));
  assert.ok(partner.includes("via: \"17track\"") && partner.includes("track17"));
  assert.ok(owner.includes("via: \"17track\"") && owner.includes("T.track17"));
});

ok("inventory editor keeps per-box carriers and admin/CSV show clean tracking", () => {
  const inv = fs.readFileSync(path.join(root, "inventory.html"), "utf8");
  const admin = fs.readFileSync(path.join(root, "admin.html"), "utf8");
  const writer = fs.readFileSync(path.join(root, "report-writer.html"), "utf8");
  const ops7 = fs.readFileSync(path.join(root, "js/pst-owner-ops7.js"), "utf8");
  assert.ok(inv.includes("PPUTracks.editorHtml") && inv.includes("askIncomingTracking"));
  assert.ok(!inv.includes("separate numbers with commas"));
  assert.ok(admin.includes("PPUTracks.display(incoming.tracking_number)"));
  assert.ok(writer.includes('field==="tracking_number"&&window.PPUTracks?PPUTracks.display(value)'));
  assert.ok(ops7.includes("fmt(f, value(r, f))"));
});

console.log(`\n${n} checks passed`);
