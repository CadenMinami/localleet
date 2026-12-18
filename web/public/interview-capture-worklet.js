// Runs on the browser's audio thread. For every block of microphone audio (128 samples),
// it sends a copy of the first channel to the page, which does the real work.
class InterviewCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    // Copy it: the browser reuses this memory for the next block.
    if (channel) this.port.postMessage(channel.slice(0));
    // Returning true keeps the processor running.
    return true;
  }
}

registerProcessor('interview-capture', InterviewCaptureProcessor);
