"use strict";
// 駅名と路線の組み合わせを頂点とする。表示用の駅名には探索後にまとめる。
function createNetwork(lines, WALK = []) {
  const LINES = lines.map((line) => ({ ...line }));
  const PASS = new Set();
  LINES.forEach((l) => {
    l.key = l.id || l.code;
    l.segs = l.st.split("|").map((s) => {
      s = s.trim();
      const loop = s[0] === "@";
      if (loop) s = s.slice(1);
      return {
        loop,
        names: s.split(/\s+/).map((n) => {
          if (n[0] === "*") {
            n = n.slice(1);
            PASS.add(n);
          }
          return n;
        }),
      };
    });
    l.allNodes = [...new Set(l.segs.flatMap((s) => s.names))];
  });
  // 候補になる駅（都外の通過駅は除く）
  LINES.forEach((l) => {
    l.all = l.allNodes.filter((n) => !PASS.has(n));
  });
  const ALL_BY_NAME = new Map(),
    NODE_LINES = new Map();
  LINES.forEach((l) => {
    l.all.forEach((n) => {
      if (!ALL_BY_NAME.has(n)) ALL_BY_NAME.set(n, []);
      ALL_BY_NAME.get(n).push(l);
    });
    l.allNodes.forEach((n) => {
      if (!NODE_LINES.has(n)) NODE_LINES.set(n, []);
      NODE_LINES.get(n).push(l);
    });
  });
  const LINE_BY_KEY = Object.fromEntries(LINES.map((l) => [l.key, l]));
  const WALK_MAP = new Map();
  WALK.forEach((g) =>
    g.forEach((a) =>
      g.forEach((b) => {
        if (a !== b && NODE_LINES.has(a) && NODE_LINES.has(b)) {
          if (!WALK_MAP.has(a)) WALK_MAP.set(a, []);
          WALK_MAP.get(a).push(b);
        }
      }),
    ),
  );

  // ---------- 所要時間（目安） ----------
  const TRANSFER = 5,
    WALK_MIN = 6;
  const ADJ = new Map();
  LINES.forEach((l) => {
    const h = l.hop || 2;
    l.segs.forEach((s) => {
      const a = s.names,
        L = a.length;
      for (let i = 0; i < L; i++) {
        const j = i + 1 < L ? i + 1 : s.loop ? 0 : -1;
        if (j < 0 || a[i] === a[j]) continue;
        const u = a[i] + "|" + l.key,
          v = a[j] + "|" + l.key;
        if (!ADJ.has(u)) ADJ.set(u, []);
        if (!ADJ.has(v)) ADJ.set(v, []);
        ADJ.get(u).push([v, h]);
        ADJ.get(v).push([u, h]);
      }
    });
  });
  let routeCache = { origin: null, res: null };
  function routesFrom(o) {
    if (!ALL_BY_NAME.has(o)) return new Map();
    if (routeCache.origin === o) return routeCache.res;
    const dist = new Map(),
      tr = new Map(),
      done = new Set();
    NODE_LINES.get(o).forEach((l) => {
      const k = o + "|" + l.key;
      dist.set(k, 0);
      tr.set(k, 0);
    });
    while (true) {
      let u = null,
        best = Infinity;
      for (const [k, d] of dist)
        if (!done.has(k) && d < best) {
          best = d;
          u = k;
        }
      if (u === null) break;
      done.add(u);
      const i = u.lastIndexOf("|"),
        name = u.slice(0, i),
        key = u.slice(i + 1);
      const relax = (v, w, t) => {
        const nd = best + w;
        if (nd < (dist.get(v) ?? Infinity)) {
          dist.set(v, nd);
          tr.set(v, t);
        }
      };
      (ADJ.get(u) || []).forEach(([v, w]) => relax(v, w, tr.get(u)));
      NODE_LINES.get(name).forEach((l) => {
        if (l.key !== key) relax(name + "|" + l.key, TRANSFER, tr.get(u) + 1);
      });
      (WALK_MAP.get(name) || []).forEach((n2) =>
        NODE_LINES.get(n2).forEach((l) =>
          relax(n2 + "|" + l.key, WALK_MIN, tr.get(u) + 1),
        ),
      );
    }
    const res = new Map();
    for (const [k, d] of dist) {
      const i = k.lastIndexOf("|"),
        name = k.slice(0, i);
      if (!ALL_BY_NAME.has(name)) continue;
      const cur = res.get(name);
      if (!cur || d < cur.min)
        res.set(name, {
          min: d,
          line: LINE_BY_KEY[k.slice(i + 1)],
          transfers: tr.get(k),
        });
    }
    routeCache = { origin: o, res };
    return res;
  }

  return { LINES, LINE_BY_KEY, ALL_BY_NAME, routesFrom };
}
if (typeof module !== "undefined") module.exports = { createNetwork };
