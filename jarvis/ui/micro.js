// Envoie le micro, en 16 kHz, à la reconnaissance vocale locale.
class Micro extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(1600); this.n = 0; }
  process([[input]]) {
    if (input) for (const v of input) {
      this.buffer[this.n++] = v;
      if (this.n === 1600) { this.port.postMessage(this.buffer.slice()); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('micro', Micro);
