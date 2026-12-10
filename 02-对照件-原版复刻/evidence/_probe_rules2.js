// 规则层「原样抄」定向探针 v2：三档口径区分「真不同」与「压缩拼接造成的假阴性」
const fs = require("fs");
const CHUNKS = process.argv.slice(2, process.argv.length - 1);
const GROUPS = JSON.parse(fs.readFileSync(process.argv[process.argv.length - 1], "utf8"));

const strict = s => s.replace(/[\r\n]/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
const loose = s => strict(s).replace(/["'`+;,()\[\]{}]/g, "");

const flat = CHUNKS.map(p => ({
  name: p.split(/[\\/]/).pop(),
  s: strict(fs.readFileSync(p, "utf8")),
  l: loose(fs.readFileSync(p, "utf8"))
}));

let total = 0, okStrict = 0, okLoose = 0;
const misses = [];
for (const [group, list] of Object.entries(GROUPS)) {
  let a = 0, b = 0;
  const local = [];
  for (const p of list) {
    total++;
    const ps = strict(p), pl = loose(p);
    const strictHit = flat.some(f => f.s.indexOf(ps) >= 0);
    const looseHit = flat.some(f => f.l.indexOf(pl) >= 0);
    if (strictHit) { okStrict++; a++; }
    if (looseHit) { okLoose++; b++; }
    if (!looseHit) local.push(p);
  }
  const mark = a === list.length ? "✅" : (b === list.length ? "🟡" : "⚠️ ");
  console.log(mark + " " + group + "：严格 " + a + "/" + list.length + "　宽松 " + b + "/" + list.length);
  local.forEach(x => misses.push(group + " → " + x));
}

console.log("");
console.log("副本：" + flat.map(f => f.name).join("  +  "));
console.log("严格逐字（压缩器未把该串拆开）：" + okStrict + " / " + total + "（" + Math.round(okStrict / total * 100) + "%）");
console.log("宽松口径（容忍 + 号拼接 / 转义）：" + okLoose + " / " + total + "（" + Math.round(okLoose / total * 100) + "%）");
console.log("");
if (misses.length) {
  console.log("两档口径都没找到的（= 真不同，需人工判断）：");
  misses.forEach(s => console.log("  · " + s));
} else {
  console.log("两档口径全部命中 —— 规则层逐字一致。");
}
