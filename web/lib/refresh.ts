/**
 * Keeps overlapping, slow or abandoned reads from reaching the screen.
 *
 * A page that polls can have several answers in flight: the programme it was showing a moment ago, the same programme asked twice, an
 * RPC that answers after the visitor has moved on. Every request takes a ticket when it starts. A ticket is current only while the
 * identity it was issued for (chain, contract, programme) is still the one on screen, so an old answer is dropped, not displayed.
 * While one refresh of the current identity is running, another request for it joins that one instead of starting a second.
 */
export type Ticket = { readonly gen: number; readonly key: string };

export class RefreshGate {
  private gen = 0;
  private key = "";
  private running?: { gen: number; promise: Promise<void> };

  /** A new identity (programme, contract, client) starts from nothing: every earlier ticket stops being current. */
  reset(key: string): void {
    this.gen++;
    this.key = key;
    this.running = undefined;
  }

  /** Marks everything in flight as abandoned (unmount). */
  close(): void { this.gen++; this.key = ""; this.running = undefined; }

  issue(): Ticket { return { gen: this.gen, key: this.key }; }
  isCurrent(t: Ticket): boolean { return t.gen === this.gen && t.key === this.key; }

  /** Runs `task` unless a refresh for the current identity is already running, in which case that one is awaited. */
  run(task: (t: Ticket) => Promise<void>): Promise<void> {
    if (this.running && this.running.gen === this.gen) return this.running.promise;
    const t = this.issue();
    const promise = task(t).finally(() => { if (this.running?.promise === promise) this.running = undefined; });
    this.running = { gen: t.gen, promise };
    return promise;
  }
}

/** How a failed refresh is shown when older data exists: kept, labelled stale, with when it was last good. */
export type Stale = { since: number; message: string };
