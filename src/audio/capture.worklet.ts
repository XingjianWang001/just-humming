// Forwards raw mic blocks to the main thread. Runs in AudioWorkletGlobalScope.
class CaptureProcessor extends AudioWorkletProcessor {
  process(inputs: Float32Array[][]) {
    const ch = inputs[0]?.[0];
    if (ch) this.port.postMessage(ch.slice());
    return true;
  }
}
registerProcessor('capture', CaptureProcessor);
