// Public stylist page. Open it as profile.html?s=their-page-name
// With no name, it shows a list of stylists.

var page = document.getElementById("page");

// Show a name with capital letters if it was typed all in small letters
function nice(name) {
  name = name || "";
  if (name !== name.toLowerCase()) return name;
  return name.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
}

function note(text) {
  page.textContent = "";
  page.appendChild(el("p", { class: "sub", text: text }));
}

function avatarBox(s) {
  var a = el("div", { class: "avatar" }, [el("span", { text: (s.brand_name || "S").charAt(0).toUpperCase(), "aria-hidden": "true" })]);
  if (s.avatar_url) a.appendChild(el("img", { src: s.avatar_url, alt: s.brand_name }));
  return a;
}

async function showList() {
  var r = await db.from("stylists").select("*").order("created_at", { ascending: true });
  var all = r.data || [];
  page.textContent = "";
  page.appendChild(el("h1", { text: "Find a provider" }));
  var pick = el("select", { id: "filter", "aria-label": "Choose a kind of service" });
  fillCategories(pick, true);
  page.appendChild(pick);
  var box = el("div", { class: "dir", style: "margin-top:14px" });
  page.appendChild(box);
  function draw() {
    box.textContent = "";
    var rows = all.filter(function (s) { return !pick.value || s.category === pick.value; });
    rows.forEach(function (s) {
      box.appendChild(el("div", { class: "card" }, [
        el("a", { href: "profile.html?s=" + encodeURIComponent(s.slug) }, [
          avatarBox(s),
          el("div", {}, [
            el("strong", { text: s.brand_name }),
            el("div", { class: "sub", style: "margin:0", text: "Home service, " + categoryName(s.category).toLowerCase() + (s.approved ? "" : " (waiting for approval)") })
          ])
        ])
      ]));
    });
    if (!rows.length) box.appendChild(el("p", { class: "sub", text: "No providers here yet." }));
  }
  pick.addEventListener("change", draw);
  draw();
}


