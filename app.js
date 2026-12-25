// えきルーレット東京 — 本体
(function () {
  "use strict";
  // ---------- データの準備 ----------
  const GUIDE = window.EKI_GUIDE || {};
  const { LINES, LINE_BY_KEY, ALL_BY_NAME, routesFrom, findName, suggest } =
    createNetwork(window.EKI_LINES, window.EKI_WALK);
  const ODAI = window.EKI_ODAI || [];
  // ---------- 小道具 ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
    );
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    },
  };
  // 保存した中身が壊れていても、最初の状態で動くようにする
  const list = (v) => (Array.isArray(v) ? v : []);
  const MIN_OPTS = [10, 15, 20, 30, 45, 60];
  let selected = new Set(
    list(store.get("eki-sel", ["JY"])).filter((k) => LINE_BY_KEY[k]),
  );
  let excluded = new Set(
    list(store.get("eki-ex", [])).filter((n) => ALL_BY_NAME.has(n)),
  );
  let history = list(store.get("eki-hist", []))
    .filter((h) => h && ALL_BY_NAME.has(h.name))
    .slice(0, 10);
  let soundOn = store.get("eki-sound", true) !== false;
  let mode = store.get("eki-mode", "lines") === "near" ? "near" : "lines";
  let origin = findName(store.get("eki-origin", "")) || "";
  let maxMin = store.get("eki-max", 20);
  if (!MIN_OPTS.includes(maxMin)) maxMin = 20;
  let spinning = false;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- 路線チップ ----------
  const GROUPS = [...new Set(LINES.map((l) => l.g))];
  const GROUP_LABEL = { JR: "JR", メトロ: "東京メトロ", 都営: "都営" };
  function renderGroups() {
    $("groups").innerHTML = GROUPS.map(
      (
        g,
      ) => `<div class="group"><div class="g-head"><h3>${GROUP_LABEL[g] || g}</h3>
    <span><button class="mini" data-all="${g}">ぜんぶ</button> <button class="mini" data-none="${g}">はずす</button></span></div>
    <div class="chips">${LINES.filter((l) => l.g === g)
      .map(
        (l) =>
          `<button class="chip" style="--c:${l.c}" data-key="${l.key}" aria-pressed="${selected.has(l.key)}"><span class="badge">${l.code}</span>${l.name}<span class="n">${l.all.length}</span></button>`,
      )
      .join("")}</div></div>`,
    ).join("");
  }
  $("groups").addEventListener("click", (e) => {
    if (spinning) return;
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.key) {
      selected.has(b.dataset.key)
        ? selected.delete(b.dataset.key)
        : selected.add(b.dataset.key);
    } else if (b.dataset.all) {
      LINES.filter((l) => l.g === b.dataset.all).forEach((l) =>
        selected.add(l.key),
      );
    } else if (b.dataset.none) {
      LINES.filter((l) => l.g === b.dataset.none).forEach((l) =>
        selected.delete(l.key),
      );
    }
    store.set("eki-sel", [...selected]);
    renderGroups();
    updateCount();
  });

  // ---------- 候補 ----------
  function allCands() {
    if (mode === "near") {
      if (!ALL_BY_NAME.has(origin)) return [];
      const out = [];
      for (const [name, info] of routesFrom(origin)) {
        if (name === origin) continue;
        const m = Math.round(info.min);
        if (m <= maxMin)
          out.push({
            name,
            lines: [info.line],
            min: m,
            transfers: info.transfers,
          });
      }
      return out.sort((a, b) => a.min - b.min);
    }
    const m = new Map();
    LINES.filter((l) => selected.has(l.key)).forEach((l) =>
      l.all.forEach((n) => {
        if (!m.has(n)) m.set(n, []);
        m.get(n).push(l);
      }),
    );
    return [...m.entries()].map(([name, lines]) => ({ name, lines }));
  }
  const pool = () => allCands().filter((s) => !excluded.has(s.name));
  function updateCount() {
    const all = allCands(),
      p = all.filter((s) => !excluded.has(s.name)),
      ex = all.length - p.length;
    const exTxt = ex ? `（${ex}駅を外し中）` : "";
    if (mode === "near") {
      $("count").innerHTML = !ALL_BY_NAME.has(origin)
        ? "「条件」で今いる駅を入れてください"
        : p.length
          ? exTxt
            ? `候補 <b>${p.length}</b> 駅${exTxt}`
            : ""
          : `${maxMin}分以内の駅が見つかりません。時間をのばすか、外した駅をもどしてください`;
    } else {
      $("count").innerHTML = p.length
        ? exTxt
          ? `候補 <b>${p.length}</b> 駅${exTxt}`
          : ""
        : all.length
          ? "候補をぜんぶ外しています"
          : "「条件」から路線を1つ以上えらんでください";
    }
    const names = LINES.filter((l) => selected.has(l.key)).map((l) => l.name);
    $("condSum").textContent =
      mode === "near"
        ? ALL_BY_NAME.has(origin)
          ? `${origin}から${maxMin}分以内・${p.length}駅`
          : "今いる駅を入れてください"
        : names.length
          ? `${names.slice(0, 2).join("・")}${names.length > 2 ? `ほか${names.length - 2}路線` : ""}・${p.length}駅`
          : "路線を選んでください";
    $("spin").disabled = !p.length && !spinning;
    $("cands").hidden = !all.length;
    if ($("cands").open) renderCands(all);
  }
  function renderCands(all = allCands()) {
    const ex = all.filter((s) => excluded.has(s.name)).length;
    $("candInfo").textContent =
      `${all.length}駅中 ${ex}駅を外しています。タップで外す/もどす`;
    $("candReset").hidden = !excluded.size;
    $("candList").innerHTML = all
      .map(
        (s) =>
          `<button class="cand" data-n="${esc(s.name)}" style="--c:${s.lines[0].c}" aria-pressed="${!excluded.has(s.name)}"><i></i>${esc(s.name)}${s.min != null ? `<small>${s.min}分</small>` : ""}</button>`,
      )
      .join("");
  }
  $("cands").addEventListener("toggle", () => {
    if ($("cands").open) renderCands();
  });
  $("candList").addEventListener("click", (e) => {
    const b = e.target.closest(".cand");
    if (!b || spinning) return;
    const n = b.dataset.n;
    excluded.has(n) ? excluded.delete(n) : excluded.add(n);
    store.set("eki-ex", [...excluded]);
    updateCount();
  });
  $("candReset").onclick = () => {
    if (spinning) return;
    excluded.clear();
    store.set("eki-ex", []);
    updateCount();
  };

  function setMode(m) {
    mode = m;
    store.set("eki-mode", m);
    for (const [id, on] of [
      ["tabLines", m === "lines"],
      ["tabNear", m === "near"],
    ]) {
      $(id).setAttribute("aria-selected", on);
      $(id).tabIndex = on ? 0 : -1;
    }
    $("paneLines").hidden = m !== "lines";
    $("paneNear").hidden = m !== "near";
    updateCount();
  }
  document.querySelectorAll(".tab").forEach(
    (t) =>
      (t.onclick = () => {
        if (!spinning) setMode(t.dataset.mode);
      }),
  );
  $("tabLines").parentElement.addEventListener("keydown", (e) => {
    if (spinning || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    setMode(mode === "lines" ? "near" : "lines");
    $(mode === "lines" ? "tabLines" : "tabNear").focus();
  });
  let composing = false;
  function checkOrigin() {
    const raw = $("origin").value.trim();
    const hit = findName(raw);
    $("origin").classList.toggle("ok", !!hit);
    const sug = hit || !raw ? [] : suggest(raw);
    $("sugs").innerHTML = sug
      .map(
        (n) =>
          `<button type="button" class="sug" data-n="${esc(n)}">${esc(n)}</button>`,
      )
      .join("");
    // 変換の途中では「見つかりません」と出さない
    $("originErr").textContent =
      raw && !hit && !composing
        ? sug.length
          ? "この中にありますか？"
          : "見つかりません。東京都内の駅を、漢字で入れてください"
        : "";
    origin = hit || "";
    if (hit) store.set("eki-origin", hit);
    updateCount();
  }
  $("origin").addEventListener("compositionstart", () => (composing = true));
  $("origin").addEventListener("compositionend", () => {
    composing = false;
    checkOrigin();
  });
  $("origin").addEventListener("input", checkOrigin);
  $("sugs").addEventListener("click", (e) => {
    const b = e.target.closest(".sug");
    if (!b || spinning) return;
    $("origin").value = b.dataset.n;
    checkOrigin();
    $("origin").focus({ preventScroll: true });
  });
  $("origin").value = origin;
  function renderMins() {
    $("mins").innerHTML = MIN_OPTS.map(
      (m) =>
        `<button class="min" data-m="${m}" aria-pressed="${m === maxMin}">${m}分</button>`,
    ).join("");
  }
  $("mins").addEventListener("click", (e) => {
    const b = e.target.closest(".min");
    if (!b || spinning) return;
    maxMin = +b.dataset.m;
    store.set("eki-max", maxMin);
    renderMins();
    updateCount();
  });

  // ---------- 線路と電車 ----------
  let stopArr = [null, null, { name: "しゅっぱつ", c: "var(--accent)" }];
  function renderStops(animMs) {
    const slots = [...stopArr.slice(-3), { ghost: true }, { ghost: true }];
    $("stops").innerHTML = slots
      .map(
        (s, i) =>
          `<div class="stop${i === 2 ? " cur" : ""}${s?.ghost ? " ghost" : ""}" style="left:${i * 20 + 10}%;--sc:${s && !s.ghost ? s.c : "var(--rule)"}"><i></i><span>${s && !s.ghost ? esc(s.name) : ""}</span></div>`,
      )
      .join("");
    if (animMs) {
      const el = $("stops");
      el.style.setProperty("--sd", Math.min(animMs * 0.9, 320) + "ms");
      el.classList.remove("shift");
      void el.offsetWidth;
      el.classList.add("shift");
    }
  }
  function pushStop(name, c, ms) {
    stopArr.push({ name, c });
    if (stopArr.length > 3) stopArr.shift();
    renderStops(ms);
    $("train").style.setProperty("--tc", c);
  }

  // ---------- おと（オリジナルの駅チャイム風） ----------
  let ac = null;
  function ctx() {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
    return ac;
  }
  function bell(freq, when = 0, dur = 0.5, vol = 0.07) {
    if (!soundOn) return;
    try {
      const a = ctx(),
        t = a.currentTime + when;
      [
        [1, 1],
        [2, 0.25],
        [3, 0.08],
      ].forEach(([m, v]) => {
        const o = a.createOscillator(),
          g = a.createGain();
        o.type = "sine";
        o.frequency.value = freq * m;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol * v, t + 0.008);
        g.gain.exponentialRampToValueAtTime(
          0.0001,
          t + dur * (m === 1 ? 1 : 0.5),
        );
        o.connect(g).connect(a.destination);
        o.start(t);
        o.stop(t + dur + 0.05);
      });
    } catch (e) {}
  }
  function drum(i) {
    if (!soundOn) return;
    try {
      const a = ctx(),
        t = a.currentTime,
        o = a.createOscillator(),
        g = a.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(140 + i * 22, t);
      o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + 0.18);
    } catch (e) {}
  }
  const startChime = () => {
    bell(784, 0, 0.7, 0.08);
    bell(659, 0.32, 0.9, 0.08);
  };
  const tickSound = (t) => bell(t > 0.75 ? 1319 : 1568, 0, 0.09, 0.035);
  function arrivalMelody() {
    const n = [
      [659, 0],
      [784, 0.14],
      [1047, 0.28],
      [988, 0.42],
      [880, 0.62],
      [784, 0.76],
      [880, 0.9],
      [1047, 1.04],
      [1319, 1.24],
    ];
    n.forEach(([f, w], i) =>
      bell(f, w, i === n.length - 1 ? 1.4 : 0.45, 0.075),
    );
  }
  function setSound() {
    $("sound").setAttribute("aria-pressed", soundOn);
    $("sound").textContent = soundOn ? "おと ON" : "おと OFF";
  }
  $("sound").onclick = () => {
    soundOn = !soundOn;
    store.set("eki-sound", soundOn);
    setSound();
  };

  // ---------- 結果の表示 ----------
  function showInWindow(st, line, cls) {
    const n = $("wName");
    n.textContent = st.name;
    $("wLine").innerHTML =
      `<i style="--lc:${line.c}"></i><span>${esc(line.name)}</span>`;
    n.classList.remove("flick", "boom", "thump");
    void n.offsetWidth;
    if (cls) n.classList.add(cls);
  }
  function neighbors(line, name) {
    for (const s of line.segs) {
      const i = s.names.indexOf(name);
      if (i < 0) continue;
      const L = s.names.length;
      const prev = i > 0 ? s.names[i - 1] : s.loop ? s.names[L - 1] : null;
      const next = i < L - 1 ? s.names[i + 1] : s.loop ? s.names[0] : null;
      if (prev || next) return { prev, next };
    }
    return { prev: null, next: null };
  }
  let lastResult = null;
  // 帯の色の上に置く文字：白と黒のうち、読みやすい方
  function onColor(hex) {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const [r, g, b] = hexRgb(hex).map(f);
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return 1.05 / (L + 0.05) >= (L + 0.05) / 0.066 ? "#FFFFFF" : "#1E2226";
  }
  const pickOdai = (not) => {
    const c = ODAI.filter((o) => o !== not);
    return c[Math.floor(Math.random() * c.length)] || "";
  };
  function guideHTML(st) {
    const g = GUIDE[st.name];
    if (!g) return "";
    const [c, v, spots] = g;
    return `<div class="guide"><h3>${esc(st.name)}ってこんなとこ</h3><div class="g-catch">${esc(c)}</div><p class="g-vibe">${esc(v)}</p>
    <ul class="g-spots">${spots.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
    <p class="g-small">施設の営業や公開状況は変わることがあります。おでかけ前に確認してください。</p></div>`;
  }
  function showResult(st, line, from, odai) {
    const nb = neighbors(line, st.name);
    const others = ALL_BY_NAME.get(st.name).filter((l) => l !== line);
    const unit = line.tram ? "停留場" : "駅";
    const q = encodeURIComponent(`${st.name}${unit} 東京`);
    const dir =
      `https://www.google.com/maps/dir/?api=1&travelmode=transit&destination=${q}` +
      (from ? `&origin=${encodeURIComponent(from + "駅 東京")}` : "");
    lastResult = { st, line, nb, from, odai };
    const txt = encodeURIComponent(shareText());
    $("plateArea").innerHTML = `
  <div class="plate" style="--c:${line.c};--on:${onColor(line.c)}">
    <div class="p-top"><span class="badge">${line.code}</span>${esc(line.name)}${line.tram ? "（都電）" : ""}</div>
    <h2 class="p-name">${esc(st.name)}</h2>
    ${st.min != null ? `<div class="p-time">${esc(from)}から 約<b>${st.min}</b>分 ・ ${st.transfers ? `乗り換え${st.transfers}回` : "乗り換えなし"}</div>` : ""}
    <div class="p-band"><span>${nb.prev ? "← " + esc(nb.prev) : ""}</span><span>${nb.next ? esc(nb.next) + " →" : ""}</span></div>
    ${others.length ? `<div class="p-also">のりかえ ${others.map((l) => `<span class="tag" style="--c:${l.c}"><i></i>${esc(l.name)}</span>`).join("")}</div>` : ""}
  </div>
  <div class="odai" style="--c:${line.c}"><div class="o-head"><h3>着いたら、これをやってみる</h3><button class="mini" id="odaiNext">ほかのお題</button></div><p id="odaiTxt" aria-live="polite">${esc(odai)}</p></div>
  ${guideHTML(st).replace('class="guide"', `class="guide" style="--c:${line.c}"`)}
  <div class="acts go"><a class="act solid" href="${dir}" target="_blank" rel="noopener">行き方をしらべる</a><a class="act" href="https://www.google.com/maps/search/?api=1&query=${q}" target="_blank" rel="noopener">地図でみる</a>
    <button class="act" id="again">もう一回まわす</button><button class="act" id="been">候補から外す</button></div>
  <div class="share">
    <div class="acts">
      <button class="act" id="saveImg">画像で保存・シェア</button>
      <button class="act" id="copyTxt">文をコピー</button>
      <a class="act" id="toLine" href="https://line.me/R/msg/text/?${txt}" target="_blank" rel="noopener">LINEで送る</a>
      <a class="act" id="toX" href="https://x.com/intent/post?text=${txt}" target="_blank" rel="noopener">Xでポスト</a>
    </div>
    <div class="toast" id="toast" aria-live="polite"></div>
  </div>`;
    $("again").onclick = spin;
    $("copyTxt").onclick = copyText;
    $("saveImg").onclick = saveImage;
    $("odaiNext").onclick = () => {
      lastResult.odai = pickOdai(lastResult.odai);
      $("odaiTxt").textContent = lastResult.odai;
      const t = encodeURIComponent(shareText());
      $("toLine").href = "https://line.me/R/msg/text/?" + t;
      $("toX").href = "https://x.com/intent/post?text=" + t;
      if (history[0]?.name === st.name) {
        history[0].o = lastResult.odai;
        store.set("eki-hist", history);
      }
    };
    const been = () => {
      const out = excluded.has(st.name);
      $("been").textContent = out ? "候補にもどす" : "候補から外す";
      $("been").setAttribute("aria-pressed", out);
    };
    $("been").onclick = () => {
      if (spinning) return;
      excluded.has(st.name)
        ? excluded.delete(st.name)
        : excluded.add(st.name);
      store.set("eki-ex", [...excluded]);
      updateCount();
      been();
    };
    been();
  }
  function renderHist() {
    $("hist").hidden = !history.length;
    $("histList").innerHTML = history
      .map((h, i) => {
        const l = histLine(h);
        return `<li><button class="h" data-i="${i}" style="--c:${l.c}"><i></i>${esc(h.name)}</button></li>`;
      })
      .join("");
  }
  // 前の版で保存した履歴には路線の記号がないので、色から探す
  const histLine = (h) => {
    const ls = ALL_BY_NAME.get(h.name);
    return ls.find((l) => l.key === h.k) || ls.find((l) => l.c === h.c) || ls[0];
  };
  const toPlate = () =>
    $("plateArea").scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  $("histList").addEventListener("click", (e) => {
    const b = e.target.closest(".h");
    if (!b || spinning) return;
    const h = history[+b.dataset.i],
      line = histLine(h);
    const near = Number.isFinite(h.m) && ALL_BY_NAME.has(h.f);
    showResult(
      near
        ? { name: h.name, min: h.m, transfers: h.t | 0 }
        : { name: h.name },
      line,
      near ? h.f : "",
      typeof h.o === "string" ? h.o : pickOdai(),
    );
    showInWindow({ name: h.name }, line, "");
    toPlate();
  });
  let clearArmed = 0;
  $("histClear").onclick = () => {
    if (spinning) return;
    const b = $("histClear");
    if (!clearArmed) {
      b.textContent = "もう一度押すと消えます";
      clearArmed = setTimeout(() => {
        clearArmed = 0;
        b.textContent = "履歴を消す";
      }, 4000);
      return;
    }
    clearTimeout(clearArmed);
    clearArmed = 0;
    b.textContent = "履歴を消す";
    history = [];
    store.set("eki-hist", history);
    renderHist();
  };

  // ---------- シェア ----------
  const SITE_URL = document.querySelector('link[rel="canonical"]')?.href || "";
  function shareText() {
    const r = lastResult;
    return (
      `えきルーレットで行き先が決まった！\n今日は「${r.st.name}${r.line.tram ? "停留場" : "駅"}」へ（${r.line.name}）` +
      (r.st.min != null ? `\n${r.from}から約${r.st.min}分` : "") +
      (r.odai ? `\nお題：${r.odai}` : "") +
      `\n#えきルーレット` +
      (SITE_URL ? `\n${SITE_URL}` : "")
    );
  }
  function copyText() {
    const t = shareText(),
      toast = $("toast");
    const fallback = () => {
      toast.innerHTML = `コピーできなかったので、下の文を選んでコピーしてください<textarea rows="4" readonly>${esc(t)}</textarea>`;
      const ta = toast.querySelector("textarea");
      ta.focus();
      ta.select();
    };
    try {
      navigator.clipboard.writeText(t).then(() => {
        toast.textContent = "コピーしました";
      }, fallback);
    } catch (e) {
      fallback();
    }
  }
  function hexRgb(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(h, w) {
    const [r, g, b] = hexRgb(h);
    return `rgb(${Math.round(r + (255 - r) * w)},${Math.round(g + (255 - g) * w)},${Math.round(b + (255 - b) * w)})`;
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h);
    c.fill();
  }
  function fitText(c, t, maxW, size, weight, fam) {
    let s = size;
    do {
      c.font = `${weight} ${s}px ${fam}`;
      s -= 4;
    } while (c.measureText(t).width > maxW && s > 14);
  }
  async function drawCard(r) {
    const F = '"BIZ UDPGothic","Hiragino Sans",sans-serif';
    try {
      await Promise.all([
        document.fonts.load(`700 120px "BIZ UDPGothic"`, r.st.name + (r.from || "")),
        document.fonts.load(`110px "DotGothic16"`, r.st.name + "つぎの行き先"),
      ]);
    } catch (e) {}
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1080;
    const c = cv.getContext("2d");
    c.fillStyle = mix(r.line.c, 0.82);
    c.fillRect(0, 0, 1080, 1080);
    c.fillStyle = mix(r.line.c, 0.7);
    for (let y = 20; y < 1080; y += 44)
      for (let x = ((y / 44) % 2) * 22 + 20; x < 1080; x += 44) {
        c.beginPath();
        c.arc(x, y, 4, 0, 7);
        c.fill();
      }
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = "#26304A";
    c.font = `700 44px ${F}`;
    c.fillText("えきルーレット・東京", 540, 90);
    // 発車標
    c.fillStyle = "#111315";
    rr(c, 130, 150, 820, 230, 26);
    c.textAlign = "left";
    c.fillStyle = "#B98D45";
    c.font = `28px "DotGothic16",${F}`;
    c.fillText("つぎの行き先", 170, 200);
    c.textAlign = "center";
    c.fillStyle = "#FFB547";
    fitText(c, r.st.name, 740, 110, 400, `"DotGothic16",${F}`);
    c.fillText(r.st.name, 540, 290);
    c.textAlign = "center";
    c.fillStyle = "rgba(38,48,74,.18)";
    rr(c, 130, 442, 820, 440, 28);
    c.fillStyle = "#FFFFFF";
    rr(c, 130, 430, 820, 440, 28);
    c.fillStyle = r.line.c;
    rr(c, 170, 470, 70, 70, 14);
    c.fillStyle = "#FFFFFF";
    rr(c, 178, 478, 54, 54, 8);
    c.fillStyle = "#26304A";
    c.font = `700 ${r.line.code.length > 1 ? 24 : 32}px ${F}`;
    c.fillText(r.line.code, 205, 506);
    c.textAlign = "left";
    c.font = `700 30px ${F}`;
    c.fillStyle = "#56607A";
    c.fillText(r.line.name, 258, 506);
    c.textAlign = "center";
    c.fillStyle = "#26304A";
    fitText(c, r.st.name, 720, 150, 800, F);
    c.fillText(r.st.name, 540, r.st.min != null ? 622 : 640);
    if (r.st.min != null) {
      c.font = `700 32px ${F}`;
      c.fillStyle = "#56607A";
      c.fillText(`${r.from}から 約${r.st.min}分`, 540, 736);
    }
    c.fillStyle = r.line.c;
    c.beginPath();
    c.roundRect
      ? c.roundRect(130, 770, 820, 100, [0, 0, 28, 28])
      : c.rect(130, 770, 820, 100);
    c.fill();
    c.fillStyle = onColor(r.line.c);
    c.font = `700 34px ${F}`;
    c.textAlign = "left";
    // 長い駅名どうしでも重ならないよう、左右で半分ずつ使う
    if (r.nb.prev) {
      fitText(c, "← " + r.nb.prev, 355, 34, 700, F);
      c.fillText("← " + r.nb.prev, 170, 820);
    }
    c.textAlign = "right";
    if (r.nb.next) {
      fitText(c, r.nb.next + " →", 355, 34, 700, F);
      c.fillText(r.nb.next + " →", 910, 820);
    }
    c.textAlign = "center";
    c.fillStyle = "#26304A";
    if (r.odai) {
      fitText(c, "お題：" + r.odai, 900, 32, 700, F);
      c.fillText("お題：" + r.odai, 540, 940);
    }
    c.font = `700 28px ${F}`;
    c.fillText("#えきルーレット", 540, r.odai ? 1010 : 970);
    return new Promise((res) => cv.toBlob(res, "image/png"));
  }
  async function saveImage() {
    const toast = $("toast"),
      r = lastResult;
    toast.textContent = "画像をつくっています…";
    const blob = await drawCard(r);
    if (!blob) {
      toast.textContent = "画像をつくれませんでした";
      return;
    }
    const filename = `えきルーレット_${r.st.name}.png`;
    // スマホ：共有シートへ
    try {
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text: shareText() });
        toast.textContent = "";
        return;
      }
    } catch (e) {
      if (e?.name === "AbortError") {
        toast.textContent = "";
        return;
      }
    }
    // パソコン：ダウンロード
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast.textContent = "画像を保存しました";
  }

  // ---------- 抽選 ----------
  const LOCK = ".chip,.mini,.tab,.min,#origin,.sug,.cand,.h";
  let timer = 0,
    settle = null, // 途中で押したら、すぐ結果へ
    pressAt = 0; // 連打で結果を飛ばしたり、次が始まったりしないように
  const lock = (on) =>
    document.querySelectorAll(LOCK).forEach((b) => (b.disabled = on));
  function spin() {
    const p = pool();
    if (!p.length || spinning) return;
    spinning = true;
    pressAt = Date.now();
    // 結果の下のボタンから回しても、発車標が見えるところへもどる
    $("plateArea").innerHTML = "";
    $("result").textContent = "";
    if ($("wheel").getBoundingClientRect().top < 0 || $("spin").getBoundingClientRect().bottom > innerHeight)
      document
        .querySelector(".top")
        .scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    $("spin").focus({ preventScroll: true });
    $("spin").textContent = "とばす";
    $("spin").classList.add("skip");
    updateCount();
    lock(true);
    $("wheel").classList.remove("win");
    $("tint").className = "";
    $("train").className = "train run";
    document.querySelector(".track .bubble")?.remove();
    startChime();
    const win = p[Math.floor(Math.random() * p.length)];
    const winLine = win.lines[Math.floor(Math.random() * win.lines.length)];
    const rest = p.filter((s) => s !== win);
    const decoy = rest.length
      ? rest[Math.floor(Math.random() * rest.length)]
      : null;
    const N = reduce ? 8 : 32;
    const reachSeq =
      !reduce && decoy ? [decoy, win, decoy, win, decoy, win, decoy] : [];
    const reachMs = [320, 360, 410, 470, 540, 640, 780];
    let i = 0,
      r = 0,
      last = null;
    settle = () => {
      clearTimeout(timer);
      settle = null;
      $("reach").hidden = true;
      showInWindow(win, winLine, "boom");
      pushStop(win.name, winLine.c, 300);
      finish(win, winLine);
    };
    const tick = () => {
      if (i < N) {
        i++;
        const t = i / N;
        let st,
          guard = 0;
        do {
          st = p[Math.floor(Math.random() * p.length)];
        } while (
          p.length > 2 &&
          (st === last || st === win || st === decoy) &&
          ++guard < 50
        );
        last = st;
        const ln = st.lines[0],
          ms = reduce ? 90 : 40 + 240 * Math.pow(t, 2.6);
        showInWindow(st, ln, "flick");
        pushStop(st.name, ln.c, ms);
        tickSound(t);
        timer = setTimeout(tick, ms);
      } else if (r < reachSeq.length) {
        if (r === 0) $("reach").hidden = false;
        const st = reachSeq[r],
          ln = st === win ? winLine : st.lines[0],
          ms = reachMs[r];
        showInWindow(st, ln, "thump");
        pushStop(st.name, ln.c, ms);
        drum(r);
        r++;
        timer = setTimeout(tick, ms);
      } else settle();
    };
    tick();
  }
  function finish(st, line) {
    pressAt = Date.now();
    $("wheel").classList.add("win");
    const tr = $("train");
    tr.className = "train";
    void tr.offsetWidth;
    tr.className = "train arrive";
    const b = document.createElement("div");
    b.className = "bubble";
    b.textContent = "とうちゃく！";
    document.querySelector(".track").appendChild(b);
    const tint = $("tint");
    tint.style.setProperty("--tc", line.c);
    tint.className = "flash";
    setTimeout(() => {
      if (!spinning) tint.className = "on";
    }, 450);
    arrivalMelody();
    if (!reduce) confetti([line.c, "#FFC24B", "#FF6F91", "#7FD4E6", "#FFFFFF"]);
    const from = st.min != null ? origin : "",
      odai = pickOdai();
    showResult(st, line, from, odai);
    $("result").textContent =
      `行き先は${st.name}${line.tram ? "停留場" : "駅"}、${line.name}です`;
    const h = { name: st.name, c: line.c, k: line.key, o: odai };
    if (from) Object.assign(h, { f: from, m: st.min, t: st.transfers });
    history = [h, ...history.filter((x) => x.name !== st.name)].slice(0, 10);
    store.set("eki-hist", history);
    renderHist();
    spinning = false;
    lock(false);
    $("spin").textContent = "まわす";
    $("spin").classList.remove("skip");
    updateCount();
    setTimeout(() => {
      if (!spinning)
        $("plateArea").scrollIntoView({
          behavior: reduce ? "auto" : "smooth",
          block: "nearest",
        });
    }, 700);
  }
  $("spin").onclick = () => {
    if (Date.now() - pressAt < 600) return;
    if (spinning) settle?.();
    else spin();
  };

  // ---------- 紙ふぶき ----------
  const cvs = $("confetti"),
    cx = cvs.getContext("2d");
  function confetti(colors) {
    const W = (cvs.width = innerWidth * devicePixelRatio),
      H = (cvs.height = innerHeight * devicePixelRatio);
    const rc = $("wheel").getBoundingClientRect(),
      ox = (rc.left + rc.width / 2) * devicePixelRatio,
      oy = (rc.top + rc.height / 2) * devicePixelRatio;
    const ps = Array.from({ length: 140 }, () => {
      const a = Math.random() * Math.PI * 2,
        v = (6 + Math.random() * 10) * devicePixelRatio;
      return {
        x: ox,
        y: oy,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 8 * devicePixelRatio,
        s: (5 + Math.random() * 7) * devicePixelRatio,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 0.4,
        c: colors[Math.floor(Math.random() * colors.length)],
        round: Math.random() < 0.4,
      };
    });
    const t0 = performance.now();
    (function frame(now) {
      cx.clearRect(0, 0, W, H);
      const age = (now - t0) / 2600;
      ps.forEach((p) => {
        p.vy += 0.35 * devicePixelRatio;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        cx.save();
        cx.globalAlpha = Math.max(0, 1 - age);
        cx.translate(p.x, p.y);
        cx.rotate(p.rot);
        cx.fillStyle = p.c;
        if (p.round) {
          cx.beginPath();
          cx.arc(0, 0, p.s / 2, 0, 7);
          cx.fill();
        } else cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        cx.restore();
      });
      if (age < 1) requestAnimationFrame(frame);
      else cx.clearRect(0, 0, W, H);
    })(t0);
  }

  // ---------- ホーム画面に追加（PWA） ----------
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const b = $("installBtn");
    if (b) {
      b.hidden = false;
      $("install").hidden = false;
    }
  });
  $("installBtn")?.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice.catch(() => {});
    deferredPrompt = null;
    $("install").hidden = true;
  });
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent),
    standalone =
      matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (isIOS && !standalone && $("iosHint")) {
    $("iosHint").hidden = false;
    $("install").hidden = false;
  }

  renderGroups();
  renderMins();
  setSound();
  checkOrigin();
  setMode(mode);
  renderHist();
  renderStops();
})();
