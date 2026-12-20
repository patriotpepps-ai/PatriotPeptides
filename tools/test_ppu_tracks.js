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

console.log(`\n${n} checks passed`);
