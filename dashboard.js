// Stylist dashboard. Sign in, edit the profile, services, photos and map pins.

var user = null;   // the logged in person
var me = null;     // their stylist profile row
var map = null;    // the map on the Locations tab
var pin = null;    // the pin being placed
var pinsLayer = null;

function $(id) { return document.getElementById(id); }

document.title = "Dashboard | " + BRAND;
fillCategories($("c_cat"));
fillCategories($("f_cat"));

// Show one of the 4 main boxes and hide the others
function show(id) {
  ["setup", "auth", "create", "app"].forEach(function (x) { $(x).hidden = (x !== id); });
}

function topBar() {
  var box = $("topright");
  box.textContent = "";
  if (user) box.appendChild(el("button", { class: "btn ghost small", type: "button", text: "Log out", onclick: logout }));
}

async function logout() {
  await db.auth.signOut();
  user = null; me = null;
  topBar();
  show("auth");
}

async function start() {
  if (!configured) { show("setup"); return; }
  var s = await db.auth.getSession();
  if (s.data && s.data.session) {
    user = s.data.session.user;
    await afterLogin();
  } else {
    show("auth");
  }
}

// ---------- sign in ----------

$("authform").addEventListener("submit", function (e) {
  e.preventDefault();
  signIn(false);
});
$("signupbtn").addEventListener("click", function () { signIn(true); });

async function signIn(isNew) {
  var box = $("authmsg");
  var email = $("email").value.trim();
  var password = $("password").value;
  if (!email || password.length < 8) { say(box, "Enter your email and a password of at least 8 characters.", true); return; }
  say(box, "Please wait...");
  try {
    var r = isNew
      ? await db.auth.signUp({ email: email, password: password })
      : await db.auth.signInWithPassword({ email: email, password: password });
    if (r.error) throw r.error;
    if (!r.data.session) { say(box, "Account made. Check your email to confirm it, then log in."); return; }
    user = r.data.session.user;
    say(box, "");
    await afterLogin();
  } catch (err) {
    say(box, err.message || "Something went wrong. Try again.", true);
  }
}

async function afterLogin() {
  topBar();
  var r = await db.from("stylists").select("*").eq("user_id", user.id).maybeSingle();
  me = r.data;
  if (!me) { show("create"); return; }
  show("app");
  fillProfile();
  await loadServices();
  await loadPhotos();
  await loadPlaces();
  await loadRequests();
}

// ---------- first time, create the profile ----------

$("createform").addEventListener("submit", async function (e) {
  e.preventDefault();
  var box = $("createmsg");
  var slug = $("c_slug").value.trim().toLowerCase().replace(/[^a-z0-9\-]/g, "");
  if (!slug) { say(box, "Use letters, numbers or dashes for your page name.", true); return; }
  try {
    var r = await db.from("stylists").insert({
      user_id: user.id,
      slug: slug,
      brand_name: $("c_brand").value.trim(),
      full_name: $("c_full").value.trim(),
      category: $("c_cat").value
    }).select().single();
    if (r.error) {
      if (r.error.code === "23505") throw new Error("That page name is taken. Try another one.");
      throw r.error;
    }
    me = r.data;
    show("app");
    fillProfile();
    await loadServices(); await loadPhotos(); await loadPlaces(); await loadRequests();
  } catch (err) {
    say(box, err.message, true);
  }
});

// ---------- profile ----------

function drawAvatar() {
  var a = $("avatar");
  a.textContent = "";
  a.appendChild(el("span", { text: (me.brand_name || "S").charAt(0).toUpperCase(), "aria-hidden": "true" }));
  if (me.avatar_url) a.appendChild(el("img", { src: me.avatar_url, alt: "Your profile picture" }));
}

