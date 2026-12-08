'use strict';

/* ---------- 涂鸦板：页面与工具栏 ---------- */
mergeI18n({
  zh: {
    galleryName: '我的作品', save: '保存', savedToast: '已保存 ⭐', saveFailed: '无法保存',
    doodleClear: '清空', clearConfirm: '确定清空画布？', undo: '撤销', eraser: '橡皮',
    rainbow: '彩虹', stampHint: '点画布盖章', share: '分享', delete: '删除',
    deleteConfirm: '确定删除这幅作品？', emptyGallery: '还没有作品，快去画一幅吧！',
    goDraw: '去画画', confirm: '确定', cancel: '取消',
  },
  en: {
    galleryName: 'My Art', save: 'Save', savedToast: 'Saved ⭐', saveFailed: "Can't save",
    doodleClear: 'Clear', clearConfirm: 'Clear the canvas?', undo: 'Undo', eraser: 'Eraser',
    rainbow: 'Rainbow', stampHint: 'Tap to stamp', share: 'Share', delete: 'Delete',
    deleteConfirm: 'Delete this artwork?', emptyGallery: 'No art yet — go draw one!',
    goDraw: 'Go draw', confirm: 'OK', cancel: 'Cancel',
  },
});

const DOODLE_SIZE_GLYPHS = ['▁', '▃', '▅'];

Pages.doodle = {
  render(el) {
    el.innerHTML = `
      <div class="doodle-page">
        <div class="doodle-head">
          <div class="doodle-title">🎨 ${App.t('doodleName')}</div>
          <div class="doodle-head-btns">
            <button id="doodle-gallery-btn" class="tool-btn">🖼️ ${App.t('galleryName')}</button>
          </div>
        </div>
        <div class="doodle-body">
          <canvas id="doodle-canvas"></canvas>
        </div>
        <div class="doodle-toolbar">
          <div class="doodle-row doodle-colors">
            ${DoodleBoard.PALETTE.map(c =>
              `<button class="doodle-swatch" data-color="${c}" style="background:${c}"></button>`).join('')}
          </div>
          <div class="doodle-row doodle-tools">
            ${DoodleBoard.SIZES.map((s, i) =>
              `<button class="tool-btn doodle-size" data-size="${s}">${DOODLE_SIZE_GLYPHS[i]}</button>`).join('')}
            <button class="tool-btn" data-tool="rainbow">🌈 ${App.t('rainbow')}</button>
            <button class="tool-btn" data-tool="eraser">🧽 ${App.t('eraser')}</button>
            <button class="tool-btn" id="doodle-undo">↩️ ${App.t('undo')}</button>
            <button class="tool-btn" id="doodle-clear">🗑️ ${App.t('doodleClear')}</button>
            <button class="tool-btn primary" id="doodle-save">💾 ${App.t('save')}</button>
          </div>
          <div class="doodle-row doodle-stamps">
            ${DoodleBoard.STAMPS.map(e =>
              `<button class="tool-btn doodle-stamp" data-stamp="${e}" title="${App.t('stampHint')}">${e}</button>`).join('')}
          </div>
        </div>
        <div id="doodle-confirm" class="doodle-confirm hidden">
          <div class="confirm-text">${App.t('clearConfirm')}</div>
          <div class="confirm-btns">
            <button id="doodle-confirm-yes" class="tool-btn primary">${App.t('confirm')}</button>
            <button id="doodle-confirm-no" class="tool-btn">${App.t('cancel')}</button>
          </div>
        </div>
        <div id="doodle-toast" class="doodle-toast hidden"></div>
      </div>`;

    this._wire(el);
  },

  _wire(el) {
    const board = DoodleBoard;
    board.attach(el.querySelector('#doodle-canvas'));

    const swatches = [...el.querySelectorAll('.doodle-swatch')];
    const sizeBtns = [...el.querySelectorAll('.doodle-size')];
    const toolBtns = [...el.querySelectorAll('[data-tool]')];
    const stampBtns = [...el.querySelectorAll('.doodle-stamp')];
    const sync = () => {
      swatches.forEach(b =>
        b.classList.toggle('active', board.tool === 'pen' && b.dataset.color === board.color));
      sizeBtns.forEach(b =>
        b.classList.toggle('active', Number(b.dataset.size) === board.size));
      toolBtns.forEach(b =>
        b.classList.toggle('active', b.dataset.tool === board.tool));
      stampBtns.forEach(b =>
        b.classList.toggle('active', board.tool === 'stamp' && b.dataset.stamp === board.stamp));
    };

    swatches.forEach(b => b.addEventListener('click', () => {
      board.setColor(b.dataset.color);
      board.setTool('pen');
      sync();
    }));
    sizeBtns.forEach(b => b.addEventListener('click', () => {
      board.setSize(Number(b.dataset.size));
      sync();
    }));
    toolBtns.forEach(b => b.addEventListener('click', () => {
      board.setTool(b.dataset.tool);
      sync();
    }));
    stampBtns.forEach(b => b.addEventListener('click', () => {
      board.setStamp(b.dataset.stamp);
      board.setTool('stamp');
      sync();
    }));
    el.querySelector('#doodle-undo').addEventListener('click', () => board.undo());
    el.querySelector('#doodle-gallery-btn').addEventListener('click', () => Router.go('#/doodle/gallery'));

    const box = el.querySelector('#doodle-confirm');
    el.querySelector('#doodle-clear').addEventListener('click', () => box.classList.remove('hidden'));
    el.querySelector('#doodle-confirm-no').addEventListener('click', () => box.classList.add('hidden'));
    el.querySelector('#doodle-confirm-yes').addEventListener('click', () => {
      board.clear();
      box.classList.add('hidden');
    });

    el.querySelector('#doodle-save').addEventListener('click', () => {
      const canvas = el.querySelector('#doodle-canvas');
      canvas.toBlob(blob => {
        if (!blob) { this._toast(App.t('saveFailed')); return; }
        DoodleStore.add(blob, canvas.clientWidth, canvas.clientHeight)
          .then(() => this._toast(App.t('savedToast')))
          .catch(() => this._toast(App.t('saveFailed')));
      }, 'image/png');
    });

    sync();
  },

  _toast(msg) {
    const t = document.getElementById('doodle-toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.add('hidden'), 1500);
  },

  destroy() {
    clearTimeout(this._toastTimer);
    DoodleBoard.detach();
  },
};