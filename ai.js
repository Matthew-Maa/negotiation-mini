/* U4 规则 AI + 连续同价一次让利（纯前端移植）
 * 规则来自：结构化谈判 sim_e55.GuardCore("U4") + RA-115 RecoverCore。
 * 只移植已验收规则，不训练、不调 LLM。
 */
(function (root) {
  "use strict";

  function U(x, u) {
    return x[0] * u[0] + x[1] * u[1] + x[2] * u[2];
  }
  function halfOf(pool) {
    return pool.map(function (p) { return Math.ceil(p / 2); });
  }
  function priorPool(pool) {
    return pool.map(function (p) { return Math.floor(p / 2); });
  }
  function sum(a) { return a[0] + a[1] + a[2]; }

  var CAND = [];
  for (var a = 0; a <= 10; a++)
    for (var b = 0; b <= 10; b++)
      for (var c = 0; c <= 10; c++) CAND.push([a, b, c]);

  function bidGiven(pool, uMe, prior) {
    var thr = U(halfOf(pool), prior);
    var best = null, bestV = -Infinity;
    for (var x0 = 0; x0 <= pool[0]; x0++) {
      for (var x1 = 0; x1 <= pool[1]; x1++) {
        for (var x2 = 0; x2 <= pool[2]; x2++) {
          var x = [x0, x1, x2];
          var y = [pool[0] - x0, pool[1] - x1, pool[2] - x2];
          if (U(y, prior) < thr) continue;
          var v = U(x, uMe);
          if (v > bestV || (v === bestV && lexLess(x, best))) {
            best = x; bestV = v;
          }
        }
      }
    }
    if (!best) throw new Error("首报无解");
    return best;
  }

  function lexLess(a, b) {
    if (!b) return true;
    for (var i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] < b[i];
    }
    return false;
  }

  function filterRejected(cand, pool, x) {
    var half = halfOf(pool), thr = U(half, half);
    // 注意：阈值是 U(half, prior)，prior 是候选对手效用；逐候选算。
    return cand.filter(function (u) {
      var mine = [pool[0] - x[0], pool[1] - x[1], pool[2] - x[2]];
      return U(mine, u) < U(half, u);
    });
  }

  function medianPrior(cand) {
    var out = [0, 0, 0];
    for (var i = 0; i < 3; i++) {
      var vals = cand.map(function (u) { return u[i]; }).sort(function (a, b) { return a - b; });
      out[i] = vals[Math.floor((vals.length - 1) / 2)];
    }
    return out;
  }

  function PriorState() {
    this.p = null;
    this.nUpdate = 0;
  }
  PriorState.prototype.next = function (pool, cand) {
    var base = priorPool(pool);
    var cur = this.p ? this.p.slice() : base;
    if (cand.length) {
      var med = medianPrior(cand);
      this.p = [ (cur[0] + med[0]) / 2, (cur[1] + med[1]) / 2, (cur[2] + med[2]) / 2 ];
      this.nUpdate++;
      return { prior: this.p.slice(), updated: true };
    }
    return { prior: cur, updated: false };
  };

  function rankedBids(pool, uMe, prior) {
    var thr = U(halfOf(pool), prior);
    var out = [];
    for (var x0 = 0; x0 <= pool[0]; x0++)
      for (var x1 = 0; x1 <= pool[1]; x1++)
        for (var x2 = 0; x2 <= pool[2]; x2++) {
          var x = [x0, x1, x2];
          var y = [pool[0] - x0, pool[1] - x1, pool[2] - x2];
          if (U(y, prior) >= thr) out.push([U(x, uMe), x]);
        }
    out.sort(function (a, b) {
      if (b[0] !== a[0]) return b[0] - a[0];
      return lexLess(a[1], b[1]) ? -1 : 1;
    });
    return out.map(function (t) { return t[1]; });
  }

  function nextDistinct(pool, uMe, prior, cur) {
    var list = rankedBids(pool, uMe, prior);
    for (var i = 0; i < list.length; i++) {
      if (!(list[i][0] === cur[0] && list[i][1] === cur[1] && list[i][2] === cur[2]))
        return list[i];
    }
    return null;
  }

  function U4Agent(seed) {
    this.seed = seed;
    this.cand = CAND.map(function (u) { return u.slice(); });
    this.ps = new PriorState();
    this.myOffers = [];
    this.run = 0;
    this.nRecover = 0;
    this.log = [];
    this.nProp = 0;
  }

  U4Agent.prototype.onOppCounter = function (pool, pending) {
    this.cand = filterRejected(this.cand, pool, pending);
  };

  U4Agent.prototype.decide = function (pool, uMe, last, lastBy, prevRejected, oppCounter) {
    var self = this;
    // 守卫 A：够本就让
    if (last && lastBy === "opp") {
      var mine = [pool[0] - last[0], pool[1] - last[1], pool[2] - last[2]];
      if (U(mine, uMe) >= U(halfOf(pool), uMe)) {
        return { kind: "agree", share: null, prior: null };
      }
    }
    var prior = null, x = null;
    if (this.nProp === 0) {
      prior = priorPool(pool);
      x = bidGiven(pool, uMe, prior);
    } else if (prevRejected) {
      var pr = this.ps.next(pool, this.cand);
      prior = pr.prior;
      x = bidGiven(pool, uMe, prior);
    } else {
      prior = priorPool(pool);
      x = bidGiven(pool, uMe, prior);
    }
    x = x.slice();
    var prev = this.myOffers.length ? this.myOffers[this.myOffers.length - 1] : null;
    var run = (prev && same(prev, x)) ? this.run + 1 : 1;
    if (run >= 2 && this.nRecover < 1 && prior) {
      var nb = nextDistinct(pool, uMe, prior, x);
      if (nb) {
        this.log.push({ from: x.slice(), to: nb.slice(), run: run,
                        prior: prior.slice(), n_prop: this.nProp,
                        pool: pool.slice(), u_from: U(x, uMe), u_to: U(nb, uMe) });
        x = nb;
        this.nRecover++;
      }
    }
    this.run = (prev && same(prev, x)) ? run : 1;
    this.myOffers.push(x.slice());
    return { kind: "proposal", share: x, prior: prior };
  };

  U4Agent.prototype.noteProposal = function () { this.nProp++; };

  function same(a, b) {
    return a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  }

  root.NegAI = {
    U: U,
    halfOf: halfOf,
    priorPool: priorPool,
    CAND: CAND,
    bidGiven: bidGiven,
    rankedBids: rankedBids,
    nextDistinct: nextDistinct,
    filterRejected: filterRejected,
    medianPrior: medianPrior,
    U4Agent: U4Agent,
    same: same
  };
})(typeof window !== "undefined" ? window : globalThis);
