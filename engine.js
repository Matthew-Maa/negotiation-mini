/* GTBench 3 议题谈判规则（纯前端移植，静态站/zip 用）
 * 规则来源：OpenSpiel open_spiel/games/negotiation/negotiation.cc
 * 只移植玩法，不包含 open_spiel 代码依赖。
 */
(function (root) {
  "use strict";

  var ITEMS = ["辣椒", "草莓", "樱桃"];
  var MAX_Q = 5, MAX_V = 10, UTTER_DIM = 3, UTTER_SYMBOLS = 5;

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(rng, lo, hi) {
    return lo + Math.floor(rng() * (hi - lo + 1));
  }

  function poisson(lambda, rng) {
    var L = Math.exp(-lambda), k = 0, p = 1;
    do { k++; p *= rng(); } while (p > L);
    return k - 1;
  }

  function sample(seed) {
    var rng = mulberry32(seed);
    var maxSteps;
    do { maxSteps = poisson(7, rng); } while (maxSteps < 4 || maxSteps > 10);
    var pool = [0, 0, 0];
    for (var i = 0; i < 3; i++) pool[i] = randInt(rng, 0, MAX_Q);
    var utils = [];
    for (var p = 0; p < 2; p++) {
      var u;
      do {
        u = [randInt(rng, 0, MAX_V), randInt(rng, 0, MAX_V), randInt(rng, 0, MAX_V)];
      } while (u[0] + u[1] + u[2] === 0);
      utils.push(u);
    }
    return { pool: pool, utils: utils, maxSteps: maxSteps };
  }

  function sameShare(a, b) {
    return a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  }

  function shareText(s) {
    if (!s) return "—";
    return ITEMS[0] + " " + s[0] + " · " + ITEMS[1] + " " + s[1] + " · " + ITEMS[2] + " " + s[2];
  }

  function Game(seed) {
    var s = sample(seed);
    this.seed = seed >>> 0;
    this.pool = s.pool;
    this.utils = s.utils;
    this.maxSteps = s.maxSteps;
    this.proposals = [];
    this.utterances = [];
    this.history = [];
    this.curPlayer = 0;
    this.turn = "proposal";
    this.agreement = false;
    this.steps = 0;
    this.actions = [];
  }

  Game.prototype.isTerminal = function () {
    return (this.agreement || this.proposals.length >= this.maxSteps) &&
      this.utterances.length === this.proposals.length;
  };

  Game.prototype.canAgree = function () {
    return this.proposals.length > 0 && !this.isTerminal();
  };

  Game.prototype.shareOptions = function () {
    var out = [];
    for (var a = 0; a <= this.pool[0]; a++)
      for (var b = 0; b <= this.pool[1]; b++)
        for (var c = 0; c <= this.pool[2]; c++) out.push([a, b, c]);
    return out;
  };

  Game.prototype.apply = function (action, source, player) {
    if (this.isTerminal()) throw new Error("本局已结束");
    var me = this.curPlayer;
    if (player !== undefined && player !== me) throw new Error("不是你的回合");
    var typ = action && action.type;
    if (typ === "proposal") {
      if (this.turn !== "proposal") throw new Error("现在不是报价阶段");
      var s = action.share;
      if (!s || s.length !== 3) throw new Error("报价必须是 3 个整数");
      for (var i = 0; i < 3; i++) {
        if (!Number.isInteger(s[i]) || s[i] < 0 || s[i] > this.pool[i])
          throw new Error("报价超出货池");
      }
      this.proposals.push([s[0], s[1], s[2]]);
      this.history.push({ player: source, type: "proposal", share: [s[0], s[1], s[2]] });
      this.turn = "utterance";
    } else if (typ === "utterance") {
      if (this.turn !== "utterance") throw new Error("现在不是发言阶段");
      var u = action.share || [0, 0, 0];
      if (!u || u.length !== 3 || u.some(function (x) { return !Number.isInteger(x) || x < 0 || x > 4; }))
        throw new Error("发言份额必须是 0~4 的三个整数");
      this.utterances.push([u[0], u[1], u[2]]);
      this.history.push({ player: source, type: "utterance", share: [u[0], u[1], u[2]] });
      this.turn = "proposal";
      this.curPlayer = 1 - this.curPlayer;
    } else if (typ === "agree") {
      if (this.turn !== "proposal") throw new Error("发言阶段不能接受报价");
      if (!this.proposals.length) throw new Error("现在没有可接受的报价");
      this.agreement = true;
      this.history.push({ player: source, type: "agree", share: null });
      if (!this.isTerminal()) this.turn = "utterance";
    } else {
      throw new Error("未知动作");
    }
    this.steps++;
    return this.isTerminal();
  };

  Game.prototype.returns = function () {
    if (!this.isTerminal() || !this.agreement) return [0, 0];
    var proposer = this.proposals.length % 2 === 1 ? 0 : 1;
    var other = 1 - proposer;
    var final = this.proposals[this.proposals.length - 1];
    var ret = [0, 0];
    for (var j = 0; j < 3; j++) {
      ret[proposer] += this.utils[proposer][j] * final[j];
      ret[other] += this.utils[other][j] * (this.pool[j] - final[j]);
    }
    return ret;
  };

  Game.prototype.lastProposal = function () {
    return this.proposals.length ? this.proposals[this.proposals.length - 1] : null;
  };

  Game.prototype.lastUtterance = function () {
    return this.utterances.length ? this.utterances[this.utterances.length - 1] : null;
  };

  Game.prototype.lastProposalBy = function () {
    for (var i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].type === "proposal") return this.history[i].player;
    }
    return null;
  };

  Game.prototype.result = function (seat, aiSeat, recover) {
    var ret = this.returns();
    var proposed = null, by = null;
    for (var i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].type === "proposal") {
        proposed = this.history[i].share.slice();
        by = this.history[i].player;
        break;
      }
    }
    var youShare = null, aiShare = null;
    if (proposed) {
      if (by === "you") {
        youShare = proposed.slice();
        aiShare = this.pool.map(function (p, k) { return p - proposed[k]; });
      } else {
        aiShare = proposed.slice();
        youShare = this.pool.map(function (p, k) { return p - proposed[k]; });
      }
    }
    return {
      deal: !!this.agreement,
      terminal_reason: this.agreement ? "agreement" :
        (this.proposals.length >= this.maxSteps ? "max_steps" : "stopped"),
      returns: {
        you: ret[seat],
        ai: ret[aiSeat]
      },
      welfare: ret[0] + ret[1],
      share: youShare,
      ai_share: aiShare,
      share_by: by,
      proposed_share: proposed,
      pool: this.pool.slice(),
      util: {
        you: this.utils[seat].slice(),
        ai: this.utils[aiSeat].slice()
      },
      steps: this.steps,
      n_props: this.proposals.length,
      recover: recover || { n: 0, log: [] },
      aborted: false
    };
  };

  Game.prototype.snapshot = function (seat, aiSeat, nAiProp, recover) {
    if (this.isTerminal()) {
      return {
        over: true,
        seat: seat,
        ai_seat: aiSeat,
        history: this.history.slice(),
        result: this.result(seat, aiSeat, recover),
        max_steps: this.maxSteps,
        steps: this.steps,
        stage: null
      };
    }
    var pool = this.pool, u = this.utils[seat];
    var last = this.lastProposal();
    var lastBy = this.lastProposalBy();
    return {
      over: false,
      seat: seat,
      ai_seat: aiSeat,
      current: this.curPlayer,
      your_turn: this.curPlayer === seat,
      stage: this.turn,
      pool: pool.slice(),
      my_util: u.slice(),
      history: this.history.slice(),
      last_proposal: last ? last.slice() : null,
      last_by: lastBy,
      can_accept: this.canAgree() && this.turn === "proposal" && this.curPlayer === seat,
      max_share: this.turn === "proposal" ? pool.slice() : [4, 4, 4],
      n_props: nAiProp || 0,
      max_steps: this.maxSteps,
      steps: this.steps
    };
  };

  root.NegEngine = {
    ITEMS: ITEMS,
    MAX_Q: MAX_Q,
    MAX_V: MAX_V,
    Game: Game,
    sample: sample,
    shareText: shareText,
    sameShare: sameShare,
    mulberry32: mulberry32
  };
})(typeof window !== "undefined" ? window : globalThis);
