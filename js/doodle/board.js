'use strict';

/* ---------- 涂鸦板绘画引擎：模块级状态（ops），跨页面/切语言保留 ---------- */
const DoodleBoard = {
  PAPER: '#FAF3E0',
  PALETTE: ['#E63946', '#F77F00', '#FFC300', '#4CAF50', '#2196F3', '#9C27B0', '#795548', '#FF80AB'],
  SIZES: [4, 10, 18],
  STAMPS: ['🐱', '🚗', '⭐', '🎈', '🌸', '⚽', '🍩', '🦋'],
  ops: [],
  tool: 'pen',          // 'pen' | 'eraser' | 'rainbow' | 'stamp'
  color: '#E63946',
  size: 10,
  stamp: '🐱',          // 当前选中的印章（默认第一个）

  _canvas: null,
  _ctx: null,
  _drawing: false,
  _pid: null,           // 当前笔画的 pointerId：副指针抬起不得终止主笔画
  _cur: null,
  _hDown: null, _hMove: null, _hUp: null, _hResize: null,

  attach(canvas) {
    this._canvas = canvas;
    this._ctx = canvas.getContext('2d');
    this._hDown = e => this._down(e);
    this._hMove = e => this._move(e);
    this._hUp = e => this._up(e);
    this._hResize = () => {
      if (this._canvas && this._canvas.isConnected) {
        this._resize();
        this.replay();
      }
    };
    canvas.addEventListener('pointerdown', this._hDown);
    canvas.addEventListener('pointermove', this._hMove);
    window.addEventListener('pointerup', this._hUp);
    window.addEventListener('pointercancel', this._hUp);
    window.addEventListener('resize', this._hResize);
    this._resize();
    this.replay();
  },

  /* 解绑事件，保留 ops（页面重建/切语言后重进时恢复画作） */
  detach() {
    const c = this._canvas;
    if (c && this._hDown) {
      c.removeEventListener('pointerdown', this._hDown);
      c.removeEventListener('pointermove', this._hMove);
    }
    if (this._hUp) {
      window.removeEventListener('pointerup', this._hUp);
      window.removeEventListener('pointercancel', this._hUp);
      window.removeEventListener('resize', this._hResize);
    }
    this._canvas = null;
    this._ctx = null;
    this._drawing = false;
    this._pid = null;
    this._cur = null;
  },

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    this._canvas.width = Math.max(1, Math.round(this._canvas.clientWidth * dpr));
    this._canvas.height = Math.max(1, Math.round(this._canvas.clientHeight * dpr));
    this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  _pos(e) {
    const rect = this._canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  },

  _down(e) {
    if (!e.isPrimary) return;
    e.preventDefault();
    if (this.tool === 'stamp') {
      // 印章：点按即盖，不进拖拽
      const [x, y] = this._pos(e);
      this.addStamp(this.stamp || this.STAMPS[0], x, y);
      return;
    }
    if (this.tool !== 'pen' && this.tool !== 'eraser' && this.tool !== 'rainbow') return;
    try { this._canvas.setPointerCapture(e.pointerId); } catch { /* 合成事件/边界指针会抛 */ }
    const [x, y] = this._pos(e);
    this._cur = this.tool === 'rainbow'
      ? { tool: 'rainbow', hue0: Math.floor(Math.random() * 360), size: this.size, points: [[x, y]] }
      : { tool: this.tool, color: this.color, size: this.size, points: [[x, y]] };
    this._drawDot(this._cur);   // 点按即点，立即反馈
    this._drawing = true;
    this._pid = e.pointerId;
  },

  _move(e) {
    if (!this._drawing || !this._cur || !e.isPrimary) return;
    const [x, y] = this._pos(e);
    const pts = this._cur.points;
    const last = pts[pts.length - 1];
    if (last[0] === x && last[1] === y) return;
    this._drawSegment(this._cur, last, [x, y], pts.length - 1);
    pts.push([x, y]);
  },

  _up(e) {
    if (!this._drawing || e.pointerId !== this._pid) return;
    this._drawing = false;
    this._pid = null;
    if (this._cur) {
      this.ops.push(this._cur);
      this._cur = null;
    }
    try { this._canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  },

  /* ---------- 绘制：实时与重放共用，保证撤销重绘与实时一致 ---------- */
  _styleFor(op) {
    return op.tool === 'eraser' ? this.PAPER : op.color;
  },

  _widthFor(op) {
    return op.tool === 'eraser' ? op.size * 3 : op.size;
  },

  _hueFor(op, segIndex) {
    return `hsl(${(op.hue0 + segIndex * 4) % 360}, 100%, 50%)`;
  },

  _drawDot(op) {
    const ctx = this._ctx;
    const [x, y] = op.points[0];
    ctx.fillStyle = op.tool === 'rainbow' ? this._hueFor(op, 0) : this._styleFor(op);
    ctx.beginPath();
    ctx.arc(x, y, this._widthFor(op) / 2, 0, Math.PI * 2);
    ctx.fill();
  },

  _drawSegment(op, a, b, segIndex) {
    const ctx = this._ctx;
    ctx.strokeStyle = op.tool === 'rainbow' ? this._hueFor(op, segIndex) : this._styleFor(op);
    ctx.lineWidth = this._widthFor(op);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  },

  _drawOpFull(op) {
    this._drawDot(op);
    const pts = op.points;
    for (let i = 1; i < pts.length; i++) this._drawSegment(op, pts[i - 1], pts[i], i - 1);
  },

  _drawStamp(op) {
    const ctx = this._ctx;
    ctx.font = '80px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(op.emoji, op.x, op.y);
  },

  addStamp(emoji, x, y) {
    const op = { tool: 'stamp', emoji, x, y };
    this.ops.push(op);
    this._drawStamp(op);
  },

  /* ---------- ops 操作 ---------- */
  replay() {
    if (!this._ctx) return;
    const ctx = this._ctx;
    const { width, height } = this._canvas;
    const fillPaper = () => {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = this.PAPER;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    };
    fillPaper();
    for (const op of this.ops) {
      if (op.tool === 'clear') { fillPaper(); continue; }
      if (op.tool === 'stamp') { this._drawStamp(op); continue; }
      this._drawOpFull(op);
    }
  },

  undo() {
    this.ops.pop();
    this.replay();
  },

  clear() {
    this.ops.push({ tool: 'clear' });
    this.replay();
  },

  setTool(id) { this.tool = id; },
  setColor(hex) { this.color = hex; },
  setSize(px) { this.size = px; },
  setStamp(emoji) { this.stamp = emoji; },
};