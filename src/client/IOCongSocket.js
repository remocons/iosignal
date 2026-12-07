import { IOCore } from "./IOCore.js"
import { SIZE_LIMIT } from "../common/constants.js";
import { pack, CongRx } from './CongPacket.js'
import net from 'net'


export class IOCongSocket extends IOCore {
  constructor(url) {
    super(url);
    if (url) this.open();
  }

  /**
   * Closes TCP socket and cleans resources.
   */
  close() {
    if (this.socket) {
      if (this.congRx) {
        this.socket.unpipe(this.congRx);
        this.congRx.destroy(); // Use destroy() for complete stream cleanup
        this.congRx = null;
      }
      this.socket.removeAllListeners();
      this.socket.on('error', () => {});
      if (!this.socket.destroyed) {
        this.socket.destroy(); // destroy() is sufficient for forceful closing
      }
    }
    super.close();
  }



  keepConnection() {
    if (!this.autoReconnect) return;
    // Reconnect only if the socket is fully destroyed and the state is closed.
    if ((!this.socket || this.socket.destroyed)) {
      this.open();
    }
  }


  createConnection(url) {
    // TCP Socket
    // 'host:port', 'ip:port' or 'cong://host:port'. 'ip:port' alone is not a URL (a scheme cannot
    // start with a digit), and 'host:port' parses with 'host:' as its scheme.
    let urlObj
    try {
      urlObj = new URL(url)
    } catch {
      urlObj = null
    }
    if (urlObj?.protocol != "cong:") {
      urlObj = new URL('cong://' + url)
    }
    // URL keeps the brackets of an IPv6 literal ('[::1]'); net expects the bare address.
    const host = urlObj.hostname.replace(/^\[(.*)\]$/, '$1')
    const socket = this.socket = net.createConnection(urlObj.port, host)
    // Signals are small frames; send each immediately instead of waiting on Nagle.
    socket.setNoDelay(true)
    this._closed = false;

    this.socket.on('connect', () => {
      if (this.socket !== socket) return;
      this.congRx = new CongRx();
      this.socket.pipe(this.congRx)
      this.congRx.on('data', data => {
        if (this.socket === socket) this.onTCPSocketMessage(data);
      });
      this.emit('open')
    })

    this.socket.on('error', e => {
      if (this.socket !== socket) return;
      this.emit('error', e)
    })

    this.socket.on('close', () => {
      if (this.socket !== socket) return;
      this.emit('close');
    })
    this.stateChange('connecting','connecting')

  }

  onTCPSocketMessage(data) {
    this.rxCounter++;
    this.rxBytes += data.byteLength
    this.lastTxRxTime = Date.now();
    this.emit('socket_data', data);

  }

  socket_send(data) {
    if (this.socket?.readyState === 'open') {
      let packData = pack(data);
      this.socket.write(packData)
      this.txCounter++;
      this.txBytes += packData.byteLength;
      this.lastTxRxTime = Date.now();
      return true
    }
    return false
  }

}



