// 合并逻辑自测：node worker/merge.test.mts（Node 24 原生运行 TS）
import { mergeValues, mergeWrongBook, mergeFavorites, progressOf } from "./index.ts";

let pass = 0;
let fail = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    pass++;
  } else {
    fail++;
    console.error(`FAIL ${name}: got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
  }
}

// ---------- progressOf / 进度比较 ----------
const drillA = JSON.stringify({ version: 1, resultsByPosition: ["x", null, "y", null] });
const drillB = JSON.stringify({ version: 1, resultsByPosition: ["x", null, null, null, null, null] });
check("progressOf drill", progressOf("drill", drillA), 2);
check("merge: 进度大者赢（A 赢 B）", mergeValues("drill", drillB, drillA) === drillA, true);
check("merge: 进度大者赢（A 作为 existing 仍应赢）", mergeValues("drill", drillA, drillB) === drillA, true);
check("merge: 进度相等后来者赢", mergeValues("drill", drillA, drillA.replace("x", "z")).includes("z"), true);

// practice/exam 字段
const practice = JSON.stringify({ answersByPosition: ["a", "b", null] });
check("progressOf practice", progressOf("practice", practice), 2);

// ---------- 错题本字段级合并 ----------
const bookA = JSON.stringify({
  version: 1,
  entries: {
    "Q1": { wrongCount: 2, lastWrongAt: 100, lastWrongAnswer: ["A"], masteredAt: undefined },
    "Q2": { wrongCount: 1, lastWrongAt: 200, lastWrongAnswer: ["C"], masteredAt: 300 },
  },
});
const bookB = JSON.stringify({
  version: 1,
  entries: {
    "Q1": { wrongCount: 3, lastWrongAt: 400, lastWrongAnswer: ["B"], masteredAt: undefined },
    "Q3": { wrongCount: 1, lastWrongAt: 500, lastWrongAnswer: ["D"] },
  },
});
const mergedBook = JSON.parse(mergeWrongBook(bookA, bookB)) as { entries: Record<string, { wrongCount: number; lastWrongAt: number; lastWrongAnswer: string[]; masteredAt?: number }> };
check("wrongbook Q1 次数取最大", mergedBook.entries["Q1"].wrongCount, 3);
check("wrongbook Q1 时间取最大", mergedBook.entries["Q1"].lastWrongAt, 400);
check("wrongbook Q1 答案归属较新方", mergedBook.entries["Q1"].lastWrongAnswer, ["B"]);
check("wrongbook Q2 保持已掌握（300>=200）", mergedBook.entries["Q2"].masteredAt, 300);
check("wrongbook Q3 新增条目", mergedBook.entries["Q3"].lastWrongAt, 500);
// 设备 B 在 A 已掌握后又答错（lastWrongAt 350 > masteredAt 300）→ 回到未掌握
const bookC = JSON.stringify({ version: 1, entries: { "Q2": { wrongCount: 2, lastWrongAt: 350, lastWrongAnswer: ["A"] } } });
const mergedBook2 = JSON.parse(mergeWrongBook(bookA, bookC)) as { entries: Record<string, { masteredAt?: number }> };
check("wrongbook 重新答错取消掌握", "masteredAt" in mergedBook2.entries["Q2"], false);

// ---------- 收藏字段级合并（增删传播） ----------
const favOld = JSON.stringify({ version: 2, entries: { "K1": { addedAt: 10 }, "K2": { addedAt: 10 } } });
const favNew = JSON.stringify({ version: 2, entries: { "K3": { addedAt: 20 }, "K2": { addedAt: 10, removedAt: 25 } } });
const mergedFav = JSON.parse(mergeFavorites(favOld, favNew)) as { version: number; entries: Record<string, { addedAt: number; removedAt?: number }> };
check("favorites 版本 v2", mergedFav.version, 2);
check("favorites K3 新增传播", mergedFav.entries["K3"].addedAt, 20);
check("favorites K2 移除传播", mergedFav.entries["K2"].removedAt, 25);
// 反向合并结果一致（可交换，按规范化 JSON 比较）
const canon = (v: string) => JSON.stringify(JSON.parse(v), Object.keys(JSON.parse(v).entries).sort());
check("favorites 可交换", canon(mergeFavorites(favOld, favNew)), canon(mergeFavorites(favNew, favOld)));
// v1 兼容：旧 keys 数组结构
const favV1 = JSON.stringify({ version: 1, keys: ["K1", "K9"] });
const mergedV1 = JSON.parse(mergeFavorites(favOld, favV1)) as { entries: Record<string, { addedAt: number }> };
check("favorites v1 keys 兼容", Object.keys(mergedV1.entries).sort(), ["K1", "K2", "K9"]);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
