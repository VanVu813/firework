'use strict';

/* ---------- 我的作品画廊：缩略图网格 / 大图浮层 / 删除 / 分享 ---------- */
Pages.doodleGallery = {
  _urls: [],
  _token: 0,
  _currentId: null,

  async render(el) {
    const my = ++this._token;
    let works = [];
    try {
      works = await DoodleStore.list();
    } catch {
      works = [];   // IndexedDB 不可用时落到空状态，不白屏
    }
    // 异步期间页面可能已切走/重渲染：不再是当前页就放弃本次渲染
    if (this._token !== my || Router.current !== 'doodleGallery') return;

    const n = works.length;
    el.innerHTML = `
      <div class="doodle-page">
        <div class="doodle-head">
          <div class="doodle-title">🖼️ ${App.t('galleryName')} (${n}/${DoodleStore.MAX_WORKS})</div>
        </div>
        ${n === 0 ? `
          <div class="doodle-empty">
            <div class="empty-text">${App.t('emptyGallery')}</div>
            <button id="gallery-go-draw" class="tool-btn primary">🎨 ${App.t('goDraw')}</button>
          </div>` : `
          <div id="doodle-gallery-grid" class="doodle-gallery-grid">
            ${works.map(w => `
              <div class="doodle-thumb-wrap" data-id="${w.id}"><img class="doodle-thumb" alt=""></div>`).join('')}
          </div>`}
        <div id="doodle-overlay" class="doodle-overlay hidden">
          <img id="overlay-img" class="overlay-img" alt="">
          <div class="overlay-btns">
            <button id="overlay-delete" class="tool-btn">🗑️ ${App.t('delete')}</button>
            <button id="overlay-share" class="tool-btn">📤 ${App.t('share')}</button>
            <button id="overlay-close" class="tool-btn">✕</button>
          </div>
        </div>
        <div id="gallery-confirm" class="doodle-confirm hidden">
          <div class="confirm-text">${App.t('deleteConfirm')}</div>
          <div class="confirm-btns">
            <button id="gallery-confirm-yes" class="tool-btn primary">${App.t('confirm')}</button>
            <button id="gallery-confirm-no" class="tool-btn">${App.t('cancel')}</button>
          </div>
        </div>
      </div>`;

    if (n === 0) {
      el.querySelector('#gallery-go-draw').addEventListener('click', () => Router.go('#/doodle'));
      return;
    }

    // 缩略图：blob 实时压缩为宽 320 的 JPEG data URL（不存盘）
    works.forEach(w => {
      createImageBitmap(w.blob).then(bmp => {
        const tw = 320;
        const th = Math.max(1, Math.round(bmp.height * tw / bmp.width));
        const off = document.createElement('canvas');
        off.width = tw;
        off.height = th;
        off.getContext('2d').drawImage(bmp, 0, 0, tw, th);
        bmp.close();
        const img = el.querySelector(`.doodle-thumb-wrap[data-id="${w.id}"] .doodle-thumb`);
        if (img) img.src = off.toDataURL('image/jpeg', 0.7);
      }).catch(() => { /* 单张缩略图失败不影响其余 */ });
    });

    // 大图浮层
    const overlay = el.querySelector('#doodle-overlay');
    const confirmBox = el.querySelector('#gallery-confirm');
    el.querySelectorAll('.doodle-thumb-wrap').forEach(wrap => {
      wrap.addEventListener('click', () => {
        const w = works.find(x => x.id === Number(wrap.dataset.id));
        if (!w) return;
        this._currentId = w.id;
        const url = URL.createObjectURL(w.blob);
        this._urls.push(url);
        el.querySelector('#overlay-img').src = url;
        overlay.classList.remove('hidden');
      });
    });
    el.querySelector('#overlay-close').addEventListener('click', () => {
      overlay.classList.add('hidden');
      this._urls.forEach(u => URL.revokeObjectURL(u));
      this._urls = [];
    });

    // 删除：二次确认气泡
    el.querySelector('#overlay-delete').addEventListener('click', () => confirmBox.classList.remove('hidden'));
    el.querySelector('#gallery-confirm-no').addEventListener('click', () => confirmBox.classList.add('hidden'));
    el.querySelector('#gallery-confirm-yes').addEventListener('click', () => {
      DoodleStore.remove(this._currentId)
        .then(() => Router.render())   // 刷新列表与计数
        .catch(() => confirmBox.classList.add('hidden'));
    });

    // 分享：Web Share API 优先，否则下载 PNG
    el.querySelector('#overlay-share').addEventListener('click', () => {
      const w = works.find(x => x.id === this._currentId);
      if (!w) return;
      const name = `doodle-${w.ts}.png`;
      const file = new File([w.blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: App.t('galleryName') }).catch(() => { /* 用户取消 */ });
      } else {
        const url = URL.createObjectURL(w.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    });
  },

  destroy() {
    this._token++;   // 作废在途的异步渲染
    this._urls.forEach(u => URL.revokeObjectURL(u));
    this._urls = [];
    this._currentId = null;
  },
};