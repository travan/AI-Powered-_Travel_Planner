/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pollWhileVisible } from "../../../../../apps/web/lib/visible-poll";

describe("pollWhileVisible", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("stops scheduling when the reader returns false", async () => {
    const read = vi.fn().mockResolvedValue(false);
    const stop = pollWhileVisible(read);

    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
    expect(vi.getTimerCount()).toBe(0);
    stop();
    expect(read.mock.calls[0]?.[0].aborted).toBe(true);
  });

  it("honors a numeric retry delay and schedules the next read", async () => {
    const read = vi.fn().mockResolvedValueOnce(1_000).mockResolvedValue(false);
    const stop = pollWhileVisible(read);

    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(read).toHaveBeenCalledTimes(2);
    stop();
  });

  it("waits until the requested retry time after the system clock moves back", async () => {
    const read = vi.fn().mockResolvedValueOnce(10_000).mockResolvedValue(false);
    const stop = pollWhileVisible(read);

    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
    vi.setSystemTime(Date.now() - 20_000);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(read).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(1);
    stop();
  });

  it("waits while hidden and resumes when the document becomes visible", async () => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    const read = vi.fn().mockResolvedValue(false);
    const stop = pollWhileVisible(read);

    expect(read).not.toHaveBeenCalled();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(read).not.toHaveBeenCalled();

    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
    stop();
  });

  it("does not start another request while one is pending and aborts on cleanup", async () => {
    let finish!: (value: boolean) => void;
    const read = vi.fn(
      () => new Promise<boolean>((resolve) => (finish = resolve)),
    );
    const stop = pollWhileVisible(read);

    expect(read).toHaveBeenCalledOnce();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(read).toHaveBeenCalledOnce();

    finish(false);
    await Promise.resolve();
    stop();
    expect(read.mock.calls[0]?.[0].aborted).toBe(true);
  });

  it("caps exponential polling delays", async () => {
    const read = vi.fn().mockResolvedValue(true);
    const stop = pollWhileVisible(read);

    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
    for (const delay of [5_000, 10_000, 20_000, 30_000]) {
      await vi.advanceTimersByTimeAsync(delay);
    }

    expect(read).toHaveBeenCalledTimes(5);
    stop();
  });
});