// A form so a client can ask for a visit without leaving the page
function requestCard(s) {
  var card = el("div", { class: "card", id: "request" }, [
    el("h2", { text: "Request a visit" }),
    el("p", { class: "sub", text: "Tell me where you are and when. I will reply on WhatsApp." })
  ]);
  var form = el("form", { autocomplete: "on" });
  var name = el("input", { id: "r_name", required: "", maxlength: "80", autocomplete: "name" });
  var phone = el("input", { id: "r_phone", required: "", maxlength: "20", inputmode: "tel", autocomplete: "tel", placeholder: "08012345678" });
  var area = el("input", { id: "r_area", required: "", maxlength: "120", placeholder: "Example, Surulere or Lekki Phase 1" });
  var zone = el("select", { id: "r_zone" }, [
    el("option", { value: "mainland", text: "Mainland" }),
    el("option", { value: "island", text: "Island" })
  ]);
  var when = el("input", { id: "r_when", maxlength: "120", placeholder: "Example, Saturday afternoon" });
  var note = el("textarea", { id: "r_note", maxlength: "300", placeholder: "What do you want done? Optional." });
  var trap = el("input", { id: "r_site", name: "website", tabindex: "-1", autocomplete: "off", style: "position:absolute;left:-9999px", "aria-hidden": "true" });
  var agree = el("input", { id: "r_agree", type: "checkbox", required: "" });
  var msg = el("div", { class: "msg hide", role: "status" });
  [["Your name", "r_name", name], ["Your phone number", "r_phone", phone], ["Your area", "r_area", area], ["Mainland or island", "r_zone", zone], ["When do you want me to come", "r_when", when], ["Anything else", "r_note", note]].forEach(function (x) {
    form.appendChild(el("label", { for: x[1], text: x[0] }));
    form.appendChild(x[2]);
  });
  // Optional map pin, so the provider can navigate straight to the client
  var pinLat = null, pinLng = null, pinMap = null, pinMarker = null;
  var pinBox = el("div", { class: "hide", id: "pinbox" }, [el("div", { id: "pinmap", class: "map" })]);
  var pinMsg = el("div", { class: "msg hide", role: "status" });
  function dropPin(lat, lng) {
    pinLat = Math.round(lat * 100000) / 100000;
    pinLng = Math.round(lng * 100000) / 100000;
    if (pinMarker) pinMarker.setLatLng([lat, lng]); else pinMarker = L.marker([lat, lng]).addTo(pinMap);
    say(pinMsg, "Pin placed. The provider will get a map link to this spot.");
  }
  function openMap() {
    pinBox.className = "";
    if (!pinMap) {
      pinMap = makeMap("pinmap");
      pinMap.on("click", function (e) { dropPin(e.latlng.lat, e.latlng.lng); });
    }
    setTimeout(function () { pinMap.invalidateSize(); }, 50);
  }
  var pinBtns = el("div", { class: "btns", style: "margin:8px 0" }, [
    el("button", { class: "btn ghost small", type: "button", text: "Drop a map pin", onclick: openMap }),
    el("button", { class: "btn ghost small", type: "button", text: "Use my current location", onclick: function () {
      if (!navigator.geolocation) { openMap(); say(pinMsg, "This phone cannot share its location. Tap the map instead.", true); return; }
      navigator.geolocation.getCurrentPosition(function (pos) {
        openMap();
        dropPin(pos.coords.latitude, pos.coords.longitude);
        pinMap.setView([pos.coords.latitude, pos.coords.longitude], 16);
      }, function () { openMap(); say(pinMsg, "Could not get your location. Tap the map instead.", true); });
    } })
  ]);
  form.appendChild(el("label", { text: "Map pin so I can find you (optional)" }));
  form.appendChild(pinBtns);
  form.appendChild(pinBox);
  form.appendChild(pinMsg);
  form.appendChild(trap);
  form.appendChild(el("label", { for: "r_agree", style: "font-weight:400" }, [agree, el("span", { text: "I agree that " + (nice(s.full_name) || s.brand_name) + " can use my name and phone number only to reply to this request. It is not shared with anyone else." })]));
  form.appendChild(el("div", { class: "btns" }, [el("button", { class: "btn", type: "submit", text: "Send my request" })]));
  form.appendChild(msg);
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (trap.value) { say(msg, "Sent."); return; }           // a robot filled the hidden box
    var last = 0;
    try { last = Number(localStorage.getItem("lastRequest")) || 0; } catch (x) {}
    if (Date.now() - last < 60000) { say(msg, "Please wait a minute before sending another request.", true); return; }
    say(msg, "Sending...");
    var row = {
      stylist_id: s.id,
      client_name: name.value.trim(),
      client_phone: phone.value.trim(),
      area: area.value.trim(),
      zone: zone.value,
      when_text: when.value.trim(),
      note: note.value.trim(),
      consent: true
    };
    // only send the pin when the client dropped one
    if (pinLat !== null) { row.lat = pinLat; row.lng = pinLng; }
    var r = await db.from("requests").insert(row);
    if (r.error) {
      // The database gives a plain message when a limit is hit, for example too many requests
      var friendly = r.error.code === "P0001" ? r.error.message : "Could not send. Please use the WhatsApp button instead.";
      say(msg, friendly, true);
      return;
    }
    try { localStorage.setItem("lastRequest", String(Date.now())); } catch (x) {}
    form.reset();
    say(msg, "Sent. " + (nice(s.full_name) || s.brand_name) + " will contact you on WhatsApp soon.");
  });
  card.appendChild(form);
  return card;
}

