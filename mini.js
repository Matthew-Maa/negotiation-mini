"use strict";
/* 10 秒迷你版：一局只报一口价，记录逐件拖动轨迹。 */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var ITEMS = ["辣椒", "草莓", "樱桃"];
  var ICONS = [
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M40 7c9 1 16 8 16 17 0 13-10 25-23 30-8 3-15-3-12-11 3-8 9-13 13-20 3-5 3-10 6-16z" fill="#e05b4f"/><path d="M38 8c2-4 7-6 11-5-2 4-5 7-9 8z" fill="#62c692"/><path d="M18 51c4 5 11 6 16 3" fill="none" stroke="#a9332b" stroke-width="2" stroke-linecap="round" opacity=".55"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 57C15 46 8 34 12 23c3-8 12-10 20-4 8-6 17-4 20 4 4 11-3 23-20 34z" fill="#e05b4f"/><path d="M32 19c-6-7-14-8-19-4 5-1 10 1 13 6-2-6 0-11 6-14 5 3 7 8 5 14 3-5 8-7 13-6-5-4-13-3-18 4z" fill="#62c692"/><g fill="#f8dfa2"><circle cx="24" cy="29" r="1.6"/><circle cx="38" cy="28" r="1.6"/><circle cx="31" cy="37" r="1.6"/><circle cx="22" cy="41" r="1.6"/><circle cx="40" cy="41" r="1.6"/><circle cx="31" cy="48" r="1.6"/></g></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M22 12c2 8 6 14 12 18M42 12c-2 8-6 14-12 18" fill="none" stroke="#62c692" stroke-width="3" stroke-linecap="round"/><path d="M32 28c-2-7 2-12 8-13-1 7-3 11-8 13z" fill="#62c692"/><circle cx="22" cy="42" r="12" fill="#c94036"/><circle cx="42" cy="42" r="12" fill="#e05b4f"/><circle cx="18" cy="38" r="3" fill="#f08a80" opacity=".55"/><circle cx="38" cy="38" r="3" fill="#f08a80" opacity=".55"/></svg>'
  ];

  var game = null, ai = null;
  var pool = [0, 0, 0], myUtil = [0, 0, 0], aiUtil = [0, 0, 0], oppOffer = [0, 0, 0];
  var q = [0, 0, 0];
  var trace = [], touched = {}, dragFrom = {};
  var lastTraceTs = 0, gameStartTs = 0, submitted = false, currentRecord = null;
  var roundNo = 0, toastTimer = null;
  var staticMode = false, uploadWarned = false;

  function getParticipantId() {
    try {
      var key = "neg_mini_pid_v1";
      var v = localStorage.getItem(key);
      if (!v) {
        v = "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(key, v);
      }
      return v;
    } catch (e) { return null; }
  }
  var participantId = getParticipantId();

  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
  }

  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function shareText(s) {
    return ITEMS.map(function (n, i) { return n + " " + s[i]; }).join(" · ");
  }

  function icon(i) {
    return '<span class="ico">' + ICONS[i] + "</span>";
  }

  function newRound() {
    var seed = 0, g = null;
    for (var tries = 0; tries < 300; tries++) {
      seed = Math.floor(Math.random() * 1e9) + 1;
      g = new NegEngine.Game(seed);
      var total = g.pool[0] + g.pool[1] + g.pool[2];
      if (g.pool.every(function (n) { return n > 0; }) && total >= 6) break;
      g = null;
    }
    if (!g) {
      toast("开局失败，请刷新");
      return;
    }
    game = g;
    ai = new NegAI.U4Agent(seed);
    pool = game.pool.slice();
    myUtil = game.utils[1].slice();
    aiUtil = game.utils[0].slice();
    oppOffer = NegAI.bidGiven(pool, aiUtil, NegAI.priorPool(pool)).slice();
    /* 对手先报一口，再让出发言权；迷你版只走这一口。 */
    game.apply({ type: "proposal", share: oppOffer }, "ai", 0);
    game.apply({ type: "utterance", share: [0, 0, 0] }, "ai", 0);

    q = [0, 0, 0];
    trace = [];
    touched = {};
    dragFrom = {};
    lastTraceTs = 0;
    gameStartTs = Date.now();
    submitted = false;
    currentRecord = null;
    roundNo++;
    $("roundTag").textContent = "第 " + roundNo + " 局";
    $("play").hidden = false;
    $("result").hidden = true;
    buildSliders();
    renderHead();
    updatePreview();
    updateGate();
  }

  function renderHead() {
    $("poolLine").innerHTML = pool.map(function (n, i) {
      return '<div class="pool-chip">' + icon(i) +
        '<span class="nm">' + ITEMS[i] + "</span><b>" + n + "</b></div>";
    }).join("");
    var rest = pool.map(function (n, i) { return n - oppOffer[i]; });
    $("oppLine").innerHTML = "他要 <b>" + shareText(oppOffer) + "</b>，留给你 " +
      shareText(rest) + "（共 " + (oppOffer[0] + oppOffer[1] + oppOffer[2]) + "/" +
      (pool[0] + pool[1] + pool[2]) + "）";
  }

  function buildSliders() {
    var box = $("sliders");
    box.innerHTML = "";
    pool.forEach(function (max, i) {
      var row = document.createElement("div");
      row.className = "slider-row";
      row.dataset.item = String(i);
      row.innerHTML = icon(i) +
        '<span class="nm">' + ITEMS[i] + '<span class="pt">每件 ' + myUtil[i] + " 分</span></span>" +
        '<input class="mini-range" type="range" min="0" max="' + max + '" step="1" value="0" ' +
        'aria-label="' + ITEMS[i] + ' 你要多少">' +
        '<span class="val">0<span class="unit">/' + max + "</span></span>";
      var input = row.querySelector("input");
      input.addEventListener("pointerdown", function () { startDrag(i); });
      input.addEventListener("touchstart", function () { startDrag(i); }, { passive: true });
      input.addEventListener("keydown", function (e) {
        if (isAdjustKey(e.key)) startDrag(i);
      });
      input.addEventListener("input", function () {
        q[i] = Number(input.value) || 0;
        paintSlider(i);
        updatePreview();
      });
      input.addEventListener("change", function () { commitDrag(i); });
      input.addEventListener("pointerup", function () { commitDrag(i); });
      input.addEventListener("touchend", function () { commitDrag(i); });
      input.addEventListener("keyup", function (e) {
        if (isAdjustKey(e.key)) commitDrag(i);
      });
      input.addEventListener("blur", function () { commitDrag(i); });
      if (max === 0) {
        touched[i] = true;
        row.classList.add("touched");
      }
      box.appendChild(row);
    });
  }

  function isAdjustKey(key) {
    return /^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(key);
  }

  function startDrag(i) {
    if (submitted) return;
    if (dragFrom[i] === undefined) dragFrom[i] = q[i];
  }

  function commitDrag(i) {
    if (dragFrom[i] === undefined) return;
    var from = dragFrom[i], to = q[i];
    delete dragFrom[i];
    if (from === to) { updateGate(); return; }
    var ts = Date.now();
    trace = NegMiniCore.pushTrace(trace, i, from, to, ts, lastTraceTs);
    lastTraceTs = trace[trace.length - 1].ts;
    touched[i] = true;
    var row = document.querySelector('.slider-row[data-item="' + i + '"]');
    if (row) row.classList.add("touched");
    updateGate();
  }

  function paintSlider(i) {
    var row = document.querySelector('.slider-row[data-item="' + i + '"]');
    if (!row) return;
    var input = row.querySelector("input");
    var val = row.querySelector(".val");
    val.innerHTML = q[i] + '<span class="unit">/' + pool[i] + "</span>";
    var pct = pool[i] > 0 ? (q[i] / pool[i] * 100) : 0;
    input.style.setProperty("--fill", pct + "%");
  }

  function touchedCount() {
    return Object.keys(touched).filter(function (k) { return touched[k]; }).length;
  }

  function updateGate() {
    var st = NegMiniCore.gateState(touchedCount(), 3);
    $("submitBtn").disabled = submitted || !st.enabled;
    var hint = $("gateHint");
    hint.textContent = st.hint || "";
    hint.classList.toggle("blocked", !st.enabled);
  }

  function updatePreview() {
    var you = dot(q, myUtil);
    var max = dot(pool, myUtil);
    var el = $("preview");
    el.classList.toggle("warn", you === 0 && max > 0);
    el.innerHTML = you === 0 && max > 0
      ? "你拿 <b>0</b> 分（等于放弃这一局）"
      : "你拿 <b>" + you + "</b> 分（满分 " + max + "）";
    $("best").textContent = String(max);
  }

  function giveUp() {
    if (submitted) return;
    q = [0, 0, 0];
    touched = {};
    dragFrom = {};
    document.querySelectorAll(".slider-row").forEach(function (row) {
      row.classList.remove("touched");
      var input = row.querySelector("input");
      input.value = "0";
      var i = Number(row.dataset.item);
      paintSlider(i);
    });
    updatePreview();
    updateGate();
    toast("已全部归零；现在提交算放弃本局");
  }

  function buildActions(nums, aiAccept) {
    var acts = [];
    acts.push({
      t: 0, player: 0, seat: 0, kind: "ai", phase: "proposal",
      observation: NegMiniCore.observation(pool, aiUtil, null, null, [], 0),
      action: { type: "proposal", share: oppOffer.slice() },
      code: "PROPOSAL:" + oppOffer.join(","),
      text: "对手：报价 " + shareText(oppOffer)
    });
    var hist1 = game.history.slice(-8);
    acts.push({
      t: 1, player: 1, seat: 1, kind: "you", phase: "proposal",
      observation: NegMiniCore.observation(pool, myUtil, oppOffer, "ai", hist1, 1),
      action: { type: "proposal", share: nums.slice() },
      code: "PROPOSAL:" + nums.join(","),
      text: "你：报价 " + shareText(nums)
    });
    if (aiAccept) {
      acts.push({
        t: 2, player: 0, seat: 0, kind: "ai", phase: "proposal",
        observation: NegMiniCore.observation(pool, aiUtil, nums, "you", game.history.slice(-8), 2),
        action: { type: "agree" },
        code: "AGREE",
        text: "对手：接受"
      });
    }
    return acts;
  }

  function submit() {
    if (submitted || !game) return;
    if (!NegMiniCore.canSubmit(touchedCount(), 3)) {
      toast("请把每一项都拖一下");
      return;
    }
    var nums = q.slice();
    var submitTs = Math.max(Date.now(), lastTraceTs);

    /* 人类报价 + 静默发言，把回合交给对手 */
    game.apply({ type: "proposal", share: nums }, "you", 1);
    game.apply({ type: "utterance", share: [0, 0, 0] }, "you", 1);

    /* 迷你版只让对手决定“接受/不接受”，不再还价。 */
    var remain = pool.map(function (n, i) { return n - nums[i]; });
    var aiScore = dot(remain, aiUtil);
    var aiThreshold = dot(NegAI.halfOf(pool), aiUtil);
    var aiAccept = aiScore >= aiThreshold;
    if (aiAccept) game.apply({ type: "agree" }, "ai", 0);

    var res = game.result(1, 0, { n: 0, log: [] });
    if (!res.deal) res.terminal_reason = "mini_no_deal";
    res.mini_opp_decision = aiAccept ? "accept" : "reject";

    currentRecord = NegMiniCore.makeRecord({
      seed: game.seed,
      participant_id: participantId,
      pool: pool,
      utils: { you: myUtil, ai: aiUtil },
      opp_first_offer: oppOffer,
      nums: nums,
      drag_trace: trace,
      game_start_ts: gameStartTs,
      submit_ts: submitTs,
      actions: buildActions(nums, aiAccept),
      result: res,
      opp_accept: aiAccept,
      opp_tier: "U4"
    });

    try { NegProfile.addRecord(currentRecord); } catch (e) {}
    updateExportBadge();
    syncRecord(currentRecord);
    submitted = true;
    renderResult(res, nums, aiAccept);
  }

  function setStaticMode(on) {
    staticMode = !!on;
    if (!$("result").hidden) updateFoot();
  }

  function warnUploadOnce() {
    if (uploadWarned) return;
    uploadWarned = true;
    toast("本机模式：记录已保存，请用“导出全部记录”交给研究者");
  }

  function syncRecord(rec) {
    if (location.protocol === "file:") { setStaticMode(true); return; }
    try {
      fetch("/api/negotiation/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ record: rec }),
        credentials: "same-origin",
        keepalive: true
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j || !j.ok) { setStaticMode(true); warnUploadOnce(); }
      }).catch(function () { setStaticMode(true); warnUploadOnce(); });
    } catch (e) { setStaticMode(true); warnUploadOnce(); }
  }

  function miniRecords() {
    try {
      if (typeof NegProfile === "undefined" || !NegProfile.records) return [];
      return (NegProfile.records() || []).filter(function (r) {
        return r && r.game === "negotiation" && r.mode === "human_mini";
      });
    } catch (e) { return []; }
  }

  function updateExportBadge() {
    var n = miniRecords().length;
    var label = n > 0 ? "导出记录 (" + n + ")" : "导出记录";
    if ($("exportAllTop")) $("exportAllTop").textContent = label;
    if ($("exportAllBtn")) $("exportAllBtn").textContent = n > 0 ? "导出全部记录 (" + n + ")" : "导出全部记录";
  }

  function downloadText(text, name) {
    var blob = new Blob([text], { type: "application/jsonl;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function exportAllRecords() {
    var arr = miniRecords();
    if (!arr.length) { toast("还没有记录；先玩一局"); return; }
    var day = new Date().toISOString().slice(0, 10);
    downloadText(arr.map(function (r) { return JSON.stringify(r); }).join("\n") + "\n",
      "negotiation_mini_records_" + day + ".jsonl");
    toast("已导出 " + arr.length + " 局");
  }

  function renderResult(res, nums, aiAccept) {
    $("play").hidden = true;
    $("result").hidden = false;
    var deal = !!res.deal;
    $("resultEyebrow").textContent = deal ? (aiAccept ? "对手接受了" : "本局结束") : "对手没接受";
    $("resultTitle").textContent = deal ? "成交" : "没谈成";
    var you = Number(res.returns.you || 0);
    var opp = Number(res.returns.ai || 0);
    $("resultScores").innerHTML = deal
      ? '你拿 <span class="num">' + you + '</span> 分 · 对手拿 <span class="num">' + opp + "</span> 分"
      : '双方都是 <span class="num">0</span> 分';
    var dur = ((res && currentRecord) ? currentRecord.duration_ms : 0) / 1000;
    var dd = NegMiniCore.derive(trace);
    $("resultDetail").innerHTML =
      "<div>你报的是：<b>" + shareText(nums) + "</b></div>" +
      "<div>对手第一口：<b>" + shareText(oppOffer) + "</b></div>" +
      "<div>用时 " + dur.toFixed(1) + " 秒 · 拖动 " + dd.n_drag_events + " 次 · " +
      dd.n_items_touched + " 项动过</div>";
    updateFoot();
  }

  function updateFoot() {
    $("resultFoot").textContent = staticMode
      ? "记录已保存在本机。请点“导出全部记录”，把 JSONL 发给研究者。"
      : "记录已保存在本机；在 8105 服务里会同时写入开服电脑。";
  }

  function downloadRecord() {
    if (!currentRecord) return;
    downloadText(JSON.stringify(currentRecord) + "\n",
      "negotiation_mini_" + currentRecord.seed + ".jsonl");
  }

  $("submitBtn").onclick = submit;
  $("giveUpBtn").onclick = giveUp;
  $("againBtn").onclick = newRound;
  $("downloadBtn").onclick = downloadRecord;
  $("exportAllTop").onclick = exportAllRecords;
  $("exportAllBtn").onclick = exportAllRecords;

  updateExportBadge();
  newRound();
})();
