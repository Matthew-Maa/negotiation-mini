/* 本地成就/战绩/记录（静态站与 zip 共用；不联网）
 * 成就条件只在本文件；界面只拿 code/name/unlocked。
 */
(function (root) {
  "use strict";

  var DEFS = {
    neg_first_deal: ["第一次成交", "第一次谈成"],
    neg_first_win: ["开门红", "第一次拿得比 AI 多"],
    neg_big_win: ["大获全胜", "拿到自己可能得分的 80% 以上"],
    neg_double_win: ["双赢", "双方总福利达到理论上限的 80% 以上"],
    neg_flow: ["顺势而为", "AI 触发连续同价让利后成交"],
    neg_no_deal: ["谈崩了", "第一次没谈成"],
    neg_take_all: ["全都要", "成交且你拿走整池"],
    neg_generous: ["吃亏是福", "成交但你拿得比 AI 少"],
    neg_three_deals: ["谈判常客", "累计成交 3 局"],
    neg_win3: ["三连胜", "连续 3 局拿得比 AI 多"],
    neg_ten_games: ["十局老手", "累计 10 局"],
    neg_perfect: ["完美分配", "成交且拿到自己的理论最高分"]
  };

  var PKEY = "neg_profile_v1";
  var RKEY = "neg_records_v1";

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  function loadProfile() {
    var d = read(PKEY, null) || {};
    d.games = d.games || 0;
    d.deals = d.deals || 0;
    d.wins = d.wins || 0;
    d.streak = d.streak || 0;
    d.best_you = d.best_you || 0;
    d.achievements = d.achievements || {};
    return d;
  }

  function evaluate(result, stats) {
    if (!result || result.aborted) return [];
    var deal = !!result.deal;
    var you = Number(result.returns.you || 0);
    var ai = Number(result.returns.ai || 0);
    var pool = result.pool || [0, 0, 0];
    var util = result.util || { you: [0, 0, 0], ai: [0, 0, 0] };
    var maxYou = 0, maxW = 0;
    for (var i = 0; i < 3; i++) {
      maxYou += pool[i] * util.you[i];
      maxW += pool[i] * (util.you[i] + util.ai[i]);
    }
    var codes = [];
    if (!deal) { codes.push("neg_no_deal"); return codes; }
    if (stats.deals === 1) codes.push("neg_first_deal");
    if (you > ai && stats.wins === 1) codes.push("neg_first_win");
    if (maxYou > 0 && you >= 0.8 * maxYou) codes.push("neg_big_win");
    if (maxW > 0 && result.welfare >= 0.8 * maxW) codes.push("neg_double_win");
    if (result.recover && result.recover.n > 0) codes.push("neg_flow");
    if (result.share && result.share.every(function (v, k) { return v === pool[k]; }) &&
        pool.reduce(function (a, b) { return a + b; }, 0) > 0) codes.push("neg_take_all");
    if (you < ai) codes.push("neg_generous");
    if (stats.deals >= 3) codes.push("neg_three_deals");
    if (stats.streak >= 3) codes.push("neg_win3");
    if (stats.games >= 10) codes.push("neg_ten_games");
    if (maxYou > 0 && you >= maxYou - 1e-9) codes.push("neg_perfect");
    return codes;
  }

  function recordGame(result) {
    var d = loadProfile();
    d.games++;
    if (result && !result.aborted) {
      if (result.deal) {
        d.deals++;
        var you = Number(result.returns.you || 0);
        var ai = Number(result.returns.ai || 0);
        if (you > ai) { d.wins++; d.streak++; } else { d.streak = 0; }
        d.best_you = Math.max(d.best_you, you);
      } else {
        d.streak = 0;
      }
    }
    var codes = evaluate(result, d);
    var now = new Date().toISOString();
    var newOnes = [];
    codes.forEach(function (code) {
      if (!DEFS[code] || d.achievements[code]) return;
      d.achievements[code] = now;
      newOnes.push({ code: code, name: DEFS[code][0] });
    });
    write(PKEY, d);
    return newOnes;
  }

  function snapshot() {
    var d = loadProfile();
    var defs = Object.keys(DEFS).map(function (code) {
      var on = !!d.achievements[code];
      return {
        code: code,
        name: on ? DEFS[code][0] : "???",
        unlocked: on,
        ts: d.achievements[code] || null
      };
    });
    return {
      games: d.games, deals: d.deals, wins: d.wins, streak: d.streak,
      best_you: d.best_you,
      unlocked: defs.filter(function (x) { return x.unlocked; }).length,
      total: defs.length, defs: defs
    };
  }

  function addRecord(rec) {
    var arr = read(RKEY, []);
    if (!Array.isArray(arr)) arr = [];
    arr.push(rec);
    if (arr.length > 500) arr = arr.slice(arr.length - 500);
    write(RKEY, arr);
  }

  function records() {
    var arr = read(RKEY, []);
    return Array.isArray(arr) ? arr : [];
  }

  function download(text, name) {
    var blob = new Blob([text], { type: "application/jsonl;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }

  function downloadOne(rec) {
    download(JSON.stringify(rec) + "\n", "negotiation_record.jsonl");
  }

  function downloadAll() {
    var arr = records();
    if (!arr.length) return false;
    download(arr.map(function (r) { return JSON.stringify(r); }).join("\n") + "\n",
      "negotiation_records.jsonl");
    return true;
  }

  root.NegProfile = {
    DEFS: DEFS,
    recordGame: recordGame,
    snapshot: snapshot,
    addRecord: addRecord,
    records: records,
    downloadOne: downloadOne,
    downloadAll: downloadAll
  };
})(typeof window !== "undefined" ? window : globalThis);
