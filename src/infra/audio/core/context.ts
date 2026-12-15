import EventEmitter from "eventemitter3";

export class NeosAudioContext extends EventEmitter<"ended" | "closed"> {
  private _musicAudioContext = new AudioContext();
  private _gainNode = this._musicAudioContext.createGain();
  private _isClosed = false;

  constructor(volume = 1) {
    super();
    this._gainNode.gain.value = volume;
    // 刷新后，首次交互可能早于资源加载或解码完成。
    if (this.state === "suspended") {
      document.addEventListener("click", this.resumeOnInteraction);
      document.addEventListener("keydown", this.resumeOnInteraction);
    }
  }

  public get state() {
    return this._musicAudioContext.state;
  }

  public get closed() {
    return this._isClosed;
  }

  private resumeOnInteraction = () => {
    void this.resume();
  };

  /**
   * 监听未启播
   */
  private _observerPlayState(source: AudioBufferSourceNode) {
    // 50ms 未启播，说明播放失败了，重新尝试播放
    const timeout = setTimeout(async () => {
      if (source.loop) return;
      if (this.state !== "running") return;
      if (source.context.currentTime === 0) {
        await this.suspend();
        await this.resume();
      }
    }, 50);
    // 播放结束后关闭音频
    const Ended = () => {
      source.removeEventListener("ended", Ended);
      this.emit("ended");
      clearTimeout(timeout);
      this.close();
    };
    source.addEventListener("ended", Ended);
  }

  /**
   * 播放音频
   * @param audio 音频数据
   */
  public async play(audio: ArrayBuffer) {
    const buffer = await this._musicAudioContext.decodeAudioData(audio);
    if (this.closed) return;
    const source = this._musicAudioContext.createBufferSource();
    source.buffer = buffer;

    source.connect(this._gainNode).connect(this._musicAudioContext.destination);
    source.start();
    this._observerPlayState(source);
  }

  public async resume() {
    if (this.state !== "suspended") return;
    try {
      await this._musicAudioContext.resume();
    } catch (error) {
      if (!this.closed) console.warn("Unable to resume audio", error);
    }
  }

  public async suspend() {
    if (this.state !== "running") return;
    return this._musicAudioContext.suspend();
  }

  public close() {
    if (this._isClosed) return;
    this._isClosed = true;
    this.emit("closed");
    document.removeEventListener("click", this.resumeOnInteraction);
    document.removeEventListener("keydown", this.resumeOnInteraction);
    return this._musicAudioContext.close();
  }

  public updateVolume(volume: number) {
    this._gainNode.gain.value = volume;
  }
}