async function showStylist(slug) {
  var r = await db.from("stylists").select("*").eq("slug", slug).maybeSingle();
  var s = r.data;
  if (!s) { note("We could not find that stylist."); return; }
  document.title = s.brand_name + " | " + BRAND;

  var sv = await db.from("services").select("*").eq("stylist_id", s.id).order("sort_order", { ascending: true });
  var ph = await db.from("work_photos").select("*").eq("stylist_id", s.id).order("created_at", { ascending: false });
  var lc = await db.from("locations").select("*").eq("stylist_id", s.id).order("created_at", { ascending: true });
  var services = sv.data || [], photos = ph.data || [], places = lc.data || [];

  page.textContent = "";

  // top of the page
  var info = el("div", { style: "flex:1;min-width:220px" }, [
    el("h1", { text: s.brand_name, style: "margin:0" }),
    el("div", { class: "sub", style: "margin:0 0 8px", text: categoryName(s.category) + (s.full_name ? " - " + nice(s.full_name) : "") + (s.years_experience != null ? " - " + s.years_experience + " years experience" : "") })
  ]);
  info.appendChild(el("span", { class: "badge", text: "Home service, I come to you" }));
  page.appendChild(el("div", { class: "card hero" }, [avatarBox(s), info]));
  if (!s.approved) page.appendChild(el("div", { class: "msg bad" , text: "This page is waiting for approval. Only you can see it." }));
  if (s.bio) page.appendChild(el("div", { class: "card" }, [el("p", { style: "margin:0", text: s.bio })]));

  var what = s.category === "trainer" ? "a home training session" : "home service";
  var hello = "Hello " + (nice(s.full_name) || s.brand_name) + ", I found your page and would like to book " + what + ". My area is ";
  if (s.whatsapp) {
    var btns = el("div", { class: "btns", style: "margin:0 0 18px" }, [
      el("a", { class: "btn", href: waLink(s.whatsapp, hello), text: "Book on WhatsApp" })
    ]);
    if (s.instagram) btns.appendChild(el("a", { class: "btn ghost", href: "https://instagram.com/" + encodeURIComponent(s.instagram), rel: "noopener", text: "Instagram" }));
    page.appendChild(btns);
  }

  // home service
  {
    var h = el("div", { class: "card" }, [el("h2", { text: "Home service" })]);
    if (s.home_price_mainland != null) h.appendChild(el("p", { text: naira(s.home_price_mainland) + " on the mainland" }));
    if (s.home_price_outside != null) h.appendChild(el("p", { text: naira(s.home_price_outside) + " on the island" }));
    h.appendChild(el("p", { class: "sub", text: s.home_days ? "Available " + s.home_days : "Available any day, at any time, in any location, based on your schedule." }));
    page.appendChild(h);
  }

  // services and prices
  if (services.length) {
    var sc = el("div", { class: "card" }, [el("h2", { text: "Services and prices" })]);
    services.forEach(function (x) {
      sc.appendChild(el("div", { class: "svc", style: "grid-template-columns:1fr auto" }, [
        el("span", { text: x.name }),
        el("span", { style: "color:#14543d;font-weight:600", text: naira(x.price) })
      ]));
    });
    page.appendChild(sc);
  }

  page.appendChild(requestCard(s));

  // places and hours
  if (places.length) {
    var w = el("div", { class: "card" }, [el("h2", { text: "Areas I cover" })]);
    if (places.length) {
      w.appendChild(el("div", { id: "map", class: "map" }));
      places.forEach(function (p) {
        w.appendChild(el("p", { class: "sub", style: "margin:4px 0", text: p.label + (p.address ? " - " + p.address : "") }));
      });
    }
    page.appendChild(w);
    if (places.length) {
      var map = makeMap("map");
      places.forEach(function (p) { L.marker([p.lat, p.lng]).addTo(map).bindPopup(p.label); });
      map.fitBounds(places.map(function (p) { return [p.lat, p.lng]; }), { maxZoom: 15, padding: [30, 30] });
    }
  }

  // gallery
  if (photos.length) {
    var g = el("div", { class: "gal" });
    photos.forEach(function (p) {
      if (p.before_url) {
        g.appendChild(el("div", { class: "pairbox" }, [el("img", { src: p.before_url, alt: "Before", loading: "lazy" }), el("span", { class: "tag", text: "BEFORE" })]));
        g.appendChild(el("div", { class: "pairbox" }, [el("img", { src: p.after_url, alt: p.caption || "After", loading: "lazy" }), el("span", { class: "tag", text: "AFTER" })]));
      } else {
        g.appendChild(el("img", { src: p.after_url, alt: p.caption || "Recent work", loading: "lazy" }));
      }
    });
    page.appendChild(el("div", { class: "card" }, [el("h2", { text: "Recent work" }), g]));
  }
}

async function start() {
  if (!configured) { note("This page is not set up yet."); return; }
  var slug = new URLSearchParams(location.search).get("s");
  document.title = BRAND;
  try {
    if (slug) await showStylist(slug.toLowerCase()); else await showList();
  } catch (err) {
    note("Something went wrong loading this page. Try again.");
  }
}

start();