function fillProfile() {
  $("whoname").textContent = me.brand_name;
  // A new page stays hidden from the public until the platform owner approves it
  say($("pending"), me.approved ? "" : "Your page is waiting for approval. Only you can see it until it is approved.", true);
  $("f_cat").value = me.category || "barber";
  drawAvatar();
  $("viewpage").href = "profile.html?s=" + encodeURIComponent(me.slug);
  $("f_brand").value = me.brand_name || "";
  $("f_full").value = me.full_name || "";
  $("f_bio").value = me.bio || "";
  $("f_years").value = me.years_experience == null ? "" : me.years_experience;
  $("f_wa").value = me.whatsapp || "";
  $("f_ig").value = me.instagram || "";
  $("f_hm").value = me.home_price_mainland == null ? "" : me.home_price_mainland;
  $("f_ho").value = "";   // mainland only for now, so the island price is cleared when you save
  $("f_hd").value = me.home_days || "";
}

function numOrNull(v) { return v === "" ? null : Number(v); }

$("profileform").addEventListener("submit", async function (e) {
  e.preventDefault();
  var box = $("profilemsg");
  var changes = {
    brand_name: $("f_brand").value.trim(),
    full_name: $("f_full").value.trim(),
    category: $("f_cat").value,
    bio: $("f_bio").value.trim(),
    years_experience: numOrNull($("f_years").value),
    whatsapp: $("f_wa").value.trim(),
    instagram: $("f_ig").value.trim().replace(/^@/, ""),
    home_service: true,
    home_price_mainland: numOrNull($("f_hm").value),
    home_price_outside: numOrNull($("f_ho").value),
    home_days: $("f_hd").value.trim()
  };
  var r = await db.from("stylists").update(changes).eq("id", me.id);
  if (r.error) { say(box, r.error.message, true); return; }
  Object.assign(me, changes);
  fillProfile();
  say(box, "Saved.");
});

// Upload one photo into this stylist's own folder and give back its public link
async function uploadPhoto(file, label) {
  var blob = await resizeImage(file, 1000);
  var path = user.id + "/" + label + "-" + Date.now() + ".jpg";
  var r = await db.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" });
  if (r.error) throw r.error;
  return db.storage.from("photos").getPublicUrl(path).data.publicUrl;
}

// Work out the storage path from a public link so the file can be removed too
function pathFromUrl(url) {
  var key = "/photos/";
  var i = url ? url.indexOf(key) : -1;
  return i < 0 ? null : url.slice(i + key.length);
}

$("avatarfile").addEventListener("change", async function () {
  var box = $("avatarmsg");
  var f = $("avatarfile").files[0];
  if (!f) return;
  say(box, "Uploading...");
  try {
    var url = await uploadPhoto(f, "avatar");
    var r = await db.from("stylists").update({ avatar_url: url }).eq("id", me.id);
    if (r.error) throw r.error;
    me.avatar_url = url;
    drawAvatar();
    say(box, "Your picture is saved.");
  } catch (err) {
    say(box, err.message, true);
  }
  $("avatarfile").value = "";
});

// ---------- tabs ----------

document.querySelectorAll(".tab").forEach(function (t) {
  t.addEventListener("click", function () {
    document.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("on", x === t); });
    ["p_profile", "p_requests", "p_services", "p_photos", "p_places"].forEach(function (id) {
      $(id).hidden = (id !== t.getAttribute("data-panel"));
    });
    if (t.getAttribute("data-panel") === "p_places") startMap();
  });
});

// ---------- services and prices ----------

async function loadServices() {
  var r = await db.from("services").select("*").eq("stylist_id", me.id).order("sort_order", { ascending: true });
  var rows = r.data || [];
  var list = $("servicelist");
  list.textContent = "";
  rows.forEach(function (x) {
    list.appendChild(el("li", {}, [
      el("span", { class: "grow", text: x.name }),
      el("span", { class: "price", text: naira(x.price) }),
      el("button", { class: "btn danger small", type: "button", text: "Delete", onclick: async function () {
        if (!confirm("Delete " + x.name + "?")) return;
        await db.from("services").delete().eq("id", x.id);
        loadServices();
      } })
    ]));
  });
  if (!rows.length) list.appendChild(el("li", { text: "No services yet." }));
  me.serviceCount = rows.length;
}

