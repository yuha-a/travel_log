"use strict";
const $ = (s) => document.querySelector(s),
  NS = "http://www.w3.org/2000/svg";
const names =
  "北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県".split(
    " ",
  );
const roman =
  "Hokkaido Aomori Iwate Miyagi Akita Yamagata Fukushima Ibaraki Tochigi Gunma Saitama Chiba Tokyo Kanagawa Niigata Toyama Ishikawa Fukui Yamanashi Nagano Gifu Shizuoka Aichi Mie Shiga Kyoto Osaka Hyogo Nara Wakayama Tottori Shimane Okayama Hiroshima Yamaguchi Tokushima Kagawa Ehime Kochi Fukuoka Saga Nagasaki Kumamoto Oita Miyazaki Kagoshima Okinawa".split(
    " ",
  );
const regions = [
  ["北海道・東北", 1, 7],
  ["関東", 8, 14],
  ["中部", 15, 23],
  ["近畿", 24, 30],
  ["中国", 31, 35],
  ["四国", 36, 39],
  ["九州・沖縄", 40, 47],
];
const palette = [
  ["verb", "ブルー"],
  ["noun", "ピンク"],
  ["adjective", "オレンジ"],
  ["adverb", "グリーン"],
  ["grammar", "パープル"],
  ["particle", "グレー"],
  ["pronoun", "ターコイズ"],
  ["other", "ブラック"],
];
const pref = names.map((name, i) => ({
  id: i + 1,
  name,
  region: regions.find((r) => i + 1 >= r[1] && i + 1 <= r[2])[0],
}));
const cssColor = (k) => (k ? `var(--${k})` : "var(--empty)");
let db,
  colors = {},
  meanings = {},
  records = [],
  selected = null,
  draft = [],
  editing = null,
  urls = [],
  editUrls = [],
  geometry = new Map(),
  mapReady = false,
  mapKind = "tile",
  zoom = 1,
  tx = 0,
  ty = 0,
  noticeTimer;
