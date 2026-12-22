/**
 * Shared Socket.IO client helper with reconnect banner, emitAck timeout,
 * and visibilitychange sync across all games in the Hub.
 */
window.HubSocket = (() => {
  function create({ onToast, getBannerEl, getRoomCode, onReconnect }) {
    const socket = io();
    let hasConnectedBefore = false;

    function emitAck(event, payload = {}, timeoutMs = 7500) {
      return new Promise((resolve) => {
        if (!socket.connected) {
          socket.connect();
          if (onToast) onToast('กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่ กรุณารอสักครู่แล้วกดอีกครั้ง', true);
          resolve(null);
          return;
        }
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          if (onToast) onToast('การเชื่อมต่อช้า กำลังซิงค์ข้อมูลห้องใหม่...', true);
          if (getRoomCode && getRoomCode()) socket.emit('room:sync');
          resolve(null);
        }, timeoutMs);

        socket.emit(event, payload, (res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (!res || !res.ok) {
            if (onToast) onToast(res?.error || 'เกิดข้อผิดพลาด', true);
            resolve(null);
          } else {
            resolve(res);
          }
        });
      });
    }

    socket.on('connect', () => {
      const banner = getBannerEl && getBannerEl();
      if (banner) banner.classList.add('hidden');
      if (!hasConnectedBefore) {
        hasConnectedBefore = true;
        return;
      }
      if (typeof onReconnect === 'function') onReconnect();
    });

    socket.on('disconnect', () => {
      const banner = getBannerEl && getBannerEl();
      if (banner) banner.classList.remove('hidden');
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (!socket.connected) {
          socket.connect();
        } else if (getRoomCode && getRoomCode()) {
          socket.emit('room:sync');
        } else {
          socket.emit('rooms:get');
        }
      }
    });

    return { socket, emitAck };
  }

  return { create };
})();