$("serviceform").addEventListener("submit", async function (e) {
  e.preventDefault();
  var box = $("servicemsg");
  var name = $("s_name").value.trim();
  var price = Math.round(Number($("s_price").value));
  if (!name || !(price >= 0)) { say(box, "Enter a name and a price.", true); return; }
  var r = await db.from("services").insert({ stylist_id: me.id, name: name, price: price, sort_order: me.serviceCount || 0 });
  if (r.error) { say(box, r.error.message, true); return; }
  $("serviceform").reset();
  say(box, "Added.");
  loadServices();
});

// ---------- work photos ----------

async function loadPhotos() {
  var r = await db.from("work_photos").select("*").eq("stylist_id", me.id).order("created_at", { ascending: false });
  var box = $("photolist");
  box.textContent = "";
  (r.data || []).forEach(function (p) {
    var imgs = el("div", p.before_url ? { class: "pair" } : {}, []);
    if (p.before_url) {
      imgs.appendChild(el("div", {}, [el("img", { src: p.before_url, alt: "Before" }), el("span", { text: "BEFORE" })]));
      imgs.appendChild(el("div", {}, [el("img", { src: p.after_url, alt: "After" }), el("span", { text: "AFTER" })]));
    } else {
      imgs.appendChild(el("img", { src: p.after_url, alt: p.caption || "Work photo" }));
    }
    box.appendChild(el("div", { class: "thumb" }, [
      imgs,
      el("small", { text: p.caption || "" }),
      el("button", { class: "btn danger small", type: "button", text: "Delete", onclick: async function () {
        if (!confirm("Delete this photo?")) return;
        await db.from("work_photos").delete().eq("id", p.id);
        var gone = [pathFromUrl(p.after_url), pathFromUrl(p.before_url)].filter(Boolean);
        if (gone.length) await db.storage.from("photos").remove(gone);
        loadPhotos();
      } })
    ]));
  });
}

$("photoform").addEventListener("submit", async function (e) {
  e.preventDefault();
  var box = $("photomsg");
  var after = $("w_after").files[0];
  var before = $("w_before").files[0];
  if (!after) { say(box, "Choose an after photo.", true); return; }
  say(box, "Uploading...");
  try {
    var afterUrl = await uploadPhoto(after, "after");
    var beforeUrl = before ? await uploadPhoto(before, "before") : null;
    var r = await db.from("work_photos").insert({
      stylist_id: me.id, after_url: afterUrl, before_url: beforeUrl, caption: $("w_cap").value.trim()
    });
    if (r.error) throw r.error;
    $("photoform").reset();
    say(box, "Photo added.");
    loadPhotos();
  } catch (err) {
    say(box, err.message, true);
  }
});

// ---------- locations and map ----------

function startMap() {
  if (!map) {
    map = makeMap("map");
    pinsLayer = L.layerGroup().addTo(map);
    map.on("click", function (e) { setPin(e.latlng.lat, e.latlng.lng); });
    drawPins();
  }
  setTimeout(function () { map.invalidateSize(); }, 50); // fixes the map size after the tab opens
}

function setPin(lat, lng) {
  if (pin) map.removeLayer(pin);
  pin = L.marker([lat, lng]).addTo(map);
  map.setView([lat, lng], Math.max(map.getZoom(), 15));
}

var savedPlaces = [];

function drawPins() {
  if (!map) return;
  pinsLayer.clearLayers();
  savedPlaces.forEach(function (p) {
    L.marker([p.lat, p.lng]).addTo(pinsLayer).bindPopup(p.label);
  });
  if (savedPlaces.length) map.fitBounds(savedPlaces.map(function (p) { return [p.lat, p.lng]; }), { maxZoom: 15, padding: [30, 30] });
}