const el = (tag, cls, txt) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
};
const sv = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
const button = (txt, fn, cls = "secondary") => {
  const b = el("button", cls, txt);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
};
const clear = (n) => n.replaceChildren();
const revoke = (list) => {
  list.forEach(URL.revokeObjectURL);
  list.length = 0;
};
function notify(s) {
  const n = $("#notice");
  n.textContent = s;
  n.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (n.hidden = true), 3500);
}
function openDB() {
  return new Promise((res, rej) => {
    const q = indexedDB.open("travel-log-v1", 1);
    q.onupgradeneeded = () => {
      q.result.createObjectStore("settings");
      q.result.createObjectStore("records", { keyPath: "id" });
    };
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
function read(store, key) {
  return new Promise((res, rej) => {
    const t = db.transaction(store),
      q =
        key === undefined
          ? t.objectStore(store).getAll()
          : t.objectStore(store).get(key);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
function write(store, action, value, key) {
  return new Promise((res, rej) => {
    const t = db.transaction(store, "readwrite");
    const s = t.objectStore(store);
    if (action === "delete") s.delete(value);
    else if (key === undefined) s.put(value);
    else s.put(value, key);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
async function saveColor(k) {
  const next = { ...colors };
  if (k) next[selected] = k;
  else delete next[selected];
  try {
    await write("settings", "put", next, "colors");
    colors = next;
    renderHome();
    renderDetailHeader();
  } catch (e) {
    notify("色を保存できませんでした。");
  }
}
function renderHome() {
  const total = pref.filter((p) => colors[p.id]).length;
  $("#count").textContent = total;
  $("#rate").textContent = ((total / 47) * 100).toFixed(1) + "%";
  $("#progressBar").style.width = (total / 47) * 100 + "%";
  $("#recordCount").textContent = `思い出 ${records.length}件`;
  clear($("#legend"));
  for (const [key, label] of palette) {
    const r = el("div", "legend-row"),
      s = el("span", "swatch");
    s.style.background = cssColor(key);
    r.append(s, el("span", "", meanings[key] || label));
    if (meanings[key]) r.append(el("small", "", label));
    $("#legend").append(r);
  }
  clear($("#regions"));
  for (const [label, a, b] of regions) {
    const n = pref.filter((p) => p.id >= a && p.id <= b && colors[p.id]).length,
      t = b - a + 1;
    const r = el("div", "region-row"),
      bar = el("div", "region-progress"),
      fill = el("div");
    fill.style.width = (n / t) * 100 + "%";
    bar.append(fill);
    r.append(
      el("span", "", label),
      bar,
      el("span", "region-number", `${n}/${t}`),
    );
    $("#regions").append(r);
  }
  renderList();
  document
    .querySelectorAll(".map-region[data-id]")
    .forEach((n) => (n.style.fill = cssColor(colors[n.dataset.id])));
  document.querySelectorAll(".tile-label[data-id]").forEach((n) => {
    n.style.fill = colors[n.dataset.id] ? "var(--panel)" : "var(--ink)";
  });
}
function renderList() {
  const f = $("#filter").value;
  clear($("#prefList"));
  for (const p of pref) {
    if (
      (f === "visited" && !colors[p.id]) ||
      (f === "unvisited" && colors[p.id])
    )
      continue;
    const b = button("", () => openPref(p.id), "pref-item"),
      wrap = el("span"),
      s = el("span", "swatch");
    s.style.background = cssColor(colors[p.id]);
    wrap.append(s, el("span", "", p.name));
    b.append(
      wrap,
      el("small", "", `${records.filter((r) => r.pref === p.id).length}件`),
    );
    $("#prefList").append(b);
  }
}
function openPref(id, history = true) {
  selected = Number(id);
  if (!pref[selected - 1]) return;
  $("#home").hidden = true;
  $("#detail").hidden = false;
  $("#homeBtn").hidden = false;
  $("#prefSelect").value = "";
  $("#sort").value = "created";
  renderDetailHeader();
  renderRecords();
  if (history) location.hash = `pref-${selected}`;
  window.scrollTo(0, 0);
}
function home(history = true) {
  selected = null;
  $("#home").hidden = false;
  $("#detail").hidden = true;
  $("#homeBtn").hidden = true;
  revoke(urls);
  renderHome();
  if (history) location.hash = "home";
  window.scrollTo(0, 0);
}
function renderDetailHeader() {
  if (!selected) return;
  const p = pref[selected - 1];
  $("#prefName").textContent = p.name;
  $("#detailRegion").textContent = p.region;
  $("#prefInfo").textContent =
    `${colors[selected] ? "訪問済み" : "未訪問"} · 思い出 ${records.filter((r) => r.pref === selected).length}件`;
  clear($("#palette"));
  for (const [k, l] of palette) {
    const b = button(
      colors[selected] === k ? "✓" : "",
      () => saveColor(k),
      "palette-button",
    );
    b.style.background = cssColor(k);
    b.setAttribute("aria-pressed", String(colors[selected] === k));
    b.setAttribute("aria-label", meanings[k] || l);
    b.title = meanings[k] || l;
    $("#palette").append(b);
  }
  $("#clearColor").disabled = !colors[selected];
  renderShape();
}
function renderShape() {
  const root = $("#prefShape");
  clear(root);
  const item = geometry.get(selected);
  if (!item) {
    const rect = sv("rect", {
      x: 95,
      y: 45,
      width: 170,
      height: 125,
      rx: 18,
      fill: cssColor(colors[selected]),
    });
    root.append(rect);
    const label = sv("text", {
      x: 180,
      y: 115,
      "text-anchor": "middle",
      fill: "var(--ink)",
      "font-size": 20,
    });
    label.textContent = pref[selected - 1].name;
    root.append(label);
    return;
  }
  const g = sv("g");
  for (const path of item.paths)
    g.append(
      sv("path", {
        d: path,
        fill: cssColor(colors[selected]),
        stroke: "var(--panel)",
        "stroke-width": 1,
        "vector-effect": "non-scaling-stroke",
        "fill-rule": "evenodd",
      }),
    );
  root.append(g);
  const bb = g.getBBox();
  if (bb.width && bb.height) {
    const scale = Math.min(320 / bb.width, 190 / bb.height);
    g.setAttribute(
      "transform",
      `translate(${180 - (bb.x + bb.width / 2) * scale} ${110 - (bb.y + bb.height / 2) * scale}) scale(${scale})`,
    );
  }
}
function renderRecords() {
  revoke(urls);
  clear($("#records"));
  let list = records.filter((r) => r.pref === selected);
  const mode = $("#sort").value;
  list.sort((a, b) =>
    mode === "newest"
      ? b.created - a.created
      : mode === "visit"
        ? (a.start || a.end || "9999").localeCompare(
            b.start || b.end || "9999",
          ) || a.created - b.created
        : a.created - b.created,
  );
  if (!list.length) {
    $("#records").append(
      el(
        "div",
        "panel empty-state",
        "まだ思い出がありません。写真やコメントを登録してみよう。",
      ),
    );
    return;
  }
  for (const r of list) {
    const card = el("article", "panel record-card"),
      head = el("div", "heading"),
      actions = el("div", "record-actions");
    head.append(el("h3", "", r.title || "タイトルなし"));
    actions.append(
      button("編集", () => openRecord(r)),
      button("削除", async () => {
        if (!confirm("この思い出を削除しますか？")) return;
        try {
          await write("records", "delete", r.id);
          records = records.filter((x) => x.id !== r.id);
          renderDetailHeader();
          renderRecords();
          notify("削除しました");
        } catch (e) {
          notify("削除できませんでした");
        }
      }),
    );
    head.append(actions);
    card.append(head);
    const dt = [r.start, r.end].filter(Boolean).join(" ～ ");
    card.append(
      el(
        "div",
        "record-meta",
        (dt ? dt + "　｜　" : "") +
          "登録 " +
          new Date(r.created).toLocaleDateString("ja-JP"),
      ),
    );
    if (r.photos.length) {
      const row = el("div", "photos");
      row.tabIndex = 0;
      row.setAttribute("aria-label", "写真 横スクロール");
      for (const f of r.photos) {
        const img = el("img", "photo");
        const u = URL.createObjectURL(f);
        urls.push(u);
        img.src = u;
        img.alt = f.name || "旅行写真";
        img.loading = "lazy";
        img.onerror = () => {
          const msg = el(
            "div",
            "photo empty-state",
            "この形式はブラウザで表示できません",
          );
          img.replaceWith(msg);
        };
        row.append(img);
      }
      card.append(
        row,
        el(
          "div",
          "muted",
          `${r.photos.length}枚${r.photos.length > 1 ? " · 横スクロールで表示" : ""}`,
        ),
      );
    }
    if (r.comment) card.append(el("p", "comment", r.comment));
    $("#records").append(card);
  }
}
const form = $("#recordForm");
function openRecord(r) {
  editing = r?.id || null;
  draft = r ? [...r.photos] : [];
  form.reset();
  for (const k of ["title", "start", "end", "comment"])
    form.elements[k].value = r?.[k] || "";
  $("#formTitle").textContent = r ? "思い出を編集" : "思い出を追加";
  $("#formError").textContent = "";
  renderPhotoEdit();
  $("#recordDialog").showModal();
}
function renderPhotoEdit() {
  revoke(editUrls);
  clear($("#photoEdit"));
  $("#photoCount").textContent = `${draft.length} / 10 枚`;
  for (let i = 0; i < draft.length; i++) {
    const f = draft[i],
      r = el("div", "edit-photo"),
      img = el("img");
    const u = URL.createObjectURL(f);
    editUrls.push(u);
    img.src = u;
    img.alt = "";
    const up = button("↑", () => {
        [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]];
        renderPhotoEdit();
      }),
      down = button("↓", () => {
        [draft[i + 1], draft[i]] = [draft[i], draft[i + 1]];
        renderPhotoEdit();
      });
    up.disabled = i === 0;
    down.disabled = i === draft.length - 1;
    r.append(
      img,
      el("span", "", f.name || `写真 ${i + 1}`),
      up,
      down,
      button("削除", () => {
        draft.splice(i, 1);
        renderPhotoEdit();
      }),
    );
    $("#photoEdit").append(r);
  }
}
$("#photoInput").addEventListener("change", (e) => {
  const fs = Array.from(e.target.files);
  const room = 10 - draft.length;
  draft.push(...fs.slice(0, room));
  $("#formError").textContent =
    fs.length > room ? "最大10枚です。超過分は追加しませんでした。" : "";
  e.target.value = "";
  renderPhotoEdit();
});
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  const title = data.title.trim(),
    comment = data.comment;
  if (!title && !comment.trim() && !data.start && !data.end && !draft.length) {
    $("#formError").textContent = "いずれかの項目を入力してください。";
    return;
  }
  if (data.start && data.end && data.start > data.end) {
    $("#formError").textContent = "訪問終了日は開始日以降にしてください。";
    return;
  }
  const old = records.find((r) => r.id === editing),
    now = Date.now(),
    r = {
      id:
        editing ||
        globalThis.crypto?.randomUUID?.() ||
        `${now}-${Math.random()}`,
      pref: selected,
      title,
      comment,
      start: data.start,
      end: data.end,
      created: old?.created || now,
      updated: now,
      photos: [...draft],
    };
  $("#saveRecord").disabled = true;
  try {
    await write("records", "put", r);
    records = records.filter((x) => x.id !== r.id);
    records.push(r);
    $("#recordDialog").close();
    renderDetailHeader();
    renderRecords();
    notify("保存しました");
  } catch (err) {
    $("#formError").textContent =
      "保存できませんでした。ブラウザの保存容量や設定を確認してください。";
  } finally {
    $("#saveRecord").disabled = false;
  }
});
$("#recordDialog").addEventListener("close", () => {
  revoke(editUrls);
  draft = [];
});
document
  .querySelectorAll(".closeDialog")
  .forEach((b) =>
    b.addEventListener("click", () => b.closest("dialog").close()),
  );
$("#legendBtn").addEventListener("click", () => {
  clear($("#legendInputs"));
  for (const [k, l] of palette) {
    const r = el("label", "legend-input");
    r.style.flexDirection = "row";
    const s = el("span", "swatch");
    s.style.background = cssColor(k);
    const input = el("input");
    input.name = k;
    input.value = meanings[k] || "";
    input.placeholder = "例：旅行";
    r.append(s, el("span", "", l), input);
    $("#legendInputs").append(r);
  }
  $("#legendDialog").showModal();
});
$("#legendForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const next = Object.fromEntries(
    [...new FormData(e.target)].map(([k, v]) => [k, v.trim()]),
  );
  try {
    await write("settings", "put", next, "meanings");
    meanings = next;
    $("#legendDialog").close();
    renderHome();
    notify("凡例を保存しました");
  } catch (e) {
    notify("保存できませんでした");
  }
});
// Map geometry is independent of journal storage. Prefer local GeoJSON, then the public-domain source.
// Source datasets can use incompatible numeric IDs (e.g. GN/FIPS vs JIS).
// Match exact normalized prefecture names first; never interpret generic IDs.
function normalizePrefName(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s_・.‐‑–—-]+/g, "");
}
const prefNameIndex = new Map();
for (let i = 0; i < names.length; i++) {
  const jp = names[i],
    en = roman[i];
  const aliases = [
    jp,
    en,
    en + " prefecture",
    en + " ken",
    en + " fu",
    en + " to",
    en + " metropolis",
    en + " province",
  ];
  if (i !== 0) aliases.push(jp.slice(0, -1));
  if (i === 0) aliases.push("Hokkaidou", "Hokkaido do");
  for (const a of aliases) prefNameIndex.set(normalizePrefName(a), i + 1);
}
function featureID(f) {
  const p = f.properties || {};
  const matches = new Set();
  for (const k of [
    "nam_ja",
    "name_local",
    "name",
    "nam",
    "shapeName",
    "NAME_1",
    "N03_001",
    "nam_en",
    "name_en",
    "prefecture",
    "prefecture_name",
    "name_ja",
    "ja",
    "en",
  ]) {
    const n = prefNameIndex.get(normalizePrefName(p[k]));
    if (n) matches.add(n);
  }
  if (matches.size === 1) return [...matches][0];
  if (matches.size > 1)
    throw Error("都道府県名が矛盾しています: " + JSON.stringify(p));
  // A named feature with an unrecognized name is not safe to assign by code.
  // Unnamed minor islands are omitted rather than assigned to the wrong prefecture.
  return null;
}
function polygonList(g) {
  return g?.type === "Polygon"
    ? [g.coordinates]
    : g?.type === "MultiPolygon"
      ? g.coordinates
      : [];
}
function project(pt, id) {
  const [lon, lat] = pt;
  const s = 30; // fixed equirectangular projection with separated insets
  if (id === 47) return [(lon - 122) * 31 + 48, (28.5 - lat) * 29 + 510];
  if (id === 13 && lat < 31)
    return [(lon - 139) * 24 + 555, (31 - lat) * 24 + 488];
  return [(lon - 128) * s * 0.84 + 96, (46 - lat) * s + 28];
}
function featurePaths(f, id) {
  return polygonList(f.geometry)
    .map((poly) =>
      poly
        .map(
          (ring) =>
            ring
              .map((pt, i) => {
                const [x, y] = project(pt, id);
                return `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
              })
              .join(" ") + " Z",
        )
        .join(" "),
    )
    .filter(Boolean);
}
function addRegion(path, id, root) {
  const p = pref[id - 1],
    n = sv("path", {
      d: path,
      class: "map-region",
      "data-id": id,
      tabindex: 0,
      role: "button",
      "aria-label": p.name,
      "fill-rule": "evenodd",
    });
  n.style.fill = cssColor(colors[id]);
  const title = sv("title");
  title.textContent = p.name;
  n.append(title);
  n.addEventListener("click", () => {
    if (!dragged) openPref(id);
  });
  n.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openPref(id);
    }
  });
  root.append(n);
}
function inset(x, y, w, h, label) {
  const root = $("#mapLayer");
  root.append(
    sv("rect", {
      x,
      y,
      width: w,
      height: h,
      rx: 8,
      class: "inset-box",
      "pointer-events": "none",
    }),
  );
  const t = sv("text", {
    x: x + 8,
    y: y + 17,
    class: "inset-label",
    "pointer-events": "none",
  });
  t.textContent = label;
  root.append(t);
}
function drawGeo(data, source) {
  const next = new Map();
  for (const f of data.features || []) {
    const id = featureID(f);
    if (!id) continue;
    const paths = featurePaths(f, id);
    if (!paths.length) continue;
    const x = next.get(id) || { paths: [] };
    x.paths.push(...paths);
    next.set(id, x);
  }
  if (next.size !== 47) throw Error(`都道府県データ不足 ${next.size}`);
  geometry = next;
  clear($("#mapLayer"));
  inset(25, 495, 232, 150, "沖縄県");
  inset(535, 475, 225, 155, "東京都・離島");
  for (const [id, g] of geometry)
    for (const d of g.paths) addRegion(d, id, $("#mapLayer"));
  mapReady = true;
  mapKind = "geo";
  $("#mapStatus").textContent = "";
  $("#credit").textContent = source;
  resetZoom();
  renderHome();
  if (selected) renderShape();
}
// A clearly labelled grid fallback: not an administrative boundary map.
const tiles = [
  [10, 0, 1],
  [10, 2, 2],
  [11, 3, 3],
  [11, 4, 4],
  [10, 3, 5],
  [10, 4, 6],
  [10, 5, 7],
  [11, 6, 8],
  [10, 6, 9],
  [9, 6, 10],
  [10, 7, 11],
  [11, 8, 12],
  [10, 8, 13],
  [10, 9, 14],
  [9, 4, 15],
  [8, 5, 16],
  [7, 5, 17],
  [7, 6, 18],
  [9, 8, 19],
  [9, 7, 20],
  [8, 7, 21],
  [9, 9, 22],
  [8, 9, 23],
  [7, 9, 24],
  [7, 7, 25],
  [6, 7, 26],
  [6, 8, 27],
  [5, 7, 28],
  [7, 10, 29],
  [6, 10, 30],
  [4, 6, 31],
  [3, 6, 32],
  [4, 7, 33],
  [3, 7, 34],
  [2, 7, 35],
  [5, 10, 36],
  [5, 9, 37],
  [4, 9, 38],
  [4, 10, 39],
  [1, 8, 40],
  [0, 8, 41],
  [0, 9, 42],
  [1, 9, 43],
  [2, 9, 44],
  [2, 10, 45],
  [1, 10, 46],
  [0, 12, 47],
];
function drawTiles() {
  clear($("#mapLayer"));
  geometry = new Map();
  for (const [x, y, id] of tiles) {
    const px = 44 + x * 59,
      py = 15 + y * 47,
      d = `M${px} ${py}h55v43h-55Z`;
    addRegion(d, id, $("#mapLayer"));
    const t = sv("text", {
      x: px + 27.5,
      y: py + 26,
      class: "map-label tile-label",
      "data-id": id,
      "font-size": 12,
    });
    t.textContent = names[id - 1].replace(/県$|府$|都$/, "");
    $("#mapLayer").append(t);
  }
  mapReady = true;
  mapKind = "tile";
  $("#mapStatus").textContent = "簡易タイル地図（地理的な形状ではありません）";
  $("#credit").textContent = "地図データの取得に失敗した場合の代替表示です。";
  renderHome();
}
async function loadMap() {
  drawTiles();
  $("#mapStatus").textContent =
    "詳細地図を読み込み中…（下の簡易地図も利用できます）";
  const sources = [
    ["./japan.geojson", "地図データ：同梱 GeoJSON"],
    [
      "https://raw.githubusercontent.com/winterwang/japan-map/master/japan.geojson",
      "地図データ：winterwang/japan-map（Public Domain）",
    ],
  ];
  for (const [url, credit] of sources) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      let response;
      try {
        response = await fetch(url, { signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
      if (!response.ok) continue;
      const data = await response.json();
      drawGeo(data, credit);
      return;
    } catch (e) {
      console.warn("Map unavailable:", url, e);
    }
  }
  $("#mapStatus").textContent =
    "詳細地図を取得できませんでした。簡易タイル地図で県を選択できます。";
}
let pointers = new Map(),
  dragged = false,
  lastGesture = null;
const map = $("#map");
function transform() {
  $("#mapLayer").setAttribute(
    "transform",
    `translate(${tx} ${ty}) scale(${zoom})`,
  );
}
function resetZoom() {
  zoom = 1;
  tx = 0;
  ty = 0;
  transform();
}
function point(e) {
  const r = map.getBoundingClientRect();
  return [
    ((e.clientX - r.left) * 800) / r.width,
    ((e.clientY - r.top) * 650) / r.height,
  ];
}
function changeZoom(next, x = 400, y = 325) {
  next = Math.max(1, Math.min(8, next));
  const q = next / zoom;
  tx = x - (x - tx) * q;
  ty = y - (y - ty) * q;
  zoom = next;
  transform();
}
function gesture() {
  const a = [...pointers.values()];
  return a.length > 1
    ? {
        x: (a[0][0] + a[1][0]) / 2,
        y: (a[0][1] + a[1][1]) / 2,
        d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]),
      }
    : { x: a[0][0], y: a[0][1], d: 0 };
}
map.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  if (!pointers.size) dragged = false;
  pointers.set(e.pointerId, point(e));
  lastGesture = gesture();
});
map.addEventListener("pointermove", (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, point(e));
  const g = gesture(),
    dx = g.x - lastGesture.x,
    dy = g.y - lastGesture.y;
  if (
    Math.abs(dx) + Math.abs(dy) > 2 ||
    (g.d && lastGesture.d && Math.abs(g.d - lastGesture.d) > 2)
  )
    dragged = true;
  if (dragged) {
    try {
      map.setPointerCapture(e.pointerId);
    } catch {}
    if (g.d && lastGesture.d)
      changeZoom((zoom * g.d) / lastGesture.d, lastGesture.x, lastGesture.y);
    tx += dx;
    ty += dy;
    transform();
  }
  lastGesture = g;
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  lastGesture = pointers.size ? gesture() : null;
  setTimeout(() => {
    if (!pointers.size) dragged = false;
  }, 100);
}
map.addEventListener("pointerup", endPointer);
map.addEventListener("pointercancel", endPointer);
map.addEventListener("pointerleave", (e) => {
  if (!map.hasPointerCapture(e.pointerId)) endPointer(e);
});
map.addEventListener(
  "wheel",
  (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const [x, y] = point(e);
    changeZoom(zoom * Math.exp(-e.deltaY * 0.005), x, y);
  },
  { passive: false },
);
$("#zoomIn").onclick = () => changeZoom(zoom * 1.4);
$("#zoomOut").onclick = () => changeZoom(zoom / 1.4);
$("#resetZoom").onclick = resetZoom;
$("#homeBtn").onclick = () => home();
$("#backBtn").onclick = () => home();
$("#clearColor").onclick = () => saveColor(null);
$("#addRecord").onclick = () => openRecord(null);
$("#sort").onchange = renderRecords;
$("#filter").onchange = renderList;
$("#prefSelect").onchange = (e) => {
  if (e.target.value) openPref(e.target.value);
};
pref.forEach((p) => {
  const o = el("option", "", p.name);
  o.value = p.id;
  $("#prefSelect").append(o);
});
function fromHash() {
  const m = location.hash.match(/^#pref-(\d+)$/);
  if (m && pref[Number(m[1]) - 1]) {
    if (selected !== Number(m[1])) openPref(Number(m[1]), false);
  } else if (selected !== null) home(false);
}
(async () => {
  try {
    db = await openDB();
    [colors, meanings, records] = await Promise.all([
      read("settings", "colors"),
      read("settings", "meanings"),
      read("records"),
    ]);
    colors = colors || {};
    meanings = meanings || {};
    renderHome();
    fromHash();
    window.addEventListener("hashchange", fromHash);
    loadMap();
  } catch (e) {
    drawTiles();
    notify(
      "ブラウザ内保存を初期化できません。通常のブラウザで開いてください。",
    );
    console.error(e);
  }
})();
