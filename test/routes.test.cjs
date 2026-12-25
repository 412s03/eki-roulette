const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createNetwork } = require("../routes.js");
const lines = [
  { code: "A", st: "@甲 乙 丙 丁" },
  { code: "B", st: "乙 *通過 戊", hop: 3 },
  { code: "C", st: "己 庚|辛 壬" },
];
const network = createNetwork(lines, [["丁", "己"]]);
const from = network.routesFrom("甲");
test("環状線の端から逆方向に1駅", () => assert.equal(from.get("丁").min, 2));
test("乗り換え5分を加え、通過駅は候補から外す", () => {
  assert.equal(from.get("戊").min, 13);
  assert.equal(from.get("戊").transfers, 1);
  assert(!from.has("通過"));
});
test("徒歩連絡6分を含み、分離した区間を接続しない", () => {
  assert.equal(from.get("庚").min, 10);
  assert(!from.has("辛"));
});
test("乗換駅自体を出発点にした場合は最初の乗換加算なし", () =>
  assert.equal(network.routesFrom("乙").get("戊").min, 6));
test("同じ駅は最短の経路を採用する", () => {
  const alt = createNetwork([...lines, { code: "D", st: "甲 戊", hop: 4 }]);
  assert.equal(alt.routesFrom("甲").get("戊").min, 4);
});
test("未知の駅は空集合。元の路線データに書き込まない", () => {
  assert.equal(network.routesFrom("未登録").size, 0);
  assert(!("key" in lines[0]));
});

// ---------- 駅名の書き方のゆれ ----------
{
  const { test } = require("node:test");
  const assert = require("node:assert/strict");
  global.window = global.window || {};
  require("../data.js");
  const { createNetwork } = require("../routes.js");
  const net = createNetwork(window.EKI_LINES, window.EKI_WALK);
  test("変換で変わる書き方でも同じ駅が見つかる", () => {
    for (const [v, want] of [
      ["市ヶ谷", "市ケ谷"],
      ["四ッ谷", "四ツ谷"],
      ["阿佐ヶ谷駅", "阿佐ケ谷"],
      ["千駄ヶ谷", "千駄ケ谷"],
      [" 吉祥寺 ", "吉祥寺"],
    ])
      assert.equal(net.findName(v), want);
    assert.ok(net.findName("霞が関"));
    assert.equal(net.findName("横浜"), null);
    assert.equal(net.findName(""), null);
  });
  test("どの駅も、自分の名前で自分が見つかる", () => {
    for (const n of net.ALL_BY_NAME.keys()) assert.equal(net.findName(n), n);
  });
  test("途中まで入れると候補が出る", () => {
    assert.ok(net.suggest("羽田空港").length >= 2);
    assert.equal(net.suggest("新宿")[0], "新宿");
    assert.deepEqual(net.suggest(""), []);
  });
}