async function loadPlaces() {
  var r = await db.from("locations").select("*").eq("stylist_id", me.id).order("created_at", { ascending: true });
  savedPlaces = r.data || [];
  var list = $("placelist");
  list.textContent = "";
  savedPlaces.forEach(function (p) {
    list.appendChild(el("li", {}, [
      el("span", { class: "grow", text: p.label + (p.address ? " - " + p.address : "") }),
      el("button", { class: "btn danger small", type: "button", text: "Delete", onclick: async function () {
        if (!confirm("Delete " + p.label + "?")) return;
        await db.from("locations").delete().eq("id", p.id);
        loadPlaces();
      } })
    ]));
  });
  if (!savedPlaces.length) list.appendChild(el("li", { text: "No locations yet." }));
  drawPins();
}

$("usemyloc").addEventListener("click", function () {
  var box = $("placemsg");
  if (!navigator.geolocation) { say(box, "This phone cannot share its location.", true); return; }
  navigator.geolocation.getCurrentPosition(function (pos) {
    startMap();
    setPin(pos.coords.latitude, pos.coords.longitude);
    say(box, "Pin placed at your location. Name it and save.");
  }, function () {
    say(box, "Could not get your location. Tap the map instead.", true);
  });
});

$("placeform").addEventListener("submit", async function (e) {
  e.preventDefault();
  var box = $("placemsg");
  if (!pin) { say(box, "Tap the map first to drop a pin.", true); return; }
  var at = pin.getLatLng();
  var r = await db.from("locations").insert({
    stylist_id: me.id, label: $("l_label").value.trim(), address: $("l_addr").value.trim(), lat: at.lat, lng: at.lng
  });
  if (r.error) { say(box, r.error.message, true); return; }
  map.removeLayer(pin); pin = null;
  $("placeform").reset();
  say(box, "Location saved.");
  loadPlaces();
});

// ---------- client requests ----------

async function loadRequests() {
  var r = await db.from("requests").select("*").eq("stylist_id", me.id).order("created_at", { ascending: false });
  var rows = r.data || [];
  var list = $("requestlist");
  list.textContent = "";
  var fresh = rows.filter(function (x) { return x.status === "new"; }).length;
  $("reqtab").textContent = fresh ? "Requests (" + fresh + ")" : "Requests";
  rows.forEach(function (x) {
    var when = "";
    try { when = new Date(x.created_at).toLocaleString(); } catch (e) {}
    var info = el("div", { class: "grow" }, [
      el("strong", { text: x.client_name + " - " + x.client_phone }),
      el("div", { class: "sub", style: "margin:2px 0", text: x.area + (x.zone ? " (" + x.zone + ")" : "") + (x.when_text ? " - " + x.when_text : "") }),
      x.note ? el("div", { class: "sub", style: "margin:2px 0", text: x.note }) : null,
      el("div", { class: "sub", style: "margin:2px 0;font-size:13px", text: (when ? when + " - " : "") + "Status " + x.status })
    ]);
    var box = el("div", { class: "btns", style: "margin:0" }, [
      (typeof x.lat === "number" && typeof x.lng === "number") ? el("a", { class: "btn small", href: "https://www.google.com/maps/dir/?api=1&destination=" + x.lat + "," + x.lng, target: "_blank", rel: "noopener", text: "Get directions" }) : null,
      el("a", { class: "btn small", href: waLink(x.client_phone, "Hello " + x.client_name + ", this is " + me.brand_name + ". I got your request for home service."), text: "Reply on WhatsApp" }),
      el("button", { class: "btn ghost small", type: "button", text: x.status === "done" ? "Mark new" : "Mark done", onclick: async function () {
        await db.from("requests").update({ status: x.status === "done" ? "new" : "done" }).eq("id", x.id);
        loadRequests();
      } }),
      el("button", { class: "btn danger small", type: "button", text: "Delete", onclick: async function () {
        if (!confirm("Delete this request?")) return;
        await db.from("requests").delete().eq("id", x.id);
        loadRequests();
      } })
    ]);
    list.appendChild(el("li", { style: "flex-wrap:wrap" }, [info, box]));
  });
  if (!rows.length) list.appendChild(el("li", { text: "No requests yet. Share your page link to get the first one." }));
}

start();
