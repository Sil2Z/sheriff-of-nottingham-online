/**
 * Shared Socket.IO client helper with reconnect banner, emitAck timeout,
 * and visibilitychange sync across all games in the Hub.
 */
window.HubSocket = (() => {
  function create({ onToast, getBannerEl, getRoomCode, onReconnect }) {
    const socket = io();
    let hasConnectedBefore = false;

    function waitForConnect(timeoutMs = 6000) {
      return new Promise((resolve) => {
        if (socket.connected) {
          resolve(true);
          return;
        }
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          clearTimeout(t);
          socket.off('connect', onConn);
          resolve(ok);
        };
        const onConn = () => finish(true);
        const t = setTimeout(() => finish(false), timeoutMs);
        socket.once('connect', onConn);
        if (socket.disconnected) socket.connect();
      });
    }

    function emitAck(event, payload = {}, timeoutMs = 8000) {
      return new Promise(async (resolve) => {
        if (!socket.connected) {
          const connected = await waitForConnect(6000);
          if (!connected) {
            if (onToast) onToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองอีกครั้ง', true);
            resolve(null);
            return;
          }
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
