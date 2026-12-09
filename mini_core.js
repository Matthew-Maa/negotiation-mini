/* 10 秒迷你版 · 纯函数（浏览器与 Node 共用）
 * 只做三件事：对手第一口的派生量、拖动轨迹、提交闸门。
 * 不改 engine.js 的对局判定。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NegMiniCore = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var ITEMS = ["辣椒", "草莓", "樱桃"];

  function sum3(a) {
    return (Number(a[0]) || 0) + (Number(a[1]) || 0) + (Number(a[2]) || 0);
  }

  function intIn(v, lo, hi) {
    return typeof v === "number" && isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi;
  }

  /* 对手第一口的四个落盘字段。池子总数为 0 时 share 必须是 null，不许落 0。 */
  function oppFirstFields(pool, offer) {
    var p = [Number(pool[0]) || 0, Number(pool[1]) || 0, Number(pool[2]) || 0];
    var o = [Number(offer[0]) || 0, Number(offer[1]) || 0, Number(offer[2]) || 0];
    var tot = sum3(p);
    var got = sum3(o);
    return {
      opp_first_offer: o,
      opp_first_share: tot > 0 ? got / tot : null,
      opp_first_is_half: o.every(function (v, i) { return Math.abs(v - p[i] / 2) < 1e-9; }),
      opp_first_share_ge_095: tot > 0 && got / tot >= 0.95
    };
  }

  /* 每次拖动结束写一条；值没变不记；ts 单调不减。 */
  function pushTrace(trace, item, from, to, ts, lastTs) {
    if (!Array.isArray(trace)) trace = [];
    if (from === to) return trace;
    var t = Math.max(Number(ts) || 0, Number(lastTs) || 0);
    trace.push({ ts: t, from: from, to: to, item: item });
    return trace;
  }

  function derive(trace) {
    var seen = {};
    (trace || []).forEach(function (e) { seen[e.item] = 1; });
    return {
      n_drag_events: (trace || []).length,
      n_items_touched: Object.keys(seen).length
    };
  }

  /* 提交闸门：0 项（放弃）可交；1~2 项拦住；3 项可交。
   * 这是 V2/V3/V7 三条验收用例的共同口径。 */
  function canSubmit(touchedCount, totalItems) {
    var n = Number(touchedCount) || 0;
    var total = Number(totalItems) || 3;
    return n === 0 || n === total;
  }

  function gateState(touchedCount, totalItems) {
    var n = Number(touchedCount) || 0;
    var total = Number(totalItems) || 3;
    if (n === 0) {
      return { enabled: true, hint: "一项都没拖也可以提交，算放弃本局" };
    }
    if (n >= total) {
      return { enabled: true, hint: "" };
    }
    return { enabled: false, hint: "请把每一项都拖一下（还差 " + (total - n) + " 项）" };
  }

  function observation(pool, util, last, lastBy, history, nProps) {
    return {
      pool: pool.slice(),
      my_util: util.slice(),
      last_proposal: last ? last.slice() : null,
      last_by: lastBy || null,
      history: (history || []).slice(-8),
      n_props: nProps || 0
    };
  }

  function makeRecord(input) {
    var pool = input.pool.slice();
    var nums = input.nums.slice();
    var trace = (input.drag_trace || []).map(function (e) {
      return { ts: e.ts, from: e.from, to: e.to, item: e.item };
    });
    var d = derive(trace);
    var of = oppFirstFields(pool, input.opp_first_offer);
    var submitTs = Number(input.submit_ts);
    var startTs = Number(input.game_start_ts);
    var res = input.result;
    var offerValue = 0;
    for (var i = 0; i < 3; i++) offerValue += nums[i] * (input.utils.you[i] || 0);

    return {
      schema: "ra027.game_record.v1",
      ts: new Date(submitTs).toISOString(),
      game: "negotiation",
      seed: Number(input.seed) || 0,
      participant_id: input.participant_id || null,
      participant_id_missing: !input.participant_id,
      mode: "human_mini",
      players: [
        { seat: 0, kind: "ai", name: "对手", agent_id: "negotiation.u4_mini",
          agent_version: "U4/1.0-js-mini", card: "U4 规则首报（迷你版只报一口）",
          level: "规则 · 不训练 · 零调用" },
        { seat: 1, kind: "human", name: "你" }
      ],
      actions: input.actions || [],
      result: res,
      pool: pool,
      opp_first_offer: of.opp_first_offer,
      opp_first_share: of.opp_first_share,
      opp_first_is_half: of.opp_first_is_half,
      opp_first_share_ge_095: of.opp_first_share_ge_095,
      opp_tier: input.opp_tier || "U4",
      opp_accept: !!input.opp_accept,
      human_offer: {
        nums: nums,
        score: Number(res && res.returns ? res.returns.you : 0),
        offer_value: offerValue
      },
      drag_trace: trace,
      n_drag_events: d.n_drag_events,
      n_items_touched: d.n_items_touched,
      gave_up: nums.every(function (v) { return v === 0; }),
      gave_up_kind: nums.every(function (v) { return v === 0; })
        ? (d.n_drag_events === 0 ? "untouched" : "after_drag") : null,
      game_start_ts: startTs,
      submit_ts: submitTs,
      duration_ms: submitTs - startTs,
      meta: {
        rules: "GTBench negotiation (3 items) / JS port / mini 10s",
        engine: "static-js",
        source: "mini",
        ui: "mini_10s",
        drag_trace_version: 1,
        note: "记录保存在本机；在 8105 服务里玩时会同时写入开服电脑。"
      }
    };
  }

  function validateRecord(rec) {
    var errs = [];
    if (!rec || rec.game !== "negotiation") return ["不是谈判记录"];
    if (rec.mode !== "human_mini") return ["mode 不是 human_mini"];
    var pool = rec.pool, nums = rec.human_offer && rec.human_offer.nums;
    if (!Array.isArray(pool) || pool.length !== 3) return ["pool 不是 3 项"];
    if (!Array.isArray(nums) || nums.length !== 3) return ["human_offer.nums 不是 3 项"];
    for (var i = 0; i < 3; i++) {
      if (!intIn(pool[i], 0, 99)) errs.push("pool[" + i + "] 不合法");
      if (!intIn(nums[i], 0, pool[i])) errs.push("nums[" + i + "] 超出货池");
    }
    var of = rec.opp_first_offer;
    if (!Array.isArray(of) || of.length !== 3) errs.push("opp_first_offer 不是 3 项");
    else for (var j = 0; j < 3; j++) {
      if (!intIn(of[j], 0, pool[j])) errs.push("opp_first_offer[" + j + "] 超出货池");
    }
    var trace = rec.drag_trace;
    if (!Array.isArray(trace)) return errs.concat(["drag_trace 不是数组"]);
    var lastTs = -Infinity, seen = {};
    trace.forEach(function (e, k) {
      if (!e || typeof e !== "object") { errs.push("drag_trace[" + k + "] 不是对象"); return; }
      if (!intIn(e.item, 0, 2)) errs.push("drag_trace[" + k + "].item 不合法");
      else if (!intIn(e.from, 0, pool[e.item]) || !intIn(e.to, 0, pool[e.item]))
        errs.push("drag_trace[" + k + "] 超出货池");
      if (e.from === e.to) errs.push("drag_trace[" + k + "] from=to 不该记");
      if (typeof e.ts !== "number" || !isFinite(e.ts)) errs.push("drag_trace[" + k + "].ts 不是数字");
      else if (e.ts < lastTs) errs.push("drag_trace[" + k + "].ts 倒退");
      if (typeof e.ts === "number") lastTs = e.ts;
      seen[e.item] = 1;
    });
    if (rec.n_drag_events !== trace.length) errs.push("n_drag_events 与轨迹长度不符");
    if (rec.n_items_touched !== Object.keys(seen).length) errs.push("n_items_touched 与轨迹不符");
    if (rec.gave_up !== nums.every(function (v) { return v === 0; })) errs.push("gave_up 与 nums 不符");
    if (!!rec.participant_id === !!rec.participant_id_missing) errs.push("participant_id/missing 标志不符");
    if (rec.gave_up_kind !== undefined) {
      var wantKind = rec.gave_up ? (rec.n_drag_events === 0 ? "untouched" : "after_drag") : null;
      if (rec.gave_up_kind !== wantKind) errs.push("gave_up_kind 不符");
    }
    if (!(rec.game_start_ts <= rec.submit_ts)) errs.push("时间戳顺序不对");
    if (rec.duration_ms !== rec.submit_ts - rec.game_start_ts) errs.push("duration_ms 不对");
    var tot = sum3(pool);
    if (tot > 0) {
      var share = sum3(of) / tot;
      if (Math.abs(Number(rec.opp_first_share) - share) > 1e-9) errs.push("opp_first_share 不对");
    } else if (rec.opp_first_share !== null) {
      errs.push("空池的 opp_first_share 必须是 null");
    }
    return errs;
  }

  return {
    ITEMS: ITEMS,
    sum3: sum3,
    oppFirstFields: oppFirstFields,
    pushTrace: pushTrace,
    derive: derive,
    canSubmit: canSubmit,
    gateState: gateState,
    observation: observation,
    makeRecord: makeRecord,
    validateRecord: validateRecord
  };
});
