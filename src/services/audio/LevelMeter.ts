export interface Levels {
  /** The loudest sample of the last few hundredths of a second on each side, 1 being the most a file can hold. */
  left: number;
  right: number;
}

const SIZE = 2048;

/** Measures sound without changing it. */
export class LevelMeter {
  private readonly splitter: ChannelSplitterNode;
  private readonly analysers: [AnalyserNode, AnalyserNode];
  private readonly samples = new Float32Array(SIZE);

  constructor(context: BaseAudioContext) {
    // Mono sound counts as equal on both sides.
    this.splitter = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
    const stereo = () => new AnalyserNode(context, { fftSize: SIZE });
    this.analysers = [stereo(), stereo()];
    this.analysers.forEach((analyser, channel) => this.splitter.connect(analyser, channel));
  }

  /** The source stops being measured when it is disconnected. */
  listenTo(source: AudioNode): void {
    const mixer = new GainNode(source.context, { channelCount: 2, channelCountMode: 'explicit' });
    source.connect(mixer).connect(this.splitter);
  }

  read(): Levels {
    const [left, right] = this.analysers.map((analyser) => {
      analyser.getFloatTimeDomainData(this.samples);
      let peak = 0;
      for (const sample of this.samples) peak = Math.max(peak, Math.abs(sample));
      return peak;
    }) as [number, number];
    return { left, right };
  }
}
