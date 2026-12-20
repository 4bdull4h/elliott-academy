/*
 * لوحة الشارت — شارت شموع شبيه بـ TradingView مع أداة ترقيم موجات إليوت على ثلاث درجات
 * تعتمد على lightweight-charts (TradingView, Apache-2.0) و EW (engine.js)
 */
(function () {
  'use strict';
  var LC = window.LightweightCharts;

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  function ChartBoard(container, opts) {
    this.opts = opts || {};
    this.readOnly = !!this.opts.readOnly;
    this.container = container;
    this.labels = [];
    this.history = [];
    this.keyLabels = null;     // للمراجعة: الإجابة الصحيحة
    this.marks = null;         // للمراجعة: صحة كل علامة للطالب
    this.showKey = true; this.showMine = true; this.showLines = true;
    this.degree = 1; this.seqKey = 'motive'; this.seqPos = 0; this.single = '1'; this.mode = 'place';
    this.hover = null;
    this._build();
  }

  ChartBoard.prototype._build = function () {
    var self = this;
    this.root = h('div', { class: 'cb' });
    this.toolbar = h('div', { class: 'cb-toolbar' });
    this.wrap = h('div', { class: 'cb-chartwrap', dir: 'ltr' });
    this.chartEl = h('div', { class: 'cb-chart' });
    this.canvas = h('canvas', { class: 'cb-overlay' });
    this.status = h('div', { class: 'cb-status' });
    this.wrap.appendChild(this.chartEl);
    this.wrap.appendChild(this.canvas);
    this.root.appendChild(this.toolbar);
    this.root.appendChild(this.wrap);
    this.root.appendChild(this.status);
    this.container.innerHTML = '';
    this.container.appendChild(this.root);

    this.chart = LC.createChart(this.chartEl, {
      autoSize: true,
      layout: { background: { type: 'solid', color: '#131722' }, textColor: '#b2b5be', fontFamily: 'Inter, system-ui, sans-serif' },
      grid: { vertLines: { color: '#1c2030' }, horzLines: { color: '#1c2030' } },
      crosshair: { mode: LC.CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#2a2e39', scaleMargins: { top: 0.12, bottom: 0.1 } },
      timeScale: { borderColor: '#2a2e39', timeVisible: true, secondsVisible: false, rightOffset: 8 },
      localization: { locale: 'en-US' }
    });
    this.series = this.chart.addCandlestickSeries({
      upColor: '#26a69a', downColor: '#ef5350', borderVisible: false, wickUpColor: '#26a69a', wickDownColor: '#ef5350',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 }
    });
    // نقرات مباشرة (subscribeClick في المكتبة يدمج النقرات السريعة كنقرة مزدوجة)
    var down = null;
    this.wrap.addEventListener('pointerdown', function (ev) { if (ev.button === 0) down = { x: ev.clientX, y: ev.clientY, t: Date.now() }; });
    this.wrap.addEventListener('pointerup', function (ev) {
      if (!down || ev.button !== 0) return;
      var moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
      var dt = Date.now() - down.t; down = null;
      if (moved > 6 || dt > 700) return;
      var r = self.chartEl.getBoundingClientRect();
      var x = ev.clientX - r.left, y = ev.clientY - r.top;
      var plotW = r.width - (self.chart.priceScale('right').width() || 0);
      var plotH = r.height - (self.chart.timeScale().height() || 0);
      if (x < 0 || y < 0 || x > plotW || y > plotH) return;
      self._onClick({ point: { x: x, y: y } });
    });
    this.chart.subscribeCrosshairMove(function (p) { self._onHover(p); });
    this.wrap.addEventListener('contextmenu', function (ev) {
      if (self.readOnly) return;
      ev.preventDefault();
      var r = self.wrap.getBoundingClientRect();
      self._eraseAt(ev.clientX - r.left, ev.clientY - r.top);
    });
    this._keyHandler = function (ev) { self._onKey(ev); };
    document.addEventListener('keydown', this._keyHandler);
    var loop = function () {
      if (!self._dead) { self._draw(); self._raf = requestAnimationFrame(loop); }
    };
    this._raf = requestAnimationFrame(loop);
  };

  ChartBoard.prototype.destroy = function () {
    this._dead = true;
    cancelAnimationFrame(this._raf);
    document.removeEventListener('keydown', this._keyHandler);
    try { this.chart.remove(); } catch (e) {}
    this.container.innerHTML = '';
  };

  /* -------------------------------------------------------------- البيانات */
  ChartBoard.prototype.load = function (chart, cfg) {
    cfg = cfg || {};
    this.data = chart;
    this.tfs = cfg.timeframes || chart.timeframes;
    this.degrees = cfg.degrees || [1, 2, 3];
    this.degree = this.degrees[0];
    this.labels = (cfg.labels || []).slice();
    this.history = [];
    this.seqPos = 0;
    this._buildToolbar();
    this.setTf(cfg.defaultTf || chart.defaultTf || this.tfs[0], true);
    this.chart.timeScale().fitContent();
    this._emit();
  };

  ChartBoard.prototype.setTf = function (tf, first) {
    var ts = this.chart.timeScale();
    var vr = first ? null : ts.getVisibleRange();
    this.tf = tf;
    this.bars = EW.aggregate(this.data, tf);
    this.factor = EW.tfFactor(this.data, tf);
    this.series.setData(this.bars.map(function (b) { return { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close }; }));
    if (vr) { try { ts.setVisibleRange(vr); } catch (e) {} }
    var btns = this.toolbar.querySelectorAll('[data-tf]');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', btns[i].getAttribute('data-tf') === tf);
  };

  ChartBoard.prototype.setReview = function (keyLabels, marks) {
    this.keyLabels = keyLabels || null;
    this.marks = marks || null;
  };

  ChartBoard.prototype.getLabels = function () { return this.labels.map(function (x) { return { d: x.d, l: x.l, b: x.b, s: x.s }; }); };

  ChartBoard.prototype._emit = function () {
    if (this.opts.onChange) this.opts.onChange(this.getLabels());
    this._updateStatus();
  };

  /* ---------------------------------------------------------- شريط الأدوات */
  ChartBoard.prototype._buildToolbar = function () {
    var self = this, tb = this.toolbar;
    tb.innerHTML = '';
    var g1 = h('div', { class: 'cb-group' }, [h('span', { class: 'cb-cap', text: 'الفريم' })]);
    this.tfs.forEach(function (tf) {
      g1.appendChild(h('button', { class: 'cb-btn', 'data-tf': tf, title: EW.TF_AR[tf], onclick: function () { self.setTf(tf); } }, [tf]));
    });
    tb.appendChild(g1);

    if (this.readOnly) {
      var gv = h('div', { class: 'cb-group' });
      var mk = function (txt, prop) {
        var b = h('button', { class: 'cb-btn on', onclick: function () { self[prop] = !self[prop]; b.classList.toggle('on', self[prop]); } }, [txt]);
        gv.appendChild(b);
      };
      if (this.opts.showKeyToggle !== false) mk('الإجابة الصحيحة', 'showKey');
      mk('ترقيم الطالب', 'showMine');
      mk('خطوط الموجات', 'showLines');
      tb.appendChild(gv);
      this._legend(tb);
      return;
    }

    var g2 = h('div', { class: 'cb-group' }, [h('span', { class: 'cb-cap', text: 'الدرجة' })]);
    [1, 2, 3].forEach(function (d) {
      var info = EW.DEGREES[d];
      var b = h('button', { class: 'cb-btn deg', 'data-deg': d, title: info.ar + ' (' + d + ')', style: '--dc:' + info.color, onclick: function () { self._setDegree(d); } },
        [h('b', { text: EW.displayLabel('1', d) }), ' ' + info.ar.replace('الدرجة ', '')]);
      if (self.degrees.indexOf(d) < 0) { b.classList.add('muted'); b.title += ' — غير مطلوبة في هذا الاختبار'; }
      g2.appendChild(b);
    });
    tb.appendChild(g2);

    var g3 = h('div', { class: 'cb-group' }, [h('span', { class: 'cb-cap', text: 'الأداة' })]);
    var keys = { motive: 'M', abc: 'C', triangle: 'T', wxy: 'W', wxyxz: 'Z' };
    Object.keys(EW.SEQUENCES).forEach(function (k) {
      g3.appendChild(h('button', { class: 'cb-btn tool', 'data-tool': k, title: EW.SEQUENCES[k].ar + ' (' + keys[k] + ')', onclick: function () { self._setTool(k); } }, [EW.SEQUENCES[k].seq.join('')]));
    });
    var sel = h('select', { class: 'cb-select', title: 'علامة مفردة', onchange: function () { self.single = sel.value; self._setTool('single'); } });
    EW.ALL_LABELS.forEach(function (l) { sel.appendChild(h('option', { value: l, text: l })); });
    this.singleSel = sel;
    g3.appendChild(h('button', { class: 'cb-btn tool', 'data-tool': 'single', title: 'علامة مفردة متكررة', onclick: function () { self.single = sel.value; self._setTool('single'); } }, ['مفردة']));
    g3.appendChild(sel);
    g3.appendChild(h('button', { class: 'cb-btn tool', 'data-tool': 'erase', title: 'ممحاة (E) — أو زر الفأرة الأيمن على العلامة', onclick: function () { self._setTool('erase'); } }, ['✕ ممحاة']));
    tb.appendChild(g3);

    var g4 = h('div', { class: 'cb-group' });
    g4.appendChild(h('button', { class: 'cb-btn', title: 'تراجع (Ctrl+Z)', onclick: function () { self.undo(); } }, ['↶ تراجع']));
    g4.appendChild(h('button', { class: 'cb-btn', title: 'إعادة بدء التسلسل', onclick: function () { self.seqPos = 0; self._updateStatus(); } }, ['⟲ التسلسل']));
    g4.appendChild(h('button', { class: 'cb-btn danger', title: 'مسح كل الترقيم', onclick: function () {
      if (!self.labels.length) return;
      var doIt = function (ok) { if (ok) { self._push(); self.labels = []; self._emit(); } };
      if (window.UI && UI.confirm) UI.confirm('مسح الكل', 'مسح كل الترقيم على هذا الشارت؟', 'مسح', true).then(doIt); else doIt(true);
    } }, ['مسح الكل']));
    var lb = h('button', { class: 'cb-btn on', title: 'إظهار/إخفاء خطوط الموجات', onclick: function () { self.showLines = !self.showLines; lb.classList.toggle('on', self.showLines); } }, ['خطوط']);
    g4.appendChild(lb);
    tb.appendChild(g4);
    this._setDegree(this.degree);
    this._setTool(this.seqKey);
  };

  ChartBoard.prototype._legend = function (tb) {
    var lg = h('div', { class: 'cb-group cb-legend' });
    lg.appendChild(h('span', { class: 'lg ok', text: '● صحيح' }));
    lg.appendChild(h('span', { class: 'lg bad', text: '● خطأ' }));
    lg.appendChild(h('span', { class: 'lg key', text: '◌ الإجابة الصحيحة' }));
    tb.appendChild(lg);
  };

  ChartBoard.prototype._setDegree = function (d) {
    this.degree = d;
    var bs = this.toolbar.querySelectorAll('[data-deg]');
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('on', +bs[i].getAttribute('data-deg') === d);
    this._updateStatus();
  };
  ChartBoard.prototype._setTool = function (k) {
    if (k === 'erase') this.mode = 'erase';
    else { this.mode = 'place'; if (k !== this.seqKey) this.seqPos = 0; this.seqKey = k; }
    var bs = this.toolbar.querySelectorAll('[data-tool]');
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('on', bs[i].getAttribute('data-tool') === (this.mode === 'erase' ? 'erase' : this.seqKey));
    this.wrap.classList.toggle('erasing', this.mode === 'erase');
    this._updateStatus();
  };
  ChartBoard.prototype._nextLabel = function () {
    if (this.seqKey === 'single') return this.single;
    var seq = EW.SEQUENCES[this.seqKey].seq;
    return seq[this.seqPos % seq.length];
  };
  ChartBoard.prototype._updateStatus = function () {
    if (!this.status) return;
    var cnt = { 1: 0, 2: 0, 3: 0 };
    this.labels.forEach(function (x) { cnt[x.d]++; });
    var parts = [];
    if (!this.readOnly) {
      parts.push(this.mode === 'erase' ? '<b class="er">وضع الممحاة</b> — اضغط على العلامة لحذفها'
        : 'العلامة التالية: <b style="color:' + EW.DEGREES[this.degree].color + '">' + EW.displayLabel(this._nextLabel(), this.degree) + '</b> — اضغط أعلى الشمعة للقمة أو أسفلها للقاع');
    }
    parts.push('العلامات: ' + [1, 2, 3].map(function (d) { return '<span style="color:' + EW.DEGREES[d].color + '">' + EW.displayLabel('1', d) + ' ' + cnt[d] + '</span>'; }).join(' · '));
    if (!this.readOnly) parts.push('<span class="kbd">1/2/3</span> الدرجة · <span class="kbd">M C T W Z</span> الأدوات · <span class="kbd">E</span> ممحاة · <span class="kbd">Ctrl+Z</span>');
    this.status.innerHTML = parts.join('<span class="sep">|</span>');
  };

  /* --------------------------------------------------------------- التفاعل */
  ChartBoard.prototype._pick = function (point) {
    if (!point || !this.bars) return null;
    var lg = this.chart.timeScale().coordinateToLogical(point.x);
    if (lg == null) return null;
    var i = Math.round(lg);
    if (i < 0 || i >= this.bars.length) return null;
    var bar = this.bars[i];
    var price = this.series.coordinateToPrice(point.y);
    if (price == null) return null;
    var side = price >= (bar.high + bar.low) / 2 ? 'H' : 'L';
    return { i: i, bar: bar, side: side, b: side === 'H' ? bar.hiIdx : bar.loIdx };
  };
  ChartBoard.prototype._push = function () {
    this.history.push({ labels: this.labels.slice(), pos: this.seqPos });
    if (this.history.length > 200) this.history.shift();
  };
  ChartBoard.prototype.undo = function () {
    var s = this.history.pop();
    if (s) { this.labels = s.labels; this.seqPos = s.pos; this._emit(); }
  };
  ChartBoard.prototype._onClick = function (p) {
    if (this.readOnly || !p || !p.point) return;
    if (this.mode === 'erase') { this._eraseAt(p.point.x, p.point.y); return; }
    var pk = this._pick(p.point);
    if (!pk) return;
    var label = this._nextLabel(), d = this.degree;
    this._push();
    // إزالة علامة بنفس الدرجة على نفس الشمعة (استبدال)
    this.labels = this.labels.filter(function (x) { return !(x.d === d && x.b === pk.b && x.s === pk.side); });
    this.labels.push({ d: d, l: label, b: pk.b, s: pk.side });
    if (this.seqKey !== 'single') this.seqPos = (this.seqPos + 1) % EW.SEQUENCES[this.seqKey].seq.length;
    this._emit();
  };
  ChartBoard.prototype._onHover = function (p) {
    this.hover = (!this.readOnly && p && p.point && this.mode === 'place') ? this._pick(p.point) : null;
    this._hoverPt = p && p.point ? p.point : null;
  };
  ChartBoard.prototype._eraseAt = function (x, y) {
    var best = -1, bd = 18;
    (this._drawn || []).forEach(function (d) {
      if (d.mine == null) return;
      var dist = Math.hypot(d.x - x, d.y - y);
      if (dist < bd) { bd = dist; best = d.mine; }
    });
    if (best >= 0) { this._push(); this.labels.splice(best, 1); this._emit(); }
  };
  ChartBoard.prototype._onKey = function (ev) {
    if (this.readOnly || this._dead) return;
    var t = ev.target && ev.target.tagName;
    if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
    if (!this.root.offsetParent) return;
    if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'z' || ev.key === 'Z')) { ev.preventDefault(); this.undo(); return; }
    var k = ev.key.toLowerCase();
    if (k === '1' || k === '2' || k === '3') this._setDegree(+k);
    else if (k === 'm') this._setTool('motive');
    else if (k === 'c') this._setTool('abc');
    else if (k === 't') this._setTool('triangle');
    else if (k === 'w') this._setTool('wxy');
    else if (k === 'z') this._setTool('wxyxz');
    else if (k === 'e') this._setTool(this.mode === 'erase' ? this.seqKey : 'erase');
    else if (k === 'escape') { this.seqPos = 0; this._updateStatus(); }
  };

  /* ---------------------------------------------------------------- الرسم */
  ChartBoard.prototype._barOf = function (b) {
    var i = Math.floor(b / this.factor);
    return Math.min(this.bars.length - 1, Math.max(0, i));
  };
  ChartBoard.prototype._draw = function () {
    if (!this.bars) return;
    var cv = this.canvas, dpr = window.devicePixelRatio || 1;
    var w = this.wrap.clientWidth, hgt = this.wrap.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hgt * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr);
      cv.style.width = w + 'px'; cv.style.height = hgt + 'px';
    }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    var plotW = w - (this.chart.priceScale('right').width() || 60);
    var ts = this.chart.timeScale(), series = this.series, self = this;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, plotW, hgt - 26); ctx.clip();

    var items = [];
    var add = function (x, layer, idx) {
      var bi = self._barOf(x.b), bar = self.bars[bi];
      var X = ts.logicalToCoordinate(bi);
      var price = x.s === 'H' ? bar.high : bar.low;
      var Y = series.priceToCoordinate(price);
      if (X == null || Y == null) return;
      items.push({ x: x, X: X, Y: Y, bi: bi, layer: layer, idx: idx });
    };
    if (this.readOnly && this.keyLabels && this.showKey) this.keyLabels.forEach(function (x, i) { add(x, 'key', i); });
    if (this.showMine) this.labels.forEach(function (x, i) { add(x, 'mine', i); });

    // خطوط الموجات لكل درجة
    if (this.showLines) {
      ['key', 'mine'].forEach(function (layer) {
        [3, 2, 1].forEach(function (d) {
          var pts = items.filter(function (it) { return it.layer === layer && it.x.d === d; }).sort(function (a, b) { return a.x.b - b.x.b; });
          if (pts.length < 2) return;
          ctx.beginPath();
          pts.forEach(function (it, k) { if (k) ctx.lineTo(it.X, it.Y); else ctx.moveTo(it.X, it.Y); });
          ctx.strokeStyle = EW.DEGREES[d].color;
          ctx.globalAlpha = layer === 'key' ? 0.35 : 0.6;
          ctx.lineWidth = d === 1 ? 2 : d === 2 ? 1.5 : 1;
          ctx.setLineDash(layer === 'key' ? [5, 4] : []);
          ctx.stroke();
        });
      });
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }

    // تكديس العلامات على نفس الشمعة
    var stacks = {};
    items.sort(function (a, b) { return b.x.d - a.x.d || (a.layer === 'key' ? -1 : 1); });
    this._drawn = [];
    items.forEach(function (it) {
      var k = it.bi + it.x.s;
      var n = stacks[k] = (stacks[k] || 0) + 1;
      var size = it.x.d === 1 ? 15 : it.x.d === 2 ? 13 : 12;
      var off = 10 + (n - 1) * 16 + size / 2;
      var y = it.x.s === 'H' ? it.Y - off : it.Y + off;
      var txt = EW.displayLabel(it.x.l, it.x.d);
      ctx.font = (it.x.d === 1 ? '700 ' : '600 ') + size + 'px Inter, "Segoe UI Symbol", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var color = EW.DEGREES[it.x.d].color;
      if (it.layer === 'mine' && self.marks) {
        var m = self.marks[it.idx];
        color = m && m.ok ? '#22c55e' : '#ef4444';
      }
      if (it.layer === 'key') {
        var tw = ctx.measureText(txt).width + 8;
        ctx.strokeStyle = color; ctx.globalAlpha = 0.75; ctx.lineWidth = 1; ctx.setLineDash([3, 2]);
        roundRect(ctx, it.X - tw / 2, y - size / 2 - 3, tw, size + 6, 5); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color; ctx.globalAlpha = 0.75; ctx.fillText(txt, it.X, y);
        ctx.globalAlpha = 1;
      } else {
        ctx.lineWidth = 3; ctx.strokeStyle = '#131722'; ctx.strokeText(txt, it.X, y);
        ctx.fillStyle = color; ctx.fillText(txt, it.X, y);
        if (self.marks) {
          var mm = self.marks[it.idx];
          ctx.font = '700 10px system-ui'; ctx.fillStyle = mm && mm.ok ? '#22c55e' : '#ef4444';
          ctx.fillText(mm && mm.ok ? '✓' : '✗', it.X + ctx.measureText(txt).width / 2 + 10, y - 6);
        }
        self._drawn.push({ x: it.X, y: y, mine: it.idx });
      }
      // نقطة على القمة/القاع
      ctx.beginPath(); ctx.arc(it.X, it.Y, it.x.d === 1 ? 3 : 2, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.globalAlpha = it.layer === 'key' ? 0.5 : 0.9; ctx.fill(); ctx.globalAlpha = 1;
    });

    // معاينة العلامة التالية
    if (this.hover && !this.readOnly) {
      var hv = this.hover, X2 = ts.logicalToCoordinate(hv.i);
      var Y2 = series.priceToCoordinate(hv.side === 'H' ? hv.bar.high : hv.bar.low);
      if (X2 != null && Y2 != null) {
        var d2 = this.degree, size2 = d2 === 1 ? 15 : d2 === 2 ? 13 : 12;
        var n2 = (stacks[hv.i + hv.side] || 0) + 1;
        var yy = hv.side === 'H' ? Y2 - (10 + (n2 - 1) * 16 + size2 / 2) : Y2 + (10 + (n2 - 1) * 16 + size2 / 2);
        ctx.globalAlpha = 0.45;
        ctx.font = '700 ' + size2 + 'px Inter, system-ui, sans-serif';
        ctx.fillStyle = EW.DEGREES[d2].color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(EW.displayLabel(this._nextLabel(), d2), X2, yy);
        ctx.beginPath(); ctx.arc(X2, Y2, 3, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  };
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  window.ChartBoard = ChartBoard;
  window.h = window.h || h;
})();
