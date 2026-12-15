// Shared helpers for the Shocksland pages

var cfg = window.SHOCKS || {};
// The pages only work after the 2 settings in config.js are filled in
var configured = !!(cfg.url && cfg.key && cfg.url.indexOf("YOUR_") !== 0 && cfg.key.indexOf("YOUR_") !== 0);
// The platform name comes from config.js, so a rename is one edit
var BRAND = cfg.brand || "Irun Oba";
document.querySelectorAll(".brand").forEach(function (b) { b.textContent = BRAND.toUpperCase(); });

// The kinds of provider on the platform. The keys must match the database check.
var CATEGORIES = {
  barber: "Barber",
  trainer: "Fitness trainer",
  plumber: "Plumber",
  electrician: "Electrician",
  carpenter: "Carpenter",
  other: "Other service"
};
function categoryName(key) { return CATEGORIES[key] || CATEGORIES.other; }

// Fill a dropdown with the categories
function fillCategories(select, includeAll) {
  select.textContent = "";
  if (includeAll) select.appendChild(el("option", { value: "", text: "All services" }));
  Object.keys(CATEGORIES).forEach(function (k) { select.appendChild(el("option", { value: k, text: CATEGORIES[k] })); });
}

var db = configured ? window.supabase.createClient(cfg.url, cfg.key) : null;

// Build a page element safely. Text is never read as HTML, so nobody can inject code.
function el(tag, attrs, kids) {
  var e = document.createElement(tag);
  Object.keys(attrs || {}).forEach(function (k) {
    if (k === "text") e.textContent = attrs[k];
    else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]);
    else e.setAttribute(k, attrs[k]);
  });
  (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
  return e;
}

function naira(n) {
  return "₦" + Number(n).toLocaleString("en-US");
}

// Turn 08012345678 into 2348012345678 so the WhatsApp link works
function waNumber(raw) {
  var d = String(raw || "").replace(/\D/g, "");
  if (d.length === 11 && d.charAt(0) === "0") d = "234" + d.slice(1);
  return d;
}

function waLink(number, text) {
  var n = waNumber(number);
  if (!n) return "#";
  return "https://wa.me/" + n + "?text=" + encodeURIComponent(text);
}

// Shrink a phone photo before uploading, so it is fast and uses little data
function resizeImage(file, maxSide) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      var c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (blob) {
        if (blob) resolve(blob); else reject(new Error("Could not read that photo."));
      }, "image/jpeg", 0.85);
    };
    img.onerror = function () { reject(new Error("That file is not a photo.")); };
    img.src = url;
  });
}

// Show a message in a box. bad = true makes it red.
function say(box, text, bad) {
  box.textContent = text || "";
  box.className = "msg" + (bad ? " bad" : "") + (text ? "" : " hide");
}

// Map pins use the free OpenStreetMap tiles
function makeMap(elementId) {
  L.Icon.Default.imagePath = "vendor/leaflet/images/";
  var map = L.map(elementId).setView([6.5244, 3.3792], 11); // starts on Lagos
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(map);
  return map;
}
